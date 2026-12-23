<template>
  <ModalDialog
    v-model="visible"
    :title="titleText"
    kicker="Share"
    size="lg"
    @close="handleClose"
  >
    <div v-if="loading" class="loading-tip">正在加载分享详情…</div>
    <div v-else-if="!share" class="empty-tip">分享数据未找到</div>
    <DetailSheet v-else>
      <!-- 元数据栏 -->
      <div class="detail-meta">
        <span class="meta">{{ formatTime(share.createdAt) || formatTime(index?.createdAt || 0) || '——' }}</span>
        <span class="meta meta-tag">{{ share.typeLabel || index?.typeLabel || '其他' }}</span>
        <span class="meta">№ {{ share.author.uin || '——' }}</span>
      </div>

      <!-- 分享人信息 -->
      <div class="share-head">
        <div class="share-name">{{ personName(share.author, '匿名') }}</div>
        <a
          v-if="share.author.uin"
          class="share-link"
          :href="`https://user.qzone.qq.com/${share.author.uin}`"
          target="_blank"
          rel="noopener"
        >
          访问主页 →
        </a>
      </div>

      <!-- 分享描述 -->
      <div
        v-if="share.description"
        class="detail-text"
        v-html="formatContent(share.description)"
      ></div>

      <!-- 分享源信息块 -->
      <section v-if="hasSource" class="source-block">
        <header class="source-head">
          <span class="source-kicker">分享源</span>
          <a
            v-if="share.sourceUrl"
            class="source-title"
            :href="share.sourceUrl"
            target="_blank"
            rel="noopener"
          >
            {{ share.sourceTitle || '原链接' }}
          </a>
          <span v-else-if="share.sourceTitle" class="source-title source-title-text">
            {{ share.sourceTitle }}
          </span>
        </header>

        <!-- 来源描述 -->
        <div
          v-if="share.sourceDescription"
          class="source-desc"
          v-html="formatContent(share.sourceDescription)"
        ></div>

        <!-- 来源信息 -->
        <div v-if="share.sourceFromName || share.sourceCount" class="source-meta">
          <span v-if="share.sourceFromName" class="meta">
            来自：
            <a
              v-if="share.sourceFromUrl"
              :href="share.sourceFromUrl"
              target="_blank"
              rel="noopener"
            >{{ share.sourceFromName }}</a>
            <span v-else>{{ share.sourceFromName }}</span>
          </span>
          <span v-if="share.sourceCount" class="meta">· 共分享 {{ share.sourceCount }} 次</span>
        </div>

        <!-- 来源配图 -->
        <MediaGrid
          v-if="sourceImages.length"
          :media-items="sourceImages"
          class="detail-media"
        />
      </section>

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
          共 {{ likeCount + commentCount + sourceImages.length }} 项互动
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
import { formatContent, formatTime, mediaUrl } from '@/utils/formatContent'
import { personName } from '@/utils/people'
import type { Share, ShareIndex, Comment, MediaRef } from '@/types'

const props = withDefaults(defineProps<{
  modelValue: boolean
  share: Share | null
  index: ShareIndex | null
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

const titleText = computed(() => {
  const name = personName(props.index?.author, '') || personName(props.share?.author, '分享')
  const time = props.share
    ? (formatTime(props.share.createdAt) || formatTime(props.index?.createdAt || 0))
    : formatTime(props.index?.createdAt || 0)
  return time ? `${name} · ${time.substring(0, 10)}` : name
})

const hasSource = computed(() => {
  const s = props.share
  if (!s) return false
  return !!(
    s.sourceTitle ||
    s.sourceDescription ||
    s.sourceUrl ||
    s.sourceFromName ||
    s.sourceFromUrl ||
    s.sourceCount ||
    s.sourceImages.length
  )
})

/** 来源配图（v2 sourceImages: MediaRef[]） */
const sourceImages = computed<MediaItem[]>(() => {
  const imgs: MediaRef[] = props.share?.sourceImages || []
  return imgs.map(p => buildMediaItem(p)).filter(Boolean) as MediaItem[]
})

function buildMediaItem(p: MediaRef): MediaItem | null {
  const src = mediaUrl(p)
  if (!src) return null
  return {
    src,
    thumb: src,
    type: 'image' as const
  }
}

const comments = computed<Comment[]>(() => props.share?.comments || [])
const commentCount = computed(() => props.share?.commentCount ?? comments.value.length)

const likeList = computed(() => props.share?.likes || [])
const likeCount = computed(() => props.share?.likeCount ?? likeList.value.length)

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

<style scoped>
.source-block {
  max-width: 74ch;
  padding: var(--sp-2) var(--sp-3);
  border-left: 2px solid var(--vermilion);
  background: var(--paper);
}

.source-head {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: var(--sp-1) var(--sp-2);
  margin-bottom: var(--sp-1);
}

.source-kicker {
  font-family: var(--font-mono);
  font-size: 0.64rem;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--vermilion);
}

.source-title {
  font-family: var(--font-serif-cn);
  font-size: 0.96rem;
  font-weight: 500;
  color: var(--indigo);
  text-decoration: none;
  border-bottom: 1px solid currentColor;
  word-break: break-all;
}

.source-title:hover {
  color: var(--vermilion);
}

.source-title-text {
  color: var(--ink);
  border-bottom: none;
}

.source-desc {
  margin: var(--sp-1) 0 0;
  font-family: var(--font-serif-cn);
  font-size: 0.92rem;
  line-height: 1.8;
  color: var(--ink);
  word-break: break-word;
}

.source-meta {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sp-1);
  margin-top: var(--sp-1);
  font-family: var(--font-mono);
  font-size: 0.66rem;
  color: var(--ink-muted);
}

.source-meta a {
  color: var(--indigo);
  text-decoration: none;
  border-bottom: 1px solid currentColor;
}

.source-meta a:hover {
  color: var(--vermilion);
}

@media (max-width: 720px) {
  .source-block {
    padding: var(--sp-2);
  }
}
</style>
