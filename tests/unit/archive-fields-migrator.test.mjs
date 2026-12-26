/**
 * 档案 v1 → v2 迁移器（scripts/migrate-archive-fields.mjs）
 */
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  migrateArchiveFields,
  parseWindowAssignment,
} from '../../scripts/migrate-archive-fields.mjs';
import QZoneArchiveV2 from '../../src/shared/archive-v2.cjs';

function writeLegacy(root, rel, key, data) {
  const full = path.join(root, ...rel.split('/'));
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, `window.${key} = ${JSON.stringify(data)};`, 'utf8');
  return full;
}

function writeFile(root, rel, content) {
  const full = path.join(root, ...rel.split('/'));
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
  return full;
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

function makeArchive() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'qzone-migrate-v2-'));
  const files = {};

  // 媒体文件（保留不动；覆盖原始嵌套 MIME / 归一后缀 / 无后缀裸文件三种旧路径）
  writeFile(root, 'Common/images/12345', 'avatar');
  writeFile(root, 'Common/images/10001', 'friend-avatar');
  writeFile(root, 'Messages/images/bare', 'bare');
  writeFile(root, 'Messages/images/norm.jpeg', 'norm');
  writeFile(root, 'Messages/images/raw.image/jpeg', 'raw');
  writeFile(root, 'Blogs/images/blog.jpeg', 'blog-img');
  writeFile(root, 'Boards/images/board.jpeg', 'board-img');
  writeFile(root, 'Shares/images/share.jpeg', 'share-img');
  writeFile(root, 'Common/json/config.js', 'window.QZone_Config = {"keep":true};');
  writeFile(root, 'manifest.json', '{"keep":true}');

  files.user = writeLegacy(root, 'Common/json/user.js', 'userInfo', {
    uin: 'o12345',
    nick: '旧昵称',
    spacename: '空间名称',
    desc: '空间描述',
    signature: '签名',
    avatar: '',
    custom_avatar: 'Common/images/12345',
    isOwner: true,
    messages: 999,
  });

  files.messagesIndex = writeLegacy(root, 'Messages/data/messages-index.js', 'messagesIndex', [
    { tid: 'm1', time: '2024-01-01 08:00:00', title: '说说内容' },
  ]);
  const blogHtml = Buffer.from('<p>日志正文</p><img src="images/blog.image/jpeg"><a href="https://x.test">外链</a>', 'utf8').toString('base64');
  files.messages2024 = writeLegacy(root, 'Messages/data/messages-2024.js', 'messages_2024', [
    {
      tid: 'm1',
      uin: 100,
      name: '作者',
      custom_content: '说说内容',
      created_time: 1704067200,
      custom_create_time: '2024-01-01 08:00:00',
      custom_images: [
        { custom_filepath: 'images/bare.image/jpeg', custom_url: 'https://cdn/bare.jpg' },
        { custom_filepath: 'images/norm.image/jpeg', custom_url: 'https://cdn/norm.jpg' },
        { custom_filepath: 'images/raw.image/jpeg', custom_url: 'https://cdn/raw.jpg' },
      ],
      custom_comments: [
        {
          poster: { id: 7, nick: '评论者' },
          content: '评论',
          create_time: 1704067201,
          list_3: [{ uin: 8, name: '回复者', content: '回复', create_time: 1704067202 }],
        },
      ],
      likes: [{ fuin: 9, nick: '点赞者' }],
    },
  ]);
  files.messagesDeleted = writeLegacy(root, 'Messages/data/messages-deleted.js', 'messagesDeleted', [
    { tid: 'd1', custom_content: '已删除说说', custom_create_time: '2020-01-01 00:00:00' },
  ]);

  files.blogsIndex = writeLegacy(root, 'Blogs/data/blogs-index.js', 'blogsIndex', [
    { blogId: 1276601596, title: '日志标题' },
  ]);
  files.blogs2010 = writeLegacy(root, 'Blogs/data/blogs-2010.js', 'blogs_2010', [
    {
      blogId: 1276601596,
      blogid: 1276601596,
      custom_title: '日志标题',
      category: '个人日记',
      pubTime: '2010-06-15 19:33',
      pubtime: 1276601596,
      custom_html: blogHtml,
      html: blogHtml,
      img: [],
      comments: [{ id: 1, poster: { id: '1352392152', name: '评论人' }, content: '评', postTime: 1276601617, replies: [] }],
      likes: [],
      replynum: 1,
    },
  ]);

  files.boardsAuthor = writeLegacy(root, 'Boards/data/boards-author.js', 'boardsAuthor', {
    message: '<img src="images/board.image/jpeg">',
    sign: '主人签名',
  });
  files.boards2015 = writeLegacy(root, 'Boards/data/boards-2015.js', 'boards_2015', [
    {
      id: 'b1',
      uin: 1774001089,
      nickname: '留言人',
      pubtime: '2015-08-18 12:55:20',
      secret: 0,
      htmlContent: '<p>留言</p><img src="images/board.image/jpeg">',
      replyList: [
        { uin: 'o11', name: '回复人', content: '回复', time: '2015-08-18 13:00:00' },
      ],
    },
  ]);

  files.photosIndex = writeLegacy(root, 'Albums/data/photos-index.js', 'photosIndex', [
    { albumId: 'V14EAes30GeWUQ', name: '相册' },
    { albumId: 'V14EAes30GeWUQ', name: '重复相册' },
    { albumId: '521bc-abc', name: '私密' },
  ]);
  files.albumNormal = writeLegacy(root, 'Albums/data/photos-album-V14EAes30GeWUQ.js', 'photos_album_V14EAes30GeWUQ', {
    id: 'V14EAes30GeWUQ',
    name: '相册',
    desc: '相册描述',
    className: '生活',
    createtime: 1500633286,
    modifytime: 1704153600,
    allowAccess: 1,
    custom_filepath: 'images/cover.jpeg',
    custom_url: 'https://cdn/cover.jpg',
    photoList: [
      {
        picKey: 'p1',
        name: '照片1',
        is_video: false,
        uploadTime: '2024-01-01 00:00:00',
        custom_filepath: 'Albums/生活/相册/01_test.jpeg',
        custom_url: 'https://cdn/p1.jpg',
      },
    ],
  });
  files.albumNoAccess = writeLegacy(root, 'Albums/data/photos-album-521bc-abc.js', 'photos_album_521bc-abc', {
    id: '521bc-abc',
    name: '私密',
    allowAccess: 0,
    total: 5,
    className: '其他',
  });

  files.videos2021 = writeLegacy(root, 'Videos/data/videos-2021.js', 'videos_2021', [
    {
      vid: 'v1',
      title: '视频标题',
      desc: '视频描述',
      uploadTime: 1617873219,
      custom_filepath: '1_v1.mp4',
      custom_url: 'https://cdn/v1.mp4',
    },
  ]);
  files.favorites2024 = writeLegacy(root, 'Favorites/data/favorites-2024.js', 'favorites_2024', [
    {
      id: 9,
      type: 5,
      create_time: 1704067200,
      custom_abstract: '收藏摘要',
      shuoshuo_info: { owner_uin: 200, owner_name: '说说作者', reason: '原因', detail_shuoshuo_info: { content: '正文' } },
      custom_images: [],
      custom_origin_images: [],
      custom_videos: [],
      custom_audios: [],
    },
  ]);
  files.shares2016 = writeLegacy(root, 'Shares/data/shares-2016.js', 'shares_2016', [
    {
      id: 1483190210,
      uin: '1352392152',
      nickname: '分享者',
      type: 4,
      desc: '分享描述',
      shareTime: 1483190160,
      source: {
        title: '来源标题',
        desc: '来源描述',
        url: 'https://src.test',
        from: { name: '来源站', url: 'https://from.test' },
        count: 3,
        images: [{ custom_filepath: 'images/share.jpeg', custom_url: 'https://cdn/share.jpg' }],
      },
      comments: [],
      likes: [],
    },
  ]);
  files.visitors2026 = writeLegacy(root, 'Visitors/data/visitors-2026.js', 'visitors_2026', [
    {
      uin: 14,
      name: '访客甲',
      time: 1794785868,
      src: 41,
      uins: [{ uin: 15, name: '同访客', time: 1794785800 }],
      shuoshuoes: [{ id: 's1', name: '说说', url: 'https://mood' }],
      blogs: [],
      photoes: [],
      shares: [],
    },
  ]);
  files.friendsIndex = writeLegacy(root, 'Friends/data/friends-index.js', 'friendsIndex', [
    { uin: 10002, name: '旧索引好友' },
  ]);
  files.friendsGroup = writeLegacy(root, 'Friends/data/friends-group.js', 'friendsGroup', [
    {
      groupName: '同学',
      count: 1,
      friends: [
        {
          uin: 10001,
          nick: '好友昵称',
          remark: '好友备注',
          searchField: '10001 好友',
          groupName: '同学',
          groupid: 5,
          addFriendTime: 1704067200,
          intimacyScore: 10,
          care: false,
          isFriend: 1,
          deleted: false,
          access: true,
          custom_avatar: 'Common/images/10001',
        },
      ],
    },
  ]);

  return { root, files };
}

