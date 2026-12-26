<script setup>
/** 下载：两个直链 + 大小；校验值折叠在小字里，需要的人点开看 */
import { ref } from 'vue';
import { PRODUCT, DOWNLOADS, REQUIREMENTS, WHATS_NEW } from '../data.js';

const openSha = ref(-1);

function toggleSha(i) {
  openSha.value = openSha.value === i ? -1 : i;
}
</script>

<template>
  <section
    id="download"
    class="section section--sunken"
  >
    <div class="container">
      <div class="section__head">
        <h2 class="section__title">
          下载空间档案 v{{ PRODUCT.version }}
        </h2>
        <p class="section__lede">
          Windows 10 及以上（64 位）。第一次用建议选安装版；想放 U 盘或不想装东西，就选免安装版。
        </p>
      </div>

      <div class="dl">
        <article
          v-for="(d, i) in DOWNLOADS"
          :key="d.name"
          class="dl__item card"
        >
          <div class="dl__head">
            <h3 class="dl__label">
              {{ d.label }}
            </h3>
            <span
              v-if="d.primary"
              class="dl__tag"
            >推荐</span>
          </div>

          <p class="dl__desc">
            {{ d.desc }}
          </p>

          <a
            class="btn btn--primary dl__btn"
            :href="d.url"
            target="_blank"
            rel="noopener"
          >下载（{{ d.size }}）</a>

          <p class="dl__name mono muted">
            {{ d.name }}
          </p>

          <button
            class="dl__sha-toggle"
            type="button"
            :aria-expanded="openSha === i"
            :aria-controls="`sha-${i}`"
            @click="toggleSha(i)"
          >校验值</button>

          <p
            v-show="openSha === i"
            :id="`sha-${i}`"
            class="dl__sha mono muted"
          >
            {{ d.sha256 }}
          </p>
        </article>
      </div>

      <ul class="reqs">
        <li
          v-for="r in REQUIREMENTS"
          :key="r"
        >
          {{ r }}
        </li>
      </ul>

      <p class="dl__links">
        <a
          class="dl__link"
          :href="PRODUCT.releasesUrl"
          target="_blank"
          rel="noopener"
        >所有版本和更新说明</a>
        <a
          class="dl__link"
          :href="PRODUCT.repoUrl"
          target="_blank"
          rel="noopener"
        >源代码（开源）</a>
      </p>

      <div class="whatsnew">
        <h3 class="whatsnew__title">
          v6.0 有什么变化
        </h3>
        <ul class="whatsnew__list">
          <li
            v-for="w in WHATS_NEW"
            :key="w.title"
            class="whatsnew__item"
          >
            <strong>{{ w.title }}</strong>
            <span>{{ w.desc }}</span>
          </li>
        </ul>
      </div>
    </div>
  </section>
</template>

<style scoped>
.dl {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}

.dl__item {
  padding: 28px;
}

.dl__head {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 8px;
}

.dl__label {
  margin: 0;
  font-size: 20px;
  font-weight: 700;
}

.dl__tag {
  padding: 2px 10px;
  border-radius: 999px;
  background: var(--vermilion-soft);
  color: var(--vermilion);
  font-size: 12px;
  font-weight: 600;
}

.dl__desc {
  margin: 0 0 20px;
  font-size: 15px;
  color: var(--ink-muted);
}

.dl__btn {
  width: 100%;
}

.dl__name {
  margin: 12px 0 0;
  word-break: break-all;
}

.dl__sha-toggle {
  margin-top: 10px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink-muted);
  font-size: 13px;
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}

.dl__sha-toggle:hover {
  color: var(--ink);
}

.dl__sha {
  margin: 6px 0 0;
  word-break: break-all;
}

.reqs {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 24px;
  margin: 28px 0 0;
  padding: 0;
  list-style: none;
  font-size: 14px;
  color: var(--ink-muted);
}

.dl__links {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 24px;
  margin: 16px 0 0;
  font-size: 15px;
}

.dl__link {
  text-decoration: underline;
  text-underline-offset: 3px;
}

.dl__link:hover {
  color: var(--vermilion);
}

.whatsnew {
  margin-top: 56px;
  padding-top: 32px;
  border-top: 1px solid var(--line);
}

.whatsnew__title {
  margin: 0 0 20px;
  font-size: 20px;
  font-weight: 700;
}

.whatsnew__list {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px 32px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.whatsnew__item {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.whatsnew__item strong {
  font-size: 16px;
}

.whatsnew__item span {
  font-size: 14px;
  line-height: 1.75;
  color: var(--ink-muted);
}

@media (max-width: 900px) {
  .dl {
    grid-template-columns: 1fr;
  }

  .whatsnew__list {
    grid-template-columns: 1fr;
  }
}
</style>
