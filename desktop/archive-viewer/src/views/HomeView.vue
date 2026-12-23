<template>
  <section ref="homeRef" class="home-view">
    <!-- 加载状态：骨架占位（数据到达前的中间态） -->
    <div v-if="userStore.loading" class="app-loading-skeleton">
      <div class="skeleton-list home-skeleton">
        <div class="skeleton skeleton-card"></div>
        <div class="skeleton-grid">
          <div v-for="i in 6" :key="i" class="skeleton skeleton-block"></div>
        </div>
      </div>
    </div>

    <!-- 错误状态 -->
    <StatePanel
      v-else-if="userStore.error"
      kind="error"
      kicker="档案未就绪 · Offline"
      :title="userStore.error"
      description="提示：请先通过扩展导出 SPA 备份，再双击 index.html 打开。"
    />

    <template v-else-if="userStore.isReady">
      <!-- 卷首：身份 + 馆藏跨度 + 核心数字 -->
      <section class="hero">
        <div class="hero-top">
          <span class="hero-kicker">§ 01 · 卷首</span>
          <span class="hero-kicker">Personal Archive · 馆藏总览</span>
        </div>

        <div class="hero-main">
          <div class="hero-identity">
            <div class="user-avatar">
              <img v-if="avatarSrc" :src="avatarSrc" :alt="userStore.nickname" @error="avatarError = true" />
              <span v-else class="avatar-placeholder">{{ (userStore.nickname || '档')[0] }}</span>
            </div>
            <div class="user-info">
              <h1 class="user-name">{{ userStore.nickname || '匿名' }}</h1>
              <div class="hero-meta">
                <span class="meta">№ {{ userStore.uin || '——' }}</span>
                <span v-if="userStore.isOwner" class="tag tag-vermilion">本人</span>
              </div>
            </div>
          </div>

          <div class="hero-span">
            <span class="hero-span-kicker">Archive Span · 馆藏跨度</span>
            <div class="hero-span-years">{{ spanLabel }}</div>
            <div class="hero-span-note">{{ spanNote }}</div>
          </div>
        </div>

        <div class="hero-stats">
          <div v-for="stat in heroStats" :key="stat.label" class="hero-stat">
            <div class="hero-stat-num" v-html="formatStatNum(stat.value)"></div>
            <div class="hero-stat-label">{{ stat.label }}</div>
          </div>
        </div>
      </section>

      <!-- QQ空间报告：年度报告独立入口 -->
      <RouterLink to="/report" class="report-entry" title="查看 QQ 空间年度报告">
        <span class="report-entry-mark" aria-hidden="true">◈</span>
        <span class="report-entry-text">
          <span class="report-entry-kicker">Annual Archive · 年度档案</span>
          <span class="report-entry-title">QQ空间报告</span>
          <span class="report-entry-desc">把这一年的说说、人物与足迹，装订成一本可以慢慢翻阅的年度册。</span>
        </span>
        <span class="report-entry-action">
          翻开年度报告 <span class="report-entry-arrow" aria-hidden="true">→</span>
        </span>
      </RouterLink>

      <!-- 档案起点：第一条说说 -->
      <PageHeader num="§ 02" title="档案起点" meta="第一条说说" />

      <RouterLink
        v-if="firstMessage"
        :to="{ path: '/messages', query: { tid: firstMessage.id } }"
        class="first-card"
        title="查看第一条说说"
      >
        <div class="first-date">
          <span class="first-date-day">{{ firstDay }}</span>
          <span class="first-date-rest">{{ firstYear }} 年 {{ firstMonth }} 月</span>
        </div>
        <div class="first-body">
          <p class="first-text">{{ firstText }}</p>
          <div class="first-foot">
            <div class="first-stats">
              <span v-if="firstMessage.imageCount > 0" class="first-stat">图 {{ firstMessage.imageCount }}</span>
              <span v-if="firstMessage.commentCount > 0" class="first-stat">评 {{ firstMessage.commentCount }}</span>
              <span v-if="firstMessage.likeCount > 0" class="first-stat">赞 {{ firstMessage.likeCount }}</span>
              <span v-if="!firstMessage.imageCount && !firstMessage.commentCount && !firstMessage.likeCount" class="first-stat muted">无互动 · 安静的开始</span>
            </div>
            <span class="first-cta">查看原说说 →</span>
          </div>
        </div>
      </RouterLink>
      <StatePanel
        v-else
        kind="empty"
        title="还没有找到第一条说说"
        description="起点未至，故事待写。"
      />

      <!-- 卷目入口：按文字 / 影像 / 收藏与足迹分组 -->
      <PageHeader num="§ 03" title="卷目" meta="Modules" />

      <div class="module-groups">
        <section v-for="group in moduleGroups" :key="group.key" class="module-group">
          <div class="module-group-head">
            <h3 class="module-group-title">{{ group.label }}</h3>
            <span class="module-group-kicker">{{ group.kicker }}</span>
            <span class="module-group-rule" aria-hidden="true"></span>
          </div>
          <div class="entry-grid">
            <RouterLink
              v-for="m in group.items"
              :key="m.path"
              :to="m.path"
              class="entry-cell"
              :class="{ 'entry-cell-empty': !m.count }"
            >
              <div class="entry-cell-top">
                <span class="entry-glyph" aria-hidden="true">{{ m.glyph }}</span>
                <span class="entry-label">{{ m.label }}</span>
              </div>
              <div class="entry-num" v-html="formatStatNum(m.count)"></div>
              <div class="entry-desc">{{ m.desc }}</div>
            </RouterLink>
          </div>
        </section>
      </div>

      <!-- 页脚 -->
      <footer class="colophon">
        QQ空间<em>档案</em> · Editorial Archive Style<br>
        Fraunces · Noto Serif SC · JetBrains Mono
      </footer>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useUserStore } from '@/stores/user'
