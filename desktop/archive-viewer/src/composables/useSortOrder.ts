// 列表排序方式：时间倒序（最新在前）/ 时间正序（最早在前）
// 与阅读密度一样全局记忆，默认时间倒序（既有档案索引顺序）。
import { computed, readonly, ref } from 'vue'

export type SortOrder = 'desc' | 'asc'

const KEY = 'archive-sort-order'

function initial(): SortOrder {
  try {
    return localStorage.getItem(KEY) === 'asc' ? 'asc' : 'desc'
  } catch {
    return 'desc'
  }
}

const sortOrder = ref<SortOrder>(initial())

export function useSortOrder() {
  /** 接受字符串便于 SortToggle 直接绑定，仅 'asc' 生效，其余回退 'desc' */
  function set(next: string): void {
    const value: SortOrder = next === 'asc' ? 'asc' : 'desc'
    sortOrder.value = value
    try { localStorage.setItem(KEY, value) } catch { /* file:// 某些环境禁写，忽略 */ }
  }

  const sortLabel = computed(() => (sortOrder.value === 'asc' ? '按时间正序' : '按时间倒序'))

  return { sortOrder: readonly(sortOrder), set, sortLabel }
}

/** 按时间排序（支持已格式化的时间字符串或 Unix 秒数值）；空时间在正序时排最前、倒序时排最后 */
export function sortByTime<T>(
  items: T[],
  getTime: (item: T) => string | number | undefined,
  order: SortOrder
): T[] {
  const dir = order === 'asc' ? 1 : -1
  const isEmpty = (v: string | number | undefined): boolean =>
    v === undefined || v === null || v === '' || v === 0
  return [...items].sort((a, b) => {
    const ta = getTime(a)
    const tb = getTime(b)
    if (isEmpty(ta) && isEmpty(tb)) return 0
    if (isEmpty(ta)) return order === 'asc' ? -1 : 1
    if (isEmpty(tb)) return order === 'asc' ? 1 : -1
    if (typeof ta === 'number' && typeof tb === 'number') return (ta - tb) * dir
    return String(ta).localeCompare(String(tb)) * dir
  })
}
