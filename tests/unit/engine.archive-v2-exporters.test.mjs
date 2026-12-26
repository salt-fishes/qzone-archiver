/**
 * 采集器导出器 v2 档案输出 + JSON 原始数据导出保留
 *
 * SPA 模式下 exportToSpa / exportAll* 必须通过 QZoneArchiveV2 生成 v2 清单与文档：
 *   - Common/archive.js（exportUser）
 *   - <Module>/data/index.js + year-<YYYY>.js / album-<id>.js / author.js
 * JSON 模式下 exportAll* 调用各模块 exportToJson（相册走 exportAlbumsToJson + exportPhotosToJson）；
 * HTML / Markdown / PDF / Excel / Link 旧导出分支与模板已删除，旧配置值统一回退 SPA。
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const ENGINE = join(ROOT, 'src/engine');

const MODULE_NAMES = [
  'Messages', 'Blogs', 'Diaries', 'Photos', 'Videos',
  'Boards', 'Favorites', 'Friends', 'Shares', 'Visitors',
];

function configWith(exportType) {
  return Object.fromEntries(MODULE_NAMES.map((m) => [m, { exportType }]));
}

function makeCtx(exporterFile, extras = {}) {
  const captured = { files: new Map(), writes: [] };
  class StatusIndicator {
    constructor(name) { this.name = name; }
    print() {}
    setTotal() {}
    setIndex() { return Promise.resolve(); }
    addSuccess() {}
    complete() {}
  }
  const sandbox = {
    console: { info() {}, warn() {}, error() {}, log() {} },
    captured,
    StatusIndicator,
    QZone_Config: extras.QZone_Config || configWith('SPA'),
    QZone: extras.QZone || {},
    API: {
      Common: {
        getRootFolder: () => '/archive',
        getModuleRoot: (m) => `/archive/${m}`,
        isOnlyFileExport: () => false,
        ...(extras.Common || {}),
      },
      Utils: {
        createFolder: async () => {},
        writeText: async (content, path) => {
          captured.files.set(path, content);
          captured.writes.push({ path, content });
          return { name: path };
        },
        ...(extras.Utils || {}),
      },
      ...(extras.API || {}),
    },
    ...(extras.globals || {}),
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(readFileSync(join(ROOT, 'src/shared/qzone-fields.cjs'), 'utf8'), sandbox, {
    filename: 'shared/qzone-fields.cjs',
  });
  vm.runInContext(readFileSync(join(ROOT, 'src/shared/archive-v2.cjs'), 'utf8'), sandbox, {
    filename: 'shared/archive-v2.cjs',
  });
  vm.runInContext(readFileSync(join(ENGINE, 'exporters', exporterFile), 'utf8'), sandbox, {
    filename: `exporters/${exporterFile}`,
  });
  return sandbox;
}

/** 以浏览器脚本语义执行捕获的 v2 文件，解析清单与所有数据文档 */
function readArchive(captured) {
  const ctx = { window: {} };
  vm.createContext(ctx);
  for (const [filepath, content] of captured.files) {
    if (!filepath.endsWith('.js')) continue;
    vm.runInContext(content, ctx, { filename: filepath });
  }
  return { manifest: ctx.window.QZ_ARCHIVE, data: ctx.window.QZ_ARCHIVE_DATA || {} };
}

const baseMessage = {
  tid: 'm1',
  uin: 100,
  name: '作者',
  custom_content: '说说正文',
  created_time: 1704067200,
  custom_images: [{ custom_filepath: 'images/a.jpeg', custom_url: 'https://cdn/a.jpg' }],
  custom_comments: [{ poster: { id: 7, nick: '评论者' }, content: '评', create_time: 1704067201 }],
  likes: [],
};

