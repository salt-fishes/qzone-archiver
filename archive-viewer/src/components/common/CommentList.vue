<template>
  <section v-if="comments.length" class="detail-section comment-section">
    <h4 class="section-title">{{ title }} · {{ headingCount }}</h4>
    <ul class="comment-list">
      <li v-for="(c, i) in comments" :key="commentKey(c, i)" class="comment-item">
        <div class="comment-head">
          <span class="comment-avatar" aria-hidden="true">
            <span class="comment-avatar-fallback">{{ initialOf(c) }}</span>
            <img
              v-if="avatarUrl(c)"
              :src="avatarUrl(c)"
              :data-fallback="avatarFallback(c)"
              :alt="name(c)"
              loading="lazy"
              decoding="async"
              @error="onAvatarError"
            />
          </span>
          <a
            v-if="commentAuthorUin(c)"
            class="comment-name"
            :href="`https://user.qzone.qq.com/${commentAuthorUin(c)}`"
            target="_blank"
            rel="noopener"
          >
            {{ name(c) }}
          </a>
          <span v-else class="comment-name">{{ name(c) }}</span>
          <span v-if="c.createdAt" class="comment-time">{{ formatTime(c.createdAt) }}</span>
        </div>
        <div class="comment-content" v-html="formatContent(c.content || '', { plainMentions: true })"></div>
        <MediaGrid
          v-if="commentImages(c).length"
          :media-items="commentImages(c)"
          class="comment-media"
        />

        <!-- 二级回复 -->
        <ul v-if="c.replies?.length" class="reply-list">
          <li v-for="(r, j) in c.replies" :key="`r-${i}-${j}`" class="reply-item">
            <span class="reply-arrow">↳</span>
            <div class="reply-body">
              <div class="reply-head">
                <span class="comment-avatar small" aria-hidden="true">
                  <span class="comment-avatar-fallback">{{ initialOf(r) }}</span>
                  <img
                    v-if="avatarUrl(r)"
                    :src="avatarUrl(r)"
                    :data-fallback="avatarFallback(r)"
                    :alt="name(r)"
                    loading="lazy"
                    decoding="async"
                    @error="onAvatarError"
                  />
                </span>
                <a
                  v-if="commentAuthorUin(r)"
                  class="reply-name"
                  :href="`https://user.qzone.qq.com/${commentAuthorUin(r)}`"
                  target="_blank"
                  rel="noopener"
                >
                  {{ name(r) }}
                </a>
                <span v-else class="reply-name">{{ name(r) }}</span>
                <span v-if="r.createdAt" class="reply-time">{{ formatTime(r.createdAt) }}</span>
              </div>
              <div class="reply-content" v-html="formatContent(r.content || '', { plainMentions: true })"></div>
              <MediaGrid
                v-if="commentImages(r).length"
                :media-items="commentImages(r)"
                class="comment-media"
              />
            </div>
          </li>
        </ul>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import MediaGrid from './MediaGrid.vue'
import type { MediaItem } from './MediaViewer.vue'
import { formatContent, formatTime, mediaUrl } from '@/utils/formatContent'
import {
  commentAuthorName,
  commentAuthorUin,
  personAvatarFallback,
  personAvatarUrl
} from '@/utils/people'
import type { Comment } from '@/types'

const props = withDefaults(defineProps<{
  comments: Comment[]
  title?: string
  count?: number
}>(), {
  title: '评论'
})

const headingCount = computed(() => props.count ?? props.comments.length)

function name(c: Comment): string {
  return commentAuthorName(c)
}

function initialOf(c: Comment): string {
  return (name(c) || '?').slice(0, 1)
}

function avatarUrl(c: Comment): string {
  return personAvatarUrl(c.author)
}

function avatarFallback(c: Comment): string {
  return personAvatarFallback(c.author)
}

function onAvatarError(e: Event) {
  const img = e.target as HTMLImageElement | null
  if (!img) return
  const fallback = img.dataset.fallback || ''
  if (fallback && img.dataset.fallbackTried !== '1') {
    img.dataset.fallbackTried = '1'
    if (img.src !== fallback) {
      img.src = fallback
      return
    }
  }
  img.style.display = 'none'
}

function commentImages(c: Comment): MediaItem[] {
  if (!c.images || !c.images.length) return []
  return c.images.map((p) => {
    const src = mediaUrl(p)
    return src ? { src, thumb: src, type: 'image' as const } : null
  }).filter(Boolean) as MediaItem[]
}

function commentKey(c: Comment, i: number): string {
  return c.id ? String(c.id) : `c-${i}`
}
</script>

<style scoped>
.comment-avatar {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  border: var(--line-1);
  overflow: hidden;
  background: var(--paper-3);
}

.comment-avatar.small {
  width: 20px;
  height: 20px;
}

.comment-avatar-fallback {
  font-family: var(--font-display);
  font-size: 0.68rem;
  line-height: 1;
  color: var(--ink-muted);
}

.comment-avatar.small .comment-avatar-fallback {
  font-size: 0.6rem;
}

.comment-avatar img {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.comment-name,
.reply-name {
  border-bottom: none;
  text-decoration: none;
}

.comment-name:hover,
.reply-name:hover {
  border-bottom: none;
  text-decoration: none;
}
</style>
