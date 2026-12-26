/**
 * 应用内嵌登录视图（v5.6）：主窗口内用 WebContentsView 承载 QQ 官方登录页
 *
 * 设计：
 *  - 与隐藏引擎窗共享 persist:qzone session：登录产生的 Cookie 直接复用，
 *    登录成功后由 ipc/auth.js 销毁本视图并创建/注入隐藏引擎窗。
 *  - 远端登录页不挂任何 preload，开启 contextIsolation/sandbox；拦截非 https://*.qq.com
 *    顶层导航与弹窗（http/https 外链交系统浏览器）。
 *  - 视图矩形由渲染层登录弹窗按内容容器上报（CSS px = DIP），这里 clamp 到主窗口内容区；
 *    页面加载完成前不挂载视图，渲染层先显示 loading，避免白屏闪烁。
 */
import { WebContentsView, shell } from 'electron';
import { windows } from '../windows.js';
import { sendToUi } from './engine-bridge.js';
import { logger } from './logger.js';
import { PushChannels } from '../../shared/ipc-contract.mjs';

export const LOGIN_URL = 'https://user.qzone.qq.com';

/**
 * 顶层导航白名单：仅允许 http(s)://qq.com 及其子域。
 * 注意 user.qzone.qq.com 会先 302 到 http://i.qq.com/ 再进入登录页（QQ 官方链路本身含 http 跳转），
 * 因此 http 也必须放行，但主机仍严格限定在 qq.com 域内。
 */
export function isAllowedLoginUrl(url) {
  try {
    const u = new URL(String(url || ''));
    const httpOk = u.protocol === 'https:' || u.protocol === 'http:';
    return httpOk && (u.hostname === 'qq.com' || u.hostname.endsWith('.qq.com'));
  } catch {
    return false;
  }
}

/** 将渲染层上报的矩形限制在主窗口内容区内 */
export function normalizeLoginBounds(rect, contentBounds) {
  const cw = Math.max(1, Math.floor(Number(contentBounds?.width) || 0));
  const ch = Math.max(1, Math.floor(Number(contentBounds?.height) || 0));
  const rawX = Math.round(Number(rect?.x) || 0);
  const rawY = Math.round(Number(rect?.y) || 0);
  const rawW = Math.round(Number(rect?.width) || 0);
  const rawH = Math.round(Number(rect?.height) || 0);
  if (rawW < 2 || rawH < 2) return null;
  const x = Math.max(0, Math.min(rawX, cw - 1));
  const y = Math.max(0, Math.min(rawY, ch - 1));
  const width = Math.max(1, Math.min(rawW, cw - x));
  const height = Math.max(1, Math.min(rawH, ch - y));
  return { x, y, width, height };
}

