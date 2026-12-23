<template>
  <section class="messages-view messages-deleted-view">
    <PageIntro :num="sectionLabel('/messages') + '′'" title="说说 · 已删除" :meta="headMeta">
      <!-- 实验性提示 -->
      <StatePanel
        kind="notice"
        kicker="实验性功能 · Experimental"
        title="以下说说通过好友互动消息（评论/点赞通知）恢复，可能与原说说存在差异："
      >
        <ul class="exp-list">
          <li>仅能恢复有互动的说说；私密说说无通知故无法恢复</li>
          <li>摘要文本可能被截断；图片链接可能已失效</li>
          <li>评论/点赞为通知中提到的零散记录，可能不完整</li>
        </ul>
      </StatePanel>
      <template v-if="!messagesStore.deletedLoading && messagesStore.deletedTotal > 0">
        <!-- 搜索结果元信息 -->
        <div class="search-meta">
          <span class="meta">{{ searchMeta }}</span>
          <button v-if="query" class="clear-btn" type="button" @click="query = ''">清除搜索</button>
          <SortToggle :model-value="sortOrder" @update:model-value="setSortOrder" />
        </div>
      </template>
    </PageIntro>

    <!-- 加载状态 -->
    <div v-if="messagesStore.deletedLoading && !messagesStore.deletedLoaded" class="app-loading">
      正在加载已删除说说…
    </div>

    <!-- 空状态 -->
    <StatePanel
      v-else-if="messagesStore.deletedTotal === 0"
      kind="empty"
      title="暂无已删除说说数据"
      description="提示：可能未在扩展中开启「说说 → 恢复已删除说说」实验性选项，或备份时段内没有可恢复的已删除说说。"
    />

    <!-- 主视图：搜索结果 + 虚拟滚动列表 -->
    <template v-else>
      <!-- 无结果 -->
      <StatePanel
        v-if="results.length === 0"
        kind="empty"
        :title="`未找到匹配「${query}」的已删除说说`"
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
        :key-of="(it: DeletedMessageIndex) => it.id"
        list-class="message-list"
      >
        <template #default="{ item }">
          <MessageCard
            :index="item"
            :clickable="true"
            stamp-text="已删除"
            @open="(idx: MessageIndex) => handleOpen(idx as DeletedMessageIndex)"
          />
        </template>
      </VirtualList>
    </template>

    <!-- 详情模态（复用 MessageDetailModal：v2 已删除条目仍为完整 Message，带 deleted: true） -->
    <MessageDetailModal
      v-model="detailVisible"
      :message="detailMessage"
      :loading="detailLoading"
    />
  </section>
</template>

<script setup lang="ts">
import { ref, computed, watch, nextTick, onMounted } from 'vue'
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

/**
 * 衍生索引类型：将已删除 Message 投影为 MessageIndex 形状
 * 用于复用 MessageCard 组件
 */
type DeletedMessageIndex = MessageIndex & { _raw: Message }

const messagesStore = useMessagesStore()

// 将已删除 Message[] 投影为 MessageIndex[]（带 _raw 引用，用于打开详情）
const indexArray = computed<DeletedMessageIndex[]>(() => {
  return messagesStore.deletedList.map(m => {
    const images = Array.isArray(m.images) ? m.images : []
    const videos = Array.isArray(m.videos) ? m.videos : []
    return {
      id: m.id,
      createdAt: m.createdAt,
      summary: m.summary || (m.content || '').substring(0, 120),
      imageCount: images.length,
      videoCount: videos.length,
      thumbs: images.slice(0, 4),
      commentCount: m.commentCount || 0,
      likeCount: m.likeCount || 0,
      _raw: m
    }
  })
})

const { index: _ignored } = storeToRefs(messagesStore)
// 用衍生索引作为搜索源
const indexRef = computed(() => indexArray.value)
const { query, results: searchResults } = useFlexSearch(indexRef as any)
useQuerySync(query)
const { sortOrder, set: setSortOrder, sortLabel } = useSortOrder()
const results = computed(() => sortByTime(searchResults.value, it => it.createdAt, sortOrder.value))

const listRef = ref<InstanceType<typeof VirtualList> | null>(null)

const headMeta = computed(() => {
  const total = messagesStore.deletedTotal
  if (messagesStore.deletedLoading && !messagesStore.deletedLoaded) return '加载中…'
  return `共 ${total} 条`
})

const searchMeta = computed(() => {
  const total = messagesStore.deletedTotal
  if (query.value) {
    return `匹配 ${results.value.length} / ${total} 条 · ${sortLabel.value}`
  }
  return `共 ${total} 条 · ${sortLabel.value}`
})

// 详情模态
const detailVisible = ref(false)
const detailLoading = ref(false)
const detailMessage = ref<Message | null>(null)

function handleOpen(idx: DeletedMessageIndex) {
  detailLoading.value = true
  detailVisible.value = true
  detailMessage.value = null
  // 已删除说说数据已全量加载，直接取 _raw
  detailMessage.value = idx._raw
  detailLoading.value = false
}

// 切换排序后回到列表顶部（同时让页面导语恢复）
watch(sortOrder, async () => {
  await nextTick()
  listRef.value?.scrollToTop()
})

onMounted(() => {
  // 确保已删除数据已加载（SideBar 已预加载，这里做幂等保障）
  messagesStore.loadDeleted()
})
</script>

<style scoped>
.exp-list {
  margin: var(--sp-2) 0 0;
  padding-left: var(--sp-4);
  font-family: var(--font-serif-cn);
  font-size: 0.85rem;
  line-height: 1.75;
  color: var(--ink-muted);
}

.exp-list li {
  margin: var(--sp-1) 0;
}
</style>
