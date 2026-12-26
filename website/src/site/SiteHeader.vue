<script setup>
/**
 * 顶部导航：宽屏时链接排成一行，窄屏时收进一个弹出菜单。
 * 用哪一种排布由脚本测量「一行放不放得下」决定，不写死断点，
 * 字体或文案变化会自动跟随。
 */
import { ref, onMounted, onBeforeUnmount } from 'vue';
import { PRODUCT } from '../data.js';

const NAV = [
  { id: 'what', label: '能备份什么' },
  { id: 'how', label: '怎么用' },
  { id: 'look', label: '备份完怎么看' },
  { id: 'trust', label: '放心用' },
  { id: 'faq', label: '常见问题' },
];

const headerEl = ref(null);
const innerEl = ref(null);
const menuEl = ref(null);
const active = ref('');

function onScroll() {
  let current = '';
  for (const item of NAV) {
    const el = document.getElementById(item.id);
    if (el && el.getBoundingClientRect().top <= window.innerHeight * 0.34) current = item.id;
  }
  // 下载区不在导航里（顶部已有下载按钮），滚到这里就不高亮任何一项
  const download = document.getElementById('download');
  if (download && download.getBoundingClientRect().top <= window.innerHeight * 0.34) current = '';
  active.value = current;
}

/** 行内 / 收起两种排布的切换（直接改 DOM：测量与切换必须同步完成，中间不出帧） */
function applyLayout(fits) {
  const header = headerEl.value;
  const menu = menuEl.value;
  if (!header || !menu) return;
  header.classList.toggle('is-wide', fits);
  // 收起时才挂 popover；行内时移除（顺带收起已展开的菜单）
  if (fits) menu.removeAttribute('popover');
  else menu.setAttribute('popover', 'auto');
  // 菜单面板是 fixed 定位，用报头实高定位（不能复用 --header-h，那会反过来撑高报头）
  header.style.setProperty('--menu-top', `${header.offsetHeight}px`);
}

let lastWidth = 0;

function measure() {
  const header = headerEl.value;
  const inner = innerEl.value;
  if (!header || !inner) return;

  const width = inner.clientWidth;
  // 收起状态下只在可用宽度变大时重测，避免每次缩放都来回抖动
  if (!header.classList.contains('is-wide') && width <= lastWidth) return;
  lastWidth = width;

  header.classList.add('is-wide'); // 以行内排布测量
  applyLayout(inner.scrollWidth <= inner.clientWidth + 1);
}

/** 收起态点链接后收起菜单（popover 不会因为页内跳转自动关闭） */
function closeMenu() {
  const menu = menuEl.value;
  if (!menu || !menu.hasAttribute('popover')) return;
  if (typeof menu.hidePopover === 'function' && menu.matches(':popover-open')) {
    menu.hidePopover();
  }
}

let observer = null;

onMounted(() => {
  onScroll();
  window.addEventListener('scroll', onScroll, { passive: true });

  measure();
  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(() => measure());
    observer.observe(headerEl.value);
    observer.observe(menuEl.value);
  }
});

onBeforeUnmount(() => {
  window.removeEventListener('scroll', onScroll);
  observer?.disconnect();
});
</script>

<template>
  <header
    ref="headerEl"
    class="header"
  >
    <div
      ref="innerEl"
      class="container header__inner"
    >
      <a
        class="header__brand"
        href="#top"
      >{{ PRODUCT.name }}</a>

      <nav
        class="header__nav"
        aria-label="主导航"
      >
        <button
          class="header__menu-btn"
          type="button"
          popovertarget="site-menu"
          popovertargetaction="toggle"
          aria-controls="site-menu"
        >
          <span
            class="header__menu-icon"
            aria-hidden="true"
          />
          <span>菜单</span>
        </button>

        <ul
          id="site-menu"
          ref="menuEl"
          class="header__menu"
        >
          <li
            v-for="n in NAV"
            :key="n.id"
          >
            <a
              class="header__link"
              :aria-current="active === n.id ? 'location' : null"
              :href="`#${n.id}`"
              @click="closeMenu"
            >{{ n.label }}</a>
          </li>
        </ul>
      </nav>

      <a
        class="btn btn--primary btn--sm header__cta"
        href="#download"
      >下载</a>
    </div>
  </header>
</template>

<style scoped>
.header {
  position: sticky;
  top: 0;
  z-index: 40;
  background: var(--paper);
  border-bottom: 1px solid var(--line);
}

.header__inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  height: var(--header-h);
}

/* 保持行的自然宽度可测（测量靠 scrollWidth 与 clientWidth 比较） */
.header__inner > * {
  flex-shrink: 0;
  white-space: nowrap;
}

.header__brand {
  font-size: 19px;
  font-weight: 700;
  letter-spacing: 0.04em;
}

.header__nav {
  display: flex;
  align-items: center;
}

/* ---- 收起态：菜单按钮 + 弹出面板 ---- */
.header__menu-btn {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 40px;
  padding: 0 14px;
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
  background: none;
  font-size: 14px;
  cursor: pointer;
}

.header__menu-btn:hover {
  border-color: var(--ink);
}

.header__menu-icon {
  position: relative;
  width: 14px;
  height: 9px;
  border-top: 1px solid var(--ink);
  border-bottom: 1px solid var(--ink);
}

.header__menu-icon::after {
  content: '';
  position: absolute;
  inset-inline: 0;
  top: 3px;
  height: 1px;
  background: var(--ink);
}

.header__menu {
  position: fixed;
  inset: auto;
  inset-block-start: var(--menu-top, 65px);
  inset-inline: 0;
  width: auto;
  max-width: none;
  max-height: calc(100vh - var(--menu-top, 65px));
  max-height: calc(100dvh - var(--menu-top, 65px));
  margin: 0;
  padding: 6px var(--gutter) 14px;
  border: 0;
  border-bottom: 1px solid var(--line);
  background: var(--paper);
  color: var(--ink);
  overflow: auto;
  list-style: none;
}

.header__menu li + li {
  border-top: 1px solid var(--line-soft);
}

.header__menu .header__link {
  display: block;
  padding: 14px 0;
  font-size: 16px;
}

/* ---- 行内态：is-wide ---- */
.header.is-wide .header__menu-btn {
  display: none;
}

.header.is-wide .header__menu {
  position: static;
  display: flex;
  align-items: center;
  gap: 28px;
  inset: auto;
  width: auto;
  max-width: none;
  max-height: none;
  margin: 0;
  padding: 0;
  border: 0;
  background: transparent;
  overflow: visible;
}

.header.is-wide .header__menu li + li {
  border-top: 0;
}

.header.is-wide .header__menu .header__link {
  padding: 0;
  font-size: 15px;
}

.header__link {
  color: var(--ink-muted);
  transition: color var(--dur-1) ease;
}

.header__link:hover,
.header__link[aria-current] {
  color: var(--ink);
}

/* 当前区块不只靠颜色区分：加粗 */
.header__link[aria-current] {
  font-weight: 600;
}
</style>
