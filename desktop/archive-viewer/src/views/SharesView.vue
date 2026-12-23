<template>
  <section class="shares-view">
    <PageIntro :num="sectionLabel('/shares')" title="分享 · 档案" :meta="headMeta">
      <template v-if="!sharesStore.loading && !sharesStore.error && sharesStore.total > 0">
        <!-- 搜索结果元信息 -->
        <div class="search-meta">
          <span class="meta">{{ searchMeta }}</span>
          <button v-if="query" class="clear-btn" type="button" @click="query = ''">清除搜索</button>
          <SortToggle :model-value="sortOrder" @update:model-value="setSortOrder" />
        </div>
      </template>
    </PageIntro>

    <!-- 加载状态 -->
    <div v-if="sharesStore.loading" class="app-loading">正在加载分享索引…</div>

    <!-- 错误状态 -->
    <StatePanel
      v-else-if="sharesStore.error"
      kind="error"
      :title="sharesStore.error"
      description="提示：分享数据尚未导出。请先在扩展中选择「分享 → SPA」备份类型并完成导出。"
    />

    <!-- 空状态 -->
    <StatePanel
      v-else-if="sharesStore.total === 0"
      kind="empty"
      title="暂无分享数据"
      description="这份档案里还没有分享记录。"
    />

    <!-- 主视图：搜索结果 + 虚拟滚动列表 -->
    <template v-else>
      <!-- 无结果 -->
      <StatePanel
        v-if="results.length === 0"
        kind="empty"
        :title="`未找到匹配「${query}」的分享`"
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
        :key-of="(it: ShareIndex) => it.id"
        :segment-of="segmentOf"
        list-class="share-list"
      >
        <template #default="{ item }">
          <ShareCard
            :index="item"
            :clickable="true"
            @open="handleOpen"
          />
        </template>
      </VirtualList>
    </template>

    <!-- 详情模态 -->
    <ShareDetailModal
      v-model="detailVisible"
      :share="detailShare"
      :index="detailIndex"
      :loading="detailLoading"
    />
  </section>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted, nextTick } from 'vue'
import { useRoute } from 'vue-router'
import { useSharesStore } from '@/stores/shares'
import { useRouteQuerySearch } from '@/composables/useRouteQuerySearch'
import SortToggle from '@/components/common/SortToggle.vue'
import { useSortOrder, sortByTime } from '@/composables/useSortOrder'
import { sectionLabel } from '@/config/modules'
import VirtualList from '@/components/common/VirtualList.vue'
import PageIntro from '@/components/common/PageIntro.vue'
import StatePanel from '@/components/common/StatePanel.vue'
import ShareCard from '@/components/share/ShareCard.vue'
import ShareDetailModal from '@/components/share/ShareDetailModal.vue'
import { formatTime, stripFormatting, yearKey } from '@/utils/formatContent'
import { personName, personUin } from '@/utils/people'
import type { Share, ShareIndex } from '@/types'

const route = useRoute()
const sharesStore = useSharesStore()

// 客户端搜索：分享数据量通常适中，用普通 includes 过滤即可
const query = useRouteQuerySearch()
const { sortOrder, set: setSortOrder, sortLabel } = useSortOrder()

// 年代分段（V1 阅读型骨架 §4.1）：相邻同年条目归段，段首注入 sticky 分段头
const segmentOf = (it: ShareIndex) => yearKey(it.createdAt)

const listRef = ref<InstanceType<typeof VirtualList> | null>(null)

// 详情模态状态
const detailVisible = ref(false)
const detailLoading = ref(false)
const detailShare = ref<Share | null>(null)
const detailIndex = ref<ShareIndex | null>(null)

const headMeta = computed(() => {
  if (sharesStore.loading) return 'Loading…'
  if (sharesStore.error) return 'Error'
  return `${sharesStore.total} entries`
})

const baseResults = computed<ShareIndex[]>(() => {
  const kw = query.value.trim()
  if (!kw) return sharesStore.index
  const lower = kw.toLowerCase()
  return sharesStore.index.filter(item => {
    const nickname = stripFormatting(personName(item.author, '')).toLowerCase()
    const desc = stripFormatting(item.summary || '').toLowerCase()
    const sourceTitle = stripFormatting(item.sourceTitle || '').toLowerCase()
    const sourceFrom = stripFormatting(item.sourceFromName || '').toLowerCase()
    return (
      nickname.includes(lower) ||
      desc.includes(lower) ||
      sourceTitle.includes(lower) ||
      sourceFrom.includes(lower) ||
      String(personUin(item.author) || '').includes(lower) ||
      (item.typeLabel || '').toLowerCase().includes(lower) ||
      formatTime(item.createdAt).toLowerCase().includes(lower)
    )
  })
})

const results = computed(() => sortByTime(baseResults.value, it => it.createdAt, sortOrder.value))

const searchMeta = computed(() => {
  if (query.value) {
    return `查询「${query.value}」 · 命中 ${results.value.length} 条 · ${sortLabel.value}`
  }
  return `共 ${sharesStore.total} 条 · ${sortLabel.value}`
})

async function handleOpen(idx: ShareIndex) {
  detailLoading.value = true
  detailVisible.value = true
  detailShare.value = null
  detailIndex.value = idx
  try {
    const found = await sharesStore.getShareByIndex(idx)
    detailShare.value = found || null
    if (!found) {
      console.warn('[SharesView] 未在年份分片中找到分享', idx)
    }
  } catch (e) {
    console.error('[SharesView] 加载分享详情失败', e)
  } finally {
    detailLoading.value = false
  }
}

function jumpToYear(year: string) {
  const pos = results.value.findIndex(item => yearKey(item.createdAt) === year)
  if (pos >= 0) {
    listRef.value?.scrollToItem(pos)
  }
}

// 侧边栏年份快速跳转：监听 route.query.year
watch(() => route.query.year, async (year) => {
  const y = year ? String(year) : ''
  if (!y) return
  if (sharesStore.index.length === 0) {
    if (!sharesStore.loading) sharesStore.init()
    while (sharesStore.loading) {
      await new Promise(r => setTimeout(r, 50))
    }
    if (sharesStore.index.length === 0) return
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
  if (sharesStore.index.length === 0 && !sharesStore.loading) {
    sharesStore.init()
  }
})
</script>
