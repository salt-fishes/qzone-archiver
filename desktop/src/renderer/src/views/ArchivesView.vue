<script setup lang="ts">
/**
 * 档案列表（v4.6）：历史备份按采集目标分组展示（本人 / 各目标）
 * 操作：浏览（viewer）/ 打开文件夹 / 压缩
 * §C：分组名不再拼「好友」、标签按事实显示（好友 / 他人空间）
 */
import { ref, computed, onMounted, onBeforeUnmount, h as createVNode } from 'vue';
import { useRouter } from 'vue-router';
import { NButton, NTag, NEmpty, NPopconfirm, useMessage } from 'naive-ui';
import { MODULE_META } from '../stores/config';
import { useTargetStore } from '../stores/target';
import { useAuthStore } from '../stores/auth';
import { archiveTargetLabel, archiveTargetTag } from '../utils/labels';
import TargetAvatar from '../components/common/TargetAvatar.vue';
import EmoticonText from '../components/common/EmoticonText.vue';
import MigrateArchiveModal from '../components/archive/MigrateArchiveModal.vue';

type HistoryEntry = {
  taskId?: string | null;
  /** migration：由「迁移旧档案」写入的记录 */
  source?: string;
  completedAt: number;
  targetDir: string;
  name: string;
  modules: string[];
  total: number;
  moduleCounts: Record<string, number>;
  size: number;
  files: number;
  errors?: unknown[];
  target?: { uin: string; nickname?: string };
  /** v5.0：目标目录是否仍存在（加载时由主进程检查） */
  exists?: boolean;
  /** v6：媒体是否全部落盘 */
  archiveReady?: boolean;
};

const router = useRouter();
const message = useMessage();
const target = useTargetStore();
const { auth } = useAuthStore();

const history = ref<HistoryEntry[]>([]);
const loading = ref(true);
const zipping = ref<string | null>(null);
const migrateOpen = ref(false);

async function loadHistory() {
  try {
    const r = await window.api.backup.getHistory();
    history.value = r?.history || [];
  } catch (e) {
    console.warn('读取备份历史失败', e);
  } finally {
    loading.value = false;
  }
}

/** 按目标 uin 分组（旧记录无 target 字段 → 归入"我的空间"） */
const groups = computed(() => {
  const map = new Map<
    string,
    { key: string; label: string; nickname?: string; uin?: string; items: HistoryEntry[] }
  >();
  for (const h of history.value) {
    const uin = h.target?.uin;
    const key = uin || 'me';
    if (!map.has(key)) {
      map.set(key, {
        key,
        uin,
        // §C：label 供头像占位/纯文本兜底，无昵称时显示 QQ 号（不再拼「好友」）；
        // nickname 单独留着走 EmoticonText（表情要渲染成图）
        label: archiveTargetLabel({ uin, nickname: h.target?.nickname }),
        nickname: uin ? h.target?.nickname : undefined,
        items: [],
      });
    }
    map.get(key)!.items.push(h);
  }
  return Array.from(map.values());
});

function openViewer(dir: string) {
  window.api.viewer.open(dir);
}
function openFolder(dir: string) {
  window.api.fs.showInFolder(dir);
}
async function zip(h: HistoryEntry) {
  if (zipping.value) return;
  zipping.value = h.targetDir;
  try {
    const dest = `${h.targetDir.replace(/[\\/]+$/, '')}.zip`;
    const r = await window.api.zip.create(h.targetDir, dest);
    // v5.0 Z：IPC 把失败编码进 {ok:false} 而不 throw，必须校验返回值
    if (!r?.ok) throw new Error(r?.error || '压缩失败');
    message.success(
      () =>
        createVNode(
          'span',
          { style: 'display:inline-flex;align-items:center;gap:10px;flex-wrap:wrap' },
          [
            `已压缩：${dest}`,
            createVNode(
              NButton,
              { size: 'tiny', quaternary: true, type: 'primary', onClick: () => window.api.fs.showInFolder(dest) },
              { default: () => '打开所在文件夹' },
            ),
          ],
        ),
      { duration: 6000 },
    );
  } catch (e: any) {
    message.error(`压缩失败：${e?.message || e}`, { duration: 8000 });
  } finally {
    zipping.value = null;
  }
}

/** v5.0：删除一条备份历史记录（只删记录不动文件；列表经 history-changed 自动刷新） */
async function removeHistory(h: HistoryEntry) {
  const r = await window.api.backup.deleteHistory(String(h.taskId || ''));
  if (!r?.ok) message.error(r?.error || '删除失败');
}

function fmtSize(n: number) {
  if (!n) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}
function fmtTime(ts: number) {
  const d = new Date(ts);
  const p2 = (x: number) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
}
function moduleLabels(h: HistoryEntry) {
  return (h.modules || [])
    .filter((m) => m !== 'Statistics')
    .map((m) => MODULE_META[m]?.label || m)
    .join('、');
}

let unsub: (() => void) | null = null;
onMounted(async () => {
  // §C：已登录时预取好友列表（事实标签判定用；未登录不请求）
  if (auth.loggedIn) target.loadFriends();
  await loadHistory();
  unsub = window.api.on('backup:history-changed', () => loadHistory());
});
onBeforeUnmount(() => {
  unsub?.();
});
</script>

