<script setup>
/** 页脚 */
import { PRODUCT } from '../data.js';

const YEAR = new Date().getFullYear();
</script>

<template>
  <footer class="footer">
    <div class="container footer__inner">
      <div class="footer__brand">
        <p class="footer__name">
          {{ PRODUCT.name }}
        </p>
        <p class="footer__desc">
          QQ 空间备份工具：把说说、相册、日志存到自己电脑，断网也能翻。
        </p>
      </div>

      <nav
        class="footer__links"
        aria-label="页脚链接"
      >
        <a
          :href="PRODUCT.repoUrl"
          target="_blank"
          rel="noopener"
        >源代码</a>
        <a
          :href="PRODUCT.releasesUrl"
          target="_blank"
          rel="noopener"
        >所有版本</a>
        <a
          :href="PRODUCT.upstreamUrl"
          target="_blank"
          rel="noopener"
        >上游 QZoneExport</a>
        <a href="#download">下载</a>
      </nav>
    </div>

    <div class="container footer__bottom">
      <p>{{ PRODUCT.name }} v{{ PRODUCT.version }} · {{ PRODUCT.license }} 开源 · {{ YEAR }}</p>
      <p>基于 ShunCai/QZoneExport 二次开发</p>
    </div>
  </footer>
</template>

<style scoped>
.footer {
  padding: 48px 0 32px;
  border-top: 1px solid var(--line);
}

.footer__inner {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 32px;
}

.footer__name {
  margin: 0 0 8px;
  font-size: 18px;
  font-weight: 700;
}

.footer__desc {
  max-width: 420px;
  margin: 0;
  font-size: 14px;
  line-height: 1.8;
  color: var(--ink-muted);
}

.footer__links {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 12px 24px;
  font-size: 14px;
}

.footer__links a {
  color: var(--ink-muted);
  transition: color var(--dur-1) ease;
}

.footer__links a:hover {
  color: var(--ink);
}

.footer__bottom {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 8px 24px;
  margin-top: 32px;
  padding-top: 16px;
  border-top: 1px solid var(--line-soft);
  font-size: 13px;
  color: var(--ink-muted);
}

.footer__bottom p {
  margin: 0;
}
</style>
