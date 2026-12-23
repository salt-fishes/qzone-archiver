#!/usr/bin/env node
/**
 * 档案旧数据 → v2 迁移器 CLI 包装（核心位于 src/main/services/archive-migrator.mjs）
 *
 * 用法：
 *   node scripts/migrate-archive-fields.mjs <档案根目录>          # 预览（不写盘）
 *   node scripts/migrate-archive-fields.mjs <档案根目录> --write  # 原地迁移
 *
 * 支持旧版 SPA、旧 HTML 导出的 Module/json/*.js、旧 JSON 导出的原始 .json。
 * 无结构化模块数据时安全拒绝；预解析/结构校验失败时整体中止。
 */
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  migrateArchiveFields,
  migrateArchive,
  parseWindowAssignment,
  serializeWindowAssignment,
} from '../src/main/services/archive-migrator.mjs';

export { migrateArchiveFields, migrateArchive, parseWindowAssignment, serializeWindowAssignment };

function main() {
  const args = process.argv.slice(2);
  const root = args.find((arg) => !arg.startsWith('--'));
  const write = args.includes('--write');
  if (!root) {
    console.error('用法: node scripts/migrate-archive-fields.mjs <档案根目录> [--write]');
    process.exitCode = 1;
    return;
  }
  let result;
  try {
    result = migrateArchiveFields(root, { write });
  } catch (e) {
    console.error('迁移异常：', e && e.stack ? e.stack : e);
    process.exitCode = 1;
    return;
  }
  if (result.alreadyV2) {
    console.log('档案已是 v2，无需迁移（0 变化）');
    return;
  }
  if (result.aborted) {
    if (result.unsupported) {
      console.error('无法迁移：未找到可迁移的结构化旧数据（未写入、未删除任何文件）');
    } else {
      console.error('迁移中止：旧数据文件无法解析或结构不符合预期，未写入、未删除任何文件');
    }
    for (const error of result.errors) {
      console.error(`  ${error.file ? `${error.file}: ` : ''}${error.message}`);
    }
    process.exitCode = 1;
    return;
  }
  const sourceLabels = { spa: '旧版 SPA', html: '旧版 HTML', json: '旧版 JSON' };
  console.log(
    `${write ? '已迁移' : '预览'}：扫描 ${result.filesScanned} 个旧数据文件，` +
      `${result.filesChanged} 个变更${write ? '（已写盘）' : '（加 --write 执行写盘）'}`
  );
  if (result.sources.length) {
    console.log('  数据来源：');
    for (const source of result.sources) {
      console.log(`    ${source.module}: ${sourceLabels[source.type] || source.type}（${source.files.length} 个文件）`);
    }
  }
  if (result.writtenFiles.length) {
    console.log('  写入/覆盖：');
    for (const file of result.writtenFiles) console.log(`    ${file}`);
  }
  if (result.deletedFiles.length) {
    console.log('  删除旧文件：');
    for (const file of result.deletedFiles) console.log(`    ${file}`);
  }
  if (result.preservedFiles.length) {
    console.log('  保留原始数据文件：');
    for (const file of result.preservedFiles) console.log(`    ${file}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main();
}
