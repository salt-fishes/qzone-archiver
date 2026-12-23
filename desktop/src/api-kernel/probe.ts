/**
 * 只读探测矩阵与结构摘要
 *
 * 默认探测与 2026-12 实机探查一致的核心只读接口：
 *  - 访客列表使用 page=1（实测 page=0 为空）；
 *  - 分享列表按 HTML 解析；
 *  - feedsCount / feeds3HtmlMore 按 JS 字面量解析；
 *  - 权限探测使用 userInfo（不再使用 main_page_cgi）。
 * 所有摘要只输出结构/计数，不输出响应原文与 Cookie。
 */

import { QzoneApiError, extractBusinessInfo, isQzoneApiError } from './errors.ts';
import { ENDPOINTS } from './endpoints.ts';
import type { EndpointId } from './endpoints.ts';
import type { QzoneClient } from './client.ts';
import type { AuthContext, ResponseKind } from './types.ts';

export interface ProbeRequest {
  /** 结果中的标签（同一端点可能有多个探测项） */
  id: string;
  endpointId: EndpointId;
  params: Record<string, unknown>;
}

export interface CoreProbeOptions {
  friendUin?: string;
  includeHeavy?: boolean;
}

function random9(): string {
  return String(Math.random().toFixed(16)).slice(-9).replace(/^0/, '9');
}

