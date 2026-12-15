/**
 * 同步内置表情清单到渲染层 src（v5.6 瘦身）
 *
 * 背景：QZone 昵称/内容里的表情是 `[em]e327806[/em]` 代码，应用界面需要把它渲染成图。
 * 内置表情库在 desktop/assets/emoticons，由主进程经 IPC `emoticons:get` 内联为 data URL；
 * 渲染层不再保存第二份表情文件（旧版会复制 543 个文件到 src/renderer/public/emoticons，
 * 再被 Vite 带进 renderer/dist 和 app.asar，与 assets/emoticons 完全重复）。
 * 本脚本只负责把「id → 真实文件名」清单同步到渲染层 src，供测试与后续工具使用。
 *
 * 用法：node scripts/sync-emoticons.mjs [--check]
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const CHECK = process.argv.includes('--check');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'assets/emoticons');
/** 渲染层清单（roster 给出真实文件名，避免按扩展名猜错） */
const MANIFEST_SRC = join(SRC, 'manifest.json');
const MANIFEST_DEST = join(ROOT, 'src/renderer/src/assets/emoticons-manifest.json');

if (!existsSync(SRC)) {
  console.error(`[sync-emoticons] 源目录不存在：${SRC}`);
  process.exit(1);
}

/**
 * 生成「表情 id → 实际文件名」映射（v4.7.1）
 * 必须按真实扩展名，不能猜：经典表情是 .gif，而魔法表情（e327xxx）多为 .png。
 */
function buildRoster() {
  const dir = join(SRC, 'qq');
  const roster = {};
  if (!existsSync(dir)) return roster;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (!e.isFile()) continue;
    const m = /^e(\d+)\.(gif|png|jpe?g)$/i.exec(e.name);
    if (m) roster[m[1]] = e.name;
  }
  return roster;
}

const roster = buildRoster();

if (CHECK) {
  if (!existsSync(MANIFEST_DEST)) {
    console.error('[sync-emoticons] 渲染层清单缺失，请运行 npm run gen:emoticons');
    process.exit(1);
  }
  const uiManifest = JSON.parse(readFileSync(MANIFEST_DEST, 'utf8'));
  if (JSON.stringify(uiManifest.roster || {}) !== JSON.stringify(roster)) {
    console.error('[sync-emoticons] 渲染层表情清单与本地文件不一致，请运行 npm run gen:emoticons');
    process.exit(1);
  }
  console.log(`[sync-emoticons] 渲染层表情清单与内置库一致（清单 ${Object.keys(roster).length} 项）`);
  process.exit(0);
}

// 清单同步到渲染层 src：id → 真实文件名
mkdirSync(dirname(MANIFEST_DEST), { recursive: true });
const srcManifest = JSON.parse(readFileSync(MANIFEST_SRC, 'utf8'));
srcManifest.roster = roster;
writeFileSync(MANIFEST_DEST, JSON.stringify(srcManifest, null, 2) + '\n', 'utf8');

console.log(
  `[sync-emoticons] 已同步表情清单 → src/renderer/src/assets/emoticons-manifest.json` +
  `（${Object.keys(roster).length} 项）`
);
