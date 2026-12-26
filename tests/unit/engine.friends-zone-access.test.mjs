import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const COLLECTOR = join(ROOT, 'src/engine/collectors/friends.js');

function makeCtx({ apiCall, friends = [], newItem = () => true, cancelled = false } = {}) {
  const calls = [];
  const sleeps = [];
  const warnings = [];
  const errors = [];
  const stats = {
    total: 0,
    success: [],
    skipped: [],
    failed: [],
    completed: 0,
  };
  class StatusIndicator {
    constructor(name) {
      this.name = name;
    }
    setTotal(n) {
      stats.total = n;
    }
    addSuccess(item) {
      stats.success.push(item);
    }
    addSkip(item) {
      stats.skipped.push(item);
    }
    addFailed(item) {
      stats.failed.push(item);
    }
    complete() {
      stats.completed += 1;
    }
    setIndex() {
      return this;
    }
    print() {}
  }
  const sandbox = {
    console: {
      info() {},
      warn: (...args) => warnings.push(args),
      error: (...args) => errors.push(args),
      log() {},
    },
    StatusIndicator,
    QZone_Config: { Friends: { ZoneAccess: true } },
    QZone: { Common: { Owner: { uin: '10001' } }, Friends: { Data: [] } },
    API: {
      Utils: {
        sleep: async (ms) => {
          sleeps.push(ms);
        },
      },
      Friends: {
        isNewItem: newItem,
        getZoneAccess: vi.fn(() => {
          throw new Error('不应再调用旧 main_page_cgi 权限探测');
        }),
      },
    },
    QZonePlatform: {
      api: apiCall
        ? {
            call: async (endpointId, params, options) => {
              calls.push({ endpointId, params, options });
              return apiCall(endpointId, params, options, calls.length - 1);
            },
          }
        : undefined,
    },
    checkExportState: async () => cancelled,
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(readFileSync(COLLECTOR, 'utf8'), sandbox, {
    filename: 'collectors/friends.js',
  });
  const run = (list = friends) =>
    vm.runInContext(`window.QZoneCollectors.Friends.getZoneAccessList(friends)`, Object.assign(sandbox, { friends: list }));
  return { sandbox, calls, sleeps, warnings, errors, stats, run };
}

describe('Friends 权限探测 Node 化（api-kernel userInfo）', () => {
  it('code=0 → access=true；forbidden/-4009 → access=false（成功结果非失败）；跳过自己/旧好友', async () => {
    const friends = [
      { uin: '1', isMe: true },
      { uin: '2', isMe: false },
      { uin: '3', isMe: false },
      { uin: '4', isMe: false, old: true },
    ];
    const ctx = makeCtx({
      newItem: (f) => !f.old,
      apiCall: async (_endpointId, params) => {
        if (params.uin === '2') {
          return { ok: true, status: 200, data: { code: 0, message: '', data: { nickname: '可见好友' } } };
        }
        return {
          ok: false,
          error: { kind: 'forbidden', code: -4009, message: '您无权访问', retryable: false },
        };
      },
    });
    const result = await ctx.run(friends);
    expect(result).toBe(friends);
    expect(friends[0].access).toBeUndefined();
    expect(friends[1].access).toBe(true);
    expect(friends[2].access).toBe(false);
    expect(friends[3].access).toBeUndefined();
    expect(ctx.calls).toHaveLength(2);
    expect(ctx.calls[0].endpointId).toBe('userInfo');
    expect(ctx.calls[0].params).toMatchObject({
      uin: '2',
      vuin: '10001',
      fupdate: 1,
    });
    expect(typeof ctx.calls[0].params.rd).toBe('number');
    expect(ctx.calls[0].options).toEqual({
      timeoutMs: 20000,
      retries: 2,
      retryBaseMs: 500,
      retryMaxMs: 2000,
    });
    expect(ctx.stats.success.map((f) => f.uin)).toEqual(['2', '3']);
    expect(ctx.stats.skipped.map((f) => f.uin)).toEqual(['1', '4']);
    expect(ctx.stats.failed).toEqual([]);
    expect(ctx.stats.completed).toBe(1);
    // 新节流：每条 60~180ms，不再有旧 300~1200ms
    expect(ctx.sleeps).toHaveLength(2);
    for (const ms of ctx.sleeps) {
      expect(ms).toBeGreaterThanOrEqual(60);
      expect(ms).toBeLessThanOrEqual(180);
    }
    expect(ctx.warnings).toEqual([]);
    expect(ctx.errors).toEqual([]);
  });

  it('处理返回 ok:true 但业务 code=-4009 的兼容分支', async () => {
    const friends = [{ uin: '2', isMe: false }];
    const ctx = makeCtx({
      apiCall: async () => ({ ok: true, status: 200, data: { code: -4009, message: '您无权访问' } }),
    });
    await ctx.run(friends);
    expect(friends[0].access).toBe(false);
    expect(ctx.stats.success).toHaveLength(1);
    expect(ctx.stats.failed).toEqual([]);
  });

  it('auth 错误：标记当前失败并立即停止后续探测', async () => {
    const friends = [
      { uin: '2', isMe: false },
      { uin: '3', isMe: false },
      { uin: '4', isMe: false },
    ];
    const ctx = makeCtx({
      apiCall: async () => ({
        ok: false,
        error: { kind: 'auth', code: -3000, message: '未登录', retryable: false },
      }),
    });
    await ctx.run(friends);
    expect(ctx.calls).toHaveLength(1);
    expect(friends[0].access).toBeUndefined();
    expect(friends[1].access).toBeUndefined();
    expect(ctx.stats.failed.map((f) => f.uin)).toEqual(['2']);
    expect(ctx.warnings.some((args) => String(args[0]).includes('登录态失效'))).toBe(true);
    expect(ctx.stats.completed).toBe(1);
  });

  it('rate_limited 错误：停止后续探测，避免请求风暴', async () => {
    const friends = [
      { uin: '2', isMe: false },
      { uin: '3', isMe: false },
    ];
    const ctx = makeCtx({
      apiCall: async () => ({
        ok: false,
        error: { kind: 'rate_limited', code: -10000, message: '使用人数过多', retryable: false },
      }),
    });
    await ctx.run(friends);
    expect(ctx.calls).toHaveLength(1);
    expect(ctx.stats.failed).toHaveLength(1);
    expect(ctx.warnings.some((args) => String(args[0]).includes('触发限流'))).toBe(true);
  });

  it('transient 错误：当前标记失败但继续下一个好友', async () => {
    const friends = [
      { uin: '2', isMe: false },
      { uin: '3', isMe: false },
    ];
    const ctx = makeCtx({
      apiCall: async (_endpointId, params) => {
        if (params.uin === '2') {
          return {
            ok: false,
            error: { kind: 'transient', message: 'HTTP 500', retryable: true },
          };
        }
        return { ok: true, status: 200, data: { code: 0 } };
      },
    });
    await ctx.run(friends);
    expect(ctx.calls).toHaveLength(2);
    expect(friends[0].access).toBeUndefined();
    expect(friends[1].access).toBe(true);
    expect(ctx.stats.failed.map((f) => f.uin)).toEqual(['2']);
    expect(ctx.stats.success.map((f) => f.uin)).toEqual(['3']);
  });

  it('内核 API 通道缺失时明确失败并停止', async () => {
    const friends = [
      { uin: '2', isMe: false },
      { uin: '3', isMe: false },
    ];
    const ctx = makeCtx({ apiCall: undefined });
    await ctx.run(friends);
    expect(ctx.calls).toHaveLength(0);
    expect(ctx.stats.failed.map((f) => f.uin)).toEqual(['2']);
    expect(ctx.errors.some((args) => args.some((a) => String(a).includes('内核 API 通道不可用')))).toBe(true);
  });

  it('每 20 条批休一次 600ms', async () => {
    const friends = Array.from({ length: 20 }, (_, i) => ({ uin: String(i + 2), isMe: false }));
    const ctx = makeCtx({
      apiCall: async () => ({ ok: true, status: 200, data: { code: 0 } }),
    });
    await ctx.run(friends);
    expect(ctx.calls).toHaveLength(20);
    expect(ctx.sleeps.filter((ms) => ms === 600)).toHaveLength(1);
    expect(ctx.sleeps.filter((ms) => ms !== 600)).toHaveLength(20);
  });

  it('关闭 ZoneAccess 时完全跳过', async () => {
    const friends = [{ uin: '2', isMe: false }];
    const ctx = makeCtx({ apiCall: async () => ({ ok: true, data: { code: 0 } }) });
    ctx.sandbox.QZone_Config.Friends.ZoneAccess = false;
    await ctx.run(friends);
    expect(ctx.calls).toHaveLength(0);
    expect(ctx.stats.completed).toBe(0);
  });

  it('静态守卫：不再调用旧 getZoneAccess/main_page_cgi，已切到 userInfo', () => {
    const src = readFileSync(COLLECTOR, 'utf8');
    expect(src).toMatch(/api\.call\(\s*'userInfo'/);
    expect(src).toContain("err.kind === 'forbidden'");
    expect(src).not.toContain('API.Friends.getZoneAccess(');
    expect(src).not.toContain('USER_OVERVIEW_URL');
    expect(src).not.toContain('API.Utils.get(REST_URLS');
    expect(src).toContain('ACCESS_MAX_MS = 180');
    expect(src).toContain('ACCESS_BATCH_SLEEP_MS = 600');
  });
});
