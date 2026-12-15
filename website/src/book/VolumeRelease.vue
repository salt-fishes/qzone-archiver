<script setup>
/** 发行页：版本 / 两种形态 / 运行条件 / 源码入口 */
import { PRODUCT, DOWNLOADS, REQUIREMENTS } from '../data.js';
</script>

<template>
  <section
    id="download"
    class="section"
  >
    <div class="book">
      <hr class="rule-ink release__top">

      <div class="release">
        <div class="release__main">
          <p class="mono chapter__eyebrow">
            <span class="mark" />发行 · EDITION
          </p>
          <h2 class="release__title">
            空间档案 <span class="release__ver">v{{ PRODUCT.version }}</span>
          </h2>
          <p class="release__lede">
            桌面版 · {{ PRODUCT.platform }}。新用户建议选安装版；需要放 U 盘或不想装东西，就用免安装版。
          </p>

          <p class="mono mono--muted release__build">
            BUILD {{ PRODUCT.version }} · {{ PRODUCT.versionDate }} · WIN X64 · {{ PRODUCT.license }}
          </p>

          <dl class="spec release__spec">
            <div
              v-for="r in REQUIREMENTS"
              :key="r.k"
              class="spec__row"
            >
              <dt class="mono mono--muted">{{ r.k }}</dt>
              <dd>{{ r.v }}</dd>
            </div>
          </dl>

          <div class="release__actions">
            <a
              class="btn-ink"
              :href="PRODUCT.releasesUrl"
              target="_blank"
              rel="noopener"
            >
              前往 Releases 下载
              <span aria-hidden="true">↓</span>
            </a>
            <a
              class="btn-quiet"
              :href="PRODUCT.repoUrl"
              target="_blank"
              rel="noopener"
            >
              查看源码 <span aria-hidden="true">→</span>
            </a>
          </div>
        </div>

        <aside class="release__files">
          <p class="mono mono--muted release__label">
            下载文件
          </p>

          <div
            v-for="d in DOWNLOADS"
            :key="d.name"
            class="file"
            :class="{ 'file--primary': d.primary }"
          >
            <div class="file__head">
              <span class="mono mono--muted">{{ d.en }}</span>
              <span
                v-if="d.primary"
                class="mono file__tag"
              >推荐</span>
            </div>
            <p class="file__name">
              {{ d.name }}
            </p>
            <p class="file__desc">
              {{ d.desc }} · {{ d.note }}
            </p>
          </div>

          <div class="file file--muted">
            <div class="file__head">
              <span class="mono mono--muted">EXTENSION</span>
              <span class="mono mono--muted">已归档</span>
            </div>
            <p class="file__name">
              extension 分支（历史源码）
            </p>
            <p class="file__desc">
              浏览器扩展自 v4.9 起停止维护，需要扩展请改用
              <a
                class="file__link"
                :href="PRODUCT.upstreamUrl"
                target="_blank"
                rel="noopener"
              >上游 QZoneExport V3.0</a>。
            </p>
          </div>
        </aside>
      </div>
    </div>
  </section>
</template>

<style scoped>
.release__top {
  margin-bottom: 44px;
}

.release {
  display: grid;
  grid-template-columns: minmax(0, 1.1fr) minmax(0, 0.9fr);
  gap: 72px;
  align-items: start;
}

.release__title {
  margin: 0 0 16px;
  font-size: clamp(30px, 3.6vw, 44px);
  font-weight: 700;
  line-height: 1.25;
}

.release__ver {
  font-family: var(--book-mono);
  font-size: 0.55em;
  font-weight: 400;
  letter-spacing: 0.06em;
  color: var(--ink-muted);
  vertical-align: 0.28em;
}

.release__lede {
  max-width: 520px;
  margin: 0 0 18px;
  font-size: 14px;
  line-height: 1.95;
  color: var(--ink-muted);
}

.release__build {
  margin: 0 0 26px;
  padding-bottom: 14px;
  border-bottom: 1px solid var(--line);
}

.release__spec {
  max-width: 520px;
}

.release__actions {
  display: flex;
  align-items: center;
  gap: 28px;
  flex-wrap: wrap;
  margin-top: 30px;
}

.release__files {
  padding-left: 40px;
  border-left: 1px solid var(--line);
}

.release__label {
  margin: 0 0 12px;
}

.file {
  padding: 18px 0 20px;
  border-top: 1px solid var(--line);
}

.file--primary .file__head {
  color: var(--vermilion);
}

.file--muted {
  color: var(--ink-muted);
}

.file__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 8px;
}

.file__tag {
  padding: 2px 6px;
  border: 1px solid var(--vermilion);
  border-radius: 2px;
  color: var(--vermilion);
  font-size: 9px;
}

.file__name {
  margin: 0 0 6px;
  font-family: var(--book-mono);
  font-size: 12px;
  letter-spacing: 0.01em;
  word-break: break-all;
}

.file__desc {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.85;
  color: var(--ink-muted);
}

.file__link {
  color: var(--vermilion);
  border-bottom: 1px solid var(--vermilion);
}

@media (max-width: 900px) {
  .release {
    grid-template-columns: 1fr;
    gap: 40px;
  }

  .release__files {
    padding-left: 0;
    padding-top: 28px;
    border-left: 0;
    border-top: 1px solid var(--line);
  }
}
</style>
