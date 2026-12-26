import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

const rootDir = join(dirname(fileURLToPath(import.meta.url)), '../..');

/**
 * Phase 3：旧 API.Utils.get 在桌面端优先走 QZonePlatform.api.callByUrl
 * （主进程 Node 内核），需要保持旧调用方契约：返回 raw 文本 + 旧错误标记。
 */
function makeSandbox({ nodeResponse, callByUrl, onServerFailure } = {}) {
  const calls = [];
  const warnings = [];
  const ajaxCalls = [];
  const state = { cancelled: false, paused: false, pauseWaiters: [] };
  const sandbox = {
    window: { __engineExportState: state },
    console: {
      log() {},
      info() {},
      warn: (...args) => warnings.push(args),
      error() {},
    },
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    REST_URLS: {},
    QZone_Config: {
      Common: {
        listRetryCount: 2,
        listRetrySleep: 0.01,
        RestSleepUrls: [],
        waitCount: 2,
        waitTime: 3600,
      },
    },
    MODULE_NAME_MAPS: {},
    $: () => ({ show() {}, hide() {}, html() {} }),
    API: {
      Utils: {
        toJson: (raw) => (typeof raw === 'string' ? JSON.parse(raw) : raw),
        buildNetworkErrorMessage: (xhr, status, error) =>
          `HTTP ${xhr?.status || 0} ${error || status || '网络错误'}`,
        noteServerSuccess() {},
        noteServerFailure: (status) => (onServerFailure ? onServerFailure(status) : false),
        serverFailureMessage: (status) => `QQ 空间接口连续异常（HTTP ${status}）`,
        formatDate: () => '01-01 00:00:00',
      },
    },
  };
  const dispatchCall = async (url, params, options) => {
    if (typeof callByUrl === 'function') return callByUrl(url, params, options);
    return typeof nodeResponse === 'function'
      ? nodeResponse(url, params, options)
      : nodeResponse;
  };
  if (nodeResponse !== undefined || callByUrl !== undefined) {
    sandbox.window.QZonePlatform = {
      api: {
        callByUrl: async (url, params, options) => {
          calls.push({ url, params, options });
          return dispatchCall(url, params, options);
        },
      },
    };
  }
  sandbox.$.ajax = (opts) => {
    ajaxCalls.push(opts);
    if (typeof opts.success === 'function') {
      opts.success('{"code":0,"data":{"from":"legacy-xhr"}}');
    }
  };
  vm.createContext(sandbox);
  vm.runInContext("String.prototype.format = function() { return String(this); };", sandbox);
  vm.runInContext(readFileSync(join(rootDir, 'src/engine/api/request.js'), 'utf8'), sandbox, {
    filename: 'api/request.js',
  });
  vm.runInContext(readFileSync(join(rootDir, 'src/engine/api/network.js'), 'utf8'), sandbox, {
    filename: 'api/network.js',
  });
  vm.runInContext('API.Utils = Object.assign(API.Utils, API_NETWORK_METHODS);', sandbox);
  const API = vm.runInContext('API', sandbox);
  // Object.assign 会覆盖前面注入的 stub：按需在装配后重新替换熔断计数
  if (onServerFailure) {
    API.Utils.noteServerFailure = (status) => onServerFailure(status);
  }
  return {
    sandbox,
    state,
    calls,
    warnings,
    ajaxCalls,
    API,
  };
}

const RAW = '_preloadCallback({"code":0,"data":{"ok":true}});';
const OK_RESULT = { ok: true, status: 200, data: { code: 0 }, raw: RAW, bytes: RAW.length, attempts: 1 };
const URL_LIST = 'https://user.qzone.qq.com/proxy/domain/taotao.qq.com/cgi-bin/emotion_cgi_msglist_v6';

