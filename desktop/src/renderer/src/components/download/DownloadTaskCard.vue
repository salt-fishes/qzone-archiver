<script setup lang="ts">
/**
 * v6 下载中心任务卡：一个备份任务一行汇总，不再逐文件平铺。
 * 数据来自 backup store 的 downloadGroups（主进程 500ms 节流聚合）。
 */
import { computed } from 'vue';
import { NButton, NProgress, NTag } from 'naive-ui';

const props = defineProps<{
  group: DownloadTaskGroup;
}>();

const emit = defineEmits<{
  pause: [];
  resume: [];
  retry: [];
  open: [];
  details: [];
}>();

const g = computed(() => props.group);
const legacy = computed(() => g.value.legacyOnly);
const live = computed(() => g.value.pending + g.value.running > 0);
const status = computed(() => {
  if (legacy.value) return '历史（只读）';
  if (g.value.paused) return '已暂停';
  if (live.value) return '下载中';
  if (g.value.failed > 0) return '已完成（有失败）';
  return '已完成';
});
const statusType = computed(() => {
  if (legacy.value) return 'warning' as const;
  if (g.value.paused) return 'warning' as const;
  if (g.value.failed > 0 && !live.value) return 'error' as const;
  if (live.value) return 'info' as const;
  return 'success' as const;
});
const percent = computed(() => Math.min(100, Math.max(0, g.value.percent || 0)));
const doneCount = computed(() => g.value.done + g.value.failed);
const etaText = computed(() => {
  const sec = g.value.etaSec;
  if (!sec || sec <= 0) return '';
  if (sec < 60) return `约 ${sec} 秒`;
  const m = Math.ceil(sec / 60);
  return m < 60 ? `约 ${m} 分钟` : `约 ${Math.floor(m / 60)} 小时 ${m % 60} 分`;
});
const REASON_LABEL: Record<string, string> = {
  expired: '链接可能已过期',
  timeout: '网络超时',
  network: '网络异常',
  disk: '磁盘空间不足',
  other: '其他失败',
};
function reasonLabel(reason: string) {
  return REASON_LABEL[reason] || reason;
}
function fmtBytes(n?: number) {
  if (!n) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}
</script>

<template>
  <article
    class="dt-card"
    :class="{ legacy, active: g.active }"
  >
    <header class="dt-head">
      <div class="dt-title">
        <b>{{ g.label || '未命名任务' }}</b>
        <NTag
          size="tiny"
          :type="statusType"
          :bordered="false"
        >
          {{ status }}
        </NTag>
        <NTag
          v-if="g.active"
          size="tiny"
          type="primary"
          :bordered="false"
        >
          本次
        </NTag>
      </div>
      <div class="dt-actions">
        <template v-if="!legacy && g.taskId">
          <NButton
            v-if="g.paused"
            size="tiny"
            type="primary"
            round
            @click="emit('resume')"
          >
            继续
          </NButton>
          <NButton
            v-else-if="live"
            size="tiny"
            round
            @click="emit('pause')"
          >
            暂停
          </NButton>
          <NButton
            v-if="g.failed > 0"
            size="tiny"
            round
            @click="emit('retry')"
          >
            重试失败（{{ g.failed }}）
          </NButton>
        </template>
        <NButton
          v-if="g.targetDir"
          size="tiny"
          quaternary
          round
          @click="emit('open')"
        >
          打开目录
        </NButton>
        <NButton
          size="tiny"
          quaternary
          round
          @click="emit('details')"
        >
          明细
        </NButton>
      </div>
    </header>

    <div class="dt-progress">
      <NProgress
        type="line"
        :percentage="percent"
        :height="6"
        :border-radius="2"
        :show-indicator="false"
        :color="g.paused ? '#c9a227' : '#b5432a'"
      />
    </div>

    <div class="dt-meta">
      <span class="dt-pct">{{ percent }}%</span>
      <span>{{ doneCount }} / {{ g.total }} 项</span>
      <span v-if="g.totalBytes > 0">{{ fmtBytes(g.doneBytes) }} / {{ fmtBytes(g.totalBytes) }}</span>
      <span v-if="etaText">{{ etaText }}</span>
      <span v-if="g.legacyCount > 0 && !legacy">含 {{ g.legacyCount }} 项历史记录（只读）</span>
    </div>

    <div
      v-if="g.failures.length"
      class="dt-failures"
    >
      <div class="dt-fail-head">
        失败原因
      </div>
      <div
        v-for="f in g.failures"
        :key="f.reason"
        class="dt-fail-row"
        :title="f.samples.map((s) => s.name || s.error).filter(Boolean).join('\n')"
      >
        <span class="dt-fail-reason">{{ reasonLabel(f.reason) }}</span>
        <span class="dt-fail-count">{{ f.count }} 项</span>
        <span
          v-if="f.samples[0]?.name"
          class="dt-fail-sample"
        >
          {{ f.samples[0].name }}
        </span>
      </div>
      <div class="dt-fail-tip">
        “重试失败”会重试该任务全部失败项；过期链接可能需要重新备份对应模块。
      </div>
    </div>
  </article>
</template>

<style scoped>
.dt-card {
  padding: 14px 16px;
  border: 1px solid var(--surface-border);
  border-radius: 8px;
  background: var(--surface);
}
.dt-card.active {
  border-left: 3px solid #b5432a;
}
.dt-card.legacy {
  opacity: 0.75;
  background: rgba(128, 128, 128, 0.04);
}
.dt-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}
.dt-title {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex-wrap: wrap;
}
.dt-title b {
  font-size: 13.5px;
  font-weight: 600;
}
.dt-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
  flex-wrap: wrap;
  justify-content: flex-end;
}
.dt-progress {
  margin-top: 10px;
}
.dt-meta {
  display: flex;
  align-items: center;
  gap: 14px;
  margin-top: 6px;
  font-size: 12px;
  color: var(--ink-muted);
  font-family: var(--mono-font);
  flex-wrap: wrap;
}
.dt-pct {
  color: var(--ink);
  font-weight: 600;
}
.dt-failures {
  margin-top: 10px;
  padding-top: 8px;
  border-top: 1px dashed var(--surface-border);
}
.dt-fail-head {
  font-size: 12px;
  font-weight: 600;
  margin-bottom: 4px;
}
.dt-fail-row {
  display: flex;
  align-items: baseline;
  gap: 10px;
  font-size: 12px;
  padding: 2px 0;
}
.dt-fail-reason {
  color: #b5432a;
  min-width: 110px;
}
.dt-fail-count {
  font-family: var(--mono-font);
  color: var(--ink-muted);
}
.dt-fail-sample {
  color: var(--ink-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  opacity: 0.7;
}
.dt-fail-tip {
  margin-top: 4px;
  font-size: 11px;
  color: var(--ink-muted);
  opacity: 0.75;
}
</style>
