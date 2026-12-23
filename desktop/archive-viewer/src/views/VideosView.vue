<template>
  <section class="videos-view">
    <PageHeader :num="sectionLabel('/videos')" title="视频 · 档案" :meta="headMeta" />

    <!-- 加载状态 -->
    <div v-if="videosStore.loading" class="app-loading">正在加载视频索引…</div>

    <!-- 错误状态 -->
    <StatePanel
      v-else-if="videosStore.error"
      kind="error"
      :title="videosStore.error"
      description="提示：视频数据尚未导出。请先在扩展中选择「视频 → SPA」备份类型并完成导出。"
    />

    <!-- 空状态 -->
    <StatePanel
      v-else-if="videosStore.total === 0"
      kind="empty"
      title="暂无视频数据"
      description="这份档案里还没有视频。"
    />

    <!-- 主视图：年代索引 + 搜索结果 + 网格铺开 -->
    <template v-else>
      <!-- 年份快速跳转（置顶为年代索引条） -->
      <div v-if="!query && videosStore.yearGroups.length > 1" class="chip-row">
        <span class="chip-label">年代</span>
        <button
          v-for="[year, items] in videosStore.yearGroups"
          :key="year"
          class="chip"
          type="button"
          @click="jumpToYear(year)"
        >
          {{ year }}<span class="chip-num">{{ items.length }}</span>
        </button>
      </div>

      <!-- 搜索结果元信息 -->
      <div class="search-meta">
        <span class="meta">{{ searchMeta }}</span>
        <button v-if="query" class="clear-btn" type="button" @click="query = ''">清除搜索</button>
        <SortToggle :model-value="sortOrder" @update:model-value="setSortOrder" />
      </div>

      <!-- 无结果 -->
      <StatePanel
        v-if="results.length === 0"
        kind="empty"
        :title="`未找到匹配「${query}」的视频`"
        description="试试其他关键字，或清除搜索查看全部。"
      >
        <template #actions>
          <button class="btn btn-ghost btn-sm" type="button" @click="query = ''">清除搜索</button>
        </template>
      </StatePanel>

      <!-- 网格铺开（仿相册内部分批渲染：先渲染前 PAGE 条，滚动到末尾加载下一批） -->
      <div v-else class="video-grid">
        <VideoCard
          v-for="(item, i) in visibleVideos"
          :key="item.id"
          :index="item"
          :clickable="true"
          variant="grid"
          :data-video-pos="globalPos(item)"
          @open="handleOpen"
        />
      </div>
      <div v-if="hasMore" ref="sentinelEl" class="video-grid-sentinel" aria-hidden="true"></div>
    </template>

    <!-- 详情模态 -->
    <VideoDetailModal
      v-model="detailVisible"
      :video="detailVideo"
      :index="detailIndex"
      :loading="detailLoading"
    />
  </section>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted, onBeforeUnmount, nextTick } from 'vue'
import { useRoute } from 'vue-router'
import { useVideosStore } from '@/stores/videos'
import { useRouteQuerySearch } from '@/composables/useRouteQuerySearch'
import { useSortOrder, sortByTime } from '@/composables/useSortOrder'
import { sectionLabel } from '@/config/modules'
import SortToggle from '@/components/common/SortToggle.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import StatePanel from '@/components/common/StatePanel.vue'
import VideoCard from '@/components/video/VideoCard.vue'
import VideoDetailModal from '@/components/video/VideoDetailModal.vue'
import { formatTime, stripFormatting, yearKey } from '@/utils/formatContent'
import type { Video, VideoIndex } from '@/types'

const route = useRoute()
const videosStore = useVideosStore()

// 客户端搜索：视频数据量通常适中，用普通 includes 过滤即可
const query = useRouteQuerySearch()
const { sortOrder, set: setSortOrder, sortLabel } = useSortOrder()

// 网格分页（仿相册内部分批渲染）：每批条数 + 滚动哨兵
const PAGE = 48
const visibleCount = ref(PAGE)
const visibleVideos = computed(() => results.value.slice(0, visibleCount.value))
const hasMore = computed(() => visibleCount.value < results.value.length)
const sentinelEl = ref<HTMLElement | null>(null)
let sentinelIO: IntersectionObserver | null = null

// 详情模态状态
const detailVisible = ref(false)
const detailLoading = ref(false)
const detailVideo = ref<Video | null>(null)
const detailIndex = ref<VideoIndex | null>(null)

