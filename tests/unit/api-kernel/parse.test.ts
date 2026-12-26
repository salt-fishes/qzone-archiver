import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  QzoneApiError,
  decodeAndParse,
  decodeBytes,
  decodeHtmlEntities,
  extractBalancedObject,
  extractHtmlScripts,
  extractHtmlTitle,
  parseDecodedText,
  parseHtml,
  parseJsLiteral,
  parseJsonOrJsonp,
  repairJsonEscapes,
  stripHtmlToText,
  stripJsonpWrapper,
} from '../../../src/api-kernel/index.ts';

function fixture(name: string): string {
  return readFileSync(new URL(`../../fixtures/api-kernel/${name}`, import.meta.url), 'utf8');
}

function fixtureBytes(name: string): Uint8Array {
  const parsed = JSON.parse(fixture(name)) as { hex: string };
  const bytes = new Uint8Array(parsed.hex.length / 2);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = parseInt(parsed.hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

describe('JSON / JSONP 解析', () => {
  it('去壳任意合法回调名', () => {
    expect(stripJsonpWrapper('_preloadCallback({"a":1});')).toBe('{"a":1}');
    expect(stripJsonpWrapper('shine0_Callback({ "a": 1 } ) ;')).toBe('{ "a": 1 }');
    expect(stripJsonpWrapper('callback({ code:\'0\' })')).toBe("{ code:'0' }");
    expect(stripJsonpWrapper('{"a":1}')).toBe('{"a":1}');
    expect(stripJsonpWrapper('[1,2]')).toBe('[1,2]');
    expect(stripJsonpWrapper('not a wrapper')).toBe('not a wrapper');
  });

  it('解析实机 userInfo / messagesList JSONP 夹具', () => {
    const user = parseJsonOrJsonp(fixture('userinfo-ok.jsonp')) as {
      code: number;
      data: { uin: string; nickname: string };
    };
    expect(user.code).toBe(0);
    expect(user.data.uin).toBe('10001');
    expect(user.data.nickname).toBe('测试用户');

    const messages = parseJsonOrJsonp(fixture('messages-list.jsonp')) as {
      code: number;
      total: number;
      msglist: Array<{ tid: string }>;
    };
    expect(messages.code).toBe(0);
    expect(messages.total).toBe(232);
    expect(messages.msglist[0].tid).toBe('0ce8ce9c043a066b62ab0400.1');
  });

  it('解析 -4009 权限 JSONP，不改写业务码', () => {
    const data = parseJsonOrJsonp(fixture('userinfo-forbidden.jsonp')) as {
      code: number;
      message: string;
    };
    expect(data.code).toBe(-4009);
    expect(data.message).toBe('您无权访问');
  });

  it('修复非法转义后解析', () => {
    const raw = '{"text":"a\\qb"}';
    expect(parseJsonOrJsonp(raw)).toEqual({ text: 'a\\qb' });
    expect(repairJsonEscapes('a\\qb')).toBe('a\\\\qb');
    expect(repairJsonEscapes('a\\nb')).toBe('a\\nb');
  });

  it('无法解析时抛出 parse 错误且不包含原文', () => {
    let caught: unknown;
    try {
      parseJsonOrJsonp('<html>not json secret-body</html>');
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(QzoneApiError);
    const err = caught as QzoneApiError;
    expect(err.kind).toBe('parse');
    expect(err.retryable).toBe(false);
    expect(err.message).not.toContain('secret-body');
  });
});

describe('JS 对象字面量解析', () => {
  it('解析 feeds_count 单引号 + 无引号 key + 字符串数字 code', () => {
    const data = parseJsonOrJsonp(fixture('feeds-count.literal')) as {
      code: string;
      subcode: string;
      message: string;
      data: { hasMoreFeeds: boolean; totalcount: number };
    };
    expect(data.code).toBe('0');
    expect(data.subcode).toBe('0');
    expect(data.message).toBe('operation success');
    expect(data.data.hasMoreFeeds).toBe(false);
    expect(data.data.totalcount).toBe(0);
  });

  it('解析 feeds3 夹具：单引号、无引号 key、\\xNN 转义、undefined 数组项', () => {
    const data = parseJsonOrJsonp(fixture('feeds3.literal')) as {
      code: number;
      data: {
        main: { hasMoreFeeds: boolean; icGroupData: unknown[] };
        data: Array<{ html: string; mergeData: unknown[]; nickname: string } | undefined>;
      };
    };
    expect(data.code).toBe(0);
    expect(data.data.main.hasMoreFeeds).toBe(true);
    expect(data.data.data).toHaveLength(2);
    const first = data.data.data[0]!;
    expect(first.nickname).toBe('测试用户');
    expect(first.html).toBe('<div class="feed"><span class=\'ok\'>示例</span></div>');
    expect(first.mergeData).toHaveLength(1);
    expect(first.mergeData[0]).toBeUndefined();
    expect(data.data.data[1]).toBeUndefined();
  });

  it('支持注释、尾逗号、转义、十六进制和 Unicode 码点', () => {
    const parsed = parseJsLiteral(`{
      // line comment
      unquoted: 'it\\'s ok',
      /* block */
      quoted: "a\\x41\\u4e2d\\u{1F600}",
      trailing: [1, 2, 0x10,],
      nested: { ok: true, nothing: null },
    }`) as Record<string, unknown>;
    expect(parsed.unquoted).toBe("it's ok");
    expect(parsed.quoted).toBe('aA中😀');
    expect(parsed.trailing).toEqual([1, 2, 16]);
    expect(parsed.nested).toEqual({ ok: true, nothing: null });
  });

  it('不会执行响应中的代码/表达式', () => {
    expect(() => parseJsLiteral('callback({a:1})')).toThrowError(QzoneApiError);
    expect(() => parseJsLiteral('(function(){ globalThis.__pwned = 1; return 1; })()')).toThrowError(
      QzoneApiError,
    );
    expect((globalThis as Record<string, unknown>).__pwned).toBeUndefined();
    expect(() => parseJsLiteral('{a: 1 + 2}')).toThrowError(QzoneApiError);
  });

  it('__proto__ 只作为自有属性保存，不污染原型', () => {
    const parsed = parseJsLiteral('{ __proto__: { polluted: true }, ok: 1 }') as Record<
      string,
      unknown
    >;
    expect(parsed.ok).toBe(1);
    expect(Object.getOwnPropertyDescriptor(parsed, '__proto__')?.value).toEqual({
      polluted: true,
    });
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('错误包含位置信息且类型为 parse', () => {
    try {
      parseJsLiteral('{a: [1, 2, }');
      throw new Error('should fail');
    } catch (error) {
      expect(error).toBeInstanceOf(QzoneApiError);
      const err = error as QzoneApiError;
      expect(err.kind).toBe('parse');
      expect(typeof err.details?.position).toBe('number');
    }
  });
});

describe('HTML 响应解析', () => {
  it('解析分享 HTML 夹具的 title / text / scripts', () => {
    const html = fixture('shares.html');
    const doc = parseHtml(html);
    expect(doc.title).toBe('分享 - 测试空间');
    expect(doc.text).toContain('示例分享标题');
    expect(doc.text).toContain('测试用户');
    expect(doc.text).not.toContain('SHARE.ui.renderProcessUrl');
    expect(doc.scripts).toHaveLength(2);
    expect(extractHtmlTitle(html)).toBe('分享 - 测试空间');
    expect(extractHtmlScripts(html).some((s) => s.includes('shareInfos.push'))).toBe(true);
    expect(stripHtmlToText('<p>a&amp;b</p><script>x()</script>')).toBe('a&b');
  });

  it('解码 HTML 实体', () => {
    expect(decodeHtmlEntities('&amp; &#39; &#x4e2d; &nbsp; &unknown;')).toBe("& ' 中   &unknown;");
  });

  it('提取 shareInfos.push 内嵌对象并安全解析', () => {
    const html = fixture('shares.html');
    const marker = html.indexOf('shareInfos.push(');
    const open = html.indexOf('{', marker);
    const literal = extractBalancedObject(html, open);
    expect(literal).not.toBeNull();
    const info = parseJsLiteral(literal!) as {
      id: number;
      type: number;
      poster: { uin: string; nickname: string };
      ugcPlatform: string;
      memo: string;
    };
    expect(info.id).toBe(1773933757);
    expect(info.type).toBe(4);
    expect(info.poster.uin).toBe('10001');
    expect(info.ugcPlatform).toBe('300');
    expect(info.memo).toBe('测试分享');
    expect(extractBalancedObject(html, 0)).toBeNull();
  });
});

describe('字符集与统一响应解码', () => {
  it('按 Content-Type 的 gb2312 解码并归一化为 gb18030', () => {
    const gbkLog = Uint8Array.from([0xc8, 0xd5, 0xd6, 0xbe]); // 日志
    const decoded = decodeBytes(gbkLog, { contentType: 'text/html; charset=gb2312' });
    expect(decoded.text).toBe('日志');
    expect(decoded.charset).toBe('gb18030');
  });

  it('无显式 charset 时嗅探 meta charset 并正确解码日志 HTML', () => {
    const bytes = fixtureBytes('blog-gb2312.json');
    const parsed = decodeAndParse(bytes, { responseKind: 'html', contentType: 'text/html' });
    const doc = parsed.data as { title: string; text: string };
    expect(parsed.charset).toBe('gb18030');
    expect(doc.title).toBe('日志标题');
    expect(doc.text).toContain('恭喜发财');
  });

  it('显式 fallbackCharset 优先（日志端点声明 gb18030）', () => {
    const bytes = fixtureBytes('blog-gb2312.json');
    const parsed = decodeAndParse(bytes, { responseKind: 'html', charset: 'gb18030' });
    expect((parsed.data as { title: string }).title).toBe('日志标题');
  });

  it('UTF-8 BOM 会被去除', () => {
    const body = new TextEncoder().encode('{"code":0}');
    const withBom = new Uint8Array(body.length + 3);
    withBom.set([0xef, 0xbb, 0xbf], 0);
    withBom.set(body, 3);
    const decoded = decodeBytes(withBom);
    expect(decoded.charset).toBe('utf-8');
    expect(decoded.text).toBe('{"code":0}');
  });

  it('未知响应类型或非法字符集降级不崩溃', () => {
    expect(() => parseDecodedText('x', 'bogus' as never)).toThrowError(QzoneApiError);
    const fallback = decodeBytes(new TextEncoder().encode('ok'), {
      fallbackCharset: 'not-a-real-charset',
      contentType: 'text/plain',
    });
    expect(fallback.text).toBe('ok');
  });

  it('text 类型原样返回', () => {
    const parsed = decodeAndParse(new TextEncoder().encode('plain text'), {
      responseKind: 'text',
    });
    expect(parsed.data).toBe('plain text');
  });
});
