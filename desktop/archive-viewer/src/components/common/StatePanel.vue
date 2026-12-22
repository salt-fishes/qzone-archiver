<template>
  <div class="state-panel" :class="`state-panel--${kind}`" :role="kind === 'error' ? 'alert' : 'status'">
    <div class="state-panel-head">
      <span class="state-panel-kicker">{{ kickerText }}</span>
      <span class="state-panel-rule" aria-hidden="true"></span>
    </div>
    <p class="state-panel-title">{{ title }}</p>
    <p v-if="description" class="state-panel-desc">{{ description }}</p>
    <slot />
    <div v-if="$slots.actions" class="state-panel-actions">
      <slot name="actions" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'

/**
 * 统一的空态 / 错误态 / 说明提示面板
 *
 * 沿用「时光档案」纸墨编辑风：纸亮底、墨线框、mono 小标 + 衬线说明，
 * 错误态以朱砂左缘强调；替代各页面各自维护的 .empty-tip / .error-tip。
 */
const props = withDefaults(defineProps<{
  kind?: 'empty' | 'error' | 'notice'
  title: string
  description?: string
  /** 顶部 mono 小标，留空按 kind 派生 */
  kicker?: string
}>(), {
  kind: 'empty'
})

const kickerText = computed(() => {
  if (props.kicker) return props.kicker
  if (props.kind === 'error') return '读取受阻 · Error'
  if (props.kind === 'notice') return '说明 · Note'
  return '空白卷 · Empty'
})
</script>

<style scoped>
.state-panel {
  margin-top: var(--sp-4);
  padding: var(--sp-4);
  border: var(--rule);
  background: var(--paper-raised);
  position: relative;
}

.state-panel--error {
  border-left: 2px solid var(--vermilion);
}

.state-panel--notice {
  border-style: dashed;
  background: transparent;
}

.state-panel-head {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
  margin-bottom: var(--sp-2);
}

.state-panel-kicker {
  flex: none;
  font-family: var(--font-mono);
  font-size: 0.62rem;
  letter-spacing: 0.2em;
  text-transform: uppercase;
  color: var(--vermilion);
}

.state-panel--empty .state-panel-kicker,
.state-panel--notice .state-panel-kicker {
  color: var(--ink-muted);
}

.state-panel-rule {
  flex: 1;
  border-top: var(--rule-dot);
}

.state-panel-title {
  font-family: var(--font-serif-cn);
  font-size: 1.05rem;
  font-weight: 600;
  line-height: 1.5;
  color: var(--ink);
}

.state-panel-desc {
  margin-top: var(--sp-1);
  max-width: 62ch;
  font-family: var(--font-serif-cn);
  font-size: 0.85rem;
  line-height: 1.75;
  color: var(--ink-muted);
}

.state-panel-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sp-2);
  margin-top: var(--sp-3);
}

@media (max-width: 600px) {
  .state-panel {
    padding: var(--sp-3);
  }
}
</style>
