/**
 * 档案迁移 utility 处理器 + 主进程迁移宿主（独立 utilityProcess 模式）
 */
import { EventEmitter } from 'node:events';
import { afterAll, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

vi.mock('electron', () => ({
  app: { getPath: () => process.env.TEMP || '/tmp' },
  utilityProcess: { fork: vi.fn() },
}));

const { handleArchiveMigratorMessage } = await import(
  '../../src/main/utility/archive-migrator-handler.mjs'
);
const { createArchiveMigrationHost } = await import(
  '../../src/main/services/archive-migration-host.js'
);

const tmpRoots = [];

function makeRoot(prefix) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tmpRoots.push(root);
  return root;
}

function writeFile(root, rel, content) {
  const full = path.join(root, ...rel.split('/'));
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
  return full;
}

function writeHtmlArchive(prefix) {
  const root = makeRoot(prefix);
  writeFile(root, 'Common/json/user.js', 'window.userInfo = {"uin":"12345","nick":"旧昵称"};');
  writeFile(
    root,
    'Messages/json/messages.js',
    'window.messages = [{"tid":"m1","custom_content":"说说","created_time":1704067200}];'
  );
  return root;
}

class FakeWorker extends EventEmitter {
  constructor(responseFactory = null) {
    super();
    this.sent = [];
    this.killed = false;
    this.responseFactory = responseFactory;
    this.stdout = new EventEmitter();
    this.stderr = new EventEmitter();
  }

  postMessage(message) {
    this.sent.push(message);
    if (typeof this.responseFactory === 'function') {
      queueMicrotask(() => {
        const response = this.responseFactory(message);
        if (response) this.emit('message', response);
      });
    }
  }

  kill() {
    this.killed = true;
  }
}

const silentLog = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };

afterAll(() => {
  for (const root of tmpRoots) {
    try {
      fs.rmSync(root, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
});

describe('handleArchiveMigratorMessage', () => {
  it('preview 只读返回结构化结果；migrate 写入 v2；未知动作/缺目录返回结构化错误', () => {
    const root = writeHtmlArchive('qzone-worker-handler-');
    const preview = handleArchiveMigratorMessage({ id: 1, action: 'preview', root });
    expect(preview.id).toBe(1);
    expect(preview.ok).toBe(true);
    expect(preview.result.aborted).toBe(false);
    expect(preview.result.sources).toEqual([
      expect.objectContaining({ module: 'Messages', type: 'html' }),
    ]);
    expect(fs.existsSync(path.join(root, 'Common/archive.js'))).toBe(false);

    const migrated = handleArchiveMigratorMessage({ id: 2, action: 'migrate', root });
    expect(migrated.ok).toBe(true);
    expect(migrated.result.filesChanged).toBeGreaterThan(0);
    expect(fs.existsSync(path.join(root, 'Common/archive.js'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'Messages/json/messages.js'))).toBe(true);

    const badAction = handleArchiveMigratorMessage({ id: 3, action: 'delete', root });
    expect(badAction).toMatchObject({ id: 3, ok: false });
    expect(badAction.error.message).toContain('未知迁移动作');

    const noRoot = handleArchiveMigratorMessage({ id: 4, action: 'preview', root: '' });
    expect(noRoot).toMatchObject({ id: 4, ok: false });
    expect(noRoot.error.message).toContain('缺少档案目录');
  });
});

describe('createArchiveMigrationHost', () => {
  it('启动 worker、发送请求并在响应后回收进程', async () => {
    const root = '/tmp/archive-preview';
    const worker = new FakeWorker((message) => ({
      id: message.id,
      ok: true,
      result: { sources: [{ module: 'Messages', type: 'html', files: [] }] },
    }));
    const spawnWorker = vi.fn(() => {
      queueMicrotask(() => worker.emit('spawn'));
      return worker;
    });
    const host = createArchiveMigrationHost({ spawnWorker, log: silentLog });

    const res = await host.run('preview', root);
    expect(res).toEqual({
      ok: true,
      result: { sources: [{ module: 'Messages', type: 'html', files: [] }] },
    });
    expect(spawnWorker).toHaveBeenCalledTimes(1);
    expect(worker.sent).toHaveLength(1);
    expect(worker.sent[0]).toMatchObject({ action: 'preview', root });
    expect(worker.killed).toBe(true);
    expect(host.isBusy()).toBe(false);
  });

  it('同一时间只允许一个迁移任务', async () => {
    const worker = new FakeWorker();
    const spawnWorker = vi.fn(() => {
      queueMicrotask(() => worker.emit('spawn'));
      return worker;
    });
    const host = createArchiveMigrationHost({ spawnWorker, log: silentLog });

    const first = host.run('preview', '/tmp/a');
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(worker.sent).toHaveLength(1);

    const second = await host.run('migrate', '/tmp/b');
    expect(second.ok).toBe(false);
    expect(second.error).toContain('已有迁移任务正在进行中');
    expect(spawnWorker).toHaveBeenCalledTimes(1);

    worker.emit('message', { id: worker.sent[0].id, ok: true, result: { ok: 1 } });
    expect(await first).toEqual({ ok: true, result: { ok: 1 } });
    expect(worker.killed).toBe(true);
  });

  it('worker 返回失败或异常退出时返回结构化错误并回收进程', async () => {
    const failedWorker = new FakeWorker((message) => ({
      id: message.id,
      ok: false,
      error: { message: '解析失败' },
    }));
    const host1 = createArchiveMigrationHost({
      spawnWorker: () => {
        queueMicrotask(() => failedWorker.emit('spawn'));
        return failedWorker;
      },
      log: silentLog,
    });
    const failed = await host1.run('migrate', '/tmp/x');
    expect(failed).toEqual({ ok: false, error: '解析失败' });
    expect(failedWorker.killed).toBe(true);

    const exitWorker = new FakeWorker();
    const host2 = createArchiveMigrationHost({
      spawnWorker: () => {
        queueMicrotask(() => {
          exitWorker.emit('spawn');
          exitWorker.emit('exit', 3);
        });
        return exitWorker;
      },
      log: silentLog,
    });
    const exited = await host2.run('preview', '/tmp/y');
    expect(exited.ok).toBe(false);
    expect(exited.error).toContain('异常退出');
    expect(exitWorker.killed).toBe(true);
  });

  it('spawn 失败时返回启动失败错误', async () => {
    const host = createArchiveMigrationHost({
      spawnWorker: () => {
        throw new Error('fork 失败');
      },
      log: silentLog,
    });
    const result = await host.run('preview', '/tmp/z');
    expect(result.ok).toBe(false);
    expect(result.error).toContain('迁移进程启动失败');
  });
});
