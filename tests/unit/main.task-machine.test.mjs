/**
 * P3-1 任务状态机单测（架构改造计划 §5.1）
 * 覆盖：状态转移表 / 非法转移 guard / 同态幂等 / 终态 checkpoint 清除 /
 *       失败明细入快照 / 终态后新任务复位
 * 依赖注入 stub（persist/clear/push），不触碰 electron。
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('electron', () => ({
  app: { getPath: () => '/tmp/userData' },
  BrowserWindow: class {},
  shell: { openExternal: async () => {} },
}));

const { createTaskMachine, TASK_STATES, canResumePaused } = await import(
  '../../src/main/services/task-machine.js'
);

function makeMachine() {
  const persisted = [];
  const cleared = [];
  const pushed = [];
  const logged = [];
  const m = createTaskMachine({
    persist: (id, data) => persisted.push({ id, data }),
    clear: (id) => cleared.push(id),
    push: (p) => pushed.push(p),
    // §K4：任务日志写入 stub（默认实现会写 backup-<taskId>.log 文件，测试不触碰磁盘）
    log: (id, msg, level) => logged.push({ id, msg, level }),
  });
  return { m, persisted, cleared, pushed, logged };
}

const CTX = { taskId: 'task-1', targetDir: 'D:/bk', modules: ['Blogs'], config: { a: 1 } };

describe('状态转移表', () => {
  it('正常生命周期：prepare → start → pause → resume → complete', () => {
    const { m, persisted, cleared, pushed } = makeMachine();
    expect(TASK_STATES).toContain('idle');

    expect(m.dispatch('prepare', CTX).ok).toBe(true);
    expect(m.getSnapshot().state).toBe('preparing');
    expect(m.getSnapshot().taskId).toBe('task-1');
    expect(m.getSnapshot().targetDir).toBe('D:/bk');

    expect(m.dispatch('start', CTX).ok).toBe(true);
    expect(m.getSnapshot().state).toBe('running');
    // 非终态持久化 checkpoint（prepare + start 两次）
    expect(persisted.length).toBe(2);
    expect(persisted[1].data.state).toBe('running');

    expect(m.dispatch('pause').ok).toBe(true);
    expect(m.getSnapshot().state).toBe('paused');
    // v6：暂停推送必须带能力位，否则渲染层「恢复」按钮消失（实机回归）
    expect(pushed.at(-1)).toMatchObject({
      state: 'paused',
      phase: 'paused',
      canPause: false,
      canResume: true,
      canCancel: true,
    });

    expect(m.dispatch('resume').ok).toBe(true);
    expect(m.getSnapshot().state).toBe('running');
    expect(pushed.at(-1)).toMatchObject({ canPause: true, canResume: false });

    const r = m.dispatch('complete', { errors: [] });
    expect(r.ok).toBe(true);
    expect(m.getSnapshot().state).toBe('completed');
    expect(m.getSnapshot().completedAt).toBeGreaterThan(0);
    // 终态清除 checkpoint
    expect(cleared).toEqual(['task-1']);
    // 每次成功转移推送 {taskId, state, modules}（modules 供渲染层模块清单/进度分母对齐）
    expect(pushed.at(-1)).toMatchObject({
      taskId: 'task-1',
      state: 'completed',
      phase: 'completed',
      modules: ['Blogs'],
    });
  });

  it('引擎 running 事件：preparing→running；paused 不因迟到 running 被误恢复', () => {
    const { m } = makeMachine();
    m.dispatch('prepare', CTX);
    expect(m.dispatch('engineRunning', { taskId: 'task-1' }).ok).toBe(true);
    expect(m.getSnapshot().state).toBe('running');

    m.dispatch('pause');
    // v6：用户暂停是强意图，迟到的 engineRunning 必须被拒绝
    expect(m.dispatch('engineRunning', {}).ok).toBe(false);
    expect(m.getSnapshot().state).toBe('paused');
    // 显式恢复才允许回到 running
    expect(m.dispatch('resumeRequest').ok).toBe(true);
    expect(m.dispatch('resume').ok).toBe(true);
    expect(m.getSnapshot().state).toBe('running');
  });

  it('running 态收到引擎过滤后的 modules：同态也同步清单并推送（他人模式分母对齐）', () => {
    const { m, pushed } = makeMachine();
    m.dispatch('prepare', CTX);
    m.dispatch('start', { ...CTX, modules: ['Blogs', 'Friends'] }); // 所选清单
    expect(pushed.at(-1).modules).toEqual(['Blogs', 'Friends']);

    // 引擎 running 事件携带过滤后的实际执行清单（同态：主进程已 running）
    const r = m.dispatch('engineRunning', { taskId: 'task-1', modules: ['Blogs'] });
    expect(r.ok).toBe(true);
    expect(r.idempotent).toBe(true);
    expect(pushed.at(-1).modules).toEqual(['Blogs']);
  });
});

describe('guard：非法转移拒绝', () => {
  it('idle 态直接 start / pause / resume 均拒绝', () => {
    const { m } = makeMachine();
    expect(m.dispatch('start', CTX).ok).toBe(false);
    expect(m.dispatch('pause').ok).toBe(false);
    expect(m.dispatch('resume').ok).toBe(false);
    expect(m.getSnapshot().state).toBe('idle');
  });

  it('completed 态不可 pause/cancel；idle 态不可 complete', () => {
    const { m } = makeMachine();
    m.dispatch('prepare', CTX);
    m.dispatch('start', CTX);
    m.dispatch('complete', { errors: [] });
    expect(m.dispatch('pause').ok).toBe(false);
    expect(m.dispatch('cancel').ok).toBe(false);
    expect(m.getSnapshot().state).toBe('completed');
  });

  it('未知事件拒绝', () => {
    const { m } = makeMachine();
    const r = m.dispatch('noSuchEvent');
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/未知事件/);
  });
});

describe('幂等与终态后复位', () => {
  it('同态事件幂等（主进程已 pause，引擎 paused 事件随后到达）', () => {
    const { m, pushed } = makeMachine();
    m.dispatch('prepare', CTX);
    m.dispatch('start', CTX);
    m.dispatch('pause');
    const before = pushed.length;
    const r = m.dispatch('pause'); // 引擎 paused 事件
    expect(r.ok).toBe(true);
    expect(r.idempotent).toBe(true);
    expect(pushed.length).toBe(before); // 幂等不重复推送
  });

  it('cancelled 后新任务 prepare 复位上下文（P0 回归：取消→立即再备份）', () => {
    const { m } = makeMachine();
    m.dispatch('prepare', CTX);
    m.dispatch('start', CTX);
    m.dispatch('cancel');
    expect(m.getSnapshot().state).toBe('cancelled');

    const ctx2 = { taskId: 'task-2', targetDir: 'D:/bk2', modules: ['Photos'], config: null };
    const r = m.dispatch('prepare', ctx2);
    expect(r.ok).toBe(true);
    const snap = m.getSnapshot();
    expect(snap.state).toBe('preparing');
    expect(snap.taskId).toBe('task-2');
    expect(snap.targetDir).toBe('D:/bk2');
    expect(snap.errors).toEqual([]);
    expect(snap.error).toBe(null);
    expect(snap.completedAt).toBe(null);
  });
});

describe('失败明细与错误记录', () => {
  it('complete 事件携带模块级 errors 入快照（P0-3 遗留项）', () => {
    const { m } = makeMachine();
    m.dispatch('prepare', CTX);
    m.dispatch('start', CTX);
    const errors = [{ module: 'Photos', phase: 'run', code: 'MODULE_FAILED', message: '网络断了' }];
    m.dispatch('complete', { errors });
    expect(m.getSnapshot().errors).toEqual(errors);
  });

  it('fail 事件记录错误消息并进入终态', () => {
    const { m, cleared } = makeMachine();
    m.dispatch('prepare', CTX);
    m.dispatch('start', CTX);
    m.dispatch('fail', { taskId: 'task-1', error: '引擎未就绪' });
    const snap = m.getSnapshot();
    expect(snap.state).toBe('failed');
    expect(snap.error).toBe('引擎未就绪');
    expect(cleared).toContain('task-1');
  });
});

/**
 * v5.5 M0：paused reason 与引擎生命周期事实事件（plans/v5.5.md §4.3）
 *  - pause 默认 user；引擎崩溃/关窗 → engineLost → paused(engine_lost)，checkpoint 保留
 *  - 离开 qzone → authLost；限流 → rateLimited
 *  - 空闲态这些事件被 from 守卫拒绝；resume 清原因；终态清原因
 */
