import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import type { AlbumIndex, Album } from '@/types'
import { loadPhotosIndex, loadAlbumById } from '@/api/data-loader'

export const usePhotosStore = defineStore('photos', () => {
  /** 相册轻量索引（不含 photos） */
  const index = ref<AlbumIndex[]>([])
  /** 按相册 ID 缓存的全量数据（含 photos） */
  const albumCache = ref<Map<string, Album>>(new Map())
  /** 已加载完成的相册集合 */
  const loadedAlbums = ref<Set<string>>(new Set())
  /** 当前加载中的相册集合 */
  const loadingAlbums = ref<Set<string>>(new Set())

  const loading = ref(false)
  const error = ref('')

  const total = computed(() => index.value.length)

  /** 全部备份照片数（各相册 photoCount 之和） */
  const totalPhotos = computed(() =>
    index.value.reduce((sum, a) => sum + (a.photoCount || 0), 0)
  )

  /** 状态分类计数：有照片 / 空相册 / 未备份 */
  const withPhotosCount = computed(() => index.value.filter((a) => !a.noAccess && (a.photoCount || 0) > 0).length)
  const emptyCount = computed(() => index.value.filter((a) => !a.noAccess && (a.photoCount || 0) === 0).length)
  const noAccessCount = computed(() => index.value.filter((a) => a.noAccess).length)

  async function init() {
    if (index.value.length > 0 || loading.value) return
    loading.value = true
    error.value = ''
    try {
      const raw = await loadPhotosIndex()
      const seen = new Set<string>()
      index.value = (raw || []).filter((a) => {
        const id = a?.id
        if (!id || seen.has(id)) return false
        seen.add(id)
        return true
      })
    } catch (e: any) {
      error.value = e?.message || '相册索引加载失败'
      console.warn('[photosStore] 相册索引加载失败，档案可能未就绪', e)
    } finally {
      loading.value = false
    }
  }

  /** 按需加载某册全量数据（含 photos） */
  async function loadAlbum(albumId: string): Promise<Album | undefined> {
    if (!albumId) return undefined
    if (albumCache.value.has(albumId)) return albumCache.value.get(albumId)
    if (loadingAlbums.value.has(albumId)) {
      while (loadingAlbums.value.has(albumId)) {
        await new Promise(r => setTimeout(r, 50))
      }
      return albumCache.value.get(albumId)
    }
    loadingAlbums.value.add(albumId)
    try {
      const album = await loadAlbumById(albumId)
      albumCache.value.set(albumId, album)
      loadedAlbums.value.add(albumId)
      return album
    } catch (e: any) {
      console.warn(`[photosStore] 加载相册 ${albumId} 失败`, e)
      return undefined
    } finally {
      loadingAlbums.value.delete(albumId)
    }
  }

  async function getAlbumById(albumId: string): Promise<Album | undefined> {
    return loadAlbum(albumId)
  }

  return {
    index,
    albumCache,
    loadedAlbums,
    loadingAlbums,
    loading,
    error,
    total,
    totalPhotos,
    withPhotosCount,
    emptyCount,
    noAccessCount,
    init,
    loadAlbum,
    getAlbumById
  }
})
