<template>
  <div class="seg-head" :class="{ 'is-collapsed': seg.collapsed }">
    <button
      type="button"
      class="seg-toggle"
      :aria-expanded="!seg.collapsed"
      :title="seg.collapsed ? `展开 ${seg.label}（${seg.count} 条）` : `折叠 ${seg.label}（${seg.count} 条）`"
      @click="$emit('toggle', seg.id)"
    >
      <span class="seg-mark" aria-hidden="true">{{ seg.collapsed ? '▸' : '▾' }}</span>
      <h3 class="seg-title">{{ seg.label }}</h3>
      <span class="seg-count">{{ seg.count }} 条</span>
      <span v-if="seg.collapsed" class="seg-hint">已折叠</span>
    </button>
    <DensityToggle :grid-available="gridAvailable" />
  </div>
</template>

<script setup lang="ts">
import DensityToggle from './DensityToggle.vue'

/** 分段头（§4.1）：点击年份 / 分组标题折叠或展开该段；
 *  网格密度下 sticky 悬停；流式下为分组分隔行（当前卷由 VirtualList 的常驻指示条负责） */
defineProps<{
  seg: { id: string; label: string; count: number; collapsed?: boolean }
  /** 该列表是否支持网格密度（超长列表回退流式时置 false） */
  gridAvailable?: boolean
}>()

defineEmits<{ toggle: [id: string] }>()
</script>

<style scoped>
.seg-head {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
  padding: var(--sp-1) var(--sp-2);
  background: var(--paper-raised);
  border-bottom: var(--line-1);
}

.seg-head.is-collapsed {
  background: var(--paper);
}

/* 网格（非虚拟）模式下分段头 sticky 悬停于报头之下；
   流式（虚拟滚动）行由 transform 定位，sticky 不生效，由常驻指示条接管 */
:global(.vl-grid .seg-head) {
  position: sticky;
  top: 0;
  z-index: 5;
}

.seg-toggle {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: var(--sp-2);
  padding: 0;
  border: none;
  background: transparent;
  font: inherit;
  color: inherit;
  text-align: left;
  cursor: pointer;
}

.seg-toggle:focus-visible {
  outline: 2px solid var(--vermilion);
  outline-offset: 2px;
}

.seg-mark {
  flex: none;
  font-family: var(--font-mono);
  font-size: 0.7rem;
  color: var(--vermilion);
  transition: color var(--dur-1) var(--ease-out);
}

.seg-title {
  font-family: var(--font-serif-cn);
  font-size: 0.95rem;
  font-weight: 600;
  color: var(--ink);
  line-height: 1.4;
  margin: 0;
  transition: color var(--dur-1) var(--ease-out);
}

.seg-toggle:hover .seg-title,
.seg-toggle:hover .seg-mark {
  color: var(--vermilion);
}

.seg-count {
  flex: none;
  font-family: var(--font-mono);
  font-size: 0.65rem;
  color: var(--ink-muted);
  letter-spacing: 0.05em;
}

.seg-hint {
  flex: none;
  font-family: var(--font-mono);
  font-size: 0.58rem;
  letter-spacing: 0.08em;
  color: var(--vermilion);
}

/* 移动端：一行放下 卷记 + 计数 + 密度切换 */
@media (max-width: 600px) {
  .seg-head {
    gap: var(--sp-1);
    padding: var(--sp-1) var(--sp-2);
  }
  .seg-toggle {
    gap: var(--sp-1);
  }
  .seg-title {
    font-size: 0.85rem;
    flex: none;
    white-space: nowrap;
  }
  .seg-mark { flex: none; }
  .seg-count {
    flex: none;
    font-size: 0.58rem;
  }
  .seg-hint { display: none; }
}
</style>
