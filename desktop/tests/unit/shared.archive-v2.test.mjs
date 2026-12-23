import { describe, expect, it } from 'vitest';
import QZoneArchiveV2 from '../../src/shared/archive-v2.cjs';

const A = QZoneArchiveV2;

describe('档案 v2 共享实现（src/shared/archive-v2.cjs）', () => {
  it('时间：Unix 秒 / 毫秒 / UTC+8 字符解析与格式化 / 年份键', () => {
    expect(A.parseTimestamp(1704067200)).toBe(1704067200);
    expect(A.parseTimestamp(1704067200000)).toBe(1704067200);
    expect(A.parseTimestamp('1704067200')).toBe(1704067200);
    expect(A.parseTimestamp('2024-01-01 00:00:00')).toBe(1704038400);
    expect(A.parseTimestamp('2024/01/01 08:00')).toBe(1704067200);
    expect(A.parseTimestamp('2024年1月1日 00:00')).toBe(1704038400);
    expect(A.parseTimestamp(0)).toBe(0);
    expect(A.parseTimestamp('bad')).toBe(0);
    expect(A.pickTimestamp(['', 0, '2024-01-01 00:00:00', 1704067201])).toBe(1704067201);
    expect(A.formatTime(1704038400)).toBe('2024-01-01 00:00:00');
    expect(A.formatTime(0)).toBe('');
    expect(A.yearKey(1704038400)).toBe('2024');
    // 2023-12-31 16:00 UTC 在 UTC+8 是 2024-01-01
    expect(A.yearKey(Date.UTC(2023, 11, 31, 16, 0, 0) / 1000)).toBe('2024');
    expect(A.yearKey(0)).toBe('0000');
  });

  it('文档 key / 路径 / 序列化协议', () => {
    expect(A.docPath('messages.index')).toBe('Messages/data/index.js');
    expect(A.docPath('messages.year.2024')).toBe('Messages/data/year-2024.js');
    expect(A.docPath('messages.deleted')).toBe('Messages/data/deleted.js');
    expect(A.docPath('blogs.index')).toBe('Blogs/data/index.js');
    expect(A.docPath('diaries.year.0000')).toBe('Diaries/data/year-0000.js');
    expect(A.docPath('videos.year.2023')).toBe('Videos/data/year-2023.js');
    expect(A.docPath('boards.author')).toBe('Boards/data/author.js');
    expect(A.docPath('boards.index')).toBe('Boards/data/index.js');
    expect(A.docPath('favorites.index')).toBe('Favorites/data/index.js');
    expect(A.docPath('shares.index')).toBe('Shares/data/index.js');
    expect(A.docPath('visitors.year.2026')).toBe('Visitors/data/year-2026.js');
    expect(A.docPath('friends.index')).toBe('Friends/data/index.js');
    expect(A.docPath('photos.index')).toBe('Albums/data/index.js');
    expect(A.docPath('photos.album.a b!()*')).toBe('Albums/data/album-a%20b%21%28%29%2A.js');
    expect(A.docPath('photos.album.V14EAes30GeWUQ')).toBe('Albums/data/album-V14EAes30GeWUQ.js');
    expect(A.docPath('unknown')).toBe('');

    const manifestText = A.serializeManifest({ schema: A.SCHEMA, schemaVersion: 2, generatedAt: 1 });
    expect(manifestText).toContain('window.QZ_ARCHIVE = ');
    expect(A.parseManifestScript(manifestText)).toMatchObject({ schema: A.SCHEMA, schemaVersion: 2 });
    expect(A.serializeDoc('messages.index', [1])).toBe(
      '(window.QZ_ARCHIVE_DATA = window.QZ_ARCHIVE_DATA || {})["messages.index"] = [1];'
    );
  });

  it('本地路径归一：模块前缀 / 旧 MIME 后缀 / resolvePath 候选顺序', () => {
    expect(A.normalizeLocalPath('images\\a.image/jpeg', { module: 'Messages' })).toBe('Messages/images/a.jpeg');
    expect(A.normalizeLocalPath('./images/a.video/mp4', { module: 'Videos' })).toBe('Videos/images/a.mp4');
    expect(A.normalizeLocalPath('Albums/x/y.jpg', { module: 'Photos' })).toBe('Albums/x/y.jpg');
    expect(A.normalizeLocalPath('../images/x.jpeg', { module: 'Boards' })).toBe('Boards/images/x.jpeg');
    expect(A.normalizeLocalPath('images/x', { defaultRoot: 'Common' })).toBe('Common/images/x');
    expect(A.normalizeLocalPath('Messages/images/a.image/jpeg', { resolvePath: (c) => c === 'Messages/images/a.image/jpeg' }))
      .toBe('Messages/images/a.image/jpeg');
    expect(A.normalizeLocalPath('Messages/images/a.image/jpeg', { resolvePath: (c) => c === 'Messages/images/a.jpeg' }))
      .toBe('Messages/images/a.jpeg');
    expect(A.normalizeLocalPath('Messages/images/a.image/jpeg', { resolvePath: (c) => c === 'Messages/images/a' }))
      .toBe('Messages/images/a');
    expect(A.mediaRef('images/a.jpeg', 'https://cdn.example/a.jpg', { module: 'Messages' })).toEqual({
      path: 'Messages/images/a.jpeg',
      url: 'https://cdn.example/a.jpg',
    });
    expect(A.mediaRef('', '')).toBeNull();
  });

  it('Person / Comment：统一 uin、姓名、头像、评论图片与回复', () => {
    const resolvePath = (c) => (c === 'Common/images/123' ? c : null);
    const person = A.normalizePerson(
      { uin: 'o123', nickname: '昵称', remark: '备注' },
      { resolvePath }
    );
    expect(person).toMatchObject({
      uin: '123',
      name: '昵称',
      avatar: { path: 'Common/images/123' },
    });
    expect(person.avatar.url).toContain('/qzone/123/123/');

    const comment = A.normalizeComment(
      {
        id: 7,
        poster: { id: 8, nick: '评论者', img: 'https://img.example/8.png' },
        content: 'hi',
        create_time: 1704067200,
        pic: [{ custom_filepath: 'images/c.image/png', custom_url: 'https://cdn.example/c.png' }],
        list_3: [{ tid: 1, uin: 9, name: '回复者', content: 're', create_time: 1704067201 }],
      },
      { module: 'Messages' }
    );
    expect(comment).toMatchObject({
      id: '7',
      author: { uin: '8', name: '评论者', avatar: { url: 'https://img.example/8.png' } },
      content: 'hi',
      createdAt: 1704067200,
      images: [{ path: 'Messages/images/c.png', url: 'https://cdn.example/c.png' }],
    });
    expect(comment.replies[0]).toMatchObject({
      id: '1',
      author: { uin: '9', name: '回复者' },
      content: 're',
      createdAt: 1704067201,
      images: [],
      replies: [],
    });
  });

  it('Messages / MessageIndex：内容、图片视频拆分、转发、评论点赞访客', () => {
    const raw = {
      tid: 'm1',
      uin: 100,
      name: '作者',
      custom_content: '说说正文',
      created_time: 1704067200,
      lbs: { name: '大连', pos_x: '121.6', pos_y: '38.9' },
      custom_images: [
        { custom_filepath: 'images/a.jpg', custom_url: 'https://cdn/a.jpg' },
        { is_video: true, video_info: { vid: 'v1', custom_filepath: 'images/v.mp4', custom_pre_filepath: 'images/v.jpeg', custom_pre_url: 'https://cdn/v.jpg' } },
      ],
      custom_videos: [{ video_id: 'v2', title: '视频2', custom_filepath: 'images/v2.mp4', custom_url: 'https://cdn/v2.mp4' }],
      custom_voices: [{ custom_filepath: 'images/voice.amr' }],
      custom_audios: [{ custom_filepath: 'images/audio.mp3' }],
      custom_magics: [{ custom_url: 'https://cdn/magic.jpg' }],
      rt_tid: 'rt1',
      rt_uin: 200,
      rt_uinname: '原博主',
      rt_con: { content: '转发正文' },
      custom_comments: [{ poster: { id: 7, nick: '评论者' }, content: '评论', create_time: 1704067201 }],
      likes: [{ fuin: 8, nick: '点赞者' }],
      likeTotal: 5,
      custom_visitor: { totalNum: 9, viewCount: 3, list: [{ uin: 11, name: '访客', time: 1704067202 }] },
    };
    const msg = A.normalizeMessage(raw, { module: 'Messages' });
    expect(msg).toMatchObject({
      id: 'm1',
      author: { uin: '100', name: '作者' },
      content: '说说正文',
      summary: '说说正文',
      createdAt: 1704067200,
      source: '',
      location: { name: '大连', x: 121.6, y: 38.9 },
      commentCount: 1,
      likeCount: 5,
      recentVisitorCount: 9,
    });
    expect(msg.images).toEqual([{ path: 'Messages/images/a.jpg', url: 'https://cdn/a.jpg' }]);
    expect(msg.videos.map((v) => v.id)).toEqual(['v2', 'v1']);
    expect(msg.videos[1]).toMatchObject({
      id: 'v1',
      source: { path: 'Messages/images/v.mp4' },
      cover: { path: 'Messages/images/v.jpeg', url: 'https://cdn/v.jpg' },
    });
    expect(msg.voices).toEqual([{ path: 'Messages/images/voice.amr' }]);
    expect(msg.audios).toEqual([{ path: 'Messages/images/audio.mp3' }]);
    expect(msg.magics).toEqual([{ url: 'https://cdn/magic.jpg' }]);
    expect(msg.repost).toMatchObject({
      id: 'rt1',
      author: { uin: '200', name: '原博主' },
      content: '转发正文',
    });
    expect(msg.likes[0]).toMatchObject({ uin: '8', name: '点赞者' });
    expect(msg.recentVisitors[0]).toMatchObject({
      person: { uin: '11', name: '访客' },
      visitedAt: 1704067202,
    });
    expect(msg.deleted).toBeUndefined();

    const idx = A.messageIndexFrom(msg);
    expect(idx).toMatchObject({
      id: 'm1',
      createdAt: 1704067200,
      summary: '说说正文',
      imageCount: 1,
      videoCount: 2,
      commentCount: 1,
      likeCount: 5,
    });
    expect(idx.thumbs).toEqual([{ path: 'Messages/images/a.jpg', url: 'https://cdn/a.jpg' }]);
    // 摘要最多 120 字
    const long = A.normalizeMessage({ tid: 'x', custom_content: 'a'.repeat(200), created_time: 1 }, { module: 'Messages' });
    expect(Array.from(long.summary).length).toBeLessThanOrEqual(120);
  });

  it('Article（Blogs/Diaries）：base64 HTML 解码、根相对路径重写、摘要与索引', () => {
    const html = '<p>你好<img src="images/a.image/jpeg"></p><a href="images/a.image/jpeg">图</a><a href="https://x.test">外链</a>';
    const b64 = Buffer.from(html, 'utf8').toString('base64');
    const resolvePath = (c) => (c === 'Blogs/images/a.jpeg' ? c : null);
    const article = A.normalizeArticle(
      {
        blogid: 123,
        title: '旧标题',
        custom_title: '新标题',
        cate: '分类',
        pubTime: '2024-01-01 00:00:00',
        custom_html: b64,
        img: [{ url: 'https://cdn/x.jpg' }],
        comments: [{ id: 1, poster: { id: 2, name: '甲' }, content: '评', postTime: 1704067200, replies: [] }],
        likes: [{ fuin: 3, nick: '乙' }],
        replynum: 4,
        likeTotal: 2,
      },
      { module: 'Blogs', resolvePath }
    );
    expect(article).toMatchObject({
      id: '123',
      title: '新标题',
      category: '分类',
      createdAt: 1704038400,
      summary: '你好图外链',
      commentCount: 4,
      likeCount: 2,
    });
    expect(article.contentHtml).toContain('src="Blogs/images/a.jpeg"');
    expect(article.contentHtml).toContain('href="Blogs/images/a.jpeg"');
    expect(article.contentHtml).toContain('href="https://x.test"');
    expect(article.images).toEqual([{ url: 'https://cdn/x.jpg' }]);
    expect(article.comments[0]).toMatchObject({ id: '1', author: { uin: '2', name: '甲' }, content: '评' });

    const idx = A.articleIndexFrom(article);
    expect(idx).toEqual({
      id: '123',
      title: '新标题',
      category: '分类',
      summary: '你好图外链',
      createdAt: 1704038400,
      hasContent: true,
      hasImages: true,
      commentCount: 4,
      likeCount: 2,
    });
  });

  it('Photos / Albums：无权限相册、视频封面、评论图片前缀与索引计数', () => {
    const album = A.normalizeAlbum(
      {
        id: 'alb1',
        name: '旅行',
        desc: '描述',
        className: '生活',
        createtime: 1704067200,
        modifytime: 1704153600,
        allowAccess: 1,
        custom_filepath: 'images/cover.jpeg',
        custom_url: 'https://cdn/cover.jpg',
        photoList: [
          {
            picKey: 'p1',
            name: '照片1',
            desc: '',
            is_video: false,
            uploadTime: '2024-01-01 00:00:00',
            shootTime: 1704067100,
            custom_filepath: 'Albums/生活/旅行/01_photo.jpeg',
            custom_url: 'https://cdn/p1.jpg',
            comments: [{ poster: { id: 1, name: '甲' }, content: 'c', postTime: 1704067200, pic: [{ custom_filepath: 'images/c.jpeg' }] }],
          },
          {
            picKey: 'p2',
            name: '视频',
            is_video: true,
            uploadTime: 1704067200,
            custom_filepath: 'Albums/生活/旅行/02_video.mp4',
            custom_pre_filepath: 'Albums/生活/旅行/images/02_pre.jpeg',
            video_info: { video_url: 'https://cdn/v.mp4' },
          },
        ],
      },
      { module: 'Photos' }
    );
    expect(album).toMatchObject({
      id: 'alb1',
      name: '旅行',
      description: '描述',
      category: '生活',
      createdAt: 1704067200,
      updatedAt: 1704153600,
      noAccess: false,
      cover: { path: 'Albums/images/cover.jpeg', url: 'https://cdn/cover.jpg' },
    });
    expect(album.photos).toHaveLength(2);
    expect(album.photos[0]).toMatchObject({
      id: 'p1',
      name: '照片1',
      createdAt: 1704038400,
      takenAt: 1704067100,
      isVideo: false,
      source: { path: 'Albums/生活/旅行/01_photo.jpeg', url: 'https://cdn/p1.jpg' },
    });
    expect(album.photos[0].comments[0].images).toEqual([
      { path: 'Albums/生活/旅行/images/c.jpeg' },
    ]);
    expect(album.photos[1]).toMatchObject({
      id: 'p2',
      isVideo: true,
      source: { path: 'Albums/生活/旅行/02_video.mp4', url: 'https://cdn/v.mp4' },
      cover: { path: 'Albums/生活/旅行/images/02_pre.jpeg' },
    });
    const idx = A.albumIndexFrom(album);
    expect(idx).toMatchObject({
      id: 'alb1',
      photoCount: 2,
      noAccess: false,
      createdAt: 1704067200,
      updatedAt: 1704153600,
    });

    const noAccess = A.normalizeAlbum(
      { id: 'alb2', name: '私密', allowAccess: 0, total: 99 },
      { module: 'Photos' }
    );
    expect(noAccess.noAccess).toBe(true);
    expect(noAccess.photos).toEqual([]);
    expect(A.albumIndexFrom(noAccess).photoCount).toBe(0);
  });

  it('Videos：本地/外部视频、封面、外部地址与索引', () => {
    const local = A.normalizeVideo(
      {
        vid: 'v1',
        title: '本地视频',
        desc: '<b>描述</b>',
        uploadTime: 1704067200,
        source: 0,
        custom_filepath: '1_v1.mp4',
        custom_url: 'https://cdn/v1.mp4',
        custom_pre_filepath: 'images/pre.jpeg',
        custom_pre_url: 'https://cdn/pre.jpg',
        comments: [{ id: 1, poster: { id: 2, name: '甲' }, content: 'c', postTime: 1704067201 }],
        likes: [{ fuin: 3, nick: '乙' }],
        cmtTotal: 2,
      },
      { module: 'Videos' }
    );
    expect(local).toMatchObject({
      id: 'v1',
      title: '本地视频',
      description: '<b>描述</b>',
      summary: '描述',
      createdAt: 1704067200,
      isLocal: true,
      source: { path: 'Videos/1_v1.mp4', url: 'https://cdn/v1.mp4' },
      cover: { path: 'Videos/images/pre.jpeg', url: 'https://cdn/pre.jpg' },
      externalUrl: '',
      commentCount: 2,
      likeCount: 1,
    });
    const idx = A.videoIndexFrom(local);
    expect(idx).toMatchObject({
      id: 'v1',
      title: '本地视频',
      summary: '描述',
      isLocal: true,
      commentCount: 2,
      likeCount: 1,
    });

    const ext = A.normalizeVideo(
      { video_id: 'v2', title: '外部', uploadtime: 1704067201, play_url: 'https://h5.test/v2' },
      { module: 'Videos' }
    );
    expect(ext.isLocal).toBe(false);
    expect(ext.externalUrl).toBe('https://h5.test/v2');
    expect(ext.cover).toBeUndefined();
  });

  it('Boards：主键生成/冲突、HTML 重写、回复与作者寄语', () => {
    const boards = A.normalizeBoards(
      [
        { uin: 10, name: '甲', pubtime: 1704067200, secret: 1, htmlContent: '<img src="images/a.jpeg">', replyList: [{ uin: 11, name: '乙', content: '回', time: 1704067201 }] },
        { uin: 10, name: '甲', pubtime: 1704067200, htmlContent: '重复时间' },
        { id: 'b3', uin: 12, nickname: '丙', pubtime: '2024-01-02 00:00:00', htmlContent: '正文' },
      ],
      { module: 'Boards' }
    );
    expect(boards[0].id).toBe('10_1704067200');
    expect(boards[1].id).toBe('10_1704067200_2');
    expect(boards[0]).toMatchObject({
      author: { uin: '10', name: '甲' },
      contentHtml: '<img src="Boards/images/a.jpeg">',
      summary: '',
      createdAt: 1704067200,
      secret: true,
      replyCount: 1,
    });
    expect(boards[0].replies[0]).toMatchObject({
      author: { uin: '11', name: '乙' },
      content: '回',
      createdAt: 1704067201,
    });
    expect(boards[2]).toMatchObject({ id: 'b3', createdAt: 1704124800 });
    const idx = A.boardIndexFrom(boards[0]);
    expect(idx).toEqual({
      id: '10_1704067200',
      author: boards[0].author,
      summary: '',
      createdAt: 1704067200,
      secret: true,
      replyCount: 1,
    });
    expect(A.normalizeBoardAuthor({ message: '<img src="images/m.png">', sign: 's' }, { module: 'Boards' })).toEqual({
      message: '<img src="Boards/images/m.png">',
      sign: 's',
    });
  });

  it('Favorites：拍平多态结构、作者规则、去重图片、视频音频与索引', () => {
    const fav = A.normalizeFavorite(
      {
        id: 9,
        type: 5,
        create_time: 1704067200,
        custom_uin: 1,
        custom_name: '默认',
        title: '收藏标题',
        custom_abstract: '摘要',
        shuoshuo_info: {
          owner_uin: 'o200',
          owner_name: '说说作者',
          reason: '转发理由',
          detail_shuoshuo_info: { content: '说说正文' },
        },
        url_info: { url: 'https://web.test' },
        share_info: { share_url: 'https://share.test', reason: '分享理由' },
        custom_images: [{ custom_filepath: 'images/a.jpeg', custom_url: 'https://cdn/a.jpg' }],
        custom_origin_images: [{ custom_filepath: 'images/a.jpeg', custom_url: 'https://cdn/a.jpg' }, { url: 'https://cdn/b.jpg' }],
        custom_videos: [{ vid: 'v1', custom_filepath: 'images/v.mp4', custom_pre_filepath: 'images/v.jpeg' }],
        custom_audios: [{ custom_filename: 'song.mp3', play_url: 'https://cdn/song.mp3', preview_img: 'https://cdn/cover.jpg' }],
        user_agent: 'UA',
      },
      { module: 'Favorites' }
    );
    expect(fav).toMatchObject({
      id: '9',
      type: 5,
      typeLabel: '说说',
      createdAt: 1704067200,
      author: { uin: '200', name: '说说作者' },
      title: '收藏标题',
      summary: '摘要',
      reason: '转发理由',
      body: '说说正文',
      webUrl: '',
      shareUrl: '',
      originalUrl: '',
      userAgent: 'UA',
    });
    expect(fav.images).toEqual([
      { path: 'Favorites/images/a.jpeg', url: 'https://cdn/a.jpg' },
      { url: 'https://cdn/b.jpg' },
    ]);
    expect(fav.videos).toEqual([
      {
        id: 'v1',
        title: '',
        source: { path: 'Favorites/images/v.mp4' },
        cover: { path: 'Favorites/images/v.jpeg' },
      },
    ]);
    expect(fav.audios[0]).toMatchObject({
      title: 'song.mp3',
      source: { url: 'https://cdn/song.mp3' },
      cover: { url: 'https://cdn/cover.jpg' },
    });
    const idx = A.favoriteIndexFrom(fav);
    expect(idx).toMatchObject({
      id: '9',
      type: 5,
      typeLabel: '说说',
      createdAt: 1704067200,
      imageCount: 2,
      videoCount: 1,
      audioCount: 1,
    });
    expect(idx.thumbs).toEqual(fav.images);

    const blogFav = A.normalizeFavorite(
      { id: 3, type: 3, create_time: 1, blog_info: { owner_uin: 123, owner_name: '博', id: 456 } },
      { module: 'Favorites' }
    );
    expect(blogFav.originalUrl).toBe('https://user.qzone.qq.com/123/blog/456');
    expect(blogFav.typeLabel).toBe('日志');
    const webFav = A.normalizeFavorite(
      { id: 1, type: 1, url_info: { url: 'https://web.test/page' } },
      { module: 'Favorites' }
    );
    expect(webFav.webUrl).toBe('https://web.test/page');
    const shareFav = A.normalizeFavorite(
      { id: 7, type: 7, share_info: { reason: 'r', share_url: 'https://share.test/x', owner_uin: 5, owner_name: '享' } },
      { module: 'Favorites' }
    );
    expect(shareFav.shareUrl).toBe('https://share.test/x');
    expect(shareFav.reason).toBe('r');
    expect(shareFav.typeLabel).toBe('分享');
    expect(A.favoriteTypeLabel(2)).toBe('相片');
    expect(A.favoriteTypeLabel(4)).toBe('照片');
  });

  it('Shares：来源拍平、计数与索引', () => {
    const share = A.normalizeShare(
      {
        id: 123,
        uin: 'o456',
        nickname: '分享者',
        type: 4,
        shareTime: 1704067200,
        desc: '<p>分享描述</p>',
        source: {
          title: '来源标题',
          desc: '来源描述',
          url: 'https://src.test',
          from: { name: '来源站', url: 'https://from.test' },
          count: 7,
          images: [{ custom_filepath: 'images/s.jpeg', custom_url: 'https://cdn/s.jpg' }],
        },
        comments: [{ id: 1, poster: { id: 2, name: '甲' }, content: 'c', postTime: 1704067201 }],
        likes: [{ fuin: 3, nick: '乙' }],
        commentTotal: 3,
        likeTotal: 4,
        custom_visitor: { totalNum: 11 },
      },
      { module: 'Shares' }
    );
    expect(share).toMatchObject({
      id: '123',
      author: { uin: '456', name: '分享者' },
      type: 4,
      typeLabel: '网页',
      createdAt: 1704067200,
      description: '<p>分享描述</p>',
      summary: '分享描述',
      sourceTitle: '来源标题',
      sourceDescription: '来源描述',
      sourceUrl: 'https://src.test',
      sourceFromName: '来源站',
      sourceFromUrl: 'https://from.test',
      sourceCount: 7,
      sourceImages: [{ path: 'Shares/images/s.jpeg', url: 'https://cdn/s.jpg' }],
      commentCount: 3,
      likeCount: 4,
      visitorCount: 11,
    });
    const idx = A.shareIndexFrom(share);
    expect(idx).toMatchObject({
      id: '123',
      type: 4,
      typeLabel: '网页',
      createdAt: 1704067200,
      summary: '分享描述',
      sourceTitle: '来源标题',
      sourceUrl: 'https://src.test',
      sourceFromName: '来源站',
      sourceCount: 7,
      sourceImageCount: 1,
      commentCount: 3,
      likeCount: 4,
      visitorCount: 11,
    });
    expect(A.normalizeShare({ id: 1, type: 99, shareTime: 1 }, { module: 'Shares' }).typeLabel).toBe('其他');
  });

  it('Visitors：主键生成/冲突、 viewed 归一、共同访客与索引', () => {
    const visitors = A.normalizeVisitors(
      [
        {
          uin: 14,
          name: '访客甲',
          time: 1704067200,
          src: 41,
          platform_src: 32,
          service_src: 9,
          hide_from: 2,
          is_hide_visit: 1,
          yellow: -1,
          supervip: 1,
          shuoshuoes: [
            { id: 's1', name: '说说', url: 'https://u/1', imgsrc: 'https://cdn/1.jpg', custom_filepath: 'images/1.image/jpeg' },
          ],
          blogs: [{ name: '日志' }],
          photoes: [{ name: '照片', custom_filepath: 'images/2.jpeg' }],
          shares: [{ name: '分享' }],
          uins: [{ uin: 15, name: '同访客', time: 1704067100 }],
        },
        { uin: 14, name: '访客甲', time: 1704067200 },
      ],
      { module: 'Visitors' }
    );
    expect(visitors[0].id).toBe('14_1704067200');
    expect(visitors[1].id).toBe('14_1704067200_2');
    expect(visitors[0]).toMatchObject({
      visitor: { uin: '14', name: '访客甲' },
      visitedAt: 1704067200,
      source: 41,
      platform: 32,
      serviceSource: 9,
      hideFrom: 2,
      hidden: true,
      yellow: -1,
      superVip: 1,
    });
    expect(visitors[0].viewed.messages[0]).toMatchObject({
      id: 's1',
      title: '说说',
      url: 'https://u/1',
      image: { path: 'Visitors/images/1.jpeg', url: 'https://cdn/1.jpg' },
    });
    expect(visitors[0].viewed.blogs).toHaveLength(1);
    expect(visitors[0].viewed.photos[0]).toMatchObject({
      title: '照片',
      image: { path: 'Visitors/images/2.jpeg' },
    });
    expect(visitors[0].viewed.shares).toHaveLength(1);
    expect(visitors[0].coVisitors[0]).toMatchObject({
      person: { uin: '15', name: '同访客' },
      visitedAt: 1704067100,
    });
    const idx = A.visitorIndexFrom(visitors[0]);
    expect(idx).toMatchObject({
      id: '14_1704067200',
      visitor: { uin: '14', name: '访客甲' },
      visitedAt: 1704067200,
      source: 41,
      platform: 32,
      hidden: true,
      yellow: -1,
      superVip: 1,
      messageCount: 1,
      blogCount: 1,
      photoCount: 1,
      shareCount: 1,
      coVisitorCount: 1,
    });
  });

  it('Friends：字段统一、头像、分组成员、权限、去重', () => {
    const resolvePath = (c) => (c === 'Common/images/10001' ? c : null);
    const friends = A.normalizeFriends(
      [
        { uin: 'o10001', nick: '昵称', remark: '备注', searchField: 'sf', groupName: '同学', groupid: '5', addFriendTime: 1704067200, intimacyScore: 12, care: true, isFriend: 1, deleted: false, access: false, custom_avatar: 'Common/images/10001' },
        { uin: 10002, name: 'name昵称', img: 'https://cdn/a.png', isFriend: 0 },
        { uin: 10003, nickname: '别名', access: true },
        { uin: 10001, nick: '重复' },
      ],
      { module: 'Common', resolvePath }
    );
    expect(friends).toHaveLength(3);
    expect(friends[0]).toMatchObject({
      uin: '10001',
      nickname: '昵称',
      remark: '备注',
      searchField: 'sf',
      avatar: { path: 'Common/images/10001' },
      groupName: '同学',
      groupId: 5,
      addedAt: 1704067200,
      intimacyScore: 12,
      care: true,
      isFriend: true,
      deleted: false,
      zoneAccess: false,
    });
    expect(friends[0].avatar.url).toContain('/qzone/10001/10001/');
    expect(friends[1]).toMatchObject({
      uin: '10002',
      nickname: 'name昵称',
      remark: '',
      searchField: '',
      avatar: { url: 'https://cdn/a.png' },
      isFriend: false,
      zoneAccess: null,
    });
    expect(friends[2]).toMatchObject({
      uin: '10003',
      nickname: '别名',
      isFriend: true,
      zoneAccess: true,
    });
  });

  it('Profile / Stats / Manifest', () => {
    const manifest = A.buildManifest({
      generatedAt: 1704067200,
      profile: { uin: 'o123', nickname: '主人', spacename: '空间', desc: '描述', signature: '签名', isOwner: true, custom_avatar: 'Common/images/123' },
      stats: { messages: 2, photos: 3 },
    });
    expect(manifest).toMatchObject({
      schema: 'qzone-archive',
      schemaVersion: 2,
      generatedAt: 1704067200,
      profile: {
        uin: '123',
        nickname: '主人',
        avatar: { path: 'Common/images/123' },
        isOwner: true,
        spaceName: '空间',
        description: '描述',
        signature: '签名',
      },
      stats: {
        messages: 2,
        blogs: 0,
        diaries: 0,
        photos: 3,
        videos: 0,
        boards: 0,
        favorites: 0,
        shares: 0,
        friends: 0,
        visitors: 0,
      },
    });
    expect(manifest.profile.avatar.url).toContain('/qzone/123/123/');
    expect(A.isV2Manifest(manifest)).toBe(true);
    expect(A.isV2Manifest({ schema: 'qzone-archive', schemaVersion: 1 })).toBe(false);
  });
});
