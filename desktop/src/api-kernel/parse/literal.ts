/**
 * 宽松 JS 对象字面量解析器
 *
 * 用途：feeds_count 返回 callback({ code:'0', ... })、feeds3_html_more 返回约 90KB
 *       { code:0, data:{main:{attach:'', ...}} }，二者都不是严格 JSON。
 * 安全：不使用 eval / new Function，只实现数据字面量子集；遇到表达式/函数调用直接报 parse 错误。
 */

import { QzoneApiError } from '../errors.ts';

class LiteralParser {
  text: string;
  pos = 0;

  constructor(text: string) {
    this.text = text;
  }

  fail(message: string): never {
    throw new QzoneApiError('parse', `JS 字面量解析失败（位置 ${this.pos}）：${message}`, {
      details: { position: this.pos },
    });
  }

  skip(): void {
    const text = this.text;
    while (this.pos < text.length) {
      const ch = text[this.pos];
      if (ch === '\uFEFF' || /\s/.test(ch)) {
        this.pos += 1;
        continue;
      }
      if (ch === '/' && text[this.pos + 1] === '/') {
        this.pos += 2;
        while (this.pos < text.length && text[this.pos] !== '\n' && text[this.pos] !== '\r') {
          this.pos += 1;
        }
        continue;
      }
      if (ch === '/' && text[this.pos + 1] === '*') {
        const end = text.indexOf('*/', this.pos + 2);
        if (end < 0) this.fail('注释未闭合');
        this.pos = end + 2;
        continue;
      }
      break;
    }
  }

  parse(): unknown {
    this.skip();
    if (this.pos >= this.text.length) this.fail('内容为空');
    const value = this.parseValue();
    this.skip();
    if (this.pos < this.text.length) {
      this.fail(`存在多余内容 ${JSON.stringify(this.text[this.pos])}`);
    }
    return value;
  }

  parseValue(): unknown {
    this.skip();
    if (this.pos >= this.text.length) this.fail('缺少值');
    const ch = this.text[this.pos];
    if (ch === '{') return this.parseObject();
    if (ch === '[') return this.parseArray();
    if (ch === '"' || ch === "'") return this.parseString(ch);
    if (ch === '-' || ch === '+' || ch === '.' || (ch >= '0' && ch <= '9')) {
      return this.parseNumber();
    }
    const ident = this.peekIdentifier();
    if (ident !== null) {
      if (ident === 'true') {
        this.pos += 4;
        return true;
      }
      if (ident === 'false') {
        this.pos += 5;
        return false;
      }
      if (ident === 'null') {
        this.pos += 4;
        return null;
      }
      if (ident === 'undefined') {
        this.pos += 9;
        return undefined;
      }
      if (ident === 'NaN') {
        this.pos += 3;
        return Number.NaN;
      }
      if (ident === 'Infinity') {
        this.pos += 8;
        return Number.POSITIVE_INFINITY;
      }
      this.fail(`不支持标识符值 ${ident.slice(0, 24)}`);
    }
    this.fail('无法识别的值');
  }

  parseObject(): Record<string, unknown> {
    const obj: Record<string, unknown> = {};
    this.pos += 1; // {
    this.skip();
    if (this.text[this.pos] === '}') {
      this.pos += 1;
      return obj;
    }
    while (this.pos < this.text.length) {
      this.skip();
      if (this.text[this.pos] === '}') {
        this.pos += 1;
        return obj;
      }
      const key = this.parseKey();
      this.skip();
      if (this.text[this.pos] !== ':') this.fail('对象 key 后缺少冒号');
      this.pos += 1;
      const value = this.parseValue();
      if (key === '__proto__') {
        Object.defineProperty(obj, key, {
          value,
          enumerable: true,
          configurable: true,
          writable: true,
        });
      } else {
        obj[key] = value;
      }
      this.skip();
      const ch = this.text[this.pos];
      if (ch === ',') {
        this.pos += 1;
        continue;
      }
      if (ch === '}') {
        this.pos += 1;
        return obj;
      }
      this.fail('对象成员之间缺少逗号或右花括号');
    }
    this.fail('对象未闭合');
  }

  parseKey(): string {
    const ch = this.text[this.pos];
    if (ch === '"' || ch === "'") return this.parseString(ch);
    if (ch === '-' || ch === '+' || ch === '.' || (ch >= '0' && ch <= '9')) {
      return String(this.parseNumber());
    }
    const ident = this.peekIdentifier();
    if (ident === null) this.fail('对象 key 无效');
    this.pos += ident.length;
    return ident;
  }

