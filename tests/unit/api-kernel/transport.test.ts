import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import {
  QzoneApiError,
  QzoneTransport,
  type FetchLike,
  type TransportRequest,
} from '../../../src/api-kernel/index.ts';

function fixture(name: string): string {
  return readFileSync(new URL(`../../fixtures/api-kernel/${name}`, import.meta.url), 'utf8');
}

function makeRequest(overrides: Partial<TransportRequest> = {}): TransportRequest {
  return {
    url: 'https://user.qzone.qq.com/proxy/domain/example.test/cgi',
    method: 'GET',
    headers: { Cookie: 'p_skey=test; uin=o10001' },
    responseKind: 'jsonp',
    endpointId: 'messagesList',
    ...overrides,
  };
}

function textResponse(body: string, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(body, {
    status,
    headers: { 'content-type': 'application/javascript; charset=utf-8', ...headers },
  });
}

describe('QzoneTransport', () => {
  it('成功请求：解析 JSONP、记录状态/字节数/耗时/尝试次数', async () => {
    const fetch = vi.fn<FetchLike>(async () => textResponse(fixture('messages-list.jsonp')));
    const transport = new QzoneTransport({ fetch });
    const result = await transport.execute(makeRequest());
    expect(result.status).toBe(200);
    expect(result.responseKind).toBe('jsonp');
    expect(result.data).toMatchObject({ code: 0, total: 232 });
    expect(result.bytes).toBeGreaterThan(100);
    expect(result.charset).toBe('utf-8');
    expect(result.attempts).toBe(1);
    expect(result.durationMs).toBeGreaterThanOrEqual(0);
    expect(fetch).toHaveBeenCalledTimes(1);
    const init = fetch.mock.calls[0][1] as RequestInit;
    expect(init.method).toBe('GET');
    expect(init.redirect).toBe('manual');
    expect(init.signal).toBeDefined();
  });

  it('业务 code=-4009 永久失败：不重试且保留 code/httpStatus/details', async () => {
    const fetch = vi.fn<FetchLike>(async () => textResponse(fixture('userinfo-forbidden.jsonp')));
    const onRetry = vi.fn();
    const transport = new QzoneTransport({ fetch, retries: 5, sleep: async () => {}, onRetry });
    await expect(transport.execute(makeRequest({ responseKind: 'jsonp' }))).rejects.toMatchObject({
      kind: 'forbidden',
      code: -4009,
      httpStatus: 200,
      retryable: false,
    });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(onRetry).not.toHaveBeenCalled();
  });

  it('HTTP 500 后重试成功，并回调 onRetry', async () => {
    let calls = 0;
    const fetch = vi.fn<FetchLike>(async () => {
      calls += 1;
      if (calls === 1) return textResponse('server error', 500, { 'content-type': 'text/plain' });
      return textResponse(fixture('userinfo-ok.jsonp'));
    });
    const delays: number[] = [];
    const onRetry = vi.fn();
    const transport = new QzoneTransport({
      fetch,
      retries: 2,
      retryBaseMs: 10,
      retryMaxMs: 100,
      sleep: async (ms) => {
        delays.push(ms);
      },
      onRetry,
    });
    const result = await transport.execute(makeRequest({ responseKind: 'jsonp' }));
    expect(result.attempts).toBe(2);
    expect(result.data).toMatchObject({ code: 0 });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(delays).toEqual([10]);
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(onRetry.mock.calls[0][0]).toMatchObject({
      attempt: 1,
      maxAttempts: 3,
      remaining: 2,
      delayMs: 10,
    });
    expect(onRetry.mock.calls[0][0].error.kind).toBe('transient');
  });

  it('HTTP 403 WAF：归类 rate_limited 且不立即重试', async () => {
    const fetch = vi.fn<FetchLike>(async () =>
      textResponse('<html>WAF 拦截</html>', 403, {
        'content-type': 'text/html',
        'x-waf-event': 'blocked',
      }),
    );
    const transport = new QzoneTransport({ fetch, retries: 4, sleep: async () => {} });
    await expect(transport.execute(makeRequest())).rejects.toMatchObject({
      kind: 'rate_limited',
      httpStatus: 403,
      retryable: false,
      details: { waf: true },
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('HTTP 429 按 Retry-After 等待（受 maxRetryAfterMs 限制）', async () => {
    let calls = 0;
    const fetch = vi.fn<FetchLike>(async () => {
      calls += 1;
      if (calls === 1) {
        return textResponse('slow down', 429, {
          'content-type': 'text/plain',
          'retry-after': '7',
        });
      }
      return textResponse('{"code":0,"data":{}}');
    });
    const delays: number[] = [];
    const transport = new QzoneTransport({
      fetch,
      retries: 1,
      retryBaseMs: 10,
      retryMaxMs: 100,
      maxRetryAfterMs: 1000,
      sleep: async (ms) => {
        delays.push(ms);
      },
    });
    const result = await transport.execute(makeRequest({ responseKind: 'json' }));
    expect(result.attempts).toBe(2);
    expect(delays).toEqual([1000]);
  });

  it('业务 -10000 限流错误会重试，最终成功', async () => {
    let calls = 0;
    const fetch = vi.fn<FetchLike>(async () => {
      calls += 1;
      if (calls === 1) {
        return textResponse("callback({ code:'-10000', message:'使用人数过多' })");
      }
      return textResponse('{"code":0,"data":{"ok":true}}');
    });
    const delays: number[] = [];
    const transport = new QzoneTransport({
      fetch,
      retries: 1,
      retryBaseMs: 5,
      sleep: async (ms) => {
        delays.push(ms);
      },
    });
    const result = await transport.execute(makeRequest({ responseKind: 'json' }));
    expect(result.attempts).toBe(2);
    expect(result.data).toEqual({ code: 0, data: { ok: true } });
    expect(delays).toEqual([5]);
  });

  it('解析失败属于 parse 错误，默认不重试', async () => {
    const fetch = vi.fn<FetchLike>(async () =>
      textResponse('<html><body>login page</body></html>', 200, { 'content-type': 'text/html' }),
    );
    const transport = new QzoneTransport({ fetch, retries: 3, sleep: async () => {} });
    await expect(transport.execute(makeRequest({ responseKind: 'json' }))).rejects.toMatchObject({
      kind: 'parse',
      retryable: false,
      httpStatus: 200,
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('单次超时转为 transient 超时错误', async () => {
    const fetch = vi.fn<FetchLike>(
      (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
          });
        }),
    );
    const transport = new QzoneTransport({ fetch, timeoutMs: 20, retries: 0 });
    await expect(transport.execute(makeRequest())).rejects.toMatchObject({
      kind: 'transient',
      retryable: true,
      details: { timeout: true },
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('外部 AbortSignal 取消：不发起请求并返回 aborted', async () => {
    const fetch = vi.fn<FetchLike>(async () => textResponse('{"code":0}'));
    const controller = new AbortController();
    controller.abort('user-cancel');
    const transport = new QzoneTransport({ fetch, signal: controller.signal, retries: 3 });
    await expect(transport.execute(makeRequest())).rejects.toMatchObject({
      kind: 'aborted',
      retryable: false,
    });
    expect(fetch).not.toHaveBeenCalled();
    expect((controller.signal as AbortSignal & { reason?: unknown }).reason).toBe('user-cancel');
  });

  it('总预算耗尽后不再重试', async () => {
    let clock = 0;
    const fetch = vi.fn<FetchLike>(async () => textResponse('error', 500));
    const transport = new QzoneTransport({
      fetch,
      retries: 5,
      totalBudgetMs: 15,
      now: () => {
        clock += 10;
        return clock;
      },
      sleep: async () => {},
    });
    await expect(transport.execute(makeRequest())).rejects.toMatchObject({ kind: 'transient' });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('HTML 日志响应按 Content-Type 的 gb2312 解码为 gb18030', async () => {
    const fixtureJson = JSON.parse(fixture('blog-gb2312.json')) as { hex: string };
    const bytes = new Uint8Array(fixtureJson.hex.length / 2);
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = parseInt(fixtureJson.hex.slice(i * 2, i * 2 + 2), 16);
    }
    const fetch = vi.fn<FetchLike>(
      async () =>
        new Response(bytes, {
          status: 200,
          headers: { 'content-type': 'text/html; charset=gb2312' },
        }),
    );
    const transport = new QzoneTransport({ fetch });
    const result = await transport.execute(
      makeRequest({ responseKind: 'html', charset: undefined, endpointId: 'blogsInfo' }),
    );
    expect(result.charset).toBe('gb18030');
    expect(result.data).toMatchObject({ title: '日志标题' });
    expect(JSON.stringify(result.data)).toContain('恭喜发财');
  });

  it('网络异常归类 transient 并重试后失败', async () => {
    const fetch = vi.fn<FetchLike>(async () => {
      throw new TypeError('fetch failed');
    });
    const transport = new QzoneTransport({ fetch, retries: 1, sleep: async () => {} });
    await expect(transport.execute(makeRequest())).rejects.toMatchObject({
      kind: 'transient',
      retryable: true,
    });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('未提供 fetch 时抛出环境错误', async () => {
    const originalFetch = globalThis.fetch;
    try {
      // @ts-expect-error 测试无 fetch 环境
      globalThis.fetch = undefined;
      const transport = new QzoneTransport({});
      await expect(transport.execute(makeRequest())).rejects.toBeInstanceOf(QzoneApiError);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
