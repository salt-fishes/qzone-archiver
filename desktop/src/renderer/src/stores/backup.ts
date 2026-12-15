/**
 * 备份 store（P4.1 真 Pinia 化：defineStore setup 写法）
 * 职责：备份运行状态（busy/paused/progress）、运行日志（logs）、下载列表（downloads）
 *       + 主进程事件订阅 + start/pause/resume/cancel + 日志导出
 * 依赖 config store（selectedModules/targetDir/buildEngineConfig），store 内组合而非模块 import。
 */
import { ref, computed, watch } from 'vue';
import { defineStore } from 'pinia';
import { useConfigStore, MODULE_META } from './config';
import { weightedModulePercent } from '../utils/phase-progress';

/* ============ 运行状态 ============
 * P3-1：主进程任务状态机为唯一事实源（backup:state-changed 派生），
 * 渲染层删除乐观置位——busy/paused 均为只读 computed，任何组件不得直接赋值。
 */

export type TaskState =
  | 'idle' | 'preparing' | 'running'
  | 'pausing' | 'paused' | 'resuming'
  | 'finalizing' | 'stalled'
  | 'completed' | 'cancelled' | 'failed';

/** 模块级失败信息（P0-3：部分模块备份失败时在成功页显著提示） */
export type BackupModuleError = { module: string; message?: string };

export type BackupResult = {
  taskId?: string | null;
  completedAt?: number;
  targetDir?: string;
  name?: string;
  total?: number;
  size?: number;
  files?: number;
  moduleCounts?: Record<string, number>;
  errors?: BackupModuleError[];
  /** 采集目标（v4.6：他人模式档案展示；缺省/旧记录 = 本人） */
  target?: { uin: string; nickname?: string };
  /** v5.5 M1：完成时仍在后台下载的媒体计数（完成页提示；下载中心有完整队列） */
  downloads?: DownloadSummary & {
    totalBytes?: number;
    doneBytes?: number;
    archiveReady?: boolean;
  };
  /** v6：采集完成 ≠ 档案就绪（媒体全部落盘/失败已处理） */
  archiveReady?: boolean;
  archiveReadyAt?: number | null;
};

export type DownloadItem = {
  id: string; name?: string; url: string; state: string; module?: string; error?: string | null;
  /** v5.5 M1：所属备份任务（下载按任务分组/筛选；独立下载无归属时为 null） */
  ownerTaskId?: string | null;
  received?: number; total?: number; percent?: number; skipped?: boolean; media?: boolean;
  /** v4.7：已重试次数（主进程重试中回置 pending 时携带） */
  retry?: number;
  /** v6：旧 downloads.json 记录，只读展示，不参与续传/重试 */
  legacy?: boolean;
};

/** v4.7：下载队列汇总（主进程 download:state-changed state=summary 推送） */
export type DownloadSummary = { pending: number; running: number; done: number; failed: number; total: number };

/**
 * 收尾可见状态（主进程 backup:finalizing 推送）：
 * 引擎已采集完、主进程还在等媒体下载落盘 / 统计归档——完成页出现前的过渡态。
 * phase: downloads=等待下载队列；stats=统计归档信息
 */
export type FinalizeState = {
  active: boolean;
  phase: string;
  pending: number;
  running: number;
  total: number;
};

/** 内部状态 → 产品阶段（主进程 v6 会直接带 phase；旧推送兜底） */
function phaseFromState(state?: string): TaskPhase {
  switch (state) {
    case 'preparing':
    case 'running':
    case 'paused':
    case 'finalizing':
    case 'completed':
    case 'cancelled':
    case 'failed':
      return state;
    case 'pausing':
    case 'stalled':
      return 'running';
    case 'resuming':
      return 'paused';
    default:
      return 'idle';
  }
}

export const DL_STATES: { key: string; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'pending', label: '排队' },
  { key: 'running', label: '下载中' },
  { key: 'done', label: '完成' },
  { key: 'failed', label: '失败' },
];

