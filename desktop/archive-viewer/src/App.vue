<template>
  <!-- 全屏路由（年度报告）：隐藏顶栏与侧栏，独立沉浸式页面 -->
  <template v-if="isFullscreen">
    <RouterView />
  </template>

  <!-- 常规布局：报头 + 卷目 + 内容 -->
  <template v-else>
    <Masthead v-model:collapsed="headerCollapsed" />
    <div
      class="frame"
      :class="{ 'sidebar-collapsed': sidebarCollapsed, 'header-collapsed': headerCollapsed }"
    >
      <SideBar :collapsed="sidebarCollapsed" @toggle="toggleSidebar" />
      <main class="content">
        <RouterView v-slot="{ Component }">
          <!-- 路由切换：交叉淡入淡出（§3.1，整页扫版转场明确不做） -->
          <Transition name="route" mode="out-in">
            <component :is="Component" />
          </Transition>
        </RouterView>
      </main>
    </div>
  </template>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import Masthead from '@/components/layout/Masthead.vue'
import SideBar from '@/components/layout/SideBar.vue'
import { useUserStore } from '@/stores/user'

const route = useRoute()
const userStore = useUserStore()

/** 全屏路由：不渲染顶栏/侧栏，页面自管布局 */
const isFullscreen = computed(() => !!route.meta.fullscreen)

/* ===== 布局可见范围（P4）：左卷目可收起并记忆，顶栏随滚动自动收起 ===== */
const SIDEBAR_KEY = 'qzone-archiver:sidebar-collapsed'

function readSidebarCollapsed(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_KEY) === '1'
  } catch {
    return false
  }
}

const sidebarCollapsed = ref(readSidebarCollapsed())
const headerCollapsed = ref(false)

watch(sidebarCollapsed, (v) => {
  try {
    localStorage.setItem(SIDEBAR_KEY, v ? '1' : '0')
  } catch {
    /* file:// 等禁写环境忽略，仅本次会话生效 */
  }
})

function toggleSidebar() {
  sidebarCollapsed.value = !sidebarCollapsed.value
}

onMounted(() => {
  userStore.init()
})
</script>

<style scoped>
/* 路由交叉淡入淡出（--dur-2） */
.route-enter-active,
.route-leave-active {
  transition: opacity var(--dur-2) var(--ease-out);
}

.route-enter-from,
.route-leave-to {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .route-enter-active,
  .route-leave-active {
    transition: none;
  }
}
</style>
