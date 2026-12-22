/**
 * 档案馆 P1 基础层守卫
 *
 * ① 卷目配置单一事实源：路径 / 章节号唯一且连续（修复旧版 Shares 与 Friends 同为 §08、
 *    Favorites 为 §11、侧边栏漏掉「分享」的问题）
 * ② 子索引选中判定按路径 + query 精确匹配（RouterLink 默认 router-link-active 忽略 query）
 * ③ 侧边栏由配置派生、中屏（1101–1439px）不再隐藏卷名与子索引
 * ④ 模块页统一使用 PageHeader / StatePanel，章节号从 sectionLabel 派生，不再各写一份
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ARCHIVE_MODULES,
  isSubEntryActive,
  moduleCount,
  moduleOf,
  sectionLabel,
} from '../../archive-viewer/src/config/modules.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SPA_SRC = join(ROOT, 'archive-viewer', 'src');

describe('卷目配置（config/modules.ts）', () => {
  it('10 个模块路径、章节号、字形唯一，章节号连续 01–10', () => {
    expect(ARCHIVE_MODULES).toHaveLength(10);
    expect(new Set(ARCHIVE_MODULES.map(m => m.path)).size).toBe(10);
    expect(new Set(ARCHIVE_MODULES.map(m => m.glyph)).size).toBe(10);
    const sections = ARCHIVE_MODULES.map(m => m.section);
    expect(sections).toEqual(['01', '02', '03', '04', '05', '06', '07', '08', '09', '10']);
    for (const m of ARCHIVE_MODULES) {
      expect(m.label.length, `${m.path} 缺少卷名`).toBeGreaterThan(0);
      expect(m.desc.length, `${m.path} 缺少入口说明`).toBeGreaterThan(0);
      expect(m.statKey.length, `${m.path} 缺少统计字段`).toBeGreaterThan(0);
    }
  });

  it('包含「分享」卷，且章节号不再冲突', () => {
    expect(moduleOf('/shares')?.label).toBe('分享');
    expect(sectionLabel('/favorites')).toBe('§ 07');
    expect(sectionLabel('/shares')).toBe('§ 08');
    expect(sectionLabel('/friends')).toBe('§ 09');
    expect(sectionLabel('/visitors')).toBe('§ 10');
    expect(sectionLabel('/unknown')).toBe('§');
  });

  it('moduleCount 安全读取统计字段', () => {
    expect(moduleCount({ messages: 214, shares: 3 }, '/messages')).toBe(214);
    expect(moduleCount({}, '/shares')).toBe(0);
    expect(moduleCount({ shares: 3 }, '/unknown')).toBe(0);
  });
});

describe('卷目子索引选中判定（isSubEntryActive）', () => {
  it('年份 / 相册 / 分组按 query 精确匹配，不会同路径全部点亮', () => {
    const query = { year: '2026' };
    expect(isSubEntryActive('/messages', query, '/messages?year=2026')).toBe(true);
    expect(isSubEntryActive('/messages', query, '/messages?year=2025')).toBe(false);
    expect(isSubEntryActive('/messages', {}, '/messages?year=2026')).toBe(false);
    expect(isSubEntryActive('/photos', { album: 'a b' }, '/photos?album=a%20b')).toBe(true);
    expect(isSubEntryActive('/friends', { group: '高中' }, `/friends?group=${encodeURIComponent('高中')}`)).toBe(true);
  });

  it('无 query 的子项（如已删除说说）按路径匹配', () => {
    expect(isSubEntryActive('/messages-deleted', {}, '/messages-deleted')).toBe(true);
    expect(isSubEntryActive('/messages', {}, '/messages-deleted')).toBe(false);
  });
});

describe('侧边栏（SideBar.vue）', () => {
  const sidebar = readFileSync(join(SPA_SRC, 'components/layout/SideBar.vue'), 'utf8');

  it('卷目由 ARCHIVE_MODULES 派生，不再手写固定列表', () => {
    expect(sidebar).toContain("import { ARCHIVE_MODULES, isSubEntryActive, moduleCount } from '@/config/modules'");
    expect(sidebar).toContain('...ARCHIVE_MODULES.map');
    expect(sidebar).not.toMatch(/path:\s*'\/messages'/);
  });

  it('中屏（1101–1439px）保留卷名 / 计数 / 子索引，不再整段隐藏', () => {
    expect(sidebar).not.toContain('max-width: 1439px');
    expect(sidebar).toContain("'is-active': subActive(sub.to)");
  });

  it('窄屏图标栏提供可访问名称与提示', () => {
    expect(sidebar).toContain(':aria-label="`${item.label}，${formatCount(item.count)} 条`"');
    expect(sidebar).toContain(':title="`${item.label} · ${formatCount(item.count)} 条`"');
  });
});

describe('模块页统一骨架（P1）', () => {
  const VIEWS = {
    '/messages': 'MessagesView.vue',
    '/blogs': 'BlogsView.vue',
    '/diaries': 'DiariesView.vue',
    '/photos': 'PhotosView.vue',
    '/videos': 'VideosView.vue',
    '/boards': 'BoardsView.vue',
    '/favorites': 'FavoritesView.vue',
    '/shares': 'SharesView.vue',
    '/friends': 'FriendsView.vue',
    '/visitors': 'VisitorsView.vue',
  };

  for (const [path, file] of Object.entries(VIEWS)) {
    it(`${file} 使用 PageHeader / StatePanel，章节号来自 sectionLabel('${path}')`, () => {
      const src = readFileSync(join(SPA_SRC, 'views', file), 'utf8');
      expect(src).toContain('<PageHeader');
      expect(src).toContain(`sectionLabel('${path}')`);
      expect(src).toContain('<StatePanel');
      expect(src).not.toContain('<span class="section-num">');
      expect(src).not.toContain('class="error-tip"');
      expect(src).not.toContain('class="empty-tip"');
    });
  }

  it('已删除说说页复用统一章节头与状态面板', () => {
    const src = readFileSync(join(SPA_SRC, 'views/MessagesDeletedView.vue'), 'utf8');
    expect(src).toContain('<PageHeader');
    expect(src).toContain("sectionLabel('/messages') + '′'");
    expect(src).toContain('<StatePanel');
    expect(src).not.toContain('class="empty-tip"');
  });

  it('列表页不再各自复制 query 同步 watch（统一走 useRouteQuerySearch / useQuerySync）', () => {
    for (const file of [...Object.values(VIEWS), 'MessagesDeletedView.vue']) {
      const src = readFileSync(join(SPA_SRC, 'views', file), 'utf8');
      expect(src, `${file} 仍存在手写 route.query.q 同步`).not.toContain('watch(() => route.query.q');
    }
  });
});