describe('Phase 3：旧网络层 Node 传输切换', () => {
  it('已注册 URL 走 callByUrl，保留 raw 原文并透传旧重试配置，不发 XHR', async () => {
    const ctx = makeSandbox({ nodeResponse: OK_RESULT });
    const raw = await ctx.API.Utils.get(URL_LIST, { uin: '10001', pos: 0 });
    expect(raw).toBe(RAW);
    expect(ctx.ajaxCalls).toHaveLength(0);
    expect(ctx.calls).toHaveLength(1);
    expect(ctx.calls[0].url).toBe(URL_LIST);
    expect(ctx.calls[0].params).toEqual({ uin: '10001', pos: 0 });
    expect(ctx.calls[0].options).toEqual({
      timeoutMs: 30_000,
      totalBudgetMs: 120_000,
      retries: 2,
      retryBaseMs: 10,
      retryMaxMs: 15_000,
    });
  });

  it('成功但未带 raw 时用 data 序列化兜底', async () => {
    const ctx = makeSandbox({
      nodeResponse: { ok: true, status: 200, data: { code: 0, data: 'x' } },
    });
    const raw = await ctx.API.Utils.get(URL_LIST, {});
    expect(JSON.parse(raw)).toEqual({ code: 0, data: 'x' });
  });

  it('无 QZonePlatform.api.callByUrl 时保持旧 XHR 路径', async () => {
    const ctx = makeSandbox();
    const raw = await ctx.API.Utils.get(URL_LIST, {});
    expect(JSON.parse(raw).data.from).toBe('legacy-xhr');
    expect(ctx.ajaxCalls).toHaveLength(1);
  });

  it('UNKNOWN_ENDPOINT 回退旧 XHR 路径', async () => {
    const ctx = makeSandbox({
      nodeResponse: {
        ok: false,
        error: { kind: 'transient', code: 'UNKNOWN_ENDPOINT', retryable: false, message: '未知端点' },
      },
    });
    const raw = await ctx.API.Utils.get('https://user.qzone.qq.com/other', {});
    expect(JSON.parse(raw).data.from).toBe('legacy-xhr');
    expect(ctx.calls).toHaveLength(1);
    expect(ctx.ajaxCalls).toHaveLength(1);
  });

  it('内核 parse 失败回退旧 XHR + 旧 toJson 兜底', async () => {
    const ctx = makeSandbox({
      nodeResponse: {
        ok: false,
        error: { kind: 'parse', retryable: false, message: '响应解析失败' },
      },
    });
    const raw = await ctx.API.Utils.get(URL_LIST, {});
    expect(JSON.parse(raw).data.from).toBe('legacy-xhr');
    expect(ctx.ajaxCalls).toHaveLength(1);
  });

  it('callByUrl 抛出 IPC 异常时回退旧 XHR', async () => {
    const ctx = makeSandbox({
      callByUrl: async () => {
        throw new Error('ipc broken');
      },
    });
    const raw = await ctx.API.Utils.get(URL_LIST, {});
    expect(JSON.parse(raw).data.from).toBe('legacy-xhr');
    expect(ctx.ajaxCalls).toHaveLength(1);
  });

  const errorCases = [
    {
      name: '业务 -4009 forbidden → permanent',
      error: { kind: 'forbidden', code: -4009, httpStatus: 200, message: '您无权访问' },
      flags: { __networkKind: 'permanent', __permanent: true },
    },
    {
      name: '业务 -8 deleted → permanent',
      error: { kind: 'deleted', code: -8, httpStatus: 200, message: '内容已删除' },
      flags: { __networkKind: 'permanent', __permanent: true },
    },
    {
      name: 'HTTP 403 非 WAF → auth（保持旧语义）',
      error: { kind: 'forbidden', httpStatus: 403, message: 'HTTP 403 权限不足' },
      flags: { __networkKind: 'auth', __authLost: true },
    },
    {
      name: 'HTTP 403 WAF → rate_limited',
      error: { kind: 'rate_limited', httpStatus: 403, message: 'HTTP 403 WAF 风控拦截' },
      flags: { __networkKind: 'rate_limited', __rateLimited: true },
    },
    {
      name: 'auth → __authLost',
      error: { kind: 'auth', code: -3000, httpStatus: 200, message: '未登录' },
      flags: { __networkKind: 'auth', __authLost: true },
    },
    {
      name: 'rate_limited → __rateLimited',
      error: { kind: 'rate_limited', code: -10000, httpStatus: 200, message: '使用人数过多' },
      flags: { __networkKind: 'rate_limited', __rateLimited: true },
    },
    {
      name: 'HTTP 501 → permanent',
      error: { kind: 'transient', httpStatus: 501, message: 'HTTP 501 服务端不支持' },
      flags: { __networkKind: 'permanent', __permanent: true },
    },
    {
      name: 'timeout → __timeout',
      error: { kind: 'transient', message: '请求超时（30s 未完成）', details: { timeout: true } },
      flags: { __networkKind: 'transient', __timeout: true },
    },
    {
      name: 'budget → __budgetExceeded',
      error: { kind: 'transient', message: '请求总预算超时', details: { budgetExceeded: true } },
      flags: { __networkKind: 'budget', __budgetExceeded: true },
    },
  ];

  for (const c of errorCases) {
    it(`错误映射：${c.name}`, async () => {
      const ctx = makeSandbox({ nodeResponse: { ok: false, error: c.error } });
      let caught = null;
      try {
        await ctx.API.Utils.get(URL_LIST, {});
      } catch (e) {
        caught = e;
      }
      expect(caught).toBeTruthy();
      expect(caught.message).toBe(c.error.message);
      for (const [key, value] of Object.entries(c.flags)) {
        expect(caught[key], key).toBe(value);
      }
      // 互斥标记不得同时置位
      if (c.flags.__authLost) expect(caught.__rateLimited).toBeUndefined();
      if (c.flags.__rateLimited) expect(caught.__authLost).toBeUndefined();
      expect(ctx.ajaxCalls).toHaveLength(0);
    });
  }

  it('连续 5xx / 无响应触发旧熔断计数并转换为 permanent', async () => {
    const statuses = [];
    const ctx = makeSandbox({
      nodeResponse: {
        ok: false,
        error: { kind: 'transient', httpStatus: 502, message: 'HTTP 502 服务端异常', retryable: true },
      },
      onServerFailure: (status) => {
        statuses.push(status);
        return true;
      },
    });
    await expect(ctx.API.Utils.get(URL_LIST, {})).rejects.toMatchObject({
      __networkKind: 'permanent',
      __permanent: true,
    });
    expect(statuses).toEqual([502]);
  });

  it('取消前直接拒绝且不调用内核', async () => {
    const ctx = makeSandbox({ nodeResponse: OK_RESULT });
    ctx.state.cancelled = true;
    await expect(ctx.API.Utils.get(URL_LIST, {})).rejects.toMatchObject({
      __exportCancelled: true,
      __networkKind: 'aborted',
    });
    expect(ctx.calls).toHaveLength(0);
  });

  it('内核请求在途取消时快速拒绝（不等内核超时）', async () => {
    const ctx = makeSandbox({ callByUrl: () => new Promise(() => {}) });
    const p = ctx.API.Utils.get(URL_LIST, {});
    await new Promise((r) => setTimeout(r, 20));
    const t0 = Date.now();
    ctx.state.cancelled = true;
    await expect(p).rejects.toMatchObject({ __exportCancelled: true });
    expect(Date.now() - t0).toBeLessThan(1000);
    expect(ctx.calls).toHaveLength(1);
    ctx.state.cancelled = false;
  });

  it('内核 aborted 错误映射为旧取消异常', async () => {
    const ctx = makeSandbox({
      nodeResponse: { ok: false, error: { kind: 'aborted', message: '请求已取消', retryable: false } },
    });
    await expect(ctx.API.Utils.get(URL_LIST, {})).rejects.toMatchObject({
      __exportCancelled: true,
      __networkKind: 'aborted',
    });
    expect(ctx.ajaxCalls).toHaveLength(0);
  });
});
