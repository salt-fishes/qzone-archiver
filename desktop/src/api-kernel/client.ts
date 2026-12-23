/**
 * QZone API 客户端：端点查表 + 参数合并 + 鉴权注入 + 传输执行
 */

import type { AuthContext, ApiCallResult } from './types.ts';
import { getEndpoint, type EndpointId } from './endpoints.ts';
import { QzoneTransport, type TransportOptions } from './transport.ts';

export interface QzoneClientOptions {
  auth: AuthContext;
  transport?: TransportOptions;
  userAgent?: string;
  referer?: string;
  acceptLanguage?: string;
}

export type QzoneCallOptions = TransportOptions;

export function buildUrlWithParams(
  baseUrl: string,
  params: Record<string, unknown> = {},
): string {
  const url = new URL(baseUrl);
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item === undefined || item === null) continue;
        url.searchParams.append(key, String(item));
      }
    } else {
      url.searchParams.append(key, String(value));
    }
  }
  return url.toString();
}

export function buildSignedParams(
  auth: AuthContext,
  input: Record<string, unknown> = {},
): Record<string, unknown> {
  const params: Record<string, unknown> = { ...input };
  if (params.g_tk === undefined || params.g_tk === null || params.g_tk === '') {
    params.g_tk = auth.gtk;
  }
  if (
    auth.qzonetoken &&
    (params.qzonetoken === undefined || params.qzonetoken === null || params.qzonetoken === '')
  ) {
    params.qzonetoken = auth.qzonetoken;
  } else if (params.qzonetoken === undefined) {
    delete params.qzonetoken;
  }
  return params;
}

const DEFAULT_USER_AGENT = 'QZoneArchiver/5.6.2 (Node api-kernel)';
const DEFAULT_REFERER = 'https://user.qzone.qq.com/';

export class QzoneClient {
  readonly auth: AuthContext;
  readonly transport: QzoneTransport;
  private readonly options: QzoneClientOptions;

  constructor(options: QzoneClientOptions) {
    this.options = options;
    this.auth = options.auth;
    this.transport = new QzoneTransport(options.transport);
  }

  buildRequestUrl(
    endpointId: EndpointId,
    params: Record<string, unknown> = {},
  ): { url: string; params: Record<string, unknown>; endpoint: ReturnType<typeof getEndpoint> } {
    const endpoint = getEndpoint(endpointId);
    const merged =
      endpoint.auth === 'signed' ? buildSignedParams(this.auth, params) : { ...params };
    return {
      url: buildUrlWithParams(endpoint.url, merged),
      params: merged,
      endpoint,
    };
  }

  buildHeaders(endpoint: ReturnType<typeof getEndpoint>): Record<string, string> {
    const headers: Record<string, string> = {
      Accept: '*/*',
      'Accept-Language': this.options.acceptLanguage ?? 'zh-CN,zh;q=0.9',
      'User-Agent': this.options.userAgent ?? DEFAULT_USER_AGENT,
    };
    const isQzoneHost = endpoint.url.includes('qzone.qq.com') || endpoint.url.includes('qq.com');
    if (isQzoneHost) {
      headers.Referer = this.options.referer ?? DEFAULT_REFERER;
    }
    if (endpoint.auth !== 'none' && this.auth.cookieHeader) {
      headers.Cookie = this.auth.cookieHeader;
    }
    return headers;
  }

  async call<T = unknown>(
    endpointId: EndpointId,
    params: Record<string, unknown> = {},
    options: QzoneCallOptions = {},
  ): Promise<ApiCallResult<T>> {
    const { url, endpoint } = this.buildRequestUrl(endpointId, params);
    const headers = this.buildHeaders(endpoint);
    const result = await this.transport.execute<T>(
      {
        url,
        method: 'GET',
        headers,
        responseKind: endpoint.responseKind,
        charset: endpoint.charset,
        endpointId: endpoint.id,
      },
      options,
    );
    return {
      endpointId: endpoint.id,
      ...result,
    };
  }
}
