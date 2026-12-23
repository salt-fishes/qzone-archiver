/**
 * 应用内「迁移旧档案」入口静态守卫：契约 / preload / 类型 / 视图 / 弹窗 / 教程
 */
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const contract = read('src/shared/ipc-contract.mjs');
const preload = read('src/preload/ui-bridge.mjs');
const envDts = read('src/renderer/src/env.d.ts');
const archives = read('src/renderer/src/views/ArchivesView.vue');
const modal = read('src/renderer/src/components/archive/MigrateArchiveModal.vue');
const tutorial = read('src/renderer/src/views/TutorialView.vue');

describe('应用内迁移入口（契约 / preload / 类型）', () => {
  it('IPC 契约只增 archive 预览/迁移通道', () => {
    expect(contract).toContain("migratePreview: 'archive:migrate-preview'");
    expect(contract).toContain("migrate: 'archive:migrate'");
  });

  it('preload 暴露 window.api.archive.migratePreview / migrate', () => {
    expect(preload).toContain('migratePreview: (dir) => invoke(Channels.archive.migratePreview');
    expect(preload).toContain('migrate: (dir) => invoke(Channels.archive.migrate');
  });

  it('env.d.ts 提供迁移结果与 archive API 类型', () => {
    expect(envDts).toContain('type ArchiveMigrationResult');
    expect(envDts).toContain('migratePreview(dir: string): Promise<ArchiveMigrationIpcResult>');
    expect(envDts).toContain('migrate(dir: string): Promise<ArchiveMigrationIpcResult>');
    expect(envDts).toContain('source?: string;');
  });
});

describe('档案列表迁移入口与模态框', () => {
  it('ArchivesView 页头与空状态均有「迁移旧档案」入口，并挂载模态框', () => {
    expect(archives).toContain("import MigrateArchiveModal from '../components/archive/MigrateArchiveModal.vue'");
    expect(archives).toContain('迁移旧档案');
    expect(archives).toContain('MigrateArchiveModal');
    expect(archives).toContain('@migrated="loadHistory"');
    expect(archives).toContain("h.source === 'migration'");
    expect(archives).toContain('migrateOpen = true');
  });

  it('弹窗走预览→确认→结果流程，有删除警告与勾选确认，成功后提供打开浏览/文件夹', () => {
    expect(modal).toContain('window.api.archive.migratePreview');
    expect(modal).toContain('window.api.archive.migrate');
    expect(modal).toContain('NCheckbox');
    expect(modal).toContain('v-model:checked="ackBackup"');
    expect(modal).toContain('我已了解将删除以上旧文件');
    expect(modal).toContain('未写入、未删除任何文件，原目录保持不变');
    expect(modal).toContain('开始迁移');
    expect(modal).toContain('window.api.viewer.open');
    expect(modal).toContain('window.api.fs.showInFolder');
    expect(modal).toContain('已加入「档案列表」');
    expect(modal).toContain(':mask-closable="false"');
    expect(modal).toContain(':close-on-esc="!migrating"');
  });

  it('教程 FAQ 说明旧备份迁移入口与限制', () => {
    expect(tutorial).toContain('旧版备份怎么迁移到新版？');
    expect(tutorial).toContain('迁移旧档案');
    expect(tutorial).toContain('仅 Markdown / Excel 导出缺少结构化数据，无法迁移');
  });
});
