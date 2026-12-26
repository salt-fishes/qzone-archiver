<template>
  <article
    class="board-note"
    :class="{ clickable, 'is-secret': index.secret }"
    :role="clickable ? 'button' : undefined"
    :tabindex="clickable ? 0 : undefined"
    @click="handleClick"
    @keydown="onKeydown"
  >
    <span class="note-tape" aria-hidden="true"></span>

    <header class="note-head">
      <div class="note-who">
        <span class="note-avatar" aria-hidden="true">{{ avatarInitial }}</span>
        <div class="note-byline">
          <span class="note-name" :title="displayName || '匿名访客'">{{ displayName || '匿名访客' }}</span>
          <span class="note-meta">№ {{ index.author.uin || '——' }}</span>
        </div>
      </div>
      <div class="note-postmark" :title="timeText">
        <span class="postmark-day">{{ monthDay }}</span>
        <span class="postmark-ym">{{ yearText }}<template v-if="clockText"> · {{ clockText }}</template></span>
      </div>
    </header>

    <div class="note-body">
      <span v-if="index.secret" class="note-secret" title="私密留言，仅彼此可见">私密</span>
      <p
        class="note-text"
        :class="{ 'is-empty': !displayAbstract }"
        :title="displayAbstract || '（无内容）'"
      >{{ displayAbstract || '（无内容）' }}</p>
    </div>

    <footer class="note-foot">
      <span class="note-kind">留言</span>
      <span v-if="index.replyCount > 0" class="note-reply" title="回复数量">↳ 回复 {{ index.replyCount }}</span>
      <span v-if="clickable" class="note-cta">展信 →</span>
    </footer>
  </article>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { formatTime, stripFormatting } from '@/utils/formatContent'
import { personName } from '@/utils/people'
import type { BoardIndex } from '@/types'

/**
 * 留言簿纸笺卡片
 *
 * 留言页刻意不沿用通用的 ArchiveEntry 时间线条目：每则留言是夹在留言簿里的
 * 一页信笺——胶带、朱红页边线、横格纸、邮戳日期与落款。
 * 正文 3 行截断，点击 / 回车 / 空格展开详情。
 */
const props = withDefaults(defineProps<{
  index: BoardIndex
  clickable?: boolean
}>(), {
  clickable: true
})

const emit = defineEmits<{ open: [index: BoardIndex] }>()

const displayName = computed(() => stripFormatting(personName(props.index.author, '')))
const displayAbstract = computed(() => stripFormatting(props.index.summary || ''))

/** 落款私章用首字（空昵称回退「笺」） */
const avatarInitial = computed(() => {
  const name = displayName.value.trim()
  return name ? Array.from(name)[0] : '笺'
})

const timeText = computed(() => formatTime(props.index.createdAt))
const monthDay = computed(() => (timeText.value.length >= 10 ? timeText.value.substring(5, 10) : '——'))
const yearText = computed(() => timeText.value.substring(0, 4))
const clockText = computed(() => (timeText.value.length >= 16 ? timeText.value.substring(11, 16) : ''))

function handleClick() {
  if (props.clickable) emit('open', props.index)
}

function onKeydown(e: KeyboardEvent) {
  if (!props.clickable) return
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault()
    handleClick()
  }
}
</script>

<style scoped>
.board-note {
  --note-gutter: 32px;
  --note-rule: rgba(138, 129, 114, 0.1);
  position: relative;
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
  height: 100%;
  padding: var(--sp-3) var(--sp-3) var(--sp-2) calc(var(--note-gutter) + var(--sp-1));
  background-color: var(--paper-raised);
  background-image:
    linear-gradient(
      90deg,
      transparent 0,
      transparent calc(var(--note-gutter) - 1px),
      rgba(181, 67, 42, 0.24) calc(var(--note-gutter) - 1px),
      rgba(181, 67, 42, 0.24) var(--note-gutter),
      transparent var(--note-gutter)
    ),
    repeating-linear-gradient(
      180deg,
      transparent 0,
      transparent 35px,
      var(--note-rule) 35px,
      var(--note-rule) 36px
    );
  border: var(--line-1);
  border-radius: var(--radius);
  transition: transform var(--dur-1) var(--ease-out), box-shadow var(--dur-1) var(--ease-out),
    border-color var(--dur-1) var(--ease-out);
}

/* 信笺折角 */
.board-note::after {
  content: '';
  position: absolute;
  right: -1px;
  bottom: -1px;
  width: 14px;
  height: 14px;
  background: linear-gradient(135deg, transparent 0 48%, var(--paper-2) 50%);
  border-top: var(--line-1);
  border-left: var(--line-1);
  pointer-events: none;
}

