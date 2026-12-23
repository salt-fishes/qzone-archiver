<template>
  <ArchiveEntry :time="formatTime(index.createdAt)" :clickable="clickable" @click="handleClick">
    <template #tag>
      <span class="entry-type-tag">日记</span>
    </template>

    <!-- 标题 -->
    <p class="entry-text" :class="{ 'entry-text-empty': !index.title }">{{ displayTitle }}</p>

    <!-- 摘要（支持 2 行截断） -->
    <p v-if="displayDesc" class="entry-abstract">{{ displayDesc }}</p>

    <template #stats>
      <span v-if="index.category" class="entry-stat active" title="分类">
        <span class="entry-stat-icon">▸</span>
        <span class="entry-stat-num">{{ index.category }}</span>
      </span>
      <span v-if="index.commentCount > 0" class="entry-stat active" title="评论数量">
        <span class="entry-stat-icon">✎</span>
        <span class="entry-stat-num">评论 {{ index.commentCount }}</span>
      </span>
      <span v-if="index.likeCount > 0" class="entry-stat active" title="点赞数量">
        <span class="entry-stat-icon">♡</span>
        <span class="entry-stat-num">赞 {{ index.likeCount }}</span>
      </span>
      <span v-if="index.hasContent" class="entry-stat active" title="含正文">
        <span class="entry-stat-icon">▤</span>
        <span class="entry-stat-num">正文</span>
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
import { formatTime, stripFormatting } from '@/utils/formatContent'
import type { ArticleIndex } from '@/types'

const props = withDefaults(defineProps<{
  index: ArticleIndex
  clickable?: boolean
}>(), {
  clickable: true
})

const emit = defineEmits<{ open: [index: ArticleIndex] }>()

// 无标题时显示占位文案
const displayTitle = computed(() => props.index.title || '(无标题)')
// 摘要：v2 summary 已是正文纯文本摘要
const displayDesc = computed(() => stripFormatting(props.index.summary || ''))

function handleClick() {
  if (props.clickable) emit('open', props.index)
}
</script>

<style scoped>
/* 日记列表：摘要保持两行，与时间列对齐 */
.archive-entry :deep(.entry-abstract) {
  margin-bottom: var(--sp-1);
}
</style>
