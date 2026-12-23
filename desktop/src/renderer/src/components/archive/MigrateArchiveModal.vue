<script setup lang="ts">
/**
 * 迁移旧档案模态框：选择目录 → 只读预览 → 确认 → 结果
 * 支持旧版 SPA、旧 HTML 导出、旧 JSON 导出；安全拒绝仅 Markdown / Excel / user.js 的目录。
 */
import { computed, ref, watch } from 'vue';
import { NAlert, NButton, NCheckbox, NModal, NSpin, NTag } from 'naive-ui';
import { MODULE_META } from '../../stores/config';

const show = defineModel<boolean>('show', { default: false });
const emit = defineEmits<{ migrated: [] }>();

const dir = ref('');
const preview = ref<ArchiveMigrationResult | null>(null);
const result = ref<ArchiveMigrationResult | null>(null);
const history = ref<ArchiveMigrationIpcResult['history']>(null);
const scanning = ref(false);
const migrating = ref(false);
const topError = ref('');
const ackBackup = ref(false);
let scanEpoch = 0;

const SOURCE_LABELS: Record<ArchiveMigrationSourceType, string> = {
  spa: '旧版 SPA',
  html: '旧版 HTML',
  json: '旧版 JSON 导出',
};
const SOURCE_ORDER: ArchiveMigrationSourceType[] = ['spa', 'html', 'json'];
const STAT_BY_MODULE: Record<string, string> = {
  Messages: 'messages',
  Blogs: 'blogs',
  Diaries: 'diaries',
  Photos: 'photos',
  Videos: 'videos',
  Boards: 'boards',
  Favorites: 'favorites',
  Shares: 'shares',
  Friends: 'friends',
  Visitors: 'visitors',
};

type SourceRow = {
  module: string;
  label: string;
  type: ArchiveMigrationSourceType;
  typeLabel: string;
  files: number;
  count: number;
};

function buildRows(data: ArchiveMigrationResult | null): SourceRow[] {
  if (!data) return [];
  return (data.sources || []).map((s) => ({
    module: s.module,
    label: MODULE_META[s.module]?.label || s.module,
    type: s.type,
    typeLabel: SOURCE_LABELS[s.type] || s.type,
    files: s.files?.length || 0,
    count: Number(data.stats?.[STAT_BY_MODULE[s.module]] || 0),
  }));
}

function resetState() {
  scanEpoch++;
  dir.value = '';
  preview.value = null;
  result.value = null;
  history.value = null;
  scanning.value = false;
  migrating.value = false;
  topError.value = '';
  ackBackup.value = false;
}

watch(show, (value) => {
  if (!value && !migrating.value) resetState();
});

const previewRows = computed(() => buildRows(preview.value));
const previewFormats = computed(() => {
  const found = new Set((preview.value?.sources || []).map((s) => s.type));
  return SOURCE_ORDER.filter((type) => found.has(type));
});
const writtenNonSpa = computed(() =>
  (preview.value?.writtenFiles || []).filter((file) => !file.startsWith('Common/spa/'))
);
const writtenSpaCount = computed(
  () => (preview.value?.writtenFiles || []).filter((file) => file.startsWith('Common/spa/')).length
);
const legacyDeleteFiles = computed(() =>
  (preview.value?.deletedFiles || []).filter((file) => !file.startsWith('Common/spa/'))
);
const spaDeleteCount = computed(
  () => (preview.value?.deletedFiles || []).filter((file) => file.startsWith('Common/spa/')).length
);
const needAck = computed(() => legacyDeleteFiles.value.length > 0);
const canMigrate = computed(
  () =>
    !!preview.value &&
    !preview.value.alreadyV2 &&
    !preview.value.aborted &&
    (preview.value.filesChanged || 0) > 0
);
const canConfirm = computed(
  () => !migrating.value && canMigrate.value && (!needAck.value || ackBackup.value)
);

const resultRows = computed(() => buildRows(result.value));
const resultTotal = computed(() => resultRows.value.reduce((sum, row) => sum + row.count, 0));
const resultSuccess = computed(
  () => !!result.value && !result.value.aborted && !result.value.alreadyV2
);

