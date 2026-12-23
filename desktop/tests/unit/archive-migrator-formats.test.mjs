/**
 * 档案迁移器多格式覆盖：旧 HTML、旧 JSON、三类来源混合、安全拒绝与损坏中止
 */
import { afterAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { migrateArchiveFields } from '../../src/main/services/archive-migrator.mjs';
import QZoneArchiveV2 from '../../src/shared/archive-v2.cjs';

const A = QZoneArchiveV2;
const roots = [];

function makeRoot(prefix) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  roots.push(root);
  return root;
}

function writeFile(root, rel, content) {
  const full = path.join(root, ...rel.split('/'));
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
  return full;
}

function writeLegacy(root, rel, key, data) {
  return writeFile(root, rel, `window.${key} = ${JSON.stringify(data)};`);
}

function writeJsonFile(root, rel, data) {
  return writeFile(root, rel, JSON.stringify(data));
}

function writeUser(root, extra = {}) {
  return writeLegacy(root, 'Common/json/user.js', 'userInfo', {
    uin: '12345',
    nick: '旧昵称',
    spacename: '空间名称',
    desc: '空间描述',
    signature: '签名',
    custom_avatar: 'Common/images/12345',
    ...extra,
  });
}

function readFileRel(root, rel) {
  return fs.readFileSync(path.join(root, ...rel.split('/')), 'utf8');
}

function readDoc(root, rel) {
  const text = readFileRel(root, rel);
  const match = /^\(window\.QZ_ARCHIVE_DATA = window\.QZ_ARCHIVE_DATA \|\| \{\}\)\[("(?:[^"\\]|\\.)*")\] = ([\s\S]*);\s*$/.exec(text);
  expect(match, `v2 文档格式不正确：${rel}`).toBeTruthy();
  return { key: JSON.parse(match[1]), data: JSON.parse(match[2]) };
}

function readManifest(root) {
  const text = readFileRel(root, 'Common/archive.js');
  expect(text.startsWith('window.QZ_ARCHIVE = ')).toBe(true);
  return JSON.parse(text.slice('window.QZ_ARCHIVE = '.length).replace(/;\s*$/, ''));
}

function listFiles(root) {
  return fs
    .readdirSync(root, { recursive: true })
    .map((p) => String(p).replace(/\\/g, '/'))
    .filter((p) => fs.statSync(path.join(root, ...p.split('/'))).isFile())
    .sort();
}

function base64(text) {
  return Buffer.from(text, 'utf8').toString('base64');
}

function rawMessage(id, content, time = 1704067200) {
  return {
    tid: id,
    uin: 100,
    name: '作者',
    custom_content: content,
    created_time: time,
    custom_create_time: '2024-01-01 08:00:00',
    custom_comments: [],
    likes: [],
  };
}

function rawArticle(id, title, time = 1704067200) {
  return {
    blogId: id,
    blogid: id,
    custom_title: title,
    category: '分类',
    pubTime: '2024-01-01 08:00:00',
    pubtime: time,
    custom_html: base64(`<p>${title}正文</p>`),
    html: base64(`<p>${title}正文</p>`),
    img: [],
    comments: [],
    likes: [],
  };
}

function rawAlbum(id, name) {
  return {
    id,
    name,
    className: '生活',
    desc: '相册描述',
    createtime: 1704067200,
    modifytime: 1704153600,
    allowAccess: 1,
    custom_filepath: 'Albums/images/cover.jpg',
    photoList: [
      {
        picKey: `${id}-p1`,
        name: '照片1',
        is_video: false,
        uploadTime: '2024-01-01 00:00:00',
        custom_filepath: 'Albums/生活/相册/01.jpg',
        custom_url: 'https://cdn/p1.jpg',
      },
    ],
  };
}

function rawVideo(id) {
  return {
    vid: id,
    title: '视频标题',
    desc: '视频描述',
    uploadTime: 1704067200,
    custom_filepath: 'Videos/1.mp4',
    custom_url: 'https://cdn/v1.mp4',
  };
}

function rawBoard(id) {
  return {
    id,
    uin: 100,
    nickname: '留言人',
    pubtime: '2024-01-01 08:00:00',
    secret: 0,
    htmlContent: '<p>留言内容</p>',
    replyList: [],
  };
}

