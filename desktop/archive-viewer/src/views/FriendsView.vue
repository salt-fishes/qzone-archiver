<template>
  <section class="friends-view">
    <PageIntro :num="sectionLabel('/friends')" title="好友 · 档案" :meta="headMeta">
      <!-- 分组快速跳转（仅按分组排序时显示，置顶为分组索引条） -->
      <div
        v-if="!query && sortMode === 'group' && friendsStore.groupLists.length > 1"
        class="chip-row"
      >
        <span class="chip-label">分组</span>
        <button
          v-for="[groupName, items] in friendsStore.groupLists"
          :key="groupName"
          class="chip"
          type="button"
          @click="jumpToGroup(groupName)"
        >
          {{ groupName }}<span class="chip-num">{{ items.length }}</span>
        </button>
      </div>

      <template v-if="!friendsStore.loading && !friendsStore.error && friendsStore.total > 0">
        <!-- 搜索结果元信息 -->
        <div class="search-meta">
          <span class="meta">{{ searchMeta }}</span>
          <button v-if="query" class="clear-btn" type="button" @click="query = ''">清除搜索</button>
          <SortToggle
            :model-value="sortMode"
            :options="friendSortOptions"
            label="排序"
            aria-label="好友排序方式"
            @update:model-value="onSortChange"
          />
        </div>
      </template>
    </PageIntro>

    <!-- 加载状态 -->
    <div v-if="friendsStore.loading" class="app-loading">正在加载好友索引…</div>

    <!-- 错误状态 -->
    <StatePanel
      v-else-if="friendsStore.error"
      kind="error"
      :title="friendsStore.error"
      description="提示：好友数据尚未导出。请先在扩展中选择「好友 → SPA」备份类型并完成导出。"
    />

    <!-- 空状态 -->
    <StatePanel
      v-else-if="friendsStore.total === 0"
      kind="empty"
      title="暂无好友数据"
      description="这份档案里还没有好友记录。"
    />

    <!-- 主视图：搜索结果 + 虚拟滚动列表 -->
    <template v-else>
      <!-- 无结果 -->
      <StatePanel
        v-if="results.length === 0"
        kind="empty"
        :title="`未找到匹配「${query}」的好友`"
        description="试试其他关键字，或清除搜索查看全部。"
      >
        <template #actions>
          <button class="btn btn-ghost btn-sm" type="button" @click="query = ''">清除搜索</button>
        </template>
      </StatePanel>

      <!-- 虚拟滚动列表 -->
      <VirtualList
        v-else
        ref="listRef"
        :items="results"
        :key-of="(it: FriendIndex) => String(it.uin)"
        :segment-of="groupSegment"
        :grid-available="results.length <= 800"
        list-class="friend-list"
      >
        <template #default="{ item }">
          <FriendCard
            :index="item"
            :clickable="true"
            @open="handleOpen"
          />
        </template>
      </VirtualList>
    </template>

    <!-- 详情模态 -->
    <FriendDetailModal
      v-model="detailVisible"
      :friend="detailFriend"
      :index="detailIndex"
      :loading="detailLoading"
    />
  </section>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted, nextTick } from 'vue'
import { useRoute } from 'vue-router'
import { useFriendsStore } from '@/stores/friends'
import { useRouteQuerySearch } from '@/composables/useRouteQuerySearch'
import { sortByTime } from '@/composables/useSortOrder'
import { sectionLabel } from '@/config/modules'
import VirtualList from '@/components/common/VirtualList.vue'
import PageIntro from '@/components/common/PageIntro.vue'
import SortToggle from '@/components/common/SortToggle.vue'
import type { SortOption } from '@/components/common/SortToggle.vue'
import StatePanel from '@/components/common/StatePanel.vue'
import FriendCard from '@/components/friend/FriendCard.vue'
import FriendDetailModal from '@/components/friend/FriendDetailModal.vue'
import type { Friend, FriendIndex } from '@/types'

const route = useRoute()
const friendsStore = useFriendsStore()

// 客户端搜索：好友数据量通常适中，用普通 includes 过滤即可
const query = useRouteQuerySearch()

/* ===== 好友排序：默认按分组（保留分段头），可切亲密度 / 最近添加 ===== */
type FriendSort = 'group' | 'intimacy' | 'time'
const FRIEND_SORT_KEY = 'archive-friends-sort'

function readFriendSort(): FriendSort {
  try {
    const v = localStorage.getItem(FRIEND_SORT_KEY)
    return v === 'intimacy' || v === 'time' ? v : 'group'
  } catch {
    return 'group'
  }
}

