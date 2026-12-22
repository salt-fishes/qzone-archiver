/**
 * v5.6.2：toJson 四级兜底去 eval（借鉴上游 core/shared/json.ts）
 *
 * 旧实现 JSON.parse 失败后直接 eval("(" + json + ")")，既可能被恶意/脏数据注入，
 * 也无法处理 QQ 相册 cgi_list_photo 返回的未闭合字符串 / 裸换行。
 * 新链路：JSON.parse → 修复非法转义重试 → JSON5.parse → jsonrepair + JSON.parse。
 * 同时在独立 vm 中加载 vendor/json 下的 JSON5 与 jsonrepair（与引擎注入顺序一致）。
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

let sandbox;
let API;

beforeAll(() => {
  sandbox = {
    console: { log() {}, info() {}, warn() {}, error() {}, debug() {} },
    setTimeout,
    clearTimeout,
    REST_URLS: {},
    window: {},
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.self = sandbox;
  vm.createContext(sandbox);

  const run = (rel) => {
    vm.runInContext(readFileSync(path.join(rootDir, 'src/engine', rel), 'utf8'), sandbox, { filename: rel });
  };
  // 与 main/services/engine-bridge.js ENGINE_SCRIPTS 一致的依赖顺序
  run('vendor/json/json5.min.js');
  run('vendor/json/jsonrepair.min.js');
  run('api/network.js');
  vm.runInContext('API = { Utils: Object.assign({}, API_NETWORK_METHODS) };', sandbox);
  API = vm.runInContext('API', sandbox);
});

describe('toJson 脏 JSON 兜底（v5.6.2）', () => {
  it('标准 JSON 与 JSONP 正常解析', () => {
    expect(API.Utils.toJson('{"code":0,"items":[1,2]}')).toEqual({ code: 0, items: [1, 2] });
    expect(API.Utils.toJson('_Callback({"code":0});', /^_Callback\(/)).toEqual({ code: 0 });
    expect(API.Utils.toJson('  _preloadCallback({ "a": 1 })  ')).toEqual({ a: 1 });
  });

  it('非法转义（裸反斜杠）走第二级修复', () => {
    // JSON 文本里是 a\x41b：\x 不是合法 JSON 转义，第二级会补成 \\x
    const raw = '{"content":"a\\x41b","path":"C:\\\\data"}';
    expect(API.Utils.toJson(raw)).toEqual({ content: 'a\\x41b', path: 'C:\\data' });
  });

  it('JSON5 特性（单引号 / 尾逗号 / 注释）可解析', () => {
    const raw = "{ code: 0, // 注释\n message: 'hello', list: [1, 2,], }";
    expect(API.Utils.toJson(raw)).toEqual({ code: 0, message: 'hello', list: [1, 2] });
  });

  it('未闭合字符串 / 裸换行等脏 JSON 由 jsonrepair 修复', () => {
    const raw = '{"code":0,"message":"ok","desc":"第一行\n第二行","list":[{"id":1}]}';
    // 裸换行可先被 JSON5 尝试失败，最终 jsonrepair 正常恢复
    expect(API.Utils.toJson(raw)).toEqual({
      code: 0,
      message: 'ok',
      desc: '第一行\n第二行',
      list: [{ id: 1 }],
    });

    // 未闭合字符串（真实 QQ 相册脏 JSON 形态）
    const broken = '{"code":0,"data":{"photoList":[{"name":"旅行","desc":"未闭合';
    const repaired = API.Utils.toJson(broken + '"]}}');
    expect(repaired.data.photoList[0].name).toBe('旅行');
  });

  it('不再执行任意 JS（eval 注入探针不会运行）', () => {
    sandbox.__pwned = 0;
    expect(() => API.Utils.toJson('(function(){globalThis.__pwned=1; return {};})()')).toThrow();
    expect(sandbox.__pwned).toBe(0);
  });
});
