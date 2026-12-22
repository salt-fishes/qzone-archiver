<template>
  <!-- 窄屏图标栏（≤1100px 常驻左侧，点击展开抽屉卷目） -->
  <div class="side-rail">
    <button
      type="button"
      class="rail-toggle"
      :class="{ open: drawerOpen }"
      aria-label="打开卷目"
      @click="drawerOpen = !drawerOpen"
    >☰</button>
    <RouterLink
      v-for="item in tocItems"
      :key="`rail-${item.path}`"
      :to="item.path"
      class="rail-item"
      active-class="active"
      :title="`${item.label} · ${formatCount(item.count)} 条`"
      :aria-label="`${item.label}，${formatCount(item.count)} 条`"
    >
      <span class="rail-glyph" aria-hidden="true">{{ item.glyph }}</span>
      <span class="rail-count" aria-hidden="true">{{ formatCount(item.count) }}</span>
    </RouterLink>
  </div>

  <!-- 抽屉遮罩（仅窄屏） -->
  <div v-if="drawerOpen" class="side-backdrop" @click="drawerOpen = false"></div>

  <!-- 卷目（§4.1）：类型 + mono 计数；当前卷 = 朱砂竖线 + 加重；年报以点线分隔 -->
  <aside id="archive-toc" class="toc" :class="{ 'drawer-open': drawerOpen }">
    <div class="toc-head">
      <h4>卷目</h4>
      <div class="toc-head-actions">
        <button
          ref="collapseBtnRef"
          type="button"
          class="toc-collapse"
          aria-label="收起卷目"
          title="收起卷目"
          aria-controls="archive-toc"
          :aria-expanded="!collapsed"
          @click="onToggleCollapsed"
        >«</button>
        <button type="button" class="toc-close" aria-label="关闭卷目" @click="drawerOpen = false">×</button>
      </div>
    </div>
    <ul class="toc-list">
      <li v-for="item in tocItems" :key="item.path">
        <RouterLink :to="item.path" class="toc-item" active-class="active">
          <span class="toc-glyph">{{ item.glyph }}</span>
          <span class="toc-label">{{ item.label }}</span>
          <span class="toc-count">{{ formatCount(item.count) }}</span>
        </RouterLink>
        <!-- 当前卷的子索引（年代 / 相册 / 分组），仅展开当前卷 -->
        <ul v-if="item.path === modulePath && subEntries.length" class="toc-sub">
          <li v-for="sub in subEntries" :key="sub.to">
            <RouterLink
              :to="sub.to"
              active-class=""
              exact-active-class=""
              :title="sub.label"
              :class="{ 'is-active': subActive(sub.to), 'is-loading': sub.loading }"
              :aria-current="subActive(sub.to) ? 'page' : undefined"
            >
              <span class="toc-sub-label">{{ sub.label }}</span>
              <span class="toc-sub-count">{{ sub.count }}</span>
            </RouterLink>
          </li>
        </ul>
      </li>
    </ul>

    <div class="toc-sep"></div>
    <ul class="toc-list">
      <li>
        <RouterLink to="/report" class="toc-item toc-report" active-class="active">
          <span class="toc-glyph">报</span>
          <span class="toc-label">年度报告</span>
          <span class="toc-count">ANN</span>
        </RouterLink>
      </li>
    </ul>
  </aside>

  <!-- 宽屏收起卷目后的页边书签：点击重新展开 -->
  <button
    v-if="collapsed"
    ref="reopenRef"
    type="button"
    class="toc-reopen"
    aria-label="展开卷目"
    title="展开卷目"
    aria-controls="archive-toc"
    :aria-expanded="false"
    @click="onToggleCollapsed"
  >
    <span class="toc-reopen-glyph" aria-hidden="true">☰</span>
    <span class="toc-reopen-label">卷目</span>
  </button>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useUserStore } from '@/stores/user'
import { useMessagesStore } from '@/stores/messages'
import { useVisitorsStore } from '@/stores/visitors'
import { useFavoritesStore } from '@/stores/favorites'
import { useBoardsStore } from '@/stores/boards'
import { useSharesStore } from '@/stores/shares'
import { useVideosStore } from '@/stores/videos'
import { useDiariesStore } from '@/stores/diaries'
import { useBlogsStore } from '@/stores/blogs'
import { useFriendsStore } from '@/stores/friends'
import { usePhotosStore } from '@/stores/photos'
import { ARCHIVE_MODULES, isSubEntryActive, moduleCount } from '@/config/modules'

const route = useRoute()
const userStore = useUserStore()
const messagesStore = useMessagesStore()
const visitorsStore = useVisitorsStore()
const favoritesStore = useFavoritesStore()
const boardsStore = useBoardsStore()
const sharesStore = useSharesStore()
const videosStore = useVideosStore()
const diariesStore = useDiariesStore()
const blogsStore = useBlogsStore()
const friendsStore = useFriendsStore()
const photosStore = usePhotosStore()

