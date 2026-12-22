/**
 * 引擎桥（主进程）：负责
 *  1. 引擎窗口脚本注入（顺序加载五层 + 适配器 + runner）
 *  2. __engineCommands 命令路由（start/pause/resume/cancel/getLoginStatus）
 *  3. 引擎 IPC 的 FS/存储路径映射（Filer 虚拟路径 → 目标目录真实路径）
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { session } from 'electron';
import { windows } from '../windows.js';
import { ENGINE_DIR } from '../paths.js';
import { assertWithin } from './path-guard.js';
import { logger } from './logger.js';
import { PushChannels } from '../../shared/ipc-contract.mjs';
import { TASK_TIMEOUTS } from '../../shared/task-protocol.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** 模块清单契约（P1-4 单一来源：config.js 注入前先置 window.QZONE_MODULES） */
const MODULES_JSON_PATH = path.resolve(__dirname, '../../shared/modules.json');

/** 引擎隔离世界 ID（与 preload engine-bridge.cjs 保持一致） */
export const ENGINE_WORLD_ID = 100;

/**
 * 在引擎窗口隔离世界执行 JS（引擎命名空间 QZonePlatform/API/__engineCommands 均在该世界）
 * @param {Electron.WebContents} wc
 * @param {string} code
 * @param {{ returnValue?: boolean }} [opts] returnValue=true 时不追加 ;void 0;，保留末值（Promise 会被等待并返回），用于需要取回结果的命令
 */
function execInEngine(wc, code, opts = {}) {
  const src = opts.returnValue ? code : code + '\n;void 0;';
  // 追加 ;void 0; 抑制 executeJavaScript 返回脚本末值（部分脚本末值为不可克隆对象会报错）
  return wc.executeJavaScriptInIsolatedWorld(
    ENGINE_WORLD_ID,
    [{ code: src }],
    true
  );
}

/** v5.5 M0：pause/resume/cancel 等控制命令的执行超时——引擎节流/挂死时命令不能无限等 ack */
const COMMAND_TIMEOUT_MS = 15_000;
/** v6：协议里的 ack 超时真正生效（pause 2s / resume 2s / cancel 3s） */
function commandTimeout(name) {
  if (name === 'pause') return TASK_TIMEOUTS.pauseMs;
  if (name === 'resume') return TASK_TIMEOUTS.resumeMs;
  if (name === 'cancel') return TASK_TIMEOUTS.cancelMs;
  return COMMAND_TIMEOUT_MS;
}

/** 注入顺序（依赖关系：适配器 → 运行时库 → 基础工具 → 五层 → runner） */export const ENGINE_SCRIPTS = [
  'desktop-adapters.js',
  'vendor/jquery/jquery.min.js',
  'vendor/lodash/lodash.min.js',
  'vendor/json/json5.min.js', // v5.6.2：toJson 脏 JSON 兜底（JSON5.parse）
  'vendor/json/jsonrepair.min.js', // v5.6.2：toJson 脏 JSON 兜底（JSONRepair.jsonrepair）
  'vendor/turndown/turndown.js',
  'vendor/template/template.js',
  'vendor/sheetjs/xlsx.lite.js',
  'utils.js',
  'config.js',
  'module-error.js', // P2-5：模块级错误协议，须先于 modules/* 注入
  'emoticons.js',
  'templates-compiled.js',
  // P2-1：api.js 拆分为基础层 + 模块接口层 + 装配器（逐字搬迁，注入顺序见架构改造计划 §4.1）
  'api/rest-urls.js',
  'api/request.js',
  'api/network.js',
  'api/fs-utils.js',
  'api/utils.js',
  'api/common.js',
  'api/modules/blogs.js',
  'api/modules/diaries.js',
  'api/modules/friends.js',
  'api/modules/messages.js',
  'api/modules/boards.js',
  'api/modules/photos.js',
  'api/modules/videos.js',
  'api/modules/favorites.js',
  'api/modules/shares.js',
  'api/modules/visitors.js',
  'api/modules/statistics.js',
  'api.js',
  'collectors/index.js',
  'collectors/base.js',
  'collectors/messages.js',
  'collectors/blogs.js',
  'collectors/diaries.js',
  'collectors/boards.js',
  'collectors/favorites.js',
  'collectors/photos.js',
  'collectors/videos.js',
  'collectors/visitors.js',
  'collectors/friends.js',
  'collectors/shares.js',
  'collectors/common.js',
  'repos/index.js',
  'repos/writer.js',
  'repos/incremental.js',
  'repos/modules/messages.js',
  'repos/modules/favorites.js',
  'repos/modules/shares.js',
  'repos/modules/friends.js', // P2-3：好友仓库（initGroupName/getFriendsTime/isNewItem）
  'repos/modules/photos.js', // P2-3：相册仓库（getAlbumById/getPhotosByAlbumId/isNewAlbum/isNewItem）
  'exporters/index.js',
  'exporters/common.js',
  'exporters/messages.js',
  'exporters/blogs.js',
  'exporters/diaries.js',
  'exporters/boards.js',
  'exporters/favorites.js',
  'exporters/photos.js',
  'exporters/videos.js',
  'exporters/visitors.js',
  'exporters/friends.js',
  'exporters/shares.js',
  'packagers/links.js',
  'packagers/manifest.js',
  'modules/common.js',
  'modules/messages.js',
  'modules/blogs.js',
  'modules/diaries.js',
  'modules/photos.js',
  'modules/videos.js',
  'modules/boards.js',
  'modules/favorites.js',
  'modules/shares.js',
  'modules/friends.js',
  'modules/visitors.js',
  'tasks/state.js',
  'tasks/task-context.js',
  'tasks/progress.js',
  'tasks/downloader.js',
  'tasks/plan-executor.js',
  'tasks/orchestrator.js',
  'desktop-runner.js',
];

