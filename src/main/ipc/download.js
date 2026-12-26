/**
 * download IPC：下载任务 pause/resume/cancel/clear-done/get-state（M2b 完善）
 * start 不暴露给渲染层：下载由 main 侧备份流程经 download-manager 自主调度
 */
import { ipcMain } from 'electron';
import { downloadManager } from '../services/download-manager.js';
import { logger } from '../services/logger.js';
import { Channels } from '../../shared/ipc-contract.mjs';

export function registerDownloadIpc() {
  ipcMain.handle(Channels.download.pause, async () => {
    // v4.9.2：页面暂停此前完全无日志——队列静默冻结时无从排查是否有人按过暂停
    // v6：下载页「暂停全部」必须真正覆盖所有任务，并返回中断数量
    const affected = await downloadManager.pauseAll();
    logger.info(`[download] 下载队列已暂停（下载页操作，中断 ${affected} 项）`);
    return { ok: true, affected };
  });

  ipcMain.handle(Channels.download.resume, async () => {
    const pending = await downloadManager.resumeAll();
    logger.info(`[download] 下载队列已恢复（下载页操作，待调度 ${pending} 项）`);
    return { ok: true, pending };
  });

  // v6：下载中心按任务暂停/恢复（当前任务与历史任务都可用）
  ipcMain.handle(Channels.download.pauseTask, async (event, { taskId } = {}) => {
    const affected = await downloadManager.pauseTask(taskId);
    logger.info(`[download] 任务 ${taskId || '当前'} 下载已暂停（中断 ${affected} 项）`);
    return { ok: true, affected };
  });

  ipcMain.handle(Channels.download.resumeTask, async (event, { taskId } = {}) => {
    const pending = await downloadManager.resumeTask(taskId);
    logger.info(`[download] 任务 ${taskId || '当前'} 下载已恢复（待调度 ${pending} 项）`);
    return { ok: true, pending };
  });

  ipcMain.handle(Channels.download.cancel, async () => {
    await downloadManager.cancel();
    logger.info('[download] 下载队列已取消（清空 pending，中断 running）');
    return { ok: true };
  });

  ipcMain.handle(Channels.download.clearDone, async () => {
    await downloadManager.clearDone();
    return { ok: true };
  });

  // v5.5 M1：下载中心「重试失败」——失败条目重新入队（.part 断点保留）
  ipcMain.handle(Channels.download.retryFailed, async (event, { taskId } = {}) => {
    const count = await downloadManager.retryFailed(taskId);
    logger.info(`[download] 失败重试入队 ${count} 条（taskId=${taskId || '全部'}）`);
    return { ok: true, count };
  });

  ipcMain.handle(Channels.download.getState, () => downloadManager.getState());
}
