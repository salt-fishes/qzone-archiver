<template>
  <article class="archive-entry" :class="{ clickable }" @click="handleClick">
    <!-- 时间戳列（由 time 自动派生）：月日为主、年·时为辅——
         年份已由分段头（二〇二六年）承载，卡内不重复做视觉主角 -->
    <div class="entry-date">
      <div class="entry-md">{{ mdText }}</div>
      <div class="entry-sub"><span>{{ yearText }}</span><span v-if="timeText">{{ timeText }}</span></div>
      <div v-if="$slots.tag" class="entry-tag"><slot name="tag" /></div>
    </div>

    <!-- 主体 -->
    <div class="entry-body">
      <!-- 头部：编号、标签等（具名插槽） -->
      <div v-if="$slots.head" class="entry-head">
        <slot name="head" />
      </div>

      <!-- 默认插槽：正文、摘要等 -->
      <slot />

      <!-- 互动数据（具名插槽） -->
      <div v-if="$slots.stats" class="entry-stats">
        <slot name="stats" />
      </div>
    </div>
  </article>
</template>

<script setup lang="ts">
import { computed } from 'vue'

/**
 * 通用归档卡片布局
 *
 * 提供所有模块卡片共享的「时间戳列 + entry-body 容器 + 头部/正文/统计」结构，
 * 以及配套的 archive-entry/entry-date/entry-body/entry-stats 等样式。
 * 各模块 Card 只需关注字段渲染，样式自动复用。
 *
 * 调用示例：
 *   <ArchiveEntry :time="item.time" :clickable="true" @click="onOpen">
 *     <template #head>
 *       <span class="entry-num">№ {{ item.tid }}</span>
 *     </template>
 *     <p class="entry-text">{{ title }}</p>
 *     <template #stats>
 *       <span class="entry-stat active">
 *         <span class="entry-stat-icon">♡</span>
 *         <span class="entry-stat-num">{{ likeCount }}</span>
 *       </span>
 *     </template>
 *   </ArchiveEntry>
 */
const props = withDefaults(defineProps<{
  /** 已格式化时间字符串 'YYYY-MM-DD HH:mm:ss'，自动派生为年/月日/时分三段 */
  time?: string
  /** 是否可点击（true 时显示 hover 效果与 cursor: pointer） */
  clickable?: boolean
}>(), {
  time: '',
  clickable: true
})

const emit = defineEmits<{ click: [] }>()

const yearText = computed(() => (props.time || '').substring(0, 4) || '——')
const mdText = computed(() => {
  const t = props.time || ''
  return t.length >= 10 ? t.substring(5, 10) : ''
})
const timeText = computed(() => {
  const t = props.time || ''
  return t.length >= 16 ? t.substring(11, 16) : ''
})

function handleClick() {
  if (props.clickable) emit('click')
}
</script>

<style scoped>
.archive-entry {
  display: grid;
  /* 收缩单条左侧占用：56px 日期列 + 16px 间距 + 8px 正文左距（原 64 + 24 + 16） */
  grid-template-columns: 56px 1fr;
  gap: var(--sp-2);
  padding: var(--sp-3) var(--sp-2);
  border-bottom: var(--rule-dot);
  position: relative;
  transition: background var(--dur-1) var(--ease-out), transform var(--dur-1) var(--ease-out),
    box-shadow var(--dur-1) var(--ease-out), border-color var(--dur-1) var(--ease-out);
}

/* 流式行悬停：行语义——纸亮底 + 左缘朱砂竖线（v5.2 流式重设计），
   不做卡片浮起（阅读流里逐行浮起是噪音）；网格密度由 vl-grid-cell 承载无此态 */
.archive-entry::before {
  content: '';
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 2px;
  background: var(--vermilion);
  transform: scaleY(0);
  transition: transform var(--dur-1) var(--ease-out);
  pointer-events: none;
}

.archive-entry.clickable { cursor: pointer; }

.archive-entry.clickable:hover { background: var(--paper-raised); }

.archive-entry.clickable:hover::before { transform: scaleY(1); }

.archive-entry.clickable:active { background: rgba(181, 67, 42, 0.05); }

/* 网格密度下的档案卡恢复「卡语义」：独立纸卡 + 浮起 + 卡顶墨线自左划入
   （行语义只属于流式阅读流；网格里每一格是一张卡） */
:global(.vl-grid .archive-entry) {
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
  height: 100%;
  padding: var(--sp-3);
  border: var(--line-1);
  background: var(--paper-raised);
}

:global(.vl-grid .archive-entry .entry-date) {
  display: flex;
  flex-direction: row;
  align-items: baseline;
  gap: var(--sp-1);
  text-align: left;
  padding: 0 0 var(--sp-1);
  border-right: none;
  border-bottom: var(--rule-dot);
}

