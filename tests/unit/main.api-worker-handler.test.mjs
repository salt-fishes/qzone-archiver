import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleApiCall } from '../../src/main/utility/api-worker-handler.mjs';

function fixture(name) {
  return readFileSync(new URL(`../fixtures/api-kernel/${name}`, import.meta.url), 'utf8');
}

const COOKIE = 'p_skey=p_skey_test_123; uin=o10001';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('api-worker-handler', () => {
  it('从 Cookie 构造鉴权上下文并调用内核 userInfo，注入 g_tk 且不带 qzonetoken', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(fixture('userinfo-ok.jsonp'), {
        status: 200,
        headers: { 'content-type': 'application/javascript; charset=utf-8' },
      }),
    );
    const result = await handleApiCall(
      {
        id: 7,
        endpointId: 'userInfo',
        params: { uin: '10001', vuin: '10001' },
        cookieHeader: COOKIE,
        options: { retries: 0, timeoutMs: 5000, headers: { 'X-Evil': '1' } },
      },
      { fetch: fetchMock },
    );
    expect(result).toMatchObject({
      id: 7,
      ok: true,
      status: 200,
      responseKind: 'jsonp',
      attempts: 1,
    });
    expect(result.data).toMatchObject({ code: 0, data: { uin: '10001' } });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    const parsed = new URL(url);
    expect(parsed.searchParams.get('g_tk')).toBe('1687922852');
    expect(parsed.searchParams.has('qzonetoken')).toBe(false);
    expect(init.headers.Cookie).toBe(COOKIE);
    expect(init.headers['X-Evil']).toBeUndefined();
    // 返回结果不包含 Cookie 或原文 raw
    expect(JSON.stringify(result)).not.toContain('p_skey_test_123');
    expect(result).not.toHaveProperty('raw');
  });

  it('业务 -4009 序列化为 forbidden 结构错误且不重试', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(fixture('userinfo-forbidden.jsonp'), {
        status: 200,
        headers: { 'content-type': 'application/javascript' },
      }),
    );
    const result = await handleApiCall(
      {
        id: 8,
        endpointId: 'userInfo',
        params: { uin: '180248831', vuin: '10001', fupdate: 1 },
        cookieHeader: COOKIE,
        options: { retries: 4, retryBaseMs: 1 },
      },
      { fetch: fetchMock },
    );
    expect(result).toMatchObject({
      id: 8,
      ok: false,
      error: {
        kind: 'forbidden',
        code: -4009,
        subcode: -4009,
        httpStatus: 200,
        retryable: false,
        message: '您无权访问',
      },
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(result)).not.toContain('p_skey_test_123');
  });

  it('网络失败序列化为 transient 错误（带 retryable），不泄漏 Cookie', async () => {
    const fetchMock = vi.fn(async () => {
      throw new TypeError('fetch failed');
    });
    const result = await handleApiCall(
      {
        id: 9,
        endpointId: 'userInfo',
        params: {},
        cookieHeader: COOKIE,
        options: { retries: 0 },
      },
      { fetch: fetchMock },
    );
    expect(result).toMatchObject({
      id: 9,
      ok: false,
      error: { kind: 'transient', retryable: true },
    });
    expect(result.error.message).toContain('网络请求失败');
    expect(JSON.stringify(result)).not.toContain('p_skey_test_123');
  });

  it('缺 Cookie 返回 auth 错误，不发请求', async () => {
    const fetchMock = vi.fn();
    const result = await handleApiCall(
      { id: 10, endpointId: 'userInfo', params: {}, cookieHeader: '' },
      { fetch: fetchMock },
    );
    expect(result).toMatchObject({
      id: 10,
      ok: false,
      error: { kind: 'auth', retryable: false },
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('未知端点返回非重试错误，不发请求', async () => {
    const fetchMock = vi.fn();
    const result = await handleApiCall(
      { id: 11, endpointId: 'notExists', params: {}, cookieHeader: COOKIE },
      { fetch: fetchMock },
    );
    expect(result).toMatchObject({
      id: 11,
      ok: false,
      error: { kind: 'transient', retryable: false },
    });
    expect(result.error.message).toContain('未知端点');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('非对象 params 被安全归一化为空对象', async () => {
    const fetchMock = vi.fn(async () => new Response('{"code":0,"data":{}}'));
    const result = await handleApiCall(
      {
        id: 12,
        endpointId: 'userInfo',
        params: ['bad'],
        cookieHeader: COOKIE,
        options: { retries: 0 },
      },
      { fetch: fetchMock },
    );
    expect(result.ok).toBe(true);
    const url = new URL(fetchMock.mock.calls[0][0]);
    expect(url.searchParams.get('g_tk')).toBe('1687922852');
    expect([...url.searchParams.keys()].sort()).toEqual(['g_tk']);
  });

  it('按 url 反查端点、合并 URL 查询串（显式 params 优先）并按 includeRaw 返回原文', async () => {
    const raw = fixture('userinfo-ok.jsonp');
    const fetchMock = vi.fn(
      async () =>
        new Response(raw, {
          status: 200,
          headers: { 'content-type': 'application/javascript; charset=utf-8' },
        }),
    );
    const result = await handleApiCall(
      {
        id: 13,
        url: 'https://user.qzone.qq.com/proxy/domain/base.qzone.qq.com/cgi-bin/user/cgi_userinfo_get_all?extra=1&uin=from-url',
        params: { uin: '10001', vuin: '10001' },
        includeRaw: true,
        cookieHeader: COOKIE,
        options: { retries: 0 },
      },
      { fetch: fetchMock },
    );
    expect(result).toMatchObject({ id: 13, ok: true, responseKind: 'jsonp' });
    expect(result.raw).toBe(raw);
    const parsed = new URL(fetchMock.mock.calls[0][0]);
    expect(parsed.searchParams.get('uin')).toBe('10001');
    expect(parsed.searchParams.get('extra')).toBe('1');
    expect(parsed.searchParams.get('g_tk')).toBe('1687922852');
  });

  it('未注册 URL 返回 UNKNOWN_ENDPOINT 供旧网络层回退', async () => {
    const fetchMock = vi.fn();
    const result = await handleApiCall(
      {
        id: 14,
        url: 'https://user.qzone.qq.com/not-registered',
        params: {},
        cookieHeader: COOKIE,
      },
      { fetch: fetchMock },
    );
    expect(result).toMatchObject({
      id: 14,
      ok: false,
      error: { kind: 'transient', retryable: false, code: 'UNKNOWN_ENDPOINT' },
    });
    expect(result.error.message).toContain('未知端点');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
