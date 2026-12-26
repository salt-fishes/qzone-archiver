/**
 * 档案旧数据 → v2 迁移器（Phase 4a + 应用内迁移）
 *
 * 支持三类结构化旧数据：
 *   1. 旧版 SPA 档案：`<模块>/data/*.js`（window.<key> = JSON）
 *   2. 旧 HTML 导出：`<模块>/json/*.js` 原始数据副本（window.<key> = JSON）
 *   3. 旧 JSON 导出：模块目录下 `.json` 原始数据（含年份文件与相册目录文件）
 *
 * 按模块选择来源（SPA > HTML > JSON），统一交给 QZoneArchiveV2.normalize* 归一化。
 * 纯 v1 SPA 迁移保持原行为：删除被替换的旧数据文件与 Common/json/user.js；
 * HTML / JSON 及混合迁移保留原始数据文件。
 *
 * 约束：
 *  - Common/archive.js 已是 v2 时直接返回幂等 0 变化；
 *  - 无结构化模块数据（仅 user.js / Markdown / Excel 等）时中止，不写盘不删文件；
 *  - 预解析全部旧数据文件与结构校验，任一失败则整体中止；
 *  - 写盘时先写 v2 文档与查看器，最后写 Common/archive.js 清单，全部成功后才删除旧文件。
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import QZoneFields from '../../shared/qzone-fields.cjs';
import QZoneArchiveV2 from '../../shared/archive-v2.cjs';

const SERVICE_DIR = path.dirname(fileURLToPath(import.meta.url));
const SPA_DIST_DIR = path.resolve(SERVICE_DIR, '../../engine/export-resources/spa-dist');

const PROFILE_REL = 'Common/json/user.js';

/** 旧版 SPA 数据文件（`window.<key> = ...`） */
const SPA_PATTERNS = [
  { module: 'Messages', re: /^Messages\/data\/(?:messages-index|messages-deleted|messages-\d{4})\.js$/ },
  { module: 'Blogs', re: /^Blogs\/data\/(?:blogs-index|blogs-\d{4})\.js$/ },
  { module: 'Diaries', re: /^Diaries\/data\/(?:diaries-index|diaries-\d{4})\.js$/ },
  { module: 'Photos', re: /^Albums\/data\/(?:photos-index|photos-album-.+)\.js$/ },
  { module: 'Videos', re: /^Videos\/data\/(?:videos-index|videos-\d{4})\.js$/ },
  { module: 'Boards', re: /^Boards\/data\/(?:boards-index|boards-author|boards-\d{4})\.js$/ },
  { module: 'Favorites', re: /^Favorites\/data\/(?:favorites-index|favorites-\d{4})\.js$/ },
  { module: 'Shares', re: /^Shares\/data\/(?:shares-index|shares-\d{4})\.js$/ },
  { module: 'Visitors', re: /^Visitors\/data\/(?:visitors-index|visitors-\d{4})\.js$/ },
  { module: 'Friends', re: /^Friends\/data\/(?:friends-index|friends-group)\.js$/ },
];

/** 旧 HTML 导出的 `<模块>/json/*.js` 原始数据副本 */
const HTML_SIDECARS = new Map([
  ['Messages/json/messages.js', { module: 'Messages' }],
  ['Blogs/json/blogs.js', { module: 'Blogs' }],
  ['Diaries/json/diaries.js', { module: 'Diaries' }],
  ['Albums/json/albums.js', { module: 'Photos' }],
  ['Photos/json/albums.js', { module: 'Photos' }],
  ['Videos/json/videos.js', { module: 'Videos' }],
  ['Boards/json/boards.js', { module: 'Boards' }],
  ['Favorites/json/favorites.js', { module: 'Favorites' }],
  ['Shares/json/shares.js', { module: 'Shares' }],
  ['Visitors/json/visitors.js', { module: 'Visitors' }],
  ['Friends/json/friends.js', { module: 'Friends' }],
]);

/** 旧 JSON 导出的模块汇总文件 */
const JSON_SUMMARY = new Map([
  ['Messages/messages.json', { module: 'Messages', kind: 'messages' }],
  ['Blogs/blogs.json', { module: 'Blogs', kind: 'blogs' }],
  ['Diaries/diaries.json', { module: 'Diaries', kind: 'diaries' }],
  ['Albums/albums.json', { module: 'Photos', kind: 'photos' }],
  ['Photos/albums.json', { module: 'Photos', kind: 'photos' }],
  ['Videos/videos.json', { module: 'Videos', kind: 'videos' }],
  ['Boards/boards.json', { module: 'Boards', kind: 'boards' }],
  ['Favorites/favorites.json', { module: 'Favorites', kind: 'favorites' }],
  ['Shares/shares.json', { module: 'Shares', kind: 'shares' }],
  ['Visitors/visitors.json', { module: 'Visitors', kind: 'visitors' }],
  ['Friends/friends.json', { module: 'Friends', kind: 'friends' }],
]);

