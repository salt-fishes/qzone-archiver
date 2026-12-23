<template>
  <section class="messages-view">
    <PageIntro :num="sectionLabel('/messages')" title="说说 · 档案" :meta="headMeta">
      <template v-if="!messagesStore.loading && !messagesStore.error && messagesStore.total > 0">
        <!-- 搜索结果元信息 -->
        <div class="search-meta">
          <span class="meta">{{ searchMeta }}</span>
          <button v-if="query" class="clear-btn" type="button" @click="query = ''">清除搜索</button>
          <SortToggle :model-value="sortOrder" @update:model-value="setSortOrder" />
        </div>
      </template>
    </PageIntro>

    <!-- 加载状态 -->
    <div v-if="messagesStore.loading" class="app-loading">正在加载说说索引…</div>

    <!-- 错误状态 -->
    <StatePanel
      v-else-if="messagesStore.error"
      kind="error"
      :title="messagesStore.error"
      description="提示：说说数据尚未导出。请先在扩展中选择「说说 → SPA」备份类型并完成导出。"
    />

    <!-- 空状态 -->
    <StatePanel
      v-else-if="messagesStore.total === 0"
      kind="empty"
      title="暂无说说数据"
      description="这份档案里还没有说说记录。"
    />

    <!-- 主视图：搜索结果 + 虚拟滚动列表 -->
    <template v-else>
      <!-- 无结果 -->
      <StatePanel
        v-if="results.length === 0"
        kind="empty"
        :title="`未找到匹配「${query}」的说说`"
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
        :key-of="(it: MessageIndex) => it.tid"
        :segment-of="segmentOf"
        :grid-available="results.length <= 800"
        list-class="message-list"
      >
        <template #default="{ item }">
          <MessageCard
            :index="item"
            :clickable="true"
            @open="handleOpen"
          />
        </template>
      </VirtualList>
    </template>

    <!-- 详情模态 -->
    <MessageDetailModal
      v-model="detailVisible"
      :message="detailMessage"
      :loading="detailLoading"
    />
  </section>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted, nextTick } from 'vue'
import { useRoute } from 'vue-router'
import { storeToRefs } from 'pinia'
import { useMessagesStore } from '@/stores/messages'
import { useFlexSearch } from '@/composables/useFlexSearch'
import { useQuerySync } from '@/composables/useRouteQuerySearch'
import SortToggle from '@/components/common/SortToggle.vue'
import { useSortOrder, sortByTime } from '@/composables/useSortOrder'
import { sectionLabel } from '@/config/modules'
import VirtualList from '@/components/common/VirtualList.vue'
import PageIntro from '@/components/common/PageIntro.vue'
import StatePanel from '@/components/common/StatePanel.vue'
import MessageCard from '@/components/message/MessageCard.vue'
import MessageDetailModal from '@/components/message/MessageDetailModal.vue'
import type { Message, MessageIndex } from '@/types'

const route = useRoute()
const messagesStore = useMessagesStore()

// 用 storeToRefs 拿到响应式 ref（避免 setup 中自动解包导致 watch 失效）
const { index: indexRef } = storeToRefs(messagesStore)

// 全文搜索 hook —— 自动 watch source 重建索引
const { query, results: searchResults } = useFlexSearch(indexRef)
useQuerySync(query)
const { sortOrder, set: setSortOrder, sortLabel } = useSortOrder()

// 年代分段（V1 阅读型骨架 §4.1）：相邻同年条目归段，段首注入 sticky 分段头
const segmentOf = (it: MessageIndex) => (it.time || '').slice(0, 4) || null

// 按选择的排序方式重排（搜索 / 全量共用）
const results = computed(() => sortByTime(searchResults.value, it => it.time, sortOrder.value))

const listRef = ref<InstanceType<typeof VirtualList> | null>(null)

// 详情模态状态
const detailVisible = ref(false)
const detailLoading = ref(false)
const detailMessage = ref<Message | null>(null)

const headMeta = computed(() => {
  if (messagesStore.loading) return 'Loading…'
  if (messagesStore.error) return 'Error'
  return `${messagesStore.total} entries`
})

const searchMeta = computed(() => {
  if (query.value) {
    return `查询「${query.value}」 · 命中 ${results.value.length} 条 · ${sortLabel.value}`
  }
  return `共 ${messagesStore.total} 条 · ${sortLabel.value}`
})