import { useMessagesStore } from '@/stores/messages'
import { ARCHIVE_MODULE_GROUPS, ARCHIVE_MODULES, moduleCount } from '@/config/modules'
import { utc8Parts, yearKey } from '@/utils/formatContent'
import PageHeader from '@/components/common/PageHeader.vue'
import StatePanel from '@/components/common/StatePanel.vue'

const userStore = useUserStore()
const messagesStore = useMessagesStore()

const homeRef = ref<HTMLElement | null>(null)
const avatarError = ref(false)
const avatarSrc = computed(() => avatarError.value ? userStore.avatarFallback : userStore.avatar)

/** 首页挂载时加载说说索引（首条说说与馆藏跨度） */
onMounted(() => {
  messagesStore.init()
})

/** 按时间升序的带日期说说 */
const sortedMessages = computed(() => {
  const list = messagesStore.index
  return [...list]
    .filter(m => m.createdAt > 0)
    .sort((a, b) => a.createdAt - b.createdAt)
})

/** 第一条说说（时间升序最早的一条） */
const firstMessage = computed(() => sortedMessages.value[0] || null)
const lastMessage = computed(() => sortedMessages.value[sortedMessages.value.length - 1] || null)

/** 首条说说时间（UTC+8） */
const firstDate = computed(() => {
  const parts = firstMessage.value ? utc8Parts(firstMessage.value.createdAt) : null
  return parts ? { y: String(parts.year), mo: parts.month, d: parts.day } : null
})
const firstYear = computed(() => firstDate.value?.y || '')
const firstMonth = computed(() => firstDate.value?.mo || '')
const firstDay = computed(() => firstDate.value?.d || '')

/** 首条说说内容（去除 QQ 表情标记） */
const firstText = computed(() => {
  const t = firstMessage.value?.summary || ''
  return t.replace(/\[em\]e\d+\[\/em\]/g, '').replace(/\[em\]\[\/em\]/g, '').trim() || '（这条说说没有文字）'
})

/** 馆藏跨度：首尾说说年份（UTC+8） */
const spanStart = computed(() => (firstMessage.value ? yearKey(firstMessage.value.createdAt) : ''))
const spanEnd = computed(() => (lastMessage.value ? yearKey(lastMessage.value.createdAt) : ''))
const spanLabel = computed(() => {
  if (!spanStart.value || !spanEnd.value) return '——'
  return spanStart.value === spanEnd.value ? spanStart.value : `${spanStart.value} — ${spanEnd.value}`
})
const spanNote = computed(() => {
  if (!spanStart.value) return '暂无带日期的说说'
  const years = Number(spanEnd.value) - Number(spanStart.value) + 1
  const count = messagesStore.index.length
  return `横跨 ${years} 年 · ${count.toLocaleString()} 条说说`
})

