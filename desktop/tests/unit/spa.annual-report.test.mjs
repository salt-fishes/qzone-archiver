/**
 * v5.6.2：年度档案（年报）内容重做回归
 *
 * 锁定：全量/单年口径、年份切换数据稳定、活跃天/连续/沉默、相册按年过滤、
 * 最长一条链接、全量正文统计、内容构成、人物志拆分、地点章节与文案转义。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {
  aggregateIndex,
  buildChapters,
  normalizeDevice,
  buildWordFreq,
} from '../../archive-viewer/src/composables/useAnnualReport.ts';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

/** UTC+8 墙上时间字符串 → Unix 秒 */
const ts = (s) => Date.parse(`${s.replace(' ', 'T')}+08:00`) / 1000;

const baseMessages = [
  { id: 'm1', createdAt: ts('2023-01-01 10:00:00'), summary: '2023 的第一条说说，记录生活', imageCount: 2, videoCount: 0, commentCount: 3, likeCount: 5, thumbs: [] },
  { id: 'm2', createdAt: ts('2024-01-02 23:30:00'), summary: '深夜的碎碎念', imageCount: 0, videoCount: 0, commentCount: 1, likeCount: 2, thumbs: [] },
  { id: 'm3', createdAt: ts('2024-01-03 23:40:00'), summary: '连续第二天', imageCount: 1, videoCount: 0, commentCount: 0, likeCount: 0, thumbs: [] },
  { id: 'm4', createdAt: ts('2024-03-08 09:10:00'), summary: '隔了两个月，去北京', imageCount: 0, videoCount: 0, commentCount: 4, likeCount: 6, thumbs: [] },
];

const baseAlbums = [
  { id: 'a1', name: '2023 的夏天', createdAt: ts('2023-06-01 00:00:00'), photoCount: 10, updatedAt: 0, description: '', category: '', noAccess: false, commentCount: 0, likeCount: 0 },
  { id: 'a2', name: '2024 的旅行', createdAt: ts('2024-03-08 00:00:00'), photoCount: 25, updatedAt: 0, description: '', category: '', noAccess: false, commentCount: 0, likeCount: 0 },
  { id: 'a3', name: '2024 的日常', createdAt: ts('2024-05-01 00:00:00'), photoCount: 5, updatedAt: 0, description: '', category: '', noAccess: false, commentCount: 0, likeCount: 0 },
  { id: 'a4', name: '2024 的另一个相册', createdAt: ts('2024-06-01 00:00:00'), photoCount: 3, updatedAt: 0, description: '', category: '', noAccess: false, commentCount: 0, likeCount: 0 },
];

const baseFriends = [
  { uin: 'f1', nickname: '老朋友', remark: '', searchField: '', groupName: '同学', groupId: 1, addedAt: ts('2023-01-01 12:00:00'), care: true, isFriend: true, deleted: false, intimacyScore: 8, zoneAccess: null },
  { uin: 'f2', nickname: '普通朋友', remark: '', searchField: '', groupName: '同学', groupId: 1, addedAt: ts('2023-01-01 12:00:00'), care: false, isFriend: true, deleted: false, intimacyScore: 2, zoneAccess: null },
];

const baseVisitors = [
  { id: 'v1-1', visitor: { uin: 'v1', name: '访客甲' }, visitedAt: ts('2024-01-02 12:00:00') },
  { id: 'v1-2', visitor: { uin: 'v1', name: '访客甲' }, visitedAt: ts('2024-01-03 12:00:00') },
  { id: 'v1-3', visitor: { uin: 'v1', name: '访客甲' }, visitedAt: ts('2024-01-04 12:00:00') },
  { id: 'v2-1', visitor: { uin: 'v2', name: '<img src=x onerror=1>' }, visitedAt: ts('2024-03-08 12:00:00') },
];

const emptyOther = {
  favorites: [], shares: [], videos: [], blogs: [], diaries: [], boards: [],
};

function makeStats(overrides = {}) {
  return aggregateIndex({
    messages: baseMessages,
    albums: baseAlbums,
    friends: baseFriends,
    visitors: baseVisitors,
    ...emptyOther,
    year: 'all',
    nickname: '测试者',
    uin: '10001',
    ...overrides,
  });
}

