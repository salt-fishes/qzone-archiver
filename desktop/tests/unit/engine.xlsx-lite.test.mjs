/**
 * xlsx.lite.js 回归：替代 900KB SheetJS 后仍要产出可被 Excel/openpyxl 读取的 xlsx。
 * 校验：ZIP 结构完整、中文/XML 转义/数字/布尔、超链接与 tooltip 都写入对应 part。
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');
const LITE = path.join(ROOT, 'src/engine/vendor/sheetjs/xlsx.lite.js');

function loadXlsx() {
  const sb = { console, TextEncoder };
  sb.window = sb;
  vm.createContext(sb);
  vm.runInContext(fs.readFileSync(LITE, 'utf8'), sb, { filename: 'xlsx.lite.js' });
  return vm.runInContext('XLSX', sb);
}

/** 只解析本实现写出的 store ZIP，返回 { 文件名: utf8 文本 } */
function readStoredZip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= 0; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  expect(eocd, '缺少 EOCD').toBeGreaterThanOrEqual(0);
  const count = buf.readUInt16LE(eocd + 10);
  const cdOffset = buf.readUInt32LE(eocd + 16);
  const files = {};
  let p = cdOffset;
  for (let i = 0; i < count; i++) {
    expect(buf.readUInt32LE(p)).toBe(0x02014b50);
    const method = buf.readUInt16LE(p + 10);
    expect(method, '本实现只写 store 方式').toBe(0);
    const compSize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localOffset = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString('utf8');
    const lNameLen = buf.readUInt16LE(localOffset + 26);
    const lExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    files[name] = buf.subarray(dataStart, dataStart + compSize).toString('utf8');
    p += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}

describe('xlsx.lite.js 写出 XLSX', () => {
  it('生成完整 OOXML part、中文单元格、转义与超链接', () => {
    const XLSX = loadXlsx();
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      ['QQ', 'QQ昵称', 'QQ空间'],
      ['12345', '测试<&>"好友', { t: 's', v: 'QQ空间', l: { Target: 'https://user.qzone.qq.com/12345', Tooltip: 'QQ空间' } }],
      [67890, '第二行', { t: 's', v: 'QQ聊天', l: { Target: 'https://wpa.qq.com/msgrd?v=3&uin=67890', Tooltip: 'QQ聊天' } }],
    ]);
    XLSX.utils.book_append_sheet(wb, ws, 'QQ好友');
    const bin = XLSX.write(wb, { bookType: 'xlsx', bookSST: false, type: 'binary' });
    const buf = Buffer.from(bin, 'binary');
    expect(buf.subarray(0, 4).toString('hex')).toBe('504b0304');

    const files = readStoredZip(buf);
    for (const part of [
      '[Content_Types].xml',
      '_rels/.rels',
      'xl/workbook.xml',
      'xl/_rels/workbook.xml.rels',
      'xl/styles.xml',
      'xl/worksheets/sheet1.xml',
      'xl/worksheets/_rels/sheet1.xml.rels',
    ]) {
      expect(files[part], `缺少 ${part}`).toBeTruthy();
    }
    expect(files['xl/workbook.xml']).toContain('name="QQ好友"');
    const sheet = files['xl/worksheets/sheet1.xml'];
    expect(sheet).toContain('测试&lt;&amp;&gt;&quot;好友');
    expect(sheet).toContain('<c r="A2" t="inlineStr"><is><t>12345</t></is></c>');
    expect(sheet).toContain('<c r="A3"><v>67890</v></c>');
    expect(sheet).toContain('<hyperlink ref="C2" r:id="rId1" tooltip="QQ空间"/>');
    expect(sheet).toContain('<hyperlink ref="C3" r:id="rId2" tooltip="QQ聊天"/>');
    const rels = files['xl/worksheets/_rels/sheet1.xml.rels'];
    expect(rels).toContain('Target="https://user.qzone.qq.com/12345"');
    expect(rels).toContain('Target="https://wpa.qq.com/msgrd?v=3&amp;uin=67890"');
  });

  it('布尔/空值/非法 sheet 名也能处理', () => {
    const XLSX = loadXlsx();
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([[true, false, null, undefined, '']]), 'a/b:c');
    const files = readStoredZip(Buffer.from(XLSX.write(wb), 'binary'));
    expect(files['xl/workbook.xml']).toContain('name="a_b_c"');
    expect(files['xl/worksheets/sheet1.xml']).toContain('t="b"><v>1</v>');
    expect(files['xl/worksheets/sheet1.xml']).toContain('t="b"><v>0</v>');
  });
});
