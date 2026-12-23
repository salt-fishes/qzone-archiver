import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import {
  ENDPOINTS,
  QzoneApiError,
  QzoneClient,
  buildCoreProbeRequests,
  buildMessageInteractionProbes,
  buildSignedParams,
  buildUrlWithParams,
  createAuthContext,
  formatProbeLine,
  getEndpoint,
  listEndpoints,
  runProbe,
  summarizeResponseData,
  type ApiCallResult,
  type QzoneClient as QzoneClientType,
} from '../../../src/api-kernel/index.ts';

function fixture(name: string): string {
  return readFileSync(new URL(`../../fixtures/api-kernel/${name}`, import.meta.url), 'utf8');
}

function makeAuth(qzonetoken?: string) {
  return createAuthContext({
    cookieHeader: 'p_skey=p_skey_test_123; uin=o10001; skey=fallback',
    targetUin: '10001',
    qzonetoken,
  });
}

describe('端点注册表与 URL 构造', () => {
  it('注册原有地址与实测新增地址（GetVoice / feeds_count / feeds3_html_more）', () => {
    const endpoints = listEndpoints();
    expect(endpoints.length).toBeGreaterThanOrEqual(37);
    expect(new Set(endpoints.map((e) => e.id)).size).toBe(endpoints.length);
    expect(ENDPOINTS.userInfo.url).toContain('/cgi-bin/user/cgi_userinfo_get_all');
    expect(ENDPOINTS.messagesVoice.url).toContain('/cgi-bin/sound/GetVoice');
    expect(ENDPOINTS.feedsCount.url).toContain('/cgi-bin/feeds/cgi_get_feeds_count.cgi');
    expect(ENDPOINTS.feeds3HtmlMore.url).toContain('/cgi-bin/feeds/feeds3_html_more');
    expect(ENDPOINTS.sharesList.url).toContain('cgi_qzsharegetmylistbytype');
    expect(ENDPOINTS.likeCount.url).toContain('/cgi-bin/user/qz_opcnt2');
  });

  it('响应类型/鉴权元数据与实测坑位一致', () => {
    expect(ENDPOINTS.userOverview.deprecated).toBe(true);
    expect(ENDPOINTS.userInfo.deprecated).toBeUndefined();
    expect(ENDPOINTS.sharesList.responseKind).toBe('html');
    expect(ENDPOINTS.feedsCount.responseKind).toBe('literal');
    expect(ENDPOINTS.feeds3HtmlMore.responseKind).toBe('literal');
    expect(ENDPOINTS.blogsInfo.responseKind).toBe('html');
    expect(ENDPOINTS.blogsInfo.charset).toBe('gb18030');
    expect(ENDPOINTS.sharesList.auth).toBe('cookie');
    expect(ENDPOINTS.mapLbsInfo.auth).toBe('none');
    expect(ENDPOINTS.visitorMoreList.notes).toContain('page=1');
  });

  it('未知端点抛错，getEndpoint 返回定义', () => {
    expect(() => getEndpoint('nope')).toThrowError(/未知端点/);
    expect(getEndpoint('userInfo').id).toBe('userInfo');
  });

  it('buildUrlWithParams 跳过 undefined/null、保留空串、展开数组', () => {
    const url = buildUrlWithParams('https://example.test/path?existing=1', {
      a: '中 文',
      empty: '',
      skip: undefined,
      skipNull: null,
      list: [1, 2],
      g_tk: 123,
    });
    const parsed = new URL(url);
    expect(parsed.searchParams.get('existing')).toBe('1');
    expect(parsed.searchParams.get('a')).toBe('中 文');
    expect(parsed.searchParams.get('empty')).toBe('');
    expect(parsed.searchParams.has('skip')).toBe(false);
    expect(parsed.searchParams.has('skipNull')).toBe(false);
    expect(parsed.searchParams.getAll('list')).toEqual(['1', '2']);
    expect(parsed.searchParams.get('g_tk')).toBe('123');
  });

  it('鉴权参数注入：g_tk 必带；qzonetoken 可选且不伪造空值', () => {
    const auth = makeAuth();
    const withoutToken = buildSignedParams(auth, { uin: '10001' });
    expect(withoutToken.g_tk).toBe(1687922852);
    expect('qzonetoken' in withoutToken).toBe(false);

    const withToken = buildSignedParams(makeAuth('tok-1'), { uin: '10001' });
    expect(withToken.qzonetoken).toBe('tok-1');
    expect(buildSignedParams(auth, { g_tk: 42 }).g_tk).toBe(42);
  });
});

