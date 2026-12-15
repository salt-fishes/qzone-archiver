<script setup>
/** 卷三 · 流程：四步 + 示例运行日志 + 运行条件 */
import { STEPS, LOG_LINES, REQUIREMENTS } from '../data.js';
</script>

<template>
  <section
    id="vol-3"
    class="section"
  >
    <div class="book">
      <div class="chapter">
        <div class="chapter__num">
          <span class="chapter__han">叁</span>
          <span class="mono mono--muted chapter__vol">VOL. III</span>
        </div>
        <div>
          <p class="mono chapter__eyebrow">
            <span class="mark" />卷三 · 流程
          </p>
          <h2 class="chapter__title">
            四步，把十年搬回家
          </h2>
          <p class="chapter__lede">
            全程图形界面引导。第一次用也不会卡壳；跑到一半要关机，也可以先暂停。
          </p>
        </div>
      </div>

      <hr class="rule-ink chapter__rule">

      <ol class="steps">
        <li
          v-for="(s, i) in STEPS"
          :key="s.en"
          v-reveal
          class="step reveal"
          :style="{ '--reveal-delay': `${i * 70}ms` }"
        >
          <span class="step__han">{{ s.no }}</span>
          <p class="mono mono--muted step__en">{{ s.en }}</p>
          <h3 class="step__title">{{ s.title }}</h3>
          <p class="step__desc">{{ s.desc }}</p>
        </li>
      </ol>

      <div class="runtime">
        <div
          v-reveal
          class="log reveal"
        >
          <div class="log__head">
            <span class="mono">
              <span class="log__dot" />运行日志 · RUN LOG
            </span>
            <span class="mono mono--muted">示例</span>
          </div>
          <ul class="log__rows">
            <li
              v-for="l in LOG_LINES"
              :key="l.t"
              class="log__row"
            >
              <span class="log__t">{{ l.t }}</span>
              <span class="log__k">{{ l.k }}</span>
              <span class="log__v">{{ l.v }}</span>
            </li>
          </ul>
          <p class="log__foot mono">
            依据真实任务输出重排 · 数字取自示例档案
          </p>
        </div>

        <aside class="runtime__side">
          <p class="mono mono--muted runtime__label">
            运行条件
          </p>
          <dl class="spec">
            <div
              v-for="r in REQUIREMENTS"
              :key="r.k"
              class="spec__row"
            >
              <dt class="mono mono--muted">{{ r.k }}</dt>
              <dd>{{ r.v }}</dd>
            </div>
          </dl>
          <p class="runtime__note">
            备份过程中可以随时暂停；关闭应用也不会丢进度，下次接着跑。
          </p>
        </aside>
      </div>
    </div>
  </section>
</template>

<style scoped>
.steps {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0 32px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.step {
  padding-top: 20px;
  border-top: 1px solid var(--ink);
}

.step__han {
  display: block;
  font-size: 34px;
  font-weight: 700;
  line-height: 1;
}

.step__en {
  margin: 10px 0 14px;
}

.step__title {
  margin: 0 0 8px;
  font-size: 16px;
  font-weight: 700;
}

.step__desc {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.9;
  color: var(--ink-muted);
}

.runtime {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(0, 0.8fr);
  gap: 48px;
  margin-top: 64px;
  padding-top: 32px;
  border-top: 1px solid var(--line);
  align-items: start;
}

.runtime__side {
  padding-left: 40px;
  border-left: 1px solid var(--line);
}

.runtime__label {
  margin: 0 0 12px;
}

.runtime__note {
  margin: 20px 0 0;
  font-size: 12.5px;
  line-height: 1.9;
  color: var(--ink-muted);
}

@media (max-width: 900px) {
  .steps {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 28px 32px;
  }

  .runtime {
    grid-template-columns: 1fr;
    gap: 32px;
  }

  .runtime__side {
    padding-left: 0;
    padding-top: 28px;
    border-left: 0;
    border-top: 1px solid var(--line);
  }
}

@media (max-width: 560px) {
  .steps {
    grid-template-columns: 1fr;
  }
}
</style>
