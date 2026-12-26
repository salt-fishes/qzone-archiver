<script setup lang="ts">
/**
 * 检查更新面板（设置 → 关于与更新）
 * 手动查询 GitHub Releases，只提示、不自动下载。
 */
import { computed } from 'vue';
import { NAlert, NButton } from 'naive-ui';
import { useUpdateStore } from '../../stores/update';

const update = useUpdateStore();

const title = computed(() => {
  if (update.checking) return '正在检查更新…';
  if (update.error) return '检查失败';
  if (update.info?.ok && update.info.hasUpdate) return `发现新版本 v${update.info.latest}`;
  if (update.info?.ok) return '已是最新版本';
  return '手动检查更新';
});

const desc = computed(() => {
  if (update.checking) return '正在连接 GitHub Releases，请稍候。';
  if (update.error) return '网络或 GitHub API 暂时不可用，可稍后重试或直接打开发布页。';
  if (update.info?.ok && update.info.hasUpdate) {
    return `当前版本 v${update.displayVersion}，建议下载新版本。`;
  }
  if (update.info?.ok) return `当前版本 v${update.displayVersion}，无需更新。`;
  return '检查 GitHub Releases 上是否有新版本；仅查询，不自动下载。';
});

const tone = computed(() => {
  if (update.checking) return 'is-checking';
  if (update.error) return 'is-error';
  if (update.info?.ok && update.info.hasUpdate) return 'is-new';
  if (update.info?.ok) return 'is-latest';
  return 'is-idle';
});

const lastChecked = computed(() =>
  update.checkedAt ? new Date(update.checkedAt).toLocaleString('zh-CN') : '尚未检查'
);

function formatSize(bytes?: number) {
  if (!bytes) return '';
  return `（${(bytes / 1024 / 1024).toFixed(1)} MB）`;
}

function formatDate(value?: string | null) {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('zh-CN');
}
</script>

<template>
  <div class="update-panel">
    <div
      class="up-status"
      :class="tone"
    >
      <span class="status-dot" />
      <div class="status-copy">
        <h5>{{ title }}</h5>
        <p>{{ desc }}</p>
      </div>
      <div class="status-actions">
        <NButton
          v-if="update.info?.ok && !update.info.hasUpdate"
          quaternary
          size="small"
          @click="update.open(update.info.url)"
        >
          查看发布页
        </NButton>
        <NButton
          type="primary"
          size="small"
          :loading="update.checking"
          @click="update.check()"
        >
          {{ update.info ? '重新检查' : '检查更新' }}
        </NButton>
      </div>
    </div>

    <div
      v-if="update.info?.ok && update.info.hasUpdate"
      class="up-release"
    >
      <div class="release-head">
        <div>
          <h4>{{ update.info.name || `v${update.info.latest}` }}</h4>
          <p class="release-meta">
            最新版本 v{{ update.info.latest }}
            <span v-if="update.info.publishedAt"> · {{ formatDate(update.info.publishedAt) }}</span>
          </p>
        </div>
        <span class="tag-new">NEW</span>
      </div>

      <div class="up-actions">
        <NButton
          v-if="update.setupAsset"
          type="primary"
          size="small"
          @click="update.open(update.setupAsset.url)"
        >
          下载安装版{{ formatSize(update.setupAsset.size) }}
        </NButton>
        <NButton
          v-if="update.portableAsset"
          size="small"
          @click="update.open(update.portableAsset.url)"
        >
          下载免安装版{{ formatSize(update.portableAsset.size) }}
        </NButton>
        <NButton
          quaternary
          size="small"
          @click="update.open(update.info.url)"
        >
          打开 Release 页面
        </NButton>
      </div>

      <div
        v-if="update.info.notes"
        class="up-notes"
      >
        <h6>更新内容</h6>
        <pre>{{ update.info.notes }}</pre>
      </div>
    </div>

    <NAlert
      v-if="update.error"
      type="error"
      :show-icon="true"
      class="up-error"
    >
      {{ update.error }}
    </NAlert>

    <p class="up-hint">
      上次检查：{{ lastChecked }}。若无法访问 GitHub API，可直接打开 Release 页面手动下载。
    </p>
  </div>
</template>

<style scoped>
.update-panel {
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
}
.up-status {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
  padding: var(--sp-2);
  border: var(--line-1);
  border-radius: var(--radius);
  background: var(--paper);
}
.status-dot {
  width: 8px;
  height: 8px;
  flex-shrink: 0;
  border-radius: 50%;
  background: var(--ink-muted);
}
.up-status.is-checking .status-dot {
  background: var(--indigo);
}
.up-status.is-new .status-dot {
  background: var(--gold);
}
.up-status.is-latest .status-dot {
  background: var(--moss);
}
.up-status.is-error .status-dot {
  background: var(--vermilion);
}
@media (prefers-reduced-motion: no-preference) {
  .up-status.is-checking .status-dot {
    animation: pulse var(--dur-pulse) ease-in-out infinite;
  }
}
.status-copy {
  flex: 1;
  min-width: 0;
}
.status-copy h5 {
  margin: 0 0 2px;
  font-family: var(--font-display);
  font-size: var(--fs-h2);
  font-weight: 600;
  color: var(--ink);
}
.status-copy p {
  margin: 0;
  color: var(--ink-muted);
  font-size: var(--fs-small);
  line-height: 1.7;
}
.status-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--sp-1);
  flex-shrink: 0;
}
.up-release {
  padding-top: var(--sp-2);
  border-top: var(--line-1);
}
.release-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--sp-1);
}
.release-head h4 {
  margin: 0 0 2px;
  font-family: var(--font-display);
  font-size: var(--fs-body);
  font-weight: 700;
  color: var(--ink);
}
.release-meta {
  margin: 0;
  color: var(--ink-muted);
  font-family: var(--mono-font);
  font-size: var(--fs-meta);
}
.tag-new {
  padding: 2px var(--sp-1);
  border-radius: var(--radius);
  border: 1px solid var(--gold-line);
  background: var(--gold-soft);
  color: var(--gold-ink);
  font-family: var(--mono-font);
  font-size: var(--fs-micro);
  font-weight: 700;
  letter-spacing: 0.08em;
}
.up-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sp-1);
  margin: var(--sp-2) 0;
}
.up-notes {
  padding: var(--sp-2);
  border: var(--line-1);
  border-radius: var(--radius);
  background: var(--paper);
}
.up-notes h6 {
  margin: 0 0 var(--sp-1);
  font-family: var(--mono-font);
  font-size: var(--fs-meta);
  letter-spacing: 0.06em;
  color: var(--ink-muted);
  font-weight: 600;
}
.up-notes pre {
  margin: 0;
  max-height: 260px;
  overflow: auto;
  white-space: pre-wrap;
  word-break: break-word;
  font-family: var(--font-body);
  font-size: var(--fs-small);
  line-height: 1.75;
  color: var(--ink);
}
.up-error {
  margin-top: 2px;
}
.up-hint {
  margin: 0;
  color: var(--ink-muted);
  font-size: var(--fs-meta);
  line-height: 1.7;
}
@keyframes pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.35; }
}
</style>
