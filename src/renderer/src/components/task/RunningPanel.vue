<script setup lang="ts">
/**
 * 任务进行中面板（v4.6）：大进度环 + 模块清单 + 日志/下载抽屉 + 暂停/恢复/取消
 * 数据全部来自 backup store（主进程状态机为唯一事实源）
 */
import { computed, ref, nextTick, watch } from 'vue';
import { NButton, NProgress, NDrawer, NDrawerContent, NTag, useDialog } from 'naive-ui';
import { AnimatePresence, Motion } from 'motion-v';
import { useBackupStore, DL_STATES } from '../../stores/backup';
import { useAuthStore } from '../../stores/auth';
import { MODULE_META, MODULE_ICONS } from '../../stores/config';
import VirtualList from '../common/VirtualList.vue';

const bk = useBackupStore();
const auth = useAuthStore();
const dialog = useDialog();

const paused = computed(() => bk.paused);
/** v6：产品级标志（来自单一快照，不再从 taskState 猜） */
const pausing = computed(() => bk.pausing);
const resuming = computed(() => bk.resuming);
const cancelling = computed(() => bk.cancelling);
/**
 * v5.5 M0 补：engine_lost/auth_lost 的引擎会话已失效（窗口重建/页面离开 qzone），
 * 新引擎里没有运行中的任务，直接“恢复”只会把状态误置回 running。
 * 这两种原因只展示处置卡（重连/登录 + 取消后重发），不提供通用恢复按钮。
 */
const canResume = computed(() => {
  if (bk.snapshot) return !!bk.snapshot.canResume;
  const r = bk.pausedReason;
  return !r || r === 'user' || r === 'rate_limited';
});
/** 当前阶段进度（0-100，阶段内原始百分比，子条显示用） */
const modulePercent = computed(() => bk.progress?.percent ?? 0);
/** 收尾可见状态（引擎已完成、等待下载落盘/统计归档） */
const finalizingActive = computed(() => bk.finalizingActive);
const finalizeTip = computed(() => {
  const f = bk.finalizing;
  if (!f) return '';
  if (f.phase === 'stats') return '正在统计归档信息…';
  const left = (f.pending || 0) + (f.running || 0);
  return left > 0
    ? `等待媒体下载落盘（剩余 ${left} 项），完成后自动进入结果页`
    : '正在准备完成页…';
});
/**
 * 总体进度：已完成模块数 + 当前模块加权进度（v5.0：阶段内单调不回退），
 * 按**实际执行的模块清单**（bk.moduleList：他人模式为引擎过滤后的清单）折算。
 * 此前用所选模块数——被剔除的隐私模块永远完不成，总进度到不了 100%。
 */
const overallPercent = computed(() => {
  const list = bk.moduleList;
  const total = list.length;
  if (!total) return modulePercent.value;
  const done = bk.doneModules.filter((m) => list.includes(m)).length;
  const frac = Math.min(100, Math.max(0, bk.moduleOverall)) / 100;
  return Math.min(99, Math.round(((done + frac) / total) * 100));
});
/** 环形进度：收尾阶段采集已 100% 完成，明确显示满环 + 「收尾中」 */
const ringPercent = computed(() => (finalizingActive.value ? 100 : overallPercent.value));
const currentLabel = computed(() => {
  const m = bk.progress?.module || '';
  return MODULE_META[m]?.label || m || '正在启动';
});
const extra = computed(() => bk.progress?.extra || {});

/** 模块清单（含完成态；以主进程推送的实际执行清单为准） */
const moduleItems = computed(() =>
  bk.moduleList.map((m) => ({
    key: m,
    label: MODULE_META[m]?.label || m,
    icon: MODULE_ICONS[m] || '',
    done: bk.doneModules.includes(m),
    active: bk.progress?.module === m,
  }))
);

const showLogs = ref(false);
const showDownloads = ref(false);
const logListRef = ref<HTMLElement | null>(null);
let logPinnedToBottom = true;

function onLogScroll() {
  const el = logListRef.value;
  if (!el) return;
  logPinnedToBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
}

function scrollLogsToBottom() {
  const el = logListRef.value;
  if (el) el.scrollTop = el.scrollHeight;
}

watch(showLogs, async (open) => {
  if (!open) {
    logPinnedToBottom = true;
    return;
  }
  logPinnedToBottom = true;
  await nextTick();
  scrollLogsToBottom();
});

