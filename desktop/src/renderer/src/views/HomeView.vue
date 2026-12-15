<script setup lang="ts">
/** 首页：桌面工作台（左侧问候与主 CTA，右侧本机档案统计）+ 最近任务 */
import { ref, computed, onMounted, onBeforeUnmount } from 'vue';
import { useRouter } from 'vue-router';
import { NButton, NTag, NEmpty, NPopconfirm } from 'naive-ui';
import { Motion } from 'motion-v';
import { useAuthStore } from '../stores/auth';
import { useTargetStore } from '../stores/target';
import { useBackupStore } from '../stores/backup';
import { MODULE_META } from '../stores/config';
import { archiveTargetTag } from '../utils/labels';
import EmoticonText from '../components/common/EmoticonText.vue';
import TypewriterText from '../components/common/TypewriterText.vue';
import HomeBackdrop from '../components/home/HomeBackdrop.vue';
import TargetAvatar from '../components/common/TargetAvatar.vue';
import appIcon from '../assets/icon.png';

/** 未登录首页打字机循环文案（reduced-motion 时静态显示第一条） */
const LOGIN_PHRASES = [
  '把 QQ 空间的青春搬回自己硬盘',
  '说说、相册、日志，一次备份',
  '离线也能翻看十年前的那条说说',
  '数据只存在你自己的电脑上',
];

type HistoryEntry = {
  taskId?: string | null;
  completedAt: number;
  targetDir: string;
  name: string;
  /** v5.0：目标目录是否仍存在（加载时由主进程检查） */
  exists?: boolean;
  modules: string[];
  total: number;
  moduleCounts: Record<string, number>;
  size: number;
  files: number;
  target?: { uin: string; nickname?: string };
  archiveReady?: boolean;
};

const router = useRouter();
const { auth, refresh: refreshAuth, login, initAuth, ensureProfile } = useAuthStore();
const target = useTargetStore();
const bk = useBackupStore();

function recoveryModules(t: { modules?: string[] }) {
  return (t.modules || []).map((m) => MODULE_META[m]?.label || m).join('、');
}
function moduleLabel(m?: string | null) {
  return m ? MODULE_META[m]?.label || m : '';
}
function legacyLine(c: { taskId?: string; state?: string; module?: string }) {
  return [c?.taskId, c?.state, c?.module].filter(Boolean).join(' · ');
}

const history = ref<HistoryEntry[]>([]);
const loading = ref(true);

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

const recent = computed(() => history.value.slice(0, 3));

/** 本机档案概览：备份次数、最近一次条数、累计文件与占用空间 */
const archiveStats = computed(() => {
  const list = history.value;
  if (!list.length) return null;
  const last = list[0];
  const totalFiles = list.reduce((s, h) => s + (h.files || 0), 0);
  const totalBytes = list.reduce((s, h) => s + (h.size || 0), 0);
  return {
    runs: list.length,
    lastAt: fmtTime(last.completedAt),
    lastTotal: last.total || 0,
    totalFiles,
    size: fmtSize(totalBytes) || '—',
  };
});

function onStart() {
  if (!auth.loggedIn) {
    login();
    return;
  }
  router.push('/new');
}

