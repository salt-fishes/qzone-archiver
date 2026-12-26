<script setup>
/** 能备份什么：十类内容卡片 */
import { CONTENT_TYPES } from '../data.js';
</script>

<template>
  <section
    id="what"
    class="section"
  >
    <div class="container">
      <div class="section__head">
        <h2 class="section__title">
          十类内容，一次全备份
        </h2>
        <p class="section__lede">
          勾选想要的几类就行，不用一页一页手动翻。文字、照片、视频、好友关系都按原来的结构存好。
        </p>
      </div>

      <ul class="types">
        <li
          v-for="(t, i) in CONTENT_TYPES"
          :key="t.label"
          v-reveal
          class="type card reveal"
          :style="{ '--reveal-delay': `${(i % 5) * 60}ms` }"
        >
          <h3 class="type__name">
            {{ t.label }}
          </h3>
          <p class="type__desc">
            {{ t.desc }}
          </p>
        </li>
      </ul>
    </div>
  </section>
</template>

<style scoped>
.types {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 16px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.type {
  padding: 20px;
}

.type__name {
  margin: 0 0 6px;
  font-size: 18px;
  font-weight: 700;
}

.type__desc {
  margin: 0;
  font-size: 14px;
  line-height: 1.7;
  color: var(--ink-muted);
}

@media (max-width: 1000px) {
  .types {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 420px) {
  .types {
    grid-template-columns: 1fr;
  }
}
</style>
