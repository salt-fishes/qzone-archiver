/**
 * QQ 空间端点注册表单一来源
 *
 * 与旧 desktop/src/engine/api/rest-urls.js 对照：
 *  - 保留原有 34 个地址（其中 main_page_cgi 标记 deprecated，不再用于权限探测）；
 *  - 新增 GetVoice（语音）、cgi_get_feeds_count（心跳）、feeds3_html_more（可选降级源）。
 *
 * 地址均来自实机页面网络请求与历史清单；未盲打未确认接口。
 */

import type { EndpointDefinition } from './types.ts';

const P = 'https://user.qzone.qq.com/proxy/domain/';

export const QZONE_URLS = {
  /** 空间概览（历史权限探测，已废弃；权限探测改用 USER_INFO_URL） */
  USER_OVERVIEW_URL: `${P}r.qzone.qq.com/cgi-bin/main_page_cgi`,
  /** 个人信息（也可用于权限探测：-4009 = 无权访问） */
  USER_INFO_URL: `${P}base.qzone.qq.com/cgi-bin/user/cgi_userinfo_get_all`,
  /** 说说列表 */
  MESSAGES_LIST_URL: `${P}taotao.qq.com/cgi-bin/emotion_cgi_msglist_v6`,
  /** 说说详情 */
  MESSAGES_DETAIL_URL: `${P}taotao.qq.com/cgi-bin/emotion_cgi_msgdetail_v6`,
  /** 说说配图 */
  MESSAGES_IMAGES_URL: `${P}taotao.qq.com/cgi-bin/emotion_cgi_get_pics_v6`,
  /** 说说、视频评论 */
  MESSAGES_VIDEOS_COMMONTS_URL: `${P}taotao.qzone.qq.com/cgi-bin/emotion_cgi_getcmtreply_v6`,
  /** 语音详情（参数取自语音 voice.url 查询串） */
  MESSAGES_VOICE_INFO_URL: `${P}snsapp.qzone.qq.com/cgi-bin/sound/GetVoice`,
  /** 日志列表 */
  BLOGS_LIST_URL: `${P}b.qzone.qq.com/cgi-bin/blognew/get_abs`,
  /** 日志阅读数 */
  BLOGS_READ_COUNT_URL: `${P}b.qzone.qq.com/cgi-bin/blognew/get_count`,
  /** 日志评论 */
  BLOGS_COMMENTS_URL: `${P}b.qzone.qq.com/cgi-bin/blognew/get_comment_list`,
  /** 日志详情（HTML，gb2312） */
  BLOGS_INFO_URL: `${P}b.qzone.qq.com/cgi-bin/blognew/blog_output_data`,
  /** 私密日志列表 */
  DIARY_LIST_URL: `${P}b.qzone.qq.com/cgi-bin/privateblog/privateblog_get_titlelist`,
  /** 私密日志详情（HTML，gb2312） */
  DIARY_INFO_URL: `${P}b.qzone.qq.com/cgi-bin/privateblog/privateblog_output_data`,
  /** 相册路由 */
  PHOTOS_ROUTE_URL: `${P}route.store.qq.com/GetRoute`,
  /** 相册列表 */
  ALBUM_LIST_URL: `${P}photo.qzone.qq.com/fcgi-bin/fcg_list_album_v3`,
  /** 相册/相片评论 */
  ALBUM_PHOTOS_COMMENTS_URL: `${P}app.photo.qzone.qq.com/cgi-bin/app/cgi_pcomment_xml_v2`,
  /** 相片列表 */
  IMAGES_LIST_URL: `${P}photo.qzone.qq.com/fcgi-bin/cgi_list_photo`,
  /** 相片详情 */
  IMAGES_INFO_URL: `${P}photo.qzone.qq.com/fcgi-bin/cgi_floatview_photo_list_v2`,
  /** 好友列表 */
  FRIENDS_LIST_URL: `${P}r.qzone.qq.com/cgi-bin/tfriend/friend_show_qqfriends.cgi`,
  /** 好友列表（排序） */
  FRIENDS_SORT_LIST_URL: 'https://mobile.qzone.qq.com/friend/mfriend_list',
  /** 好友互动信息 */
  FRIENDSHIP_INFO_URL: `${P}r.qzone.qq.com/cgi-bin/friendship/cgi_friendship`,
  /** 留言列表 */
  BOARD_LIST_URL: `${P}m.qzone.qq.com/cgi-bin/new/get_msgb`,
  /** 视频列表 */
  VIDEO_LIST_URL: `${P}taotao.qq.com/cgi-bin/video_get_data`,
  /** 我的收藏 */
  FAVORITE_LIST_URL: `${P}fav.qzone.qq.com/cgi-bin/get_fav_list`,
  /** 分享列表（HTML） */
  SHARE_LIST_URL:
    'https://user.qzone.qq.com/p/h5/pc/api/sns.qzone.qq.com/cgi-bin/qzshare/cgi_qzsharegetmylistbytype',
  /** 分享评论 */
  SHARE_COMMENTS_URL: 'https://sns.qzone.qq.com/cgi-bin/qzshare/cgi_qzshareget_comment',
  /** 点赞数目 */
  LIKE_COUNT_URL: `${P}r.qzone.qq.com/cgi-bin/user/qz_opcnt2`,
  /** 点赞列表 */
  LIKE_LIST_URL: `${P}users.qzone.qq.com/cgi-bin/likes/get_like_list_app`,
  /** 说说、日志浏览记录 */
  VISITOR_SINGLE_LIST_URL: `${P}g.qzone.qq.com/cgi-bin/friendshow/cgi_get_visitor_single`,
  /** 相册浏览记录 */
  VISITOR_SIMPLE_LIST_URL: `${P}g.qzone.qq.com/cgi-bin/friendshow/cgi_get_visitor_simple`,
  /** 空间访问记录（page 从 1 开始才有数据） */
  VISITOR_MORE_LIST_URL: `${P}g.qzone.qq.com/cgi-bin/friendshow/cgi_get_visitor_more`,
  /** 特别关心列表 */
  SPECIAL_CARE_LIST_URL: `${P}r.qzone.qq.com/cgi-bin/tfriend/specialcare_get.cgi`,
  /** 好友/用户名片 */
  USER_CARD_URL: 'https://h5.qzone.qq.com/proxy/domain/r.qzone.qq.com/cgi-bin/user/cgi_personal_card',
  /** 坐标地址信息（外部地图 API） */
  MAP_LBS_INFO: 'https://apis.map.qq.com/ws/geocoder/v1',
  /** 坐标转换（外部地图 API） */
  TO_TX_LBS: 'https://apis.map.qq.com/ws/coord/v1/translate',
  /** 个人统计心跳（JS 字面量） */
  FEEDS_COUNT_URL: `${P}ic2.qzone.qq.com/cgi-bin/feeds/cgi_get_feeds_count.cgi`,
  /** 说说/好友动态流降级源（JS 字面量，约 90KB） */
  FEEDS3_HTML_MORE_URL: `${P}ic2.qzone.qq.com/cgi-bin/feeds/feeds3_html_more`,
} as const;

