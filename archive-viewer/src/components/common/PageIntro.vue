<template>
  <div class="page-intro" :class="{ 'is-collapsed': collapsed }" :inert="collapsed">
    <div class="page-intro-inner">
      <PageHeader :num="num" :title="title" :meta="meta" />
      <slot />
    </div>
  </div>
</template>

<script lang="ts">
/**
 * 列表页导语（P4 修正）：章节头 + 筛选 / 搜索摘要 / 排序条。
 *
 * 内部滚动列表（虚拟列表）下滑时整块导语自动收起，把上方约 140–200px 还给阅读区；
 * 上滑、回到顶部或切换路由时恢复。窗口滚动页面（首页 / 视频墙）导语本就会随页面滚走，
 * 无需此组件。收起动画采用 grid-template-rows 1fr → 0fr，期间通过 archive:layout-change
 * 通知 VirtualList 逐帧重算通底高度。
 */
</script>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import PageHeader from '@/components/common/PageHeader.vue'
import { useMotion } from '@/composables/useMotion'

defineProps<{
  num: string
  title: string
  meta?: string
}>()

const route = useRoute()
const { reduced, dur } = useMotion()

const collapsed = ref(false)

let anchorTop = 0
let lastScroller: EventTarget | null = null
let layoutRaf = 0

function broadcastLayout() {
  window.dispatchEvent(new Event('archive:layout-change'))
}

function syncLayoutDuringTransition() {
  cancelAnimationFrame(layoutRaf)
  const until = performance.now() + (reduced.value ? 40 : dur('dur-2') + 40)
  const tick = (now: number) => {
    broadcastLayout()
    if (now < until) layoutRaf = requestAnimationFrame(tick)
    else layoutRaf = 0
  }
  layoutRaf = requestAnimationFrame(tick)
}

function setCollapsed(next: boolean) {
  if (collapsed.value === next) return
  collapsed.value = next
}

function onScroll(e: Event) {
  const t = e.target as HTMLElement | null
  if (!t || t.nodeType !== 1) return
  // 弹窗内部滚动不驱动页面导语
  if (t.closest('.modal-overlay, .modal-window')) return
  const isListScroller = t.classList.contains('vue-recycle-scroller') || t.classList.contains('vl-grid')
  if (!isListScroller) return

  const top = t.scrollTop || 0
  if (t !== lastScroller) {
    lastScroller = t
    anchorTop = 0
  }
  if (top <= 24) {
    setCollapsed(false)
    anchorTop = top
    return
  }
  if (top - anchorTop > 28 && top > 56) {
    setCollapsed(true)
    anchorTop = top
  } else if (anchorTop - top > 18) {
    setCollapsed(false)
    anchorTop = top
  }
}

watch(collapsed, syncLayoutDuringTransition)

// 切页 / 搜索条件变化时恢复导语
watch(() => route.fullPath, () => {
  setCollapsed(false)
  anchorTop = 0
  lastScroller = null
})

onMounted(() => {
  document.addEventListener('scroll', onScroll, { capture: true, passive: true })
})

onBeforeUnmount(() => {
  document.removeEventListener('scroll', onScroll, { capture: true })
  cancelAnimationFrame(layoutRaf)
})
</script>

<style scoped>
.page-intro {
  display: grid;
  grid-template-rows: 1fr;
  opacity: 1;
  transition: grid-template-rows var(--dur-2) var(--ease-out), opacity var(--dur-2) var(--ease-out);
}

.page-intro-inner {
  min-height: 0;
  overflow: hidden;
}

.page-intro.is-collapsed {
  grid-template-rows: 0fr;
  opacity: 0;
  pointer-events: none;
}
</style>
