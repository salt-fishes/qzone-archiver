/**
 * 字符集探测与字节解码
 *
 * QZone 日志详情（blog_output_data / privateblog_output_data）返回 gb2312 页面，
 * 而普通 XHR 的 responseText 会按 UTF-8 误解码；Node 侧必须按字节 + 声明字符集解码。
 * gb2312 / gbk 统一用 gb18030（超集）解码。
 */

export interface DecodeBytesOptions {
  contentType?: string | null;
  fallbackCharset?: string | null;
}

export interface DecodedText {
  text: string;
  charset: string;
}

export function normalizeCharset(label?: string | null): string | undefined {
  if (!label) return undefined;
  const clean = String(label).trim().replace(/^["']|["']$/g, '').toLowerCase();
  if (!clean) return undefined;
  if (
    clean === 'gb2312' ||
    clean === 'gbk' ||
    clean === 'gb_2312' ||
    clean === 'gb_2312-80' ||
    clean === 'x-gbk' ||
    clean === 'cp936' ||
    clean === 'ms936'
  ) {
    return 'gb18030';
  }
  if (clean === 'utf8' || clean === 'utf-8' || clean === 'unicode-1-1-utf-8') return 'utf-8';
  if (clean === 'utf16le' || clean === 'utf-16le') return 'utf-16le';
  if (clean === 'utf16be' || clean === 'utf-16be') return 'utf-16be';
  return clean;
}

export function charsetFromContentType(contentType?: string | null): string | undefined {
  if (!contentType) return undefined;
  const match = /charset\s*=\s*([^;\s]+)/i.exec(contentType);
  return normalizeCharset(match?.[1]);
}

function sniffMetaCharset(bytes: Uint8Array): string | undefined {
  const limit = Math.min(bytes.length, 4096);
  let sample = '';
  for (let i = 0; i < limit; i += 1) sample += String.fromCharCode(bytes[i]);
  const meta =
    /<meta[^>]+charset\s*=\s*["']?\s*([\w-]+)/i.exec(sample) ||
    /<meta[^>]+content\s*=\s*["'][^"']*charset\s*=\s*([\w-]+)/i.exec(sample);
  return normalizeCharset(meta?.[1]);
}

function detectBomCharset(bytes: Uint8Array): { charset: string; offset: number } | undefined {
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return { charset: 'utf-8', offset: 3 };
  }
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return { charset: 'utf-16le', offset: 2 };
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return { charset: 'utf-16be', offset: 2 };
  }
  return undefined;
}

export function detectCharset(
  bytes: Uint8Array,
  options: DecodeBytesOptions = {},
): { charset: string; offset: number } {
  const bom = detectBomCharset(bytes);
  if (bom) return bom;
  const explicit = normalizeCharset(options.fallbackCharset);
  if (explicit) return { charset: explicit, offset: 0 };
  const fromHeader = charsetFromContentType(options.contentType);
  if (fromHeader) return { charset: fromHeader, offset: 0 };
  const fromMeta = sniffMetaCharset(bytes);
  if (fromMeta) return { charset: fromMeta, offset: 0 };
  return { charset: 'utf-8', offset: 0 };
}

export function decodeBytes(
  bytes: Uint8Array,
  options: DecodeBytesOptions = {},
): DecodedText {
  const sniffed = options.fallbackCharset
    ? { charset: normalizeCharset(options.fallbackCharset) ?? 'utf-8', offset: 0 }
    : detectCharset(bytes, options);
  const view = sniffed.offset > 0 ? bytes.subarray(sniffed.offset) : bytes;
  try {
    const decoder = new TextDecoder(sniffed.charset, { fatal: false });
    return { text: decoder.decode(view), charset: sniffed.charset };
  } catch {
    // 未知字符集标签降级 UTF-8，仍返回可读文本而不是抛错
    try {
      return { text: new TextDecoder('utf-8', { fatal: false }).decode(view), charset: 'utf-8' };
    } catch {
      let text = '';
      for (let i = 0; i < view.length; i += 1) text += String.fromCharCode(view[i]);
      return { text, charset: 'latin1' };
    }
  }
}
