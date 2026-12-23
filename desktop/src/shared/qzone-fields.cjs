/**
 * QQ 空间用户 / 好友字段统一归一化（单一来源）
 *
 * 运行环境：
 *  - 主进程 ESM：import QZoneFields from '../../shared/qzone-fields.cjs'
 *  - 引擎注入脚本（isolated world）：window.QZoneFields（engine-bridge 以经典脚本注入）
 *
 * 统一字段口径（2026-12 实测）：
 *  - friend_show_qqfriends.cgi：{ uin, name(昵称), remark(备注), img(头像) }，无 searchField
 *  - mfriend_list：{ uin, nick(昵称), remark(备注), searchField(拼音/缩写) }，无头像
 *  - cgi_userinfo_get_all：{ data: { uin, nickname, avatar } }，avatar 可能为空串
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) {
    module.exports = api;
  }
  if (root) {
    /** @type {any} */
    const globalRoot = root;
    globalRoot.QZoneFields = api;
  }
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function text(value) {
    return value === undefined || value === null ? '' : String(value);
  }

  /** 提取纯数字 QQ 号（兼容 o12345 / 数字 / 字符串） */
  function cleanUin(value) {
    const match = /\d+/.exec(text(value));
    return match ? match[0] : '';
  }

  /** 默认 QQ 头像地址（qlogo 公开接口） */
  function fallbackAvatar(uin, size) {
    const clean = cleanUin(uin);
    if (!clean) return '';
    const s = Number(size) > 0 ? Number(size) : 100;
    return `https://q1.qlogo.cn/g?b=qq&nk=${clean}&s=${s}`;
  }

  /**
   * QQ 空间头像在线地址（qlogo{1-4}.store.qq.com，按 uin%4 分 host）。
   * 与引擎 API.Common.getUserLogoUrl / 查看器 buildQzoneAvatarUrl 同一规则；
   * host 可由配置显式覆盖（QZone_Config.Common.AvatarHost）。
   */
  function qzoneAvatarUrl(uin, options) {
    const raw = text(uin);
    if (!raw) return '';
    const opts = options && typeof options === 'object' ? options : {};
    const size = Number(opts.size) > 0 ? Number(opts.size) : 100;
    const configuredHost = Number(opts.host);
    const numeric = /^\d+$/.test(raw);
    const n = Number(raw);
    const host = configuredHost > 0
      ? configuredHost
      : (numeric && Number.isFinite(n) && n > 0 ? (n % 4 || 1) : 1);
    return `https://qlogo${host}.store.qq.com/qzone/${raw}/${raw}/${size}`;
  }

  /** 头像下载候选地址（按主进程缓存/引擎兜底顺序） */
  function avatarUrlCandidates(uin, options) {
    const raw = text(uin);
    if (!cleanUin(raw) && !raw) return [];
    const size = Number(options && options.size) > 0 ? Number(options.size) : 100;
    const urls = [fallbackAvatar(raw, size), qzoneAvatarUrl(raw, { size })];
    return Array.from(new Set(urls.filter(Boolean)));
  }

  /**
   * 统一人物昵称：nickname / nick / name 三别名，规范字段 nickname 优先。
   * 好友、用户资料、评论/回复/点赞/访客/留言/分享/收藏作者全部走这一优先级。
   */
  function personName(raw, fallback) {
    if (!raw || typeof raw !== 'object') {
      return fallback === undefined ? '' : text(fallback);
    }
    return text(raw.nickname || raw.nick || raw.name) || (fallback === undefined ? '' : text(fallback));
  }

  /** 好友昵称 */
  function friendNickname(raw) {
    return personName(raw);
  }

  /** 好友备注：空值统一为空串 */
  function friendRemark(raw) {
    if (!raw || typeof raw !== 'object') return '';
    return text(raw.remark);
  }

  /** 好友搜索字段：仅 mfriend_list 返回，其他接口统一为空串 */
  function friendSearchField(raw) {
    if (!raw || typeof raw !== 'object') return '';
    return text(raw.searchField);
  }

  /** 原始头像地址：好友 img / avatar / portrait，评论 poster 内头像等 */
  function pickAvatarUrl(raw) {
    if (!raw || typeof raw !== 'object') return '';
    const poster = raw.poster && typeof raw.poster === 'object' ? raw.poster : null;
    return text(
      raw.img ||
        raw.avatar ||
        raw.portrait ||
        (poster && (poster.img || poster.avatar || poster.portrait)) ||
        ''
    );
  }

  /** 好友头像：真实地址优先，缺失回退 qlogo（默认 40px） */
  function friendAvatar(raw, size) {
    const avatar = pickAvatarUrl(raw);
    if (avatar) return avatar;
    return fallbackAvatar(raw && raw.uin, Number(size) > 0 ? Number(size) : 40);
  }

  /** 单条好友规范化（供选择器 / IPC / 后续 v2 档案统一消费） */
  function normalizeFriend(raw) {
    if (!raw || raw.uin === undefined || raw.uin === null || raw.uin === '') return null;
    return {
      uin: text(raw.uin),
      nickname: friendNickname(raw),
      remark: friendRemark(raw),
      searchField: friendSearchField(raw),
      avatar: friendAvatar(raw, 40),
    };
  }

  function normalizeFriendList(items) {
    const out = [];
    for (const raw of Array.isArray(items) ? items : []) {
      const item = normalizeFriend(raw);
      if (item) out.push(item);
    }
    return out;
  }

  /**
   * 合并两类好友接口的规范化结果：保留主列表顺序，补齐缺失字段
   * （主列表 friend_show_qqfriends 提供真实头像，排序列表 mfriend_list 提供 searchField）
   */
  function mergeFriendItems(primary, extra) {
    const main = Array.isArray(primary) ? primary : [];
    const other = Array.isArray(extra) ? extra : [];
    if (!other.length) return main.slice();
    const otherByUin = new Map(other.map((f) => [f.uin, f]));
    const seen = new Set();
    const merged = main.map((f) => {
      seen.add(f.uin);
      const mate = otherByUin.get(f.uin);
      if (!mate) return f;
      return {
        uin: f.uin,
        nickname: f.nickname || mate.nickname,
        remark: f.remark || mate.remark,
        searchField: f.searchField || mate.searchField,
        avatar: f.avatar || mate.avatar,
      };
    });
    for (const f of other) {
      if (!seen.has(f.uin)) merged.push(f);
    }
    return merged;
  }

  /**
   * 好友展示名：备注优先 → 昵称 → fallback。
   * combined=true 时两者不同则输出「备注（昵称）」（选择器卡片语义）。
   */
  function friendDisplayName(raw, options) {
    const opts = options && typeof options === 'object' ? options : {};
    const fallback = opts.fallback === undefined ? '' : text(opts.fallback);
    if (!raw || typeof raw !== 'object') return fallback;
    const remark = friendRemark(raw);
    const nick = friendNickname(raw);
    if (opts.combined && remark && nick && remark !== nick) return `${remark}（${nick}）`;
    return remark || nick || fallback;
  }

  /** 统一人物 UIN：直接字段优先，其次 poster 嵌套字段 */
  function personUin(raw) {
    if (!raw || typeof raw !== 'object') return '';
    const poster = raw.poster && typeof raw.poster === 'object' ? raw.poster : null;
    const candidates = [
      raw.uin,
      raw.uin64,
      raw.fuin,
      raw.id,
      poster && poster.uin,
      poster && poster.id,
      poster && poster.fuin,
    ];
    for (const candidate of candidates) {
      if (candidate !== undefined && candidate !== null && candidate !== '') {
        return text(candidate);
      }
    }
    return '';
  }

  /**
   * 评论/回复作者（统一解包 poster 与扁平字段）：
   * 返回 { uin, name }；name 按 personName 的 nickname/nick/name 优先级，poster 优先。
   */
  function commentAuthor(comment) {
    if (!comment || typeof comment !== 'object') return { uin: '', name: '' };
    const poster = comment.poster && typeof comment.poster === 'object' ? comment.poster : null;
    const name = (poster && personName(poster)) || personName(comment);
    const posterUin = poster ? personUin(poster) : '';
    return { uin: posterUin || personUin(comment), name };
  }

  /** 从 userInfo 响应体提取资料对象（兼容 {data:{...}} / {userinfo:{...}} / 扁平对象） */
  function unwrapUserInfo(payload) {
    if (!payload || typeof payload !== 'object') return {};
    let body = payload;
    if (body.data && typeof body.data === 'object') body = body.data;
    if (body.userinfo && typeof body.userinfo === 'object') return body.userinfo;
    if (body.UserInfo && typeof body.UserInfo === 'object') return body.UserInfo;
    return body;
  }

  /** 用户资料昵称：nickname / nick / name 统一 */
  function userNickname(raw) {
    return personName(raw);
  }

  /**
   * 单条用户资料规范化（登录者资料 / 目标空间校验 / 后续 v2 档案）
   * @param {any} payload userInfo 响应体或资料对象
   * @param {{ uin?: string|number, avatarSize?: number }} [options]
   */
  function normalizeUserProfile(payload, options) {
    const opts = options && typeof options === 'object' ? options : {};
    const info = unwrapUserInfo(payload);
    const uin = cleanUin(info.uin) || cleanUin(opts.uin);
    const avatarSize = Number(opts.avatarSize) > 0 ? Number(opts.avatarSize) : 100;
    return {
      uin,
      nickname: userNickname(info),
      avatar: pickAvatarUrl(info) || fallbackAvatar(uin, avatarSize),
    };
  }

  return {
    cleanUin,
    fallbackAvatar,
    qzoneAvatarUrl,
    avatarUrlCandidates,
    personName,
    personUin,
    friendNickname,
    friendRemark,
    friendSearchField,
    friendDisplayName,
    pickAvatarUrl,
    friendAvatar,
    normalizeFriend,
    normalizeFriendList,
    mergeFriendItems,
    commentAuthor,
    unwrapUserInfo,
    userNickname,
    normalizeUserProfile,
  };
});
