import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
import { Channels } from '../../src/shared/ipc-contract.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');

describe('engine:api-call 桥接', () => {
  it('IPC 契约新增 engine:api-call 且不修改既有通道值', () => {
    expect(Channels.engine.apiCall).toBe('engine:api-call');
    expect(Channels.engine.cookieGet).toBe('engine:cookie-get');
    expect(Channels.engine.networkJson).toBe('engine:network-json');
  });

  it('主进程 ipc/engine.js 注册 apiCall 并路由到 qzoneApiHost', () => {
    const src = readFileSync(join(ROOT, 'src/main/ipc/engine.js'), 'utf8');
    expect(src).toContain('Channels.engine.apiCall');
    expect(src).toContain('qzoneApiHost.call(endpointId, params, options)');
    expect(src).toContain('guardInvoke(Channels.engine.apiCall');
    expect(src).toContain('options.url = payload.url.trim()');
    expect(src).toContain('options.includeRaw = true');
  });

  it('preload 适配层暴露 QZonePlatform.api.call 并转发 engine:api-call', async () => {
    const invoke = vi.fn(async () => ({ ok: true, status: 200, data: { code: 0 } }));
    const post = vi.fn();
    const sandbox = {
      console: { log() {}, info() {}, warn() {}, error() {}, debug() {} },
      window: { engineBridge: { invoke, post } },
    };
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(readFileSync(join(ROOT, 'src/engine/desktop-adapters.js'), 'utf8'), sandbox, {
      filename: 'desktop-adapters.js',
    });
    const platform = sandbox.window.QZonePlatform;
    expect(platform).toBeTruthy();
    expect(typeof platform.api.call).toBe('function');

    const result = await platform.api.call(
      'userInfo',
      { uin: '2', vuin: '10001', fupdate: 1 },
      { timeoutMs: 20000, retries: 2 },
    );
    expect(result).toEqual({ ok: true, status: 200, data: { code: 0 } });
    expect(invoke).toHaveBeenCalledWith('engine:api-call', {
      endpointId: 'userInfo',
      params: { uin: '2', vuin: '10001', fupdate: 1 },
      options: { timeoutMs: 20000, retries: 2 },
    });

    await platform.api.call('userInfo');
    expect(invoke).toHaveBeenLastCalledWith('engine:api-call', {
      endpointId: 'userInfo',
      params: {},
      options: {},
    });

    const byUrl = await platform.api.callByUrl(
      'https://user.qzone.qq.com/proxy/domain/taotao.qq.com/cgi-bin/emotion_cgi_msglist_v6',
      { uin: '2' },
      { retries: 1 },
    );
    expect(byUrl).toEqual({ ok: true, status: 200, data: { code: 0 } });
    expect(invoke).toHaveBeenLastCalledWith('engine:api-call', {
      url: 'https://user.qzone.qq.com/proxy/domain/taotao.qq.com/cgi-bin/emotion_cgi_msglist_v6',
      params: { uin: '2' },
      options: { retries: 1 },
      includeRaw: true,
    });
  });

  it('静态守卫：适配层不再直接拼旧权限探测接口', () => {
    const adapter = readFileSync(join(ROOT, 'src/engine/desktop-adapters.js'), 'utf8');
    expect(adapter).toContain("bridge.invoke('engine:api-call'");
    expect(adapter).not.toContain('main_page_cgi');
  });

  it('主进程登录态 / 好友 / 目标校验优先走 Node 内核并保留引擎回退', () => {
    const auth = readFileSync(join(ROOT, 'src/main/ipc/auth.js'), 'utf8');
    expect(auth).toContain("from '../services/qzone-queries.js'");
    expect(auth).toContain('queryLoginStatus');
    expect(auth).toContain('engineBridge.getLoginStatus()');
    const backup = readFileSync(join(ROOT, 'src/main/ipc/backup.js'), 'utf8');
    expect(backup).toContain('queryFriendsList');
    expect(backup).toContain('queryValidateTarget');
    expect(backup).toContain('qzoneApiHost');
    expect(backup).toContain('__engineCommands.listFriends');
  });
});
