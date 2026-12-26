/**
 * 查看器人物 / 头像字段统一入口（v2）
 *
 * 档案 v2 的人物已是归一后的 Person / Friend / Comment 结构，
 * 展示名、备注、UIN 清洗与头像规则仍统一委托共享 QZoneFields，
 * 禁止各组件自写别名链或硬编码 qlogo 规则。
 */
import QZoneFields from '../../../src/shared/qzone-fields.cjs'
import { archiveUrl, buildQzoneAvatarUrl, mediaUrl, resolveRemoteUrl } from './formatContent'
import type { MediaRef, Person } from '@/types'

export function personName(raw: unknown, fallback = ''): string {
  return QZoneFields.personName(raw, fallback)
}

export function personUin(raw: unknown): string {
  return QZoneFields.personUin(raw)
}

export function friendNickname(raw: unknown): string {
  return QZoneFields.friendNickname(raw)
}

export function friendDisplayName(raw: unknown, fallback = ''): string {
  return QZoneFields.friendDisplayName(raw, { fallback })
}

/**
 * 评论作者：v2 Comment 直接使用 `author: Person`；
 * 兼容旧入参形状时回退共享 QZoneFields.commentAuthor。
 */
export function commentAuthor(raw: unknown): { uin: string; name: string } {
  const c = raw as { author?: unknown; poster?: unknown } | null | undefined
  if (c && typeof c === 'object' && c.author && typeof c.author === 'object') {
    return {
      uin: QZoneFields.cleanUin(QZoneFields.personUin(c.author)) || QZoneFields.personUin(c.author),
      name: QZoneFields.personName(c.author)
    }
  }
  return QZoneFields.commentAuthor(raw)
}

export function commentAuthorName(raw: unknown): string {
  const author = commentAuthor(raw)
  return author.name || author.uin || '匿名'
}

export function commentAuthorUin(raw: unknown): string {
  return commentAuthor(raw).uin
}

/** MediaRef → 可访问 URL（本地 path 优先，回退远程 url） */
export function avatarRefUrl(ref?: MediaRef | null): string {
  return mediaUrl(ref)
}

/** Person 头像：MediaRef（本地优先 / 远程回退）→ 在线 qlogo */
export function personAvatarUrl(raw: unknown): string {
  const person = raw as Person | null | undefined
  const direct = avatarRefUrl(person?.avatar)
  if (direct) return direct
  return buildQzoneAvatarUrl(person?.uin || '')
}

/** Person 头像加载失败后的回退地址：远程头像 URL → qlogo */
export function personAvatarFallback(raw: unknown): string {
  const person = raw as Person | null | undefined
  const remote = person?.avatar?.url ? resolveRemoteUrl(person.avatar.url) : ''
  if (remote) return remote
  return buildQzoneAvatarUrl(person?.uin || '')
}

/** 头像原始 URL / MediaRef（供组件或旧辅助逻辑取值） */
export function pickAvatarUrl(raw: unknown): string {
  const r = raw as { avatar?: unknown } | null | undefined
  if (r && typeof r === 'object' && r.avatar && typeof r.avatar === 'object') {
    return mediaUrl(r.avatar as MediaRef)
  }
  return QZoneFields.pickAvatarUrl(raw)
}

export function buildQzoneAvatarUrlFor(uin: number | string | null | undefined): string {
  if (uin === undefined || uin === null || uin === '') return ''
  return QZoneFields.qzoneAvatarUrl(uin, { size: 100 })
}

export { archiveUrl, buildQzoneAvatarUrl, mediaUrl, QZoneFields }