  parseArray(): unknown[] {
    const arr: unknown[] = [];
    this.pos += 1; // [
    this.skip();
    if (this.text[this.pos] === ']') {
      this.pos += 1;
      return arr;
    }
    while (this.pos < this.text.length) {
      this.skip();
      if (this.text[this.pos] === ']') {
        this.pos += 1;
        return arr;
      }
      if (this.text[this.pos] === ',') {
        // 稀疏数组空洞按 undefined 保留
        arr.push(undefined);
        this.pos += 1;
        continue;
      }
      arr.push(this.parseValue());
      this.skip();
      const ch = this.text[this.pos];
      if (ch === ',') {
        this.pos += 1;
        continue;
      }
      if (ch === ']') {
        this.pos += 1;
        return arr;
      }
      this.fail('数组元素之间缺少逗号或右方括号');
    }
    this.fail('数组未闭合');
  }

  parseString(quote: string): string {
    this.pos += 1; // opening quote
    const text = this.text;
    let out = '';
    while (this.pos < text.length) {
      const ch = text[this.pos];
      this.pos += 1;
      if (ch === quote) return out;
      if (ch !== '\\') {
        // 宽松处理：脏响应中字符串内可能含裸换行，按原字符保留
        out += ch;
        continue;
      }
      if (this.pos >= text.length) this.fail('字符串转义不完整');
      const esc = text[this.pos];
      this.pos += 1;
      switch (esc) {
        case 'n':
          out += '\n';
          break;
        case 'r':
          out += '\r';
          break;
        case 't':
          out += '\t';
          break;
        case 'b':
          out += '\b';
          break;
        case 'f':
          out += '\f';
          break;
        case 'v':
          out += '\v';
          break;
        case '0':
          out += '\0';
          break;
        case 'x': {
          const hex = text.slice(this.pos, this.pos + 2);
          if (!/^[0-9a-fA-F]{2}$/.test(hex)) this.fail('无效的 \\x 转义');
          out += String.fromCharCode(parseInt(hex, 16));
          this.pos += 2;
          break;
        }
        case 'u': {
          if (text[this.pos] === '{') {
            const end = text.indexOf('}', this.pos + 1);
            if (end < 0) this.fail('无效的 \\u{...} 转义');
            const hex = text.slice(this.pos + 1, end);
            if (!/^[0-9a-fA-F]{1,6}$/.test(hex)) this.fail('无效的 \\u{...} 转义');
            const cp = parseInt(hex, 16);
            if (cp > 0x10ffff) this.fail('Unicode 码点越界');
            out += String.fromCodePoint(cp);
            this.pos = end + 1;
          } else {
            const hex = text.slice(this.pos, this.pos + 4);
            if (!/^[0-9a-fA-F]{4}$/.test(hex)) this.fail('无效的 \\u 转义');
            out += String.fromCharCode(parseInt(hex, 16));
            this.pos += 4;
          }
          break;
        }
        case '\r':
          if (text[this.pos] === '\n') this.pos += 1;
          break;
        case '\n':
          break;
        default:
          // 未知转义按 JS 语义取字符本身（如 \' \" \/ \\）
          out += esc;
          break;
      }
    }
    this.fail('字符串未闭合');
  }

  parseNumber(): number {
    const rest = this.text.slice(this.pos);
    const match = /^[+-]?(?:0[xX][0-9a-fA-F]+|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/.exec(rest);
    if (!match) this.fail('无效数字');
    const raw = match[0];
    this.pos += raw.length;
    const sign = raw.startsWith('-') ? -1 : 1;
    const body = raw.replace(/^[+-]/, '');
    const value = /^0[xX]/.test(body) ? parseInt(body, 16) : Number(body);
    if (!Number.isFinite(value)) this.fail('数字超出范围');
    return sign * value;
  }

  peekIdentifier(): string | null {
    const text = this.text;
    const start = this.pos;
    const first = text[start];
    if (!first || !isIdentStart(first)) return null;
    let end = start + 1;
    while (end < text.length && isIdentPart(text[end])) end += 1;
    return text.slice(start, end);
  }
}

function isIdentStart(ch: string): boolean {
  return /[A-Za-z_$]/.test(ch) || ch.charCodeAt(0) > 127;
}

function isIdentPart(ch: string): boolean {
  return isIdentStart(ch) || (ch >= '0' && ch <= '9');
}

export function parseJsLiteral(text: string): unknown {
  if (typeof text !== 'string') {
    throw new QzoneApiError('parse', 'JS 字面量解析失败：输入不是字符串');
  }
  const cleaned = text.replace(/^\uFEFF/, '');
  return new LiteralParser(cleaned).parse();
}
