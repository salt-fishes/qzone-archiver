<template>
  <div class="seg-density" role="group" aria-label="阅读密度">
    <button
      type="button"
      class="seg-density-btn"
      :class="{ active: density === 'stream' }"
      :disabled="!gridAvailable"
      @click="set('stream')"
    >流式</button>
    <button
      type="button"
      class="seg-density-btn"
      :class="{ active: density === 'grid' }"
      :disabled="!gridAvailable"
      @click="set('grid')"
    >网格</button>
  </div>
</template>

<script setup lang="ts">
// 阅读密度切换（§4.2）：流式 / 网格；分段头与当前卷指示条共用
import { useDensity } from '@/composables/useDensity'

defineProps<{ gridAvailable?: boolean }>()

const { density, set } = useDensity()
</script>

<style scoped>
.seg-density {
  display: inline-flex;
  align-items: stretch;
  border: var(--line-1);
  background: var(--paper-raised);
  font-family: var(--font-mono);
  font-size: 0.62rem;
  color: var(--ink-muted);
}

.seg-density-btn {
  font-family: var(--font-mono);
  font-size: 0.62rem;
  letter-spacing: 0.08em;
  background: transparent;
  border: none;
  color: var(--ink-muted);
  cursor: pointer;
  padding: 2px 8px;
  transition: color var(--dur-1) var(--ease-out), background var(--dur-1) var(--ease-out);
}

.seg-density-btn + .seg-density-btn {
  border-left: var(--line-1);
}

.seg-density-btn:hover:not(:disabled) { color: var(--ink); }

.seg-density-btn.active {
  background: var(--ink);
  color: var(--paper);
}

.seg-density-btn:disabled { cursor: default; opacity: 0.4; }
</style>
