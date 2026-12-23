<template>
  <ModalDialog
    v-model="visible"
    :title="titleText"
    kicker="Comments"
    size="lg"
    @close="$emit('close')"
  >
    <div v-if="loading" class="loading-tip">加载中…</div>
    <div v-else-if="!comments.length" class="empty-tip">暂无评论</div>
    <ol v-else ref="commentTreeRef" class="comment-tree">
      <li v-for="(c, i) in comments" :key="commentKey(c, i)" class="comment-item">
        <!-- 一级评论 -->
        <div class="comment-level-1">
          <div class="comment-avatar">
            <img
              v-if="avatarUrl(c)"
              :src="avatarUrl(c)"
              :data-uin="uinOf(c) || ''"
              :alt="name(c)"
              loading="lazy"
              @error="onAvatarError"
            />
            <span v-else class="comment-avatar-placeholder">{{ (name(c) || '?')[0] }}</span>
          </div>
          <div class="comment-body">
            <div class="comment-meta">
              <span class="comment-name">{{ name(c) }}</span>
              <span v-if="uinOf(c)" class="comment-uin">№ {{ uinOf(c) }}</span>
              <span class="comment-time">{{ formatTime(c.createdAt) || '——' }}</span>
            </div>
            <div class="comment-text" v-html="formatContent(c.content || '（无内容）')"></div>
            <MediaGrid
              v-if="commentMedia(c).length"
              :media-items="commentMedia(c)"
              class="comment-media"
            />
          </div>
        </div>

        <!-- 二级回复 -->
        <ol v-if="c.replies && c.replies.length" class="comment-level-2">
          <li v-for="(r, j) in c.replies" :key="commentKey(r, j)" class="comment-reply">
            <div class="comment-avatar small">
              <img
                v-if="avatarUrl(r)"
                :src="avatarUrl(r)"
                :data-uin="uinOf(r) || ''"
                :alt="name(r)"
                loading="lazy"
                @error="onAvatarError"
              />
              <span v-else class="comment-avatar-placeholder">{{ (name(r) || '?')[0] }}</span>
            </div>
            <div class="comment-body">
              <div class="comment-meta">
                <span class="comment-name">{{ name(r) }}</span>
                <span v-if="uinOf(r)" class="comment-uin">№ {{ uinOf(r) }}</span>
                <span class="comment-time">{{ formatTime(r.createdAt) || '——' }}</span>
              </div>
              <div class="comment-text" v-html="formatContent(r.content || '（无内容）', { plainMentions: true })"></div>
              <MediaGrid
                v-if="commentMedia(r).length"
                :media-items="commentMedia(r)"
                class="comment-media"
              />
            </div>
          </li>
        </ol>
      </li>
    </ol>
    <template #footer>
      <span class="meta">共 {{ comments.length }} 条评论</span>
    </template>
  </ModalDialog>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import ModalDialog from './ModalDialog.vue'
import MediaGrid from './MediaGrid.vue'
import type { MediaItem } from './MediaViewer.vue'
import { formatContent, formatTime, mediaUrl, buildQzoneAvatarUrl } from '@/utils/formatContent'
import { commentAuthorName, commentAuthorUin, personAvatarUrl } from '@/utils/people'
import type { Comment, MediaRef } from '@/types'

const props = withDefaults(defineProps<{
  modelValue: boolean
  comments: Comment[]
  loading?: boolean
  count?: number
}>(), {
  loading: false
})

const emit = defineEmits<{ 'update:modelValue': [boolean]; close: [] }>()

const visible = computed({
  get: () => props.modelValue,
  set: v => emit('update:modelValue', v)
})

const titleText = computed(() => {
  const c = props.count ?? props.comments.length
  return `评论列表 · ${c}`
})

function name(c: Comment): string {
  return commentAuthorName(c)
}

function uinOf(c: Comment): string | undefined {
  return commentAuthorUin(c) || undefined
}

function avatarUrl(c: Comment): string {
  return personAvatarUrl(c.author)
}

function onAvatarError(e: Event) {
  const img = e.target as HTMLImageElement
  const src = img.src
  if (src.includes('qlogo') || src.startsWith('data:')) {
    // 在线头像也失败：隐藏，避免破图
    img.style.display = 'none'
    return
  }
  // 本地文件缺失 → 换成在线 qlogo 头像
  const uin = img.dataset?.uin || ''
  if (uin) img.src = buildQzoneAvatarUrl(uin)
  else img.style.display = 'none'
}

