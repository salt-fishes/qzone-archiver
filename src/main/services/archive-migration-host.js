/**
 * 档案迁移主机（主进程）
 *
 * 职责：
 *  - 按次启动 utilityProcess 执行旧档案预览/迁移（核心在 src/main/utility/archive-migrator-worker.mjs）
 *  - 同一时间只允许一个迁移任务，避免并发写同一档案
 *  - 返回结构化结果，不向渲染层抛堆栈
 */
import * as electron from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { logger as defaultLogger } from './logger.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const ARCHIVE_MIGRATOR_WORKER_PATH = path.join(
  __dirname,
  '../utility/archive-migrator-worker.mjs'
);
const DEFAULT_TIMEOUT_MS = 10 * 60 * 1000;

/**
 * @param {{
 *   spawnWorker?: () => object,
 *   log?: { info?: Function, warn?: Function, error?: Function },
 *   timeoutMs?: number
 * }} [deps]
 */
export function createArchiveMigrationHost(deps = {}) {
  const log = deps.log || defaultLogger;
  const timeoutMs =
    Number(deps.timeoutMs) > 0 ? Number(deps.timeoutMs) : DEFAULT_TIMEOUT_MS;
  const spawnWorker =
    deps.spawnWorker ||
    (() => {
      const up = electron.utilityProcess;
      if (!up || typeof up.fork !== 'function') {
        throw new Error('Electron utilityProcess 不可用');
      }
      return up.fork(ARCHIVE_MIGRATOR_WORKER_PATH, [], {
        serviceName: 'qzone-archive-migrator',
        stdio: 'pipe',
      });
    });

  let busy = false;
  let seq = 0;
  let activeWorker = null;
  let activeCancel = null;

  function request(action, root) {
    return new Promise((resolve) => {
      let worker;
      try {
        worker = spawnWorker();
      } catch (error) {
        resolve({ ok: false, error: `迁移进程启动失败：${error?.message || error}` });
        return;
      }
      activeWorker = worker;
      const id = ++seq;
      let settled = false;
      let timer = null;

      const cleanup = () => {
        if (timer) clearTimeout(timer);
        timer = null;
        try {
          worker.removeListener?.('spawn', onSpawn);
          worker.removeListener?.('message', onMessage);
          worker.removeListener?.('exit', onExit);
          worker.removeListener?.('error', onError);
        } catch {
          /* ignore */
        }
        if (activeWorker === worker) activeWorker = null;
        activeCancel = null;
        try {
          worker.kill?.();
        } catch {
          /* ignore */
        }
      };

      const finish = (value) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(value);
      };

      const fail = (message) => finish({ ok: false, error: message });
      activeCancel = () => fail('迁移任务已取消');

      const onSpawn = () => {
        if (settled) return;
        try {
          worker.postMessage({ id, action, root });
        } catch (error) {
          fail(`发送迁移请求失败：${error?.message || error}`);
        }
      };

      const onMessage = (message) => {
        if (settled || !message || typeof message !== 'object') return;
        if (message.id !== id) return;
        if (!message.ok) {
          fail(message.error?.message || '迁移进程返回失败');
          return;
        }
        finish({ ok: true, result: message.result });
      };

      const onExit = (code) => {
        if (settled) return;
        log.warn?.(`[archive-migrator] 迁移进程退出 code=${code}`);
        fail(`迁移进程异常退出（code ${code}）`);
      };

      const onError = (error) => {
        if (settled) return;
        log.warn?.(`[archive-migrator] 迁移进程错误：${error?.message || error}`);
      };

      worker.on('spawn', onSpawn);
      worker.on('message', onMessage);
      worker.on('exit', onExit);
      worker.on('error', onError);
      if (worker.stdout && typeof worker.stdout.on === 'function') {
        worker.stdout.on('data', (chunk) => {
          const line = String(chunk || '').trim();
          if (line) log.warn?.(`[archive-migrator-worker] ${line.slice(0, 2000)}`);
        });
      }
      if (worker.stderr && typeof worker.stderr.on === 'function') {
        worker.stderr.on('data', (chunk) => {
          const line = String(chunk || '').trim();
          if (line) log.warn?.(`[archive-migrator-worker] ${line.slice(0, 2000)}`);
        });
      }
      timer = setTimeout(
        () => fail(`迁移处理超时（${Math.round(timeoutMs / 60000)} 分钟）`),
        timeoutMs
      );
    });
  }

  async function run(action, root) {
    if (busy) return { ok: false, error: '已有迁移任务正在进行中，请稍候' };
    busy = true;
    try {
      return await request(action, root);
    } finally {
      busy = false;
    }
  }

  function dispose() {
    try {
      activeCancel?.();
    } catch {
      /* ignore */
    }
    try {
      activeWorker?.kill?.();
    } catch {
      /* ignore */
    }
    activeWorker = null;
  }

  return { run, dispose, isBusy: () => busy };
}

/** 生产单例 */
export const archiveMigrationHost = createArchiveMigrationHost();