/**
 * 任务上下文注册表（P5.2 §7.2）：taskId → { taskId, targetDir, config, modules }
 *
 * 替换原全局 activeBackup 单例：服务层不再有「单活跃任务」假设，
 * fs 映射 / 下载 enqueue / notify 路由均可按 taskId 取上下文（为多任务铺路）。
 * v1 仍限制单活跃任务（状态机拒绝并发 prepare + activeTaskId 指向最近注册的任务）。
 */
const taskContexts = new Map();
let activeTaskId = null;

/** 注册/刷新任务上下文，并将其置为活跃任务 */
export function registerTaskContext(ctx) {
  taskContexts.set(ctx.taskId, { ...ctx });
  activeTaskId = ctx.taskId;
}

/** 按 taskId 取上下文（不存在的 taskId 返回 null） */
export function getTaskContext(taskId) {
  const ctx = taskContexts.get(taskId);
  return ctx ? { ...ctx } : null;
}

/** 当前活跃任务上下文（v1 语义：fs 映射 / enqueue 印章的默认取值） */
export function getActiveTaskContext() {
  return getTaskContext(activeTaskId);
}

/** 终态清理：移除任务上下文；taskId 缺省时清理活跃任务 */
export function dropTaskContext(taskId) {
  const id = taskId ?? activeTaskId;
  taskContexts.delete(id);
  if (activeTaskId === id) activeTaskId = null;
}

/**
 * Filer 虚拟路径 → 目标目录真实路径
 * '/QQ空间备份_uin/xxx' → targetDir/xxx（桌面版一段式：目标文件夹即备份根目录）
 * 路径规范化与越界拒绝统一收敛到 path-guard（P5.1 §7.1）
 */
export function resolveEnginePath(rawPath) {
  const ctx = getActiveTaskContext();
  if (!ctx?.targetDir) {
    throw new Error('备份目标目录未设置（请先 backup:start）');
  }
  return assertWithin(ctx.targetDir, rawPath, { stripFilerRoot: true });
}

