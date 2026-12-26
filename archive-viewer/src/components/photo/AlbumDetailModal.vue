<template>
  <ModalDialog
    v-model="visible"
    :title="titleText"
    kicker="Album"
    size="lg"
    @close="handleClose"
  >
    <div v-if="loading" class="loading-tip">正在加载相册详情…</div>
    <div v-else-if="!album && !isNoAccess" class="empty-tip">相册数据未找到</div>
    <DetailSheet v-else>
      <!-- 元数据栏 -->
      <div class="detail-meta">
        <span class="meta">{{ formatTime(album?.createdAt || index?.createdAt || 0) || '——' }}</span>
        <span v-if="displayCategory" class="meta meta-tag">{{ displayCategory }}</span>
        <span v-if="modifyTimeText" class="meta">修改于 {{ modifyTimeText }}</span>
        <span class="meta">{{ isNoAccess ? '未采集' : `照片 ${photoList.length}` }}</span>
      </div>

      <!-- 标题 -->
      <h3 class="detail-title">{{ displayTitle }}</h3>

      <!-- 描述（未备份相册详情分片可能缺失，全部可选访问） -->
      <div
        v-if="album?.description"
        class="detail-text"
        v-html="formatContent(album?.description || '')"
      ></div>

      <!-- 未备份（无权限相册）：明确说明原因，不再显示空白网格 -->
      <div v-if="isNoAccess" class="album-notice album-notice-noaccess">
        <span class="notice-seal">未备份</span>
        <p class="notice-text">
          该相册无权限访问（对方空间设为私密，或仅好友可见）——照片、评论、点赞与封面均未采集。
        </p>
        <p class="notice-sub">
          保留此条目是为了标明「这个相册曾经存在」，避免被误认为已完整备份或没有照片。
        </p>
      </div>

      <!-- 空相册：有权限但确实没有照片 -->
      <div v-else-if="isEmptyAlbum" class="album-notice">
        <span class="notice-seal notice-seal-plain">空相册</span>
        <p class="notice-text">
          相册内没有照片（对方可能创建后未上传，或照片已全部删除）。
        </p>
      </div>

      <!-- 互动数据（置于照片网格之前：大相册不必滚到底才能看到点赞 / 评论） -->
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

      <!-- 照片网格（分批渲染：先渲染前 BATCH 张，滚动到末尾自动加载下一批） -->
      <section v-if="photoList.length" class="detail-section">
        <h4 class="section-title">照片 · {{ photoList.length }}</h4>
        <div ref="photoGridRef" class="photo-grid">
          <button
            v-for="item in mediaList"
            :key="`p-${item.index}`"
            type="button"
            class="photo-cell"
            :class="{ 'photo-cell-video': item.isVideo }"
            :title="item.photo.name || `照片 ${item.index + 1}`"
            @click="previewPhoto(item)"
          >
            <!-- 视频条目：统一封面组件（含黑帧修复）；图片条目：普通 img + 失败占位 -->
            <VideoCover
              v-if="item.isVideo"
              :src="item.src"
              :video-src="item.videoSrc"
              size="fill"
              placeholder-icon="无封面"
              :alt="item.photo.name || `照片 ${item.index + 1}`"
            />
            <img
              v-else-if="item.src && !photoErrors[item.index]"
              :src="item.src"
              :alt="item.photo.name || `照片 ${item.index + 1}`"
              loading="lazy"
              decoding="async"
              @error="photoErrors[item.index] = true"
            />
            <span v-else class="photo-placeholder">{{ item.isVideo ? '无封面' : '无图' }}</span>
            <span v-if="item.isVideo" class="photo-video-badge">▶ 视频</span>
          </button>
        </div>
        <!-- 分批加载哨兵：进入视口时加载下一批 -->
        <div v-if="hasMore" ref="sentinelEl" class="grid-sentinel" aria-hidden="true"></div>
      </section>

      <!-- 评论树：直接展示在详情下方 -->
      <CommentList :comments="comments" />
    </DetailSheet>

    <!-- 子模态：点赞列表 -->
    <LikesModal
      v-model="likesVisible"
      :likes="likeList"
      :count="likeCount"
    />

    <!-- 内嵌媒体预览：缩放 / 左右切换 / 视频播放由公共查看器承载 -->
    <MediaViewer :items="viewerItems" v-model:index="previewIndex" />
  </ModalDialog>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import ModalDialog from '@/components/common/ModalDialog.vue'