const loadedDetail = {
  loaded: true,
  totalMessages: 3,
  contents: ['深夜的碎碎念', '连续第二天', '隔了两个月，去北京'],
  longestContent: {
    text: '隔了两个月，去北京，见了很多很久没见的人，也把想说的话都慢慢说完了。',
    time: '2024-03-08 09:10:00',
    tid: 'm4',
    year: 2024,
  },
  longestLength: 34,
  totalChars: 60,
  averageChars: 20,
  imageMessageCount: 1,
  videoMessageCount: 0,
  repostCount: 0,
  pureTextCount: 2,
  words: [{ word: '北京', count: 3 }, { word: '生活', count: 2 }],
  topInteractor: { uin: 'u1', name: '小明', count: 3 },
  topCommenter: { uin: 'u1', name: '小明', count: 3 },
  topLiker: { uin: 'u2', name: '小红', count: 2 },
  specialDays: [
    { key: 'birthday', label: '生日', mark: '♡', text: '今天生日', time: '2024-03-08 09:10:00', tid: 'm4', year: 2024 },
  ],
  locationCount: 1,
  uniqueLocations: 1,
  topLocations: [{ label: '北京', value: 1, pct: 100 }],
};

const emptyDetail = {
  loaded: false,
  totalMessages: 0,
  contents: [],
  longestContent: null,
  longestLength: 0,
  totalChars: 0,
  averageChars: 0,
  imageMessageCount: 0,
  videoMessageCount: 0,
  repostCount: 0,
  pureTextCount: 0,
  words: [],
  topInteractor: null,
  topCommenter: null,
  topLiker: null,
  specialDays: [],
  locationCount: 0,
  uniqueLocations: 0,
  topLocations: [],
};

const richDetail = {
  ...loadedDetail,
  commentCount: 5,
  replyCount: 2,
  ownerCommentCount: 1,
  ownerReplyCount: 1,
  postsWithComments: 2,
  zeroCommentPosts: 2,
  commentRate: 0.5,
  topCommenters: [
    { uin: 'u1', name: '小明', count: 4 },
    { uin: 'u3', name: '小刚', count: 2 },
  ],
  topLikers: [
    { uin: 'u2', name: '小红', count: 5 },
    { uin: 'u4', name: '小美', count: 3 },
  ],
  topLikePost: {
    tid: 'm4',
    time: '2024-03-08 09:10:00',
    title: '隔了两个月，去北京，见了很多很久没见的人，也把想说的话都慢慢说完了。',
    likeCount: 6,
    commentCount: 4,
  },
  topCommentPost: {
    tid: 'm4',
    time: '2024-03-08 09:10:00',
    title: '隔了两个月，去北京，见了很多很久没见的人，也把想说的话都慢慢说完了。',
    likeCount: 6,
    commentCount: 4,
    comments: [
      { name: '小明', text: '好久不见', isOwner: false },
      { name: '你', text: '是呀', isOwner: true },
    ],
  },
  firstPost: {
    tid: 'm1',
    time: '2023-01-01 10:00:00',
    title: '2023 的第一条说说，记录生活（全量正文没有截断）',
    likeCount: 5,
    commentCount: 3,
  },
  lastPost: {
    tid: 'm4',
    time: '2024-03-08 09:10:00',
    title: '隔了两个月，去北京，见了很多很久没见的人，也把想说的话都慢慢说完了。',
    likeCount: 6,
    commentCount: 4,
  },
  sourcedCount: 3,
  deviceCount: 2,
  devices: [
    { label: '荣耀GT Pro', value: 2, pct: 67 },
    { label: 'iPad', value: 1, pct: 33 },
  ],
  firstDevice: '荣耀GT Pro',
  latestDevice: 'iPad',
  themes: [
    {
      label: '学习与考试',
      value: 2,
      pct: 50,
      example: { text: '隔了两个月，去北京', time: '2024-03-08 09:10:00', tid: 'm4', year: 2024 },
    },
    { label: '旅行与出行', value: 1, pct: 25, example: null },
  ],
  blogCount: 2,
  blogChars: 500,
  blogCategories: [{ label: '个人日记', value: 2, pct: 100 }],
  topBlogs: [
    { blogId: 'b1', title: '<b>长文</b>', category: '个人日记', time: '2024-03-08 09:10', year: 2024, chars: 400, comments: 0, likes: 0 },
    { blogId: 'b2', title: '短文', category: '个人日记', time: '2024-02-01 09:10', year: 2024, chars: 100, comments: 0, likes: 0 },
  ],
  firstBlogTime: '2023-01-01 10:00',
  lastBlogTime: '2024-03-08 09:10',
  totalImageCount: 9,
  imageOnlyCount: 2,
};

