/**
 * Utility Process 内核调用处理器（纯函数、可单测）
 *
 * 主进程把 Electron session Cookie 传入 → 这里构造内核鉴权上下文 → QzoneClient.call。
 * 返回结构：
 *   成功：{ id, ok:true, status, data, bytes, durationMs, attempts, responseKind, charset }
 *   失败：{ id, ok:false, error:{ kind, message, code?, subcode?, httpStatus?, retryable, retryAfterMs?, details? } }
 * 不返回 Cookie、不返回错误堆栈；data 为内核解析后的结构化对象。
 */

import {
  QzoneApiError,
  QzoneClient,
  createAuthContext,
  isEndpointId,
  isQzoneApiError,
  resolveEndpointByUrl,
} from '../../api-kernel/index.ts';

const TRANSPORT_OPTION_KEYS = [
  'timeoutMs',
  'totalBudgetMs',
  'retries',
  'retryBaseMs',
  'retryMaxMs',
  'maxRetryAfterMs',
  'retryOnParse',
];

function sanitizeParams(params) {
  return params && typeof params === 'object' && !Array.isArray(params) ? { ...params } : {};
}

/** 旧调用可能把查询串直接拼在 URL 上：并入 params，但不覆盖调用方显式参数 */
function mergeUrlQueryIntoParams(rawUrl, params) {
  try {
    const parsed = new URL(rawUrl);
    if (!parsed.search) return params;
    const merged = { ...params };
    for (const [key, value] of parsed.searchParams) {
      if (!Object.prototype.hasOwnProperty.call(merged, key)) merged[key] = value;
    }
    return merged;
  } catch {
    return params;
  }
}

function sanitizeTransportOptions(options) {
  const out = {};
  if (!options || typeof options !== 'object' || Array.isArray(options)) return out;
  for (const key of TRANSPORT_OPTION_KEYS) {
    const value = options[key];
    if (value === undefined || value === null) continue;
    if (key === 'retryOnParse') {
      out[key] = !!value;
    } else if (Number.isFinite(Number(value))) {
      out[key] = Number(value);
    }
  }
  return out;
}

function serializeError(error) {
  const apiError = isQzoneApiError(error)
    ? error
    : new QzoneApiError('transient', error instanceof Error ? error.message : String(error), {
        retryable: false,
      });
  const details = apiError.details && typeof apiError.details === 'object' ? apiError.details : undefined;
  return {
    kind: apiError.kind,
    message: apiError.message,
    ...(apiError.code !== undefined ? { code: apiError.code } : {}),
    ...(apiError.subcode !== undefined ? { subcode: apiError.subcode } : {}),
    ...(apiError.httpStatus !== undefined ? { httpStatus: apiError.httpStatus } : {}),
    retryable: apiError.retryable,
    ...(apiError.retryAfterMs !== undefined ? { retryAfterMs: apiError.retryAfterMs } : {}),
    ...(details ? { details } : {}),
  };
}

/**
 * @param {object} message 主进程下发的调用消息
 * @param {{ fetch?: Function }} [deps] 测试可注入 fetch
 */
export async function handleApiCall(message = {}, deps = {}) {
  const id = message && message.id !== undefined ? message.id : null;
  try {
    const rawUrl = String((message && message.url) || '').trim();
    let endpointId = String((message && message.endpointId) || '').trim();
    if (!isEndpointId(endpointId) && rawUrl) {
      const resolved = resolveEndpointByUrl(rawUrl);
      if (resolved && isEndpointId(resolved.id)) endpointId = resolved.id;
    }
    if (!isEndpointId(endpointId)) {
      throw new QzoneApiError('transient', `未知端点：${rawUrl || endpointId}`, {
        retryable: false,
        code: 'UNKNOWN_ENDPOINT',
      });
    }
    const cookieHeader = String((message && message.cookieHeader) || '').trim();
    if (!cookieHeader) {
      throw new QzoneApiError('auth', '尚未登录 QQ 空间（缺少 Cookie）', { retryable: false });
    }
    const auth = createAuthContext({
      cookieHeader,
      ...(message && message.targetUin !== undefined ? { targetUin: message.targetUin } : {}),
      ...(message && message.qzonetoken !== undefined ? { qzonetoken: message.qzonetoken } : {}),
      ...(message && message.route !== undefined ? { route: message.route } : {}),
    });
    const transport = sanitizeTransportOptions(message && message.options);
    const client = new QzoneClient({
      auth,
      transport: deps.fetch ? { ...transport, fetch: deps.fetch } : transport,
    });
    const params = mergeUrlQueryIntoParams(rawUrl, sanitizeParams(message && message.params));
    const includeRaw = !!(message && message.includeRaw === true);
    const result = await client.call(endpointId, params);
    return {
      id,
      ok: true,
      status: result.status,
      data: result.data,
      ...(includeRaw ? { raw: typeof result.raw === 'string' ? result.raw : '' } : {}),
      bytes: result.bytes,
      durationMs: result.durationMs,
      attempts: result.attempts,
      responseKind: result.responseKind,
      charset: result.charset,
    };
  } catch (error) {
    return {
      id,
      ok: false,
      error: serializeError(error),
    };
  }
}
