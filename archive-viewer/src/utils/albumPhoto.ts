/**
 * 相册照片 / 视频的路径解析辅助（相册列表与详情共用）
 *
 * v2 中相册条目统一定义：
 *   - 图片：source 为原图，cover 可为空
 *   - 视频：isVideo=true，source 为视频源，cover 为封面图
 * 列表缩略图优先取视频封面 / 图片原图，经 mediaUrl 统一解析为 SPA URL。
 */
import { mediaUrl } from '@/utils/formatContent'
import type { Photo } from '@/types'

/** 是否为视频条目 */
export function isAlbumVideo(photo: Photo): boolean {
  return photo.isVideo === true
}

/** 列表缩略图 / 视频封面可访问 URL；缺失时返回空串 */
export function albumPhotoThumb(photo: Photo): string {
  if (isAlbumVideo(photo)) {
    return mediaUrl(photo.cover)
  }
  return mediaUrl(photo.source) || mediaUrl(photo.cover)
}

/** 视频源地址（本地文件或远程地址）；非视频或缺失返回空串 */
export function albumVideoSrc(photo: Photo): string {
  if (!isAlbumVideo(photo)) return ''
  return mediaUrl(photo.source)
}
