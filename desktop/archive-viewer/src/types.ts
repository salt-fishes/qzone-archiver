// 档案 v2 类型定义（与 docs/archive-v2.md 严格一致）
// 查看器只消费 v2 数据：所有时间为 Unix 秒，路径为档案根相对 POSIX 路径。

export interface MediaRef {
  /** 本地文件，相对档案根目录 */
  path?: string
  /** 远程回退地址（http/https/`//`/data:） */
  url?: string
}

export interface Person {
  /** 纯数字 QQ 号；未知为 "" */
  uin: string
  /** 展示名（nickname || nick || name）；未知为 "" */
  name: string
  avatar?: MediaRef
}

export interface Comment {
  /** 原评论 id；未知为 "" */
  id: string
  author: Person
  content: string
  /** Unix 秒；未知为 0 */
  createdAt: number
  images: MediaRef[]
  /** 二级及以下回复，递归同结构 */
  replies: Comment[]
}

export interface VideoRef {
  /** 视频 id；未知为 "" */
  id: string
  /** 标题；未知为 "" */
  title: string
  source?: MediaRef
  cover?: MediaRef
}

export interface AudioRef {
  /** 音频显示名；未知为 "" */
  title: string
  source?: MediaRef
  cover?: MediaRef
}

export interface PersonVisit {
  person: Person
  /** Unix 秒 */
  visitedAt: number
}

export interface Profile {
  uin: string
  nickname: string
  avatar?: MediaRef
  isOwner: boolean
  spaceName: string
  description: string
  signature: string
}

export interface Stats {
  messages: number
  blogs: number
  diaries: number
  photos: number
  videos: number
  boards: number
  favorites: number
  shares: number
  friends: number
  visitors: number
}

export interface ArchiveManifest {
  schema: 'qzone-archive'
  schemaVersion: 2
  generatedAt: number
  profile: Profile
  stats: Stats
}

export interface MessageLocation {
  name: string
  x?: number
  y?: number
}

export interface MessageRepost {
  id: string
  author: Person
  content: string
}

// ========== Messages ==========

export interface Message {
  id: string
  author: Person
  content: string
  /** 纯文本预览，最多 120 字 */
  summary: string
  createdAt: number
  source: string
  location?: MessageLocation
  images: MediaRef[]
  videos: VideoRef[]
  voices: MediaRef[]
  audios: MediaRef[]
  magics: MediaRef[]
  repost?: MessageRepost
  comments: Comment[]
  likes: Person[]
  commentCount: number
  likeCount: number
  recentVisitorCount: number
  recentVisitors: PersonVisit[]
  /** 仅 messages.deleted 文档中的条目携带 */
  deleted?: true
}

export interface MessageIndex {
  id: string
  createdAt: number
  summary: string
  imageCount: number
  videoCount: number
  /** 前 4 张图片 */
  thumbs: MediaRef[]
  commentCount: number
  likeCount: number
}

// ========== Blogs / Diaries（共用 Article 模型） ==========

export interface Article {
  id: string
  title: string
  category: string
  summary: string
  createdAt: number
  /** 明文 UTF-8 HTML；本地媒体路径为档案根相对路径 */
  contentHtml: string
  images: MediaRef[]
  comments: Comment[]
  likes: Person[]
  commentCount: number
  likeCount: number
}

export interface ArticleIndex {
  id: string
  title: string
  category: string
  summary: string
  createdAt: number
  hasContent: boolean
  hasImages: boolean
  commentCount: number
  likeCount: number
}

// ========== Photos（Albums 目录） ==========

export interface Photo {
  id: string
  name: string
  description: string
  createdAt: number
  takenAt: number
  isVideo: boolean
  /** 图片原图 或 视频源文件/地址 */
  source?: MediaRef
  /** 视频封面；图片可为空 */
  cover?: MediaRef
  comments: Comment[]
  likes: Person[]
  commentCount: number
  likeCount: number
}

export interface Album {
  id: string
  name: string
  description: string
  category: string
  createdAt: number
  updatedAt: number
  cover?: MediaRef
  noAccess: boolean
  photos: Photo[]
  comments: Comment[]
  likes: Person[]
  commentCount: number
  likeCount: number
}

