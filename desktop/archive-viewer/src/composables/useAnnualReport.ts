/**
 * 年度档案（年报）数据聚合与文案生成
 *
 * 数据来源：全部来自现有 Pinia store 的轻量索引（messages/photos/friends + user.stats），
 * 内容类统计（金句、年度词、内容构成、地点等）按需加载各年份全量数据（loadDetail）。
 *
 * v5.6.2 内容重做：
 *  - “全部年度”与“单年”两套口径统一：所有章节文案按 scope 自适应，不再把单年说成“这些年”；
 *  - 新增记录的节律（活跃天数 / 连续记录 / 最长沉默 / 星期分布）、内容构成、去过的地方；
 *  - 人物志拆分最常评论 / 最常点赞，访客补充独立访客数与常客榜；
 *  - 写作统计改用全量正文（不再被索引 50 字截断），金句改为“最长的一条”并修复原文链接；
 *  - 所有用户内容进入 v-html 前统一 escape，避免正文中的 HTML/实体污染文案。
 *
 * v5.6.2 深度升级（参考 D:\shanmao 深度分析口径）：
 *  - 新增「评论区」：评论/回复/本人自评统计、最热闹的一条与真实评论摘录；
 *  - 本人评论 / 点赞不再混入“最常评论 / 最常点赞 / 常来聊天”榜单；
 *  - 新增「记录的设备」：来源设备名规范化后的设备榜与最早/最近设备；
 *  - 新增「常聊的主题」：中性生活主题词表统计与代表说说；
 *  - 新增「日志与长文」：加载 logs 全文统计篇数、字数、最长日志与分类；
 *  - 人物志追加评论榜 / 点赞榜 Top 5；高光展示完整正文摘要；首尾卡片使用全量正文。
 */
import { computed, ref, type Ref } from 'vue'
import { useMessagesStore } from '@/stores/messages'
import { useUserStore } from '@/stores/user'
import { usePhotosStore } from '@/stores/photos'
import { useFriendsStore } from '@/stores/friends'
import { useVisitorsStore } from '@/stores/visitors'
import { useFavoritesStore } from '@/stores/favorites'
import { useSharesStore } from '@/stores/shares'
import { useVideosStore } from '@/stores/videos'
import { useBlogsStore } from '@/stores/blogs'
import { useDiariesStore } from '@/stores/diaries'
import { useBoardsStore } from '@/stores/boards'
import type { MessageIndex, AlbumIndex, FriendIndex, VisitorIndex } from '@/types'

/* ==================== 类型 ==================== */

/** 年报某一章的渲染数据 */
export interface ReportChapter {
  id: string
  /** 章节序号（如 § 03） */
  num: string
  /** 主标题 */
  title: string
  /** 温馨正文（可含 <em> 强调，页面 v-html 渲染；用户内容必须先 escape） */
  text: string
  /** 强调数字（展示于标题旁） */
  accent?: string
  /** 章节额外数据（供页面绘制图形，如柱状图） */
  data?: any
}

/** 索引级统计（纯轻量索引即可算出） */
export interface AnnualStats {
  year: number | 'all'
  nickname: string
  uin: string
  totalMessages: number
  spanYears: number
  firstYear: number | null
  lastYear: number | null
  firstMessage: MessageIndex | null
  lastMessage: MessageIndex | null
  /** 当前筛选口径下的年份分布（单年时仅一年） */
  yearCounts: { year: number; count: number }[]
  /** 全量年份分布（不随当前筛选年度变化，用于年份切换与全年对比） */
  allYearCounts: { year: number; count: number }[]
  allYears: number[]
  allTotalMessages: number
  topYear: { year: number; count: number } | null
  monthCounts: number[]
  topMonth: number | null
  hourCounts: number[]
  /** 深夜（22:00-05:59）占比 0-1 */
  nightRatio: number
  /** 清晨（06:00-09:59）占比 0-1 */
  dawnRatio: number
  /** 星期分布：0=周一 … 6=周日 */
  weekdayCounts: number[]
  topWeekday: number | null
  /** 有记录的天数 */
  activeDays: number
  /** 平均每个活跃日的说说数 */
  averagePerActiveDay: number
  /** 连续记录的最长天数 */
  longestStreak: number
  /** 两次记录之间最长的空档天数 */
  longestGapDays: number
  /** 索引 title 中最长的一条 */
  longestTitle: MessageIndex | null
  topComment: MessageIndex | null
  topLike: MessageIndex | null
  /** 说说配图总数（索引 imgCount 累加） */
  messageImages: number
  /** 带图说说的条数（索引 imgCount > 0） */
  imagePosts: number
  totalPhotos: number
  albumCount: number
  topAlbums: AlbumIndex[]
  earliestAlbum: AlbumIndex | null
  friendTotal: number
  allFriendTotal: number
  careFriends: number
  earliestFriend: FriendIndex | null
  /** 亲密度最高的好友（intimacyScore 最大，可能为 null） */
  topIntimacyFriend: FriendIndex | null
  /** 点赞总数（说说索引累加） */
  totalLikes: number
  /** 评论总数 */
  totalComments: number
  /** 单条最高赞 */
  maxLikes: number
  /** 单条最高评 */
  maxComments: number
  /** 累计字数（说说 title 长度累加，近似；loadDetail 后用全量正文替换） */
  totalChars: number
  /** 访客总人次 */
  visitorsTotal: number
  /** 独立访客数 */
  uniqueVisitors: number
  /** 最常来访者 */
  topVisitor: { uin: string; name: string; count: number } | null
  /** 常客榜（最多 5 位） */
  topVisitors: { uin: string; name: string; count: number }[]
  /** 访客按年份分布 */
  visitorYearCounts: { year: number; count: number }[]
  /** 全模块档案计数（按所选年度过滤） */
  moduleCounts: { label: string; value: number }[]
  /** 好友分组分布 */
  friendGroupCounts: { label: string; value: number; pct: number }[]
}

/** 需要加载全量数据后才能算出的内容（按当前年度计算） */
export interface AnnualDetail {
  /** 全量说说是否已加载完成 */
  loaded: boolean
  /** 当前口径下的说说总数（含无文字/纯图片说说） */
  totalMessages: number
  /** 已加载的说说全文（去 HTML / 表情）列表 */
  contents: string[]
  /** 全文中最长的一条 */
  longestContent: { text: string; time: string; tid: string; year: number } | null
  /** 最长一条的字数（不含空白） */
  longestLength: number
  /** 全量正文累计字数（不含空白） */
  totalChars: number
  /** 平均每条字数 */
  averageChars: number
  /** 带图片 / 带视频 / 转发 / 纯文字 的说说数 */
  imageMessageCount: number
  videoMessageCount: number
  repostCount: number
  pureTextCount: number
  /** 高频词 Top（双字词） */
  words: { word: string; count: number }[]
  /** 说说中互动最多的人（评论/点赞者出现频次） */
  topInteractor: { uin: string; name: string; count: number } | null
  /** 最常评论的人 */
  topCommenter: { uin: string; name: string; count: number } | null
  /** 最常点赞的人 */
  topLiker: { uin: string; name: string; count: number } | null
  /** 特别的日子：按主题识别的说说（生日 / 跨年 / 节日 / 大事 / 旅行等） */
  specialDays: SpecialDay[]
  /** 带地点的说说数 */
  locationCount: number
  /** 去过的不同地点数 */
  uniqueLocations: number
  /** 常去地点 Top */
  topLocations: { label: string; value: number; pct: number }[]

  /* ---- 深度升级新增（全部可选字段，旧调用 / 空档案下自动回退） ---- */
  /** 顶层评论数（含本人） */
  commentCount?: number
  /** 二级回复数（含本人） */
  replyCount?: number
  /** 本人发出的顶层评论数 */
  ownerCommentCount?: number
  /** 本人发出的二级回复数 */
  ownerReplyCount?: number
  /** 收到过评论 / 回复的说说数 */
  postsWithComments?: number
  /** 没有任何评论 / 回复的说说数 */
  zeroCommentPosts?: number
  /** 收到过评论 / 回复的说说占比 0-1 */
  commentRate?: number
  /** 除本人外最常评论的人（Top 5） */
  topCommenters?: PersonCount[]
  /** 除本人外最常点赞的人（Top 5） */
  topLikers?: PersonCount[]
  /** 点赞最高 / 评论最多的一条（带全量正文） */
  topLikePost?: ReportPost | null
  topCommentPost?: ReportPost | null
  /** 首尾说说（全量正文） */
  firstPost?: ReportPost | null
  lastPost?: ReportPost | null
  /** 来源设备（source_name 规范化） */
  sourcedCount?: number
  deviceCount?: number
  devices?: { label: string; value: number; pct: number }[]
  firstDevice?: string
  latestDevice?: string
  /** 生活主题（中性关键词词表） */
  themes?: ReportTheme[]
  /** 日志 / 长文（全量加载后统计） */
  blogCount?: number
  blogChars?: number
  blogCategories?: { label: string; value: number; pct: number }[]
  topBlogs?: ReportBlog[]
  firstBlogTime?: string
  lastBlogTime?: string
  /** 带图说说里的图片总数 / 纯图无字说说数 */
  totalImageCount?: number
  imageOnlyCount?: number
}

export interface PersonCount {
  uin: string
  name: string
  count: number
}

export interface ReportPost {
  tid: string
  time: string
  /** 说说全文（已清洗为纯文本） */
  title: string
  likeCount: number
  commentCount: number
  comments?: CommentExcerpt[]
}

export interface CommentExcerpt {
  name: string
  text: string
  isOwner: boolean
}

export interface ReportTheme {
  label: string
  value: number
  pct: number
  example: { text: string; time: string; tid: string; year: number } | null
}

export interface ReportBlog {
  blogId: string
  title: string
  category: string
  time: string
  year: number
  chars: number
  comments: number
  likes: number
}

/** 特别的日子条目 */
export interface SpecialDay {
  key: string
  /** 主题标签（如 生日） */
  label: string
  /** 主题标记符号 */
  mark: string
  text: string
  time: string
  tid: string
  year: number
}

/** 特别的日子主题识别规则 */
const SPECIAL_TOPICS: { key: string; label: string; mark: string; keywords: string[] }[] = [
  { key: 'birthday', label: '生日', mark: '♡', keywords: ['生日'] },
  { key: 'newyear', label: '跨年', mark: '✷', keywords: ['新年', '跨年', '元旦', '除夕', '春节'] },
  { key: 'festival', label: '节日', mark: '◉', keywords: ['情人节', '圣诞节', '圣诞', '中秋', '国庆', '端午', '七夕', '元宵', '儿童节'] },
  { key: 'milestone', label: '大事', mark: '✎', keywords: ['毕业', '高考', '中考', '入职', '上班', '搬家', '结婚', '开学', '考研', '上岸', '离职', '退伍', '第一次'] },
  { key: 'travel', label: '旅行', mark: '✈', keywords: ['旅行', '旅游', '出发', '机场', '火车站', '海边', '爬山', '自驾', '露营'] }
]

/**
 * 中性生活主题词表（只用可解释的名词 / 动作词，不做情绪或心理判断）
 * 参考 D:\shanmao _analysis 的时期主题标记，扩展到更常见的日常主题。
 */
const LIFE_THEMES: { key: string; label: string; keywords: string[] }[] = [
  { key: 'study', label: '学习与考试', keywords: ['考试', '高考', '中考', '成绩', '学习', '上课', '作业', '复习', '考研', '学校', '大学', '毕业', '老师', '课程', '开学'] },
  { key: 'work', label: '工作与职场', keywords: ['上班', '工作', '入职', '离职', '加班', '实习', '面试', '工资', '同事', '老板', '项目', '开会', '出差'] },
  { key: 'travel', label: '旅行与出行', keywords: ['旅行', '旅游', '出发', '机场', '火车站', '海边', '爬山', '自驾', '露营', '地铁', '公园', '风景', '高铁'] },
  { key: 'family', label: '家人', keywords: ['妈妈', '爸爸', '老妈', '老爸', '爷爷', '奶奶', '家人', '回家', '家里'] },
  { key: 'friends', label: '朋友', keywords: ['朋友', '兄弟', '闺蜜', '同学', '室友', '聚会', '伙伴'] },
  { key: 'pets', label: '萌宠', keywords: ['猫', '狗', '猫咪', '猫猫', '小猫', '狗子', '小狗', '狗狗', '主子', '铲屎'] },
  { key: 'games', label: '游戏', keywords: ['游戏', '开黑', '上分', '原神', '王者', '吃鸡', '我的世界', 'Minecraft', 'PCL', 'steam', '玩家'] },
  { key: 'media', label: '影音与阅读', keywords: ['电影', '音乐', '听歌', '唱歌', '歌曲', '追剧', '动漫', 'B站', '哔哩', 'bilibili', '小说', '看书', '阅读', '漫画'] },
  { key: 'food', label: '美食', keywords: ['好吃', '烤肉', '火锅', '饺子', '面包', '奶茶', '咖啡', '烧烤', '吃饭', '早餐', '夜宵', '美食'] },
  { key: 'sport', label: '运动与健康', keywords: ['跑步', '健身', '运动', '篮球', '足球', '手环', '步数', '减肥', '游泳', '骑行'] }
]

/** 设备品牌（用于把“山猫的荣耀X10Max(竞速蓝)”这类来源归并到具体型号） */
const DEVICE_BRAND_RE = /(荣耀|HUAWEI|华为|REDMI|红米|小米|Xiaomi|OPPO|vivo|iPhone|iPad|GALAXY|SAMSUNG|三星|HTC|魅族|MEIZU|一加|ONEPLUS|realme|努比亚|nubia|中兴|ZTE|诺基亚|NOKIA)/i

/** 简化人物引用 */
interface PersonRef {
  uin: string
  name: string
}

/** 全量说说（按年组织，供按年度重新聚合） */
interface RawMessage {
  year: number
  tid: string
  text: string
  time: string
  /** 该说说下的互动者（评论/点赞，不含本人） */
  interactors: PersonRef[]
  commenters: PersonRef[]
  likers: PersonRef[]
  imageCount: number
  videoCount: number
  isRepost: boolean
  location: string
  charCount: number
  /** 发布来源（设备）原始名称 */
  source: string
  /** 点赞总数（全量数据校准） */
  likeCount: number
  /** 顶层评论总数（全量数据校准） */
  commentTotal: number
  /** 二级回复数 */
  replyCount: number
  /** 本人发出的顶层评论 / 二级回复数 */
  ownerCommentCount: number
  ownerReplyCount: number
  /** 前几条有内容的顶层评论摘录（最多 3 条） */
  comments: CommentExcerpt[]
}

/** 全量日志（按年组织） */
interface RawBlog {
  year: number
  blogId: string
  title: string
  category: string
  time: string
  chars: number
  comments: number
  likes: number
}

/* ==================== 工具 ==================== */

/**
 * 年度词停用词（v5.6.2 修复）
 *
 * 旧实现只按双字组频次 / 左右熵取词，会把「我的 / 的人 / 了一 / 给我 / 都是 / 是我」
 * 这类虚词碎片排到榜首，同时把「朋友 / 希望 / 喜欢 / 快乐 / 生活 / 世界」误当停用词删掉。
 * 现在改用 Intl.Segmenter 中文分词 + 分层停用词表，只保留有内容指向的词。
 */