/** 卷首核心数字 */
const heroStats = computed(() => {
  const s = userStore.stats
  return [
    { label: '记录总数', value: userStore.totalRecords },
    { label: '说说', value: s.messages },
    { label: '影像', value: s.photos + s.videos },
    { label: '访客', value: s.visitors }
  ]
})

/** 首页卷目分组：配置派生，带各卷计数 */
const moduleGroups = computed(() => {
  const stats = userStore.stats
  return ARCHIVE_MODULE_GROUPS.map(group => ({
    ...group,
    items: ARCHIVE_MODULES
      .filter(m => m.group === group.key)
      .map(m => ({ ...m, count: moduleCount(stats, m.path) }))
  }))
})

function formatStatNum(n: number): string {
  if (!n) return '0'
  if (n >= 1000) {
    const k = Math.floor(n / 1000)
    const r = n % 1000
    if (r === 0) return `${k},<em>000</em>`
    return `${k},<em>${String(r).padStart(3, '0')}</em>`
  }
  return String(n)
}
</script>

<style scoped>
.home-skeleton {
  width: 100%;
  max-width: 640px;
}

/* ============ 卷首 Hero ============ */
.hero {
  border: var(--rule);
  border-top: var(--rule-double);
  background: var(--paper-raised);
}

.hero-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp-2);
  padding: var(--sp-2) var(--sp-4);
  border-bottom: var(--rule-dot);
}

.hero-kicker {
  font-family: var(--font-mono);
  font-size: 0.6rem;
  letter-spacing: 0.2em;
  text-transform: uppercase;
  color: var(--ink-muted);
}

.hero-kicker:first-child {
  color: var(--vermilion);
}

.hero-main {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--sp-4);
  padding: var(--sp-4);
}

.hero-identity {
  display: flex;
  align-items: center;
  gap: var(--sp-3);
  min-width: 0;
}

.user-avatar {
  width: 84px;
  height: 84px;
  border-radius: 50%;
  border: var(--rule);
  overflow: hidden;
  flex-shrink: 0;
  background: var(--paper-2);
  display: flex;
  align-items: center;
  justify-content: center;
}

.user-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.avatar-placeholder {
  font-family: var(--font-display);
  font-size: 2.2rem;
  color: var(--ink-muted);
}

.user-info {
  min-width: 0;
}

.user-name {
  font-family: var(--font-display);
  font-size: clamp(1.9rem, 3.6vw, 2.8rem);
  font-weight: 800;
  line-height: 1.05;
  letter-spacing: -0.02em;
  color: var(--ink);
  word-break: break-word;
}

.hero-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--sp-2);
  margin-top: var(--sp-2);
}

.hero-span {
  text-align: right;
  margin-left: auto;
}

.hero-span-kicker {
  display: block;
  font-family: var(--font-mono);
  font-size: 0.58rem;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: var(--ink-muted);
}

.hero-span-years {
  margin-top: var(--sp-1);
  font-family: var(--font-display);
  font-size: clamp(1.5rem, 2.8vw, 2.2rem);
  font-weight: 600;
  line-height: 1.1;
  color: var(--ink);
  white-space: nowrap;
}

.hero-span-note {
  margin-top: var(--sp-1);
  font-family: var(--font-mono);
  font-size: 0.62rem;
  letter-spacing: 0.04em;
  color: var(--ink-muted);
}

.hero-stats {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 1px;
  background: var(--line);
  border-top: var(--rule);
}

.hero-stat {
  background: var(--paper-raised);
  padding: var(--sp-3) var(--sp-4);
  min-width: 0;
}

.hero-stat-num {
  font-family: var(--font-display);
  font-size: 1.8rem;
  font-weight: 800;
  line-height: 1;
  color: var(--ink);
}