watch(
  () => bk.logs.length,
  async () => {
    if (!showLogs.value || !logPinnedToBottom) return;
    await nextTick();
    scrollLogsToBottom();
  }
);

const dlCount = computed(() => bk.dlCount);
const dlFailed = computed(() => bk.mediaDownloads.filter((d) => d.state === 'failed').length);
/** v4.7：后台仍在下载的媒体数（采集完成 ≠ 媒体下载完成） */
const dlActive = computed(() => bk.downloadingCount);

function onCancel() {
  dialog.warning({
    title: '取消备份？',
    content: finalizingActive.value
      ? '收尾会中止，已采集的内容与已下载文件会保留在目标目录。'
      : '正在进行的备份将被中止，本次进度不会保留；已下载的文件会留在目标目录。',
    positiveText: '取消备份',
    negativeText: '继续备份',
    onPositiveClick: () => bk.cancel(),
  });
}

/** v5.5 M0：停滞横幅明细（最后阶段 + 无心跳时长） */
const stallDetail = computed(() => {
  const info = bk.stalledInfo;
  const mod = info?.lastModule ? MODULE_META[info.lastModule]?.label || info.lastModule : '';
  const sec = Math.round((info?.silentMs || 0) / 1000);
  const dur = sec >= 120 ? `${Math.floor(sec / 60)} 分钟${sec % 60 ? ` ${sec % 60} 秒` : ''}` : `${sec} 秒`;
  const phase = mod || info?.lastPhase || '';
  return `${phase ? `最后阶段：${phase}，` : ''}已 ${dur} 无引擎心跳`;
});

/** v5.5 M0：非用户暂停的原因卡文案与动作（引擎丢失/登录失效/限流的处置指引各不相同） */
const pauseReasonCard = computed(() => {
  const reason = bk.pausedReason;
  if (!bk.paused || !reason || reason === 'user') return null;
  if (reason === 'engine_lost') {
    return {
      type: 'error' as const,
      title: '引擎已断开（窗口被关闭或崩溃）',
      text: '已采集的文件保留在目标目录。点击「重连引擎」恢复连接；如仍无法继续，可取消后重新发起，或重启应用后从首页的恢复卡片继续。',
      actionLabel: '重连引擎',
      action: () => bk.retryEngine(),
    };
  }
  if (reason === 'auth_lost') {
    return {
      type: 'warning' as const,
      title: '登录已失效',
      text: 'QQ 空间页面已离开登录态，本次备份无法继续。请先取消本任务，重新扫码登录并新建备份；已采集的文件保留，重启应用后也可从首页恢复卡片继续。',
      actionLabel: '扫码登录',
      action: () => auth.login(),
    };
  }
  return {
    type: 'warning' as const,
    title: '接口限流保护',
    text: 'QQ 空间接口连续异常，已暂停请求以避免加重限制。建议等待 10~30 分钟后点击「恢复」继续；如仍频繁限流，可到「设置 → 内容默认设置」关闭「获取赞列表 / 评论」后重新备份。',
    actionLabel: '',
    action: null,
  };
});

