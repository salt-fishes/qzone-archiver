<template>
  <article class="detail-sheet">
    <slot />
  </article>
</template>

<script setup lang="ts">
/**
 * 详情弹窗统一内容骨架（P3）
 *
 * 只负责「读」的排版与信息层级，不负责弹窗壳（ModalDialog 管头部 / 滚动 / 关闭）。
 * 10 个详情弹窗内部沿用同一组语义类名：
 *   .detail-meta / .detail-title / .detail-text / .detail-quote / .detail-abstract
 *   .detail-actions / .detail-section / .comment-* / .reply-* / .visit-* ...
 * 具体模块的专属样式（视频播放器、相册网格、音频列表等）留在各自弹窗内。
 */
</script>

<style scoped>
.detail-sheet {
  display: flex;
  flex-direction: column;
  gap: var(--sp-3);
  min-width: 0;
  color: var(--ink);
}

/* ===== 元数据栏 ===== */
.detail-sheet :deep(.detail-meta) {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sp-1) var(--sp-2);
  padding-bottom: var(--sp-2);
  border-bottom: var(--line-1);
}

.detail-sheet :deep(.meta) {
  font-family: var(--font-mono);
  font-size: 0.7rem;
  line-height: 1.5;
  letter-spacing: 0.04em;
  color: var(--ink-muted);
  text-transform: none;
}

.detail-sheet :deep(.meta-tag) {
  color: var(--vermilion);
  border: 1px solid var(--vermilion);
  padding: 1px 6px;
  letter-spacing: 0.1em;
  line-height: 1.4;
}

.detail-sheet :deep(.meta-tag-care) {
  color: var(--ink);
  border-color: var(--ink);
  background: rgba(201, 162, 39, 0.18);
}

.detail-sheet :deep(.meta-tag-deleted),
.detail-sheet :deep(.meta-svip) {
  color: var(--paper);
  background: var(--vermilion);
  border-color: var(--vermilion);
}

.detail-sheet :deep(.meta-yellow) {
  color: var(--ink);
  background: rgba(201, 162, 39, 0.18);
  border-color: var(--gold);
}

.detail-sheet :deep(.meta-ua) {
  max-width: 22em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* ===== 标题 ===== */
.detail-sheet :deep(.detail-title) {
  margin: 0;
  max-width: 74ch;
  font-family: var(--font-serif-cn);
  font-size: 1.45rem;
  font-weight: 600;
  line-height: 1.45;
  color: var(--ink);
  word-break: break-word;
}

/* ===== 正文（阅读宽度约 74ch，长文不跨满 960px 弹窗） ===== */
.detail-sheet :deep(.detail-text) {
  max-width: 74ch;
  font-family: var(--font-serif-cn);
  font-size: 1.06rem;
  line-height: 1.95;
  color: var(--ink);
  word-break: break-word;
  overflow-wrap: anywhere;
}

.detail-sheet :deep(.detail-text p) {
  margin: 0 0 0.9em;
}

.detail-sheet :deep(.detail-text p:last-child) {
  margin-bottom: 0;
}

.detail-sheet :deep(.detail-text img:not(.emoticon)) {
  display: block;
  max-width: 100%;
  height: auto;
  margin: var(--sp-2) 0;
  border: var(--line-1);
}

.detail-sheet :deep(.detail-text a:not(.mention):not(.mention-text)) {
  color: var(--indigo);
  word-break: break-all;
}

.detail-sheet :deep(.detail-text blockquote) {
  margin: var(--sp-2) 0;
  padding: var(--sp-1) var(--sp-2);
  border-left: 2px solid var(--vermilion);
  background: var(--paper);
  color: var(--ink);
}

.detail-sheet :deep(.detail-text ul),
.detail-sheet :deep(.detail-text ol) {
  margin: 0 0 0.9em;
  padding-left: 1.5em;
}

/* ===== 引用 / 摘要 ===== */
.detail-sheet :deep(.detail-quote) {
  margin: 0;
  max-width: 74ch;
  padding: var(--sp-2) var(--sp-3);
  border-left: 2px solid var(--vermilion);
  background: var(--paper);
  font-family: var(--font-serif-cn);
  font-size: 0.96rem;
  line-height: 1.85;
  color: var(--ink);
  word-break: break-word;
}

.detail-sheet :deep(.quote-author) {
  display: block;
  margin-bottom: var(--sp-1);
  font-family: var(--font-mono);
  font-size: 0.65rem;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--vermilion);
}

