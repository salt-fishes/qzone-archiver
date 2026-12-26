/**
 * QZone API 主机（主进程）
 *
 * 职责：
 *  - 从 Electron session（persist:qzone）读取当前登录 Cookie（含 httpOnly）
 *  - 懒启动 utilityProcess 内核宿主（src/main/utility/api-worker.mjs）
 *  - 请求/响应按 id 关联、超时、进程崩溃清理与下次自动重启
 *
 * 安全：Cookie 只通过 child.postMessage 传给本机 utilityProcess；
 *      日志不打印 Cookie/参数/响应原文；错误统一结构化返回，不抛堆栈给渲染层。
 */

import * as electron from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { logger as defaultLogger } from './logger.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const API_WORKER_PATH = path.join(__dirname, '../utility/api-worker.mjs');
export const QZONE_COOKIE_URL = 'https://user.qzone.qq.com/';
const DEFAULT_CALL_TIMEOUT_MS = 150_000;
const TRANSPORT_OPTION_KEYS = [
  'timeoutMs',
  'totalBudgetMs',
  'retries',
  'retryBaseMs',
  'retryMaxMs',
  'maxRetryAfterMs',
  'retryOnParse',
];

function pickTransportOptions(options) {
  const out = {};
  if (!options || typeof options !== 'object' || Array.isArray(options)) return out;
  for (const key of TRANSPORT_OPTION_KEYS) {
    if (options[key] !== undefined && options[key] !== null) out[key] = options[key];
  }
  return out;
}

function transientResult(message, extra = {}) {
  return {
    ok: false,
    error: {
      kind: 'transient',
      message,
      retryable: false,
      ...extra,
    },
  };
}

function authResult(message) {
  return {
    ok: false,
    error: {
      kind: 'auth',
      message,
      retryable: false,
    },
  };
}

export function cookiesToHeader(cookies) {
  const byName = new Map();
  for (const cookie of Array.isArray(cookies) ? cookies : []) {
    if (!cookie || !cookie.name) continue;
    const name = String(cookie.name);
    if (byName.has(name)) continue;
    byName.set(name, cookie.value === undefined || cookie.value === null ? '' : String(cookie.value));
  }
  return [...byName.entries()].map(([name, value]) => `${name}=${value}`).join('; ');
}

export async function readQzoneCookieHeader(sessionLike) {
  if (!sessionLike || !sessionLike.cookies || typeof sessionLike.cookies.get !== 'function') {
    throw new Error('qzone session 不可用');
  }
  const cookies = await sessionLike.cookies.get({ url: QZONE_COOKIE_URL });
  return cookiesToHeader(cookies);
}

/**
 * @param {{
 *   readCookieHeader?: () => Promise<string>,
 *   spawnWorker?: () => object,
 *   session?: object,
 *   callTimeoutMs?: number,
 *   log?: { info?: Function, warn?: Function, error?: Function }
 * }} [deps]
 */