export const engineBridge = {
  ready: false,
  /** v5.5 M1：引擎协议版本（inject 后从 __engineCommands.v 读取；0=未知） */
  protocolVersion: 0,
  /** 注入全部引擎脚本到引擎窗口 */
  async inject() {
    const wc = windows.engine?.webContents;
    if (!wc || wc.isDestroyed()) {
      throw new Error('引擎窗口不存在');
    }
    for (const rel of ENGINE_SCRIPTS) {
      // P1-4：config.js 消费的模块清单由 main 从 shared/modules.json 注入（先于 config.js 执行）
      if (rel === 'config.js') {
        const modulesJson = JSON.stringify(JSON.parse(fs.readFileSync(MODULES_JSON_PATH, 'utf8')));
        await execInEngine(wc, `window.QZONE_MODULES = ${modulesJson};`);
      }
      const file = path.join(ENGINE_DIR, rel);
      const code = fs.readFileSync(file, 'utf8');
      try {
        await execInEngine(wc, code);
      } catch (e) {
        console.error(`[engine-bridge] 注入失败: ${rel}`, e);
        throw e;
      }
    }
    this.ready = true;
    // v5.5 M1：握手版本（旧引擎无 v → 0；start 会因收不到 started 而超时）
    try {
      const v = await execInEngine(wc, 'window.__engineCommands && window.__engineCommands.v', {
        returnValue: true,
      });
      this.protocolVersion = Number(v) || 0;
    } catch {
      this.protocolVersion = 0;
    }
    sendToUi(PushChannels.backupStateChanged, { state: 'engine-ready', message: '引擎已就绪' });
  },

  /** 执行一段引擎侧 JS（隔离世界；returnValue=true 时返回末值/Promise 结果；timeoutMs 可选超时） */
  async exec(code, opts = {}) {
    const wc = windows.engine?.webContents;
    if (!wc || wc.isDestroyed()) {
      throw new Error('引擎窗口不存在');
    }
    const p = execInEngine(wc, code, opts);
    if (!opts.timeoutMs) return p;
    // 超时竞速：迟到拒绝不再上抛（避免 unhandled rejection），首个 settle 结果为准
    p.catch(() => {});
    return Promise.race([
      p,
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error(`引擎命令执行超时（${Math.round(opts.timeoutMs / 1000)}s）`)), opts.timeoutMs)
      ),
    ]);
  },

  /**
   * v5.5 M0：执行 __engineCommands 控制命令（pause/resume/cancel）。
   * 命令面缺失时明确抛错——此前 `window.__engineCommands && ...` 静默返回 undefined，
   * 调用方误以为已下发（pause/resume ack 假成功），任务状态与引擎实际状态脱节。
   */
  async command(name, argJson = '') {
    const wc = windows.engine?.webContents;
    if (!wc || wc.isDestroyed()) {
      throw new Error('引擎窗口不存在');
    }
    return this.exec(
      `window.__engineCommands ? window.__engineCommands.${name}(${argJson}) : (() => { throw new Error('引擎任务层未就绪（__engineCommands 缺失），请确认已登录 QQ 空间') })()`,
      { returnValue: true, timeoutMs: commandTimeout(name) }
    );
  },

  /** 启动备份（runner.__engineCommands.start）；targetUin 为可选他人模式参数（v4.6 只增） */
  async start({ taskId, config, modules, targetDir, targetUin, resumeFrom }) {
    registerTaskContext({ taskId, config, modules, targetDir });
    const payload = { taskId, config: config || null, modules: modules || [], targetDir, targetUin: targetUin || undefined, resumeFrom: resumeFrom || undefined };
    // 守卫：__engineCommands 缺失时明确报错，避免静默失败导致 UI 卡 0%
    return this.exec(
      `window.__engineCommands ? window.__engineCommands.start(${JSON.stringify(payload)}) : (() => { throw new Error('引擎任务层未就绪，请确认已登录 QQ 空间') })()`
    );
  },

  pause() {
    return this.command('pause');
  },
  resume() {
    return this.command('resume');
  },
  cancel() {
    return this.command('cancel');
  },
  getLoginStatus() {
    return this.exec('window.__engineCommands ? window.__engineCommands.getLoginStatus() : null', { returnValue: true });
  },

  /** 读取引擎窗口 session cookie（httpOnly 也可读） */
  async getCookie(name) {
    const wc = windows.engine?.webContents;
    if (wc && !wc.isDestroyed()) {
      const cookies = await wc.session.cookies.get({
        url: 'https://user.qzone.qq.com',
        name,
      });
      return cookies[0]?.value || '';
    }
    // §B/R2 按需创建：引擎窗不存在时直接读持久化 partition——
    // 登录态检测不依赖窗口生命周期（冷启动未建窗也能发现已登录）
    try {
      const cookies = await session.fromPartition('persist:qzone').cookies.get({
        url: 'https://user.qzone.qq.com',
        name,
      });
      return cookies[0]?.value || '';
    } catch {
      return '';
    }
  },
};

/** 向主 UI 窗口推送事件 */
export function sendToUi(channel, payload) {
  const main = windows.main;
  if (main && !main.isDestroyed()) {
    main.webContents.send(channel, payload);
  }
}

/**
 * §B：引擎状态统一广播——窗口 closed/崩溃/加载失败/注入成功都走这里，
 * 同时归位 engineBridge.ready（可观测主路径不依赖任何窗口的事件监听时机）。
 * @param {'loading'|'ready'|'closed'|'crashed'} state
 * @param {string} [reason] 失败/断开原因（UI 展示与日志定位用）
 */
export function pushEngineStatus(state, reason) {
  if (state === 'ready') {
    engineBridge.ready = true;
  } else {
    engineBridge.ready = false;
  }
  sendToUi(PushChannels.engineStatusChanged, { state, ...(reason ? { reason } : {}) });
  logger.info(`[engine] 引擎状态：${state}${reason ? `（${reason}）` : ''}`);
}


