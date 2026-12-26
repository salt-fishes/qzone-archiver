<script setup lang="ts">
/**
 * 任务结果面板（v4.6）：完成/部分失败汇总 + 快捷操作（打开档案/文件夹/再来一次）
 * 对勾入场使用 motion-v 弹簧动画（prefers-reduced-motion 时 motion-v 自动降级）
 */
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import { NButton, NTag, NAlert } from 'naive-ui';
import { Motion } from 'motion-v';
import type { BackupResult } from '../../stores/backup';
import { useBackupStore } from '../../stores/backup';
import { MODULE_META } from '../../stores/config';
import { resolveDownloadCounts } from '../../utils/download-status';
import EmoticonText from '../common/EmoticonText.vue';

const router = useRouter();
const bk = useBackupStore();
const props = defineProps<{
  result: BackupResult;
  elapsed: number;
}>();

const emit = defineEmits<{
  again: [];
  home: [];
}>();

const hasErrors = computed(() => (props.result.errors?.length || 0) > 0);
/** v6：完成页展示期间尾部媒体可能仍在下载；以实时任务分组为准，避免用完成瞬间的快照一直显示「下载中」 */
const downloadCounts = computed(() =>
  resolveDownloadCounts(props.result.taskId, props.result.downloads, bk.downloadGroups)
);
const pendingDownloads = computed(() => downloadCounts.value.pending);
/** v6：采集完成 ≠ 档案就绪；失败项单独提示 */
const failedDownloads = computed(() => downloadCounts.value.failed);
const resultTitle = computed(() => {
  if (pendingDownloads.value > 0) return '采集完成，媒体下载中';
  if (hasErrors.value || failedDownloads.value > 0) return '档案就绪，部分内容失败';
  return '档案就绪';
});

const stats = computed(() => {
  const r = props.result;
  return [
    { label: '内容条数', value: (r.total ?? 0).toLocaleString() },
    { label: '文件数', value: (r.files ?? 0).toLocaleString() },
    { label: '占用空间', value: fmtSize(r.size ?? 0) || '—' },
    { label: '用时', value: fmtElapsed(props.elapsed) },
  ];
});

const moduleChips = computed(() =>
  Object.entries(props.result.moduleCounts || {}).map(([m, n]) => ({
    label: MODULE_META[m]?.label || m,
    count: n,
  }))
);

function openArchive() {
  if (props.result.targetDir) window.api.viewer.open(props.result.targetDir);
}
function openDownloads() {
  router.push({
    path: '/downloads',
    query: props.result.taskId ? { task: String(props.result.taskId) } : {},
  });
}
function openFolder() {
  if (props.result.targetDir) window.api.fs.showInFolder(props.result.targetDir);
}