const headMeta = computed(() => {
  if (videosStore.loading) return 'Loading…'
  if (videosStore.error) return 'Error'
  return `${videosStore.total} entries`
})

const baseResults = computed<VideoIndex[]>(() => {
  const kw = query.value.trim()
  if (!kw) return videosStore.index
  const lower = kw.toLowerCase()
  return videosStore.index.filter(item => {
    const title = stripFormatting(item.title || '').toLowerCase()
    const desc = stripFormatting(item.summary || '').toLowerCase()
    const id = (item.id || '').toLowerCase()
    const time = formatTime(item.createdAt).toLowerCase()
    return (
      title.includes(lower) ||
      desc.includes(lower) ||
      id.includes(lower) ||
      time.includes(lower)
    )
  })
})

const results = computed(() => sortByTime(baseResults.value, it => it.createdAt, sortOrder.value))

const searchMeta = computed(() => {
  if (query.value) {
    return `查询「${query.value}」 · 命中 ${results.value.length} 条 · ${sortLabel.value}`
  }
  return `共 ${videosStore.total} 条 · ${sortLabel.value}`
})

/** 视频在当前排序结果中的位置（用于年份跳转定位） */
function globalPos(item: VideoIndex): number {
  return results.value.indexOf(item)
}

// 搜索 / 排序变化时重置分页回第一屏
watch([query, sortOrder], () => {
  visibleCount.value = PAGE
})

watch(sortOrder, () => {
  window.scrollTo(0, 0)
})

async function handleOpen(idx: VideoIndex) {
  detailLoading.value = true
  detailVisible.value = true
  detailVideo.value = null
  detailIndex.value = idx
  try {
    const found = await videosStore.getVideoByIndex(idx)
    detailVideo.value = found || null
    if (!found) {
      console.warn('[VideosView] 未在年份分片中找到视频', idx)
    }
  } catch (e) {
    console.error('[VideosView] 加载视频详情失败', e)
  } finally {
    detailLoading.value = false
  }
}

function jumpToYear(year: string) {
  const pos = results.value.findIndex(item => yearKey(item.createdAt) === year)
  if (pos < 0) return
  // 目标尚未渲染（分批）时，先把分页扩到包含该位置
  if (pos >= visibleCount.value) {
    visibleCount.value = Math.ceil((pos + 1) / PAGE) * PAGE
  }
  nextTick(() => {
    const el = document.querySelector<HTMLElement>(`[data-video-pos="${pos}"]`)
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  })
}

// 侧边栏年份快速跳转：监听 route.query.year
watch(() => route.query.year, async (year) => {
  const y = year ? String(year) : ''
  if (!y) return
  if (videosStore.index.length === 0) {
    if (!videosStore.loading) videosStore.init()
    while (videosStore.loading) {
      await new Promise(r => setTimeout(r, 50))
    }
    if (videosStore.index.length === 0) return
  }
  await nextTick()
  jumpToYear(y)
}, { immediate: true })

onMounted(() => {
  if (videosStore.index.length === 0 && !videosStore.loading) {
    videosStore.init()
  }
  // 滚动哨兵：进入视口时加载下一批（仿相册内部）
  sentinelIO = new IntersectionObserver((entries) => {
    if (entries[0]?.isIntersecting) {
      visibleCount.value += PAGE
    }
  }, { rootMargin: '200px' })
  if (sentinelEl.value) sentinelIO.observe(sentinelEl.value)
})

// 数据异步加载完成后哨兵才存在，需补观察
watch([() => hasMore.value, () => !!sentinelEl.value], ([more, hasEl]) => {
  if (more && hasEl && sentinelEl.value && sentinelIO) {
    sentinelIO.observe(sentinelEl.value)
  }
}, { flush: 'post' })

onBeforeUnmount(() => {
  sentinelIO?.disconnect()
  sentinelIO = null
})
</script>

<style scoped>
/* 网格铺开：开放式影像墙，每卡自带宽高比封面与日期元信息 */
.video-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(180px, 100%), 1fr));
  gap: var(--sp-4) var(--sp-3);
  padding: var(--sp-2) 0 var(--sp-4);
}

.video-grid-sentinel {
  height: 1px;
}

@media (max-width: 900px) {
  .video-grid {
    grid-template-columns: repeat(auto-fill, minmax(min(130px, 100%), 1fr));
    gap: var(--sp-3) var(--sp-2);
  }
}
</style>
