/**
 * 统一响应解析入口：字节 -> 字符集解码 -> 按 responseKind 解析
 */

import { parseError } from '../errors.ts';
import type { ParsedPayload, ResponseKind } from '../types.ts';
import { decodeBytes } from './charset.ts';
import { parseHtml } from './html.ts';
import { parseJsonOrJsonp } from './json.ts';

export interface DecodeParseOptions {
  responseKind: ResponseKind;
  charset?: string;
  contentType?: string | null;
}

export function parseDecodedText(text: string, responseKind: ResponseKind): unknown {
  switch (responseKind) {
    case 'json':
    case 'jsonp':
    case 'literal':
      return parseJsonOrJsonp(text);
    case 'html':
      return parseHtml(text);
    case 'text':
      return text;
    default:
      throw parseError(`未知响应类型：${String(responseKind)}`);
  }
}

export function decodeAndParse<T = unknown>(
  bytes: Uint8Array,
  options: DecodeParseOptions,
): ParsedPayload<T> {
  const decoded = decodeBytes(bytes, {
    contentType: options.contentType,
    fallbackCharset: options.charset,
  });
  try {
    const data = parseDecodedText(decoded.text, options.responseKind) as T;
    return {
      data,
      raw: decoded.text,
      charset: decoded.charset,
      responseKind: options.responseKind,
    };
  } catch (error) {
    if (error && typeof error === 'object' && (error as { name?: string }).name === 'QzoneApiError') {
      throw error;
    }
    throw parseError('响应解析失败', { cause: error });
  }
}

export { decodeBytes, detectCharset, normalizeCharset } from './charset.ts';
export { parseHtml, stripHtmlToText, extractHtmlScripts, extractHtmlTitle, decodeHtmlEntities, extractBalancedObject } from './html.ts';
export { parseJsonOrJsonp, stripJsonpWrapper, repairJsonEscapes } from './json.ts';
export { parseJsLiteral } from './literal.ts';
