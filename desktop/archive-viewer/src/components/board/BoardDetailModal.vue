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
        <span class="meta">{{ formatTime(board.createdAt) || formatTime(index?.createdAt || 0) || '——' }}</span>
        <span class="meta">№ {{ board.author.uin || '——' }}</span>
        <span v-if="board.secret" class="meta meta-tag">私密</span>
      </div>

      <!-- 留言人信息 -->
      <div class="board-head">
        <div class="board-name">{{ personName(board.author, '匿名') }}</div>
        <a
          v-if="board.author.uin"
          class="board-link"
          :href="`https://user.qzone.qq.com/${board.author.uin}`"
          target="_blank"
          rel="noopener"
        >
          访问主页 →
        </a>
      </div>

      <!-- 留言正文（v2 明文 HTML，本地引用已为档案根相对路径） -->
      <div
        v-if="board.contentHtml"
        class="detail-text board-content"
        v-html="resolvedHtml"
      ></div>
      <div v-else class="empty-tip">（无留言内容）</div>

      <!-- 回复列表（含头像与嵌套回复） -->
      <CommentList :comments="replies" title="回复" />
    </DetailSheet>
  </ModalDialog>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import ModalDialog from '@/components/common/ModalDialog.vue'
import DetailSheet from '@/components/common/DetailSheet.vue'
import CommentList from '@/components/common/CommentList.vue'
import { formatTime, rewriteHtmlUrls } from '@/utils/formatContent'
import { personName } from '@/utils/people'
import type { Board, BoardIndex, Comment } from '@/types'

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

const titleText = computed(() => {
  const name = personName(props.board?.author, '') || personName(props.index?.author, '留言')
  const time = props.board
    ? (formatTime(props.board.createdAt) || formatTime(props.index?.createdAt || 0))
    : formatTime(props.index?.createdAt || 0)
  return time ? `${name} · ${time.substring(0, 10)}` : name
})

const replies = computed<Comment[]>(() => props.board?.replies || [])

/** 正文 HTML：本地相对引用改写为 SPA 可访问路径 */
const resolvedHtml = computed(() => rewriteHtmlUrls(props.board?.contentHtml || ''))

function handleClose() {
  emit('close')
}
</script>
