<template>
  <ModalDialog
    v-model="visible"
    :title="titleText"
    kicker="Visitor"
    size="md"
    @close="handleClose"
  >
    <div v-if="loading" class="loading-tip">正在加载访客详情…</div>
    <div v-else-if="!visitor" class="empty-tip">访客数据未找到</div>
    <DetailSheet v-else>
      <!-- 元数据栏 -->
      <div class="detail-meta">
        <span class="meta">{{ formatTime(visitor.visitedAt) || formatTime(index?.visitedAt || 0) || '——' }}</span>
        <span class="meta">№ {{ visitor.visitor.uin || '——' }}</span>
        <span v-if="visitor.hidden" class="meta meta-tag">隐身</span>
        <span v-if="visitor.superVip > 0" class="meta meta-tag meta-svip">SVIP</span>
        <span v-else-if="visitor.yellow > 0" class="meta meta-tag meta-yellow">黄钻</span>
      </div>

      <!-- 访客信息块 -->
      <div class="visitor-head">
        <div class="visitor-name">{{ displayName || '匿名访客' }}</div>
        <a
          v-if="visitor.visitor.uin"
          class="visitor-link"
          :href="`https://user.qzone.qq.com/${visitor.visitor.uin}`"
          target="_blank"
          rel="noopener"
        >
          访问主页 →
        </a>
      </div>

      <!-- 查看的内容 -->
      <section v-if="messages.length" class="visit-section">
        <h4 class="section-title">查看了说说 · {{ messages.length }}</h4>
        <ul class="visit-list">
          <li v-for="item in messages" :key="item.id" class="visit-item">
            <span class="visit-name" v-html="formatContent(item.title || '（无标题）')"></span>
            <a
              v-if="item.url"
              :href="item.url"
              class="visit-link"
              target="_blank"
              rel="noopener"
            >查看原文</a>
          </li>
        </ul>
      </section>

      <section v-if="blogs.length" class="visit-section">
        <h4 class="section-title">查看了日志 · {{ blogs.length }}</h4>
        <ul class="visit-list">
          <li v-for="item in blogs" :key="item.id" class="visit-item">
            <span class="visit-name" v-html="formatContent(item.title || '（无标题）')"></span>
            <a
              v-if="item.url"
              :href="item.url"
              class="visit-link"
              target="_blank"
              rel="noopener"
            >查看原文</a>
          </li>
        </ul>
      </section>

      <section v-if="photos.length" class="visit-section">
        <h4 class="section-title">查看了相册 · {{ photos.length }}</h4>
        <ul class="visit-list">
          <li v-for="item in photos" :key="item.id" class="visit-item">
            <span class="visit-name" v-html="formatContent(item.title || '（无标题）')"></span>
            <img
              v-if="mediaUrl(item.image)"
              class="visit-thumb"
              :src="mediaUrl(item.image)"
              :alt="item.title"
              loading="lazy"
            />
            <a
              v-if="item.url"
              :href="item.url"
              class="visit-link"
              target="_blank"
              rel="noopener"
            >查看原文</a>
          </li>
        </ul>
      </section>

      <section v-if="shares.length" class="visit-section">
        <h4 class="section-title">查看了分享 · {{ shares.length }}</h4>
        <ul class="visit-list">
          <li v-for="item in shares" :key="item.id" class="visit-item">
            <span class="visit-name" v-html="formatContent(item.title || '（无标题）')"></span>
            <a
              v-if="item.url"
              :href="item.url"
              class="visit-link"
              target="_blank"
              rel="noopener"
            >查看原文</a>
          </li>
        </ul>
      </section>

      <!-- 同期其他访客 -->
      <section v-if="coVisitors.length" class="visit-section">
        <h4 class="section-title">同期访问的访客 · {{ coVisitors.length }}</h4>
        <ul class="visit-list visit-list-inline">
          <li v-for="(item, i) in coVisitors" :key="`u-${item.person.uin}-${i}`" class="visit-inline">
            <span class="visit-name">{{ personName(item.person) || item.person.uin || '匿名' }}</span>
            <span class="visit-time">{{ formatTime(item.visitedAt) }}</span>
          </li>
        </ul>
      </section>

      <!-- 空内容提示 -->
      <div
        v-if="!messages.length && !blogs.length && !photos.length && !shares.length && !coVisitors.length"
        class="empty-tip"
      >
        该访客记录未关联查看的具体内容（可能是主页访问）。
      </div>
    </DetailSheet>
  </ModalDialog>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import ModalDialog from '@/components/common/ModalDialog.vue'
import DetailSheet from '@/components/common/DetailSheet.vue'
import { formatContent, formatTime, mediaUrl } from '@/utils/formatContent'
import { personName } from '@/utils/people'
import type { Visitor, VisitorIndex } from '@/types'

const props = withDefaults(defineProps<{
  modelValue: boolean
  visitor: Visitor | null
  index: VisitorIndex | null
  loading?: boolean
}>(), {
  loading: false
})

const emit = defineEmits<{ 'update:modelValue': [boolean]; close: [] }>()

const visible = computed({
  get: () => props.modelValue,
  set: v => emit('update:modelValue', v)
})

const displayName = computed(() => {
  const name = personName(props.visitor?.visitor, '')
  return name || personName(props.index?.visitor, '')
})

const titleText = computed(() => {
  const name = displayName.value || '访客'
  const time = props.visitor
    ? (formatTime(props.visitor.visitedAt) || formatTime(props.index?.visitedAt || 0))
    : formatTime(props.index?.visitedAt || 0)
  return time ? `${name} · ${time.substring(0, 10)}` : name
})

const messages = computed(() => props.visitor?.viewed.messages || [])
const blogs = computed(() => props.visitor?.viewed.blogs || [])
const photos = computed(() => props.visitor?.viewed.photos || [])
const shares = computed(() => props.visitor?.viewed.shares || [])
const coVisitors = computed(() => props.visitor?.coVisitors || [])

function handleClose() {
  emit('close')
}
</script>