describe('QzoneClient', () => {
  it('签名端点自动注入 g_tk/Cookie/Referer，并解析 JSONP', async () => {
    const fetch = vi.fn(async () =>
      new Response(fixture('userinfo-ok.jsonp'), {
        status: 200,
        headers: { 'content-type': 'application/javascript' },
      }),
    );
    const auth = makeAuth();
    const client = new QzoneClient({ auth, transport: { fetch: fetch as never } });
    const result = await client.call('userInfo', { uin: '10001', vuin: '10001' });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    const parsed = new URL(url);
    expect(parsed.searchParams.get('g_tk')).toBe('1687922852');
    expect(parsed.searchParams.has('qzonetoken')).toBe(false);
    const headers = init.headers as Record<string, string>;
    expect(headers.Cookie).toBe(auth.cookieHeader);
    expect(headers.Referer).toBe('https://user.qzone.qq.com/');
    expect(result.endpointId).toBe('userInfo');
    expect(result.data).toMatchObject({ code: 0 });
  });

  it('提供 qzonetoken 时签名端点带上', async () => {
    const fetch = vi.fn(async () => new Response('{"code":0}', { status: 200 }));
    const client = new QzoneClient({
      auth: makeAuth('tok-abc'),
      transport: { fetch: fetch as never },
    });
    await client.call('messagesList', { uin: '10001' });
    const url = fetch.mock.calls[0][0] as unknown as string;
    expect(new URL(url).searchParams.get('qzonetoken')).toBe('tok-abc');
  });

  it('分享端点带 Cookie 但不注入 g_tk/qzonetoken，按 HTML 解析', async () => {
    const fetch = vi.fn(async () =>
      new Response(fixture('shares.html'), {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' },
      }),
    );
    const auth = makeAuth('tok-abc');
    const client = new QzoneClient({ auth, transport: { fetch: fetch as never } });
    const result = await client.call('sharesList', {
      uin: '10001',
      page: 1,
      num: 1,
      spaceuin: '10001',
      isfriend: 0,
      ttype: 0,
    });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    const parsed = new URL(url);
    expect(parsed.searchParams.has('g_tk')).toBe(false);
    expect(parsed.searchParams.has('qzonetoken')).toBe(false);
    const headers = init.headers as Record<string, string>;
    expect(headers.Cookie).toBe(auth.cookieHeader);
    expect(result.data).toMatchObject({ title: '分享 - 测试空间' });
  });

  it('外部地图端点不携带空间 Cookie 与 g_tk', async () => {
    const fetch = vi.fn(async () => new Response('{"status":0}', { status: 200 }));
    const client = new QzoneClient({
      auth: makeAuth(),
      transport: { fetch: fetch as never },
    });
    await client.call('mapLbsInfo', { location: '39.9,116.4' });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(new URL(url).searchParams.has('g_tk')).toBe(false);
    const headers = init.headers as Record<string, string>;
    expect(headers.Cookie).toBeUndefined();
    expect(headers.Referer).toBe('https://user.qzone.qq.com/');
  });

  it('调用不存在端点时抛错', async () => {
    const client = new QzoneClient({
      auth: makeAuth(),
      transport: { fetch: (async () => new Response('')) as never },
    });
    await expect(client.call('nope' as never)).rejects.toThrowError(/未知端点/);
  });
});