function errorText(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

async function chooseDir() {
  if (scanning.value || migrating.value) return;
  let picked: { canceled: boolean; path?: string };
  try {
    picked = await window.api.fs.selectDirectory('选择旧档案目录');
  } catch (e) {
    topError.value = `无法打开目录选择框：${errorText(e)}`;
    return;
  }
  if (!picked || picked.canceled || !picked.path) return;
  dir.value = picked.path;
  await runPreview();
}

async function runPreview() {
  if (!dir.value) return;
  const epoch = ++scanEpoch;
  preview.value = null;
  result.value = null;
  history.value = null;
  ackBackup.value = false;
  topError.value = '';
  scanning.value = true;
  try {
    const response = await window.api.archive.migratePreview(dir.value);
    if (epoch !== scanEpoch) return;
    if (!response?.ok) {
      topError.value = response?.error || '扫描旧档案失败';
      return;
    }
    if (!response.result) {
      topError.value = '扫描未返回结果';
      return;
    }
    preview.value = response.result;
  } catch (e) {
    if (epoch !== scanEpoch) return;
    topError.value = `扫描旧档案失败：${errorText(e)}`;
  } finally {
    if (epoch === scanEpoch) scanning.value = false;
  }
}

async function startMigrate() {
  if (!canConfirm.value || migrating.value) return;
  topError.value = '';
  migrating.value = true;
  result.value = null;
  history.value = null;
  try {
    const response = await window.api.archive.migrate(dir.value);
    if (!response?.ok) {
      topError.value = response?.error || '迁移失败';
      return;
    }
    if (!response.result) {
      topError.value = '迁移未返回结果';
      return;
    }
    result.value = response.result;
    history.value = response.history || null;
    if (!response.result.aborted && !response.result.alreadyV2) emit('migrated');
  } catch (e) {
    topError.value = `迁移失败：${errorText(e)}`;
  } finally {
    migrating.value = false;
  }
}

function openViewer() {
  if (dir.value) window.api.viewer.open(dir.value);
}

function openFolder() {
  if (dir.value) window.api.fs.showInFolder(dir.value);
}

function close() {
  if (!migrating.value) show.value = false;
}
</script>

<template>
  <NModal
    v-model:show="show"
    :auto-focus="false"
    :mask-closable="false"
    :close-on-esc="!migrating"
  >
    <div class="migrate-modal">
      <header class="mm-head">
        <div class="mm-head-main">
          <h2>迁移旧档案</h2>
          <p>把旧版备份转换为新版离线档案，无需命令行</p>
        </div>
        <NTag
          v-if="dir"
          size="small"
          :bordered="false"
          class="mm-dir"
          :title="dir"
        >
          {{ dir }}
        </NTag>
      </header>

      <!-- 选择目录 -->
      <template v-if="!dir && !scanning">
        <div class="mm-intro">
          <p>支持三类旧备份：</p>
          <ul>
            <li><b>旧版网页档案（SPA）</b>：模块 <code>data/*.js</code> 数据文件</li>
            <li><b>旧 HTML 导出</b>：模块 <code>json/*.js</code> 原始数据副本</li>
            <li><b>旧 JSON 导出</b>：模块目录下的原始 <code>.json</code> 文件</li>
          </ul>
          <NAlert
            type="warning"
            :show-icon="true"
          >
            旧版 SPA 迁移会删除被替换的旧数据文件（图片/视频保留），操作前建议先复制一份原档案目录。
            旧 HTML / JSON 导出会保留原始文件，只新增新版档案；仅 Markdown / Excel 导出无法迁移，但不会被改动。
          </NAlert>
        </div>
        <NAlert
          v-if="topError"
          type="error"
          :show-icon="true"
        >
          {{ topError }}
        </NAlert>
        <div class="mm-actions">
          <span class="flex1" />
          <NButton @click="close">
            取消
          </NButton>
          <NButton
            type="primary"
            @click="chooseDir"
          >
            选择旧档案目录
          </NButton>
        </div>
      </template>

      <!-- 扫描中 / 迁移中 -->
      <template v-else-if="scanning || migrating">
        <div class="mm-loading">
          <NSpin size="medium" />
          <span>{{ migrating ? '正在迁移，请勿关闭窗口…' : '正在扫描旧档案（只读，不会修改文件）…' }}</span>
        </div>
        <div
          v-if="scanning"
          class="mm-actions"
        >
          <span class="flex1" />
          <NButton @click="close">
            关闭
          </NButton>
        </div>
      </template>

      <!-- 迁移结果 -->
      <template v-else-if="result">
        <template v-if="resultSuccess">
          <NAlert
            type="success"
            title="迁移完成"
            :show-icon="true"
          >
            已生成新版 v2 档案并同步内置查看器。
          </NAlert>
          <div class="mm-stats">
            <div class="mm-stat">
              <b>{{ result.writtenFiles.length }}</b>
              <span>写入/更新</span>
            </div>
            <div class="mm-stat">
              <b>{{ result.deletedFiles.length }}</b>
              <span>删除旧文件</span>
            </div>
            <div class="mm-stat">
              <b>{{ result.preservedFiles.length }}</b>
              <span>保留原始文件</span>
            </div>
            <div class="mm-stat">
              <b>{{ resultTotal.toLocaleString() }}</b>
              <span>条目总数</span>
            </div>
          </div>
          <div
            v-if="resultRows.length"
            class="mm-section"
          >
            <div class="mm-section-title">
              已迁移模块
            </div>
            <div class="mm-table">
              <div
                v-for="row in resultRows"
                :key="row.module"
                class="mm-row"
              >
                <span class="mm-module">{{ row.label }}</span>
                <NTag
                  size="tiny"
                  :bordered="false"
                >
                  {{ row.typeLabel }}
                </NTag>
                <span class="mm-count">{{ row.count.toLocaleString() }} 条</span>
                <span class="mm-files">{{ row.files }} 个数据文件</span>
              </div>
            </div>
          </div>
          <NAlert
            type="info"
            :show-icon="true"
          >
            {{ history ? '已加入「档案列表」，并标记为「迁移」。' : '迁移已完成，可通过下方按钮打开档案。' }}
          </NAlert>
          <NAlert
            v-if="topError"
            type="error"
            :show-icon="true"
          >
            {{ topError }}
          </NAlert>
          <div class="mm-actions">
            <NButton
              quaternary
              @click="openFolder"
            >
              打开文件夹
            </NButton>
            <span class="flex1" />
            <NButton @click="close">
              完成
            </NButton>
            <NButton
              type="primary"
              @click="openViewer"
            >
              打开浏览
            </NButton>
          </div>
        </template>

        <template v-else-if="result.alreadyV2">
          <NAlert
            type="success"
            title="已是新版档案"
            :show-icon="true"
          >
            该目录已是 v2 档案，无需迁移；未写入或删除任何文件。
          </NAlert>
          <div class="mm-actions">
            <NButton
              quaternary
              @click="chooseDir"
            >
              重新选择
            </NButton>
            <span class="flex1" />
            <NButton @click="close">
              关闭
            </NButton>
            <NButton
              quaternary
              @click="openFolder"
            >
              打开文件夹
            </NButton>
            <NButton
              type="primary"
              @click="openViewer"
            >
              打开浏览
            </NButton>
          </div>
        </template>

        <template v-else>
          <NAlert
            type="error"
            title="迁移已中止"
            :show-icon="true"
          >
            <div>未写入、未删除任何文件，原目录保持不变。</div>
            <ul
              v-if="result.errors?.length"
              class="mm-error-list"
            >
              <li
                v-for="(err, idx) in result.errors"
                :key="`${err.file}-${idx}`"
              >
                {{ err.file ? `${err.file}: ` : '' }}{{ err.message }}
              </li>
            </ul>
          </NAlert>
          <div class="mm-actions">
            <NButton
              quaternary
              @click="chooseDir"
            >
              重新选择
            </NButton>
            <span class="flex1" />
            <NButton @click="close">
              关闭
            </NButton>
          </div>
        </template>
      </template>

      <!-- 只读预览 -->
      <template v-else-if="preview">
        <template v-if="preview.alreadyV2">
          <NAlert
            type="success"
            title="已是新版档案"
            :show-icon="true"
          >
            该目录已是 v2 档案，无需迁移；未写入或删除任何文件。
          </NAlert>
          <div class="mm-actions">
            <NButton
              quaternary
              @click="chooseDir"
            >
              重新选择
            </NButton>
            <span class="flex1" />
            <NButton @click="close">
              关闭
            </NButton>
            <NButton
              quaternary
              @click="openFolder"
            >
              打开文件夹
            </NButton>
            <NButton
              type="primary"
              @click="openViewer"
            >
              打开浏览
            </NButton>
          </div>
        </template>

        <template v-else-if="preview.aborted">
          <NAlert
            :type="preview.unsupported ? 'warning' : 'error'"
            :title="preview.unsupported ? '无法迁移这个目录' : '迁移前检查未通过'"
            :show-icon="true"
          >
            <div>未写入、未删除任何文件，原目录保持不变。</div>
            <ul
              v-if="preview.errors?.length"
              class="mm-error-list"
            >
              <li
                v-for="(err, idx) in preview.errors"
                :key="`${err.file}-${idx}`"
              >
                {{ err.file ? `${err.file}: ` : '' }}{{ err.message }}
              </li>
            </ul>
          </NAlert>
          <NAlert
            v-if="topError"
            type="error"
            :show-icon="true"
          >
            {{ topError }}
          </NAlert>
          <div class="mm-actions">
            <NButton
              quaternary
              @click="chooseDir"
            >
              重新选择
            </NButton>
            <span class="flex1" />
            <NButton @click="close">
              关闭
            </NButton>
          </div>
        </template>

        <template v-else>
          <div class="mm-formats">
            <span class="mm-label">识别到</span>
            <NTag
              v-for="type in previewFormats"
              :key="type"
              size="small"
              type="info"
              :bordered="false"
            >
              {{ SOURCE_LABELS[type] }}
            </NTag>
          </div>

          <div class="mm-section">
            <div class="mm-section-title">
              模块与数据来源
            </div>
            <div class="mm-table">
              <div
                v-for="row in previewRows"
                :key="row.module"
                class="mm-row"
              >
                <span class="mm-module">{{ row.label }}</span>
                <NTag
                  size="tiny"
                  :bordered="false"
                >
                  {{ row.typeLabel }}
                </NTag>
                <span class="mm-count">{{ row.count.toLocaleString() }} 条</span>
                <span class="mm-files">{{ row.files }} 个数据文件</span>
              </div>
            </div>
          </div>

          <div class="mm-stats">
            <div class="mm-stat">
              <b>{{ preview.writtenFiles.length }}</b>
              <span>将写入/更新</span>
            </div>
            <div class="mm-stat">
              <b>{{ preview.deletedFiles.length }}</b>
              <span>将删除</span>
            </div>
            <div class="mm-stat">
              <b>{{ preview.preservedFiles.length }}</b>
              <span>保留原始文件</span>
            </div>
            <div class="mm-stat">
              <b>{{ preview.filesScanned }}</b>
              <span>扫描旧数据文件</span>
            </div>
          </div>

          <details
            v-if="writtenNonSpa.length || writtenSpaCount"
            class="mm-details"
          >
            <summary>将写入/更新 {{ preview.writtenFiles.length }} 个文件</summary>
            <ul v-if="writtenNonSpa.length">
              <li
                v-for="file in writtenNonSpa.slice(0, 80)"
                :key="file"
              >
                {{ file }}
              </li>
            </ul>
            <p
              v-if="writtenSpaCount"
              class="mm-more"
            >
              另将同步内置查看器文件 {{ writtenSpaCount }} 个到 Common/spa/
            </p>
            <p
              v-if="writtenNonSpa.length > 80"
              class="mm-more"
            >
              仅显示前 80 个，共 {{ writtenNonSpa.length }} 个
            </p>
          </details>

          <details
            v-if="preview.deletedFiles.length"
            class="mm-details mm-danger"
            open
          >
            <summary>将删除 {{ preview.deletedFiles.length }} 个旧文件</summary>
            <ul>
              <li
                v-for="file in preview.deletedFiles.slice(0, 120)"
                :key="file"
              >
                {{ file }}
              </li>
            </ul>
            <p
              v-if="preview.deletedFiles.length > 120"
              class="mm-more"
            >
              仅显示前 120 个，共 {{ preview.deletedFiles.length }} 个
            </p>
            <p
              v-if="spaDeleteCount"
              class="mm-more"
            >
              其中 {{ spaDeleteCount }} 个为旧版内置查看器陈旧文件。
            </p>
          </details>

          <details
            v-if="preview.preservedFiles.length"
            class="mm-details"
          >
            <summary>将保留 {{ preview.preservedFiles.length }} 个原始数据文件</summary>
            <ul>
              <li
                v-for="file in preview.preservedFiles.slice(0, 120)"
                :key="file"
              >
                {{ file }}
              </li>
            </ul>
            <p
              v-if="preview.preservedFiles.length > 120"
              class="mm-more"
            >
              仅显示前 120 个，共 {{ preview.preservedFiles.length }} 个
            </p>
          </details>

          <NAlert
            v-if="needAck"
            type="warning"
            :show-icon="true"
          >
            <div>本次迁移会删除被 v2 替换的旧数据文件（见上方清单），图片/视频等媒体文件会保留。</div>
            <div>建议先复制一份原档案目录再迁移，删除操作无法撤销。</div>
            <NCheckbox
              v-model:checked="ackBackup"
              class="mm-ack"
            >
              我已了解将删除以上旧文件，并已备份原档案目录
            </NCheckbox>
          </NAlert>
          <NAlert
            v-else
            type="info"
            :show-icon="true"
          >
            本次迁移不删除任何原始数据文件（仅可能清理旧版内置查看器的陈旧文件）；原始 HTML / JSON 数据文件会保留，媒体文件不会被移动。
          </NAlert>

          <NAlert
            v-if="!canMigrate"
            type="info"
            :show-icon="true"
          >
            没有需要写入或删除的变更。
          </NAlert>

          <NAlert
            v-if="topError"
            type="error"
            :show-icon="true"
          >
            {{ topError }}
          </NAlert>

          <div class="mm-actions">
            <NButton
              quaternary
              @click="chooseDir"
            >
              重新选择
            </NButton>
            <span class="flex1" />
            <NButton @click="close">
              取消
            </NButton>
            <NButton
              type="primary"
              :disabled="!canConfirm"
              @click="startMigrate"
            >
              开始迁移
            </NButton>
          </div>
        </template>
      </template>

      <!-- 扫描失败 / 其他兜底 -->
      <template v-else>
        <NAlert
          v-if="topError"
          type="error"
          :show-icon="true"
        >
          {{ topError }}
        </NAlert>
        <div class="mm-actions">
          <NButton
            quaternary
            @click="chooseDir"
          >
            重新选择
          </NButton>
          <span class="flex1" />
          <NButton @click="close">
            关闭
          </NButton>
        </div>
      </template>
    </div>
  </NModal>
</template>

<style scoped>
.migrate-modal {
  width: min(680px, calc(100vw - 48px));
  max-height: calc(100vh - 80px);
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
  padding: var(--sp-3) var(--sp-4);
  border-radius: var(--radius);
  border: 1px solid var(--line);
  background: var(--surface);
  box-shadow: var(--shadow-float);
}
.mm-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--sp-2);
}
.mm-head-main {
  min-width: 0;
}
.mm-head h2 {
  margin: 0;
  font-family: var(--font-display);
  font-size: var(--fs-h1);
  font-weight: 700;
  color: var(--ink);
}
.mm-head p {
  margin: var(--sp-half) 0 0;
  font-size: var(--fs-small);
  color: var(--ink-muted);
}
.mm-dir {
  max-width: 260px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  display: inline-block;
  flex-shrink: 0;
}
.mm-intro p {
  margin: 0 0 var(--sp-half);
  font-size: var(--fs-body);
  color: var(--ink);
}
.mm-intro ul {
  margin: 0 0 var(--sp-2);
  padding-left: 18px;
  font-size: var(--fs-small);
  line-height: 1.85;
  color: var(--ink-muted);
}
.mm-intro code {
  font-family: var(--mono-font);
  font-size: var(--fs-meta);
  color: var(--ink);
}
.mm-loading {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--sp-1);
  padding: var(--sp-4) 0;
  font-size: var(--fs-body);
  color: var(--ink-muted);
}
.mm-formats {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--sp-half);
}
.mm-label {
  font-size: var(--fs-meta);
  color: var(--ink-muted);
}
.mm-section {
  display: flex;
  flex-direction: column;
  gap: var(--sp-half);
}
.mm-section-title {
  font-family: var(--font-display);
  font-size: var(--fs-body);
  font-weight: 600;
  color: var(--ink);
}
.mm-table {
  display: flex;
  flex-direction: column;
  border: var(--line-1);
  border-radius: var(--radius);
  overflow: hidden;
}
.mm-row {
  display: flex;
  align-items: center;
  gap: var(--sp-1);
  padding: 6px var(--sp-1);
  border-top: var(--line-1);
  font-size: var(--fs-small);
}
.mm-row:first-child {
  border-top: none;
}
.mm-module {
  min-width: 72px;
  font-weight: 600;
  color: var(--ink);
}
.mm-count {
  font-family: var(--mono-font);
  color: var(--ink);
}
.mm-files {
  margin-left: auto;
  font-family: var(--mono-font);
  font-size: var(--fs-meta);
  color: var(--ink-muted);
}
.mm-stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  border: var(--line-1);
  border-radius: var(--radius);
}
.mm-stat {
  padding: var(--sp-1) var(--sp-half);
  text-align: center;
  border-left: var(--line-1);
}
.mm-stat:first-child {
  border-left: none;
}
.mm-stat b {
  display: block;
  font-family: var(--font-display);
  font-size: var(--fs-h2);
  color: var(--ink);
}
.mm-stat span {
  font-size: var(--fs-meta);
  color: var(--ink-muted);
}
.mm-details {
  border: var(--line-1);
  border-radius: var(--radius);
  padding: var(--sp-1);
  background: var(--surface);
}
.mm-details summary {
  cursor: pointer;
  font-size: var(--fs-small);
  font-weight: 600;
  color: var(--ink);
}
.mm-details.mm-danger summary {
  color: var(--vermilion);
}
.mm-details ul {
  margin: var(--sp-half) 0 0;
  padding-left: 18px;
  max-height: 150px;
  overflow-y: auto;
  font-family: var(--mono-font);
  font-size: var(--fs-meta);
  line-height: 1.75;
  color: var(--ink-muted);
  word-break: break-all;
}
.mm-more {
  margin: var(--sp-half) 0 0;
  font-size: var(--fs-meta);
  color: var(--ink-muted);
}
.mm-ack {
  margin-top: var(--sp-1);
}
.mm-error-list {
  margin: var(--sp-half) 0 0;
  padding-left: 18px;
  max-height: 160px;
  overflow-y: auto;
  font-size: var(--fs-small);
  line-height: 1.75;
}
.mm-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--sp-1);
  padding-top: var(--sp-1);
  border-top: var(--line-1);
}
.flex1 {
  flex: 1;
}
@media (max-width: 640px) {
  .mm-stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .mm-stat:nth-child(3) {
    border-left: none;
  }
  .mm-stat:nth-child(n + 3) {
    border-top: var(--line-1);
  }
}
</style>
