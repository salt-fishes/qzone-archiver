<template>
  <div class="section-head">
    <span class="section-num">{{ num }}</span>
    <h2 class="section-title"><WipeTitle>{{ title }}</WipeTitle></h2>
    <span v-if="meta" class="section-meta">{{ meta }}</span>
  </div>
</template>

<script setup lang="ts">
import WipeTitle from '@/components/common/WipeTitle.vue'

/** 模块页统一章节头：章节号 + 扫版标题 + 右侧元信息 */
defineProps<{
  /** 章节号，如 `§ 01` */
  num: string
  title: string
  meta?: string
}>()
</script>