<template>
  <section class="archives">
    <div class="page-head ar-head">
      <div class="page-head-main">
        <h2 class="page-title">
          档案列表
        </h2>
        <p class="page-sub">
          每一次备份都会生成可直接打开的离线档案
        </p>
      </div>
      <div class="page-actions">
        <NButton
          size="small"
          @click="migrateOpen = true"
        >
          迁移旧档案
        </NButton>
      </div>
    </div>

    <template v-if="loading && !history.length">
      <div class="ar-empty">
        加载中…
      </div>
    </template>
    <template v-else-if="!history.length">
      <NEmpty
        description="还没有备份档案"
        class="ar-empty"
      >
        <template #extra>
          <div class="ar-empty-actions">
            <NButton
              type="primary"
              @click="router.push('/new')"
            >
              去备份
            </NButton>
            <NButton @click="migrateOpen = true">
              迁移旧档案
            </NButton>
          </div>
        </template>
      </NEmpty>
    </template>

    <template v-else>
      <div
        v-for="g in groups"
        :key="g.key"
        class="group"
      >
        <div class="g-head">
          <TargetAvatar
            :uin="g.uin"
            :label="g.label"
            :size="30"
          />
          <span class="g-name">
            <EmoticonText
              v-if="g.nickname"
              :text="g.nickname"
              :size="16"
            />
            <template v-else>{{ g.label }}</template>
          </span>
          <NTag
            v-if="g.uin"
            size="tiny"
            :bordered="false"
          >
            {{ archiveTargetTag({ uin: g.uin, isFriend: target.isFriendUin(g.uin) }) }}
          </NTag>
          <span class="g-count">{{ g.items.length }} 次备份</span>
        </div>

        <div
          v-for="h in g.items"
          :key="h.taskId || h.completedAt"
          class="ar-item"
        >
          <div class="ai-main">
            <div class="ai-time">
              <!-- v4.7 反馈 ②：每条备份记录显示该目标的头像 -->
              <TargetAvatar
                :uin="h.target?.uin"
                :label="h.target?.nickname || h.name"
                :size="22"
              />
              {{ fmtTime(h.completedAt) }}
              <NTag
                v-if="h.source === 'migration'"
                size="tiny"
                type="info"
                :bordered="false"
              >
                迁移
              </NTag>
              <NTag
                v-if="h.errors?.length"
                size="tiny"
                type="warning"
                :bordered="false"
              >
                部分失败
              </NTag>
            </div>
            <div class="ai-meta">
              <span class="ai-modules">{{ moduleLabels(h) || '—' }}</span>
              <span>{{ (h.total || 0).toLocaleString() }} 条</span>
              <span>{{ h.files || 0 }} 个文件</span>
              <span v-if="h.size">{{ fmtSize(h.size) }}</span>
            </div>
          </div>
          <div class="ai-actions">
            <NTag
              v-if="h.exists === false"
              size="tiny"
              type="error"
              :bordered="false"
            >
              目录已不存在
            </NTag>
            <NTag
              v-else-if="h.archiveReady === false"
              size="tiny"
              type="warning"
              :bordered="false"
            >
              媒体未齐
            </NTag>
            <NButton
              v-if="h.exists !== false"
              size="tiny"
              type="primary"
              @click="openViewer(h.targetDir)"
            >
              浏览
            </NButton>
            <NButton
              v-if="h.exists !== false"
              size="tiny"
              quaternary
              @click="openFolder(h.targetDir)"
            >
              文件夹
            </NButton>
            <NPopconfirm
              v-if="h.exists !== false"
              @positive-click="zip(h)"
            >
              <template #trigger>
                <NButton
                  size="tiny"
                  quaternary
                  :loading="zipping === h.targetDir"
                >
                  压缩
                </NButton>
              </template>
              在档案同级目录生成 .zip 压缩包？
            </NPopconfirm>
            <NPopconfirm @positive-click="removeHistory(h)">
              <template #trigger>
                <NButton
                  size="tiny"
                  quaternary
                  type="error"
                >
                  删除
                </NButton>
              </template>
              从列表中移除这条备份记录？不会删除磁盘上的档案文件。
            </NPopconfirm>
          </div>
        </div>
      </div>
    </template>

    <MigrateArchiveModal
      v-model:show="migrateOpen"
      @migrated="loadHistory"
    />
  </section>
</template>

<style scoped>
.archives {
  display: flex;
  flex-direction: column;
  gap: var(--sp-3);
}
.ar-empty {
  padding: var(--sp-4) 0;
  text-align: center;
  color: var(--ink-muted);
}
.ar-empty-actions {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--sp-1);
  flex-wrap: wrap;
}
.group {
  display: flex;
  flex-direction: column;
  gap: var(--sp-1);
}
.g-head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--sp-1);
  padding-bottom: var(--sp-1);
  border-bottom: var(--line-1);
}
.g-name {
  font-size: var(--fs-h2);
  font-weight: 600;
}
.g-count {
  margin-inline-start: auto;
  font-family: var(--mono-font);
  font-size: var(--fs-meta);
  letter-spacing: 0.04em;
  color: var(--ink-muted);
}
.ar-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--sp-2);
  padding: var(--sp-2);
  border-radius: var(--radius);
  background: var(--surface);
  border: var(--line-1);
  transition: border-color var(--dur-1) var(--ease-out), box-shadow var(--dur-1) var(--ease-out);
}
.ar-item:hover {
  border-color: var(--ink-muted);
  box-shadow: var(--shadow-raise);
}
.ai-main {
  min-width: 0;
  flex: 1 1 300px;
}
.ai-time {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--sp-1);
  font-size: var(--fs-body);
  font-weight: 600;
  margin-bottom: var(--sp-half);
  color: var(--ink);
}
.ai-meta {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sp-2);
  font-family: var(--mono-font);
  font-size: var(--fs-meta);
  color: var(--ink-muted);
}
.ai-modules {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 340px;
}
.ai-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--sp-half);
  flex-shrink: 0;
}
</style>
