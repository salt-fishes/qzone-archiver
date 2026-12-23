/**
 * 统一传输层（Node fetch / 可注入 fetch）
 *
 * 特性：
 *  - 每次尝试独立超时 + 整条请求链总预算；
 *  - 可中断退避（AbortSignal）；
 *  - HTTP 状态 / 业务 code / 解析错误统一分类；
 *  - 按 Retry-After 与指数退避重试，永久错误快速失败；
 *  - 响应按字节读取后按字符集解码（兼容 gb2312/gb18030 日志详情）。
 */

import {
  QzoneApiError,
  abortError,
  classifyBusinessCode,
  classifyHttpStatus,
  extractBusinessInfo,
  isQzoneApiError,
} from './errors.ts';
import { decodeAndParse } from './parse/index.ts';
import type { ResponseKind } from './types.ts';

export type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

export interface RetryEvent {
  attempt: number;
  maxAttempts: number;
  remaining: number;
  delayMs: number;
  error: QzoneApiError;
}

export interface TransportOptions {
  fetch?: FetchLike;
  timeoutMs?: number;
  totalBudgetMs?: number;
  retries?: number;
  retryBaseMs?: number;
  retryMaxMs?: number;
  maxRetryAfterMs?: number;
  retryOnParse?: boolean;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  now?: () => number;
  signal?: AbortSignal;
  onRetry?: (event: RetryEvent) => void;
  defaultHeaders?: Record<string, string>;
}

export interface TransportRequest {
  url: string;
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  body?: string;
  responseKind: ResponseKind;
  charset?: string;
  endpointId?: string;
}

