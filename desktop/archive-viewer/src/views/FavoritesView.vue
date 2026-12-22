<template>
  <section class="favorites-view">
    <PageHeader :num="sectionLabel('/favorites')" title="收藏 · 档案" :meta="headMeta" />

    <!-- 加载状态 -->
    <div v-if="favoritesStore.loading" class="app-loading">正在加载收藏索引…</div>

    <!-- 错误状态 -->
    <StatePanel
      v-else-if="favoritesStore.error"
      kind="error"
      :title="favoritesStore.error"
      description="提示：收藏数据尚未导出。请先在扩展中选择「收藏 → SPA」备份类型并完成导出。"
    />

    <!-- 空状态 -->
    <StatePanel
      v-else-if="favoritesStore.total === 0"
      kind="empty"
      title="暂无收藏数据"
      description="这份档案里还没有收藏内容。"
    />

    <!-- 主视图：搜索结果 + 虚拟滚动列表 -->
    <template v-else>
      <!-- 搜索结果元信息 -->
      <div class="search-meta">
        <span class="meta">{{ searchMeta }}</span>
        <button v-if="query" class="clear-btn" type="button" @click="query = ''">清除搜索</button>
      </div>

      <!-- 无结果 -->
      <StatePanel
        v-if="results.length === 0"
        kind="empty"
        :title="`未找到匹配「${query}」的收藏`"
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
        :key-of="(it: FavoriteIndex) => it.id || `${it.type}-${it.time}`"
        :segment-of="segmentOf"
        :grid-available="results.length <= 800"
        list-class="favorite-list"
      >
        <template #default="{ item }">
          <FavoriteCard
            :index="item"
            :clickable="true"
            @open="handleOpen"
          />
        </template>
      </VirtualList>
    </template>

    <!-- 详情模态 -->
    <FavoriteDetailModal
      v-model="detailVisible"
      :favorite="detailFavorite"
      :index="detailIndex"
      :loading="detailLoading"
    />
  </section>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted, nextTick } from 'vue'
import { useRoute } from 'vue-router'
import { useFavoritesStore } from '@/stores/favorites'
import { useRouteQuerySearch } from '@/composables/useRouteQuerySearch'
import { sectionLabel } from '@/config/modules'
import VirtualList from '@/components/common/VirtualList.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import StatePanel from '@/components/common/StatePanel.vue'
import FavoriteCard from '@/components/favorite/FavoriteCard.vue'
import FavoriteDetailModal from '@/components/favorite/FavoriteDetailModal.vue'
import { stripFormatting } from '@/utils/formatContent'
import type { Favorite, FavoriteIndex } from '@/types'

const route = useRoute()
const favoritesStore = useFavoritesStore()

// 客户端搜索：收藏数据量通常较小，用普通 includes 过滤即可
const query = useRouteQuerySearch()

// 年代分段（V1 阅读型骨架 §4.1）：相邻同年条目归段，段首注入 sticky 分段头
const segmentOf = (it: FavoriteIndex) => (it.time || '').slice(0, 4) || null

const listRef = ref<InstanceType<typeof VirtualList> | null>(null)

// 详情模态状态
const detailVisible = ref(false)
const detailLoading = ref(false)
const detailFavorite = ref<Favorite | null>(null)
const detailIndex = ref<FavoriteIndex | null>(null)

const headMeta = computed(() => {
  if (favoritesStore.loading) return 'Loading…'
  if (favoritesStore.error) return 'Error'
  return `${favoritesStore.total} entries`
})

const results = computed<FavoriteIndex[]>(() => {
  const kw = query.value.trim()
  if (!kw) return favoritesStore.index
  const lower = kw.toLowerCase()
  return favoritesStore.index.filter(item => {
    const title = stripFormatting(item.title || '').toLowerCase()
    const abstract = stripFormatting(item.abstract || '').toLowerCase()
    const owner = stripFormatting(item.ownerName || '').toLowerCase()
    return (
      title.includes(lower) ||
      abstract.includes(lower) ||
      owner.includes(lower) ||
      String(item.ownerUin).includes(lower) ||
      item.typeLabel.toLowerCase().includes(lower) ||
      (item.time || '').toLowerCase().includes(lower)
    )
  })
})

const searchMeta = computed(() => {
  if (query.value) {
    return `查询「${query.value}」 · 命中 ${results.value.length} 条`
  }
  return `共 ${favoritesStore.total} 条 · 按时间倒序`
})

async function handleOpen(idx: FavoriteIndex) {
  detailLoading.value = true
  detailVisible.value = true
  detailFavorite.value = null
  detailIndex.value = idx
  try {
    const found = await favoritesStore.getFavoriteByIndex(idx)
    detailFavorite.value = found || null
    if (!found) {
      console.warn('[FavoritesView] 未在年份分片中找到收藏', idx)
    }
  } catch (e) {
    console.error('[FavoritesView] 加载收藏详情失败', e)
  } finally {
    detailLoading.value = false
  }
}

function jumpToYear(year: string) {
  const pos = favoritesStore.index.findIndex(item => (item.time || '').startsWith(year))
  if (pos >= 0) {
    listRef.value?.scrollToItem(pos)
  }
}

// 侧边栏年份快速跳转：监听 route.query.year
watch(() => route.query.year, async (year) => {
  const y = year ? String(year) : ''
  if (!y) return
  if (favoritesStore.index.length === 0) {
    if (!favoritesStore.loading) favoritesStore.init()
    while (favoritesStore.loading) {
      await new Promise(r => setTimeout(r, 50))
    }
    if (favoritesStore.index.length === 0) return
  }
  await nextTick()
  jumpToYear(y)
}, { immediate: true })

onMounted(() => {
  if (favoritesStore.index.length === 0 && !favoritesStore.loading) {
    favoritesStore.init()
  }
})
</script>