.hero-stat-num :deep(em) {
  font-style: normal;
  color: var(--vermilion);
}

.hero-stat-label {
  margin-top: var(--sp-1);
  font-family: var(--font-mono);
  font-size: 0.6rem;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--ink-muted);
}

/* ============ 年度报告入口 ============ */
.report-entry {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: var(--sp-3);
  margin-top: var(--sp-3);
  padding: var(--sp-3) var(--sp-4);
  border: var(--rule-double);
  background: var(--paper-raised);
  color: var(--ink);
  text-decoration: none;
  transition: background var(--dur-1) var(--ease-out), border-color var(--dur-1) var(--ease-out);
}

.report-entry:hover {
  background: var(--paper-2);
  border-color: var(--vermilion);
  color: var(--ink);
}

.report-entry-mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 48px;
  height: 48px;
  border: 2px solid var(--vermilion);
  color: var(--vermilion);
  font-size: 1.2rem;
  line-height: 1;
}

.report-entry-text {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.report-entry-kicker {
  font-family: var(--font-mono);
  font-size: 0.58rem;
  letter-spacing: 0.2em;
  text-transform: uppercase;
  color: var(--ink-muted);
}

.report-entry-title {
  font-family: var(--font-serif-cn);
  font-size: 1.25rem;
  font-weight: 600;
  line-height: 1.25;
  color: var(--ink);
}

.report-entry-desc {
  font-family: var(--font-serif-cn);
  font-size: 0.8rem;
  line-height: 1.6;
  color: var(--ink-muted);
}

.report-entry-action {
  font-family: var(--font-mono);
  font-size: 0.64rem;
  letter-spacing: 0.08em;
  color: var(--vermilion);
  white-space: nowrap;
}

.report-entry-arrow {
  display: inline-block;
  transition: transform var(--dur-1) var(--ease-out);
}

.report-entry:hover .report-entry-arrow {
  transform: translateX(4px);
}

/* ============ 档案起点：首条说说卡片 ============ */
.first-card {
  display: flex;
  align-items: stretch;
  gap: var(--sp-3);
  padding: var(--sp-4);
  border: var(--rule);
  background: var(--paper-raised);
  color: var(--ink);
  text-decoration: none;
  transition: border-color var(--dur-1) var(--ease-out), background var(--dur-1) var(--ease-out);
}

.first-card:hover {
  border-color: var(--vermilion);
  color: var(--ink);
}

.first-date {
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-width: 84px;
  padding-right: var(--sp-3);
  border-right: var(--rule-dot);
}

.first-date-day {
  font-family: var(--font-display);
  font-size: 2.6rem;
  font-weight: 800;
  line-height: 1;
  color: var(--vermilion);
}

.first-date-rest {
  font-family: var(--font-mono);
  font-size: 0.66rem;
  letter-spacing: 0.1em;
  color: var(--ink-muted);
  margin-top: var(--sp-2);
  white-space: nowrap;
}

.first-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: var(--sp-3);
}

.first-text {
  font-family: var(--font-serif-cn);
  font-size: 1.05rem;
  line-height: 1.8;
  color: var(--ink);
  margin: 0;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.first-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--sp-2);
}

.first-stats {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sp-2);
}

.first-stat {
  font-family: var(--font-mono);
  font-size: 0.64rem;
  letter-spacing: 0.06em;
  color: var(--ink-muted);
  border: var(--line-1);
  padding: 1px 8px;
}

.first-stat.muted {
  border-style: dotted;
}

.first-cta {
  font-family: var(--font-mono);
  font-size: 0.64rem;
  letter-spacing: 0.06em;
  color: var(--vermilion);
  white-space: nowrap;
  transition: transform var(--dur-1) var(--ease-out);
}

.first-card:hover .first-cta {
  transform: translateX(3px);
}

/* ============ 卷目入口 ============ */
.module-groups {
  display: flex;
  flex-direction: column;
  gap: var(--sp-4);
}

.module-group-head {
  display: flex;
  align-items: baseline;
  gap: var(--sp-2);
  margin-bottom: var(--sp-2);
}