describe('exporter v2 文档输出', () => {
  it('Messages：messages.index + messages.year.YYYY', async () => {
    const ctx = makeCtx('messages.js');
    await ctx.QZoneExporters.Messages.exportToSpa([baseMessage]);
    const { data } = readArchive(ctx.captured);
    expect(Object.keys(data).sort()).toEqual(['messages.index', 'messages.year.2024']);
    expect(data['messages.index'][0]).toMatchObject({
      id: 'm1',
      createdAt: 1704067200,
      summary: '说说正文',
      imageCount: 1,
      commentCount: 1,
    });
    expect(data['messages.year.2024'][0].images).toEqual([
      { path: 'Messages/images/a.jpeg', url: 'https://cdn/a.jpg' },
    ]);
  });

  it('Blogs / Diaries：共用 Article 模型', async () => {
    const blogCtx = makeCtx('blogs.js');
    await blogCtx.QZoneExporters.Blogs.exportToSpa([
      {
        blogid: 1,
        custom_title: '日志',
        pubtime: 1704067200,
        custom_html: Buffer.from('<p>日志正文</p>', 'utf8').toString('base64'),
      },
    ]);
    const blog = readArchive(blogCtx.captured);
    expect(Object.keys(blog.data).sort()).toEqual(['blogs.index', 'blogs.year.2024']);
    expect(blog.data['blogs.index'][0]).toMatchObject({ id: '1', title: '日志', summary: '日志正文' });

    const diaryCtx = makeCtx('diaries.js');
    await diaryCtx.QZoneExporters.Diaries.exportToSpa([
      { blogId: 2, custom_title: '日记', pubTime: '2024-01-01 00:00:00', html: Buffer.from('<p>日记正文</p>', 'utf8').toString('base64') },
    ]);
    const diary = readArchive(diaryCtx.captured);
    expect(Object.keys(diary.data).sort()).toEqual(['diaries.index', 'diaries.year.2024']);
    expect(diary.data['diaries.year.2024'][0]).toMatchObject({ id: '2', title: '日记', contentHtml: '<p>日记正文</p>' });
  });

  it('Photos（Albums 目录）：索引 + 每册文档', async () => {
    const ctx = makeCtx('photos.js');
    await ctx.QZoneExporters.Photos.exportToSpa([
      {
        id: 'alb1',
        name: '旅行',
        className: '生活',
        createtime: 1704067200,
        allowAccess: 1,
        photoList: [{ picKey: 'p1', is_video: false, uploadTime: 1704067200, custom_filepath: 'Albums/生活/旅行/01.jpeg' }],
      },
    ]);
    const { data } = readArchive(ctx.captured);
    expect(Object.keys(data).sort()).toEqual(['photos.album.alb1', 'photos.index']);
    expect(data['photos.index'][0]).toMatchObject({ id: 'alb1', photoCount: 1 });
    expect(data['photos.album.alb1'].photos[0].source).toEqual({
      path: 'Albums/生活/旅行/01.jpeg',
    });
  });

  it('Videos：videos.index + videos.year.YYYY', async () => {
    const ctx = makeCtx('videos.js');
    await ctx.QZoneExporters.Videos.exportToSpa([
      { vid: 'v1', title: '视频', uploadTime: 1617873219, custom_filepath: '1_v1.mp4' },
    ]);
    const { data } = readArchive(ctx.captured);
    expect(Object.keys(data).sort()).toEqual(['videos.index', 'videos.year.2021']);
    expect(data['videos.index'][0]).toMatchObject({ id: 'v1', isLocal: true });
  });

  it('Boards：author.js + index + year', async () => {
    const ctx = makeCtx('boards.js');
    await ctx.QZoneExporters.Boards.exportToSpa({
      items: [{ id: 'b1', uin: 10, nickname: '留言人', pubtime: 1704067200, htmlContent: '<p>留言</p>', replyList: [] }],
      authorInfo: { message: '寄语', sign: '签' },
    });
    const { data } = readArchive(ctx.captured);
    expect(Object.keys(data).sort()).toEqual(['boards.author', 'boards.index', 'boards.year.2024']);
    expect(data['boards.author']).toEqual({ message: '寄语', sign: '签' });
    expect(data['boards.year.2024'][0]).toMatchObject({ id: 'b1', summary: '留言' });
  });

  it('Favorites / Shares / Visitors / Friends：各自 v2 文档', async () => {
    const favCtx = makeCtx('favorites.js');
    await favCtx.QZoneExporters.Favorites.exportToSpa([
      { id: 9, type: 5, create_time: 1704067200, shuoshuo_info: { owner_uin: 1, owner_name: '作者', detail_shuoshuo_info: { content: '正文' } } },
    ]);
    const fav = readArchive(favCtx.captured);
    expect(Object.keys(fav.data).sort()).toEqual(['favorites.index', 'favorites.year.2024']);
    expect(fav.data['favorites.index'][0]).toMatchObject({ id: '9', typeLabel: '说说' });

    const shareCtx = makeCtx('shares.js');
    await shareCtx.QZoneExporters.Shares.exportToSpa([
      { id: 1, uin: 2, nickname: '分享者', type: 4, shareTime: 1704067200, source: { title: '来源' }, comments: [], likes: [] },
    ]);
    const share = readArchive(shareCtx.captured);
    expect(Object.keys(share.data).sort()).toEqual(['shares.index', 'shares.year.2024']);
    expect(share.data['shares.index'][0]).toMatchObject({ id: '1', sourceTitle: '来源' });

    const visitorCtx = makeCtx('visitors.js');
    await visitorCtx.QZoneExporters.Visitors.exportToSpa({
      items: [{ uin: 14, name: '访客', time: 1794785868, uins: [], shuoshuoes: [], blogs: [], photoes: [], shares: [] }],
      total: 1,
    });
    const visitor = readArchive(visitorCtx.captured);
    expect(Object.keys(visitor.data).sort()).toEqual(['visitors.index', 'visitors.year.2026']);
    expect(visitor.data['visitors.index'][0]).toMatchObject({ id: '14_1794785868', visitor: { uin: '14', name: '访客' } });

    const friendCtx = makeCtx('friends.js');
    await friendCtx.QZoneExporters.Friends.exportToSpa([
      { uin: 10001, nick: '好友', remark: '备注' },
    ]);
    const friend = readArchive(friendCtx.captured);
    expect(Object.keys(friend.data)).toEqual(['friends.index']);
    expect(friend.data['friends.index'][0]).toMatchObject({ uin: '10001', nickname: '好友', remark: '备注' });
  });
});

