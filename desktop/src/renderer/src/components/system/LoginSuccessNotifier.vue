<script lang="ts">
/**
 * 扫码登录成功提示与跳转（v4.7 反馈 ④⑤ / v4.9 §E / v5.6 内嵌登录）
 *
 * v5.6 变化：登录页内嵌在主窗口弹窗中，扫码成功后弹窗立即收起，不再有可见引擎窗
 * 的隐藏倒计时；本组件负责：
 *  - 登录成功后延迟很短时间（主进程 loginRedirectSec）等待昵称就绪，再跳转「新建任务」；
 *  - 订阅 auth:login-notice 显示主窗口登录成功 toast。
 *
 * 必须挂在 NMessageProvider 内部（useMessage 依赖 provider 上下文）。
 * 本组件无渲染输出，用 render 函数返回 null（空 template 会被 vue/valid-template-root 拒绝）。
 */
import { defineComponent, watch, onBeforeUnmount } from 'vue';
import { useRouter } from 'vue-router';
import { useMessage } from 'naive-ui';
import { useAuthStore } from '../../stores/auth';

/** 与主进程 LOGIN_REDIRECT_DELAY_SEC 保持一致（由 main.login-notice.test.mjs 守卫） */
const LOGIN_REDIRECT_DELAY_SEC = 1;

export default defineComponent({
  name: 'LoginSuccessNotifier',
  setup() {
    const router = useRouter();
    const message = useMessage();
    const auth = useAuthStore();

    // 登录成功后延迟跳转（成功提示由 auth:login-notice 推送）。
    // 跳转前等昵称就绪（隐藏引擎窗加载并注入后才能取到），避免落在新建任务页时
    // 本人卡片还是 QQ 号；昵称 10s 内仍未就绪则照常跳转（ensureProfile 会后台补齐）
    watch(
      () => auth.auth.loginJustSucceeded,
      (just) => {
        if (!just) return;
        const seconds = auth.auth.loginRedirectSec ?? LOGIN_REDIRECT_DELAY_SEC;
        const startedAt = Date.now();
        const go = () => {
          if (router.currentRoute.value.path !== '/new') {
            router.push('/new');
          }
          auth.clearLoginJustSucceeded();
        };
        const waitProfile = () => {
          if (auth.auth.nickname || Date.now() - startedAt > 10000) {
            go();
            return;
          }
          window.setTimeout(waitProfile, 500);
        };
        window.setTimeout(waitProfile, seconds * 1000);
      }
    );

    // 登录成功提示（弹窗关闭后主窗口 toast 即可见）
    const unsub = window.api.on('auth:login-notice', (p: { message?: string }) => {
      message.success(p?.message || '登录成功，可以开始备份了');
    });
    onBeforeUnmount(() => unsub());

    return () => null;
  },
});
</script>
