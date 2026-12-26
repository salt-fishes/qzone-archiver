<script setup>
/** 备份完怎么看：五张查看器截图 */
import { asset } from '../utils/asset.js';
import { SHOTS } from '../data.js';
</script>

<template>
  <section
    id="look"
    class="section"
  >
    <div class="container">
      <div class="section__head">
        <h2 class="section__title">
          备份完，打开就是一本旧相册
        </h2>
        <p class="section__lede">
          双击文件夹里的 index.html 就能看，不需要联网，也不用装任何东西。
        </p>
      </div>

      <div class="shots">
        <figure
          v-for="(s, i) in SHOTS"
          :key="s.img"
          v-reveal
          class="shot card reveal"
          :style="{ '--reveal-delay': `${(i % 2) * 70}ms` }"
        >
          <img
            :src="asset(`img/${s.img}`)"
            :alt="s.alt"
            width="1600"
            height="1000"
            loading="lazy"
            decoding="async"
          >
          <figcaption class="shot__cap">
            <strong class="shot__title">{{ s.title }}</strong>
            <span class="shot__desc">{{ s.desc }}</span>
          </figcaption>
        </figure>
      </div>
    </div>
  </section>
</template>

<style scoped>
.shots {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 16px;
}

.shot {
  grid-column: span 2;
  margin: 0;
  overflow: hidden;
}

/* 前两张（说说、相册）放大一倍：这两样最常被翻 */
.shot:nth-child(-n + 2) {
  grid-column: span 3;
}

.shot img {
  width: 100%;
  border-bottom: 1px solid var(--line-soft);
}

.shot__cap {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 12px;
  padding: 14px 18px 16px;
}

.shot__title {
  font-size: 16px;
  font-weight: 700;
}

.shot__desc {
  font-size: 14px;
  color: var(--ink-muted);
}

@media (max-width: 900px) {
  .shots {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .shot,
  .shot:nth-child(-n + 2) {
    grid-column: span 1;
  }

  /* 最后一张独占一行，避免半行留白 */
  .shot:last-child {
    grid-column: span 2;
  }
}

@media (max-width: 560px) {
  .shots {
    grid-template-columns: 1fr;
  }

  .shot,
  .shot:nth-child(-n + 2),
  .shot:last-child {
    grid-column: span 1;
  }
}
</style>
