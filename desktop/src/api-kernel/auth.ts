/**
 * 鉴权上下文：Cookie 解析、g_tk 计算、owner/target 归一化
 *
 * 实测：当前 QQ 空间页面没有 window.g_qzonetoken，Cookie + g_tk 即可完成鉴权；
 *       qzonetoken 作为可选字段，只有显式提供时才随请求发送。
 */

import { QzoneApiError } from './errors.ts';
import type { AuthContext } from './types.ts';

export function parseCookieHeader(cookieHeader: string): Record<string, string> {
  const cookies: Record<string, string> = {};
  for (const part of String(cookieHeader ?? '').split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const name = part.slice(0, eq).trim();
    if (!name || Object.prototype.hasOwnProperty.call(cookies, name)) continue;
    let value = part.slice(eq + 1).trim();
    if (
      value.length >= 2 &&
      ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'")))
    ) {
      value = value.slice(1, -1);
    }
    cookies[name] = value;
  }
  return cookies;
}

export function buildCookieHeader(cookies: Record<string, string | number | undefined>): string {
  return Object.entries(cookies)
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .map(([name, value]) => `${name}=${value}`)
    .join('; ');
}

/** QQ 空间 g_tk：djb2 变体 hash & 0x7fffffff */
export function computeGtk(skey: string): number {
  let hash = 5381;
  for (let i = 0; i < skey.length; i += 1) {
    hash += (hash << 5) + skey.charCodeAt(i);
  }
  return hash & 0x7fffffff;
}

export function normalizeUin(raw: unknown): string | undefined {
  if (raw === undefined || raw === null) return undefined;
  const text = String(raw).trim();
  const match = /^o?(\d+)$/.exec(text);
  return match ? match[1] : undefined;
}

export function deriveOwnerUin(cookies: Record<string, string>): string | undefined {
  for (const name of ['uin', 'p_uin', 'ptui_loginuin']) {
    const normalized = normalizeUin(cookies[name]);
    if (normalized) return normalized;
  }
  return undefined;
}

export function resolveSkey(cookies: Record<string, string>): string | undefined {
  return cookies.p_skey || cookies.skey || cookies.rv2 || undefined;
}

export interface CreateAuthInput {
  cookieHeader?: string;
  cookies?: Record<string, string>;
  ownerUin?: string | number;
  targetUin?: string | number;
  gtk?: number;
  qzonetoken?: string;
  route?: number;
}

export function createAuthContext(input: CreateAuthInput): AuthContext {
  const cookies =
    input.cookies ?? parseCookieHeader(String(input.cookieHeader ?? ''));
  if (Object.keys(cookies).length === 0) {
    throw new QzoneApiError('auth', '缺少 QQ 空间 Cookie，无法建立鉴权上下文');
  }
  const cookieHeader = input.cookieHeader
    ? String(input.cookieHeader)
    : buildCookieHeader(cookies);

  const ownerUin =
    normalizeUin(input.ownerUin) ?? deriveOwnerUin(cookies);
  if (!ownerUin) {
    throw new QzoneApiError('auth', 'Cookie 中缺少可用的 uin，无法确定登录账号');
  }

  const gtk =
    input.gtk !== undefined
      ? Number(input.gtk) & 0x7fffffff
      : (() => {
          const skey = resolveSkey(cookies);
          if (!skey) {
            throw new QzoneApiError(
              'auth',
              'Cookie 中缺少 p_skey/skey，无法计算 g_tk（请确认已登录 QQ 空间）',
            );
          }
          return computeGtk(skey);
        })();

  const targetUin = normalizeUin(input.targetUin) ?? ownerUin;
  const qzonetoken =
    input.qzonetoken === undefined ? undefined : String(input.qzonetoken).trim() || undefined;

  return {
    ownerUin,
    targetUin,
    gtk,
    ...(qzonetoken ? { qzonetoken } : {}),
    ...(input.route !== undefined ? { route: Number(input.route) } : {}),
    cookies,
    cookieHeader,
  };
}

/** 从页面脚本提取 window.g_qzonetoken（可选；当前页面通常不存在） */
export function extractQzonetokenFromHtml(html: string): string | undefined {
  const compact = String(html ?? '').replace(/\s+/g, '');
  const idx = compact.indexOf('window.g_qzonetoken');
  if (idx < 0) return undefined;
  const slice = compact.slice(idx, idx + 300);
  const match = /return["'](\w+)["']/.exec(slice) || /=\s*["'](\w{8,})["']/.exec(slice);
  return match ? match[1] : undefined;
}
