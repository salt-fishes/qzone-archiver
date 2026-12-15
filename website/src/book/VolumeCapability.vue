<script setup>
/** 卷二 · 能力：十类目次表 + 六项能力 + 数据流向示意 */
import { CONTENT_TYPES, CAPABILITIES } from '../data.js';
</script>

<template>
  <section
    id="vol-2"
    class="section"
  >
    <div class="book">
      <div class="chapter">
        <div class="chapter__num">
          <span class="chapter__han">貳</span>
          <span class="mono mono--muted chapter__vol">VOL. II</span>
        </div>
        <div>
          <p class="mono chapter__eyebrow">
            <span class="mark" />卷二 · 能力
          </p>
          <h2 class="chapter__title">
            十类内容，一次装订
          </h2>
          <p class="chapter__lede">
            十类内容各有各的结构：文本、媒体、关系。它们最终都落到同一个文件夹里，被同一套查看器读出来。
          </p>
        </div>
      </div>

      <hr class="rule-ink chapter__rule">

      <!-- 目次式索引 -->
      <div
        v-reveal
        class="index reveal"
      >
        <div class="index__head mono">
          <span>№</span>
          <span>类目</span>
          <span class="index__desc">说明</span>
          <span class="index__kind">类型</span>
        </div>
        <div
          v-for="t in CONTENT_TYPES"
          :key="t.no"
          class="index__row"
        >
          <span class="mono index__no">{{ t.no }}</span>
          <span class="index__name">
            <strong>{{ t.label }}</strong>
            <em>{{ t.en }}</em>
          </span>
          <span class="index__desc">{{ t.desc }}</span>
          <span class="mono index__kind">{{ t.kind }}</span>
        </div>
      </div>

      <!-- 六项能力 -->
      <div class="caps">
        <article
          v-for="(c, i) in CAPABILITIES"
          :key="c.no"
          v-reveal
          class="cap reveal"
          :style="{ '--reveal-delay': `${(i % 3) * 70}ms` }"
        >
          <p class="mono mono--muted cap__no">
            {{ c.no }} — {{ c.en }}
          </p>
          <h3 class="cap__title">
            {{ c.title }}
          </h3>
          <p class="cap__desc">
            {{ c.desc }}
          </p>
        </article>
      </div>

      <!-- 流向示意 -->
      <div class="flowblock">
        <p class="mono mono--muted flowblock__label">
          数据流向 · DATA FLOW
        </p>

        <div class="flow">
          <div class="flow__remote">
            <p class="mono mono--muted">
              线上
            </p>
            <div class="flow__node">
              <strong>QQ 空间</strong>
              <span>说说 · 相册 · 日志</span>
            </div>
          </div>

          <div class="flow__link">
            <span class="mono mono--muted">扫码 · 采集</span>
          </div>

          <div class="flow__local">
            <p class="mono mono--muted flow__tag">
              你的电脑 · 无中转
            </p>
            <div class="flow__node">
              <strong>桌面端引擎</strong>
              <span>采集 · 校验 · 装订</span>
            </div>
            <div class="flow__vlink" />
            <div class="flow__node flow__node--strong">
              <strong>静态档案</strong>
              <span>index.html</span>
            </div>
          </div>
        </div>

        <p class="mono mono--muted flowblock__note">
          备份产物 = 一个文件夹 · 双击 index.html 即可阅读 · 无需安装任何运行时
        </p>
      </div>
    </div>
  </section>
</template>

<style scoped>
.caps {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0 40px;
  margin-top: 56px;
}

.cap {
  padding: 22px 0 26px;
  border-top: 1px solid var(--ink);
}

.cap__no {
  margin: 0 0 10px;
}

.cap__title {
  margin: 0 0 8px;
  font-size: 16px;
  font-weight: 700;
}

.cap__desc {
  margin: 0;
  font-size: 13px;
  line-height: 1.9;
  color: var(--ink-muted);
}

.flowblock {
  margin-top: 56px;
  padding-top: 24px;
  border-top: 1px solid var(--line);
}

.flowblock__label {
  margin: 0 0 16px;
}

.flowblock__note {
  margin: 14px 0 0;
}

@media (max-width: 860px) {
  .caps {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 560px) {
  .caps {
    grid-template-columns: 1fr;
  }
}
</style>
