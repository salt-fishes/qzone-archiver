/**
 * QQ 空间档案 v2 规范共享实现（单一来源）
 *
 * 被两处消费：
 *  - 引擎导出器（经典脚本注入，window.QZoneArchiveV2）
 *  - 迁移脚本 / 查看器 / 测试（Node ESM 或 CJS require）
 *
 * 依赖：src/shared/qzone-fields.cjs（人物字段 / UIN / 头像统一口径）
 * 规范：docs/archive-v2.md（已锁定；不在 v2 上做不兼容调整）
 */
(function (root, factory) {
  let fields = root && root.QZoneFields;
  if (!fields && typeof require === 'function') {
    try {
      fields = require('./qzone-fields.cjs');
    } catch (_) {
      fields = null;
    }
  }
  const api = factory(fields || {});
  if (typeof module === 'object' && module && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.QZoneArchiveV2 = api;
  }
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : this, function (QZoneFields) {
  'use strict';

  const SCHEMA = 'qzone-archive';
  const SCHEMA_VERSION = 2;
  const MANIFEST_PATH = 'Common/archive.js';

  const MODULE_INFO = {
    Messages: { dir: 'Messages', key: 'messages' },
    Blogs: { dir: 'Blogs', key: 'blogs' },
    Diaries: { dir: 'Diaries', key: 'diaries' },
    Photos: { dir: 'Albums', key: 'photos' },
    Albums: { dir: 'Albums', key: 'photos' },
    Videos: { dir: 'Videos', key: 'videos' },
    Boards: { dir: 'Boards', key: 'boards' },
    Favorites: { dir: 'Favorites', key: 'favorites' },
    Shares: { dir: 'Shares', key: 'shares' },
    Visitors: { dir: 'Visitors', key: 'visitors' },
    Friends: { dir: 'Friends', key: 'friends' },
    Common: { dir: 'Common', key: 'common' },
  };

  const TOP_DIRS = ['Common', 'Messages', 'Blogs', 'Diaries', 'Albums', 'Videos', 'Boards', 'Favorites', 'Shares', 'Visitors', 'Friends'];

  // ---------------------------------------------------------------------------
  // 基础工具
  // ---------------------------------------------------------------------------

  function text(value) {
    return value === undefined || value === null ? '' : String(value);
  }

  function toNumber(value, fallback) {
    const fb = fallback === undefined ? 0 : fallback;
    if (value === undefined || value === null || value === '') return fb;
    const n = Number(value);
    return Number.isFinite(n) ? n : fb;
  }

  function toInt(value, fallback) {
    return Math.trunc(toNumber(value, fallback === undefined ? 0 : fallback));
  }

  function firstNonEmpty() {
    for (let i = 0; i < arguments.length; i++) {
      const v = arguments[i];
      if (v !== undefined && v !== null && String(v).trim() !== '') return v;
    }
    return '';
  }

  function isObject(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
  }

  function cleanUin(value) {
    return typeof QZoneFields.cleanUin === 'function' ? QZoneFields.cleanUin(value) : text(value).replace(/\D/g, '');
  }

  function personName(raw, fallback) {
    if (typeof QZoneFields.personName === 'function') return QZoneFields.personName(raw, fallback);
    if (!raw || typeof raw !== 'object') return fallback === undefined ? '' : text(fallback);
    return text(raw.nickname || raw.nick || raw.name) || (fallback === undefined ? '' : text(fallback));
  }

  function personUin(raw) {
    if (typeof QZoneFields.personUin === 'function') return QZoneFields.personUin(raw);
    if (!isObject(raw)) return '';
    const poster = isObject(raw.poster) ? raw.poster : null;
    const c = [raw.uin, raw.uin64, raw.fuin, raw.id, poster && poster.uin, poster && poster.id, poster && poster.fuin];
    for (const v of c) {
      if (v !== undefined && v !== null && v !== '') return text(v);
    }
    return '';
  }

  function qzoneAvatarUrl(uin, size) {
    if (typeof QZoneFields.qzoneAvatarUrl === 'function') {
      return QZoneFields.qzoneAvatarUrl(uin, size ? { size } : undefined);
    }
    const raw = text(uin);
    if (!raw) return '';
    const s = Number(size) > 0 ? Number(size) : 100;
    const n = Number(raw);
    const host = /^\d+$/.test(raw) && Number.isFinite(n) && n > 0 ? (n % 4 || 1) : 1;
    return `https://qlogo${host}.store.qq.com/qzone/${raw}/${raw}/${s}`;
  }

  function pickAvatarUrl(raw) {
    if (typeof QZoneFields.pickAvatarUrl === 'function') return QZoneFields.pickAvatarUrl(raw);
    if (!isObject(raw)) return '';
    const poster = isObject(raw.poster) ? raw.poster : null;
    return text(raw.img || raw.avatar || raw.portrait || (poster && (poster.img || poster.avatar || poster.portrait)) || '');
  }

  // ---------------------------------------------------------------------------
  // 时间（Unix 秒 + UTC+8）
  // ---------------------------------------------------------------------------

  function normalizeNumericTimestamp(value) {
    if (!Number.isFinite(value) || value <= 0) return 0;
    const seconds = value > 1e11 ? value / 1000 : value;
    return Math.max(0, Math.floor(seconds));
  }

  function parseTimestamp(value) {
    if (value === undefined || value === null || value === '') return 0;
    if (typeof value === 'number') return normalizeNumericTimestamp(value);
    if (value instanceof Date) {
      const ms = value.getTime();
      return Number.isFinite(ms) && ms > 0 ? Math.floor(ms / 1000) : 0;
    }
    if (typeof value !== 'string') return 0;
    const raw = value.trim();
    if (!raw) return 0;
    if (/^\d+(?:\.\d+)?$/.test(raw)) return normalizeNumericTimestamp(Number(raw));
    // YYYY-MM-DD / YYYY/MM/DD（可带 HH:mm[:ss]）按 UTC+8 墙上时间解释
    let m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?$/.exec(raw);
    if (!m) {
      // YYYY年M月D日（可带 HH:mm[:ss]）
      m = /^(\d{4})年(\d{1,2})月(\d{1,2})日(?:\s*(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?$/.exec(raw);
    }
    if (m) {
      const y = Number(m[1]);
      const mo = Number(m[2]);
      const d = Number(m[3]);
      const h = Number(m[4] || 0);
      const mi = Number(m[5] || 0);
      const sec = Number(m[6] || 0);
      const ms = Date.UTC(y, mo - 1, d, h - 8, mi, sec);
      if (Number.isFinite(ms)) {
        const ts = Math.floor(ms / 1000);
        return ts > 0 ? ts : 0;
      }
      return 0;
    }
    // 其他可由 Date.parse 解析的字符串：按 UTC 解析（不依赖本机时区偏移）
    const ms = Date.parse(raw);
    if (Number.isFinite(ms) && ms > 0) return Math.floor(ms / 1000);
    return 0;
  }

  /** 多个时间候选：数值/纯数字时间戳优先，其次展示字符串；取第一个有效值 */
  function pickTimestamp(candidates) {
    const list = Array.isArray(candidates) ? candidates : [];
    const numeric = [];
    const strings = [];
    for (const c of list) {
      if (c === undefined || c === null || c === '') continue;
      if (typeof c === 'number' || (typeof c === 'string' && /^\d+(?:\.\d+)?$/.test(c.trim()))) {
        numeric.push(c);
      } else {
        strings.push(c);
      }
    }
    for (const c of numeric.concat(strings)) {
      const ts = parseTimestamp(c);
      if (ts > 0) return ts;
    }
    return 0;
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  /** Unix 秒按 UTC+8 格式化为 YYYY-MM-DD HH:mm:ss；0/非法返回 '' */
  function formatTime(value) {
    const ts = typeof value === 'number' ? value : parseTimestamp(value);
    if (!Number.isFinite(ts) || ts <= 0) return '';
    const d = new Date((Math.floor(ts) + 8 * 3600) * 1000);
    const y = String(d.getUTCFullYear()).padStart(4, '0');
    return `${y}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}`;
  }

  /** 年份分片键：UTC+8 年份；0/非法归 "0000" */
  function yearKey(value) {
    const ts = typeof value === 'number' ? value : parseTimestamp(value);
    if (!Number.isFinite(ts) || ts <= 0) return '0000';
    const d = new Date((Math.floor(ts) + 8 * 3600) * 1000);
    return String(d.getUTCFullYear()).padStart(4, '0');
  }

  // ---------------------------------------------------------------------------
  // 文本 / HTML
  // ---------------------------------------------------------------------------

  function decodeHtmlEntities(value) {
    return text(value)
      .replace(/&nbsp;/gi, ' ')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#0*39;/g, "'")
      .replace(/&apos;/gi, "'")
      .replace(/&amp;/gi, '&')
      .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
        const cp = parseInt(hex, 16);
        return Number.isFinite(cp) ? String.fromCodePoint(cp) : _m;
      })
      .replace(/&#(\d+);/g, (_m, dec) => {
        const cp = parseInt(dec, 10);
        return Number.isFinite(cp) ? String.fromCodePoint(cp) : _m;
      });
  }

  function htmlToText(html) {
    return decodeHtmlEntities(
      text(html)
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<[^>]+>/g, '')
    )
      .replace(/\s+/g, ' ')
      .trim();
  }

  /** 纯文本摘要，最多 max 个 Unicode 码点（默认 120） */
  function summaryText(value, max) {
    const limit = Number(max) > 0 ? Math.floor(Number(max)) : 120;
    const raw = text(value);
    const plain = /<[^>]+>/.test(raw) || /&[a-z#0-9]+;/i.test(raw) ? htmlToText(raw) : decodeHtmlEntities(raw).replace(/\s+/g, ' ').trim();
    const chars = Array.from(plain);
    if (chars.length <= limit) return plain;
    if (limit <= 1) return '…';
    return chars.slice(0, limit - 1).join('') + '…';
  }

  function decodeBase64Utf8(value) {
    const raw = text(value);
    if (!raw) return '';
    try {
      if (typeof Buffer === 'function' && typeof Buffer.from === 'function') {
        return Buffer.from(raw, 'base64').toString('utf8');
      }
    } catch (_) {
      /* fall through to pure JS decoder */
    }
    const compact = raw.replace(/\s+/g, '');
    if (!compact) return '';
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    const bytes = [];
    let acc = 0;
    let bits = 0;
    for (let i = 0; i < compact.length; i++) {
      const ch = compact[i];
      if (ch === '=') break;
      const idx = alphabet.indexOf(ch);
      if (idx < 0) continue;
      acc = (acc << 6) | idx;
      bits += 6;
      if (bits >= 8) {
        bits -= 8;
        bytes.push((acc >> bits) & 0xff);
        acc &= bits > 0 ? (1 << bits) - 1 : 0;
      }
    }
    // UTF-8 字节流解码（不依赖 TextDecoder）
    let out = '';
    for (let i = 0; i < bytes.length; ) {
      const b0 = bytes[i++];
      if (b0 < 0x80) {
        out += String.fromCharCode(b0);
        continue;
      }
      if ((b0 & 0xe0) === 0xc0 && i < bytes.length) {
        const b1 = bytes[i++];
        out += String.fromCharCode(((b0 & 0x1f) << 6) | (b1 & 0x3f));
        continue;
      }
      if ((b0 & 0xf0) === 0xe0 && i + 1 < bytes.length) {
        const b1 = bytes[i++];
        const b2 = bytes[i++];
        out += String.fromCharCode(((b0 & 0x0f) << 12) | ((b1 & 0x3f) << 6) | (b2 & 0x3f));
        continue;
      }
      if ((b0 & 0xf8) === 0xf0 && i + 2 < bytes.length) {
        const b1 = bytes[i++];
        const b2 = bytes[i++];
        const b3 = bytes[i++];
        const cp = ((b0 & 0x07) << 18) | ((b1 & 0x3f) << 12) | ((b2 & 0x3f) << 6) | (b3 & 0x3f);
        if (cp <= 0x10ffff) out += String.fromCodePoint(cp);
        continue;
      }
      out += '\uFFFD';
    }
    return out;
  }

  function decodeMaybeBase64Html(value) {
    const s = text(value);
    if (!s) return '';
    if (s.indexOf('<') !== -1 || /&[a-z#0-9]+;/i.test(s)) return s;
    const compact = s.replace(/\s+/g, '');
    if (compact.length >= 4 && compact.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(compact)) {
      const decoded = decodeBase64Utf8(compact);
      if (decoded) return decoded;
    }
    return s;
  }

  // ---------------------------------------------------------------------------
  // 文档注册表 / 路径
  // ---------------------------------------------------------------------------

  function moduleInfo(moduleName) {
    if (MODULE_INFO[moduleName]) return MODULE_INFO[moduleName];
    const lower = text(moduleName).toLowerCase();
    for (const name of Object.keys(MODULE_INFO)) {
      if (MODULE_INFO[name].key === lower) return MODULE_INFO[name];
    }
    return { dir: text(moduleName), key: lower };
  }

  function dirForModule(moduleName) {
    return moduleInfo(moduleName).dir;
  }

  function moduleKey(moduleName) {
    return moduleInfo(moduleName).key;
  }

  function indexDocKey(moduleName) {
    return `${moduleKey(moduleName)}.index`;
  }

  function yearDocKey(moduleName, year) {
    return `${moduleKey(moduleName)}.year.${text(year)}`;
  }

  function albumDocKey(albumId) {
    return `photos.album.${text(albumId)}`;
  }

  function encodeAlbumId(albumId) {
    return encodeURIComponent(text(albumId)).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  }

  function indexDocPath(moduleName) {
    return `${dirForModule(moduleName)}/data/index.js`;
  }

  function yearDocPath(moduleName, year) {
    return `${dirForModule(moduleName)}/data/year-${text(year)}.js`;
  }

  function albumDocPath(albumId) {
    return `Albums/data/album-${encodeAlbumId(albumId)}.js`;
  }

  function boardsAuthorDocKey() {
    return 'boards.author';
  }

  function boardsAuthorDocPath() {
    return 'Boards/data/author.js';
  }

  function deletedMessagesDocKey() {
    return 'messages.deleted';
  }

  function deletedMessagesDocPath() {
    return 'Messages/data/deleted.js';
  }

  function manifestPath() {
    return MANIFEST_PATH;
  }

  function docPath(docKey) {
    const key = text(docKey);
    if (key === 'boards.author') return boardsAuthorDocPath();
    if (key === 'messages.deleted') return deletedMessagesDocPath();
    if (key.indexOf('photos.album.') === 0) return albumDocPath(key.slice('photos.album.'.length));
    let m = /^([a-z]+)\.year\.([^.]+)$/.exec(key);
    if (m) return yearDocPath(m[1], m[2]);
    m = /^([a-z]+)\.index$/.exec(key);
    if (m) return indexDocPath(m[1]);
    return '';
  }

  function serializeManifest(manifest) {
    return `window.QZ_ARCHIVE = ${JSON.stringify(manifest)};`;
  }

  function serializeDoc(docKey, value) {
    return `(window.QZ_ARCHIVE_DATA = window.QZ_ARCHIVE_DATA || {})[${JSON.stringify(text(docKey))}] = ${JSON.stringify(value)};`;
  }

  function parseManifestScript(source) {
    const raw = text(source);
    const match = /^\s*window\.QZ_ARCHIVE\s*=\s*([\s\S]*?);?\s*$/.exec(raw);
    if (!match) return null;
    let payload = match[1].trim();
    if (payload.endsWith(';')) payload = payload.slice(0, -1).trim();
    try {
      return JSON.parse(payload);
    } catch (_) {
      return null;
    }
  }

  function isV2Manifest(manifest) {
    return !!manifest && manifest.schema === SCHEMA && manifest.schemaVersion === SCHEMA_VERSION;
  }

  // ---------------------------------------------------------------------------
  // 媒体 / 本地路径
  // ---------------------------------------------------------------------------

  const MIME_SUFFIX_MAP = {
    'image/jpeg': 'jpeg',
    'image/jpg': 'jpeg',
    'image/pjpeg': 'jpeg',
    'image/png': 'png',
    'image/gif': 'gif',
    'image/webp': 'webp',
    'image/bmp': 'bmp',
    'image/x-icon': 'ico',
    'image/vnd.microsoft.icon': 'ico',
    'image/svg+xml': 'svg',
    'image/avif': 'avif',
    'image/heic': 'heic',
    'video/mp4': 'mp4',
    'video/x-m4v': 'mp4',
    'video/quicktime': 'mov',
    'video/x-msvideo': 'avi',
    'video/webm': 'webm',
    'video/3gpp': '3gp',
    'audio/mpeg': 'mp3',
    'audio/mp3': 'mp3',
    'audio/amr': 'amr',
    'audio/wav': 'wav',
    'audio/x-wav': 'wav',
    'audio/mp4': 'm4a',
    'audio/x-m4a': 'm4a',
    'audio/ogg': 'ogg',
    'application/zip': 'zip',
    'application/x-javascript': 'js',
    'application/javascript': 'js',
    'text/javascript': 'js',
    'application/json': 'json',
    'text/plain': 'txt',
    'text/html': 'html',
    'text/css': 'css',
  };

  function mimeToExt(mainType, subType) {
    const key = `${text(mainType).toLowerCase()}/${text(subType).toLowerCase()}`;
    if (MIME_SUFFIX_MAP[key]) return MIME_SUFFIX_MAP[key];
    let sub = text(subType).toLowerCase().split(';')[0].split('+')[0].replace(/^x-/, '');
    if (sub === 'pjpeg' || sub === 'jpg') sub = 'jpeg';
    if (sub === 'plain') sub = 'txt';
    if (!/^[a-z0-9]+$/.test(sub)) return 'bin';
    return sub;
  }

  function isRemoteUrl(value) {
    const s = text(value).trim();
    return /^(?:https?:)?\/\//i.test(s) || /^data:/i.test(s);
  }

  const MIME_PATH_RE = /\.(image|video|audio|application|text)\/([a-z0-9.+-]+)$/i;

  /**
   * 归一化本地路径为档案根相对 POSIX 路径
   * @param {string} rawPath
   * @param {{ module?: string, prefix?: string, defaultRoot?: string, resolvePath?: (candidate: string) => string|boolean|null|undefined }} [options]
   */
  function normalizeLocalPath(rawPath, options) {
    const opts = options && typeof options === 'object' ? options : {};
    let p = text(rawPath).trim();
    if (!p) return '';
    if (isRemoteUrl(p)) return '';
    p = p.replace(/\\/g, '/');
    // 去掉历史相对前缀（MarkDown 模式的 ../images/xxx）
    while (/^\.\.?\//.test(p)) p = p.replace(/^\.\.?\//, '');
    p = p.replace(/^\/+/, '').replace(/\/+/g, '/');

    let prefix = '';
    if (opts.prefix !== undefined) prefix = text(opts.prefix);
    else if (opts.module) prefix = dirForModule(opts.module);
    else if (opts.defaultRoot) prefix = text(opts.defaultRoot);
    prefix = prefix.replace(/^\/+|\/+$/g, '');

    const firstSlash = p.indexOf('/');
    const first = firstSlash === -1 ? p : p.slice(0, firstSlash);
    if (TOP_DIRS.indexOf(first) !== -1) {
      if (first === 'Photos') p = 'Albums/' + p.slice('Photos/'.length);
    } else if (prefix) {
      p = prefix + '/' + p;
    }

    const parts = [];
    for (const seg of p.split('/')) {
      if (!seg || seg === '.') continue;
      if (seg === '..') {
        if (parts.length > 1) parts.pop();
        continue;
      }
      parts.push(seg);
    }
    p = parts.join('/');
    if (!p) return '';

    let normalized = p;
    let bare = p;
    const mimeMatch = MIME_PATH_RE.exec(p);
    if (mimeMatch) {
      const ext = mimeToExt(mimeMatch[1], mimeMatch[2]);
      normalized = p.replace(MIME_PATH_RE, `.${ext}`);
      bare = p.replace(MIME_PATH_RE, '');
    }

    if (typeof opts.resolvePath === 'function') {
      const candidates = [];
      const push = (c) => {
        if (c && candidates.indexOf(c) === -1) candidates.push(c);
      };
      push(p);
      if (normalized !== p) push(normalized);
      if (bare !== p) push(bare);
      for (const candidate of candidates) {
        let hit;
        try {
          hit = opts.resolvePath(candidate);
        } catch (_) {
          hit = null;
        }
        if (!hit) continue;
        if (typeof hit === 'string') return hit.replace(/\\/g, '/').replace(/^\/+/, '');
        return candidate;
      }
    }
    return normalized;
  }

  function mediaRef(localPath, url, options) {
    const opts = options && typeof options === 'object' ? options : {};
    let finalPath = '';
    let finalUrl = '';
    if (localPath !== undefined && localPath !== null && String(localPath).trim() !== '') {
      const localRaw = String(localPath).trim();
      if (isRemoteUrl(localRaw)) {
        finalUrl = localRaw;
      } else {
        finalPath = normalizeLocalPath(localRaw, opts);
      }
    }
    if (url !== undefined && url !== null && String(url).trim() !== '') {
      const urlRaw = String(url).trim();
      if (isRemoteUrl(urlRaw)) {
        if (!finalUrl) finalUrl = urlRaw;
      } else if (!finalPath) {
        finalPath = normalizeLocalPath(urlRaw, opts);
      }
    }
    if (!finalPath && !finalUrl) return null;
    const out = {};
    if (finalPath) out.path = finalPath;
    if (finalUrl) out.url = finalUrl;
    return out;
  }

  const DEFAULT_MEDIA_LOCAL_FIELDS = ['path', 'custom_filepath', 'localPath', 'filepath'];
  const DEFAULT_MEDIA_URL_FIELDS = ['url', 'custom_url', 'o_url', 'hd_url', 'b_url', 's_url', 'url3', 'url2', 'url1', 'smallurl', 'pic_url', 'preview_img', 'pre'];

  function normalizeMediaItem(raw, options) {
    const opts = options && typeof options === 'object' ? options : {};
    if (raw === undefined || raw === null) return null;
    if (typeof raw === 'string' || typeof raw === 'number') return mediaRef(String(raw), '', opts);
    if (!isObject(raw)) return null;

    const localFields = Array.isArray(opts.localFields) ? opts.localFields : DEFAULT_MEDIA_LOCAL_FIELDS;
    const urlFields = Array.isArray(opts.urlFields) ? opts.urlFields : DEFAULT_MEDIA_URL_FIELDS;

    let local = '';
    let remoteFromLocal = '';
    for (const field of localFields) {
      const v = raw[field];
      if (v === undefined || v === null || String(v).trim() === '') continue;
      const s = String(v).trim();
      if (isRemoteUrl(s)) {
        if (!remoteFromLocal) remoteFromLocal = s;
      } else {
        local = s;
        break;
      }
    }

    let remote = '';
    for (const field of urlFields) {
      const v = raw[field];
      if (v === undefined || v === null) continue;
      const s = String(v).trim();
      if (!s) continue;
      if (isRemoteUrl(s)) {
        remote = s;
        break;
      }
    }
    if (!remote && !local && remoteFromLocal) remote = remoteFromLocal;
    if (!remote && !local) {
      for (const field of urlFields) {
        const v = raw[field];
        if (v === undefined || v === null || String(v).trim() === '') continue;
        const s = String(v).trim();
        if (!isRemoteUrl(s)) {
          local = s;
          break;
        }
      }
    }
    return mediaRef(local, remote, opts);
  }

  function normalizeMediaList(list, options) {
    if (!Array.isArray(list)) return [];
    const out = [];
    for (const item of list) {
      const ref = normalizeMediaItem(item, options);
      if (ref) out.push(ref);
    }
    return out;
  }

  function normalizeMediaRef(source, options) {
    return normalizeMediaItem(source, options);
  }

  /**
   * 重写 HTML 中本地相对资源引用（src/href/poster）为档案根相对路径
   */
  function rewriteHtmlLocalPaths(html, options) {
    const rawHtml = text(html);
    if (!rawHtml) return '';
    const opts = options && typeof options === 'object' ? options : {};
    return rawHtml.replace(/\b(src|href|poster)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gi, (whole, attr, dq, sq, uq) => {
      const value = dq !== undefined ? dq : sq !== undefined ? sq : uq;
      if (!value) return whole;
      const trimmed = value.trim();
      if (!trimmed) return whole;
      if (isRemoteUrl(trimmed) || trimmed.startsWith('#') || /^(?:javascript|mailto|tel|blob):/i.test(trimmed)) return whole;
      if (trimmed.startsWith('/') || /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) return whole;
      const isImages = /(^|\/)images\//i.test(trimmed) || /^\.?\.?\/images\//i.test(trimmed);
      const isModulePath = /^(?:\.\/)?(?:Common|Messages|Blogs|Diaries|Albums|Videos|Boards|Favorites|Shares|Visitors|Friends)\//.test(trimmed);
      if (!isImages && !isModulePath) return whole;
      const resolved = normalizeLocalPath(trimmed, opts);
      if (!resolved) return whole;
      if (dq !== undefined) return `${attr}="${resolved}"`;
      if (sq !== undefined) return `${attr}='${resolved}'`;
      return `${attr}=${resolved}`;
    });
  }

  // ---------------------------------------------------------------------------
  // 通用人物 / 评论 / 多媒体类型
  // ---------------------------------------------------------------------------

  function personAvatar(raw, uin, opts) {
    const o = opts && typeof opts === 'object' ? opts : {};
    const rawObj = isObject(raw) ? raw : {};
    const existing = isObject(rawObj.avatar) ? rawObj.avatar : null;

    if (existing && !o.rebuildAvatar) {
      const ref = normalizeMediaItem(existing, o);
      if (ref) {
        if (!ref.url && uin) ref.url = qzoneAvatarUrl(uin, o.avatarSize);
        return ref;
      }
    }

    let local = '';
    if (existing && existing.path && !isRemoteUrl(existing.path)) local = existing.path;
    if (!local) {
      const candidates = [o.localAvatar, rawObj.custom_avatar];
      for (const c of candidates) {
        if (c === undefined || c === null || String(c).trim() === '') continue;
        if (isRemoteUrl(c)) continue;
        local = String(c);
        break;
      }
    }
    if (!local && uin && typeof o.resolvePath === 'function') {
      const candidate = `Common/images/${uin}`;
      let hit;
      try {
        hit = o.resolvePath(candidate);
      } catch (_) {
        hit = null;
      }
      if (hit) local = typeof hit === 'string' ? hit : candidate;
    }
    if (local) {
      local = normalizeLocalPath(local, {
        defaultRoot: 'Common',
        resolvePath: o.resolvePath,
      });
    }

    let url = '';
    if (existing && existing.url) url = text(existing.url);
    if (!url) url = pickAvatarUrl(rawObj);
    if (!url && uin) url = qzoneAvatarUrl(uin, o.avatarSize);

    return mediaRef(local, url, o);
  }

  function normalizePerson(raw, options) {
    const opts = options && typeof options === 'object' ? options : {};
    if (raw === undefined || raw === null) return { uin: '', name: '' };
    if (typeof raw === 'string' || typeof raw === 'number') {
      const uin = cleanUin(raw);
      const out = { uin, name: opts.name !== undefined ? text(opts.name) : '' };
      const avatar = personAvatar({}, uin, opts);
      if (avatar) out.avatar = avatar;
      return out;
    }
    const rawObj = isObject(raw) ? raw : {};
    const uin = opts.uin !== undefined ? cleanUin(opts.uin) : cleanUin(personUin(rawObj));
    const name = opts.name !== undefined ? text(opts.name) : personName(rawObj);
    const out = { uin, name };
    const avatar = personAvatar(rawObj, uin, opts);
    if (avatar) out.avatar = avatar;
    return out;
  }

  function normalizePeople(list, options) {
    if (!Array.isArray(list)) return [];
    const out = [];
    for (const item of list) {
      if (item === undefined || item === null) continue;
      const person = normalizePerson(item, options);
      if (!person.uin && !person.name) continue;
      out.push(person);
    }
    return out;
  }

  function normalizePersonVisit(raw, options) {
    const opts = options && typeof options === 'object' ? options : {};
    if (!isObject(raw)) {
      return { person: normalizePerson({}, opts), visitedAt: 0 };
    }
    const person = isObject(raw.person)
      ? normalizePerson(raw.person, opts)
      : normalizePerson(raw, opts);
    const visitedAt = pickTimestamp([raw.visitedAt, raw.time, raw.vtime, raw.visitTime]);
    return { person, visitedAt };
  }

  function normalizePersonVisits(list, options) {
    if (!Array.isArray(list)) return [];
    const out = [];
    for (const item of list) {
      if (!isObject(item)) continue;
      out.push(normalizePersonVisit(item, options));
    }
    return out;
  }

  function normalizeComment(raw, options) {
    const opts = options && typeof options === 'object' ? options : {};
    if (!isObject(raw)) {
      return {
        id: '',
        author: normalizePerson({}, opts),
        content: '',
        createdAt: 0,
        images: [],
        replies: [],
      };
    }
    let author;
    if (isObject(raw.author)) {
      author = normalizePerson(raw.author, opts);
    } else {
      const ca = typeof QZoneFields.commentAuthor === 'function' ? QZoneFields.commentAuthor(raw) : { uin: personUin(raw), name: personName(raw) };
      author = normalizePerson(raw, {
        ...opts,
        uin: ca.uin,
        name: ca.name || personName(raw),
      });
    }
    const id = text(
      firstNonEmpty(
        raw.id,
        raw.tid,
        raw.commentId,
        raw.comment_id
      )
    );
    const content = text(raw.content);
    const createdAt = pickTimestamp([
      raw.createdAt,
      raw.create_time,
      raw.postTime,
      raw.post_time,
      raw.custom_create_time,
      raw.createTime2,
      raw.createTime,
      raw.time,
    ]);
    const images = normalizeMediaList(
      Array.isArray(raw.images) && !Array.isArray(raw.pic) ? raw.images : raw.pic || raw.images || raw.picture || [],
      opts
    );
    const repliesRaw = raw.replies || raw.list_3 || raw.replyList || raw.reply_list || raw.replyList || [];
    return {
      id,
      author,
      content,
      createdAt,
      images,
      replies: normalizeComments(repliesRaw, opts),
    };
  }

  function normalizeComments(list, options) {
    if (!Array.isArray(list)) return [];
    const out = [];
    for (const item of list) {
      if (!isObject(item)) continue;
      out.push(normalizeComment(item, options));
    }
    return out;
  }

  function normalizeVideoRef(raw, options) {
    const opts = options && typeof options === 'object' ? options : {};
    if (!isObject(raw)) return { id: '', title: '' };
    const id = text(firstNonEmpty(raw.id, raw.video_id, raw.vid, raw.videoId));
    const title = text(firstNonEmpty(raw.title, raw.name, raw.video_title));
    let source = null;
    if (isObject(raw.source)) {
      source = normalizeMediaItem(raw.source, opts);
    }
    if (!source) {
      const local = firstNonEmpty(
        raw.localPath,
        raw.path,
        raw.custom_filepath,
        raw.video_filepath
      );
      const remote = firstNonEmpty(
        raw.video_url,
        raw.download_url,
        raw.hls_url,
        raw.h265url,
        raw.custom_url,
        raw.play_url,
        raw.url,
        raw.url3,
        raw.url2,
        raw.url1
      );
      source = mediaRef(local, remote, opts);
    }
    let cover = null;
    if (isObject(raw.cover)) {
      cover = normalizeMediaItem(raw.cover, opts);
    }
    if (!cover) {
      cover = normalizeMediaItem(raw, {
        ...opts,
        localFields: ['coverPath', 'custom_pre_filepath', 'preview_filepath', 'pre_filepath'],
        urlFields: ['coverUrl', 'custom_pre_url', 'preview_img', 'pic_url', 'pre', 'cover_url', 'coverUrl'],
      });
    }
    const out = { id, title };
    if (source) out.source = source;
    if (cover) out.cover = cover;
    return out;
  }

  function normalizeVideoRefs(list, options) {
    if (!Array.isArray(list)) return [];
    const out = [];
    for (const item of list) {
      if (!isObject(item)) continue;
      out.push(normalizeVideoRef(item, options));
    }
    return out;
  }

  function looksLikeAudioPath(value) {
    return /\.(mp3|m4a|aac|wav|ogg|flac|amr|opus|wma|ape)(?:[?#]|$)/i.test(text(value));
  }

  function normalizeAudioRef(raw, options) {
    const opts = options && typeof options === 'object' ? options : {};
    if (!isObject(raw)) return { title: '', source: undefined, cover: undefined };
    const title = text(firstNonEmpty(raw.title, raw.custom_filename, raw.filename, raw.name, raw.music_name, raw.song_name));
    let source = null;
    if (isObject(raw.source)) {
      source = normalizeMediaItem(raw.source, opts);
    }
    if (!source) {
      let local = firstNonEmpty(raw.localPath, raw.path);
      if (!local && raw.custom_filepath && looksLikeAudioPath(raw.custom_filepath)) local = raw.custom_filepath;
      if (local && !looksLikeAudioPath(local) && isRemoteUrl(local)) local = '';
      const remote = firstNonEmpty(raw.play_url, raw.music_url, raw.url, raw.custom_url, raw.src, raw.audio_url);
      source = mediaRef(!looksLikeAudioPath(local) ? '' : local, remote, opts);
    }
    let cover = null;
    if (isObject(raw.cover)) {
      cover = normalizeMediaItem(raw.cover, opts);
    }
    if (!cover) {
      let coverLocal = firstNonEmpty(raw.custom_pre_filepath, raw.cover_path, raw.cover_filepath);
      if (!coverLocal && raw.custom_filepath && !looksLikeAudioPath(raw.custom_filepath)) coverLocal = raw.custom_filepath;
      const coverUrl = firstNonEmpty(raw.preview_img, raw.custom_pre_url, raw.coverUrl, raw.cover_url, raw.pic_url);
      cover = mediaRef(coverLocal || coverUrl, '', opts);
      if (cover && !cover.url && isRemoteUrl(coverUrl)) cover.url = coverUrl;
    }
    const out = { title };
    if (source) out.source = source;
    if (cover) out.cover = cover;
    return out;
  }

  function normalizeAudioRefs(list, options) {
    if (!Array.isArray(list)) return [];
    const out = [];
    for (const item of list) {
      if (!isObject(item)) continue;
      out.push(normalizeAudioRef(item, options));
    }
    return out;
  }

  // ---------------------------------------------------------------------------
  // 模块归一器
  // ---------------------------------------------------------------------------

  // ---------- Messages ----------

  function messageImagesAndVideos(raw, opts) {
    const images = [];
    const videos = [];
    const seenVideo = new Set();

    const addVideo = (video) => {
      const sourceKey = (video.source && (video.source.path || video.source.url)) || '';
      const key = video.id ? `id:${video.id}` : `src:${sourceKey}`;
      if ((video.id || sourceKey) && seenVideo.has(key)) return;
      seenVideo.add(key);
      videos.push(video);
    };

    for (const video of normalizeVideoRefs(raw.custom_videos || raw.videos || [], opts)) addVideo(video);

    const rawImages = raw.custom_images || raw.pic || raw.pic_list || raw.images || [];
    for (const item of Array.isArray(rawImages) ? rawImages : []) {
      if (!isObject(item)) continue;
      if (item.is_video && item.video_info) {
        const merged = Object.assign({}, item, item.video_info);
        addVideo(normalizeVideoRef(merged, opts));
      } else {
        const ref = normalizeMediaItem(item, opts);
        if (ref) images.push(ref);
      }
    }
    return { images, videos };
  }

  function normalizeMessage(raw, options) {
    const opts = options && typeof options === 'object' ? options : {};
    const o = { ...opts, module: opts.module || 'Messages' };
    if (!isObject(raw)) raw = {};

    const author = isObject(raw.author)
      ? normalizePerson(raw.author, o)
      : normalizePerson(raw, o);

    const content = text(
      raw.custom_content !== undefined && raw.custom_content !== null && raw.custom_content !== ''
        ? raw.custom_content
        : raw.content !== undefined && raw.content !== null
          ? raw.content
          : ''
    );
    const createdAt = pickTimestamp([raw.created_time, raw.createdAt, raw.custom_create_time, raw.createTime]);
    const source = text(firstNonEmpty(raw.source_name, raw.source));

    const lbs = isObject(raw.lbs) ? raw.lbs : null;
    let location;
    if (lbs) {
      const name = text(firstNonEmpty(lbs.name, lbs.idname));
      const hasX = lbs.pos_x !== undefined && lbs.pos_x !== null && lbs.pos_x !== '' && Number.isFinite(Number(lbs.pos_x));
      const hasY = lbs.pos_y !== undefined && lbs.pos_y !== null && lbs.pos_y !== '' && Number.isFinite(Number(lbs.pos_y));
      if (name || hasX || hasY) {
        location = { name };
        if (hasX) location.x = Number(lbs.pos_x);
        if (hasY) location.y = Number(lbs.pos_y);
      }
    }

    const { images, videos } = messageImagesAndVideos(raw, o);
    const voices = normalizeMediaList(raw.custom_voices || raw.voices || [], o);
    const audios = normalizeMediaList(raw.custom_audios || raw.audios || [], o);
    const magics = normalizeMediaList(raw.custom_magics || raw.magics || [], o);

    let repost;
    if (isObject(raw.repost)) {
      const r = raw.repost;
      repost = {
        id: text(r.id),
        author: normalizePerson(isObject(r.author) ? r.author : { uin: r.uin, name: r.name || r.nickname || r.nick }, o),
        content: text(r.content),
      };
    } else if (raw.rt_tid || raw.rt_uin || raw.rt_uinname || (isObject(raw.rt_con) && raw.rt_con.content)) {
      const rtCon = isObject(raw.rt_con) ? raw.rt_con : {};
      repost = {
        id: text(raw.rt_tid),
        author: normalizePerson(
          { uin: raw.rt_uin, name: raw.rt_uinname, nickname: raw.rt_uinname },
          { ...o, name: text(raw.rt_uinname) }
        ),
        content: text(rtCon.content),
      };
    }

    const comments = normalizeComments(raw.custom_comments || raw.comments || raw.commentlist || [], o);
    const likes = normalizePeople(raw.likes || (isObject(raw.like) ? raw.like.list : []) || [], o);

    const commentTotal = Math.max(
      toInt(firstNonEmpty(raw.commenttotal, raw.commentCount, raw.cmtnum), 0),
      comments.length
    );
    const likeTotal = Math.max(
      toInt(firstNonEmpty(raw.likeTotal, raw.likeCount, raw.like && raw.like.total), 0),
      likes.length
    );

    const cv = isObject(raw.custom_visitor)
      ? raw.custom_visitor
      : isObject(raw.recentVisitorsSource)
        ? raw.recentVisitorsSource
        : null;
    const recentVisitors = cv
      ? normalizePersonVisits(cv.list || [], o)
      : normalizePersonVisits(raw.recentVisitors || [], o);
    const recentVisitorCount = toInt(
      firstNonEmpty(cv && cv.totalNum, cv && cv.viewCount, raw.recentVisitorCount, recentVisitors.length),
      recentVisitors.length
    );

    const out = {
      id: text(firstNonEmpty(raw.id, raw.tid)),
      author,
      content,
      summary: summaryText(content),
      createdAt,
      source,
    };
    if (location) out.location = location;
    out.images = images;
    out.videos = videos;
    out.voices = voices;
    out.audios = audios;
    out.magics = magics;
    if (repost) out.repost = repost;
    out.comments = comments;
    out.likes = likes;
    out.commentCount = commentTotal;
    out.likeCount = likeTotal;
    out.recentVisitorCount = recentVisitorCount;
    out.recentVisitors = recentVisitors;
    if (raw.deleted === true) out.deleted = true;
    return out;
  }

  function normalizeMessages(list, options) {
    if (!Array.isArray(list)) return [];
    const out = [];
    for (const item of list) {
      if (!isObject(item)) continue;
      out.push(normalizeMessage(item, options));
    }
    return out;
  }

  function messageIndexFrom(message) {
    const images = Array.isArray(message.images) ? message.images : [];
    const videos = Array.isArray(message.videos) ? message.videos : [];
    return {
      id: text(message.id),
      createdAt: toInt(message.createdAt, 0),
      summary: text(message.summary),
      imageCount: images.length,
      videoCount: videos.length,
      thumbs: images.slice(0, 4).map((m) => ({ ...m })),
      commentCount: toInt(message.commentCount, 0),
      likeCount: toInt(message.likeCount, 0),
    };
  }

  function messagesIndexFrom(messages) {
    return (Array.isArray(messages) ? messages : []).map(messageIndexFrom);
  }

  // ---------- Blogs / Diaries ----------

  function articleHtml(raw, opts) {
    if (raw.contentHtml !== undefined && raw.contentHtml !== null && raw.contentHtml !== '') {
      return rewriteHtmlLocalPaths(text(raw.contentHtml), opts);
    }
    const source = firstNonEmpty(raw.custom_html, raw.html);
    if (!source) return '';
    const decoded = decodeMaybeBase64Html(source);
    return rewriteHtmlLocalPaths(decoded, opts);
  }

  function normalizeArticle(raw, options) {
    const opts = options && typeof options === 'object' ? options : {};
    const o = { ...opts, module: opts.module || 'Blogs' };
    if (!isObject(raw)) raw = {};

    const id = text(firstNonEmpty(raw.id, raw.blogId, raw.blogid));
    const title = text(firstNonEmpty(raw.custom_title, raw.title));
    const category = text(firstNonEmpty(raw.category, raw.cate));
    const createdAt = pickTimestamp([raw.pubtime, raw.pubTime, raw.createdAt]);
    const contentHtml = articleHtml(raw, o);
    const summary = summaryText(contentHtml || firstNonEmpty(raw.summary, raw.abstract, raw.desc), 120);
    const images = normalizeMediaList(
      raw.images !== undefined && !Array.isArray(raw.img) ? raw.images : raw.img || raw.images || [],
      o
    );
    const comments = normalizeComments(raw.comments || [], o);
    const likes = normalizePeople(raw.likes || (isObject(raw.like) ? raw.like.list : []) || [], o);
    const commentCount = Math.max(
      toInt(firstNonEmpty(raw.replynum, raw.commentNum, raw.commentCount), 0),
      comments.length
    );
    const likeCount = Math.max(
      toInt(firstNonEmpty(raw.likeTotal, raw.likeCount, raw.like && raw.like.total), 0),
      likes.length
    );
    return {
      id,
      title,
      category,
      summary,
      createdAt,
      contentHtml,
      images,
      comments,
      likes,
      commentCount,
      likeCount,
    };
  }

  function normalizeArticles(list, options) {
    if (!Array.isArray(list)) return [];
    const out = [];
    for (const item of list) {
      if (!isObject(item)) continue;
      out.push(normalizeArticle(item, options));
    }
    return out;
  }

  function articleIndexFrom(article) {
    const contentHtml = text(article.contentHtml);
    const images = Array.isArray(article.images) ? article.images : [];
    return {
      id: text(article.id),
      title: text(article.title),
      category: text(article.category),
      summary: text(article.summary),
      createdAt: toInt(article.createdAt, 0),
      hasContent: contentHtml.length > 0,
      hasImages: images.length > 0 || /<img\b/i.test(contentHtml),
      commentCount: toInt(article.commentCount, 0),
      likeCount: toInt(article.likeCount, 0),
    };
  }

  function articlesIndexFrom(articles) {
    return (Array.isArray(articles) ? articles : []).map(articleIndexFrom);
  }

  // ---------- Photos / Albums ----------

  function normalizePhoto(raw, options) {
    const opts = options && typeof options === 'object' ? options : {};
    const o = { ...opts, module: opts.module || 'Photos' };
    if (!isObject(raw)) raw = {};

    const id = text(firstNonEmpty(raw.id, raw.photoId, raw.picKey, raw.lloc, raw.uniKey));
    const name = text(firstNonEmpty(raw.name, raw.title));
    const description = text(firstNonEmpty(raw.description, raw.desc));
    const createdAt = pickTimestamp([raw.createdAt, raw.uploadTime, raw.uploadtime]);
    const takenAt = pickTimestamp([raw.takenAt, raw.shootTime, raw.rawshoottime]);
    const videoInfo = isObject(raw.video_info) ? raw.video_info : null;
    const isVideo = typeof raw.isVideo === 'boolean'
      ? raw.isVideo
      : raw.is_video === true || !!videoInfo;

    let source = null;
    if (isObject(raw.source)) {
      source = normalizeMediaItem(raw.source, o);
    }
    if (!source) {
      const local = firstNonEmpty(raw.path, raw.custom_filepath);
      let remote = '';
      if (isVideo) {
        remote = firstNonEmpty(
          videoInfo && videoInfo.video_url,
          videoInfo && videoInfo.download_url,
          !local ? raw.custom_url : '',
          !local ? raw.url : ''
        );
      } else {
        remote = firstNonEmpty(raw.custom_url, raw.url, raw.url3, raw.s_url);
      }
      source = mediaRef(local, remote, o);
    }

    let cover = null;
    if (isObject(raw.cover)) {
      cover = normalizeMediaItem(raw.cover, o);
    } else if (isVideo || raw.custom_pre_filepath || raw.custom_pre_url || raw.pre) {
      const local = firstNonEmpty(raw.custom_pre_filepath, raw.cover_path);
      const remote = firstNonEmpty(raw.custom_pre_url, raw.custom_url, raw.pre, raw.url);
      if (local || (isVideo && remote)) {
        cover = mediaRef(local, isVideo ? remote : '', o);
      }
    }

    const commentOpts = {
      ...o,
      module: 'Photos',
      prefix: opts.photoCommentPrefix || opts.prefix,
    };
    const comments = normalizeComments(raw.comments || [], commentOpts);
    const likes = normalizePeople(raw.likes || (isObject(raw.like) ? raw.like.list : []) || [], o);
    const commentCount = Math.max(
      toInt(firstNonEmpty(raw.cmtTotal, raw.commentCount, raw.commentTotal), 0),
      comments.length
    );
    const likeCount = Math.max(
      toInt(firstNonEmpty(raw.likeTotal, raw.likeCount, raw.like && raw.like.total), 0),
      likes.length
    );

    const out = {
      id,
      name,
      description,
      createdAt,
      takenAt,
      isVideo,
    };
    if (source) out.source = source;
    if (cover) out.cover = cover;
    out.comments = comments;
    out.likes = likes;
    out.commentCount = commentCount;
    out.likeCount = likeCount;
    return out;
  }

  function albumFolderFromPhotos(raw) {
    const photos = Array.isArray(raw.photoList) ? raw.photoList : Array.isArray(raw.photos) ? raw.photos : [];
    for (const photo of photos) {
      if (!isObject(photo)) continue;
      const p = firstNonEmpty(photo.path, photo.custom_filepath);
      if (!p) continue;
      const normalized = normalizeLocalPath(p, { module: 'Photos' });
      const parts = normalized.split('/');
      if (parts.length >= 4 && parts[0] === 'Albums') {
        return parts.slice(0, 3).join('/');
      }
    }
    return '';
  }

  function normalizeAlbum(raw, options) {
    const opts = options && typeof options === 'object' ? options : {};
    const o = { ...opts, module: opts.module || 'Photos' };
    if (!isObject(raw)) raw = {};

    const id = text(firstNonEmpty(raw.id, raw.albumId));
    const name = text(raw.name);
    const description = text(firstNonEmpty(raw.description, raw.desc));
    const category = text(firstNonEmpty(raw.category, raw.className));
    const createdAt = pickTimestamp([raw.createdAt, raw.createtime, raw.createTime]);
    const updatedAt = pickTimestamp([raw.updatedAt, raw.modifytime, raw.modifyTime]);
    const noAccess = raw.noAccess === true || raw.allowAccess === 0;

    let cover = null;
    if (isObject(raw.cover)) {
      cover = normalizeMediaItem(raw.cover, o);
    } else {
      const local = firstNonEmpty(raw.custom_filepath, raw.custom_pre_filepath, raw.cover_path);
      const remote = firstNonEmpty(raw.custom_url, raw.pre, raw.url, raw.coverUrl);
      if (local || remote) cover = mediaRef(local, remote, o);
    }

    const albumDir = opts.albumDir || albumFolderFromPhotos(raw);
    const photoOpts = {
      ...o,
      module: 'Photos',
      photoCommentPrefix: opts.photoCommentPrefix || albumDir,
    };
    const rawPhotos = Array.isArray(raw.photos) ? raw.photos : Array.isArray(raw.photoList) ? raw.photoList : [];
    const photos = [];
    const usedPhotoIds = new Set();
    for (const photoRaw of rawPhotos) {
      if (!isObject(photoRaw)) continue;
      const photo = normalizePhoto(photoRaw, photoOpts);
      if (photo.id) {
        let unique = photo.id;
        let suffix = 2;
        while (usedPhotoIds.has(unique)) {
          unique = `${photo.id}_${suffix++}`;
        }
        usedPhotoIds.add(unique);
        photo.id = unique;
      }
      photos.push(photo);
    }

    const comments = normalizeComments(raw.comments || [], { ...o, module: 'Photos' });
    const likes = normalizePeople(raw.likes || (isObject(raw.like) ? raw.like.list : []) || [], o);
    const commentCount = Math.max(
      toInt(firstNonEmpty(raw.comment, raw.commentCount, raw.commentTotal), 0),
      comments.length
    );
    const likeCount = Math.max(
      toInt(firstNonEmpty(raw.likeTotal, raw.likeCount, raw.like && raw.like.total), 0),
      likes.length
    );

    const out = {
      id,
      name,
      description,
      category,
      createdAt,
      updatedAt,
    };
    if (cover) out.cover = cover;
    out.noAccess = noAccess;
    out.photos = photos;
    out.comments = comments;
    out.likes = likes;
    out.commentCount = commentCount;
    out.likeCount = likeCount;
    return out;
  }

  function normalizeAlbums(list, options) {
    if (!Array.isArray(list)) return [];
    const out = [];
    for (const item of list) {
      if (!isObject(item)) continue;
      out.push(normalizeAlbum(item, options));
    }
    return out;
  }

  function albumIndexFrom(album) {
    const photos = Array.isArray(album.photos) ? album.photos : [];
    const out = {
      id: text(album.id),
      name: text(album.name),
      description: text(album.description),
      category: text(album.category),
      createdAt: toInt(album.createdAt, 0),
      updatedAt: toInt(album.updatedAt, 0),
    };
    if (album.cover) out.cover = { ...album.cover };
    out.photoCount = photos.length;
    out.commentCount = toInt(album.commentCount, 0);
    out.likeCount = toInt(album.likeCount, 0);
    out.noAccess = album.noAccess === true;
    return out;
  }

  function albumsIndexFrom(albums) {
    return (Array.isArray(albums) ? albums : []).map(albumIndexFrom);
  }

  // ---------- Videos ----------

  function normalizeVideo(raw, options) {
    const opts = options && typeof options === 'object' ? options : {};
    const o = { ...opts, module: opts.module || 'Videos' };
    if (!isObject(raw)) raw = {};

    const id = text(firstNonEmpty(raw.id, raw.vid, raw.video_id, raw.videoId));
    const title = text(raw.title);
    const description = text(firstNonEmpty(raw.description, raw.desc, raw.name));
    const externalUrl = text(firstNonEmpty(raw.externalUrl, raw.play_url));
    const createdAt = pickTimestamp([raw.uploadTime, raw.uploadtime, raw.createdAt]);
    const summary = summaryText(description, 120);

    const localCandidate = firstNonEmpty(raw.path, raw.custom_filepath, raw.localPath);
    const isLocal = typeof raw.isLocal === 'boolean'
      ? raw.isLocal
      : !!localCandidate && !externalUrl;

    let source = null;
    if (isObject(raw.source)) {
      source = normalizeMediaItem(raw.source, o);
    }
    if (!source) {
      const remote = firstNonEmpty(
        raw.custom_url,
        raw.url,
        raw.video_url,
        raw.url3,
        raw.vurl,
        raw.hls_url
      );
      source = mediaRef(isLocal ? localCandidate : localCandidate, remote, o);
    }

    let cover = null;
    if (isObject(raw.cover)) {
      cover = normalizeMediaItem(raw.cover, o);
    }
    if (!cover) {
      cover = normalizeMediaItem(raw, {
        ...o,
        localFields: ['coverPath', 'custom_pre_filepath', 'preview_filepath'],
        urlFields: ['coverUrl', 'custom_pre_url', 'preview_img', 'pre', 'pic_url', 'cover_url'],
      });
    }

    const comments = normalizeComments(raw.comments || [], o);
    const likes = normalizePeople(raw.likes || (isObject(raw.like) ? raw.like.list : []) || [], o);
    const commentCount = Math.max(
      toInt(firstNonEmpty(raw.commentTotal, raw.cmtTotal, raw.commentCount), 0),
      comments.length
    );
    const likeCount = Math.max(
      toInt(firstNonEmpty(raw.likeTotal, raw.likeCount, raw.like && raw.like.total), 0),
      likes.length
    );

    const out = {
      id,
      title,
      description,
      summary,
      createdAt,
      isLocal,
    };
    if (source) out.source = source;
    if (cover) out.cover = cover;
    out.externalUrl = externalUrl;
    out.comments = comments;
    out.likes = likes;
    out.commentCount = commentCount;
    out.likeCount = likeCount;
    return out;
  }

  function normalizeVideos(list, options) {
    if (!Array.isArray(list)) return [];
    const out = [];
    for (const item of list) {
      if (!isObject(item)) continue;
      out.push(normalizeVideo(item, options));
    }
    return out;
  }

  function videoIndexFrom(video) {
    const out = {
      id: text(video.id),
      title: text(video.title),
      summary: text(video.summary),
      createdAt: toInt(video.createdAt, 0),
      isLocal: video.isLocal === true,
    };
    if (video.source) out.source = { ...video.source };
    if (video.cover) out.cover = { ...video.cover };
    out.commentCount = toInt(video.commentCount, 0);
    out.likeCount = toInt(video.likeCount, 0);
    return out;
  }

  function videosIndexFrom(videos) {
    return (Array.isArray(videos) ? videos : []).map(videoIndexFrom);
  }

  // ---------- Boards ----------

  function normalizeBoard(raw, options) {
    const opts = options && typeof options === 'object' ? options : {};
    const o = { ...opts, module: opts.module || 'Boards' };
    if (!isObject(raw)) raw = {};

    const author = isObject(raw.author)
      ? normalizePerson(raw.author, o)
      : normalizePerson(raw, o);
    const createdAt = pickTimestamp([raw.pubtime, raw.createdAt, raw.time]);
    let id = text(raw.id);
    if (!id) {
      id = `${author.uin}_${createdAt}`;
    }
    const contentSource = raw.contentHtml !== undefined && raw.contentHtml !== null
      ? raw.contentHtml
      : raw.htmlContent || '';
    const contentHtml = rewriteHtmlLocalPaths(text(contentSource), o);
    const summary = summaryText(contentHtml, 120);
    const secret = raw.secret === 1 || raw.secret === true;
    const replies = normalizeComments(raw.replies || raw.replyList || [], o);
    return {
      id,
      author,
      contentHtml,
      summary,
      createdAt,
      secret,
      replies,
      replyCount: replies.length,
    };
  }

  function normalizeBoards(list, options) {
    if (!Array.isArray(list)) return [];
    const out = [];
    const used = new Set();
    for (const item of list) {
      if (!isObject(item)) continue;
      const board = normalizeBoard(item, options);
      let id = board.id || 'board_0';
      if (used.has(id)) {
        let suffix = 2;
        while (used.has(`${id}_${suffix}`)) suffix++;
        id = `${id}_${suffix}`;
        board.id = id;
      }
      used.add(id);
      out.push(board);
    }
    return out;
  }

  function boardIndexFrom(board) {
    return {
      id: text(board.id),
      author: board.author ? { ...board.author } : { uin: '', name: '' },
      summary: text(board.summary),
      createdAt: toInt(board.createdAt, 0),
      secret: board.secret === true,
      replyCount: toInt(board.replyCount, 0),
    };
  }

  function boardsIndexFrom(boards) {
    return (Array.isArray(boards) ? boards : []).map(boardIndexFrom);
  }

  function normalizeBoardAuthor(raw, options) {
    const opts = options && typeof options === 'object' ? options : {};
    if (!isObject(raw)) raw = {};
    const o = { ...opts, module: opts.module || 'Boards' };
    const messageRaw = raw.message !== undefined && raw.message !== null ? raw.message : raw.htmlMsg || '';
    return {
      message: rewriteHtmlLocalPaths(text(messageRaw), o),
      sign: text(raw.sign),
    };
  }

  // ---------- Favorites ----------

  const FAVORITE_TYPE_LABELS = {
    0: '全部',
    1: '网页',
    2: '相片',
    3: '日志',
    4: '照片',
    5: '说说',
    6: '文字',
    7: '分享',
    8: '未知',
  };

  function favoriteTypeLabel(type) {
    return FAVORITE_TYPE_LABELS[type] || '未知';
  }

  function favoriteOwnerRaw(raw) {
    if (isObject(raw.author)) return raw.author;
    const type = toInt(raw.type, 0);
    let uin = raw.custom_uin;
    let name = raw.custom_name;
    const blogInfo = isObject(raw.blog_info) ? raw.blog_info : {};
    const albumInfo = isObject(raw.album_info) ? raw.album_info : {};
    const photoList = Array.isArray(raw.photo_list) ? raw.photo_list : [];
    const shuoshuoInfo = isObject(raw.shuoshuo_info) ? raw.shuoshuo_info : {};
    const shareInfo = isObject(raw.share_info) ? raw.share_info : {};
    switch (type) {
      case 3:
        uin = blogInfo.owner_uin || uin;
        name = blogInfo.owner_name || name;
        break;
      case 4:
        if (albumInfo.owner_uin || albumInfo.owner_name) {
          uin = albumInfo.owner_uin || uin;
          name = albumInfo.owner_name || name;
        } else if (photoList[0]) {
          uin = photoList[0].owner_uin || uin;
          name = photoList[0].owner_name || name;
        }
        break;
      case 5:
        uin = shuoshuoInfo.owner_uin || uin;
        name = shuoshuoInfo.owner_name || name;
        break;
      case 7:
        uin = shareInfo.owner_uin || uin;
        name = shareInfo.owner_name || name;
        break;
      default:
        break;
    }
    return {
      uin: cleanUin(uin),
      name: personName({ name }) || personName({ name: raw.custom_name }) || text(name),
    };
  }

  function normalizeFavorite(raw, options) {
    const opts = options && typeof options === 'object' ? options : {};
    const o = { ...opts, module: opts.module || 'Favorites' };
    if (!isObject(raw)) raw = {};

    const type = toInt(raw.type, 0);
    const typeLabel = text(raw.typeLabel) || favoriteTypeLabel(type);
    const createdAt = pickTimestamp([raw.create_time, raw.createdAt, raw.custom_create_time]);

    const ownerRaw = favoriteOwnerRaw(raw);
    const owner = normalizePerson(
      { ...(isObject(raw.author) ? raw.author : {}), uin: ownerRaw.uin, name: ownerRaw.name },
      { ...o, uin: ownerRaw.uin, name: ownerRaw.name }
    );

    const title = text(raw.title);
    const summary = text(
      firstNonEmpty(raw.summary, raw.custom_abstract, raw.abstract)
    );

    const shuoshuoInfo = isObject(raw.shuoshuo_info) ? raw.shuoshuo_info : {};
    const shareInfo = isObject(raw.share_info) ? raw.share_info : {};
    const urlInfo = isObject(raw.url_info) ? raw.url_info : {};
    const blogInfo = isObject(raw.blog_info) ? raw.blog_info : {};
    const albumInfo = isObject(raw.album_info) ? raw.album_info : {};

    let reason = raw.reason;
    if (reason === undefined || reason === null || reason === '') {
      if (type === 5) reason = shuoshuoInfo.reason || shareInfo.reason;
      else if (type === 7) reason = shareInfo.reason || shuoshuoInfo.reason;
      else reason = shuoshuoInfo.reason || shareInfo.reason;
    }

    let body = raw.body;
    if (body === undefined || body === null || body === '') {
      body = type === 5 && isObject(shuoshuoInfo.detail_shuoshuo_info)
        ? shuoshuoInfo.detail_shuoshuo_info.content
        : '';
    }
    let webUrl = raw.webUrl;
    if (webUrl === undefined || webUrl === null || webUrl === '') {
      webUrl = type === 1 ? urlInfo.url || '' : '';
    }
    let shareUrl = raw.shareUrl;
    if (shareUrl === undefined || shareUrl === null || shareUrl === '') {
      shareUrl = type === 7 ? shareInfo.share_url || '' : '';
    }
    let originalUrl = raw.originalUrl;
    if (originalUrl === undefined || originalUrl === null || originalUrl === '') {
      originalUrl = '';
      if (type === 3) {
        const uin = cleanUin(blogInfo.owner_uin);
        const id = firstNonEmpty(blogInfo.id, blogInfo.blogid);
        if (uin && id !== '') originalUrl = `https://user.qzone.qq.com/${uin}/blog/${id}`;
      } else if (type === 4) {
        const uin = cleanUin(albumInfo.owner_uin);
        const id = firstNonEmpty(albumInfo.id, albumInfo.albumId);
        if (uin && id !== '') originalUrl = `https://user.qzone.qq.com/${uin}/photo/${id}`;
      }
    }

    const rawImages = Array.isArray(raw.images) && !Array.isArray(raw.custom_images) && !Array.isArray(raw.custom_origin_images)
      ? raw.images
      : []
          .concat(Array.isArray(raw.custom_images) ? raw.custom_images : [])
          .concat(Array.isArray(raw.custom_origin_images) ? raw.custom_origin_images : []);
    const images = [];
    const seenImages = new Set();
    for (const item of rawImages) {
      const ref = normalizeMediaItem(item, o);
      if (!ref) continue;
      const key = ref.path ? `p:${ref.path}` : `u:${ref.url}`;
      if (seenImages.has(key)) continue;
      seenImages.add(key);
      images.push(ref);
    }

    const videos = normalizeVideoRefs(raw.videos || raw.custom_videos || [], o);
    const audios = normalizeAudioRefs(raw.audios || raw.custom_audios || [], o);

    return {
      id: text(firstNonEmpty(raw.id, raw.favoriteId)),
      type,
      typeLabel,
      createdAt,
      author: owner,
      title,
      summary,
      reason: text(reason),
      body: text(body),
      webUrl: text(webUrl),
      shareUrl: text(shareUrl),
      originalUrl: text(originalUrl),
      userAgent: text(firstNonEmpty(raw.user_agent, raw.userAgent)),
      images,
      videos,
      audios,
    };
  }

  function normalizeFavorites(list, options) {
    if (!Array.isArray(list)) return [];
    const out = [];
    for (const item of list) {
      if (!isObject(item)) continue;
      out.push(normalizeFavorite(item, options));
    }
    return out;
  }

  function favoriteIndexFrom(fav) {
    const images = Array.isArray(fav.images) ? fav.images : [];
    return {
      id: text(fav.id),
      type: toInt(fav.type, 0),
      typeLabel: text(fav.typeLabel) || favoriteTypeLabel(toInt(fav.type, 0)),
      createdAt: toInt(fav.createdAt, 0),
      author: fav.author ? { ...fav.author } : { uin: '', name: '' },
      title: text(fav.title),
      summary: text(fav.summary),
      imageCount: images.length,
      thumbs: images.slice(0, 4).map((m) => ({ ...m })),
      videoCount: Array.isArray(fav.videos) ? fav.videos.length : 0,
      audioCount: Array.isArray(fav.audios) ? fav.audios.length : 0,
    };
  }

  function favoritesIndexFrom(favorites) {
    return (Array.isArray(favorites) ? favorites : []).map(favoriteIndexFrom);
  }

  // ---------- Shares ----------

  const SHARE_TYPE_LABELS = {
    1: '日志',
    2: '相册',
    3: '照片',
    4: '网页',
    5: '视频',
    10: '商品',
    13: '新闻',
    17: '微博',
    18: '音乐',
  };

  function shareTypeLabel(type) {
    return SHARE_TYPE_LABELS[type] || '其他';
  }

  function normalizeShare(raw, options) {
    const opts = options && typeof options === 'object' ? options : {};
    const o = { ...opts, module: opts.module || 'Shares' };
    if (!isObject(raw)) raw = {};

    const type = toInt(raw.type, 0);
    const typeLabel = text(raw.typeLabel) || shareTypeLabel(type);
    const author = isObject(raw.author)
      ? normalizePerson(raw.author, o)
      : normalizePerson(raw, o);
    const createdAt = pickTimestamp([raw.shareTime, raw.share_time, raw.createdAt]);
    const description = text(firstNonEmpty(raw.description, raw.desc));
    const summary = summaryText(description, 120);
    const source = isObject(raw.source) ? raw.source : {};
    const from = isObject(source.from) ? source.from : {};

    const sourceTitle = text(firstNonEmpty(raw.sourceTitle, source.title));
    const sourceDescription = text(firstNonEmpty(raw.sourceDescription, source.desc));
    const sourceUrl = text(firstNonEmpty(raw.sourceUrl, source.url));
    const sourceFromName = text(firstNonEmpty(raw.sourceFromName, from.name));
    const sourceFromUrl = text(firstNonEmpty(raw.sourceFromUrl, from.url));
    const sourceCount = toInt(firstNonEmpty(raw.sourceCount, source.count), 0);
    const sourceImages = normalizeMediaList(
      Array.isArray(raw.sourceImages) && !Array.isArray(source.images) ? raw.sourceImages : source.images || raw.sourceImages || [],
      o
    );

    const comments = normalizeComments(raw.comments || [], o);
    const likes = normalizePeople(raw.likes || (isObject(raw.like) ? raw.like.list : []) || [], o);
    const commentCount = Math.max(
      toInt(firstNonEmpty(raw.commentTotal, raw.commentCount), 0),
      comments.length
    );
    const likeCount = Math.max(
      toInt(firstNonEmpty(raw.likeTotal, raw.likeCount, raw.like && raw.like.total), 0),
      likes.length
    );
    const cv = isObject(raw.custom_visitor) ? raw.custom_visitor : {};
    const visitorCount = toInt(
      firstNonEmpty(raw.visitorCount, cv.totalNum, cv.viewCount, raw.viewCount),
      0
    );

    return {
      id: text(firstNonEmpty(raw.id, raw.shareId)),
      author,
      type,
      typeLabel,
      createdAt,
      description,
      summary,
      sourceTitle,
      sourceDescription,
      sourceUrl,
      sourceFromName,
      sourceFromUrl,
      sourceCount,
      sourceImages,
      comments,
      likes,
      commentCount,
      likeCount,
      visitorCount,
    };
  }

  function normalizeShares(list, options) {
    if (!Array.isArray(list)) return [];
    const out = [];
    for (const item of list) {
      if (!isObject(item)) continue;
      out.push(normalizeShare(item, options));
    }
    return out;
  }

  function shareIndexFrom(share) {
    const images = Array.isArray(share.sourceImages) ? share.sourceImages : [];
    return {
      id: text(share.id),
      author: share.author ? { ...share.author } : { uin: '', name: '' },
      type: toInt(share.type, 0),
      typeLabel: text(share.typeLabel) || shareTypeLabel(toInt(share.type, 0)),
      createdAt: toInt(share.createdAt, 0),
      summary: text(share.summary),
      sourceTitle: text(share.sourceTitle),
      sourceUrl: text(share.sourceUrl),
      sourceFromName: text(share.sourceFromName),
      sourceCount: toInt(share.sourceCount, 0),
      sourceImageCount: images.length,
      sourceThumbs: images.slice(0, 4).map((m) => ({ ...m })),
      commentCount: toInt(share.commentCount, 0),
      likeCount: toInt(share.likeCount, 0),
      visitorCount: toInt(share.visitorCount, 0),
    };
  }

  function sharesIndexFrom(shares) {
    return (Array.isArray(shares) ? shares : []).map(shareIndexFrom);
  }

  // ---------- Visitors ----------

  function normalizeVisitorItem(raw, options) {
    const opts = options && typeof options === 'object' ? options : {};
    if (!isObject(raw)) raw = {};
    const o = { ...opts, module: opts.module || 'Visitors' };
    const kind = opts.kind || 'item';
    const index = opts.index !== undefined ? opts.index : 0;
    const seed = opts.seed || '';
    const id = text(firstNonEmpty(raw.id, raw.itemId)) || `${seed ? seed + '_' : ''}${kind}_${index}`;
    let image = null;
    if (raw.image !== undefined && raw.image !== null) {
      image = normalizeMediaItem(raw.image, o);
    }
    if (!image) {
      const local = firstNonEmpty(raw.path, raw.custom_filepath);
      const remote = firstNonEmpty(raw.custom_url, raw.imgsrc, raw.url, raw.image_url);
      image = mediaRef(local, remote, o);
    }
    const out = {
      id,
      title: text(firstNonEmpty(raw.title, raw.name)),
      url: text(raw.url),
    };
    if (image) out.image = image;
    return out;
  }

  function normalizeVisitorItems(list, options) {
    if (!Array.isArray(list)) return [];
    const out = [];
    for (let i = 0; i < list.length; i++) {
      if (!isObject(list[i])) continue;
      out.push(normalizeVisitorItem(list[i], { ...(options || {}), index: i }));
    }
    return out;
  }

  function normalizeVisitor(raw, options) {
    const opts = options && typeof options === 'object' ? options : {};
    const o = { ...opts, module: opts.module || 'Visitors' };
    if (!isObject(raw)) raw = {};

    const visitor = isObject(raw.visitor)
      ? normalizePerson(raw.visitor, o)
      : normalizePerson(raw, o);
    const visitedAt = pickTimestamp([raw.time, raw.visitedAt, raw.vtime]);
    let id = text(firstNonEmpty(raw.id, raw.visitorId));
    if (!id) id = `${visitor.uin}_${visitedAt}`;
    const source = toInt(firstNonEmpty(raw.source, raw.src), 0);
    const platform = toInt(firstNonEmpty(raw.platform, raw.platform_src), 0);
    const serviceSource = toInt(firstNonEmpty(raw.serviceSource, raw.service_src), 0);
    const hideFrom = toInt(firstNonEmpty(raw.hideFrom, raw.hide_from), 0);
    const hidden = raw.hidden === true || raw.is_hide_visit === 1 || raw.is_hide_visit === '1' || raw.is_hide_visit === true;
    const yellowRaw = firstNonEmpty(raw.yellow);
    const yellow = yellowRaw === '' ? -1 : toInt(yellowRaw, -1);
    const superVip = toInt(firstNonEmpty(raw.superVip, raw.supervip), 0);

    const itemOpts = { ...o, seed: id };
    const viewed = {
      messages: normalizeVisitorItems(
        Array.isArray(raw.viewed && raw.viewed.messages) ? raw.viewed.messages : raw.shuoshuoes || [],
        { ...itemOpts, kind: 'message' }
      ),
      blogs: normalizeVisitorItems(
        Array.isArray(raw.viewed && raw.viewed.blogs) ? raw.viewed.blogs : raw.blogs || [],
        { ...itemOpts, kind: 'blog' }
      ),
      photos: normalizeVisitorItems(
        Array.isArray(raw.viewed && raw.viewed.photos) ? raw.viewed.photos : raw.photoes || [],
        { ...itemOpts, kind: 'photo' }
      ),
      shares: normalizeVisitorItems(
        Array.isArray(raw.viewed && raw.viewed.shares) ? raw.viewed.shares : raw.shares || [],
        { ...itemOpts, kind: 'share' }
      ),
    };

    const coRaw = Array.isArray(raw.coVisitors) ? raw.coVisitors : raw.uins || [];
    const coVisitors = [];
    for (const item of coRaw) {
      if (!isObject(item)) continue;
      if (isObject(item.person)) {
        coVisitors.push(normalizePersonVisit(item, o));
      } else {
        coVisitors.push({
          person: normalizePerson(item, o),
          visitedAt: pickTimestamp([item.visitedAt, item.time, item.vtime]),
        });
      }
    }

    return {
      id,
      visitor,
      visitedAt,
      source,
      platform,
      serviceSource,
      hideFrom,
      hidden,
      yellow,
      superVip,
      viewed,
      coVisitors,
    };
  }

  function normalizeVisitors(list, options) {
    if (!Array.isArray(list)) return [];
    const out = [];
    const used = new Set();
    for (const item of list) {
      if (!isObject(item)) continue;
      const visitor = normalizeVisitor(item, options);
      let id = visitor.id || `visitor_${visitor.visitedAt}`;
      if (used.has(id)) {
        let suffix = 2;
        while (used.has(`${id}_${suffix}`)) suffix++;
        id = `${id}_${suffix}`;
        visitor.id = id;
      }
      used.add(id);
      out.push(visitor);
    }
    return out;
  }

  function visitorIndexFrom(visitor) {
    const viewed = isObject(visitor.viewed) ? visitor.viewed : {};
    const len = (value) => (Array.isArray(value) ? value.length : 0);
    return {
      id: text(visitor.id),
      visitor: visitor.visitor ? { ...visitor.visitor } : { uin: '', name: '' },
      visitedAt: toInt(visitor.visitedAt, 0),
      source: toInt(visitor.source, 0),
      platform: toInt(visitor.platform, 0),
      hidden: visitor.hidden === true,
      yellow: toInt(visitor.yellow, -1),
      superVip: toInt(visitor.superVip, 0),
      messageCount: len(viewed.messages),
      blogCount: len(viewed.blogs),
      photoCount: len(viewed.photos),
      shareCount: len(viewed.shares),
      coVisitorCount: len(visitor.coVisitors),
    };
  }

  function visitorsIndexFrom(visitors) {
    return (Array.isArray(visitors) ? visitors : []).map(visitorIndexFrom);
  }

  // ---------- Friends ----------

  function normalizeFriend(raw, options) {
    const opts = options && typeof options === 'object' ? options : {};
    const o = { ...opts, module: opts.module || 'Common' };
    if (!isObject(raw)) return null;

    const uinRaw = firstNonEmpty(raw.uin, raw.fuin, raw.uin64);
    const uin = cleanUin(uinRaw);
    const nickname = typeof QZoneFields.friendNickname === 'function'
      ? QZoneFields.friendNickname(raw)
      : personName(raw);
    const remark = typeof QZoneFields.friendRemark === 'function'
      ? QZoneFields.friendRemark(raw)
      : text(raw.remark);
    const searchField = typeof QZoneFields.friendSearchField === 'function'
      ? QZoneFields.friendSearchField(raw)
      : text(raw.searchField);

    const existingAvatar = isObject(raw.avatar) ? raw.avatar : null;
    let local = '';
    if (existingAvatar && existingAvatar.path && !isRemoteUrl(existingAvatar.path)) local = existingAvatar.path;
    if (!local) local = firstNonEmpty(raw.custom_avatar, raw.custom_avatar_filepath);
    if (local && isRemoteUrl(local)) local = '';
    if (!local && uin && typeof o.resolvePath === 'function') {
      const candidate = `Common/images/${uin}`;
      let hit;
      try {
        hit = o.resolvePath(candidate);
      } catch (_) {
        hit = null;
      }
      if (hit) local = typeof hit === 'string' ? hit : candidate;
    }
    if (local) {
      local = normalizeLocalPath(local, { defaultRoot: 'Common', resolvePath: o.resolvePath });
    }
    let url = '';
    if (existingAvatar && existingAvatar.url) url = text(existingAvatar.url);
    if (!url) url = pickAvatarUrl(raw);
    if (!url && uin) url = qzoneAvatarUrl(uin, o.avatarSize || 100);
    const avatar = mediaRef(local, url, o);

    let zoneAccess = null;
    if (typeof raw.zoneAccess === 'boolean') zoneAccess = raw.zoneAccess;
    else if (typeof raw.access === 'boolean') zoneAccess = raw.access;

    const out = {
      uin,
      nickname,
      remark,
      searchField,
    };
    if (avatar) out.avatar = avatar;
    out.groupName = text(firstNonEmpty(raw.groupName, raw.group_name));
    out.groupId = toInt(firstNonEmpty(raw.groupId, raw.groupid), 0);
    out.addedAt = pickTimestamp([raw.addedAt, raw.addFriendTime, raw.add_friend_time]);
    out.intimacyScore = toInt(raw.intimacyScore, 0);
    out.care = raw.care === true || raw.care === 1;
    if (typeof raw.isFriend === 'boolean') out.isFriend = raw.isFriend;
    else if (raw.isFriend === undefined || raw.isFriend === null) out.isFriend = true;
    else out.isFriend = raw.isFriend !== false && raw.isFriend !== 0;
    out.deleted = raw.deleted === true;
    out.zoneAccess = zoneAccess;
    return out;
  }

  function normalizeFriends(list, options) {
    if (!Array.isArray(list)) return [];
    const out = [];
    for (const item of list) {
      const friend = normalizeFriend(item, options);
      if (!friend) continue;
      if (!friend.uin && !friend.nickname && !friend.remark) continue;
      // 主键 uin 唯一
      if (friend.uin && out.some((f) => f.uin === friend.uin)) continue;
      out.push(friend);
    }
    return out;
  }

  // ---------- Profile / Stats / Manifest ----------

  function normalizeProfile(raw, options) {
    const opts = options && typeof options === 'object' ? options : {};
    const src = isObject(raw) ? raw : {};
    const existingAvatar = isObject(src.avatar) ? src.avatar : null;
    const uin = cleanUin(firstNonEmpty(opts.uin, src.uin, src.uin64, src.uinNumber));
    const nickname = personName(src);

    let local = '';
    if (existingAvatar && existingAvatar.path && !isRemoteUrl(existingAvatar.path)) local = existingAvatar.path;
    if (!local) local = firstNonEmpty(opts.localAvatar, src.custom_avatar);
    if (local && isRemoteUrl(local)) local = '';
    if (!local && uin && typeof opts.resolvePath === 'function') {
      const candidate = `Common/images/${uin}`;
      let hit;
      try {
        hit = opts.resolvePath(candidate);
      } catch (_) {
        hit = null;
      }
      if (hit) local = typeof hit === 'string' ? hit : candidate;
    }
    if (local) {
      local = normalizeLocalPath(local, { defaultRoot: 'Common', resolvePath: opts.resolvePath });
    }
    let url = '';
    if (existingAvatar && existingAvatar.url) url = text(existingAvatar.url);
    if (!url) url = pickAvatarUrl(src);
    if (!url && uin) url = qzoneAvatarUrl(uin, opts.avatarSize || 100);
    const avatar = mediaRef(local, url, opts);

    const out = {
      uin,
      nickname,
    };
    if (avatar) out.avatar = avatar;
    out.isOwner = opts.isOwner !== undefined ? !!opts.isOwner : src.isOwner === true;
    out.spaceName = text(firstNonEmpty(src.spaceName, src.spacename));
    out.description = text(firstNonEmpty(src.description, src.desc));
    out.signature = text(src.signature);
    return out;
  }

  const STAT_KEYS = ['messages', 'blogs', 'diaries', 'photos', 'videos', 'boards', 'favorites', 'shares', 'friends', 'visitors'];

  function normalizeStats(raw) {
    const src = isObject(raw) ? raw : {};
    const out = {};
    for (const key of STAT_KEYS) {
      out[key] = Math.max(0, toInt(src[key], 0));
    }
    return out;
  }

  function buildManifest(input, options) {
    const opts = options && typeof options === 'object' ? options : {};
    const src = isObject(input) ? input : {};
    const generatedAt = parseTimestamp(src.generatedAt) || (opts.generatedAt ? parseTimestamp(opts.generatedAt) : 0) || Math.floor(Date.now() / 1000);
    return {
      schema: SCHEMA,
      schemaVersion: SCHEMA_VERSION,
      generatedAt,
      profile: normalizeProfile(src.profile || {}, opts),
      stats: normalizeStats(src.stats || {}),
    };
  }

  function normalizeManifest(input, options) {
    return buildManifest(input, options);
  }

  // ---------------------------------------------------------------------------
  // 引擎侧写盘辅助（API 适配；无 I/O 依赖的归一化函数之外的可选便利方法）
  // ---------------------------------------------------------------------------

  async function ensureParentFolder(api, fullPath) {
    const slash = fullPath.lastIndexOf('/');
    if (slash > 0 && api && api.Utils && typeof api.Utils.createFolder === 'function') {
      await api.Utils.createFolder(fullPath.slice(0, slash));
    }
  }

  function rootOf(api) {
    if (api && api.Common && typeof api.Common.getRootFolder === 'function') {
      return text(api.Common.getRootFolder()).replace(/\/+$/, '');
    }
    return '';
  }

  async function writeDocWithApi(api, docKey, value) {
    if (api && api.Common && typeof api.Common.writeArchiveDoc === 'function') {
      return await api.Common.writeArchiveDoc(docKey, value);
    }
    const rel = docPath(docKey);
    if (!rel) throw new Error(`未知的档案文档 key: ${docKey}`);
    const root = rootOf(api);
    const full = (root ? root + '/' : '/') + rel;
    await ensureParentFolder(api, full);
    return await api.Utils.writeText(serializeDoc(docKey, value), full);
  }

  async function writeManifestWithApi(api, manifest) {
    if (api && api.Common && typeof api.Common.writeArchiveManifest === 'function') {
      return await api.Common.writeArchiveManifest(manifest);
    }
    const root = rootOf(api);
    const full = (root ? root + '/' : '/') + MANIFEST_PATH;
    await ensureParentFolder(api, full);
    return await api.Utils.writeText(serializeManifest(manifest), full);
  }

  return {
    SCHEMA,
    SCHEMA_VERSION,
    schema: SCHEMA,
    schemaVersion: SCHEMA_VERSION,
    MANIFEST_PATH,
    STAT_KEYS,
    MODULE_INFO,

    // 基础
    text,
    toNumber,
    toInt,
    firstNonEmpty,
    isObject,
    cleanUin,
    personName,
    personUin,
    pickAvatarUrl,

    // 时间
    parseTimestamp,
    pickTimestamp,
    formatTime,
    yearKey,

    // 文本 / HTML
    decodeHtmlEntities,
    htmlToText,
    summaryText,
    decodeBase64Utf8,
    decodeMaybeBase64Html,
    rewriteHtmlLocalPaths,

    // 路径 / 文档
    dirForModule,
    moduleKey,
    docPath,
    docKey: docPath,
    manifestPath,
    indexDocKey,
    indexDocPath,
    yearDocKey,
    yearDocPath,
    albumDocKey,
    albumDocPath,
    encodeAlbumId,
    boardsAuthorDocKey,
    boardsAuthorDocPath,
    deletedMessagesDocKey,
    deletedMessagesDocPath,
    serializeManifest,
    serializeDoc,
    parseManifestScript,
    isV2Manifest,

    // 媒体
    mimeToExt,
    isRemoteUrl,
    normalizeLocalPath,
    mediaRef,
    normalizeMediaItem,
    normalizeMediaList,
    normalizeMediaRef,
    normalizeVideoRef,
    normalizeVideoRefs,
    normalizeAudioRef,
    normalizeAudioRefs,

    // 通用人物 / 评论
    normalizePerson,
    normalizePeople,
    normalizePersonVisit,
    normalizePersonVisits,
    normalizeComment,
    normalizeComments,

    // 模块归一器
    normalizeMessage,
    normalizeMessages,
    messageIndexFrom,
    messagesIndexFrom,
    normalizeArticle,
    normalizeArticles,
    articleIndexFrom,
    articlesIndexFrom,
    normalizePhoto,
    normalizeAlbum,
    normalizeAlbums,
    albumIndexFrom,
    albumsIndexFrom,
    normalizeVideo,
    normalizeVideos,
    videoIndexFrom,
    videosIndexFrom,
    normalizeBoard,
    normalizeBoards,
    boardIndexFrom,
    boardsIndexFrom,
    normalizeBoardAuthor,
    favoriteTypeLabel,
    shareTypeLabel,
    normalizeFavorite,
    normalizeFavorites,
    favoriteIndexFrom,
    favoritesIndexFrom,
    normalizeShare,
    normalizeShares,
    shareIndexFrom,
    sharesIndexFrom,
    normalizeVisitorItem,
    normalizeVisitorItems,
    normalizeVisitor,
    normalizeVisitors,
    visitorIndexFrom,
    visitorsIndexFrom,
    normalizeFriend,
    normalizeFriends,
    normalizeProfile,
    normalizeStats,
    buildManifest,
    normalizeManifest,

    // 引擎写盘辅助
    writeDocWithApi,
    writeManifestWithApi,
  };
});