.detail-sheet :deep(.quote-text) {
  color: var(--ink);
  white-space: pre-wrap;
  word-break: break-word;
}

.detail-sheet :deep(.detail-abstract) {
  max-width: 74ch;
  padding: var(--sp-2) var(--sp-3);
  border: var(--line-1);
  border-left: 2px solid var(--ink-muted);
  background: var(--paper);
  font-family: var(--font-serif-cn);
  font-size: 0.98rem;
  line-height: 1.85;
  color: var(--ink);
  word-break: break-word;
}

/* ===== 提及 / 表情 ===== */
.detail-sheet :deep(.mention),
.detail-sheet :deep(.mention-text) {
  color: var(--indigo);
  border-bottom: 1px solid currentColor;
  font-weight: 500;
  text-decoration: none;
}

.detail-sheet :deep(.mention:hover),
.detail-sheet :deep(.mention-text:hover) {
  color: var(--vermilion);
}

.detail-sheet :deep(.emoticon) {
  display: inline-block;
  width: 24px;
  height: 24px;
  margin: 0 1px;
  border: none;
  vertical-align: middle;
}

/* ===== 互动栏 ===== */
.detail-sheet :deep(.detail-actions) {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sp-1) var(--sp-2);
  padding-top: var(--sp-2);
  border-top: var(--rule-double);
}

.detail-sheet :deep(.detail-action) {
  display: inline-flex;
  align-items: center;
  gap: var(--sp-1);
  min-height: 34px;
  padding: 6px 14px;
  border: var(--line-1);
  border-radius: var(--radius);
  background: transparent;
  font-family: var(--font-mono);
  font-size: 0.75rem;
  color: var(--ink);
  cursor: pointer;
  transition: color var(--dur-1) var(--ease-out), border-color var(--dur-1) var(--ease-out),
    background var(--dur-1) var(--ease-out);
}

.detail-sheet :deep(.detail-action:hover) {
  border-color: var(--vermilion);
  color: var(--vermilion);
  background: var(--paper);
}

.detail-sheet :deep(.detail-action.active) {
  border-color: var(--vermilion);
  color: var(--vermilion);
}

.detail-sheet :deep(.detail-action.active:hover) {
  background: var(--paper);
}

.detail-sheet :deep(.action-icon) {
  font-size: 0.95rem;
  line-height: 1;
}

.detail-sheet :deep(.action-num) {
  font-weight: 600;
}

.detail-sheet :deep(.action-label) {
  font-size: 0.68rem;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}

.detail-sheet :deep(.detail-cta) {
  margin-left: auto;
  font-family: var(--font-mono);
  font-size: 0.65rem;
  letter-spacing: 0.04em;
  color: var(--ink-muted);
}

/* ===== 展开全文 ===== */
.detail-sheet :deep(.detail-expand) {
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  margin-top: calc(var(--sp-1) * -1);
  padding: 4px 10px;
  border: 1px solid var(--vermilion);
  background: transparent;
  font-family: var(--font-mono);
  font-size: 0.68rem;
  letter-spacing: 0.08em;
  color: var(--vermilion);
  cursor: pointer;
  transition: color var(--dur-1) var(--ease-out), background var(--dur-1) var(--ease-out);
}

.detail-sheet :deep(.detail-expand:hover) {
  background: var(--vermilion);
  color: var(--paper);
}

.detail-sheet :deep(.expand-arrow) {
  margin-left: 4px;
}

/* ===== 区块与评论树 ===== */
.detail-sheet :deep(.detail-section) {
  padding-top: var(--sp-2);
  border-top: var(--line-1);
}

.detail-sheet :deep(.section-title) {
  display: flex;
  align-items: center;
  gap: var(--sp-1);
  margin: 0 0 var(--sp-2);
  font-family: var(--font-mono);
  font-size: 0.68rem;
  font-weight: 500;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--vermilion);
}

.detail-sheet :deep(.section-title::before) {
  content: '';
  width: 14px;
  height: 1px;
  background: var(--vermilion);
}

.detail-sheet :deep(.comment-list) {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
}

.detail-sheet :deep(.comment-item) {
  padding: var(--sp-2) var(--sp-3);
  border: var(--line-1);
  border-left: 2px solid var(--ink-muted);
  background: var(--paper);
}

.detail-sheet :deep(.comment-head) {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: var(--sp-1) var(--sp-2);
  margin-bottom: var(--sp-1);
  font-family: var(--font-mono);
  font-size: 0.68rem;
}

.detail-sheet :deep(.comment-name) {
  font-family: var(--font-serif-cn);
  font-size: 0.86rem;
  font-weight: 600;
  color: var(--indigo);
  text-decoration: none;
}

