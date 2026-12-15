<script setup>
/** 报头：品牌 + 卷目 + 版本 + 下载；下缘压朱砂阅读进度线 */
import { ref, onMounted, onBeforeUnmount } from 'vue';
import { PRODUCT } from '../data.js';

const NAV = [
  { id: 'vol-1', vol: '卷一', label: '缘起' },
  { id: 'vol-2', vol: '卷二', label: '能力' },
  { id: 'vol-3', vol: '卷三', label: '流程' },
  { id: 'vol-4', vol: '卷四', label: '图版' },
  { id: 'vol-5', vol: '卷五', label: '声明' },
  { id: 'faq', vol: '附录', label: '答问' },
];

const progress = ref(0);
const active = ref('');

function onScroll() {
  const max = document.documentElement.scrollHeight - window.innerHeight;
  progress.value = max > 0 ? Math.min(100, (window.scrollY / max) * 100) : 0;

  let current = '';
  for (const item of NAV) {
    const el = document.getElementById(item.id);
    if (el && el.getBoundingClientRect().top <= window.innerHeight * 0.34) current = item.id;
  }
  active.value = current;
}

onMounted(() => {
  onScroll();
  window.addEventListener('scroll', onScroll, { passive: true });
});

onBeforeUnmount(() => {
  window.removeEventListener('scroll', onScroll);
});
</script>

<template>
  <header class="masthead">
    <div class="book masthead__inner">
      <a
        class="masthead__brand"
        href="#cover"
      >
        <span class="masthead__name">{{ PRODUCT.name }}</span>
        <span class="mono mono--muted masthead__latin">QZONE ARCHIVER</span>
      </a>

      <nav class="masthead__nav">
        <a
          v-for="n in NAV"
          :key="n.id"
          class="masthead__link"
          :class="{ 'is-active': active === n.id }"
          :href="`#${n.id}`"
        >
          <span class="masthead__vol">{{ n.vol }}</span>{{ n.label }}
        </a>
      </nav>

      <div class="masthead__end">
        <span class="mono mono--muted masthead__ver">v{{ PRODUCT.version }} · WIN X64</span>
        <a
          class="btn-ink masthead__cta"
          href="#download"
        >下载</a>
      </div>
    </div>
    <div class="masthead__progress">
      <span :style="{ width: `${progress}%` }" />
    </div>
  </header>
</template>

<style scoped>
.masthead {
  position: sticky;
  top: 0;
  z-index: 40;
  background: var(--paper);
  border-bottom: 3px double var(--ink);
}

.masthead__inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 40px;
  height: 66px;
}

.masthead__brand {
  display: flex;
  align-items: baseline;
  gap: 10px;
  flex-shrink: 0;
}

.masthead__name {
  font-size: 19px;
  font-weight: 700;
  letter-spacing: 0.1em;
}

.masthead__latin {
  font-size: 9px;
  letter-spacing: 0.22em;
}

.masthead__nav {
  display: flex;
  align-items: center;
  gap: 22px;
}

.masthead__link {
  display: inline-flex;
  align-items: baseline;
  gap: 5px;
  font-size: 12.5px;
  color: var(--ink-muted);
  transition: color var(--dur-1) ease;
}

.masthead__link:hover,
.masthead__link.is-active {
  color: var(--ink);
}

.masthead__link.is-active {
  font-weight: 600;
}

.masthead__vol {
  font-family: var(--book-mono);
  font-size: 9px;
  letter-spacing: 0.1em;
  opacity: 0.7;
}

.masthead__end {
  display: flex;
  align-items: center;
  gap: 16px;
  flex-shrink: 0;
}

.masthead__ver {
  font-size: 9px;
}

.masthead__cta {
  height: 36px;
  padding: 0 18px;
  font-size: 13px;
}

.masthead__progress {
  position: relative;
  height: 2px;
  margin-bottom: -2px;
  overflow: hidden;
}

.masthead__progress span {
  display: block;
  height: 100%;
  background: var(--vermilion);
  transition: width 90ms linear;
}

@media (max-width: 1040px) {
  .masthead__nav {
    gap: 14px;
  }

  .masthead__latin {
    display: none;
  }
}

@media (max-width: 900px) {
  .masthead__nav {
    display: none;
  }

  .masthead__ver {
    display: none;
  }
}
</style>
