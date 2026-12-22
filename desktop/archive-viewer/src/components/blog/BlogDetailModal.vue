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
        <span class="meta">{{ index?.time || formatUnixTime(blog.pubTime || blog.pubtime || 0) }}</span>
        <span v-if="blog.category" class="meta meta-tag">{{ blog.category }}</span>
        <span class="meta">blogId {{ blog.blogId || blog.blogid }}</span>
      </div>

      <!-- 标题 -->
      <h3 class="detail-title">{{ displayTitle }}</h3>

      <!-- 配图（img 数组，本地路径优先） -->
      <MediaGrid
        v-if="blogImages.length"
        :media-items="blogImages"
        class="detail-media"
      />

      <!-- 正文：base64 编码的 HTML，解码后 v-html 渲染 -->
      <div
        v-if="decodedHtml"
        class="detail-text blog-content"
        v-html="decodedHtml"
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

      <!-- 评论树 -->
      <section v-if="comments.length" class="detail-section">
        <h4 class="section-title">评论 · {{ comments.length }}</h4>
        <ul class="comment-list">
          <li v-for="(c, i) in comments" :key="`c-${i}`" class="comment-item">
            <div class="comment-head">
              <a
                v-if="c.poster?.id"
                class="comment-name"
                :href="`https://user.qzone.qq.com/${c.poster.id}`"
                target="_blank"
                rel="noopener"
              >
                {{ c.poster.name || c.poster.id }}
              </a>
              <span v-else class="comment-name">{{ c.poster?.name || '匿名' }}</span>
              <span v-if="c.postTime" class="comment-time">{{ formatUnixTime(c.postTime) }}</span>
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
                    <a
                      v-if="r.poster?.id"
                      class="reply-name"
                      :href="`https://user.qzone.qq.com/${r.poster.id}`"
                      target="_blank"
                      rel="noopener"
                    >
                      {{ r.poster.name || r.poster.id }}
                    </a>
                    <span v-else class="reply-name">{{ r.poster?.name || '匿名' }}</span>
                    <span v-if="r.postTime" class="reply-time">{{ formatUnixTime(r.postTime) }}</span>
                  </div>
                  <div class="reply-content" v-html="formatContent(r.content || '', { plainMentions: true })"></div>
                </div>
              </li>
            </ul>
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
import { computed, ref, watch } from 'vue'
import ModalDialog from '@/components/common/ModalDialog.vue'
import DetailSheet from '@/components/common/DetailSheet.vue'
import MediaGrid from '@/components/common/MediaGrid.vue'
import type { MediaItem } from '@/components/common/MediaViewer.vue'
import LikesModal from '@/components/common/LikesModal.vue'
import { formatContent, formatUnixTime, resolveModulePath } from '@/utils/formatContent'
import type { Blog, BlogIndex, LikeItem, MediaImage } from '@/types'

const props = withDefaults(defineProps<{
  modelValue: boolean
  blog: Blog | null
  index: BlogIndex | null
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

const MODULE = 'Blogs'

const displayTitle = computed(() => props.blog?.custom_title || props.blog?.title || '未命名日志')

const titleText = computed(() => {
  const name = displayTitle.value
  const time = props.index?.time || (props.blog ? formatUnixTime(props.blog.pubTime || props.blog.pubtime || 0) : '')
  return time ? `${name} · ${time.substring(0, 10)}` : name
})

/**
 * 解码 base64 编码的 HTML 正文（custom_html 优先，回退 html）。
 * atob 输出二进制字符串，再用 TextDecoder 按 UTF-8 解码以正确还原中文。
 */
const decodedHtml = computed(() => {
  const b = props.blog
  if (!b) return ''
  const raw = b.custom_html || b.html || ''
  if (!raw) return ''
  try {
    const binary = atob(raw)
    const bytes = Uint8Array.from(binary, c => c.charCodeAt(0))
    return new TextDecoder('utf-8').decode(bytes)
  } catch (e) {
    console.warn('[BlogDetailModal] base64 解码失败，原样返回', e)
    return raw
  }
})

/** 日志配图（img 数组，优先本地 custom_filepath） */
const blogImages = computed<MediaItem[]>(() => {
  const imgs = props.blog?.img || []
  return imgs.map(p => buildMediaItem(p)).filter(Boolean) as MediaItem[]
})

const comments = computed<any[]>(() => props.blog?.comments || [])
const commentCount = computed(() => props.blog?.replynum || comments.value.length)

const likeList = computed<LikeItem[]>(() => props.blog?.likes || props.blog?.like?.list || [])
const likeCount = computed(() => props.blog?.like?.total || likeList.value.length)

function buildMediaItem(p: MediaImage): MediaItem | null {
  const local = p.custom_filepath ? resolveModulePath(p.custom_filepath, MODULE) : ''
  const src = local || p.custom_url || p.url1 || p.b_url || p.url || ''
  const thumb = local || p.s_url || p.url3 || p.smallurl || p.b_url || p.url1 || p.url || ''
  if (!src || !thumb) return null
  return {
    src,
    thumb,
    type: 'image' as const
  }
}

function commentImages(c: any): MediaItem[] {
  if (!c.pic || !c.pic.length) return []
  return c.pic.map((p: MediaImage) => buildMediaItem(p)).filter(Boolean) as MediaItem[]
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
