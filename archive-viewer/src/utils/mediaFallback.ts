/**
 * 图片 / 视频加载失败时的全局「兜底」占位（对齐上游 viewer/src/data/mediaFallback.ts）
 *
 * 媒体文件缺失、路径错误、网络断开（404）时，浏览器默认显示破图图标 +
 * alt 文本，或把 pic_id / 原始 URL 直接暴露在页面上，观感很差。
 * 这里在 document 捕获阶段统一监听 error 事件，替换为「影像缺失」占位图并抑制重复触发。
 *
 * 排除项：
 *  - 头像：各组件自行处理本地 / 在线头像回退；
 *  - 表情：formatContent 生成的 .emoticon 自带离线本地图；
 *  - 已兜底过的元素：dataset 标记，避免占位图自身失败时循环。
 *
 * 占位图使用内联 SVG data URL，不新增 spa-dist 静态文件，file:// 离线可用。
 */
const PLACEHOLDER_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300">
<rect width="400" height="300" fill="#F6F1E7"/>
<rect x="12" y="12" width="376" height="276" rx="2" fill="none" stroke="#D8CFBC" stroke-width="2" stroke-dasharray="7 7"/>
<g fill="none" stroke="#8A8172" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
<rect x="136" y="82" width="128" height="92" rx="4" fill="#EFE7D5"/>
<circle cx="292" cy="66" r="14" fill="none" stroke="#B5432A" stroke-width="4"/>
<path d="M148 158 L178 122 L202 146 L226 114 L252 150" stroke="#8A8172"/>
<path d="M84 52 L316 248" stroke="#B5432A" stroke-width="4"/>
</g>
<text x="200" y="218" text-anchor="middle" fill="#6B6254" font-family="'Noto Serif SC','Songti SC','STSong',serif" font-size="21" letter-spacing="2">影像缺失</text>
<text x="200" y="243" text-anchor="middle" fill="#A99F8C" font-family="'JetBrains Mono',Consolas,monospace" font-size="9" letter-spacing="3">MEDIA NOT FOUND</text>
</svg>`

export const MEDIA_MISSING = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(PLACEHOLDER_SVG)}`

/** 元素是否排除在兜底之外（头像 / 表情 / 已兜底） */
function isExcluded(el: Element): boolean {
  if ((el as HTMLElement).dataset?.mediaFallback === '1') return true
  if (typeof el.closest !== 'function') return false
  return !!el.closest('[class*="avatar"], .emoticon')
}

/**
 * 统一 error 事件处理（由 document 捕获阶段调用）
 *
 * `<img>` / `<video>` 的 error 事件不冒泡，因此在捕获阶段监听；
 * 这样可覆盖所有动态加载的媒体节点。
 */
export function onMediaError(event: Event): void {
  const el = event.target
  if (!el) return
  const isImage = typeof HTMLImageElement !== 'undefined' && el instanceof HTMLImageElement
  const isVideo = typeof HTMLVideoElement !== 'undefined' && el instanceof HTMLVideoElement
  if (!isImage && !isVideo) return

  const node = el as HTMLImageElement | HTMLVideoElement
  if (isExcluded(node)) return

  const dataset = (node as HTMLElement).dataset
  if (dataset) dataset.mediaFallback = '1'

  if (isImage) {
    const img = node as HTMLImageElement
    // 阻止原始 onerror / 再次按 src 的回退地址
    img.onerror = null
    img.removeAttribute?.('srcset')
    if (img.alt) img.alt = '影像缺失'
    img.src = MEDIA_MISSING
  } else {
    const video = node as HTMLVideoElement
    video.onerror = null
    // 视频无可用源时用占位图做封面，避免黑洞 / 破片
    video.poster = MEDIA_MISSING
  }
}

let installed = false

/** 注册全局媒体兜底（幂等） */
export function installMediaFallback(): void {
  if (installed || typeof document === 'undefined') return
  installed = true
  document.addEventListener('error', onMediaError, true)
}