function rawFavorite(id) {
  return {
    id,
    type: 5,
    create_time: 1704067200,
    custom_abstract: '收藏摘要',
    shuoshuo_info: {
      owner_uin: 200,
      owner_name: '说说作者',
      reason: '原因',
      detail_shuoshuo_info: { content: '正文' },
    },
    custom_images: [],
    custom_origin_images: [],
    custom_videos: [],
    custom_audios: [],
  };
}

function rawShare(id) {
  return {
    id,
    uin: '12345',
    nickname: '分享者',
    type: 4,
    desc: '分享描述',
    shareTime: 1704067200,
    source: {
      title: '来源标题',
      desc: '来源描述',
      url: 'https://src.test',
      images: [{ custom_filepath: 'Shares/images/share.jpg', custom_url: 'https://cdn/share.jpg' }],
    },
    comments: [],
    likes: [],
  };
}

function rawVisitor(uin, time) {
  return {
    uin,
    name: `访客${uin}`,
    time,
    src: 41,
    uins: [{ uin: 99, name: '同访客', time: time - 100 }],
    shuoshuoes: [{ id: `s-${uin}`, title: '说说', url: 'https://mood' }],
    blogs: [],
    photoes: [],
    shares: [],
  };
}

function rawFriend(uin) {
  return {
    uin,
    nick: '好友昵称',
    remark: '好友备注',
    groupName: '同学',
    groupid: 5,
    addFriendTime: 1704067200,
    intimacyScore: 10,
    care: false,
    isFriend: 1,
    deleted: false,
    access: true,
    custom_avatar: 'Common/images/10001',
  };
}

