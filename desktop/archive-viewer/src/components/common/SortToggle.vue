<template>
  <div class="sort-control" role="group" :aria-label="ariaLabel || '排序方式'">
    <span v-if="label" class="sort-label">{{ label }}</span>
    <div class="sort-seg">
      <button
        v-for="opt in options"
        :key="opt.value"
        type="button"
        class="sort-btn"
        :class="{ active: modelValue === opt.value }"
        :aria-pressed="modelValue === opt.value"
        :title="opt.title || opt.label"
        @click="$emit('update:modelValue', opt.value)"
      >{{ opt.label }}</button>
    </div>
  </div>
</template>

<script lang="ts">
/** 列表排序分段按钮（与阅读密度切换同款墨底分段样式） */
export interface SortOption {
  value: string
  label: string
  title?: string
}
</script>

<script setup lang="ts">
withDefaults(defineProps<{
  modelValue: string
  options?: SortOption[]
  label?: string
  ariaLabel?: string
}>(), {
  options: () => [
    { value: 'desc', label: '时间倒序', title: '按时间倒序（最新在前）' },
    { value: 'asc', label: '时间正序', title: '按时间正序（最早在前）' },
  ],
})

defineEmits<{ 'update:modelValue': [value: string] }>()
</script>

<style scoped>
.sort-control {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: var(--sp-1);
}

.sort-label {
  font-family: var(--font-mono);
  font-size: 0.6rem;
  letter-spacing: 0.14em;
  color: var(--ink-muted);
}

.sort-seg {
  display: inline-flex;
  align-items: stretch;
  border: var(--line-1);
  background: var(--paper-raised);
  font-family: var(--font-mono);
  font-size: 0.62rem;
  color: var(--ink-muted);
}

.sort-btn {
  padding: 3px 8px;
  border: none;
  background: transparent;
  font-family: var(--font-mono);
  font-size: 0.62rem;
  letter-spacing: 0.06em;
  color: var(--ink-muted);
  white-space: nowrap;
  cursor: pointer;
  transition: color var(--dur-1) var(--ease-out), background var(--dur-1) var(--ease-out);
}

.sort-btn + .sort-btn {
  border-left: var(--line-1);
}

.sort-btn:hover {
  color: var(--ink);
}

.sort-btn.active {
  background: var(--ink);
  color: var(--paper);
}

@media (max-width: 600px) {
  .sort-control {
    margin-left: 0;
    width: 100%;
  }
  .sort-seg {
    flex: 1;
  }
  .sort-btn {
    flex: 1;
    min-height: 32px;
    padding: 6px 8px;
  }
}
</style>