const WORD_STOP_WORDS = new Set(`
我们 你们 他们 她们 它们 咱们 自己 大家 别人 有人 人们 人家 这个 那个 这些 那些 这样 那样 这么 那么 这里 那里 这边 那边 哪里 哪个 哪些 什么 怎么 怎样 为什么 为何 如何 如此 多少 几个 一个 一些 一下 一起 一直 一样 一点 有点 许多 很多 好多 不少 太多 各种 每个 每天 每年 每次 所有 全部 整个 其他 其它 别的 另外 有些 有的 某些 某个 哪种 哪样 这儿 那儿 这会儿 那会儿 这时候 那时候 这时 那时 此时 此刻 当初 当时 当年 那时 后来 最近 现在 目前 如今 以前 以后 之前 之后 从来 永远 曾经 已经 正在
今天 明天 昨天 今晚 昨晚 今早 明早 早上 上午 中午 下午 傍晚 晚上 夜里 半夜 凌晨 时候 时间 小时 分钟 日子 一天 今年 明年 去年 刚才 刚刚 突然 忽然 马上 立刻 顿时 终于 总是 经常 常常 往往 有时 有时候 偶尔 时不时 向来 始终 仍然 依然 还是 也许 或许 大概 可能 恐怕 似乎 好像 仿佛 几乎 差不多 差点 大约 左右 上下 前后 反正 毕竟 究竟 到底 居然 竟然 果然 甚至 尤其 特别 非常 十分 极其 相当 比较 更加 越来越 稍微 略微 多么 何必 何苦 何况 况且 再说 可见 难怪 怪不得 干脆 索性 偏偏 明明 恰恰 恰好 正好 刚好 幸亏 多亏 横竖 好歹 终究 自然 显然 固然 即使 即便 哪怕 无论 不管 不论 除非 凡是 任何 各个 各类 各样 双方 彼此 互相 相互 各自 本人 本身 随后 接下来 最终 依旧
因为 所以 但是 可是 不过 然后 而且 或者 虽然 如果 要是 只要 只有 除了 关于 对于 至于 以及 并且 而是 不是 就是 只是 还有 没有 不会 不能 不要 不得 不用 应该 需要 可以 能够 必须 一定 肯定 当然 其实 确实 真的 实在 本来 原来 知道 觉得 认为 以为 想要 感觉 看到 看见 听到 听见 发现 开始 结束 继续 进行 出现 发生 变成 成为 作为 属于 包括 比如 例如 表示 说明 告诉 回答 叫做 东西 事情 问题 地方 方面 情况 意思 原因 结果 办法 方法 方式 样子 部分 空间 机会 过程 关系 影响 作用 条件 基础 内容 信息 消息 各位 谢谢 你好 您好 再见 拜拜 晚安 早安 午安 好的 是的 算了
哈哈 哈哈哈 哈哈哈哈 嘿嘿 呵呵 嘻嘻 啊啊 啊啊啊 呜呜 嗯嗯 哦哦 哇哇 啊哈 哎呀 哎哟 天哪 卧槽 我靠 牛逼 牛批 绝了 笑死 好家伙 救命 无语 离谱 看看 想想 说说 试试 问问 找找 走走 坐坐 聊聊 谈谈 笑笑 玩玩 吃吃 喝喝 看着 说着 笑着 走着 听着 吃着 喝着 玩着 忙着 等着 坐着 站着 睡着
于是 因此 此外 同时 接着 根据 按照 通过 经过 随着 为了 或是 亦或 到处 处处 四处 一路上 一边 一面 一口气 一阵子 一辈子 一点点 一下子 突然间 不得不 不好意思 没关系 没什么 怎么样 怎么办 什么时候 什么地方 什么人 真是 多么 何必 何苦 何况 况且 再说 可见 难怪 怪不得 干脆 索性 恰恰 恰好 正好 刚好 幸亏 多亏 横竖 好歹 终究 自然 显然 固然 即使 即便 哪怕 无论 不管 不论 除非 凡是 任何 各个 各类 各样 双方 彼此 互相 相互 各自 本人 本身 当初 当时 当年 那时 此刻 此时 随后 接下来 最终 有些 有点 有的是
出来 进去 下来 下去 上来 上去 起来 过来 过去 回来 回去 进来 出去 离开 到来 到达 得到 收到 找到 想到 做到 遇到 碰到 见到 用到 拿到 买到 吃到 喝完 吃完 说完 做完 看完 走完 不知道 晓得 清楚 明白 了解 记得 忘记 想起 意味 意味着 也有 也要 也会 也能 都有 都要 都会 都能 也是 还要 就要 才会 只能 就是 都是 全是 真有 真好 不可 不如 不同 不错 不行 不够 不要 不用 不会 不能 没有 没啥 没用 完成 回到 接近 打扰 打开 加强 老少 老子 到底 有些人 家伙 见过 看过 听过 说过 去过 来过 写过 读过 学过 试过 买过 吃过 玩过 用过
到了 来了 去了 走了 好了 完了 累了 挂了 笑了 哭了 睡了 吃了 喝了 玩了 看了 听了 说了 想了 买了 用了 写了 读了 学了 做了 开了 起了 站了 坐了 躺了 掉了 住了 停了 散了 忘了 懂了 醒了
一套 一台 一只 一箱 一件 一次 一种 一位 一场 一段 一句 一条 一本 一张 一杯 一顿 一年 一分 一遍 一回 一声 一眼 一口 一步 一共 一般 两位 三个 四个 多个 第一 第二 第三 最后 最初 其中 之一 之间 之外 之内 以上 以下 以内 以外 来看 来说 来讲 而言 的话 似的 之类 等等 什么的 罢了 而已 赶紧 赶快 直接 立即 立刻
`.split(/\s+/).filter(Boolean))

/** 停用词判断：词表 + 常见虚词搭配模式 */
function isWordStop(w: string): boolean {
  if (WORD_STOP_WORDS.has(w)) return true
  // 「我的 / 我们 / 你想 / 她说」等代词开头
  if (w.length <= 3 && /^[我你他她它咱您]/.test(w)) return true
  // 「这个 / 那些 / 每天 / 各种」
  if (w.length <= 2 && /^[这那哪每各某另]/.test(w)) return true
  if (w.length <= 2 && /^的./.test(w)) return true
  // 「给我 / 对你 / 和他」
  if (w.length <= 3 && /^(?:给|让|对|向|跟|和|与|被|把)[我你他她它咱您]/.test(w)) return true
  // 「一台 / 一次 / 一天 / 几个」
  if (w.length <= 3 && /^[一二两三四五六七八九十百千万几半][只个件次种位下场段句条本张杯顿年天点分遍回声音眼口步共起样直般边定切套箱层批群份篇页章节题道门项款类级期届轮盘碗碟]/.test(w)) return true
  // 「不是 / 不会 / 不如 / 不算 / 不错」等
  if (w.length <= 2 && /^[不没别](?:是|有|会|能|想|要|用|在|做|去|来|对|好|可|如|行|够|错|太|算|出|过|知|懂|久|停|住|了|到|完|成|开|掉|起)/.test(w)) return true
  // 「也是 / 都是 / 也要 / 就会」等
  if (/^[也还就都又再才只](?:不|没|是|要|会|能|有|在|想|说|看|去|来|对|好|做)$/.test(w)) return true
  if (w.length <= 3 && /^(?:有些|有点|有的|有些|没能|没有)/.test(w)) return true
  // 「到底是 / 难道说 / 其实我」等
  if (w.length <= 4 && /^(?:到底|难道|究竟|居然|竟然|果然|其实|确实|当然|虽然|但是|可是|不过|然后|所以|因为|如果|于是|因此|另外|此外)/.test(w)) return true
  // 「第一次 / 第二天 / 第三个」
  if (/^第[一二三四五六七八九十百0-9]+[次天年个回遍名位]/.test(w)) return true
  return false
}

/** 年度词预清洗：去链接 / @提及 / 方括号表情码等无关片段 */
function cleanWordText(text: string): string {
  return cleanPlain(text)
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/\b(?:b23\.tv|t\.cn|url\.cn)\/\S+/gi, ' ')
    .replace(/@[^\s@]{1,20}/g, ' ')
    .replace(/\[[^\]\s]{1,12}\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

const WEEKDAY_LABELS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']

function parseTime(t?: string): Date | null {
  if (!t) return null
  // 形如 'YYYY-MM-DD HH:mm:ss'，将 - 换 / 避免 iOS 解析失败
  const d = new Date(t.replace(/-/g, '/'))
  return isNaN(d.getTime()) ? null : d
}

function cnNum(n: number): string {
  const map = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十']
  if (n <= 10) return map[n]
  if (n < 20) return `十${n > 10 ? map[n - 10] : ''}`
  if (n < 100) {
    const tens = Math.floor(n / 10)
    const ones = n % 10
    return `${map[tens]}十${ones > 0 ? map[ones] : ''}`
  }
  return String(n)
}

/** v-html 文案中插入用户/动态文本前的 HTML 转义 */
function escHtml(input: unknown): string {
  return String(input ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/** 解码常见 HTML 实体（用于把归档正文转成纯文本统计/展示） */
function decodeEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, n) => {
      const code = Number(n)
      return Number.isFinite(code) ? String.fromCodePoint(code) : ''
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, n) => {
      const code = parseInt(n, 16)
      return Number.isFinite(code) ? String.fromCodePoint(code) : ''
    })
}

/** 正文清洗：去 HTML 标签 / QQ 表情 / @ 提及编码，解码实体并折叠空白 */
function cleanPlain(raw: unknown): string {
  const text = decodeEntities(String(raw ?? ''))
  return text
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/@?\{uin:[^,}]+,?\s*nick:([^,}]*)(?:,[^}]*)?\}/gi, (_m, nick: string) => (nick ? `@${nick}` : ''))
    .replace(/\[em\]e\d+\[\/em\]/gi, '')
    .replace(/\[em\]\[\/em\]/gi, '')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** 统计字数：不含空白 */
function countChars(text: string): number {
  return cleanPlain(text).replace(/\s+/g, '').length
}

/** 文案内截断（调用方负责 escape） */
function clipText(text: string, max: number): string {
  const s = String(text || '').trim()
  return s.length > max ? s.slice(0, max) + '…' : s
}

/**
 * 来源设备规范化：
 *  - 去掉“山猫的 / 山猫的脸红泡泡”等自定义前缀，只保留第一个品牌词开始的部分；
 *  - 去掉“(竞速蓝) / (4G) / (5G)”等括号补充；
 *  - 过滤“来自空间签到”这类非设备来源。
 */
export function normalizeDevice(raw: string): string {
  let s = String(raw || '').trim()
  if (!s) return ''
  if (/空间签到|来自/.test(s)) return ''
  const m = DEVICE_BRAND_RE.exec(s)
  if (m && m.index > 0) s = s.slice(m.index)
  s = s.replace(/\s*[（(][^）)]*[）)]\s*/g, ' ').trim()
  s = s.replace(/[-_–—\s]*No\.?\s*\d+\s*$/i, '').trim()
  s = s.replace(/\s+/g, ' ').trim()
  if (!s || s.toLowerCase() === 'android') return ''
  return s
}

/** 粗略判断是否为 base64（归档日志的 html 字段为 base64 后的 UTF-8 HTML） */
function looksBase64(s: string): boolean {
  return s.length > 64 && /^[A-Za-z0-9+/=\s]+$/.test(s)
}

/** base64 → UTF-8 文本（浏览器 / 现代 Node 均可用） */
function decodeBase64Utf8(input: string): string {
  try {
    const bin = atob(input.replace(/\s+/g, ''))
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    if (typeof TextDecoder !== 'undefined') {
      return new TextDecoder('utf-8').decode(bytes)
    }
    let out = ''
    for (let i = 0; i < bytes.length; i++) out += String.fromCharCode(bytes[i])
    return decodeURIComponent(escape(out))
  } catch {
    return ''
  }
}

/** 从日志对象提取纯文本（兼容 base64 HTML / 明文 HTML / 摘要） */
function extractBlogText(input: any): string {
  if (!input) return ''
  let raw = String(input.custom_html || input.html || input.abstract || input.desc || '')
  if (!raw) return ''
  if (!raw.includes('<') && looksBase64(raw)) {
    const decoded = decodeBase64Utf8(raw)
    if (decoded) raw = decoded
  }
  return cleanPlain(raw)
}

function fmtDate(d: Date | null, fallback = ''): string {
  if (!d) return fallback
  return `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日`
}

