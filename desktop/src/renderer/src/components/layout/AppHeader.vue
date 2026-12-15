<script setup lang="ts">
/** 应用顶栏：引擎连接状态 + 主题切换 + 登录态（头像下拉） */
import { computed } from 'vue';
import { NButton, NDropdown, useDialog, useMessage } from 'naive-ui';
import { useAuthStore } from '../../stores/auth';
import { useAppearanceStore } from '../../stores/appearance';
import { useBackupStore } from '../../stores/backup';
import EmoticonText from '../common/EmoticonText.vue';
import TargetAvatar from '../common/TargetAvatar.vue';

defineProps<{ version: string }>();

const auth = useAuthStore();
const appearance = useAppearanceStore();
const bk = useBackupStore();
const dialog = useDialog();
const message = useMessage();

/** 三选主题下拉，当前项打勾 */
const themeOptions = computed(() => [
  { label: `${appearance.theme === 'auto' ? '✓ ' : ''}跟随系统`, key: 'auto' },
  { label: `${appearance.theme === 'light' ? '✓ ' : ''}浅色`, key: 'light' },
  { label: `${appearance.theme === 'dark' ? '✓ ' : ''}深色`, key: 'dark' },
]);
const themeTitle = computed(() =>
  appearance.theme === 'auto'
    ? `当前：跟随系统（${appearance.resolvedTheme === 'dark' ? '深色' : '浅色'}）`
    : `当前：${appearance.resolvedTheme === 'dark' ? '深色' : '浅色'}`
);

function confirmLogout() {
  dialog.warning({
    title: '退出登录？',
    content: '退出后需重新扫码才能备份；本地已备份的数据不受影响。',
    positiveText: '退出登录',
    negativeText: '再想想',
    onPositiveClick: async () => {
      // §B⑤：备份进行中主进程拒绝退出并给出原因
      const r = await auth.logout();
      if (r?.error) message.warning(r.error);
    },
  });
}

const userOptions = [
  { label: '打开 QQ 空间页面', key: 'engine' },
  { label: '退出登录', key: 'logout' },
];

function onUserAction(key: string) {
  // v5.5 M0：「打开 QQ 空间页面」直接置前引擎窗
  if (key === 'engine') auth.openEngine();
  if (key === 'logout') confirmLogout();
}
</script>

<template>
  <header class="app-header">
    <div class="header-left">
      <!-- 六态：stalled / ready / loading / idle·closed / crashed -->
      <button
        v-if="bk.stalled"
        type="button"
        class="status-chip warning"
        title="备份长时间无引擎心跳，疑似停滞。可尝试重连；若日志无输出请取消后重新发起备份"
        @click="bk.retryEngine()"
      >
        <span class="dot warn" />
        无响应 · 点击重连
      </button>
      <div
        v-else-if="bk.engineState === 'ready'"
        class="status-chip success"
      >
        <span class="dot on" />
        已连接
      </div>
      <div
        v-else-if="bk.engineState === 'loading'"
        class="status-chip neutral"
      >
        <span class="dot off" />
        连接中…
      </div>
      <button
        v-else
        type="button"
        class="status-chip error"
        :title="bk.engineStateReason || (bk.engineState === 'crashed' ? '引擎连接失败' : 'QQ 空间窗口未打开')"
        @click="bk.retryEngine()"
      >
        {{ bk.engineState === 'crashed' ? '连接失败 · 点击重试' : '未连接 · 点击重试' }}
      </button>
    </div>

    <div class="header-right">
      <span class="ver mono">v{{ version }}</span>
      <!-- 三选下拉（浅色/深色/跟随系统），图标按实际生效主题显示 -->
      <NDropdown
        :options="themeOptions"
        trigger="click"
        size="small"
        @select="appearance.setTheme($event as any)"
      >
        <NButton
          quaternary
          size="small"
          class="theme-btn"
          :title="themeTitle"
          aria-label="切换主题"
        >
          <template #icon>
            <svg
              v-if="appearance.resolvedTheme === 'light'"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linecap="round"
              width="16"
              height="16"
            >
              <circle
                cx="12"
                cy="12"
                r="4"
              />
              <path d="M12 2.5v2.5 M12 19v2.5 M2.5 12H5 M19 12h2.5 M5 5l1.8 1.8 M17.2 17.2 19 19 M19 5l-1.8 1.8 M6.8 17.2 5 19" />
            </svg>
            <svg
              v-else
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linecap="round"
              width="16"
              height="16"
            >
              <path d="M20 13.5A8.5 8.5 0 0 1 10.5 4 7.5 7.5 0 1 0 20 13.5Z" />
            </svg>
          </template>
        </NButton>
      </NDropdown>

      <span
        class="header-divider"
        aria-hidden="true"
      />

      <template v-if="auth.auth.loggedIn">
        <NDropdown
          :options="userOptions"
          trigger="click"
          @select="onUserAction"
        >
          <button
            type="button"
            class="user-chip"
            :title="auth.auth.qqNumber ? `QQ ${auth.auth.qqNumber}` : ''"
          >
            <!-- 头像统一走 TargetAvatar（主进程本地缓存 → data URL） -->
            <TargetAvatar
              :uin="auth.auth.qqNumber"
              :label="auth.auth.nickname || auth.auth.qqNumber"
              :size="26"
            />
            <span class="user-name">
              <EmoticonText
                :text="auth.auth.nickname"
                :size="14"
              />
              <template v-if="!auth.auth.nickname">{{ auth.auth.qqNumber }}</template>
            </span>
          </button>
        </NDropdown>
      </template>
      <template v-else>
        <NButton
          size="small"
          type="primary"
          @click="auth.login()"
        >
          扫码登录
        </NButton>
      </template>
    </div>
  </header>
