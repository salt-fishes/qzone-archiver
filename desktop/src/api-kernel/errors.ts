/**
 * 统一错误模型与错误分类
 *
 * 分类覆盖：deleted / forbidden / auth / rate_limited / transient / parse / aborted。
 * 目标：不再把永久错误（无权限、已删除、登录失效）误报成“重试次数已用完”，
 *       也不再对 -4009 / -8 做无意义重试。
 */

export type ApiErrorKind =
  | 'deleted'
  | 'forbidden'
  | 'auth'
  | 'rate_limited'
  | 'transient'
  | 'parse'
  | 'aborted';

export interface QzoneApiErrorOptions {
  code?: number | string;
  subcode?: number | string;
  httpStatus?: number;
  endpointId?: string;
  retryable?: boolean;
  retryAfterMs?: number;
  cause?: unknown;
  details?: Record<string, unknown>;
}

export class QzoneApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly code?: number | string;
  readonly subcode?: number | string;
  readonly httpStatus?: number;
  readonly endpointId?: string;
  readonly retryable: boolean;
  readonly retryAfterMs?: number;
  readonly details?: Record<string, unknown>;

  constructor(kind: ApiErrorKind, message: string, options: QzoneApiErrorOptions = {}) {
    super(message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = 'QzoneApiError';
    this.kind = kind;
    this.code = options.code;
    this.subcode = options.subcode;
    this.httpStatus = options.httpStatus;
    this.endpointId = options.endpointId;
    this.retryable =
      options.retryable !== undefined ? options.retryable : defaultRetryable(kind);
    this.retryAfterMs = options.retryAfterMs;
    this.details = options.details;
  }
}

export function isQzoneApiError(error: unknown): error is QzoneApiError {
  return error instanceof QzoneApiError;
}

export function defaultRetryable(kind: ApiErrorKind): boolean {
  return kind === 'transient' || kind === 'rate_limited';
}

export interface BusinessInfo {
  code: number;
  rawCode: unknown;
  subcode?: number;
  message: string;
}

/** 从已解析的响应对象提取业务 code/message（QZone 顶层约定） */
export function extractBusinessInfo(data: unknown): BusinessInfo | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const obj = data as Record<string, unknown>;
  const rawCode = obj.code;
  if (rawCode === undefined || rawCode === null || rawCode === '') return null;
  const code = Number(rawCode);
  if (!Number.isFinite(code)) return null;
  const message = String(obj.message ?? obj.msg ?? '');
  const rawSubcode = obj.subcode;
  const subcode =
    rawSubcode === undefined || rawSubcode === null || rawSubcode === ''
      ? undefined
      : Number(rawSubcode);
  return {
    code,
    rawCode,
    subcode: Number.isFinite(subcode) ? subcode : undefined,
    message,
  };
}

export interface BusinessClassification {
  kind: ApiErrorKind;
  retryable: boolean;
  message: string;
  matchedBy: string;
}

const DELETED_RE = /原文已经被删除|已被删除|已经被删除|已删除|内容不存在|动态不存在|该内容已删除|原内容已删除/;
const FORBIDDEN_RE = /无权访问|没有权限|无权限|权限不足|仅自己可见|访问受限|禁止访问|拒绝访问/;
const AUTH_RE = /未登录|请先登录|登录失效|登录已过期|登录超时|登录状态|nologin|not\s*login|not\s*logged|session\s*expired/;
const RATE_LIMIT_RE = /使用人数过多|系统压力|稍后再试|操作频繁|请求频繁|过于频繁|频率限制|限流|too\s*many\s*requests|rate\s*limit/;

/**
 * 业务错误码分类。
 * 返回 null 表示 code=0 或无 code，可视为成功。
 */
export function classifyBusinessCode(
  codeValue: unknown,
  messageValue: unknown = '',
  _subcodeValue?: unknown,
): BusinessClassification | null {
  const code = Number(codeValue);
  if (!Number.isFinite(code) || code === 0) return null;
  const message = String(messageValue ?? '').trim();

  if (code === -8 || DELETED_RE.test(message)) {
    return {
      kind: 'deleted',
      retryable: false,
      message: message || `内容已删除（code ${code}）`,
      matchedBy: code === -8 ? 'code:-8' : 'message:deleted',
    };
  }
  if (code === -4009 || FORBIDDEN_RE.test(message)) {
    return {
      kind: 'forbidden',
      retryable: false,
      message: message || `无权访问（code ${code}）`,
      matchedBy: code === -4009 ? 'code:-4009' : 'message:forbidden',
    };
  }
  if (code === -3000 || code === -4002 || AUTH_RE.test(message)) {
    return {
      kind: 'auth',
      retryable: false,
      message: message || `登录态失效（code ${code}）`,
      matchedBy: code === -3000 || code === -4002 ? `code:${code}` : 'message:auth',
    };
  }
  if (
    code === -18 ||
    code === -10000 ||
    code === 429 ||
    RATE_LIMIT_RE.test(message)
  ) {
    return {
      kind: 'rate_limited',
      retryable: true,
      message: message || `请求受限（code ${code}）`,
      matchedBy:
        code === -18 || code === -10000 ? `code:${code}` : RATE_LIMIT_RE.test(message) ? 'message:rate_limited' : 'code:429',
    };
  }
  return {
    kind: 'transient',
    retryable: true,
    message: message || `接口返回 code ${code}`,
    matchedBy: 'code:default',
  };
}

