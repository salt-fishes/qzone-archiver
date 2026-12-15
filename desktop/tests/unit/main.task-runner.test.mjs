/**
 * v5.5 M1：TaskRunner 单测
 * 覆盖：start（幂等 runId / journal / checkpoint）/ 并发 guard / 引擎启动失败 /
 *       pause·resume（命令 + 状态 + 下载联动）/ engine_lost 禁止 resume /
 *       cancel（引擎失败仍清理）/ 心跳检查点去重 / completed 摘要
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

vi.mock('electron', () => ({
  app: { getPath: () => '/tmp/userData' },
  BrowserWindow: class {},
  shell: { openExternal: async () => {} },
  net: { fetch: vi.fn() },
  powerSaveBlocker: { start: () => 1, stop: () => {} },
}));

const { createTaskRunner } = await import('../../src/main/services/task-runner.js');
const { createTaskMachine } = await import('../../src/main/services/task-machine.js');
const { createTaskStore } = await import('../../src/main/services/task-store.js');
const { PushChannels } = await import('../../src/shared/ipc-contract.mjs');

const CTX = { taskId: 'task-1', targetDir: 'D:/No.3', modules: ['Messages', 'Photos'] };
const silentLog = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };

let root;
let store;
let machine;
let engine;
let downloads;
let dropContext;
let stats;
let avatar;
let runtime;
let push;

function makeRunner() {
  return createTaskRunner({
    machine,
    engine,
    store,
    downloads,
    stats,
    avatar,
    runtime,
    bridge: { ready: true },
    dropContext,
    push,
    log: silentLog,
    now: () => 1_000_000,
  });
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'qz-task-runner-'));
  store = createTaskStore({ baseDir: root, now: () => 1_000_000 });
  machine = createTaskMachine({
    persist: () => {},
    clear: () => {},
    push: () => {},
    log: () => {},
  });
  engine = {
    start: vi.fn().mockResolvedValue({ type: 'started' }),
    command: vi.fn().mockResolvedValue({ ok: true }),
  };
  downloads = {
    pause: vi.fn().mockResolvedValue(undefined),
    resume: vi.fn().mockResolvedValue(undefined),
    cancel: vi.fn().mockResolvedValue(undefined),
    cancelTask: vi.fn().mockResolvedValue(0),
    resumeOthers: vi.fn().mockResolvedValue([]),
    getTaskCounts: vi.fn(() => ({ pending: 2, running: 1, done: 0, failed: 0, total: 3 })),
  };
  dropContext = vi.fn();
  stats = {
    recordBackup: vi.fn().mockResolvedValue({ taskId: 'task-1', files: 10, size: 100 }),
    getHistory: vi.fn(() => []),
    deleteHistory: vi.fn(() => ({ ok: true })),
  };
  avatar = { ensure: vi.fn().mockResolvedValue(true) };
  runtime = { holdPowerSave: vi.fn(), releasePowerSave: vi.fn() };
  push = vi.fn();
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe('start', () => {
  it('创建 task/journal/checkpoint，迁移 running，并等待 engine.start', async () => {
    const runner = makeRunner();
    const res = await runner.start(CTX);

    expect(res).toMatchObject({ ok: true, taskId: 'task-1', runId: 'task-1-r1' });
    expect(machine.getSnapshot().state).toBe('running');
    expect(engine.start).toHaveBeenCalledWith(
      expect.objectContaining({ taskId: 'task-1', runId: 'task-1-r1' })
    );
    expect(store.readTask('task-1').task).toBeTruthy();
    expect(store.readJournal('task-1').map((e) => e.type)).toEqual([
      'task-created',
      'run-started',
      'engine-started',
    ]);
    expect(store.loadCheckpoint('task-1')).toMatchObject({
      state: 'running',
      runId: 'task-1-r1',
    });
  });

  it('已有任务进行中 → 拒绝并发启动', async () => {
    const runner = makeRunner();
    await runner.start(CTX);
    await expect(runner.start({ ...CTX, taskId: 'task-2' })).rejects.toThrow('已有备份任务');
    expect(engine.start).toHaveBeenCalledTimes(1);
  });

  it('引擎启动失败 → 状态 failed + summary + 清理上下文', async () => {
    engine.start.mockRejectedValueOnce(new Error('engine boom'));
    const runner = makeRunner();

    await expect(runner.start(CTX)).rejects.toThrow('engine boom');
    expect(machine.getSnapshot().state).toBe('failed');
    expect(store.loadSummary('task-1')).toMatchObject({
      state: 'failed',
      runId: 'task-1-r1',
      error: 'engine boom',
    });
    expect(store.readJournal('task-1').at(-1)).toMatchObject({ type: 'finished' });
    expect(dropContext).toHaveBeenCalledWith('task-1');
  });

  it('第二次运行使用 r2（同 taskId 继续/重试）', async () => {
    const runner = makeRunner();
    await runner.start(CTX);
    machine.dispatch('cancel');
    store.saveSummary('task-1', { state: 'cancelled', runId: 'task-1-r1' });

    const second = await runner.start(CTX);
    expect(second.runId).toBe('task-1-r2');
  });

  it('resumeFrom 透传给引擎（从 checkpoint 模块继续）', async () => {
    const runner = makeRunner();
    await runner.start({ ...CTX, resumeFrom: { module: 'Photos', phase: 'Photos_Albums_Like' } });
    expect(engine.start).toHaveBeenCalledWith(
      expect.objectContaining({
        resumeFrom: { module: 'Photos', phase: 'Photos_Albums_Like' },
      })
    );
  });
});

describe('pause / resume', () => {
  it('pause：命令带 taskId，引擎到达检查点后才 paused 并暂停下载', async () => {
    const runner = makeRunner();
    await runner.start(CTX);

    const res = await runner.pause();
    expect(res.ok).toBe(true);
    expect(res.pausing).toBe(true);
    expect(engine.command).toHaveBeenCalledWith('pause', JSON.stringify({ taskId: 'task-1' }));
    // v6：命令 ack 只代表引擎接受，不代表已经停下
    expect(machine.getSnapshot().state).toBe('pausing');
    expect(downloads.pause).toHaveBeenCalled();

    await runner.handleEngineState({ state: 'paused', taskId: 'task-1' });
    expect(machine.getSnapshot()).toMatchObject({ state: 'paused', pausedReason: 'user' });
    expect(store.readJournal('task-1').map((e) => e.type)).toContain('paused');
  });

  it('resume：命令带 taskId，引擎 running 事实后恢复并恢复下载', async () => {
    const runner = makeRunner();
    await runner.start(CTX);
    await runner.pause();
    await runner.handleEngineState({ state: 'paused', taskId: 'task-1' });

    const res = await runner.resume();
    expect(res.ok).toBe(true);
    expect(res.resuming).toBe(true);
    expect(engine.command).toHaveBeenCalledWith('resume', JSON.stringify({ taskId: 'task-1' }));
    expect(machine.getSnapshot().state).toBe('resuming');
    expect(downloads.resume).toHaveBeenCalled();

    await runner.handleEngineState({ state: 'running', taskId: 'task-1' });
    expect(machine.getSnapshot().state).toBe('running');
  });

  it('pause 期间保持 pausing（UI 可见），引擎 paused 事实才进入 paused', async () => {
    const runner = makeRunner();
    await runner.start(CTX);
    let resolveCmd;
    engine.command.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveCmd = resolve;
        })
    );

    const pending = runner.pause();
    await Promise.resolve();
    expect(machine.getSnapshot().state).toBe('pausing');
    resolveCmd({ ok: true });
    await pending;
    // v6：ack 后仍是 pausing，等待引擎在检查点挂起
    expect(machine.getSnapshot().state).toBe('pausing');
    await runner.handleEngineState({ state: 'paused', taskId: 'task-1' });
    expect(machine.getSnapshot().state).toBe('paused');
  });

  it('resume 期间保持 resuming（UI 可见），引擎 running 事实才进入 running', async () => {
    const runner = makeRunner();
    await runner.start(CTX);
    await runner.pause();
    await runner.handleEngineState({ state: 'paused', taskId: 'task-1' });
    let resolveCmd;
    engine.command.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveCmd = resolve;
        })
    );

    const pending = runner.resume();
    await Promise.resolve();
    expect(machine.getSnapshot().state).toBe('resuming');
    resolveCmd({ ok: true });
    await pending;
    expect(machine.getSnapshot().state).toBe('resuming');
    await runner.handleEngineState({ state: 'running', taskId: 'task-1' });
    expect(machine.getSnapshot().state).toBe('running');
  });

  it('engine_lost 暂停 → resume 被拒绝，不再下发引擎命令', async () => {
    const runner = makeRunner();
    await runner.start(CTX);
    machine.dispatch('engineLost', { reason: '渲染进程崩溃' });
    engine.command.mockClear();

    const res = await runner.resume();
    expect(res.ok).toBe(false);
    expect(res.error).toContain('引擎会话已丢失');
    expect(engine.command).not.toHaveBeenCalled();
  });

  it('pause 的引擎命令失败 → 状态保持 running', async () => {
    const runner = makeRunner();
    await runner.start(CTX);
    engine.command.mockRejectedValueOnce(new Error('engine gone'));

    const res = await runner.pause();
    expect(res.ok).toBe(false);
    expect(machine.getSnapshot().state).toBe('running');
    expect(downloads.pause).not.toHaveBeenCalled();
  });
});

describe('v6 状态收口', () => {
  it('pausing 中收到 completed → 收尾并完成，不永久卡在暂停中', async () => {
    const runner = makeRunner();
    await runner.start(CTX);
    await runner.pause();
    expect(machine.getSnapshot().state).toBe('pausing');

    const verdict = await runner.handleEngineState({
      state: 'completed',
      taskId: 'task-1',
      results: { Messages: { ok: true } },
      errors: [],
    });
    expect(verdict.ok).toBe(true);
    expect(machine.getSnapshot().state).toBe('completed');
    expect(store.loadSummary('task-1').state).toBe('completed');
  });

  it('resuming 中收到 completed → 收尾并完成', async () => {
    const runner = makeRunner();
    await runner.start(CTX);
    await runner.pause();
    await runner.handleEngineState({ state: 'paused', taskId: 'task-1' });
    await runner.resume();
    expect(machine.getSnapshot().state).toBe('resuming');

    const verdict = await runner.handleEngineState({
      state: 'completed',
      taskId: 'task-1',
      results: {},
      errors: [],
    });
    expect(verdict.ok).toBe(true);
    expect(machine.getSnapshot().state).toBe('completed');
  });

  it('收尾统计超时 → 仍完成，不永久停在 finalizing', async () => {
    vi.useFakeTimers();
    try {
      const runner = makeRunner();
      await runner.start(CTX);
      stats.recordBackup.mockImplementationOnce(() => new Promise(() => {}));
      const pending = runner.handleEngineState({
        state: 'completed',
        taskId: 'task-1',
        results: {},
        errors: [],
      });
      await vi.advanceTimersByTimeAsync(30_000);
      const verdict = await pending;
      expect(verdict.ok).toBe(true);
      expect(machine.getSnapshot().state).toBe('completed');
    } finally {
      vi.useRealTimers();
    }
  });

  it('完成时 archiveReady 由下载汇总决定：仍有媒体 → false', async () => {
    downloads.getTaskSummary = vi.fn(() => ({
      pending: 2,
      running: 0,
      done: 0,
      failed: 0,
      total: 2,
      archiveReady: false,
    }));
    const runner = makeRunner();
    await runner.start(CTX);
    const verdict = await runner.handleEngineState({
      state: 'completed',
      taskId: 'task-1',
      results: {},
      errors: [],
    });
    expect(verdict.ok).toBe(true);
    expect(store.loadSummary('task-1').archiveReady).toBe(false);
  });

  it('旧任务迟到的 completed/heartbeat 不污染当前任务', async () => {
    const runner = makeRunner();
    await runner.start(CTX);
    const before = machine.getSnapshot().state;
    const verdict = await runner.handleEngineState({
      state: 'completed',
      taskId: 'task-old',
      results: {},
      errors: [],
    });
    expect(verdict.ignored).toBe(true);
    expect(machine.getSnapshot().state).toBe(before);

    runner.onHeartbeat({ taskId: 'task-old', module: 'Photos', phase: 'Photos_Albums' });
    expect(store.loadCheckpoint('task-1').module).not.toBe('Photos');
  });

  it('快照暴露产品阶段/标志/人话标签', async () => {
    const runner = makeRunner();
    await runner.start(CTX);
    const snap = runner.getSnapshot();
    expect(snap.phase).toBe('running');
    expect(snap.flags).toMatchObject({ pausing: false, resuming: false, stalled: false, cancelling: false });
    expect(snap.label).toContain('我的空间');
    expect(snap.canPause).toBe(true);
    expect(snap.canCancel).toBe(true);
  });

  it('引擎未就绪时 resumeTask 拒绝且不改任务状态（重启后未登录不丢恢复卡片）', async () => {
    const runner = createTaskRunner({
      machine,
      engine,
      store,
      downloads,
      stats,
      avatar,
      runtime,
      bridge: { ready: false },
      dropContext,
      push,
      log: silentLog,
      now: () => 1_000_000,
    });
    store.createTask({ taskId: 'task-g', targetDir: 'D:/restore3', modules: ['Photos'], runId: 'r1' });
    store.patchCheckpoint('task-g', { state: 'paused', runId: 'r1', module: 'Photos' });

    await expect(runner.resumeTask('task-g')).rejects.toThrow(/引擎未就绪/);
    const stored = store.readTask('task-g');
    expect(stored.summary).toBeFalsy();
    expect(stored.checkpoint.state).toBe('paused');
    expect(store.scan().filter((t) => t.recoverable).map((t) => t.taskId)).toContain('task-g');
  });

  it('resumeTask 从 checkpoint 恢复；abandonTask 写终态不再可恢复', async () => {
    const runner = makeRunner();
    store.createTask({ taskId: 'task-r', targetDir: 'D:/restore', modules: ['Photos'], runId: 'r1' });
    store.patchCheckpoint('task-r', {
      state: 'paused',
      runId: 'r1',
      module: 'Photos',
      phase: 'Photos_Albums',
    });

    const resumed = await runner.resumeTask('task-r');
    expect(resumed.ok).toBe(true);
    expect(engine.start).toHaveBeenCalledWith(
      expect.objectContaining({
        resumeFrom: { module: 'Photos', phase: 'Photos_Albums' },
      })
    );
    machine.dispatch('cancel');

    store.createTask({ taskId: 'task-x', targetDir: 'D:/restore2', modules: ['Messages'], runId: 'r1' });
    store.patchCheckpoint('task-x', { state: 'paused', runId: 'r1' });
    const abandoned = await runner.abandonTask('task-x');
    expect(abandoned.ok).toBe(true);
    expect(store.loadSummary('task-x').state).toBe('cancelled');
  });
});

describe('cancel', () => {
  it('取消命令带 taskId；取消在途时拒绝启动新任务', async () => {
    const runner = makeRunner();
    await runner.start(CTX);
    let resolveCmd;
    engine.command.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveCmd = resolve;
        })
    );

    const pending = runner.cancel();
    await Promise.resolve();
    expect(engine.command).toHaveBeenCalledWith('cancel', JSON.stringify({ taskId: 'task-1' }));
    await expect(runner.start({ ...CTX, taskId: 'task-2' })).rejects.toThrow('正在取消');
    resolveCmd({ ok: true });
    await pending;
    expect(machine.getSnapshot().state).toBe('cancelled');
  });

  it('引擎取消失败仍清空下载、落 cancelled 摘要', async () => {
    const runner = makeRunner();
    await runner.start(CTX);
    engine.command.mockRejectedValueOnce(new Error('cancel failed'));

    const res = await runner.cancel();
    expect(res.ok).toBe(true);
    expect(downloads.cancelTask).toHaveBeenCalledWith('task-1');
    expect(dropContext).toHaveBeenCalledWith('task-1');
    expect(machine.getSnapshot().state).toBe('cancelled');
    expect(store.loadSummary('task-1')).toMatchObject({
      state: 'cancelled',
      runId: 'task-1-r1',
    });
  });
});

describe('checkpoint / 引擎事实', () => {
  it('心跳按 module/phase 写 checkpoint，同阶段不重复写 journal', async () => {
    const runner = makeRunner();
    await runner.start(CTX);

    runner.onHeartbeat({ taskId: 'task-1', module: 'Photos', phase: 'Photos' });
    expect(store.loadCheckpoint('task-1')).toMatchObject({
      state: 'running',
      module: 'Photos',
      phase: 'Photos',
    });
    const starts = () =>
      store.readJournal('task-1').filter((e) => e.type === 'phase-start').length;
    const n = starts();

    runner.onHeartbeat({ taskId: 'task-1', module: 'Photos', phase: 'Photos' });
    expect(starts()).toBe(n);

    runner.onHeartbeat({
      taskId: 'task-1',
      module: 'Photos',
      phase: 'Photos_Albums_Like',
    });
    expect(starts()).toBe(n + 1);
    expect(store.loadCheckpoint('task-1').phase).toBe('Photos_Albums_Like');
  });

  it('completed 事实 → finalizing 收尾 → completed + summary + 完成页推送', async () => {
    const runner = makeRunner();
    await runner.start(CTX);

    const verdict = await runner.handleEngineState({
      taskId: 'task-1',
      state: 'completed',
      errors: [{ module: 'Photos', message: 'x' }],
      results: { Messages: 'ok' },
      target: { uin: '123' },
    });
    expect(verdict.ok).toBe(true);
    expect(machine.getSnapshot().state).toBe('completed');
    // 收尾链：电源锁 → 统计 → 完成页 → 释放
    expect(runtime.holdPowerSave).toHaveBeenCalled();
    expect(stats.recordBackup).toHaveBeenCalledWith(
      expect.objectContaining({
        taskId: 'task-1',
        targetDir: 'D:/No.3',
        startedAt: expect.any(Number),
      })
    );
    expect(push).toHaveBeenCalledWith(
      PushChannels.backupCompleted,
      expect.objectContaining({
        record: expect.objectContaining({ taskId: 'task-1' }),
        downloads: expect.objectContaining({ pending: 2, running: 1 }),
      })
    );
    expect(push).toHaveBeenCalledWith(PushChannels.backupFinalizing, { active: false });
    expect(runtime.releasePowerSave).toHaveBeenCalled();
    expect(store.loadSummary('task-1')).toMatchObject({
      state: 'completed',
      runId: 'task-1-r1',
      results: { Messages: 'ok' },
      target: { uin: '123' },
    });
    expect(store.loadSummary('task-1').errors).toHaveLength(1);
    expect(store.readJournal('task-1').map((e) => e.type)).toEqual(
      expect.arrayContaining(['finalize-start', 'finalize-end', 'finished'])
    );
    expect(store.readJournal('task-1').at(-1)).toMatchObject({
      type: 'finished',
      data: { state: 'completed', errors: 1 },
    });
  });

  it('终态后引擎补发事实 → 幂等，不重复写 summary/journal', async () => {
    const runner = makeRunner();
    await runner.start(CTX);
    await runner.cancel();
    const before = store.readJournal('task-1').length;

    const verdict = await runner.handleEngineState({ taskId: 'task-1', state: 'cancelled' });
    expect(verdict).toMatchObject({ ok: true, idempotent: true });
    expect(store.readJournal('task-1')).toHaveLength(before);
    expect(store.loadSummary('task-1').state).toBe('cancelled');
  });

  it('finalizing 期间取消 → 不推完成页，回滚历史记录', async () => {
    const runner = makeRunner();
    await runner.start(CTX);
    let resolveRecord;
    stats.recordBackup.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveRecord = resolve;
        })
    );

    const completing = runner.handleEngineState({
      taskId: 'task-1',
      state: 'completed',
      results: {},
    });
    await vi.waitFor(() => expect(machine.getSnapshot().state).toBe('finalizing'));
    await vi.waitFor(() => expect(typeof resolveRecord).toBe('function'));

    const cancelling = runner.cancel();
    resolveRecord({ taskId: 'task-1', files: 1 });
    await Promise.all([completing, cancelling]);

    expect(machine.getSnapshot().state).toBe('cancelled');
    expect(push).not.toHaveBeenCalledWith(PushChannels.backupCompleted, expect.anything());
    expect(stats.deleteHistory).toHaveBeenCalledWith('task-1');
    expect(store.loadSummary('task-1').state).toBe('cancelled');
  });

  it('module-done → 写 phase-end', async () => {
    const runner = makeRunner();
    await runner.start(CTX);
    runner.handleModuleDone({ module: 'Messages' });
    expect(store.readJournal('task-1').at(-1)).toMatchObject({
      type: 'phase-end',
      data: { module: 'Messages' },
    });
  });

  it('failed 事实 → 状态 failed + summary（fatal 错误）', async () => {
    const runner = makeRunner();
    await runner.start(CTX);
    const verdict = await runner.handleEngineState({
      taskId: 'task-1',
      state: 'failed',
      error: '磁盘空间不足',
    });
    expect(verdict.ok).toBe(true);
    expect(machine.getSnapshot().state).toBe('failed');
    expect(store.loadSummary('task-1')).toMatchObject({
      state: 'failed',
      error: '磁盘空间不足',
    });
    expect(store.readJournal('task-1').at(-1)).toMatchObject({
      type: 'finished',
      data: { state: 'failed' },
    });
  });

  it('getState 返回任务快照、runId 与可恢复任务', async () => {
    const runner = makeRunner();
    await runner.start(CTX);
    // 另一个中断任务
    store.createTask({ taskId: 'task-old', targetDir: 'D:/old', modules: ['Messages'] });
    store.saveCheckpoint('task-old', { state: 'running', module: 'Photos', phase: 'Photos' });

    const snap = runner.getState();
    expect(snap.task.taskId).toBe('task-1');
    expect(snap.runId).toBe('task-1-r1');
    expect(snap.recoverable.map((t) => t.taskId)).toContain('task-old');
  });
});