export const useBackupStore = defineStore('backup', () => {
  const cfg = useConfigStore();

  /* -------- 运行状态 -------- */

  const taskState = ref<TaskState>('idle');
  /** v6：产品级任务快照（唯一读模型）；taskState 保留给旧组件过渡 */
  const snapshot = ref<TaskSnapshot | null>(null);
  /** v6：应用重启后可继续/放弃的任务 */
  const recoverable = ref<RecoverableTask[]>([]);
  /** v6：旧版本 state/checkpoints（只读展示，不提供恢复） */
  const legacyCheckpoints = ref<
    { taskId?: string; state?: string; module?: string; startedAt?: number }[]
  >([]);
  /** v5.5 M1：当前（最近一次）备份任务 id——下载中心据此区分「本次任务 / 历史任务」 */
  const currentTaskId = ref('');
  /** v5.5 M1：活跃态包含暂停中/恢复中/收尾中/停滞——界面不得在 ack 窗口内跳回向导 */
  const busy = computed(() =>
    ['preparing', 'running', 'pausing', 'paused', 'resuming', 'stalled', 'finalizing'].includes(
      taskState.value
    )
  );
  const paused = computed(() => taskState.value === 'paused');
  /** v6：产品阶段/标志——新组件优先读这两个 */
  const phase = computed<TaskPhase>(() => snapshot.value?.phase || (taskState.value as TaskPhase));
  const flags = computed<TaskFlags>(() => snapshot.value?.flags || {});
  const pausing = computed(() => !!flags.value.pausing);
  const resuming = computed(() => !!flags.value.resuming);
  const cancelling = computed(() => !!flags.value.cancelling);
  /**
   * v5.5 M0：paused 原因（主进程 backup:state-changed 携带）——
   * user=手动暂停；engine_lost=引擎窗口丢失；auth_lost=登录态失效；rate_limited=限流保护。
   * 运行面板据此显示原因卡（引擎丢失 ≠ 用户暂停，操作指引不同）
   */
  const pausedReason = ref<string | null>(null);
  const engineReady = ref(false);
  /** 引擎加载超时/失败标记（顶栏提示「连接失败」并可重试） */
  const engineFailed = ref(false);
  /**
   * §B：引擎窗状态（主进程 engine:status-changed 驱动，窗口关闭/崩溃自动更新）。
   * v5.5 M0：默认 idle（冷启动未登录不再误显示「连接中…」，顶栏显示「未连接 · 点击重试」）。
   * ready=已连接；loading=连接中；closed=窗口已关闭；crashed=连接失败（注入失败/崩溃/加载失败）
   */
  const engineState = ref<'idle' | 'loading' | 'ready' | 'closed' | 'crashed'>('idle');
  const engineStateReason = ref('');

  /**
   * v5.5 M0：任务停滞（主进程 backup:stalled 推送——running 态 30s 无引擎心跳）。
   * stalled=true 时顶栏黄点「无响应」、运行面板显示停滞横幅（最后阶段/时长/取消入口）。
   * 心跳恢复（主进程补推 running）或任务离开 running 即解除。
   */
  const stalled = ref(false);
  const stalledInfo = ref<{ silentMs?: number; lastModule?: string; lastPhase?: string } | null>(null);

  function applyEngineStatus(p: { state?: string; reason?: string }) {
    if (!p?.state) return;
    engineState.value = p.state as typeof engineState.value;
    engineStateReason.value = p.reason || '';
    if (p.state === 'ready') {
      engineReady.value = true;
      engineFailed.value = false;
    } else {
      engineReady.value = false;
      // v5.5 M0：idle（冷启动未建窗）不算「失败」——顶栏显示「未连接」而非「连接失败」
      engineFailed.value = p.state === 'closed' || p.state === 'crashed';
    }
  }

  /** 重试引擎连接：窗口不存在时主进程会重建引擎窗并重新注入（§B④ 重连=重建） */
  async function retryEngine() {
    engineFailed.value = false;
    engineState.value = 'loading';
    engineStateReason.value = '';
    try {
      const r = await window.api.backup.engineInject();
      if (r?.ok) {
        pushLog('info', '引擎重连成功');
        return true;
      }
      engineFailed.value = true;
      engineState.value = 'crashed';
      engineStateReason.value = r?.error || '';
      pushLog('error', `引擎重连失败：${r?.error || '未知错误'}`);
      return false;
    } catch (e: any) {
      engineFailed.value = true;
      engineState.value = 'crashed';
      engineStateReason.value = e?.message || String(e);
      pushLog('error', `引擎重连异常：${e?.message || e}`);
      return false;
    }
  }
  const progress = ref<{
    module?: string; phase?: string; tip?: string; percent?: number;
    extra?: { success?: number; failed?: number; skip?: number; elapsed?: number };
  }>({});
  /**
   * v5.0：模块加权进度（0-100，阶段内单调不回退）——总进度用这个，
   * 修复"列表取完进入全文阶段，总进度从 ~30% 跳回 0%"的倒退。
   * bk.progress.percent 保留原始阶段百分比（当前模块子条显示用）。
   */
  const moduleOverall = ref(0);
  /** 同一模块内的单调基准（模块切换时清零重计） */
  let moduleOverallBase = 0;
  let moduleOverallFor = '';

  /* -------- 收尾可见状态（备份完成页出现前的过渡态） -------- */

  const finalizing = ref<FinalizeState | null>(null);
  const finalizingActive = computed(() => finalizing.value?.active === true);

  /**
   * 实际执行的模块清单（主进程 backup:state-changed 携带）：
   * 他人模式下引擎会剔除隐私模块（日记/好友/收藏），清单须以引擎为准，
   * 否则被剔除的模块在界面上永远转圈、总进度永远到不了 100%。
   * 缺省（旧主进程/首次推送前）回退为所选模块。
   */
  const activeModules = ref<string[]>([]);
  const moduleList = computed(() => (activeModules.value.length ? activeModules.value : cfg.selectedModules));

  /* -------- 用时计时器 --------
   * 放在 store 而非组件内：备份跨路由/跨组件实例时计时不中断；
   * watch 加 immediate，组件在任何时机挂载都能按当前 busy/paused 正确启动。
   * 时间戳基准：setInterval 只负责刷新显示，秒数由 Date.now 差值计算，
   * 避免窗口后台节流 / 事件风暴时累加丢拍。
   */
  const elapsedSec = ref(0);
  let tickBase = 0;   // 已累计的运行秒（暂停时结算）
  let tickStart = 0;  // 当前运行段起点时间戳
  let tickTimer: number | undefined;
  function tickStop() {
    // SSR/测试环境（auth.render/typewriter）没有 window 定时器，直接跳过
    if (tickTimer != null && typeof window !== 'undefined' && typeof window.clearInterval === 'function') {
      window.clearInterval(tickTimer);
    }
    tickTimer = undefined;
    if (tickStart) {
      tickBase += Math.floor((Date.now() - tickStart) / 1000);
      tickStart = 0;
    }
  }
  function tickStartRun() {
    if (typeof window === 'undefined' || typeof window.setInterval !== 'function') return;
    tickStart = Date.now();
    tickTimer = window.setInterval(() => {
      elapsedSec.value = tickBase + Math.floor((Date.now() - tickStart) / 1000);
    }, 500);
  }
  watch(
    [busy, paused, finalizingActive],
    ([b, p, f]) => {
      tickStop();
      // 收尾阶段（引擎已完成、等待下载落盘）也在工作，计时不停
      if ((b || f) && !p) tickStartRun();
    },
    { immediate: true }
  );

  /* -------- 运行日志 -------- */

  const logs = ref<{ time: string; level: string; message: string }[]>([]);

  function pushLog(level: string, message: string) {
    const time = new Date().toLocaleTimeString();
    logs.value.push({ time, level, message });
    if (logs.value.length > 600) logs.value.splice(0, logs.value.length - 600);
  }

  /** 导出运行日志：选择保存位置 → 写入 txt → 自动打开 */
  async function exportLogs() {
    if (logs.value.length === 0) {
      pushLog('warn', '暂无日志可导出');
      return;
    }
    const now = new Date();
    const p2 = (n: number) => String(n).padStart(2, '0');
    const stamp = `${now.getFullYear()}${p2(now.getMonth() + 1)}${p2(now.getDate())}-${p2(now.getHours())}${p2(now.getMinutes())}${p2(now.getSeconds())}`;
    try {
      const r = await window.api.fs.saveDialog({ title: '导出运行日志', defaultPath: `运行日志-${stamp}.txt` });
      if (r.canceled || !r.path) return;
      const content = [
        'QQ空间档案备份 运行日志',
        `导出时间：${now.toLocaleString()}`,
        `共 ${logs.value.length} 条`,
        '='.repeat(42),
        ...logs.value.map((l) => `[${l.time}] [${l.level}] ${l.message}`),
      ].join('\n');
      const w = await window.api.fs.writeText(r.path, content);
      if (w.ok) {
        pushLog('success', `日志已导出：${r.path}`);
        window.api.fs.openPath(r.path); // 导出后自动打开
      } else {
        pushLog('error', `日志导出失败：${w.error || '未知错误'}`);
      }
    } catch (e: any) {
      console.error('导出日志异常', e);
      pushLog('error', `日志导出异常：${e?.message || e}`);
    }
  }

  /* -------- 下载列表 -------- */

  const downloads = ref<Record<string, DownloadItem>>({});
  const downloadFilter = ref('all');
  const downloadModule = ref('all');
  /** v5.5 M1：下载中心按备份任务筛选（'all' = 全部） */
  const downloadTask = ref('all');
  /** v4.7：队列汇总（排队/下载中/完成/失败 + 总数），用于「下载中 x / 共 y」 */
  const downloadSummary = ref<DownloadSummary | null>(null);
  /** v6：任务级下载分组（下载中心卡片） */
  const downloadGroups = ref<DownloadTaskGroup[]>([]);

  /** 取消备份后置位：中断任务的失败事件不再重建列表（否则取消后残留失败条目） */
  let ignoreAfterCancel = false;

  /**
   * v4.7：下载事件高频（1 万条媒体进度）→ 合并到 ~200ms 一次刷新，
   * 避免每条 chunk 都触发 Vue 响应式重算与整表重渲染。
   */
  const pendingDownloadPatch = new Map<string, DownloadItem>();
  let downloadFlushTimer: ReturnType<typeof setTimeout> | null = null;
  function flushDownloadPatches() {
    downloadFlushTimer = null;
    if (!pendingDownloadPatch.size) return;
    const next = { ...downloads.value };
    for (const [id, patch] of pendingDownloadPatch) {
      const prev = next[id];
      next[id] = { ...(prev || {}), ...patch };
      if (patch.module && !prev?.module) next[id].module = patch.module;
    }
    pendingDownloadPatch.clear();
    downloads.value = next;
  }

  /* -------- 备份结果（成功页数据） -------- */

  /** 最近一次备份完成记录（备份完成后置位，成功页展示；再次备份/返回时清空） */
  const lastResult = ref<BackupResult | null>(null);

  /** 本次任务已完成的模块（module-done 事件收集，进行中面板逐模块清单展示） */
  const doneModules = ref<string[]>([]);

  function resetResult() {
    lastResult.value = null;
  }

  /**
   * 媒体文件任务（v4.7）：只展示多媒体文件。
   * media 由主进程按真实文件后缀判定（图片/视频/音频），
   * 说说语音、日志附件等非媒体不再混入列表。
   */
  const mediaDownloads = computed(() => Object.values(downloads.value).filter((d) => d.media === true));

  const filteredDownloads = computed(() => {
    const list = mediaDownloads.value;
    const byState = downloadFilter.value === 'all' ? list : list.filter((d) => d.state === downloadFilter.value);
    const byModule = downloadModule.value === 'all' ? byState : byState.filter((d) => d.module === downloadModule.value);
    const byTask =
      downloadTask.value === 'all' ? byModule : byModule.filter((d) => d.ownerTaskId === downloadTask.value);
    // 倒序：最新任务在前（不原地 reverse，避免污染 computed 依赖数组）
    return [...byTask].reverse();
  });
  const dlCount = computed(() => mediaDownloads.value.length);
  const dlFilterCount = computed(() => filteredDownloads.value.length);
  /** v4.7：后台仍在下载时提示「下载中 x / 共 y」 */
  const downloadingCount = computed(() => {
    // v5.5 M1 补：以本地事件队列为准，避免主进程 summary 推送滞后导致角标/卡片长期显示旧数字
    const local = Object.values(downloads.value).filter(
      (d) => d.state === 'pending' || d.state === 'running'
    ).length;
    if (Object.keys(downloads.value).length) return local;
    return downloadSummary.value
      ? downloadSummary.value.pending + downloadSummary.value.running
      : 0;
  });

  function downloadName(url: string) {
    try {
      // 去掉查询参数后再解析，避免 ? 后内容混入文件名
      const clean = String(url || '').split('?')[0];
      const u = new URL(clean);
      const segs = u.pathname.split('/').filter(Boolean);
      const last = segs.pop() || '';
      // psc/psb/psd 等相册 CDN 路径没有真实文件名（如 r.photo.store.qq.com/psc?/xxx）
      if (!last || /^ps[a-z]$/i.test(last)) {
        const key = segs.pop() || 'img';
        return `${u.hostname.replace(/\./g, '-')}-${key.slice(0, 8) || 'img'}`;
      }
      return last;
    } catch {
      return url;
    }
  }

  /**
   * v4.7：下载明细展示名 —— 「文件名（模块名）」。
   * 主进程在进度/状态事件中回传 module；这里只做展示拼接，未知模块回退文件名。
   */
  function downloadLabel(d: DownloadItem) {
    const raw = d.name || downloadName(d.url);
    // 引擎部分 CDN 图片名为 `<hash>.image/jpeg`：展示时还原成 `<hash>.jpeg`
    const file = raw.replace(/^(.*)\.(image|video|audio)\/([a-z0-9.+-]+)$/i, '$1.$3');
    const mod = d.module ? MODULE_META[d.module]?.label || d.module : '';
    // QQ 相册/视频 CDN 的文件名多为哈希或 psc 路径，直接展示没有意义；
    // 用「模块 + 媒体类型」代替，可读文件名才保留原名。
    const hashLike =
      !file ||
      /^[a-f0-9]{16,}$/i.test(file) ||
      /^\d{6,}$/.test(file) ||
      file.length > 48 ||
      /^ps[cdb][-_]/i.test(file);
    if (hashLike) {
      const ext = (file.match(/\.([a-z0-9]+)$/i) || [])[1]?.toLowerCase() || '';
      const kind = /^(mp4|m4v|mov|avi|mkv|flv|wmv|webm|ts|3gp|mpg|mpeg|rmvb)$/.test(ext)
        ? '视频'
        : /^(jpg|jpeg|png|gif|webp|bmp|heic|heif|avif|tif|tiff|svg)$/.test(ext)
          ? '图片'
          : '媒体';
      return mod ? `${mod}${kind}` : kind;
    }
    return mod ? `${file}（${mod}）` : file;
  }

  function applyDownloadState(item: DownloadItem) {
    const prev = downloads.value[item.id];
    const merged: DownloadItem = { ...(prev || {}), ...item };
    if (item.module && !prev?.module) merged.module = item.module;
    // v6：完成/失败事件可能不带 url/name，不能用空串覆盖已有值
    if (!item.url && prev?.url) merged.url = prev.url;
    if (!item.name && prev?.name) merged.name = prev.name;
    // 节流合并：立即记录到待刷表，200ms 内统一提交
    pendingDownloadPatch.set(item.id, merged);
    if (!downloadFlushTimer) {
      downloadFlushTimer = setTimeout(flushDownloadPatches, 200);
    }
  }

  /** v4.7：局部状态（清除已完成）需要立即生效，先冲刷待处理补丁 */
  function flushDownloadsNow() {
    if (downloadFlushTimer) {
      clearTimeout(downloadFlushTimer);
      downloadFlushTimer = null;
    }
    flushDownloadPatches();
  }

  function stateLabel(s: string) {
    return { pending: '排队', running: '下载中', done: '完成', failed: '失败' }[s] || s;
  }

  function formatBytes(n?: number) {
    if (!n) return '';
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
    return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
  }

  /** v6：拉取任务级下载分组（下载中心初始化/操作后刷新） */
  async function loadDownloadState() {
    try {
      const st = await window.api.download.getState();
      downloadGroups.value = Array.isArray(st?.groups) ? st.groups : [];
    } catch (e) {
      console.warn('读取下载分组失败', e);
    }
  }

  async function pauseDownloadTask(taskId: string) {
    const r = await window.api.download.pauseTask(taskId);
    await loadDownloadState();
    return r;
  }

  async function resumeDownloadTask(taskId: string) {
    const r = await window.api.download.resumeTask(taskId);
    await loadDownloadState();
    return r;
  }

  async function retryFailedDownloads(taskId?: string) {
    const r = await window.api.download.retryFailed(taskId);
    await loadDownloadState();
    return r;
  }

  function clearDoneDownloads() {
    // 同步清除主进程持久化队列（否则重启后残留）
    window.api.download
      .clearDone()
      .catch((e: any) => console.warn('清除下载队列失败', e));
    // 白名单重建：仅保留排队/下载中，其余（完成/失败/异常/幽灵条目）全部清除
    flushDownloadsNow();
    const next: Record<string, DownloadItem> = {};
    for (const [key, d] of Object.entries(downloads.value)) {
      if (d.state === 'pending' || d.state === 'running') next[key] = d;
    }
    downloads.value = next;
    pushLog('info', '已清除完成/失败的下载记录');
  }

  /* -------- 任务快照（v6） -------- */

  /**
   * 能力位兜底：状态事件只带 phase/flags 时，渲染层用同一规则推导按钮可用性；
   * 主进程已给出 can* 时以其为准（保持单一事实源）。
   */
  function deriveCapabilities(
    phase: TaskPhase,
    flags: TaskFlags,
    pausedReason: string | null,
    source?: Pick<TaskSnapshot, 'canPause' | 'canResume' | 'canCancel'>
  ) {
    const cancelling = !!flags.cancelling;
    const resumable =
      pausedReason == null || pausedReason === 'user' || pausedReason === 'rate_limited';
    const derived = {
      canPause: phase === 'running' && !flags.pausing && !cancelling,
      canResume: phase === 'paused' && resumable && !flags.resuming && !cancelling,
      canCancel:
        ['preparing', 'running', 'paused', 'finalizing'].includes(phase) && !cancelling,
    };
    return {
      canPause: source?.canPause ?? derived.canPause,
      canResume: source?.canResume ?? derived.canResume,
      canCancel: source?.canCancel ?? derived.canCancel,
    };
  }

  /** 应用主进程快照：状态/标志/结果全部以它为准，旧字段只做过渡 */
  function applySnapshot(s: TaskSnapshot | null | undefined) {
    if (!s) return;
    // 兼容旧主进程快照（只有 state，没有 phase/flags）
    const legacyState = (s as unknown as { state?: string }).state;
    const phase = (s.phase || phaseFromState(legacyState)) as TaskPhase;
    const flags: TaskFlags = {
      ...(s.flags || {}),
      stalled: s.flags?.stalled ?? legacyState === 'stalled',
      pausing: s.flags?.pausing ?? legacyState === 'pausing',
      resuming: s.flags?.resuming ?? legacyState === 'resuming',
    };
    snapshot.value = {
      ...s,
      phase,
      flags,
      pausedReason: phase === 'paused' ? s.pausedReason || 'user' : null,
      // 老主进程快照可能没有能力位：按阶段/标志兜底，避免恢复按钮凭空消失
      ...deriveCapabilities(phase, flags, phase === 'paused' ? s.pausedReason || 'user' : null, s),
    };
    if (s.taskId) currentTaskId.value = s.taskId;
    if (phase) taskState.value = phase as TaskState;
    pausedReason.value = phase === 'paused' ? s.pausedReason || 'user' : null;
    stalled.value = !!flags.stalled;
    if (Array.isArray(s.modules) && s.modules.length) activeModules.value = [...s.modules];
  }

  /** 拉取完整任务状态 + 可恢复任务（启动/重载/恢复后） */
  async function loadTaskState() {
    try {
      const st = await window.api.task.getState();
      if (st?.snapshot) applySnapshot(st.snapshot);
      else if (st?.task) applySnapshot(st.task as unknown as TaskSnapshot);
      recoverable.value = Array.isArray(st?.recoverable) ? st.recoverable : [];
      legacyCheckpoints.value = Array.isArray(st?.legacyCheckpoints) ? st.legacyCheckpoints : [];
      if (st?.runtime) {
        stalled.value = !!st.runtime.stalled;
        stalledInfo.value = st.runtime.stalled
          ? {
              silentMs: st.runtime.msSinceHeartbeat || 0,
              lastModule: st.runtime.lastHeartbeat?.module || '',
              lastPhase: st.runtime.lastHeartbeat?.phase || '',
            }
          : null;
      }
    } catch (e) {
      console.warn('读取任务快照失败', e);
    }
  }

  /** v6：继续一个未完成任务（应用重启后的恢复卡片） */
  async function resumeTask(taskId: string) {
    const r = await window.api.task.resume(taskId);
    if (!r?.ok) {
      pushLog('warn', `恢复任务失败：${r?.error || '未知原因'}`);
      return false;
    }
    pushLog('info', '已继续上次未完成的任务');
    recoverable.value = recoverable.value.filter((t) => t.taskId !== taskId);
    await loadTaskState();
    return true;
  }

  /** v6：放弃一个未完成任务（保留文件，只标记结束） */
  async function abandonTask(taskId: string) {
    const r = await window.api.task.abandon(taskId);
    if (!r?.ok) {
      pushLog('warn', `放弃任务失败：${r?.error || '未知原因'}`);
      return false;
    }
    recoverable.value = recoverable.value.filter((t) => t.taskId !== taskId);
    await loadTaskState();
    return true;
  }

  /* -------- 备份控制 -------- */

  async function startBackup(targetUin?: string, targetNickname?: string) {
    const modules = cfg.selectedModules;
    if (!cfg.targetDir) {
      pushLog('warn', '请先选择备份目标目录');
      return false;
    }
    // P3-1：不再乐观置位 busy——状态由主进程 backup:state-changed 派生
    progress.value = { module: modules[0] || '', phase: '启动', percent: 0 };
    snapshot.value = null;
    doneModules.value = [];
    activeModules.value = []; // 新任务清单以主进程推送为准（prepare 推送立即携带所选模块）
    moduleOverall.value = 0;
    moduleOverallBase = 0;
    moduleOverallFor = '';
    // 新任务清空上一轮日志，避免看起来"日志没在更新"
    logs.value = [];
    // 生成本次备份任务 ID：主进程检查点/状态推送均以 taskId 关联，缺失会导致日志显示 undefined 且无法精确追踪
    const taskId = `task-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    // v5.5 M1：新任务重置用时（此前跨任务累加，界面显示"用时 69 分钟"但任务才刚开始）
    lastTaskId = taskId;
    tickStop();
    tickBase = 0;
    elapsedSec.value = 0;
    const targetLabel = targetUin ? `他人空间 ${targetUin} 的公开内容` : '我的空间';
    pushLog('info', `开始备份：${targetLabel} · ${modules.map((m) => MODULE_META[m]?.label || m).join('、')} → ${cfg.targetDir}`);
    try {
      // v4.6：targetUin 为可选他人模式参数，缺省 undefined 时引擎行为与旧版一致
      const r = await window.api.backup.start({
        taskId,
        modules,
        targetDir: cfg.targetDir,
        config: cfg.buildEngineConfig(),
        targetUin,
        targetNickname: targetNickname || '',
        targetLabel: targetUin ? `QQ ${targetUin}` : '我的空间',
      });
      if (!r.ok) {
        pushLog('error', `启动失败：${r.error}`);
        return false;
      }
      // 拉一次完整快照，补齐 label/target/下载汇总（state-changed 是轻量增量）
      await loadTaskState();
      return true;
    } catch (e: any) {
      console.error('startBackup 异常', e);
      pushLog('error', `备份启动异常：${e?.message || e}`);
      return false;
    }
  }

  async function pause() {
    // P3-1：状态机 guard 在主进程侧，非法转移直接返回拒绝；不再乐观置位
    try {
      const r = await window.api.backup.pause(currentTaskId.value || undefined);
      if (r?.ok) {
        pushLog('info', r.pausing ? '暂停中：等待当前请求结束' : '已暂停');
      } else {
        pushLog('warn', `暂停被拒绝：${r?.error || '未知原因'}`);
      }
    } catch (e: any) {
      console.error('暂停请求失败', e);
      pushLog('error', `暂停失败：${e?.message || e}`);
    }
  }
  async function resume() {
    try {
      const r = await window.api.backup.resume(currentTaskId.value || undefined);
      if (r?.ok) pushLog('info', r.resuming ? '恢复中…' : '已恢复');
      else pushLog('warn', `恢复被拒绝：${r?.error || '未知原因'}`);
    } catch (e: any) {
      console.error('恢复请求失败', e);
      pushLog('error', `恢复失败：${e?.message || e}`);
    }
  }
  async function cancel() {
    try {
      if (snapshot.value) {
        snapshot.value = {
          ...snapshot.value,
          flags: { ...(snapshot.value.flags || {}), cancelling: true },
        };
      }
      const r = await window.api.backup.cancel(currentTaskId.value || undefined);
      if (r?.ok) pushLog('info', '已取消');
      else pushLog('warn', `取消被拒绝：${r?.error || '未知原因'}`);
    } catch (e: any) {
      pushLog('error', `取消失败：${e?.message || e}`);
    }
  }

  /* -------- 事件订阅（App.vue onMounted 调 init，onBeforeUnmount 调 dispose） -------- */

  let unsubs: (() => void)[] = [];
  /** v5.0：最近一次进入 running 的任务（区分新任务与同任务 resume，用于清下载列表） */
  let lastDownloadTaskId = '';
  /** v5.5 M1：最近一次收到 running 的任务 id——外部启动/恢复时重置用时与运行面板 */
  let lastTaskId = '';

  function initBackup() {
    if (unsubs.length) return;
    unsubs.push(
      window.api.on('backup:state-changed', (p) => {
        if (p.state === 'engine-ready') {
          // §B：保留旧推送路径兼容（真实状态以 engine:status-changed 为准）
          applyEngineStatus({ state: 'ready' });
          pushLog('success', '引擎注入完成，五层采集链路就绪');
          return;
        }
        // P3-1：状态机快照是唯一事实源，渲染层只派生（idle 之外全量采纳）
        if (p.state) taskState.value = p.state;
        // v6：同步产品级快照（phase/flags 由主进程直接给；旧事件兜底映射）
        if (p.state && p.state !== 'engine-ready') {
          const phase = (p.phase || phaseFromState(p.state)) as TaskPhase;
          const nextFlags: TaskFlags = {
            ...(snapshot.value?.flags || {}),
            ...(p.flags || {}),
            // 进入终态/暂停态时清掉停留的取消标志
            cancelling: ['completed', 'cancelled', 'failed'].includes(phase)
              ? false
              : p.flags?.cancelling ?? snapshot.value?.flags?.cancelling ?? false,
          };
          const nextPausedReason = phase === 'paused' ? p.pausedReason || 'user' : null;
          snapshot.value = {
            ...(snapshot.value || {
              taskId: null,
              phase: 'idle',
              flags: {},
              target: {},
              label: '',
            }),
            taskId: p.taskId ?? snapshot.value?.taskId ?? null,
            phase,
            flags: nextFlags,
            pausedReason: nextPausedReason,
            // v6 修复：状态事件此前丢弃 can*，暂停后「恢复」按钮不再渲染
            ...deriveCapabilities(phase, nextFlags, nextPausedReason, p as TaskSnapshot),
            modules: Array.isArray(p.modules)
              ? p.modules
              : snapshot.value?.modules || [],
          };
        }
        // v5.5 M0：paused 原因随状态机快照透传；离开 paused 即清
        pausedReason.value = p.state === 'paused' ? p.pausedReason || 'user' : null;
        // 模块清单以主进程推送为准（他人模式为引擎过滤后的实际执行清单）
        if (Array.isArray(p.modules) && p.modules.length) activeModules.value = [...p.modules];
        if (p.state === 'running') {
          if (p.taskId) currentTaskId.value = p.taskId;
          // v5.5 M1：新任务（外部启动/后续恢复）重新计时并重置运行面板；
          // 同 taskId 的 resume 不会触发（否则会把暂停前的用时清掉）
          if (p.taskId && p.taskId !== lastTaskId) {
            lastTaskId = p.taskId;
            tickStop();
            tickBase = 0;
            elapsedSec.value = 0;
            progress.value = { module: '', phase: '启动', percent: 0 };
            doneModules.value = [];
            moduleOverall.value = 0;
            moduleOverallBase = 0;
            moduleOverallFor = '';
            logs.value = [];
            pushLog('info', '检测到新的备份任务，运行面板已重置');
          }
          ignoreAfterCancel = false; // 新备份开始，恢复下载事件接收
          finalizing.value = null;
          stalled.value = false; // v5.5 M0：心跳恢复（主进程补推 running）或新任务启动 → 解除停滞
          stalledInfo.value = null;
          // 注意：此处不再重复推「开始备份」日志——startBackup 已推详细行（含目标/模块/目录），
          // 且 resume 也会进入 running，通用文案会把「已恢复」误导成「开始备份」
          // v5.0：新任务的 running（区别于同任务 resume）→ 清空下载列表，
          // 上一任务的媒体不再出现在本次列表里（主进程已同步清理终态记录）
          if (p.taskId && p.taskId !== lastDownloadTaskId) {
            lastDownloadTaskId = p.taskId;
            flushDownloadsNow();
            downloads.value = {};
            downloadSummary.value = null;
          }
        }
        if (p.state === 'paused') {
          stalled.value = false; // 暂停态不显示停滞（引擎本来就挂起，无心跳是预期）
          stalledInfo.value = null;
          const reasonText: Record<string, string> = {
            user: '已暂停，可点击「恢复」继续',
            engine_lost: '已暂停：引擎窗口丢失，请重连后重新发起备份',
            auth_lost: '已暂停：登录已失效，请重新扫码登录后重新发起备份',
            rate_limited: '已暂停：接口限流保护，建议等待 10~30 分钟后恢复；如频繁限流，可在设置关闭「获取赞列表 / 评论」',
          };
          pushLog('warn', reasonText[p.pausedReason as string] || reasonText.user);
        }
        // v5.5 M1：中间态——暂停中/恢复中/收尾中/停滞都保持运行面板，避免闪回向导
        if (p.state === 'pausing' || p.state === 'resuming') {
          stalled.value = false;
          stalledInfo.value = null;
        }
        if (p.state === 'finalizing') {
          stalled.value = false;
          stalledInfo.value = null;
          if (!finalizing.value?.active) {
            finalizing.value = { active: true, phase: 'stats', pending: 0, running: 0, total: 0 };
          }
        }
        if (p.state === 'completed' || p.state === 'cancelled' || p.state === 'failed') {
          finalizing.value = null;
          stalled.value = false;
          stalledInfo.value = null;
        }
      }),
      // v5.5 M0：任务停滞告警（running 态 30s 无引擎心跳；心跳恢复时主进程会补推 running 解除）
      window.api.on('backup:stalled', (p) => {
        stalled.value = true;
        if (snapshot.value) {
          snapshot.value = {
            ...snapshot.value,
            flags: { ...(snapshot.value.flags || {}), stalled: true },
          };
        }
        stalledInfo.value = {
          silentMs: Number(p?.silentMs) || 0,
          lastModule: p?.lastModule || '',
          lastPhase: p?.lastPhase || '',
        };
        const mins = Math.round((Number(p?.silentMs) || 0) / 60000);
        pushLog(
          'warn',
          `任务疑似停滞：${mins >= 1 ? `${mins} 分钟` : `${Math.round((Number(p?.silentMs) || 0) / 1000)} 秒`}无引擎心跳（最后阶段：${p?.lastModule || '?'}）。可取消后重新发起备份；若日志持续无输出，请到设置打开日志目录取证`
        );
      }),
      // 收尾可见状态：引擎已完成、等待下载落盘/统计归档期间持续推送剩余计数
      window.api.on('backup:finalizing', (p) => {
        if (p?.active) {
          finalizing.value = {
            active: true,
            phase: p.phase || 'downloads',
            pending: Number(p.pending) || 0,
            running: Number(p.running) || 0,
            total: Number(p.total) || 0,
          };
        } else {
          finalizing.value = null;
        }
      }),
      // §B：引擎窗状态广播——关窗/崩溃/重连成功自动更新，无需手动刷新
      window.api.on('engine:status-changed', (p) => {
        const prev = engineState.value;
        applyEngineStatus(p || {});
        if (engineState.value === prev) return;
        if (engineState.value === 'ready') {
          pushLog('success', '引擎已连接');
        } else if (engineFailed.value) {
          const label = engineState.value === 'closed' ? '引擎窗口已关闭' : '引擎连接失败';
          pushLog('warn', engineStateReason.value ? `${label}：${engineStateReason.value}` : label);
        }
      }),
      window.api.on('backup:progress', (p) => {
        progress.value = p;
        // v5.0：模块加权进度（阶段切换时原始 percent 回 0，这里按阶段表加权 + 单调钳制）
        const mod = String(p?.module || '');
        if (mod !== moduleOverallFor) {
          moduleOverallFor = mod;
          moduleOverallBase = 0;
        }
        moduleOverallBase = weightedModulePercent(
          mod,
          p?.phase,
          Number(p?.percent) || 0,
          moduleOverallBase
        );
        moduleOverall.value = moduleOverallBase;
      }),
      window.api.on('backup:log', (p) => {
        pushLog(p.level || 'info', p.message || '');
      }),
      window.api.on('backup:module-done', (p) => {
        if (p.module && !doneModules.value.includes(p.module)) doneModules.value.push(p.module);
        pushLog('success', `模块完成：${MODULE_META[p.module]?.label || p.module}`);
      }),
      window.api.on('backup:completed', async (p) => {
        // P3-1：busy/paused 复位已由 state-changed(completed) 派生，此处只处理结果数据
        // 收尾态随完成事件必然结束（finalizing:active=false 可能先到，这里再兜底一次）
        finalizing.value = null;
        if (snapshot.value) {
          snapshot.value = {
            ...snapshot.value,
            phase: 'completed',
            flags: { ...(snapshot.value.flags || {}), cancelling: false, stalled: false },
            downloads: p?.downloads || snapshot.value.downloads,
            archiveReady: !!p?.archiveReady,
            archiveReadyAt: p?.archiveReadyAt || null,
          };
        }
        // P0-3：模块失败不再静默——日志面板与成功页均显著可见
        const errs: BackupModuleError[] = Array.isArray(p?.errors) ? p.errors : [];
        if (errs.length) {
          const names = errs.map((e) => MODULE_META[e.module]?.label || e.module).join('、');
          pushLog('warn', `部分模块备份失败：${names}（详见成功页提示）`);
        } else {
          pushLog('success', '备份完成');
        }
        if (cfg.targetDir) {
          pushLog('info', `入口文件：${cfg.targetDir}\\index.html（双击浏览备份）`);
        }
        // v5.0 修复：主进程把 completed 推送移到落库之后并携带本次记录（p.record），
        // 成功页直接用它——此前先推完成、这里回查历史，拿到的是【上一次】备份的记录，
        // 导致备份好友 A 时完成页显示上一次备份 B 的数据。
        if (p?.record) {
          lastResult.value = {
            ...p.record,
            errors: errs,
            // v5.5 M1：完成与下载解耦，完成页据此提示后台下载剩余
            downloads: p?.downloads || p?.record?.downloads,
            // v6：采集完成 / 档案就绪两个标签
            archiveReady: p?.archiveReady ?? p?.record?.archiveReady,
            archiveReadyAt: p?.archiveReadyAt ?? p?.record?.archiveReadyAt,
            // 目标以引擎完成事件为准（record.target 与其同源，兜底更稳）
            target: p.record.target || p?.target,
          };
          return;
        }
        // 兜底：旧版主进程无 record 时回查历史（保持兼容）
        try {
          const r = await window.api.backup.getHistory();
          lastResult.value = {
            ...((r?.history && r.history[0]) || { targetDir: cfg.targetDir }),
            errors: errs,
            downloads: p?.downloads,
            target: p?.target,
          };
        } catch (e) {
          console.warn('读取备份结果失败', e);
          lastResult.value = { targetDir: cfg.targetDir, errors: errs, downloads: p?.downloads, target: p?.target };
        }
      }),
      window.api.on('download:state-changed', (p) => {
        // 全局状态事件（cleared/cancelled/summary）不带 taskId：同步本地列表或汇总
        if (!p.taskId) {
          if (p.state === 'task-cancelled') {
            // v6：只清该备份任务的下载项（旧的全局 cancelled 会误清其他任务）
            flushDownloadsNow();
            const next: Record<string, DownloadItem> = {};
            for (const [k, d] of Object.entries(downloads.value)) {
              if (d.ownerTaskId !== p.ownerTaskId) next[k] = d;
            }
            downloads.value = next;
            if (p.ownerTaskId && p.ownerTaskId === currentTaskId.value) {
              ignoreAfterCancel = true;
            }
            return;
          }
          if (p.state === 'summary') {
            // v4.7：主进程队列汇总（排队/下载中/完成/失败 + 总数）
            if (p.summary) downloadSummary.value = p.summary;
            // v6：任务级分组（下载中心卡片）
            if (Array.isArray(p.groups)) downloadGroups.value = p.groups;
          } else if (p.state === 'cleared') {
            // 仅清除完成/失败（与主进程 clearDone 语义一致，保留排队/下载中）
            flushDownloadsNow();
            const next: Record<string, DownloadItem> = {};
            for (const [k, d] of Object.entries(downloads.value)) {
              if (d.state === 'pending' || d.state === 'running') next[k] = d;
            }
            downloads.value = next;
          } else if (p.state === 'cancelled') {
            downloads.value = {};
            downloadSummary.value = null;
            ignoreAfterCancel = true; // 取消后中断任务的失败事件不再重建列表
          }
          return;
        }
        if (ignoreAfterCancel) return;
        // 下载文件详情在「下载列表」展示，不写日志（避免刷屏）
        applyDownloadState({
          id: p.taskId,
          state: p.state,
          url: p.url || '',
          name: p.name,
          module: p.module,
          media: p.media,
          skipped: p.skipped,
          retry: p.retry,
          error: p.error,
          ownerTaskId: p.ownerTaskId || null,
        });
      }),
      window.api.on('download:progress', (p) => {
        if (ignoreAfterCancel) return;
        if (p.currentUrl) {
          applyDownloadState({
            id: p.taskId, url: p.currentUrl, state: 'running', module: p.module,
            ownerTaskId: p.ownerTaskId || null,
            // v4.7：progress 事件同样带 media，缺失会让列表项在下载中阶段漏筛
            media: p.media,
            received: p.done, total: p.total,
            percent: p.total ? Math.round((p.done / p.total) * 100) : 0,
          });
        }
      }),
      window.api.on('download:item-failed', (p) => {
        if (ignoreAfterCancel) return;
        applyDownloadState({
          id: p.taskId,
          ownerTaskId: p.ownerTaskId || null,
          url: p.url,
          name: p.name,
          state: 'failed',
          error: p.error,
          module: p.module,
          media: p.media,
        });
        pushLog('error', `下载失败：${downloadName(p.url)} - ${p.error}`);
      })
    );

    // 下载列表初始化（恢复历史队列）
    window.api.download
      .getState()
      .then((st) => {
        for (const q of st?.queue || []) {
          applyDownloadState({
            id: q.id,
            ownerTaskId: q.taskId || null,
            url: q.url,
            name: q.name,
            state: q.state,
            error: q.error,
            module: q.module,
            media: q.media,
            legacy: q.legacy === true,
          });
        }
        if (Array.isArray(st?.groups)) downloadGroups.value = st.groups;
        flushDownloadsNow();
      })
      .catch((e) => console.warn('读取下载队列失败', e));

    // v6：完整任务快照 + 可恢复任务（渲染层重载/启动后恢复任务态、停滞与恢复卡片）
    loadTaskState();
  }

  function disposeBackup() {
    flushDownloadsNow();
    unsubs.forEach((fn) => fn());
    unsubs = [];
  }

  return {
    // 状态
    taskState, snapshot, phase, flags, pausing, resuming, cancelling, recoverable, legacyCheckpoints,
    busy, paused, pausedReason, engineReady, engineFailed, engineState, engineStateReason, progress, moduleOverall, elapsedSec, logs, downloads,
    stalled, stalledInfo,
    lastResult, resetResult, doneModules, finalizing, finalizingActive, activeModules, moduleList,
    currentTaskId,
    downloadFilter, downloadModule, downloadTask, mediaDownloads, filteredDownloads,
    dlCount, dlFilterCount, DL_STATES, downloadSummary, downloadGroups, downloadingCount,
    // 函数
    retryEngine, pushLog, exportLogs, downloadName, downloadLabel, applyDownloadState, stateLabel,
    formatBytes, clearDoneDownloads, loadDownloadState,
    pauseDownloadTask, resumeDownloadTask, retryFailedDownloads,
    startBackup, pause, resume, cancel,
    loadTaskState, resumeTask, abandonTask,
    initBackup, disposeBackup,
  };
});