const JSON_YEAR_KINDS = new Map([
  ['Messages', { module: 'Messages', kind: 'messages' }],
  ['Videos', { module: 'Videos', kind: 'videos' }],
  ['Boards', { module: 'Boards', kind: 'boards' }],
  ['Favorites', { module: 'Favorites', kind: 'favorites' }],
  ['Shares', { module: 'Shares', kind: 'shares' }],
  ['Visitors', { module: 'Visitors', kind: 'visitors' }],
]);

const JSON_YEAR_RE = /^(Messages|Videos|Boards|Favorites|Shares|Visitors)\/(\d{4})\.json$/;
const JSON_ALBUM_PHOTO_RE = /^(Albums|Photos)\/([^/]+)\/([^/]+)\/([^/]+\.json)$/;

const MODULE_KEYS = ['Messages', 'Blogs', 'Diaries', 'Photos', 'Videos', 'Boards', 'Favorites', 'Shares', 'Visitors', 'Friends'];

/** 解析 `window.<key> = <JSON>` 数据文件（key 可含 `-` 等非标识符字符） */
export function parseWindowAssignment(source) {
  const raw = String(source || '');
  const match = /^\s*window\.([^\s=]+)\s*=\s*([\s\S]*?);?\s*$/.exec(raw);
  if (!match) return null;
  let payload = match[2].trim();
  if (payload.endsWith(';')) payload = payload.slice(0, -1).trim();
  try {
    return { key: match[1], data: JSON.parse(payload) };
  } catch {
    return null;
  }
}

/** 序列化为旧档案读取器约定的脚本格式（保留导出以兼容旧调用/测试） */
export function serializeWindowAssignment(key, data) {
  return `window.${key} = ${JSON.stringify(data)}`;
}

function classifyStructuredFile(rel) {
  if (rel === PROFILE_REL) {
    return { role: 'profile', format: 'js', module: '', kind: 'user' };
  }
  for (const pattern of SPA_PATTERNS) {
    if (pattern.re.test(rel)) {
      return { role: 'spa', format: 'spa', module: pattern.module, kind: '' };
    }
  }
  const html = HTML_SIDECARS.get(rel);
  if (html) {
    return { role: 'html', format: 'html', module: html.module, kind: '' };
  }
  const summary = JSON_SUMMARY.get(rel);
  if (summary) {
    return { role: 'summary', format: 'json', module: summary.module, kind: summary.kind };
  }
  const yearMatch = JSON_YEAR_RE.exec(rel);
  if (yearMatch && JSON_YEAR_KINDS.has(yearMatch[1])) {
    const def = JSON_YEAR_KINDS.get(yearMatch[1]);
    return { role: 'year', format: 'json', module: def.module, kind: def.kind, year: yearMatch[2] };
  }
  const albumMatch = JSON_ALBUM_PHOTO_RE.exec(rel);
  if (albumMatch) {
    const category = albumMatch[2];
    const albumDir = albumMatch[3];
    if (category !== 'data' && category !== 'json' && albumDir !== 'data' && albumDir !== 'json') {
      return { role: 'album', format: 'json', module: 'Photos', kind: 'photos' };
    }
  }
  return null;
}

function walkFiles(root, relBase = '') {
  const out = [];
  let entries;
  try {
    entries = fs.readdirSync(path.join(root, relBase), { withFileTypes: true });
  } catch {
    return out;
  }
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
    const full = path.join(root, ...rel.split('/'));
    if (entry.isDirectory()) {
      out.push(...walkFiles(root, rel));
    } else if (entry.isFile()) {
      out.push({ rel, full });
    }
  }
  return out;
}

function readFileBufferIfExists(full) {
  try {
    if (fs.statSync(full).isFile()) return fs.readFileSync(full);
  } catch {
    /* not exists */
  }
  return null;
}

function makeRootResolver(root) {
  const cache = new Map();
  const resolvedRoot = path.resolve(root);
  return function resolvePath(candidate) {
    if (!candidate) return null;
    const rel = String(candidate).replace(/\\/g, '/').replace(/^\/+/, '');
    if (cache.has(rel)) return cache.get(rel);
    let result = null;
    try {
      const full = path.resolve(resolvedRoot, ...rel.split('/'));
      if (full === resolvedRoot || full.startsWith(resolvedRoot + path.sep)) {
        if (fs.statSync(full).isFile()) result = rel;
      }
    } catch {
      result = null;
    }
    cache.set(rel, result);
    return result;
  };
}

