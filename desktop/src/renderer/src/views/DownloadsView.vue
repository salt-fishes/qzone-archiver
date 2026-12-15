<script setup lang="ts">
/**
 * v6 下载中心：任务级卡片 + 失败分组 + 按需明细。
 *
 * 设计目标（用户只需要回答五个问题）：
 *  - 哪个任务在下载、还剩多少、还要多久、失败了多少、文件在哪
 *  - 默认不渲染逐文件列表；明细抽屉用虚拟滚动，1 万条也不拖垮页面
 */
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { NButton, NDrawer, NDrawerContent, NEmpty, NSelect, NTag, useMessage } from 'naive-ui';
import { DL_STATES, useBackupStore } from '../stores/backup';
import { MODULE_META } from '../stores/config';
import DownloadTaskCard from '../components/download/DownloadTaskCard.vue';
import VirtualList from '../components/common/VirtualList.vue';

const bk = useBackupStore();
const route = useRoute();
const message = useMessage();

const detailsGroup = ref<DownloadTaskGroup | null>(null);
const detailState = ref('all');
const detailModule = ref('all');

const groups = computed(() => bk.downloadGroups);
const primary = computed(
  () =>
    groups.value.find((g) => g.active && !g.legacyOnly) ||
    groups.value.find((g) => !g.legacyOnly && g.pending + g.running > 0) ||
    groups.value.find((g) => !g.legacyOnly) ||
    null
);
const history = computed(() =>
  groups.value.filter((g) => g !== primary.value && !g.legacyOnly)
);
const legacy = computed(() => groups.value.filter((g) => g.legacyOnly));

const totals = computed(() => {
  const list = groups.value.filter((g) => !g.legacyOnly);
  return {
    left: list.reduce((s, g) => s + g.pending + g.running, 0),
    failed: list.reduce((s, g) => s + g.failed, 0),
    done: list.reduce((s, g) => s + g.done + g.failed, 0),
  };
});
const headerTip = computed(() => {
  if (!primary.value) return '暂无正在下载的任务';
  const g = primary.value;
  if (g.pending + g.running === 0) {
    return g.failed > 0 ? `「${g.label}」已结束，${g.failed} 项失败` : `「${g.label}」已全部落盘`;
  }
  return `「${g.label}」剩余 ${g.pending + g.running} 项 · ${g.percent}%${g.etaSec ? ` · 约 ${Math.ceil(g.etaSec / 60)} 分钟` : ''}`;
});

const detailItems = computed(() => {
  const g = detailsGroup.value;
  if (!g) return [];
  const key = g.taskId || null;
  return Object.values(bk.downloads)
    .filter((d) => (d.ownerTaskId || null) === key)
    .filter((d) => detailState.value === 'all' || d.state === detailState.value)
    .filter((d) => detailModule.value === 'all' || d.module === detailModule.value)
    .reverse();
});
const detailModules = computed(() => {
  const g = detailsGroup.value;
  if (!g) return [];
  const set = new Set(
    Object.values(bk.downloads)
      .filter((d) => (d.ownerTaskId || null) === (g.taskId || null))
      .map((d) => d.module)
      .filter(Boolean) as string[]
  );
  return [
    { label: '全部模块', value: 'all' },
    ...[...set].map((m) => ({ label: MODULE_META[m]?.label || m, value: m })),
  ];
});

function openDetails(g: DownloadTaskGroup) {
  detailsGroup.value = g;
  detailState.value = 'all';
  detailModule.value = 'all';
}
function closeDetails() {
  detailsGroup.value = null;
}
function openFolder(g: DownloadTaskGroup) {
  if (g.targetDir) window.api.fs.showInFolder(g.targetDir);
}
async function pauseGroup(g: DownloadTaskGroup) {
  if (!g.taskId) return;
  await bk.pauseDownloadTask(g.taskId);
  message.info('该任务下载已暂停');
}
async function resumeGroup(g: DownloadTaskGroup) {
  if (!g.taskId) return;
  await bk.resumeDownloadTask(g.taskId);
  message.success('该任务下载已恢复');
}
async function retryGroup(g: DownloadTaskGroup) {
  if (!g.taskId) return;
  const r = await bk.retryFailedDownloads(g.taskId);
  const n = r?.count || 0;
  if (!n) message.info('该任务没有可重试的失败项');
  else message.success(`已重新入队 ${n} 项`);
}
async function pauseAll() {
  await window.api.download.pause();
  await bk.loadDownloadState();
  message.info('下载已全部暂停');
}
async function resumeAll() {
  await window.api.download.resume();
  await bk.loadDownloadState();
  message.success('下载已恢复');
}

onMounted(async () => {
  await bk.loadDownloadState();
  const focus = String(route.query.task || '');
  if (focus) {
    const g = bk.downloadGroups.find((x) => x.taskId === focus);
    if (g) openDetails(g);
  }
});
</script>