describe('JSON 导出保留与格式分派', () => {
  it('exportAll*：JSON 配置走 JSON 导出，SPA/旧 HTML/MarkDown 配置统一走 SPA', async () => {
    const cases = [
      ['messages.js', 'Messages', 'exportAllListToFiles', 'Messages'],
      ['blogs.js', 'Blogs', 'exportAllListToFiles', 'Blogs'],
      ['diaries.js', 'Diaries', 'exportAllListToFiles', 'Diaries'],
      ['photos.js', 'Photos', 'exportAllListToFiles', 'Photos'],
      ['videos.js', 'Videos', 'exportAllToFiles', 'Videos'],
      ['boards.js', 'Boards', 'exportAllToFiles', 'Boards'],
      ['favorites.js', 'Favorites', 'exportAllToFiles', 'Favorites'],
      ['friends.js', 'Friends', 'exportAllToFiles', 'Friends'],
      ['shares.js', 'Shares', 'exportAllListToFiles', 'Shares'],
      ['visitors.js', 'Visitors', 'exportAllListToFiles', 'Visitors'],
    ];
    const oldMethods = [
      'exportToHtml', 'exportToMarkdown', 'exportToMarkDown', 'exportToPDF',
      'exportToExcel', 'exportToLink', 'getMarkdown', 'getMarkdowns',
      'getAlbumsMarkdown', 'getPhotosMarkdownContents',
    ];
    for (const [file, ns, method, apiNs] of cases) {
      for (const mode of ['SPA', 'HTML', 'MarkDown']) {
        let spaCalled = 0;
        const apiNamespace = {
          exportToSpa: async () => { spaCalled++; },
          exportToJson: async () => { throw new Error(`${ns} 不应在 ${mode} 模式调用 JSON 导出`); },
        };
        for (const old of oldMethods) {
          apiNamespace[old] = async () => { throw new Error(`${ns} 不应调用旧导出分支 ${old}`); };
        }
        const ctx = makeCtx(file, {
          QZone_Config: { [ns]: { exportType: mode } },
          API: { [apiNs]: apiNamespace },
        });
        for (const old of oldMethods) {
          expect(ctx.QZoneExporters[ns][old], `${ns}.${old} 应已删除`).toBeUndefined();
        }
        await ctx.QZoneExporters[ns][method]([]);
        expect(spaCalled, `${ns}.${method} [${mode}]`).toBe(1);
      }

      let spaCalled = 0;
      const jsonCalls = [];
      const apiNamespace = {
        exportToSpa: async () => { spaCalled++; },
        exportToJson: async () => { jsonCalls.push('exportToJson'); },
        exportAlbumsToJson: async () => { jsonCalls.push('exportAlbumsToJson'); },
        exportPhotosToJson: async () => { jsonCalls.push('exportPhotosToJson'); },
      };
      const ctx = makeCtx(file, {
        QZone_Config: { [ns]: { exportType: 'JSON' } },
        API: { [apiNs]: apiNamespace },
      });
      await ctx.QZoneExporters[ns][method]([]);
      const expectedJson = ns === 'Photos'
        ? ['exportAlbumsToJson', 'exportPhotosToJson']
        : ['exportToJson'];
      expect(jsonCalls, `${ns}.${method} [JSON]`).toEqual(expectedJson);
      expect(spaCalled, `${ns}.${method} [JSON]`).toBe(0);
    }
  });

  it('Photos.exportAlbumsToFiles / exportPhotosToFiles：JSON 走 JSON，SPA/旧配置走 SPA', async () => {
    const makeApi = () => {
      const calls = [];
      return {
        calls,
        exportAlbumsToJson: async () => { calls.push('albumsJson'); },
        exportPhotosToJson: async () => { calls.push('photosJson'); },
        exportToSpa: async () => { calls.push('spa'); },
      };
    };

    const jsonApi = makeApi();
    const jsonCtx = makeCtx('photos.js', {
      QZone_Config: { Photos: { exportType: 'JSON' } },
      API: { Photos: jsonApi },
    });
    await jsonCtx.QZoneExporters.Photos.exportAlbumsToFiles([]);
    await jsonCtx.QZoneExporters.Photos.exportPhotosToFiles([]);
    expect(jsonApi.calls).toEqual(['albumsJson', 'photosJson']);

    const spaApi = makeApi();
    const spaCtx = makeCtx('photos.js', {
      QZone_Config: { Photos: { exportType: 'MarkDown' } },
      API: { Photos: spaApi },
    });
    await spaCtx.QZoneExporters.Photos.exportAlbumsToFiles([]);
    await spaCtx.QZoneExporters.Photos.exportPhotosToFiles([]);
    expect(spaApi.calls).toEqual(['spa']);
  });

  it('JSON 导出函数：原始数据文件写入模块目录（含 Favorites 年份分组修复）', async () => {
    const videoCtx = makeCtx('videos.js');
    await videoCtx.QZoneExporters.Videos.exportToJson([{ vid: 'v1', title: '视频' }]);
    expect(JSON.parse(videoCtx.captured.files.get('/archive/Videos/videos.json'))).toEqual([
      { vid: 'v1', title: '视频' },
    ]);

    const favItems = [{ id: 9, type: 5, create_time: 1704067200 }];
    const favCtx = makeCtx('favorites.js', {
      Utils: {
        groupedByTime: () => new Map([['2024', new Map([['1', favItems]])]]),
      },
    });
    await favCtx.QZoneExporters.Favorites.exportToJson(favItems);
    expect(JSON.parse(favCtx.captured.files.get('/archive/Favorites/2024.json'))).toEqual(favItems);
    expect(JSON.parse(favCtx.captured.files.get('/archive/Favorites/favorites.json'))).toEqual(favItems);

    const visitorInfo = {
      items: [{ uin: 14, name: '访客', time: 1704067200 }],
      total: 1,
    };
    const visitorCtx = makeCtx('visitors.js', {
      Utils: {
        groupedByTime: (items) => new Map([['2024', items]]),
      },
    });
    await visitorCtx.QZoneExporters.Visitors.exportToJson(visitorInfo);
    expect(JSON.parse(visitorCtx.captured.files.get('/archive/Visitors/2024.json'))).toEqual({
      total: 1,
      items: visitorInfo.items,
    });
    expect(JSON.parse(visitorCtx.captured.files.get('/archive/Visitors/visitors.json'))).toEqual(visitorInfo);

    const albums = [{ id: 'alb1', name: '旅行', photoList: [{ picKey: 'p1' }] }];
    const photoCtx = makeCtx('photos.js', {
      QZone: { Photos: { Album: { Data: albums } } },
      Utils: {
        groupedByTime: () => new Map(),
        filenameValidate: (value) => value,
      },
      API: {
        Photos: {
          getAlbumFolderPath: () => 'Albums/旅行',
        },
      },
    });
    await photoCtx.QZoneExporters.Photos.exportAlbumsToJson(albums);
    await photoCtx.QZoneExporters.Photos.exportPhotosToJson(albums);
    expect(JSON.parse(photoCtx.captured.files.get('/archive/Photos/albums.json'))).toEqual(albums);
    expect(JSON.parse(photoCtx.captured.files.get('/archive/Albums/旅行/旅行.json'))).toEqual([
      { picKey: 'p1' },
    ]);
  });
});

