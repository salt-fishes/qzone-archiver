<template>
  <ModalDialog
    v-model="visible"
    :title="titleText"
    kicker="Message"
    size="lg"
    @close="handleClose"
  >
    <div v-if="loading" class="loading-tip">正在加载说说详情…</div>
    <div v-else-if="!message" class="empty-tip">说说数据未找到</div>
    <DetailSheet v-else>
      <!-- 元数据栏 -->
      <div class="detail-meta">
        <span class="meta">{{ formatDateText(message) }}</span>
        <span v-if="message.id" class="meta">№ {{ message.id }}</span>
        <span v-if="message.location?.name" class="meta">◷ {{ message.location.name }}</span>
      </div>

      <!-- 引用块（转发说说） -->
      <blockquote v-if="message.repost" class="detail-quote">
        <span class="quote-author">@ 转发 · {{ message.repost.author?.name || message.repost.id || '原说说' }}</span>
        <div
          ref="quoteRef"
          class="quote-text"
          :class="{ 'is-clamped': !contentExpanded }"
          v-html="formatContent(message.repost.content || '')"
        ></div>
      </blockquote>

      <!-- 说说正文（超长截断显示省略号，点「展开全文」看完整内容） -->
      <div
        ref="contentRef"
        class="detail-text"
        :class="{ 'is-clamped': !contentExpanded }"
        v-html="formatContent(message.content || '（无内容）')"
      ></div>

      <button
        v-if="showExpandToggle"
        type="button"
        class="detail-expand"
        @click="toggleExpand"
      >
        {{ contentExpanded ? '收起全文' : '展开全文' }}
        <span class="expand-arrow">{{ contentExpanded ? '↑' : '↓' }}</span>
      </button>

      <!-- 媒体网格 -->
      <MediaGrid
        v-if="mediaItems.length"
        :media-items="mediaItems"
        class="detail-media"
      />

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
          <span class="action-label">喜欢</span>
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
          共 {{ likeCount + commentCount + mediaItems.length }} 项互动
        </span>
      </div>

      <!-- 评论树：直接展示在详情下方 -->
      <div v-if="comments.length" ref="commentsRef" class="message-comments">
        <CommentList :comments="comments" />
      </div>

      <!-- 最近访问 -->
      <section v-if="visitorList.length" class="detail-visitors">
        <h4 class="visitors-title">最近访问 <span class="visitors-count">{{ visitorsCount }}</span></h4>
        <ul class="visitors-list">
          <li v-for="(v, i) in visitorList" :key="`v-${v.person.uin}-${i}`" class="visitor-item">
            <img
              v-if="v.person.uin"
              :src="personAvatarUrl(v.person)"
              class="visitor-avatar"
              alt=""
              loading="lazy"
              decoding="async"
              @error="hideAvatar"
            />
            <span class="visitor-name">{{ personName(v.person) || v.person.uin || '匿名' }}</span>
            <span v-if="v.visitedAt" class="visitor-time">{{ formatTime(v.visitedAt) }}</span>
          </li>
        </ul>
      </section>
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
import { computed, nextTick, ref, watch } from 'vue'
import ModalDialog from '@/components/common/ModalDialog.vue'
import DetailSheet from '@/components/common/DetailSheet.vue'
import MediaGrid from '@/components/common/MediaGrid.vue'
import CommentList from '@/components/common/CommentList.vue'
import type { MediaItem } from '@/components/common/MediaViewer.vue'
import LikesModal from '@/components/common/LikesModal.vue'
import { formatContent, formatTime, mediaUrl } from '@/utils/formatContent'
import { personAvatarUrl, personName } from '@/utils/people'
import type { Comment, Message } from '@/types'

const props = withDefaults(defineProps<{
  modelValue: boolean
  message: Message | null
  loading?: boolean
}>(), {
  loading: false
})

const emit = defineEmits<{ 'update:modelValue': [boolean]; close: [] }>()

const visible = computed({
  get: () => props.modelValue,
  set: v => emit('update:modelValue', v)
})

// 子模态控制
const likesVisible = ref(false)
const commentsRef = ref<HTMLElement | null>(null)

// ============ 长文截断（v5.4）============
const contentRef = ref<HTMLElement | null>(null)
const quoteRef = ref<HTMLElement | null>(null)
const contentExpanded = ref(false)
const contentOverflow = ref(false)
const quoteOverflow = ref(false)
const showExpandToggle = computed(() => contentOverflow.value || quoteOverflow.value)

/** 截断态下测量是否溢出（展开态不测量，保持按钮可点「收起全文」） */
async function measureOverflow() {
  await nextTick()
  if (contentExpanded.value) return
  const c = contentRef.value
  const q = quoteRef.value
  contentOverflow.value = !!c && c.scrollHeight > c.clientHeight + 4
  quoteOverflow.value = !!q && q.scrollHeight > q.clientHeight + 4
}

function toggleExpand() {
  contentExpanded.value = !contentExpanded.value
  if (!contentExpanded.value) measureOverflow()
}

watch(
  [() => props.message, () => props.modelValue],
  () => {
    contentExpanded.value = false
    measureOverflow()
  },
  { immediate: true }
)

const titleText = computed(() => {
  if (!props.message) return '说说详情'
  const t = formatTime(props.message.createdAt)
  return t ? `说说 · ${t.substring(0, 10)}` : '说说详情'
})

const mediaItems = computed<MediaItem[]>(() => {
  const m = props.message
  if (!m) return []
  const items: MediaItem[] = []
  for (const p of m.images || []) {
    const src = mediaUrl(p)
    if (!src) continue
    items.push({ src, thumb: src, type: 'image' as const })
  }
  for (const v of m.videos || []) {
    const src = mediaUrl(v.source)
    const cover = mediaUrl(v.cover)
    if (!src) continue
    items.push({
      src,
      thumb: cover,
      type: 'video' as const,
      poster: cover || undefined
    })
  }
  return items
})

const likeCount = computed(() => props.message?.likeCount || 0)
const likeList = computed(() => props.message?.likes || [])

const visitorList = computed(() => props.message?.recentVisitors || [])
const visitorsCount = computed(() => {
  const m = props.message
  if (!m) return 0
  return m.recentVisitorCount || m.recentVisitors.length
})

/** 头像加载失败时隐藏（显示占位） */
function hideAvatar(e: Event) {
  const el = e.target as HTMLElement | null
  if (el) el.style.display = 'none'
}

const comments = computed<Comment[]>(() => props.message?.comments || [])
const commentCount = computed(() => props.message?.commentCount ?? comments.value.length)

function formatDateText(m: Message): string {
  return formatTime(m.createdAt) || '——'
}

function openLikes() {
  if (likeCount.value === 0) return
  likesVisible.value = true
}

function openComments() {
  if (commentCount.value === 0) return
  commentsRef.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

function handleClose() {
  likesVisible.value = false
  emit('close')
}

// 外部关闭时同步子模态
watch(visible, v => {
  if (!v) {
    likesVisible.value = false
  }
})
</script>

<style scoped>
/* 说说正文保留换行；超长截断为 12 行 / 转发引用 4 行，点「展开全文」展开 */
.detail-text {
  white-space: pre-wrap;
}

.detail-text.is-clamped {
  display: -webkit-box;
  -webkit-line-clamp: 12;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.quote-text.is-clamped {
  display: -webkit-box;
  -webkit-line-clamp: 4;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.message-comments {
  scroll-margin-top: var(--sp-1);
}
</style>