afterAll(() => {
  for (const root of roots) {
    try {
      fs.rmSync(root, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
});

describe('迁移器安全拒绝：仅 user.js / Markdown / Excel', () => {
  it('仅有 Common/json/user.js 与旧导出文件时中止，不写盘、不删文件，字节不变', () => {
    const root = makeRoot('qzone-migrate-useronly-');
    const user = writeUser(root);
    const xlsx = writeFile(root, 'Friends/QQ好友.xlsx', Buffer.from([0x50, 0x4b, 0x03, 0x04]));
    const md = writeFile(root, 'Messages/2024.md', '# 旧 Markdown 导出');
    const before = listFiles(root);
    const userBytes = fs.readFileSync(user);
    const xlsxBytes = fs.readFileSync(xlsx);
    const mdBytes = fs.readFileSync(md);

    const dry = migrateArchiveFields(root, { write: false });
    expect(dry.aborted).toBe(true);
    expect(dry.unsupported).toBe(true);
    expect(dry.alreadyV2).toBe(false);
    expect(dry.filesChanged).toBe(0);
    expect(dry.changedFiles).toEqual([]);
    expect(dry.writtenFiles).toEqual([]);
    expect(dry.deletedFiles).toEqual([]);
    expect(dry.errors).toHaveLength(1);
    expect(dry.errors[0].message).toContain('Common/json/user.js');
    expect(listFiles(root)).toEqual(before);

    const write = migrateArchiveFields(root, { write: true });
    expect(write.aborted).toBe(true);
    expect(write.unsupported).toBe(true);
    expect(write.filesChanged).toBe(0);
    expect(write.deletedFiles).toEqual([]);
    expect(listFiles(root)).toEqual(before);
    expect(fs.existsSync(path.join(root, 'Common/archive.js'))).toBe(false);
    expect(fs.readFileSync(user).equals(userBytes)).toBe(true);
    expect(fs.readFileSync(xlsx).equals(xlsxBytes)).toBe(true);
    expect(fs.readFileSync(md).equals(mdBytes)).toBe(true);
  });

  it('空目录或仅 Markdown 导出（无 user.js）同样安全拒绝', () => {
    const root = makeRoot('qzone-migrate-mdonly-');
    writeFile(root, 'Blogs/日志.md', '# 日志');
    const before = listFiles(root);

    const result = migrateArchiveFields(root, { write: true });
    expect(result.aborted).toBe(true);
    expect(result.unsupported).toBe(true);
    expect(result.filesChanged).toBe(0);
    expect(result.errors[0].message).toContain('未检测到可迁移的结构化旧数据');
    expect(listFiles(root)).toEqual(before);
  });
});

describe('旧 HTML 导出迁移：Module/json/*.js 原始数据副本', () => {
  it('识别全部模块、生成 v2 文档并保留原始 JSON/HTML 文件', () => {
    const root = makeRoot('qzone-migrate-html-');
    const user = writeUser(root);
    const sources = {
      'Messages/json/messages.js': writeLegacy(root, 'Messages/json/messages.js', 'messages', [
        rawMessage('m1', '说说内容'),
      ]),
      'Blogs/json/blogs.js': writeLegacy(root, 'Blogs/json/blogs.js', 'blogs', [
        rawArticle(1001, '日志标题'),
      ]),
      'Diaries/json/diaries.js': writeLegacy(root, 'Diaries/json/diaries.js', 'diaries', [
        rawArticle(2001, '日记标题'),
      ]),
      'Albums/json/albums.js': writeLegacy(root, 'Albums/json/albums.js', 'albums', [
        rawAlbum('album-1', '相册一'),
      ]),
      'Videos/json/videos.js': writeLegacy(root, 'Videos/json/videos.js', 'videos', [rawVideo('v1')]),
      'Boards/json/boards.js': writeLegacy(root, 'Boards/json/boards.js', 'boardInfo', {
        items: [rawBoard('b1')],
        authorInfo: { message: '<p>主人寄语</p>', sign: '主人签名' },
        total: 1,
      }),
      'Favorites/json/favorites.js': writeLegacy(root, 'Favorites/json/favorites.js', 'favorites', [
        rawFavorite(9),
      ]),
      'Shares/json/shares.js': writeLegacy(root, 'Shares/json/shares.js', 'shares', [rawShare(101)]),
      'Visitors/json/visitors.js': writeLegacy(root, 'Visitors/json/visitors.js', 'visitorInfo', {
        items: [rawVisitor(14, 1704067200)],
        total: 1,
      }),
      'Friends/json/friends.js': writeLegacy(root, 'Friends/json/friends.js', 'friends', [rawFriend(10001)]),
    };
    const oldHtml = writeFile(root, 'Messages/2024.html', '<html>old</html>');
    const originals = [user, oldHtml, ...Object.values(sources)];
    const originalBytes = originals.map((file) => fs.readFileSync(file));

    const preview = migrateArchiveFields(root, { write: false, generatedAt: 1700000000 });
    expect(preview.aborted).toBe(false);
    expect(preview.unsupported).toBe(false);
    expect(preview.filesChanged).toBeGreaterThan(0);
    expect(preview.sources.map((s) => s.type)).toEqual(Array(10).fill('html'));
    expect(preview.deletedFiles).toEqual([]);
    expect(preview.preservedFiles).toContain('Common/json/user.js');
    for (const rel of Object.keys(sources)) expect(preview.preservedFiles).toContain(rel);
    expect(preview.stats).toEqual({
      messages: 1,
      blogs: 1,
      diaries: 1,
      photos: 1,
      videos: 1,
      boards: 1,
      favorites: 1,
      shares: 1,
      friends: 1,
      visitors: 1,
    });
    expect(fs.existsSync(path.join(root, 'Common/archive.js'))).toBe(false);

    const done = migrateArchiveFields(root, { write: true, generatedAt: 1700000000 });
    expect(done.filesChanged).toBe(preview.filesChanged);
    expect(done.deletedFiles).toEqual([]);
    expect(readManifest(root).stats).toEqual(preview.stats);

    // 原始 HTML / JSON / user.js 全部保留且字节不变
    originals.forEach((file, idx) => {
      expect(fs.existsSync(file), `原始文件应保留：${file}`).toBe(true);
      expect(fs.readFileSync(file).equals(originalBytes[idx])).toBe(true);
    });

    expect(readDoc(root, 'Messages/data/index.js').data[0]).toMatchObject({ id: 'm1', summary: '说说内容' });
    expect(readDoc(root, 'Messages/data/year-2024.js').data[0].id).toBe('m1');
    expect(readDoc(root, 'Blogs/data/year-2024.js').data[0]).toMatchObject({
      id: '1001',
      title: '日志标题',
    });
    expect(readDoc(root, 'Blogs/data/year-2024.js').data[0].contentHtml).toContain('正文');
    expect(readDoc(root, 'Diaries/data/year-2024.js').data[0]).toMatchObject({ id: '2001', title: '日记标题' });
    const albumIndex = readDoc(root, A.docPath(A.indexDocKey('Photos'))).data;
    expect(albumIndex).toEqual([expect.objectContaining({ id: 'album-1', name: '相册一', photoCount: 1 })]);
    const album = readDoc(root, A.docPath(A.albumDocKey('album-1'))).data;
    expect(album.photos).toHaveLength(1);
    expect(readDoc(root, 'Videos/data/year-2024.js').data[0]).toMatchObject({ id: 'v1', isLocal: true });
    expect(readDoc(root, A.docPath(A.boardsAuthorDocKey())).data).toMatchObject({
      message: '<p>主人寄语</p>',
      sign: '主人签名',
    });
    expect(readDoc(root, 'Boards/data/year-2024.js').data[0]).toMatchObject({ id: 'b1', replyCount: 0 });
    expect(readDoc(root, 'Favorites/data/year-2024.js').data[0]).toMatchObject({ id: '9', typeLabel: '说说' });
    expect(readDoc(root, 'Shares/data/year-2024.js').data[0]).toMatchObject({ id: '101', sourceTitle: '来源标题' });
    expect(readDoc(root, 'Visitors/data/year-2024.js').data[0]).toMatchObject({
      id: '14_1704067200',
      visitor: { uin: '14', name: '访客14' },
    });
    expect(readDoc(root, A.docPath(A.indexDocKey('Friends'))).data[0]).toMatchObject({
      uin: '10001',
      nickname: '好友昵称',
      remark: '好友备注',
    });
    expect(fs.existsSync(path.join(root, 'Common/spa/index.html'))).toBe(true);

    const again = migrateArchiveFields(root, { write: true });
    expect(again.alreadyV2).toBe(true);
    expect(again.filesChanged).toBe(0);
  });
});

describe('旧 JSON 导出迁移：原始 .json（汇总/年份/相册目录）', () => {
  it('汇总文件优先、兼容对象结构与相册汇总，保留原始文件', () => {
    const root = makeRoot('qzone-migrate-json-');
    const user = writeUser(root);
    const sources = {
      'Messages/messages.json': writeJsonFile(root, 'Messages/messages.json', [
        rawMessage('m1', '说说一'),
        rawMessage('m2', '说说二'),
      ]),
      // 年份文件与汇总重复：汇总存在时不重复计数
      'Messages/2024.json': writeJsonFile(root, 'Messages/2024.json', [rawMessage('m1', '说说一')]),
      'Blogs/blogs.json': writeJsonFile(root, 'Blogs/blogs.json', [rawArticle(1001, '日志标题')]),
      'Diaries/diaries.json': writeJsonFile(root, 'Diaries/diaries.json', [rawArticle(2001, '日记标题')]),
      'Albums/albums.json': writeJsonFile(root, 'Albums/albums.json', [rawAlbum('album-1', '相册一')]),
      'Videos/videos.json': writeJsonFile(root, 'Videos/videos.json', [rawVideo('v1')]),
      'Boards/boards.json': writeJsonFile(root, 'Boards/boards.json', {
        items: [rawBoard('b1')],
        authorInfo: { message: '<p>主人寄语</p>', sign: '签名' },
        total: 1,
      }),
      'Favorites/favorites.json': writeJsonFile(root, 'Favorites/favorites.json', [rawFavorite(9)]),
      'Shares/shares.json': writeJsonFile(root, 'Shares/shares.json', [rawShare(101)]),
      'Visitors/visitors.json': writeJsonFile(root, 'Visitors/visitors.json', {
        items: [rawVisitor(14, 1704067200)],
        total: 1,
      }),
      'Friends/friends.json': writeJsonFile(root, 'Friends/friends.json', [rawFriend(10001)]),
    };
    const originalBytes = [user, ...Object.values(sources)].map((file) => fs.readFileSync(file));
    const originals = [user, ...Object.values(sources)];

    const preview = migrateArchiveFields(root, { write: false, generatedAt: 1700000000 });
    expect(preview.aborted).toBe(false);
    expect(preview.sources.map((s) => s.type)).toEqual(Array(10).fill('json'));
    expect(preview.deletedFiles).toEqual([]);
    expect(preview.preservedFiles).toContain('Common/json/user.js');
    for (const rel of Object.keys(sources)) expect(preview.preservedFiles).toContain(rel);
    expect(preview.stats).toEqual({
      messages: 2,
      blogs: 1,
      diaries: 1,
      photos: 1,
      videos: 1,
      boards: 1,
      favorites: 1,
      shares: 1,
      friends: 1,
      visitors: 1,
    });

    const done = migrateArchiveFields(root, { write: true, generatedAt: 1700000000 });
    expect(done.deletedFiles).toEqual([]);
    expect(readManifest(root).stats).toEqual(preview.stats);
    expect(readDoc(root, A.docPath(A.indexDocKey('Messages'))).data).toHaveLength(2);
    expect(readDoc(root, A.docPath(A.yearDocKey('Messages', '2024'))).data).toHaveLength(2);
    expect(readDoc(root, A.docPath(A.boardsAuthorDocKey())).data.sign).toBe('签名');
    expect(readDoc(root, A.docPath(A.albumDocKey('album-1'))).data.name).toBe('相册一');
    expect(readDoc(root, A.docPath(A.yearDocKey('Visitors', '2024'))).data[0].visitor.uin).toBe('14');
    expect(readDoc(root, A.docPath(A.indexDocKey('Friends'))).data[0].uin).toBe('10001');

    originals.forEach((file, idx) => {
      expect(fs.existsSync(file), `原始文件应保留：${file}`).toBe(true);
      expect(fs.readFileSync(file).equals(originalBytes[idx])).toBe(true);
    });
    expect(migrateArchiveFields(root, { write: true }).alreadyV2).toBe(true);
  });

  it('汇总缺失时回退年份文件、访客/留言对象与相册目录 JSON', () => {
    const root = makeRoot('qzone-migrate-json-fallback-');
    writeUser(root);
    writeJsonFile(root, 'Messages/2024.json', [rawMessage('m2024', '2024 说说', 1704067200)]);
    writeJsonFile(root, 'Messages/2023.json', [rawMessage('m2023', '2023 说说', 1672531200)]);
    writeJsonFile(root, 'Videos/2024.json', [rawVideo('v1')]);
    writeJsonFile(root, 'Favorites/2024.json', [rawFavorite(9)]);
    writeJsonFile(root, 'Shares/2024.json', [rawShare(101)]);
    writeJsonFile(root, 'Boards/2024.json', {
      items: [rawBoard('b1')],
      authorInfo: { message: '<p>年份寄语</p>', sign: '年份签名' },
      total: 1,
    });
    writeJsonFile(root, 'Visitors/2026.json', { total: 1, items: [rawVisitor(14, 1794785868)] });
    writeJsonFile(root, 'Visitors/2025.json', { total: 1, items: [rawVisitor(15, 1763251200)] });
    // 相册汇总缺失：从 Albums/<分类>/<相册目录>/*.json 重组相册，目录名带排序前缀
    writeJsonFile(root, 'Albums/生活/01_我的相册/我的相册.json', [
      {
        picKey: 'p1',
        name: '照片1',
        is_video: false,
        uploadTime: '2024-01-01 00:00:00',
        custom_filepath: 'Albums/生活/01_我的相册/01.jpg',
        custom_url: 'https://cdn/p1.jpg',
      },
      {
        picKey: 'p2',
        name: '照片2',
        is_video: false,
        uploadTime: '2024-01-02 00:00:00',
        custom_filepath: 'Albums/生活/01_我的相册/02.jpg',
        custom_url: 'https://cdn/p2.jpg',
      },
    ]);

    const preview = migrateArchiveFields(root, { write: false, generatedAt: 1700000000 });
    expect(preview.aborted).toBe(false);
    expect(preview.stats).toEqual({
      messages: 2,
      blogs: 0,
      diaries: 0,
      photos: 2,
      videos: 1,
      boards: 1,
      favorites: 1,
      shares: 1,
      friends: 0,
      visitors: 2,
    });
    expect(preview.preservedFiles).toContain('Messages/2024.json');
    expect(preview.preservedFiles).toContain('Albums/生活/01_我的相册/我的相册.json');

    const done = migrateArchiveFields(root, { write: true, generatedAt: 1700000000 });
    expect(done.aborted).toBe(false);
    expect(readDoc(root, A.docPath(A.yearDocKey('Messages', '2024'))).data[0].id).toBe('m2024');
    expect(readDoc(root, A.docPath(A.yearDocKey('Messages', '2023'))).data[0].id).toBe('m2023');
    expect(readDoc(root, A.docPath(A.yearDocKey('Visitors', '2026'))).data[0].visitor.uin).toBe('14');
    expect(readDoc(root, A.docPath(A.yearDocKey('Visitors', '2025'))).data[0].visitor.uin).toBe('15');
    expect(readDoc(root, A.docPath(A.boardsAuthorDocKey())).data).toMatchObject({
      message: '<p>年份寄语</p>',
      sign: '年份签名',
    });

    const albumIndex = readDoc(root, A.docPath(A.indexDocKey('Photos'))).data;
    expect(albumIndex).toHaveLength(1);
    expect(albumIndex[0]).toMatchObject({
      name: '我的相册',
      category: '生活',
      photoCount: 2,
    });
    expect(albumIndex[0].id).toMatch(/^albumdir-/);
    const albumDoc = readDoc(root, A.docPath(A.albumDocKey(albumIndex[0].id))).data;
    expect(albumDoc.photos.map((p) => p.id)).toEqual(['p1', 'p2']);
  });
});

describe('混合来源：按模块优先级合并并区分删除/保留策略', () => {
  it('Messages 取 SPA、Blogs 取 HTML、Videos 取 JSON；只删 SPA 数据并保留 user.js / HTML / JSON', () => {
    const root = makeRoot('qzone-migrate-mixed-');
    const user = writeUser(root);
    const spaIndex = writeLegacy(root, 'Messages/data/messages-index.js', 'messagesIndex', [
      { tid: 'm-spa', custom_content: 'SPA 说说' },
    ]);
    const spaYear = writeLegacy(root, 'Messages/data/messages-2024.js', 'messages_2024', [
      rawMessage('m-spa', 'SPA 说说'),
    ]);
    // 同模块 HTML 侧车存在但优先级低于 SPA：不参与统计且保留
    const htmlMessages = writeLegacy(root, 'Messages/json/messages.js', 'messages', [
      rawMessage('m-html-1', 'HTML 说说一'),
      rawMessage('m-html-2', 'HTML 说说二'),
    ]);
    const htmlBlogs = writeLegacy(root, 'Blogs/json/blogs.js', 'blogs', [rawArticle(1001, 'HTML 日志')]);
    const jsonVideos = writeJsonFile(root, 'Videos/videos.json', [rawVideo('v-json')]);

    const preview = migrateArchiveFields(root, { write: false, generatedAt: 1700000000 });
    expect(preview.aborted).toBe(false);
    const byModule = Object.fromEntries(preview.sources.map((s) => [s.module, s.type]));
    expect(byModule).toMatchObject({ Messages: 'spa', Blogs: 'html', Videos: 'json' });
    expect(preview.stats.messages).toBe(1);
    expect(preview.stats.blogs).toBe(1);
    expect(preview.stats.videos).toBe(1);
    expect(preview.deletedFiles).toContain('Messages/data/messages-index.js');
    expect(preview.deletedFiles).toContain('Messages/data/messages-2024.js');
    expect(preview.deletedFiles).not.toContain('Common/json/user.js');
    expect(preview.deletedFiles).not.toContain('Messages/json/messages.js');
    expect(preview.preservedFiles).toEqual(
      expect.arrayContaining([
        'Common/json/user.js',
        'Messages/json/messages.js',
        'Blogs/json/blogs.js',
        'Videos/videos.json',
      ])
    );

    const done = migrateArchiveFields(root, { write: true, generatedAt: 1700000000 });
    expect(done.aborted).toBe(false);
    expect(fs.existsSync(spaIndex)).toBe(false);
    expect(fs.existsSync(spaYear)).toBe(false);
    expect(fs.existsSync(user)).toBe(true);
    expect(fs.existsSync(htmlMessages)).toBe(true);
    expect(fs.existsSync(htmlBlogs)).toBe(true);
    expect(fs.existsSync(jsonVideos)).toBe(true);
    expect(readManifest(root).stats).toMatchObject({ messages: 1, blogs: 1, videos: 1 });
    expect(readDoc(root, 'Messages/data/year-2024.js').data[0].id).toBe('m-spa');
    expect(readDoc(root, 'Blogs/data/year-2024.js').data[0].id).toBe('1001');
    expect(readDoc(root, 'Videos/data/year-2024.js').data[0].id).toBe('v-json');
  });
});

describe('损坏与结构不符：整体中止不写盘', () => {
  it('旧 HTML 侧车损坏时中止，保留全部原文件', () => {
    const root = makeRoot('qzone-migrate-html-bad-');
    const user = writeUser(root);
    writeLegacy(root, 'Messages/json/messages.js', 'messages', [rawMessage('m1', '说说')]);
    const bad = writeFile(root, 'Blogs/json/blogs.js', 'window.blogs = [broken');
    const before = listFiles(root);

    const result = migrateArchiveFields(root, { write: true });
    expect(result.aborted).toBe(true);
    expect(result.unsupported).toBe(false);
    expect(result.filesChanged).toBe(0);
    expect(result.changedFiles).toEqual([]);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0].file).toBe('Blogs/json/blogs.js');
    expect(listFiles(root)).toEqual(before);
    expect(fs.readFileSync(bad, 'utf8')).toBe('window.blogs = [broken');
    expect(fs.existsSync(user)).toBe(true);
    expect(fs.existsSync(path.join(root, 'Common/archive.js'))).toBe(false);
  });

  it('写盘中途失败时清单尚未写入，不会留下被误判为 v2 的半成品；修复后可重试', () => {
    const root = makeRoot('qzone-migrate-write-fail-');
    writeUser(root);
    const source = writeLegacy(root, 'Messages/json/messages.js', 'messages', [rawMessage('m1', '说说')]);
    // 用同名目录阻塞 year 文档写入（写入顺序：文档 → 查看器 → 清单最后）
    const blocker = path.join(root, 'Messages', 'data', 'year-2024.js');
    fs.mkdirSync(blocker, { recursive: true });

    expect(() => migrateArchiveFields(root, { write: true })).toThrow();
    expect(fs.existsSync(path.join(root, 'Common/archive.js'))).toBe(false);
    expect(fs.existsSync(source)).toBe(true);
    expect(migrateArchiveFields(root, { write: false }).aborted).toBe(false);

    fs.rmSync(blocker, { recursive: true, force: true });
    const retried = migrateArchiveFields(root, { write: true });
    expect(retried.aborted).toBe(false);
    expect(fs.existsSync(path.join(root, 'Common/archive.js'))).toBe(true);
    expect(fs.existsSync(source)).toBe(true);
    expect(readDoc(root, 'Messages/data/year-2024.js').data[0].id).toBe('m1');
  });

  it('旧 JSON 结构不符合预期（如 Visitors 缺少 items）时整体中止', () => {
    const root = makeRoot('qzone-migrate-json-shape-');
    writeUser(root);
    writeJsonFile(root, 'Messages/messages.json', [rawMessage('m1', '说说')]);
    writeJsonFile(root, 'Visitors/visitors.json', { foo: 'bar' });
    const before = listFiles(root);

    const result = migrateArchiveFields(root, { write: true });
    expect(result.aborted).toBe(true);
    expect(result.filesChanged).toBe(0);
    expect(result.errors.some((e) => e.file === 'Visitors/visitors.json')).toBe(true);
    expect(result.errors[0].message).toContain('数据结构不符合预期');
    expect(listFiles(root)).toEqual(before);
    expect(fs.existsSync(path.join(root, 'Common/archive.js'))).toBe(false);
  });
});