const stats = computed(() => userStore.stats)

const tocItems = computed(() => [
  { path: '/', label: '卷首', glyph: '首', count: userStore.totalRecords },
  ...ARCHIVE_MODULES.map(m => ({
    path: m.path,
    label: m.label,
    glyph: m.glyph,
    count: moduleCount(stats.value, m.path)
  }))
])

/** 子索引选中判定：按路径 + query 精确匹配（默认 router-link-active 会忽略 query） */
function subActive(to: string): boolean {
  return isSubEntryActive(route.path, route.query, to)
}

/** 当前模块路径（含子索引的卷） */
const modulePath = computed(() => {
  const p = route.path
  return tocItems.value.some(it => it.path === p && it.path !== '/') ? p : ''
})

interface SubEntry { to: string; label: string; count: number | string; loading?: boolean }

/** 当前卷的子索引：年代 / 相册 / 分组 */
const subEntries = computed<SubEntry[]>(() => {
  switch (route.path) {
    case '/messages': {
      const list: SubEntry[] = [{
        to: '/messages-deleted',
        label: '已删除',
        count: messagesStore.deletedLoading ? '…' : messagesStore.deletedTotal,
        loading: messagesStore.deletedLoading,
      }]
      return list.concat(yearSubs(messagesStore.yearGroups, '/messages'))
    }
    case '/visitors': return yearSubs(visitorsStore.yearGroups, '/visitors')
    case '/favorites': return yearSubs(favoritesStore.yearGroups, '/favorites')
    case '/boards': return yearSubs(boardsStore.yearGroups, '/boards')
    case '/shares': return yearSubs(sharesStore.yearGroups, '/shares')
    case '/videos': return yearSubs(videosStore.yearGroups, '/videos')
    case '/diaries': return yearSubs(diariesStore.yearGroups, '/diaries')
    case '/blogs': return yearSubs(blogsStore.yearGroups, '/blogs')
    case '/photos':
      return photosStore.index.map(album => ({
        to: `/photos?album=${album.albumId}`,
        label: album.name || '(未命名相册)',
        count: album.photoCount,
      }))
    case '/friends':
      // groupLists 是 [组名, 好友数组][] 二元组数组——
      // 不能用 Object.entries 展开（组名会变成数组下标 0/1/2，计数恒为 2）
      return friendsStore.groupLists.map(([groupName, items]) => ({
        to: `/friends?group=${encodeURIComponent(groupName)}`,
        label: groupName,
        count: items.length,
      }))
    default: return []
  }
})

function yearSubs(groups: [string, any[]][], base: string): SubEntry[] {
  return groups.map(([year, items]) => ({
    to: `${base}?year=${year}`,
    label: `${year} 年`,
    count: items.length,
  }))
}

/* ============ 宽屏收起 / 展开卷目 ============ */
const props = withDefaults(defineProps<{ collapsed?: boolean }>(), { collapsed: false })
const emit = defineEmits<{ toggle: [] }>()

const collapseBtnRef = ref<HTMLButtonElement | null>(null)
const reopenRef = ref<HTMLButtonElement | null>(null)

function onToggleCollapsed() {
  emit('toggle')
}

// 收起后焦点移到页边书签，展开后移回收起按钮（键盘用户不丢焦点）
watch(() => props.collapsed, async (v, old) => {
  if (v === old) return
  await nextTick()
  if (v) reopenRef.value?.focus()
  else collapseBtnRef.value?.focus()
})

/* ============ 窄屏抽屉 ============ */
const drawerOpen = ref(false)

function onDrawerKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') drawerOpen.value = false
}

watch(drawerOpen, (v) => {
  document.body.style.overflow = v ? 'hidden' : ''
  if (v) document.addEventListener('keydown', onDrawerKeydown)
  else document.removeEventListener('keydown', onDrawerKeydown)
})

// 路由变化（含 year/album 参数）后收起抽屉
watch(() => route.fullPath, () => {
  drawerOpen.value = false
})

onBeforeUnmount(() => {
  document.removeEventListener('keydown', onDrawerKeydown)
  document.body.style.overflow = ''
})

function formatCount(n: number) {
  if (!n) return '0'
  if (n >= 1000) return (n / 1000).toFixed(1) + 'k'
  return String(n)
}

onMounted(() => {
  messagesStore.init()
  visitorsStore.init()
  favoritesStore.init()
  boardsStore.init()
  sharesStore.init()
  videosStore.init()
  diariesStore.init()
  blogsStore.init()
  friendsStore.init()
  photosStore.init()
  // 预加载已删除说说计数（失败静默处理，文件可能不存在）
  messagesStore.loadDeleted()
})
</script>

