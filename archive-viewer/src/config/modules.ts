/**
 * 档案馆卷目配置（单一事实源）
 *
 * 卷目顺序、编号、字形、首页入口文案与统计字段都从这里派生：
 *  - 侧边栏卷目与子索引（SideBar.vue）
 *  - 各模块页章节号（sectionLabel）
 *  - 首页卷目入口（HomeView.vue）
 * 新增模块或调整顺序时只改这一处，避免编号重复 / 入口遗漏。
 */

export type ArchiveModuleStatKey =
  | 'messages'
  | 'blogs'
  | 'diaries'
  | 'photos'
  | 'videos'
  | 'boards'
  | 'favorites'
  | 'shares'
  | 'friends'
  | 'visitors'

export type ArchiveModuleGroupKey = 'words' | 'media' | 'traces'

export interface ArchiveModuleGroupDef {
  key: ArchiveModuleGroupKey
  label: string
  kicker: string
}

export const ARCHIVE_MODULE_GROUPS: readonly ArchiveModuleGroupDef[] = [
  { key: 'words', label: '文字记录', kicker: 'Words' },
  { key: 'media', label: '影像档案', kicker: 'Images & Motion' },
  { key: 'traces', label: '收藏与足迹', kicker: 'Marks & Company' },
]

export interface ArchiveModuleDef {
  /** 路由路径 */
  path: string
  /** 卷名 */
  label: string
  /** 卷目字形（单字） */
  glyph: string
  /** 章节编号（两位） */
  section: string
  /** userStore.stats 字段 */
  statKey: ArchiveModuleStatKey
  /** 首页入口说明 */
  desc: string
  /** 首页卷目分组 */
  group: ArchiveModuleGroupKey
}

export const ARCHIVE_MODULES: readonly ArchiveModuleDef[] = [
  { path: '/messages', label: '说说', glyph: '说', section: '01', statKey: 'messages', desc: '时间线动态', group: 'words' },
  { path: '/blogs', label: '日志', glyph: '志', section: '02', statKey: 'blogs', desc: '长篇文章', group: 'words' },
  { path: '/diaries', label: '日记', glyph: '记', section: '03', statKey: 'diaries', desc: '私密记录', group: 'words' },
  { path: '/photos', label: '相册', glyph: '相', section: '04', statKey: 'photos', desc: '影像档案', group: 'media' },
  { path: '/videos', label: '视频', glyph: '视', section: '05', statKey: 'videos', desc: '动态影像', group: 'media' },
  { path: '/boards', label: '留言', glyph: '言', section: '06', statKey: 'boards', desc: '访客留言', group: 'words' },
  { path: '/favorites', label: '收藏', glyph: '藏', section: '07', statKey: 'favorites', desc: '收藏内容', group: 'traces' },
  { path: '/shares', label: '分享', glyph: '享', section: '08', statKey: 'shares', desc: '转发分享', group: 'traces' },
  { path: '/friends', label: '好友', glyph: '友', section: '09', statKey: 'friends', desc: '好友档案', group: 'traces' },
  { path: '/visitors', label: '访客', glyph: '访', section: '10', statKey: 'visitors', desc: '访问足迹', group: 'traces' },
]

export const MODULE_BY_PATH: Readonly<Record<string, ArchiveModuleDef>> = Object.fromEntries(
  ARCHIVE_MODULES.map(m => [m.path, m])
)

export function moduleOf(path: string): ArchiveModuleDef | undefined {
  return MODULE_BY_PATH[path]
}

/** 章节号：`/favorites` → `§ 07`；未知路径回退为 `§` */
export function sectionLabel(path: string): string {
  const mod = moduleOf(path)
  return mod ? `§ ${mod.section}` : '§'
}

/** 取模块统计数（容忍 stats 尚未就绪/缺字段） */
export function moduleCount(stats: { [K in ArchiveModuleStatKey]?: number }, path: string): number {
  const mod = moduleOf(path)
  return mod ? stats[mod.statKey] || 0 : 0
}

/**
 * 卷目子索引（年代 / 相册 / 分组）的选中判定：
 * RouterLink 的 router-link-active 忽略 query，会让同路径的所有子项同时点亮；
 * 这里显式比较路径与 to 上的全部 query 参数。
 */
export function isSubEntryActive(
  currentPath: string,
  currentQuery: Record<string, unknown>,
  to: string
): boolean {
  const [path, search = ''] = to.split('?')
  if (currentPath !== path) return false
  const params = new URLSearchParams(search)
  for (const [key, value] of params.entries()) {
    const cur = currentQuery[key]
    const curValue = Array.isArray(cur) ? String(cur[0] ?? '') : String(cur ?? '')
    if (curValue !== value) return false
  }
  return true
}
