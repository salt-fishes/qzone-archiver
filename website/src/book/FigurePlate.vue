<script setup>
/** 图版：细墨线框 + 四角裁切线 + 等宽元数据图注 */
import { asset } from '../utils/asset.js';

const props = defineProps({
  img: { type: String, required: true },
  alt: { type: String, default: '' },
  no: { type: String, default: '' },
  title: { type: String, default: '' },
  meta: { type: String, default: '' },
  desc: { type: String, default: '' },
  eager: { type: Boolean, default: false },
});
</script>

<template>
  <figure class="plate">
    <div class="plate__frame">
      <span
        class="plate__crop plate__crop--tl"
        aria-hidden="true"
      />
      <span
        class="plate__crop plate__crop--tr"
        aria-hidden="true"
      />
      <span
        class="plate__crop plate__crop--bl"
        aria-hidden="true"
      />
      <span
        class="plate__crop plate__crop--br"
        aria-hidden="true"
      />
      <img
        :src="asset(`img/${props.img}`)"
        :alt="props.alt || props.title"
        :loading="props.eager ? 'eager' : 'lazy'"
      >
    </div>

    <figcaption class="plate__cap">
      <p class="mono plate__no">
        {{ props.no }}
      </p>
      <p class="plate__title">
        {{ props.title }}
      </p>
      <p class="mono mono--muted plate__meta">
        {{ props.meta }}
      </p>
      <p
        v-if="props.desc"
        class="plate__desc"
      >
        {{ props.desc }}
      </p>
    </figcaption>
  </figure>
</template>