const sortMode = ref<FriendSort>(readFriendSort())
const friendSortOptions: SortOption[] = [
  { value: 'group', label: '分组', title: '按好友分组排列' },
  { value: 'intimacy', label: '亲密度', title: '按亲密度从高到低' },
  { value: 'time', label: '最近添加', title: '按添加时间从新到旧' },
]
const friendSortLabel = computed(() => {
  if (sortMode.value === 'intimacy') return '按亲密度'
  if (sortMode.value === 'time') return '按最近添加'
  return '按分组'
})

function onSortChange(v: string) {
  sortMode.value = v === 'intimacy' || v === 'time' ? v : 'group'
}

watch(sortMode, async () => {
  try { localStorage.setItem(FRIEND_SORT_KEY, sortMode.value) } catch { /* file:// 禁写忽略 */ }
  await nextTick()
  listRef.value?.scrollToTop()
})

const listRef = ref<InstanceType<typeof VirtualList> | null>(null)

// 分组分段（V1 阅读型骨架 §4.1）：仅分组排序时相邻同组好友归段，
// 分组名即卷记（含密度切换入口）；按亲密度 / 添加时间排序时不再分段
const groupSegment = (it: FriendIndex) =>
  sortMode.value === 'group' ? (it.groupName || '(未分组)') : null

// 详情模态状态
const detailVisible = ref(false)
const detailLoading = ref(false)
const detailFriend = ref<Friend | null>(null)
const detailIndex = ref<FriendIndex | null>(null)

const headMeta = computed(() => {
  if (friendsStore.loading) return 'Loading…'
  if (friendsStore.error) return 'Error'
  return `${friendsStore.total} entries`
})

const baseResults = computed<FriendIndex[]>(() => {
  const kw = query.value.trim()
  if (!kw) return friendsStore.index
  const lower = kw.toLowerCase()
  return friendsStore.index.filter(item => {
    const name = (item.name || '').toLowerCase()
    const remark = (item.remark || '').toLowerCase()
    const groupName = (item.groupName || '').toLowerCase()
    const uin = String(item.uin || '').toLowerCase()
    return (
      name.includes(lower) ||
      remark.includes(lower) ||
      groupName.includes(lower) ||
      uin.includes(lower)
    )
  })
})

const results = computed<FriendIndex[]>(() => {
  const list = baseResults.value
  if (sortMode.value === 'intimacy') {
    return [...list].sort((a, b) =>
      (b.intimacyScore || 0) - (a.intimacyScore || 0) ||
      Number(b.care) - Number(a.care) ||
      (b.time || '').localeCompare(a.time || '') ||
      String(a.uin).localeCompare(String(b.uin))
    )
  }
  if (sortMode.value === 'time') {
    return sortByTime(list, it => it.time, 'desc')
  }
  return list
})

const careCount = computed(() => friendsStore.index.filter(f => f.care).length)

const searchMeta = computed(() => {
  if (query.value) {
    return `查询「${query.value}」 · 命中 ${results.value.length} 条 · ${friendSortLabel.value}`
  }
  const groups = friendsStore.groupLists.length
  const care = careCount.value
  return `共 ${friendsStore.total} 位好友 · ${groups} 个分组${care ? ` · 特别关心 ${care}` : ''} · ${friendSortLabel.value}`
})

async function handleOpen(idx: FriendIndex) {
  detailLoading.value = true
  detailVisible.value = true
  detailFriend.value = null
  detailIndex.value = idx
  try {
    const found = await friendsStore.getFriendByUin(idx.uin)
    detailFriend.value = found || null
    if (!found) {
      console.warn('[FriendsView] 未在全量分组中找到好友', idx)
    }
  } catch (e) {
    console.error('[FriendsView] 加载好友详情失败', e)
  } finally {
    detailLoading.value = false
  }
}

async function jumpToGroup(groupName: string) {
  if (sortMode.value !== 'group') {
    sortMode.value = 'group'
    // 等排序 watcher 的 scrollToTop 完成后再定位到目标分组
    await nextTick()
    await nextTick()
  }
  const pos = results.value.findIndex(item => (item.groupName || '(未分组)') === groupName)
  if (pos >= 0) {
    listRef.value?.scrollToItem(pos)
  }
}

// 侧边栏分组快速跳转：监听 route.query.group
watch(() => route.query.group, async (groupName) => {
  const g = groupName ? String(groupName) : ''
  if (!g) return
  if (friendsStore.index.length === 0) {
    if (!friendsStore.loading) friendsStore.init()
    while (friendsStore.loading) {
      await new Promise(r => setTimeout(r, 50))
    }
    if (friendsStore.index.length === 0) return
  }
  await nextTick()
  jumpToGroup(g)
}, { immediate: true })

onMounted(() => {
  if (friendsStore.index.length === 0 && !friendsStore.loading) {
    friendsStore.init()
  }
})
</script>

