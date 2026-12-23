import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import type { BoardIndex, Board, BoardAuthor } from '@/types'
import { loadBoardsIndex, loadBoardsByYear, loadBoardsAuthor } from '@/api/data-loader'
import { yearKey } from '@/utils/formatContent'

export const useBoardsStore = defineStore('boards', () => {
  const index = ref<BoardIndex[]>([])
  const author = ref<BoardAuthor | null>(null)
  const yearCache = ref<Map<string, Board[]>>(new Map())
  const loadedYears = ref<Set<string>>(new Set())
  const loadingYears = ref<Set<string>>(new Set())

  const loading = ref(false)
  const error = ref('')

  const total = computed(() => index.value.length)

  const yearGroups = computed(() => {
    const map = new Map<string, BoardIndex[]>()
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
      const [idx] = await Promise.all([
        loadBoardsIndex(),
        loadBoardsAuthor().then(a => { author.value = a }).catch(e => {
          console.warn('[boardsStore] 主人寄语加载失败', e)
        })
      ])
      index.value = idx
    } catch (e: any) {
      error.value = e?.message || '留言索引加载失败'
      console.warn('[boardsStore] 留言索引加载失败，档案可能未就绪', e)
    } finally {
      loading.value = false
    }
  }

  async function loadYear(year: string | number): Promise<Board[]> {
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
      const items = await loadBoardsByYear(y)
      yearCache.value.set(y, items)
      loadedYears.value.add(y)
      return items
    } catch (e: any) {
      console.warn(`[boardsStore] 加载年份 ${y} 失败`, e)
      return []
    } finally {
      loadingYears.value.delete(y)
    }
  }

  /** 按主键 id 精确匹配留言全量 */
  async function getBoardByIndex(idx: BoardIndex): Promise<Board | undefined> {
    const year = yearKey(idx.createdAt)
    const items = await loadYear(year)
    return items.find(b => b.id === idx.id)
  }

  return {
    index,
    author,
    yearCache,
    loadedYears,
    loadingYears,
    loading,
    error,
    total,
    yearGroups,
    init,
    loadYear,
    getBoardByIndex
  }
})
