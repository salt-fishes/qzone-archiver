<template>
  <ModalDialog
    v-model="visible"
    :title="titleText"
    kicker="Video"
    size="lg"
    @close="handleClose"
  >
    <div v-if="loading" class="loading-tip">正在加载视频详情…</div>
    <div v-else-if="!video" class="empty-tip">视频数据未找到</div>
    <DetailSheet v-else>
      <!-- 元数据栏 -->
      <div class="detail-meta">
        <span class="meta">{{ formatTime(video.createdAt) || formatTime(index?.createdAt || 0) || '——' }}</span>
        <span class="meta meta-tag">{{ video.isLocal ? '本地视频' : '外部视频' }}</span>
        <span class="meta">№ {{ video.id }}</span>
      </div>

      <!-- 标题 -->
      <h3 class="detail-title">{{ video.title || video.description || '未命名视频' }}</h3>

      <!-- 视频播放区（H.265 等无法解码时展示引导提示） -->
      <div class="video-player">
        <video
          v-if="videoLocalPath && !videoError"
          ref="videoEl"
          controls
          :src="videoSrc"
          :poster="coverSrc"
          preload="metadata"
          @error="handleVideoError"
        ></video>
        <VideoHevcTip
          v-else-if="videoLocalPath && videoError"
          :hevc="hevcUnsupported"
          :file-path="video.source?.path || ''"
        />
        <a
          v-else-if="video.externalUrl"
          :href="video.externalUrl"
          target="_blank"
          rel="noopener"
          class="external-link"
        >
          <img v-if="coverSrc" :src="coverSrc" class="video-cover" :alt="video.title || '视频封面'" />
          <span class="external-link-text">▶ 在原平台播放</span>
        </a>
        <div v-else class="video-unavailable">视频源不可用</div>
      </div>

      <!-- 封面图（无本地视频且非外链时单独展示，避免与外链卡片重复） -->
      <img
        v-if="!videoLocalPath && !video.externalUrl && coverSrc"
        :src="coverSrc"
        class="video-cover"
        :alt="video.title || '视频封面'"
      />

      <!-- 描述 -->
      <div
        v-if="video.description"
        class="detail-text"
        v-html="formatContent(video.description)"
      ></div>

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
import LikesModal from '@/components/common/LikesModal.vue'
import VideoHevcTip from '@/components/common/VideoHevcTip.vue'
import CommentList from '@/components/common/CommentList.vue'
import { detectHevcSupport, isCodecUnsupportedError } from '@/utils/videoCompat'
import { archiveUrl, formatContent, formatTime, mediaUrl } from '@/utils/formatContent'
import type { Video, VideoIndex, Comment } from '@/types'

const props = withDefaults(defineProps<{
  modelValue: boolean
  video: Video | null
  index: VideoIndex | null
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
  const name = props.video?.title || props.video?.description || '视频'
  const time = props.video
    ? (formatTime(props.video.createdAt) || formatTime(props.index?.createdAt || 0))
    : formatTime(props.index?.createdAt || 0)
  return time ? `${name} · ${time.substring(0, 10)}` : name
})

/** 本地视频文件路径（仅 v2 source.path 为本地文件） */
const videoLocalPath = computed(() => {
  const path = props.video?.source?.path
  return path ? archiveUrl(path) : ''
})

/** 视频源地址（本地文件优先，回退远程 URL） */
const videoSrc = computed(() => mediaUrl(props.video?.source))

/** 封面图地址（v2 cover MediaRef） */
const coverSrc = computed(() => mediaUrl(props.video?.cover))

// H.265 / HEVC 播放兼容：无法解码时展示引导提示（发微信 / QQ 或用 VLC 等播放）
const hevcSupported = detectHevcSupport()
const videoEl = ref<HTMLVideoElement | null>(null)
const videoError = ref(false)
const hevcUnsupported = ref(false)

function handleVideoError() {
  videoError.value = true
  hevcUnsupported.value = !hevcSupported && isCodecUnsupportedError(videoEl.value)
}

// 切换视频时重置播放错误状态
watch(() => props.video, () => {
  videoError.value = false
  hevcUnsupported.value = false
})

const comments = computed<Comment[]>(() => props.video?.comments || [])
const commentCount = computed(() => props.video?.commentCount ?? comments.value.length)

const likeList = computed(() => props.video?.likes || [])
const likeCount = computed(() => props.video?.likeCount ?? likeList.value.length)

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
.video-player {
  margin: 0;
  text-align: center;
}

.video-player video {
  max-width: 100%;
  max-height: 70vh;
  border: var(--line-1);
  background: #000;
}

.video-cover {
  display: block;
  max-width: 100%;
  margin: 0 auto;
  border: var(--line-1);
}

.external-link {
  display: block;
  padding: var(--sp-3);
  border: var(--line-1);
  background: var(--paper);
  text-align: center;
  text-decoration: none;
  color: var(--indigo);
  font-family: var(--font-mono);
  font-size: 0.82rem;
  transition: background var(--dur-1) var(--ease-out), border-color var(--dur-1) var(--ease-out);
}

.external-link:hover {
  background: var(--paper-raised);
  border-color: var(--indigo);
}

.external-link .video-cover {
  margin: 0 auto var(--sp-2);
}

.external-link-text {
  display: inline-block;
  letter-spacing: 0.1em;
  border-bottom: 1px solid currentColor;
  padding-bottom: 1px;
}

.video-unavailable {
  padding: var(--sp-4);
  border: var(--rule-dot);
  font-family: var(--font-mono);
  font-size: 0.78rem;
  color: var(--ink-muted);
  text-align: center;
}

@media (max-width: 720px) {
  .video-player video {
    max-height: 55vh;
  }
}
</style>