describe('v5.5 M0 paused reason 与生命周期事件', () => {
  it('手动 pause 携带 user 原因并随推送透传；resume 清除', () => {
    const { m, pushed } = makeMachine();
    m.dispatch('prepare', CTX);
    m.dispatch('start', CTX);
    expect(m.dispatch('pause', { reason: 'user' }).ok).toBe(true);
    expect(m.getSnapshot().pausedReason).toBe('user');
    expect(pushed.at(-1).pausedReason).toBe('user');
    m.dispatch('resume');
    expect(m.getSnapshot().pausedReason).toBe(null);
  });

  it('无 reason 的 pause 默认 user（渲染层兼容旧推送）', () => {
    const { m } = makeMachine();
    m.dispatch('prepare', CTX);
    m.dispatch('start', CTX);
    m.dispatch('pause');
    expect(m.getSnapshot().pausedReason).toBe('user');
  });

  it('engineLost：running → paused(engine_lost)，checkpoint 保留（可重建继续）', () => {
    const { m, persisted, cleared } = makeMachine();
    m.dispatch('prepare', CTX);
    m.dispatch('start', CTX);
    const r = m.dispatch('engineLost', { reason: '渲染进程崩溃' });
    expect(r.ok).toBe(true);
    const snap = m.getSnapshot();
    expect(snap.state).toBe('paused');
    expect(snap.pausedReason).toBe('engine_lost');
    // 非终态：checkpoint 持续保留（最后一份 = paused 迁移写入）
    expect(cleared).toEqual([]);
    expect(persisted.at(-1).data.state).toBe('paused');
  });

  it('authLost / rateLimited → paused(对应原因)', () => {
    const { m } = makeMachine();
    m.dispatch('prepare', CTX);
    m.dispatch('start', CTX);
    m.dispatch('authLost', { reason: '已离开 qzone 页面' });
    expect(m.getSnapshot().state).toBe('paused');
    expect(m.getSnapshot().pausedReason).toBe('auth_lost');

    // 回 running 后再次因限流暂停
    m.dispatch('resume');
    m.dispatch('rateLimited');
    expect(m.getSnapshot().pausedReason).toBe('rate_limited');
  });

  it('空闲态 engineLost/authLost/rateLimited 被 from 守卫拒绝', () => {
    const { m } = makeMachine();
    expect(m.dispatch('engineLost').ok).toBe(false);
    expect(m.dispatch('authLost').ok).toBe(false);
    expect(m.dispatch('rateLimited').ok).toBe(false);
    expect(m.getSnapshot().state).toBe('idle');
  });

  it('终态清空 pausedReason；cancelled 后可重新 prepare', () => {
    const { m } = makeMachine();
    m.dispatch('prepare', CTX);
    m.dispatch('start', CTX);
    m.dispatch('engineLost');
    m.dispatch('cancel');
    expect(m.getSnapshot().pausedReason).toBe(null);
    expect(m.dispatch('prepare', CTX).ok).toBe(true);
    expect(m.getSnapshot().pausedReason).toBe(null);
  });
});