export function createQzoneApiHost(deps = {}) {
  const log = deps.log || defaultLogger;
  const callTimeoutMs =
    Number(deps.callTimeoutMs) > 0 ? Number(deps.callTimeoutMs) : DEFAULT_CALL_TIMEOUT_MS;
  const readCookieHeader =
    deps.readCookieHeader ||
    (async () => {
      const ses =
        deps.session ||
        (electron.session && electron.session.fromPartition
          ? electron.session.fromPartition('persist:qzone')
          : null);
      if (!ses) throw new Error('persist:qzone session 不可用');
      return readQzoneCookieHeader(ses);
    });
  const spawnWorker =
    deps.spawnWorker ||
    (() => {
      const up = electron.utilityProcess;
      if (!up || typeof up.fork !== 'function') {
        throw new Error('Electron utilityProcess 不可用');
      }
      return up.fork(API_WORKER_PATH, [], {
        serviceName: 'qzone-api-kernel',
        stdio: 'pipe',
      });
    });

  let worker = null;
  let workerReady = null;
  let seq = 0;
  let disposed = false;
  /** @type {Map<number, { resolve: Function, timer: any, endpointId: string }>} */
  const pending = new Map();

  function settleAllPending(result) {
    for (const [, entry] of pending) {
      clearTimeout(entry.timer);
      entry.resolve(result);
    }
    pending.clear();
  }

  function handleMessage(source, message) {
    if (source !== worker) return;
    if (!message || typeof message !== 'object') return;
    const entry = pending.get(message.id);
    if (!entry) return;
    pending.delete(message.id);
    clearTimeout(entry.timer);
    const { id: _id, ...result } = message;
    entry.resolve(result);
  }

  function handleExit(source, code) {
    if (source !== worker) return;
    worker = null;
    workerReady = null;
    if (!disposed) {
      log.warn?.(`[api-host] 内核进程退出 code=${code}，等待下次调用自动重启`);
      settleAllPending(
        transientResult('内核进程异常退出，请稍后重试', { details: { workerExit: code } }),
      );
    }
  }

  function attachWorker(w) {
    let spawned = false;
    const ready = new Promise((resolve, reject) => {
      const cleanup = () => {
        if (typeof w.removeListener === 'function') {
          w.removeListener('spawn', onSpawn);
          w.removeListener('exit', onExitBeforeSpawn);
        }
      };
      const onSpawn = () => {
        spawned = true;
        cleanup();
        resolve();
      };
      const onExitBeforeSpawn = (code) => {
        if (spawned) return;
        cleanup();
        reject(new Error(`内核进程启动失败（exit ${code}）`));
      };
      w.on('spawn', onSpawn);
      w.on('exit', onExitBeforeSpawn);
    });
    ready.catch(() => {});
    w.on('message', (message) => handleMessage(w, message));
    w.on('exit', (code) => handleExit(w, code));
    w.on('error', (error) => {
      if (disposed) return;
      log.warn?.(`[api-host] 内核进程错误：${error?.message || error}`);
    });
    if (w.stdout && typeof w.stdout.on === 'function') {
      w.stdout.on('data', (chunk) => {
        const line = String(chunk || '').trim();
        if (line) log.warn?.(`[api-worker] ${line.slice(0, 2000)}`);
      });
    }
    if (w.stderr && typeof w.stderr.on === 'function') {
      w.stderr.on('data', (chunk) => {
        const line = String(chunk || '').trim();
        if (line) log.warn?.(`[api-worker] ${line.slice(0, 2000)}`);
      });
    }
    return ready;
  }

  async function ensureWorker() {
    if (disposed) throw new Error('API 主机已停止');
    if (worker && workerReady) return workerReady;
    const w = spawnWorker();
    worker = w;
    workerReady = attachWorker(w);
    try {
      await workerReady;
    } catch (error) {
      if (worker === w) {
        worker = null;
        workerReady = null;
      }
      try {
        w.kill?.();
      } catch {
        /* ignore */
      }
      throw error;
    }
  }

  async function call(endpointId, params = {}, options = {}) {
    if (disposed) return transientResult('API 主机已停止');
    let cookieHeader;
    try {
      cookieHeader = String((await readCookieHeader()) || '').trim();
    } catch (error) {
      return transientResult(`读取登录 Cookie 失败：${error?.message || error}`);
    }
    if (!cookieHeader) return authResult('尚未登录 QQ 空间（缺少 Cookie）');

    try {
      await ensureWorker();
    } catch (error) {
      return transientResult(`内核进程启动失败：${error?.message || error}`);
    }
    if (!worker) return transientResult('内核进程不可用');

    const id = ++seq;
    const safeOptions =
      options && typeof options === 'object' && !Array.isArray(options) ? { ...options } : {};
    const rawUrl = typeof safeOptions.url === 'string' ? safeOptions.url.trim() : '';
    const payload = {
      type: 'call',
      id,
      endpointId: String(endpointId || ''),
      ...(rawUrl ? { url: rawUrl } : {}),
      params: params && typeof params === 'object' && !Array.isArray(params) ? params : {},
      options:
        safeOptions.transport && typeof safeOptions.transport === 'object'
          ? pickTransportOptions(safeOptions.transport)
          : pickTransportOptions(safeOptions),
      cookieHeader,
      ...(safeOptions.includeRaw === true ? { includeRaw: true } : {}),
      ...(safeOptions.targetUin !== undefined ? { targetUin: safeOptions.targetUin } : {}),
      ...(safeOptions.qzonetoken !== undefined ? { qzonetoken: safeOptions.qzonetoken } : {}),
      ...(safeOptions.route !== undefined ? { route: safeOptions.route } : {}),
    };

    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        if (!pending.has(id)) return;
        pending.delete(id);
        resolve(
          transientResult(`内核调用超时（${Math.round(callTimeoutMs / 1000)}s）`, {
            details: { timeout: true, endpointId: payload.endpointId },
          }),
        );
      }, callTimeoutMs);
      pending.set(id, { resolve, timer, endpointId: payload.endpointId });
      try {
        worker.postMessage(payload);
      } catch (error) {
        pending.delete(id);
        clearTimeout(timer);
        resolve(transientResult(`发送内核请求失败：${error?.message || error}`));
      }
    });
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    const w = worker;
    worker = null;
    workerReady = null;
    settleAllPending({
      ok: false,
      error: { kind: 'aborted', message: 'API 主机已停止', retryable: false },
    });
    try {
      w?.kill?.();
    } catch {
      /* ignore */
    }
  }

  function getSnapshot() {
    return {
      workerRunning: !!worker,
      pending: pending.size,
      disposed,
    };
  }

  return { call, dispose, getSnapshot };
}

/** 生产单例 */
export const qzoneApiHost = createQzoneApiHost();
