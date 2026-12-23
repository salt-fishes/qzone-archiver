<template>
  <ModalDialog
    v-model="visible"
    :title="titleText"
    kicker="Board"
    size="lg"
    @close="handleClose"
  >
    <div v-if="loading" class="loading-tip">正在加载留言详情…</div>
    <div v-else-if="!board" class="empty-tip">留言数据未找到</div>
    <DetailSheet v-else>
      <!-- 元数据栏 -->
      <div class="detail-meta">
        <span class="meta">{{ index?.time || boardTimeText(board.pubtime) }}</span>
        <span class="meta">№ {{ board.uin }}</span>
        <span v-if="board.secret == 1" class="meta meta-tag">私密</span>
      </div>

      <!-- 留言人信息 -->
      <div class="board-head">
        <div class="board-name">{{ board.nickname || '匿名' }}</div>
        <a
          v-if="board.uin"
          class="board-link"
          :href="`https://user.qzone.qq.com/${board.uin}`"
          target="_blank"
          rel="noopener"
        >
          访问主页 →
        </a>
      </div>

      <!-- 留言正文（HTML 已含本地图片路径，需重写为 SPA 可访问路径） -->
      <div
        v-if="board.htmlContent"
        class="detail-text board-content"
        v-html="resolvedHtml"
      ></div>
      <div v-else class="empty-tip">（无留言内容）</div>

      <!-- 二级回复列表 -->
      <section v-if="replies.length" class="detail-section">
        <h4 class="section-title">回复 · {{ replies.length }}</h4>
        <ul class="reply-list">
          <li v-for="(reply, i) in replies" :key="`r-${i}`" class="reply-item">
            <span class="reply-arrow">↳</span>
            <div class="reply-body">
              <div class="reply-head">
                <a
                  v-if="reply.uin"
                  class="reply-name"
                  :href="`https://user.qzone.qq.com/${reply.uin}`"
                  target="_blank"
                  rel="noopener"
                >
                  {{ reply.name || reply.uin }}
                </a>
                <span v-else class="reply-name">{{ reply.name || '匿名' }}</span>
                <span v-if="reply.time" class="reply-time">{{ formatUnixTime(reply.time) }}</span>
              </div>
              <div class="reply-content" v-html="formatContent(reply.content || '')"></div>
            </div>
          </li>
        </ul>
      </section>
    </DetailSheet>
  </ModalDialog>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import ModalDialog from '@/components/common/ModalDialog.vue'
import DetailSheet from '@/components/common/DetailSheet.vue'
import { formatContent, formatUnixTime, resolveModulePath } from '@/utils/formatContent'
import type { Board, BoardIndex, BoardReply } from '@/types'

const props = withDefaults(defineProps<{
  modelValue: boolean
  board: Board | null
  index: BoardIndex | null
  loading?: boolean
}>(), {
  loading: false
})

const emit = defineEmits<{ 'update:modelValue': [boolean]; close: [] }>()

const visible = computed({
  get: () => props.modelValue,
  set: v => emit('update:modelValue', v)
})

/** 兼容新档案 unix 秒与旧档案日期字符串两种 pubtime */
function boardTimeText(pubtime: number | string | undefined): string {
  if (typeof pubtime === 'string' && pubtime.trim()) return pubtime
  return formatUnixTime(Number(pubtime) || 0)
}

const titleText = computed(() => {
  const name = props.index?.nickname || props.board?.nickname || '留言'
  const time = props.index?.time || (props.board ? boardTimeText(props.board.pubtime) : '')
  return time ? `${name} · ${time.substring(0, 10)}` : name
})

const replies = computed<BoardReply[]>(() => props.board?.replyList || [])

/**
 * 重写 htmlContent 中的图片相对路径，使其在 SPA 中可访问
 *
 * 扩展端 handerData 将 <img src> 改写为 'images/xxx'（相对模块根目录），
 * SPA 部署在 备份根/Common/spa/ 下，需要回退两级到 备份根/Boards/images/xxx
 */
const resolvedHtml = computed(() => {
  const html = props.board?.htmlContent || ''
  if (!html) return ''
  // 匹配 <img src="images/xxx"> 或 <img src='images/xxx'>，重写 src 为完整相对路径
  return html.replace(
    /(<img\b[^>]*\bsrc=["'])(images\/[^"']+)(["'])/gi,
    (_m, prefix: string, src: string, quote: string) =>
      prefix + resolveModulePath(src, 'Boards') + quote
  )
})

function handleClose() {
  emit('close')
}
</script>
