<template>
  <section class="boards-view">
    <PageIntro :num="sectionLabel('/boards')" title="留言 · 档案" :meta="headMeta">
      <!-- 主人寄语 -->
      <blockquote v-if="authorMessage" class="author-message">
        <span class="quote-author">主人寄语</span>
        <div class="quote-text" v-html="resolvedAuthorMessage"></div>
      </blockquote>
      <template v-if="!boardsStore.loading && !boardsStore.error && boardsStore.total > 0">
        <!-- 搜索结果元信息 -->
        <div class="search-meta">
          <span class="meta">{{ searchMeta }}</span>
          <button v-if="query" class="clear-btn" type="button" @click="query = ''">清除搜索</button>
          <SortToggle :model-value="sortOrder" @update:model-value="setSortOrder" />
        </div>
      </template>
    </PageIntro>

    <!-- 加载状态 -->
    <div v-if="boardsStore.loading" class="app-loading">正在加载留言索引…</div>

    <!-- 错误状态 -->
    <StatePanel
      v-else-if="boardsStore.error"
      kind="error"
      :title="boardsStore.error"
      description="提示：留言数据尚未导出。请先在扩展中选择「留言 → SPA」备份类型并完成导出。"
    />

    <!-- 空状态 -->
    <StatePanel
      v-else-if="boardsStore.total === 0"
      kind="empty"
      title="暂无留言数据"
      description="这份档案里还没有留言。"
    />

    <!-- 主视图：搜索结果 + 虚拟滚动列表 -->
    <template v-else>
      <!-- 无结果 -->
      <StatePanel
        v-if="results.length === 0"
        kind="empty"
        :title="`未找到匹配「${query}」的留言`"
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
        :key-of="(it: BoardIndex) => `${it.uin}_${it.pubtime}`"
        :segment-of="segmentOf"
        :grid-available="results.length <= 800"
        list-class="board-list"
      >
        <template #default="{ item }">
          <BoardCard
            :index="item"
            :clickable="true"
            @open="handleOpen"
          />
        </template>
      </VirtualList>
    </template>

    <!-- 详情模态 -->
    <BoardDetailModal
      v-model="detailVisible"
      :board="detailBoard"
      :index="detailIndex"
      :loading="detailLoading"
    />
  </section>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted, nextTick } from 'vue'
import { useRoute } from 'vue-router'
import { useBoardsStore } from '@/stores/boards'
import { useRouteQuerySearch } from '@/composables/useRouteQuerySearch'
import SortToggle from '@/components/common/SortToggle.vue'
import { useSortOrder, sortByTime } from '@/composables/useSortOrder'
import { sectionLabel } from '@/config/modules'
import VirtualList from '@/components/common/VirtualList.vue'
import PageIntro from '@/components/common/PageIntro.vue'
import StatePanel from '@/components/common/StatePanel.vue'
import BoardCard from '@/components/board/BoardCard.vue'
import BoardDetailModal from '@/components/board/BoardDetailModal.vue'
import { stripFormatting, resolveModulePath } from '@/utils/formatContent'
import type { Board, BoardIndex } from '@/types'

const route = useRoute()
const boardsStore = useBoardsStore()

// 客户端搜索：留言数据量通常较小，用普通 includes 过滤即可
const query = useRouteQuerySearch()
const { sortOrder, set: setSortOrder, sortLabel } = useSortOrder()

// 年代分段（V1 阅读型骨架 §4.1）：相邻同年条目归段，段首注入 sticky 分段头
const segmentOf = (it: BoardIndex) => (it.time || '').slice(0, 4) || null

const listRef = ref<InstanceType<typeof VirtualList> | null>(null)

// 详情模态状态
const detailVisible = ref(false)
const detailLoading = ref(false)
const detailBoard = ref<Board | null>(null)
const detailIndex = ref<BoardIndex | null>(null)

