<script setup lang="ts">
/**
 * 指引式教程（v4.6）：聚光高亮 + 分步气泡引导
 * 按选择器依次高亮页面元素，目标缺失自动跳过；完成后标记 onboardingDone
 */
import { ref, computed, watch, onMounted, onBeforeUnmount, nextTick } from 'vue';
import { NButton } from 'naive-ui';

const show = defineModel<boolean>('show', { default: false });
const emit = defineEmits<{ done: [] }>();

const STEPS = [
  {
    sel: '.nav',
    title: '功能导航',
    desc: '新建任务、档案列表、设置都在左侧，备份相关的所有操作从这里开始。',
  },
  {
    sel: '.header-right',
    title: '登录与外观',
    desc: '右上角可以扫码登录、切换深浅色主题。备份前需要先登录 QQ 空间。',
  },
  {
    sel: '.hero-actions',
    title: '开始备份',
    desc: '点「开始备份」，选择备份谁的空间和要备份的内容，三步完成。',
  },
  {
    sel: '.nav-item[href="#/archives"]',
    title: '档案列表',
    desc: '备份完成后生成离线档案，在这里可以随时打开浏览或压缩分享。',
  },
];

const stepIndex = ref(0);
const rect = ref<{ top: number; left: number; width: number; height: number } | null>(null);

const step = computed(() => STEPS[stepIndex.value] || null);

/** 气泡位置：目标下方优先，放不下放上方 */
const bubblePos = computed(() => {
  if (!rect.value) return { top: 0, left: 0, place: 'bottom' as const };
  const { top, left, width, height } = rect.value;
  const place = top + height + 150 > window.innerHeight ? 'top' : 'bottom';
  return {
    top: place === 'bottom' ? top + height + 14 : Math.max(14, top - 14),
    left: Math.max(16, Math.min(left + width / 2, window.innerWidth - 16)),
    place,
  };
});

function locate() {
  if (!step.value) return;
  const el = document.querySelector(step.value.sel) as HTMLElement | null;
  if (!el) {
    // 目标缺失（如在非首页步骤页）：跳过该步
    nextStep();
    return;
  }
  const r = el.getBoundingClientRect();
  const pad = 8;
  rect.value = {
    top: Math.max(0, r.top - pad),
    left: Math.max(0, r.left - pad),
    width: r.width + pad * 2,
    height: r.height + pad * 2,
  };
}

function nextStep() {
  if (stepIndex.value < STEPS.length - 1) {
    stepIndex.value++;
    nextTick(locate);
  } else {
    finish();
  }
}

function prevStep() {
  if (stepIndex.value > 0) {
    stepIndex.value--;
    nextTick(locate);
  }
}

function finish() {
  show.value = false;
  window.api.config.set({ onboardingDone: true }).catch(() => {});
  emit('done');
}

function onKey(e: KeyboardEvent) {
  if (!show.value) return;
  if (e.key === 'Escape') finish();
  if (e.key === 'ArrowRight' || e.key === 'Enter') nextStep();
  if (e.key === 'ArrowLeft') prevStep();
}

onMounted(() => {
  window.addEventListener('keydown', onKey);
  window.addEventListener('resize', locate);
});
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey);
  window.removeEventListener('resize', locate);
});

// 打开时定位第一步
watch(show, (v) => {
  if (v) {
    stepIndex.value = 0;
    nextTick(locate);
  }
});
</script>

<template>
  <Teleport to="body">
    <Transition name="fade">
      <div
        v-if="show && rect"
        class="tour-mask"
        @click.self="finish()"
      >
        <!-- 聚光框 -->
        <div
          class="spotlight"
          :style="{
            top: rect.top + 'px',
            left: rect.left + 'px',
            width: rect.width + 'px',
            height: rect.height + 'px',
          }"
        />
        <!-- 气泡 -->
        <div
          class="bubble"
          :class="bubblePos.place"
          :style="{ top: bubblePos.top + 'px', left: bubblePos.left + 'px' }"
        >
          <div class="b-step">
            {{ stepIndex + 1 }} / {{ STEPS.length }}
          </div>
          <div class="b-title">
            {{ step?.title }}
          </div>
          <div class="b-desc">
            {{ step?.desc }}
          </div>
          <div class="b-actions">
            <NButton
              size="tiny"
              quaternary
              @click="finish()"
            >
              跳过
            </NButton>
            <span class="flex1" />
            <NButton
              v-if="stepIndex > 0"
              size="small"
              quaternary
              @click="prevStep"
            >
              上一步
            </NButton>
            <NButton
              size="small"
              type="primary"
              @click="nextStep"
            >
              {{ stepIndex === STEPS.length - 1 ? '完成' : '下一步' }}
            </NButton>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.tour-mask {
  position: fixed;
  inset: 0;
  z-index: 3000;
}
.spotlight {
  position: fixed;
  border-radius: var(--radius);
  box-shadow: 0 0 0 9999px var(--overlay);
  border: 2px solid var(--vermilion);
  pointer-events: none;
}
.bubble {
  position: fixed;
  transform: translateX(-50%);
  width: 320px;
  max-width: calc(100vw - 32px);
  border-radius: var(--radius);
  padding: var(--sp-2);
  background: var(--surface);
  border: 1px solid var(--ink);
  box-shadow: var(--shadow-float);
  z-index: 3001;
}
.bubble.bottom {
  margin-top: 0;
}
.bubble.top {
  transform: translate(-50%, -100%);
}
.b-step {
  font-family: var(--mono-font);
  font-size: var(--fs-meta);
  letter-spacing: 0.06em;
  color: var(--vermilion);
  margin-bottom: var(--sp-half);
}
.b-title {
  font-family: var(--font-display);
  font-size: var(--fs-h2);
  font-weight: 700;
  margin-bottom: var(--sp-half);
  color: var(--ink);
}
.b-desc {
  font-size: var(--fs-small);
  line-height: 1.75;
  color: var(--ink-2);
}
.b-actions {
  display: flex;
  align-items: center;
  gap: var(--sp-1);
  margin-top: var(--sp-2);
  padding-top: var(--sp-1);
  border-top: var(--line-1);
}
.flex1 {
  flex: 1;
}
@media (prefers-reduced-motion: no-preference) {
  .fade-enter-active,
  .fade-leave-active {
    transition: opacity var(--dur-2) ease;
  }
  .fade-enter-from,
  .fade-leave-to {
    opacity: 0;
  }
}
</style>
