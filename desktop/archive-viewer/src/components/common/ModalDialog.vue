<template>
  <Teleport to="body">
    <Transition name="modal" @after-enter="trapFocus">
      <div
        v-if="modelValue"
        ref="overlayRef"
        class="modal-overlay"
        @pointerdown="onOverlayPointerDown"
        @click.self="handleOverlay"
      >
        <div
          ref="windowRef"
          class="modal-window"
          :class="sizeClass"
          role="dialog"
          aria-modal="true"
          :aria-labelledby="titleId"
        >
          <div class="modal-header">
            <div class="modal-title-wrap">
              <span v-if="kicker" class="modal-kicker">{{ kicker }}</span>
              <h2 :id="titleId" class="modal-title">{{ title }}</h2>
            </div>
            <button ref="closeRef" class="modal-close" type="button" :title="'关闭（Esc）'" aria-label="关闭" @click="close">×</button>
          </div>
          <div class="modal-body">
            <slot />
          </div>
          <div v-if="$slots.footer" class="modal-footer">
            <slot name="footer" />
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, getCurrentInstance, nextTick, onUnmounted, ref, watch } from 'vue'

const props = withDefaults(defineProps<{
  modelValue: boolean
  title?: string
  kicker?: string
  size?: 'sm' | 'md' | 'lg'
  closeOnOverlay?: boolean
}>(), {
  size: 'md',
  closeOnOverlay: true
})

const emit = defineEmits<{ 'update:modelValue': [value: boolean]; close: [] }>()

const sizeClass = computed(() => `modal-${props.size}`)
const titleId = `modal-title-${getCurrentInstance()?.uid ?? Math.random().toString(36).slice(2, 8)}`
const overlayRef = ref<HTMLElement | null>(null)
const windowRef = ref<HTMLElement | null>(null)
const closeRef = ref<HTMLElement | null>(null)

function close() {
  emit('update:modelValue', false)
  emit('close')
}

/** 只有按下与抬起都发生在遮罩上才关闭，避免从弹窗内拖拽选字到遮罩时误关 */
let pointerDownOnOverlay = false

function onOverlayPointerDown(e: PointerEvent) {
  pointerDownOnOverlay = e.target === overlayRef.value
}

function handleOverlay() {
  if (props.closeOnOverlay && pointerDownOnOverlay) close()
  pointerDownOnOverlay = false
}

/** 嵌套弹窗（如详情 → 点赞列表）只让最上层响应 Esc / Tab */
function isTopmost(): boolean {
  if (!windowRef.value) return true
  const windows = document.querySelectorAll('.modal-window')
  return windows[windows.length - 1] === windowRef.value
}

/** 关闭一层弹窗后，只有不存在其他仍打开的弹窗时才恢复页面滚动 */
function releaseBodyScroll() {
  const stillOpen = Array.from(document.querySelectorAll('.modal-overlay')).some(
    el => el !== overlayRef.value && !el.classList.contains('modal-leave-active') && !el.classList.contains('modal-leave-to')
  )
  if (!stillOpen) document.body.style.overflow = ''
}

function handleKeydown(e: KeyboardEvent) {
  if (!props.modelValue || !isTopmost()) return
  if (e.key === 'Escape') {
    e.stopPropagation()
    close()
    return
  }
  // 焦点陷阱（§7）：Tab 循环限制在弹窗内
  if (e.key === 'Tab' && windowRef.value) {
    const focusables = windowRef.value.querySelectorAll<HTMLElement>(
      'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
    )
    if (focusables.length === 0) return
    const first = focusables[0]
    const last = focusables[focusables.length - 1]
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault()
      first.focus()
    }
  }
}

/** 打开后把焦点移入弹窗（关闭按钮）；关闭时还原焦点 */
let lastActive: HTMLElement | null = null

function trapFocus() {
  closeRef.value?.focus()
}

watch(() => props.modelValue, (v) => {
  if (v) {
    lastActive = document.activeElement as HTMLElement | null
    document.addEventListener('keydown', handleKeydown)
    document.body.style.overflow = 'hidden'
  } else {
    document.removeEventListener('keydown', handleKeydown)
    lastActive?.focus?.()
    lastActive = null
    nextTick(() => nextTick(releaseBodyScroll))
  }
})

