<script setup>
/** 站点骨架：报头 + 封面 + 五卷 + 发行 + 答问 + 版权页 */
import { onMounted, nextTick } from 'vue';
import BookMasthead from './BookMasthead.vue';
import CoverSection from './CoverSection.vue';
import VolumeWhy from './VolumeWhy.vue';
import VolumeCapability from './VolumeCapability.vue';
import VolumeFlow from './VolumeFlow.vue';
import VolumePlates from './VolumePlates.vue';
import VolumeStatement from './VolumeStatement.vue';
import VolumeRelease from './VolumeRelease.vue';
import VolumeQuestions from './VolumeQuestions.vue';
import BookColophon from './BookColophon.vue';

onMounted(async () => {
  // 带锚点直达：等区块渲染完再滚（instant 避免无头/后台环境停在半路）
  await nextTick();
  if (window.location.hash) {
    const target = document.querySelector(window.location.hash);
    target?.scrollIntoView({ behavior: 'instant', block: 'start' });
  }
});
</script>

<template>
  <BookMasthead />
  <main>
    <CoverSection />
    <VolumeWhy />
    <VolumeCapability />
    <VolumeFlow />
    <VolumePlates />
    <VolumeStatement />
    <VolumeRelease />
    <VolumeQuestions />
  </main>
  <BookColophon />
</template>
