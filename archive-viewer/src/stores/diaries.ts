import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import type { ArticleIndex, Article } from '@/types'
import { loadDiariesIndex, loadDiariesByYear } from '@/api/data-loader'
import { yearKey } from '@/utils/formatContent'

export const useDiariesStore = defineStore('diaries', () => {
  const index = ref<ArticleIndex[]>([])
  const yearCache = ref<Map<string, Article[]>>(new Map())
  const loadedYears = ref<Set<string>>(new Set())
  const loadingYears = ref<Set<string>>(new Set())

  const loading = ref(false)
  const error = ref('')

  const total = computed(() => index.value.length)

  const yearGroups = computed(() => {
    const map = new Map<string, ArticleIndex[]>()
    for (const item of index.value) {
      const year = yearKey(item.createdAt)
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
      index.value = await loadDiariesIndex()
    } catch (e: any) {
      error.value = e?.message || '日记索引加载失败'
      console.warn('[diariesStore] 日记索引加载失败，档案可能未就绪', e)
    } finally {
      loading.value = false
    }
  }

  async function loadYear(year: string | number): Promise<Article[]> {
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
      const items = await loadDiariesByYear(y)
      yearCache.value.set(y, items)
      loadedYears.value.add(y)
      return items
    } catch (e: any) {
      console.warn(`[diariesStore] 加载年份 ${y} 失败`, e)
      return []
    } finally {
      loadingYears.value.delete(y)
    }
  }

  /** 按主键 id 在对应年份分片中查找日记全量 */
  async function getDiaryByIndex(idx: ArticleIndex): Promise<Article | undefined> {
    const year = yearKey(idx.createdAt)
    const items = await loadYear(year)
    return items.find(d => d.id === idx.id)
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
    getDiaryByIndex
  }
})
