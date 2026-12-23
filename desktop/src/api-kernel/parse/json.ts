/**
 * JSON / JSONP 解析（带非法转义修复与宽松字面量兜底）
 */

import { QzoneApiError } from '../errors.ts';
import { parseJsLiteral } from './literal.ts';

/** 去除任意合法标识符回调包裹：callback({...}) / _preloadCallback({...}); */
export function stripJsonpWrapper(raw: string): string {
  let text = String(raw ?? '').replace(/^\uFEFF/, '').trim();
  // 严格 JSON 对象/数组不按 JSONP 去壳，避免把 "foo(...)" 之类字符串误判
  if (!text || text.startsWith('{') || text.startsWith('[')) return text;
  const match = /^([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)\s*\(([\s\S]*)\)\s*;?\s*$/.exec(
    text,
  );
  if (!match) return text;
  if (match[1].length > 80) return text;
  text = match[2].trim();
  return text;
}

/** 修复字符串中游离的裸反斜杠（如 `\x` 不是合法 JSON 转义时补成字面量反斜杠） */
export function repairJsonEscapes(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch !== '\\') {
      out += ch;
      continue;
    }
    if (i + 1 < text.length && '"\\/bfnrtu'.includes(text[i + 1])) {
      out += ch + text[i + 1];
      i += 1;
    } else {
      out += '\\\\';
    }
  }
  return out;
}

/**
 * 解析结构化文本：JSON -> 修复非法转义后 JSON -> 宽松 JS 字面量。
 * 绝不执行响应内容。
 */
export function parseJsonOrJsonp(raw: string): unknown {
  const body = stripJsonpWrapper(raw);
  if (!body) {
    throw new QzoneApiError('parse', '响应为空，无法解析为 JSON/JSONP');
  }
  let jsonError: unknown;
  try {
    return JSON.parse(body);
  } catch (error) {
    jsonError = error;
  }
  try {
    return JSON.parse(repairJsonEscapes(body));
  } catch {
    // 继续走宽松字面量
  }
  try {
    return parseJsLiteral(body);
  } catch (literalError) {
    throw new QzoneApiError('parse', '响应既不是合法 JSON 也不是可识别的 JS 字面量', {
      cause: literalError,
      details: { jsonError: jsonError instanceof Error ? jsonError.message : String(jsonError) },
    });
  }
}
