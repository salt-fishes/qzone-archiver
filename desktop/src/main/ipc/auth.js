/**
 * auth IPC：登录状态检测 / 内嵌登录视图 / 注销 / 自动监听
 * 登录态由引擎窗口 session（persist:qzone）持久化
 *
 * v4.9 §A 昵称三层兜底：
 *  ① getAuthStatus 拿到昵称后落 configStore.lastProfile 缓存；引擎未注入完成时用缓存兜底
 *  ② watchAuthStatus 按「状态签名」（loggedIn|qqNumber|nickname|avatar）比较——
 *     昵称补齐后签名变化会再推一次（旧实现只看 loggedIn 布尔值，昵称永远补不上）
 *  ③ 登录成功且昵称仍为空时短间隔重试拉取（1.5s × 8），拿到即推送一次
 *
 * v5.6：登录页内嵌在主窗口（login-view.js 的 WebContentsView），不再弹出可见引擎窗；
 * 扫码成功（p_skey 落入 session）立即销毁登录视图并创建隐藏引擎窗完成注入。
 */
import { ipcMain, session } from 'electron';
import { engineBridge, sendToUi } from '../services/engine-bridge.js';
import { showEngineWindow, windows, createEngineWindow, isEngineDismissed } from '../windows.js';
import { loginViewManager } from '../services/login-view.js';
import { configStore } from '../services/config-store.js';
import { logger } from '../services/logger.js';
import { taskMachine } from '../services/task-machine.js';
import { readQzoneCookieHeader } from '../services/qzone-api-host.js';
import { queryLoginStatus } from '../services/qzone-queries.js';
import QZoneFields from '../../shared/qzone-fields.cjs';
import { Channels, PushChannels } from '../../shared/ipc-contract.mjs';

/** 登录成功后跳转新建任务的延迟秒数（与 LoginSuccessNotifier.vue 一致，由 main.login-notice.test.mjs 守卫） */
const LOGIN_REDIRECT_DELAY_SEC = 1;
/** 登录成功后主窗口提示文案 */
const LOGIN_SUCCESS_NOTICE = '登录成功，可以开始备份了';
/** §A③：昵称补齐重试参数（登录成功但隐藏引擎窗尚未注入完成时，1.5s × 8 ≈ 12s） */
const NICK_RETRY_INTERVAL_MS = 1500;
const NICK_RETRY_MAX = 8;

/** 去掉值为 undefined 的键（IPC 结构化克隆会保留 undefined 属性，防旧值被空值覆盖） */
function stripUndefined(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj || {})) {
    if (v !== undefined) out[k] = v;
  }
  return out;
}

/** §A①：读取昵称缓存（换账号不用旧昵称） */
function readCachedProfile(uin) {
  try {
    const last = configStore.get()?.lastProfile;
    if (!last?.nickname) return null;
    if (uin && last.qqNumber && String(last.qqNumber) !== String(uin)) return null;
    return last;
  } catch {
    return null;
  }
}

/** §A①：昵称缓存落盘（仅在与缓存不同时写，避免轮询期反复写盘） */
function saveCachedProfile(profile) {
  if (!profile?.qqNumber || !profile.nickname) return;
  try {
    const last = configStore.get()?.lastProfile;
    if (
      last &&
      String(last.qqNumber || '') === String(profile.qqNumber) &&
      last.nickname === profile.nickname &&
      (last.avatar || '') === (profile.avatar || '')
    ) {
      return;
    }
    configStore.set({
      lastProfile: {
        qqNumber: String(profile.qqNumber),
        nickname: profile.nickname,
        avatar: profile.avatar || '',
        savedAt: Date.now(),
      },
    });
  } catch (e) {
    logger.warn(`[auth] 写昵称缓存失败：${e?.message || e}`);
  }
}

/**
 * 登录者资料查询：主进程 Node 内核直连 persist:qzone session（不依赖引擎窗注入）；
 * 无身份/异常时回退引擎命令，兼容旧启动路径。
 * @returns {Promise<any>}
 */
