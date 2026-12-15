<script setup>
/** 卷五 · 声明：三条隐私条款 + 技术参数 + 印章 */
import { PRIVACY, TECH_SPECS } from '../data.js';
</script>

<template>
  <section
    id="vol-5"
    class="section"
  >
    <div class="book">
      <div class="chapter">
        <div class="chapter__num">
          <span class="chapter__han">伍</span>
          <span class="mono mono--muted chapter__vol">VOL. V</span>
        </div>
        <div>
          <p class="mono chapter__eyebrow">
            <span class="mark" />卷五 · 声明
          </p>
          <h2 class="chapter__title">
            你的空间数据，只该在你手里
          </h2>
          <p class="chapter__lede">
            空间档案没有账号体系、没有云端存储、没有数据上报——这不是功能缺失，是设计前提。
          </p>
        </div>
      </div>

      <hr class="rule-ink chapter__rule">

      <div class="statement">
        <div class="clauses">
          <div
            v-for="(p, i) in PRIVACY"
            :key="p.no"
            v-reveal
            class="clause reveal"
            :style="{ '--reveal-delay': `${i * 70}ms` }"
          >
            <span class="clause__no">{{ p.no }}</span>
            <div>
              <h3 class="clause__title">
                {{ p.title }}
              </h3>
              <p class="clause__desc">
                {{ p.desc }}
              </p>
            </div>
          </div>
        </div>

        <aside class="statement__side">
          <p class="mono mono--muted statement__label">
            技术参数 · SPEC
          </p>
          <dl class="spec">
            <div
              v-for="s in TECH_SPECS"
              :key="s.k"
              class="spec__row"
            >
              <dt class="mono mono--muted">{{ s.k }}</dt>
              <dd>{{ s.v }}</dd>
            </div>
          </dl>

          <span class="seal seal--line seal--small statement__seal">
            <span class="seal__text">本地<br>优先</span>
          </span>
        </aside>
      </div>
    </div>
  </section>
</template>

<style scoped>
.statement {
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(0, 0.65fr);
  gap: 56px;
  align-items: start;
}

.clauses {
  border-top: 1px solid var(--ink);
}

.clause {
  display: grid;
  grid-template-columns: 40px minmax(0, 1fr);
  gap: 16px;
  padding: 22px 0;
  border-bottom: 1px solid var(--line);
}

.clause__no {
  font-size: 15px;
  font-weight: 700;
  line-height: 1.5;
  color: var(--vermilion);
}

.clause__title {
  margin: 0 0 6px;
  font-size: 15px;
  font-weight: 700;
}

.clause__desc {
  margin: 0;
  font-size: 13px;
  line-height: 1.95;
  color: var(--ink-muted);
}

.statement__side {
  position: relative;
  padding-left: 40px;
  border-left: 1px solid var(--line);
  min-height: 100%;
}

.statement__label {
  margin: 0 0 12px;
}

.statement__seal {
  margin-top: 32px;
  display: inline-flex;
}

@media (max-width: 900px) {
  .statement {
    grid-template-columns: 1fr;
    gap: 32px;
  }

  .statement__side {
    padding-left: 0;
    padding-top: 28px;
    border-left: 0;
    border-top: 1px solid var(--line);
  }
}
</style>
