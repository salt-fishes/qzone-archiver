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
} from '../../archive-viewer/src/composables/useAnnualReport.ts';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const baseMessages = [
  { tid: 'm1', time: '2023-01-01 10:00:00', title: '2023 的第一条说说，记录生活', imgCount: 2, commentCount: 3, likeCount: 5 },
  { tid: 'm2', time: '2024-01-02 23:30:00', title: '深夜的碎碎念', imgCount: 0, commentCount: 1, likeCount: 2 },
  { tid: 'm3', time: '2024-01-03 23:40:00', title: '连续第二天', imgCount: 1, commentCount: 0, likeCount: 0 },
  { tid: 'm4', time: '2024-03-08 09:10:00', title: '隔了两个月，去北京', imgCount: 0, commentCount: 4, likeCount: 6 },
];

const baseAlbums = [
  { albumId: 'a1', name: '2023 的夏天', createTime: '2023-06-01 00:00:00', createTimestamp: 1685577600, photoCount: 10, coverUrl: '' },
  { albumId: 'a2', name: '2024 的旅行', createTime: '2024-03-08 00:00:00', createTimestamp: 1709856000, photoCount: 25, coverUrl: '' },
  { albumId: 'a3', name: '2024 的日常', createTime: '2024-05-01 00:00:00', createTimestamp: 1714521600, photoCount: 5, coverUrl: '' },
  { albumId: 'a4', name: '2024 的另一个相册', createTime: '2024-06-01 00:00:00', createTimestamp: 1717200000, photoCount: 3, coverUrl: '' },
];

const baseFriends = [
  { uin: 'f1', name: '老朋友', remark: '', groupName: '同学', addFriendTime: 1672531200, care: true, isFriend: true, deleted: false, intimacyScore: 8 },
  { uin: 'f2', name: '普通朋友', remark: '', groupName: '同学', addFriendTime: 1672531200, care: false, isFriend: true, deleted: false, intimacyScore: 2 },
];

const baseVisitors = [
  { uin: 'v1', name: '访客甲', time: '2024-01-02 12:00:00' },
  { uin: 'v1', name: '访客甲', time: '2024-01-03 12:00:00' },
  { uin: 'v1', name: '访客甲', time: '2024-01-04 12:00:00' },
  { uin: 'v2', name: '<img src=x onerror=1>', time: '2024-03-08 12:00:00' },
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
    expect(all.topAlbums.map((a) => a.albumId)).toEqual(['a2', 'a1', 'a3']);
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

  it('文案中的用户名称统一转义（避免 v-html 注入）', () => {
    const s = makeStats({
      visitors: [
        { uin: 'evil', name: '<img src=x onerror=1>', time: '2024-01-02 12:00:00' },
        { uin: 'evil', name: '<img src=x onerror=1>', time: '2024-01-03 12:00:00' },
        { uin: 'evil', name: '<img src=x onerror=1>', time: '2024-01-04 12:00:00' },
      ],
    });
    const chapters = buildChapters(s, loadedDetail);
    const visitors = byId(chapters, 'visitors');
    expect(visitors.text).not.toContain('<img src=x');
    expect(visitors.text).toContain('&lt;img src=x onerror=1&gt;');
  });
});
