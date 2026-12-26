<script setup>
/**
 * 站点骨架：导航 + 首屏 + 五个区块 + 页脚
 */
import { onMounted, nextTick } from 'vue';
import SiteHeader from './SiteHeader.vue';
import HeroSection from './HeroSection.vue';
import WhatSection from './WhatSection.vue';
import HowSection from './HowSection.vue';
import LookSection from './LookSection.vue';
import TrustSection from './TrustSection.vue';
import FaqSection from './FaqSection.vue';
import DownloadSection from './DownloadSection.vue';
import SiteFooter from './SiteFooter.vue';

// 带锚点直达（例如别人发来的 /#download）：等区块渲染完再滚
onMounted(async () => {
  await nextTick();
  if (window.location.hash) {
    const target = document.querySelector(window.location.hash);
    target?.scrollIntoView({ behavior: 'instant', block: 'start' });
  }
});
</script>

<template>
  <SiteHeader />
  <main>
    <HeroSection />
    <WhatSection />
    <HowSection />
    <LookSection />
    <TrustSection />
    <FaqSection />
    <DownloadSection />
  </main>
  <SiteFooter />
</template>
