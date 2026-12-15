<script setup>
/** 附录 · 答问：行线式折叠，不做卡片 */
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
    <div class="book">
      <div class="chapter">
        <div class="chapter__num">
          <span class="chapter__han">附</span>
          <span class="mono mono--muted chapter__vol">APPENDIX</span>
        </div>
        <div>
          <p class="mono chapter__eyebrow">
            <span class="mark" />附录 · 答问
          </p>
          <h2 class="chapter__title">
            你大概想先问这些
          </h2>
          <p class="chapter__lede">
            还有别的问题？仓库的 Issues 一直开着。
          </p>
        </div>
      </div>

      <hr class="rule-ink chapter__rule">

      <div class="faq">
        <div
          v-for="(item, i) in FAQS"
          :key="item.q"
          class="faq__item"
        >
          <button
            class="faq__q"
            type="button"
            :aria-expanded="open === i"
            @click="toggle(i)"
          >
            <span class="mono faq__mark">问</span>
            <span class="faq__text">{{ item.q }}</span>
            <span
              class="faq__sign"
              aria-hidden="true"
            >{{ open === i ? '−' : '+' }}</span>
          </button>

          <div
            class="faq__a"
            :class="{ 'is-open': open === i }"
          >
            <p>
              <span class="mono faq__mark faq__mark--a">答</span>
              {{ item.a }}
            </p>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.faq {
  border-top: 1px solid var(--ink);
}

.faq__item {
  border-bottom: 1px solid var(--line);
}

.faq__q {
  display: grid;
  grid-template-columns: 32px minmax(0, 1fr) 24px;
  gap: 14px;
  align-items: baseline;
  width: 100%;
  padding: 17px 0;
  border: 0;
  background: none;
  text-align: left;
  cursor: pointer;
}

.faq__mark {
  font-family: var(--book-body);
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 0.05em;
  color: var(--vermilion);
}

.faq__mark--a {
  margin-right: 6px;
}

.faq__text {
  font-size: 15px;
  font-weight: 600;
}

.faq__sign {
  justify-self: end;
  font-size: 16px;
  line-height: 1;
  color: var(--vermilion);
}

.faq__a {
  display: grid;
  grid-template-rows: 0fr;
  transition: grid-template-rows var(--dur-3) var(--ease-out);
}

.faq__a.is-open {
  grid-template-rows: 1fr;
}

.faq__a p {
  overflow: hidden;
  margin: 0;
  padding: 0 40px 0 46px;
  font-size: 13px;
  line-height: 1.95;
  color: var(--ink-muted);
}

.faq__a.is-open p {
  padding-bottom: 20px;
}

@media (max-width: 600px) {
  .faq__q {
    grid-template-columns: 24px minmax(0, 1fr) 20px;
    gap: 10px;
  }

  .faq__a p {
    padding-left: 34px;
    padding-right: 0;
  }
}
</style>