/** 评论配图（v2 MediaRef[]） */
function commentMedia(c: Comment): MediaItem[] {
  const refs: MediaRef[] = Array.isArray(c.images) ? c.images : []
  return refs.map(m => {
    const src = mediaUrl(m)
    return { src, thumb: src, type: 'image' as const }
  }).filter((m: MediaItem) => !!m.src)
}

function commentKey(c: Comment, i: number): string {
  return c.id ? String(c.id) : `k${i}`
}
</script>

<style scoped>
.comment-tree {
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
}

.comment-item {
  border-left: 2px solid var(--ink-muted);
  padding-left: 12px;
  padding-top: 4px;
  padding-bottom: 4px;
}

.comment-level-1 {
  display: grid;
  grid-template-columns: 32px 1fr;
  gap: 10px;
}

.comment-avatar {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  border: var(--rule);
  overflow: hidden;
  background: var(--paper-3);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.comment-avatar.small {
  width: 24px;
  height: 24px;
}

.comment-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.comment-avatar-placeholder {
  font-family: var(--font-display);
  font-size: 0.85rem;
  color: var(--ink-2);
}

.comment-body {
  min-width: 0;
}

.comment-meta {
  display: flex;
  align-items: center;
  gap: 4px 8px;
  margin-bottom: 2px;
  flex-wrap: wrap;
}

.comment-name {
  font-family: var(--font-serif-cn);
  font-weight: 600;
  font-size: 0.86rem;
  color: var(--ink);
}

.comment-uin,
.comment-time {
  font-family: var(--font-mono);
  font-size: 0.65rem;
  color: var(--ink-3);
}

.comment-text {
  font-family: var(--font-serif-cn);
  font-size: 0.92rem;
  line-height: 1.65;
  color: var(--ink);
  white-space: pre-wrap;
  word-break: break-word;
}

.comment-text :deep(.mention) {
  color: var(--indigo);
  border-bottom: 1px solid currentColor;
  font-weight: 500;
  text-decoration: none;
}

.comment-text :deep(.mention:hover) {
  color: var(--vermilion);
}

/* 二级评论的 @ 提及：纯文本样式，无跳转链接 */
.comment-text :deep(.mention-text) {
  color: var(--indigo);
  font-weight: 500;
}

.comment-text :deep(.emoticon) {
  display: inline-block;
  width: 24px;
  height: 24px;
  vertical-align: middle;
  margin: 0 1px;
  border: none;
}

.comment-media {
  margin-top: var(--sp-1);
}

/* 二级回复列表 */
.comment-level-2 {
  list-style: none;
  margin-top: var(--sp-1);
  margin-left: 42px;
  padding-left: 10px;
  border-left: var(--rule-dot);
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.comment-reply {
  display: grid;
  grid-template-columns: 24px 1fr;
  gap: 8px;
  padding: 4px 0;
  position: relative;
}

.comment-reply::before {
  content: '↳';
  position: absolute;
  left: -0.85rem;
  top: 0;
  font-family: var(--font-mono);
  color: var(--vermilion);
  font-size: 0.8rem;
}

.loading-tip,
.empty-tip {
  padding: var(--sp-5);
  text-align: center;
  font-family: var(--font-mono);
  font-size: 0.8rem;
  color: var(--ink-3);
}

@media (max-width: 600px) {
  .comment-level-1 {
    grid-template-columns: 28px 1fr;
    gap: 8px;
  }
  .comment-avatar {
    width: 28px;
    height: 28px;
  }
  .comment-level-2 {
    margin-left: 36px;
    padding-left: 8px;
  }
  /* 移动端扩大点击区域 */
  .comment-item {
    padding-left: 10px;
    padding-top: 8px;
    padding-bottom: 8px;
  }
  .comment-reply {
    padding: 4px 0;
    gap: 6px;
  }
  .comment-name {
    font-size: 0.9rem;
  }
  .comment-text {
    font-size: 0.92rem;
  }
  /* 二级回复头像稍大，避免误触 */
  .comment-avatar.small {
    width: 24px;
    height: 24px;
  }
}
</style>