export function buildCoreProbeRequests(
  auth: AuthContext,
  options: CoreProbeOptions = {},
): ProbeRequest[] {
  const owner = auth.ownerUin;
  const target = auth.targetUin;
  const route = auth.route ?? 102;
  const requests: ProbeRequest[] = [
    {
      id: 'userinfo',
      endpointId: 'userInfo',
      params: { uin: target, vuin: owner, fupdate: 1, rd: Math.random() },
    },
    {
      id: 'messages_list',
      endpointId: 'messagesList',
      params: {
        uin: target,
        ftype: 0,
        sort: 0,
        pos: 0,
        num: 2,
        replynum: 20,
        callback: '_preloadCallback',
        code_version: 1,
        format: 'jsonp',
        need_private_comment: 1,
      },
    },
    {
      id: 'blogs_list',
      endpointId: 'blogsList',
      params: {
        hostUin: target,
        uin: owner,
        blogType: '0',
        cateName: '',
        cateHex: '',
        statYear: new Date().getFullYear(),
        reqInfo: '7',
        pos: 0,
        num: 1,
        sortType: '0',
        absType: '1',
        source: '0',
        rand: Math.random(),
        ref: 'qzone',
        verbose: '1',
      },
    },
    {
      id: 'diaries_list',
      endpointId: 'diariesList',
      params: {
        uin: owner,
        vuin: owner,
        pos: 0,
        numperpage: 1,
        pwd2sig: '',
        r: Math.random(),
        fupdate: '1',
        iNotice: '0',
        inCharset: 'utf-8',
        outCharset: 'utf-8',
        format: 'jsonp',
        ref: 'qzone',
      },
    },
    {
      id: 'photo_route',
      endpointId: 'photosRoute',
      params: { UIN: target, type: 'json', version: 2, json_esc: 1 },
    },
    {
      id: 'albums_list',
      endpointId: 'albumsList',
      params: {
        callback: 'shine0_Callback',
        t: random9(),
        hostUin: target,
        uin: owner,
        appid: 4,
        inCharset: 'utf-8',
        outCharset: 'utf-8',
        source: 'qzone',
        plat: 'qzone',
        format: 'jsonp',
        notice: 0,
        filter: 1,
        handset: 4,
        needUserInfo: 1,
        idcNum: route,
        mode: 2,
        sortOrder: '2',
        pageStart: 0,
        pageNum: 1,
        callbackFun: 'shine0',
        _: Date.now(),
      },
    },
    {
      id: 'videos_list',
      endpointId: 'videosList',
      params: {
        callback: 'shine0_Callback',
        t: random9(),
        uin: owner,
        hostUin: target,
        appid: 4,
        getMethod: 2,
        start: 0,
        count: 1,
        need_old: 0,
        getUserInfo: 0,
        inCharset: 'utf-8',
        outCharset: 'utf-8',
        refer: 'qzone',
        source: 'qzone',
        callbackFun: 'shine0',
        _: Date.now(),
      },
    },
    {
      id: 'boards_list',
      endpointId: 'boardsList',
      params: {
        uin: owner,
        hostUin: target,
        start: 0,
        s: Math.random(),
        format: 'jsonp',
        num: 1,
        inCharset: 'utf-8',
        outCharset: 'utf-8',
      },
    },
    {
      id: 'favorites_list',
      endpointId: 'favoritesList',
      params: {
        uin: owner,
        type: 0,
        start: 0,
        num: 1,
        inCharset: 'utf-8',
        outCharset: 'utf-8',
        need_nick: 1,
        need_cnt: 0,
        need_new_user: 0,
        fupdate: 1,
        random: Math.random(),
      },
    },
    {
      id: 'shares_list',
      endpointId: 'sharesList',
      params: {
        uin: target,
        page: 1,
        num: 1,
        spaceuin: target,
        isfriend: 0,
        ttype: 0,
      },
    },
    {
      id: 'friends_list',
      endpointId: 'friendsList',
      params: { uin: owner, follow_flag: 0, groupface_flag: 0, fupdate: 1 },
    },
    {
      id: 'special_care',
      endpointId: 'specialCareList',
      params: { uin: owner, do: 3, fupdate: 1, rd: Math.random() },
    },
    {
      id: 'feeds_count',
      endpointId: 'feedsCount',
      params: { uin: owner, rd: Math.random() },
    },
    {
      id: 'visitors_list',
      endpointId:
        target === owner ? 'visitorMoreList' : 'visitorSimpleList',
      params:
        target === owner
          ? {
              uin: target,
              mask: 7,
              page: 1,
              fupdate: 1,
              clear: 1,
              sd: Math.random(),
            }
          : {
              uin: target,
              mask: 2,
              mod: 2,
              contentid: '',
              fupdate: 1,
            },
    },
  ];

  if (options.includeHeavy !== false) {
    requests.push({
      id: 'feeds3',
      endpointId: 'feeds3HtmlMore',
      params: {
        uin: target,
        scope: 1,
        view: 1,
        daylist: '',
        uinlist: '',
        gid: '',
        flag: 1,
        filter: 'all',
        applist: 'all',
        refresh: 1,
        pagenum: 0,
        begintime: 0,
        dayspac: 5,
        sidomain: 'qzonestyle.gtimg.cn',
        useutf8: 1,
        outputhtmlfeed: 1,
        rd: Math.random(),
        usertime: Date.now(),
        windowId: 1,
        format: 'json',
        aisortEndTime: 0,
      },
    });
  }

  if (options.friendUin && options.friendUin !== target && options.friendUin !== owner) {
    requests.push({
      id: 'userinfo_other',
      endpointId: 'userInfo',
      params: { uin: options.friendUin, vuin: owner, fupdate: 1, rd: Math.random() },
    });
  }

  return requests;
}

export function buildMessageInteractionProbes(
  auth: AuthContext,
  tid: string,
): ProbeRequest[] {
  const unikey = `http://user.qzone.qq.com/${auth.targetUin}/mood/${tid}`;
  return [
    {
      id: 'like_count',
      endpointId: 'likeCount',
      params: { fupdate: 1, unikey },
    },
    {
      id: 'like_list',
      endpointId: 'likeList',
      params: {
        uin: auth.ownerUin,
        unikey,
        begin_uin: 0,
        query_count: 60,
        if_first_page: 1,
      },
    },
  ];
}

function truncate(value: string, max = 160): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

function firstItemKeys(arr: unknown[]): string[] | undefined {
  if (arr.length === 0) return undefined;
  const first = arr[0];
  if (!first || typeof first !== 'object' || Array.isArray(first)) return undefined;
  return Object.keys(first as Record<string, unknown>).slice(0, 20);
}

function summarizeArray(arr: unknown[]): Record<string, unknown> {
  const firstKeys = firstItemKeys(arr);
  return {
    type: 'array',
    length: arr.length,
    ...(firstKeys ? { itemKeys: firstKeys } : {}),
  };
}

