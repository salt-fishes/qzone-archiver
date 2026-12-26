/**
 * SPA 内容与路径 / 时间格式化工具（档案 v2）
 *
 * 档案 v2 约定：
 *   - 所有本地路径为相对档案根的 POSIX 路径，查看器统一用 archiveUrl() 解析为
 *     `../../<path>`（生产 file://，SPA 位于 备份根/Common/spa/index.html）或 `/<path>`（开发）。
 *   - 所有时间为 Unix 秒整数，展示与年份归属统一按 UTC+8（Asia/Shanghai）。
 *
 * 内容格式化处理 QQ 空间正文中常见的特殊标记：
 *   1. @{uin:XXX,nick:YYY,who:Z,auto:N} → @YYY
 *   2. [em]eXXX[/em] → 本地表情图片 <img src="<档案根>/Common/images/eXXX.gif">
 */
import QZoneFields from '../../../src/shared/qzone-fields.cjs'

/** 开发模式（vite dev server）下 public/ 映射到根 /，生产模式 file:// 下需回退两级 */
const DEV = import.meta.env.DEV

/** 档案根相对路径 → SPA 可访问 URL 的前缀 */
const ROOT_BASE = DEV ? '/' : '../../'

/** 远程协议相对地址补全协议（file:// 下 `//host` 会解析到本机，必须补 https:） */
export function resolveRemoteUrl(url: string): string {
  const raw = String(url || '').trim()
  if (!raw) return ''
  if (raw.startsWith('//')) return `https:${raw}`
  return raw
}

export function isRemoteUrl(url: string): boolean {
  return /^(?:https?:)?\/\//i.test(url) || /^(?:data|blob):/i.test(url)
}

/**
 * 将档案根相对路径解析为 SPA 可访问 URL。
 * 远程 URL / data: 原样返回；本地路径去除前导 `./` 与 `/` 后补前缀。
 */
export function archiveUrl(rootRelativePath: string | null | undefined): string {
  if (!rootRelativePath) return ''
  const raw = String(rootRelativePath).trim()
  if (!raw) return ''
  if (isRemoteUrl(raw)) return resolveRemoteUrl(raw)
  if (raw.startsWith('../')) return raw
  const clean = raw.replace(/\\/g, '/').replace(/^\.?\//, '').replace(/^\/+/, '')
  if (!clean) return ''
  return `${ROOT_BASE}${clean}`
}

/** MediaRef → 可访问 URL（本地 path 优先，回退远程 url） */
export function mediaUrl(ref?: { path?: string; url?: string } | null): string {
  if (!ref) return ''
  if (ref.path) return archiveUrl(ref.path)
  if (ref.url) return resolveRemoteUrl(ref.url)
  return ''
}

/**
 * 重写正文 HTML 中指向本地档案的相对引用（img src / a href / poster）
 * 为 SPA 可访问 URL；远程 / data / 锚点 / 其他协议保持不变。
 */
export function rewriteHtmlUrls(html: string): string {
  if (!html) return ''
  return html.replace(
    /\b(src|href|poster)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gi,
    (whole, attr: string, dq?: string, sq?: string, uq?: string) => {
      const value = dq !== undefined ? dq : sq !== undefined ? sq : uq
      if (value === undefined) return whole
      const trimmed = value.trim()
      if (!trimmed) return whole
      if (trimmed.startsWith('//')) {
        const resolved = resolveRemoteUrl(trimmed)
        if (dq !== undefined) return `${attr}="${resolved}"`
        if (sq !== undefined) return `${attr}='${resolved}'`
        return `${attr}=${resolved}`
      }
      if (isRemoteUrl(trimmed) || trimmed.startsWith('#') || /^(?:javascript|mailto|tel):/i.test(trimmed)) {
        return whole
      }
      if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) return whole
      const resolved = archiveUrl(trimmed)
      if (dq !== undefined) return `${attr}="${resolved}"`
      if (sq !== undefined) return `${attr}='${resolved}'`
      return `${attr}=${resolved}`
    }
  )
}

/** 转义 HTML 特殊字符，避免内容破坏模板结构 */
function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * 根据 QQ 号生成 qlogo 头像在线地址
 * 统一委托共享 QZoneFields.qzoneAvatarUrl（与引擎 API.Common.getUserLogoUrl 同规则）
 */
export function buildQzoneAvatarUrl(uin: number | string): string {
  if (uin === undefined || uin === null || uin === '') return ''
  return QZoneFields.qzoneAvatarUrl(uin, { size: 100 })
}

/**
 * 处理 @ 提及标记：
 *   @{uin:XXX,nick:YYY,who:Z,auto:N} → @YYY
 *   也兼容无 @ 前导的 {uin:XXX,nick:YYY,who:Z,auto:N}
 */
