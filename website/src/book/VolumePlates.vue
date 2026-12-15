<script setup>
/** 卷四 · 图版：查看器截图（页签 + 大图版 + 印样条） */
import { ref } from 'vue';
import FigurePlate from './FigurePlate.vue';
import { asset } from '../utils/asset.js';
import { PLATES } from '../data.js';

const plates = PLATES;
const active = ref(plates[0]);
</script>

<template>
  <section
    id="vol-4"
    class="section"
  >
    <div class="book">
      <div class="chapter">
        <div class="chapter__num">
          <span class="chapter__han">肆</span>
          <span class="mono mono--muted chapter__vol">VOL. IV</span>
        </div>
        <div>
          <p class="mono chapter__eyebrow">
            <span class="mark" />卷四 · 图版
          </p>
          <h2 class="chapter__title">
            打开它，是一本书，不是一个文件夹
          </h2>
          <p class="chapter__lede">
            备份完成得到的是一个自带查看器的静态档案：双击 index.html 即可阅读，无需安装、无需联网。以下为查看器实拍。
          </p>
        </div>
      </div>

      <hr class="rule-ink chapter__rule">

      <div
        class="tabs"
        role="tablist"
        aria-label="档案查看器图版"
      >
        <button
          v-for="p in plates"
          :key="p.id"
          class="tab"
          :class="{ 'is-active': active.id === p.id }"
          type="button"
          role="tab"
          :aria-selected="active.id === p.id"
          @click="active = p"
        >
          <span class="tab__no">{{ p.no }}</span>{{ p.label }}
        </button>
      </div>

      <div
        :key="active.id"
        class="plate-wrap"
      >
        <FigurePlate
          :img="active.img"
          :alt="active.title"
          :no="`图版 ${active.no}`"
          :title="active.title"
          :meta="active.meta"
          :desc="active.desc"
        />
      </div>

      <div class="contact">
        <button
          v-for="p in plates"
          :key="p.id"
          class="contact__item"
          :class="{ 'is-active': active.id === p.id }"
          type="button"
          :aria-label="`切换到图版 ${p.no}：${p.label}`"
          @click="active = p"
        >
          <img
            :src="asset(`img/${p.img}`)"
            alt=""
            loading="lazy"
          >
          <span class="contact__cap">
            <span>{{ p.label }}</span>
            <span class="mono">{{ p.no }}</span>
          </span>
        </button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.plate-wrap {
  margin-top: 32px;
  animation: plate-in var(--dur-3) var(--ease-out);
}

@keyframes plate-in {
  from {
    opacity: 0;
    transform: translateY(6px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
</style>
