<script setup>
/** 常见问题：折叠列表（收起时用 hidden 隐藏，读屏软件也不会念到） */
import { ref } from 'vue';
import { FAQS } from '../data.js';

const open = ref(0);

function toggle(i) {
  open.value = open.value === i ? -1 : i;
}
</script>

<template>
  <section
    id="faq"
    class="section"
  >
    <div class="container">
      <div class="section__head">
        <h2 class="section__title">
          常见问题
        </h2>
        <p class="section__lede">
          还有别的问题？项目主页的 Issues 一直开着。
        </p>
      </div>

      <div class="faq card">
        <div
          v-for="(item, i) in FAQS"
          :key="item.q"
          class="faq__item"
        >
          <button
            class="faq__q"
            type="button"
            :aria-expanded="open === i"
            :aria-controls="`faq-a-${i}`"
            @click="toggle(i)"
          >
            <span class="faq__text">{{ item.q }}</span>
            <span
              class="faq__sign"
              aria-hidden="true"
            >{{ open === i ? '−' : '+' }}</span>
          </button>

          <div
            :id="`faq-a-${i}`"
            class="faq__a"
            :hidden="open !== i"
          >
            <p>{{ item.a }}</p>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.faq {
  padding: 8px 24px;
}

.faq__item + .faq__item {
  border-top: 1px solid var(--line-soft);
}

.faq__q {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  width: 100%;
  padding: 18px 0;
  border: 0;
  background: none;
  text-align: left;
  cursor: pointer;
}

.faq__text {
  font-size: 17px;
  font-weight: 600;
}

.faq__sign {
  flex-shrink: 0;
  font-size: 20px;
  line-height: 1;
  color: var(--vermilion);
}

.faq__a {
  padding-bottom: 20px;
}

.faq__a p {
  max-width: 760px;
  margin: 0;
  font-size: 15px;
  line-height: 1.8;
  color: var(--ink-muted);
}

@media (max-width: 600px) {
  .faq {
    padding: 4px 16px;
  }

  .faq__text {
    font-size: 16px;
  }
}
</style>
