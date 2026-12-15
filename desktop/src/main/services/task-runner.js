/**
 * TaskRunner（v5.5 M1）：主进程任务编排唯一入口
 *
 * 职责：
 *  - 命令生命周期：start / pause / resume / cancel 的校验、状态机迁移、journal、summary
 *  - 启动确认：委托 EngineClient（等 started，超时失败）
 *  - 阶段检查点：消费引擎心跳里的 module/phase，写 TaskStore checkpoint（同阶段去重）
 *  - 引擎事实：running/paused/failed → 状态机；completed → finalizing 收尾链（统计/完成页/清理）
 *  - 终态唯一收尾口：历史落库、电源锁、任务上下文、旧任务下载恢复都在这里结束
 *
 * 状态（v5.5 M1 收口）：running ⇄ pausing/paused/resuming；running ⇄ stalled；
 * running → finalizing → completed；任意活跃态 → cancelled | failed。
 */
import { taskMachine as defaultMachine, canResumePaused } from './task-machine.js';
import { engineClient as defaultEngine } from './engine-client.js';
import { taskStore as defaultStore } from './task-store.js';
import { downloadManager as defaultDownloads } from './download-manager.js';
import { backupStats as defaultStats } from './backup-stats.js';
import { avatarStore as defaultAvatar } from './avatar-store.js';
import { taskRuntime as defaultRuntime } from './task-runtime.js';
import { dropTaskContext as defaultDropContext, engineBridge, sendToUi as defaultSendToUi } from './engine-bridge.js';
import { logger } from './logger.js';
import { PushChannels } from '../../shared/ipc-contract.mjs';
import {
  TASK_TIMEOUTS,
  toTaskPhase,
  toTaskFlags,
  taskCapabilities,
  isTerminalTaskState,
} from '../../shared/task-protocol.mjs';

/** 可取消的活跃态（含暂停中/恢复中/收尾中/停滞） */
const CANCELLABLE_STATES = [
  'preparing',
  'running',
  'pausing',
  'paused',
  'resuming',
  'finalizing',
  'stalled',
];



/**
 * @param {{
 *   machine?: object, engine?: object, store?: object, downloads?: object,
 *   stats?: object, avatar?: object, runtime?: object, bridge?: object,
 *   dropContext?: Function, push?: Function, log?: object, now?: ()=>number
 * }} [deps]
 */
