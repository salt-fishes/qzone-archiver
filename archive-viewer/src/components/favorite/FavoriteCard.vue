<template>
  <ArchiveEntry :time="formatTime(index.createdAt)" :clickable="clickable" @click="handleClick">
    <template #tag>
      <span class="entry-type-tag" :title="`收藏类型：${index.typeLabel}`">{{ index.typeLabel || '未知' }}</span>
    </template>
    <template v-if="ownerDisplay" #head>
      <span class="entry-owner" :title="`源作者：${ownerDisplay}`">
        <span class="entry-owner-label">@</span>{{ ownerDisplay }}
      </span>
    </template>

    <!-- 标题（优先展示 title，其次展示摘要首行） -->
    <p v-if="index.title" class="entry-text" :title="stripTitle">{{ displayTitle }}</p>
    <p v-else-if="index.summary" class="entry-text entry-abstract" :title="stripAbstract">
      {{ displayAbstract }}
    </p>
    <p v-else class="entry-text entry-text-empty">（无标题）</p>

    <!-- 配图缩略图预览（最多 4 张） -->
    <EntryThumbs
      v-if="index.thumbs?.length"
      :thumbs="index.thumbs"
      :total="index.imageCount"
    />

    <template #stats>
      <span v-if="index.imageCount > 0" class="entry-stat active" title="配图数量">
        <span class="entry-stat-icon">▣</span>
        <span class="entry-stat-num">图 {{ index.imageCount }}</span>
      </span>
      <span v-if="index.videoCount > 0" class="entry-stat active" title="视频数量">
        <span class="entry-stat-icon">▶</span>
        <span class="entry-stat-num">视频 {{ index.videoCount }}</span>
      </span>
      <span v-if="index.audioCount > 0" class="entry-stat active" title="音频数量">
        <span class="entry-stat-icon">♪</span>
        <span class="entry-stat-num">音频 {{ index.audioCount }}</span>
      </span>
      <span v-if="clickable" class="entry-stat entry-stat-cta">
        查看详情 →
      </span>
    </template>
  </ArchiveEntry>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import ArchiveEntry from '@/components/common/ArchiveEntry.vue'
import EntryThumbs from '@/components/common/EntryThumbs.vue'
import { formatTime, stripFormatting } from '@/utils/formatContent'
import { personName } from '@/utils/people'
import type { FavoriteIndex } from '@/types'

const props = withDefaults(defineProps<{
  index: FavoriteIndex
  clickable?: boolean
}>(), {
  clickable: true
})

const emit = defineEmits<{ open: [index: FavoriteIndex] }>()

const displayTitle = computed(() => stripFormatting(props.index.title || ''))
const stripTitle = computed(() => stripFormatting(props.index.title || ''))
const displayAbstract = computed(() => stripFormatting(props.index.summary || ''))
const stripAbstract = computed(() => stripFormatting(props.index.summary || ''))
const ownerDisplay = computed(() => {
  if (!props.index.author) return ''
  const name = personName(props.index.author)
  return stripFormatting(name || props.index.author.uin)
})

function handleClick() {
  if (props.clickable) emit('open', props.index)
}
</script>

<style scoped>
.archive-entry :deep(.entry-owner) {
  font-family: var(--font-serif-cn);
  font-size: 0.8rem;
  color: var(--ink-muted);
  display: inline-flex;
  align-items: baseline;
  gap: 1px;
}
</style>