onUnmounted(() => {
  document.removeEventListener('keydown', handleKeydown)
  releaseBodyScroll()
})
</script>

<style scoped>
.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(33, 29, 23, 0.58);
  z-index: 1000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--sp-3);
  overscroll-behavior: contain;
}

.modal-window {
  background: var(--paper-raised);
  border: 1px solid var(--ink);
  border-radius: var(--radius);
  /* 印刷品无阴影：层级靠遮罩压暗与墨线（§2.3） */
  max-width: 92vw;
  max-height: 90vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.modal-sm { width: 420px; }
.modal-md { width: 640px; }
.modal-lg { width: 960px; }

/* 弹窗动效（§3.1）：遮罩 fade + 面板 scale .98→1，--dur-2 */
.modal-enter-active,
.modal-leave-active {
  transition: opacity var(--dur-2) var(--ease-out);
}

.modal-enter-active .modal-window,
.modal-leave-active .modal-window {
  transition: transform var(--dur-2) var(--ease-out);
}

.modal-enter-from,
.modal-leave-to {
  opacity: 0;
}

.modal-enter-from .modal-window,
.modal-leave-to .modal-window {
  transform: scale(0.98);
}

.modal-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--sp-2);
  padding: var(--sp-2) var(--sp-3);
  background: var(--paper);
  border-bottom: var(--line-1);
}

.modal-title-wrap {
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex: 1;
  min-width: 0;
}

.modal-kicker {
  display: inline-flex;
  align-items: center;
  gap: var(--sp-1);
  font-family: var(--font-mono);
  font-size: 0.6rem;
  line-height: 1.4;
  letter-spacing: 0.22em;
  text-transform: uppercase;
  color: var(--vermilion);
}

.modal-kicker::before {
  content: '';
  width: 12px;
  height: 1px;
  background: currentColor;
}

.modal-title {
  font-family: var(--font-display);
  font-size: 1.25rem;
  font-weight: 600;
  line-height: 1.3;
  letter-spacing: -0.01em;
  color: var(--ink);
  word-break: break-word;
}

.modal-close {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  padding: 0;
  font-family: var(--font-display);
  font-size: 1.25rem;
  line-height: 1;
  color: var(--ink-muted);
  background: transparent;
  border: var(--line-1);
  border-radius: var(--radius);
  cursor: pointer;
  transition: color var(--dur-1) var(--ease-out), border-color var(--dur-1) var(--ease-out),
    background var(--dur-1) var(--ease-out);
}

.modal-close:hover {
  color: var(--vermilion);
  border-color: var(--vermilion);
  background: var(--paper-raised);
}

.modal-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: var(--sp-3);
  scrollbar-width: thin;
  scrollbar-color: var(--line) transparent;
}

.modal-body > :deep(.loading-tip),
.modal-body > :deep(.empty-tip) {
  padding: var(--sp-4) var(--sp-2);
  text-align: center;
  font-family: var(--font-mono);
  font-size: 0.78rem;
  letter-spacing: 0.04em;
  color: var(--ink-muted);
}

.modal-footer {
  border-top: var(--rule-dot);
  padding: var(--sp-2) var(--sp-3);
  background: var(--paper);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp-2);
}

.modal-footer > :deep(.meta) {
  margin-right: auto;
  font-size: 0.68rem;
  color: var(--ink-muted);
}

@media (max-width: 720px) {
  .modal-window,
  .modal-sm,
  .modal-md,
  .modal-lg {
    width: 100%;
    max-height: 92vh;
  }
  .modal-overlay {
    padding: var(--sp-1);
  }
  .modal-header {
    padding: var(--sp-2);
  }
  /* 移动端扩大关闭按钮触控区域 */
  .modal-close {
    width: 44px;
    height: 44px;
    font-size: 1.4rem;
  }
  .modal-body {
    padding: var(--sp-2);
  }
  .modal-footer {
    padding: var(--sp-2);
  }
}

@media (max-height: 600px) {
  .modal-window {
    max-height: 96vh;
  }
}
</style>
