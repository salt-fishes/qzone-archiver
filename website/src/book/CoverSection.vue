<script setup>
/** 封面：主标题 + 版权栏 + 图版 Ⅰ（档案查看器实拍） */
import FigurePlate from './FigurePlate.vue';
import { PRODUCT, PLATES } from '../data.js';

const SPEC = [
  { k: '收录', v: '10 类内容' },
  { k: '形态', v: '静态 HTML 档案' },
  { k: '体积', v: '你的硬盘' },
  { k: '许可', v: PRODUCT.license },
  { k: '版本', v: `v${PRODUCT.version}` },
];

const coverPlate = PLATES[0];
</script>

<template>
  <section
    id="cover"
    class="cover"
  >
    <div class="book cover__grid">
      <div class="cover__main">
        <p class="mono mono--muted cover__kicker">
          本地化备份 · WINDOWS 10+ · 开源
        </p>

        <h1 class="cover__title">
          <span class="cover__line">把十年，</span>
          <span class="cover__line">装订成册。</span>
        </h1>

        <div class="cover__lead-rule" />

        <p class="cover__lead">
          说说、相册、日志、留言、访客……你留在 QQ 空间里的东西，值得一份不依赖任何服务器的副本。扫码一次，剩下的交给它。
        </p>

        <div class="cover__actions">
          <a
            class="btn-ink"
            href="#download"
          >
            下载 Windows 版
            <span aria-hidden="true">↓</span>
          </a>
          <a
            class="btn-quiet"
            href="#vol-1"
          >先看看样章 <span aria-hidden="true">→</span></a>
        </div>

        <ul class="cover__facts">
          <li>10 类内容</li>
          <li>4 步</li>
          <li>1 次扫码</li>
          <li>0 台服务器</li>
        </ul>
      </div>

      <aside class="cover__aside">
        <p class="mono mono--muted cover__edition">
          第伍卷 二〇二六
        </p>

        <dl class="spec">
          <div
            v-for="s in SPEC"
            :key="s.k"
            class="spec__row"
          >
            <dt class="mono mono--muted">{{ s.k }}</dt>
            <dd>{{ s.v }}</dd>
          </div>
        </dl>

        <span class="seal seal--red cover__seal">
          <span class="seal__text">空间<br>档案</span>
        </span>
      </aside>
    </div>

    <div
      v-reveal
      class="book cover__plate reveal"
    >
      <FigurePlate
        :img="coverPlate.img"
        :alt="coverPlate.title"
        :no="`图版 ${coverPlate.no}`"
        :title="coverPlate.title"
        :meta="coverPlate.meta"
        :desc="coverPlate.desc"
        eager
      />
    </div>

    <div class="book">
      <hr class="rule cover__bottom">
    </div>
  </section>
</template>

<style scoped>
.cover {
  padding: 88px 0 0;
}

.cover__grid {
  display: grid;
  grid-template-columns: minmax(0, 1.62fr) minmax(0, 1fr);
  gap: 56px;
  padding-bottom: 56px;
}

.cover__kicker {
  margin: 0 0 28px;
}

.cover__title {
  position: relative;
  margin: 0;
  padding-bottom: 8px;
  overflow: hidden;
  font-family: var(--book-body);
  font-size: clamp(44px, 6.6vw, 78px);
  font-weight: 700;
  line-height: 1.14;
  letter-spacing: 0.01em;
}

/* 朱砂扫版：印张经过一次（§3.1） */
.cover__title::after {
  content: '';
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  width: 42%;
  background: linear-gradient(90deg, transparent, rgba(181, 67, 42, 0.16), transparent);
  animation: sweep-pass 1000ms var(--ease-sweep) 260ms both;
  pointer-events: none;
}

.cover__line {
  display: block;
  animation: rise-in 620ms var(--ease-out) both;
}

.cover__line:nth-child(2) {
  animation-delay: 110ms;
}

.cover__lead-rule {
  width: 64px;
  height: 1px;
  margin: 34px 0 22px;
  background: var(--ink);
  transform-origin: left center;
  animation: line-draw 700ms var(--ease-sweep) 320ms both;
}

.cover__lead {
  max-width: 520px;
  margin: 0 0 34px;
  font-size: 14px;
  line-height: 1.95;
  color: var(--ink-muted);
}

.cover__actions {
  display: flex;
  align-items: center;
  gap: 28px;
  flex-wrap: wrap;
}

.cover__facts {
  display: flex;
  flex-wrap: wrap;
  margin: 44px 0 0;
  padding: 0;
  list-style: none;
  font-family: var(--book-mono);
  font-size: 10px;
  letter-spacing: 0.12em;
  color: var(--ink-muted);
}

.cover__facts li + li {
  border-left: 1px solid var(--line);
  margin-left: 14px;
  padding-left: 14px;
}

/* 右侧版权栏 */
.cover__aside {
  position: relative;
  padding-left: 40px;
  padding-right: 56px;
  border-left: 1px solid var(--line);
}

.cover__edition {
  position: absolute;
  right: 0;
  bottom: 96px;
  margin: 0;
  writing-mode: vertical-rl;
  letter-spacing: 0.34em;
}

.cover__seal {
  position: absolute;
  right: 0;
  bottom: -6px;
}

/* 图版 Ⅰ */
.cover__plate {
  padding-top: 8px;
  padding-bottom: 40px;
}

.cover__bottom {
  margin-bottom: 0;
}

@media (max-width: 980px) {
  .cover__grid {
    grid-template-columns: 1fr;
    gap: 40px;
  }

  .cover__aside {
    padding-left: 0;
    padding-right: 0;
    padding-top: 28px;
    border-left: 0;
    border-top: 1px solid var(--line);
  }

  .cover__edition {
    position: static;
    writing-mode: horizontal-tb;
    letter-spacing: 0.12em;
    margin-bottom: 16px;
  }

  .cover__seal {
    position: static;
    display: inline-flex;
    margin-top: 26px;
  }
}

@media (max-width: 600px) {
  .cover {
    padding-top: 56px;
  }

  .cover__facts li + li {
    margin-left: 10px;
    padding-left: 10px;
  }
}
</style>

