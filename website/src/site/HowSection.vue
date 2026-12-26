<script setup>
/** 怎么用：四步 */
import { STEPS } from '../data.js';
</script>

<template>
  <section
    id="how"
    class="section section--sunken"
  >
    <div class="container">
      <div class="section__head">
        <h2 class="section__title">
          四步，把十年搬回家
        </h2>
        <p class="section__lede">
          全程图形界面，第一次用也不会卡壳。跑到一半要关机，可以先暂停，下次接着跑。
        </p>
      </div>

      <ol class="steps">
        <li
          v-for="(s, i) in STEPS"
          :key="s.no"
          v-reveal
          class="step card reveal"
          :style="{ '--reveal-delay': `${i * 70}ms` }"
        >
          <span class="step__no">{{ s.no }}</span>
          <h3 class="step__title">
            {{ s.title }}
          </h3>
          <p class="step__desc">
            {{ s.desc }}
          </p>
        </li>
      </ol>
    </div>
  </section>
</template>

<style scoped>
.steps {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 16px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.step {
  padding: 24px;
}

.step__no {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  margin-bottom: 16px;
  border-radius: 50%;
  background: var(--vermilion-soft);
  color: var(--vermilion);
  font-size: 16px;
  font-weight: 700;
}

.step__title {
  margin: 0 0 8px;
  font-size: 18px;
  font-weight: 700;
}

.step__desc {
  margin: 0;
  font-size: 14px;
  line-height: 1.75;
  color: var(--ink-muted);
}

@media (max-width: 900px) {
  .steps {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 560px) {
  .steps {
    grid-template-columns: 1fr;
  }
}
</style>