</template>

<style scoped>
.app-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: var(--header-h);
  padding: 0 var(--sp-4);
  flex-shrink: 0;
  border-bottom: var(--line-1);
  background: var(--paper);
}
.header-left,
.header-right {
  display: flex;
  align-items: center;
  gap: var(--sp-1);
}
.status-chip {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-height: 26px;
  padding: 3px 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: transparent;
  color: var(--ink-2);
  font: inherit;
  font-size: var(--fs-small);
  line-height: 1.4;
  white-space: nowrap;
}
button.status-chip {
  cursor: pointer;
  transition: background var(--dur-1) var(--ease-out), border-color var(--dur-1) var(--ease-out);
}
button.status-chip:hover {
  background: var(--ink-soft);
}
.status-chip.success {
  color: var(--moss);
  border-color: var(--moss-line);
  background: var(--moss-soft);
}
.status-chip.warning {
  color: var(--gold-ink);
  border-color: var(--gold-line);
  background: var(--gold-soft);
}
.status-chip.error {
  color: var(--vermilion);
  border-color: var(--vermilion-line);
  background: var(--vermilion-soft);
}
.status-chip.neutral {
  color: var(--ink-muted);
}
.dot {
  display: inline-block;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  flex-shrink: 0;
}
.dot.on {
  background: var(--moss);
}
.dot.off {
  background: var(--gold);
}
.dot.warn {
  background: var(--gold);
}
@media (prefers-reduced-motion: no-preference) {
  .status-chip.neutral .dot,
  .status-chip.warning .dot {
    animation: pulse var(--dur-pulse) ease-in-out infinite;
  }
}
@keyframes pulse {
  50% {
    opacity: 0.35;
  }
}
.ver {
  font-size: var(--fs-meta);
  color: var(--ink-muted);
  letter-spacing: 0.04em;
}
.header-divider {
  width: 1px;
  height: 20px;
  margin: 0 var(--sp-half);
  background: var(--line);
}
.theme-btn {
  min-width: 28px;
  padding: 0 6px;
}
.user-chip {
  display: flex;
  align-items: center;
  gap: var(--sp-1);
  min-height: 32px;
  padding: var(--sp-half) var(--sp-1);
  border: 1px solid transparent;
  border-radius: var(--radius);
  background: transparent;
  cursor: pointer;
  color: inherit;
  font: inherit;
  transition: background var(--dur-1) var(--ease-out), border-color var(--dur-1) var(--ease-out);
}
.user-chip:hover {
  background: var(--ink-soft);
  border-color: var(--line);
}
.user-name {
  font-size: var(--fs-body);
  max-width: 132px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
@media (max-width: 1100px) {
  .app-header {
    padding: 0 var(--sp-2);
  }
}
</style>