export interface TransportResult<T = unknown> {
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

const DEFAULTS = {
  timeoutMs: 30_000,
  totalBudgetMs: 120_000,
  retries: 3,
  retryBaseMs: 2_000,
  retryMaxMs: 15_000,
  maxRetryAfterMs: 60_000,
  retryOnParse: false,
};

function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  const wait = Math.max(0, Number(ms) || 0);
  if (!signal) return new Promise((resolve) => setTimeout(resolve, wait));
  if (signal.aborted) return Promise.reject(abortError(signal.reason));
  return new Promise((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const cleanup = () => {
      if (timer) clearTimeout(timer);
      timer = null;
      signal.removeEventListener('abort', onAbort);
    };
    const onAbort = () => {
      cleanup();
      reject(abortError('请求在退避期间被取消', signal.reason));
    };
    timer = setTimeout(() => {
      cleanup();
      resolve();
    }, wait);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

function isAbortLike(error: unknown): boolean {
  return (
    !!error &&
    typeof error === 'object' &&
    ((error as { name?: string }).name === 'AbortError' ||
      (error as { code?: string }).code === 'ABORT_ERR')
  );
}

function errorMessageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

export class QzoneTransport {
  readonly options: TransportOptions;

  constructor(options: TransportOptions = {}) {
    this.options = { ...options };
  }

  private resolveOptions(override?: TransportOptions): Required<Omit<TransportOptions, 'signal' | 'onRetry' | 'fetch' | 'sleep' | 'now' | 'defaultHeaders'>> &
    TransportOptions {
    const merged: TransportOptions = { ...this.options, ...override };
    return {
      ...merged,
      timeoutMs: merged.timeoutMs && merged.timeoutMs > 0 ? merged.timeoutMs : DEFAULTS.timeoutMs,
      totalBudgetMs:
        merged.totalBudgetMs && merged.totalBudgetMs > 0
          ? merged.totalBudgetMs
          : DEFAULTS.totalBudgetMs,
      retries:
        merged.retries !== undefined && Number.isFinite(merged.retries)
          ? Math.max(0, Math.floor(merged.retries))
          : DEFAULTS.retries,
      retryBaseMs:
        merged.retryBaseMs !== undefined && merged.retryBaseMs >= 0
          ? merged.retryBaseMs
          : DEFAULTS.retryBaseMs,
      retryMaxMs:
        merged.retryMaxMs && merged.retryMaxMs > 0 ? merged.retryMaxMs : DEFAULTS.retryMaxMs,
      maxRetryAfterMs:
        merged.maxRetryAfterMs && merged.maxRetryAfterMs > 0
          ? merged.maxRetryAfterMs
          : DEFAULTS.maxRetryAfterMs,
      retryOnParse: merged.retryOnParse ?? DEFAULTS.retryOnParse,
    };
  }

  async execute<T = unknown>(
    request: TransportRequest,
    overrideOptions?: TransportOptions,
  ): Promise<TransportResult<T>> {
    const options = this.resolveOptions(overrideOptions);
    const fetchImpl = options.fetch ?? (globalThis.fetch as FetchLike | undefined);
    if (typeof fetchImpl !== 'function') {
      throw new QzoneApiError('transient', '当前运行环境没有可用的 fetch', { retryable: false });
    }
    const sleep = options.sleep ?? defaultSleep;
    const now = options.now ?? Date.now;
    const signal = options.signal;
    const startedAt = now();
    const maxAttempts = options.retries + 1;
    let attempt = 0;
    let lastError: QzoneApiError | null = null;

    const checkBudget = () => {
      if (now() - startedAt <= options.totalBudgetMs) return;
      throw new QzoneApiError(
        'transient',
        `请求总预算超时（${Math.round(options.totalBudgetMs / 1000)}s）`,
        {
          endpointId: request.endpointId,
          retryable: false,
          details: { budgetExceeded: true },
        },
      );
    };

    while (attempt < maxAttempts) {
      if (signal?.aborted) throw abortError('请求已取消', signal.reason);
      checkBudget();
      attempt += 1;

      try {
        const result = await this.attemptOnce<T>(request, {
          fetchImpl,
          timeoutMs: options.timeoutMs,
          signal,
          now,
          startedAt,
        });
        return { ...result, attempts: attempt };
      } catch (error) {
        const apiError = this.normalizeError(error, request);
        if (apiError.kind === 'aborted') throw apiError;
        lastError = apiError;
        const parseAllowed = apiError.kind !== 'parse' || options.retryOnParse;
        const withinAttempts = attempt < maxAttempts;
        const budgetLeft = options.totalBudgetMs - (now() - startedAt);
        if (!apiError.retryable || !parseAllowed || !withinAttempts || budgetLeft <= 0) {
          throw apiError;
        }
        let delayMs = Math.min(options.retryMaxMs, options.retryBaseMs * 2 ** (attempt - 1));
        if (apiError.retryAfterMs && apiError.retryAfterMs > 0) {
          delayMs = Math.max(delayMs, Math.min(options.maxRetryAfterMs, apiError.retryAfterMs));
        }
        if (delayMs > budgetLeft) throw apiError;
        options.onRetry?.({
          attempt,
          maxAttempts,
          remaining: maxAttempts - attempt,
          delayMs,
          error: apiError,
        });
        try {
          await sleep(delayMs, signal);
        } catch (sleepError) {
          if (signal?.aborted || isAbortLike(sleepError)) {
            throw abortError('请求在退避期间被取消', signal?.reason ?? sleepError);
          }
          throw sleepError;
        }
      }
    }

    throw lastError ?? new QzoneApiError('transient', '请求失败', { endpointId: request.endpointId });
  }

  private normalizeError(error: unknown, request: TransportRequest): QzoneApiError {
    if (isQzoneApiError(error)) return error;
    if (isAbortLike(error)) {
      return abortError('请求已取消', error);
    }
    return new QzoneApiError('transient', `网络请求失败：${errorMessageOf(error)}`, {
      endpointId: request.endpointId,
      retryable: true,
      cause: error,
    });
  }

  private async attemptOnce<T>(
    request: TransportRequest,
    ctx: {
      fetchImpl: FetchLike;
      timeoutMs: number;
      signal?: AbortSignal;
      now: () => number;
      startedAt: number;
    },
  ): Promise<Omit<TransportResult<T>, 'attempts'>> {
    const controller = new AbortController();
    let timedOut = false;
    const onTimeout = () => {
      timedOut = true;
      controller.abort(new Error('timeout'));
    };
    const timer = setTimeout(onTimeout, ctx.timeoutMs);
    const onExternalAbort = () => controller.abort(ctx.signal?.reason);
    if (ctx.signal) {
      if (ctx.signal.aborted) {
        clearTimeout(timer);
        throw abortError('请求已取消', ctx.signal.reason);
      }
      ctx.signal.addEventListener('abort', onExternalAbort, { once: true });
    }

    try {
      let response: Response;
      try {
        response = await ctx.fetchImpl(request.url, {
          method: request.method ?? 'GET',
          headers: request.headers,
          body: request.body,
          redirect: 'manual',
          signal: controller.signal,
        });
      } catch (error) {
        if (ctx.signal?.aborted) throw abortError('请求已取消', ctx.signal.reason);
        if (timedOut) {
          throw new QzoneApiError(
            'transient',
            `请求超时（${Math.round(ctx.timeoutMs / 1000)}s 未完成）`,
            {
              endpointId: request.endpointId,
              retryable: true,
              details: { timeout: true },
              cause: error,
            },
          );
        }
        throw new QzoneApiError('transient', `网络请求失败：${errorMessageOf(error)}`, {
          endpointId: request.endpointId,
          retryable: true,
          cause: error,
        });
      }

      let bytes: Uint8Array;
      try {
        bytes = new Uint8Array(await response.arrayBuffer());
      } catch (error) {
        if (ctx.signal?.aborted) throw abortError('请求已取消', ctx.signal.reason);
        if (timedOut) {
          throw new QzoneApiError(
            'transient',
            `请求超时（${Math.round(ctx.timeoutMs / 1000)}s 未完成）`,
            {
              endpointId: request.endpointId,
              retryable: true,
              details: { timeout: true },
              cause: error,
            },
          );
        }
        throw new QzoneApiError('transient', `读取响应失败：${errorMessageOf(error)}`, {
          endpointId: request.endpointId,
          retryable: true,
          cause: error,
        });
      }

      const status = response.status;
      const contentType = response.headers.get('content-type') || undefined;

      if (status < 200 || status >= 300) {
        let bodyPreview = '';
        try {
          bodyPreview = new TextDecoder('utf-8', { fatal: false })
            .decode(bytes.subarray(0, 4096))
            .slice(0, 4000);
        } catch {
          bodyPreview = '';
        }
        const http = classifyHttpStatus(status, { headers: response.headers, body: bodyPreview });
        throw new QzoneApiError(http.kind, http.message, {
          httpStatus: status,
          endpointId: request.endpointId,
          retryable: http.retryable,
          retryAfterMs: http.retryAfterMs,
          details: {
            ...(http.waf ? { waf: true } : {}),
            bytes: bytes.length,
            contentType,
          },
        });
      }

      let parsed: ReturnType<typeof decodeAndParse<T>>;
      try {
        parsed = decodeAndParse<T>(bytes, {
          responseKind: request.responseKind,
          charset: request.charset,
          contentType,
        });
      } catch (error) {
        if (isQzoneApiError(error)) {
          throw new QzoneApiError(error.kind, error.message, {
            endpointId: request.endpointId,
            httpStatus: status,
            retryable: false,
            cause: error.cause ?? error,
            details: { ...(error.details ?? {}), bytes: bytes.length, contentType },
          });
        }
        throw new QzoneApiError('parse', '响应解析失败', {
          endpointId: request.endpointId,
          httpStatus: status,
          retryable: false,
          cause: error,
          details: { bytes: bytes.length, contentType },
        });
      }

      const business = extractBusinessInfo(parsed.data);
      if (business && business.code !== 0) {
        const classified = classifyBusinessCode(
          business.code,
          business.message,
          business.subcode,
        );
        if (classified) {
          throw new QzoneApiError(classified.kind, classified.message, {
            code: business.code,
            subcode: business.subcode,
            httpStatus: status,
            endpointId: request.endpointId,
            retryable: classified.retryable,
            details: { matchedBy: classified.matchedBy, bytes: bytes.length, contentType },
          });
        }
      }

      return {
        status,
        responseKind: request.responseKind,
        data: parsed.data,
        raw: parsed.raw,
        bytes: bytes.length,
        charset: parsed.charset,
        contentType,
        durationMs: ctx.now() - ctx.startedAt,
      };
    } finally {
      clearTimeout(timer);
      ctx.signal?.removeEventListener('abort', onExternalAbort);
    }
  }
}
