<template>
  <section class="diaries-view">
    <PageIntro :num="sectionLabel('/diaries')" title="日记 · 档案" :meta="headMeta">
      <template v-if="!diariesStore.loading && !diariesStore.error && diariesStore.total > 0">
        <!-- 搜索结果元信息 -->
        <div class="search-meta">
          <span class="meta">{{ searchMeta }}</span>
          <button v-if="query" class="clear-btn" type="button" @click="query = ''">清除搜索</button>
          <SortToggle :model-value="sortOrder" @update:model-value="setSortOrder" />
        </div>
      </template>
    </PageIntro>

    <!-- 加载状态 -->
    <div v-if="diariesStore.loading" class="app-loading">正在加载日记索引…</div>

    <!-- 错误状态 -->
    <StatePanel
      v-else-if="diariesStore.error"
      kind="error"
      :title="diariesStore.error"
      description="提示：日记数据尚未导出。请先在扩展中选择「日记 → SPA」备份类型并完成导出。"
    />

    <!-- 空状态 -->
    <StatePanel
      v-else-if="diariesStore.total === 0"
      kind="empty"
      title="暂无日记数据"
      description="这份档案里还没有日记。"
    />

    <!-- 主视图：搜索结果 + 虚拟滚动列表 -->
    <template v-else>
      <!-- 无结果 -->
      <StatePanel
        v-if="results.length === 0"
        kind="empty"
        :title="`未找到匹配「${query}」的日记`"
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
        :key-of="(it: DiaryIndex) => it.blogId"
        :segment-of="segmentOf"
        :grid-available="results.length <= 800"
        list-class="diary-list"
      >
        <template #default="{ item }">
          <DiaryCard
            :index="item"
            :clickable="true"
            @open="handleOpen"
          />
        </template>
      </VirtualList>
    </template>

    <!-- 详情模态 -->
    <DiaryDetailModal
      v-model="detailVisible"
      :diary="detailDiary"
      :index="detailIndex"
      :loading="detailLoading"
    />
  </section>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted, nextTick } from 'vue'
import { useRoute } from 'vue-router'
import { useDiariesStore } from '@/stores/diaries'
import { useRouteQuerySearch } from '@/composables/useRouteQuerySearch'
import SortToggle from '@/components/common/SortToggle.vue'
import { useSortOrder, sortByTime } from '@/composables/useSortOrder'
import { sectionLabel } from '@/config/modules'
import VirtualList from '@/components/common/VirtualList.vue'
import PageIntro from '@/components/common/PageIntro.vue'
import StatePanel from '@/components/common/StatePanel.vue'
import DiaryCard from '@/components/diary/DiaryCard.vue'
import DiaryDetailModal from '@/components/diary/DiaryDetailModal.vue'
import { stripFormatting } from '@/utils/formatContent'
import type { Diary, DiaryIndex } from '@/types'

const route = useRoute()
const diariesStore = useDiariesStore()

// 客户端搜索：日记数据量通常适中，用普通 includes 过滤即可
const query = useRouteQuerySearch()
const { sortOrder, set: setSortOrder, sortLabel } = useSortOrder()

// 年代分段（V1 阅读型骨架 §4.1）：相邻同年条目归段，段首注入 sticky 分段头
const segmentOf = (it: DiaryIndex) => (it.time || '').slice(0, 4) || null

const listRef = ref<InstanceType<typeof VirtualList> | null>(null)

// 详情模态状态
const detailVisible = ref(false)
const detailLoading = ref(false)
const detailDiary = ref<Diary | null>(null)
const detailIndex = ref<DiaryIndex | null>(null)

const headMeta = computed(() => {
  if (diariesStore.loading) return 'Loading…'
  if (diariesStore.error) return 'Error'
  return `${diariesStore.total} entries`
})

const baseResults = computed<DiaryIndex[]>(() => {
  const kw = query.value.trim()
  if (!kw) return diariesStore.index
  const lower = kw.toLowerCase()
  return diariesStore.index.filter(item => {
    const title = stripFormatting(item.title || '').toLowerCase()
    const desc = stripFormatting(item.desc || '').toLowerCase()
    const category = (item.category || '').toLowerCase()
    const time = (item.time || '').toLowerCase()
    return (
      title.includes(lower) ||
      desc.includes(lower) ||
      category.includes(lower) ||
      time.includes(lower)
    )
  })
})

const results = computed(() => sortByTime(baseResults.value, it => it.time, sortOrder.value))

const searchMeta = computed(() => {
  if (query.value) {
    return `查询「${query.value}」 · 命中 ${results.value.length} 条 · ${sortLabel.value}`
  }
  return `共 ${diariesStore.total} 条 · ${sortLabel.value}`
})

async function handleOpen(idx: DiaryIndex) {
  detailLoading.value = true
  detailVisible.value = true
  detailDiary.value = null
  detailIndex.value = idx
  try {
    const found = await diariesStore.getDiaryByIndex(idx)
    detailDiary.value = found || null
    if (!found) {
      console.warn('[DiariesView] 未在年份分片中找到日记', idx)
    }
  } catch (e) {
    console.error('[DiariesView] 加载日记详情失败', e)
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
  if (diariesStore.index.length === 0) {
    if (!diariesStore.loading) diariesStore.init()
    while (diariesStore.loading) {
      await new Promise(r => setTimeout(r, 50))
    }
    if (diariesStore.index.length === 0) return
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
  if (diariesStore.index.length === 0 && !diariesStore.loading) {
    diariesStore.init()
  }
})
</script>