function fmtSize(n: number) {
  if (!n) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

function fmtElapsed(sec: number) {
  if (sec == null || sec < 0) return '—';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m} 分 ${s} 秒` : `${s} 秒`;
}
</script>

<template>
  <section class="result">
    <div class="result-card">
      <Motion
        :initial="{ scale: 0.4, opacity: 0 }"
        :animate="{ scale: 1, opacity: 1 }"
        :transition="{ type: 'spring', stiffness: 380, damping: 20 }"
      >
        <div
          class="badge"
          :class="{ warn: hasErrors }"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.4"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path
              v-if="!hasErrors"
              d="M5 12.5l4.2 4.2L19 7"
            />
            <path
              v-else
              d="M12 8v5 M12 16.5v.01"
            />
          </svg>
        </div>
      </Motion>

      <h2>{{ resultTitle }}</h2>
      <p class="sub">
        <template v-if="result.target?.nickname">
          <EmoticonText
            :text="result.target.nickname"
            :size="16"
          /> 的档案已保存到本地
        </template>
        <template v-else>
          档案已保存到本地
        </template>
      </p>

      <div class="stat-row">
        <div
          v-for="s in stats"
          :key="s.label"
          class="stat"
        >
          <div class="stat-v">
            {{ s.value }}
          </div>
          <div class="stat-l">
            {{ s.label }}
          </div>
        </div>
      </div>

      <div
        v-if="moduleChips.length"
        class="chips"
      >
        <NTag
          v-for="c in moduleChips"
          :key="c.label"
          size="small"
          :bordered="false"
        >
          {{ c.label }} {{ c.count.toLocaleString() }}
        </NTag>
      </div>

      <NAlert
        v-if="pendingDownloads > 0"
        type="info"
        class="dl-alert"
      >
        采集已完成，媒体仍在后台下载（剩余 {{ pendingDownloads }} 项），可前往
        <NButton
          text
          type="primary"
          size="tiny"
          @click="openDownloads"
        >
          下载中心
        </NButton>
        查看；关闭应用后将在下次启动继续。
      </NAlert>
      <NAlert
        v-else-if="failedDownloads > 0"
        type="warning"
        class="dl-alert"
      >
        媒体已下载完成，但有 {{ failedDownloads }} 项失败；可前往
        <NButton
          text
          type="primary"
          size="tiny"
          @click="openDownloads"
        >
          下载中心
        </NButton>
        重试。
      </NAlert>

      <NAlert
        v-if="hasErrors"
        type="warning"
        class="err-alert"
        title="以下内容备份失败"
      >
        <div
          v-for="e in result.errors"
          :key="e.module"
          class="err-line"
        >
          {{ e.message || e.module }}
        </div>
      </NAlert>

      <div class="actions">
        <NButton
          type="primary"
          size="large"
          @click="openArchive"
        >
          <template #icon>
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
              width="17"
              height="17"
            >
              <path d="M2.5 12a9.5 9.5 0 1 0 19 0 9.5 9.5 0 0 0-19 0Z M3 12h18 M12 2.5c2.5 2.6 3.8 5.9 3.8 9.5s-1.3 6.9-3.8 9.5c-2.5-2.6-3.8-5.9-3.8-9.5s1.3-6.9 3.8-9.5Z" />
            </svg>
          </template>
          浏览档案
        </NButton>
        <NButton
          quaternary
          @click="openFolder"
        >
          打开文件夹
        </NButton>
        <span class="flex1" />
        <NButton
          tertiary
          @click="emit('again')"
        >
          再备一次
        </NButton>
        <NButton
          tertiary
          @click="emit('home')"
        >
          返回首页
        </NButton>
      </div>
    </div>
  </section>
</template>

<style scoped>
.result {
  display: flex;
  justify-content: center;
  padding-top: var(--sp-3);
}
.result-card {
  width: min(680px, 100%);
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  padding: var(--sp-4);
  border-radius: var(--radius);
  background: var(--surface);
  border: var(--line-1);
  border-top: var(--rule-double);
}
.badge {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 64px;
  height: 64px;
  border-radius: 50%;
  background: var(--moss-soft);
  color: var(--moss);
  margin-bottom: var(--sp-2);
}
.badge.warn {
  background: var(--gold-soft);
  color: var(--gold-ink);
}
.badge svg {
  width: 30px;
  height: 30px;
}
h2 {
  margin: 0 0 var(--sp-1);
  font-family: var(--font-display);
  font-size: var(--fs-h1);
  font-weight: 700;
  color: var(--ink);
}
.sub {
  margin: 0 0 var(--sp-3);
  font-size: var(--fs-body);
  color: var(--ink-muted);
}
.stat-row {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  width: 100%;
  margin-bottom: var(--sp-3);
  border-top: var(--line-1);
  border-bottom: var(--line-1);
}
.stat {
  padding: var(--sp-2) var(--sp-1);
  border-left: var(--line-1);
}
.stat:first-child {
  border-left: none;
}
.stat-v {
  font-family: var(--font-display);
  font-size: var(--fs-h1);
  font-weight: 700;
  color: var(--ink);
}
.stat-l {
  margin-top: 2px;
  font-family: var(--mono-font);
  font-size: var(--fs-meta);
  letter-spacing: 0.04em;
  color: var(--ink-muted);
}
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sp-half);
  justify-content: center;
  margin-bottom: var(--sp-2);
}
.err-alert,
.dl-alert {
  width: 100%;
  margin-bottom: var(--sp-2);
  text-align: left;
}
.err-line {
  font-size: var(--fs-small);
  line-height: 1.8;
}
.actions {
  display: flex;
  align-items: center;
  gap: var(--sp-1);
  width: 100%;
  flex-wrap: wrap;
  padding-top: var(--sp-2);
  border-top: var(--line-1);
}
.flex1 {
  flex: 1;
}
@media (max-width: 1100px) {
  .result-card {
    padding: var(--sp-3);
  }
  .stat-row {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .stat:nth-child(3) {
    border-left: none;
  }
  .stat:nth-child(n + 3) {
    border-top: var(--line-1);
  }
}
</style>
