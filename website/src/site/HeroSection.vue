<script setup>
/** 首屏：一句话说清是什么 + 下载按钮 + 备份后的样子 */
import { asset } from '../utils/asset.js';
import { HERO } from '../data.js';
</script>

<template>
  <section
    id="top"
    class="hero"
  >
    <div class="container hero__grid">
      <div class="hero__text">
        <p class="hero__kicker">
          {{ HERO.kicker }}
        </p>

        <h1 class="hero__title">
          <span
            v-for="line in HERO.titleLines"
            :key="line"
          >{{ line }}</span>
        </h1>

        <p class="hero__lead">
          {{ HERO.lead }}
        </p>

        <div class="hero__actions">
          <a
            class="btn btn--primary"
            href="#download"
          >{{ HERO.primaryCta }}</a>
          <a
            class="btn btn--quiet"
            href="#how"
          >{{ HERO.secondaryCta }}</a>
        </div>

        <ul class="hero__facts">
          <li
            v-for="f in HERO.facts"
            :key="f"
          >
            {{ f }}
          </li>
        </ul>
      </div>

      <figure class="hero__shot card">
        <img
          :src="asset(`img/${HERO.shot.img}`)"
          :alt="HERO.shot.alt"
          width="1600"
          height="1000"
          fetchpriority="high"
          decoding="async"
        >
        <figcaption class="hero__cap">
          {{ HERO.shot.caption }}
        </figcaption>
      </figure>
    </div>
  </section>
</template>

<style scoped>
.hero {
  padding: 72px 0 96px;
}

.hero__grid {
  display: grid;
  grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
  gap: 56px;
  align-items: center;
}

.hero__kicker {
  margin: 0 0 20px;
  font-size: 14px;
  color: var(--ink-muted);
}

.hero__title {
  margin: 0 0 24px;
  font-size: clamp(30px, 3.6vw, 48px);
  font-weight: 700;
  line-height: 1.26;
  letter-spacing: 0.01em;
  text-wrap: balance;
}

.hero__title span {
  display: block;
}

.hero__lead {
  max-width: 520px;
  margin: 0 0 32px;
  font-size: 17px;
  line-height: 1.85;
  color: var(--ink-muted);
}

.hero__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}

.hero__facts {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 24px;
  margin: 36px 0 0;
  padding: 0;
  list-style: none;
  font-size: 14px;
  color: var(--ink-muted);
}

.hero__facts li {
  position: relative;
  padding-left: 14px;
}

.hero__facts li::before {
  content: '';
  position: absolute;
  left: 0;
  top: 0.72em;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--vermilion);
}

.hero__shot {
  margin: 0;
  overflow: hidden;
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow);
}

.hero__shot img {
  width: 100%;
}

.hero__cap {
  padding: 12px 18px;
  border-top: 1px solid var(--line-soft);
  font-size: 14px;
  color: var(--ink-muted);
}

@media (max-width: 980px) {
  .hero {
    padding: 48px 0 72px;
  }

  .hero__grid {
    grid-template-columns: 1fr;
    gap: 40px;
  }
}

@media (max-width: 600px) {
  .hero__title {
    font-size: 32px;
  }

  .hero__actions .btn {
    width: 100%;
  }
}
</style>