export interface AlbumIndex {
  id: string
  name: string
  description: string
  category: string
  createdAt: number
  updatedAt: number
  cover?: MediaRef
  photoCount: number
  commentCount: number
  likeCount: number
  noAccess: boolean
}

// ========== Videos ==========

export interface Video {
  id: string
  title: string
  description: string
  summary: string
  createdAt: number
  /** 有本地视频文件 */
  isLocal: boolean
  source?: MediaRef
  cover?: MediaRef
  /** 外部播放页 */
  externalUrl: string
  comments: Comment[]
  likes: Person[]
  commentCount: number
  likeCount: number
}

export interface VideoIndex {
  id: string
  title: string
  summary: string
  createdAt: number
  isLocal: boolean
  source?: MediaRef
  cover?: MediaRef
  commentCount: number
  likeCount: number
}

// ========== Boards ==========

export interface Board {
  id: string
  author: Person
  /** 明文 HTML，本地图片路径为档案根相对路径 */
  contentHtml: string
  summary: string
  createdAt: number
  secret: boolean
  replies: Comment[]
  replyCount: number
}

export interface BoardIndex {
  id: string
  author: Person
  summary: string
  createdAt: number
  secret: boolean
  replyCount: number
}

export interface BoardAuthor {
  message: string
  sign: string
}

// ========== Favorites ==========

export interface Favorite {
  id: string
  /** 1 网页 / 2 相片 / 3 日志 / 4 照片 / 5 说说 / 6 文字 / 7 分享 / 8 未知 */
  type: number
  typeLabel: string
  createdAt: number
  author: Person
  title: string
  summary: string
  reason: string
  body: string
  webUrl: string
  shareUrl: string
  originalUrl: string
  userAgent: string
  images: MediaRef[]
  videos: VideoRef[]
  audios: AudioRef[]
}

export interface FavoriteIndex {
  id: string
  type: number
  typeLabel: string
  createdAt: number
  author: Person
  title: string
  summary: string
  imageCount: number
  /** 前 4 张图片 */
  thumbs: MediaRef[]
  videoCount: number
  audioCount: number
}

// ========== Shares ==========

export interface Share {
  id: string
  author: Person
  /** 1 日志 / 2 相册 / 3 照片 / 4 网页 / 5 视频 / 10 商品 / 13 新闻 / 17 微博 / 18 音乐 / 其他 */
  type: number
  typeLabel: string
  createdAt: number
  description: string
  summary: string
  sourceTitle: string
  sourceDescription: string
  sourceUrl: string
  sourceFromName: string
  sourceFromUrl: string
  sourceCount: number
  sourceImages: MediaRef[]
  comments: Comment[]
  likes: Person[]
  commentCount: number
  likeCount: number
  visitorCount: number
}

export interface ShareIndex {
  id: string
  author: Person
  type: number
  typeLabel: string
  createdAt: number
  summary: string
  sourceTitle: string
  sourceUrl: string
  sourceFromName: string
  sourceCount: number
  sourceImageCount: number
  /** 前 4 张来源图 */
  sourceThumbs: MediaRef[]
  commentCount: number
  likeCount: number
  visitorCount: number
}

// ========== Visitors ==========

export interface VisitorItem {
  id: string
  title: string
  url: string
  image?: MediaRef
}

export interface Visitor {
  /** `<uin>_<visitedAt>`；冲突时追加序号 */
  id: string
  visitor: Person
  visitedAt: number
  source: number
  platform: number
  serviceSource: number
  hideFrom: number
  hidden: boolean
  yellow: number
  superVip: number
  viewed: {
    messages: VisitorItem[]
    blogs: VisitorItem[]
    photos: VisitorItem[]
    shares: VisitorItem[]
  }
  coVisitors: PersonVisit[]
}

export interface VisitorIndex {
  id: string
  visitor: Person
  visitedAt: number
  source: number
  platform: number
  hidden: boolean
  yellow: number
  superVip: number
  messageCount: number
  blogCount: number
  photoCount: number
  shareCount: number
  coVisitorCount: number
}

// ========== Friends ==========

export interface Friend {
  uin: string
  nickname: string
  remark: string
  searchField: string
  avatar?: MediaRef
  groupName: string
  groupId: number
  addedAt: number
  intimacyScore: number
  care: boolean
  isFriend: boolean
  deleted: boolean
  /** 旧 access；未探测为 null */
  zoneAccess: boolean | null
}