async function resolveLoginDetail() {
  try {
    const detail = await queryLoginStatus({
      readCookieHeader: () => readQzoneCookieHeader(session.fromPartition('persist:qzone')),
    });
    if (detail && (detail.loggedIn || detail.nickname)) return detail;
  } catch (e) {
    logger.warn(`[auth] 主进程登录态查询失败，回退引擎：${e?.message || e}`);
  }
  return engineBridge.getLoginStatus().catch(() => null);
}

/** 检测当前登录状态（p_skey 为登录凭证，httpOnly 只能从 session 读） */
export async function getAuthStatus() {
  const pSkey = await engineBridge.getCookie('p_skey');
  if (!pSkey) {
    return { loggedIn: false };
  }
  const detail = await resolveLoginDetail();
  const qqNumber = detail?.qqNumber || (await engineBridge.getCookie('uin').then((v) => QZoneFields.cleanUin(v)));
  const status = {
    loggedIn: true,
    qqNumber,
    nickname: detail?.nickname,
    avatar: detail?.avatar,
  };
  if (!status.nickname) {
    // §A①：引擎注入完成前拿不到昵称——用 lastProfile 缓存兜底，UI 三处不留空、不重复
    const cached = readCachedProfile(qqNumber);
    if (cached) {
      status.nickname = cached.nickname;
      status.avatar = status.avatar || cached.avatar;
      status.fromCache = true;
    }
  } else {
    saveCachedProfile(status);
  }
  return stripUndefined(status);
}

let authTimer = null;
/** §A②：状态签名基准（不再只比较 loggedIn 布尔值） */
let lastSignature = '';
let nickRetryTimer = null;
let nickRetryCount = 0;
let cookieListener = null;

/** §A②：状态签名——任一字段（含昵称/头像）变化都视为一次新状态 */
function statusSignature(s) {
  return [s?.loggedIn ? '1' : '0', s?.qqNumber || '', s?.nickname || '', s?.avatar || ''].join('|');
}

function stopNicknameRetry() {
  if (nickRetryTimer) {
    clearInterval(nickRetryTimer);
    nickRetryTimer = null;
  }
}

/**
 * §A③：登录成功但昵称仍为空 → 短间隔重试拉取，拿到即推送一次（不等下一轮 5s 轮询）。
 * 隐藏引擎窗加载 qzone 并完成注入后 getLoginStatus 才可用，这段时间昵称只能靠缓存/重试补齐。
 */
function scheduleNicknameRetry() {
  stopNicknameRetry();
  nickRetryCount = 0;
  nickRetryTimer = setInterval(async () => {
    nickRetryCount += 1;
    if (nickRetryCount > NICK_RETRY_MAX) {
      logger.info('[auth] 昵称重试已达上限（UI 显示 QQ 号兜底），停止重试');
      stopNicknameRetry();
      return;
    }
    try {
      const detail = await resolveLoginDetail();
      if (!detail?.nickname) return;
      saveCachedProfile(detail);
      stopNicknameRetry();
      logger.info(`[auth] 昵称已补齐（第 ${nickRetryCount} 次重试）`);
      // 立即取一次完整状态并按签名推送（签名没变说明轮询已推过，不重复）
      const fresh = await getAuthStatus();
      const sig = statusSignature(fresh);
      if (fresh.loggedIn && sig !== lastSignature) {
        lastSignature = sig;
        sendToUi(PushChannels.authStatusChanged, fresh);
      }
    } catch {
      /* 引擎未就绪等瞬时错误，下轮重试 */
    }
  }, NICK_RETRY_INTERVAL_MS);
}

/**
 * §B/R2 按需创建隐藏引擎窗：仅在已登录且引擎窗不存在时创建；
 * 用户手动关窗（isEngineDismissed）时不自动重开，尊重操作。
 * @param {string} [startUrl] 启动地址（优先 QQ 空间个人页，避免根路径跳 i.qq.com）
 */
