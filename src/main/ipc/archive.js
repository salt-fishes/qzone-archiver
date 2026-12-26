/**
 * 档案迁移 IPC：应用内「迁移旧档案」只读预览与原地迁移
 *
 * 实际扫描/写盘由 archiveMigrationHost 在独立 utilityProcess 中执行，避免阻塞主进程。
 * 迁移成功后写入一条 source='migration' 的档案历史记录并通知渲染层刷新。
 */
import { ipcMain } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { archiveMigrationHost } from '../services/archive-migration-host.js';
import { backupStats } from '../services/backup-stats.js';
import { sendToUi } from '../services/engine-bridge.js';
import { logger } from '../services/logger.js';
import { Channels, PushChannels } from '../../shared/ipc-contract.mjs';

function validateRoot(root) {
  const raw = typeof root === 'string' ? root.trim() : '';
  if (!raw) return { ok: false, error: '请选择旧档案目录' };
  let resolved;
  try {
    resolved = path.resolve(raw);
    const stat = fs.statSync(resolved);
    if (!stat.isDirectory()) return { ok: false, error: '所选路径不是目录' };
  } catch {
    return { ok: false, error: '所选目录不存在或无法访问' };
  }
  return { ok: true, root: resolved };
}

async function runArchiveAction(action, root) {
  const checked = validateRoot(root);
  if (!checked.ok) return { ok: false, error: checked.error };

  const startedAt = Date.now();
  let response;
  try {
    response = await archiveMigrationHost.run(action, checked.root);
  } catch (error) {
    logger.error(`[archive] 迁移宿主异常：${error?.stack || error}`);
    return { ok: false, error: error?.message || String(error) };
  }
  if (!response || !response.ok) {
    const error = response?.error || '迁移处理失败';
    logger.warn(`[archive] ${action} 失败：${error}`);
    return { ok: false, error };
  }

  const result = response.result;
  if (action === 'preview') {
    return { ok: true, result };
  }

  if (!result || result.alreadyV2 || result.aborted) {
    if (result && result.aborted) {
      const reason = result.errors?.[0]?.message || '迁移已中止';
      logger.warn(`[archive] 迁移中止（未写入任何文件）：${reason}`);
    }
    return { ok: true, result };
  }

  let history = null;
  try {
    history = await backupStats.recordMigration({
      targetDir: checked.root,
      profile: result.profile,
      stats: result.stats,
      sources: result.sources,
      startedAt,
    });
    if (history) {
      sendToUi(PushChannels.backupHistoryChanged, backupStats.getHistory());
    }
  } catch (error) {
    logger.warn(`[archive] 写入迁移历史记录失败（档案已迁移成功）：${error?.message || error}`);
  }

  logger.info(
    `[archive] 迁移完成：${checked.root}（写入 ${result.writtenFiles?.length || 0}，删除 ${result.deletedFiles?.length || 0}，保留 ${result.preservedFiles?.length || 0}）`
  );
  return { ok: true, result, history };
}

export function registerArchiveIpc() {
  ipcMain.handle(Channels.archive.migratePreview, (event, payload = {}) =>
    runArchiveAction('preview', payload?.root)
  );
  ipcMain.handle(Channels.archive.migrate, (event, payload = {}) =>
    runArchiveAction('migrate', payload?.root)
  );
}