describe('Common.exportUser：JSON / SPA 分支', () => {
  const makeQZone = () => ({
    Common: {
      Target: {
        uin: 123,
        nickname: '主人',
        spacename: '空间',
        desc: '描述',
        signature: '签名',
        custom_avatar: 'Common/images/123',
      },
      Owner: { uin: 123 },
    },
    Messages: { Data: [baseMessage] },
    Blogs: { Data: [] },
    Diaries: { Data: [] },
    Photos: { Album: { Data: [{ id: 'alb1', photoList: [{}, {}] }] } },
    Videos: { Data: [] },
    Boards: { Data: { items: [{ id: 'b1' }], total: 1 } },
    Favorites: { Data: [] },
    Shares: { Data: [] },
    Friends: { Data: [{ uin: 1 }] },
    Visitors: { Data: { items: [], total: 0 } },
  });

  const expectedManifest = {
    schema: 'qzone-archive',
    schemaVersion: 2,
    profile: {
      uin: '123',
      nickname: '主人',
      isOwner: true,
      spaceName: '空间',
      description: '描述',
      signature: '签名',
    },
    stats: {
      messages: 1,
      blogs: 0,
      diaries: 0,
      photos: 2,
      videos: 0,
      boards: 1,
      favorites: 0,
      shares: 0,
      friends: 1,
      visitors: 0,
    },
  };

  it('SPA 模式及旧 HTML/MarkDown 配置：写 v2 清单并复制 SPA，不调用 JSON 导出', async () => {
    for (const mode of ['SPA', 'HTML', 'MarkDown']) {
      let spaCopied = 0;
      let jsonCalled = 0;
      const ctx = makeCtx('common.js', {
        QZone: makeQZone(),
        QZone_Config: configWith(mode),
        Common: {
          exportUserToSpa: async () => { spaCopied++; },
          exportUserToJson: async () => { jsonCalled++; },
        },
      });
      await ctx.QZoneExporters.Common.exportUser();
      expect(spaCopied, `[${mode}] 应复制 SPA`).toBe(1);
      expect(jsonCalled, `[${mode}] 不应调用 JSON 导出`).toBe(0);
      const { manifest } = readArchive(ctx.captured);
      expect(manifest).toMatchObject(expectedManifest);
      expect(typeof manifest.generatedAt).toBe('number');
      expect(manifest.generatedAt).toBeGreaterThan(0);
      const manifestWrite = ctx.captured.writes.find((w) => w.path === '/archive/Common/archive.js');
      expect(manifestWrite).toBeTruthy();
      expect(manifestWrite.content).toContain('window.QZ_ARCHIVE = ');
    }
  });

  it('JSON 模式：调用 exportUserToJson（含统计与 isOwner），不写清单/不复制 SPA', async () => {
    let spaCopied = 0;
    let jsonPayload = null;
    const ctx = makeCtx('common.js', {
      QZone: makeQZone(),
      QZone_Config: configWith('JSON'),
      Common: {
        exportUserToSpa: async () => { spaCopied++; },
        exportUserToJson: async (userInfo) => { jsonPayload = userInfo; },
      },
    });
    await ctx.QZoneExporters.Common.exportUser();
    expect(spaCopied).toBe(0);
    expect(jsonPayload).toMatchObject({
      uin: 123,
      nickname: '主人',
      messages: 1,
      blogs: 0,
      diaries: 0,
      photos: 2,
      videos: 0,
      boards: 1,
      favorites: 0,
      shares: 0,
      friends: 1,
      visitors: 0,
      isOwner: true,
    });
    expect(ctx.captured.writes.some((w) => w.path === '/archive/Common/archive.js')).toBe(false);
  });

  it('混合模式：存在 JSON 模块时导出 JSON 用户信息，同时生成 v2 清单并复制 SPA', async () => {
    let spaCopied = 0;
    let jsonPayload = null;
    const mixed = configWith('SPA');
    mixed.Messages = { exportType: 'JSON' };
    const ctx = makeCtx('common.js', {
      QZone: makeQZone(),
      QZone_Config: mixed,
      Common: {
        exportUserToSpa: async () => { spaCopied++; },
        exportUserToJson: async (userInfo) => { jsonPayload = userInfo; },
      },
    });
    await ctx.QZoneExporters.Common.exportUser();
    expect(spaCopied).toBe(1);
    expect(jsonPayload).toMatchObject({ messages: 1, isOwner: true });
    expect(readArchive(ctx.captured).manifest).toMatchObject(expectedManifest);
  });
});
