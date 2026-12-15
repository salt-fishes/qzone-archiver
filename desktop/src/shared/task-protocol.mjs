/**
 * 任务协议 v2（v5.5 M1 单一来源）
 *
 * 消费方：
 *   - main：TaskRunner / EngineClient / TaskStore
 *   - preload：命令封装与通道白名单
 *   - 引擎脚本不能 import（注入执行），命令/事实字符串以本文件为准，
 *     引擎侧通过 `__engineCommands.v` 上报版本，主进程握手校验。
 *
 * 约束：零依赖，不 import electron / node 内置模块。
 */

export const TASK_PROTOCOL_VERSION = 3;

/**
 * 内部生命周期状态（v2 完整态，保留给状态机/持久化/旧测试）。
 * 产品层不再直接暴露这些状态：UI 只看 TASK_PHASES + TASK_FLAGS。
 * M0 的 task-machine 仍是子集（idle/preparing/running/paused/终态）；
 * TaskRunner 在 M1 逐步接管 pausing/resuming/finalizing/stalled。
 */
export const TASK_LIFECYCLE_STATES = Object.freeze([
  'idle',
  'preparing',
  'running',
  'pausing',
  'paused',
  'resuming',
  'finalizing',
  'stalled',
  'completed',
  'cancelled',
  'failed',
]);

/**
 * 产品级任务阶段（v6 任务收口）。
 * pausing / resuming / stalled / cancelling 不再是阶段，而是 TASK_FLAGS。
 */
export const TASK_PHASES = Object.freeze([
  'idle',
  'preparing',
  'running',
  'paused',
  'finalizing',
  'completed',
  'cancelled',
  'failed',
]);

/** 产品级标志（与阶段正交，可同时出现） */
export const TASK_FLAGS = Object.freeze(['pausing', 'resuming', 'stalled', 'cancelling']);

/**
 * 内部状态 → 产品阶段。
 * - pausing / stalled 仍属于 running（前者是按钮 ack，后者是活性告警）
 * - resuming 仍属于 paused（恢复还没真正开始）
 */
export function toTaskPhase(state) {
  switch (state) {
    case 'pausing':
    case 'stalled':
      return 'running';
    case 'resuming':
      return 'paused';
    case 'idle':
    case 'preparing':
    case 'running':
    case 'paused':
    case 'finalizing':
    case 'completed':
    case 'cancelled':
    case 'failed':
      return state;
    default:
      return 'idle';
  }
}

/** 内部状态 → 产品标志 */
export function toTaskFlags(state) {
  return {
    pausing: state === 'pausing',
    resuming: state === 'resuming',
    stalled: state === 'stalled',
    cancelling: false,
  };
}

export function isTaskPhase(value) {
  return TASK_PHASES.includes(value);
}

export const TERMINAL_TASK_STATES = Object.freeze(['completed', 'cancelled', 'failed']);

/** 非终态且需要恢复/展示的状态 */
export const ACTIVE_TASK_STATES = Object.freeze([
  'preparing',
  'running',
  'pausing',
  'paused',
  'resuming',
  'finalizing',
  'stalled',
]);

/** paused 原因（与 M0 task-machine 保持一致） */
export const PAUSED_REASONS = Object.freeze(['user', 'engine_lost', 'auth_lost', 'rate_limited']);

/**
 * 可直接 resume 的暂停原因：
 * engine_lost / auth_lost 时引擎会话已失效，新引擎里没有运行中的任务，
 * 直接 resume 只会把状态误置回 running。
 */
export const RESUMABLE_PAUSED_REASONS = Object.freeze(['user', 'rate_limited']);

export function canResumePaused(reason) {
  return reason == null || RESUMABLE_PAUSED_REASONS.includes(reason);
}

/**
 * 由产品阶段 + 标志推导 UI 可执行能力。
 * 主进程推送与 getSnapshot 共用，避免渲染层在收到状态事件后丢失 canResume
 * （v6 实机：暂停后「恢复」按钮消失，只能重启应用）。
 */
export function taskCapabilities(phase, flags = {}, pausedReason = null) {
  const cancelling = !!flags.cancelling;
  return {
    canPause: phase === 'running' && !flags.pausing && !cancelling,
    canResume:
      phase === 'paused' &&
      canResumePaused(pausedReason) &&
      !flags.resuming &&
      !cancelling,
    canCancel:
      ['preparing', 'running', 'paused', 'finalizing'].includes(phase) && !cancelling,
  };
}

export function isTerminalTaskState(state) {
  return TERMINAL_TASK_STATES.includes(state);
}

export function isActiveTaskState(state) {
  return ACTIVE_TASK_STATES.includes(state);
}

/** 命令（main → engine） */
export const TASK_COMMANDS = Object.freeze({
  prepare: 'prepare',
  start: 'start',
  pause: 'pause',
  resume: 'resume',
  cancel: 'cancel',
});

/** 事实（engine → main） */
export const TASK_FACTS = Object.freeze({
  started: 'started',
  heartbeat: 'heartbeat',
  phase: 'phase',
  step: 'step',
  finished: 'finished',
  aborted: 'aborted',
});

/** 超时/节奏（RFC D1–D24 的默认值） */
export const TASK_TIMEOUTS = Object.freeze({
  /** prepare 命令 ack 上限 */
  prepareMs: 15_000,
  /** start 后必须收到 started 的上限 */
  startMs: 10_000,
  /** 暂停：引擎接受暂停命令的 ack 上限（不表示已真正停下） */
  pauseMs: 2_000,
  /**
   * 暂停落点：引擎在下一个检查点真正挂起的上限。
   * 暂停语义采用「等当前请求结束再显示已暂停」，因此不能用 2s 的 ack 超时。
   */
  pauseSettleMs: 15_000,
  /** 恢复 ack 上限 */
  resumeMs: 2_000,
  /** 取消 ack 上限；超时强制销毁引擎窗 */
  cancelMs: 3_000,
  /** 收尾（头像/统计）单项上限，防止 finalizing 永久挂起 */
  finalizeMs: 30_000,
  /** 引擎心跳间隔 */
  heartbeatMs: 2_000,
  /** 无心跳判 stalled */
  stallMs: 30_000,
  /** stalled 硬阈值（UI 强提示，不自动取消） */
  stallHardMs: 600_000,
});

/** journal 事件类型（TaskStore appendJournal 的 type） */
export const TASK_EVENT_TYPES = Object.freeze([
  'task-created',
  'run-started',
  'prepare-start',
  'prepare-ok',
  'engine-started',
  'phase-start',
  'phase-end',
  'step-start',
  'step-end',
  'heartbeat',
  'retry',
  'pause-request',
  'paused',
  'resume-request',
  'resumed',
  'cancel-request',
  'cancelled',
  'stall',
  'engine-lost',
  'finalize-start',
  'finalize-end',
  'finished',
  'interrupted',
  'abandoned',
]);

/** 命令信封（便于以后主进程/引擎统一序列化） */
export function commandEnvelope({ taskId, cmd, seq, args }) {
  return { v: TASK_PROTOCOL_VERSION, taskId, cmd, seq, args: args || {} };
}

/** 事实信封 */
export function factEnvelope({ taskId, type, seq, data }) {
  return { v: TASK_PROTOCOL_VERSION, taskId, type, seq, data: data || {} };
}
