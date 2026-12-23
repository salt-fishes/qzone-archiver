/**
 * HTML 响应解析（轻量、只读、不执行脚本）
 *
 * 分享列表 cgi_qzsharegetmylistbytype 返回的是完整 HTML 页面而非 JSON。
 * 这里只做安全的基础抽取（title / 可见文本 / script 块 / 花括号平衡字面量），
 * 分享条目的结构化转换在采集器迁移阶段基于这些基础函数实现。
 */

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ensp: ' ',
  emsp: ' ',
  copy: '©',
  reg: '®',
  hellip: '…',
  mdash: '—',
  ndash: '–',
  ldquo: '“',
  rdquo: '”',
  lsquo: '‘',
  rsquo: '’',
  middot: '·',
  times: '×',
  divide: '÷',
};

export function decodeHtmlEntities(input: string): string {
  return String(input ?? '').replace(
    /&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z][a-zA-Z0-9]+);?/g,
    (whole, entity: string) => {
      if (entity[0] === '#') {
        const hex = entity[1] === 'x' || entity[1] === 'X';
        const code = parseInt(hex ? entity.slice(2) : entity.slice(1), hex ? 16 : 10);
        if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return whole;
        try {
          return String.fromCodePoint(code);
        } catch {
          return whole;
        }
      }
      const mapped = NAMED_ENTITIES[entity] ?? NAMED_ENTITIES[entity.toLowerCase()];
      return mapped !== undefined ? mapped : whole;
    },
  );
}

export function extractHtmlTitle(html: string): string {
  const match = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(String(html ?? ''));
  if (!match) return '';
  return decodeHtmlEntities(match[1]).replace(/\s+/g, ' ').trim();
}

export function extractHtmlScripts(html: string): string[] {
  const scripts: string[] = [];
  const re = /<script\b[^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(String(html ?? ''))) !== null) {
    scripts.push(match[1]);
  }
  return scripts;
}

export function stripHtmlToText(html: string): string {
  let text = String(html ?? '')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(?:br|hr)\b[^>]*>/gi, '\n')
    .replace(/<\/(?:p|div|li|h[1-6]|tr|td|th|section|article|header|footer|title)\s*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  text = decodeHtmlEntities(text);
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

export interface ParsedHtmlDocument {
  html: string;
  title: string;
  text: string;
  scripts: string[];
}

export function parseHtml(raw: string): ParsedHtmlDocument {
  const html = String(raw ?? '');
  return {
    html,
    title: extractHtmlTitle(html),
    text: stripHtmlToText(html),
    scripts: extractHtmlScripts(html),
  };
}

/**
 * 从 openIndex 处的 `{` 开始提取配对的花括号字面量，正确跳过字符串与注释。
 * 用于提取页面内嵌对象（如 shareInfos.push({...})），结果交给 parseJsLiteral 解析。
 */
export function extractBalancedObject(text: string, openIndex: number): string | null {
  const input = String(text ?? '');
  if (openIndex < 0 || openIndex >= input.length || input[openIndex] !== '{') return null;
  let depth = 0;
  let quote: string | null = null;
  let escaped = false;
  let inLineComment = false;
  let inBlockComment = false;
  for (let i = openIndex; i < input.length; i += 1) {
    const ch = input[i];
    const next = input[i + 1];
    if (inLineComment) {
      if (ch === '\n' || ch === '\r') inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i += 1;
      }
      continue;
    }
    if (quote) {
      if (escaped) {
        escaped = false;
        continue;
      }
      if (ch === '\\') {
        escaped = true;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === '/' && next === '/') {
      inLineComment = true;
      i += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      inBlockComment = true;
      i += 1;
      continue;
    }
    if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return input.slice(openIndex, i + 1);
    }
  }
  return null;
}
