<script setup lang="ts">
/**
 * v5.6 应用内嵌 QQ 登录弹窗
 *
 * 弹窗只负责外壳/提示/布局；真正的 QQ 官方登录页由主进程用 WebContentsView
 * 覆盖在 .login-stage 区域上（与隐藏引擎窗共享 persist:qzone session）：
 *  - 弹窗打开/窗口大小变化时把 stage 的矩形通过 IPC 上报主进程，视图跟随对齐；
 *  - 加载完成前显示 loading；加载失败显示重试与「改用独立窗口登录」兜底；
 *  - 扫码成功后主进程关闭视图并推送 auth:login-state(closed) 与登录成功状态，弹窗自动收起。
 * 不使用带缩放动画的模态框，避免原生视图矩形与 DOM 在动画期间错位。
 */
import { ref, watch, nextTick, onMounted, onBeforeUnmount } from 'vue';
import { useAuthStore } from '../../stores/auth';

type LoginViewState = 'idle' | 'loading' | 'ready' | 'error';

const auth = useAuthStore();
const stageRef = ref<HTMLDivElement | null>(null);
const viewState = ref<LoginViewState>('idle');
const errorReason = ref('');

let observer: ResizeObserver | null = null;
let raf = 0;
let opened = false;
let unsubState: (() => void) | null = null;

function measureBounds() {
  const el = stageRef.value;
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return null;
  return {
    x: Math.round(r.left),
    y: Math.round(r.top),
    width: Math.round(r.width),
    height: Math.round(r.height),
  };
}

function scheduleBoundsSync() {
  if (!opened || raf) return;
  raf = window.requestAnimationFrame(() => {
    raf = 0;
    if (!opened) return;
    const bounds = measureBounds();
    if (!bounds) return;
    window.api.auth.setLoginBounds(bounds).catch(() => {});
  });
}

function attachObserver() {
  if (!observer && typeof ResizeObserver !== 'undefined' && stageRef.value) {
    observer = new ResizeObserver(scheduleBoundsSync);
    observer.observe(stageRef.value);
  }
  window.addEventListener('resize', scheduleBoundsSync);
}

function detachObserver() {
  if (observer) {
    observer.disconnect();
    observer = null;
  }
  window.removeEventListener('resize', scheduleBoundsSync);
  if (raf) {
    window.cancelAnimationFrame(raf);
    raf = 0;
  }
}

async function openView() {
  await nextTick();
  if (!auth.loginVisible) return;
  const bounds = measureBounds();
  if (!bounds) {
    // 布局尚未完成（例如首帧/字体加载）：下一帧再试
    window.requestAnimationFrame(() => {
      if (auth.loginVisible) openView();
    });
    return;
  }
  viewState.value = 'loading';
  errorReason.value = '';
  opened = true;
  attachObserver();
  try {
    const r = await window.api.auth.showLogin(bounds);
    if (!r?.ok) {
      opened = false;
      detachObserver();
      viewState.value = 'error';
      errorReason.value = r?.error || '登录页打开失败';
    }
  } catch (e) {
    opened = false;
    detachObserver();
    viewState.value = 'error';
    errorReason.value = (e instanceof Error ? e.message : String(e)) || '登录页打开失败';
  }
}

function retry() {
  if (!auth.loginVisible) return;
  openView();
}

function onCancel() {
  auth.closeLogin();
}

function onKeydown(e: KeyboardEvent) {
  if (!auth.loginVisible) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    onCancel();
  }
}

/** 内嵌被 QQ 页面行为阻断时的兜底：关闭弹窗并打开引擎窗口（沿用旧流程） */
async function useEngineLogin() {
  try {
    await window.api.auth.hideLogin();
  } catch {
    /* ignore */
  }
  auth.closeLogin();
  await auth.openEngine();
}

watch(
  () => auth.loginVisible,
  async (open) => {
    if (open) {
      viewState.value = 'loading';
      errorReason.value = '';
      opened = false;
      window.addEventListener('keydown', onKeydown);
      await openView();
      return;
    }
    window.removeEventListener('keydown', onKeydown);
    detachObserver();
    opened = false;
    viewState.value = 'idle';
    errorReason.value = '';
    try {
      await window.api.auth.hideLogin();
    } catch {
      /* 幂等清理，失败不影响关闭 */
    }
  }
);

onMounted(() => {
  unsubState = window.api.on('auth:login-state', (p: { state?: string; reason?: string }) => {
    if (!auth.loginVisible) return;
    if (p?.state === 'loading') {
      viewState.value = 'loading';
    } else if (p?.state === 'ready') {
      viewState.value = 'ready';
      errorReason.value = '';
    } else if (p?.state === 'error') {
      opened = false;
      detachObserver();
      viewState.value = 'error';
      errorReason.value = p?.reason || '登录页加载失败';
    } else if (p?.state === 'closed') {
      auth.closeLogin();
    }
  });
  if (auth.loginVisible) {
    window.addEventListener('keydown', onKeydown);
    openView();
  }
});

onBeforeUnmount(() => {
  detachObserver();
  unsubState?.();
  window.removeEventListener('keydown', onKeydown);
  if (auth.loginVisible) {
    window.api.auth.hideLogin().catch(() => {});
  }
});
</script>

