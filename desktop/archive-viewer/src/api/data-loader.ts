/**
 * 档案 v2 数据加载器
 *
 * 协议（docs/archive-v2.md）：
 *   - 清单：Common/archive.js → window.QZ_ARCHIVE = { schema, schemaVersion, generatedAt, profile, stats }
 *   - 数据文档：<Module>/data/*.js →
 *       (window.QZ_ARCHIVE_DATA = window.QZ_ARCHIVE_DATA || {})["<docKey>"] = <JSON>
 *
 * 通过动态 <script> 注入读取，避开 file:// 下 fetch 的 CORS 限制。
 * 所有路径均为档案根相对 POSIX 路径，由 archiveUrl() 解析为 SPA 可访问 URL。
 */
import { archiveUrl } from '@/utils/formatContent'
import type {
  Album,
  AlbumIndex,
  ArchiveManifest,
  Article,
  ArticleIndex,
  Board,
  BoardAuthor,
  BoardIndex,
  Favorite,
  FavoriteIndex,
  Friend,
  Message,
  MessageIndex,
  Share,
  ShareIndex,
  Video,
  VideoIndex,
  Visitor,
  VisitorIndex
} from '@/types'

const DIR_FOR_MODULE: Record<string, string> = {
  messages: 'Messages',
  blogs: 'Blogs',
  diaries: 'Diaries',
  photos: 'Albums',
  videos: 'Videos',
  boards: 'Boards',
  favorites: 'Favorites',
  shares: 'Shares',
  visitors: 'Visitors',
  friends: 'Friends'
}

/** encodeURIComponent + 额外编码 !'()*（与 archive-v2 encodeAlbumId 一致） */
function encodeAlbumId(albumId: string): string {
  return encodeURIComponent(albumId).replace(
    /[!'()*]/g,
    c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  )
}

/** docKey → 档案根相对文件路径 */
export function docPath(docKey: string): string {
  if (docKey === 'boards.author') return 'Boards/data/author.js'
  if (docKey === 'messages.deleted') return 'Messages/data/deleted.js'
  if (docKey.startsWith('photos.album.')) {
    const albumId = docKey.slice('photos.album.'.length)
    return `Albums/data/album-${encodeAlbumId(albumId)}.js`
  }
  const yearMatch = /^([a-z]+)\.year\.([^.]+)$/.exec(docKey)
  if (yearMatch) {
    const dir = DIR_FOR_MODULE[yearMatch[1]]
    if (!dir) throw new Error(`未知模块文档: ${docKey}`)
    return `${dir}/data/year-${yearMatch[2]}.js`
  }
  const indexMatch = /^([a-z]+)\.index$/.exec(docKey)
  if (indexMatch) {
    const dir = DIR_FOR_MODULE[indexMatch[1]]
    if (!dir) throw new Error(`未知模块文档: ${docKey}`)
    return `${dir}/data/index.js`
  }
  throw new Error(`未知文档键: ${docKey}`)
}

function readDataStore(): Record<string, unknown> | undefined {
  return (window as any).QZ_ARCHIVE_DATA
}

function hasDoc(docKey: string): boolean {
  const store = readDataStore()
  return !!store && Object.prototype.hasOwnProperty.call(store, docKey)
}

function readDoc<T>(docKey: string): T {
  return readDataStore()![docKey] as T
}

const pendingDocs = new Map<string, Promise<unknown>>()

/** 注入脚本加载单个 v2 数据文档 */
function loadDoc<T>(docKey: string): Promise<T> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('当前环境无 window，无法加载档案脚本'))
  }
  if (hasDoc(docKey)) return Promise.resolve(readDoc<T>(docKey))
  const pending = pendingDocs.get(docKey)
  if (pending) return pending as Promise<T>

  const src = archiveUrl(docPath(docKey))
  const promise = new Promise<T>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = src
    script.async = true
    script.onload = () => {
      pendingDocs.delete(docKey)
      if (!hasDoc(docKey)) {
        const err = new Error(`数据文档加载成功但未写入 window.QZ_ARCHIVE_DATA["${docKey}"]: ${src}`) as Error & { code?: string }
        err.code = 'DATA_MISSING'
        reject(err)
        return
      }
      resolve(readDoc<T>(docKey))
    }
    script.onerror = () => {
      pendingDocs.delete(docKey)
      const err = new Error(`数据文档加载失败: ${src}`) as Error & { code?: string }
      err.code = 'SCRIPT_LOAD_ERROR'
      reject(err)
    }
    document.head.appendChild(script)
  })
  pendingDocs.set(docKey, promise)
  return promise
}

/**
 * 可选文档加载：脚本不存在（SCRIPT_LOAD_ERROR）时返回 fallback。
 * 脚本存在但未写入对应 docKey 等异常仍抛出。
 */
function loadOptionalDoc<T>(docKey: string, fallback: T): Promise<T> {
  return loadDoc<T>(docKey).catch((e: any) => {
    if (e?.code === 'SCRIPT_LOAD_ERROR') {
      console.info(`[data-loader] 文档未导出，按空数据处理: ${docKey}`)
      return fallback
    }
    throw e
  })
}

// ========== 清单 ==========

let manifestPromise: Promise<ArchiveManifest> | null = null

