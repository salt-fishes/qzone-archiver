<script setup lang="ts">
/**
 * 应用壳（v4.6 C 端化全量改版）
 * 左侧导航 + 顶栏（连接状态/主题/登录态）+ 视图路由；Naive UI 主题系统 + zhCN 本地化
 */
import { ref, computed, watch, watchEffect, onMounted, onBeforeUnmount } from 'vue';
import { storeToRefs } from 'pinia';
import { NConfigProvider, NDialogProvider, NMessageProvider, NGlobalStyle, darkTheme, dateZhCN, zhCN } from 'naive-ui';
import type { GlobalTheme } from 'naive-ui';
import AppSidebar from './components/layout/AppSidebar.vue';
import AppHeader from './components/layout/AppHeader.vue';
import WelcomeModal from './components/onboarding/WelcomeModal.vue';
import TourOverlay from './components/onboarding/TourOverlay.vue';
import LoginModal from './components/system/LoginModal.vue';
import LoginSuccessNotifier from './components/system/LoginSuccessNotifier.vue';
import { lightThemeOverrides, darkThemeOverrides } from './theme';
import { useAuthStore } from './stores/auth';
import { useBackupStore } from './stores/backup';
import { useConfigStore } from './stores/config';
import { useAppearanceStore } from './stores/appearance';

const { refresh: refreshAuth, initAuth } = useAuthStore();
const appearance = useAppearanceStore();

/** 备份 store（引擎就绪标记 + 事件订阅（应用级）） */
const bk = useBackupStore();
const { engineReady, engineFailed } = storeToRefs(bk);
const { pushLog, initBackup } = bk;

const cfgStore = useConfigStore();

const appInfo = ref<{ version: string; platform: string }>({ version: '', platform: '' });
const showWelcome = ref(false);
const showTour = ref(false);

// §D：三态（auto/light/dark）统一收敛到 resolvedTheme，Naive 主题/覆盖/自定义面板不再各判一次
const naiveTheme = computed<GlobalTheme | null>(() => (appearance.resolvedTheme === 'dark' ? darkTheme : null));
const themeOverrides = computed(() => (appearance.resolvedTheme === 'dark' ? darkThemeOverrides : lightThemeOverrides));

// 自定义面板（非 Naive 组件）通过 tokens.scss 的 --surface 变量跟随主题，html.dark 为其切换开关
watchEffect(() => {
  document.documentElement.classList.toggle('dark', appearance.resolvedTheme === 'dark');
});

/** 引擎加载超时兜底：20s 仍未就绪 → 提示连接失败并允许重试。
 * v5.5 M0：watch 加 immediate（冷启动 engineReady 初始 false，旧实现首个变更前定时器不启动）；
 * 且只在「连接中」态置失败——v5.5 起 engineState 默认 idle（未登录未建窗），那不是加载失败 */
let engineTimer: number | undefined;
watch(engineReady, (ready) => {
  window.clearTimeout(engineTimer);
  if (!ready) {
    engineTimer = window.setTimeout(() => {
      if (!engineReady.value && bk.engineState === 'loading') engineFailed.value = true;
    }, 20000);
  }
}, { immediate: true });

onMounted(async () => {
  window.api.app.getInfo().then((i) => (appInfo.value = i));

  // 主题（浅/深，持久化于应用配置）
  await appearance.initAppearance();

  // 恢复配置（targetDir/模块勾选/引擎设置/相册选择，收口在 stores/config.ts）
  await cfgStore.initConfig();
  // 首次启动：展示欢迎引导
  try {
    const c = await window.api.config.get();
    if (!c?.onboardingDone) showWelcome.value = true;
  } catch (e) {
    console.warn('读取配置失败', e);
  }

  // 登录态：订阅变更 + 主动刷新（订阅收口在 stores/auth.ts）
  initAuth();
  await refreshAuth();

  // 备份/下载事件订阅（应用级：engine-ready 等启动期广播不依赖当前视图；收口在 stores/backup.ts）
  initBackup();

  // 启动日志（填充初始内容）
  pushLog('info', '═══════════════════════════════════');
  pushLog('info', '  QQ空间档案备份 v' + appInfo.value.version);
  pushLog('info', '  启动完成，正在加载引擎窗口...');
  pushLog('info', '═══════════════════════════════════');
});

onBeforeUnmount(() => {
  bk.disposeBackup();
});
</script>

<template>
  <NConfigProvider
    class="app-provider"
    :theme="naiveTheme"
    :theme-overrides="themeOverrides"
    :locale="zhCN"
    :date-locale="dateZhCN"
  >
    <NGlobalStyle />
    <NMessageProvider
      placement="top"
      :duration="3200"
    >
      <NDialogProvider>
        <a
          class="skip-link"
          href="#main-content"
        >跳到主要内容</a>
        <div class="app-shell">
          <AppSidebar />
          <div class="app-main">
            <AppHeader :version="appInfo.version" />
            <main
              id="main-content"
              tabindex="-1"
              class="app-content app-scroll"
            >
              <router-view v-slot="{ Component }">
                <Transition
                  name="route"
                  mode="out-in"
                >
                  <component :is="Component" />
                </Transition>
              </router-view>
            </main>
          </div>
        </div>

        <WelcomeModal
          v-model:show="showWelcome"
          @tour="showTour = true"
        />
        <TourOverlay v-model:show="showTour" />
        <!-- v5.6 应用内嵌 QQ 登录弹窗（主进程 WebContentsView 覆盖其中 .login-stage 区域） -->
        <LoginModal />
        <!-- 扫码登录成功提示 + 倒计时后跳转（必须在 NMessageProvider 内部） -->
        <LoginSuccessNotifier />
      </NDialogProvider>
    </NMessageProvider>
  </NConfigProvider>
</template>

<style scoped>
.app-shell {
  display: flex;
  height: 100vh;
  color: var(--ink);
}
.skip-link {
  position: fixed;
  top: var(--sp-1);
  left: var(--sp-1);
  z-index: 4000;
  padding: var(--sp-1) var(--sp-2);
  border: 1px solid var(--ink);
  border-radius: var(--radius);
  background: var(--paper-raised);
  color: var(--ink);
  font-size: var(--fs-small);
  text-decoration: none;
  transform: translateY(-200%);
}
.skip-link:focus {
  transform: translateY(0);
}
.app-main {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
  background: var(--paper);
}
.app-content {
  flex: 1;
  overflow-y: auto;
  padding: var(--sp-3) var(--sp-4) var(--sp-4);
}
.app-content:focus {
  outline: none;
}
.app-content > * {
  width: 100%;
  max-width: var(--content-max);
  margin-inline: auto;
}
@media (max-width: 1100px) {
  .app-content {
    padding: var(--sp-3) var(--sp-2) var(--sp-3);
  }
}
</style>
