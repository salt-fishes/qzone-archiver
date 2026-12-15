/**
 * xlsx.lite.js —— 极简 XLSX 写出器（替代 900KB 的 xlsx.full.min.js）
 *
 * 引擎只用 SheetJS 写一个文件：Friends/QQ好友.xlsx（表头 + 好友行 + 两列超链接）。
 * 这里实现所需的最小子集：book_new / aoa_to_sheet / book_append_sheet / write。
 * - 输出标准 OOXML（[Content_Types].xml / _rels/.rels / xl/workbook.xml /
 *   xl/_rels/workbook.xml.rels / xl/styles.xml / xl/worksheets/sheetN.xml）
 * - 字符串用 inlineStr，数字/布尔按原类型写出，超链接写入 sheet rels
 * - ZIP 用 store（不压缩）+ UTF-8 文件名，兼容 Excel / WPS / openpyxl
 * 仅暴露与 xlsx.full.min.js 相同的调用形状，减少对 exporters/friends.js 的改动。
 */
var XLSX = (function () {
  'use strict';

  // ---------- XML ----------
  function esc(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;')
      // XML 1.0 非法控制字符直接剔除
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '');
  }

  function colName(index) {
    let n = index + 1;
    let out = '';
    while (n > 0) {
      const r = (n - 1) % 26;
      out = String.fromCharCode(65 + r) + out;
      n = Math.floor((n - 1) / 26);
    }
    return out;
  }

  function xmlHeader() {
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  }

  function sanitizeSheetName(name, index, used) {
    let s = String(name == null ? '' : name).replace(/[\[\]:*?/\\]/g, '_').slice(0, 31).trim();
    if (!s) s = 'Sheet' + (index + 1);
    let base = s;
    let n = 1;
    while (used[s.toLowerCase()]) {
      const suffix = '_' + (++n);
      s = base.slice(0, 31 - suffix.length) + suffix;
    }
    used[s.toLowerCase()] = true;
    return s;
  }

  function formatCell(cell, ref, row, cellRefs) {
    if (cell === null || cell === undefined) return '';
    let value = cell;
    let link = null;
    if (typeof cell === 'object' && !(cell instanceof Date)) {
      if (Object.prototype.hasOwnProperty.call(cell, 'v')) {
        value = cell.v;
        if (cell.l && cell.l.Target) link = { target: String(cell.l.Target), tooltip: cell.l.Tooltip ? String(cell.l.Tooltip) : '' };
      } else if (cell instanceof Array) {
        value = cell.join(' ');
      } else {
        value = '';
      }
    }
    if (value === null || value === undefined || value === '') {
      if (!link) return '';
      value = '';
    }
    let out;
    if (typeof value === 'number' && isFinite(value)) {
      out = '<c r="' + ref + '"><v>' + value + '</v></c>';
    } else if (typeof value === 'boolean') {
      out = '<c r="' + ref + '" t="b"><v>' + (value ? 1 : 0) + '</v></c>';
    } else {
      let text = value instanceof Date ? value.toISOString() : String(value);
      if (text.length > 32767) text = text.slice(0, 32767);
      const preserve = /^\s|\s$|\n/.test(text) ? ' xml:space="preserve"' : '';
      out = '<c r="' + ref + '" t="inlineStr"><is><t' + preserve + '>' + esc(text) + '</t></is></c>';
    }
    if (link) cellRefs.push({ ref: ref, target: link.target, tooltip: link.tooltip });
    return out;
  }

  function sheetXml(rows, links) {
    const parts = [xmlHeader(), '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'];
    parts.push('<sheetData>');
    const list = Array.isArray(rows) ? rows : [];
    for (let r = 0; r < list.length; r++) {
      const rowData = Array.isArray(list[r]) ? list[r] : [];
      const cells = [];
      const cellRefs = [];
      for (let c = 0; c < rowData.length; c++) {
        const xml = formatCell(rowData[c], colName(c) + (r + 1), rowData, cellRefs);
        if (xml) cells.push(xml);
      }
      if (cellRefs.length) {
        for (let i = 0; i < cellRefs.length; i++) {
          const l = cellRefs[i];
          l.rid = 'rId' + (links.length + 1);
          links.push(l);
        }
      }
      if (cells.length) parts.push('<row r="' + (r + 1) + '">' + cells.join('') + '</row>');
    }
    parts.push('</sheetData>');
    if (links.length) {
      parts.push('<hyperlinks>');
      for (const l of links) {
        parts.push(
          '<hyperlink ref="' + l.ref + '" r:id="' + l.rid + '"' +
          (l.tooltip ? ' tooltip="' + esc(l.tooltip) + '"' : '') + '/>'
        );
      }
      parts.push('</hyperlinks>');
    }
    parts.push('</worksheet>');
    return parts.join('');
  }

  function sheetRelsXml(links) {
    if (!links.length) return null;
    const parts = [xmlHeader(), '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'];
    for (const l of links) {
      parts.push(
        '<Relationship Id="' + l.rid + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" ' +
        'Target="' + esc(l.target) + '" TargetMode="External"/>'
      );
    }
    parts.push('</Relationships>');
    return parts.join('');
  }

  function workbookXml(sheets) {
    const parts = [xmlHeader(), '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'];
    for (let i = 0; i < sheets.length; i++) {
      parts.push('<sheet name="' + esc(sheets[i].name) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>');
    }
    parts.push('</sheets></workbook>');
    return parts.join('');
  }

  function workbookRelsXml(count) {
    const parts = [xmlHeader(), '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'];
    for (let i = 0; i < count; i++) {
      parts.push(
        '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'
      );
    }
    parts.push(
      '<Relationship Id="rId' + (count + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
    );
    parts.push('</Relationships>');
    return parts.join('');
  }

  const STYLES_XML = xmlHeader() +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts>' +
    '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs>' +
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
    '</styleSheet>';

  function contentTypesXml(sheetCount) {
    const parts = [xmlHeader(), '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">',
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
      '<Default Extension="xml" ContentType="application/xml"/>',
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>',
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'];
    for (let i = 0; i < sheetCount; i++) {
      parts.push('<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>');
    }
    parts.push('</Types>');
    return parts.join('');
  }

  const ROOT_RELS_XML = xmlHeader() +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
    '</Relationships>';

  // ---------- UTF-8 / CRC32 / ZIP(store) ----------
  function utf8(str) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(str);
    const out = [];
    for (let i = 0; i < str.length; i++) {
      let c = str.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
        const c2 = str.charCodeAt(++i);
        const cp = 0x10000 + ((c - 0xd800) << 10) + (c2 - 0xdc00);
        out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
      } else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
    return new Uint8Array(out);
  }

  const CRC_TABLE = (function () {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  function buildZip(entries) {
    // DOS 时间固定为 2026-01-01 00:00:00，保证同输入同输出
    const dosTime = 0;
    const dosDate = ((2026 - 1980) << 9) | (1 << 5) | 1;
    const chunks = [];
    const central = [];
    let offset = 0;
    const u16 = (v) => [v & 0xff, (v >>> 8) & 0xff];
    const u32 = (v) => [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff];
    for (const entry of entries) {
      const name = utf8(entry.name);
      const data = entry.data;
      const crc = crc32(data);
      const local = [].concat(
        u32(0x04034b50), u16(20), u16(0x0800), u16(0),
        u16(dosTime), u16(dosDate), u32(crc), u32(data.length), u32(data.length),
        u16(name.length), u16(0)
      );
      const localBytes = new Uint8Array(local.length + name.length);
      localBytes.set(local, 0);
      localBytes.set(name, local.length);
      chunks.push(localBytes, data);
      central.push({ name, crc, size: data.length, offset });
      offset += localBytes.length + data.length;
    }
    const cdStart = offset;
    const cdChunks = [];
    for (const c of central) {
      const cd = [].concat(
        u32(0x02014b50), u16(20), u16(20), u16(0x0800), u16(0),
        u16(dosTime), u16(dosDate), u32(c.crc), u32(c.size), u32(c.size),
        u16(c.name.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(c.offset)
      );
      const cdBytes = new Uint8Array(cd.length + c.name.length);
      cdBytes.set(cd, 0);
      cdBytes.set(c.name, cd.length);
      cdChunks.push(cdBytes);
      offset += cdBytes.length;
    }
    const eocd = new Uint8Array([].concat(
      u32(0x06054b50), u16(0), u16(0), u16(central.length), u16(central.length),
      u32(offset - cdStart), u32(cdStart), u16(0)
    ));
    const total = offset + eocd.length;
    const out = new Uint8Array(total);
    let pos = 0;
    for (const part of chunks) { out.set(part, pos); pos += part.length; }
    for (const part of cdChunks) { out.set(part, pos); pos += part.length; }
    out.set(eocd, pos);
    return out;
  }

  function bytesToBinaryString(bytes) {
    let out = '';
    const CH = 0x8000;
    for (let i = 0; i < bytes.length; i += CH) {
      out += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(i + CH, bytes.length)));
    }
    return out;
  }

  // ---------- public API ----------
  const utils = {
    book_new: function () {
      return { SheetNames: [], Sheets: {} };
    },
    aoa_to_sheet: function (rows) {
      return { rows: Array.isArray(rows) ? rows : [] };
    },
    book_append_sheet: function (wb, ws, name) {
      const sheetName = String(name == null ? 'Sheet' + (wb.SheetNames.length + 1) : name);
      wb.SheetNames.push(sheetName);
      wb.Sheets[sheetName] = ws;
    }
  };

  function write(wb, opts) {
    const options = opts || {};
    const used = {};
    const sheets = [];
    let lastLinks = null;
    for (let i = 0; i < wb.SheetNames.length; i++) {
      const rawName = wb.SheetNames[i];
      const name = sanitizeSheetName(rawName, i, used);
      const ws = wb.Sheets[rawName] || { rows: [] };
      const links = [];
      const xml = sheetXml(ws.rows || [], links);
      sheets.push({ name: name, xml: xml, rels: sheetRelsXml(links) });
      lastLinks = links;
    }
    void lastLinks;
    const entries = [
      { name: '[Content_Types].xml', data: utf8(contentTypesXml(sheets.length)) },
      { name: '_rels/.rels', data: utf8(ROOT_RELS_XML) },
      { name: 'xl/workbook.xml', data: utf8(workbookXml(sheets)) },
      { name: 'xl/_rels/workbook.xml.rels', data: utf8(workbookRelsXml(sheets.length)) },
      { name: 'xl/styles.xml', data: utf8(STYLES_XML) }
    ];
    for (let i = 0; i < sheets.length; i++) {
      entries.push({ name: 'xl/worksheets/sheet' + (i + 1) + '.xml', data: utf8(sheets[i].xml) });
      if (sheets[i].rels) {
        entries.push({ name: 'xl/worksheets/_rels/sheet' + (i + 1) + '.xml.rels', data: utf8(sheets[i].rels) });
      }
    }
    const bytes = buildZip(entries);
    const type = options.type || 'binary';
    if (type === 'array') return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    if (type === 'base64') {
      let bin = bytesToBinaryString(bytes);
      return typeof btoa === 'function' ? btoa(bin) : Buffer.from(bytes).toString('base64');
    }
    return bytesToBinaryString(bytes);
  }

  return { utils: utils, write: write, version: 'lite-1.0' };
})();

if (typeof globalThis !== 'undefined') globalThis.XLSX = XLSX;
