import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import type { ArchiveManifest, Stats } from '@/types'
import { loadManifest } from '@/api/data-loader'
import { buildQzoneAvatarUrl, mediaUrl, resolveRemoteUrl } from '@/utils/formatContent'

const EMPTY_STATS: Stats = {
  messages: 0,
  blogs: 0,
  diaries: 0,
  photos: 0,
  videos: 0,
  boards: 0,
  favorites: 0,
  shares: 0,
  friends: 0,
  visitors: 0
}

export const useUserStore = defineStore('user', () => {
  const manifest = ref<ArchiveManifest | null>(null)
  const loading = ref(false)
  const error = ref('')

  const info = computed(() => manifest.value?.profile ?? null)
  const isReady = computed(() => manifest.value !== null)
  const uin = computed(() => manifest.value?.profile.uin || '')
  const nickname = computed(() => manifest.value?.profile.nickname || '')
  const avatar = computed(() => {
    const profile = manifest.value?.profile
    if (!profile) return ''
    return mediaUrl(profile.avatar) || buildQzoneAvatarUrl(profile.uin)
  })
  const avatarFallback = computed(() => {
    const profile = manifest.value?.profile
    if (!profile) return ''
    const remote = profile.avatar?.url ? resolveRemoteUrl(profile.avatar.url) : ''
    return remote || buildQzoneAvatarUrl(profile.uin)
  })
  const isOwner = computed(() => manifest.value?.profile.isOwner === true)

  /** 模块统计（来自清单 stats） */
  const stats = computed<Stats>(() => manifest.value?.stats || EMPTY_STATS)

  const totalRecords = computed(() => {
    const s = stats.value
    return s.messages + s.blogs + s.diaries + s.photos + s.videos + s.boards +
      s.favorites + s.shares + s.friends
  })

  async function init() {
    if (manifest.value) return
    loading.value = true
    error.value = ''
    try {
      manifest.value = await loadManifest()
    } catch (e: any) {
      error.value = e?.message || '档案清单加载失败'
      console.warn('[userStore] 档案清单加载失败，档案可能未就绪', e)
    } finally {
      loading.value = false
    }
  }

  return {
    manifest,
    info,
    loading,
    error,
    isReady,
    uin,
    nickname,
    avatar,
    avatarFallback,
    isOwner,
    stats,
    totalRecords,
    init
  }
})
