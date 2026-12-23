/**
 * v5.6 Phase 4b：查看器 v2 路径与时间口径
 *
 * 档案 v2 统一路径为档案根相对 POSIX 路径，查看器通过 archiveUrl() 解析为
 * SPA 可访问 URL（生产 file:// 回退两级；开发 / 前缀）；时间统一 Unix 秒并按
 * UTC+8 展示与归属年份。
 */
import { describe, expect, it } from 'vitest';
import {
  archiveUrl,
  mediaUrl,
  rewriteHtmlUrls,
  resolveRemoteUrl,
  formatTime,
  formatDate,
  yearKey,
  utc8Parts,
} from '../../archive-viewer/src/utils/formatContent.ts';

describe('查看器 v2 路径解析（archiveUrl / mediaUrl）', () => {
  it('本地路径统一解析为 SPA 可访问 URL，去掉前导 ./ 与 /', () => {
    expect(archiveUrl('')).toBe('');
    expect(archiveUrl('./Messages/images/abc.jpeg')).toMatch(/\/Messages\/images\/abc\.jpeg$/);
    expect(archiveUrl('/Albums/其他/相册/01.jpeg')).toMatch(/\/Albums\/其他\/相册\/01\.jpeg$/);
    expect(archiveUrl('Common/images/123456')).toMatch(/\/Common\/images\/123456$/);
    expect(archiveUrl('Messages\\images\\abc.jpeg')).toMatch(/\/Messages\/images\/abc\.jpeg$/);
  });

  it('远程地址 / 协议相对地址 / data: 保持不变（// 补 https:）', () => {
    expect(archiveUrl('https://example.com/a.jpg')).toBe('https://example.com/a.jpg');
    expect(archiveUrl('http://example.com/a.jpg')).toBe('http://example.com/a.jpg');
    expect(archiveUrl('//cdn.example.com/a.jpg')).toBe('https://cdn.example.com/a.jpg');
    expect(archiveUrl('data:image/png;base64,AAAA')).toBe('data:image/png;base64,AAAA');
    expect(resolveRemoteUrl('//cdn.example.com/a.jpg')).toBe('https://cdn.example.com/a.jpg');
  });

  it('mediaUrl：本地 path 优先，回退远程 url；空对象返回空串', () => {
    expect(mediaUrl({ path: 'Messages/images/abc', url: 'https://example.com/abc' }))
      .toMatch(/\/Messages\/images\/abc$/);
    expect(mediaUrl({ url: '//cdn.example.com/abc.jpg' })).toBe('https://cdn.example.com/abc.jpg');
    expect(mediaUrl({ url: 'https://example.com/abc.jpg' })).toBe('https://example.com/abc.jpg');
    expect(mediaUrl({})).toBe('');
    expect(mediaUrl(null)).toBe('');
  });

  it('rewriteHtmlUrls 改写本地相对引用，保留远程 / data / 锚点 / 协议', () => {
    const html = [
      '<img src="Boards/images/a.jpeg">',
      "<a href='Blogs/images/b.png'>b</a>",
      '<img src="https://example.com/c.png">',
      '<img src="//cdn.example.com/d.png">',
      '<img src="data:image/png;base64,AAAA">',
      '<a href="#top">top</a>',
      '<a href="mailto:a@b.com">mail</a>',
    ].join('');
    const out = rewriteHtmlUrls(html);
    expect(out).toMatch(/src="[^"]*\/Boards\/images\/a\.jpeg"/);
    expect(out).toMatch(/href='[^']*\/Blogs\/images\/b\.png'/);
    expect(out).toContain('src="https://example.com/c.png"');
    expect(out).toContain('src="https://cdn.example.com/d.png"');
    expect(out).toContain('src="data:image/png;base64,AAAA"');
    expect(out).toContain('href="#top"');
    expect(out).toContain('href="mailto:a@b.com"');
  });
});

describe('查看器 v2 时间口径（UTC+8）', () => {
  it('Unix 秒按 UTC+8 格式化为 YYYY-MM-DD HH:mm:ss；0 / 非法返回空串', () => {
    // 1704067200 = 2024-01-01 00:00:00 UTC = 2024-01-01 08:00:00 UTC+8
    expect(formatTime(1704067200)).toBe('2024-01-01 08:00:00');
    expect(formatTime(Date.UTC(2023, 11, 31, 16, 0, 0) / 1000)).toBe('2024-01-01 00:00:00');
    expect(formatTime(0)).toBe('');
    expect(formatTime(-1)).toBe('');
    expect(formatDate(1704067200)).toBe('2024-01-01');
    expect(formatDate(0)).toBe('');
  });

  it('年份键按 UTC+8 计算，0 归 0000', () => {
    expect(yearKey(1704067200)).toBe('2024');
    // UTC 2023-12-31 16:00 = UTC+8 2024-01-01 00:00 → 2024
    expect(yearKey(Date.UTC(2023, 11, 31, 16, 0, 0) / 1000)).toBe('2024');
    // UTC 2023-12-31 15:59 = UTC+8 2023-12-31 23:59 → 2023
    expect(yearKey(Date.UTC(2023, 11, 31, 15, 59, 0) / 1000)).toBe('2023');
    expect(yearKey(0)).toBe('0000');
  });

  it('utc8Parts 拆解 UTC+8 日历字段与星期（0=周一）', () => {
    const p = utc8Parts(1704067200);
    expect(p).toEqual({
      year: 2024, month: 1, day: 1, hour: 8, minute: 0, second: 0, weekday: 0,
    });
    expect(utc8Parts(0)).toBeNull();
  });
});