<style scoped>
.toc {
  position: sticky;
  top: 76px;
  align-self: start;
  max-height: calc(100vh - 92px);
  overflow-y: auto;
  border-right: var(--line-1);
  padding: var(--sp-1) 0 var(--sp-2) var(--sp-1);
  scrollbar-width: thin;
  scrollbar-color: var(--line) transparent;
}

.toc::-webkit-scrollbar {
  width: 4px;
}

.toc::-webkit-scrollbar-track {
  background: transparent;
}

.toc::-webkit-scrollbar-thumb {
  background: var(--line);
  border: none;
  border-radius: 0;
}

.toc::-webkit-scrollbar-thumb:hover {
  background: var(--ink-muted);
}

.toc-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp-2);
  padding: 0 var(--sp-2);
}

.toc h4 {
  font-family: var(--font-mono);
  font-size: 0.65rem;
  letter-spacing: 0.3em;
  text-transform: uppercase;
  color: var(--ink-muted);
  margin-bottom: var(--sp-1);
}

.toc-head-actions {
  display: flex;
  align-items: center;
  gap: 4px;
}

.toc-close,
.toc-collapse {
  display: none;
  align-items: center;
  justify-content: center;
  font-family: var(--font-mono);
  line-height: 1;
  color: var(--ink-muted);
  background: transparent;
  border: var(--line-1);
  cursor: pointer;
  transition: color var(--dur-1) var(--ease-out), border-color var(--dur-1) var(--ease-out),
    background var(--dur-1) var(--ease-out);
}

.toc-close:hover,
.toc-collapse:hover {
  color: var(--vermilion);
  border-color: var(--vermilion);
  background: var(--paper-raised);
}

.toc-close {
  font-size: 1.05rem;
  padding: var(--sp-1) var(--sp-2);
}

.toc-collapse {
  width: 24px;
  height: 24px;
  padding: 0;
  font-size: 0.78rem;
}

.toc-reopen {
  display: none;
}

.toc-list {
  list-style: none;
}

.toc-item {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: var(--sp-1) 6px var(--sp-1) 12px;
  border-left: 2px solid transparent;
  text-decoration: none;
  border-bottom: none;
  transition: border-color var(--dur-1) var(--ease-out), background var(--dur-1) var(--ease-out);
}

.toc-glyph {
  flex: none;
  width: 22px;
  height: 22px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-family: var(--font-serif-cn);
  font-size: 0.8rem;
  color: var(--ink);
  border: var(--line-1);
  background: var(--paper-raised);
}