export function createTaskRunner(deps = {}) {
  const machine = deps.machine || defaultMachine;
  const engine = deps.engine || defaultEngine;
  const store = deps.store || defaultStore;
  const downloads = deps.downloads || defaultDownloads;
  const stats = deps.stats || defaultStats;
  const avatar = deps.avatar || defaultAvatar;
  const runtime = deps.runtime || defaultRuntime;
  const bridge = deps.bridge || engineBridge;
  const dropContext = deps.dropContext || defaultDropContext;
  const push = deps.push || ((channel, payload) => defaultSendToUi(channel, payload));
  const log = deps.log || logger;
  const now = deps.now || (() => Date.now());

  let currentRunId = null;
  /** @type {{module?: string|null, phase?: string|null, state?: string}|null} */
  let lastCheckpoint = null;
  /** 本次运行的计划上下文（targetDir/modules/targetUin），收尾统计不再依赖全局 active context */
  let activeCtx = null;
  /** v6：最近一次引擎进度（快照/恢复卡片展示用；不参与状态裁决） */
  let progressState = { module: '', phase: '', percent: 0, tip: '', extra: {} };
  /** v6：取消命令在途——防止取消后立刻新建任务被迟到的全局 cancel 误伤 */
  let cancelling = false;
  let cancellingAt = null;
  /** v6：采集完成时媒体仍在下；下载排空后才算档案就绪 */
  let archiveReadyAt = null;

  /** 带超时的 await：收尾的头像/统计不能无限挂住 finalizing */
  async function withTimeout(promise, ms, label) {
    let timer;
    try {
      return await Promise.race([
        promise,
        new Promise((_, reject) => {
          timer = setTimeout(
            () => reject(new Error(`${label}超时（${Math.round(ms / 1000)}s）`)),
            ms
          );
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  function fmtTaskTime(ts) {
    if (!ts) return '';
    const d = new Date(ts);
    const p2 = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
  }

  /** 任务的人话标签：时间 · 目标（我的空间 / QQ 号 / 昵称） */
  function labelFor(ctx = {}, snap = {}) {
    if (ctx.label) return ctx.label;
    const target =
      ctx.targetNickname ||
      ctx.targetLabel ||
      (ctx.targetUin ? `QQ ${ctx.targetUin}` : '我的空间');
    const at = snap.startedAt || ctx.createdAt || null;
    return at ? `${fmtTaskTime(at)} · ${target}` : target;
  }

  function runIdFor(taskId) {
    // run-started 数量 + 1；journal 很小，启动时读一次可接受
    const events = store.readJournal(taskId, 0);
    const n = events.filter((e) => e.type === 'run-started').length + 1;
    return `${taskId}-r${n}`;
  }

  function summary(taskId, data) {
    try {
      return store.saveSummary(taskId, data);
    } catch (e) {
      log.warn(`[task-runner] 写 summary 失败：${e?.message || e}`);
      return null;
    }
  }

  function journal(taskId, event) {
    try {
      return store.appendJournal(taskId, event);
    } catch (e) {
      log.warn(`[task-runner] 写 journal 失败：${e?.message || e}`);
      return null;
    }
  }

  /** 终止路径的公共清理：下载队列、引擎任务上下文、电源锁、运行上下文 */
  async function cleanupTerminal(taskId, { cancelDownloads = false } = {}) {
    if (cancelDownloads) {
      try {
        if (typeof downloads.cancelTask === 'function') await downloads.cancelTask(taskId);
        else await downloads.cancel();
      } catch (e) {
        log.warn(`[task-runner] 下载清理失败（忽略）：${e?.message || e}`);
      }
    }
    try {
      dropContext(taskId);
    } catch {
      /* 上下文清理失败不阻断终态 */
    }
    runtime.releasePowerSave();
    activeCtx = null;
    currentRunId = null;
  }

  /** 恢复被当前任务暂停的旧任务下载（失败只记日志，不阻断终态） */
  async function resumeOtherDownloads(taskId, failLabel = '恢复旧任务下载失败') {
    try {
      await downloads.resumeOthers?.(taskId);
    } catch (e) {
      log.warn(`[task-runner] ${failLabel}：${e?.message || e}`);
    }
  }

  /**
   * 终态统一收尾：清理运行时上下文 → 写 summary/journal →（可选）恢复旧任务下载。
   * cleanupFirst=false 供启动失败路径保持原有顺序（先落 summary/journal 再清理）。
   */
  async function finishTerminal(
    taskId,
    {
      state,
      runId,
      summaryData = {},
      journalData = {},
      cancelDownloads = false,
      cleanupFirst = true,
      resumeOthers = false,
      resumeLog = '恢复旧任务下载失败',
    }
  ) {
    const cleanup = () =>
      cleanupTerminal(taskId, cancelDownloads ? { cancelDownloads: true } : {});
    if (cleanupFirst) await cleanup();
    summary(taskId, { state, runId, ...summaryData });
    journal(taskId, { type: 'finished', runId, data: { state, ...journalData } });
    if (!cleanupFirst) await cleanup();
    if (resumeOthers) await resumeOtherDownloads(taskId, resumeLog);
  }

  /**
   * 启动任务。
   * @param {{taskId?:string, targetDir?:string, modules?:string[], config?:object, targetUin?:string, runId?:string, resumeFrom?:object}} [ctx]
   */
  async function start(ctx = {}) {
    const { taskId, targetDir, modules } = ctx;
    if (!taskId) throw new Error('start 需要 taskId');
    if (!targetDir) throw new Error('请先选择备份目标目录');
    if (!Array.isArray(modules) || modules.length === 0) throw new Error('请至少选择一个备份模块');
    if (cancelling) {
      throw new Error('上一个任务正在取消，请稍候再开始新任务');
    }

    const state = machine.getSnapshot().state;
    if (!['idle', 'completed', 'cancelled', 'failed'].includes(state)) {
      throw new Error(`已有备份任务${state === 'paused' ? '处于暂停' : '进行中'}，请先完成或取消`);
    }

    currentRunId = ctx.runId || runIdFor(taskId);
    lastCheckpoint = null;
    progressState = { module: '', phase: '', percent: 0, tip: '', extra: {} };
    archiveReadyAt = null;
    const runId = currentRunId;
    const label = labelFor(ctx);
    activeCtx = { ...ctx, runId, label };
    store.createTask({ ...ctx, runId, label });
    journal(taskId, {
      type: 'run-started',
      runId,
      data: { modules, targetDir, targetUin: ctx.targetUin || null, resumeFrom: ctx.resumeFrom || null },
    });

    let r = machine.dispatch('prepare', { ...ctx, runId });
    if (!r.ok) {
      summary(taskId, { state: 'failed', runId, error: r.error });
      currentRunId = null;
      activeCtx = null;
      throw new Error(r.error);
    }
    store.patchCheckpoint(taskId, {
      state: 'preparing',
      runId,
      module: ctx.resumeFrom?.module || null,
      phase: ctx.resumeFrom?.phase || null,
    });

    r = machine.dispatch('start', { ...ctx, runId });
    if (!r.ok) {
      summary(taskId, { state: 'failed', runId, error: r.error });
      currentRunId = null;
      activeCtx = null;
      throw new Error(r.error);
    }

    store.patchCheckpoint(taskId, { state: 'running', runId });

    try {
      await engine.start({ ...ctx, runId, label });
      journal(taskId, { type: 'engine-started', runId });
      return { ok: true, taskId, runId };
    } catch (e) {
      const message = e?.message || String(e);
      log.error(`[task-runner] 引擎启动失败 taskId=${taskId}: ${message}`);
      machine.dispatch('fail', { taskId, error: message });
      store.patchCheckpoint(taskId, {
        runId,
        module: lastCheckpoint?.module || null,
        phase: lastCheckpoint?.phase || null,
        error: message,
      });
      await finishTerminal(taskId, {
        state: 'failed',
        runId,
        summaryData: { error: message, elapsedSec: 0 },
        journalData: { error: message },
        cleanupFirst: false,
      });
      throw e;
    }
  }

  async function pause(taskId) {
    const snap = machine.getSnapshot();
    if (taskId && snap.taskId && taskId !== snap.taskId) {
      return { ok: false, error: '任务已切换，暂停请求已过期' };
    }
    if (snap.state !== 'running' && snap.state !== 'stalled') {
      return { ok: false, error: `当前状态 ${snap.state} 不可暂停` };
    }
    // 先进入 pausing：ack 期间 UI 显示「暂停中（等待当前请求结束）」；
    // 真正的 paused 只由引擎在下一个检查点挂起后发送的 state=paused 驱动。
    const req = machine.dispatch('pauseRequest');
    if (!req.ok) return { ok: false, error: req.error };
    journal(snap.taskId, { type: 'pause-request', runId: currentRunId });
    try {
      const r = await engine.command('pause', JSON.stringify({ taskId: snap.taskId }));
      if (r && r.ok === false) throw new Error(r.error || '引擎拒绝暂停');
    } catch (e) {
      machine.dispatch('pauseFailed');
      journal(snap.taskId, {
        type: 'pause-request',
        runId: currentRunId,
        data: { ok: false, error: e?.message || String(e) },
      });
      return { ok: false, error: e?.message || String(e) };
    }
    try {
      // 暂停 ack 窗口内引擎可能已经 completed；此时不要反过来暂停后台下载
      if (!['finalizing', 'completed', 'cancelled', 'failed'].includes(machine.getSnapshot().state)) {
        await downloads.pause();
      }
    } catch (e) {
      log.warn(`[task-runner] 下载暂停联动失败：${e?.message || e}`);
    }
    // 引擎可能已先推 paused（handleEngineState 已迁移）；否则保持 pausing，
    // UI 根据 flags.pausing 显示「等待当前请求结束」，用户可强制取消。
    return { ok: true, pausing: machine.getSnapshot().state === 'pausing' };
  }

  async function resume(taskId) {
    const snap = machine.getSnapshot();
    if (taskId && snap.taskId && taskId !== snap.taskId) {
      return { ok: false, error: '任务已切换，恢复请求已过期' };
    }
    if (snap.state !== 'paused') {
      return { ok: false, error: `当前状态 ${snap.state} 不可恢复` };
    }
    if (!canResumePaused(snap.pausedReason)) {
      journal(snap.taskId, {
        type: 'resume-request',
        runId: currentRunId,
        data: { ok: false, reason: snap.pausedReason },
      });
      return {
        ok: false,
        error: '引擎会话已丢失，请取消本任务后重新发起备份（已采集的文件保留在目标目录）',
      };
    }
    const req = machine.dispatch('resumeRequest');
    if (!req.ok) return { ok: false, error: req.error };
    journal(snap.taskId, { type: 'resume-request', runId: currentRunId });
    try {
      const r = await engine.command('resume', JSON.stringify({ taskId: snap.taskId }));
      if (r && r.ok === false) throw new Error(r.error || '引擎拒绝恢复');
    } catch (e) {
      machine.dispatch('resumeFailed');
      return { ok: false, error: e?.message || String(e) };
    }
    try {
      if (!['completed', 'cancelled', 'failed'].includes(machine.getSnapshot().state)) {
        await downloads.resume();
      }
    } catch (e) {
      log.warn(`[task-runner] 下载恢复联动失败：${e?.message || e}`);
    }
    return { ok: true, resuming: machine.getSnapshot().state === 'resuming' };
  }

  async function cancel(taskId) {
    const snap = machine.getSnapshot();
    if (taskId && snap.taskId && taskId !== snap.taskId) {
      return { ok: false, error: '任务已切换，取消请求已过期' };
    }
    if (!CANCELLABLE_STATES.includes(snap.state)) {
      return { ok: false, error: `当前状态 ${snap.state} 不可取消` };
    }
    const id = snap.taskId;
    const runId = currentRunId;
    cancelling = true;
    cancellingAt = now();
    journal(id, { type: 'cancel-request', runId });
    const r = machine.dispatch('cancel');
    if (!r.ok) {
      cancelling = false;
      cancellingAt = null;
      return { ok: false, error: r.error };
    }
    try {
      // v6：取消必须带 taskId——引擎/主进程都要拒绝迟到的全局 cancel 误伤新任务
      await engine.command('cancel', JSON.stringify({ taskId: id }));
    } catch (e) {
      log.warn(`[task-runner] 引擎取消命令未送达（继续本地清理）：${e?.message || e}`);
    }
    // 当前任务取消后，恢复被新任务暂停的旧任务下载（此前会永久停在 pausedTaskIds）
    await finishTerminal(id, {
      state: 'cancelled',
      runId,
      cancelDownloads: true,
      resumeOthers: true,
      resumeLog: '取消后恢复旧任务下载失败',
    });
    cancelling = false;
    cancellingAt = null;
    return { ok: true };
  }

  /**
   * 引擎心跳：按 module/phase/state 写 checkpoint（同组合去重，避免 2s 一次写盘）。
   */
  function onHeartbeat(data = {}) {
    const snap = machine.getSnapshot();
    const taskId = data.taskId || snap.taskId;
    if (!taskId || !currentRunId) return;
    // v6：旧任务/迟到的引擎心跳不得污染当前任务
    if (snap.taskId && data.taskId && data.taskId !== snap.taskId) return;
    if (!['running', 'paused', 'stalled'].includes(snap.state)) return;
    const module = data.module || null;
    const phase = data.phase || null;
    if (!module && !phase) return;
    if (
      lastCheckpoint &&
      lastCheckpoint.module === module &&
      lastCheckpoint.phase === phase &&
      lastCheckpoint.state === snap.state
    ) {
      return;
    }
    lastCheckpoint = store.patchCheckpoint(taskId, {
      state: snap.state,
      runId: currentRunId,
      module,
      phase,
    });
    journal(taskId, { type: 'phase-start', runId: currentRunId, data: { module, phase } });
  }

  /** v6：引擎进度事实（只用于快照/恢复卡片，不参与状态裁决） */
  function onProgress(data = {}) {
    if (!data || typeof data !== 'object') return;
    const d = /** @type {Record<string, any>} */ (data);
    const snap = machine.getSnapshot();
    if (snap.taskId && d.taskId && d.taskId !== snap.taskId) return;
    progressState = {
      module: d.module || '',
      phase: d.phase || '',
      percent: Number(d.percent) || 0,
      tip: d.tip || '',
      extra: d.extra && typeof d.extra === 'object' ? d.extra : {},
    };
  }

  /**
   * 引擎 completed 收尾链：finalizing → 头像缓存 → 历史统计 → completed + 完成页推送 → 清理。
   * 完成与媒体下载解耦（决策 D4）：这里不等待下载队列，立即出完成页。
   */
  async function finalizeCompleted(taskId, data) {
    const fin = machine.dispatch('finalize');
    if (!fin.ok) {
      return fin;
    }
    runtime.holdPowerSave();
    journal(taskId, { type: 'finalize-start', runId: currentRunId });
    push(PushChannels.backupFinalizing, { active: true, phase: 'stats', pending: 0, running: 0, total: 0 });

    const ctx = activeCtx || {};
    const startedAt = machine.getSnapshot().startedAt;
    const downloadsCount =
      taskId && typeof downloads.getTaskCounts === 'function'
        ? downloads.getTaskCounts(taskId)
        : null;
    const downloadSummary =
      taskId && typeof downloads.getTaskSummary === 'function'
        ? downloads.getTaskSummary(taskId)
        : downloadsCount;
    let record = null;
    try {
      const targetUin = data.target?.uin || ctx.targetUin;
      if (targetUin && typeof avatar.ensure === 'function') {
        // v6：头像/统计都不能无限挂住 finalizing（否则 UI 永久“收尾中”）
        await withTimeout(
          avatar.ensure(targetUin).catch(() => false),
          TASK_TIMEOUTS.finalizeMs,
          '头像缓存'
        ).catch((e) => log.warn(`[task-runner] ${e.message}，继续收尾`));
      }
      // 收尾期间被取消：不再写历史记录
      if (machine.getSnapshot().state === 'finalizing') {
        record = await withTimeout(
          stats.recordBackup({
            taskId,
            targetDir: ctx.targetDir,
            modules: ctx.modules || [],
            results: data.results,
            errors: data.errors,
            target: data.target, // v4.6：采集目标（uin/昵称），历史档案按目标分组
            startedAt, // v5.0：只统计本次任务写入的文件
            downloads: downloadSummary,
            archiveReady: !!(downloadSummary && downloadSummary.archiveReady),
          }),
          TASK_TIMEOUTS.finalizeMs,
          '统计归档'
        ).catch((e) => {
          log.error(`[task-runner] ${e.message}（仍推送完成页）`);
          return null;
        });
        if (record) push(PushChannels.backupHistoryChanged, stats.getHistory());
      }
    } catch (e) {
      log.error(`[task-runner] 收尾统计失败（仍推送完成页）：${e?.stack || e}`);
    }

    const verdict = machine.dispatch('complete', data);
    if (verdict.ok) {
      const snap = machine.getSnapshot();
      const finalSummary =
        taskId && typeof downloads.getTaskSummary === 'function'
          ? downloads.getTaskSummary(taskId)
          : downloadSummary;
      const archiveReady = !!(finalSummary && finalSummary.archiveReady);
      archiveReadyAt = archiveReady ? Date.now() : null;
      summary(taskId, {
        state: 'completed',
        runId: currentRunId,
        errors: Array.isArray(data.errors) ? data.errors : [],
        results: data.results || {},
        target: data.target || null,
        startedAt: snap.startedAt,
        elapsedSec: snap.startedAt ? Math.round((Date.now() - snap.startedAt) / 1000) : null,
        downloads: finalSummary || null,
        archiveReady,
        archiveReadyAt,
      });
      journal(taskId, { type: 'finalize-end', runId: currentRunId });
      journal(taskId, {
        type: 'finished',
        runId: currentRunId,
        data: { state: 'completed', errors: (data.errors || []).length, archiveReady },
      });
      push(PushChannels.backupCompleted, {
        ...data,
        record,
        downloads: finalSummary || downloadsCount,
        archiveReady,
        archiveReadyAt,
      });
    } else if (record) {
      // 收尾窗口内被取消/失败：回滚刚落库的历史记录
      try {
        stats.deleteHistory?.(taskId);
      } catch {
        /* 回滚失败不阻断取消 */
      }
    }

    push(PushChannels.backupFinalizing, { active: false });
    await cleanupTerminal(taskId);
    await resumeOtherDownloads(taskId);
    return verdict;
  }

  /**
   * 引擎 state 事实；completed 走异步收尾链，其余同步裁决。
   * @returns {Promise<{ok:boolean, idempotent?:boolean, ignored?:boolean, snapshot:object, error?:string}>}
   */
  async function handleEngineState(data = {}) {
    // 终态只落一次：用户取消后引擎仍可能补发 cancelled/completed，避免重复 summary/journal
    const before = machine.getSnapshot().state;
    if (isTerminalTaskState(before)) {
      return { ok: true, idempotent: true, snapshot: machine.getSnapshot() };
    }
    // v6：旧任务/迟到事实不得污染当前任务
    const currentTaskId = machine.getSnapshot().taskId;
    if (data.taskId && currentTaskId && data.taskId !== currentTaskId) {
      log.warn(
        `[task-runner] 忽略非当前任务的引擎事件：${data.state} taskId=${data.taskId}（当前 ${currentTaskId}）`
      );
      return { ok: true, ignored: true, snapshot: machine.getSnapshot() };
    }
    const ev = {
      running: 'engineRunning',
      paused: 'pause',
      completed: 'complete',
      cancelled: 'cancel',
      failed: 'fail',
    }[data?.state];
    if (!ev) return { ok: true, snapshot: machine.getSnapshot() };
    const taskId = data.taskId || currentTaskId;
    const runId = currentRunId;

    if (data.state === 'completed') {
      return finalizeCompleted(taskId, data);
    }

    const verdict = machine.dispatch(ev, data);
    if (verdict.ok && taskId && !verdict.idempotent) {
      if (data.state === 'paused') {
        journal(taskId, {
          type: 'paused',
          runId,
          data: { reason: data.reason || 'user' },
        });
      } else if (data.state === 'running' && before === 'resuming') {
        journal(taskId, { type: 'resumed', runId });
      }
    }
    if (!verdict.ok || !taskId) return verdict;
    if (data.state === 'cancelled') {
      cancelling = false;
      cancellingAt = null;
      await finishTerminal(taskId, {
        state: 'cancelled',
        runId,
        cancelDownloads: true,
        resumeOthers: true,
        resumeLog: '引擎取消后恢复旧任务下载失败',
      });
    } else if (data.state === 'failed') {
      cancelling = false;
      cancellingAt = null;
      await finishTerminal(taskId, {
        state: 'failed',
        runId,
        summaryData: {
          error: data.error || '引擎报告任务失败',
          elapsedSec: verdict.snapshot?.startedAt
            ? Math.round((Date.now() - verdict.snapshot.startedAt) / 1000)
            : null,
        },
        journalData: { error: data.error || null },
      });
    }
    return verdict;
  }

  /** 模块完成：journal 阶段结束（UI 的 module-done 推送仍由 ipc/engine.js 负责） */
  function handleModuleDone(data = {}) {
    const snap = machine.getSnapshot();
    const taskId = snap.taskId;
    if (!taskId || !currentRunId) return;
    if (data.taskId && data.taskId !== taskId) return;
    journal(taskId, {
      type: 'phase-end',
      runId: currentRunId,
      data: { module: data.module || null },
    });
  }

  /** v6：产品级任务快照——渲染层只读这一个对象 */
  function getSnapshot() {
    const snap = machine.getSnapshot();
    const taskId = snap.taskId;
    const stored = taskId ? store.readTask(taskId) : null;
    const ctx = activeCtx || (stored && stored.task) || {};
    const phase = toTaskPhase(snap.state);
    const flags = { ...toTaskFlags(snap.state), cancelling };
    const downloadSummary =
      taskId && typeof downloads.getTaskSummary === 'function'
        ? downloads.getTaskSummary(taskId)
        : null;
    const archiveReady = !!(downloadSummary && downloadSummary.archiveReady);
    if (archiveReady && !archiveReadyAt) archiveReadyAt = Date.now();
    const caps = taskCapabilities(phase, flags, snap.pausedReason);
    return {
      taskId,
      runId: currentRunId,
      label: labelFor(ctx, snap),
      target: {
        uin: ctx.targetUin ? String(ctx.targetUin) : '',
        nickname: ctx.targetNickname || '',
      },
      targetDir: ctx.targetDir || snap.targetDir || null,
      phase,
      pausedReason: phase === 'paused' ? snap.pausedReason || 'user' : null,
      flags,
      cancellingAt: flags.cancelling ? cancellingAt : null,
      progress: {
        module: progressState.module || lastCheckpoint?.module || '',
        phase: progressState.phase || lastCheckpoint?.phase || '',
        percent: progressState.percent || 0,
        tip: progressState.tip || '',
        extra: progressState.extra || {},
      },
      downloads: downloadSummary || {
        pending: 0, running: 0, done: 0, failed: 0, total: 0,
        totalBytes: 0, doneBytes: 0, speed: 0, etaSec: null, archiveReady: archiveReady,
      },
      archiveReady,
      archiveReadyAt,
      ...caps,
      modules: [...(snap.modules || [])],
      startedAt: snap.startedAt,
      completedAt: snap.completedAt,
      updatedAt: Date.now(),
      errors: [...(snap.errors || [])],
      error: snap.error || null,
      checkpoint: lastCheckpoint
        ? { module: lastCheckpoint.module || null, phase: lastCheckpoint.phase || null }
        : { module: stored?.checkpoint?.module || null, phase: stored?.checkpoint?.phase || null },
    };
  }

  function getState() {
    const snapshot = getSnapshot();
    const recoverable = store
      .scan()
      .filter((t) => t.recoverable && t.taskId !== snapshot.taskId)
      .map((t) => {
        const task = store.readTask(t.taskId);
        const ctx = (task && task.task) || {};
        return {
          ...t,
          label: labelFor(ctx, { startedAt: t.createdAt }),
          targetDir: t.targetDir || ctx.targetDir || null,
        };
      });
    return {
      // task 保留旧字段形状（state/pausedReason/modules），并新增 phase/flags；
      // 新 UI 只读 snapshot。
      task: { ...snapshot, state: machine.getSnapshot().state },
      snapshot,
      runId: currentRunId,
      checkpoint: lastCheckpoint,
      recoverable,
    };
  }

  /** v6：应用退出/崩溃前标记当前任务可恢复（只写中断标记，不改状态机） */
  function markInterrupted(reason = 'app-exit') {
    const snap = machine.getSnapshot();
    const taskId = snap.taskId;
    if (!taskId || isTerminalTaskState(snap.state)) return null;
    try {
      return store.markInterrupted(taskId, reason);
    } catch (e) {
      log.warn(`[task-runner] 标记任务中断失败：${e?.message || e}`);
      return null;
    }
  }

  /**
   * v6：从 TaskStore 恢复一个未完成任务（应用重启后的恢复卡片）。
   * 只做模块级 resumeFrom；phase 仅作为展示/后续精确续跑的依据。
   */
  async function resumeTask(taskId) {
    if (!taskId) throw new Error('resumeTask 需要 taskId');
    if (cancelling) throw new Error('上一个任务正在取消，请稍候再恢复');
    // v6 修复：引擎窗不存在/未登录时不能调用 start——start 会把任务置 failed 并清除恢复路径，
    // 用户只是还没扫码，重启后唯一的恢复卡片就没了。先在不动状态的前提下拒绝。
    if (!bridge.ready) {
      throw new Error('引擎未就绪，请先扫码登录后再继续（任务进度与已采集文件均已保留）');
    }
    const stored = store.readTask(taskId);
    if (!stored || !stored.task) throw new Error('任务不存在');
    if (stored.summary && isTerminalTaskState(stored.summary.state)) {
      throw new Error('任务已结束，不能恢复');
    }
    const cp = stored.checkpoint || {};
    if (cp.state && isTerminalTaskState(cp.state)) {
      throw new Error('任务已结束，不能恢复');
    }
    // 去掉旧的 runId：恢复必须生成新的 run（journal/诊断可区分两次运行）
    const { runId: _oldRunId, ...ctx } = stored.task;
    // 崩溃时可能留下 pausing/resuming/stalled；恢复起点统一按 checkpoint 的 module/phase 重跑。
    // Statistics 不在勾选清单里（收尾补跑），不能作为 resumeFrom，否则 plan-executor 会回退全量。
    const canResumeModule =
      cp.module && Array.isArray(ctx.modules) && ctx.modules.includes(cp.module);
    const resumeFrom = canResumeModule
      ? { module: cp.module, phase: cp.phase || null }
      : null;
    return start({
      ...ctx,
      taskId,
      resumeFrom,
      targetLabel: ctx.label || undefined,
    });
  }

  /** v6：放弃恢复卡片里的任务（保留文件与 journal，只写终态 summary） */
  async function abandonTask(taskId) {
    if (!taskId) throw new Error('abandonTask 需要 taskId');
    const current = machine.getSnapshot().taskId;
    if (current && current === taskId) {
      return cancel(taskId);
    }
    const stored = store.readTask(taskId);
    if (!stored || !stored.task) throw new Error('任务不存在');
    // 放弃后不再续传该任务的媒体，避免后台继续下载一份没人要的档案
    try {
      await downloads.cancelTask?.(taskId);
    } catch (e) {
      log.warn(`[task-runner] 放弃任务时清理下载失败（忽略）：${e?.message || e}`);
    }
    const summaryRecord = store.abandon(taskId, 'user');
    return { ok: true, taskId, summary: summaryRecord };
  }

  return {
    start,
    pause,
    resume,
    cancel,
    onHeartbeat,
    onProgress,
    handleEngineState,
    handleModuleDone,
    getState,
    getSnapshot,
    markInterrupted,
    resumeTask,
    abandonTask,
  };
}

/** 生产单例 */
export const taskRunner = createTaskRunner();
