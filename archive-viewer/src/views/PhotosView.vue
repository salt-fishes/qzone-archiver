<template>
  <section class="photos-view">
    <PageIntro :num="sectionLabel('/photos')" title="相册 · 档案" :meta="headMeta">
      <template v-if="!photosStore.loading && !photosStore.error && photosStore.total > 0">
        <!-- 状态筛选（v5.4「相册分开」：有照片 / 空相册 / 未备份一眼分清） -->
        <div class="chip-row">
          <span class="chip-label">状态</span>
          <button
            v-for="f in filterChips"
            :key="f.key"
            type="button"
            class="chip"
            :class="{ active: filter === f.key }"
            @click="filter = f.key"
          >
            {{ f.label }}<span class="chip-num">{{ f.count }}</span>
          </button>
        </div>
        <!-- 搜索结果元信息 -->
        <div class="search-meta">
          <span class="meta">{{ searchMeta }}</span>
          <button v-if="query" class="clear-btn" type="button" @click="query = ''">清除搜索</button>
          <SortToggle :model-value="sortOrder" @update:model-value="setSortOrder" />
        </div>
      </template>
    </PageIntro>

    <!-- 加载状态 -->
    <div v-if="photosStore.loading" class="app-loading">正在加载相册索引…</div>

    <!-- 错误状态 -->
    <StatePanel
      v-else-if="photosStore.error"
      kind="error"
      :title="photosStore.error"
      description="提示：相册数据尚未导出。请先在扩展中选择「相册 → SPA」备份类型并完成导出。"
    />

    <!-- 空状态 -->
    <StatePanel
      v-else-if="photosStore.total === 0"
      kind="empty"
      title="暂无相册数据"
      description="这份档案里还没有相册。"
    />

    <!-- 主视图：状态筛选 + 搜索结果 + 虚拟滚动列表 -->
    <template v-else>
      <!-- 无结果 -->
      <StatePanel
        v-if="results.length === 0"
        kind="empty"
        :title="query ? `未找到匹配「${query}」的相册` : '当前筛选下没有相册'"
        description="试试其他关键字、切换筛选，或清除搜索查看全部。"
      >
        <template v-if="query" #actions>
          <button class="btn btn-ghost btn-sm" type="button" @click="query = ''">清除搜索</button>
        </template>
      </StatePanel>

      <!-- 虚拟滚动列表 -->
      <VirtualList
        v-else
        ref="listRef"
        :items="results"
        :key-of="(it: AlbumIndex) => it.id"
        :segment-of="segmentOf"
        list-class="photo-list"
      >
        <template #default="{ item }">
          <AlbumCard
            :index="item"
            :clickable="true"
            @open="handleOpen"
          />
        </template>
      </VirtualList>
    </template>

    <!-- 详情模态 -->
    <AlbumDetailModal
      v-model="detailVisible"
      :album="detailAlbum"
      :index="detailIndex"
      :loading="detailLoading"
    />
  </section>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { usePhotosStore } from '@/stores/photos'
import { useRouteQuerySearch } from '@/composables/useRouteQuerySearch'
import SortToggle from '@/components/common/SortToggle.vue'
import { useSortOrder, sortByTime } from '@/composables/useSortOrder'
import { sectionLabel } from '@/config/modules'
import VirtualList from '@/components/common/VirtualList.vue'
import PageIntro from '@/components/common/PageIntro.vue'
import StatePanel from '@/components/common/StatePanel.vue'
import AlbumCard from '@/components/photo/AlbumCard.vue'
import AlbumDetailModal from '@/components/photo/AlbumDetailModal.vue'
import { formatTime, stripFormatting, yearKey } from '@/utils/formatContent'
import type { Album, AlbumIndex } from '@/types'

const route = useRoute()
const router = useRouter()
const photosStore = usePhotosStore()

// 客户端搜索：相册数据量通常适中，用普通 includes 过滤即可
const query = useRouteQuerySearch()
const { sortOrder, set: setSortOrder, sortLabel } = useSortOrder()

// 年代分段：按相册创建年份归段，段首获得密度切换 / 年代卷记
const segmentOf = (it: AlbumIndex) => yearKey(it.createdAt)

const listRef = ref<InstanceType<typeof VirtualList> | null>(null)

// 详情模态状态
const detailVisible = ref(false)
const detailLoading = ref(false)
const detailAlbum = ref<Album | null>(null)
const detailIndex = ref<AlbumIndex | null>(null)

const headMeta = computed(() => {
  if (photosStore.loading) return 'Loading…'
  if (photosStore.error) return 'Error'
  const noAccess = photosStore.noAccessCount
  return `${photosStore.total} 个相册 · ${photosStore.totalPhotos} 张照片${noAccess ? ` · ${noAccess} 个未备份` : ''}`
})

