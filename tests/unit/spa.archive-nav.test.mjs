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
  ARCHIVE_MODULE_GROUPS,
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

  it('首页分组覆盖全部卷目且组内非空', () => {
    const keys = new Set(ARCHIVE_MODULE_GROUPS.map(g => g.key));
    expect(keys.size).toBe(ARCHIVE_MODULE_GROUPS.length);
    for (const m of ARCHIVE_MODULES) {
      expect(keys.has(m.group), `${m.path} 的分组 ${m.group} 未定义`).toBe(true);
    }
    for (const g of ARCHIVE_MODULE_GROUPS) {
      expect(ARCHIVE_MODULES.some(m => m.group === g.key), `分组 ${g.key} 没有卷目`).toBe(true);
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
    it(`${file} 使用 PageIntro / PageHeader 与 StatePanel，章节号来自 sectionLabel('${path}')`, () => {
      const src = readFileSync(join(SPA_SRC, 'views', file), 'utf8');
      expect(src.includes('<PageIntro') || src.includes('<PageHeader')).toBe(true);
      expect(src).toContain(`sectionLabel('${path}')`);
      expect(src).toContain('<StatePanel');
      expect(src).not.toContain('<span class="section-num">');
      expect(src).not.toContain('class="error-tip"');
      expect(src).not.toContain('class="empty-tip"');
    });
  }

  it('已删除说说页复用统一章节头与状态面板', () => {
    const src = readFileSync(join(SPA_SRC, 'views/MessagesDeletedView.vue'), 'utf8');
    expect(src).toContain('<PageIntro');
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

describe('详情弹窗统一（P3）', () => {
  const MODALS = [
    'components/message/MessageDetailModal.vue',
    'components/blog/BlogDetailModal.vue',
    'components/diary/DiaryDetailModal.vue',
    'components/photo/AlbumDetailModal.vue',
    'components/video/VideoDetailModal.vue',
    'components/board/BoardDetailModal.vue',
    'components/favorite/FavoriteDetailModal.vue',
    'components/share/ShareDetailModal.vue',
    'components/friend/FriendDetailModal.vue',
    'components/visitor/VisitorDetailModal.vue',
  ];

  it('10 个详情弹窗全部接入 DetailSheet，不再各自维护 article.detail', () => {
    for (const file of MODALS) {
      const src = readFileSync(join(SPA_SRC, file), 'utf8');
      expect(src, `${file} 未包裹 DetailSheet`).toContain('<DetailSheet v-else>');
      expect(src, `${file} 未闭合 DetailSheet`).toContain('</DetailSheet>');
      expect(src, `${file} 缺少 DetailSheet 导入`).toContain("import DetailSheet from '@/components/common/DetailSheet.vue'");
      expect(src, `${file} 仍保留旧 article.detail`).not.toContain('<article v-else class="detail">');
    }
  });

  it('DetailSheet 提供统一阅读宽度、互动栏与评论 / 访客树排版', () => {
    const src = readFileSync(join(SPA_SRC, 'components/common/DetailSheet.vue'), 'utf8');
    for (const token of [
      'max-width: 74ch',
      'gap: var(--sp-2)',
      '.detail-meta',
      '.detail-title',
      '.detail-quote',
      '.detail-actions',
      '.detail-section',
      '.comment-item',
      '.reply-list',
      '.visit-list',
      '.detail-visitors',
    ]) {
      expect(src, `DetailSheet 缺少 ${token}`).toContain(token);
    }
  });

  it('ModalDialog 使用标题关联、滚动隔离、统一点击遮罩判定与嵌套弹窗栈', () => {
    const src = readFileSync(join(SPA_SRC, 'components/common/ModalDialog.vue'), 'utf8');
    expect(src).toContain(':aria-labelledby="titleId"');
    expect(src).toContain(':id="titleId"');
    expect(src).toContain('overscroll-behavior: contain');
    expect(src).toContain('onOverlayPointerDown');
    expect(src).toContain('modal-body > :deep(.loading-tip)');
    expect(src).toContain('isTopmost');
    expect(src).toContain('releaseBodyScroll');
  });

  it('相册详情的互动栏位于照片网格之前（大相册无需滚到底即可见）', () => {
    const src = readFileSync(join(SPA_SRC, 'components/photo/AlbumDetailModal.vue'), 'utf8');
    const actions = src.indexOf('<div class="detail-actions">');
    const grid = src.indexOf('<section v-if="photoList.length" class="detail-section">');
    expect(actions).toBeGreaterThan(-1);
    expect(grid).toBeGreaterThan(actions);
  });

  it('说说详情的评论直接展示在详情下方，不再打开独立评论弹窗', () => {
    const src = readFileSync(join(SPA_SRC, 'components/message/MessageDetailModal.vue'), 'utf8');
    expect(src).not.toContain('CommentsModal');
    expect(src).toContain("import CommentList from '@/components/common/CommentList.vue'");
    expect(src).toContain('<CommentList :comments="comments" />');
    const actions = src.indexOf('<div class="detail-actions">');
    const comments = src.indexOf('<CommentList :comments="comments" />');
    expect(comments).toBeGreaterThan(actions);
  });

  it('评论统一显示头像，昵称可点击但无下划线', () => {
    const src = readFileSync(join(SPA_SRC, 'components/common/CommentList.vue'), 'utf8');
    expect(src).toContain('personAvatarUrl');
    expect(src).toContain('personAvatarFallback');
    expect(src).toContain('class="comment-avatar"');
    expect(src).toContain('class="comment-name"');
    expect(src).toContain('class="reply-name"');
    expect(src).toContain('border-bottom: none');
    expect(src).toContain('text-decoration: none');
    const sheet = readFileSync(join(SPA_SRC, 'components/common/DetailSheet.vue'), 'utf8');
    expect(sheet).toContain('border-bottom: none');
  });

  it('详情弹窗不再重复定义通用操作栏 / 评论树 / 状态提示样式', () => {
    for (const file of MODALS) {
      const src = readFileSync(join(SPA_SRC, file), 'utf8');
      expect(src, `${file} 仍重复定义 .detail-actions`).not.toContain('.detail-actions {');
      expect(src, `${file} 仍重复定义 .comment-item`).not.toContain('.comment-item {');
      expect(src, `${file} 仍重复定义 .loading-tip`).not.toContain('.loading-tip');
    }
  });
});

describe('可视范围优化（P4）', () => {
  it('宽屏左卷目可收起并记忆，收起后内容单列并保留页边展开书签', () => {
    const app = readFileSync(join(SPA_SRC, 'App.vue'), 'utf8');
    const base = readFileSync(join(SPA_SRC, 'styles/base.scss'), 'utf8');
    const sidebar = readFileSync(join(SPA_SRC, 'components/layout/SideBar.vue'), 'utf8');
    expect(app).toContain('qzone-archiver:sidebar-collapsed');
    expect(app).toContain("'sidebar-collapsed': sidebarCollapsed");
    expect(app).toContain('<SideBar :collapsed="sidebarCollapsed" @toggle="toggleSidebar" />');
    expect(base).toContain('.frame.sidebar-collapsed');
    expect(sidebar).toContain('toc-collapse');
    expect(sidebar).toContain('toc-reopen');
    expect(sidebar).toMatch(/\.toc-reopen\s*\{\s*display:\s*none;/);
    expect(sidebar).toContain(':aria-expanded="!collapsed"');
  });

  it('全局报头保持常驻，改为列表页导语自动收起（PageIntro）', () => {
    const masthead = readFileSync(join(SPA_SRC, 'components/layout/Masthead.vue'), 'utf8');
    const sidebar = readFileSync(join(SPA_SRC, 'components/layout/SideBar.vue'), 'utf8');
    const intro = readFileSync(join(SPA_SRC, 'components/common/PageIntro.vue'), 'utf8');
    const vlist = readFileSync(join(SPA_SRC, 'components/common/VirtualList.vue'), 'utf8');
    // 顶栏不再随滚动收起
    expect(masthead).not.toContain('is-collapsed');
    expect(masthead).not.toContain('updateHeaderCollapse');
    expect(sidebar).not.toContain('header-collapsed');
    // 列表页导语（章节头 + 筛选 / 搜索摘要 / 排序条）下滑收起，上滑 / 回顶 / 切页恢复
    expect(intro).toContain('PageHeader');
    expect(intro).toContain('grid-template-rows: 0fr');
    expect(intro).toContain("t.classList.contains('vue-recycle-scroller')");
    expect(intro).toContain('archive:layout-change');
    expect(intro).toContain('route.fullPath');
    expect(vlist).toContain('archive:layout-change');
    expect(vlist).toContain('scrollToTop');
    const introViews = [
      'MessagesView.vue',
      'MessagesDeletedView.vue',
      'BlogsView.vue',
      'DiariesView.vue',
      'PhotosView.vue',
      'BoardsView.vue',
      'FavoritesView.vue',
      'SharesView.vue',
      'FriendsView.vue',
      'VisitorsView.vue',
    ];
    for (const file of introViews) {
      const src = readFileSync(join(SPA_SRC, 'views', file), 'utf8');
      expect(src, `${file} 未使用 PageIntro`).toContain('<PageIntro');
      expect(src, `${file} 导语未包裹搜索摘要`).toContain('<div class="search-meta">');
    }
  });

  it('列表页支持切换排序方式：时间倒序 / 时间正序，好友支持分组 / 亲密度 / 最近添加', () => {
    const sortHook = readFileSync(join(SPA_SRC, 'composables/useSortOrder.ts'), 'utf8');
    const toggle = readFileSync(join(SPA_SRC, 'components/common/SortToggle.vue'), 'utf8');
    expect(sortHook).toContain("localStorage.getItem(KEY) === 'asc'");
    expect(sortHook).toContain('sortByTime');
    expect(toggle).toContain("value: 'desc'");
    expect(toggle).toContain("value: 'asc'");
    expect(toggle).toContain(':aria-pressed="modelValue === opt.value"');

    const sortViews = {
      'MessagesView.vue': 'it => it.createdAt',
      'MessagesDeletedView.vue': 'it => it.createdAt',
      'BlogsView.vue': 'it => it.createdAt',
      'DiariesView.vue': 'it => it.createdAt',
      'PhotosView.vue': 'it => it.createdAt',
      'VideosView.vue': 'it => it.createdAt',
      'BoardsView.vue': 'it => it.createdAt',
      'FavoritesView.vue': 'it => it.createdAt',
      'SharesView.vue': 'it => it.createdAt',
      'VisitorsView.vue': 'it => it.visitedAt',
    };
    for (const [file, getter] of Object.entries(sortViews)) {
      const src = readFileSync(join(SPA_SRC, 'views', file), 'utf8');
      expect(src, `${file} 缺少排序控件`).toContain('<SortToggle');
      expect(src, `${file} 未按时间排序`).toContain(getter);
      expect(src, `${file} 未接入 useSortOrder`).toContain('useSortOrder');
      expect(src, `${file} 摘要未反映排序方式`).toContain('sortLabel');
    }
    const friends = readFileSync(join(SPA_SRC, 'views/FriendsView.vue'), 'utf8');
    expect(friends).toContain('friendSortOptions');
    expect(friends).toContain("value: 'intimacy'");
    expect(friends).toContain("value: 'time'");
    expect(friends).toContain("sortMode.value === 'group'");
  });
});

describe('列表类型标签左移与分段折叠', () => {
  it('ArchiveEntry 日期列承载类型标签并收缩单条左侧占用', () => {
    const entry = readFileSync(join(SPA_SRC, 'components/common/ArchiveEntry.vue'), 'utf8');
    expect(entry).toContain('<div v-if="$slots.tag" class="entry-tag"><slot name="tag" /></div>');
    expect(entry).toMatch(/\.archive-entry\s*\{[^}]*grid-template-columns:\s*56px 1fr;/);
    expect(entry).toMatch(/\.archive-entry\s*\{[^}]*gap:\s*var\(--sp-2\);/);
    expect(entry).toMatch(/\.entry-body\s*\{[^}]*padding-left:\s*var\(--sp-1\);/);
    expect(entry).toContain('.entry-head:empty');
    // 标签必须位于 entry-date 列内，而不是 entry-head 区域
    const dateBlock = entry.slice(entry.indexOf('<div class="entry-date">'), entry.indexOf('<div class="entry-body">'));
    expect(dateBlock).toContain('<slot name="tag" />');
    const tagCss = entry.slice(entry.indexOf('.entry-tag {'), entry.indexOf('.entry-body {'));
    expect(tagCss).toContain('flex-direction: column');
    expect(tagCss).toContain('align-items: flex-end');
    expect(entry).toContain(':global(.vl-grid .archive-entry .entry-tag)');
  });

  it('所有 ArchiveEntry 卡片把类型标签放入 #tag，不再占用正文头部', () => {
    const cards = [
      'message/MessageCard.vue',
      'blog/BlogCard.vue',
      'diary/DiaryCard.vue',
      'photo/AlbumCard.vue',
      'favorite/FavoriteCard.vue',
      'share/ShareCard.vue',
      'visitor/VisitorCard.vue',
      'video/VideoCard.vue',
    ];
    for (const file of cards) {
      const src = readFileSync(join(SPA_SRC, 'components', file), 'utf8');
      expect(src, `${file} 缺少 #tag 插槽`).toContain('<template #tag>');
      const tagStart = src.indexOf('<template #tag>');
      const tagEnd = src.indexOf('</template>', tagStart);
      const tagBlock = src.slice(tagStart, tagEnd);
      expect(tagBlock, `${file} 的类型标签未移入 #tag`).toContain('entry-type-tag');
      const headStart = src.indexOf('#head');
      if (headStart > -1) {
        expect(tagStart, `${file} 的 #head 仍写在 #tag 之前`).toBeLessThan(headStart);
        const headBlock = src.slice(headStart, src.indexOf('</template>', headStart));
        expect(headBlock, `${file} 的 #head 仍包含类型标签`).not.toContain('entry-type-tag');
      }
    }
    // 留言卡采用独立纸笺版式（不套 ArchiveEntry），仍保留「留言」类型标识
    const board = readFileSync(join(SPA_SRC, 'components/board/BoardCard.vue'), 'utf8');
    expect(board).toContain('class="board-note"');
    expect(board).not.toContain('<ArchiveEntry');
    expect(board).toContain('>留言</span>');
    // 访客卡类型标签
    expect(readFileSync(join(SPA_SRC, 'components/visitor/VisitorCard.vue'), 'utf8')).toContain('>访客</span>');
  });

  it('分段头可点击折叠并暴露展开状态', () => {
    const seg = readFileSync(join(SPA_SRC, 'components/common/SegmentHeader.vue'), 'utf8');
    expect(seg).toContain(':aria-expanded="!seg.collapsed"');
    expect(seg).toContain('@click="$emit(\'toggle\', seg.id)"');
    expect(seg).toContain("defineEmits<{ toggle: [id: string] }>()");
    expect(seg).toContain('seg-hint');
    expect(seg).toContain('seg.collapsed ? \'▸\' : \'▾\'');
  });

  it('VirtualList 维护折叠段并在数据变化 / 跳转时恢复展开', () => {
    const vlist = readFileSync(join(SPA_SRC, 'components/common/VirtualList.vue'), 'utf8');
    expect(vlist).toContain('const collapsedSegs = ref<Set<string>>(new Set())');
    expect(vlist).toContain('watch(() => props.items');
    expect(vlist).toContain('if (seg && collapsed.has(seg)) continue');
    expect(vlist).toContain('collapsed: collapsed.has(seg)');
    expect(vlist).toContain('function toggleSeg(id: string)');
    expect(vlist).toContain('function expandSeg(id: string)');
    // 网格与流式两处 SegmentHeader 都绑定 toggle
    expect(vlist.match(/@toggle="toggleSeg"/g)).toHaveLength(2);
    // scrollToItem 先展开目标折叠段，再定位原始下标
    const scrollBlock = vlist.slice(vlist.indexOf('function scrollToItem'), vlist.indexOf('function scrollToTop'));
    expect(scrollBlock).toContain('collapsedSegs.value.has(seg)');
    expect(scrollBlock).toContain('expandSeg(seg)');
    expect(scrollBlock).toContain('nextTick(() => scrollToItem(index))');
    expect(scrollBlock).toContain('row.__orig === index');
    // 年份跳转落地时把紧随其后的分段头一起纳入定位，避免标题被顶出视口
    expect(scrollBlock).toContain('prevSeg');
    expect(scrollBlock).toContain('rowIdx -= 1');
  });

  it('流式当前卷指示条可直接折叠当前年份，并在下一帧重算当前段', () => {
    const vlist = readFileSync(join(SPA_SRC, 'components/common/VirtualList.vue'), 'utf8');
    expect(vlist).toContain('class="vl-current-toggle"');
    expect(vlist).toContain('@click="toggleSeg(currentSeg.id)"');
    expect(vlist).toContain(':aria-expanded="!currentSeg.collapsed"');
    expect(vlist).toContain('function scheduleCurrentSeg(): void');
    expect(vlist).toContain('requestAnimationFrame(() => {');
    expect(vlist).toContain('getComputedStyle(v).visibility === \'hidden\'');
    expect(vlist).not.toContain('@scroll="updateCurrentSeg"');
  });

  it('1000+ 条档案也可切换网格/流式（统一由 VirtualList 按上限判定，不再在视图层写死 800）', () => {
    const vlist = readFileSync(join(SPA_SRC, 'components/common/VirtualList.vue'), 'utf8');
    expect(vlist).toContain('const GRID_MAX = 2000');
    expect(vlist).toContain('const canUseGrid = computed(');
    expect(vlist).toContain('canUseGrid.value && density.value === \'grid\'');
    const views = [
      'MessagesView.vue', 'BlogsView.vue', 'DiariesView.vue', 'PhotosView.vue',
      'VideosView.vue', 'BoardsView.vue', 'FavoritesView.vue', 'SharesView.vue',
      'VisitorsView.vue', 'FriendsView.vue',
    ];
    for (const file of views) {
      const src = readFileSync(join(SPA_SRC, 'views', file), 'utf8');
      expect(src, `${file} 仍写死 800 条网格上限`).not.toContain(':grid-available="results.length <= 800"');
    }
  });
});

describe('富数据档案适配（山猫档案）', () => {
  it('说说搜索使用 full 分词，支持中文连续词任意子串命中', () => {
    const src = readFileSync(join(SPA_SRC, 'composables/useFlexSearch.ts'), 'utf8');
    expect(src).toContain("tokenize: 'full'");
    expect(src).not.toContain("tokenize: 'forward'");
  });

  it('v2 日志 / 分享卡片使用归一 summary 与来源字段，不再依赖旧 desc/abstract', () => {
    const blog = readFileSync(join(SPA_SRC, 'components/blog/BlogCard.vue'), 'utf8');
    expect(blog).toContain('index.summary');
    expect(blog).not.toContain('index.desc');
    const share = readFileSync(join(SPA_SRC, 'components/share/ShareCard.vue'), 'utf8');
    expect(share).toContain('index.summary');
    expect(share).toContain('<p v-else-if="index.sourceTitle" class="entry-text"');
    expect(share).not.toContain('index.sourceTitle" class="entry-text entry-text-empty"');
    expect(share).not.toContain('index.desc');
  });

  it('相册筛选摘要按当前结果汇总照片数，不再固定用全量 totalPhotos', () => {
    const src = readFileSync(join(SPA_SRC, 'views/PhotosView.vue'), 'utf8');
    expect(src).toContain('const resultsPhotoCount = computed');
    expect(src).toContain('album.photoCount || 0');
    expect(src).toContain('${resultsPhotoCount.value} 张照片');
    expect(src).not.toContain('${photosStore.totalPhotos} 张照片 · ${sortLabel.value}');
  });

  it('侧栏相册子索引对未备份相册显示「未备」而非照片数', () => {
    const src = readFileSync(join(SPA_SRC, 'components/layout/SideBar.vue'), 'utf8');
    expect(src).toContain("album.noAccess ? '未备' : album.photoCount");
  });

  it('未备份相册详情分片缺失时仍显示未备份说明（v2 字段）', () => {
    const src = readFileSync(join(SPA_SRC, 'components/photo/AlbumDetailModal.vue'), 'utf8');
    expect(src).toContain('!album && !isNoAccess');
    expect(src).toContain('album?.description');
    expect(src).toContain('formatTime(album?.createdAt || index?.createdAt || 0)');
    expect(src).toContain("isNoAccess ? '未采集'");
  });

  it('v2 留言详情按主键 id 与 UTC+8 时间匹配', () => {
    const stores = readFileSync(join(SPA_SRC, 'stores/boards.ts'), 'utf8');
    expect(stores).toContain('const year = yearKey(idx.createdAt)');
    expect(stores).toContain('items.find(b => b.id === idx.id)');
    expect(stores).not.toContain('sameBoardTime');
    const modal = readFileSync(join(SPA_SRC, 'components/board/BoardDetailModal.vue'), 'utf8');
    expect(modal).toContain('formatTime(board.createdAt)');
    expect(modal).not.toContain('boardTimeText');
    expect(modal).not.toContain('pubtime');
  });

  it('缺失的模块索引按空数组处理，避免空模块页显示原始 404 错误', () => {
    const loader = readFileSync(join(SPA_SRC, 'api/data-loader.ts'), 'utf8');
    expect(loader).toContain('function loadOptionalDoc<T>');
    expect(loader).toContain("e?.code === 'SCRIPT_LOAD_ERROR'");
    // 10 个模块索引加载函数全部改用空索引回退（含年份 / 已删除 / 作者等可选文档）
    expect((loader.match(/loadOptionalDoc</g) || []).length).toBeGreaterThanOrEqual(11);
  });
});

describe('设计令牌有效性（P2）', () => {
  it('--line-1 是合法边框简写（不再嵌套 --rule 导致 border 计算为 none）', () => {
    const tokens = readFileSync(join(SPA_SRC, 'styles/tokens.scss'), 'utf8');
    expect(tokens).toMatch(/--line-1:\s*1px solid var\(--line\);/);
    expect(tokens).not.toMatch(/--line-1:\s*1px solid var\(--rule\);/);
  });

  it('组件 scoped CSS 的 :global 包裹完整选择器（避免 :global(.vl-grid) .x 被编译成 .vl-grid）', () => {
    const files = [
      'components/common/ArchiveEntry.vue',
      'components/common/SegmentHeader.vue',
      'components/photo/AlbumCard.vue',
    ];
    for (const file of files) {
      const src = readFileSync(join(SPA_SRC, file), 'utf8');
      expect(src, `${file} 仍有不完整的 :global(.vl-grid) .x 写法`).not.toMatch(/:global\(\.vl-grid\)\s/);
      expect(src).toContain(':global(.vl-grid ');
    }
  });
});
