<script setup lang="ts">
/** 首页（v4.6 简化版）：居中主视觉（图标+主 CTA）+ 一行统计 + 最近任务，其余全部让位给主要内容 */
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

/** §H：未登录首页打字机循环文案（C 端语气；reduced-motion 时静态显示第一条） */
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

/** 一行统计：无记录时不显示 */
const statLine = computed(() => {
  if (!history.value.length) return '';
  const last = history.value[0];
  const files = history.value.reduce((s, h) => s + (h.files || 0), 0);
  const size = fmtSize(history.value.reduce((s, h) => s + (h.size || 0), 0));
  const bits = [`已备份 ${history.value.length} 次`];
  if (last?.total) bits.push(`最近一次 ${last.total.toLocaleString()} 条`);
  if (files) bits.push(`共 ${files.toLocaleString()} 个文件`);
  if (size) bits.push(size);
  return bits.join(' · ');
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
    <!-- 主视觉：一行说清这是什么、下一步做什么 -->
    <Motion
      tag="div"
      class="hero"
      :initial="{ opacity: 0, y: 16 }"
      :animate="{ opacity: 1, y: 0 }"
      :transition="{ duration: 0.35 }"
    >
      <!-- §I：动态背景（色斑漂移 + 鼠标轻微视差；reduced-motion 静态） -->
      <HomeBackdrop />
      <img
        class="hero-icon"
        :src="appIcon"
        alt=""
      >
      <!-- §A：有昵称显示昵称；无昵称显示「你好，QQ 12345」，不再只留一个孤零零的「你好」 -->
      <h1 v-if="auth.loggedIn">
        你好<template v-if="auth.nickname">，<EmoticonText
          :text="auth.nickname"
          :size="22"
        /></template>
        <template v-else-if="auth.qqNumber">，QQ {{ auth.qqNumber }}</template>
      </h1>
      <!-- §H：未登录标题用打字机循环文案（reduced-motion 时组件内静态显示第一条） -->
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
          round
          class="cta"
          @click="onStart"
        >
          {{ auth.loggedIn ? '开始备份' : '扫码登录' }}
        </NButton>
        <NButton
          v-if="history.length"
          size="large"
          quaternary
          round
          @click="router.push('/archives')"
        >
          浏览档案
        </NButton>
      </div>
      <p
        v-if="statLine"
        class="hero-stat"
      >
        {{ statLine }}
      </p>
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
            round
            @click="bk.resumeTask(t.taskId)"
          >
            继续
          </NButton>
          <NButton
            v-else
            size="small"
            type="primary"
            round
            @click="login"
          >
            扫码登录后继续
          </NButton>
          <NButton
            size="small"
            quaternary
            round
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
    <div class="recent">
      <div class="recent-head">
        <h3>最近任务</h3>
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
            <!-- v4.7 反馈 ②：最近备份显示目标头像 -->
            <TargetAvatar
              :uin="h.target?.uin"
              :label="h.target?.nickname || h.name"
              :size="26"
            />
            <!-- v4.7.5：昵称里的 [em]e327806[/em] 也要渲染成图，不能直接插值（否则就是纯文本表情） -->
            <span class="ri-name">
              <template v-if="h.target?.nickname">
                <EmoticonText
                  :text="h.target.nickname"
                  :size="15"
                /> 的档案
              </template>
              <template v-else>{{ h.name || 'QQ 空间档案' }}</template>
            </span>
            <NTag
              v-if="h.target && h.target.uin"
              size="tiny"
              round
              :bordered="false"
            >
              {{ archiveTargetTag({ uin: h.target.uin, isFriend: target.isFriendUin(h.target.uin) }) }}
            </NTag>
            <NTag
              v-if="h.exists === false"
              size="tiny"
              type="error"
              round
              :bordered="false"
            >
              目录已不存在
            </NTag>
            <NTag
              v-else-if="h.archiveReady === false"
              size="tiny"
              type="warning"
              round
              :bordered="false"
            >
              媒体未齐
            </NTag>
            <!-- v5.0：删除记录（阻止触发整行的跳转） -->
            <NPopconfirm
              @positive-click="removeHistory(h)"
            >
              <template #trigger>
                <NButton
                  size="tiny"
                  quaternary
                  round
                  type="error"
                  @click.stop
                >
                  删除
                </NButton>
              </template>
              从最近备份中移除这条记录？不会删除磁盘上的档案文件。
            </NPopconfirm>
          </div>
          <div class="ri-meta">
            <span>{{ fmtTime(h.completedAt) }}</span>
            <span>{{ (h.total || 0).toLocaleString() }} 条</span>
            <span v-if="h.size">{{ fmtSize(h.size) }}</span>
          </div>
        </div>
      </template>
    </div>
  </section>
</template>

<style scoped>
.home {
  display: flex;
  flex-direction: column;
  gap: 26px;
}
.hero {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  padding: 52px 30px 42px;
  border-radius: 18px;
  background:
    radial-gradient(90% 130% at 50% -10%, rgba(180, 95, 61, 0.12), transparent 60%),
    var(--surface);
  border: 1px solid var(--surface-border);
  overflow: hidden; /* §I：裁剪背景色斑 */
}
/* §I：内容浮于背景色斑之上 */
.hero > :not(.home-backdrop) {
  position: relative;
  z-index: 1;
}
.hero-icon {
  width: 58px;
  height: 58px;
  /* §F：圆角已由资源本身携带（gen-app-icon 从方形母图 icon-source.png 重画的 128 成品），不再二次圆角 */
  margin-bottom: 18px;
  box-shadow: 0 4px 16px rgba(153, 79, 49, 0.25);
}
.hero h1 {
  margin: 0 0 8px;
  font-size: 25px;
  letter-spacing: 0.5px;
}
.hero-sub {
  margin: 0 0 24px;
  font-size: 13.5px;
  opacity: 0.6;
}
.hero-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}
.cta {
  padding: 0 34px;
  height: 46px;
  font-size: 15px;
}
.hero-stat {
  margin: 22px 0 0;
  font-size: 12px;
  opacity: 0.45;
}
.legacy {
  margin-top: 12px;
  font-size: 12px;
  opacity: 0.7;
}
.legacy summary {
  cursor: pointer;
}
.legacy-line {
  padding: 3px 0 0 12px;
  font-family: var(--mono-font);
  color: var(--ink-muted);
}
.recovery {
  margin-top: 18px;
  padding: 14px 16px;
  border: 1px solid rgba(181, 67, 42, 0.35);
  border-left: 3px solid #b5432a;
  border-radius: 8px;
  background: rgba(181, 67, 42, 0.06);
}
.recovery-head {
  display: flex;
  align-items: baseline;
  gap: 10px;
  margin-bottom: 8px;
}
.recovery-head h3 {
  margin: 0;
  font-size: 14px;
}
.recovery-head span {
  font-size: 12px;
  opacity: 0.55;
}
.recovery-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 0;
  border-top: 1px solid rgba(181, 67, 42, 0.18);
}
.recovery-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.recovery-main b {
  font-size: 13px;
}
.recovery-main span {
  font-size: 12px;
  opacity: 0.6;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.recovery-actions {
  display: flex;
  gap: 6px;
  flex-shrink: 0;
}
.recent-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
}
.recent-head h3 {
  margin: 0;
  font-size: 15px;
}
.recent-empty {
  padding: 26px 0;
  opacity: 0.7;
}
.recent-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 14px 18px;
  border-radius: 12px;
  background: var(--surface);
  border: 1px solid var(--surface-border);
  cursor: pointer;
  transition: transform var(--dur-fast) var(--ease-out), border-color var(--dur-fast) ease;
}
.recent-item + .recent-item {
  margin-top: 8px;
}
.recent-item:hover {
  transform: translateY(-1px);
  border-color: rgba(180, 95, 61, 0.45);
}
.ri-main {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13.5px;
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
  gap: 14px;
  font-size: 12px;
  opacity: 0.5;
  flex-shrink: 0;
}
</style>