:global(.vl-grid .archive-entry .entry-tag) {
  flex-direction: row;
  align-items: center;
  margin-top: 0;
  margin-left: 0;
}

:global(.vl-grid .archive-entry .entry-md) {
  font-size: 0.78rem;
  letter-spacing: 0.06em;
}

:global(.vl-grid .archive-entry .entry-sub) {
  flex-direction: row;
  gap: var(--sp-1);
  margin-top: 0;
  margin-left: auto;
}

:global(.vl-grid .archive-entry .entry-body) {
  flex: 1;
  display: flex;
  flex-direction: column;
  padding-left: 0;
}

:global(.vl-grid .archive-entry .entry-text) {
  white-space: normal;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  margin-bottom: var(--sp-1);
}

:global(.vl-grid .archive-entry .entry-thumb) {
  width: 72px;
  height: 72px;
}

:global(.vl-grid .archive-entry .entry-stats) {
  margin-top: auto;
  padding-top: var(--sp-2);
}

:global(.vl-grid .archive-entry.clickable::before) {
  top: -1px;
  right: 0;
  bottom: auto;
  width: auto;
  height: 2px;
  background: var(--ink);
  transform: scaleX(0);
  transform-origin: left center;
}

:global(.vl-grid .archive-entry.clickable:hover) {
  border-color: var(--ink-muted);
  transform: translateY(-2px);
  box-shadow: var(--shadow-raise);
}

:global(.vl-grid .archive-entry.clickable:hover::before) { transform: scaleX(1); }

:global(.vl-grid .archive-entry.clickable:active) {
  background: var(--paper-raised);
  transform: translateY(1px);
  box-shadow: none;
}

.archive-entry.clickable:focus-visible {
  outline: 2px solid var(--vermilion);
  outline-offset: -2px;
}

.entry-date {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  min-width: 0;
  font-family: var(--font-mono);
  text-align: right;
  padding-right: var(--sp-1);
  border-right: var(--line-1);
}

.entry-md {
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--ink);
  line-height: 1.4;
  letter-spacing: 0.04em;
  white-space: nowrap;
}

.entry-sub {
  margin-top: 2px;
  font-size: 0.6rem;
  color: var(--ink-muted);
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 1px;
  letter-spacing: 0.04em;
}

/* 类型标签移入左侧日期列（日期 / 时间正下方），不再占用正文头部高度与宽度 */
.entry-tag {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
  max-width: 100%;
  margin-top: 4px;
}

.entry-tag :deep(.entry-type-tag),
.entry-tag :deep(.entry-stamp-tag) {
  font-family: var(--font-mono);
  font-size: 0.56rem;
  line-height: 1.35;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  padding: 1px 4px;
  white-space: nowrap;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
}

.entry-tag :deep(.entry-type-tag) {
  color: var(--ink);
  background: var(--paper-raised);
  border: 1px solid var(--ink-muted);
}

.entry-tag :deep(.entry-stamp-tag) {
  color: var(--vermilion);
  border: 1px solid var(--vermilion);
}

.entry-body {
  padding-left: var(--sp-1);
  min-width: 0;
}

/* 具名插槽容器样式（子元素继承公共风格） */
.entry-head {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
  margin-bottom: var(--sp-2);
  flex-wrap: wrap;
}

.entry-head:empty {
  display: none;
}