const headMeta = computed(() => {
  if (boardsStore.loading) return 'Loading…'
  if (boardsStore.error) return 'Error'
  return `${boardsStore.total} entries`
})

// 主人寄语：扩展端可能含 HTML（如换行符），渲染时保留
const authorMessage = computed(() => boardsStore.author?.message || '')
const resolvedAuthorMessage = computed(() => {
  const msg = authorMessage.value
  if (!msg) return ''
  // 主人寄语中可能含表情图片相对路径 'images/xxx'，需重写为 SPA 可访问路径
  return msg.replace(
    /(<img\b[^>]*\bsrc=["'])(images\/[^"']+)(["'])/gi,
    (_m, prefix: string, src: string, quote: string) =>
      prefix + resolveModulePath(src, 'Boards') + quote
  )
})

const baseResults = computed<BoardIndex[]>(() => {
  const kw = query.value.trim()
  if (!kw) return boardsStore.index
  const lower = kw.toLowerCase()
  return boardsStore.index.filter(item => {
    const name = stripFormatting(item.nickname || '').toLowerCase()
    const abstract = stripFormatting(item.abstract || '').toLowerCase()
    return (
      name.includes(lower) ||
      abstract.includes(lower) ||
      String(item.uin).includes(lower) ||
      (item.time || '').toLowerCase().includes(lower)
    )
  })
})

const results = computed(() => sortByTime(baseResults.value, it => it.time, sortOrder.value))

const searchMeta = computed(() => {
  if (query.value) {
    return `查询「${query.value}」 · 命中 ${results.value.length} 条 · ${sortLabel.value}`
  }
  return `共 ${boardsStore.total} 条 · ${sortLabel.value}`
})

async function handleOpen(idx: BoardIndex) {
  detailLoading.value = true
  detailVisible.value = true
  detailBoard.value = null
  detailIndex.value = idx
  try {
    const found = await boardsStore.getBoardByIndex(idx)
    detailBoard.value = found || null
    if (!found) {
      console.warn('[BoardsView] 未在年份分片中找到留言', idx)
    }
  } catch (e) {
    console.error('[BoardsView] 加载留言详情失败', e)
  } finally {
    detailLoading.value = false
  }
}

function jumpToYear(year: string) {
  const pos = results.value.findIndex(item => (item.time || '').startsWith(year))
  if (pos >= 0) {
    listRef.value?.scrollToItem(pos)
  }
}

// 侧边栏年份快速跳转：监听 route.query.year
watch(() => route.query.year, async (year) => {
  const y = year ? String(year) : ''
  if (!y) return
  if (boardsStore.index.length === 0) {
    if (!boardsStore.loading) boardsStore.init()
    while (boardsStore.loading) {
      await new Promise(r => setTimeout(r, 50))
    }
    if (boardsStore.index.length === 0) return
  }
  await nextTick()
  jumpToYear(y)
}, { immediate: true })

// 切换排序后回到列表顶部（同时让页面导语恢复）
watch(sortOrder, async () => {
  await nextTick()
  listRef.value?.scrollToTop()
})

onMounted(() => {
  if (boardsStore.index.length === 0 && !boardsStore.loading) {
    boardsStore.init()
  }
})
</script>

<style scoped>
.author-message {
  border-left: 2px solid var(--vermilion);
  padding: var(--sp-3) var(--sp-4);
  background: var(--paper-raised);
  margin: var(--sp-4) 0 0;
}

.quote-author {
  display: block;
  font-family: var(--font-mono);
  font-size: 0.7rem;
  color: var(--vermilion);
  text-transform: uppercase;
  letter-spacing: 0.1em;
  margin-bottom: var(--sp-2);
}

.quote-text {
  font-family: var(--font-serif-cn);
  font-size: 0.95rem;
  color: var(--ink);
  white-space: pre-wrap;
  word-break: break-word;
}

.quote-text :deep(img) {
  max-width: 100%;
  height: auto;
}






</style>
