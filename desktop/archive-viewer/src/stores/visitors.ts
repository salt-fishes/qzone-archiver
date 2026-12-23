import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import type { VisitorIndex, Visitor } from '@/types'
import { loadVisitorsIndex, loadVisitorsByYear } from '@/api/data-loader'
import { yearKey } from '@/utils/formatContent'

export const useVisitorsStore = defineStore('visitors', () => {
  const index = ref<VisitorIndex[]>([])
  const yearCache = ref<Map<string, Visitor[]>>(new Map())
  const loadedYears = ref<Set<string>>(new Set())
  const loadingYears = ref<Set<string>>(new Set())

  const loading = ref(false)
  const error = ref('')

  const total = computed(() => index.value.length)

  const yearGroups = computed(() => {
    const map = new Map<string, VisitorIndex[]>()
    for (const item of index.value) {
      const year = yearKey(item.visitedAt)
      if (!year) continue
      if (!map.has(year)) map.set(year, [])
      map.get(year)!.push(item)
    }
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]))
  })

  async function init() {
    if (index.value.length > 0 || loading.value) return
    loading.value = true
    error.value = ''
    try {
      index.value = await loadVisitorsIndex()
    } catch (e: any) {
      error.value = e?.message || '访客索引加载失败'
      console.warn('[visitorsStore] 访客索引加载失败，档案可能未就绪', e)
    } finally {
      loading.value = false
    }
  }

  async function loadYear(year: string | number): Promise<Visitor[]> {
    const y = String(year)
    if (yearCache.value.has(y)) return yearCache.value.get(y)!
    if (loadingYears.value.has(y)) {
      while (loadingYears.value.has(y)) {
        await new Promise(r => setTimeout(r, 50))
      }
      return yearCache.value.get(y) || []
    }
    loadingYears.value.add(y)
    try {
      const items = await loadVisitorsByYear(y)
      yearCache.value.set(y, items)
      loadedYears.value.add(y)
      return items
    } catch (e: any) {
      console.warn(`[visitorsStore] 加载年份 ${y} 失败`, e)
      return []
    } finally {
      loadingYears.value.delete(y)
    }
  }

  /** 按主键 id 精确匹配访客全量 */
  async function getVisitorByIndex(idx: VisitorIndex): Promise<Visitor | undefined> {
    const year = yearKey(idx.visitedAt)
    const items = await loadYear(year)
    return items.find(v => v.id === idx.id)
  }

  return {
    index,
    yearCache,
    loadedYears,
    loadingYears,
    loading,
    error,
    total,
    yearGroups,
    init,
    loadYear,
    getVisitorByIndex
  }
})