import DetailSheet from '@/components/common/DetailSheet.vue'
import VideoCover from '@/components/common/VideoCover.vue'
import MediaViewer from '@/components/common/MediaViewer.vue'
import type { MediaItem } from '@/components/common/MediaViewer.vue'
import LikesModal from '@/components/common/LikesModal.vue'
import CommentList from '@/components/common/CommentList.vue'
import { formatContent, formatTime } from '@/utils/formatContent'
import { isAlbumVideo, albumPhotoThumb, albumVideoSrc } from '@/utils/albumPhoto'
import type { Album, AlbumIndex, Photo, Comment } from '@/types'

const props = withDefaults(defineProps<{
  modelValue: boolean
  album: Album | null
  index: AlbumIndex | null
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

/** 照片加载失败状态：按索引跟踪，文件缺失时显示「无图」占位符 */
const photoErrors = ref<Record<number, boolean>>({})

const titleText = computed(() => {
  const name = props.album?.name || props.index?.name || '相册'
  const time = formatTime(props.album?.createdAt || props.index?.createdAt || 0)
  return time ? `${name} · ${time.substring(0, 10)}` : name
})

const displayTitle = computed(() => props.album?.name || props.index?.name || '未命名相册')
const displayCategory = computed(() => props.album?.category || props.index?.category || '')
const modifyTimeText = computed(() => formatTime(props.album?.updatedAt || props.index?.updatedAt || 0))

const photoList = computed<Photo[]>(() => props.album?.photos || [])

/** 无权限相册（未备份） */
const isNoAccess = computed(() => props.index?.noAccess === true || props.album?.noAccess === true)
/** 空相册：有权限但 0 张照片 */
const isEmptyAlbum = computed(() => !isNoAccess.value && photoList.value.length === 0)

// ============ 分批渲染（大相册性能优化） ============
const BATCH = 120
const visibleCount = ref(BATCH)
const hasMore = computed(() => visibleCount.value < photoList.value.length)

interface PhotoMedia {
  index: number
  photo: Photo
  isVideo: boolean
  src: string
  videoSrc: string
}

const mediaList = computed<PhotoMedia[]>(() => {
  const list = photoList.value
  const end = Math.min(visibleCount.value, list.length)
  const out: PhotoMedia[] = []
  for (let i = 0; i < end; i++) {
    const p = list[i]
    out.push({
      index: i,
      photo: p,
      isVideo: isAlbumVideo(p),
      src: albumPhotoThumb(p),
      videoSrc: albumVideoSrc(p)
    })
  }
  return out
})

function loadMore() {
  if (hasMore.value) {
    visibleCount.value += BATCH
  }
}

const sentinelEl = ref<HTMLElement | null>(null)
let observer: IntersectionObserver | null = null

function setupObserver() {
  observer?.disconnect()
  observer = null
  if (!sentinelEl.value || !hasMore.value) return
  observer = new IntersectionObserver(entries => {
    if (entries.some(e => e.isIntersecting)) {
      loadMore()
      nextTick(() => observer?.disconnect())
      nextTick(setupObserver)
    }
  }, { rootMargin: '600px 0px' })
  observer.observe(sentinelEl.value)
}

onBeforeUnmount(() => {
  observer?.disconnect()
})

const comments = computed<Comment[]>(() => props.album?.comments || [])
const commentCount = computed(() => props.album?.commentCount ?? comments.value.length)

const likeList = computed(() => props.album?.likes || [])
const likeCount = computed(() => props.album?.likeCount ?? likeList.value.length)

// ============ 内嵌媒体预览（公共查看器：缩放 / 左右切换） ============
const previewIndex = ref(-1)

/** 预览条目：整册照片预计算为查看器条目，左右切换可跨分批渲染边界 */
const viewerItems = computed<MediaItem[]>(() =>
  photoList.value.map((p, i): MediaItem => {
    const video = isAlbumVideo(p)
    return {
      src: video ? albumVideoSrc(p) : albumPhotoThumb(p),
      thumb: albumPhotoThumb(p),
      caption: p.name || `照片 ${i + 1}`,
      type: video ? 'video' : 'image'
    }
  })
)

function previewPhoto(item: PhotoMedia) {
  const src = item.isVideo ? item.videoSrc : item.src
  if (!src) return
  previewIndex.value = item.index
}

function closePreview() {
  previewIndex.value = -1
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
  closePreview()
  emit('close')
}

watch([visible, () => photoList.value.length], ([v]) => {
  if (v) {
    visibleCount.value = BATCH
    photoErrors.value = {}
    nextTick(setupObserver)
  } else {
    observer?.disconnect()
    likesVisible.value = false
    closePreview()
    photoErrors.value = {}
  }
})
</script>

<style scoped>
/* 未备份 / 空相册说明块（v5.4：消除「无图」歧义） */
.album-notice {
  display: flex;
  flex-direction: column;
  gap: var(--sp-1);
  padding: var(--sp-2) var(--sp-3);
  border: var(--line-1);
  background: var(--paper);
}

.album-notice-noaccess {
  border: 1px dashed var(--ink-muted);
  background:
    repeating-linear-gradient(
      -45deg,
      transparent 0 12px,
      rgba(138, 129, 114, 0.08) 12px 13px
    ),
    var(--paper);
}

.notice-seal {
  align-self: flex-start;
  padding: 2px 10px 2px 13px;
  border: 2px solid var(--vermilion);
  font-family: var(--font-serif-cn);
  font-size: 0.86rem;
  font-weight: 700;
  letter-spacing: 0.25em;
  color: var(--vermilion);
  transform: rotate(-3deg);
}

.notice-seal-plain {
  color: var(--ink-muted);
  border-color: var(--ink-muted);
}

.notice-text {
  margin: 0;
  max-width: 74ch;
  font-family: var(--font-serif-cn);
  font-size: 0.94rem;
  line-height: 1.8;
  color: var(--ink);
}

.notice-sub {
  margin: 0;
  max-width: 74ch;
  font-family: var(--font-mono);
  font-size: 0.66rem;
  line-height: 1.7;
  color: var(--ink-muted);
}

/* 照片网格：CSS Grid 自适应 */
.photo-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
  gap: var(--sp-1);
}

/* 分批加载哨兵：占位触发 IntersectionObserver */
.grid-sentinel {
  height: 1px;
}

.photo-cell {
  display: block;
  padding: 0;
  aspect-ratio: 1;
  overflow: hidden;
  border: var(--line-1);
  background: var(--paper);
  cursor: pointer;
  transition: border-color var(--dur-1) var(--ease-out);
}

.photo-cell:hover {
  border-color: var(--vermilion);
}

.photo-cell img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

/* 视频角标 */
.photo-cell-video {
  position: relative;
}

.photo-video-badge {
  position: absolute;
  left: 50%;
  bottom: 6px;
  transform: translateX(-50%);
  padding: 2px 8px;
  background: rgba(33, 29, 23, 0.78);
  color: var(--paper);
  font-family: var(--font-mono);
  font-size: 0.62rem;
  line-height: 1.5;
  letter-spacing: 0.08em;
  border-radius: var(--radius);
  white-space: nowrap;
  pointer-events: none;
}

.photo-placeholder {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  font-family: var(--font-mono);
  font-size: 0.68rem;
  color: var(--ink-muted);
}

@media (max-width: 720px) {
  .album-notice {
    padding: var(--sp-2);
  }
  .photo-grid {
    grid-template-columns: repeat(auto-fill, minmax(90px, 1fr));
  }
}
</style>
