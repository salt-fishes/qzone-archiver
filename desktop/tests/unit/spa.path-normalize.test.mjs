/**
 * v5.6.1：SPA 本地路径历史 MIME 后缀兼容
 *
 * 背景：v5.6.0 及更早版本引擎把完整 Content-Type 当作后缀，导出数据里
 * 的 custom_filepath 形如 `images/<hash>.image/jpeg`；下载器落盘时已由
 * sanitizeDownloadName 清洗为 `<hash>.jpeg`。查看器 resolveModulePath
 * 需要按同一规则归一化历史路径，旧档案无需重新备份即可显示本地图片。
 */
import { describe, expect, it } from 'vitest';
import {
  normalizeLegacyMimeSuffix,
  resolveModulePath,
  legacyMediaCandidates,
} from '../../archive-viewer/src/utils/formatContent.ts';

describe('SPA 历史 MIME 风格后缀归一化', () => {
  it('把 .image/jpeg 等畸形后缀归一化为真实扩展名', () => {
    expect(normalizeLegacyMimeSuffix('images/abc.image/jpeg')).toBe('images/abc.jpeg');
    expect(normalizeLegacyMimeSuffix('Messages/images/abc.image/png')).toBe('Messages/images/abc.png');
    expect(normalizeLegacyMimeSuffix('Messages/images/abc.video/mp4')).toBe('Messages/images/abc.mp4');
    expect(normalizeLegacyMimeSuffix('Messages/images/abc.audio/mpeg')).toBe('Messages/images/abc.mpeg');
    expect(normalizeLegacyMimeSuffix('Messages/images/abc.image/svg+xml')).toBe('Messages/images/abc.svg');
  });

  it('正常路径、空值与远程地址保持不变', () => {
    expect(normalizeLegacyMimeSuffix('images/abc.jpeg')).toBe('images/abc.jpeg');
    expect(normalizeLegacyMimeSuffix('')).toBe('');
    expect(resolveModulePath('https://example.com/a.jpg', 'Messages')).toBe('https://example.com/a.jpg');
    expect(resolveModulePath('data:image/png;base64,AAAA', 'Messages')).toBe('data:image/png;base64,AAAA');
  });

  it('resolveModulePath 兼容旧档案 custom_filepath（不回退远程链接）', () => {
    const legacy = resolveModulePath('images/abc123.image/jpeg', 'Messages');
    expect(legacy).not.toContain('.image/');
    expect(legacy.endsWith('/Messages/images/abc123.jpeg')).toBe(true);

    const withModulePrefix = resolveModulePath('Messages/images/abc123.image/png', 'Messages');
    expect(withModulePrefix.endsWith('/Messages/images/abc123.png')).toBe(true);
    expect(withModulePrefix).not.toContain('/Messages/Messages/');
  });

  it('相册等正常模块路径保持原行为', () => {
    const album = resolveModulePath('Albums/其他/说说和日志相册/01.jpeg', 'Albums');
    expect(album.endsWith('/Albums/其他/说说和日志相册/01.jpeg')).toBe(true);
    expect(album).not.toContain('/Albums/Albums/');
  });

  it('legacyMediaCandidates 为主路径失败提供裸文件 / 嵌套 MIME 目录回退', () => {
    const dev = legacyMediaCandidates('http://127.0.0.1:5175/Shares/images/c716791f.jpeg');
    expect(dev).toEqual([
      'http://127.0.0.1:5175/Shares/images/c716791f',
      'http://127.0.0.1:5175/Shares/images/c716791f.image/jpeg',
    ]);

    // 旧路径本身以 .image/jpeg 结尾时，回退裸文件与归一化 .jpeg，不重复原地址
    const legacy = legacyMediaCandidates('file:///D:/shanmao/Shares/images/c716791f.image/jpeg');
    expect(legacy).toContain('file:///D:/shanmao/Shares/images/c716791f');
    expect(legacy).toContain('file:///D:/shanmao/Shares/images/c716791f.jpeg');
    expect(legacy).not.toContain('file:///D:/shanmao/Shares/images/c716791f.image/jpeg');

    // 视频条目（.video/mp4）
    const video = legacyMediaCandidates('http://127.0.0.1:5175/Messages/images/abc.mp4');
    expect(video).toEqual([
      'http://127.0.0.1:5175/Messages/images/abc',
      'http://127.0.0.1:5175/Messages/images/abc.video/mp4',
    ]);

    // 远程地址、模块外路径不参与回退
    expect(legacyMediaCandidates('https://example.com/broken.jpg')).toEqual([]);
    expect(legacyMediaCandidates('http://127.0.0.1:5175/Common/images/avatar.jpeg')).toEqual([]);
  });
});