function summarizeObject(
  obj: Record<string, unknown>,
  depth: number,
  maxDepth: number,
): Record<string, unknown> {
  const result: Record<string, unknown> = { type: 'object' };
  const keys = Object.keys(obj);
  result.keys = keys.slice(0, 20);
  if (keys.length > 20) result.moreKeys = keys.length - 20;
  const metaKeys = [
    'code',
    'subcode',
    'message',
    'msg',
    'total',
    'totalNum',
    'totalCount',
    'totalcount',
    'totalpage',
    'todaycount',
    'hasMoreFeeds',
    'ret',
  ];
  for (const key of metaKeys) {
    if (!(key in obj)) continue;
    const value = obj[key];
    if (typeof value === 'string') result[key] = truncate(value, 120);
    else if (typeof value === 'number' || typeof value === 'boolean') result[key] = value;
  }
  if (depth < maxDepth) {
    for (const key of keys.slice(0, 20)) {
      const value = obj[key];
      if (Array.isArray(value)) {
        result[key] = summarizeArray(value);
      } else if (value && typeof value === 'object') {
        result[key] = summarizeObject(
          value as Record<string, unknown>,
          depth + 1,
          maxDepth,
        );
      }
    }
  }
  const arrays: Record<string, unknown> = {};
  for (const key of keys) {
    const value = obj[key];
    if (Array.isArray(value) && !(key in result)) arrays[key] = summarizeArray(value);
  }
  if (Object.keys(arrays).length > 0) result.arrays = arrays;
  return result;
}

export function summarizeResponseData(
  data: unknown,
  responseKind: ResponseKind,
): Record<string, unknown> {
  if (responseKind === 'html') {
    if (data && typeof data === 'object') {
      const htmlDoc = data as Record<string, unknown>;
      const html = typeof htmlDoc.html === 'string' ? htmlDoc.html : '';
      const text = typeof htmlDoc.text === 'string' ? htmlDoc.text : '';
      const scripts = Array.isArray(htmlDoc.scripts) ? htmlDoc.scripts : [];
      return {
        type: 'html',
        title: typeof htmlDoc.title === 'string' ? truncate(htmlDoc.title, 80) : '',
        bytes: html.length,
        textLength: text.length,
        scriptCount: scripts.length,
      };
    }
    return { type: 'html' };
  }
  if (data === null || data === undefined) return { type: String(data) };
  if (Array.isArray(data)) return summarizeArray(data);
  if (typeof data === 'object') {
    return summarizeObject(data as Record<string, unknown>, 0, 2);
  }
  if (typeof data === 'string') return { type: 'string', length: data.length };
  return { type: typeof data, value: data };
}

export interface ProbeResult {
  id: string;
  endpointId: EndpointId;
  ok: boolean;
  status?: number;
  code?: number | string;
  subcode?: number | string;
  message?: string;
  bytes?: number;
  durationMs?: number;
  attempts?: number;
  responseKind: ResponseKind;
  summary?: Record<string, unknown>;
  errorKind?: string;
  error?: string;
  retryable?: boolean;
}

function extractSampleTid(data: unknown): string | undefined {
  if (!data || typeof data !== 'object') return undefined;
  const obj = data as Record<string, unknown>;
  const root = obj.data && typeof obj.data === 'object' ? (obj.data as Record<string, unknown>) : obj;
  const list = Array.isArray(root.msglist) ? root.msglist : [];
  const first = list[0];
  if (!first || typeof first !== 'object') return undefined;
  const tid = (first as Record<string, unknown>).tid;
  return tid === undefined || tid === null || tid === '' ? undefined : String(tid);
}

