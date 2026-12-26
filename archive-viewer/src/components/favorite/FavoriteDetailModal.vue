<template>
  <ModalDialog
    v-model="visible"
    :title="titleText"
    kicker="Favorite"
    size="lg"
    @close="handleClose"
  >
    <div v-if="loading" class="loading-tip">正在加载收藏详情…</div>
    <div v-else-if="!favorite" class="empty-tip">收藏数据未找到</div>
    <DetailSheet v-else>
      <!-- 元数据栏 -->
      <div class="detail-meta">
        <span class="meta">{{ formatTime(favorite.createdAt) || formatTime(index?.createdAt || 0) || '——' }}</span>
        <span class="meta meta-tag">{{ typeLabel }}</span>
        <span v-if="favorite.userAgent" class="meta meta-ua" :title="favorite.userAgent">{{ favorite.userAgent }}</span>
      </div>

      <!-- 源作者信息块 -->
      <div class="favorite-head">
        <div class="favorite-name">{{ authorName || '匿名' }}</div>
        <a
          v-if="authorUin"
          class="favorite-link"
          :href="`https://user.qzone.qq.com/${authorUin}`"
          target="_blank"
          rel="noopener"
        >
          访问主页 →
        </a>
      </div>

      <!-- 标题（若有） -->
      <h3 v-if="favorite.title" class="detail-title" v-html="formatContent(favorite.title)"></h3>

      <!-- 摘要 -->
      <div
        v-if="favorite.summary"
        class="detail-abstract"
        v-html="formatContent(favorite.summary)"
      ></div>

      <!-- 转发理由（说说/分享的转发场景） -->
      <blockquote
        v-if="favorite.reason"
        class="detail-quote"
        v-html="formatContent(favorite.reason)"
      ></blockquote>

      <!-- 说说正文（type=5 的 detail_shuoshuo_info.content） -->
      <div
        v-if="favorite.body"
        class="detail-text"
        v-html="formatContent(favorite.body)"
      ></div>

      <!-- 网页信息（type=1） -->
      <div v-if="favorite.webUrl" class="detail-web">
        <span class="meta-label">原网页：</span>
        <a :href="favorite.webUrl" class="detail-link" target="_blank" rel="noopener">{{ favorite.webUrl }}</a>
      </div>

      <!-- 分享链接（type=7） -->
      <div v-if="favorite.shareUrl" class="detail-share">
        <span class="meta-label">分享链接：</span>
        <a :href="favorite.shareUrl" class="detail-link" target="_blank" rel="noopener">{{ favorite.shareUrl }}</a>
      </div>

      <!-- 媒体网格 -->
      <MediaGrid
        v-if="mediaItems.length"
        :media-items="mediaItems"
        class="detail-media"
      />

      <!-- 音频列表 -->
      <section v-if="audios.length" class="detail-section">
        <h4 class="section-title">音频 · {{ audios.length }}</h4>
        <ul class="audio-list">
          <li v-for="(audio, i) in audios" :key="`a-${i}`" class="audio-item">
            <span class="audio-icon">♪</span>
            <a
              v-if="audioSrc(audio)"
              :href="audioSrc(audio)"
              class="audio-link"
              target="_blank"
              rel="noopener"
            >
              {{ audio.title || '播放音频' }}
            </a>
            <span v-else class="audio-name">{{ audio.title || '音频文件' }}</span>
          </li>
        </ul>
      </section>

      <!-- 原始链接（日志/相册等的关联链接） -->
      <div v-if="favorite.originalUrl" class="detail-original">
        <span class="meta-label">查看原文：</span>
        <a :href="favorite.originalUrl" class="detail-link" target="_blank" rel="noopener">{{ favorite.originalUrl }}</a>
      </div>

      <!-- 空内容提示 -->
      <div
        v-if="!hasContent"
        class="empty-tip"
      >
        该收藏未关联具体内容（可能是文本/相片类收藏，仅保留元数据）。
      </div>
    </DetailSheet>
  </ModalDialog>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import ModalDialog from '@/components/common/ModalDialog.vue'