/* 通用头部标签（编号/印章/类型）—— 各 Card 直接复用 */
.entry-head :deep(.entry-num) {
  font-family: var(--font-mono);
  font-size: 0.6rem;
  color: var(--ink-muted);
  letter-spacing: 0.06em;
  max-width: 26ch;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.entry-head :deep(.entry-stamp-tag) {
  font-family: var(--font-mono);
  font-size: 0.6rem;
  letter-spacing: 0.15em;
  text-transform: uppercase;
  color: var(--vermilion);
  border: 1px solid var(--vermilion);
  padding: 1px 6px;
}

.entry-head :deep(.entry-type-tag) {
  font-family: var(--font-mono);
  font-size: 0.6rem;
  letter-spacing: 0.15em;
  text-transform: uppercase;
  color: var(--ink);
  background: var(--paper-raised);
  border: 1px solid var(--ink-muted);
  padding: 1px 8px;
}

.entry-head :deep(.entry-badge) {
  font-family: var(--font-mono);
  font-size: 0.6rem;
  letter-spacing: 0.1em;
  padding: 1px 6px;
  border: 1px solid;
}

.entry-head :deep(.entry-badge-svip) {
  color: var(--paper);
  background: var(--vermilion);
  border-color: var(--vermilion);
}

.entry-head :deep(.entry-badge-yellow) {
  color: var(--ink);
  background: rgba(255, 215, 0, 0.25);
  border-color: var(--ink-3);
}

/* 默认插槽内通用样式：标题/摘要文本 */
.archive-entry :deep(.entry-text) {
  font-family: var(--font-serif-cn);
  font-size: 1rem;
  line-height: 1.6;
  color: var(--ink);
  margin-bottom: var(--sp-2);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.archive-entry :deep(.entry-abstract) {
  font-family: var(--font-serif-cn);
  font-size: 0.85rem;
  line-height: 1.55;
  color: var(--ink-2);
  margin-bottom: var(--sp-2);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.archive-entry :deep(.entry-abstract-empty),
.archive-entry :deep(.entry-text-empty) {
  color: var(--ink-3);
  font-style: italic;
}

.archive-entry :deep(.entry-source) {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
  margin-bottom: var(--sp-2);
  font-family: var(--font-mono);
  font-size: 0.7rem;
}

.archive-entry :deep(.entry-source-label) {
  color: var(--ink-3);
  letter-spacing: 0.1em;
}

.archive-entry :deep(.entry-source-from),
.archive-entry :deep(.entry-source-text) {
  color: var(--ink-2);
}

.archive-entry :deep(.entry-owner) {
  font-family: var(--font-mono);
  font-size: 0.7rem;
  color: var(--ink-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.archive-entry :deep(.entry-owner-label) {
  color: var(--vermilion);
  margin-right: 2px;
}

.archive-entry :deep(.entry-thumbs) {
  display: flex;
  gap: 4px;
  margin-bottom: var(--sp-2);
  align-items: center;
}

.archive-entry :deep(.thumb-placeholder) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  background: var(--paper-2);
  border: 1px solid var(--ink-3);
  color: var(--ink-3);
  font-size: 0.7rem;
}

.archive-entry :deep(.thumb-more) {
  font-family: var(--font-mono);
  font-size: 0.7rem;
  color: var(--ink-3);
  margin-left: 4px;
}

/* 统计栏容器与单项 */
.entry-stats {
  display: flex;
  gap: var(--sp-3);
  margin-top: var(--sp-2);
  font-family: var(--font-mono);
  font-size: 0.68rem;
  color: var(--ink-muted);
  align-items: center;
  flex-wrap: wrap;
}

.archive-entry :deep(.entry-stat) {
  display: flex;
  align-items: center;
  gap: var(--sp-1);
}

.archive-entry :deep(.entry-stat.active) {
  color: var(--ink-2);
}

.archive-entry :deep(.entry-stat-icon) {
  font-size: 0.85rem;
  display: inline-block;
  transition: color 0.2s var(--ease-out);
}

.archive-entry :deep(.entry-stat:hover .entry-stat-icon) {
  color: var(--vermilion);
}

.archive-entry :deep(.entry-stat-num) {
  font-weight: 500;
}

.archive-entry :deep(.entry-stat-cta) {
  margin-left: auto;
  color: var(--vermilion);
  font-style: italic;
  letter-spacing: 0.05em;
  opacity: 0;
  transition: opacity var(--dur-1) var(--ease-out), transform var(--dur-1) var(--ease-out);
}

.archive-entry.clickable:hover :deep(.entry-stat-cta) {
  opacity: 1;
  transform: translateX(4px);
}

@media (max-width: 600px) {
  .archive-entry {
    grid-template-columns: 1fr;
    gap: var(--sp-2);
    padding: var(--sp-4) var(--sp-3);
  }
  .entry-date {
    flex-direction: row;
    text-align: left;
    border-right: none;
    border-bottom: var(--rule-dot);
    padding-right: 0;
    padding-bottom: var(--sp-1);
    display: flex;
    gap: var(--sp-2);
    align-items: baseline;
  }
  .entry-sub {
    flex-direction: row;
    align-items: baseline;
    gap: var(--sp-2);
  }
  .entry-tag {
    flex-direction: row;
    align-items: center;
    margin-top: 0;
    margin-left: auto;
  }
  /* 触屏无悬停：CTA 常显 */
  .archive-entry :deep(.entry-stat-cta) {
    opacity: 1;
  }
  /* 移动端扩大互动数据点击区域 */
  .entry-stats {
    gap: var(--sp-4);
    margin-top: var(--sp-3);
    padding-top: var(--sp-2);
  }
  .archive-entry :deep(.entry-stat) {
    padding: var(--sp-2) var(--sp-1);
    min-height: 36px;
    align-items: center;
  }
  .archive-entry :deep(.entry-stat-icon) {
    font-size: 1rem;
  }
  .archive-entry :deep(.entry-stat-cta) {
    /* 移动端隐藏 CTA：整卡可点，文字按钮在窄屏是冗余噪音 */
    display: none;
  }
}
</style>