export const ENDPOINTS = {
  userOverview: {
    id: 'userOverview',
    url: QZONE_URLS.USER_OVERVIEW_URL,
    description: '空间概览（历史权限探测）',
    group: 'profile',
    responseKind: 'json',
    auth: 'signed',
    deprecated: true,
    notes: '已废弃：权限探测改用 userInfo，避免 main_page_cgi 批量 -4009 与额外节流',
  },
  userInfo: {
    id: 'userInfo',
    url: QZONE_URLS.USER_INFO_URL,
    description: '个人信息 / 空间访问权限探测',
    group: 'profile',
    responseKind: 'jsonp',
    auth: 'signed',
    notes: '无权访问返回 code=-4009，属于 forbidden 永久错误，不重试',
  },
  messagesList: {
    id: 'messagesList',
    url: QZONE_URLS.MESSAGES_LIST_URL,
    description: '说说列表',
    group: 'messages',
    responseKind: 'jsonp',
    auth: 'signed',
  },
  messagesDetail: {
    id: 'messagesDetail',
    url: QZONE_URLS.MESSAGES_DETAIL_URL,
    description: '说说详情 / 长文全文',
    group: 'messages',
    responseKind: 'jsonp',
    auth: 'signed',
  },
  messagesImages: {
    id: 'messagesImages',
    url: QZONE_URLS.MESSAGES_IMAGES_URL,
    description: '说说配图信息',
    group: 'messages',
    responseKind: 'json',
    auth: 'signed',
  },
  messagesComments: {
    id: 'messagesComments',
    url: QZONE_URLS.MESSAGES_VIDEOS_COMMONTS_URL,
    description: '说说 / 视频评论列表',
    group: 'messages',
    responseKind: 'jsonp',
    auth: 'signed',
    notes: '已删除内容可能返回 code=-8，属于 deleted 永久错误，不重试',
  },
  messagesVoice: {
    id: 'messagesVoice',
    url: QZONE_URLS.MESSAGES_VOICE_INFO_URL,
    description: '语音说说真实地址',
    group: 'messages',
    responseKind: 'json',
    auth: 'signed',
    notes: '参数取自 voice.url 的查询串',
  },
  blogsList: {
    id: 'blogsList',
    url: QZONE_URLS.BLOGS_LIST_URL,
    description: '日志列表',
    group: 'blogs',
    responseKind: 'json',
    auth: 'signed',
  },
  blogsReadCount: {
    id: 'blogsReadCount',
    url: QZONE_URLS.BLOGS_READ_COUNT_URL,
    description: '日志阅读数',
    group: 'blogs',
    responseKind: 'json',
    auth: 'signed',
  },
  blogsComments: {
    id: 'blogsComments',
    url: QZONE_URLS.BLOGS_COMMENTS_URL,
    description: '日志评论列表',
    group: 'blogs',
    responseKind: 'jsonp',
    auth: 'signed',
  },
  blogsInfo: {
    id: 'blogsInfo',
    url: QZONE_URLS.BLOGS_INFO_URL,
    description: '日志详情（HTML）',
    group: 'blogs',
    responseKind: 'html',
    auth: 'signed',
    charset: 'gb18030',
    notes: '接口按 gb2312 返回，Node 侧按字节解码为 gb18030',
  },
  diariesList: {
    id: 'diariesList',
    url: QZONE_URLS.DIARY_LIST_URL,
    description: '私密日志列表',
    group: 'diaries',
    responseKind: 'json',
    auth: 'signed',
  },
  diariesInfo: {
    id: 'diariesInfo',
    url: QZONE_URLS.DIARY_INFO_URL,
    description: '私密日志详情（HTML）',
    group: 'diaries',
    responseKind: 'html',
    auth: 'signed',
    charset: 'gb18030',
  },
  photosRoute: {
    id: 'photosRoute',
    url: QZONE_URLS.PHOTOS_ROUTE_URL,
    description: '相册存储路由',
    group: 'photos',
    responseKind: 'jsonp',
    auth: 'signed',
  },
  albumsList: {
    id: 'albumsList',
    url: QZONE_URLS.ALBUM_LIST_URL,
    description: '相册列表',
    group: 'photos',
    responseKind: 'jsonp',
    auth: 'signed',
  },
  albumPhotosComments: {
    id: 'albumPhotosComments',
    url: QZONE_URLS.ALBUM_PHOTOS_COMMENTS_URL,
    description: '相册 / 相片评论列表',
    group: 'photos',
    responseKind: 'json',
    auth: 'signed',
  },
  photosList: {
    id: 'photosList',
    url: QZONE_URLS.IMAGES_LIST_URL,
    description: '相册内相片列表',
    group: 'photos',
    responseKind: 'jsonp',
    auth: 'signed',
  },
  photoInfo: {
    id: 'photoInfo',
    url: QZONE_URLS.IMAGES_INFO_URL,
    description: '相片详情',
    group: 'photos',
    responseKind: 'json',
    auth: 'signed',
  },
  friendsList: {
    id: 'friendsList',
    url: QZONE_URLS.FRIENDS_LIST_URL,
    description: 'QQ 好友列表',
    group: 'friends',
    responseKind: 'json',
    auth: 'signed',
  },
  friendsSortList: {
    id: 'friendsSortList',
    url: QZONE_URLS.FRIENDS_SORT_LIST_URL,
    description: '好友列表（排序）',
    group: 'friends',
    responseKind: 'jsonp',
    auth: 'signed',
  },
  friendshipInfo: {
    id: 'friendshipInfo',
    url: QZONE_URLS.FRIENDSHIP_INFO_URL,
    description: '好友互动信息',
    group: 'friends',
    responseKind: 'json',
    auth: 'signed',
  },
  boardsList: {
    id: 'boardsList',
    url: QZONE_URLS.BOARD_LIST_URL,
    description: '留言板列表',
    group: 'boards',
    responseKind: 'jsonp',
    auth: 'signed',
  },
  videosList: {
    id: 'videosList',
    url: QZONE_URLS.VIDEO_LIST_URL,
    description: '视频列表',
    group: 'videos',
    responseKind: 'jsonp',
    auth: 'signed',
  },
  favoritesList: {
    id: 'favoritesList',
    url: QZONE_URLS.FAVORITE_LIST_URL,
    description: '我的收藏',
    group: 'favorites',
    responseKind: 'json',
    auth: 'signed',
  },
  sharesList: {
    id: 'sharesList',
    url: QZONE_URLS.SHARE_LIST_URL,
    description: '分享列表（HTML 页面）',
    group: 'shares',
    responseKind: 'html',
    auth: 'cookie',
    notes: '返回完整 HTML 页面，需要隔离 HTML 解析；旧接口仅需 Cookie',
  },
  sharesComments: {
    id: 'sharesComments',
    url: QZONE_URLS.SHARE_COMMENTS_URL,
    description: '分享评论列表',
    group: 'shares',
    responseKind: 'jsonp',
    auth: 'signed',
  },
  likeCount: {
    id: 'likeCount',
    url: QZONE_URLS.LIKE_COUNT_URL,
    description: '点赞数目（unikey）',
    group: 'likes',
    responseKind: 'jsonp',
    auth: 'signed',
  },
  likeList: {
    id: 'likeList',
    url: QZONE_URLS.LIKE_LIST_URL,
    description: '点赞列表',
    group: 'likes',
    responseKind: 'json',
    auth: 'signed',
  },
  visitorSingleList: {
    id: 'visitorSingleList',
    url: QZONE_URLS.VISITOR_SINGLE_LIST_URL,
    description: '说说 / 日志 / 视频浏览记录',
    group: 'visitors',
    responseKind: 'jsonp',
    auth: 'signed',
  },
  visitorSimpleList: {
    id: 'visitorSimpleList',
    url: QZONE_URLS.VISITOR_SIMPLE_LIST_URL,
    description: '相册浏览记录',
    group: 'visitors',
    responseKind: 'jsonp',
    auth: 'signed',
  },
  visitorMoreList: {
    id: 'visitorMoreList',
    url: QZONE_URLS.VISITOR_MORE_LIST_URL,
    description: '空间访客记录',
    group: 'visitors',
    responseKind: 'jsonp',
    auth: 'signed',
    notes: '实测 page=1 起才有数据，page=0 为空',
  },
  specialCareList: {
    id: 'specialCareList',
    url: QZONE_URLS.SPECIAL_CARE_LIST_URL,
    description: '特别关心列表',
    group: 'friends',
    responseKind: 'json',
    auth: 'signed',
  },
  userCard: {
    id: 'userCard',
    url: QZONE_URLS.USER_CARD_URL,
    description: '好友 / 用户名片',
    group: 'friends',
    responseKind: 'json',
    auth: 'signed',
  },
  mapLbsInfo: {
    id: 'mapLbsInfo',
    url: QZONE_URLS.MAP_LBS_INFO,
    description: '坐标地址信息（外部地图 API）',
    group: 'utility',
    responseKind: 'json',
    auth: 'none',
  },
  toTxLbs: {
    id: 'toTxLbs',
    url: QZONE_URLS.TO_TX_LBS,
    description: '坐标转换（外部地图 API）',
    group: 'utility',
    responseKind: 'json',
    auth: 'none',
  },
  feedsCount: {
    id: 'feedsCount',
    url: QZONE_URLS.FEEDS_COUNT_URL,
    description: '个人统计 / 会话心跳',
    group: 'feeds',
    responseKind: 'literal',
    auth: 'signed',
    notes: '返回 callback({ code:\'0\', ... }) JS 对象字面量，不是严格 JSON',
  },
  feeds3HtmlMore: {
    id: 'feeds3HtmlMore',
    url: QZONE_URLS.FEEDS3_HTML_MORE_URL,
    description: '动态流（说说降级源）',
    group: 'feeds',
    responseKind: 'literal',
    auth: 'signed',
    notes: '返回约 90KB JS 对象字面量（含单引号、无引号 key、undefined、\\xNN 转义）',
  },
} as const satisfies Record<string, EndpointDefinition>;

