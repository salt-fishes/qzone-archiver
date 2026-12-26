/**
 * MIME → 文件后缀回归（v5.6.1 现场 bug）
 *
 * 背景：主进程 engine:network-mimetype 返回完整 Content-Type（image/jpeg），
 * 引擎 getFileSuffix 旧实现直接 `'.' + data` → 后缀变成 `.image/jpeg`。
 * 下载器落盘时 sanitizeDownloadName 会清洗为 `xxxx.jpeg`，但数据里
 * custom_filepath/custom_filename 仍写 `xxxx.image/jpeg`，
 * 查看器按路径加载 404（图片全部回落在线链接/占位符）。
 *
 * 本测试锁定：桌面适配层 + fs-utils 链路下 autoFileSuffix 必须输出 `.jpeg`。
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
  const calls = [];
  const mimeByUrl = {};
  sandbox = {
    console: { log() {}, info() {}, warn() {}, error() {}, debug() {} },
    setTimeout,
    clearTimeout,
    Uint8Array,
    ArrayBuffer,
    Blob,
    URL,
    TextDecoder,
    TextEncoder,
    window: {
      engineBridge: {
        invoke(channel, payload) {
          calls.push({ channel, payload });
          return Promise.resolve(mimeByUrl[payload && payload.url] || '');
        },
        post() {},
      },
    },
    QZone_Config: { Common: { isAutoFileSuffix: true, autoFileSuffixTimeOut: 30 } },
    checkExportState: async () => false,
  };
  sandbox.globalThis = sandbox;
  sandbox.__mimeByUrl = mimeByUrl;
  sandbox.__calls = calls;
  vm.createContext(sandbox);
  vm.runInContext(
    readFileSync(path.join(rootDir, 'src/engine/desktop-adapters.js'), 'utf8'),
    sandbox,
    { filename: 'desktop-adapters.js' }
  );
  vm.runInContext(
    readFileSync(path.join(rootDir, 'src/engine/api/fs-utils.js'), 'utf8'),
    sandbox,
    { filename: 'api/fs-utils.js' }
  );
  const platform = vm.runInContext('window.QZonePlatform', sandbox);
  sandbox.API = {
    Utils: {
      ...vm.runInContext('API_FS_METHODS', sandbox),
      makeViewUrl: (url) => url,
      makeDownloadUrl: (url) => url,
      toHttps: (url) => String(url).replace(/^http:\/\//i, 'https://'),
      getMimeType: (url, timeout) => platform.network.getMimeType(url, timeout),
    },
  };
  API = sandbox.API;
});

describe('MIME → 文件后缀', () => {
  it('完整 Content-Type 只取子类型并去掉参数', () => {
    expect(API.Utils.mimeToSuffix('image/jpeg')).toBe('.jpeg');
    expect(API.Utils.mimeToSuffix('image/png; charset=binary')).toBe('.png');
    expect(API.Utils.mimeToSuffix('image/gif')).toBe('.gif');
    expect(API.Utils.mimeToSuffix('video/mp4')).toBe('.mp4');
    expect(API.Utils.mimeToSuffix('image/svg+xml')).toBe('.svg');
    expect(API.Utils.mimeToSuffix('IMAGE/JPEG')).toBe('.jpeg');
  });

  it('常用 MIME 显式映射表输出准确扩展名（v5.6.2）', () => {
    expect(API.Utils.mimeToSuffix('image/jpg')).toBe('.jpeg');
    expect(API.Utils.mimeToSuffix('image/pjpeg')).toBe('.jpeg');
    expect(API.Utils.mimeToSuffix('audio/mpeg')).toBe('.mp3');
    expect(API.Utils.mimeToSuffix('audio/mp3')).toBe('.mp3');
    expect(API.Utils.mimeToSuffix('video/x-m4v')).toBe('.mp4');
    expect(API.Utils.mimeToSuffix('image/x-icon')).toBe('.ico');
    expect(API.Utils.mimeToSuffix('image/vnd.microsoft.icon')).toBe('.ico');
    expect(API.Utils.mimeToSuffix('audio/x-wav')).toBe('.wav');
    expect(API.Utils.mimeToSuffix('video/quicktime')).toBe('.mov');
    expect(API.Utils.mimeToSuffix('application/x-javascript')).toBe('.js');
    expect(API.Utils.mimeToSuffix('text/plain; charset=utf-8')).toBe('.txt');
  });

  it('兼容旧式子类型输入与空值', () => {
    expect(API.Utils.mimeToSuffix('jpeg')).toBe('.jpeg');
    expect(API.Utils.mimeToSuffix('')).toBe('');
    expect(API.Utils.mimeToSuffix(null)).toBe('');
    expect(API.Utils.mimeToSuffix('application/octet-stream')).toBe('');
    expect(API.Utils.mimeToSuffix('binary/octet-stream')).toBe('');
  });

  it('autoFileSuffix 经桌面桥探测后输出正常扩展名', async () => {
    sandbox.__mimeByUrl['https://example.com/a?x=1'] = 'image/jpeg';
    sandbox.__calls.length = 0;
    const suffix = await API.Utils.autoFileSuffix('http://example.com/a?x=1');
    expect(suffix).toBe('.jpeg');
    expect(sandbox.__calls[0].channel).toBe('engine:network-mimetype');
    expect(sandbox.__calls[0].payload.url).toBe('https://example.com/a?x=1');
    expect(sandbox.__calls[0].payload.timeout).toBe(30000);
  });

  it('MIME 探测失败时返回空后缀（不生成 .image/... 这类畸形名）', async () => {
    const suffix = await API.Utils.autoFileSuffix('http://example.com/b?x=2');
    expect(suffix).toBe('');
  });
});