function fmtShortDate(time?: string): string {
  const d = parseTime(time)
  if (!d) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** 当前口径的称呼：全部年度 → 这些年，单年 → YYYY 年 */
function scopeLabel(s: AnnualStats): string {
  return s.year === 'all' ? '这些年' : `${s.year} 年`
}

/** 年度词排序：按「出现的说说条数」降序，同频按原始出现次数 / 词名稳定排序 */
function rankWords(
  docFreq: Map<string, number>,
  rawFreq: Map<string, number>
): { word: string; count: number }[] {
  return Array.from(docFreq.entries())
    .filter(([, count]) => count >= 2)
    .sort((a, b) =>
      b[1] - a[1]
      || (rawFreq.get(b[0]) || 0) - (rawFreq.get(a[0]) || 0)
      || a[0].localeCompare(b[0])
    )
    .slice(0, 12)
    .map(([word, count]) => ({ word, count }))
}

/**
 * 年度词提取（v5.6.2 修复）
 *
 * 1. 优先使用浏览器 / Node 内置的 Intl.Segmenter 中文分词，得到真正的词（大连 / 开心 / 高考），
 *    而不是旧实现的双字组碎片；
 * 2. 用停用词表过滤虚词、代词、时间 / 数量 / 通用动词等，只保留有内容指向的词；
 * 3. 按「出现在多少条说说里」计数（同一条内重复只计一次），避免单条刷屏文本主导；
 * 4. 环境不支持 Intl.Segmenter 时回退到左右信息熵双字词方案，同样按文档频率统计。
 */
export function buildWordFreq(texts: string[]): { word: string; count: number }[] {
  const docFreq = new Map<string, number>()
  const rawFreq = new Map<string, number>()
  const SegmenterCtor = typeof Intl !== 'undefined' ? (Intl as any).Segmenter : null

  if (typeof SegmenterCtor === 'function') {
    try {
      const segmenter = new SegmenterCtor('zh', { granularity: 'word' })
      for (const text of texts) {
        const cleaned = cleanWordText(text)
        if (!cleaned) continue
        const seen = new Set<string>()
        for (const part of segmenter.segment(cleaned)) {
          if (!part?.isWordLike) continue
          const w = String(part.segment || '').trim()
          if (w.length < 2 || w.length > 6) continue
          if (!/^[\u4e00-\u9fff]+$/.test(w)) continue
          if (isWordStop(w)) continue
          rawFreq.set(w, (rawFreq.get(w) || 0) + 1)
          if (!seen.has(w)) {
            seen.add(w)
            docFreq.set(w, (docFreq.get(w) || 0) + 1)
          }
        }
      }
      return rankWords(docFreq, rawFreq)
    } catch {
      // 继续走下方回退方案
    }
  }

  // 回退：左右信息熵过滤双字词（兼容无 Intl.Segmenter 的旧环境）
  const leftCtx = new Map<string, Map<string, number>>()
  const rightCtx = new Map<string, Map<string, number>>()
  for (const text of texts) {
    const cleaned = cleanWordText(text)
    const chunks = cleaned.match(/[\u4e00-\u9fa5]+/g) || []
    const seen = new Set<string>()
    for (const chunk of chunks) {
      if (chunk.length < 2) continue
      for (let i = 0; i < chunk.length - 1; i++) {
        const w = chunk.slice(i, i + 2)
        if (isWordStop(w)) continue
        rawFreq.set(w, (rawFreq.get(w) || 0) + 1)
        if (!seen.has(w)) {
          seen.add(w)
          docFreq.set(w, (docFreq.get(w) || 0) + 1)
        }
        const lc = chunk[i - 1] || '\u0000'
        const rc = chunk[i + 2] || '\u0000'
        if (!leftCtx.has(w)) leftCtx.set(w, new Map())
        if (!rightCtx.has(w)) rightCtx.set(w, new Map())
        leftCtx.get(w)!.set(lc, (leftCtx.get(w)!.get(lc) || 0) + 1)
        rightCtx.get(w)!.set(rc, (rightCtx.get(w)!.get(rc) || 0) + 1)
      }
    }
  }
  const entropy = (m: Map<string, number> | undefined): number => {
    if (!m || m.size < 2) return 0
    let total = 0
    m.forEach(v => (total += v))
    let e = 0
    m.forEach(v => {
      const p = v / total
      e -= p * Math.log(p)
    })
    return e
  }
  const scored: { word: string; count: number; le: number; re: number }[] = []
  docFreq.forEach((count, w) => {
    if (count < 2) return
    const le = entropy(leftCtx.get(w))
    const re = entropy(rightCtx.get(w))
    if (Math.min(le, re) >= 0.8 || Math.max(le, re) >= 1.6) {
      scored.push({ word: w, count, le, re })
    }
  })
  scored.sort((a, b) => b.count * (b.le + b.re) - a.count * (a.le + a.re))
  return scored.slice(0, 12).map(({ word, count }) => ({ word, count }))
}

/* ==================== 文案生成 ==================== */

/** § 01 封面 */
function describeCover(s: AnnualStats): ReportChapter {
  const total = s.totalMessages
  const avg = s.averagePerActiveDay
  let title: string
  let text: string
  if (s.year === 'all') {
    const span = s.spanYears
    if (span >= 10) {
      title = '十年的青春'
      text = `从 ${s.firstYear} 到 ${s.lastYear}，${cnNum(span)}年。你在 <em>${s.activeDays.toLocaleString()}</em> 个日子里写下了 <em>${total.toLocaleString()}</em> 条说说，把青春、心事与日常，一份份妥帖地收进了这里。<em>时间没有走远，它只是换了一种方式陪着你。</em>`
    } else if (span >= 5) {
      title = '多年的陪伴'
      text = `从 ${s.firstYear} 到 ${s.lastYear}，${cnNum(span)}年光阴。你在 <em>${s.activeDays.toLocaleString()}</em> 个日子里留下 <em>${total.toLocaleString()}</em> 条记录，这座城市、这些人、这些日子里，有你认真生活过的痕迹。<em>谢谢你还愿意保存它们。</em>`
    } else if (span >= 2) {
      title = '岁月的开始'
      text = `从 ${s.firstYear} 到 ${s.lastYear}，${cnNum(span)}年。你在 <em>${s.activeDays.toLocaleString()}</em> 个日子里写下 <em>${total.toLocaleString()}</em> 条说说，故事不算很长，但每一页都写满了「你」。<em>愿你往后的档案，越积越厚。</em>`
    } else if (span === 1) {
      title = '这一年的你'
      text = `${s.firstYear} 年，你在 <em>${s.activeDays.toLocaleString()}</em> 个日子里写下 <em>${total.toLocaleString()}</em> 条说说。刚刚开始记录的你还带着些许生涩，但<em>认真的开始，本身就是一件很温柔的事。</em>`
    } else {
      title = '档案的序章'
      text = '这座档案馆里，静静躺着属于你的每一份记录。<em>愿你在这里，重新遇见从前的自己。</em>'
    }
  } else {
    if (total === 0) {
      title = '安静的这一年'
      text = `${s.year} 年，档案里还没有说说。<em>空白也是生活的一部分，下一段故事随时可以开始。</em>`
    } else if (s.nightRatio >= 0.45) {
      title = '深夜的记录者'
      text = `${s.year} 年，你在 <em>${s.activeDays}</em> 个日子里写下 <em>${total}</em> 条说说，其中 ${Math.round(s.nightRatio * 100)}% 诞生在深夜。<em>白天属于世界，夜里的话留给了自己。</em>`
    } else if (total >= 300) {
      title = '说不完的一年'
      text = `${s.year} 年，你在 <em>${s.activeDays}</em> 个日子里写下了 <em>${total.toLocaleString()}</em> 条说说，平均每个记录日 ${avg.toFixed(1)} 条。<em>这一年，你一定有太多想留下的话。</em>`
    } else if (total >= 100) {
      title = '认真记录的一年'
      text = `${s.year} 年，你在 <em>${s.activeDays}</em> 个日子里写下了 <em>${total}</em> 条说说。<em>把日子一条条记下来，本身就是很认真的事。</em>`
    } else {
      title = '这一年的你'
      text = `${s.year} 年，你在 <em>${s.activeDays}</em> 个日子里留下了 <em>${total}</em> 条说说。<em>数量不多，却都是那一刻真实的你。</em>`
    }
  }
  if (s.year === 'all' && total > 0 && total < 5) {
    text += '<br>记录不多也没关系——<em>愿意收藏日子的人，一定很珍视生活。</em>'
  }
  const accent = s.year === 'all'
    ? `${s.nickname || '无名'} · ${s.firstYear || '——'}—${s.lastYear || '——'}`
    : `${s.nickname || '无名'} · ${s.year}`
  return {
    id: 'cover',
    num: '§ 01',
    title,
    text,
    accent,
    data: {
      stats: [
        { label: '说说', value: total },
        { label: '活跃日', value: s.activeDays },
        { label: '配图', value: s.messageImages },
        { label: '互动', value: s.totalLikes + s.totalComments }
      ]
    }
  }
}

/** § 02 总览 */
function describeOverview(s: AnnualStats): ReportChapter {
  const total = s.totalMessages
  const avg = s.averagePerActiveDay
  let text: string
  if (s.year === 'all') {
    if (total >= 1000) {
      text = `这座档案馆里，存放着 <em>${total.toLocaleString()}</em> 条说说。你在 <em>${s.activeDays.toLocaleString()}</em> 个日子里留下过记录，平均每个记录日 ${avg.toFixed(1)} 条。上千次表达，拼成了你与这个世界对话的样子。`
    } else if (total >= 100) {
      text = `这里有 <em>${total}</em> 条说说，分布在 <em>${s.activeDays}</em> 个记录日里，平均每个记录日 ${avg.toFixed(1)} 条。百来个瞬间，足够说明你是一个爱记录、爱生活的人。`
    } else if (total > 0) {
      text = `这里静静躺着 <em>${total}</em> 条说说，来自 <em>${s.activeDays}</em> 个日子。数量不多，但每一条都曾是那一刻真实的你。`
    } else {
      text = '说说档案还空着——也许你更习惯把日子过在别处。没有记录也没关系，<em>生活本身就在替你记录。</em>'
    }
  } else {
    if (total >= 300) {
      text = `${s.year} 年，你在 <em>${s.activeDays}</em> 个日子里写下了 <em>${total}</em> 条说说，平均每个记录日 ${avg.toFixed(1)} 条。几乎每一次打开空间，都留下了一点什么。`
    } else if (total > 0) {
      text = `${s.year} 年，你在 <em>${s.activeDays}</em> 个日子里写下了 <em>${total}</em> 条说说，平均每个记录日 ${avg.toFixed(1)} 条。`
    } else {
      text = `${s.year} 年的说说档案还空着——<em>没有记录也没关系，生活本身就在替你记录。</em>`
    }
  }
  return {
    id: 'overview',
    num: '§ 02',
    title: s.year === 'all' ? '这些年的文字' : '这一年的文字',
    text,
    accent: `${total.toLocaleString()} 条`,
    data: {
      cells: [
        { label: '说说总数', value: total },
        { label: '活跃天数', value: s.activeDays },
        { label: '说说配图', value: s.messageImages },
        { label: '互动总量', value: s.totalLikes + s.totalComments }
      ]
    }
  }
}

/** § 03 全档案（各模块计数总览） */
function describeModules(s: AnnualStats): ReportChapter {
  const modules = s.moduleCounts
  const total = modules.reduce((a, m) => a + m.value, 0)
  const sorted = [...modules].sort((a, b) => b.value - a.value)
  const top = sorted.find(m => m.value > 0) || null
  const second = sorted.filter(m => m.value > 0)[1] || null
  const scope = s.year === 'all' ? '这座档案馆' : `${s.year} 年，你的档案馆`
  let text: string
  if (!top || total === 0) {
    text = `${scope}里，所有格子都静悄悄的。<em>从第一条记录开始，故事就有了着落。</em>`
  } else {
    text = `${scope}共收纳了 <em>${total.toLocaleString()}</em> 件档案。其中「<em>${escHtml(top.label)}</em>」最多，有 ${top.value.toLocaleString()} 件`
    text += second ? `；其次是「${escHtml(second.label)}」，有 ${second.value.toLocaleString()} 件。<em>文字、影像与人都被好好收在这里。</em>` : '。<em>从第一条记录开始，故事就有了着落。</em>'
  }
  return {
    id: 'modules',
    num: '§ 03',
    title: '全档案',
    text,
    accent: `${total.toLocaleString()} 件`,
    data: {
      modules,
      cells: sorted.filter(m => m.value > 0).map(m => ({ label: m.label, value: m.value }))
    }
  }
}

/** § 04 起点与终点（第一条 / 最近一条说说） */
function describeFirst(s: AnnualStats, d?: AnnualDetail): ReportChapter {
  const f = (d?.loaded && d.firstPost) ? d.firstPost : s.firstMessage
  const l = (d?.loaded && d.lastPost) ? d.lastPost : s.lastMessage
  const scope = s.year === 'all' ? '' : `${s.year} 年`
  if (!f && !l) {
    return {
      id: 'first',
      num: '§ 04',
      title: '起点与终点',
      text: `${scope ? `${scope}的` : ''}说说档案还是空白——<em>起点未至，故事待写。</em>`
    }
  }
  const fDate = f ? fmtDate(parseTime(f.time), f.time) : ''
  const lDate = l ? fmtDate(parseTime(l.time), l.time) : ''
  let text = ''
  let accent = ''
  if (s.year === 'all') {
    if (f) {
      text += `${fDate}，你写下了第一条说说。`
      accent = fDate
    }
    if (l && l !== f) {
      text += `<br>而最近的一条，停在 ${lDate}。`
      accent = accent ? `${accent} → ${lDate}` : lDate
    }
    text += '<br><em>一头是开始，一头是现在——中间的每一天，都是你。</em>'
  } else if (f && l && f !== l) {
    text = `${fDate}，你写下了 ${s.year} 年的第一条说说；<br>而这一年最后一条，停在 ${lDate}。<br><em>从第一条到最后一条，这一年就有了头尾。</em>`
    accent = `${fmtShortDate(f.time)} → ${fmtShortDate(l.time)}`
  } else if (f) {
    text = `${fDate}，你写下了 ${s.year} 年唯一的一条说说。<br><em>只有一条，也把这一年定了格。</em>`
    accent = fmtDate(parseTime(f.time), f.time)
  }
  return { id: 'first', num: '§ 04', title: '起点与终点', text, accent, data: { first: f, last: l } }
}

/** § 05 年份分布 */
function describeYears(s: AnnualStats): ReportChapter {
  const counts = s.allYearCounts
  if (!counts.length) {
    return { id: 'years', num: '§ 05', title: '年份分布', text: '还没有足够的数据描绘你的年度轨迹。<em>别急，故事正在进行。</em>', data: { yearCounts: [], activeYear: null } }
  }
  const top = s.topYear
  let text: string
  if (s.year === 'all') {
    if (top && s.spanYears >= 5 && top.count >= 500) {
      text = `${top.year} 年，是你最话痨的一年——写了 <em>${top.count.toLocaleString()}</em> 条说说。那一年，你一定有太多想说的话。`
    } else if (top && top.count >= 200) {
      text = `${top.year} 年是你表达欲最盛的一年，共 <em>${top.count.toLocaleString()}</em> 条。那年发生的许多事，如今都成了档案里沉甸甸的一页。`
    } else if (top && top.count >= 20) {
      text = `${top.year} 年，你写了 <em>${top.count}</em> 条说说。不算多，但足以看出，那一年你在认真地记录。`
    } else if (top) {
      text = `这些年来你偶有提笔，${top.year} 年的 ${top.count} 条记录，安静却真实。<em>记录不在多，贵在真挚。</em>`
    } else {
      text = '还没有可以对比的年份数据——<em>故事正在发生。</em>'
    }
    if (counts.length > 1 && top) {
      text += `<br>在留下记录的 <em>${counts.length}</em> 个年份里，平均每年 ${Math.round(s.allTotalMessages / counts.length)} 条。`
      const quiet = counts.reduce((a, b) => (b.count < a.count ? b : a))
      if (quiet.year !== top.year && top.count >= 20 && quiet.count * 3 <= top.count) {
        text += `<br>最热闹的 ${top.year} 年有 ${top.count.toLocaleString()} 条，而最安静的 ${quiet.year} 年只有 <em>${quiet.count}</em> 条——高峰与低谷，都是真实的日子。`
      }
    }
  } else {
    const total = s.totalMessages
    const allTotal = s.allTotalMessages
    const share = allTotal ? Math.round((total / allTotal) * 1000) / 10 : 0
    if (total > 0) {
      text = `${s.year} 年，你写下了 <em>${total}</em> 条说说，占全部记录的 <em>${share}%</em>。`
      if (top && counts.length > 1) {
        const rank = [...counts].sort((a, b) => b.count - a.count).findIndex(x => x.year === s.year) + 1
        text += `在记录过的 ${counts.length} 个年份里排第 ${rank} 位`
        text += top.year === s.year
          ? '，也是你最活跃的一年。'
          : `；最活跃的是 ${top.year} 年（${top.count.toLocaleString()} 条）。`
      } else if (top) {
        text += '这也是你目前唯一留下记录的年份。'
      }
      text += '<em>每一年都有自己的分量，不必和谁比较。</em>'
    } else {
      text = `${s.year} 年还没有留下说说。${top ? `你最活跃的一年是 ${top.year} 年，写了 ${top.count.toLocaleString()} 条。` : ''}<em>故事不在这里，也在别处。</em>`
    }
  }
  return {
    id: 'years',
    num: '§ 05',
    title: '年份分布',
    text,
    accent: s.year === 'all' ? (top ? `${top.year} · ${top.count} 条` : '') : `${s.year} · ${s.totalMessages} 条`,
    data: { yearCounts: counts, activeYear: s.year === 'all' ? null : s.year }
  }
}

/** § 06 记录的节律（活跃天数 / 连续记录 / 最长沉默 / 星期分布） */
function describeHabits(s: AnnualStats): ReportChapter {
  const total = s.totalMessages
  const cells = [
    { label: '活跃天数', value: s.activeDays },
    { label: '最长连续', value: s.longestStreak },
    { label: '最长沉默', value: s.longestGapDays }
  ]
  if (total === 0) {
    return {
      id: 'habits',
      num: '§ 06',
      title: '记录的节律',
      text: `还没有记录可以描绘你的节律——<em>等第一条说说落下，时间就有了刻度。</em>`,
      accent: '0 个记录日',
      data: { cells, weekdayCounts: s.weekdayCounts }
    }
  }
  const avg = s.averagePerActiveDay
  let text = `${scopeLabel(s)}，你在 <em>${s.activeDays.toLocaleString()}</em> 个日子里写下 ${total.toLocaleString()} 条说说，平均每个记录日 ${avg.toFixed(1)} 条。`
  if (s.longestStreak >= 3) {
    text += `你曾连续 <em>${s.longestStreak}</em> 天留下记录，`
  } else if (s.longestStreak >= 2) {
    text += `你有过连续 ${s.longestStreak} 天记录的日子，`
  } else {
    text += '你的记录大多是零星落下的，'
  }
  if (s.longestGapDays >= 30) {
    text += `也经历过最长 <em>${s.longestGapDays}</em> 天的沉默。`
  } else if (s.longestGapDays > 0) {
    text += `两次记录之间最长隔了 ${s.longestGapDays} 天。`
  } else {
    text += '每一次都落在同一天或相邻的日子里。'
  }
  const topWeekday = s.topWeekday != null ? WEEKDAY_LABELS[s.topWeekday] : ''
  if (topWeekday) {
    const wc = s.weekdayCounts[s.topWeekday!] || 0
    const ratio = total ? Math.round((wc / total) * 100) : 0
    text += `<br>${escHtml(topWeekday)}是你最常提笔的日子，共 <em>${wc}</em> 条（${ratio}%）。<em>不管密集还是稀疏，都是你生活的节奏。</em>`
  }
  return {
    id: 'habits',
    num: '§ 06',
    title: '记录的节律',
    text,
    accent: `${s.activeDays.toLocaleString()} 个记录日`,
    data: { cells, weekdayCounts: s.weekdayCounts }
  }
}

/** § 07 月度偏好 */
function describeMonths(s: AnnualStats): ReportChapter {
  const topMonth = s.topMonth
  if (topMonth == null) {
    return { id: 'months', num: '§ 07', title: '月度偏好', text: '数据尚在整理中，先让我们翻一翻旧历。', data: { monthCounts: s.monthCounts } }
  }
  const count = s.monthCounts[topMonth - 1] || 0
  const total = s.monthCounts.reduce((a, b) => a + b, 0)
  const ratio = total ? Math.round((count / total) * 100) : 0
  let text: string
  const monthWord = `${cnNum(topMonth)}月`
  if (count >= 100) {
    text = `${scopeLabel(s)}，${monthWord}是你最常提笔的月份——写下了 <em>${count}</em> 条说说，占全部的 ${ratio}%。大概是春风、夏雨或秋意，总在撩拨你的表达欲。`
  } else if (count >= 10) {
    text = `${scopeLabel(s)}，${monthWord}是你最活跃的月份，共 <em>${count}</em> 条（${ratio}%）。有些月份天生适合说话，而${monthWord}是你的主场。`
  } else if (count > 0) {
    text = `${scopeLabel(s)}，你的分享随心而至，${monthWord}偶尔冒头（${count} 条）。<em>不挑日子记录的，都是好日子。</em>`
  } else {
    text = '还没有足够的数据描绘你的月度偏好——<em>等故事再多一些，我们再来翻旧历。</em>'
  }
  return {
    id: 'months',
    num: '§ 07',
    title: '月度偏好',
    text,
    accent: count > 0 ? `${monthWord} · ${count} 条` : '暂无记录',
    data: { monthCounts: s.monthCounts }
  }
}

/** § 08 时辰（深夜/清晨） */
function describeNight(s: AnnualStats): ReportChapter {
  const hourCounts = s.hourCounts
  const total = hourCounts.reduce((a, b) => a + b, 0)
  if (total === 0) {
    return {
      id: 'night',
      num: '§ 08',
      title: '时辰的偏爱',
      text: '还未积累足够的时间样本——<em>等你的故事再多一些，我们再来谈深夜与清晨。</em>',
      data: { hourCounts, nightRatio: 0, dawnRatio: 0, peakHour: null }
    }
  }
  const nightPct = Math.round(s.nightRatio * 100)
  const dawnPct = Math.round(s.dawnRatio * 100)
  const peakHour = hourCounts.indexOf(Math.max(...hourCounts))
  const peakCount = hourCounts[peakHour] || 0
  const peakRatio = peakCount / total
  const peakPct = Math.round(peakRatio * 100)
  const peakLabel = peakHour < 6 ? `凌晨 ${peakHour} 点` : peakHour < 12 ? `上午 ${peakHour} 点` : peakHour < 18 ? `下午 ${peakHour} 点` : `晚上 ${peakHour} 点`
  const scope = scopeLabel(s)
  let text: string
  if (s.nightRatio >= 0.5) {
    text = `<em>夜越深，你越清醒。</em>${scope}有 <em>${nightPct}%</em> 的说说诞生在深夜（22 点至次日 6 点）。白天属于世界，深夜才留给自己——那是你和自己说悄悄话的时间。最常落笔的时刻是${peakLabel}（${peakCount} 条）。`
  } else if (s.nightRatio >= 0.3) {
    text = `${scope}有 <em>${nightPct}%</em> 的说说写在深夜，你的文字常在夜里悄悄生长。<em>夜深人静时的心事，往往最真。</em>最常落笔的时刻是${peakLabel}（${peakCount} 条）。`
  } else if (s.dawnRatio >= 0.3) {
    text = `你是被晨光叫醒的记录者——${scope}有 <em>${dawnPct}%</em> 的说说诞生在清晨（6 点到 10 点）。<em>第一缕光里，藏着你对新一天的期待。</em>最常落笔的时刻是${peakLabel}（${peakCount} 条）。`
  } else if (peakRatio >= 0.13 && peakCount >= 10) {
    text = `你的记录有一个悄悄偏爱的时间——${peakLabel}（<em>${peakCount}</em> 条，占 ${peakPct}%）。<em>那些准点冒出的心情，大概是习惯，也是仪式。</em>`
  } else {
    text = `你的表达不挑时辰，白天黑夜都认真记录。最常落笔的时刻是${peakLabel}（${peakCount} 条）。<em>无论何时动笔，都是对生活的回应。</em>`
  }
  return {
    id: 'night',
    num: '§ 08',
    title: '时辰的偏爱',
    text,
    accent: `最爱 ${peakLabel}`,
    data: { hourCounts, nightRatio: s.nightRatio, dawnRatio: s.dawnRatio, peakHour }
  }
}

/** § 09 互动总量 */
function describeInteractions(s: AnnualStats): ReportChapter {
  const likes = s.totalLikes
  const comments = s.totalComments
  const hasLikes = likes > 0
  const scope = s.year === 'all' ? '这些说说' : `${s.year} 年的说说`
  let text: string
  if (comments === 0 && !hasLikes) {
    text = `${scope}几乎没有留下互动，但安静不表示没人认真看过。<em>被记得，比被点赞更重要。</em>`
  } else if (!hasLikes) {
    text = `${scope}共收到了 <em>${comments.toLocaleString()}</em> 条评论。<em>每一次回应，都是隔空的一次点头。</em>`
  } else if (likes >= 1000 || comments >= 1000) {
    text = `${scope}累计收到 <em>${likes.toLocaleString()}</em> 次点赞、<em>${comments.toLocaleString()}</em> 条评论。你随手写下的日常，曾在很多人的屏幕上停留。`
  } else {
    text = `${scope}共收获了 <em>${likes.toLocaleString()}</em> 次点赞与 <em>${comments.toLocaleString()}</em> 条评论。<em>每一次回应，都是隔空的一次点头。</em>`
  }
  const cells: { label: string; value: number }[] = [
    { label: '总评论', value: comments },
    { label: '单条最高评', value: s.maxComments }
  ]
  if (hasLikes) {
    cells.unshift({ label: '总点赞', value: likes })
    cells.push({ label: '单条最高赞', value: s.maxLikes })
  }
  return {
    id: 'interactions',
    num: '§ 09',
    title: '互动总量',
    text,
    accent: `${(comments + likes).toLocaleString()} 次`,
    data: { cells }
  }
}

/** § 10 互动高光（加载全量后优先用带完整正文的说说） */
function describeHighlight(s: AnnualStats, d: AnnualDetail): ReportChapter {
  const like = (d.loaded && d.topLikePost) ? d.topLikePost : s.topLike
  const comment = (d.loaded && d.topCommentPost) ? d.topCommentPost : s.topComment
  const topLikes = like ? like.likeCount : 0
  const topComments = comment ? comment.commentCount : 0
  const scope = s.year === 'all' ? '' : `${s.year} 年`
  let text: string
  if (topLikes >= 100) {
    text = `${scope ? `${scope}，` : ''}你有一条被 <em>${topLikes}</em> 次喜欢的说说——原来你的日常，有这么多人一直在悄悄共鸣。<em>被喜欢的感觉，应该很暖吧。</em>`
  } else if (topLikes >= 10 && topComments >= 5) {
    text = `${scope ? `${scope}，` : ''}你最有话题的一条说说，收获了 <em>${topLikes} 次喜欢</em>、${topComments} 条评论。那些愿意停下来与你说话的人，都值得被记住。`
  } else if (topLikes >= 10) {
    text = `${scope ? `${scope}，` : ''}你收到过最多的一次是 <em>${topLikes} 次喜欢</em>。无需太多，被记住的瞬间本身就是礼物。`
  } else if (topComments > 0) {
    text = `${scope ? `${scope}，` : ''}虽然少有人按下喜欢，但有人愿意在你的说说下留言——最多的一条收到 <em>${topComments}</em> 条评论。<em>那些回应，是真实发生过的对话。</em>`
  } else if (topLikes > 0) {
    text = `${scope ? `${scope}，` : ''}你的说说曾被 <em>${topLikes}</em> 次喜欢。<em>每一次小小的回应，都是隔空的点头。</em>`
  } else {
    text = `${scope ? `${scope}的` : ''}说说几乎没有留下互动，但这并不妨碍它们的珍贵——<em>有些记录没有掌声，却忠实地替你把日子过了两遍。</em>`
  }
  return {
    id: 'highlight',
    num: '§ 10',
    title: '互动高光',
    text,
    accent: Math.max(topLikes, topComments) > 0 ? `最多 ${Math.max(topLikes, topComments)}` : '安静记录',
    data: { topLike: like, topComment: comment }
  }
}

/** § 11 评论区（评论 / 回复 / 本人自评 / 最热闹的一条与评论摘录） */
function describeComments(s: AnnualStats, d: AnnualDetail): ReportChapter {
  const top = d.commentCount || 0
  const replies = d.replyCount || 0
  const ownerTop = d.ownerCommentCount || 0
  const ownerReply = d.ownerReplyCount || 0
  const owner = ownerTop + ownerReply
  const post = d.topCommentPost || null
  const others = (d.topCommenters || []).slice(0, 5)
  const cells = top + replies > 0 ? [
    { label: '收到评论', value: top },
    { label: '二级回复', value: replies },
    { label: '你的补充', value: owner }
  ] : []
  const data = { cells, post, topCommenters: others }
  if (!d.loaded) {
    return {
      id: 'comments',
      title: '评论区',
      text: '正在翻阅这些年的评论区……',
      data
    }
  }
  const scope = s.year === 'all' ? '这些年' : `${s.year} 年`
  if (top + replies === 0) {
    return {
      id: 'comments',
      title: '评论区',
      text: `${scope}的说说下面安安静静的——没有留下评论或回复。<em>有些记录不需要回应，写给当时的自己就够了。</em>`,
      accent: '安静',
      data
    }
  }
  let text = `${scope}的说说一共收到 <em>${top.toLocaleString()}</em> 条评论`
  if (replies > 0) text += `和 <em>${replies.toLocaleString()}</em> 条回复`
  text += '。'
  if (owner > 0) {
    text += `其中 <em>${owner.toLocaleString()}</em> 条是你自己的补充——原来最常接住你话的人，常常是你自己。`
  }
  const totalPosts = s.totalMessages || d.totalMessages || 0
  const withC = d.postsWithComments || 0
  if (totalPosts > 0 && withC > 0 && withC < totalPosts) {
    text += `<br>${totalPosts.toLocaleString()} 条说说里，有 ${withC.toLocaleString()} 条等来了留言，其余 ${(totalPosts - withC).toLocaleString()} 条安静地待着。`
  } else if (totalPosts > 0 && withC >= totalPosts) {
    text += '<br>每一条说说下面，都有人留下过回应。'
  }
  if (others.length && others[0].count > 0) {
    text += `<br>除你之外，来得最勤的是「<em>${escHtml(others[0].name)}</em>」，留下了 ${others[0].count.toLocaleString()} 条评论。`
  }
  if (post && post.commentCount > 0) {
    const excerpt = clipText(cleanPlain(post.title), 30)
    text += `<br>最热闹的一条收到 <em>${post.commentCount}</em> 条评论${excerpt ? `，写的是「${escHtml(excerpt)}」` : ''}。`
  }
  return {
    id: 'comments',
    title: '评论区',
    text,
    accent: replies > 0
      ? `评论 ${top.toLocaleString()} · 回复 ${replies.toLocaleString()}`
      : `${top.toLocaleString()} 条评论`,
    data
  }
}

/** § 11 最长的一条（原“年度金句”） */
function describeQuote(s: AnnualStats, d: AnnualDetail): ReportChapter {
  const detailLongest = d.longestContent
  const fallback = s.longestTitle
  let longest: { text: string; time: string; tid?: string | number; year?: number } | null = null
  if (detailLongest && detailLongest.text) {
    longest = detailLongest
  } else if (fallback && fallback.title) {
    const cleaned = cleanPlain(fallback.title)
    if (cleaned) {
      longest = {
        text: cleaned,
        time: fallback.time,
        tid: fallback.tid,
        year: parseTime(fallback.time)?.getFullYear()
      }
    }
  }
  if (!longest || !longest.text) {
    return {
      id: 'quote',
      num: '§ 11',
      title: '最长的一条',
      text: '你似乎不擅长长文，更爱用只言片语表达。<em>短句有短句的浪漫。</em>'
    }
  }
  const textClean = cleanPlain(longest.text)
  const len = countChars(textClean)
  const dateStr = fmtDate(parseTime(longest.time), longest.time || '')
  const shortDate = fmtShortDate(longest.time)
  const scope = s.year === 'all' ? '这些年里，' : `${s.year} 年，`
  let intro: string
  if (len >= 500) {
    intro = `${scope}你写得最长的一条写在 ${dateStr}，整整 <em>${len}</em> 个字。那天的你，一定有太多想说的话。`
  } else if (len >= 100) {
    intro = `${scope}你写得最长的一条写在 ${dateStr}，共 <em>${len}</em> 个字。`
  } else {
    intro = `${scope}你写得最长的一条写在 ${dateStr}，只有 <em>${len}</em> 个字——简短，却也是当时最完整的表达。`
  }
  return {
    id: 'quote',
    num: '§ 11',
    title: '最长的一条',
    text: intro,
    accent: `${len} 字${shortDate ? ` · ${shortDate}` : ''}`,
    data: {
      longest: {
        ...longest,
        text: textClean,
        length: len
      }
    }
  }
}

/** § 12 文字累积（优先使用全量正文，加载前退回索引估算） */
function describeWriting(s: AnnualStats, d: AnnualDetail): ReportChapter {
  const total = s.totalMessages
  const chars = d.loaded ? d.totalChars : s.totalChars
  const avg = total ? Math.round(chars / total) : 0
  const scope = scopeLabel(s)
  let text: string
  if (total === 0) {
    text = '文字档案暂时空白——<em>等第一条说说落下，这里就会开始生长。</em>'
  } else if (chars === 0) {
    text = `${scope}的说说里没有留下文字，也许你更习惯用图片记下日子。<em>形式不同，珍重相同。</em>`
  } else if (chars >= 10000) {
    text = `${scope}，你在说说里写下了约 <em>${(chars / 10000).toFixed(1)} 万字</em>，平均每条 ${avg} 字，最长的一条有 ${d.loaded ? d.longestLength : Math.max(0, s.longestTitle?.title.length || 0)} 字。这些字，都是你认真生活过的证据。`
  } else if (chars >= 1000) {
    text = `${scope}，你的说说累计约 <em>${chars.toLocaleString()}</em> 字，平均每条 ${avg} 字。字不在多，每一句都是当时的真心。`
  } else {
    text = `${scope}，你的说说累计约 <em>${chars.toLocaleString()}</em> 字，平均每条 ${avg} 字。<em>字不在多，句句是真。</em>`
  }
  const cells: { label: string; value: number }[] = [
    { label: '累计字数', value: chars },
    { label: '平均每条', value: avg }
  ]
  if (d.loaded) cells.push({ label: '最长一条', value: d.longestLength })
  return {
    id: 'writing',
    num: '§ 12',
    title: '文字累积',
    text,
    accent: `${chars.toLocaleString()} 字`,
    data: { cells }
  }
}

/** § 13 内容构成（带图 / 带视频 / 转发 / 纯文字） */
function describeMix(s: AnnualStats, d: AnnualDetail): ReportChapter {
  const total = s.totalMessages
  const imageCount = d.loaded ? d.imageMessageCount : s.imagePosts
  const videoCount = d.loaded ? d.videoMessageCount : 0
  const repostCount = d.loaded ? d.repostCount : 0
  const pureTextCount = d.loaded ? d.pureTextCount : Math.max(0, total - s.imagePosts)
  const totalImages = d.loaded && d.totalImageCount != null ? d.totalImageCount : s.messageImages
  const imageOnlyCount = d.loaded ? (d.imageOnlyCount || 0) : 0
  const pct = (n: number) => (total ? Math.round((n / total) * 100) : 0)
  const groups = [
    { label: '带图说说', value: imageCount, pct: pct(imageCount) },
    { label: '纯文字说说', value: pureTextCount, pct: pct(pureTextCount) },
    { label: '转发说说', value: repostCount, pct: pct(repostCount) },
    { label: '带视频说说', value: videoCount, pct: pct(videoCount) }
  ]
  const scope = scopeLabel(s)
  let text: string
  if (total === 0) {
    text = '还没有内容可以拆解——<em>故事正在等待第一笔。</em>'
  } else if (!d.loaded) {
    text = `${scope}，你留下了 <em>${total}</em> 条说说，其中 <em>${imageCount}</em> 条带着图片。完整的图文、视频与转发构成正在整理中……`
  } else if (imageCount === 0 && videoCount === 0 && repostCount === 0) {
    text = `${scope}的 <em>${total}</em> 条说说全是纯文字。<em>没有配图，文字就是全部的现场。</em>`
  } else {
    text = `${scope}的 <em>${total}</em> 条说说里，<em>${imageCount}</em> 条带图、<em>${videoCount}</em> 条带视频、<em>${repostCount}</em> 条是转发，另有 <em>${pureTextCount}</em> 条是纯文字。`
    if (totalImages > 0) {
      const avgImg = imageCount > 0 ? (totalImages / imageCount).toFixed(1) : '0'
      text += `<br>带图的说说一共装了 <em>${totalImages.toLocaleString()}</em> 张图片，平均每条 ${avgImg} 张`
      text += imageOnlyCount > 0 ? `；其中 <em>${imageOnlyCount}</em> 条只发了图、一个字也没写。` : '。'
    }
    text += '<br><em>文字、照片和别人的故事，拼成了你的时间线。</em>'
  }
  return {
    id: 'mix',
    num: '§ 13',
    title: '记录的样子',
    text,
    accent: total > 0 ? `${imageCount} 条带图` : '',
    data: { groups: total > 0 && d.loaded ? groups : (total > 0 ? groups.slice(0, 2).filter(g => g.value > 0) : []) }
  }
}

/** 常聊的主题（有命中时才出现） */
function describeThemes(s: AnnualStats, d: AnnualDetail): ReportChapter | null {
  const themes = (d.themes || []).filter(t => t.value > 0)
  if (!d.loaded || !themes.length) return null
  const top = themes.slice(0, 6)
  const scope = s.year === 'all' ? '这些年' : `${s.year} 年`
  const first = top[0]
  const second = top[1]
  const third = top[2]
  let text = `${scope}的文字里，最常出现的主题是「<em>${escHtml(first.label)}</em>」——有 ${first.value.toLocaleString()} 条说说提到了它`
  if (second) text += `；其次是「${escHtml(second.label)}」（${second.value} 条）`
  if (third) text += `和「${escHtml(third.label)}」（${third.value} 条）`
  text += '。'
  const totalPosts = d.totalMessages || s.totalMessages || 0
  if (first.value >= Math.max(3, Math.round(totalPosts * 0.15))) {
    text += '<em>那些反复出现的字眼，悄悄标出了那段日子的重心。</em>'
  } else {
    text += '<em>你聊过的事很多，生活没有被某一个词概括。</em>'
  }
  return {
    id: 'themes',
    title: '常聊的主题',
    text,
    accent: `${first.label} · ${first.value} 条`,
    data: { themes: top }
  }
}

/** 记录的设备（有 source_name 时出现） */
function describeDevices(s: AnnualStats, d: AnnualDetail): ReportChapter | null {
  const devices = (d.devices || []).filter(x => x.value > 0)
  if (!d.loaded || !devices.length) return null
  const scope = s.year === 'all' ? '这些年' : `${s.year} 年`
  const top = devices[0]
  const second = devices[1]
  const count = d.deviceCount || devices.length
  const sourced = d.sourcedCount || devices.reduce((a, b) => a + b.value, 0)
  let text = `${scope}有 <em>${sourced.toLocaleString()}</em> 条说说带着发布来源，来自 <em>${count}</em> 台设备。陪你最久的是「<em>${escHtml(top.label)}</em>」，有 ${top.value.toLocaleString()} 条说说来自它`
  if (second) text += `；其次是「${escHtml(second.label)}」（${second.value} 条）`
  text += '。'
  if (d.firstDevice && d.latestDevice && d.firstDevice !== d.latestDevice) {
    text += `<br>带来源的记录里，最早的来自「${escHtml(d.firstDevice)}」，最近的来自「${escHtml(d.latestDevice)}」——换过的设备，也记下了时间。`
  } else if (d.latestDevice) {
    text += `<br>带来源的记录里，最近的来自「${escHtml(d.latestDevice)}」。`
  }
  return {
    id: 'devices',
    title: '记录的设备',
    text,
    accent: `${count} 台设备`,
    data: {
      cells: [
        { label: '用过的设备', value: count },
        { label: '带来源的说说', value: sourced },
        { label: '最多设备记录', value: top.value }
      ],
      groups: devices.slice(0, 6)
    }
  }
}

/** 日志与长文（有日志时出现） */
function describeBlogs(s: AnnualStats, d: AnnualDetail): ReportChapter | null {
  const count = d.blogCount || 0
  if (!d.loaded || count === 0) return null
  const chars = d.blogChars || 0
  const topBlogs = d.topBlogs || []
  const longest = topBlogs[0] || null
  const scope = s.year === 'all' ? '这些年' : `${s.year} 年`
  let text = `${scope}，除了说说，你还写过 <em>${count}</em> 篇日志${chars > 0 ? `，累计约 <em>${chars.toLocaleString()}</em> 字` : ''}。`
  if (longest) {
    text += `最长的一篇是《<em>${escHtml(longest.title || '无标题')}</em>》${longest.chars > 0 ? `，有 ${longest.chars.toLocaleString()} 字` : ''}`
    const cats = d.blogCategories || []
    if (cats.length && cats[0].value > 0) {
      text += `；写得最多的是「${escHtml(cats[0].label)}」（${cats[0].value} 篇）。`
    } else {
      text += '。'
    }
  }
  if (s.year === 'all') {
    const firstTime = (d.firstBlogTime || '').slice(0, 7)
    const lastTime = (d.lastBlogTime || '').slice(0, 7)
    if (firstTime && lastTime && firstTime !== lastTime) {
      text += `<br>从 ${firstTime} 到 ${lastTime}，长文和短句一起，拼成了更完整的你。`
    } else if (firstTime) {
      text += `<br>日志停在 ${firstTime}，那些认真写下的长文，也值得被重新翻开。`
    }
  }
  return {
    id: 'blogs',
    title: '日志与长文',
    text,
    accent: `${count} 篇${chars > 0 ? ` · ${chars.toLocaleString()} 字` : ''}`,
    data: {
      cells: [
        { label: '日志篇数', value: count },
        ...(chars > 0 ? [{ label: '累计字数', value: chars }] : []),
        ...(longest && longest.chars > 0 ? [{ label: '最长一篇', value: longest.chars }] : [])
      ],
      topBlogs: topBlogs.slice(0, 3)
    }
  }
}

/** § 14 影像档案 */
function describeAlbum(s: AnnualStats): ReportChapter {
  const photos = s.totalPhotos
  const albums = s.albumCount
  const albumsText = albums > 0 ? `${albums} 个相册` : '相册'
  const topAlbum = s.topAlbums[0]
  const topAlbumName = topAlbum ? escHtml(topAlbum.name || '(未命名相册)') : ''
  let text: string
  let accent: string
  if (s.year === 'all') {
    if (photos >= 1000) {
      text = `你用 <em>${photos.toLocaleString()}</em> 张照片，收进了生活里闪光的瞬间。${topAlbum ? `其中「${topAlbumName}」相册装了最多回忆（${topAlbum.photoCount} 张）。` : ''}<em>影像不会说话，却替你把日子记得清清楚楚。</em>`
    } else if (photos >= 100) {
      text = `<em>${photos}</em> 张照片，${albumsText}。按下快门的每一次，都是你不舍得忘记的一刻。${topAlbum ? `最多的是「${topAlbumName}」，有 ${topAlbum.photoCount} 张。` : ''}`
    } else if (photos > 0) {
      text = `你有 <em>${photos}</em> 张照片收藏在${albums > 0 ? ` ${albums} 个相册` : '这里'}里。不多，但每一张都值得被好好对待。`
    } else if (s.messageImages > 0) {
      text = `相册档案暂时空白，但你在说说里留下了 <em>${s.messageImages}</em> 张配图。<em>影像不一定都在相册里。</em>`
    } else {
      text = '影像档案暂时空白——也许你更习惯用文字记下日子。<em>形式不同，珍重相同。</em>'
    }
    accent = photos > 0 ? `${photos.toLocaleString()} 张` : `${s.messageImages} 张配图`
  } else {
    if (photos > 0) {
      text = `${s.year} 年新建了 ${albums > 0 ? albumsText : '相册'}，收进了 <em>${photos}</em> 张照片。${topAlbum ? `其中「${topAlbumName}」最多，有 ${topAlbum.photoCount} 张。` : ''}${s.messageImages > 0 ? `此外，你在说说里还留下了 ${s.messageImages} 张配图。` : ''}`
      accent = `${photos.toLocaleString()} 张`
    } else if (s.messageImages > 0) {
      text = `${s.year} 年没有新建相册，但你在说说里留下了 <em>${s.messageImages}</em> 张配图。<em>影像不一定都在相册里。</em>`
      accent = `${s.messageImages} 张配图`
    } else {
      text = `${s.year} 年的影像档案暂时空白——也许你更习惯用文字记下日子。<em>形式不同，珍重相同。</em>`
      accent = '0 张'
    }
  }
  return {
    id: 'album',
    num: '§ 14',
    title: '影像档案',
    text,
    accent,
    data: { totalPhotos: photos, topAlbums: s.topAlbums, messageImages: s.messageImages }
  }
}

/** § 15 访客足迹 */
function describeVisitors(s: AnnualStats): ReportChapter {
  const total = s.visitorsTotal
  const scope = s.year === 'all' ? '' : `${s.year} 年，`
  if (total === 0) {
    return {
      id: 'visitors',
      num: '§ 15',
      title: '访客足迹',
      text: `${scope}访客记录还不多——也许你的空间安静，但安静有时也是一种偏爱。<em>来过的人，都被记住了。</em>`,
      accent: '0 人次',
      data: { cells: [{ label: '访客总人次', value: 0 }], topVisitors: [], yearCounts: s.visitorYearCounts }
    }
  }
  const tv = s.topVisitor
  let text: string
  if (tv && tv.count >= 5) {
    text = `${scope}共有 <em>${total.toLocaleString()}</em> 人次到访，来自 <em>${s.uniqueVisitors}</em> 位访客。「<em>${escHtml(tv.name)}</em>」是最常来看你的人，出现了 <em>${tv.count}</em> 次。<em>有些人嘴上不说，却一直在悄悄关注你。</em>`
  } else if (tv) {
    text = `${scope}共有 <em>${total.toLocaleString()}</em> 人次到访，来自 <em>${s.uniqueVisitors}</em> 位访客。「${escHtml(tv.name)}」来过 ${tv.count} 次，是与你最有默契的访客。`
  } else {
    text = `${scope}共有 <em>${total.toLocaleString()}</em> 人次到访过你的空间。<em>每一次来访，都是一次无声的惦记。</em>`
  }
  return {
    id: 'visitors',
    num: '§ 15',
    title: '访客足迹',
    text,
    accent: `${total.toLocaleString()} 人次`,
    data: {
      cells: [
        { label: '访客总人次', value: total },
        { label: '访客人数', value: s.uniqueVisitors }
      ],
      topVisitor: tv,
      topVisitors: s.topVisitors,
      yearCounts: s.visitorYearCounts
    }
  }
}

/** § 16 好友分布 */
function describeFriendDist(s: AnnualStats): ReportChapter {
  const groups = s.friendGroupCounts
  const total = s.friendTotal
  if (!groups.length) {
    if (s.year !== 'all' && s.allFriendTotal > 0) {
      return {
        id: 'friend-dist',
        num: '§ 16',
        title: '好友分布',
        text: `${s.year} 年没有新加入的好友。老朋友还在，<em>陪伴不一定需要新的名字。</em>`,
        accent: '0 位新增',
        data: { groups: [] }
      }
    }
    return {
      id: 'friend-dist',
      num: '§ 16',
      title: '好友分布',
      text: '好友档案还空着——<em>真正的朋友，不需要被数据证明。</em>',
      accent: '0 位',
      data: { groups: [] }
    }
  }
  const top = groups[0]
  let text: string
  if (s.year === 'all') {
    if (total >= 100) {
      text = `你的 <em>${total}</em> 位好友，分布在 ${groups.length} 个分组里。「${escHtml(top.label)}」人最多，有 ${top.value} 位。${s.careFriends > 0 ? `其中 ${s.careFriends} 位在「特别关心」里。` : ''}<em>圈子有大有小，真心最要紧。</em>`
    } else {
      text = `你有 <em>${total}</em> 位好友，分成了 ${groups.length} 个分组。「${escHtml(top.label)}」是最大的一群（${top.value} 人）。${s.careFriends > 0 ? `其中 ${s.careFriends} 位在「特别关心」里。` : ''}`
    }
  } else {
    text = `${s.year} 年，你新认识了 <em>${total}</em> 位朋友，分布在 ${groups.length} 个分组里。「${escHtml(top.label)}」人最多，有 ${top.value} 位。${s.careFriends > 0 ? `其中 ${s.careFriends} 位被你放进了「特别关心」。` : ''}<em>新的名字，也是新的故事。</em>`
  }
  return {
    id: 'friend-dist',
    num: '§ 16',
    title: '好友分布',
    text,
    accent: s.year === 'all' ? `${total} 位` : `+${total} 位`,
    data: { groups }
  }
}

/** § 17 人物志 */
function describePeople(s: AnnualStats, d: AnnualDetail): ReportChapter {
  const total = s.friendTotal
  const first = s.earliestFriend
  const intimacy = s.topIntimacyFriend
  const hasDetailPeople = !!((d.topCommenter && d.topCommenter.count > 0) || (d.topLiker && d.topLiker.count > 0))
  const interactor = d.topInteractor
  const commentRank: PersonCount[] = (d.topCommenters && d.topCommenters.length)
    ? d.topCommenters
    : (d.topCommenter && d.topCommenter.count > 0 ? [d.topCommenter] : [])
  const likeRank: PersonCount[] = (d.topLikers && d.topLikers.length)
    ? d.topLikers
    : (d.topLiker && d.topLiker.count > 0 ? [d.topLiker] : [])
  const hasRank = commentRank.length > 0 || likeRank.length > 0
  const scopeLabelText = s.year === 'all' ? '这些年来' : `${s.year} 年`
  if (total === 0 && !hasDetailPeople && !hasRank && !interactor) {
    const text = s.year !== 'all' && s.allFriendTotal > 0
      ? `${s.year} 年没有新增好友，说说的互动里也没有留下新的名字——<em>没关系，真正的朋友不需要被数据证明。</em>`
      : `${scopeLabelText}，好友档案里没有新的记录——<em>没关系，真正的朋友不需要被数据证明。</em>`
    return { id: 'people', num: '§ 17', title: '人物志', text, data: { total, lines: [], commentRank, likeRank } }
  }
  let intro: string
  if (s.year === 'all') {
    if (total >= 100) intro = `你的好友列表里有 <em>${total}</em> 位朋友。人来人往，留下的都是缘分。`
    else if (total >= 10) intro = `<em>${total}</em> 位好友，陪你走过或长或短的路。`
    else if (total > 0) intro = `有 <em>${total}</em> 位朋友在你的档案里。`
    else intro = '好友列表暂时空白，但在说说的互动里，我们记住了一些名字。'
  } else {
    if (total > 0) intro = `${s.year} 年，你的好友列表里新加入了 <em>${total}</em> 位朋友。`
    else intro = `${s.year} 年没有新增好友，但在说说的互动里，我们记住了一些名字。`
  }

  const lines: { key: string; label: string; text: string; note: string; status: string }[] = []
  // 最早认识的好友（all = 全局最早；单年 = 该年最早加入）
  if (first) {
    const fname = (first.remark || first.name || '').trim() || `好友 ${first.uin}`
    const stillFriend = !(first.deleted === true || first.isFriend === false)
    const when = first.addFriendTime
      ? new Date(first.addFriendTime * 1000).toLocaleDateString('zh-CN')
      : ''
    lines.push({
      key: 'first',
      label: s.year === 'all' ? '最早认识' : '这一年最早认识',
      text: `「${fname}」`,
      note: when ? `（${when}）` : '',
      status: stillFriend ? '如今仍在你的好友列表里' : '如今已不在你的好友列表'
    })
  }
  // 最常评论 / 最常点赞（全量互动统计；未加载时回退到综合互动者 / 亲密度）
  if (d.topCommenter && d.topCommenter.count > 0) {
    lines.push({
      key: 'commenter',
      label: s.year === 'all' ? '最常评论' : '这一年最常评论',
      text: `「${d.topCommenter.name}」`,
      note: `在你的说说下留下了 ${d.topCommenter.count} 条评论`,
      status: ''
    })
  }
  if (d.topLiker && d.topLiker.count > 0) {
    lines.push({
      key: 'liker',
      label: s.year === 'all' ? '最常点赞' : '这一年最常点赞',
      text: `「${d.topLiker.name}」`,
      note: `为你的说说点过 ${d.topLiker.count} 次赞`,
      status: ''
    })
  }
  if (!hasDetailPeople) {
    if (interactor && interactor.count >= 1) {
      lines.push({
        key: 'talk',
        label: s.year === 'all' ? '常来聊天' : '这一年常来聊天',
        text: `「${interactor.name}」`,
        note: `在你的说说里出现过 ${interactor.count} 次`,
        status: ''
      })
    } else if (intimacy) {
      const iname = (intimacy.remark || intimacy.name || '').trim() || `好友 ${intimacy.uin}`
      lines.push({
        key: 'intimacy',
        label: '亲密度最高',
        text: `「${iname}」`,
        note: `亲密度 ${intimacy.intimacyScore}`,
        status: intimacy.care ? '特别关心' : ''
      })
    }
  } else if (intimacy) {
    const sameAsFirst = first && String(first.uin) === String(intimacy.uin)
    if (!sameAsFirst) {
      const iname = (intimacy.remark || intimacy.name || '').trim() || `好友 ${intimacy.uin}`
      lines.push({
        key: 'intimacy',
        label: '亲密度最高',
        text: `「${iname}」`,
        note: `亲密度 ${intimacy.intimacyScore}`,
        status: intimacy.care ? '特别关心' : ''
      })
    }
  }

  const text = intro
  return {
    id: 'people',
    num: '§ 17',
    title: '人物志',
    text,
    accent: total > 0 ? `${total} 位` : '互动里的人',
    data: { total, lines, commentRank, likeRank }
  }
}

/** § 18 去过的地方（有地点数据时才出现） */
function describePlaces(s: AnnualStats, d: AnnualDetail): ReportChapter | null {
  if (!d.loaded || d.locationCount === 0 || !d.topLocations.length) return null
  const top = d.topLocations[0]
  const scope = s.year === 'all' ? '这些年' : `${s.year} 年`
  let text = `${scope}里，你在 <em>${d.locationCount}</em> 条说说中标记了地点，一共留下 <em>${d.uniqueLocations}</em> 个不同的地方。`
  if (top) {
    text += `最常出现的是「<em>${escHtml(top.label)}</em>」，有 ${top.value} 次。`
  }
  text += '<em>走过的路，都替你记得。</em>'
  return {
    id: 'places',
    num: '§ 18',
    title: '去过的地方',
    text,
    accent: `${d.uniqueLocations} 个地方`,
    data: { groups: d.topLocations }
  }
}

/** § 19 特别的日子（按主题识别：生日 / 跨年 / 节日 / 大事 / 旅行） */
function describeSpecialDay(s: AnnualStats, d: AnnualDetail): ReportChapter {
  if (!d.loaded) {
    return {
      id: 'special',
      num: '§ 19',
      title: '特别的日子',
      text: '正在翻找那些特别的日子……'
    }
  }
  const days = d.specialDays
  const scope = s.year === 'all' ? '这些年' : `${s.year} 年`
  if (!days.length) {
    return {
      id: 'special',
      num: '§ 19',
      title: '特别的日子',
      text: `${scope}，存档里没有发现特别的标注——也许你更习惯把那些日子过在心里。<em>没被记录的热闹，也值得被记得。</em>`
    }
  }
  const labels = days.map(x => x.label).join('、')
  const text = `${scope}，我们从文字里认出了 <em>${days.length}</em> 个特别的日子（${escHtml(labels)}）。<br>画面里的这些片段，也许你早已忘了，但档案替你留着。`
  return {
    id: 'special',
    num: '§ 19',
    title: '特别的日子',
    text,
    accent: `${days.length} 个`,
    data: { days }
  }
}

/** § 20 年度词 */
function describeWord(s: AnnualStats, d: AnnualDetail): ReportChapter {
  if (!d.loaded) {
    return { id: 'word', num: '§ 20', title: '年度词', text: '正在整理文字里的高频词……', data: { words: [] } }
  }
  const words = d.words
  if (!words.length) {
    return { id: 'word', num: '§ 20', title: '年度词', text: '你的表达自由而散漫，不轻易被某个词概括。<em>这样也很好。</em>', data: { words: [] } }
  }
  const top = words[0]
  const rest = words.slice(1, 5).map(w => escHtml(w.word))
  const scope = s.year === 'all' ? '这些年' : `${s.year} 年`
  let text = `${scope}，「<em>${escHtml(top.word)}</em>」是你提起最多的字眼，出现在 <em>${top.count}</em> 条说说里。`
  if (rest.length) text += `紧随其后的还有：${rest.join(' · ')}。`
  text += '<em>原来这些，一直住在你的心里。</em>'
  return {
    id: 'word',
    num: '§ 20',
    title: '年度词',
    text,
    accent: top.word,
    data: { words }
  }
}

/** § 21 结语 */
function describeConclusion(s: AnnualStats, d: AnnualDetail): ReportChapter {
  const total = s.totalMessages
  const night = s.nightRatio
  const likes = s.totalLikes
  const scope = s.year === 'all' ? '全部年度' : `${s.year} 年`
  let mid: string
  if (total === 0) {
    mid = ''
  } else if (night >= 0.4) {
    mid = '夜里的你，说了很多温柔的话'
  } else if (total >= 500) {
    mid = '你一直勤勉地记录着生活'
  } else if (likes >= 20) {
    mid = '你的表达曾被许多人悄悄接住'
  } else {
    mid = '你安静而认真地过着自己的日子'
  }
  const topWord = d.loaded && d.words.length ? d.words[0].word : ''
  let text: string
  if (total === 0) {
    text = '档案虽空，生活却从未停笔。<em>愿你从今天起，把值得的瞬间，都存进这座档案馆。</em>'
  } else if (s.year === 'all') {
    const range = s.spanYears >= 2 && s.firstYear && s.lastYear
      ? `从 ${s.firstYear} 到 ${s.lastYear}，`
      : ''
    text = `${mid}。${range}每一段文字、每一张照片，都被好好收进了这座档案馆。<em>愿往后的日子，故事继续，档案继续增厚。</em>`
  } else {
    text = `${s.year} 年，${mid}。${total} 条说说、${s.activeDays} 个记录日、${s.messageImages} 张配图，都被好好收进了这座档案馆。<em>愿来年，你的故事继续。</em>`
  }
  const blogCount = s.moduleCounts.find(m => m.label === '日志')?.value || 0
  const summaryItems = [
    { label: '说说', value: total },
    { label: '配图', value: s.messageImages },
    { label: '照片', value: s.totalPhotos },
    { label: '获赞', value: s.totalLikes },
    { label: '评论', value: s.totalComments },
    { label: '日志', value: blogCount },
    { label: '好友', value: s.friendTotal },
    { label: '访客', value: s.visitorsTotal }
  ].filter(x => x.value > 0)
  return {
    id: 'conclusion',
    num: '§ 21',
    title: '结语',
    text,
    accent: `${scope} · ${total.toLocaleString()} 条`,
    data: {
      summary: {
        scope,
        items: summaryItems,
        topWord,
        signature: s.nickname || ''
      }
    }
  }
}

/* ==================== 聚合与主 composable ==================== */

/** 按年度过滤的通用计数（数据项需含 time 字段，'YYYY-MM-DD…'） */
function countByYear(arr: { time?: string }[], year: number | 'all'): number {
  if (year === 'all') return arr.length
  const p = String(year)
  return arr.filter(x => (x.time || '').startsWith(p)).length
}

export function aggregateIndex(input: {
  messages: MessageIndex[]
  albums: AlbumIndex[]
  friends: FriendIndex[]
  visitors: VisitorIndex[]
  favorites: { time?: string }[]
  shares: { time?: string }[]
  videos: { time?: string }[]
  blogs: { time?: string }[]
  diaries: { time?: string }[]
  boards: { time?: string }[]
  year: number | 'all'
  nickname: string
  uin: string
}): AnnualStats {
  const { messages, albums, friends, visitors, favorites, shares, videos, blogs, diaries, boards, year, nickname, uin } = input
  const index = messages
  const albumIndex = albums
  const friendIndex = friends
  // 按年份过滤
  const filtered = year === 'all' ? index : index.filter(m => (m.time || '').startsWith(String(year)))

  // 排序（时间升序，取最早/最晚）
  const sorted = [...filtered].sort((a, b) => (a.time || '').localeCompare(b.time || ''))

  // 全量年份分布（用于年份切换、全年图表与单年对比）
  const allYearMap = new Map<number, number>()
  for (const m of index) {
    const d = parseTime(m.time)
    if (!d) continue
    const y = d.getFullYear()
    allYearMap.set(y, (allYearMap.get(y) || 0) + 1)
  }
  const allYearCounts = Array.from(allYearMap.entries())
    .map(([y, count]) => ({ year: y, count }))
    .sort((a, b) => a.year - b.year)
  const allYears = allYearCounts.map(x => x.year)
  const allTotalMessages = allYearCounts.reduce((sum, x) => sum + x.count, 0)
  const topYear = allYearCounts.length
    ? allYearCounts.reduce((a, b) => (b.count > a.count ? b : a))
    : null

  // 年度统计
  const yearMap = new Map<number, number>()
  // 月度统计（1-12）
  const monthCounts = Array(12).fill(0)
  // 时段统计（0-23）
  const hourCounts = Array(24).fill(0)
  // 星期统计（0=周一 … 6=周日）
  const weekdayCounts = Array(7).fill(0)
  const dayTimestamps = new Set<number>()
  let totalMessages = 0
  let messageImages = 0
  let imagePosts = 0

  for (const m of filtered) {
    const d = parseTime(m.time)
    if (!d) continue
    totalMessages++
    const y = d.getFullYear()
    yearMap.set(y, (yearMap.get(y) || 0) + 1)
    monthCounts[d.getMonth()]++
    hourCounts[d.getHours()]++
    weekdayCounts[(d.getDay() + 6) % 7]++
    dayTimestamps.add(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))
    messageImages += m.imgCount || 0
    if ((m.imgCount || 0) > 0) imagePosts++
  }

  const yearCounts = Array.from(yearMap.entries())
    .map(([y, count]) => ({ year: y, count }))
    .sort((a, b) => a.year - b.year)

  const years = yearCounts.map(x => x.year)
  const firstYear = years.length ? years[0] : null
  const lastYear = years.length ? years[years.length - 1] : null
  const spanYears = firstYear && lastYear ? lastYear - firstYear + 1 : 0

  // 活跃天 / 连续记录 / 最长沉默 / 最常提笔的星期
  const dayList = Array.from(dayTimestamps).sort((a, b) => a - b)
  const activeDays = dayList.length
  const averagePerActiveDay = activeDays ? totalMessages / activeDays : 0
  let longestStreak = 0
  let longestGapDays = 0
  if (dayList.length) {
    let streak = 1
    longestStreak = 1
    for (let i = 1; i < dayList.length; i++) {
      const diffDays = Math.round((dayList[i] - dayList[i - 1]) / 86400000)
      if (diffDays === 1) {
        streak++
      } else {
        if (diffDays > 1) longestGapDays = Math.max(longestGapDays, diffDays - 1)
        streak = 1
      }
      if (streak > longestStreak) longestStreak = streak
    }
  }
  let topWeekday: number | null = null
  if (totalMessages > 0) {
    let maxW = 0
    for (let i = 0; i < 7; i++) {
      if (weekdayCounts[i] > maxW) {
        maxW = weekdayCounts[i]
        topWeekday = i
      }
    }
  }

  const topMonth = (() => {
    let idx = -1
    let max = 0
    for (let i = 0; i < 12; i++) {
      if (monthCounts[i] > max) {
        max = monthCounts[i]
        idx = i
      }
    }
    return idx >= 0 ? idx + 1 : null
  })()

  // 深夜 22-5、清晨 6-9 占比
  const nightCount = hourCounts.slice(22).reduce((a, b) => a + b, 0) + hourCounts.slice(0, 6).reduce((a, b) => a + b, 0)
  const dawnCount = hourCounts.slice(6, 10).reduce((a, b) => a + b, 0)
  const nightRatio = totalMessages ? nightCount / totalMessages : 0
  const dawnRatio = totalMessages ? dawnCount / totalMessages : 0

  // 最长 title / 互动最高
  const byTitleLen = [...filtered].filter(m => m.title && m.title.trim()).sort((a, b) => b.title.length - a.title.length)
  const longestTitle = byTitleLen[0] || null
  const byComment = [...filtered].sort((a, b) => b.commentCount - a.commentCount)
  const byLike = [...filtered].sort((a, b) => b.likeCount - a.likeCount)
  const topComment = byComment[0] && byComment[0].commentCount > 0 ? byComment[0] : null
  const topLike = byLike[0] && byLike[0].likeCount > 0 ? byLike[0] : null

  // 影像（按年度过滤相册；相册无逐张照片时间，单年口径按相册创建年份）
  const albumScope = year === 'all' ? albumIndex : albumIndex.filter(a => (a.createTime || '').startsWith(String(year)))
  const totalPhotos = albumScope.reduce((sum, a) => sum + (a.photoCount || 0), 0)
  const albumCount = albumScope.filter(a => (a.photoCount || 0) > 0).length
  const topAlbums = [...albumScope]
    .filter(a => (a.photoCount || 0) > 0)
    .sort((a, b) => (b.photoCount || 0) - (a.photoCount || 0))
    .slice(0, 3)
  const withTime = albumScope.filter(a => a.createTimestamp)
  const earliestAlbum = withTime.length
    ? withTime.reduce((a, b) => (b.createTimestamp < a.createTimestamp ? b : a))
    : null

  // 好友（year 非 all 时仅统计该年新增的好友）
  const allFriendTotal = friendIndex.length
  const friendScope = year === 'all'
    ? friendIndex
    : friendIndex.filter(f => {
        if (!f.addFriendTime || f.addFriendTime <= 0) return false
        return new Date(f.addFriendTime * 1000).getFullYear() === year
      })
  const friendTotal = friendScope.length
  const careFriends = friendScope.filter(f => f.care).length
  const friendWithTime = friendScope.filter(f => f.addFriendTime && f.addFriendTime > 0)
  const earliestFriend = friendWithTime.length
    ? friendWithTime.reduce((a, b) => (b.addFriendTime < a.addFriendTime ? b : a))
    : (friendScope[0] || null)
  const intimacyFriends = friendScope.filter(f => f.intimacyScore && f.intimacyScore > 0)
  const topIntimacyFriend = intimacyFriends.length
    ? intimacyFriends.reduce((a, b) => (b.intimacyScore > a.intimacyScore ? b : a))
    : null

  // 互动总量 / 累计字数（索引 title 仅前 50 字，先作近似值）
  let totalLikes = 0
  let totalComments = 0
  let totalChars = 0
  let maxLikes = 0
  let maxComments = 0
  for (const m of filtered) {
    totalLikes += m.likeCount || 0
    totalComments += m.commentCount || 0
    totalChars += (m.title || '').length
    maxLikes = Math.max(maxLikes, m.likeCount || 0)
    maxComments = Math.max(maxComments, m.commentCount || 0)
  }

  // 访客（按年度过滤）
  const visitorScope = year === 'all' ? visitors : visitors.filter(v => (v.time || '').startsWith(String(year)))
  const visitorsTotal = visitorScope.length
  const visitorYearMap = new Map<number, number>()
  const visitorFreq = new Map<string, { uin: string; name: string; count: number }>()
  for (const v of visitorScope) {
    const d = parseTime(v.time)
    if (d) visitorYearMap.set(d.getFullYear(), (visitorYearMap.get(d.getFullYear()) || 0) + 1)
    const key = String(v.uin ?? v.name ?? '')
    if (!key) continue
    const rec = visitorFreq.get(key) || { uin: key, name: v.name || key, count: 0 }
    if (v.name && v.name !== key) rec.name = v.name
    rec.count++
    visitorFreq.set(key, rec)
  }
  const visitorYearCounts = Array.from(visitorYearMap.entries())
    .map(([y, c]) => ({ year: y, count: c }))
    .sort((a, b) => a.year - b.year)
  const topVisitors = Array.from(visitorFreq.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 5)
  const topVisitor = topVisitors[0] || null
  const uniqueVisitors = visitorFreq.size

  // 全模块档案计数（按年度过滤；相册按照片总数计，而非相册个数）
  const moduleCounts = [
    { label: '说说', value: totalMessages },
    { label: '日志', value: countByYear(blogs, year) },
    { label: '日记', value: countByYear(diaries, year) },
    { label: '照片', value: totalPhotos },
    { label: '视频', value: countByYear(videos, year) },
    { label: '留言', value: countByYear(boards, year) },
    { label: '收藏', value: countByYear(favorites, year) },
    { label: '分享', value: countByYear(shares, year) },
    { label: '好友', value: friendTotal },
    { label: '访客', value: visitorsTotal }
  ]

  // 好友分组分布
  const friendGroupMap = new Map<string, number>()
  for (const f of friendScope) {
    const g = f.groupName || '(未分组)'
    friendGroupMap.set(g, (friendGroupMap.get(g) || 0) + 1)
  }
  const friendGroupCounts = Array.from(friendGroupMap.entries())
    .map(([label, value]) => ({
      label,
      value,
      pct: friendScope.length ? Math.round((value / friendScope.length) * 100) : 0
    }))
    .sort((a, b) => b.value - a.value)

  return {
    year,
    nickname,
    uin,
    totalMessages,
    spanYears,
    firstYear,
    lastYear,
    firstMessage: sorted[0] || null,
    lastMessage: sorted[sorted.length - 1] || null,
    yearCounts,
    allYearCounts,
    allYears,
    allTotalMessages,
    topYear,
    monthCounts,
    topMonth,
    hourCounts,
    nightRatio,
    dawnRatio,
    weekdayCounts,
    topWeekday,
    activeDays,
    averagePerActiveDay,
    longestStreak,
    longestGapDays,
    longestTitle,
    topComment,
    topLike,
    messageImages,
    imagePosts,
    totalPhotos,
    albumCount,
    topAlbums,
    earliestAlbum,
    friendTotal,
    allFriendTotal,
    careFriends,
    earliestFriend,
    topIntimacyFriend,
    totalLikes,
    totalComments,
    maxLikes,
    maxComments,
    totalChars,
    visitorsTotal,
    uniqueVisitors,
    topVisitor,
    topVisitors,
    visitorYearCounts,
    moduleCounts,
    friendGroupCounts
  }
}

