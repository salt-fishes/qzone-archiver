/**
 * backup IPC：备份任务 start/pause/resume/cancel/get-state
 * 编排由引擎侧 runner（__engineCommands.start）执行；主进程负责检查点持久化
 */
import { ipcMain, session } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { engineBridge, registerTaskContext, pushEngineStatus, sendToUi } from '../services/engine-bridge.js';
import { createEngineWindow, waitForEngineLoad } from '../windows.js';
import { readQzoneCookieHeader, qzoneApiHost } from '../services/qzone-api-host.js';
import { queryFriendsList, queryValidateTarget } from '../services/qzone-queries.js';
import { stateStore } from '../services/state-store.js';
import { taskRuntime } from '../services/task-runtime.js';
import { taskRunner } from '../services/task-runner.js';
import { engineClient } from '../services/engine-client.js';
import { backupStats } from '../services/backup-stats.js';
import { downloadManager } from '../services/download-manager.js';
import { avatarStore } from '../services/avatar-store.js';
import { logger } from '../services/logger.js';
import QZoneFields from '../../shared/qzone-fields.cjs';
import { Channels, PushChannels } from '../../shared/ipc-contract.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
/**
 * 内置表情库目录（assets/emoticons，打包时随 files 白名单分发）
 *
 * ⚠️ v4.7.5 修复：这里少写了一级 `..` —— 本文件位于 src/main/ipc，
 * `../../assets/emoticons` 会解析到 **src/assets/emoticons（不存在）**，
 * 正确目标是仓库根的 assets/emoticons（打包后 = app.asar/assets/emoticons）。
 * 后果曾经是：内置表情一个都没复制进备份产物，
 * 且 emoticons:get 永远返回 null（界面表情兜底链整条失效）。
 */
const EMOTICONS_DIR = path.resolve(__dirname, '../../../assets/emoticons');

/**
 * 将内置表情库复制到备份目录 Common/images/（表情无需网络下载，
 * 备份产物直接引用本地路径即可正常显示）
 *
 * 注意：引擎侧对"内置库命中"的 id 是**跳过下载**的（api/common.js addEmoticonDowanloadTask），
 * 所以这里是备份产物里内置表情的唯一来源，失败会直接表现为档案表情整批不显示。
 * @returns {number} 复制的表情数量
 */
export function copyBuiltinEmoticons(targetDir) {
  const manifestPath = path.join(EMOTICONS_DIR, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    // 曾经这里是静默 return 0，导致"表情没复制"这类问题很难查（v4.7.5 改为显式告警）
    logger.warn(`[backup] 内置表情库缺失，跳过复制：${manifestPath}`);
    return 0;
  }
  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch (e) {
    logger.warn(`[backup] 读取内置表情清单失败：${e?.message || e}`);
    return 0;
  }
  const outDir = path.join(targetDir, 'Common/images');
  fs.mkdirSync(outDir, { recursive: true });
  let count = 0;

  /**
   * v4.7.2：按目录实况复制（经典表情是 .gif，魔法表情多为 .png）。
   * 此前只找 e{id}.gif，导致 224 个 png 表情一个都没复制进备份目录，
   * 而档案里引用的正是这些文件 —— 导出档案的表情全部显示不出来。
   */
  const roster = {};
  for (const file of fs.readdirSync(path.join(EMOTICONS_DIR, 'qq'))) {
    const m = /^e(\d+)\.(gif|png|jpe?g)$/i.exec(file);
    if (m) roster[m[1]] = file;
  }
  for (const [id, fileName] of Object.entries(roster)) {
    const src = path.join(EMOTICONS_DIR, 'qq', fileName);
    if (!fs.existsSync(src)) continue;
    const dest = path.join(outDir, fileName);
    if (!fs.existsSync(dest)) {
      fs.copyFileSync(src, dest);
      count++;
    }
    /**
     * v4.7.5：档案 SPA 渲染表情时把扩展名写死成 `.gif`
     * （export-resources/spa-dist 内 `${O4}e${id}.gif`），而魔法表情内置文件的真实
     * 扩展名是 `.png` —— 只复制真实文件名，档案里 230 个魔法表情依旧全部取不到图。
     * 图片是按内容识别的（CDN 返回的 e327806"gif" 本身就是 PNG 字节），
     * 所以这里给非 .gif 的表情再补一份 `.gif` 字节拷贝，SPA 与静态模板两边都能取到。
     */
    if (path.extname(fileName).toLowerCase() !== '.gif') {
      const aliasDest = path.join(outDir, `e${id}.gif`);
      if (!fs.existsSync(aliasDest)) {
        fs.copyFileSync(src, aliasDest);
        count++;
      }
    }
  }
  if (count > 0) {
    logger.info(`[backup] 内置表情已复制 ${count} 个（含 png 魔法表情及其 .gif 别名）`);
  }

  for (const name of manifest.wx || []) {
    const src = path.join(EMOTICONS_DIR, 'wx', `${name}.png`);
    if (fs.existsSync(src)) {
      const dest = path.join(outDir, `${name}.png`);
      if (!fs.existsSync(dest)) {
        fs.copyFileSync(src, dest);
        count++;
      }
    }
  }
  return count;
}