export function createLoginViewManager(deps = {}) {
  const ViewCtor = deps.WebContentsView || WebContentsView;
  const getMain = deps.getMainWindow || (() => windows.main);
  const push = deps.push || ((channel, payload) => sendToUi(channel, payload));
  const openExternal = deps.openExternal || ((url) => shell.openExternal(url));
  const log = deps.log || logger;
  const loginUrl = deps.loginUrl || LOGIN_URL;

  /**
   * @type {{
   *   view: any, win: any, bounds: object, loaded: boolean, attached: boolean, closed: boolean,
   *   qzoneLanded: boolean, landingUrl: string, waiters: Array<(ok: boolean) => void>
   * } | null}
   */
  let current = null;
  let lastLandingUrl = '';

  function pushState(state, reason) {
    push(PushChannels.authLoginState, { state, ...(reason ? { reason } : {}) });
  }

  function settleWaiters(entry, ok) {
    const waiters = entry?.waiters || [];
    entry.waiters = [];
    for (const finish of waiters) {
      try {
        finish(ok);
      } catch {
        /* ignore */
      }
    }
  }

  function teardown(entry) {
    if (!entry || entry.closed) return;
    entry.closed = true;
    if (entry.landingUrl) lastLandingUrl = entry.landingUrl;
    settleWaiters(entry, false);
    if (entry.attached) {
      try {
        entry.win?.contentView?.removeChildView?.(entry.view);
      } catch {
        /* 视图可能已随窗口销毁 */
      }
    }
    entry.attached = false;
    try {
      entry.view?.webContents?.close?.();
    } catch {
      /* ignore */
    }
    if (current === entry) current = null;
  }

  function fail(entry, reason) {
    if (!entry || entry.closed || current !== entry) return;
    log.warn(`[login-view] ${reason}`);
    teardown(entry);
    pushState('error', reason || '登录页加载失败');
  }

  function show(bounds) {
    const win = getMain();
    if (!win || win.isDestroyed?.()) return { ok: false, error: '主窗口不可用' };
    if (current) {
      setBounds(bounds);
      return { ok: true };
    }
    const norm = normalizeLoginBounds(bounds, win.getContentBounds());
    if (!norm) return { ok: false, error: '登录窗口位置无效' };

    const view = new ViewCtor({
      webPreferences: {
        partition: 'persist:qzone',
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: false,
      },
    });
    const entry = {
      view,
      win,
      bounds: norm,
      loaded: false,
      attached: false,
      closed: false,
      qzoneLanded: false,
      landingUrl: '',
      waiters: [],
    };
    current = entry;
    const wc = view.webContents;
    try {
      view.setBackgroundColor?.('#ffffff');
    } catch {
      /* 可选能力，失败不影响加载 */
    }

    wc.setWindowOpenHandler(({ url }) => {
      if (/^https?:\/\//i.test(url)) {
        try {
          openExternal(url);
        } catch {
          /* 外链打不开不影响登录页 */
        }
      }
      return { action: 'deny' };
    });
    // 登录页拿到焦点时键盘事件不会到主窗口渲染层：Esc 在这里兜底关闭视图
    wc.on('before-input-event', (event, input) => {
      if (input?.type !== 'keyDown' || input.key !== 'Escape') return;
      event.preventDefault();
      hide();
    });
    wc.on('will-navigate', (event, url) => {
      if (!isAllowedLoginUrl(url)) {
        event.preventDefault();
        log.warn(`[login-view] 已拦截非法导航：${url}`);
      }
    });
    wc.on('will-redirect', (event, url, _isInPlace, isMainFrame) => {
      if (isMainFrame === false) return;
      if (!isAllowedLoginUrl(url)) {
        event.preventDefault();
        log.warn(`[login-view] 已拦截非法重定向：${url}`);
      }
    });
    // 扫码成功后 QQ 登录页会顶层跳回 user.qzone.qq.com；此时 Cookie 才真正写全，
    // auth.js 等这一跳完成后再销毁登录视图并创建隐藏引擎窗（过早销毁会丢登录态）。
    wc.on('did-navigate', (_event, url) => {
      if (entry.closed || current !== entry) return;
      const landed = /^https:\/\/user\.qzone\.qq\.com(?:\/|$)/.test(String(url || ''));
      entry.qzoneLanded = landed;
      if (landed) {
        entry.landingUrl = String(url);
        log.info(`[login-view] 登录页已回跳 QQ 空间：${url}`);
        settleWaiters(entry, true);
      }
    });
    // 页面一进入 DOM 就挂载显示，不等图片/广告等全部资源加载完（否则用户会对着 loading 干等）
    const attachLoadedView = () => {
      if (entry.closed || current !== entry || entry.loaded) return;
      entry.loaded = true;
      try {
        win.contentView.addChildView(view);
        entry.attached = true;
        view.setBounds(entry.bounds);
      } catch (e) {
        fail(entry, `登录视图挂载失败：${e?.message || e}`);
        return;
      }
      pushState('ready');
    };
    wc.on('dom-ready', attachLoadedView);
    wc.on('did-finish-load', attachLoadedView);
    wc.on('did-fail-load', (_event, errorCode, errorDescription, _validatedURL, isMainFrame) => {
      if (isMainFrame === false) return;
      if (errorCode === -3) return; // ERR_ABORTED：重定向/主动取消
      const desc = errorDescription ? ` ${errorDescription}` : '';
      fail(entry, `登录页加载失败（${errorCode}${desc}）`);
    });
    wc.on('render-process-gone', (_event, details) => {
      fail(entry, `登录页渲染进程异常（${details?.reason || 'unknown'}）`);
    });
    wc.on('destroyed', () => {
      if (entry.closed) return;
      entry.closed = true;
      if (current === entry) current = null;
    });

    try {
      Promise.resolve(wc.loadURL(loginUrl)).catch((e) => {
        if (entry.closed || entry.loaded) return; // did-fail-load 已上报
        if (e?.code === 'ERR_ABORTED' || e?.errno === -3) return;
        fail(entry, `登录页加载失败：${e?.message || e}`);
      });
    } catch (e) {
      fail(entry, `登录页加载失败：${e?.message || e}`);
      return { ok: false, error: `登录页加载失败：${e?.message || e}` };
    }
    pushState('loading');
    return { ok: true };
  }

  function setBounds(bounds) {
    if (!current || current.closed) return { ok: false };
    const win = current.win;
    if (!win || win.isDestroyed?.()) return { ok: false };
    const norm = normalizeLoginBounds(bounds, win.getContentBounds());
    if (!norm) return { ok: false };
    current.bounds = norm;
    if (current.loaded && current.attached) {
      try {
        current.view.setBounds(norm);
      } catch {
        /* ignore */
      }
    }
    return { ok: true };
  }

  /** 等待登录页顶层回跳到 user.qzone.qq.com（true=已回跳；false=超时/视图关闭） */
  function waitForQzoneLanding(timeoutMs = 3000) {
    const entry = current;
    if (!entry || entry.closed || entry.qzoneLanded) return Promise.resolve(true);
    return new Promise((resolve) => {
      let done = false;
      const finish = (ok) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        const i = entry.waiters.indexOf(finish);
        if (i >= 0) entry.waiters.splice(i, 1);
        resolve(ok);
      };
      const timer = setTimeout(() => finish(false), Math.max(0, Number(timeoutMs) || 0));
      entry.waiters.push(finish);
    });
  }

  /** 最近一次登录页回跳到的 QQ 空间页 URL（供隐藏引擎窗直接加载，避免根路径再跳 i.qq.com） */
  function getLandingUrl() {
    if (current?.landingUrl) return current.landingUrl;
    return lastLandingUrl;
  }

  function hide() {
    const entry = current;
    if (!entry) return { ok: true };
    teardown(entry);
    pushState('closed');
    return { ok: true };
  }

  function isOpen() {
    return !!current && !current.closed;
  }

  return { show, setBounds, waitForQzoneLanding, getLandingUrl, hide, isOpen };
}

/** 生产单例 */
export const loginViewManager = createLoginViewManager();