/** 从互动者 Map 中取出现次数最多的人 */
function topOfMap(map: Map<string, { uin: string; name: string; count: number }>): { uin: string; name: string; count: number } | null {
  let top: { uin: string; name: string; count: number } | null = null
  map.forEach(rec => {
    if (!top || rec.count > top.count) top = rec
  })
  return top
}

/** 从互动者 Map 中取出现次数前 N 的人 */
function topNOfMap(map: Map<string, { uin: string; name: string; count: number }>, n: number): PersonCount[] {
  return Array.from(map.values())
    .filter(x => x.count > 0)
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, n)
}

function bumpMap(map: Map<string, { uin: string; name: string; count: number }>, p: PersonRef, fallbackName?: string) {
  if (!p.uin) return
  let rec = map.get(p.uin)
  if (!rec) {
    rec = { uin: p.uin, name: p.name || fallbackName || p.uin, count: 0 }
    map.set(p.uin, rec)
  } else if (p.name && p.name !== p.uin) {
    rec.name = p.name
  }
  rec.count++
}

/** 由统计与全量详情生成章节列表（纯函数，便于单测与 SSR） */
export function buildChapters(s: AnnualStats, d: AnnualDetail): ReportChapter[] {
  const list = [
    describeCover(s),
    describeOverview(s),
    describeModules(s),
    describeFirst(s, d),
    describeYears(s),
    describeHabits(s),
    describeMonths(s),
    describeNight(s),
    describeInteractions(s),
    describeHighlight(s, d),
    describeComments(s, d),
    describeQuote(s, d),
    describeWriting(s, d),
    describeBlogs(s, d),
    describeMix(s, d),
    describeThemes(s, d),
    describeAlbum(s),
    describeDevices(s, d),
    describeVisitors(s),
    describeFriendDist(s),
    describePeople(s, d),
    describePlaces(s, d),
    describeSpecialDay(s, d),
    describeWord(s, d),
    describeConclusion(s, d)
  ].filter((x): x is ReportChapter => !!x)
  return list.map((ch, i) => ({ ...ch, num: `§ ${String(i + 1).padStart(2, '0')}` }))
}

