<script setup>
/** 版权页（页脚） */
import { PRODUCT } from '../data.js';

const YEAR = new Date().getFullYear();
</script>

<template>
  <footer class="colophon">
    <div class="book">
      <hr class="rule-ink">

      <div class="colophon__grid">
        <div class="colophon__brand">
          <p class="colophon__name">
            {{ PRODUCT.name }}
          </p>
          <p class="colophon__desc">
            QQ 空间本地化备份工具。把说说、相册、日志等记忆完整保存到自己的电脑，离线随时浏览。
          </p>
        </div>

        <nav class="colophon__col">
          <p class="mono mono--muted colophon__label">
            卷目
          </p>
          <a href="#vol-1">卷一 · 缘起</a>
          <a href="#vol-2">卷二 · 能力</a>
          <a href="#vol-3">卷三 · 流程</a>
          <a href="#vol-4">卷四 · 图版</a>
        </nav>

        <nav class="colophon__col">
          <p class="mono mono--muted colophon__label">
            项目
          </p>
          <a
            :href="PRODUCT.repoUrl"
            target="_blank"
            rel="noopener"
          >源码仓库</a>
          <a
            :href="PRODUCT.releasesUrl"
            target="_blank"
            rel="noopener"
          >发布记录</a>
          <a
            :href="PRODUCT.upstreamUrl"
            target="_blank"
            rel="noopener"
          >上游 QZoneExport</a>
          <a href="#download">下载</a>
        </nav>
      </div>

      <div class="colophon__bottom">
        <p class="mono mono--muted">
          {{ PRODUCT.name }} · {{ PRODUCT.license }} · v{{ PRODUCT.version }} · {{ YEAR }}
        </p>
        <p class="mono mono--muted">
          基于 ShunCai/QZoneExport 二次开发
        </p>
      </div>
    </div>
  </footer>
</template>

<style scoped>
.colophon {
  padding-top: 8px;
  padding-bottom: 28px;
}

.colophon__grid {
  display: grid;
  grid-template-columns: minmax(0, 1.6fr) minmax(0, 0.7fr) minmax(0, 0.7fr);
  gap: 48px;
  padding: 40px 0 32px;
}

.colophon__name {
  margin: 0 0 10px;
  font-size: 17px;
  font-weight: 700;
  letter-spacing: 0.1em;
}

.colophon__desc {
  max-width: 380px;
  margin: 0;
  font-size: 12.5px;
  line-height: 1.9;
  color: var(--ink-muted);
}

.colophon__col {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.colophon__label {
  margin: 0 0 4px;
}

.colophon__col a {
  font-size: 12.5px;
  color: var(--ink-muted);
  transition: color var(--dur-1) ease;
}

.colophon__col a:hover {
  color: var(--vermilion);
}

.colophon__bottom {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding-top: 16px;
  border-top: 1px solid var(--line);
}

.colophon__bottom p {
  margin: 0;
}

@media (max-width: 900px) {
  .colophon__grid {
    grid-template-columns: 1fr 1fr;
    gap: 32px;
  }

  .colophon__brand {
    grid-column: 1 / -1;
  }
}

@media (max-width: 600px) {
  .colophon__bottom {
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
  }
}
</style>