/**
 * v4.7.4：内置表情 → data URL（渲染层按 id 取，避免相对路径加载失败）
 * 表情文件就在 assets/emoticons/qq（打包时随 files 白名单分发），
 * 这里负责找真实文件名（经典 .gif / 魔法 .png）并内联返回。
 */
function emoticonDataUrl(id) {
  const clean = QZoneFields.cleanUin(id);
  if (!clean) return null;
  for (const ext of ['gif', 'png', 'jpg', 'jpeg']) {
    const p = path.join(EMOTICONS_DIR, 'qq', `e${clean}.${ext}`);
    if (!fs.existsSync(p)) continue;
    try {
      const buf = fs.readFileSync(p);
      const mime =
        ext === 'png' ? 'image/png' : ext === 'gif' ? 'image/gif' : 'image/jpeg';
      return `data:${mime};base64,${buf.toString('base64')}`;
    } catch (e) {
      logger.warn(`[emoticons] 读取表情失败 ${p}: ${e?.message || e}`);
      return null;
    }
  }
  return null;
}

const TASK_PREFIX = 'task-';

/** 表情未命中日志去重（避免同 id 反复刷屏） */
const emoticonsLogged = new Set();

export function registerBackupIpc() {
  // targetUin（可选，v4.6 他人模式）：缺省/等于登录号 = 备份本人空间，行为与旧版完全一致
  ipcMain.handle(Channels.backup.start, async (event, { taskId, modules, config, targetDir, targetUin, targetNickname, targetLabel, resumeFrom }) => {
    logger.info(
      `[backup] 收到备份启动请求 taskId=${taskId || '（自动生成）'} modules=[${(modules || []).join(',') || '无'}] targetDir=${targetDir || '（未选）'}${targetUin ? ` target=${targetUin}` : ''}`
    );
    if (!engineBridge.ready) {
      logger.warn('[backup] 启动被拒：引擎未就绪');
      return { ok: false, error: '引擎未就绪' };
    }
    if (!targetDir) {
      logger.warn('[backup] 启动被拒：未选择目标目录');
      return { ok: false, error: '请先选择备份目标目录' };
    }
    const id = taskId || `${TASK_PREFIX}${Date.now()}`;
    // §K4：任务日志轨道起点——此后到终态的全流程事件流水写入 backup-<id>.log
    const tl = logger.task(id);
    tl.info(
      `任务开始 modules=[${(modules || []).join(',') || '无'}] targetDir=${targetDir}` +
        (targetUin ? ` target=${targetUin}` : '（本人空间）')
    );
    const ctx = {
      taskId: id,
      modules: modules || [],
      config: config || null,
      targetDir,
      targetUin: targetUin ? String(targetUin) : undefined,
      targetNickname: targetNickname || '',
      targetLabel: targetLabel || '',
      resumeFrom: resumeFrom || undefined,
    };
    registerTaskContext(ctx);
    // 内置表情库复制到目标目录（表情无需网络下载）
    try {
      const n = copyBuiltinEmoticons(targetDir);
      tl.info(`内置表情复制完成：${n} 个`);
    } catch (e) {
      tl.warn(`复制内置表情失败（不影响备份）：${e?.message || e}`);
    }

    // v5.0：清理历史任务的已完成/失败下载记录（下载列表不再重现旧任务的媒体）
    try {
      downloadManager.purgeFinished();
    } catch (e) {
      tl.warn(`清理历史下载记录失败（不阻塞备份）：${e?.message || e}`);
    }
    // P3-2：触发一次下载调度（幂等）——恢复上一任务遗留的 pending 队列；
    // v5.5 M1：先暂停其他任务的下载队列（保留 pending/.part），当前任务独占槽位
    try {
      downloadManager.pauseOthers(id);
    } catch (e) {
      tl.warn(`暂停旧任务下载失败（不阻塞备份）：${e?.message || e}`);
    }
    try {
      await downloadManager.resume();
      tl.info('下载调度已恢复（幂等触发）');
    } catch (e) {
      tl.warn(`恢复下载调度失败（不阻塞备份）：${e?.message || e}`);
    }

    try {
      const started = await taskRunner.start(ctx);
      tl.info(`引擎 start 已确认（started ack，runId=${started.runId}）`);
      return { ok: true, taskId: id };
    } catch (e) {
      logger.error(`[backup] 任务启动失败：${e?.stack || e}`);
      tl.error(`任务启动失败：${e.message}`);
      return { ok: false, error: e.message };
    }
  });

  ipcMain.handle(Channels.backup.pause, async (event, { taskId } = {}) => taskRunner.pause(taskId));

  ipcMain.handle(Channels.backup.resume, async (event, { taskId } = {}) => taskRunner.resume(taskId));

  ipcMain.handle(Channels.backup.cancel, async (event, { taskId } = {}) => taskRunner.cancel(taskId));

  ipcMain.handle(Channels.backup.getState, () => {
    // v6：stateStore/checkpoints 只作为旧数据只读展示；活动任务以 TaskRunner 为准
    const legacyCheckpoints = stateStore.listCheckpoints();
    const runnerState = taskRunner.getState();
    return {
      taskId: runnerState.snapshot?.taskId || runnerState.task.taskId || null,
      task: runnerState.task,
      snapshot: runnerState.snapshot,
      runId: runnerState.runId,
      checkpoints: legacyCheckpoints,
      legacyCheckpoints,
    };
  });

  // v6：任务快照 + 可恢复任务（渲染层初始化/重载/恢复卡片）
  ipcMain.handle(Channels.task.getState, () => ({
    ...taskRunner.getState(),
    runtime: taskRuntime.getSnapshot(),
    legacyCheckpoints: stateStore.listCheckpoints(),
  }));

  // v6：从恢复卡片继续未完成任务（应用重启后）
  ipcMain.handle(Channels.task.resume, async (event, { taskId } = {}) => {
    try {
      const r = await taskRunner.resumeTask(taskId);
      return { ok: true, ...r };
    } catch (e) {
      logger.warn(`[backup] 恢复任务失败 taskId=${taskId}: ${e?.message || e}`);
      return { ok: false, error: e?.message || String(e) };
    }
  });

  // v6：放弃恢复卡片里的任务（保留文件与 journal，只写终态 summary）
  ipcMain.handle(Channels.task.abandon, async (event, { taskId } = {}) => {
    try {
      const r = await taskRunner.abandonTask(taskId);
      return { ok: true, ...r };
    } catch (e) {
      logger.warn(`[backup] 放弃任务失败 taskId=${taskId}: ${e?.message || e}`);
      return { ok: false, error: e?.message || String(e) };
    }
  });

  // 备份历史（概览累计统计/上次备份；由 backup-stats 在备份完成时自动记录）
  ipcMain.handle(Channels.backup.getHistory, () => {
    return { ok: true, history: backupStats.getHistory() };
  });

  // v5.0：删除一条备份历史记录（只删记录不动文件；删除后推 history-changed 刷新列表）
  ipcMain.handle(Channels.backup.deleteHistory, (event, { taskId } = {}) => {
    const r = backupStats.deleteHistory(taskId);
    if (r.ok) {
      logger.info(`[backup] 已删除历史记录 taskId=${taskId}`);
      sendToUi(PushChannels.backupHistoryChanged, backupStats.getHistory());
    } else {
      logger.warn(`[backup] 删除历史记录失败：${r.error}`);
    }
    return r;
  });

  /**
   * v4.7 反馈 ②：备份目标头像（本地缓存 → data URL）
   * 未命中缓存时先尝试下载一次（带引擎 session，减少防盗链失败），失败返回 null 由 UI 兜底。
   */
  ipcMain.handle(Channels.avatars.get, async (event, { uin } = {}) => {
    const clean = QZoneFields.cleanUin(uin);
    if (!clean) return { ok: false, dataUrl: null };
    let dataUrl = avatarStore.getDataUrl(clean);
    let source = dataUrl ? '本地缓存' : '';
    if (!dataUrl) {
      // 本地没有（或首次请求）：尝试抓一次再读；失败由 UI 显示昵称首字兜底
      const ok = await avatarStore.ensure(clean).catch((e) => {
        logger.warn(`[avatars] 抓取头像异常 uin=${clean}: ${e?.message || e}`);
        return false;
      });
      dataUrl = avatarStore.getDataUrl(clean);
      source = ok && dataUrl ? '网络抓取' : '失败';
    }
    logger.info(`[avatars] uin=${clean} → ${dataUrl ? `已返回（${source}）` : '无头像（UI 用首字兜底）'}`);
    return { ok: !!dataUrl, dataUrl };
  });

  /** v4.7.4：内置表情图片（data URL）。命中/未命中都打日志，便于排查显示问题。 */
  ipcMain.handle(Channels.emoticons.get, (event, { id } = {}) => {
    const dataUrl = emoticonDataUrl(id);
    if (!dataUrl && !emoticonsLogged.has(String(id))) {
      emoticonsLogged.add(String(id));
      logger.warn(`[emoticons] id=${id} 未在内置库中找到（界面将回落 CDN 或显示原文）`);
    }
    return { ok: !!dataUrl, dataUrl };
  });

  ipcMain.handle(Channels.backup.listAlbums, async () => {
    try {
      const list = await engineBridge.exec(
        'window.__engineCommands && window.__engineCommands.getAlbumList ? window.__engineCommands.getAlbumList() : null',
        { returnValue: true }
      );
      return { ok: true, albums: Array.isArray(list) ? list : [] };
    } catch (e) {
      return { ok: false, error: e.message || String(e) };
    }
  });

  // 引擎加载失败/窗口被关后的重试入口（§B④）：重连 = 重建——
  // 窗口不存在时先拉起引擎窗 → 等页面加载完成 → 重新注入全部引擎脚本（幂等）
  ipcMain.handle(Channels.backup.engineInject, async () => {
    logger.info('[backup] 手动重试引擎连接');
    try {
      // v5.6：重试也使用个人空间地址，避免引擎窗停留在 i.qq.com 登录页
      const rawUin = await engineBridge.getCookie('uin').catch(() => '');
      const uin = QZoneFields.cleanUin(rawUin);
      const startUrl = uin ? `https://user.qzone.qq.com/${uin}` : undefined;
      const engine = createEngineWindow(startUrl);
      await waitForEngineLoad(engine, 15000);
      await engineBridge.inject();
      engineClient.setProtocolVersion(engineBridge.protocolVersion);
      pushEngineStatus('ready');
      logger.info('[backup] 手动重试连接完成');
      return { ok: true };
    } catch (e) {
      logger.error(`[backup] 手动重试连接失败：${e.message || e}`);
      pushEngineStatus('crashed', e.message || String(e));
      return { ok: false, error: e.message || String(e) };
    }
  });

  // v4.6 他人模式：好友列表（登录者视角，供目标选择器远程搜索）
  // v5.6 Phase 3：主进程直连 Node 内核（不依赖引擎页注入）；异常时回退引擎命令
  ipcMain.handle(Channels.backup.listFriends, async () => {
    try {
      const cookieHeader = await readQzoneCookieHeader(session.fromPartition('persist:qzone'));
      return await queryFriendsList({ host: qzoneApiHost, cookieHeader });
    } catch (e) {
      logger.warn(`[backup] 主进程好友查询失败，回退引擎：${e?.message || e}`);
    }
    try {
      const r = await engineBridge.exec(
        'window.__engineCommands && window.__engineCommands.listFriends ? window.__engineCommands.listFriends() : null',
        { returnValue: true }
      );
      if (r && Array.isArray(r.friends)) return { ok: true, friends: r.friends };
      if (r && r.error) return { ok: false, error: r.error };
      return { ok: true, friends: [] };
    } catch (e) {
      return { ok: false, error: e.message || String(e) };
    }
  });

  // v4.6 他人模式：探测目标空间可访问性（返回 isOwner / 昵称 / 头像，供向导第①步确认）
  // v5.6 Phase 3：主进程直连 Node 内核；异常时回退引擎命令
  ipcMain.handle(Channels.backup.validateTarget, async (event, targetUin) => {
    try {
      const cookieHeader = await readQzoneCookieHeader(session.fromPartition('persist:qzone'));
      return await queryValidateTarget(String(targetUin ?? ''), {
        host: qzoneApiHost,
        cookieHeader,
      });
    } catch (e) {
      logger.warn(`[backup] 主进程目标探测失败，回退引擎：${e?.message || e}`);
    }
    try {
      const r = await engineBridge.exec(
        `window.__engineCommands ? window.__engineCommands.validateTarget(${JSON.stringify(String(targetUin ?? ''))}) : null`,
        { returnValue: true }
      );
      return r || { ok: false, error: '引擎未就绪' };
    } catch (e) {
      return { ok: false, error: e.message || String(e) };
    }
  });
}