import DetailSheet from '@/components/common/DetailSheet.vue'
import MediaGrid from '@/components/common/MediaGrid.vue'
import type { MediaItem } from '@/components/common/MediaViewer.vue'
import { formatContent, formatTime, mediaUrl } from '@/utils/formatContent'
import { personName, personUin } from '@/utils/people'
import type { Favorite, FavoriteIndex, AudioRef } from '@/types'

const props = withDefaults(defineProps<{
  modelValue: boolean
  favorite: Favorite | null
  index: FavoriteIndex | null
  loading?: boolean
}>(), {
  loading: false
})

const emit = defineEmits<{ 'update:modelValue': [boolean]; close: [] }>()

const visible = computed({
  get: () => props.modelValue,
  set: v => emit('update:modelValue', v)
})

const authorName = computed(() => {
  const f = props.favorite
  if (!f) return personName(props.index?.author, '')
  return personName(f.author, '') || personName(props.index?.author, '')
})

const authorUin = computed(() => {
  const f = props.favorite
  if (f) return personUin(f.author) || personUin(props.index?.author)
  return personUin(props.index?.author)
})

const titleText = computed(() => {
  const name = authorName.value || '收藏'
  const time = props.favorite
    ? (formatTime(props.favorite.createdAt) || formatTime(props.index?.createdAt || 0))
    : formatTime(props.index?.createdAt || 0)
  return time ? `${name} · ${time.substring(0, 10)}` : name
})

const typeLabel = computed(() => props.favorite?.typeLabel || props.index?.typeLabel || '未知')

// 媒体项（配图 + 视频，合并给 MediaGrid）
const mediaItems = computed<MediaItem[]>(() => {
  const f = props.favorite
  if (!f) return []
  const items: MediaItem[] = []
  for (const p of f.images || []) {
    const src = mediaUrl(p)
    if (!src) continue
    items.push({ src, thumb: src, type: 'image' as const })
  }
  for (const v of f.videos || []) {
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

const audios = computed<AudioRef[]>(() => props.favorite?.audios || [])

function audioSrc(audio: AudioRef): string {
  return mediaUrl(audio.source)
}

// 是否有实质内容
const hasContent = computed(() => {
  const f = props.favorite
  if (!f) return false
  return !!(
    f.title ||
    f.summary ||
    f.reason ||
    f.body ||
    f.webUrl ||
    f.shareUrl ||
    f.originalUrl ||
    mediaItems.value.length ||
    audios.value.length
  )
})

function handleClose() {
  emit('close')
}
</script>

<style scoped>
.detail-web,
.detail-share,
.detail-original {
  padding: var(--sp-1) var(--sp-2);
  border: var(--line-1);
  background: var(--paper);
  font-family: var(--font-mono);
  font-size: 0.72rem;
  line-height: 1.7;
  color: var(--ink-muted);
  word-break: break-all;
}

.meta-label {
  color: var(--ink-muted);
  letter-spacing: 0.1em;
  margin-right: var(--sp-1);
}

.detail-link {
  color: var(--vermilion);
  border-bottom: none;
}

.detail-link:hover {
  text-decoration: underline;
}

.audio-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--sp-1);
}

.audio-item {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
  padding: var(--sp-1) var(--sp-2);
  border: var(--line-1);
  background: var(--paper);
}

.audio-icon {
  flex: none;
  color: var(--vermilion);
  font-size: 1rem;
}

.audio-link,
.audio-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--font-mono);
  font-size: 0.78rem;
  color: var(--ink);
  border-bottom: none;
}

.audio-link:hover {
  color: var(--vermilion);
}

@media (max-width: 720px) {
  .detail-web,
  .detail-share,
  .detail-original {
    font-size: 0.68rem;
  }
}
</style>
