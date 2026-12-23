<template>
  <ModalDialog
    v-model="visible"
    :title="titleText"
    kicker="Blog"
    size="lg"
    @close="handleClose"
  >
    <div v-if="loading" class="loading-tip">正在加载日志详情…</div>
    <div v-else-if="!blog" class="empty-tip">日志数据未找到</div>
    <DetailSheet v-else>
      <!-- 元数据栏 -->
      <div class="detail-meta">
        <span class="meta">{{ formatTime(blog.createdAt) || formatTime(index?.createdAt || 0) || '——' }}</span>
        <span v-if="blog.category" class="meta meta-tag">{{ blog.category }}</span>
        <span class="meta">№ {{ blog.id }}</span>
      </div>

      <!-- 标题 -->
      <h3 class="detail-title">{{ displayTitle }}</h3>

      <!-- 配图（v2 images: MediaRef[]） -->
      <MediaGrid
        v-if="blogImages.length"
        :media-items="blogImages"
        class="detail-media"
      />

      <!-- 正文：v2 为明文 HTML，本地引用已为档案根相对路径 -->
      <div
        v-if="resolvedHtml"
        class="detail-text blog-content"
        v-html="resolvedHtml"
      ></div>
      <div v-else class="empty-tip">（无正文）</div>

      <!-- 互动数据 -->
      <div class="detail-actions">
        <button
          type="button"
          class="detail-action"
          :class="{ active: likeCount > 0 }"
          @click="openLikes"
        >
          <span class="action-icon">♡</span>
          <span class="action-num">{{ likeCount }}</span>
          <span class="action-label">点赞</span>
        </button>
        <button
          type="button"
          class="detail-action"
          :class="{ active: commentCount > 0 }"
          @click="openComments"
        >
          <span class="action-icon">✎</span>
          <span class="action-num">{{ commentCount }}</span>
          <span class="action-label">评论</span>
        </button>
        <span class="detail-cta">
          共 {{ likeCount + commentCount }} 项互动
        </span>
      </div>

      <!-- 评论树：直接展示在详情下方 -->
      <CommentList :comments="comments" />
    </DetailSheet>

    <!-- 子模态：点赞列表 -->
    <LikesModal
      v-model="likesVisible"
      :likes="likeList"
      :count="likeCount"
    />
  </ModalDialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import ModalDialog from '@/components/common/ModalDialog.vue'
import DetailSheet from '@/components/common/DetailSheet.vue'
import MediaGrid from '@/components/common/MediaGrid.vue'
import type { MediaItem } from '@/components/common/MediaViewer.vue'
import LikesModal from '@/components/common/LikesModal.vue'
import CommentList from '@/components/common/CommentList.vue'
import { formatTime, mediaUrl, rewriteHtmlUrls } from '@/utils/formatContent'
import type { Article, ArticleIndex, Comment, MediaRef } from '@/types'

const props = withDefaults(defineProps<{
  modelValue: boolean
  blog: Article | null
  index: ArticleIndex | null
  loading?: boolean
}>(), {
  loading: false
})

const emit = defineEmits<{ 'update:modelValue': [boolean]; close: [] }>()

const visible = computed({
  get: () => props.modelValue,
  set: v => emit('update:modelValue', v)
})

const likesVisible = ref(false)

const displayTitle = computed(() => props.blog?.title || '未命名日志')

const titleText = computed(() => {
  const name = displayTitle.value
  const time = props.blog
    ? (formatTime(props.blog.createdAt) || formatTime(props.index?.createdAt || 0))
    : formatTime(props.index?.createdAt || 0)
  return time ? `${name} · ${time.substring(0, 10)}` : name
})

/** 正文 HTML：本地相对引用改写为 SPA 可访问路径 */
const resolvedHtml = computed(() => rewriteHtmlUrls(props.blog?.contentHtml || ''))

/** 日志配图（v2 MediaRef[]） */
const blogImages = computed<MediaItem[]>(() => {
  const imgs: MediaRef[] = props.blog?.images || []
  return imgs.map(p => buildMediaItem(p)).filter(Boolean) as MediaItem[]
})

const comments = computed<Comment[]>(() => props.blog?.comments || [])
const commentCount = computed(() => props.blog?.commentCount ?? comments.value.length)

const likeList = computed(() => props.blog?.likes || [])
const likeCount = computed(() => props.blog?.likeCount ?? likeList.value.length)

function buildMediaItem(p: MediaRef): MediaItem | null {
  const src = mediaUrl(p)
  if (!src) return null
  return {
    src,
    thumb: src,
    type: 'image' as const
  }
}

function openLikes() {
  if (likeCount.value === 0) return
  likesVisible.value = true
}

function openComments() {
  // 评论直接展示在主模态下方，无需独立子模态
}

function handleClose() {
  likesVisible.value = false
  emit('close')
}

watch(visible, v => {
  if (!v) likesVisible.value = false
})
</script>