export interface RunProbeOptions {
  delayMs?: number;
  sleep?: (ms: number) => Promise<void>;
  onResult?: (result: ProbeResult) => void;
  /** 是否在拿到首条说说后追加 likeCount / likeList 探测 */
  includeMessageInteractions?: boolean;
  extraRequests?: ProbeRequest[];
  endpointFilter?: string[];
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function filterProbeRequests(
  requests: ProbeRequest[],
  endpointFilter?: string[],
): ProbeRequest[] {
  if (!endpointFilter || endpointFilter.length === 0) return requests;
  const filter = new Set(endpointFilter);
  return requests.filter(
    (request) => filter.has(request.endpointId) || filter.has(request.id),
  );
}

export async function runProbe(
  client: QzoneClient,
  requests: ProbeRequest[],
  options: RunProbeOptions = {},
): Promise<ProbeResult[]> {
  const sleep = options.sleep ?? defaultSleep;
  const delayMs = Math.max(0, options.delayMs ?? 300);
  const filter = options.endpointFilter;
  const filterSet = filter && filter.length > 0 ? new Set(filter) : null;
  const shouldRun = (request: ProbeRequest) =>
    !filterSet || filterSet.has(request.endpointId) || filterSet.has(request.id);

  const results: ProbeResult[] = [];
  let firstRequest = true;
  let sampleTid: string | undefined;

  const executeOne = async (request: ProbeRequest): Promise<ProbeResult> => {
    if (!firstRequest && delayMs > 0) await sleep(delayMs);
    firstRequest = false;
    const definition = ENDPOINTS[request.endpointId];
    try {
      const response = await client.call(request.endpointId, request.params);
      const business = extractBusinessInfo(response.data);
      const summary = summarizeResponseData(response.data, response.responseKind);
      const result: ProbeResult = {
        id: request.id,
        endpointId: request.endpointId,
        ok: true,
        status: response.status,
        ...(business ? { code: business.code, message: business.message } : {}),
        bytes: response.bytes,
        durationMs: response.durationMs,
        attempts: response.attempts,
        responseKind: response.responseKind,
        summary,
      };
      if (request.endpointId === 'messagesList' && !sampleTid) {
        sampleTid = extractSampleTid(response.data);
      }
      options.onResult?.(result);
      return result;
    } catch (error) {
      const apiError: QzoneApiError = isQzoneApiError(error)
        ? error
        : new QzoneApiError('transient', error instanceof Error ? error.message : String(error), {
            endpointId: request.endpointId,
          });
      const details = apiError.details ?? {};
      const result: ProbeResult = {
        id: request.id,
        endpointId: request.endpointId,
        ok: false,
        ...(apiError.httpStatus !== undefined ? { status: apiError.httpStatus } : {}),
        ...(apiError.code !== undefined ? { code: apiError.code } : {}),
        ...(apiError.subcode !== undefined ? { subcode: apiError.subcode } : {}),
        ...(apiError.message ? { message: truncate(apiError.message, 200) } : {}),
        ...(typeof details.bytes === 'number' ? { bytes: details.bytes } : {}),
        responseKind: definition.responseKind,
        errorKind: apiError.kind,
        error: truncate(apiError.message, 200),
        retryable: apiError.retryable,
      };
      options.onResult?.(result);
      return result;
    }
  };

  for (const request of requests) {
    if (!shouldRun(request)) continue;
    results.push(await executeOne(request));
  }

  if (
    options.extraRequests &&
    options.extraRequests.length > 0 &&
    options.includeMessageInteractions !== false
  ) {
    for (const request of options.extraRequests) {
      if (!shouldRun(request)) continue;
      results.push(await executeOne(request));
    }
  }

  if (
    options.includeMessageInteractions !== false &&
    sampleTid &&
    client.auth
  ) {
    const extra = buildMessageInteractionProbes(client.auth, sampleTid).filter(shouldRun);
    for (const request of extra) {
      results.push(await executeOne(request));
    }
  }

  return results;
}

export function formatProbeLine(result: ProbeResult): string {
  const status = `[${result.ok ? 'ok' : `ERR:${result.errorKind ?? 'unknown'}`}]`;
  const parts = [
    status,
    `${result.endpointId}/${result.id}`,
    result.status !== undefined ? `status=${result.status}` : 'status=-',
    result.code !== undefined ? `code=${result.code}` : 'code=-',
    result.bytes !== undefined ? `bytes=${result.bytes}` : 'bytes=-',
    result.durationMs !== undefined ? `${result.durationMs}ms` : 'ms=-',
    result.attempts !== undefined ? `attempts=${result.attempts}` : null,
    result.retryable !== undefined ? `retryable=${result.retryable}` : null,
  ].filter(Boolean);
  let line = parts.join(' ');
  if (result.ok && result.summary) {
    line += `\n  summary=${JSON.stringify(result.summary)}`;
  } else if (result.error) {
    line += `\n  error=${result.error}`;
  }
  return line;
}
