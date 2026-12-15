<script setup lang="ts">
/** 应用侧边导航：品牌报头 + 主导航 + 底部帮助入口 */
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useBackupStore } from '../../stores/backup';
import appIcon from '../../assets/icon.png';

const route = useRoute();
const router = useRouter();
const bk = useBackupStore();
const dlActive = computed(() => bk.downloadingCount);

const NAV = [
  { path: '/', label: '首页', icon: 'M4 11.5 12 4l8 7.5 M6 10v10h4.5v-5h3v5H18V10' },
  { path: '/new', label: '新建任务', icon: 'M12 5v14 M5 12h14' },
  { path: '/archives', label: '档案列表', icon: 'M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6Z M4 10h16 M9 14h6' },
  { path: '/downloads', label: '下载', icon: 'M12 4v11 M8 11l4 4 4-4 M5 20h14' },
  { path: '/settings', label: '设置', icon: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z M19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.5-2.4 1a7 7 0 0 0-2-1.2L14 3h-4l-.5 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.5 2 1.5a7 7 0 0 0 0 2.4l-2 1.5 2 3.5 2.4-1a7 7 0 0 0 2 1.2L10 21h4l.5-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.5-2-1.5c.07-.4.1-.8.1-1.2Z' },
];

const activePath = computed(() => '/' + (route.path.split('/')[1] || ''));

/** 内置新手教程 */
function openTutorial() {
  router.push('/tutorial');
}
</script>

<template>
  <aside class="sidebar">
    <div class="brand">
      <img
        class="brand-icon"
        :src="appIcon"
        alt=""
      >
      <div class="brand-copy">
        <span class="brand-name">空间档案</span>
        <span class="brand-meta">QZONE ARCHIVE</span>
      </div>
    </div>

    <nav
      class="nav"
      aria-label="主导航"
    >
      <router-link
        v-for="item in NAV"
        :key="item.path"
        :to="item.path"
        class="nav-item"
        :class="{ active: activePath === item.path }"
        :aria-current="activePath === item.path ? 'page' : undefined"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.6"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path :d="item.icon" />
        </svg>
        <span>{{ item.label }}</span>
        <span
          v-if="item.path === '/downloads' && dlActive > 0"
          class="nav-badge"
        >{{ dlActive > 99 ? '99+' : dlActive }}</span>
      </router-link>
    </nav>

    <div class="sidebar-foot">
      <button
        type="button"
        class="foot-btn"
        @click="openTutorial"
      >
        <span class="foot-mark">?</span>
        新手教程
      </button>
    </div>
  </aside>
</template>

<style scoped>
.sidebar {
  display: flex;
  flex-direction: column;
  width: var(--sidebar-w);
  flex-shrink: 0;
  padding: var(--sp-2) var(--sp-1) var(--sp-2);
  border-right: var(--line-1);
  background: var(--paper-2);
}
.brand {
  display: flex;
  align-items: center;
  gap: var(--sp-1);
  padding: 0 var(--sp-1) var(--sp-2);
  margin-bottom: var(--sp-1);
  border-bottom: var(--line-1);
}
.brand-icon {
  width: 32px;
  height: 32px;
  flex-shrink: 0;
  object-fit: contain;
}
.brand-copy {
  display: flex;
  flex-direction: column;
  min-width: 0;
  gap: 1px;
}
.brand-name {
  font-family: var(--font-display);
  font-size: var(--fs-h2);
  font-weight: 700;
  letter-spacing: 0.02em;
  line-height: 1.25;
  color: var(--ink);
}
.brand-meta {
  font-family: var(--mono-font);
  font-size: var(--fs-micro);
  letter-spacing: 0.1em;
  color: var(--ink-muted);
}
.nav {
  display: flex;
  flex-direction: column;
  gap: var(--sp-half);
}
.nav-item {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 36px;
  padding: var(--sp-1) 10px;
  border-radius: var(--radius);
  font-size: var(--fs-body);
  color: var(--ink-2);
  text-decoration: none;
  transition: background var(--dur-1) var(--ease-out), color var(--dur-1) var(--ease-out);
}
.nav-item svg {
  width: 17px;
  height: 17px;
  flex-shrink: 0;
}
.nav-item:hover {
  color: var(--ink);
  background: var(--ink-soft);
}
.nav-item.active {
  color: var(--vermilion);
  background: var(--vermilion-soft);
  box-shadow: inset 3px 0 0 var(--vermilion);
  font-weight: 700;
}
.nav-badge {
  margin-inline-start: auto;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: var(--radius);
  background: var(--vermilion);
  color: var(--paper-raised);
  font-family: var(--mono-font);
  font-size: var(--fs-micro);
  line-height: 18px;
  text-align: center;
  font-weight: 600;
}
.sidebar-foot {
  margin-top: auto;
  padding-top: var(--sp-2);
  border-top: var(--line-1);
}
.foot-btn {
  display: flex;
  align-items: center;
  gap: var(--sp-1);
  width: 100%;
  min-height: 32px;
  padding: var(--sp-half) var(--sp-1);
  border: none;
  border-radius: var(--radius);
  background: transparent;
  font: inherit;
  font-size: var(--fs-small);
  color: var(--ink-muted);
  cursor: pointer;
  text-align: left;
  transition: background var(--dur-1) var(--ease-out), color var(--dur-1) var(--ease-out);
}
.foot-btn:hover {
  color: var(--ink);
  background: var(--ink-soft);
}
.foot-mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  border: 1px solid currentColor;
  border-radius: var(--radius);
  font-family: var(--mono-font);
  font-size: var(--fs-micro);
  line-height: 1;
}
</style>