.note-tape {
  position: absolute;
  top: -7px;
  left: 50%;
  width: 56px;
  height: 14px;
  transform: translateX(-50%) rotate(-1.5deg);
  background: rgba(214, 190, 126, 0.5);
  border-left: 1px dashed rgba(138, 129, 114, 0.45);
  border-right: 1px dashed rgba(138, 129, 114, 0.45);
  pointer-events: none;
}

.note-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--sp-2);
}

.note-who {
  display: flex;
  align-items: center;
  gap: var(--sp-1);
  min-width: 0;
}

/* 落款私章 */
.note-avatar {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border: 1px solid var(--vermilion);
  color: var(--vermilion);
  font-family: var(--font-serif-cn);
  font-size: 0.86rem;
  font-weight: 700;
  line-height: 1;
  transform: rotate(-2deg);
  transition: color var(--dur-1) var(--ease-out), border-color var(--dur-1) var(--ease-out);
}

.note-byline {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.note-name {
  max-width: 14em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--font-serif-cn);
  font-size: 0.98rem;
  font-weight: 600;
  line-height: 1.35;
  color: var(--ink);
}

.note-meta {
  font-family: var(--font-mono);
  font-size: 0.56rem;
  letter-spacing: 0.06em;
  line-height: 1.4;
  color: var(--ink-muted);
}

/* 邮戳日期 */
.note-postmark {
  flex: none;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1px;
  padding: 3px 8px;
  border: 1px dashed var(--ink-muted);
  background: var(--paper-raised);
  color: var(--ink-muted);
  font-family: var(--font-mono);
  transform: rotate(1.5deg);
}

.postmark-day {
  font-family: var(--font-display);
  font-size: 0.92rem;
  font-weight: 700;
  line-height: 1;
  letter-spacing: 0.04em;
  color: var(--ink);
}

.postmark-ym {
  font-size: 0.52rem;
  line-height: 1.4;
  letter-spacing: 0.04em;
  white-space: nowrap;
}

.note-body {
  position: relative;
  flex: 1;
  min-width: 0;
}

.note-secret {
  display: inline-block;
  margin-bottom: 4px;
  padding: 1px 6px;
  border: 1px solid var(--vermilion);
  color: var(--vermilion);
  font-family: var(--font-mono);
  font-size: 0.56rem;
  letter-spacing: 0.14em;
  line-height: 1.4;
  transform: rotate(-2deg);
}

.note-text {
  margin: 0;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font-family: var(--font-serif-cn);
  font-size: 0.93rem;
  line-height: 1.85;
  color: var(--ink);
}

.note-text.is-empty {
  color: var(--ink-3);
  font-style: italic;
}

.note-foot {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
  min-height: 20px;
  padding-top: var(--sp-1);
  padding-right: 12px;
  border-top: var(--rule-dot);
  font-family: var(--font-mono);
  font-size: 0.6rem;
  color: var(--ink-muted);
}

.note-kind {
  letter-spacing: 0.16em;
  color: var(--vermilion);
}

.note-reply {
  letter-spacing: 0.04em;
}

.note-cta {
  margin-left: auto;
  color: var(--vermilion);
  font-style: italic;
  letter-spacing: 0.08em;
  opacity: 0.65;
  transition: opacity var(--dur-1) var(--ease-out), transform var(--dur-1) var(--ease-out);
}

.board-note.clickable {
  cursor: pointer;
}

.board-note.clickable:hover {
  transform: translateY(-2px) rotate(0deg);
  border-color: var(--ink-muted);
  box-shadow: var(--shadow-raise);
}

.board-note.clickable:hover .note-avatar {
  border-color: var(--ink);
  color: var(--ink);
}

.board-note.clickable:hover .note-cta {
  opacity: 1;
  transform: translateX(3px);
}

.board-note.clickable:active {
  transform: translateY(1px) rotate(0deg);
  box-shadow: none;
  background-color: var(--paper);
}

.board-note.clickable:focus-visible {
  outline: 2px solid var(--vermilion);
  outline-offset: 2px;
}

@media (max-width: 600px) {
  .board-note {
    --note-gutter: 20px;
    padding: var(--sp-2) var(--sp-2) var(--sp-1) calc(var(--note-gutter) + var(--sp-1));
  }
  .note-text {
    -webkit-line-clamp: 4;
  }
}

@media (prefers-reduced-motion: reduce) {
  .board-note,
  .note-avatar,
  .note-cta {
    transition: none;
  }
}
</style>
