/**
 * v5.6.2：查看器媒体加载失败统一兜底（借鉴上游 mediaFallback.ts）
 */
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { MEDIA_MISSING, onMediaError } from '../../archive-viewer/src/utils/mediaFallback.ts';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

class FakeImage {
  constructor({ excluded = false, alt = 'https://example.com/pic_id' } = {}) {
    this.tagName = 'IMG';
    this.src = 'https://example.com/broken.jpg';
    this.alt = alt;
    this.dataset = {};
    this.excluded = excluded;
    this.onerror = () => {};
  }
  closest(selector) {
    return this.excluded && selector.includes('avatar') ? {} : null;
  }
  removeAttribute() {}
}

class FakeVideo {
  constructor() {
    this.tagName = 'VIDEO';
    this.dataset = {};
    this.poster = '';
    this.src = '';
    this.loadCount = 0;
    this.onerror = () => {};
  }
  closest() { return null; }
  load() { this.loadCount++; }
}

const originalImage = globalThis.HTMLImageElement;

afterEach(() => {
  globalThis.HTMLImageElement = originalImage;
  delete globalThis.HTMLVideoElement;
});

describe('查看器媒体失败兜底（v5.6.2）', () => {
  it('占位图是内联 SVG data URL（不新增 spa-dist 文件）', () => {
    expect(MEDIA_MISSING.startsWith('data:image/svg+xml;charset=utf-8,')).toBe(true);
    expect(decodeURIComponent(MEDIA_MISSING)).toContain('影像缺失');
  });

  it('普通图片加载失败替换为占位图并防止重复触发', () => {
    globalThis.HTMLImageElement = FakeImage;
    const img = new FakeImage();
    onMediaError({ target: img });
    expect(img.src).toBe(MEDIA_MISSING);
    expect(img.alt).toBe('影像缺失');
    expect(img.dataset.mediaFallback).toBe('1');
    expect(img.onerror).toBeNull();

    // 第二次事件不再处理（避免占位图自身失败死循环）
    img.src = 'https://example.com/again.jpg';
    onMediaError({ target: img });
    expect(img.src).toBe('https://example.com/again.jpg');
  });

  it('旧档案本地媒体先尝试裸文件 / 嵌套 MIME 目录，全部失败才进入占位', () => {
    globalThis.HTMLImageElement = FakeImage;
    const img = new FakeImage();
    img.src = 'http://127.0.0.1:5175/Shares/images/c716791f.jpeg';
    let stopped = 0;
    const ev = { target: img, stopPropagation() { stopped++; }, stopImmediatePropagation() {} };

    // 第 1 次失败：主路径 .jpeg → 裸文件 hash
    onMediaError(ev);
    expect(img.src).toBe('http://127.0.0.1:5175/Shares/images/c716791f');
    expect(stopped).toBe(1);
    expect(img.dataset.mediaFallback).toBeUndefined();

    // 第 2 次失败：裸文件 → 嵌套 .image/jpeg
    onMediaError(ev);
    expect(img.src).toBe('http://127.0.0.1:5175/Shares/images/c716791f.image/jpeg');
    expect(stopped).toBe(2);
    expect(img.dataset.mediaFallback).toBeUndefined();

    // 第 3 次失败：无候选可用，才替换为影像缺失占位
    onMediaError(ev);
    expect(img.src).toBe(MEDIA_MISSING);
    expect(img.dataset.mediaFallback).toBe('1');
  });

  it('旧档案视频（.video/mp4）同样先回退裸文件 / 嵌套目录再兜底', () => {
    globalThis.HTMLImageElement = FakeImage;
    globalThis.HTMLVideoElement = FakeVideo;
    const video = new FakeVideo();
    video.src = 'http://127.0.0.1:5175/Messages/images/abc.mp4';
    let stopped = 0;
    const ev = { target: video, stopPropagation() { stopped++; }, stopImmediatePropagation() {} };
    onMediaError(ev);
    expect(video.src).toBe('http://127.0.0.1:5175/Messages/images/abc');
    expect(video.loadCount).toBe(1);
    expect(video.dataset.mediaFallback).toBeUndefined();
    expect(stopped).toBe(1);

    onMediaError(ev);
    expect(video.src).toBe('http://127.0.0.1:5175/Messages/images/abc.video/mp4');
    expect(video.loadCount).toBe(2);

    onMediaError(ev);
    expect(video.poster).toBe(MEDIA_MISSING);
    expect(video.dataset.mediaFallback).toBe('1');
  });

  it('头像 / 表情排除在全局兜底之外', () => {
    globalThis.HTMLImageElement = FakeImage;
    const avatar = new FakeImage({ excluded: true });
    onMediaError({ target: avatar });
    expect(avatar.src).toBe('https://example.com/broken.jpg');
    expect(avatar.dataset.mediaFallback).toBeUndefined();
  });

  it('视频失败时设置占位 poster', () => {
    globalThis.HTMLImageElement = FakeImage;
    globalThis.HTMLVideoElement = FakeVideo;
    const video = new FakeVideo();
    onMediaError({ target: video });
    expect(video.poster).toBe(MEDIA_MISSING);
    expect(video.dataset.mediaFallback).toBe('1');
  });

  it('main.ts 已注册捕获阶段全局监听', () => {
    const code = readFileSync(path.join(rootDir, 'archive-viewer/src/main.ts'), 'utf8');
    expect(code).toContain('installMediaFallback');
    const fallback = readFileSync(path.join(rootDir, 'archive-viewer/src/utils/mediaFallback.ts'), 'utf8');
    expect(fallback).toContain("document.addEventListener('error', onMediaError, true)");
  });
});