<template>
  <Teleport to="body">
    <Transition name="login-fade">
      <div
        v-if="auth.loginVisible"
        class="login-mask"
        @mousedown.self="onCancel"
      >
        <div
          class="login-card"
          role="dialog"
          aria-modal="true"
          aria-label="扫码登录 QQ 空间"
        >
          <header class="login-head">
            <div class="login-title-wrap">
              <h3 class="login-title">
                扫码登录 QQ 空间
              </h3>
              <p class="login-subtitle">
                使用手机 QQ 扫描下方二维码，登录成功后会自动关闭
              </p>
            </div>
            <button
              type="button"
              class="login-close"
              title="关闭"
              aria-label="关闭登录弹窗"
              @click="onCancel"
            >
              ×
            </button>
          </header>

          <div
            ref="stageRef"
            class="login-stage"
          >
            <div
              v-if="viewState === 'loading' || viewState === 'idle'"
              class="login-tip"
            >
              <span class="login-spinner" />
              正在加载 QQ 登录页…
            </div>
            <div
              v-else-if="viewState === 'error'"
              class="login-error"
            >
              <p>登录页加载失败</p>
              <p
                v-if="errorReason"
                class="login-error-reason"
              >
                {{ errorReason }}
              </p>
              <div class="login-error-actions">
                <button
                  type="button"
                  class="login-btn primary"
                  @click="retry"
                >
                  重试
                </button>
                <button
                  type="button"
                  class="login-btn"
                  @click="useEngineLogin"
                >
                  改用独立窗口登录
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.login-mask {
  position: fixed;
  inset: 0;
  z-index: 3000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--sp-3);
  background: var(--overlay);
}
.login-card {
  width: min(1040px, calc(100vw - 64px));
  display: flex;
  flex-direction: column;
  padding-bottom: var(--sp-1);
  border-radius: var(--radius);
  border: 1px solid var(--line);
  background: var(--surface);
  box-shadow: var(--shadow-float);
  overflow: hidden;
}
.login-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--sp-2);
  padding: var(--sp-2) var(--sp-3) var(--sp-1);
}
.login-title-wrap {
  min-width: 0;
}
.login-title {
  margin: 0;
  font-family: var(--font-display);
  font-size: var(--fs-h2);
  font-weight: 700;
  line-height: 1.4;
  color: var(--ink);
}
.login-subtitle {
  margin: var(--sp-half) 0 0;
  font-size: var(--fs-small);
  color: var(--ink-muted);
  line-height: 1.6;
}
.login-close {
  flex-shrink: 0;
  width: 32px;
  height: 32px;
  border: var(--line-1);
  border-radius: var(--radius);
  background: transparent;
  color: var(--ink-2);
  font-size: 20px;
  line-height: 28px;
  cursor: pointer;
  transition: background var(--dur-1) var(--ease-out), color var(--dur-1) var(--ease-out);
}
.login-close:hover {
  background: var(--ink-soft);
  color: var(--ink);
}
.login-stage {
  position: relative;
  margin: 0 var(--sp-2);
  height: min(600px, calc(100vh - 170px));
  min-height: 320px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius);
  border: var(--line-1);
  background: var(--on-light-bg);
  overflow: hidden;
}
.login-tip {
  display: flex;
  align-items: center;
  gap: var(--sp-1);
  font-size: var(--fs-body);
  color: var(--on-light-muted);
}
.login-spinner {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  border: 2px solid var(--on-light-line);
  border-top-color: var(--vermilion);
}
@media (prefers-reduced-motion: no-preference) {
  .login-spinner {
    animation: login-spin var(--dur-spin) linear infinite;
  }
}
@keyframes login-spin {
  to {
    transform: rotate(360deg);
  }
}
.login-error {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--sp-1);
  padding: var(--sp-3);
  text-align: center;
  color: var(--on-light-ink);
  font-size: var(--fs-body);
}
.login-error p {
  margin: 0;
}
.login-error-reason {
  max-width: 560px;
  font-size: var(--fs-small);
  color: var(--on-light-muted);
  word-break: break-all;
}
.login-error-actions {
  display: flex;
  gap: var(--sp-1);
  margin-top: var(--sp-1);
}
.login-btn {
  min-height: 32px;
  padding: var(--sp-half) var(--sp-2);
  border-radius: var(--radius);
  border: 1px solid var(--on-light-line);
  background: transparent;
  color: var(--on-light-ink);
  font: inherit;
  font-size: var(--fs-small);
  cursor: pointer;
  transition: background var(--dur-1) var(--ease-out);
}
.login-btn:hover {
  background: var(--on-light-hover);
}
.login-btn.primary {
  border-color: var(--vermilion);
  background: var(--vermilion);
  color: var(--on-light-bg);
}
.login-btn.primary:hover {
  background: var(--vermilion-strong);
  border-color: var(--vermilion-strong);
}
@media (prefers-reduced-motion: no-preference) {
  .login-fade-enter-active,
  .login-fade-leave-active {
    transition: opacity var(--dur-2) ease;
  }
  .login-fade-enter-from,
  .login-fade-leave-to {
    opacity: 0;
  }
}
</style>