async function handleOpen(idx: MessageIndex) {
  const year = (idx.time || '').substring(0, 4)
  if (!year) {
    console.warn('[MessagesView] 无法解析年份，tid=', idx.tid, 'time=', idx.time)
    return
  }
  detailLoading.value = true
  detailVisible.value = true
  detailMessage.value = null
  try {
    const items = await messagesStore.loadYear(year)
    const found = items.find(m => m.tid === idx.tid) || null
    detailMessage.value = found
    if (!found) {
      console.warn('[MessagesView] 未在年份分片中找到 tid=', idx.tid, 'year=', year)
    }
  } catch (e) {
    console.error('[MessagesView] 加载说说详情失败', e)
  } finally {
    detailLoading.value = false
  }
}

async function jumpToYear(year: string) {
  // 在索引中找到该年第一条的位置，调用虚拟滚动 API 跳转
  const pos = results.value.findIndex(item => (item.time || '').startsWith(year))
  if (pos < 0) return
  // 等待 listRef 就绪（首次渲染时 VirtualList 可能还没挂载）
  for (let i = 0; i < 20; i++) {
    if (listRef.value) break
    await new Promise(r => setTimeout(r, 50))
  }
  if (!listRef.value) return
  // 等待两帧让 DynamicScroller 完成内部高度测量，并避开 router scrollBehavior 的执行时机
  await new Promise(r => requestAnimationFrame(() => r(null as any)))
  await new Promise(r => requestAnimationFrame(() => r(null as any)))
  listRef.value.scrollToItem(pos)
}

// 侧边栏年份快速跳转：监听 route.query.year，等索引就绪后定位
watch(() => route.query.year, async (year) => {
  const y = year ? String(year) : ''
  if (!y) return
  // 1. 索引未就绪时，确保 init 已触发并等待完成（init 内部有 guard）
  if (messagesStore.index.length === 0) {
    if (!messagesStore.loading) messagesStore.init()
    while (messagesStore.loading) {
      await new Promise(r => setTimeout(r, 50))
    }
    if (messagesStore.index.length === 0) return // 加载失败
  }
  // 2. 等待 useFlexSearch 异步重建索引并填充 results（最多 1s）
  for (let i = 0; i < 20; i++) {
    if (results.value.length > 0) break
    await new Promise(r => setTimeout(r, 50))
  }
  // 3. 列表渲染后定位
  await nextTick()
  await jumpToYear(y)
}, { immediate: true })

// 年报跳转：监听 route.query.tid，定位列表并打开该条说说详情
watch(() => route.query.tid, async (tid) => {
  const t = tid ? String(tid) : ''
  if (!t) return
  // 1. 索引未就绪时等待就绪
  if (messagesStore.index.length === 0) {
    if (!messagesStore.loading) messagesStore.init()
    while (messagesStore.loading) {
      await new Promise(r => setTimeout(r, 50))
    }
    if (messagesStore.index.length === 0) return
  }
  // 2. 清空搜索，保证列表 = 全量索引
  if (query.value) query.value = ''
  // 3. 等待 useFlexSearch 重建 results
  for (let i = 0; i < 20; i++) {
    if (results.value.length > 0) break
    await new Promise(r => setTimeout(r, 50))
  }
  await nextTick()
  // 4. 定位到该条并打开详情
  const pos = results.value.findIndex(m => String(m.tid) === t)
  if (pos < 0) return
  for (let i = 0; i < 20; i++) {
    if (listRef.value) break
    await new Promise(r => setTimeout(r, 50))
  }
  if (listRef.value) {
    await new Promise(r => requestAnimationFrame(() => r(null as any)))
    await new Promise(r => requestAnimationFrame(() => r(null as any)))
    listRef.value.scrollToItem(pos)
  }
  handleOpen(results.value[pos])
}, { immediate: true })

// 切换排序后回到列表顶部（同时让页面导语恢复）
watch(sortOrder, async () => {
  await nextTick()
  listRef.value?.scrollToTop()
})

onMounted(() => {
  if (messagesStore.index.length === 0 && !messagesStore.loading) {
    messagesStore.init()
  }
})
</script>