function fmtElapsed(sec?: number) {
  if (sec == null || sec < 0) return '';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
</script>

<template>
  <section class="running">
    <!-- v5.5 M0：停滞横幅——30s 无引擎心跳时显示最后阶段与时长，提供日志/取消入口 -->
    <div
      v-if="bk.stalled && !paused"
      class="stall-banner"
    >
      <span class="sb-icon">⚠</span>
      <div class="sb-text">
        <b>备份疑似停滞</b>
        <span>{{ stallDetail }}</span>
      </div>
      <NButton
        size="tiny"
        quaternary
        @click="showLogs = true"
      >
        查看日志
      </NButton>
      <NButton
        size="tiny"
        type="error"
        secondary
        @click="onCancel"
      >
        取消备份
      </NButton>
    </div>

    <!-- v5.5 M0：非用户暂停的原因卡（引擎丢失/登录失效/限流的处置指引） -->
    <div
      v-if="pauseReasonCard"
      class="pause-reason"
      :class="pauseReasonCard.type"
    >
      <div class="pr-main">
        <b>{{ pauseReasonCard.title }}</b>
        <span>{{ pauseReasonCard.text }}</span>
      </div>
      <NButton
        v-if="pauseReasonCard.actionLabel"
        size="tiny"
        type="primary"
        secondary
        @click="pauseReasonCard.action?.()"
      >
        {{ pauseReasonCard.actionLabel }}
      </NButton>
    </div>

    <div class="run-card">
      <div class="run-progress">
        <NProgress
          type="circle"
          :percentage="ringPercent"
          :stroke-width="8"
          :size="132"
          :color="paused || pausing ? 'var(--gold)' : 'var(--vermilion)'"
          rail-color="var(--line)"
        >
          <div class="rp-center">
            <div class="rp-pct">
              {{ ringPercent }}%
            </div>
            <div class="rp-state">
              {{ finalizingActive ? '收尾中' : '总体进度' }}{{ paused ? ' · 已暂停' : pausing ? ' · 暂停中' : resuming ? ' · 恢复中' : '' }}
            </div>
          </div>
        </NProgress>
      </div>

      <div class="run-info">
        <div class="ri-current">
          <span class="ri-module">{{ finalizingActive ? '收尾整理' : currentLabel }}</span>
          <span class="ri-tip">{{ finalizingActive ? finalizeTip : pausing ? '正在等待当前请求结束，完成后进入暂停' : (bk.progress?.tip || bk.progress?.phase || '') }}</span>
          <span
            v-if="!finalizingActive"
            class="ri-modpct"
          >{{ modulePercent }}%</span>
        </div>
        <!-- 当前模块副进度条（收尾阶段隐藏：阶段进度已无意义） -->
        <NProgress
          v-if="!finalizingActive"
          type="line"
          :percentage="modulePercent"
          :show-indicator="false"
          :height="5"
          :border-radius="2"
          :color="paused || pausing ? 'var(--gold)' : 'var(--vermilion)'"
          rail-color="var(--line)"
        />
        <div class="ri-stats">
          <span>完成模块 <b>{{ bk.doneModules.filter((m) => bk.moduleList.includes(m)).length }}/{{ bk.moduleList.length }}</b></span>
          <span>成功 <b>{{ extra.success ?? 0 }}</b></span>
          <span v-if="(extra.skip ?? 0) > 0">跳过 <b>{{ extra.skip }}</b></span>
          <span
            v-if="(extra.failed ?? 0) > 0"
            class="fail"
          >失败 <b>{{ extra.failed }}</b></span>
          <span v-if="dlActive > 0">媒体下载中 <b>{{ dlActive }}</b></span>
          <span>用时 <b>{{ fmtElapsed(bk.elapsedSec) }}</b></span>
        </div>
        <div class="ri-actions">
          <!-- 收尾阶段隐藏暂停/取消：状态机已进入终态，操作会被拒绝，避免误导 -->
          <template v-if="!finalizingActive">
            <NButton
              v-if="pausing"
              size="small"
              disabled
            >
              暂停中…
            </NButton>
            <NButton
              v-else-if="resuming"
              size="small"
              type="primary"
              disabled
            >
              恢复中…
            </NButton>
            <NButton
              v-else-if="!paused"
              size="small"
              @click="bk.pause()"
            >
              暂停
            </NButton>
            <NButton
              v-else-if="canResume"
              size="small"
              type="primary"
              @click="bk.resume()"
            >
              恢复
            </NButton>
          </template>
          <NButton
            v-if="cancelling"
            size="small"
            quaternary
            type="error"
            disabled
          >
            取消中…
          </NButton>
          <NButton
            v-else
            size="small"
            quaternary
            type="error"
            @click="onCancel"
          >
            取消
          </NButton>
          <span class="flex1" />
          <NButton
            size="small"
            quaternary
            @click="showLogs = true"
          >
            运行日志
            <template v-if="bk.logs.length">
              （{{ bk.logs.length }}）
            </template>
          </NButton>
          <NButton
            size="small"
            quaternary
            @click="showDownloads = true"
          >
            下载明细
            <template v-if="dlCount">
              （{{ dlCount }}<span
                v-if="dlFailed"
                class="dl-fail"
              >/失败 {{ dlFailed }}</span>）
            </template>
          </NButton>
        </div>

        <!-- 模块清单 -->
        <AnimatePresence>
          <div class="mod-track">
            <div
              v-for="m in moduleItems"
              :key="m.key"
              class="mt-item"
              :class="{ done: m.done, active: m.active, paused: paused && m.active }"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.6"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <path :d="m.icon" />
              </svg>
              <span class="mt-label">{{ m.label }}</span>
              <Motion
                v-if="m.done"
                tag="span"
                :initial="{ scale: 0.4, opacity: 0 }"
                :animate="{ scale: 1, opacity: 1 }"
                :transition="{ type: 'spring', stiffness: 500, damping: 24 }"
                class="mt-done"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2.6"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                ><path d="M5 12.5l4.2 4.2L19 7" /></svg>
              </Motion>
              <span
                v-else-if="m.active"
                class="mt-spin"
              />
            </div>
          </div>
        </AnimatePresence>
      </div>
    </div>

    <!-- 日志抽屉 -->
    <NDrawer
      v-model:show="showLogs"
      :width="560"
      placement="right"
    >
      <NDrawerContent
        title="运行日志"
        closable
      >
        <div
          ref="logListRef"
          class="log-list app-scroll"
          @scroll.passive="onLogScroll"
        >
          <div
            v-for="(l, i) in bk.logs"
            :key="i"
            class="log-line"
            :class="l.level"
          >
            <span class="log-time">{{ l.time }}</span>
            <span class="log-msg">{{ l.message }}</span>
          </div>
        </div>
        <template #footer>
          <NButton
            size="small"
            @click="bk.exportLogs()"
          >
            导出日志
          </NButton>
        </template>
      </NDrawerContent>
    </NDrawer>

    <!-- 下载明细抽屉 -->
    <NDrawer
      v-model:show="showDownloads"
      :width="620"
      placement="right"
    >
      <NDrawerContent
        title="下载明细"
        closable
      >
        <div class="dl-toolbar">
          <button
            v-for="s in DL_STATES"
            :key="s.key"
            type="button"
            class="dl-filter"
            :class="{ active: bk.downloadFilter === s.key }"
            @click="bk.downloadFilter = s.key"
          >
            {{ s.label }}
          </button>
          <span class="flex1" />
          <NButton
            size="tiny"
            quaternary
            @click="bk.clearDoneDownloads()"
          >
            清除已完成
          </NButton>
        </div>
        <div class="dl-list app-scroll">
          <!-- v4.7：虚拟滚动（1 万条媒体不虚拟化会把界面拖垮） -->
          <VirtualList
            :items="bk.filteredDownloads"
            :item-height="34"
          >
            <template #default="{ item: d }">
              <div class="dl-row">
                <div
                  class="dl-name"
                  :title="bk.downloadLabel(d)"
                >
                  {{ bk.downloadLabel(d) }}
                </div>
                <NTag
                  size="tiny"
                  :bordered="false"
                  :type="d.state === 'failed' ? 'error' : d.state === 'done' ? 'success' : 'default'"
                >
                  {{ bk.stateLabel(d.state) }}
                </NTag>
              </div>
            </template>
          </VirtualList>
          <div
            v-if="!bk.dlFilterCount"
            class="dl-empty"
          >
            暂无下载任务
          </div>
        </div>
      </NDrawerContent>
    </NDrawer>
  </section>
</template>

<style scoped>
.running {
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
}
/* 停滞横幅 */
.stall-banner {
  display: flex;
  align-items: center;
  gap: var(--sp-1);
  padding: var(--sp-1) var(--sp-2);
  border-radius: var(--radius);
  border: 1px solid var(--gold-line);
  background: var(--gold-soft);
  color: var(--gold-ink);
}
.stall-banner .sb-icon {
  font-size: var(--fs-h2);
}
.sb-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
  min-width: 0;
  font-size: var(--fs-small);
  line-height: 1.6;
}
.sb-text b {
  font-size: var(--fs-body);
}
/* 暂停原因卡 */
.pause-reason {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
  padding: var(--sp-2);
  border-radius: var(--radius);
  font-size: var(--fs-small);
  line-height: 1.65;
}
.pause-reason.error {
  border: 1px solid var(--vermilion-line);
  background: var(--vermilion-soft);
}
.pause-reason.warning {
  border: 1px solid var(--gold-line);
  background: var(--gold-soft);
}
.pr-main {
  display: flex;
  flex-direction: column;
  gap: var(--sp-half);
  flex: 1;
  min-width: 0;
}
.pr-main b {
  font-size: var(--fs-body);
  font-weight: 700;
}
.run-card {
  display: flex;
  gap: var(--sp-3);
  align-items: flex-start;
  padding: var(--sp-3);
  border-radius: var(--radius);
  background: var(--surface);
  border: var(--line-1);
}
.run-progress {
  flex-shrink: 0;
}
.rp-center {
  text-align: center;
}
.rp-pct {
  font-family: var(--font-display);
  font-size: var(--fs-h1);
  font-weight: 700;
  color: var(--ink);
}
.rp-state {
  font-size: var(--fs-meta);
  color: var(--ink-muted);
  margin-top: 2px;
}
.run-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
}
.ri-current {
  display: flex;
  align-items: baseline;
  gap: var(--sp-1);
  min-width: 0;
}
.ri-module {
  font-family: var(--font-display);
  font-size: var(--fs-h2);
  font-weight: 700;
  color: var(--ink);
  flex-shrink: 0;
}
.ri-tip {
  font-size: var(--fs-small);
  color: var(--ink-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ri-modpct {
  margin-inline-start: auto;
  font-family: var(--mono-font);
  font-size: var(--fs-small);
  font-weight: 600;
  color: var(--vermilion);
  flex-shrink: 0;
}
.ri-stats {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sp-1) var(--sp-2);
  font-size: var(--fs-small);
  color: var(--ink-2);
}
.ri-stats b {
  font-family: var(--mono-font);
  font-weight: 700;
  color: var(--ink);
}
.fail {
  color: var(--vermilion);
}
.ri-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--sp-1);
}
.flex1 {
  flex: 1;
}
.dl-fail {
  color: var(--vermilion);
}
.mod-track {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sp-1);
  padding-top: var(--sp-half);
}
.mt-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 28px;
  padding: var(--sp-half) 10px;
  border-radius: var(--radius);
  border: var(--line-1);
  background: var(--paper);
  font-size: var(--fs-small);
  color: var(--ink-muted);
}
.mt-item svg {
  width: 14px;
  height: 14px;
}
.mt-item.active {
  border-color: var(--vermilion);
  color: var(--vermilion);
  font-weight: 600;
}
.mt-item.paused {
  border-color: var(--gold-line);
  color: var(--gold-ink);
  background: var(--gold-soft);
}
.mt-item.done {
  border-color: var(--moss-line);
  color: var(--ink-2);
}
.mt-done {
  display: inline-flex;
  color: var(--moss);
}
.mt-done svg {
  width: 13px;
  height: 13px;
}
.mt-spin {
  width: 11px;
  height: 11px;
  border-radius: 50%;
  border: 2px solid var(--vermilion-line);
  border-top-color: var(--vermilion);
}
@media (prefers-reduced-motion: no-preference) {
  .mt-spin {
    animation: spin var(--dur-spin) linear infinite;
  }
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
.log-list {
  height: 100%;
  overflow-y: auto;
  font-family: var(--mono-font);
  font-size: var(--fs-small);
  display: flex;
  flex-direction: column;
  gap: var(--sp-half);
}
.log-line {
  display: flex;
  gap: var(--sp-1);
  line-height: 1.6;
}
.log-time {
  color: var(--ink-muted);
  flex-shrink: 0;
}
.log-line.error .log-msg {
  color: var(--vermilion);
}
.log-line.warn .log-msg {
  color: var(--gold-ink);
}
.log-line.success .log-msg {
  color: var(--moss);
}
.dl-toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--sp-1);
  margin-bottom: var(--sp-1);
  padding-bottom: var(--sp-1);
  border-bottom: var(--line-1);
}
.dl-filter {
  min-height: 24px;
  padding: var(--sp-half) 10px;
  border: var(--line-1);
  border-radius: var(--radius);
  background: transparent;
  color: var(--ink-2);
  font: inherit;
  font-size: var(--fs-small);
  cursor: pointer;
  transition: border-color var(--dur-1) var(--ease-out), background var(--dur-1) var(--ease-out),
    color var(--dur-1) var(--ease-out);
}
.dl-filter:hover {
  border-color: var(--ink-muted);
}
.dl-filter.active {
  border-color: var(--vermilion);
  background: var(--vermilion-soft);
  color: var(--vermilion);
  font-weight: 600;
}
.dl-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
}
.dl-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp-1);
  width: 100%;
  height: 34px;
  padding: 0 var(--sp-1);
  border-bottom: var(--line-1);
  box-sizing: border-box;
}
.dl-name {
  font-size: var(--fs-small);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dl-empty {
  text-align: center;
  padding: var(--sp-4) 0;
  color: var(--ink-muted);
  font-size: var(--fs-small);
}
</style>