export interface HttpClassificationInput {
  headers?: Headers | Record<string, string | undefined>;
  body?: string;
}

export interface HttpClassification {
  kind: ApiErrorKind;
  retryable: boolean;
  message: string;
  waf?: boolean;
  retryAfterMs?: number;
}

function readHeader(
  headers: Headers | Record<string, string | undefined> | undefined,
  name: string,
): string | null {
  if (!headers) return null;
  if (typeof (headers as Headers).get === 'function') {
    return (headers as Headers).get(name);
  }
  const map = headers as Record<string, string | undefined>;
  const lower = name.toLowerCase();
  for (const [key, value] of Object.entries(map)) {
    if (key.toLowerCase() === lower && value !== undefined) return String(value);
  }
  return null;
}

export function parseRetryAfterMs(value: string | null | undefined, now = Date.now()): number | undefined {
  if (!value) return undefined;
  const raw = String(value).trim();
  if (!raw) return undefined;
  if (/^\d+$/.test(raw)) return Number(raw) * 1000;
  const dateMs = Date.parse(raw);
  if (!Number.isFinite(dateMs)) return undefined;
  return Math.max(0, dateMs - now);
}

function isWafResponse(headers: HttpClassificationInput['headers'], body?: string): boolean {
  const headerChecks: Array<[string, RegExp]> = [
    ['server', /\bwaf\b/i],
    ['x-powered-by', /\bwaf\b/i],
    ['x-response-by', /\bwaf\b/i],
    ['x-cdn-error', /\bwaf\b/i],
  ];
  for (const [name, re] of headerChecks) {
    const value = readHeader(headers, name);
    if (value && re.test(value)) return true;
  }
  if (readHeader(headers, 'x-waf-event')) return true;
  if (body) {
    const sample = body.slice(0, 4000);
    if (/\bwaf\b|intercept|拦截|安全加固|tencent.?sec|访问被拒绝|访问频率/i.test(sample)) {
      return true;
    }
  }
  return false;
}

/** HTTP 状态分类（3xx 由调用方以 redirect: 'manual' 捕获，登录过期通常跳登录页） */
export function classifyHttpStatus(
  status: number,
  input: HttpClassificationInput = {},
): HttpClassification {
  const retryAfterMs = parseRetryAfterMs(readHeader(input.headers, 'retry-after'));
  if (status === 401) {
    return { kind: 'auth', retryable: false, message: 'HTTP 401 未授权/登录态失效' };
  }
  if (status === 403) {
    if (isWafResponse(input.headers, input.body)) {
      return {
        kind: 'rate_limited',
        retryable: false,
        waf: true,
        retryAfterMs,
        message: 'HTTP 403 WAF 风控拦截（不应立即重试）',
      };
    }
    return {
      kind: 'forbidden',
      retryable: false,
      retryAfterMs,
      message: 'HTTP 403 权限不足/访问被拒绝（也可能为登录态失效）',
    };
  }
  if (status === 429) {
    return { kind: 'rate_limited', retryable: true, retryAfterMs, message: 'HTTP 429 请求频率超限' };
  }
  if (status === 301 || status === 302 || status === 303 || status === 307 || status === 308) {
    return {
      kind: 'auth',
      retryable: false,
      message: `HTTP ${status} 被重定向（疑似登录态过期）`,
    };
  }
  if (status === 408) {
    return { kind: 'transient', retryable: true, message: 'HTTP 408 请求超时' };
  }
  if (status === 501) {
    return { kind: 'transient', retryable: false, message: 'HTTP 501 服务端不支持该请求/不可用' };
  }
  if (status >= 500) {
    return { kind: 'transient', retryable: true, message: `HTTP ${status} 服务端异常` };
  }
  if (status >= 400) {
    return { kind: 'transient', retryable: false, message: `HTTP ${status} 请求失败` };
  }
  return { kind: 'transient', retryable: false, message: `HTTP ${status}` };
}

export function parseError(message: string, options: QzoneApiErrorOptions = {}): QzoneApiError {
  return new QzoneApiError('parse', message, { retryable: false, ...options });
}

export function abortError(message = '请求已取消', cause?: unknown): QzoneApiError {
  return new QzoneApiError('aborted', message, { retryable: false, cause });
}