.module-group-title {
  font-family: var(--font-serif-cn);
  font-size: 0.95rem;
  font-weight: 600;
  color: var(--ink);
  letter-spacing: 0.04em;
}

.module-group-kicker {
  font-family: var(--font-mono);
  font-size: 0.56rem;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: var(--ink-muted);
}

.module-group-rule {
  flex: 1;
  border-top: var(--rule-dot);
}

.entry-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(176px, 1fr));
  gap: var(--sp-1);
}

.entry-cell {
  display: flex;
  flex-direction: column;
  padding: var(--sp-3);
  background: var(--paper);
  border: var(--line-1);
  color: var(--ink);
  text-decoration: none;
  border-bottom: var(--line-1);
  transition: background var(--dur-1) var(--ease-out), border-color var(--dur-1) var(--ease-out);
}

.entry-cell:hover {
  background: var(--paper-raised);
  border-color: var(--ink-muted);
  color: var(--ink);
}

.entry-cell-top {
  display: flex;
  align-items: center;
  gap: var(--sp-1);
  margin-bottom: var(--sp-2);
}

.entry-glyph {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  flex: none;
  border: var(--line-1);
  background: var(--paper-raised);
  font-family: var(--font-serif-cn);
  font-size: 0.78rem;
  color: var(--ink);
}

.entry-label {
  font-family: var(--font-serif-cn);
  font-size: 0.9rem;
  color: var(--ink);
}

.entry-cell:hover .entry-label {
  color: var(--vermilion);
}

.entry-num {
  font-family: var(--font-display);
  font-size: 1.7rem;
  font-weight: 800;
  line-height: 1;
  color: var(--ink);
}

.entry-num :deep(em) {
  color: var(--vermilion);
  font-style: normal;
}

.entry-desc {
  margin-top: var(--sp-1);
  font-family: var(--font-mono);
  font-size: 0.58rem;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--ink-muted);
}

.entry-cell-empty {
  border-style: dotted;
  border-color: var(--line);
  color: var(--ink-muted);
}

.entry-cell-empty .entry-num,
.entry-cell-empty .entry-label {
  color: var(--ink-muted);
}

.entry-cell-empty:hover {
  border-style: solid;
  border-color: var(--ink-muted);
}

/* ============ 页脚 ============ */
.colophon {
  margin-top: var(--sp-4);
  padding-top: var(--sp-3);
  border-top: var(--rule-double);
  text-align: center;
  font-family: var(--font-mono);
  font-size: 0.68rem;
  letter-spacing: 0.2em;
  text-transform: uppercase;
  color: var(--ink-muted);
}

.colophon :deep(em) {
  color: var(--vermilion);
  font-style: italic;
  letter-spacing: 0.05em;
}

/* ============ 响应式 ============ */
@media (max-width: 900px) {
  .hero-main {
    align-items: flex-start;
  }
  .hero-span {
    margin-left: 0;
    text-align: left;
  }
}

@media (max-width: 720px) {
  .hero-top {
    padding: var(--sp-2) var(--sp-3);
    flex-wrap: wrap;
  }
  .hero-main {
    padding: var(--sp-3);
  }
  .user-avatar {
    width: 64px;
    height: 64px;
  }
  .hero-stats {
    grid-template-columns: repeat(2, 1fr);
  }
  .hero-stat {
    padding: var(--sp-2) var(--sp-3);
  }
  .report-entry {
    grid-template-columns: auto minmax(0, 1fr);
    padding: var(--sp-3);
  }
  .report-entry-action {
    grid-column: 2;
  }
  .first-card {
    flex-direction: column;
    gap: var(--sp-3);
    padding: var(--sp-3);
  }
  .first-date {
    flex-direction: row;
    align-items: baseline;
    gap: var(--sp-2);
    min-width: 0;
    padding-right: 0;
    padding-bottom: var(--sp-2);
    border-right: none;
    border-bottom: var(--rule-dot);
  }
  .first-date-day {
    font-size: 1.8rem;
  }
  .first-date-rest {
    margin-top: 0;
  }
  .entry-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .entry-cell {
    padding: var(--sp-2);
  }
  .entry-num {
    font-size: 1.4rem;
  }
}
</style>