function formatMentions(text: string, plain: boolean = false): string {
  const buildReplacement = (uin: string, nick: string) => {
    const safeNick = escapeHtml(nick || uin)
    if (plain) {
      return `<span class="mention-text">@${safeNick}</span>`
    }
    return `<a class="mention" href="https://user.qzone.qq.com/${uin}" target="_blank" rel="noopener">@${safeNick}</a>`
  }
  // 先处理带 @ 前缀的标准格式
  let result = text.replace(
    /@\{uin:([^,}]+),\s*nick:([^,}]*?)(?:,\s*who:[^,}]*)?(?:,\s*auto:[^,}]*)?\}/g,
    (_m, uin: string, nick: string) => buildReplacement(uin, nick)
  )
  // 处理无 @ 前导的简写形式（仅当仍含 uin/nick/who 三者时）
  if (result.includes('uin') && result.includes('nick') && result.includes('who')) {
    result = result.replace(
      /\{uin:([^,}]+),\s*nick:([^,}]*?)(?:,\s*who:[^,}]*)?(?:,\s*auto:[^,}]*)?\}/g,
      (_m, uin: string, nick: string) => buildReplacement(uin, nick)
    )
  }
  return result
}

/** 处理 [em]eXXX[/em] 表情代码 → 本地 <img> */
function formatEmoticons(text: string): string {
  return text.replace(
    /\[em\]e(\d+)\[\/em\]/gi,
    (_m, eid: string) => {
      const src = archiveUrl(`Common/images/e${eid}.gif`)
      return `<img class="emoticon" src="${src}" alt="[em]e${eid}[/em]" loading="lazy" />`
    }
  )
}

/** formatContent 选项 */
export interface FormatOptions {
  /**
   * @ 提及输出为纯文本而非跳转链接
   * 二级评论的 @ 通常只是回复指示，不需要跳转到用户主页
   */
  plainMentions?: boolean
}

/**
 * 完整格式化内容：先转义，再依次处理 @ 提及和 [em] 表情
 *
 * 注意：调用方应使用 v-html 渲染返回值（内容已转义，可安全注入）
 */
export function formatContent(content: string, options: FormatOptions = {}): string {
  if (!content) return ''
  // 1. 先转义 HTML，防止用户内容破坏模板
  let result = escapeHtml(content)
  // 2. 处理 @ 提及（注意：转义后双引号已变 &quot;，不影响正则匹配）
  result = formatMentions(result, options.plainMentions === true)
  // 3. 处理 [em] 表情代码
  result = formatEmoticons(result)
  return result
}

/**
 * 列表卡片用的纯文本预览：把 [em]eXXX[/em] 表情代码替换为「[表情]」占位，
 * @ 提及标记提取为 @昵称，去掉所有花括号包裹的元数据。
 */
export function stripFormatting(content: string): string {
  if (!content) return ''
  let result = content
  // [em]eXXX[/em] → [表情]
  result = result.replace(/\[em\]e\d+\[\/em\]/gi, '[表情]')
  // @{uin:XXX,nick:YYY,...} → @YYY
  result = result.replace(
    /@\{uin:[^,}]+,\s*nick:([^,}]*?)(?:,.*?)?\}/g,
    (_m, nick: string) => `@${nick || '匿名'}`
  )
  // 无 @ 前导的简写 {uin:XXX,nick:YYY,...} → @YYY
  result = result.replace(
    /\{uin:[^,}]+,\s*nick:([^,}]*?)(?:,.*?)?\}/g,
    (_m, nick: string) => `@${nick || '匿名'}`
  )
  return result.trim()
}

/* ==================== 时间（UTC+8） ==================== */

const pad2 = (n: number) => String(n).padStart(2, '0')

/** 将 Unix 秒转换为「UTC+8 墙上时间」的 Date（用 getUTC* 读取） */
export function utc8Date(ts: number): Date | null {
  if (typeof ts !== 'number' || !Number.isFinite(ts) || ts <= 0) return null
  return new Date((Math.floor(ts) + 8 * 3600) * 1000)
}

/** Unix 秒 → 'YYYY-MM-DD HH:mm:ss'（UTC+8）；0 / 非法返回空串 */
export function formatTime(ts: number): string {
  const d = utc8Date(ts)
  if (!d) return ''
  const y = String(d.getUTCFullYear()).padStart(4, '0')
  return (
    `${y}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())} ` +
    `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}`
  )
}

/** Unix 秒 → 'YYYY-MM-DD'（UTC+8）；0 / 非法返回空串 */
export function formatDate(ts: number): string {
  const s = formatTime(ts)
  return s ? s.slice(0, 10) : ''
}

/**
 * 年份分片键：UTC+8 年份；0 / 非法归 '0000'
 * 与生成端 src/shared/archive-v2.cjs yearKey 完全一致。
 */
export function yearKey(ts: number): string {
  const d = utc8Date(ts)
  if (!d) return '0000'
  return String(d.getUTCFullYear()).padStart(4, '0')
}

export interface Utc8Parts {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
  /** 0=周一 … 6=周日 */
  weekday: number
}

/** 将 Unix 秒拆解为 UTC+8 日历字段；0 / 非法返回 null */
export function utc8Parts(ts: number): Utc8Parts | null {
  const d = utc8Date(ts)
  if (!d) return null
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
    second: d.getUTCSeconds(),
    weekday: (d.getUTCDay() + 6) % 7
  }
}
