import { describe, expect, it } from 'vitest';
import QZoneFields from '../../src/shared/qzone-fields.cjs';

describe('共享字段归一化（src/shared/qzone-fields.cjs）', () => {
  it('cleanUin / fallbackAvatar 统一数字 QQ 号与 qlogo 地址', () => {
    expect(QZoneFields.cleanUin('o10001')).toBe('10001');
    expect(QZoneFields.cleanUin(2630805516)).toBe('2630805516');
    expect(QZoneFields.cleanUin('abc')).toBe('');
    expect(QZoneFields.fallbackAvatar('10001', 40)).toBe(
      'https://q1.qlogo.cn/g?b=qq&nk=10001&s=40',
    );
    expect(QZoneFields.fallbackAvatar('o10001')).toBe(
      'https://q1.qlogo.cn/g?b=qq&nk=10001&s=100',
    );
    expect(QZoneFields.fallbackAvatar('')).toBe('');
  });

  it('friend_show_qqfriends 字段：name 昵称 + remark 备注 + img 头像', () => {
    const raw = {
      uin: 161067227,
      name: '诺诺',
      remark: '黄梦琪',
      img: 'http://qlogo4.store.qq.com/qzone/161067227/161067227/30',
    };
    expect(QZoneFields.normalizeFriend(raw)).toEqual({
      uin: '161067227',
      nickname: '诺诺',
      remark: '黄梦琪',
      searchField: '',
      avatar: 'http://qlogo4.store.qq.com/qzone/161067227/161067227/30',
    });
  });

  it('mfriend_list 字段：nick 昵称 + remark + searchField + 无头像回退 qlogo', () => {
    const raw = {
      uin: 161067227,
      nick: '诺诺',
      remark: '黄梦琪',
      searchField: '161067227 黄梦琪 诺诺 huangmengqi hmq nuonuo nn',
    };
    expect(QZoneFields.normalizeFriend(raw)).toEqual({
      uin: '161067227',
      nickname: '诺诺',
      remark: '黄梦琪',
      searchField: '161067227 黄梦琪 诺诺 huangmengqi hmq nuonuo nn',
      avatar: 'https://q1.qlogo.cn/g?b=qq&nk=161067227&s=40',
    });
  });

  it('昵称/头像别名与空值处理', () => {
    expect(QZoneFields.friendNickname({ nickname: '别名' })).toBe('别名');
    expect(QZoneFields.friendNickname({ name: '旧名' })).toBe('旧名');
    expect(QZoneFields.friendNickname({ nick: '优先' })).toBe('优先');
    expect(QZoneFields.friendNickname(null)).toBe('');
    expect(QZoneFields.friendRemark({ remark: '备注' })).toBe('备注');
    expect(QZoneFields.friendRemark({})).toBe('');
    expect(QZoneFields.friendAvatar({ uin: 7, avatar: 'a.png' })).toBe('a.png');
    expect(QZoneFields.friendAvatar({ uin: 7, portrait: 'p.png' }, 100)).toBe('p.png');
    expect(QZoneFields.normalizeFriend({ name: '无 uin' })).toBeNull();
    expect(QZoneFields.normalizeFriendList([null, { uin: 1, name: 'A' }, { name: 'no uin' }])).toHaveLength(1);
  });

  it('mergeFriendItems 保留主列表顺序并补齐 searchField/备注/昵称', () => {
    const primary = QZoneFields.normalizeFriendList([
      { uin: 1, name: '诺诺', remark: '黄梦琪', img: 'http://img/1' },
      { uin: 2, name: '只有主列表', remark: '', img: 'http://img/2' },
    ]);
    const extra = QZoneFields.normalizeFriendList([
      { uin: 1, nick: '诺诺', remark: '黄梦琪', searchField: '1 黄梦琪 诺诺 hmq' },
      { uin: 3, nick: '只在排序列表', remark: '备注3', searchField: '3 备注3' },
    ]);
    expect(QZoneFields.mergeFriendItems(primary, extra)).toEqual([
      {
        uin: '1',
        nickname: '诺诺',
        remark: '黄梦琪',
        searchField: '1 黄梦琪 诺诺 hmq',
        avatar: 'http://img/1',
      },
      {
        uin: '2',
        nickname: '只有主列表',
        remark: '',
        searchField: '',
        avatar: 'http://img/2',
      },
      {
        uin: '3',
        nickname: '只在排序列表',
        remark: '备注3',
        searchField: '3 备注3',
        avatar: 'https://q1.qlogo.cn/g?b=qq&nk=3&s=40',
      },
    ]);
    expect(QZoneFields.mergeFriendItems([], extra)).toEqual(extra);
    expect(QZoneFields.mergeFriendItems(primary, [])).toEqual(primary);
  });

  it('qzoneAvatarUrl / avatarUrlCandidates 统一空间头像 URL 规则', () => {
    expect(QZoneFields.qzoneAvatarUrl('10001')).toBe(
      'https://qlogo1.store.qq.com/qzone/10001/10001/100',
    );
    expect(QZoneFields.qzoneAvatarUrl('10002', { size: 40 })).toBe(
      'https://qlogo2.store.qq.com/qzone/10002/10002/40',
    );
    expect(QZoneFields.qzoneAvatarUrl('10003', { host: 4 })).toBe(
      'https://qlogo4.store.qq.com/qzone/10003/10003/100',
    );
    expect(QZoneFields.qzoneAvatarUrl('')).toBe('');
    expect(QZoneFields.avatarUrlCandidates('10001', { size: 100 })).toEqual([
      'https://q1.qlogo.cn/g?b=qq&nk=10001&s=100',
      'https://qlogo1.store.qq.com/qzone/10001/10001/100',
    ]);
    expect(QZoneFields.avatarUrlCandidates('')).toEqual([]);
  });

  it('personName / commentAuthor / personUin 统一作者字段口径', () => {
    expect(QZoneFields.personName({ nickname: '规范', nick: '短', name: '旧' })).toBe('规范');
    expect(QZoneFields.personName({ nick: '短', name: '旧' })).toBe('短');
    expect(QZoneFields.personName({ name: '旧' })).toBe('旧');
    expect(QZoneFields.personName(null, '匿名')).toBe('匿名');
    expect(QZoneFields.commentAuthor({
      poster: { id: 77, nickname: '海报昵称' },
      content: 'hi',
    })).toEqual({ uin: '77', name: '海报昵称' });
    expect(QZoneFields.commentAuthor({
      poster: { uin: 88, nick: '海报短名' },
    })).toEqual({ uin: '88', name: '海报短名' });
    expect(QZoneFields.commentAuthor({ uin: 99, name: '扁平作者' })).toEqual({
      uin: '99',
      name: '扁平作者',
    });
    expect(QZoneFields.commentAuthor({ poster: { id: 'p1' }, nick: '回复者', name: '回复者名' })).toEqual({
      uin: 'p1',
      name: '回复者',
    });
    expect(QZoneFields.personUin({ uin64: '123', poster: { id: '456' } })).toBe('123');
    expect(QZoneFields.personUin({ poster: { id: '456' } })).toBe('456');
    expect(QZoneFields.personUin({})).toBe('');
  });

  it('friendDisplayName 备注优先、combined 模式与 fallback', () => {
    expect(QZoneFields.friendDisplayName({ remark: '备注', nickname: '昵称' })).toBe('备注');
    expect(QZoneFields.friendDisplayName({ remark: '备注', nickname: '昵称' }, { combined: true })).toBe(
      '备注（昵称）',
    );
    expect(QZoneFields.friendDisplayName({ remark: '同名', nickname: '同名' }, { combined: true })).toBe(
      '同名',
    );
    expect(QZoneFields.friendDisplayName({ nickname: '昵称' }, { fallback: '好友' })).toBe('昵称');
    expect(QZoneFields.friendDisplayName({ uin: 1 }, { fallback: '好友' })).toBe('好友');
    expect(QZoneFields.friendDisplayName(null, { fallback: '好友' })).toBe('好友');
  });

  it('pickAvatarUrl 兼容 poster 嵌套头像', () => {
    expect(QZoneFields.pickAvatarUrl({ poster: { avatar: 'p.png' } })).toBe('p.png');
    expect(QZoneFields.pickAvatarUrl({ portrait: '//x/y.png' })).toBe('//x/y.png');
  });

  it('normalizeUserProfile 兼容多种 userInfo 包装并处理空 avatar', () => {
    expect(
      QZoneFields.normalizeUserProfile(
        { code: 0, data: { uin: 2630805516, nickname: '咸鱼', avatar: '' } },
        { avatarSize: 100 },
      ),
    ).toEqual({
      uin: '2630805516',
      nickname: '咸鱼',
      avatar: 'https://q1.qlogo.cn/g?b=qq&nk=2630805516&s=100',
    });
    expect(
      QZoneFields.normalizeUserProfile({ data: { userinfo: { nick: '穗稔', avatar: 'a.png' } } }, { uin: '20002' }),
    ).toEqual({ uin: '20002', nickname: '穗稔', avatar: 'a.png' });
    expect(QZoneFields.normalizeUserProfile({ UserInfo: { uin: '20002', nickname: '目标' } })).toEqual({
      uin: '20002',
      nickname: '目标',
      avatar: 'https://q1.qlogo.cn/g?b=qq&nk=20002&s=100',
    });
    expect(QZoneFields.normalizeUserProfile({}, { uin: 'o10001' })).toEqual({
      uin: '10001',
      nickname: '',
      avatar: 'https://q1.qlogo.cn/g?b=qq&nk=10001&s=100',
    });
  });
});