/** 加载档案清单（Common/archive.js → window.QZ_ARCHIVE） */
export function loadManifest(): Promise<ArchiveManifest> {
  if (manifestPromise) return manifestPromise
  manifestPromise = new Promise<ArchiveManifest>((resolve, reject) => {
    const existing = (window as any).QZ_ARCHIVE
    if (existing && existing.schemaVersion === 2) {
      resolve(existing as ArchiveManifest)
      return
    }
    const src = archiveUrl('Common/archive.js')
    const script = document.createElement('script')
    script.src = src
    script.async = true
    script.onload = () => {
      const manifest = (window as any).QZ_ARCHIVE
      if (!manifest || manifest.schema !== 'qzone-archive' || manifest.schemaVersion !== 2) {
        reject(new Error('档案格式不兼容：需要 v2 档案（Common/archive.js 缺少 schemaVersion=2）。请先运行迁移器升级旧档案。'))
        return
      }
      resolve(manifest as ArchiveManifest)
    }
    script.onerror = () => {
      const err = new Error('档案清单加载失败：未找到 Common/archive.js，请确认这是完整的 v2 档案。') as Error & { code?: string }
      err.code = 'SCRIPT_LOAD_ERROR'
      reject(err)
    }
    document.head.appendChild(script)
  })
  return manifestPromise.catch((e) => {
    manifestPromise = null
    throw e
  })
}

// ========== Messages ==========

export async function loadMessagesIndex(): Promise<MessageIndex[]> {
  return loadOptionalDoc<MessageIndex[]>('messages.index', [])
}

export async function loadMessagesByYear(year: number | string): Promise<Message[]> {
  return loadOptionalDoc<Message[]>(`messages.year.${year}`, [])
}

export async function loadMessagesDeleted(): Promise<Message[]> {
  return loadOptionalDoc<Message[]>('messages.deleted', [])
}

// ========== Blogs ==========

export async function loadBlogsIndex(): Promise<ArticleIndex[]> {
  return loadOptionalDoc<ArticleIndex[]>('blogs.index', [])
}

export async function loadBlogsByYear(year: number | string): Promise<Article[]> {
  return loadOptionalDoc<Article[]>(`blogs.year.${year}`, [])
}

// ========== Diaries ==========

export async function loadDiariesIndex(): Promise<ArticleIndex[]> {
  return loadOptionalDoc<ArticleIndex[]>('diaries.index', [])
}

export async function loadDiariesByYear(year: number | string): Promise<Article[]> {
  return loadOptionalDoc<Article[]>(`diaries.year.${year}`, [])
}

// ========== Photos（Albums 目录） ==========

export async function loadPhotosIndex(): Promise<AlbumIndex[]> {
  return loadOptionalDoc<AlbumIndex[]>('photos.index', [])
}

/** 按相册 id 加载单册全量文档；缺失时抛出，由 store 转换 undefined */
export async function loadAlbumById(albumId: string): Promise<Album> {
  return loadDoc<Album>(`photos.album.${albumId}`)
}

// ========== Videos ==========

export async function loadVideosIndex(): Promise<VideoIndex[]> {
  return loadOptionalDoc<VideoIndex[]>('videos.index', [])
}

export async function loadVideosByYear(year: number | string): Promise<Video[]> {
  return loadOptionalDoc<Video[]>(`videos.year.${year}`, [])
}

// ========== Boards ==========

export async function loadBoardsIndex(): Promise<BoardIndex[]> {
  return loadOptionalDoc<BoardIndex[]>('boards.index', [])
}

export async function loadBoardsAuthor(): Promise<BoardAuthor> {
  return loadOptionalDoc<BoardAuthor>('boards.author', { message: '', sign: '' })
}

export async function loadBoardsByYear(year: number | string): Promise<Board[]> {
  return loadOptionalDoc<Board[]>(`boards.year.${year}`, [])
}

// ========== Favorites ==========

export async function loadFavoritesIndex(): Promise<FavoriteIndex[]> {
  return loadOptionalDoc<FavoriteIndex[]>('favorites.index', [])
}

export async function loadFavoritesByYear(year: number | string): Promise<Favorite[]> {
  return loadOptionalDoc<Favorite[]>(`favorites.year.${year}`, [])
}

// ========== Shares ==========

export async function loadSharesIndex(): Promise<ShareIndex[]> {
  return loadOptionalDoc<ShareIndex[]>('shares.index', [])
}

export async function loadSharesByYear(year: number | string): Promise<Share[]> {
  return loadOptionalDoc<Share[]>(`shares.year.${year}`, [])
}

// ========== Visitors ==========

export async function loadVisitorsIndex(): Promise<VisitorIndex[]> {
  return loadOptionalDoc<VisitorIndex[]>('visitors.index', [])
}

export async function loadVisitorsByYear(year: number | string): Promise<Visitor[]> {
  return loadOptionalDoc<Visitor[]>(`visitors.year.${year}`, [])
}

// ========== Friends ==========

/** 好友索引即全量 Friend[]（无单独分组文件） */
export async function loadFriendsIndex(): Promise<Friend[]> {
  return loadOptionalDoc<Friend[]>('friends.index', [])
}