<template>
  <section class="downloads">
    <header class="page-head dl-head">
      <div class="page-head-main">
        <h2 class="page-title">
          下载中心
        </h2>
        <p class="page-sub">
          {{ headerTip }}
        </p>
      </div>
      <div class="page-actions dl-actions">
        <NButton
          size="small"
          :disabled="totals.left === 0"
          @click="pauseAll"
        >
          暂停全部
        </NButton>
        <NButton
          size="small"
          type="primary"
          :disabled="totals.left === 0"
          @click="resumeAll"
        >
          恢复全部
        </NButton>
      </div>
    </header>

    <div
      v-if="!groups.length"
      class="dl-empty"
    >
      <NEmpty description="暂无下载记录" />
    </div>

    <template v-else>
      <DownloadTaskCard
        v-if="primary"
        :group="primary"
        @pause="pauseGroup(primary)"
        @resume="resumeGroup(primary)"
        @retry="retryGroup(primary)"
        @open="openFolder(primary)"
        @details="openDetails(primary)"
      />

      <div
        v-if="history.length"
        class="dl-section"
      >
        <h3>其他任务</h3>
        <DownloadTaskCard
          v-for="g in history"
          :key="g.taskId || 'unassigned'"
          :group="g"
          @pause="pauseGroup(g)"
          @resume="resumeGroup(g)"
          @retry="retryGroup(g)"
          @open="openFolder(g)"
          @details="openDetails(g)"
        />
      </div>

      <details
        v-if="legacy.length"
        class="dl-legacy"
      >
        <summary>旧版本下载记录（{{ legacy.length }} 个任务，只读）</summary>
        <DownloadTaskCard
          v-for="g in legacy"
          :key="g.taskId || 'legacy'"
          :group="g"
          @details="openDetails(g)"
        />
      </details>
    </template>

    <NDrawer
      :show="!!detailsGroup"
      :width="680"
      placement="right"
      @update:show="(v) => { if (!v) closeDetails(); }"
    >
      <NDrawerContent
        :title="detailsGroup ? `下载明细 · ${detailsGroup.label}` : '下载明细'"
        closable
      >
        <div class="dl-detail-toolbar">
          <NSelect
            v-model:value="detailState"
            size="small"
            :options="DL_STATES.map((s) => ({ label: s.label, value: s.key }))"
            style="width: 120px"
          />
          <NSelect
            v-model:value="detailModule"
            size="small"
            :options="detailModules"
            style="width: 160px"
          />
          <span class="flex1" />
          <span class="dl-detail-count">{{ detailItems.length }} 项</span>
        </div>
        <div class="dl-detail-list app-scroll">
          <VirtualList
            v-if="detailItems.length"
            :items="detailItems"
            :item-height="34"
          >
            <template #default="{ item: d }">
              <div class="dl-detail-row">
                <span
                  class="dl-detail-name"
                  :title="bk.downloadLabel(d)"
                >{{ bk.downloadLabel(d) }}</span>
                <NTag
                  size="tiny"
                  :bordered="false"
                  :type="d.state === 'failed' ? 'error' : d.state === 'done' ? 'success' : 'default'"
                >
                  {{ bk.stateLabel(d.state) }}
                </NTag>
                <span
                  v-if="d.error"
                  class="dl-detail-error"
                  :title="d.error"
                >{{ d.error }}</span>
              </div>
            </template>
          </VirtualList>
          <NEmpty
            v-else
            description="没有符合条件的明细"
          />
        </div>
      </NDrawerContent>
    </NDrawer>
  </section>
</template>

<style scoped>
.downloads {
  display: flex;
  flex-direction: column;
  gap: var(--sp-3);
}
.dl-empty {
  padding: var(--sp-4) 0;
}
.dl-section {
  display: flex;
  flex-direction: column;
  gap: var(--sp-1);
}
.dl-section h3 {
  margin: 0 0 var(--sp-half);
  padding-bottom: var(--sp-1);
  border-bottom: var(--line-1);
  font-family: var(--font-display);
  font-size: var(--fs-h2);
  font-weight: 600;
  color: var(--ink);
}
.dl-legacy {
  display: flex;
  flex-direction: column;
  gap: var(--sp-1);
  margin-top: var(--sp-1);
}
.dl-legacy summary {
  cursor: pointer;
  padding: var(--sp-1) 0;
  border-top: var(--line-1);
  font-size: var(--fs-small);
  color: var(--ink-2);
}
.dl-detail-toolbar {
  display: flex;
  align-items: center;
  gap: var(--sp-1);
  padding-bottom: var(--sp-1);
  border-bottom: var(--line-1);
  margin-bottom: var(--sp-1);
}
.dl-detail-count {
  font-size: var(--fs-meta);
  color: var(--ink-muted);
  font-family: var(--mono-font);
}
.dl-detail-list {
  display: flex;
  flex-direction: column;
  height: calc(100vh - 190px);
  min-height: 240px;
}
.dl-detail-row {
  display: flex;
  align-items: center;
  gap: var(--sp-1);
  height: 34px;
  padding: 0 var(--sp-1);
  border-bottom: var(--line-1);
  font-size: var(--fs-small);
}
.dl-detail-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dl-detail-error {
  max-width: 180px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--vermilion);
  font-family: var(--mono-font);
  font-size: var(--fs-meta);
}
.flex1 {
  flex: 1;
}
</style>