function uniqueSorted(list) {
  return Array.from(new Set((Array.isArray(list) ? list : []).filter(Boolean))).sort();
}

function yearOfRel(rel) {
  const match = /(?:\/|-)(\d{4})\.js(?:on)?$/.exec(String(rel || ''));
  return match ? match[1] : '';
}

function sortYearEntries(entries) {
  return entries
    .filter((entry) => yearOfRel(entry.rel))
    .sort((a, b) => yearOfRel(b.rel).localeCompare(yearOfRel(a.rel)));
}

function pushYearGroups(docs, A, moduleName, list, timeField) {
  const map = new Map();
  for (const item of list) {
    const year = A.yearKey(item[timeField]);
    if (!map.has(year)) map.set(year, []);
    map.get(year).push(item);
  }
  const years = Array.from(map.keys()).sort((a, b) => b.localeCompare(a));
  for (const year of years) {
    const items = map.get(year);
    if (items.length) docs.push([A.yearDocKey(moduleName, year), items]);
  }
}

function dedupeAlbums(list) {
  const out = [];
  const seen = new Set();
  for (const album of Array.isArray(list) ? list : []) {
    if (!album) continue;
    if (album.id) {
      if (seen.has(album.id)) continue;
      seen.add(album.id);
    }
    out.push(album);
  }
  return out;
}

const ROOT_ENTRY_FALLBACK = [
  '<!DOCTYPE html>',
  '<html lang="zh-CN">',
  '<head>',
  '  <meta charset="UTF-8">',
  '  <title>QQ空间档案</title>',
  '  <meta http-equiv="refresh" content="0; url=Common/spa/index.html">',
  "  <script>location.href = 'Common/spa/index.html';</script>",
  '</head>',
  '<body>',
  '  <a href="Common/spa/index.html">进入档案</a>',
  '</body>',
  '</html>',
].join('\n');

function buildDesiredFiles(root, docs, manifest, A) {
  const desired = new Map(); // relPath -> { kind:'text'|'binary', content: string|Buffer }

  for (const [docKey, value] of docs) {
    const rel = A.docPath(docKey);
    if (!rel) continue;
    desired.set(rel, { kind: 'text', content: A.serializeDoc(docKey, value) });
  }

  // 根入口 index.html + 同步 spa-dist -> Common/spa/
  let entryHtml = ROOT_ENTRY_FALLBACK;
  const entrySource = path.join(SPA_DIST_DIR, 'export-entry.html');
  if (fs.existsSync(entrySource)) {
    entryHtml = fs.readFileSync(entrySource, 'utf8');
  }
  desired.set('index.html', { kind: 'text', content: entryHtml });

  if (fs.existsSync(SPA_DIST_DIR)) {
    for (const { rel, full } of walkFiles(SPA_DIST_DIR)) {
      const content = fs.readFileSync(full);
      desired.set(`Common/spa/${rel}`, { kind: 'binary', content });
    }
  }

  // 清单最后写入：中途失败时不会让档案被误判为「已是 v2」
  desired.set(A.manifestPath(), { kind: 'text', content: A.serializeManifest(manifest) });
  return desired;
}

function sameContent(existingBuffer, desired) {
  if (!existingBuffer) return false;
  const target = Buffer.isBuffer(desired.content)
    ? desired.content
    : Buffer.from(desired.content, 'utf8');
  return existingBuffer.equals(target);
}

/**
 * 迁移档案根目录下的旧数据为 v2。
 * @param {string} root 档案根目录
 * @param {{ write?: boolean, generatedAt?: number }} [options]
 */