describe('paused 恢复守卫（v5.5 M0 补）', () => {
  it('engine_lost / auth_lost 不可直接恢复；user / rate_limited 可恢复', () => {
    expect(canResumePaused('engine_lost')).toBe(false);
    expect(canResumePaused('auth_lost')).toBe(false);
    expect(canResumePaused('user')).toBe(true);
    expect(canResumePaused('rate_limited')).toBe(true);
    expect(canResumePaused(null)).toBe(true);
    expect(canResumePaused(undefined)).toBe(true);
  });
});

describe('v5.5 M1 状态收口（pausing/resuming/finalizing/stalled）', () => {
  it('暂停中：pauseRequest → pausing；失败回滚 running，成功进入 paused', () => {
    const { m, persisted } = makeMachine();
    m.dispatch('prepare', CTX);
    m.dispatch('start', CTX);

    expect(m.dispatch('pauseRequest').ok).toBe(true);
    expect(m.getSnapshot().state).toBe('pausing');
    expect(persisted.at(-1).data.state).toBe('pausing');

    expect(m.dispatch('pauseFailed').ok).toBe(true);
    expect(m.getSnapshot().state).toBe('running');

    m.dispatch('pauseRequest');
    expect(m.dispatch('pause', { reason: 'user' }).ok).toBe(true);
    expect(m.getSnapshot()).toMatchObject({ state: 'paused', pausedReason: 'user' });
  });

  it('恢复中：resumeRequest → resuming；失败回滚 paused，成功回到 running', () => {
    const { m, persisted } = makeMachine();
    m.dispatch('prepare', CTX);
    m.dispatch('start', CTX);
    m.dispatch('pause');

    expect(m.dispatch('resumeRequest').ok).toBe(true);
    expect(m.getSnapshot().state).toBe('resuming');
    expect(persisted.at(-1).data.state).toBe('resuming');

    expect(m.dispatch('resumeFailed').ok).toBe(true);
    expect(m.getSnapshot()).toMatchObject({ state: 'paused', pausedReason: 'user' });

    m.dispatch('resumeRequest');
    expect(m.dispatch('resume').ok).toBe(true);
    expect(m.getSnapshot().state).toBe('running');
  });

  it('收尾：finalize → finalizing，complete 才清 checkpoint', () => {
    const { m, persisted, cleared } = makeMachine();
    m.dispatch('prepare', CTX);
    m.dispatch('start', CTX);

    expect(m.dispatch('finalize').ok).toBe(true);
    expect(m.getSnapshot().state).toBe('finalizing');
    expect(persisted.at(-1).data.state).toBe('finalizing');
    expect(cleared).toEqual([]);

    expect(m.dispatch('complete', { errors: [] }).ok).toBe(true);
    expect(m.getSnapshot().state).toBe('completed');
    expect(cleared).toEqual(['task-1']);
  });

  it('停滞：stall → stalled，unstall → running；stalled 可暂停/取消', () => {
    const { m } = makeMachine();
    m.dispatch('prepare', CTX);
    m.dispatch('start', CTX);

    expect(m.dispatch('stall').ok).toBe(true);
    expect(m.getSnapshot().state).toBe('stalled');
    expect(m.dispatch('unstall').ok).toBe(true);
    expect(m.getSnapshot().state).toBe('running');

    m.dispatch('stall');
    expect(m.dispatch('pause').ok).toBe(true);
    expect(m.getSnapshot().state).toBe('paused');

    m.dispatch('resume');
    m.dispatch('stall');
    expect(m.dispatch('cancel').ok).toBe(true);
    expect(m.getSnapshot().state).toBe('cancelled');
  });

  it('stalled 下引擎丢失 → paused(engine_lost)；finalizing 下取消 → cancelled', () => {
    const a = makeMachine();
    a.m.dispatch('prepare', CTX);
    a.m.dispatch('start', CTX);
    a.m.dispatch('stall');
    expect(a.m.dispatch('engineLost', { reason: '窗口崩溃' }).ok).toBe(true);
    expect(a.m.getSnapshot()).toMatchObject({ state: 'paused', pausedReason: 'engine_lost' });

    const b = makeMachine();
    b.m.dispatch('prepare', CTX);
    b.m.dispatch('start', CTX);
    b.m.dispatch('finalize');
    expect(b.m.dispatch('cancel').ok).toBe(true);
    expect(b.m.getSnapshot().state).toBe('cancelled');
  });
});

