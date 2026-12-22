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
        <span class="meta">{{ index?.time || formatUnixTime(visitor.time) }}</span>
        <span class="meta">№ {{ visitor.uin }}</span>
        <span v-if="visitor.is_hide_visit === 1" class="meta meta-tag">隐身</span>
        <span v-if="visitor.supervip > 0" class="meta meta-tag meta-svip">SVIP</span>
        <span v-else-if="visitor.yellow > 0" class="meta meta-tag meta-yellow">黄钻</span>
      </div>

      <!-- 访客信息块 -->
      <div class="visitor-head">
        <div class="visitor-name">{{ index?.name || visitor.name || '匿名访客' }}</div>
        <a
          v-if="visitor.uin"
          class="visitor-link"
          :href="`https://user.qzone.qq.com/${visitor.uin}`"
          target="_blank"
          rel="noopener"
        >
          访问主页 →
        </a>
      </div>

      <!-- 查看的内容 -->
      <section v-if="shuoshuoes.length" class="visit-section">
        <h4 class="section-title">查看了说说 · {{ shuoshuoes.length }}</h4>
        <ul class="visit-list">
          <li v-for="item in shuoshuoes" :key="item.id" class="visit-item">
            <span class="visit-name" v-html="formatContent(item.name || '（无标题）')"></span>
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
          <li v-for="(item, i) in blogs" :key="`b-${i}`" class="visit-item">
            <span class="visit-name" v-html="formatContent(item.name || '（无标题）')"></span>
          </li>
        </ul>
      </section>

      <section v-if="photoes.length" class="visit-section">
        <h4 class="section-title">查看了相册 · {{ photoes.length }}</h4>
        <ul class="visit-list">
          <li v-for="(item, i) in photoes" :key="`p-${i}`" class="visit-item">
            <span class="visit-name" v-html="formatContent(item.name || '（无标题）')"></span>
            <img
              v-if="item.custom_filepath || item.custom_url"
              class="visit-thumb"
              :src="resolveModulePath(item.custom_filepath || item.custom_url || '', 'Visitors')"
              :alt="item.name"
              loading="lazy"
            />
          </li>
        </ul>
      </section>

      <section v-if="shares.length" class="visit-section">
        <h4 class="section-title">查看了分享 · {{ shares.length }}</h4>
        <ul class="visit-list">
          <li v-for="(item, i) in shares" :key="`s-${i}`" class="visit-item">
            <span class="visit-name" v-html="formatContent(item.name || '（无标题）')"></span>
          </li>
        </ul>
      </section>

      <!-- 同期其他访客 -->
      <section v-if="uins.length" class="visit-section">
        <h4 class="section-title">同期访问的访客 · {{ uins.length }}</h4>
        <ul class="visit-list visit-list-inline">
          <li v-for="(item, i) in uins" :key="`u-${i}`" class="visit-inline">
            <span class="visit-name">{{ item.name || '匿名' }}</span>
            <span class="visit-time">{{ formatUnixTime(item.time) }}</span>
          </li>
        </ul>
      </section>

      <!-- 空内容提示 -->
      <div
        v-if="!shuoshuoes.length && !blogs.length && !photoes.length && !shares.length && !uins.length"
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
import { formatContent, resolveModulePath, formatUnixTime } from '@/utils/formatContent'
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

const titleText = computed(() => {
  const name = props.index?.name || props.visitor?.name || '访客'
  const time = props.index?.time || (props.visitor ? formatUnixTime(props.visitor.time) : '')
  return time ? `${name} · ${time.substring(0, 10)}` : name
})

const shuoshuoes = computed(() => props.visitor?.shuoshuoes || [])
const blogs = computed(() => props.visitor?.blogs || [])
const photoes = computed(() => props.visitor?.photoes || [])
const shares = computed(() => props.visitor?.shares || [])
const uins = computed(() => props.visitor?.uins || [])

function handleClose() {
  emit('close')
}
</script>
