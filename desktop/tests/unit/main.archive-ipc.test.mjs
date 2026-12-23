/**
 * 档案迁移 IPC：目录校验、预览/迁移返回、成功后历史记录与推送
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const {
  handlers,
  runMock,
  recordMigrationMock,
  getHistoryMock,
  sendToUiMock,
  loggerMock,
} = vi.hoisted(() => ({
  handlers: new Map(),
  runMock: vi.fn(),
  recordMigrationMock: vi.fn(),
  getHistoryMock: vi.fn(),
  sendToUiMock: vi.fn(),
  loggerMock: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

vi.mock('electron', () => ({
  ipcMain: {
    handle: (channel, fn) => handlers.set(channel, fn),
  },
}));

vi.mock('../../src/main/services/archive-migration-host.js', () => ({
  archiveMigrationHost: { run: runMock },
}));

vi.mock('../../src/main/services/backup-stats.js', () => ({
  backupStats: { recordMigration: recordMigrationMock, getHistory: getHistoryMock },
}));

vi.mock('../../src/main/services/engine-bridge.js', () => ({
  sendToUi: sendToUiMock,
}));

vi.mock('../../src/main/services/logger.js', () => ({ logger: loggerMock }));

const { registerArchiveIpc } = await import('../../src/main/ipc/archive.js');
const { Channels, PushChannels } = await import('../../src/shared/ipc-contract.mjs');

registerArchiveIpc();
const previewHandler = handlers.get(Channels.archive.migratePreview);
const migrateHandler = handlers.get(Channels.archive.migrate);

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zoneexport-archive-ipc-'));
const dir = path.join(tmpRoot, 'archive');
const file = path.join(tmpRoot, 'not-a-dir.txt');
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(file, 'x');

function makeResult(overrides = {}) {
  return {
    alreadyV2: false,
    aborted: false,
    unsupported: false,
    filesChanged: 2,
    changedFiles: ['Common/archive.js', 'Messages/data/index.js'],
    writtenFiles: ['Common/archive.js', 'Messages/data/index.js'],
    deletedFiles: [],
    preservedFiles: ['Messages/json/messages.js'],
    sources: [{ module: 'Messages', type: 'html', files: ['Messages/json/messages.js'] }],
    skipped: [],
    errors: [],
    stats: { messages: 1 },
    documents: 1,
    profile: { uin: '12345', nickname: '旧昵称' },
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  getHistoryMock.mockReturnValue([{ taskId: 'migration-1', source: 'migration' }]);
});

afterAll(() => {
  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

describe('archive IPC 目录校验', () => {
  it('缺少目录 / 不存在 / 不是目录时直接拒绝，不启动 worker', async () => {
    expect(await previewHandler({}, {})).toMatchObject({ ok: false, error: '请选择旧档案目录' });
    expect(await previewHandler({}, { root: path.join(tmpRoot, 'missing') })).toMatchObject({
      ok: false,
      error: '所选目录不存在或无法访问',
    });
    expect(await migrateHandler({}, { root: file })).toMatchObject({
      ok: false,
      error: '所选路径不是目录',
    });
    expect(runMock).not.toHaveBeenCalled();
  });
});

describe('archive:migrate-preview', () => {
  it('透传 worker 预览结果，不写历史不推送', async () => {
    const result = makeResult();
    runMock.mockResolvedValue({ ok: true, result });
    const res = await previewHandler({}, { root: dir });
    expect(res).toEqual({ ok: true, result });
    expect(runMock).toHaveBeenCalledWith('preview', path.resolve(dir));
    expect(recordMigrationMock).not.toHaveBeenCalled();
    expect(sendToUiMock).not.toHaveBeenCalled();
  });

  it('worker 失败时返回 { ok:false, error }', async () => {
    runMock.mockResolvedValue({ ok: false, error: '迁移进程异常退出（code 1）' });
    const res = await previewHandler({}, { root: dir });
    expect(res).toEqual({ ok: false, error: '迁移进程异常退出（code 1）' });
    expect(loggerMock.warn).toHaveBeenCalled();
  });
});

describe('archive:migrate', () => {
  it('迁移成功后写入 source=migration 历史并推送 history-changed', async () => {
    const result = makeResult();
    runMock.mockResolvedValue({ ok: true, result });
    const entry = { taskId: 'migration-1', source: 'migration', targetDir: path.resolve(dir) };
    recordMigrationMock.mockResolvedValue(entry);

    const res = await migrateHandler({}, { root: dir });
    expect(res.ok).toBe(true);
    expect(res.result).toEqual(result);
    expect(res.history).toEqual(entry);
    expect(runMock).toHaveBeenCalledWith('migrate', path.resolve(dir));
    expect(recordMigrationMock).toHaveBeenCalledWith({
      targetDir: path.resolve(dir),
      profile: result.profile,
      stats: result.stats,
      sources: result.sources,
      startedAt: expect.any(Number),
    });
    expect(sendToUiMock).toHaveBeenCalledWith(PushChannels.backupHistoryChanged, [
      { taskId: 'migration-1', source: 'migration' },
    ]);
  });

  it('已是 v2 或中止（未写盘）时不写历史、不推送', async () => {
    const already = makeResult({ alreadyV2: true, filesChanged: 0 });
    runMock.mockResolvedValue({ ok: true, result: already });
    const r1 = await migrateHandler({}, { root: dir });
    expect(r1).toEqual({ ok: true, result: already });

    const aborted = makeResult({
      aborted: true,
      unsupported: true,
      filesChanged: 0,
      errors: [{ file: '', message: '未检测到可迁移的模块结构化数据' }],
    });
    runMock.mockResolvedValue({ ok: true, result: aborted });
    const r2 = await migrateHandler({}, { root: dir });
    expect(r2).toEqual({ ok: true, result: aborted });

    expect(recordMigrationMock).not.toHaveBeenCalled();
    expect(sendToUiMock).not.toHaveBeenCalled();
  });

  it('历史记录写入失败不影响迁移成功返回', async () => {
    const result = makeResult();
    runMock.mockResolvedValue({ ok: true, result });
    recordMigrationMock.mockRejectedValue(new Error('磁盘只读'));

    const res = await migrateHandler({}, { root: dir });
    expect(res.ok).toBe(true);
    expect(res.result).toEqual(result);
    expect(res.history).toBeNull();
    expect(sendToUiMock).not.toHaveBeenCalled();
    expect(loggerMock.warn).toHaveBeenCalled();
  });
});