.detail-sheet :deep(.comment-name:hover) {
  color: var(--vermilion);
}

.detail-sheet :deep(.comment-time) {
  color: var(--ink-muted);
}

.detail-sheet :deep(.comment-content) {
  font-family: var(--font-serif-cn);
  font-size: 0.94rem;
  line-height: 1.8;
  color: var(--ink);
  word-break: break-word;
}

.detail-sheet :deep(.comment-media) {
  margin: var(--sp-2) 0 0;
}

.detail-sheet :deep(.reply-list) {
  list-style: none;
  margin: var(--sp-2) 0 0;
  padding: var(--sp-2) 0 0;
  border-top: var(--rule-dot);
  display: flex;
  flex-direction: column;
  gap: var(--sp-1);
}

.detail-sheet :deep(.detail-section > .reply-list) {
  margin-top: 0;
  padding-top: 0;
  border-top: none;
}

.detail-sheet :deep(.reply-item) {
  display: flex;
  align-items: flex-start;
  gap: var(--sp-1);
  padding-left: 0;
}

.detail-sheet :deep(.detail-section > .reply-list > .reply-item) {
  padding: var(--sp-1) 0;
  border-bottom: var(--rule-dot);
}

.detail-sheet :deep(.detail-section > .reply-list > .reply-item:last-child) {
  border-bottom: none;
  padding-bottom: 0;
}

.detail-sheet :deep(.reply-arrow) {
  flex: none;
  font-family: var(--font-mono);
  font-size: 0.85rem;
  line-height: 1.7;
  color: var(--vermilion);
}

.detail-sheet :deep(.reply-body) {
  flex: 1;
  min-width: 0;
}

.detail-sheet :deep(.reply-head) {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 4px var(--sp-1);
  margin-bottom: 2px;
  font-family: var(--font-mono);
  font-size: 0.68rem;
}

.detail-sheet :deep(.reply-name) {
  font-family: var(--font-serif-cn);
  font-size: 0.84rem;
  font-weight: 600;
  color: var(--indigo);
  text-decoration: none;
}

.detail-sheet :deep(.reply-name:hover) {
  color: var(--vermilion);
}

.detail-sheet :deep(.reply-time) {
  color: var(--ink-muted);
}

.detail-sheet :deep(.reply-content) {
  font-family: var(--font-serif-cn);
  font-size: 0.9rem;
  line-height: 1.75;
  color: var(--ink);
  word-break: break-word;
}

/* ===== 最近访问（说说详情） ===== */
.detail-sheet :deep(.detail-visitors) {
  padding-top: var(--sp-2);
  border-top: var(--line-1);
}

.detail-sheet :deep(.visitors-title) {
  display: flex;
  align-items: baseline;
  gap: var(--sp-1);
  margin: 0 0 var(--sp-2);
  font-family: var(--font-mono);
  font-size: 0.68rem;
  font-weight: 500;
  letter-spacing: 0.16em;
  color: var(--vermilion);
}

.detail-sheet :deep(.visitors-count) {
  font-family: var(--font-mono);
  font-size: 0.65rem;
  color: var(--ink-muted);
}

.detail-sheet :deep(.visitors-list) {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  gap: var(--sp-1) var(--sp-3);
}

.detail-sheet :deep(.visitor-item) {
  display: flex;
  align-items: center;
  gap: var(--sp-1);
  min-width: 0;
}

.detail-sheet :deep(.visitor-avatar) {
  width: 26px;
  height: 26px;
  flex: none;
  border: var(--line-1);
  border-radius: 50%;
  object-fit: cover;
}

.detail-sheet :deep(.visitor-name) {
  max-width: 8em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--font-serif-cn);
  font-size: 0.86rem;
  color: var(--ink);
}

.detail-sheet :deep(.visitor-time) {
  font-family: var(--font-mono);
  font-size: 0.64rem;
  color: var(--ink-muted);
}

/* ===== 人物 / 作者信息头 ===== */
.detail-sheet :deep(.board-head),
.detail-sheet :deep(.visitor-head),
.detail-sheet :deep(.favorite-head),
.detail-sheet :deep(.share-head) {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  flex-wrap: wrap;
  gap: var(--sp-1) var(--sp-2);
  padding-bottom: var(--sp-2);
  border-bottom: var(--line-1);
}