.toc-label {
  flex: 1 1 auto;
  min-width: 0;
  font-family: var(--font-serif-cn);
  font-size: 0.78rem;
  color: var(--ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.toc-count {
  flex: none;
  font-family: var(--font-mono);
  font-size: 0.56rem;
  color: var(--ink-muted);
  letter-spacing: 0.02em;
}

.toc-item:hover {
  border-left-color: var(--vermilion);
  background: rgba(181, 67, 42, 0.05);
}

.toc-item.active {
  border-left-color: var(--vermilion);
  font-weight: 600;
}

.toc-item.active .toc-glyph {
  background: var(--ink);
  color: var(--paper);
  border-color: var(--ink);
}

/* 当前卷子索引（年代/相册/分组） */
.toc-sub {
  list-style: none;
  margin: 0 0 var(--sp-1) calc(22px + 8px);
  border-left: var(--rule-dot);
  padding-left: 8px;
}

.toc-sub a {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 4px;
  padding: 3px 2px 3px 0;
  font-family: var(--font-serif-cn);
  font-size: 0.74rem;
  color: var(--ink-muted);
  text-decoration: none;
  border-bottom: none;
  transition: color var(--dur-1) var(--ease-out);
}

.toc-sub a:hover { color: var(--vermilion); }
.toc-sub a.is-active { color: var(--ink); font-weight: 600; }
.toc-sub a.is-loading { opacity: 0.6; }

.toc-sub-label {
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.toc-sub-count {
  flex: none;
  font-family: var(--font-mono);
  font-size: 0.58rem;
  color: var(--ink-muted);
}

/* 年报：点线与其余卷目分隔 */
.toc-sep {
  border-top: var(--rule-dot);
  margin: var(--sp-1) var(--sp-2);
}

.toc-report .toc-glyph {
  color: var(--vermilion);
  border-color: var(--vermilion);
}

.toc-report.active .toc-glyph {
  background: var(--vermilion);
  color: var(--paper);
}

/* ============ 宽屏：可收起卷目 + 页边书签 ============ */
@media (min-width: 1101px) {
  .toc-collapse {
    display: inline-flex;
  }

  :global(.frame.sidebar-collapsed .toc) {
    display: none;
  }

  /* 顶栏自动收起时，卷目与书签一同上移，吃满纵向视口 */
  :global(.frame.header-collapsed .toc) {
    top: var(--sp-2);
    max-height: calc(100vh - var(--sp-2) * 2);
  }

  .toc-reopen {
    position: fixed;
    top: 84px;
    left: 0;
    z-index: 45;
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    padding: 10px 6px 12px;
    border: 1px solid var(--ink);
    border-left: none;
    border-radius: 0 var(--radius) var(--radius) 0;
    background: var(--paper-raised);
    color: var(--ink);
    cursor: pointer;
    transition: color var(--dur-1) var(--ease-out), border-color var(--dur-1) var(--ease-out),
      transform var(--dur-1) var(--ease-out);
  }

  :global(.frame.header-collapsed .toc-reopen) {
    top: var(--sp-2);
  }

  .toc-reopen:hover {
    color: var(--vermilion);
    border-color: var(--vermilion);
    transform: translateX(2px);
  }

  .toc-reopen-glyph {
    font-family: var(--font-mono);
    font-size: 0.85rem;
    line-height: 1;
  }

  .toc-reopen-label {
    writing-mode: vertical-rl;
    font-family: var(--font-serif-cn);
    font-size: 0.72rem;
    letter-spacing: 0.18em;
  }
}

/* ============ ≥1440px：卷目 160px 宽整形态 ============ */
@media (min-width: 1440px) {
  .toc-item {
    gap: 6px;
    padding: var(--sp-1) var(--sp-1) var(--sp-1) var(--sp-2);
  }
  .toc-glyph {
    width: 24px;
    height: 24px;
    font-size: 0.85rem;
  }
  .toc-label { font-size: 0.82rem; }
  .toc-count { font-size: 0.6rem; }
  .toc-sub {
    margin-left: calc(24px + var(--sp-2));
    padding-left: var(--sp-2);
  }
  .toc-sub a { font-size: 0.78rem; }
  .toc-sub-count { font-size: 0.6rem; }
}

/* ============ 窄屏（≤1100px）：卷目收纳为抽屉 + 窄图标栏 ============ */
@media (max-width: 1100px) {
  .toc {
    position: fixed;
    top: 0;
    left: 0;
    bottom: 0;
    width: 240px;
    max-width: 82vw;
    margin: 0;
    padding: var(--sp-3);
    background: var(--paper);
    border-right: var(--rule-double);
    box-shadow: 4px 0 24px rgba(33, 29, 23, 0.25);
    transform: translateX(-100%);
    transition: transform var(--dur-2) var(--ease-out);
    z-index: 100;
    max-height: none;
    overflow-y: auto;
  }

  .toc.drawer-open { transform: translateX(0); }

  .toc-head h4 { margin-bottom: var(--sp-2); }
  .toc-item {
    gap: 8px;
    padding: var(--sp-1) var(--sp-1) var(--sp-1) var(--sp-2);
  }
  .toc-label { font-size: 0.86rem; }
  .toc-count { font-size: 0.62rem; }
  .toc-sub { margin-left: calc(24px + var(--sp-2)); padding-left: var(--sp-2); }
  .toc-sub a { font-size: 0.8rem; }

  .toc-close {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 44px;
    min-height: 44px;
    padding: 0 var(--sp-2);
  }

  .side-rail {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    position: sticky;
    top: 72px;
    align-self: start;
    max-height: calc(100vh - 96px);
    overflow-y: auto;
  }

  .rail-toggle {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: var(--sp-2) 0;
    font-size: 1rem;
    line-height: 1;
    color: var(--ink);
    background: transparent;
    border: none;
    border-bottom: var(--rule-dot);
    cursor: pointer;
  }

  .rail-toggle.open { color: var(--vermilion); }

  .rail-item {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1px;
    padding: var(--sp-1) 0;
    font-family: var(--font-serif-cn);
    font-size: 0.9rem;
    color: var(--ink);
    text-decoration: none;
    border-left: 2px solid transparent;
    transition: all var(--dur-1);
  }

  .rail-item:hover { color: var(--vermilion); }

  .rail-item.active {
    color: var(--vermilion);
    border-left-color: var(--vermilion);
  }

  .rail-count {
    font-family: var(--font-mono);
    font-size: 0.5rem;
    color: var(--ink-muted);
    transform: scale(0.9);
  }

  :global(.frame.header-collapsed .side-rail) {
    top: var(--sp-2);
    max-height: calc(100vh - var(--sp-2) * 2);
  }

  .side-backdrop {
    position: fixed;
    inset: 0;
    background: rgba(33, 29, 23, 0.45);
    z-index: 99;
  }
}

@media (min-width: 1101px) {
  .side-rail { display: none; }
  .side-backdrop { display: none; }
}
</style>