const byId = (chapters, id) => chapters.find((c) => c.id === id);

describe('年报索引聚合（v5.6.2）', () => {
  it('全量口径：活跃天 / 连续记录 / 最长沉默 / 星期分布', () => {
    const s = makeStats();
    expect(s.totalMessages).toBe(4);
    expect(s.activeDays).toBe(4);
    expect(s.longestStreak).toBe(2); // 2024-01-02 + 2024-01-03
    expect(s.longestGapDays).toBe(365); // 2023-01-01 → 2024-01-02 之间空 365 天
    expect(s.weekdayCounts.reduce((a, b) => a + b, 0)).toBe(4);
    expect(s.messageImages).toBe(3);
    expect(s.imagePosts).toBe(2);
    expect(s.spanYears).toBe(2);
    expect(s.allYears).toEqual([2023, 2024]);
  });

  it('单年口径：全量年份分布不随筛选收缩，topYear 保持全局', () => {
    const s = makeStats({ year: 2024 });
    expect(s.totalMessages).toBe(3);
    expect(s.yearCounts).toEqual([{ year: 2024, count: 3 }]);
    expect(s.allYearCounts).toEqual([
      { year: 2023, count: 1 },
      { year: 2024, count: 3 },
    ]);
    expect(s.allYears).toEqual([2023, 2024]);
    expect(s.topYear).toEqual({ year: 2024, count: 3 });
    expect(s.totalPhotos).toBe(33); // 仅 2024 年创建的 3 个相册
    expect(s.albumCount).toBe(3); // 不是 topAlbums.slice(0,3) 的旧 bug
  });

  it('相册统计按年过滤且 albumCount 统计全部有图相册', () => {
    const all = makeStats();
    expect(all.totalPhotos).toBe(43);
    expect(all.albumCount).toBe(4);
    expect(all.topAlbums.map((a) => a.id)).toEqual(['a2', 'a1', 'a3']);
    const y2023 = makeStats({ year: 2023 });
    expect(y2023.totalPhotos).toBe(10);
    expect(y2023.albumCount).toBe(1);
  });

  it('访客去重、常客榜与总人次', () => {
    const s = makeStats();
    expect(s.visitorsTotal).toBe(4);
    expect(s.uniqueVisitors).toBe(2);
    expect(s.topVisitor).toMatchObject({ uin: 'v1', name: '访客甲', count: 3 });
    expect(s.topVisitors).toHaveLength(2);
  });
});

describe('设备来源规范化（v5.6.2）', () => {
  it('去掉自定义前缀 / 颜色括号 / 网络制式 / 无意义后缀', () => {
    expect(normalizeDevice('山猫的荣耀X10Max(竞速蓝) (4G)')).toBe('荣耀X10Max');
    expect(normalizeDevice('山猫的脸红泡泡荣耀X10Max(竞速蓝) (5G)')).toBe('荣耀X10Max');
    expect(normalizeDevice('荣耀X10Max (4G)')).toBe('荣耀X10Max');
    expect(normalizeDevice('REDMI K80 Ultra (5G)')).toBe('REDMI K80 Ultra');
    expect(normalizeDevice('GALAXY GRAND 2')).toBe('GALAXY GRAND 2');
    expect(normalizeDevice('iPhone-No.5286045 (4G)')).toBe('iPhone');
  });

  it('过滤非设备的来源与 Android 占位', () => {
    expect(normalizeDevice('[em]e10031[/em]来自空间签到')).toBe('');
    expect(normalizeDevice('Android')).toBe('');
    expect(normalizeDevice('')).toBe('');
  });
});