.detail-sheet :deep(.board-name),
.detail-sheet :deep(.visitor-name),
.detail-sheet :deep(.favorite-name),
.detail-sheet :deep(.share-name) {
  font-family: var(--font-serif-cn);
  font-size: 1.12rem;
  font-weight: 600;
  line-height: 1.45;
  color: var(--ink);
  word-break: break-word;
}

/* 人物头里的名字不套用访问列表的省略号限制 */
.detail-sheet :deep(.visitor-head .visitor-name) {
  max-width: none;
  overflow: visible;
  white-space: normal;
  font-size: 1.12rem;
}

.detail-sheet :deep(.board-link),
.detail-sheet :deep(.visitor-link),
.detail-sheet :deep(.favorite-link),
.detail-sheet :deep(.share-link) {
  flex: none;
  font-family: var(--font-mono);
  font-size: 0.7rem;
  letter-spacing: 0.06em;
  color: var(--indigo);
  text-decoration: none;
  border-bottom: 1px solid currentColor;
  padding-bottom: 1px;
  white-space: nowrap;
}

.detail-sheet :deep(.board-link:hover),
.detail-sheet :deep(.visitor-link:hover),
.detail-sheet :deep(.favorite-link:hover),
.detail-sheet :deep(.share-link:hover) {
  color: var(--vermilion);
}

/* ===== 访客足迹列表 ===== */
.detail-sheet :deep(.visit-section) {
  padding-top: var(--sp-2);
  border-top: var(--line-1);
}

.detail-sheet :deep(.visit-list) {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--sp-1);
}

.detail-sheet :deep(.visit-list-inline) {
  flex-direction: row;
  flex-wrap: wrap;
  gap: var(--sp-1);
}

.detail-sheet :deep(.visit-item) {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
  padding: var(--sp-1) var(--sp-2);
  border: var(--line-1);
  background: var(--paper);
}

.detail-sheet :deep(.visit-name) {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--font-serif-cn);
  font-size: 0.92rem;
  color: var(--ink);
}

.detail-sheet :deep(.visit-link) {
  flex: none;
  font-family: var(--font-mono);
  font-size: 0.66rem;
  color: var(--indigo);
  text-decoration: none;
  border-bottom: none;
}

.detail-sheet :deep(.visit-link:hover) {
  color: var(--vermilion);
  text-decoration: underline;
}

.detail-sheet :deep(.visit-thumb) {
  flex: none;
  width: 42px;
  height: 42px;
  border: var(--line-1);
  object-fit: cover;
}

.detail-sheet :deep(.visit-inline) {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 140px;
  padding: var(--sp-1) var(--sp-2);
  border: var(--line-1);
  background: var(--paper);
  font-family: var(--font-mono);
  font-size: 0.7rem;
}

.detail-sheet :deep(.visit-inline .visit-name) {
  flex: none;
  white-space: normal;
  word-break: break-word;
}

.detail-sheet :deep(.visit-time) {
  font-family: var(--font-mono);
  font-size: 0.64rem;
  color: var(--ink-muted);
}

/* 详情内部的行内空态（无正文 / 无关联内容） */
.detail-sheet :deep(.empty-tip) {
  margin: 0;
  padding: var(--sp-3);
  border: var(--rule-dot);
  background: var(--paper);
  text-align: center;
  font-family: var(--font-serif-cn);
  font-size: 0.9rem;
  line-height: 1.7;
  color: var(--ink-muted);
}

@media (max-width: 720px) {
  .detail-sheet {
    gap: var(--sp-2);
  }

  .detail-sheet :deep(.detail-title) {
    font-size: 1.25rem;
  }

  .detail-sheet :deep(.detail-text) {
    font-size: 1rem;
    line-height: 1.85;
  }

  .detail-sheet :deep(.detail-quote),
  .detail-sheet :deep(.detail-abstract) {
    padding: var(--sp-2);
    font-size: 0.94rem;
  }

  .detail-sheet :deep(.meta-ua) {
    max-width: 100%;
  }

  .detail-sheet :deep(.detail-actions) {
    gap: var(--sp-1);
  }

  .detail-sheet :deep(.detail-action) {
    min-height: 44px;
    padding: var(--sp-1) var(--sp-2);
    font-size: 0.82rem;
  }

  .detail-sheet :deep(.detail-cta) {
    width: 100%;
    margin-left: 0;
    text-align: right;
  }

  .detail-sheet :deep(.comment-item) {
    padding: var(--sp-2);
  }

  .detail-sheet :deep(.visit-item) {
    padding: var(--sp-2);
  }

  .detail-sheet :deep(.visit-name) {
    white-space: normal;
    word-break: break-word;
  }
}
</style>