describe('migrate-archive-fields v1 → v2 迁移', () => {
  it('window.<key> 支持含 - 的旧变量名', () => {
    expect(parseWindowAssignment('window.photos_album_521bc-abc = {"id":"x"};')).toEqual({
      key: 'photos_album_521bc-abc',
      data: { id: 'x' },
    });
  });

  it('预览不写盘；--write 生成 v2 文档并清理旧数据；再次运行幂等 0 变化', () => {
    const { root, files } = makeArchive();
    const legacyRel = fs
      .readdirSync(root, { recursive: true })
      .map((p) => String(p).replace(/\\/g, '/'))
      .filter((p) => p.endsWith('.js') && !p.startsWith('Common/spa/') && p !== 'Common/json/config.js');

    const dry = migrateArchiveFields(root, { write: false, generatedAt: 1700000000 });
    expect(dry.alreadyV2).toBe(false);
    expect(dry.aborted).toBe(false);
    expect(dry.filesChanged).toBeGreaterThan(0);
    expect(dry.changedFiles).toContain('Common/archive.js');
    expect(dry.changedFiles).toContain('Messages/data/index.js');
    expect(dry.changedFiles).toContain('Messages/data/year-2024.js');
    expect(dry.changedFiles).toContain('Messages/data/deleted.js');
    expect(dry.changedFiles).toContain('Albums/data/album-521bc-abc.js');
    expect(dry.changedFiles).toContain('Friends/data/index.js');
    expect(dry.changedFiles).toContain('Common/json/user.js');
    expect(fs.existsSync(path.join(root, 'Common/archive.js'))).toBe(false);
    expect(fs.existsSync(files.user)).toBe(true);

    const first = migrateArchiveFields(root, { write: true, generatedAt: 1700000000 });
    expect(first.filesChanged).toBe(dry.filesChanged);
    expect(first.changedFiles).toEqual(dry.changedFiles);
    expect(first.stats).toEqual({
      messages: 1,
      blogs: 1,
      diaries: 0,
      photos: 1,
      videos: 1,
      boards: 1,
      favorites: 1,
      shares: 1,
      friends: 1,
      visitors: 1,
    });

    // 旧数据文件被替换清理；媒体与其他配置保留
    for (const rel of legacyRel) {
      expect(fs.existsSync(path.join(root, ...rel.split('/'))), `旧文件应已删除：${rel}`).toBe(false);
    }
    expect(fs.existsSync(path.join(root, 'Common/json/config.js'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'manifest.json'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'Messages/images/norm.jpeg'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'Messages/images/raw.image/jpeg'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'index.html'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'Common/spa/index.html'))).toBe(true);
    expect(fs.readFileSync(path.join(root, 'index.html'), 'utf8')).toContain('Common/spa/index.html');

    // 清单
    const manifest = readManifest(root);
    expect(manifest).toMatchObject({
      schema: 'qzone-archive',
      schemaVersion: 2,
      generatedAt: 1700000000,
      profile: {
        uin: '12345',
        nickname: '旧昵称',
        isOwner: true,
        spaceName: '空间名称',
        description: '空间描述',
        signature: '签名',
      },
      stats: first.stats,
    });
    expect(manifest.profile.avatar).toMatchObject({ path: 'Common/images/12345' });
    expect(manifest.profile.avatar.url).toContain('12345');

    // 说说：索引/年份/已删除；图片路径按磁盘实际文件解析（裸文件/归一后缀/原始嵌套 MIME）
    const msgIndex = readDoc(root, 'Messages/data/index.js');
    expect(msgIndex.key).toBe('messages.index');
    expect(msgIndex.data).toHaveLength(1);
    expect(msgIndex.data[0]).toMatchObject({
      id: 'm1',
      createdAt: 1704067200,
      summary: '说说内容',
      imageCount: 3,
      videoCount: 0,
      commentCount: 1,
      likeCount: 1,
    });
    const msg2024 = readDoc(root, 'Messages/data/year-2024.js');
    expect(msg2024.key).toBe('messages.year.2024');
    expect(msg2024.data[0].images.map((m) => m.path)).toEqual([
      'Messages/images/bare',
      'Messages/images/norm.jpeg',
      'Messages/images/raw.image/jpeg',
    ]);
    expect(msg2024.data[0].comments[0].author).toMatchObject({ uin: '7', name: '评论者' });
    expect(msg2024.data[0].comments[0].replies[0]).toMatchObject({ author: { uin: '8', name: '回复者' }, content: '回复' });
    const deleted = readDoc(root, 'Messages/data/deleted.js');
    expect(deleted.key).toBe('messages.deleted');
    expect(deleted.data[0]).toMatchObject({ id: 'd1', content: '已删除说说', deleted: true });

    // 日志 HTML 解码 + 本地路径重写
    const blogsIndex = readDoc(root, 'Blogs/data/index.js');
    expect(blogsIndex.data[0]).toMatchObject({ id: '1276601596', summary: '日志正文外链', hasContent: true });
    const blogs2010 = readDoc(root, 'Blogs/data/year-2010.js');
    expect(blogs2010.data[0].contentHtml).toContain('src="Blogs/images/blog.jpeg"');
    expect(blogs2010.data[0].contentHtml).toContain('href="https://x.test"');

    // 留言：作者寄语与年份文档
    const authorDoc = readDoc(root, 'Boards/data/author.js');
    expect(authorDoc.key).toBe('boards.author');
    expect(authorDoc.data).toEqual({
      message: '<img src="Boards/images/board.jpeg">',
      sign: '主人签名',
    });
    const boards2015 = readDoc(root, 'Boards/data/year-2015.js');
    expect(boards2015.data[0]).toMatchObject({
      id: 'b1',
      createdAt: A.parseTimestamp('2015-08-18 12:55:20'),
      replyCount: 1,
      contentHtml: '<p>留言</p><img src="Boards/images/board.jpeg">',
    });
    expect(boards2015.data[0].replies[0].author).toMatchObject({ uin: '11', name: '回复人' });

    // 相册：allowAccess=0 保留；索引 id 唯一；路径不重复加模块前缀
    const albumsIndex = readDoc(root, 'Albums/data/index.js');
    expect(albumsIndex.key).toBe('photos.index');
    expect(albumsIndex.data.map((a) => a.id)).toEqual(['V14EAes30GeWUQ', '521bc-abc']);
    expect(albumsIndex.data[0]).toMatchObject({ photoCount: 1, noAccess: false });
    expect(albumsIndex.data[1]).toMatchObject({ photoCount: 0, noAccess: true });
    const albumDoc = readDoc(root, 'Albums/data/album-V14EAes30GeWUQ.js');
    expect(albumDoc.data.cover).toMatchObject({ path: 'Albums/images/cover.jpeg' });
    expect(albumDoc.data.photos[0].source).toMatchObject({ path: 'Albums/生活/相册/01_test.jpeg' });
    const albumNoAccess = readDoc(root, 'Albums/data/album-521bc-abc.js');
    expect(albumNoAccess.key).toBe('photos.album.521bc-abc');
    expect(albumNoAccess.data).toMatchObject({ id: '521bc-abc', noAccess: true, photos: [] });

    // 视频 / 收藏 / 分享 / 访客 / 好友
    const videos2021 = readDoc(root, 'Videos/data/year-2021.js');
    expect(videos2021.data[0]).toMatchObject({ id: 'v1', isLocal: true, source: { path: 'Videos/1_v1.mp4' } });
    const favorites2024 = readDoc(root, 'Favorites/data/year-2024.js');
    expect(favorites2024.data[0]).toMatchObject({
      id: '9',
      typeLabel: '说说',
      author: { uin: '200', name: '说说作者' },
      reason: '原因',
      body: '正文',
    });
    const shares2016 = readDoc(root, 'Shares/data/year-2016.js');
    expect(shares2016.data[0]).toMatchObject({
      id: '1483190210',
      author: { uin: '1352392152', name: '分享者' },
      sourceTitle: '来源标题',
      sourceImages: [{ path: 'Shares/images/share.jpeg', url: 'https://cdn/share.jpg' }],
    });
    const visitors2026 = readDoc(root, 'Visitors/data/year-2026.js');
    expect(visitors2026.data[0]).toMatchObject({ id: '14_1794785868', visitor: { uin: '14', name: '访客甲' } });
    expect(visitors2026.data[0].viewed.messages[0]).toMatchObject({ id: 's1', title: '说说' });
    expect(visitors2026.data[0].coVisitors[0].person).toMatchObject({ uin: '15', name: '同访客' });

    const friends = readDoc(root, 'Friends/data/index.js');
    expect(friends.key).toBe('friends.index');
    expect(friends.data).toHaveLength(1);
    expect(friends.data[0]).toMatchObject({
      uin: '10001',
      nickname: '好友昵称',
      remark: '好友备注',
      searchField: '10001 好友',
      groupName: '同学',
      groupId: 5,
      addedAt: 1704067200,
      zoneAccess: true,
    });
    expect(friends.data[0].avatar.path).toBe('Common/images/10001');

    // 幂等：已是 v2 直接返回 0 变化且不改写清单
    const manifestBefore = fs.readFileSync(path.join(root, 'Common/archive.js'), 'utf8');
    const second = migrateArchiveFields(root, { write: true });
    expect(second.alreadyV2).toBe(true);
    expect(second.filesChanged).toBe(0);
    expect(second.changedFiles).toEqual([]);
    expect(fs.readFileSync(path.join(root, 'Common/archive.js'), 'utf8')).toBe(manifestBefore);
  });

  it('任一旧数据文件解析失败时中止写盘，不产生半迁移档案', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'qzone-migrate-bad-'));
    writeLegacy(root, 'Common/json/user.js', 'userInfo', { uin: '10001', nickname: '甲' });
    const bad = path.join(root, 'Friends/data/friends-index.js');
    fs.mkdirSync(path.dirname(bad), { recursive: true });
    fs.writeFileSync(bad, 'window.friendsIndex = [broken', 'utf8');
    const other = path.join(root, 'Messages/data/readme.js');
    fs.mkdirSync(path.dirname(other), { recursive: true });
    fs.writeFileSync(other, 'console.log(1)', 'utf8');

    const result = migrateArchiveFields(root, { write: true });
    expect(result.aborted).toBe(true);
    expect(result.filesChanged).toBe(0);
    expect(result.changedFiles).toEqual([]);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0].file).toBe('Friends/data/friends-index.js');
    expect(result.skipped).toContain('Friends/data/friends-index.js');
    expect(result.skipped).not.toContain('Messages/data/readme.js');
    expect(fs.existsSync(path.join(root, 'Common/archive.js'))).toBe(false);
    expect(fs.existsSync(path.join(root, 'Common/json/user.js'))).toBe(true);
    expect(fs.readFileSync(bad, 'utf8')).toBe('window.friendsIndex = [broken');
  });
});

const A = QZoneArchiveV2;