describe('probe 矩阵与摘要', () => {
  it('核心探测覆盖实测矩阵，且不再使用 main_page_cgi', () => {
    const auth = makeAuth();
    const requests = buildCoreProbeRequests(auth);
    const ids = requests.map((r) => r.endpointId);
    expect(ids).toContain('userInfo');
    expect(ids).toContain('messagesList');
    expect(ids).toContain('blogsList');
    expect(ids).toContain('diariesList');
    expect(ids).toContain('photosRoute');
    expect(ids).toContain('albumsList');
    expect(ids).toContain('videosList');
    expect(ids).toContain('boardsList');
    expect(ids).toContain('favoritesList');
    expect(ids).toContain('sharesList');
    expect(ids).toContain('friendsList');
    expect(ids).toContain('specialCareList');
    expect(ids).toContain('feedsCount');
    expect(ids).toContain('feeds3HtmlMore');
    expect(ids).toContain('visitorMoreList');
    expect(ids).not.toContain('userOverview');

    const visitor = requests.find((r) => r.endpointId === 'visitorMoreList')!;
    expect(visitor.params.page).toBe(1);
  });

  it('他人目标改用 visitorSimpleList；friend 追加 userInfo 权限探测', () => {
    const auth = createAuthContext({
      cookieHeader: 'p_skey=p_skey_test_123; uin=o10001',
      targetUin: '20002',
    });
    const requests = buildCoreProbeRequests(auth, { friendUin: '30003', includeHeavy: false });
    expect(requests.some((r) => r.endpointId === 'visitorMoreList')).toBe(false);
    expect(requests.some((r) => r.endpointId === 'visitorSimpleList')).toBe(true);
    expect(requests.some((r) => r.endpointId === 'feeds3HtmlMore')).toBe(false);
    const other = requests.find((r) => r.id === 'userinfo_other');
    expect(other?.params.uin).toBe('30003');
  });

  it('点赞探测使用首条说说 unikey', () => {
    const auth = makeAuth();
    const probes = buildMessageInteractionProbes(auth, 'tid-1');
    expect(probes.map((p) => p.endpointId)).toEqual(['likeCount', 'likeList']);
    expect(probes[0].params.unikey).toBe('http://user.qzone.qq.com/10001/mood/tid-1');
  });

  it('重点结构摘要包含 meta/计数，不泄漏内容字符串', () => {
    const data = {
      code: 0,
      subcode: 0,
      message: 'ok',
      data: {
        nickname: 'secret-nickname',
        msglist: [{ tid: 'x', content: 'secret-content' }],
        nested: { secretField: 'secret-value' },
      },
    };
    const summary = summarizeResponseData(data, 'jsonp');
    expect(summary).toMatchObject({
      code: 0,
      message: 'ok',
    });
    expect(JSON.stringify(summary)).not.toContain('secret-nickname');
    expect(JSON.stringify(summary)).not.toContain('secret-content');
    expect(JSON.stringify(summary)).not.toContain('secret-value');
    expect(JSON.stringify(summary)).toContain('"length":1');

    const htmlSummary = summarizeResponseData(
      { html: '<html>secret-html</html>', title: '标题', text: 'secret-text', scripts: ['a', 'b'] },
      'html',
    );
    expect(htmlSummary).toEqual({
      type: 'html',
      title: '标题',
      bytes: 24,
      textLength: 11,
      scriptCount: 2,
    });
    expect(JSON.stringify(htmlSummary)).not.toContain('secret-html');
  });

  it('runProbe 顺序执行、失败归类、摘要输出，并追加首条说说的点赞探测', async () => {
    const auth = makeAuth();
    const calls: Array<{ endpointId: string; params: Record<string, unknown> }> = [];
    const sleeps: number[] = [];
    const handler = async (
      endpointId: string,
      params: Record<string, unknown>,
    ): Promise<ApiCallResult> => {
      calls.push({ endpointId, params });
      if (endpointId === 'messagesList') {
        return {
          endpointId,
          status: 200,
          responseKind: 'jsonp',
          data: { code: 0, message: '', total: 1, msglist: [{ tid: 'tid-1' }] },
          raw: '',
          bytes: 100,
          charset: 'utf-8',
          durationMs: 12,
          attempts: 1,
        };
      }
      if (endpointId === 'userInfo') {
        throw new QzoneApiError('forbidden', '您无权访问', {
          code: -4009,
          httpStatus: 200,
          retryable: false,
          details: { bytes: 121 },
        });
      }
      return {
        endpointId,
        status: 200,
        responseKind: endpointId === 'likeList' ? 'json' : 'jsonp',
        data: { code: 0, message: '', data: { total: 3 } },
        raw: '',
        bytes: 200,
        charset: 'utf-8',
        durationMs: 20,
        attempts: 1,
      };
    };
    const fakeClient = {
      auth,
      call: handler,
    } as unknown as QzoneClientType;

    const results = await runProbe(
      fakeClient,
      [
        { id: 'messages_list', endpointId: 'messagesList', params: { uin: '10001' } },
        { id: 'userinfo', endpointId: 'userInfo', params: { uin: '10001' } },
      ],
      {
        delayMs: 10,
        sleep: async (ms) => {
          sleeps.push(ms);
        },
      },
    );

    expect(results.map((r) => r.id)).toEqual([
      'messages_list',
      'userinfo',
      'like_count',
      'like_list',
    ]);
    expect(results[0]).toMatchObject({ ok: true, status: 200, code: 0, bytes: 100, durationMs: 12 });
    expect(results[0].summary).toMatchObject({ code: 0, total: 1 });
    expect(results[1]).toMatchObject({
      ok: false,
      status: 200,
      code: -4009,
      errorKind: 'forbidden',
      bytes: 121,
      retryable: false,
    });
    expect(results[2].ok).toBe(true);
    expect(calls[2].params.unikey).toBe('http://user.qzone.qq.com/10001/mood/tid-1');
    expect(sleeps).toEqual([10, 10, 10]);
  });

  it('endpointFilter 只运行目标探测，formatProbeLine 输出结构化摘要', async () => {
    const auth = makeAuth();
    const calls: string[] = [];
    const fakeClient = {
      auth,
      call: async (endpointId: string) => {
        calls.push(endpointId);
        return {
          endpointId,
          status: 200,
          responseKind: 'jsonp',
          data: { code: 0, message: 'ok', data: { list: [] } },
          raw: '',
          bytes: 50,
          charset: 'utf-8',
          durationMs: 7,
          attempts: 1,
        } satisfies ApiCallResult;
      },
    } as unknown as QzoneClientType;
    const requests = buildCoreProbeRequests(auth, { includeHeavy: false });
    const results = await runProbe(fakeClient, requests, {
      delayMs: 0,
      sleep: async () => {},
      endpointFilter: ['userInfo'],
    });
    expect(calls).toEqual(['userInfo']);
    expect(results).toHaveLength(1);
    const line = formatProbeLine(results[0]);
    expect(line).toContain('[ok]');
    expect(line).toContain('userInfo/userinfo');
    expect(line).toContain('status=200');
    expect(line).toContain('code=0');
    expect(line).toContain('bytes=50');
    expect(line).toContain('7ms');
    expect(line).toContain('summary=');
  });

  it('formatProbeLine 失败行输出错误分类且不暴露 Cookie', async () => {
    const auth = makeAuth();
    const fakeClient = {
      auth,
      call: async () => {
        throw new QzoneApiError('auth', '登录态失效', {
          endpointId: 'friendsList',
          httpStatus: 401,
          code: -3000,
        });
      },
    } as unknown as QzoneClientType;
    const results = await runProbe(
      fakeClient,
      [{ id: 'friends', endpointId: 'friendsList', params: {} }],
      { delayMs: 0, sleep: async () => {}, includeMessageInteractions: false },
    );
    const line = formatProbeLine(results[0]);
    expect(line).toContain('[ERR:auth]');
    expect(line).toContain('status=401');
    expect(line).toContain('code=-3000');
    expect(line).toContain('error=登录态失效');
    expect(line).not.toContain('p_skey');
    expect(line).not.toContain('cookie');
  });
});