/** v5.0：删除一条备份历史记录（只删记录不动文件） */
async function removeHistory(h: HistoryEntry) {
  await window.api.backup.deleteHistory(String(h.taskId || ''));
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

let unsub: (() => void) | null = null;

onMounted(async () => {
  initAuth();
  refreshAuth();
  // §A：已登录但昵称缺失（引擎注入完成前）时后台重试补齐，补上后问候语/顶栏/向导自动更新
  ensureProfile();
  // §C：已登录时预取好友列表（最近任务的事实标签判定用；未登录不请求）
  if (auth.loggedIn) target.loadFriends();
  await loadHistory();
  unsub = window.api.on('backup:history-changed', () => loadHistory());
});

onBeforeUnmount(() => {
  unsub?.();
});
</script>

<template>
  <section class="home">
    <!-- 主视觉：一行说清这是什么、下一步做什么 + 本机档案概览 -->
    <Motion
      tag="div"
      class="hero"
      :initial="{ opacity: 0, y: 16 }"
      :animate="{ opacity: 1, y: 0 }"
      :transition="{ duration: 0.35 }"
    >
      <!-- 动态背景（色斑漂移 + 鼠标轻微视差；reduced-motion 静态） -->
      <HomeBackdrop />

      <div class="hero-copy">
        <div class="hero-eyebrow mono">
          PERSONAL ARCHIVE · 本机档案
        </div>
        <!-- 有昵称显示昵称；无昵称显示「你好，QQ 12345」 -->
        <h1 v-if="auth.loggedIn">
          你好<template v-if="auth.nickname">
            ，<EmoticonText
              :text="auth.nickname"
              :size="24"
            />
          </template>
          <template v-else-if="auth.qqNumber">
            ，QQ {{ auth.qqNumber }}
          </template>
        </h1>
        <!-- 未登录标题用打字机循环文案（reduced-motion 时组件内静态显示第一条） -->
        <h1
          v-else
          class="hero-title-tw"
        >
          <TypewriterText :phrases="LOGIN_PHRASES" />
        </h1>
        <p class="hero-sub">
          {{ auth.loggedIn ? '把空间记忆完整保存到本地，随时离线浏览。' : '扫码登录后，一键保存说说、相册、日志到本机。' }}
        </p>
        <div class="hero-actions">
          <NButton
            type="primary"
            size="large"
            class="cta"
            @click="onStart"
          >
            {{ auth.loggedIn ? '开始备份' : '扫码登录' }}
          </NButton>
          <NButton
            v-if="history.length"
            size="large"
            quaternary
            @click="router.push('/archives')"
          >
            浏览档案
          </NButton>
        </div>
      </div>

      <aside
        class="hero-board"
        aria-label="本机档案概览"
      >
        <div class="board-head">
          <span class="board-label mono">LOCAL ARCHIVE</span>
          <img
            class="board-icon"
            :src="appIcon"
            alt=""
          >
        </div>
        <template v-if="archiveStats">
          <dl class="board-grid">
            <div class="board-cell">
              <dt>最近一次</dt>
              <dd>
                {{ archiveStats.lastTotal.toLocaleString() }}<span class="board-unit">条</span>
              </dd>
            </div>
            <div class="board-cell">
              <dt>累计文件</dt>
              <dd>
                {{ archiveStats.totalFiles.toLocaleString() }}<span class="board-unit">个</span>
              </dd>
            </div>
            <div class="board-cell">
              <dt>占用空间</dt>
              <dd class="board-size">
                {{ archiveStats.size }}
              </dd>
            </div>
            <div class="board-cell">
              <dt>备份次数</dt>
              <dd>
                {{ archiveStats.runs }}<span class="board-unit">次</span>
              </dd>
            </div>
          </dl>
          <div class="board-foot mono">
            最近备份 · {{ archiveStats.lastAt }}
          </div>
        </template>
        <template v-else>
          <p class="board-empty">
            本机还没有装订成册的档案。登录后新建任务，把 QQ 空间的青春留在自己硬盘里。
          </p>
          <div class="board-steps mono">
            01 登录 &nbsp;→&nbsp; 02 选择内容 &nbsp;→&nbsp; 03 生成档案
          </div>
        </template>
      </aside>
    </Motion>

    <!-- v6：上次未完成任务（应用重启后从这里继续/放弃） -->
    <div
      v-if="bk.recoverable.length"
      class="recovery"
    >
      <div class="recovery-head">
        <h3>上次任务未完成</h3>
        <span>{{ auth.loggedIn ? '已采集的文件保留在原目录' : '登录后可从断点继续；已采集的文件保留在原目录' }}</span>
      </div>
      <div
        v-for="t in bk.recoverable"
        :key="t.taskId"
        class="recovery-item"
      >
        <div class="recovery-main">
          <b>{{ t.label || t.taskId }}</b>
          <span>
            {{ recoveryModules(t) || '未记录模块' }}
            <template v-if="t.targetDir"> · {{ t.targetDir }}</template>
            <template v-if="t.module"> · 停在 {{ moduleLabel(t.module) }}</template>
          </span>
        </div>
        <div class="recovery-actions">
          <NButton
            v-if="auth.loggedIn"
            size="small"
            type="primary"
            @click="bk.resumeTask(t.taskId)"
          >
            继续
          </NButton>
          <NButton
            v-else
            size="small"
            type="primary"
            @click="login"
          >
            扫码登录后继续
          </NButton>
          <NButton
            size="small"
            quaternary
            @click="bk.abandonTask(t.taskId)"
          >
            放弃
          </NButton>
        </div>
      </div>
    </div>

    <!-- v6：旧版本 checkpoint 只读展示（不提供恢复/删除动作） -->
    <details
      v-if="bk.legacyCheckpoints.length"
      class="legacy"
    >
      <summary>旧版本任务记录（{{ bk.legacyCheckpoints.length }} 条，只读）</summary>
      <div
        v-for="c in bk.legacyCheckpoints.slice(0, 10)"
        :key="c.taskId || c.startedAt"
        class="legacy-line"
      >
        {{ legacyLine(c) }}
      </div>
      <div
        v-if="bk.legacyCheckpoints.length > 10"
        class="legacy-line"
      >
        仅展示最近 10 条；旧记录不再续传。
      </div>
    </details>

    <!-- 最近任务 -->
    <section class="recent">
      <div class="recent-head">
        <h3 class="section-title">
          最近任务
        </h3>
        <NButton
          v-if="history.length"
          quaternary
          size="small"
          @click="router.push('/archives')"
        >
          查看全部
        </NButton>
      </div>
      <template v-if="loading && !recent.length">
        <div class="recent-empty">
          加载中…
        </div>
      </template>
      <template v-else-if="!recent.length">
        <NEmpty
          description="还没有备份记录"
          class="recent-empty"
        />
      </template>
      <template v-else>
        <div
          v-for="h in recent"
          :key="h.taskId || h.completedAt"
          class="recent-item"
          @click="router.push('/archives')"
        >
          <div class="ri-main">
            <!-- 最近备份显示目标头像 -->
            <TargetAvatar
              :uin="h.target?.uin"
              :label="h.target?.nickname || h.name"
              :size="26"
            />
            <!-- 昵称里的 [em]e...[/em] 渲染成图 -->
            <span class="ri-name">
              <template v-if="h.target?.nickname">
                <EmoticonText
                  :text="h.target.nickname"
                  :size="14"
                /> 的档案
              </template>
              <template v-else>{{ h.name || 'QQ 空间档案' }}</template>
            </span>
            <NTag
              v-if="h.target && h.target.uin"
              size="tiny"
              :bordered="false"
            >
              {{ archiveTargetTag({ uin: h.target.uin, isFriend: target.isFriendUin(h.target.uin) }) }}
            </NTag>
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
            <!-- 删除记录（阻止触发整行的跳转） -->
            <NPopconfirm
              @positive-click="removeHistory(h)"
            >
              <template #trigger>
                <NButton
                  size="tiny"
                  quaternary
                  type="error"
                  @click.stop
                >
                  删除
                </NButton>
              </template>
              从最近备份中移除这条记录？不会删除磁盘上的档案文件。
            </NPopconfirm>
          </div>
          <div class="ri-meta mono">
            <span>{{ fmtTime(h.completedAt) }}</span>
            <span>{{ (h.total || 0).toLocaleString() }} 条</span>
            <span v-if="h.size">{{ fmtSize(h.size) }}</span>
          </div>
        </div>
      </template>
    </section>
  </section>
</template>

<style scoped>
.home {
  display: flex;
  flex-direction: column;
  gap: var(--sp-3);
}
.hero {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1.3fr) minmax(280px, 0.9fr);
  align-items: stretch;
  gap: var(--sp-4);
  padding: var(--sp-4);
  border-radius: var(--radius);
  background: var(--surface);
  border: var(--line-1);
  overflow: hidden;
}
.hero > :not(.home-backdrop) {
  position: relative;
  z-index: 1;
}
.hero-copy {
  display: flex;
  flex-direction: column;
  justify-content: center;
  min-width: 0;
}
.hero-eyebrow {
  margin-bottom: var(--sp-2);
  font-size: var(--fs-meta);
  letter-spacing: 0.14em;
  color: var(--vermilion);
}
.hero h1 {
  margin: 0 0 var(--sp-2);
  font-family: var(--font-display);
  font-size: clamp(28px, 3vw, var(--fs-display));
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: -0.01em;
  color: var(--ink);
}
.hero-sub {
  margin: 0 0 var(--sp-3);
  max-width: 34em;
  font-size: var(--fs-body);
  line-height: 1.85;
  color: var(--ink-2);
}
.hero-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--sp-1);
}
.cta {
  min-height: 40px;
  padding-inline: var(--sp-4);
  font-size: var(--fs-control);
}
.hero-board {
  display: flex;
  flex-direction: column;
  padding: var(--sp-3);
  border: var(--line-1);
  border-top: var(--rule-double);
  border-radius: var(--radius);
  background: var(--paper);
}
.board-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp-1);
  margin-bottom: var(--sp-2);
}
.board-label {
  font-size: var(--fs-micro);
  letter-spacing: 0.12em;
  color: var(--ink-muted);
}
.board-icon {
  width: 22px;
  height: 22px;
  object-fit: contain;
}
.board-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--sp-2);
  margin: 0;
}
.board-cell {
  min-width: 0;
  padding-top: var(--sp-1);
  border-top: var(--line-1);
}
.board-cell dt {
  margin-bottom: 2px;
  font-family: var(--mono-font);
  font-size: var(--fs-meta);
  letter-spacing: 0.04em;
  color: var(--ink-muted);
}
.board-cell dd {
  margin: 0;
  font-family: var(--font-display);
  font-size: var(--fs-h1);
  font-weight: 700;
  line-height: 1.25;
  color: var(--ink);
  overflow-wrap: anywhere;
}
.board-unit {
  margin-inline-start: 3px;
  font-family: var(--font-body);
  font-size: var(--fs-meta);
  font-weight: 400;
  color: var(--ink-muted);
}
.board-cell dd.board-size {
  font-size: var(--fs-h2);
  line-height: 1.7;
}
.board-foot {
  margin-top: var(--sp-2);
  padding-top: var(--sp-1);
  border-top: var(--rule-dot);
  font-size: var(--fs-meta);
  color: var(--ink-muted);
}
.board-empty {
  margin: 0;
  font-size: var(--fs-body);
  line-height: 1.85;
  color: var(--ink-2);
}
.board-steps {
  margin-top: auto;
  padding-top: var(--sp-2);
  font-size: var(--fs-micro);
  letter-spacing: 0.04em;
  color: var(--vermilion);
}
.legacy {
  font-size: var(--fs-small);
  color: var(--ink-muted);
}
.legacy summary {
  cursor: pointer;
  font-size: var(--fs-small);
}
.legacy-line {
  padding: 3px 0 0 var(--sp-1);
  font-family: var(--mono-font);
  color: var(--ink-muted);
}
.recovery {
  padding: var(--sp-2);
  border: 1px solid var(--vermilion-line);
  border-left: 3px solid var(--vermilion);
  border-radius: var(--radius);
  background: var(--vermilion-soft);
}
.recovery-head {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: var(--sp-1);
  margin-bottom: var(--sp-1);
}
.recovery-head h3 {
  margin: 0;
  font-size: var(--fs-h2);
  font-weight: 600;
}
.recovery-head span {
  font-size: var(--fs-small);
  color: var(--ink-muted);
}
.recovery-item {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
  padding: var(--sp-1) 0;
  border-top: var(--line-1);
}
.recovery-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.recovery-main b {
  font-size: var(--fs-body);
}
.recovery-main span {
  font-size: var(--fs-small);
  color: var(--ink-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.recovery-actions {
  display: flex;
  gap: var(--sp-1);
  flex-shrink: 0;
}
.recent {
  display: flex;
  flex-direction: column;
  gap: var(--sp-1);
}
.recent-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp-1);
  padding-bottom: var(--sp-1);
  border-bottom: var(--line-1);
}
.recent-empty {
  padding: var(--sp-4) 0;
  color: var(--ink-muted);
}
.recent-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp-2);
  padding: var(--sp-2);
  border-radius: var(--radius);
  background: var(--surface);
  border: var(--line-1);
  cursor: pointer;
  transition: border-color var(--dur-1) var(--ease-out), box-shadow var(--dur-1) var(--ease-out);
}
.recent-item:hover {
  border-color: var(--ink-muted);
  box-shadow: var(--shadow-raise);
}
@media (prefers-reduced-motion: no-preference) {
  .recent-item {
    transition: border-color var(--dur-1) var(--ease-out), box-shadow var(--dur-1) var(--ease-out),
      transform var(--dur-1) var(--ease-out);
  }
  .recent-item:hover {
    transform: translateY(-2px);
  }
}
.ri-main {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--sp-1);
  font-size: var(--fs-body);
  font-weight: 500;
  min-width: 0;
}
.ri-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ri-meta {
  display: flex;
  gap: var(--sp-2);
  font-size: var(--fs-meta);
  color: var(--ink-muted);
  flex-shrink: 0;
}
@media (max-width: 1100px) {
  .hero {
    grid-template-columns: 1fr;
    gap: var(--sp-3);
    padding: var(--sp-3);
  }
  .hero-board {
    padding: var(--sp-2);
  }
  .board-grid {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}
</style>
