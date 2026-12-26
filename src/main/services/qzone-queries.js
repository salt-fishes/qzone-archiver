/**
 * 主进程只读查询（Node 内核优先）
 *
 * 覆盖 getAuthStatus / getOverview / backup list-friends / validate-target：
 *  - 直接从 Electron session 读取 persist:qzone Cookie，经 qzone-api-host → utilityProcess 内核执行；
 *  - 不依赖隐藏引擎窗注入完成，登录后即可查询昵称/好友/目标空间；
 *  - 返回结构与既有提示文案保持一致，调用方在异常时可回退旧引擎路径。
 */

import { session } from 'electron';
import { qzoneApiHost, readQzoneCookieHeader } from './qzone-api-host.js';
import QZoneFields from '../../shared/qzone-fields.cjs';

const OWNER_COOKIE_NAMES = new Set(['uin', 'p_uin', 'ptui_loginuin']);

function cleanUin(value) {
  return QZoneFields.cleanUin(value);
}

/** 从 Cookie 请求头提取登录者 uin（兼容 uin=o12345 / p_uin=o12345） */
export function readOwnerUinFromCookieHeader(cookieHeader) {
  for (const part of String(cookieHeader ?? '').split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const name = part.slice(0, eq).trim();
    if (!OWNER_COOKIE_NAMES.has(name)) continue;
    let value = part.slice(eq + 1).trim();
    if (
      value.length >= 2 &&
      ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'")))
    ) {
      value = value.slice(1, -1);
    }
    const parsed = /^o?(\d+)$/i.exec(value);
    if (parsed) return parsed[1];
  }
  return '';
}

/** @param {{ cookieHeader?: string, readCookieHeader?: () => Promise<string> | string }} [deps] */
async function resolveCookieHeader(deps = {}) {
  if (typeof deps.readCookieHeader === 'function') {
    return String((await deps.readCookieHeader()) || '');
  }
  if (deps.cookieHeader !== undefined) {
    return String(deps.cookieHeader || '');
  }
  return readQzoneCookieHeader(session.fromPartition('persist:qzone'));
}

/**
 * 查询登录者公开资料（个人昵称/头像）。
 * 返回与引擎 getLoginStatus 兼容：{ loggedIn, qqNumber, nickname?, avatar?, error? }
 * @param {{ host?: any, cookieHeader?: string, readCookieHeader?: () => Promise<string> | string }} [deps]
 * @returns {Promise<{ loggedIn: boolean, qqNumber?: string, nickname?: string, avatar?: string, error?: string }>}
 */
export async function queryLoginStatus(deps = {}) {
  const host = deps.host || qzoneApiHost;
  const cookieHeader = await resolveCookieHeader(deps);
  const ownerUin = readOwnerUinFromCookieHeader(cookieHeader);
  if (!ownerUin) return { loggedIn: false };

  let result;
  try {
    result = await host.call(
      'userInfo',
      { uin: ownerUin, vuin: ownerUin, fupdate: 1, rd: Math.random() },
      { timeoutMs: 15000, retries: 1, retryBaseMs: 500, retryMaxMs: 1500 },
    );
  } catch (error) {
    return {
      loggedIn: true,
      qqNumber: ownerUin,
      error: (error && error.message) || String(error),
    };
  }
  if (!result || !result.ok) {
    const message = result && result.error && result.error.message;
    return {
      loggedIn: true,
      qqNumber: ownerUin,
      ...(message ? { error: message } : {}),
    };
  }
  const data = result.data && typeof result.data === 'object' ? result.data : null;
  const profile = QZoneFields.normalizeUserProfile(data, { uin: ownerUin, avatarSize: 100 });
  return {
    loggedIn: true,
    qqNumber: ownerUin,
    ...(profile.nickname ? { nickname: profile.nickname } : {}),
    // userInfo 的 avatar 可能为空串（未设空间头像），回退 QQ 头像避免 UI 空白
    avatar: profile.avatar || QZoneFields.fallbackAvatar(ownerUin, 100),
  };
}

/** 统一走共享字段归一化（头像 img/avatar、昵称 nick/name/nickname、备注 remark、searchField） */
export function mapFriendItems(items) {
  return QZoneFields.normalizeFriendList(items);
}

function extractFriendItems(data) {
  return mapFriendItems((data && data.data && (data.data.items || data.data.list)) || []);
}

function describeCallError(error, fallback) {
  if (!error) return fallback || '未知原因';
  const code = Number.isFinite(Number(error.code)) ? Number(error.code) : undefined;
  const message = String(error.message || '').trim();
  if (code !== undefined) {
    return `接口返回 code ${code}${message ? `（${message}）` : ''}`;
  }
  return message || fallback || '未知原因';
}

