<template>
  <section class="visitors-view">
    <PageIntro :num="sectionLabel('/visitors')" title="访客 · 档案" :meta="headMeta">
      <template v-if="!visitorsStore.loading && !visitorsStore.error && visitorsStore.total > 0">
        <!-- 搜索结果元信息 -->
        <div class="search-meta">
          <span class="meta">{{ searchMeta }}</span>
          <button v-if="query" class="clear-btn" type="button" @click="query = ''">清除搜索</button>
          <SortToggle :model-value="sortOrder" @update:model-value="setSortOrder" />
        </div>
      </template>
    </PageIntro>

    <!-- 加载状态 -->
    <div v-if="visitorsStore.loading" class="app-loading">正在加载访客索引…</div>

    <!-- 错误状态 -->
    <StatePanel
      v-else-if="visitorsStore.error"
      kind="error"
      :title="visitorsStore.error"
      description="提示：访客数据尚未导出。请先在扩展中选择「访客 → SPA」备份类型并完成导出。"
    />

    <!-- 空状态 -->
    <StatePanel
      v-else-if="visitorsStore.total === 0"
      kind="empty"
      title="暂无访客数据"
      description="这份档案里还没有访客记录。"
    />

    <!-- 主视图：搜索结果 + 虚拟滚动列表 -->
    <template v-else>
      <!-- 无结果 -->
      <StatePanel
        v-if="results.length === 0"
        kind="empty"
        :title="`未找到匹配「${query}」的访客`"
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
        :key-of="(it: VisitorIndex) => it.id"
        :segment-of="segmentOf"
        list-class="visitor-list"
      >
        <template #default="{ item }">
          <VisitorCard
            :index="item"
            :clickable="true"
            @open="handleOpen"
          />
        </template>
      </VirtualList>
    </template>

    <!-- 详情模态 -->
    <VisitorDetailModal
      v-model="detailVisible"
      :visitor="detailVisitor"
      :index="detailIndex"
      :loading="detailLoading"
    />
  </section>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted, nextTick } from 'vue'
import { useRoute } from 'vue-router'
import { useVisitorsStore } from '@/stores/visitors'
import { useRouteQuerySearch } from '@/composables/useRouteQuerySearch'
import SortToggle from '@/components/common/SortToggle.vue'
import { useSortOrder, sortByTime } from '@/composables/useSortOrder'
import { sectionLabel } from '@/config/modules'
import VirtualList from '@/components/common/VirtualList.vue'
import PageIntro from '@/components/common/PageIntro.vue'
import StatePanel from '@/components/common/StatePanel.vue'
import VisitorCard from '@/components/visitor/VisitorCard.vue'
import VisitorDetailModal from '@/components/visitor/VisitorDetailModal.vue'
import { formatTime, stripFormatting, yearKey } from '@/utils/formatContent'
import { personName, personUin } from '@/utils/people'
import type { Visitor, VisitorIndex } from '@/types'

const route = useRoute()
const visitorsStore = useVisitorsStore()

// 客户端搜索：访客数据量通常较小（几百到几千条），用普通 includes 过滤即可
const query = useRouteQuerySearch()
const { sortOrder, set: setSortOrder, sortLabel } = useSortOrder()

// 年代分段（V1 阅读型骨架 §4.1）：相邻同年条目归段，段首注入 sticky 分段头
const segmentOf = (it: VisitorIndex) => yearKey(it.visitedAt)

const listRef = ref<InstanceType<typeof VirtualList> | null>(null)

// 详情模态状态
const detailVisible = ref(false)
const detailLoading = ref(false)
const detailVisitor = ref<Visitor | null>(null)
const detailIndex = ref<VisitorIndex | null>(null)

const headMeta = computed(() => {
  if (visitorsStore.loading) return 'Loading…'
  if (visitorsStore.error) return 'Error'
  return `${visitorsStore.total} entries`
})

const baseResults = computed<VisitorIndex[]>(() => {
  const kw = query.value.trim()
  if (!kw) return visitorsStore.index
  const lower = kw.toLowerCase()
  return visitorsStore.index.filter(item => {
    const name = stripFormatting(personName(item.visitor, '')).toLowerCase()
    return (
      name.includes(lower) ||
      String(personUin(item.visitor) || '').includes(lower) ||
      formatTime(item.visitedAt).toLowerCase().includes(lower)
    )
  })
})

const results = computed(() => sortByTime(baseResults.value, it => it.visitedAt, sortOrder.value))

const uniqueVisitors = computed(() => new Set(visitorsStore.index.map(v => personUin(v.visitor) || v.id)).size)

const searchMeta = computed(() => {
  if (query.value) {
    return `查询「${query.value}」 · 命中 ${results.value.length} 条 · ${sortLabel.value}`
  }
  return `共 ${visitorsStore.total.toLocaleString()} 条访问 · ${uniqueVisitors.value.toLocaleString()} 位访客 · ${sortLabel.value}`
})

async function handleOpen(idx: VisitorIndex) {
  detailLoading.value = true
  detailVisible.value = true
  detailVisitor.value = null
  detailIndex.value = idx
  try {
    const found = await visitorsStore.getVisitorByIndex(idx)
    detailVisitor.value = found || null
    if (!found) {
      console.warn('[VisitorsView] 未在年份分片中找到访客', idx)
    }
  } catch (e) {
    console.error('[VisitorsView] 加载访客详情失败', e)
  } finally {
    detailLoading.value = false
  }
}

function jumpToYear(year: string) {
  const pos = results.value.findIndex(item => yearKey(item.visitedAt) === year)
  if (pos >= 0) {
    listRef.value?.scrollToItem(pos)
  }
}

// 侧边栏年份快速跳转：监听 route.query.year
watch(() => route.query.year, async (year) => {
  const y = year ? String(year) : ''
  if (!y) return
  if (visitorsStore.index.length === 0) {
    if (!visitorsStore.loading) visitorsStore.init()
    while (visitorsStore.loading) {
      await new Promise(r => setTimeout(r, 50))
    }
    if (visitorsStore.index.length === 0) return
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
  if (visitorsStore.index.length === 0 && !visitorsStore.loading) {
    visitorsStore.init()
  }
})
</script>
