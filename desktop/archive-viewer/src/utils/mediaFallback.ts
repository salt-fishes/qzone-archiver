/**
 * 图片 / 视频加载失败时的全局「最终兜底」占位（借鉴上游 viewer/src/data/mediaFallback.ts）
 *
 * 媒体文件可能因为下载失败、路径缺失或手删而 404；浏览器默认的破图图标 +
 * alt 文本会把 pic_id / 原始 URL 直接暴露在页面上，观感很差。
 * 这里用 document 捕获阶段的 error 事件统一替换为「影像缺失」占位图。
 *
 * 排除项：
 *  - 头像：各头像组件有自己的「回退在线地址 / 首字占位」逻辑，不应被覆盖；
 *  - 表情：formatContent 生成的 .emoticon 自带在线表情语义，不标成媒体缺失；
 *  - 已兜底过的元素：打 dataset 标记，避免占位图自身失败时循环触发。
 *
 * 占位图使用内联 SVG data URL，不新增 spa-dist 产物文件，file:// 离线可用。
 */

import { legacyMediaCandidates } from './formatContent'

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

/** 元素是否属于不参与媒体兜底的类别（头像 / 表情 / 已兜底） */
function isExcluded(el: Element): boolean {
  if ((el as HTMLElement).dataset?.mediaFallback === '1') return true
  if (typeof el.closest !== 'function') return false
  return !!el.closest('[class*="avatar"], .emoticon')
}

/**
 * 旧档案本地媒体路径回退：当前地址失败时尝试 candidate 列表里的下一个地址。
 * 命中候选时阻止 error 继续传递（避免组件 @error 提前渲染占位 / 失败态）。
 */
function tryLegacyMediaRetry(
  node: HTMLImageElement | HTMLVideoElement,
  isImage: boolean,
  event: Event
): boolean {
  const dataset = (node as HTMLElement).dataset
  const failing = (node as HTMLImageElement).src || (node as HTMLVideoElement).currentSrc || ''
  if (!dataset || !failing) return false
  // 元素被虚拟滚动复用到新地址：清理上一轮回退状态
  if (dataset.legacyBase) {
    const known =
      failing === dataset.legacyBase || legacyMediaCandidates(dataset.legacyBase).includes(failing)
    if (!known) {
      delete dataset.legacyBase
      delete dataset.legacyTried
    }
  }
  if (!dataset.legacyBase) dataset.legacyBase = failing
  const candidates = legacyMediaCandidates(dataset.legacyBase)
  if (!candidates.length) return false
  const tried = new Set((dataset.legacyTried || '').split('|').filter(Boolean))
  tried.add(dataset.legacyBase)
  tried.add(failing)
  const next = candidates.find(c => !tried.has(c))
  if (!next) return false
  tried.add(next)
  dataset.legacyTried = Array.from(tried).join('|')
  node.src = next
  if (!isImage) {
    const video = node as HTMLVideoElement
    if (typeof video.load === 'function') video.load()
  }
  // 捕获阶段拦截：不触发组件自身的 @error 占位逻辑
  event.stopPropagation?.()
  event.stopImmediatePropagation?.()
  return true
}

/**
 * 处理一次资源加载失败事件（在 document 捕获阶段调用）
 *
 * `<img>` / `<video>` 的 error 事件不冒泡，但可在捕获阶段于祖先拦截，
 * 因此可覆盖弹窗内动态挂载的媒体节点。
 */
export function onMediaError(event: Event): void {
  const el = event.target
  if (!el) return
  const isImage = typeof HTMLImageElement !== 'undefined' && el instanceof HTMLImageElement
  const isVideo = typeof HTMLVideoElement !== 'undefined' && el instanceof HTMLVideoElement
  if (!isImage && !isVideo) return

  const node = el as HTMLImageElement | HTMLVideoElement
  if (isExcluded(node)) return

  // 旧档案路径先尝试裸文件 / 嵌套 MIME 目录，全部失败后才进入影像缺失占位
  if (tryLegacyMediaRetry(node, isImage, event)) return

  const dataset = (node as HTMLElement).dataset
  if (dataset) dataset.mediaFallback = '1'

  if (isImage) {
    const img = node as HTMLImageElement
    // 防止原始 onerror 属性再次把 src 改回坏地址
    img.onerror = null
    img.removeAttribute?.('srcset')
    if (img.alt) img.alt = '影像缺失'
    img.src = MEDIA_MISSING
  } else {
    const video = node as HTMLVideoElement
    video.onerror = null
    // 视频无可用源时用占位图做封面，避免黑屏 / 破片图标
    video.poster = MEDIA_MISSING
  }
}

let installed = false

/** 注册全局媒体兜底监听（幂等） */
export function installMediaFallback(): void {
  if (installed || typeof document === 'undefined') return
  installed = true
  document.addEventListener('error', onMediaError, true)
}
