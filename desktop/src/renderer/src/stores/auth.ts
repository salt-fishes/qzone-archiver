/**
 * 登录态 store（P4.1 真 Pinia 化：defineStore setup 写法）
 * IPC 契约：window.api.auth.getStatus() / showLogin() / openEngine / logout()
 * 引擎登录后经主进程广播 auth:status-changed，统一在此订阅并更新
 * v5.6：loginVisible 驱动应用内嵌登录弹窗（LoginModal）
 */
import { reactive, ref } from 'vue';
import { defineStore } from 'pinia';

export type AuthState = {
  loggedIn: boolean;
  qqNumber?: string;
  nickname?: string;
  avatar?: string;
  /** v4.7 反馈 ④：本次是"刚扫码登录成功"（主进程置位，用于延迟后跳转） */
  loginJustSucceeded?: boolean;
  /** v5.6：登录成功后延迟多少秒跳转新建任务（主进程与 LoginSuccessNotifier 共用） */
  loginRedirectSec?: number;
};

export const useAuthStore = defineStore('auth', () => {
  const auth = reactive<AuthState>({ loggedIn: false });
  /** v5.6：应用内嵌登录弹窗可见性（LoginModal 挂载在 App.vue） */
  const loginVisible = ref(false);

  async function refresh() {
    try {
      const s = await window.api.auth.getStatus();
      // §A：过滤 undefined——主进程降级分支可能不带 nickname/avatar，避免旧值被空值覆盖
      const clean: Partial<AuthState> = {};
      for (const [k, v] of Object.entries(s || {})) {
        if (v !== undefined) (clean as Record<string, unknown>)[k] = v;
      }
      Object.assign(auth, clean);
      if (auth.loggedIn) loginVisible.value = false;
    } catch (e) {
      console.warn('获取登录态失败', e);
    }
  }

  async function login() {
    // v5.6：打开主窗口内的登录弹窗（其中嵌 QQ 官方登录页），不再弹独立引擎窗
    if (auth.loggedIn) return;
    loginVisible.value = true;
  }

  /** 关闭登录弹窗（LoginModal 会同步通知主进程销毁内嵌视图） */
  function closeLogin() {
    loginVisible.value = false;
  }

  /** v5.5 M0：打开 QQ 空间页面（引擎窗置前，不弹扫码前提示）——用户菜单入口 */
  async function openEngine() {
    await window.api.auth.openEngine();
  }

  /** §B⑤：退出登录——主进程在备份进行中会拒绝并返回 {error}，由调用方提示 */
  async function logout() {
    try {
      return (await window.api.auth.logout()) || null;
    } catch (e: any) {
      return { error: e?.message || String(e) };
    }
  }

  /** 提示已展示完毕：清掉一次性标记，避免刷新又弹一次 */
  function clearLoginJustSucceeded() {
    auth.loginJustSucceeded = false;
  }

  let inited = false;
  /** 订阅登录态变更（应用级单例，调用一次即可） */
  function initAuth() {
    if (inited) return;
    inited = true;
    window.api.on('auth:status-changed', (p) => {
      // §A：过滤 undefined（同 refresh）——推送载荷缺字段时不覆盖已有昵称/头像
      const clean: Partial<AuthState> = {};
      for (const [k, v] of Object.entries(p || {})) {
        if (v !== undefined) (clean as Record<string, unknown>)[k] = v;
      }
      Object.assign(auth, clean);
      if (auth.loggedIn) loginVisible.value = false;
    });
  }

  let ensuring = false;
  /**
   * §A：昵称兜底重试（渲染层第三层）——已登录但无昵称（引擎注入完成前）时
   * 按 1s 间隔最多重试 10 次 refresh()；拿到昵称、登出或超限即停。
   * 首页 / 新建任务挂载时调用。
   */
  async function ensureProfile() {
    if (ensuring || !auth.loggedIn || auth.nickname) return;
    ensuring = true;
    try {
      for (let i = 0; i < 10 && auth.loggedIn && !auth.nickname; i++) {
        await new Promise((r) => setTimeout(r, 1000));
        if (!auth.loggedIn) break;
        await refresh();
      }
    } finally {
      ensuring = false;
    }
  }

  return {
    auth, loginVisible, refresh, login, closeLogin, openEngine, logout, initAuth, ensureProfile,
    clearLoginJustSucceeded,
  };
});