/**
 * 获取登录者好友列表
 * 同时查 friendsList（提供真实头像 img）与 friendsSortList（提供 searchField 拼音/缩写），
 * 按 uin 合并；任一侧失败不阻塞另一侧，两者都不可用时保持旧错误文案。
 * 返回：{ ok:true, friends } | { ok:false, error }
 * @param {{ host?: any, cookieHeader?: string, readCookieHeader?: () => Promise<string> | string }} [deps]
 */
export async function queryFriendsList(deps = {}) {
  const host = deps.host || qzoneApiHost;
  const cookieHeader = await resolveCookieHeader(deps);
  const ownerUin = readOwnerUinFromCookieHeader(cookieHeader);
  if (!ownerUin) return { ok: false, error: '尚未登录 QQ 空间，请先扫码登录' };

  const attempts = [
    {
      endpointId: 'friendsList',
      params: { uin: ownerUin, follow_flag: 0, groupface_flag: 0, fupdate: 1 },
    },
    {
      endpointId: 'friendsSortList',
      params: {
        res_uin: ownerUin,
        res_type: 'normal',
        format: 'jsonp',
        count_per_page: 10,
        page_index: 0,
        page_type: 0,
        mayknowuin: '',
        qqmailstat: '',
      },
    },
  ];

  const lists = [];
  let lastErr = null;
  for (const attempt of attempts) {
    try {
      const result = await host.call(attempt.endpointId, attempt.params, {
        timeoutMs: 20000,
        retries: 1,
        retryBaseMs: 500,
        retryMaxMs: 1500,
      });
      if (result && result.ok) {
        const friends = extractFriendItems(result.data);
        lists.push(friends);
        if (!friends.length) lastErr = lastErr || '接口返回列表为空';
        continue;
      }
      lists.push([]);
      lastErr = describeCallError(result && result.error, lastErr);
    } catch (error) {
      lists.push([]);
      lastErr = (error && error.message) || String(error);
    }
  }

  const merged = QZoneFields.mergeFriendItems(lists[0] || [], lists[1] || []);
  if (merged.length) return { ok: true, friends: merged };
  return { ok: false, error: `获取好友列表失败：${lastErr || '未知原因'}` };
}

/**
 * 校验目标空间可访问性（uin=目标, vuin=登录者）
 * 返回：{ ok, isOwner?, uin?, code?, nickname?, avatar?, notice?, error? }
 * @param {string} targetUin
 * @param {{ host?: any, cookieHeader?: string, readCookieHeader?: () => Promise<string> | string }} [deps]
 */
export async function queryValidateTarget(targetUin, deps = {}) {
  const host = deps.host || qzoneApiHost;
  const clean = cleanUin(targetUin);
  if (!clean) return { ok: false, error: 'QQ 号不能为空' };

  const cookieHeader = await resolveCookieHeader(deps);
  const ownerUin = readOwnerUinFromCookieHeader(cookieHeader);
  if (!ownerUin) return { ok: false, error: '尚未登录 QQ 空间，请先扫码登录' };
  if (ownerUin === clean) return { ok: true, isOwner: true, uin: clean };

  let result;
  try {
    result = await host.call(
      'userInfo',
      { uin: clean, vuin: ownerUin, fupdate: 1, rd: Math.random() },
      { timeoutMs: 20000, retries: 1, retryBaseMs: 500, retryMaxMs: 2000 },
    );
  } catch (error) {
    return { ok: false, error: `探测失败：${(error && error.message) || error}` };
  }

  if (result && result.ok) {
    const data = result.data && typeof result.data === 'object' ? result.data : {};
    const profile = QZoneFields.normalizeUserProfile(data, { uin: clean, avatarSize: 100 });
    const nickname = profile.nickname;
    return {
      ok: true,
      isOwner: false,
      uin: clean,
      code: data.code,
      nickname,
      avatar: profile.avatar || QZoneFields.fallbackAvatar(clean, 100),
      ...(nickname ? {} : { notice: '空间可访问，但未读到对方公开资料（昵称将显示为 QQ 号）' }),
    };
  }

  const error = (result && result.error) || {};
  const code = error.code !== undefined && Number.isFinite(Number(error.code))
    ? Number(error.code)
    : undefined;
  if (code !== undefined && code < 0) {
    return {
      ok: false,
      code,
      error: code === -4009 ? '对方空间不公开，或你无权限访问' : `探测失败（code ${code}）`,
    };
  }
  return { ok: false, error: `探测失败：${error.message || '未知错误'}` };
}
