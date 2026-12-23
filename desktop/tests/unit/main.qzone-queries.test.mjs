import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
  app: { getPath: () => process.env.TEMP || '/tmp' },
  session: { fromPartition: vi.fn(() => ({ cookies: { get: async () => [] } })) },
  utilityProcess: { fork: vi.fn() },
}));

import {
  mapFriendItems,
  queryFriendsList,
  queryLoginStatus,
  queryValidateTarget,
  readOwnerUinFromCookieHeader,
} from '../../src/main/services/qzone-queries.js';

const COOKIE = 'p_skey=p_skey_test_123; uin=o10001';

function fakeHost(handler) {
  const calls = [];
  return {
    calls,
    async call(endpointId, params, options) {
      calls.push({ endpointId, params, options });
      return handler(endpointId, params, options, calls.length - 1);
    },
  };
}

const LOGIN_OK = {
  ok: true,
  status: 200,
  data: {
    code: 0,
    data: { uin: '10001', nickname: '测试用户', avatar: 'https://example.invalid/a.jpg' },
  },
};

describe('主进程只读查询（qzone-queries）', () => {
  it('readOwnerUinFromCookieHeader 兼容 uin=o123 / p_uin / 引号', () => {
    expect(readOwnerUinFromCookieHeader('p_skey=x; uin=o10001')).toBe('10001');
    expect(readOwnerUinFromCookieHeader('p_uin="12345"; other=1')).toBe('12345');
    expect(readOwnerUinFromCookieHeader('ptui_loginuin=9988')).toBe('9988');
    expect(readOwnerUinFromCookieHeader('p_skey=x')).toBe('');
    expect(readOwnerUinFromCookieHeader('')).toBe('');
  });

  it('queryLoginStatus 解析公开资料并从 Cookie 推导 qqNumber', async () => {
    const host = fakeHost(() => LOGIN_OK);
    const result = await queryLoginStatus({ host, cookieHeader: COOKIE });
    expect(result).toEqual({
      loggedIn: true,
      qqNumber: '10001',
      nickname: '测试用户',
      avatar: 'https://example.invalid/a.jpg',
    });
    expect(host.calls[0]).toMatchObject({
      endpointId: 'userInfo',
      params: { uin: '10001', vuin: '10001', fupdate: 1 },
    });
    expect(host.calls[0].options).toMatchObject({ timeoutMs: 15000, retries: 1 });
  });

  it('queryLoginStatus 无 Cookie / 内核失败 / 抛异常均保持结构', async () => {
    const host = fakeHost(() => LOGIN_OK);
    expect(await queryLoginStatus({ host, cookieHeader: '' })).toEqual({ loggedIn: false });
    expect(host.calls).toHaveLength(0);

    const failing = fakeHost(() => ({
      ok: false,
      error: { kind: 'transient', message: '网络请求失败', retryable: true },
    }));
    expect(await queryLoginStatus({ host: failing, cookieHeader: COOKIE })).toEqual({
      loggedIn: true,
      qqNumber: '10001',
      error: '网络请求失败',
    });

    const throwing = {
      call: async () => {
        throw new Error('ipc broken');
      },
    };
    expect(await queryLoginStatus({ host: throwing, cookieHeader: COOKIE })).toEqual({
      loggedIn: true,
      qqNumber: '10001',
      error: 'ipc broken',
    });
  });

  it('mapFriendItems 字段映射：nickname/name/nick 兼容，换头像 img 字段，searchField/remark 透传', () => {
    const mapped = mapFriendItems([
      { uin: 111, nick: '昵称甲', remark: '备注', searchField: '111 备注 昵称甲' },
      { uin: 161067227, name: '诺诺', remark: '黄梦琪', img: 'http://qlogo4.store.qq.com/qzone/161067227/161067227/30' },
      { uin: '222', name: '名字乙' },
      { uin: '333', nickname: '昵称丙', avatar: 'a.png' },
      { nick: '无 uin' },
    ]);
    expect(mapped).toEqual([
      {
        uin: '111',
        nickname: '昵称甲',
        remark: '备注',
        searchField: '111 备注 昵称甲',
        avatar: 'https://q1.qlogo.cn/g?b=qq&nk=111&s=40',
      },
      {
        uin: '161067227',
        nickname: '诺诺',
        remark: '黄梦琪',
        searchField: '',
        avatar: 'http://qlogo4.store.qq.com/qzone/161067227/161067227/30',
      },
      {
        uin: '222',
        nickname: '名字乙',
        remark: '',
        searchField: '',
        avatar: 'https://q1.qlogo.cn/g?b=qq&nk=222&s=40',
      },
      {
        uin: '333',
        nickname: '昵称丙',
        remark: '',
        searchField: '',
        avatar: 'a.png',
      },
    ]);
  });

  it('queryFriendsList 合并两类好友接口：img 头像 + name 昵称 + searchField 拼音', async () => {
    const host = fakeHost((endpointId) => {
      if (endpointId === 'friendsList') {
        return {
          ok: true,
          data: {
            code: 0,
            data: {
              items: [
                {
                  uin: 161067227,
                  name: '诺诺',
                  remark: '黄梦琪',
                  img: 'http://qlogo4.store.qq.com/qzone/161067227/161067227/30',
                },
              ],
            },
          },
        };
      }
      return {
        ok: true,
        data: {
          code: 0,
          data: {
            list: [
              {
                uin: 161067227,
                nick: '诺诺',
                remark: '黄梦琪',
                searchField: '161067227 黄梦琪 诺诺 huangmengqi hmq nuonuo nn',
              },
            ],
          },
        },
      };
    });
    const result = await queryFriendsList({ host, cookieHeader: COOKIE });
    expect(result).toEqual({
      ok: true,
      friends: [
        {
          uin: '161067227',
          nickname: '诺诺',
          remark: '黄梦琪',
          searchField: '161067227 黄梦琪 诺诺 huangmengqi hmq nuonuo nn',
          avatar: 'http://qlogo4.store.qq.com/qzone/161067227/161067227/30',
        },
      ],
    });
    expect(host.calls.map((c) => c.endpointId)).toEqual(['friendsList', 'friendsSortList']);
  });

  it('queryFriendsList 主接口成功但排序接口失败时仍返回主列表（头像/昵称/备注不丢）', async () => {
    const host = fakeHost((endpointId) => {
      if (endpointId === 'friendsList') {
        return {
          ok: true,
          data: {
            code: 0,
            data: { items: [{ uin: 7, name: '主昵称', remark: '主备注', img: 'http://img/7' }] },
          },
        };
      }
      return { ok: false, error: { kind: 'transient', message: 'sort failed', retryable: false } };
    });
    const result = await queryFriendsList({ host, cookieHeader: COOKIE });
    expect(result).toEqual({
      ok: true,
      friends: [
        { uin: '7', nickname: '主昵称', remark: '主备注', searchField: '', avatar: 'http://img/7' },
      ],
    });
  });

  it('queryLoginStatus 的 userInfo avatar 为空时回退 qlogo', async () => {
    const host = fakeHost(() => ({
      ok: true,
      data: { code: 0, data: { uin: '10001', nickname: '测试用户', avatar: '' } },
    }));
    const result = await queryLoginStatus({ host, cookieHeader: COOKIE });
    expect(result).toEqual({
      loggedIn: true,
      qqNumber: '10001',
      nickname: '测试用户',
      avatar: 'https://q1.qlogo.cn/g?b=qq&nk=10001&s=100',
    });
  });

  it('queryFriendsList 首接口失败时回退 friendsSortList，并保持参数', async () => {
    const host = fakeHost((endpointId) => {
      if (endpointId === 'friendsList') {
        return { ok: false, error: { kind: 'transient', code: 500, message: 'boom', retryable: false } };
      }
      return {
        ok: true,
        data: { code: 0, data: { items: [{ uin: 333, nick: '排序好友', searchField: '333 px' }] } },
      };
    });
    const result = await queryFriendsList({ host, cookieHeader: COOKIE });
    expect(result).toEqual({
      ok: true,
      friends: [
        {
          uin: '333',
          nickname: '排序好友',
          remark: '',
          searchField: '333 px',
          avatar: 'https://q1.qlogo.cn/g?b=qq&nk=333&s=40',
        },
      ],
    });
    expect(host.calls.map((c) => c.endpointId)).toEqual(['friendsList', 'friendsSortList']);
    expect(host.calls[0].params).toEqual({
      uin: '10001',
      follow_flag: 0,
      groupface_flag: 0,
      fupdate: 1,
    });
    expect(host.calls[1].params).toMatchObject({ res_uin: '10001', res_type: 'normal' });
  });

  it('queryFriendsList 首接口为空也回退，全部失败给出可读错误', async () => {
    const fallback = fakeHost((endpointId) =>
      endpointId === 'friendsList'
        ? { ok: true, data: { code: 0, data: { items: [] } } }
        : { ok: true, data: { code: 0, data: { items: [{ uin: 1, nick: 'A' }] } } },
    );
    const ok = await queryFriendsList({ host: fallback, cookieHeader: COOKIE });
    expect(ok.ok).toBe(true);
    expect(ok.friends[0].nickname).toBe('A');

    const failing = fakeHost(() => ({
      ok: false,
      error: { kind: 'transient', code: 500, message: 'boom', retryable: false },
    }));
    const failed = await queryFriendsList({ host: failing, cookieHeader: COOKIE });
    expect(failed).toEqual({ ok: false, error: '获取好友列表失败：接口返回 code 500（boom）' });

    const noCookie = await queryFriendsList({ host: fakeHost(() => LOGIN_OK), cookieHeader: '' });
    expect(noCookie).toEqual({ ok: false, error: '尚未登录 QQ 空间，请先扫码登录' });
  });

  it('queryValidateTarget：本人直接通过，不发请求', async () => {
    const host = fakeHost(() => LOGIN_OK);
    expect(await queryValidateTarget('10001', { host, cookieHeader: COOKIE })).toEqual({
      ok: true,
      isOwner: true,
      uin: '10001',
    });
    expect(host.calls).toHaveLength(0);
    expect(await queryValidateTarget('', { host, cookieHeader: COOKIE })).toEqual({
      ok: false,
      error: 'QQ 号不能为空',
    });
  });

  it('queryValidateTarget：成功读取 nickname/avatar 或给出 notice', async () => {
    const host = fakeHost(() => ({
      ok: true,
      data: {
        code: 0,
        data: { userinfo: { nick: '目标Joe', avatar: 'https://example.invalid/t.jpg' } },
      },
    }));
    const r = await queryValidateTarget('20002', { host, cookieHeader: COOKIE });
    expect(r).toEqual({
      ok: true,
      isOwner: false,
      uin: '20002',
      code: 0,
      nickname: '目标Joe',
      avatar: 'https://example.invalid/t.jpg',
    });
    expect(host.calls[0].params).toMatchObject({ uin: '20002', vuin: '10001', fupdate: 1 });

    const emptyHost = fakeHost(() => ({ ok: true, data: { code: 0, data: {} } }));
    const empty = await queryValidateTarget('20002', { host: emptyHost, cookieHeader: COOKIE });
    expect(empty).toMatchObject({
      ok: true,
      isOwner: false,
      uin: '20002',
      nickname: '',
      avatar: 'https://q1.qlogo.cn/g?b=qq&nk=20002&s=100',
      notice: '空间可访问，但未读到对方公开资料（昵称将显示为 QQ 号）',
    });
  });

  it('queryValidateTarget：-4009 / 其他负 code / 网络错误映射', async () => {
    const forbidden = await queryValidateTarget('20002', {
      host: fakeHost(() => ({
        ok: false,
        error: { kind: 'forbidden', code: -4009, message: '您无权访问', retryable: false },
      })),
      cookieHeader: COOKIE,
    });
    expect(forbidden).toEqual({
      ok: false,
      code: -4009,
      error: '对方空间不公开，或你无权限访问',
    });

    const auth = await queryValidateTarget('20002', {
      host: fakeHost(() => ({
        ok: false,
        error: { kind: 'auth', code: -3000, message: '未登录', retryable: false },
      })),
      cookieHeader: COOKIE,
    });
    expect(auth).toEqual({ ok: false, code: -3000, error: '探测失败（code -3000）' });

    const net = await queryValidateTarget('20002', {
      host: fakeHost(() => ({
        ok: false,
        error: { kind: 'transient', message: '网络请求失败：fetch failed', retryable: true },
      })),
      cookieHeader: COOKIE,
    });
    expect(net).toEqual({ ok: false, error: '探测失败：网络请求失败：fetch failed' });
  });
});