describe('§K4 任务日志流水', () => {
  it('每次迁移写一行；终态带结论（耗时/失败原因）', () => {
    const { m, logged } = makeMachine();
    m.dispatch('prepare', CTX);
    m.dispatch('start', CTX);
    m.dispatch('pause');
    m.dispatch('fail', { taskId: 'task-1', error: '网络中断' });

    const transitions = logged.filter((l) => l.msg.startsWith('状态迁移'));
    expect(transitions.map((l) => l.id)).toEqual(['task-1', 'task-1', 'task-1']);
    expect(transitions[0].msg).toContain('prepare');
    expect(transitions[0].msg).toContain('idle → preparing');
    expect(transitions[1].msg).toContain('checkpoint 已落盘');

    const end = logged.at(-1);
    expect(end.id).toBe('task-1');
    expect(end.level).toBe('error');
    expect(end.msg).toContain('任务结束：失败');
    expect(end.msg).toContain('网络中断');
  });

  it('complete 终态写完成结论且不再有后续日志行', () => {
    const { m, logged } = makeMachine();
    m.dispatch('prepare', CTX);
    m.dispatch('start', CTX);
    m.dispatch('complete', { errors: [{ module: 'Photos', message: 'x' }] });
    const end = logged.at(-1);
    expect(end.msg).toContain('任务结束：完成');
    expect(end.msg).toContain('失败明细 1 条');
  });
});