describe('年度词提取（v5.6.2）', () => {
  it('中文分词取真词、过滤虚词碎片，并按出现的说说条数计数', () => {
    const words = buildWordFreq([
      '今天很开心，去大连看海。开心得不想回家。',
      '我的心里都是你，给我一个拥抱。大连的风真好，开心！',
      '这是第三遍了，我的天，都是些什么。',
    ]);
    const map = Object.fromEntries(words.map((w) => [w.word, w.count]));
    expect(map['大连']).toBe(2);
    expect(map['开心']).toBe(2);
    expect(words.some((w) => ['我的', '都是', '给我', '的人', '了一'].includes(w.word))).toBe(false);
    // 同一条说说内重复只计一次（文档频率）
    const repeated = buildWordFreq(['开心开心开心开心，开心。', '开心']);
    expect(repeated.find((w) => w.word === '开心')?.count).toBe(2);
  });

  it('过滤链接 / @提及 / 方括号表情码等无关片段', () => {
    const words = buildWordFreq([
      '看链接 https://example.com/abc 和 @小明 [doge] 去大连',
      '大连真好看',
    ]);
    expect(words.some((w) => /https|example|小明|doge/.test(w.word))).toBe(false);
    expect(words.find((w) => w.word === '大连')?.count).toBe(2);
  });
});