/**
 * 年度档案 composable
 * @param yearRef 年度（'all' 或具体年份），响应式支持切换
 */
export function useAnnualReport(yearRef: Ref<number | 'all'>) {
  const messagesStore = useMessagesStore()
  const userStore = useUserStore()
  const photosStore = usePhotosStore()
  const friendsStore = useFriendsStore()
  const visitorsStore = useVisitorsStore()
  const favoritesStore = useFavoritesStore()
  const sharesStore = useSharesStore()
  const videosStore = useVideosStore()
  const blogsStore = useBlogsStore()
  const diariesStore = useDiariesStore()
  const boardsStore = useBoardsStore()

  // 初始化各模块索引（幂等；年报页为全屏路由，不经 SideBar 的 init）
  messagesStore.init()
  photosStore.init()
  friendsStore.init()
  visitorsStore.init()
  favoritesStore.init()
  sharesStore.init()
  videosStore.init()
  blogsStore.init()
  diariesStore.init()
  boardsStore.init()

  /** 索引级统计（用全量数据修正后的评论/点赞数，避免旧索引截断值） */
  const stats = computed<AnnualStats>(() =>
    aggregateIndex({
      messages: messagesStore.index.map(m => {
        const fc = commentFix.value.get(m.tid)
        const fl = likeFix.value.get(m.tid)
        let item = m
        if (fc != null && fc > (item.commentCount || 0)) item = { ...item, commentCount: fc }
        if (fl != null && fl > (item.likeCount || 0)) item = { ...item, likeCount: fl }
        return item
      }),
      albums: photosStore.index,
      friends: friendsStore.index,
      visitors: visitorsStore.index,
      favorites: favoritesStore.index,
      shares: sharesStore.index,
      videos: videosStore.index,
      blogs: blogsStore.index,
      diaries: diariesStore.index,
      boards: boardsStore.index,
      year: yearRef.value,
      nickname: userStore.nickname,
      uin: String(userStore.uin || '')
    })
  )

  /** 全量说说原文（按年缓存，loadDetail 后填充），供按年度重新聚合 */
  const rawItems = ref<RawMessage[]>([])
  /** 全量日志（按年组织，loadDetail 后填充） */
  const blogItems = ref<RawBlog[]>([])
  const detailLoaded = ref(false)
  const detailLoading = ref(false)

  /**
   * 真实评论数修正表（tid → 评论总数）。
   * 旧备份的 SPA 索引把评论数记为列表接口内嵌评论长度（可能截断为 10），
   * 而全量数据（messages-YYYY.js）里 custom_comments / commenttotal 才是真实总数，
   * loadDetail 后据此修正，使年报「互动高光」等统计不受旧索引截断影响。
   */
  const commentFix = ref<Map<string, number>>(new Map())

  /**
   * 真实点赞数修正表（tid → 点赞总数）。
   * 旧备份的 SPA 索引把点赞数记为 like.total，而扩展端实际导出的是 likes 数组，
   * loadDetail 后据此修正，使年报「互动高光」等统计显示真实点赞数。
   */
  const likeFix = ref<Map<string, number>>(new Map())

  /**
   * 按当前年度聚合的内容（金句 / 年度词 / 互动 / 评论区 / 内容构成 / 地点 /
   * 设备 / 主题 / 日志 / 特别的日子），随 yearRef 变化即时重算
   */
  const detail = computed<AnnualDetail>(() => {
    const scope = yearRef.value === 'all'
      ? rawItems.value
      : rawItems.value.filter(r => r.year === yearRef.value)
    const contents = scope.map(r => r.text)

    // 最长的一条：只考虑有正文的说说
    let longest: { text: string; time: string; tid: string; year: number } | null = null
    let longestLength = 0
    let totalChars = 0
    let imageMessageCount = 0
    let videoMessageCount = 0
    let repostCount = 0
    let pureTextCount = 0
    let totalImageCount = 0
    let imageOnlyCount = 0
    let locationCount = 0
    const locationMap = new Map<string, number>()

    // 评论 / 回复 / 本人自评
    let commentCount = 0
    let replyCount = 0
    let ownerCommentCount = 0
    let ownerReplyCount = 0
    let postsWithComments = 0

    const interactorMap = new Map<string, { uin: string; name: string; count: number }>()
    const commenterMap = new Map<string, { uin: string; name: string; count: number }>()
    const likerMap = new Map<string, { uin: string; name: string; count: number }>()

    // 设备
    const deviceMap = new Map<string, number>()
    let sourcedCount = 0
    let firstDevice = ''
    let latestDevice = ''
    let firstDeviceTime = ''
    let latestDeviceTime = ''

    // 主题
    let textPostCount = 0
    const themeCount = new Map<string, number>()
    const themeExample = new Map<string, { text: string; time: string; tid: string; year: number }>()

    // 首尾 / 高光（全量正文）
    let firstPost: ReportPost | null = null
    let lastPost: ReportPost | null = null
    let topLikePost: ReportPost | null = null
    let topCommentPost: ReportPost | null = null

    for (const r of scope) {
      totalChars += r.charCount
      if (r.text) textPostCount++
      if (r.text && r.charCount > longestLength) {
        longest = { text: r.text, time: r.time, tid: r.tid, year: r.year }
        longestLength = r.charCount
      }
      if (r.imageCount > 0) imageMessageCount++
      totalImageCount += r.imageCount
      if (r.imageCount > 0 && !r.text) imageOnlyCount++
      if (r.videoCount > 0) videoMessageCount++
      if (r.isRepost) repostCount++
      if (r.imageCount === 0 && r.videoCount === 0 && !r.isRepost) pureTextCount++
      if (r.location) {
        locationCount++
        locationMap.set(r.location, (locationMap.get(r.location) || 0) + 1)
      }
      for (const p of r.interactors) bumpMap(interactorMap, p)
      for (const p of r.commenters) bumpMap(commenterMap, p)
      for (const p of r.likers) bumpMap(likerMap, p)

      // 评论区统计
      commentCount += r.commentTotal
      replyCount += r.replyCount
      ownerCommentCount += r.ownerCommentCount
      ownerReplyCount += r.ownerReplyCount
      if (r.commentTotal > 0 || r.replyCount > 0) postsWithComments++

      // 设备统计
      if (r.source) {
        sourcedCount++
        deviceMap.set(r.source, (deviceMap.get(r.source) || 0) + 1)
        if (!firstDeviceTime || r.time < firstDeviceTime) {
          firstDeviceTime = r.time
          firstDevice = r.source
        }
        if (!latestDeviceTime || r.time > latestDeviceTime) {
          latestDeviceTime = r.time
          latestDevice = r.source
        }
      }

      // 主题统计（每条说说每个主题只计一次；代表说说取最近一条）
      if (r.text) {
        for (const theme of LIFE_THEMES) {
          if (!theme.keywords.some(k => r.text.includes(k))) continue
          themeCount.set(theme.key, (themeCount.get(theme.key) || 0) + 1)
          const prevEx = themeExample.get(theme.key)
          if (!prevEx || r.time > prevEx.time) {
            themeExample.set(theme.key, {
              text: clipText(cleanPlain(r.text), 72),
              time: r.time,
              tid: r.tid,
              year: r.year
            })
          }
        }
      }

      // 首尾说说
      if (!firstPost || r.time < firstPost.time) {
        firstPost = { tid: r.tid, time: r.time, title: r.text, likeCount: r.likeCount, commentCount: r.commentTotal }
      }
      if (!lastPost || r.time > lastPost.time) {
        lastPost = { tid: r.tid, time: r.time, title: r.text, likeCount: r.likeCount, commentCount: r.commentTotal }
      }

      // 高光说说
      if (r.likeCount > 0 && (!topLikePost || r.likeCount > topLikePost.likeCount)) {
        topLikePost = { tid: r.tid, time: r.time, title: r.text, likeCount: r.likeCount, commentCount: r.commentTotal }
      }
      if (r.commentTotal > 0) {
        const better = !topCommentPost
          || r.commentTotal > topCommentPost.commentCount
          || (r.commentTotal === topCommentPost.commentCount && r.time > topCommentPost.time)
        if (better) {
          topCommentPost = {
            tid: r.tid,
            time: r.time,
            title: r.text,
            likeCount: r.likeCount,
            commentCount: r.commentTotal,
            comments: r.comments
          }
        }
      }
    }

    const topInteractor = topOfMap(interactorMap)
    const topCommenter = topOfMap(commenterMap)
    const topLiker = topOfMap(likerMap)
    const topCommenters = topNOfMap(commenterMap, 5)
    const topLikers = topNOfMap(likerMap, 5)

    // 常去地点
    const sortedLocations = Array.from(locationMap.entries())
      .map(([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value)
    const topLocations = sortedLocations.slice(0, 8).map(x => ({
      ...x,
      pct: locationCount ? Math.round((x.value / locationCount) * 100) : 0
    }))

    // 设备排行
    const devices = Array.from(deviceMap.entries())
      .map(([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label))
      .slice(0, 8)
      .map(x => ({ ...x, pct: sourcedCount ? Math.round((x.value / sourcedCount) * 100) : 0 }))

    // 主题排行
    const themes: ReportTheme[] = LIFE_THEMES
      .map(t => ({
        label: t.label,
        value: themeCount.get(t.key) || 0,
        pct: textPostCount ? Math.round(((themeCount.get(t.key) || 0) / textPostCount) * 100) : 0,
        example: themeExample.get(t.key) || null
      }))
      .filter(t => t.value > 0)
      .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label))

    // 日志统计（按年度过滤）
    const blogScope = yearRef.value === 'all'
      ? blogItems.value
      : blogItems.value.filter(b => b.year === yearRef.value)
    const blogSortedByTime = [...blogScope].sort((a, b) => (a.time || '').localeCompare(b.time || ''))
    const topBlogs = [...blogScope]
      .sort((a, b) => b.chars - a.chars || (b.time || '').localeCompare(a.time || ''))
      .slice(0, 5)
    const blogChars = blogScope.reduce((sum, b) => sum + b.chars, 0)
    const blogCatMap = new Map<string, number>()
    for (const b of blogScope) {
      const label = b.category || '未分类'
      blogCatMap.set(label, (blogCatMap.get(label) || 0) + 1)
    }
    const blogCategories = Array.from(blogCatMap.entries())
      .map(([label, value]) => ({
        label,
        value,
        pct: blogScope.length ? Math.round((value / blogScope.length) * 100) : 0
      }))
      .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label))

    // 特别的日子：按主题识别，每类取最近一条
    const specialDays: SpecialDay[] = []
    for (const topic of SPECIAL_TOPICS) {
      let hit: RawMessage | null = null
      for (const r of scope) {
        if (r.text && topic.keywords.some(k => r.text.includes(k))) {
          if (!hit || r.time > hit.time) hit = r
        }
      }
      if (hit) {
        specialDays.push({
          key: topic.key,
          label: topic.label,
          mark: topic.mark,
          text: cleanPlain(hit.text).slice(0, 60),
          time: hit.time,
          tid: hit.tid,
          year: hit.year
        })
      }
    }

    return {
      loaded: detailLoaded.value,
      totalMessages: scope.length,
      contents,
      longestContent: longest,
      longestLength,
      totalChars,
      averageChars: scope.length ? Math.round(totalChars / scope.length) : 0,
      imageMessageCount,
      videoMessageCount,
      repostCount,
      pureTextCount,
      totalImageCount,
      imageOnlyCount,
      words: buildWordFreq(contents),
      topInteractor,
      topCommenter,
      topLiker,
      topCommenters,
      topLikers,
      topLikePost,
      topCommentPost,
      firstPost,
      lastPost,
      commentCount,
      replyCount,
      ownerCommentCount,
      ownerReplyCount,
      postsWithComments,
      zeroCommentPosts: Math.max(0, scope.length - postsWithComments),
      commentRate: scope.length ? postsWithComments / scope.length : 0,
      sourcedCount,
      deviceCount: deviceMap.size,
      devices,
      firstDevice,
      latestDevice,
      themes,
      blogCount: blogScope.length,
      blogChars,
      blogCategories,
      topBlogs,
      firstBlogTime: blogSortedByTime[0]?.time || '',
      lastBlogTime: blogSortedByTime[blogSortedByTime.length - 1]?.time || '',
      specialDays,
      locationCount,
      uniqueLocations: locationMap.size,
      topLocations
    }
  })

  /**
   * 按需加载全部说说全量数据（缓存原始文本，年份切换无需重复加载）
   * 建议视图层在用户滚动到内容类章节时调用，或挂载后延迟调用
   */
  async function loadDetail(): Promise<void> {
    if (detailLoaded.value || detailLoading.value) return
    detailLoading.value = true
    try {
      // 直接从 #/report 进入时，基础索引可能仍在加载 —— 等它就绪，避免把空数据当“已加载”
      if (!messagesStore.index.length) {
        messagesStore.init()
        let guard = 0
        while (messagesStore.loading.value && guard++ < 120) {
          await new Promise(r => setTimeout(r, 30))
        }
      }
      if (!userStore.isReady) {
        if (!userStore.loading) userStore.init()
        let guard = 0
        while (userStore.loading && guard++ < 120) {
          await new Promise(r => setTimeout(r, 30))
        }
      }
      const ownerUin = String(userStore.uin ?? '').trim()
      const ownerName = String(userStore.nickname || '').trim()

      const years = messagesStore.yearGroups.map(([y]) => y)
      const items: RawMessage[] = []
      for (const y of years) {
        const list = await messagesStore.loadYear(y)
        const fallbackYear = parseInt(String(y), 10)
        for (const m of list as any[]) {
          const tid = String(m.tid ?? '')
          // 原始正文：优先 content（全文），回退 custom_content / title
          const rawText = m.content || m.custom_content || m.title || ''
          const text = cleanPlain(rawText)
          const time = String(m.custom_create_time || m.time || '')
          const parsed = parseTime(time)
          const yearNum = parsed ? parsed.getFullYear() : fallbackYear

          // 媒体与转发
          const pics = Array.isArray(m.custom_images)
            ? m.custom_images
            : Array.isArray(m.pic)
              ? m.pic
              : Array.isArray(m.pic_list)
                ? m.pic_list
                : []
          const videoArr = Array.isArray(m.custom_videos)
            ? m.custom_videos
            : Array.isArray(m.video)
              ? m.video
              : []
          const hasEmbeddedVideo = pics.some((p: any) => p && p.is_video && p.video_info)
          const imageCount = pics.length
          const videoCount = videoArr.length + (hasEmbeddedVideo && !videoArr.length ? 1 : 0)
          const isRepost = !!(m.rt_tid || m.rt_con)

          // 地点
          let location = ''
          const lbs = m.lbs
          if (lbs) {
            location = String(lbs.idname || lbs.name || '').trim()
          }
          if (!location && m.custom_lbsInfo) {
            location = String(
              m.custom_lbsInfo.formatted_addresses?.recommend
              || m.custom_lbsInfo.address
              || ''
            ).trim()
          }

          // 人物解析（兼容评论 / 回复 / 旧版点赞数组：fuin + nick）
          const collectPerson = (p: any): PersonRef | null => {
            if (!p) return null
            const uinRaw = p.uin ?? p.uin64 ?? p.fuin ?? p.id ?? p.poster?.uin ?? p.poster?.id
            const uin = uinRaw != null ? String(uinRaw).trim() : ''
            if (!uin) return null
            const name = String(
              p.name || p.nick || p.nickname || p.poster?.name || p.poster?.nickname || p.poster?.nick || ''
            ).trim()
            return { uin, name: name || '一位好友' }
          }
          const isOwnerPerson = (p: PersonRef | null): boolean => {
            if (!p) return false
            if (ownerUin) return p.uin === ownerUin
            return !!ownerName && p.name === ownerName
          }

          // 评论（含二级回复）：本人评论单独计数，不混入“最常评论的人”
          const commenters: PersonRef[] = []
          const excerpt: CommentExcerpt[] = []
          const commentList = Array.isArray(m.custom_comments) && m.custom_comments.length
            ? m.custom_comments
            : Array.isArray(m.commentlist)
              ? m.commentlist
              : []
          let topLevelComments = 0
          let replyCount = 0
          let ownerCommentCount = 0
          let ownerReplyCount = 0
          for (const c of commentList) {
            topLevelComments++
            const cp = collectPerson(c)
            const cpIsOwner = isOwnerPerson(cp)
            if (cp) {
              if (cpIsOwner) ownerCommentCount++
              else commenters.push(cp)
            }
            const cText = cleanPlain(c?.content || c?.con || '')
            if (cText && excerpt.length < 3) {
              excerpt.push({
                name: cp ? (cpIsOwner ? '你' : cp.name) : '匿名',
                text: clipText(cText, 90),
                isOwner: cpIsOwner
              })
            }
            if (Array.isArray(c?.list_3)) {
              for (const rep of c.list_3) {
                replyCount++
                const rp = collectPerson(rep)
                if (!rp) continue
                if (isOwnerPerson(rp)) ownerReplyCount++
                else commenters.push(rp)
              }
            }
          }
          const commentTotal = Math.max(Number(m.commenttotal ?? m.cmtnum ?? 0) || 0, topLevelComments)

          // 点赞：同样排除本人，兼容 fuin + nick
          const likers: PersonRef[] = []
          const likeList = Array.isArray(m.likes) && m.likes.length
            ? m.likes
            : Array.isArray(m.like?.list)
              ? m.like.list
              : []
          for (const p of likeList) {
            const lp = collectPerson(p)
            if (!lp || isOwnerPerson(lp)) continue
            likers.push(lp)
          }
          const likeTotal = Math.max(Number(m.like?.total ?? m.likeTotal ?? 0) || 0, likeList.length)

          // 真实评论 / 点赞数修正（供年报索引级统计使用）
          if (commentTotal > 0 && tid && commentTotal > (commentFix.value.get(tid) || 0)) {
            commentFix.value.set(tid, commentTotal)
          }
          if (likeTotal > 0 && tid && likeTotal > (likeFix.value.get(tid) || 0)) {
            likeFix.value.set(tid, likeTotal)
          }

          items.push({
            year: yearNum,
            tid,
            text,
            time,
            interactors: commenters.concat(likers),
            commenters,
            likers,
            imageCount,
            videoCount,
            isRepost,
            location,
            charCount: text.replace(/\s+/g, '').length,
            source: normalizeDevice(String(m.source_name || m.source || '')),
            likeCount: likeTotal,
            commentTotal,
            replyCount,
            ownerCommentCount,
            ownerReplyCount,
            comments: excerpt
          })
        }
      }

      // 日志全文统计（无日志的档案不会产生额外读取）
      if (!blogsStore.index.length) {
        blogsStore.init()
        let guard = 0
        while (blogsStore.loading.value && guard++ < 80) {
          await new Promise(r => setTimeout(r, 30))
        }
      }
      const blogYears = blogsStore.yearGroups.map(([y]) => y)
      const blogs: RawBlog[] = []
      for (const y of blogYears) {
        let list: any[] = []
        try {
          list = await blogsStore.loadYear(y)
        } catch {
          list = []
        }
        const idxList = blogsStore.index.filter(b => (b.time || '').startsWith(String(y)))
        for (const idxItem of idxList) {
          const full = list.find((b: any) => String(b.blogId ?? b.blogid ?? '') === String(idxItem.blogId))
          const blogText = extractBlogText(full) || extractBlogText(idxItem)
          blogs.push({
            year: parseInt(String(y), 10),
            blogId: String(idxItem.blogId || ''),
            title: cleanPlain(idxItem.title || full?.title || ''),
            category: idxItem.category || full?.category || full?.cate || '',
            time: idxItem.time || String(full?.pubTime || ''),
            chars: blogText ? blogText.replace(/\s+/g, '').length : 0,
            comments: idxItem.commentCount || 0,
            likes: idxItem.likeCount || 0
          })
        }
      }

      blogItems.value = blogs
      rawItems.value = items
      detailLoaded.value = true
    } finally {
      detailLoading.value = false
    }
  }

  /** 章节文案（自动按顺序编号；可选章节无数据时跳过） */
  const chapters = computed<ReportChapter[]>(() => buildChapters(stats.value, detail.value))

  /** 首页用的第一条说说（无需年报） */
  const firstMessage = computed<MessageIndex | null>(() => {
    if (!messagesStore.index.length) return null
    return [...messagesStore.index].sort((a, b) => (a.time || '').localeCompare(b.time || ''))[0]
  })

  return { stats, detail, detailLoaded, detailLoading, loadDetail, chapters, firstMessage }
}