export type EndpointId = keyof typeof ENDPOINTS;

export function isEndpointId(id: string): id is EndpointId {
  return Object.prototype.hasOwnProperty.call(ENDPOINTS, id);
}

export function getEndpoint(id: string): EndpointDefinition {
  if (!isEndpointId(id)) {
    throw new Error(`未知端点：${id}`);
  }
  return ENDPOINTS[id] as EndpointDefinition;
}

export function listEndpoints(): EndpointDefinition[] {
  return Object.values(ENDPOINTS) as EndpointDefinition[];
}

/** URL 归一化：仅保留 origin + 去尾斜杠 path（忽略 query/hash/大小写差异） */
export function normalizeEndpointUrl(raw: string): string {
  try {
    const parsed = new URL(String(raw ?? '').trim());
    const pathname = parsed.pathname.replace(/\/+$/, '') || '/';
    return `${parsed.protocol.toLowerCase()}//${parsed.host.toLowerCase()}${pathname}`;
  } catch {
    return '';
  }
}

const ENDPOINT_BY_URL: ReadonlyMap<string, EndpointDefinition> = new Map(
  listEndpoints().map((endpoint) => [normalizeEndpointUrl(endpoint.url), endpoint]),
);

/** 按完整 URL 反查注册端点（旧网络层 / API.Utils.get 透明切换用） */
export function resolveEndpointByUrl(url: string): EndpointDefinition | null {
  const key = normalizeEndpointUrl(url);
  if (!key) return null;
  return ENDPOINT_BY_URL.get(key) ?? null;
}