describe('年报章节内容（v5.6.2）', () => {
  it('章节编号连续，全部年度不含地点章节（无地点时说明加载）', () => {
    const s = makeStats();
    const chapters = buildChapters(s, emptyDetail);
    expect(chapters.map((c) => c.num)).toEqual(
      chapters.map((_, i) => `§ ${String(i + 1).padStart(2, '0')}`)
    );
    expect(byId(chapters, 'cover').data.stats).toHaveLength(4);
    expect(byId(chapters, 'word').text).toContain('正在整理');
    expect(byId(chapters, 'special').text).toContain('正在翻找');
  });

  it('全部年度文案与封面：数据条 / 总览 / 节律 / 模块 / 结语总账', () => {
    const s = makeStats();
    const chapters = buildChapters(s, { ...loadedDetail, totalMessages: 4 });
    expect(byId(chapters, 'cover').title).toBe('岁月的开始');
    expect(byId(chapters, 'cover').data.stats.map((x) => x.label)).toEqual(['说说', '活跃日', '配图', '互动']);
    expect(byId(chapters, 'overview').title).toBe('这些年的文字');
    expect(byId(chapters, 'overview').data.cells[1]).toEqual({ label: '活跃天数', value: 4 });
    expect(byId(chapters, 'habits').data.weekdayCounts.reduce((a, b) => a + b, 0)).toBe(4);
    expect(byId(chapters, 'modules').data.cells.length).toBeGreaterThan(0);
    expect(byId(chapters, 'years').data.yearCounts).toHaveLength(2);
    expect(byId(chapters, 'years').data.activeYear).toBeNull();
    expect(byId(chapters, 'conclusion').data.summary.topWord).toBe('北京');
    expect(byId(chapters, 'conclusion').data.summary.items.length).toBeGreaterThan(0);
  });

  it('单年口径：封面/总览/年份/年度词不再写“这些年”，年份图高亮当前年', () => {
    const s = makeStats({ year: 2024 });
    const chapters = buildChapters(s, loadedDetail);
    expect(byId(chapters, 'cover').text).toContain('2024 年');
    expect(byId(chapters, 'overview').title).toBe('这一年的文字');
    expect(byId(chapters, 'years').data.activeYear).toBe(2024);
    expect(byId(chapters, 'years').data.yearCounts).toHaveLength(2);
    expect(byId(chapters, 'years').text).toContain('<em>75%</em>');
    expect(byId(chapters, 'years').text).toContain('第 1 位');
    expect(byId(chapters, 'word').text).toContain('2024 年');
    expect(byId(chapters, 'word').text).not.toContain('这些年');
  });

  it('最长一条：使用 data.longest（修复旧 longestContent 链接失效），且正文来自全量加载', () => {
    const s = makeStats({ year: 2024 });
    const chapters = buildChapters(s, loadedDetail);
    const quote = byId(chapters, 'quote');
    expect(quote.title).toBe('最长的一条');
    expect(quote.data.longest.tid).toBe('m4');
    expect(quote.data.longest.length).toBe(34);
    expect(quote.text).toContain('34');
    expect(quote.text).not.toContain('隔了两个月'); // 正文在引文块展示，不在导语重复
    expect(quote.accent).toContain('34 字');
    const pending = buildChapters(s, emptyDetail);
    expect(byId(pending, 'quote').data.longest.tid).toBe('m4'); // 索引回退仍可跳原文
  });

  it('文字累积：加载全文后用全量正文，加载前退回索引', () => {
    const s = makeStats({ year: 2024 });
    const loaded = buildChapters(s, loadedDetail);
    expect(byId(loaded, 'writing').accent).toBe('60 字');
    expect(byId(loaded, 'writing').data.cells).toEqual([
      { label: '累计字数', value: 60 },
      { label: '平均每条', value: 20 },
      { label: '最长一条', value: 34 },
    ]);
    const pending = buildChapters(s, emptyDetail);
    expect(byId(pending, 'writing').data.cells).toHaveLength(2);
  });

  it('内容构成 / 人物志拆分评论与点赞 / 访客常客榜 / 地点章节', () => {
    const s = makeStats({ year: 2024 });
    const chapters = buildChapters(s, loadedDetail);
    const mix = byId(chapters, 'mix');
    expect(mix.data.groups.map((g) => g.label)).toEqual(['带图说说', '纯文字说说', '转发说说', '带视频说说']);
    expect(mix.data.groups[0].value).toBe(1);
    expect(mix.data.groups[1].value).toBe(2);

    const people = byId(chapters, 'people');
    const labels = people.data.lines.map((l) => l.label);
    expect(labels).toContain('这一年最常评论');
    expect(labels).toContain('这一年最常点赞');
    expect(people.data.lines.find((l) => l.label === '这一年最常评论').text).toContain('小明');

    const visitors = byId(chapters, 'visitors');
    expect(visitors.data.topVisitors).toHaveLength(2);
    expect(visitors.data.cells.map((c) => c.label)).toEqual(['访客总人次', '访客人数']);

    const places = byId(chapters, 'places');
    expect(places).toBeTruthy();
    expect(places.title).toBe('去过的地方');
    expect(places.data.groups[0]).toMatchObject({ label: '北京', value: 1 });

    // 无地点数据时章节自动省略
    const noPlaces = buildChapters(s, { ...loadedDetail, locationCount: 0, topLocations: [] });
    expect(byId(noPlaces, 'places')).toBeUndefined();
  });

  it('单年没有新增好友时文案准确，不误报“好友档案还空着”', () => {
    const s = makeStats({ year: 2024 });
    expect(s.friendTotal).toBe(0);
    expect(s.allFriendTotal).toBe(2);
    const chapters = buildChapters(s, loadedDetail);
    const dist = byId(chapters, 'friend-dist');
    expect(dist.text).toContain('没有新加入的好友');
    expect(dist.text).not.toContain('好友档案还空着');
    expect(dist.accent).toBe('0 位新增');
  });

  it('年报视图使用 anime.js v4 合法缓动名，避免动画抛错导致引文/词云透明', () => {
    const code = readFileSync(path.join(rootDir, 'archive-viewer/src/views/AnnualReportView.vue'), 'utf8');
    expect(code).not.toMatch(/easeOutCubic|easeOutBack/);
    expect(code).toContain("ease: 'outCubic'");
    expect(code).toContain("ease: 'outBack'");
    // 年度词不再误走柱状图分支
    expect(code).toContain("return ['years', 'habits', 'months', 'night', 'visitors'].includes(id)");
  });

  it('空档案也不报错，且不渲染地点等可选章节', () => {
    const empty = aggregateIndex({
      messages: [], albums: [], friends: [], visitors: [], ...emptyOther,
      year: 'all', nickname: '', uin: '',
    });
    const chapters = buildChapters(empty, { ...emptyDetail, loaded: true });
    expect(byId(chapters, 'cover').title).toBe('档案的序章');
    expect(byId(chapters, 'places')).toBeUndefined();
    expect(chapters.map((c) => c.num)).toEqual(
      chapters.map((_, i) => `§ ${String(i + 1).padStart(2, '0')}`)
    );
  });

  it('评论区章节：评论/回复/本人补充统计，最热闹一条与评论摘录', () => {
    const s = makeStats();
    const chapters = buildChapters(s, { ...richDetail, totalMessages: 4 });
    const ch = byId(chapters, 'comments');
    expect(ch.data.cells).toEqual([
      { label: '收到评论', value: 5 },
      { label: '二级回复', value: 2 },
      { label: '你的补充', value: 2 },
    ]);
    expect(ch.text).toContain('<em>5</em> 条评论');
    expect(ch.text).toContain('<em>2</em> 条回复');
    expect(ch.text).toContain('<em>2</em> 条是你自己的补充');
    expect(ch.text).toContain('有 2 条等来了留言');
    expect(ch.text).toContain('小明');
    expect(ch.data.post.tid).toBe('m4');
    expect(ch.data.post.comments).toHaveLength(2);
    expect(ch.data.post.comments[1]).toMatchObject({ isOwner: true, text: '是呀' });
  });

  it('评论区章节：没有评论时文案克制、无卡片数据', () => {
    const chapters = buildChapters(makeStats(), loadedDetail);
    const ch = byId(chapters, 'comments');
    expect(ch.data.cells).toEqual([]);
    expect(ch.data.post).toBeNull();
    expect(ch.text).toContain('安安静静');
  });

  it('互动高光 / 首尾卡片优先使用全量正文；人物志带评论/点赞榜；配图细节', () => {
    const chapters = buildChapters(makeStats(), { ...richDetail, totalMessages: 4 });
    expect(byId(chapters, 'highlight').data.topLike.title).toContain('也把想说的话都慢慢说完了');
    expect(byId(chapters, 'highlight').data.topComment.title).toContain('也把想说的话都慢慢说完了');
    expect(byId(chapters, 'first').data.first.title).toContain('全量正文没有截断');
    const people = byId(chapters, 'people');
    expect(people.data.commentRank.map((p) => p.name)).toEqual(['小明', '小刚']);
    expect(people.data.likeRank.map((p) => p.name)).toEqual(['小红', '小美']);
    const mix = byId(chapters, 'mix');
    expect(mix.text).toContain('<em>9</em> 张图片');
    expect(mix.text).toContain('<em>2</em> 条只发了图');
  });

  it('设备章节：设备榜、最早/最近设备，无设备时省略', () => {
    const chapters = buildChapters(makeStats(), richDetail);
    const ch = byId(chapters, 'devices');
    expect(ch.title).toBe('记录的设备');
    expect(ch.data.groups[0]).toMatchObject({ label: '荣耀GT Pro', value: 2 });
    expect(ch.text).toContain('荣耀GT Pro');
    expect(ch.text).toContain('最早的来自「荣耀GT Pro」');
    expect(ch.text).toContain('最近的来自「iPad」');
    const noDevices = buildChapters(makeStats(), { ...richDetail, sourcedCount: 0, devices: [] });
    expect(byId(noDevices, 'devices')).toBeUndefined();
  });

  it('主题章节：主题条与代表说说，无主题时省略', () => {
    const chapters = buildChapters(makeStats(), richDetail);
    const ch = byId(chapters, 'themes');
    expect(ch.title).toBe('常聊的主题');
    expect(ch.data.themes).toHaveLength(2);
    expect(ch.data.themes[0].example.tid).toBe('m4');
    expect(ch.text).toContain('学习与考试');
    const noThemes = buildChapters(makeStats(), { ...richDetail, themes: [] });
    expect(byId(noThemes, 'themes')).toBeUndefined();
  });

  it('日志章节：篇数/字数/Top 列表与标题转义，无日志时省略', () => {
    const chapters = buildChapters(makeStats(), richDetail);
    const ch = byId(chapters, 'blogs');
    expect(ch.title).toBe('日志与长文');
    expect(ch.data.cells).toEqual([
      { label: '日志篇数', value: 2 },
      { label: '累计字数', value: 500 },
      { label: '最长一篇', value: 400 },
    ]);
    expect(ch.data.topBlogs).toHaveLength(2);
    expect(ch.text).toContain('&lt;b&gt;长文&lt;/b&gt;');
    expect(ch.text).not.toContain('<b>长文</b>');
    const noBlogs = buildChapters(makeStats(), { ...richDetail, blogCount: 0, topBlogs: [] });
    expect(byId(noBlogs, 'blogs')).toBeUndefined();
  });

  it('文案中的用户名称统一转义（避免 v-html 注入）', () => {
    const s = makeStats({
      visitors: [
        { id: 'evil-1', visitor: { uin: 'evil', name: '<img src=x onerror=1>' }, visitedAt: ts('2024-01-02 12:00:00') },
        { id: 'evil-2', visitor: { uin: 'evil', name: '<img src=x onerror=1>' }, visitedAt: ts('2024-01-03 12:00:00') },
        { id: 'evil-3', visitor: { uin: 'evil', name: '<img src=x onerror=1>' }, visitedAt: ts('2024-01-04 12:00:00') },
      ],
    });
    const chapters = buildChapters(s, loadedDetail);
    const visitors = byId(chapters, 'visitors');
    expect(visitors.text).not.toContain('<img src=x');
    expect(visitors.text).toContain('&lt;img src=x onerror=1&gt;');
  });
});
