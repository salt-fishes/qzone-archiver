import { createApp } from 'vue';
import BookSite from './book/BookSite.vue';
import './styles/book.css';

/**
 * v-reveal —— 滚动入场（只动 opacity / transform）。
 * 与桌面端同规则：只对视口内元素播放入场，播过即停止观察。
 */
const reducedMotion =
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let observer = null;
if (typeof IntersectionObserver !== 'undefined' && !reducedMotion) {
  observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      }
    },
    { rootMargin: '0px 0px -10% 0px', threshold: 0.05 },
  );
}

const app = createApp(BookSite);

app.directive('reveal', {
  mounted(el) {
    if (!observer) {
      el.classList.add('is-visible');
      return;
    }
    observer.observe(el);
  },
  unmounted(el) {
    observer?.unobserve(el);
  },
});

app.mount('#app');
