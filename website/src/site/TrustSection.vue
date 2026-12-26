<script setup>
/** 放心用：三条承诺 */
import { PROMISES } from '../data.js';
</script>

<template>
  <section
    id="trust"
    class="section section--sunken"
  >
    <div class="container">
      <div class="section__head">
        <h2 class="section__title">
          你的数据，只该在你手里
        </h2>
        <p class="section__lede">
          软件没有账号体系、没有云端存储、没有数据上报。这不是功能没做，是一开始就决定这样做。
        </p>
      </div>

      <ul class="promises">
        <li
          v-for="(p, i) in PROMISES"
          :key="p.title"
          v-reveal
          class="promise card reveal"
          :style="{ '--reveal-delay': `${i * 70}ms` }"
        >
          <h3 class="promise__title">
            {{ p.title }}
          </h3>
          <p class="promise__desc">
            {{ p.desc }}
          </p>
        </li>
      </ul>
    </div>
  </section>
</template>

<style scoped>
.promises {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.promise {
  padding: 24px;
}

.promise__title {
  margin: 0 0 8px;
  font-size: 18px;
  font-weight: 700;
}

.promise__desc {
  margin: 0;
  font-size: 15px;
  line-height: 1.75;
  color: var(--ink-muted);
}

@media (max-width: 900px) {
  .promises {
    grid-template-columns: 1fr;
  }
}
</style>
