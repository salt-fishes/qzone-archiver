/**
 * v5.0 F1/F2/F5 好友昵称字段单测（Phase 4c 清理后保留 v2 字段与统一取值守卫）
 *
 * 根因回顾：接口返回 `nick`，而 SPA 索引 / 选择器分别按 `name` 或 `nickname` 取值
 * → 全链路错读（friends-index 的 name 恒空即此）。统一走 friendNick（nick || name || nickname）。
 *
 * ① v2 好友文档 nickname 取值 === nick/name/nickname 优先级，不再输出旧 name/nick 别名
 * ② hasAvatar / 头像派生与 remark/searchField 字段统一
 * ③ 四种 fixture：nick / name / nickname / 全缺
 * ④ 静态守卫：共享归一化 / v2 归一化 / 采集与选择器统一走共享 QZoneFields
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const ENGINE = join(ROOT, 'src/engine');

/** 四种取值 fixture + 头像派生两条 */
const FIXTURES = [
  { uin: 1, nick: '昵称甲', remark: '备注甲', groupName: '分组一', avatar: 'https://qlogo.example/a1' },
  { uin: 2, name: '旧name乙', remark: '', groupName: '分组一' },
  { uin: 3, nickname: '别名丙', remark: '', groupName: '' },
  { uin: 4, remark: '只有备注丁', groupName: '' }, // 昵称字段全缺 → nickname 为 ''（备注是独立列，不混入 nickname）
  { uin: 5, nick: '自定义头像戊', custom_avatar: 'c.png', avatar: '', groupName: '' },
  { uin: 6, nick: '无头像己', groupName: '' },
];
const EXPECT_NAME = ['昵称甲', '旧name乙', '别名丙', '', '自定义头像戊', '无头像己'];

/** vm 沙箱：伪造 exporters/friends.js 所需的最小引擎全局，捕获各路导出产物 */
function makeCtx() {
  const captured = { docs: [] };
  class StatusIndicator {
    async setIndex() { return this; }
    setTotal() {}
    addSuccess() {}
    complete() {}
    print() {}
  }
  const sandbox = {
    console: { info() {}, warn() {}, error() {} },
    captured,
    StatusIndicator,
    QZone_Config: { Friends: { exportType: 'SPA', SpecialCare: false, Interactive: false, ZoneAccess: false } },
    API: {
      Common: {
        getModuleRoot: (m) => `/mod/${m}`,
        writeJsonToJs: async () => {},
        writeArchiveDoc: async (docKey, data) => { captured.docs.push({ docKey, data }); },
        formatDate: (ts) => String(ts),
        getUserLink: (uin, nickname) => `${uin}:${nickname}`,
        getUserUrl: (uin) => `https://q/${uin}`,
        getMessageUrl: (uin) => `https://m/${uin}`,
      },
      Utils: {
        createFolder: async () => {},
        writeText: async () => ({ name: 'f' }),
        writeFile: async () => ({ name: 'f' }),
      },
      Friends: {
        exportToJson: async () => {},
        exportToSpa: async () => {},
      },
    },
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(readFileSync(join(ROOT, 'src/shared/qzone-fields.cjs'), 'utf8'), sandbox, {
    filename: 'shared/qzone-fields.cjs',
  });
  vm.runInContext(readFileSync(join(ROOT, 'src/shared/archive-v2.cjs'), 'utf8'), sandbox, {
    filename: 'shared/archive-v2.cjs',
  });
  vm.runInContext(readFileSync(join(ENGINE, 'exporters/friends.js'), 'utf8'), sandbox, {
    filename: 'exporters/friends.js',
  });
  return sandbox;
}

const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');

describe('F① v2 好友文档：nickname 取值走 QZoneFields，头像与字段统一', () => {
  it('四种 fixture（nick/name/nickname/全缺）+ 头像派生', async () => {
    const ctx = makeCtx();
    await ctx.QZoneExporters.Friends.exportToSpa([...FIXTURES]);
    const doc = ctx.captured.docs.find((d) => d.docKey === 'friends.index');
    expect(doc).toBeTruthy();
    const friends = doc.data;
    expect(friends).toHaveLength(FIXTURES.length);
    friends.forEach((row, i) => expect(row.nickname).toBe(EXPECT_NAME[i]));
    // v2 统一字段名：nickname/remark，不再输出旧 name/nick 别名
    expect(Object.keys(friends[0])).toContain('nickname');
    expect(Object.keys(friends[0])).not.toContain('name');
    expect(Object.keys(friends[0])).not.toContain('nick');
    // 头像：显式在线地址 / 本地 custom_avatar / qzone 兜底
    expect(friends[0].avatar.url).toBe('https://qlogo.example/a1');
    expect(friends[4].avatar.path).toBe('Common/c.png');
    expect(friends[5].avatar.url).toContain('/qzone/6/6/');
  });
});

describe('F② v2 好友单文档：全量字段无损、不再生成 friends-group', () => {
  it('friends.index 每项含 nickname/remark/searchField，旧分组文件不再产出', async () => {
    const ctx = makeCtx();
    const input = [{ ...FIXTURES[0], searchField: '1 备注甲 昵称甲 bzj' }, FIXTURES[1]];
    await ctx.QZoneExporters.Friends.exportToSpa(input);
    expect(ctx.captured.docs.map((d) => d.docKey)).toEqual(['friends.index']);
    const items = ctx.captured.docs[0].data;
    expect(items.map((f) => f.nickname)).toEqual(['昵称甲', '旧name乙']);
    expect(items[0].nickname).toBe('昵称甲');
    expect(items[0].searchField).toBe('1 备注甲 昵称甲 bzj');
    expect(items[0].remark).toBe('备注甲');
  });
});

describe('F⑥ 静态守卫：昵称/备注取值统一走共享 QZoneFields（防回退成各读各的）', () => {
  it('共享归一化含 nick/name/nickname 优先级，v2/引擎/选择器统一引用', () => {
    const shared = read('src/shared/qzone-fields.cjs');
    expect(shared).toMatch(/raw\.nickname \|\| raw\.nick \|\| raw\.name/);
    expect(read('src/shared/archive-v2.cjs')).toContain('QZoneFields.friendNickname');
    expect(read('src/shared/archive-v2.cjs')).toContain('QZoneFields.friendRemark');
    expect(read('src/engine/tasks/orchestrator.js')).toContain('window.QZoneFields');
    expect(read('src/engine/collectors/friends.js')).toContain('window.QZoneFields.normalizeFriend');
    expect(read('src/renderer/src/components/task/TargetPicker.vue')).toContain('QZoneFields');
  });
});
