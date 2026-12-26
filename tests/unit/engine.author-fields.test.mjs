/**
 * 字段统一（v5.6）：引擎 API 层作者/头像/资料口径走共享 QZoneFields。
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import vm from 'node:vm';
import QZoneFields from '../../src/shared/qzone-fields.cjs';

const desktopDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ENGINE = path.join(desktopDir, 'src/engine');

const API_FILES = [
  'api/rest-urls.js',
  'api/network.js',
  'api/fs-utils.js',
  'api/utils.js',
  'api/common.js',
  'api/modules/blogs.js',
  'api/modules/diaries.js',
  'api/modules/friends.js',
  'api/modules/messages.js',
  'api/modules/boards.js',
  'api/modules/photos.js',
  'api/modules/videos.js',
  'api/modules/favorites.js',
  'api/modules/shares.js',
  'api/modules/visitors.js',
  'api/modules/statistics.js',
  'api.js',
];

function makeApiCtx() {
  const lodash = {
    isEmpty: (v) => !v || (Array.isArray(v) ? v.length === 0 : Object.keys(v).length === 0),
    findIndex: (arr, prop) =>
      arr.findIndex((it) => (Array.isArray(prop) ? it && it[prop[0]] === prop[1] : false)),
  };
  const sandbox = {
    console: { log() {}, info() {}, warn() {}, error() {}, debug() {} },
    QZoneFields,
    QZone_Config: { Common: { AvatarHost: 0 } },
    QZone: { Common: { Target: { uin: 1 } } },
    _: lodash,
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(
    "String.prototype.format = function (...a) { return this.replace(/\\{(\\d+)\\}/g, (m, i) => (a[i] !== undefined ? String(a[i]) : m)); };",
    sandbox,
  );
  for (const rel of API_FILES) {
    vm.runInContext(readFileSync(path.join(ENGINE, rel), 'utf8'), sandbox, { filename: rel });
  }
  return sandbox;
}

const ctx = makeApiCtx();
const grab = (expr) => vm.runInContext(expr, ctx);
const API = grab('API');

describe('引擎 API 作者/头像字段统一', () => {
  it('getCommentUser：poster 只含 nick/nickname 时补齐 name，扁平评论走共享优先级', () => {
    const posterComment = { poster: { id: 77, nickname: '海报昵称' } };
    const posterUser = API.Common.getCommentUser(posterComment);
    expect(posterUser.name).toBe('海报昵称');
    expect(posterUser.id).toBe(77);
    expect(posterUser.uin).toBe(77);

    const nickPoster = { poster: { uin: 88, nick: '海报短名' } };
    expect(API.Common.getCommentUser(nickPoster).name).toBe('海报短名');

    expect(API.Common.getCommentUser({ uin: 99, nick: '扁平昵称' })).toEqual({
      uin: 99,
      name: '扁平昵称',
    });
  });

  it('getUserLogoUrl：数字 uin 走共享 qzoneAvatarUrl，非数字保留 py 分支', () => {
    expect(API.Common.getUserLogoUrl('10002')).toBe(
      'https://qlogo2.store.qq.com/qzone/10002/10002/100',
    );
    expect(API.Common.getUserLogoUrl(10003)).toBe(
      'https://qlogo3.store.qq.com/qzone/10003/10003/100',
    );
    expect(API.Common.getUserLogoUrl('abc')).toBe(
      'http://py.qlogo.cn/friend/abc/audited/100',
    );
    ctx.QZone_Config.Common.AvatarHost = 4;
    expect(API.Common.getUserLogoUrl('10002')).toBe(
      'https://qlogo4.store.qq.com/qzone/10002/10002/100',
    );
    ctx.QZone_Config.Common.AvatarHost = 0;
  });

  it('Boards.getOwner：nickname/nick/name 统一回退', () => {
    expect(API.Boards.getOwner({ nickname: '甲' })).toBe('甲');
    expect(API.Boards.getOwner({ nick: '乙' })).toBe('乙');
    expect(API.Boards.getOwner({ name: '丙' })).toBe('丙');
    expect(API.Boards.getOwner({})).toBe('神秘者');
  });

  it('Favorites.getFavoriteOwner：各收藏类型 owner 字段统一清洗', () => {
    ctx.QZone.Common.Target.uin = 1;
    expect(
      API.Favorites.getFavoriteOwner({
        type: 5,
        custom_uin: 1,
        custom_name: '',
        shuoshuo_info: { owner_uin: 'o20001', owner_name: '说说主人' },
      }),
    ).toEqual({ uin: '20001', name: '说说主人' });

    expect(
      API.Favorites.getFavoriteOwner({
        type: 8,
        custom_uin: '30003',
        custom_name: '网页收藏人',
      }),
    ).toEqual({ uin: '30003', name: '网页收藏人' });
  });

  it('Statistics 的点赞/访客用户名称走共享 personName', () => {
    const likes = API.Statistics.getLikeUsers({
      likes: [{ uin: 101, nick: '点赞短名', name: '点赞旧名' }],
    });
    expect(likes).toEqual([{ uin: 101, name: '点赞短名' }]);

    const visitors = API.Statistics.getVisitorUsers({
      custom_visitor: {
        list: [{ uin: 202, name: '访客名', nick: '访客短名' }],
      },
    });
    // nickname/nick 优先于 name（共享 personName 口径）
    expect(visitors).toEqual([{ uin: 202, name: '访客短名' }]);
  });

  it('collectors.Common.initUserInfo：响应经 normalizeUserProfile 补齐 nickname/name', async () => {
    const captured = {};
    const sandbox = {
      console: { log() {}, info() {}, warn() {}, error() {} },
      QZoneFields,
      StatusIndicator: class {
        print() {}
        complete() {}
        addSuccess() {}
      },
      QZone: { Common: { Target: { uin: 123 }, Owner: { uin: 123 } } },
      API: {
        Utils: { toJson: (d) => (typeof d === 'string' ? JSON.parse(d) : d) },
        Common: {
          isOnlyFileExport: () => false,
          getUserInfos: async () => ({
            code: 0,
            data: { uin: 123, nick: '昵称', spacename: '我的空间' },
          }),
          getUserLogoUrl: () => 'https://qlogo3.store.qq.com/qzone/123/123/100',
          downloadUserAvatars: (users) => {
            captured.users = users;
          },
        },
      },
    };
    sandbox.window = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(
      readFileSync(path.join(ENGINE, 'collectors/common.js'), 'utf8'),
      sandbox,
      { filename: 'collectors/common.js' },
    );
    await vm.runInContext('QZoneCollectors.Common.initUserInfo()', sandbox);
    expect(sandbox.QZone.Common.Target.nickname).toBe('昵称');
    expect(sandbox.QZone.Common.Target.name).toBe('昵称');
    expect(sandbox.QZone.Common.Target.spacename).toBe('我的空间');
    expect(sandbox.QZone.Common.Target.avatar).toBe(
      'https://qlogo3.store.qq.com/qzone/123/123/100',
    );
    expect(sandbox.QZone.Common.Target.isOwner).toBe(true);
    expect(captured.users).toContain(sandbox.QZone.Common.Target);
    expect(grab('typeof API.Common.getCommentUser')).toBe('function');
  });
});
