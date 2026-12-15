/**
 * 桌面端「时光档案」设计语言静态守卫
 * 目标：令牌齐全、组件不写死颜色/圆角/动效时长、按钮与标签不再回退到胶囊圆角。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const RENDERER = join(ROOT, 'src/renderer/src');
const TOKENS = readFileSync(join(RENDERER, 'styles/tokens.scss'), 'utf8');

function walkVue(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walkVue(full));
    else if (extname(full) === '.vue') out.push(full);
  }
  return out;
}

describe('桌面端设计令牌（时光档案 v5.2）', () => {
  it('核心色板 / 圆角 / 字阶 / 间距 / 动效令牌齐全', () => {
    for (const token of [
      '--paper', '--paper-raised', '--ink', '--ink-muted', '--line',
      '--vermilion', '--indigo', '--moss', '--gold',
      '--radius', '--line-1', '--rule-double', '--shadow-raise',
      '--fs-h1', '--fs-h2', '--fs-body', '--fs-meta',
      '--sp-1', '--sp-2', '--sp-3', '--sp-4',
      '--dur-1', '--dur-2', '--ease-out',
    ]) {
      expect(TOKENS, `缺少令牌 ${token}`).toContain(`${token}:`);
    }
    expect(TOKENS).toMatch(/--radius:\s*2px;/);
  });

  it('深色模式映射完整（夜墨底 + 提亮次级文字与金）', () => {
    expect(TOKENS).toContain('html.dark');
    expect(TOKENS).toMatch(/html\.dark\s*\{[\s\S]*--paper:\s*#17140f/);
    expect(TOKENS).toMatch(/html\.dark\s*\{[\s\S]*--ink-muted:\s*#a69d8c/);
    expect(TOKENS).toMatch(/html\.dark\s*\{[\s\S]*--gold:\s*#e3b34c/);
  });
});

describe('渲染层不再写死旧样式', () => {
  const files = walkVue(RENDERER);
  const rel = (f) => relative(RENDERER, f).replace(/\\/g, '/');

  it('组件内不出现写死的颜色字面量', () => {
    const offenders = [];
    for (const file of files) {
      const code = readFileSync(file, 'utf8');
      const m = code.match(/#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)/g);
      if (m) offenders.push(`${rel(file)}: ${m.join(', ')}`);
    }
    expect(offenders, `请改用 tokens.scss 变量：\n${offenders.join('\n')}`).toEqual([]);
  });

  it('圆角统一走 var(--radius)（除圆形头像/状态点/加载环 50%）', () => {
    const offenders = [];
    for (const file of files) {
      const code = readFileSync(file, 'utf8');
      for (const m of code.matchAll(/border-radius:\s*([^;]+);/g)) {
        const value = m[1].trim();
        if (!['var(--radius)', '50%', '0'].includes(value)) {
          offenders.push(`${rel(file)}: border-radius: ${value};`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it('按钮 / 标签不再使用 round 胶囊（NAvatar 圆形头像除外）', () => {
    const offenders = [];
    for (const file of files) {
      if (rel(file) === 'components/common/TargetAvatar.vue') continue;
      const lines = readFileSync(file, 'utf8').split(/\r?\n/);
      lines.forEach((line, i) => {
        if (/^\s*round\s*$/.test(line)) offenders.push(`${rel(file)}:${i + 1}`);
      });
    }
    expect(offenders).toEqual([]);
  });

  it('动画 / 过渡时长引用动效令牌，不写死毫秒或秒', () => {
    const offenders = [];
    for (const file of files) {
      const code = readFileSync(file, 'utf8');
      for (const line of code.split(/\r?\n/)) {
        if (!/\b(animation|transition|animation-duration|transition-duration)\s*:/.test(line)) continue;
        if (/\d+(\.\d+)?m?s\b/.test(line)) offenders.push(`${rel(file)}: ${line.trim()}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
