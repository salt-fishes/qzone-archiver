/**
 * v5.6 应用内嵌登录视图（login-view.js）单测
 * 覆盖：安全配置 / 加载前不挂载 / 矩形同步与 clamp / 关闭清理 / 导航与弹窗白名单 / 加载失败
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { EventEmitter } from 'node:events';

const mocks = vi.hoisted(() => ({
  windows: { main: null },
  push: vi.fn(),
  openExternal: vi.fn(),
  log: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
}));

vi.mock('electron', () => ({
  WebContentsView: class {},
  shell: { openExternal: (...args) => mocks.openExternal(...args) },
}));
vi.mock('../../src/main/windows.js', () => ({ windows: mocks.windows }));
vi.mock('../../src/main/services/engine-bridge.js', () => ({ sendToUi: (...args) => mocks.push(...args) }));
vi.mock('../../src/main/services/logger.js', () => ({ logger: mocks.log }));

const {
  createLoginViewManager,
  isAllowedLoginUrl,
  normalizeLoginBounds,
  LOGIN_URL,
} = await import('../../src/main/services/login-view.js');

class FakeWebContents extends EventEmitter {
  constructor() {
    super();
    this.closed = false;
    this.url = null;
    this.windowOpenHandler = null;
  }
  setWindowOpenHandler(fn) {
    this.windowOpenHandler = fn;
  }
  loadURL(url) {
    this.url = url;
    return Promise.resolve();
  }
  close() {
    this.closed = true;
    this.emit('destroyed');
  }
}

const created = [];
class FakeView {
  constructor(opts) {
    this.opts = opts;
    this.webContents = new FakeWebContents();
    this.bounds = null;
    this.bg = null;
    created.push(this);
  }
  setBounds(bounds) {
    this.bounds = { ...bounds };
  }
  setBackgroundColor(color) {
    this.bg = color;
  }
}

function makeMain() {
  return {
    destroyed: false,
    isDestroyed() {
      return this.destroyed;
    },
    getContentBounds() {
      return { width: 1200, height: 800 };
    },
    contentView: {
      children: [],
      addChildView(v) {
        this.children.push(v);
      },
      removeChildView(v) {
        this.children = this.children.filter((x) => x !== v);
      },
    },
  };
}

function makeManager(main = makeMain()) {
  const mgr = createLoginViewManager({
    WebContentsView: FakeView,
    getMainWindow: () => main,
    push: mocks.push,
    openExternal: mocks.openExternal,
    log: mocks.log,
  });
  return { mgr, main };
}

beforeEach(() => {
  created.length = 0;
  mocks.push.mockClear();
  mocks.openExternal.mockClear();
  mocks.log.warn.mockClear();
});

describe('login-view 安全与边界工具', () => {
  it('顶层导航白名单仅允许 http(s)://qq.com 与子域（QQ 官方链路含 http://i.qq.com 跳转）', () => {
    expect(isAllowedLoginUrl('https://user.qzone.qq.com/')).toBe(true);
    expect(isAllowedLoginUrl('https://xui.ptlogin2.qq.com/cgi-bin/xlogin')).toBe(true);
    expect(isAllowedLoginUrl('https://qq.com')).toBe(true);
    expect(isAllowedLoginUrl('http://i.qq.com/')).toBe(true);
    expect(isAllowedLoginUrl('http://user.qzone.qq.com')).toBe(true);
    expect(isAllowedLoginUrl('https://qq.com.evil.example/')).toBe(false);
    expect(isAllowedLoginUrl('http://evil.example/qq.com')).toBe(false);
    expect(isAllowedLoginUrl('javascript:alert(1)')).toBe(false);
    expect(isAllowedLoginUrl('not a url')).toBe(false);
  });

  it('矩形 clamp 到主窗口内容区，非法尺寸返回 null', () => {
    expect(normalizeLoginBounds({ x: -10, y: -5, width: 1300, height: 900 }, { width: 1200, height: 800 }))
      .toEqual({ x: 0, y: 0, width: 1200, height: 800 });
    expect(normalizeLoginBounds({ x: 1150, y: 780, width: 200, height: 100 }, { width: 1200, height: 800 }))
      .toEqual({ x: 1150, y: 780, width: 50, height: 20 });
    expect(normalizeLoginBounds({ x: 0, y: 0, width: 0, height: 100 }, { width: 1200, height: 800 })).toBeNull();
    expect(normalizeLoginBounds(null, { width: 1200, height: 800 })).toBeNull();
  });
});

describe('login-view 生命周期', () => {
  it('show → loading → dom-ready 即挂载并挂 ready，bounds 同步与关闭清理', () => {
    const { mgr, main } = makeManager();
    const res = mgr.show({ x: 100, y: 80, width: 900, height: 520 });
    expect(res).toEqual({ ok: true });
    expect(mgr.isOpen()).toBe(true);
    expect(mocks.push).toHaveBeenCalledWith('auth:login-state', { state: 'loading' });
    expect(main.contentView.children).toHaveLength(0);

    const view = created[0];
    expect(view.opts.webPreferences).toMatchObject({
      partition: 'persist:qzone',
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    });
    expect(view.opts.webPreferences.preload).toBeUndefined();
    expect(view.webContents.url).toBe(LOGIN_URL);

    // 加载完成前的 bounds 更新写入缓存，挂载时使用最新值
    expect(mgr.setBounds({ x: 200, y: 100, width: 800, height: 500 })).toEqual({ ok: true });
    expect(view.bounds).toBeNull();
    view.webContents.emit('dom-ready');
    expect(main.contentView.children).toEqual([view]);
    expect(view.bounds).toEqual({ x: 200, y: 100, width: 800, height: 500 });
    expect(mocks.push).toHaveBeenLastCalledWith('auth:login-state', { state: 'ready' });
    // 后续 did-finish-load 不重复挂载/推送 ready
    view.webContents.emit('did-finish-load');
    expect(mocks.push.mock.calls.filter(([, p]) => p?.state === 'ready')).toHaveLength(1);

    // 挂载后更新矩形会被 clamp 到窗口内容区
    mgr.setBounds({ x: 1300, y: 900, width: 100, height: 100 });
    expect(view.bounds).toEqual({ x: 1199, y: 799, width: 1, height: 1 });

    expect(mgr.hide()).toEqual({ ok: true });
    expect(main.contentView.children).toHaveLength(0);
    expect(view.webContents.closed).toBe(true);
    expect(mgr.isOpen()).toBe(false);
    expect(mocks.push).toHaveBeenLastCalledWith('auth:login-state', { state: 'closed' });
    mgr.hide();
    expect(mocks.push.mock.calls.filter(([, p]) => p?.state === 'closed')).toHaveLength(1);
  });

  it('主窗口不可用或矩形非法时 show 返回错误', () => {
    const { mgr, main } = makeManager();
    expect(mgr.show({ x: 0, y: 0, width: 0, height: 0 })).toEqual({ ok: false, error: '登录窗口位置无效' });
    main.destroyed = true;
    expect(mgr.show({ x: 0, y: 0, width: 100, height: 100 }).ok).toBe(false);
  });

  it('已打开时再次 show 只更新矩形，不重复创建视图', () => {
    const { mgr } = makeManager();
    mgr.show({ x: 10, y: 10, width: 800, height: 500 });
    mgr.show({ x: 20, y: 20, width: 700, height: 400 });
    expect(created).toHaveLength(1);
  });

  it('waitForQzoneLanding：等登录页顶层回跳到 user.qzone.qq.com 才 resolve', async () => {
    const { mgr } = makeManager();
    mgr.show({ x: 0, y: 0, width: 800, height: 500 });
    const wc = created[0].webContents;

    wc.emit('did-navigate', {}, 'https://xui.ptlogin2.qq.com/cgi-bin/xlogin');
    let settled = false;
    const p = mgr.waitForQzoneLanding(1000).then((ok) => {
      settled = true;
      return ok;
    });
    await Promise.resolve();
    expect(settled).toBe(false);

    wc.emit('did-navigate', {}, 'https://user.qzone.qq.com/2630805516');
    expect(await p).toBe(true);
    expect(mgr.getLandingUrl()).toBe('https://user.qzone.qq.com/2630805516');
    // 关闭视图后仍保留最近一次落地页 URL（供隐藏引擎窗直接加载）
    mgr.hide();
    expect(mgr.getLandingUrl()).toBe('https://user.qzone.qq.com/2630805516');
  });

  it('waitForQzoneLanding：超时或视图销毁时返回 false', async () => {
    const { mgr } = makeManager();
    mgr.show({ x: 0, y: 0, width: 800, height: 500 });
    expect(await mgr.waitForQzoneLanding(20)).toBe(false);

    mgr.show({ x: 0, y: 0, width: 800, height: 500 });
    const p = mgr.waitForQzoneLanding(1000);
    mgr.hide();
    expect(await p).toBe(false);
  });
});

describe('login-view 导航/弹窗/失败处理', () => {
  it('拦截非 qq.com 导航与重定向，允许白名单地址', () => {
    const { mgr } = makeManager();
    mgr.show({ x: 0, y: 0, width: 800, height: 500 });
    const wc = created[0].webContents;

    const blocked = { preventDefault: vi.fn() };
    wc.emit('will-navigate', blocked, 'https://evil.example.com/');
    expect(blocked.preventDefault).toHaveBeenCalledTimes(1);

    const allowed = { preventDefault: vi.fn() };
    wc.emit('will-navigate', allowed, 'https://user.qzone.qq.com/123');
    expect(allowed.preventDefault).not.toHaveBeenCalled();

    const subframeRedirect = { preventDefault: vi.fn() };
    wc.emit('will-redirect', subframeRedirect, 'https://captcha.gtimg.com/x', false, false);
    expect(subframeRedirect.preventDefault).not.toHaveBeenCalled();

    const mainRedirect = { preventDefault: vi.fn() };
    wc.emit('will-redirect', mainRedirect, 'https://evil.example.com/', false, true);
    expect(mainRedirect.preventDefault).toHaveBeenCalledTimes(1);
  });

  it('登录页聚焦时 Esc 兜底关闭视图（before-input-event）', () => {
    const { mgr, main } = makeManager();
    mgr.show({ x: 0, y: 0, width: 800, height: 500 });
    const wc = created[0].webContents;
    wc.emit('did-finish-load');

    const other = { preventDefault: vi.fn() };
    wc.emit('before-input-event', other, { type: 'keyDown', key: 'Enter' });
    expect(other.preventDefault).not.toHaveBeenCalled();
    expect(mgr.isOpen()).toBe(true);

    const esc = { preventDefault: vi.fn() };
    wc.emit('before-input-event', esc, { type: 'keyDown', key: 'Escape' });
    expect(esc.preventDefault).toHaveBeenCalledTimes(1);
    expect(mgr.isOpen()).toBe(false);
    expect(main.contentView.children).toHaveLength(0);
  });

  it('弹窗一律 deny：http(s) 外链交系统浏览器', () => {
    const { mgr } = makeManager();
    mgr.show({ x: 0, y: 0, width: 800, height: 500 });
    const wc = created[0].webContents;
    expect(wc.windowOpenHandler({ url: 'https://qzone.qq.com/help' })).toEqual({ action: 'deny' });
    expect(mocks.openExternal).toHaveBeenCalledWith('https://qzone.qq.com/help');
    expect(wc.windowOpenHandler({ url: 'file:///etc/passwd' })).toEqual({ action: 'deny' });
    expect(mocks.openExternal).toHaveBeenCalledTimes(1);
  });

  it('加载失败（非 ERR_ABORTED）销毁视图并推送 error；ERR_ABORTED 忽略', () => {
    const { mgr, main } = makeManager();
    mgr.show({ x: 0, y: 0, width: 800, height: 500 });
    const view = created[0];
    view.webContents.emit('did-fail-load', {}, -3, 'ERR_ABORTED', LOGIN_URL, true);
    expect(mgr.isOpen()).toBe(true);

    view.webContents.emit('did-fail-load', {}, -105, 'ERR_NAME_NOT_RESOLVED', LOGIN_URL, true);
    expect(mgr.isOpen()).toBe(false);
    expect(view.webContents.closed).toBe(true);
    expect(main.contentView.children).toHaveLength(0);
    const errCall = mocks.push.mock.calls.find(([, p]) => p?.state === 'error');
    expect(errCall).toBeTruthy();
    expect(errCall[1].reason).toContain('登录页加载失败');
  });

  it('渲染进程异常销毁视图并推送 error', () => {
    const { mgr } = makeManager();
    mgr.show({ x: 0, y: 0, width: 800, height: 500 });
    const view = created[0];
    view.webContents.emit('render-process-gone', {}, { reason: 'crashed' });
    expect(mgr.isOpen()).toBe(false);
    expect(mocks.push.mock.calls.some(([, p]) => p?.state === 'error' && p.reason.includes('crashed'))).toBe(true);
  });
});