export function migrateArchiveFields(root, options = {}) {
  const write = !!options.write;
  const emptyResult = {
    alreadyV2: false,
    aborted: false,
    unsupported: false,
    filesScanned: 0,
    filesMatched: 0,
    filesChanged: 0,
    changedFiles: [],
    writtenFiles: [],
    deletedFiles: [],
    preservedFiles: [],
    sources: [],
    skipped: [],
    errors: [],
    stats: null,
    documents: 0,
    profile: null,
  };

  if (!root || typeof root !== 'string') {
    return {
      ...emptyResult,
      aborted: true,
      unsupported: true,
      errors: [{ file: '', message: '未提供档案目录' }],
    };
  }
  const resolvedRoot = path.resolve(root);
  let rootStat;
  try {
    rootStat = fs.statSync(resolvedRoot);
  } catch {
    return {
      ...emptyResult,
      aborted: true,
      unsupported: true,
      errors: [{ file: '', message: '档案目录不存在或无法访问' }],
    };
  }
  if (!rootStat.isDirectory()) {
    return {
      ...emptyResult,
      aborted: true,
      unsupported: true,
      errors: [{ file: '', message: '所选路径不是目录' }],
    };
  }

  const A = QZoneArchiveV2;

  // 1. 已迁移检测（幂等）
  const manifestFile = path.join(resolvedRoot, ...A.manifestPath().split('/'));
  const existingManifestBuf = readFileBufferIfExists(manifestFile);
  if (existingManifestBuf) {
    const parsed = A.parseManifestScript(existingManifestBuf.toString('utf8'));
    if (parsed && parsed.schema === A.SCHEMA && parsed.schemaVersion === A.SCHEMA_VERSION) {
      return {
        ...emptyResult,
        alreadyV2: true,
        stats: parsed.stats || null,
        profile: parsed.profile || null,
      };
    }
  }

  const resolvePath = makeRootResolver(resolvedRoot);

  // 2. 预解析全部旧数据文件（任一失败即中止，不写盘）
  const parsedEntries = [];
  const errors = [];
  const skipped = [];
  let filesScanned = 0;
  for (const { rel, full } of walkFiles(resolvedRoot)) {
    const meta = classifyStructuredFile(rel);
    if (!meta) continue;
    filesScanned++;
    let source;
    try {
      source = fs.readFileSync(full, 'utf8');
    } catch (e) {
      errors.push({ file: rel, message: `读取失败：${e && e.message ? e.message : String(e)}` });
      skipped.push(rel);
      continue;
    }
    let data;
    if (meta.format === 'json') {
      try {
        data = JSON.parse(source);
      } catch (e) {
        errors.push({
          file: rel,
          message: `无法解析为 JSON 数据文件：${e && e.message ? e.message : String(e)}`,
        });
        skipped.push(rel);
        continue;
      }
    } else {
      const parsed = parseWindowAssignment(source);
      if (!parsed) {
        errors.push({ file: rel, message: '无法解析为 window.<key> = <JSON> 数据文件' });
        skipped.push(rel);
        continue;
      }
      data = parsed.data;
    }
    parsedEntries.push({ ...meta, rel, data });
  }

  if (errors.length) {
    return {
      ...emptyResult,
      aborted: true,
      filesScanned,
      filesMatched: filesScanned,
      skipped,
      errors,
    };
  }

  const profileEntry = parsedEntries.find((entry) => entry.role === 'profile');
  const moduleEntries = parsedEntries.filter((entry) => entry.role !== 'profile');
  const profileRel = profileEntry ? profileEntry.rel : PROFILE_REL;

  const byFormat = (module, format) =>
    moduleEntries.filter((entry) => entry.module === module && entry.format === format);
  const selectedSources = {};
  for (const module of MODULE_KEYS) {
    if (byFormat(module, 'spa').length) selectedSources[module] = 'spa';
    else if (byFormat(module, 'html').length) selectedSources[module] = 'html';
    else if (byFormat(module, 'json').length) selectedSources[module] = 'json';
  }
  const detectedModules = MODULE_KEYS.filter((module) => selectedSources[module]);

  // 没有任何模块级结构化数据：安全拒绝（仅 user.js / Markdown / Excel 等）
  if (!detectedModules.length) {
    const onlyProfile = !!profileEntry;
    const message = onlyProfile
      ? '未检测到可迁移的模块结构化数据（仅找到 Common/json/user.js）。旧 Markdown / Excel 等导出无法无损迁移，未修改任何文件。'
      : '未检测到可迁移的结构化旧数据（支持旧版 SPA、旧 HTML / JSON 导出）。该目录可能是旧 Markdown / Excel 导出或不是档案目录，未修改任何文件。';
    return {
      ...emptyResult,
      aborted: true,
      unsupported: true,
      filesScanned,
      filesMatched: parsedEntries.length,
      skipped,
      errors: [{ file: onlyProfile ? profileRel : '', message }],
    };
  }

  const sources = detectedModules.map((module) => {
    const format = selectedSources[module];
    const files = uniqueSorted(
      moduleEntries.filter((entry) => entry.module === module && entry.format === format).map((entry) => entry.rel)
    );
    return { module, type: format, files };
  });

  // 3. 按模块提取原始数据并归一化为 v2（全部在内存中完成）
  const buildErrors = [];
  const addShapeError = (entry, expected) => {
    if (!entry) return;
    buildErrors.push({
      file: entry.rel,
      message: `数据结构不符合预期：应为${expected}`,
    });
  };
  const selectedPrimary = (module) => byFormat(module, selectedSources[module]);
  const spaByRel = new Map(moduleEntries.filter((entry) => entry.format === 'spa').map((entry) => [entry.rel, entry]));

  function entryArray(entry) {
    if (!entry) return [];
    if (Array.isArray(entry.data)) return entry.data;
    addShapeError(entry, '数组');
    return [];
  }

  function entryItems(entry) {
    if (!entry) return { items: [], extra: null };
    if (Array.isArray(entry.data)) return { items: entry.data, extra: null };
    if (entry.data && typeof entry.data === 'object' && Array.isArray(entry.data.items)) {
      return { items: entry.data.items, extra: entry.data };
    }
    addShapeError(entry, '数组或包含 items 数组的对象');
    return { items: [], extra: null };
  }

  function extractArrayFromSelected(module) {
    const primary = selectedPrimary(module);
    const summary = primary.find((entry) => entry.role === 'summary');
    if (summary) return entryArray(summary);
    const years = sortYearEntries(primary.filter((entry) => entry.role === 'year'));
    if (years.length) {
      const out = [];
      for (const entry of years) {
        if (Array.isArray(entry.data)) out.push(...entry.data);
        else addShapeError(entry, '数组');
      }
      return out;
    }
    const html = primary.find((entry) => entry.role === 'html');
    if (html) return entryArray(html);
    return [];
  }

  function extractItemsWithExtra(module) {
    const primary = selectedPrimary(module);
    const summary = primary.find((entry) => entry.role === 'summary');
    if (summary) {
      const result = entryItems(summary);
      return { items: result.items, extra: result.extra };
    }
    const years = sortYearEntries(primary.filter((entry) => entry.role === 'year'));
    const items = [];
    let extra = null;
    for (const entry of years) {
      const result = entryItems(entry);
      items.push(...result.items);
      if (!extra && result.extra) extra = result.extra;
    }
    return { items, extra };
  }

  const rawUser =
    profileEntry && profileEntry.data && typeof profileEntry.data === 'object' && !Array.isArray(profileEntry.data)
      ? profileEntry.data
      : {};
  let fallbackUin = '';
  try {
    fallbackUin = QZoneFields.cleanUin(path.basename(resolvedRoot));
  } catch {
    fallbackUin = '';
  }
  const profile = A.normalizeProfile(rawUser, {
    resolvePath,
    uin:
      rawUser.uin !== undefined && rawUser.uin !== null && rawUser.uin !== ''
        ? rawUser.uin
        : fallbackUin,
  });

  const docs = [];
  const stats = {
    messages: 0,
    blogs: 0,
    diaries: 0,
    photos: 0,
    videos: 0,
    boards: 0,
    favorites: 0,
    shares: 0,
    friends: 0,
    visitors: 0,
  };

  // ---------- Messages ----------
  {
    const source = selectedSources.Messages;
    let rawMessages = [];
    let deletedMessages = [];
    if (source === 'spa') {
      for (const entry of sortYearEntries(byFormat('Messages', 'spa'))) {
        if (Array.isArray(entry.data)) rawMessages.push(...entry.data);
      }
      const deletedEntry = spaByRel.get('Messages/data/messages-deleted.js');
      if (deletedEntry && Array.isArray(deletedEntry.data) && deletedEntry.data.length) {
        deletedMessages = A.normalizeMessages(deletedEntry.data, { module: 'Messages', resolvePath }).map((item) => ({
          ...item,
          deleted: true,
        }));
      }
    } else {
      rawMessages = extractArrayFromSelected('Messages');
    }
    const messages = A.normalizeMessages(rawMessages, { module: 'Messages', resolvePath });
    docs.push([A.indexDocKey('Messages'), A.messagesIndexFrom(messages)]);
    pushYearGroups(docs, A, 'Messages', messages, 'createdAt');
    if (deletedMessages.length) docs.push([A.deletedMessagesDocKey(), deletedMessages]);
    stats.messages = messages.length;
  }

  // ---------- Blogs / Diaries ----------
  for (const [moduleName, statKey] of [
    ['Blogs', 'blogs'],
    ['Diaries', 'diaries'],
  ]) {
    const source = selectedSources[moduleName];
    let rawItems = [];
    if (source === 'spa') {
      for (const entry of sortYearEntries(byFormat(moduleName, 'spa'))) {
        if (Array.isArray(entry.data)) rawItems.push(...entry.data);
      }
    } else {
      rawItems = extractArrayFromSelected(moduleName);
    }
    const articles = A.normalizeArticles(rawItems, { module: moduleName, resolvePath });
    docs.push([A.indexDocKey(moduleName), A.articlesIndexFrom(articles)]);
    pushYearGroups(docs, A, moduleName, articles, 'createdAt');
    stats[statKey] = articles.length;
  }

  // ---------- Photos / Albums ----------
  {
    const source = selectedSources.Photos;
    let albums = [];

    if (source === 'spa') {
      const oldIndexEntry = spaByRel.get('Albums/data/photos-index.js');
      const order = [];
      if (oldIndexEntry && Array.isArray(oldIndexEntry.data)) {
        for (const item of oldIndexEntry.data) {
          if (!item || typeof item !== 'object') continue;
          const id = String(item.albumId !== undefined ? item.albumId : item.id !== undefined ? item.id : '');
          if (id && !order.includes(id)) order.push(id);
        }
      }
      const albumById = new Map();
      const filenameOrder = [];
      for (const entry of byFormat('Photos', 'spa')) {
        const match = /^Albums\/data\/photos-album-(.+)\.js$/.exec(entry.rel);
        if (!match) continue;
        if (!entry.data || typeof entry.data !== 'object' || Array.isArray(entry.data)) continue;
        const raw = entry.data;
        let id = String(
          raw.id !== undefined && raw.id !== ''
            ? raw.id
            : raw.albumId !== undefined && raw.albumId !== ''
              ? raw.albumId
              : match[1]
        );
        if (!id) id = match[1];
        const album = { ...raw, id };
        const normalized = A.normalizeAlbum(album, { module: 'Photos', resolvePath });
        if (!albumById.has(id)) {
          albumById.set(id, normalized);
          filenameOrder.push(id);
        }
      }
      const orderedAlbums = [];
      const seen = new Set();
      for (const id of order) {
        if (albumById.has(id) && !seen.has(id)) {
          orderedAlbums.push(albumById.get(id));
          seen.add(id);
        }
      }
      for (const id of filenameOrder) {
        if (!seen.has(id)) {
          orderedAlbums.push(albumById.get(id));
          seen.add(id);
        }
      }
      albums = orderedAlbums;
    } else if (source === 'html') {
      const entry = selectedPrimary('Photos').find((item) => item.role === 'html');
      albums = dedupeAlbums(A.normalizeAlbums(entryArray(entry), { module: 'Photos', resolvePath }));
    } else {
      const primary = selectedPrimary('Photos');
      const summary = primary.find((entry) => entry.role === 'summary');
      if (summary) {
        albums = dedupeAlbums(A.normalizeAlbums(entryArray(summary), { module: 'Photos', resolvePath }));
      } else {
        const albumEntries = primary
          .filter((entry) => entry.role === 'album')
          .sort((a, b) => a.rel.localeCompare(b.rel));
        const groups = new Map();
        for (const entry of albumEntries) {
          const parts = entry.rel.split('/');
          const key = parts.slice(0, 3).join('/');
          if (!groups.has(key)) {
            groups.set(key, {
              category: parts[1],
              albumDir: parts[2],
              photos: [],
            });
          }
          const group = groups.get(key);
          if (Array.isArray(entry.data)) group.photos.push(...entry.data);
          else addShapeError(entry, '相册照片数组');
        }
        const rawAlbums = [];
        for (const [key, group] of groups) {
          const id = `albumdir-${crypto.createHash('sha1').update(key).digest('hex').slice(0, 12)}`;
          const name = group.albumDir.replace(/^\d+_/, '') || group.albumDir;
          rawAlbums.push({
            id,
            name,
            category: group.category,
            className: group.category,
            photoList: group.photos,
          });
        }
        albums = dedupeAlbums(A.normalizeAlbums(rawAlbums, { module: 'Photos', resolvePath }));
      }
    }

    docs.push([A.indexDocKey('Photos'), A.albumsIndexFrom(albums)]);
    let photoTotal = 0;
    for (const album of albums) {
      if (!album.id) continue;
      docs.push([A.albumDocKey(album.id), album]);
      photoTotal += album.photos.length;
    }
    stats.photos = photoTotal;
  }

  // ---------- Videos ----------
  {
    const source = selectedSources.Videos;
    let rawVideos = [];
    if (source === 'spa') {
      for (const entry of sortYearEntries(byFormat('Videos', 'spa'))) {
        if (Array.isArray(entry.data)) rawVideos.push(...entry.data);
      }
    } else {
      rawVideos = extractArrayFromSelected('Videos');
    }
    const videos = A.normalizeVideos(rawVideos, { module: 'Videos', resolvePath });
    docs.push([A.indexDocKey('Videos'), A.videosIndexFrom(videos)]);
    pushYearGroups(docs, A, 'Videos', videos, 'createdAt');
    stats.videos = videos.length;
  }

  // ---------- Boards ----------
  {
    const source = selectedSources.Boards;
    let rawBoards = [];
    let rawAuthor = {};
    if (source === 'spa') {
      const authorEntry = spaByRel.get('Boards/data/boards-author.js');
      rawAuthor = authorEntry && authorEntry.data && typeof authorEntry.data === 'object' ? authorEntry.data : {};
      for (const entry of sortYearEntries(byFormat('Boards', 'spa'))) {
        if (Array.isArray(entry.data)) rawBoards.push(...entry.data);
      }
    } else if (source === 'html') {
      const result = entryItems(selectedPrimary('Boards').find((entry) => entry.role === 'html'));
      rawBoards = result.items;
      rawAuthor = result.extra && result.extra.authorInfo ? result.extra.authorInfo : {};
    } else {
      const result = extractItemsWithExtra('Boards');
      rawBoards = result.items;
      rawAuthor = result.extra && result.extra.authorInfo ? result.extra.authorInfo : {};
    }
    const author = A.normalizeBoardAuthor(rawAuthor, { module: 'Boards', resolvePath });
    docs.push([A.boardsAuthorDocKey(), author]);
    const boards = A.normalizeBoards(rawBoards, { module: 'Boards', resolvePath });
    docs.push([A.indexDocKey('Boards'), A.boardsIndexFrom(boards)]);
    pushYearGroups(docs, A, 'Boards', boards, 'createdAt');
    stats.boards = boards.length;
  }

  // ---------- Favorites / Shares ----------
  function migrateYearItemsModule(moduleName, statKey, normalizeFn, indexFn) {
    const source = selectedSources[moduleName];
    let rawItems = [];
    if (source === 'spa') {
      for (const entry of sortYearEntries(byFormat(moduleName, 'spa'))) {
        if (Array.isArray(entry.data)) rawItems.push(...entry.data);
      }
    } else {
      rawItems = extractArrayFromSelected(moduleName);
    }
    const items = normalizeFn(rawItems, { module: moduleName, resolvePath });
    docs.push([A.indexDocKey(moduleName), indexFn(items)]);
    pushYearGroups(docs, A, moduleName, items, 'createdAt');
    stats[statKey] = items.length;
  }
  migrateYearItemsModule('Favorites', 'favorites', A.normalizeFavorites, A.favoritesIndexFrom);
  migrateYearItemsModule('Shares', 'shares', A.normalizeShares, A.sharesIndexFrom);

  // ---------- Visitors ----------
  {
    const source = selectedSources.Visitors;
    let rawVisitors = [];
    if (source === 'spa') {
      for (const entry of sortYearEntries(byFormat('Visitors', 'spa'))) {
        if (Array.isArray(entry.data)) rawVisitors.push(...entry.data);
      }
    } else if (source === 'html') {
      rawVisitors = entryItems(selectedPrimary('Visitors').find((entry) => entry.role === 'html')).items;
    } else {
      rawVisitors = extractItemsWithExtra('Visitors').items;
    }
    const visitors = A.normalizeVisitors(rawVisitors, { module: 'Visitors', resolvePath });
    docs.push([A.indexDocKey('Visitors'), A.visitorsIndexFrom(visitors)]);
    pushYearGroups(docs, A, 'Visitors', visitors, 'visitedAt');
    stats.visitors = visitors.length;
  }

  // ---------- Friends ----------
  {
    const source = selectedSources.Friends;
    let rawFriends = [];
    if (source === 'spa') {
      const groupEntry = spaByRel.get('Friends/data/friends-group.js');
      if (groupEntry && Array.isArray(groupEntry.data)) {
        for (const group of groupEntry.data) {
          if (group && Array.isArray(group.friends)) rawFriends.push(...group.friends);
        }
      }
      if (!rawFriends.length) {
        const indexEntry = spaByRel.get('Friends/data/friends-index.js');
        if (indexEntry && Array.isArray(indexEntry.data)) rawFriends = indexEntry.data;
      }
    } else if (source === 'html') {
      rawFriends = entryArray(selectedPrimary('Friends').find((entry) => entry.role === 'html'));
    } else {
      rawFriends = extractArrayFromSelected('Friends');
    }
    const friends = A.normalizeFriends(rawFriends, { module: 'Common', resolvePath });
    docs.push([A.indexDocKey('Friends'), friends]);
    stats.friends = friends.length;
  }

  if (buildErrors.length) {
    return {
      ...emptyResult,
      aborted: true,
      filesScanned,
      filesMatched: parsedEntries.length,
      skipped: uniqueSorted([...skipped, ...buildErrors.map((error) => error.file)]),
      errors: buildErrors,
    };
  }

  const normalizedStats = A.normalizeStats(stats);
  const manifest = A.buildManifest({
    profile,
    stats: normalizedStats,
    generatedAt: options.generatedAt || Math.floor(Date.now() / 1000),
  });

  // 4. 计算目标文件与变更（写盘前只在内存中完成）
  const desired = buildDesiredFiles(resolvedRoot, docs, manifest, A);
  const desiredRelSet = new Set(desired.keys());

  const writtenFiles = [];
  for (const [rel, entry] of desired) {
    const full = path.join(resolvedRoot, ...rel.split('/'));
    const existing = readFileBufferIfExists(full);
    if (!sameContent(existing, entry)) {
      writtenFiles.push(rel);
    }
  }
  writtenFiles.sort();

  const deletedSet = new Set();

  // 仅删除被 v1 SPA 来源替换的旧数据文件
  for (const entry of moduleEntries) {
    if (entry.format !== 'spa') continue;
    if (desiredRelSet.has(entry.rel)) continue;
    if (fs.existsSync(path.join(resolvedRoot, ...entry.rel.split('/')))) deletedSet.add(entry.rel);
  }

  // Common/json/user.js：纯 v1 SPA 迁移保持原行为删除；含 HTML / JSON 来源时保留
  const hasNonSpaModuleSource = moduleEntries.some((entry) => entry.format === 'html' || entry.format === 'json');
  if (profileEntry && !hasNonSpaModuleSource && !desiredRelSet.has(profileEntry.rel)) {
    if (fs.existsSync(path.join(resolvedRoot, ...profileRel.split('/')))) deletedSet.add(profileRel);
  }

  // 清理 Common/spa 中不再存在于内置 spa-dist 的陈旧文件
  const spaTargetRoot = path.join(resolvedRoot, 'Common', 'spa');
  if (fs.existsSync(spaTargetRoot)) {
    for (const { rel } of walkFiles(spaTargetRoot)) {
      const archiveRel = `Common/spa/${rel}`;
      if (!desiredRelSet.has(archiveRel)) deletedSet.add(archiveRel);
    }
  }

  const deletedFiles = Array.from(deletedSet).sort();
  const changedFiles = uniqueSorted(writtenFiles.concat(deletedFiles));

  const preservedSet = new Set();
  for (const entry of moduleEntries) {
    if (entry.format === 'html' || entry.format === 'json') preservedSet.add(entry.rel);
  }
  if (profileEntry && !deletedSet.has(profileRel)) preservedSet.add(profileRel);
  const preservedFiles = Array.from(preservedSet)
    .filter((rel) => !deletedSet.has(rel))
    .sort();

  const result = {
    ...emptyResult,
    filesScanned,
    filesMatched: parsedEntries.length,
    filesChanged: changedFiles.length,
    changedFiles,
    writtenFiles,
    deletedFiles,
    preservedFiles,
    sources,
    skipped,
    errors: [],
    stats: normalizedStats,
    documents: docs.length,
    profile,
  };

  if (!write) return result;

  // 5. 写盘：新文档/查看器/根入口先写，清单最后写
  for (const [rel, entry] of desired) {
    const full = path.join(resolvedRoot, ...rel.split('/'));
    const existing = readFileBufferIfExists(full);
    if (sameContent(existing, entry)) continue;
    fs.mkdirSync(path.dirname(full), { recursive: true });
    if (entry.kind === 'binary') fs.writeFileSync(full, entry.content);
    else fs.writeFileSync(full, entry.content, 'utf8');
  }

  // 6. 删除被替换的旧数据文件与陈旧 SPA 文件（保留媒体/其他 JSON/配置）
  for (const rel of deletedFiles) {
    const full = path.join(resolvedRoot, ...rel.split('/'));
    try {
      if (fs.statSync(full).isFile()) fs.unlinkSync(full);
    } catch {
      /* 已被移除或不存 */
    }
  }

  return result;
}

export const migrateArchive = migrateArchiveFields;
