/**
 * v5.6.2：长说说全文标记类型兼容（借鉴上游 collectors/modules/messages.ts hasMoreCon）
 *
 * 接口的 has_more_con / rt_has_more_con 可能是 1、"1" 或 true；
 * 旧实现只认 === 1，字符串/布尔值会跳过全文抓取，正文停留在截断值。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

function loadCollector(requested) {
  const indicatorCalls = [];
  const sandbox = {
    console: { log() {}, info() {}, warn() {}, error() {}, debug() {} },
    Promise,
    QZone_Config: { Messages: { isFull: true } },
    QZone: {},
    StatusIndicator: class {
      constructor(name) { this.name = name; }
      setTotal() {}
      async setIndex() {}
      setItem() {}
      addSkip() { indicatorCalls.push('skip'); }
      addDownload() {}
      addSuccess() { indicatorCalls.push('success'); }
      addFailed() { indicatorCalls.push('failed'); }
      complete() {}
    },
    API: {
      Common: { isNewItem: () => true },
      Utils: { toJson: (raw) => (typeof raw === 'string' ? JSON.parse(raw) : raw) },
      Messages: {
        getFullContent: async (tid) => {
          requested.push(tid);
          return JSON.stringify({ code: 0, content: `full-${tid}` });
        },
      },
    },
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(
    `window.QZoneCollectors = window.QZoneCollectors || {};`,
    sandbox
  );
  vm.runInContext(
    readFileSync(path.join(rootDir, 'src/engine/collectors/messages.js'), 'utf8'),
    sandbox,
    { filename: 'collectors/messages.js' }
  );
  return { sandbox, collector: sandbox.QZoneCollectors.Messages, indicatorCalls };
}

function loadApiMessages() {
  const sandbox = { console: { log() {}, info() {}, warn() {}, error() {} }, window: {} };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(
    readFileSync(path.join(rootDir, 'src/engine/api/modules/messages.js'), 'utf8'),
    sandbox,
    { filename: 'api/modules/messages.js' }
  );
  return vm.runInContext('API_MODULE_MESSAGES', sandbox);
}

describe('长说说 has_more_con 类型兼容（v5.6.2）', () => {
  it('"1" / true / 1 都会触发全文抓取', async () => {
    const requested = [];
    const items = [
      { tid: 'num', has_more_con: 1 },
      { tid: 'str', has_more_con: '1' },
      { tid: 'bool', rt_has_more_con: true },
      { tid: 'none', has_more_con: 0, rt_has_more_con: '0' },
    ];
    const { collector } = loadCollector(requested);
    await collector.getAllFullContent(items);
    expect(requested).toEqual(['num', 'str', 'bool']);
    expect(items[1].content).toBe('full-str');
    expect(items[2].content).toBe('full-bool');
    expect(items[3].content).toBeUndefined();
  });

  it('getMoreItems 对 "1" / true 同样生效', () => {
    const api = loadApiMessages();
    const list = [
      { tid: 'a', has_more_con: 1 },
      { tid: 'b', has_more_con: '1' },
      { tid: 'c', rt_has_more_con: true },
      { tid: 'd', has_more_con: 0 },
      { tid: 'e', has_more_con: false },
    ];
    expect(api.getMoreItems(list).map((x) => x.tid)).toEqual(['a', 'b', 'c']);
    expect(api.getMoreCount(list)).toBe(3);
  });
});