/** 状态筛选（v5.4「相册分开」） */
type AlbumFilter = 'all' | 'photos' | 'empty' | 'noaccess'
const filter = ref<AlbumFilter>('all')
const filterChips = computed<{ key: AlbumFilter; label: string; count: number }[]>(() => [
  { key: 'all', label: '全部', count: photosStore.total },
  { key: 'photos', label: '有照片', count: photosStore.withPhotosCount },
  { key: 'empty', label: '空相册', count: photosStore.emptyCount },
  { key: 'noaccess', label: '未备份', count: photosStore.noAccessCount },
])

function matchFilter(item: AlbumIndex): boolean {
  switch (filter.value) {
    case 'photos': return !item.noAccess && (item.photoCount || 0) > 0
    case 'empty': return !item.noAccess && (item.photoCount || 0) === 0
    case 'noaccess': return item.noAccess === true
    default: return true
  }
}

const baseResults = computed<AlbumIndex[]>(() => {
  const byFilter = photosStore.index.filter(matchFilter)
  const kw = query.value.trim()
  if (!kw) return byFilter
  const lower = kw.toLowerCase()
  return byFilter.filter(item => {
    const name = (item.name || '').toLowerCase()
    const desc = stripFormatting(item.description || '').toLowerCase()
    const category = (item.category || '').toLowerCase()
    const time = formatTime(item.createdAt).toLowerCase()
    return (
      name.includes(lower) ||
      desc.includes(lower) ||
      category.includes(lower) ||
      time.includes(lower)
    )
  })
})

const results = computed(() => sortByTime(baseResults.value, it => it.createdAt, sortOrder.value))

/** 当前筛选 / 搜索结果的相册照片总数（不再固定显示全部相册的 totalPhotos） */
const resultsPhotoCount = computed(() =>
  results.value.reduce((sum, album) => sum + (album.photoCount || 0), 0)
)

const searchMeta = computed(() => {
  if (query.value) {
    return `查询「${query.value}」 · 命中 ${results.value.length} 个相册 · ${sortLabel.value}`
  }
  const f = filterChips.value.find(c => c.key === filter.value)
  const prefix = f && f.key !== 'all' ? `${f.label} · ` : ''
  return `${prefix}共 ${results.value.length} 个相册 · ${resultsPhotoCount.value} 张照片 · ${sortLabel.value}`
})

async function handleOpen(idx: AlbumIndex) {
  detailLoading.value = true
  detailVisible.value = true
  detailAlbum.value = null
  detailIndex.value = idx
  try {
    const found = await photosStore.getAlbumById(idx.id)
    detailAlbum.value = found || null
    if (!found) {
      console.warn('[PhotosView] 未找到相册', idx)
    }
  } catch (e) {
    console.error('[PhotosView] 加载相册详情失败', e)
  } finally {
    detailLoading.value = false
  }
}

/** 直接按 albumId 加载相册详情（索引中可能不存在时也尝试） */
async function openAlbumById(albumId: string) {
  detailLoading.value = true
  detailVisible.value = true
  detailAlbum.value = null
  const idx = photosStore.index.find(it => it.id === albumId) || null
  detailIndex.value = idx
  try {
    const found = await photosStore.getAlbumById(albumId)
    detailAlbum.value = found || null
    if (!found) {
      console.warn('[PhotosView] 未找到相册', albumId)
    }
  } catch (e) {
    console.error('[PhotosView] 加载相册详情失败', e)
  } finally {
    detailLoading.value = false
  }
}

// 侧边栏相册跳转：监听 route.query.album
watch(() => route.query.album, async (albumId) => {
  const id = albumId ? String(albumId) : ''
  if (!id) return
  // 等待索引加载
  if (photosStore.index.length === 0) {
    if (!photosStore.loading) photosStore.init()
    while (photosStore.loading) {
      await new Promise(r => setTimeout(r, 50))
    }
    if (photosStore.index.length === 0) {
      // 索引为空也尝试直接加载该相册
      await openAlbumById(id)
    } else {
      await openAlbumById(id)
    }
  } else {
    await openAlbumById(id)
  }
  // 清除 query.album，避免刷新再次弹出
  const next = { ...route.query }
  delete next.album
  router.replace({ query: next })
}, { immediate: true })

// 切换排序后回到列表顶部（同时让页面导语恢复）
watch(sortOrder, async () => {
  await nextTick()
  listRef.value?.scrollToTop()
})

onMounted(() => {
  if (photosStore.index.length === 0 && !photosStore.loading) {
    photosStore.init()
  }
})
</script>


