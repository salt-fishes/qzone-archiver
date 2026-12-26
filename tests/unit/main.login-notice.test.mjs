/**
 * v5.6 应用内嵌登录守卫
 *
 * 口径：
 *  1. 登录不再弹出可见引擎窗 / 原生扫码前提示模态 / 3 秒隐藏倒计时；
 *     `auth:show-login` 改为创建主窗口内嵌 WebContentsView（persist:qzone）。
 *  2. 登录视图不挂 preload，开启 contextIsolation/sandbox，顶层导航限制 https://*.qq.com，
 *     弹窗外链交系统浏览器。
 *  3. 扫码成功（p_skey cookie 变化）立即检查登录态，登录成功立即销毁登录视图并推送成功提示。
 *  4. 渲染层 LoginModal 负责外壳/布局/重试与独立窗口兜底；LoginSuccessNotifier 负责提示与跳转，
 *     跳转延迟秒数主进程与渲染层保持一致（main.login-notice.test.mjs 守卫）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');

function read(rel) {
  return readFileSync(join(ROOT, rel), 'utf8');
}
function readConstant(code, name) {
  const m = new RegExp(`${name}\\s*=\\s*(\\d+)`).exec(code);
  return m ? Number(m[1]) : null;
}

describe('v5.6 主进程内嵌登录流程', () => {
  const auth = read('src/main/ipc/auth.js');
  const view = read('src/main/services/login-view.js');

  it('auth.js 不再使用原生模态/可见引擎窗登录/隐藏倒计时', () => {
    expect(auth).not.toContain('showMessageBox');
    expect(auth).not.toContain('BEFORE_LOGIN_NOTICE');
    expect(auth).not.toContain('windows.engine.hide()');
    expect(auth).not.toContain('windows.engine.minimize()');
    expect(auth).not.toContain('minimizeInSec');
  });

  it('auth:show-login 走内嵌登录视图，登录成功等登录页回跳后再销毁视图', () => {
    expect(auth).toMatch(/Channels\.auth\.showLogin[\s\S]*loginViewManager\.show\(bounds\)/);
    expect(auth).toContain('Channels.auth.setLoginBounds');
    expect(auth).toContain('Channels.auth.hideLogin');
    const idxWait = auth.indexOf('waitForQzoneLanding');
    const idxHide = auth.indexOf('loginViewManager.hide()');
    const idxJust = auth.indexOf('loginJustSucceeded');
    expect(idxWait).toBeGreaterThan(0);
    expect(idxHide).toBeGreaterThan(idxWait);
    expect(idxJust).toBeGreaterThan(idxHide);
    expect(auth).toContain('loginRedirectSec');
    expect(auth).toContain('LOGIN_REDIRECT_DELAY_SEC');
  });

  it('auth.js 监听 p_skey Cookie 变化立即检查登录态（保留轮询兜底）', () => {
    expect(auth).toContain("sess.cookies.on('changed'");
    expect(auth).toContain("cookie?.name !== 'p_skey'");
    expect(auth).toContain('checkAuthStatusOnce()');
    expect(auth).toContain('setInterval(');
  });

  it('登录视图：共享 persist:qzone、无 preload、contextIsolation + sandbox', () => {
    expect(view).toContain("partition: 'persist:qzone'");
    expect(view).toContain('contextIsolation: true');
    expect(view).toContain('nodeIntegration: false');
    expect(view).toContain('sandbox: true');
    expect(view).not.toContain('preload:');
  });

  it('登录视图：顶层导航白名单 *.qq.com（兼容官方 http 跳转），弹窗外链系统浏览器', () => {
    expect(view).toContain("u.protocol === 'https:' || u.protocol === 'http:'");
    expect(view).toContain("u.hostname.endsWith('.qq.com')");
    expect(view).toContain("wc.on('will-navigate'");
    expect(view).toContain("wc.on('will-redirect'");
    expect(view).toContain('setWindowOpenHandler');
    expect(view).toContain('openExternal');
    expect(view).toContain('addChildView');
    expect(view).toContain('removeChildView');
  });
});

describe('v5.6 渲染层登录弹窗静态守卫', () => {
  const modal = read('src/renderer/src/components/system/LoginModal.vue');
  const notifier = read('src/renderer/src/components/system/LoginSuccessNotifier.vue');
  const store = read('src/renderer/src/stores/auth.ts');

  it('LoginModal 上报容器矩形并支持取消/重试/独立窗口兜底', () => {
    expect(modal).toContain('window.api.auth.showLogin(bounds)');
    expect(modal).toContain('window.api.auth.setLoginBounds(bounds)');
    expect(modal).toContain('window.api.auth.hideLogin()');
    expect(modal).toContain("'auth:login-state'");
    expect(modal).toContain('改用独立窗口登录');
    expect(modal).toContain('auth.openEngine()');
    expect(modal).not.toContain('请勿在该窗口切换页面');
    expect(modal).not.toContain('即将打开 QQ 空间窗口');
  });

  it('auth store 用 loginVisible 驱动应用内弹窗', () => {
    expect(store).toContain('loginVisible');
    expect(store).toContain('loginVisible.value = true');
    expect(store).toContain('closeLogin');
  });

  it('LoginSuccessNotifier 订阅 auth:login-notice，提示文案更新且不再提隐藏引擎窗', () => {
    expect(notifier).toContain('auth:login-notice');
    expect(notifier).toContain('登录成功，可以开始备份了');
    expect(notifier).not.toContain('隐藏到后台');
    expect(notifier).toContain('loginRedirectSec');
  });
});

describe('v5.6 登录成功跳转延迟秒数一致', () => {
  it('主进程与渲染层的秒数一致且为正整数', () => {
    const main = readConstant(read('src/main/ipc/auth.js'), 'LOGIN_REDIRECT_DELAY_SEC');
    const ui = readConstant(
      read('src/renderer/src/components/system/LoginSuccessNotifier.vue'),
      'LOGIN_REDIRECT_DELAY_SEC'
    );
    expect(main, 'main/ipc/auth.js 未找到 LOGIN_REDIRECT_DELAY_SEC').not.toBeNull();
    expect(ui, 'LoginSuccessNotifier.vue 未找到 LOGIN_REDIRECT_DELAY_SEC').not.toBeNull();
    expect(ui).toBe(main);
    expect(main).toBeGreaterThan(0);
  });
});
