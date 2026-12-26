import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
  app: { getPath: () => process.env.TEMP || '/tmp' },
  session: { fromPartition: vi.fn(() => ({ cookies: { get: async () => [] } })) },
  utilityProcess: { fork: vi.fn() },
}));

import {
  QZONE_COOKIE_URL,
  cookiesToHeader,
  createQzoneApiHost,
  readQzoneCookieHeader,
} from '../../src/main/services/qzone-api-host.js';

class FakeWorker extends EventEmitter {
  constructor(responseFactory) {
    super();
    this.sent = [];
    this.killed = false;
    this.responseFactory = responseFactory;
    this.stdout = new EventEmitter();
    this.stderr = new EventEmitter();
  }

  postMessage(message) {
    this.sent.push(message);
    if (typeof this.responseFactory === 'function') {
      queueMicrotask(() => {
        const response = this.responseFactory(message, this.sent.length);
        if (response) this.emit('message', { id: message.id, ...response });
      });
    }
  }

  kill() {
    this.killed = true;
  }
}

function makeHarness(overrides = {}) {
  const workers = [];
  const logs = [];
  const log = {
    info: (m) => logs.push(['info', m]),
    warn: (m) => logs.push(['warn', m]),
    error: (m) => logs.push(['error', m]),
  };
  const readCookieHeader =
    overrides.readCookieHeader || vi.fn(async () => 'p_skey=p_skey_test_123; uin=o10001');
  const defaultResponseFactory = (message) => ({
    ok: true,
    status: 200,
    data: { code: 0, echo: message.endpointId },
    bytes: 12,
    durationMs: 3,
    attempts: 1,
    responseKind: 'jsonp',
  });
  const responseFactory = Object.prototype.hasOwnProperty.call(overrides, 'responseFactory')
    ? overrides.responseFactory
    : defaultResponseFactory;
  const host = createQzoneApiHost({
    readCookieHeader,
    callTimeoutMs: overrides.callTimeoutMs || 500,
    log,
    spawnWorker: () => {
      const worker = new FakeWorker(responseFactory);
      workers.push(worker);
      queueMicrotask(() => worker.emit('spawn'));
      return worker;
    },
  });
  return { host, workers, logs, readCookieHeader };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('qzone-api-host Cookie 读取', () => {
  it('cookiesToHeader 去重保序并拼接 Cookie 请求头', () => {
    expect(
      cookiesToHeader([
        { name: 'p_skey', value: 'abc' },
        { name: 'uin', value: 'o10001' },
        { name: 'p_skey', value: 'duplicate' },
        { name: 'empty', value: '' },
        { value: 'no-name' },
        null,
      ]),
    ).toBe('p_skey=abc; uin=o10001; empty=');
  });

  it('readQzoneCookieHeader 只读取 user.qzone.qq.com 适用的 Cookie', async () => {
    const get = vi.fn(async () => [
      { name: 'p_skey', value: 'sk' },
      { name: 'uin', value: 'o1' },
    ]);
    const header = await readQzoneCookieHeader({ cookies: { get } });
    expect(get).toHaveBeenCalledWith({ url: QZONE_COOKIE_URL });
    expect(header).toBe('p_skey=sk; uin=o1');
    await expect(readQzoneCookieHeader({})).rejects.toThrow(/session 不可用/);
  });
});

describe('qzone-api-host 调用链', () => {
  it('懒启动 worker、传递 Cookie/参数/白名单选项并返回结构结果', async () => {
    const { host, workers, logs, readCookieHeader } = makeHarness();
    const result = await host.call(
      'userInfo',
      { uin: '10001', vuin: '10001' },
      { timeoutMs: 20000, retries: 2, retryBaseMs: 500, targetUin: '10001' },
    );
    expect(result).toEqual({
      ok: true,
      status: 200,
      data: { code: 0, echo: 'userInfo' },
      bytes: 12,
      durationMs: 3,
      attempts: 1,
      responseKind: 'jsonp',
    });
    expect(workers).toHaveLength(1);
    expect(readCookieHeader).toHaveBeenCalledTimes(1);
    const payload = workers[0].sent[0];
    expect(payload).toMatchObject({
      type: 'call',
      endpointId: 'userInfo',
      params: { uin: '10001', vuin: '10001' },
      cookieHeader: 'p_skey=p_skey_test_123; uin=o10001',
      targetUin: '10001',
      options: { timeoutMs: 20000, retries: 2, retryBaseMs: 500 },
    });
    expect(host.getSnapshot()).toEqual({ workerRunning: true, pending: 0, disposed: false });

    // 第二次调用复用同一个 worker
    await host.call('userInfo', { uin: '10001' });
    expect(workers).toHaveLength(1);
    expect(workers[0].sent).toHaveLength(2);
    // 日志中不允许出现 Cookie 值
    expect(JSON.stringify(logs)).not.toContain('p_skey_test_123');
  });

  it('兼容 options.transport 传参且不透传 Cookie/敏感字段到 transport', async () => {
    const { host, workers } = makeHarness();
    await host.call('userInfo', {}, { transport: { retries: 0, timeoutMs: 1234 } });
    expect(workers[0].sent[0].options).toEqual({ retries: 0, timeoutMs: 1234 });
  });

  it('按 URL 调用透传 url 与 includeRaw，且不混入 transport 白名单选项', async () => {
    const { host, workers } = makeHarness({
      responseFactory: (message) => ({
        ok: true,
        status: 200,
        data: { code: 0, echo: message.endpointId },
        raw: '_preloadCallback({"code":0});',
        bytes: 27,
        durationMs: 2,
        attempts: 1,
        responseKind: 'jsonp',
      }),
    });
    const result = await host.call(
      '',
      { uin: '10001' },
      {
        url: 'https://user.qzone.qq.com/proxy/domain/taotao.qq.com/cgi-bin/emotion_cgi_msglist_v6',
        includeRaw: true,
        timeoutMs: 1234,
        retries: 1,
      },
    );
    expect(result).toMatchObject({ ok: true, raw: '_preloadCallback({"code":0});' });
    const payload = workers[0].sent[0];
    expect(payload).toMatchObject({
      endpointId: '',
      url: 'https://user.qzone.qq.com/proxy/domain/taotao.qq.com/cgi-bin/emotion_cgi_msglist_v6',
      includeRaw: true,
      options: { timeoutMs: 1234, retries: 1 },
    });
    expect(payload.options).not.toHaveProperty('url');
    expect(payload.options).not.toHaveProperty('includeRaw');
  });

  it('缺少 Cookie 直接返回 auth 错误，不启动 worker', async () => {
    const { host, workers } = makeHarness({ readCookieHeader: async () => '' });
    const result = await host.call('userInfo', {});
    expect(result).toMatchObject({
      ok: false,
      error: { kind: 'auth', retryable: false },
    });
    expect(result.error.message).toContain('尚未登录');
    expect(workers).toHaveLength(0);
    expect(host.getSnapshot().workerRunning).toBe(false);
  });

  it('读取 Cookie 异常转 transient 错误', async () => {
    const { host, workers } = makeHarness({
      readCookieHeader: async () => {
        throw new Error('session busy');
      },
    });
    const result = await host.call('userInfo', {});
    expect(result).toMatchObject({ ok: false, error: { kind: 'transient', retryable: false } });
    expect(result.error.message).toContain('读取登录 Cookie 失败');
    expect(workers).toHaveLength(0);
  });

  it('并发调用按 id 乱序关联结果', async () => {
    const { host, workers } = makeHarness({ responseFactory: null });
    // responseFactory null 时 FakeWorker 不自动回复
    const p1 = host.call('userInfo', { uin: '1' });
    const p2 = host.call('friendsList', {});
    await flush();
    expect(workers).toHaveLength(1);
    const [m1, m2] = workers[0].sent;
    expect(m1.id).not.toBe(m2.id);
    workers[0].emit('message', { id: m2.id, ok: true, status: 200, data: { which: 2 } });
    workers[0].emit('message', { id: m1.id, ok: true, status: 200, data: { which: 1 } });
    await expect(p1).resolves.toMatchObject({ data: { which: 1 } });
    await expect(p2).resolves.toMatchObject({ data: { which: 2 } });
    expect(host.getSnapshot().pending).toBe(0);
  });

  it('worker 结构化错误原样返回（不抛异常）', async () => {
    const { host } = makeHarness({
      responseFactory: () => ({
        ok: false,
        error: { kind: 'forbidden', code: -4009, message: '您无权访问', retryable: false },
      }),
    });
    const result = await host.call('userInfo', { uin: '180248831' });
    expect(result).toEqual({
      ok: false,
      error: { kind: 'forbidden', code: -4009, message: '您无权访问', retryable: false },
    });
  });

  it('worker 崩溃：未完成调用得到 transient 错误，下次调用自动重启', async () => {
    const { host, workers, logs } = makeHarness({ responseFactory: null });
    const pending = host.call('userInfo', { uin: '1' });
    await flush();
    workers[0].emit('exit', 7);
    await expect(pending).resolves.toMatchObject({
      ok: false,
      error: {
        kind: 'transient',
        retryable: false,
        details: { workerExit: 7 },
      },
    });
    expect(host.getSnapshot()).toEqual({ workerRunning: false, pending: 0, disposed: false });

    // 下一次调用重启 worker（makeHarness 的默认 responseFactory 在第二次构造时通过注入替换）
    const { host: host2, workers: workers2 } = makeHarness();
    const result = await host2.call('userInfo', {});
    expect(result.ok).toBe(true);
    expect(workers2).toHaveLength(1);
    expect(JSON.stringify(logs)).not.toContain('p_skey_test_123');
  });

  it('崩溃后同一 host 下次调用自动启动新 worker', async () => {
    let calls = 0;
    const workers = [];
    const host = createQzoneApiHost({
      readCookieHeader: async () => 'p_skey=abc; uin=o1',
      callTimeoutMs: 200,
      log: { info() {}, warn() {}, error() {} },
      spawnWorker: () => {
        calls += 1;
        const worker = new FakeWorker((message) => ({
          ok: true,
          status: 200,
          data: { code: 0, call: calls, endpoint: message.endpointId },
        }));
        workers.push(worker);
        queueMicrotask(() => worker.emit('spawn'));
        return worker;
      },
    });
    const first = await host.call('userInfo', {});
    expect(first.ok).toBe(true);
    workers[0].emit('exit', 1);
    const second = await host.call('userInfo', {});
    expect(second.ok).toBe(true);
    expect(workers).toHaveLength(2);
    expect(second.data.call).toBe(2);
  });

  it('worker 启动失败（spawn 前退出）返回启动失败并清理', async () => {
    const workers = [];
    const host = createQzoneApiHost({
      readCookieHeader: async () => 'p_skey=abc; uin=o1',
      log: { info() {}, warn() {}, error() {} },
      spawnWorker: () => {
        const worker = new FakeWorker();
        workers.push(worker);
        queueMicrotask(() => worker.emit('exit', 9));
        return worker;
      },
    });
    const result = await host.call('userInfo', {});
    expect(result).toMatchObject({ ok: false, error: { kind: 'transient' } });
    expect(result.error.message).toContain('内核进程启动失败');
    expect(workers[0].killed).toBe(true);
    expect(host.getSnapshot().workerRunning).toBe(false);
  });

  it('调用超时返回 transient 超时错误并清理 pending', async () => {
    const { host, workers } = makeHarness({ callTimeoutMs: 20, responseFactory: null });
    const result = await host.call('userInfo', {});
    expect(result).toMatchObject({
      ok: false,
      error: { kind: 'transient', retryable: false, details: { timeout: true } },
    });
    expect(result.error.message).toContain('内核调用超时');
    expect(host.getSnapshot().pending).toBe(0);
    expect(workers).toHaveLength(1);
  });

  it('postMessage 抛错返回发送失败并清理 pending', async () => {
    const host = createQzoneApiHost({
      readCookieHeader: async () => 'p_skey=abc; uin=o1',
      callTimeoutMs: 200,
      log: { info() {}, warn() {}, error() {} },
      spawnWorker: () => {
        const worker = new FakeWorker();
        worker.postMessage = () => {
          throw new Error('port closed');
        };
        queueMicrotask(() => worker.emit('spawn'));
        return worker;
      },
    });
    const result = await host.call('userInfo', {});
    expect(result).toMatchObject({ ok: false, error: { kind: 'transient' } });
    expect(result.error.message).toContain('发送内核请求失败');
    expect(host.getSnapshot().pending).toBe(0);
  });

  it('dispose 拒绝在途调用并阻止后续调用', async () => {
    const { host, workers } = makeHarness({ responseFactory: null });
    const pending = host.call('userInfo', {});
    await flush();
    host.dispose();
    await expect(pending).resolves.toMatchObject({
      ok: false,
      error: { kind: 'aborted', message: 'API 主机已停止', retryable: false },
    });
    expect(workers[0].killed).toBe(true);
    const after = await host.call('userInfo', {});
    expect(after).toMatchObject({ ok: false, error: { message: 'API 主机已停止' } });
    expect(workers).toHaveLength(1);
    expect(host.getSnapshot()).toEqual({ workerRunning: false, pending: 0, disposed: true });
  });
});
