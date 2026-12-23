import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import type { Friend } from '@/types'
import { loadFriendsIndex } from '@/api/data-loader'

export const useFriendsStore = defineStore('friends', () => {
  /** 好友索引即全量数组（v2 不再有分组文件） */
  const index = ref<Friend[]>([])

  const loading = ref(false)
  const error = ref('')

  const total = computed(() => index.value.length)

  /** 按分组聚合（侧边栏子索引 / 分组快速跳转） */
  const groupLists = computed(() => {
    const map = new Map<string, Friend[]>()
    for (const item of index.value) {
      const g = item.groupName || '(未分组)'
      if (!map.has(g)) map.set(g, [])
      map.get(g)!.push(item)
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0], 'zh-Hans-CN'))
  })

  async function init() {
    if (index.value.length > 0 || loading.value) return
    loading.value = true
    error.value = ''
    try {
      index.value = await loadFriendsIndex()
    } catch (e: any) {
      error.value = e?.message || '好友索引加载失败'
      console.warn('[friendsStore] 好友索引加载失败，档案可能未就绪', e)
    } finally {
      loading.value = false
    }
  }

  /** 按 uin 在全量好友列表中查找（v2 索引即全量） */
  async function getFriendByUin(uin: number | string): Promise<Friend | undefined> {
    return index.value.find(f => String(f.uin) === String(uin))
  }

  return {
    index,
    loading,
    error,
    total,
    groupLists,
    init,
    getFriendByUin
  }
})