function ensureEngineWindow(startUrl) {
  if (isEngineDismissed()) return;
  if (windows.engine && !windows.engine.isDestroyed()) return;
  logger.info('[auth] 检测到登录态且引擎窗不存在，按需创建引擎窗口');
  createEngineWindow(startUrl);
}

/** 由 QQ 号构造个人空间地址（引擎窗口必须落在 user.qzone.qq.com，不能在 i.qq.com 登录页注入） */
function userSpaceUrl(status) {
  const uin = QZoneFields.cleanUin(status?.qqNumber);
  return uin ? `https://user.qzone.qq.com/${uin}` : '';
}

let authCheckPromise = null;

/**
 * 检查一次登录态并按签名推送；轮询定时器与 p_skey Cookie 变化事件共用。
 * 并发调用合并为一次（Cookie 事件与 5s 轮询可能同时命中）。
 * @returns {Promise<object|null>} 当前状态（异常时 null）
 */
function checkAuthStatusOnce() {
  if (authCheckPromise) return authCheckPromise;
  authCheckPromise = runAuthCheck().finally(() => {
    authCheckPromise = null;
  });
  return authCheckPromise;
}

async function runAuthCheck() {
  try {
    const status = await getAuthStatus();
    const sig = statusSignature(status);
    if (sig === lastSignature) {
      if (status.loggedIn) ensureEngineWindow(userSpaceUrl(status));
      return status; // §A②：签名不变不重复推
    }
    const wasLoggedIn = lastSignature.startsWith('1|');
    const loggedIn = !!status.loggedIn;
    if (loggedIn && !wasLoggedIn) {
      // v5.6：等登录页顶层回跳到 user.qzone.qq.com 个人页（Cookie 写全），
      // 并让隐藏引擎窗直接加载同一个个人页 URL（user.qzone.qq.com 根路径会跳 i.qq.com 登录页）。
      let landingUrl = '';
      if (loginViewManager.isOpen()) {
        await loginViewManager.waitForQzoneLanding(3000);
        landingUrl = loginViewManager.getLandingUrl();
      }
      loginViewManager.hide();
      ensureEngineWindow(landingUrl || userSpaceUrl(status));
      lastSignature = sig;
      sendToUi(PushChannels.authStatusChanged, stripUndefined(status));
      sendToUi(PushChannels.authStatusChanged, {
        ...stripUndefined(status),
        loginJustSucceeded: true,
        loginRedirectSec: LOGIN_REDIRECT_DELAY_SEC,
      });
      sendToUi(PushChannels.authLoginNotice, { message: LOGIN_SUCCESS_NOTICE });
      // §A③：昵称仍为空 → 启动补齐重试
      if (!status.nickname) scheduleNicknameRetry();
      return status;
    }
    if (status.loggedIn) ensureEngineWindow(userSpaceUrl(status));
    lastSignature = sig;
    sendToUi(PushChannels.authStatusChanged, stripUndefined(status));
    return status;
  } catch {
    // 引擎窗口未就绪等瞬时错误忽略，下轮重试
    return null;
  }
}

/**
 * 启动登录态自动监听：扫码登录 / 退出后无需手动刷新，
 * 状态变化时推送 auth:status-changed 到主 UI。
 */
export function watchAuthStatus(intervalMs = 5000) {
  if (authTimer) return;  // 建立初始基准（不推送，UI 已通过 auth:get-status 初始化）
  getAuthStatus()
    .then((s) => (lastSignature = statusSignature(s)))
    .catch(() => (lastSignature = '0|'));
  authTimer = setInterval(() => {
    checkAuthStatusOnce();
  }, intervalMs);
  // v5.6：内嵌登录页扫码成功、p_skey 落入 session 的瞬间立即检查（不再等 5s 轮询）
  try {
    const sess = session.fromPartition('persist:qzone');
    cookieListener = (_event, cookie, _cause, removed) => {
      if (cookie?.name !== 'p_skey' || removed || !cookie?.value) return;
      checkAuthStatusOnce();
    };
    sess.cookies.on('changed', cookieListener);
  } catch (e) {
    cookieListener = null;
    logger.warn(`[auth] 监听登录 Cookie 变化失败：${e?.message || e}`);
  }
}

