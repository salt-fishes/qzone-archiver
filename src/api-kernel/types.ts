/**
 * QZone API 内核公共类型（独立于旧 renderer 注入脚本）
 *
 * 约束：
 *  - 只使用可擦除 TypeScript 语法，便于 Node 26 / Electron 直接加载 .ts；
 *  - 不依赖 DOM / jQuery / Electron，由调用方注入 fetch、Cookie 与配置。
 */

/** 响应解析类型 */
export type ResponseKind = 'json' | 'jsonp' | 'literal' | 'html' | 'text';

/** 鉴权方式：signed = Cookie + g_tk（+ 可选 qzonetoken）；cookie = 仅 Cookie；none = 不携带空间登录态 */
export type EndpointAuthMode = 'signed' | 'cookie' | 'none';

export type EndpointGroup =
  | 'profile'
  | 'messages'
  | 'blogs'
  | 'diaries'
  | 'photos'
  | 'videos'
  | 'friends'
  | 'boards'
  | 'favorites'
  | 'shares'
  | 'likes'
  | 'visitors'
  | 'feeds'
  | 'utility';

export interface EndpointDefinition {
  id: string;
  url: string;
  description: string;
  group: EndpointGroup;
  responseKind: ResponseKind;
  auth: EndpointAuthMode;
  /** 显式指定响应字符集（如日志详情为 gb2312/gb18030）；缺省自动探测 */
  charset?: string;
  /** 已废弃/仅保留历史参考，不应在新采集器中使用 */
  deprecated?: boolean;
  /** 实测注意事项 */
  notes?: string;
}

export interface AuthContext {
  ownerUin: string;
  targetUin: string;
  gtk: number;
  qzonetoken?: string;
  route?: number;
  cookies: Record<string, string>;
  /** 已脱敏不可打印的 Cookie 请求头原文，仅用于发请求 */
  cookieHeader: string;
}

export interface ParsedPayload<T = unknown> {
  data: T;
  raw: string;
  charset: string;
  responseKind: ResponseKind;
}

export interface ApiCallResult<T = unknown> {
  endpointId: string;
  status: number;
  responseKind: ResponseKind;
  data: T;
  raw: string;
  bytes: number;
  charset: string;
  contentType?: string;
  durationMs: number;
  attempts: number;
}