/** 停止监听并复位基准（应用退出/单测复位用） */
export function stopWatchAuthStatus() {
  if (authTimer) {
    clearInterval(authTimer);
    authTimer = null;
  }
  stopNicknameRetry();
  if (cookieListener) {
    try {
      session.fromPartition('persist:qzone').cookies.removeListener('changed', cookieListener);
    } catch {
      /* ignore */
    }
    cookieListener = null;
  }
  lastSignature = '';
}

/** 仅允许主 UI 窗口调用登录视图相关 IPC */
function isMainWindowSender(event) {
  const main = windows.main;
  return !!(main && !main.isDestroyed?.() && event?.sender === main.webContents);
}

export function registerAuthIpc() {
  ipcMain.handle(Channels.auth.getStatus, () => getAuthStatus());

  // v5.6：应用内嵌登录视图（payload = 渲染层登录弹窗内容容器的矩形）
  ipcMain.handle(Channels.auth.showLogin, (event, bounds) => {
    if (!isMainWindowSender(event)) return { ok: false, error: 'FORBIDDEN' };
    return loginViewManager.show(bounds);
  });

  ipcMain.handle(Channels.auth.setLoginBounds, (event, bounds) => {
    if (!isMainWindowSender(event)) return { ok: false };
    return loginViewManager.setBounds(bounds);
  });

  ipcMain.handle(Channels.auth.hideLogin, (event) => {
    if (!isMainWindowSender(event)) return { ok: false };
    return loginViewManager.hide();
  });

  // v5.5 M0：打开 QQ 空间页面（用户菜单「打开 QQ 空间页面」）——引擎窗置前即返回；
  // 备份中窗口隐藏，用户借此查看页面。
  ipcMain.handle(Channels.auth.openEngine, async () => {
    showEngineWindow();
    logger.info('[auth] 用户请求打开 QQ 空间页面（引擎窗置前）');
    return null;
  });

  ipcMain.handle(Channels.auth.getOverview, async () => {
    const detail = await resolveLoginDetail().catch(() => null);
    return detail || { loggedIn: false };
  });

  ipcMain.handle(Channels.auth.logout, async () => {
    // §B⑤：备份进行中先拒绝退出——关引擎窗会打断采集
    const st = taskMachine.getSnapshot().state;
    if (['preparing', 'running', 'pausing', 'paused', 'resuming', 'stalled'].includes(st)) {
      logger.warn(`[auth] 退出登录被拒：任务状态 ${st}`);
      return { error: '当前有备份任务进行中，请先取消备份再退出登录' };
    }
    stopNicknameRetry();
    loginViewManager.hide();
    // cookie 清理不依赖引擎窗存在（session 持久化于 partition，窗已关也能清干净）
    const sess =
      windows.engine && !windows.engine.isDestroyed()
        ? windows.engine.webContents.session
        : session.fromPartition('persist:qzone');
    try {
      await sess.clearStorageData();
      await sess.clearCache();
      // 清除全部会话 cookie（登录凭证 p_skey/skey 等散落在 .qq.com 各子域，须全量清除）
      const cookies = await sess.cookies.get({});
      for (const c of cookies) {
        await sess.cookies.remove(c.url, c.name).catch(() => {});
      }
    } catch (e) {
      logger.warn(`[auth] 清除 cookie 失败：${e?.message || e}`);
    }
    // §B⑤：关闭引擎窗（closed 事件统一广播 engine:status-changed{closed} 并归位 ready）
    if (windows.engine && !windows.engine.isDestroyed()) {
      windows.engine.close();
    }
    // 同步自动监听基准，避免下轮检测 p_skey 残留而重新推回登录态
    lastSignature = '0|';
    sendToUi(PushChannels.authStatusChanged, { loggedIn: false });
    return null;
  });
}
