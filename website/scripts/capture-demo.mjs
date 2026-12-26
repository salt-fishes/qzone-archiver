// 示例档案截图（需先起 5178 静态服务）
// 用法：node website/scripts/capture-demo.mjs
import puppeteer from 'puppeteer-core';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

const EDGE_CANDIDATES = [
  process.env.EDGE_PATH,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  '/usr/bin/microsoft-edge',
  '/usr/bin/google-chrome',
].filter(Boolean);

const edge = EDGE_CANDIDATES.find((p) => fs.existsSync(p));
if (!edge) {
  console.error('找不到 Edge/Chrome，可用 EDGE_PATH 指定可执行文件');
  process.exit(1);
}

const BASE = process.env.DEMO_BASE || 'http://127.0.0.1:5178/Common/spa/index.html';
const OUT = process.env.DEMO_OUT || path.join(os.tmpdir(), 'opencode');
const PAGES = [
  ['dashboard', '#/'],
  ['messages', '#/messages'],
  ['photos', '#/photos'],
  ['report', '#/report'],
  ['friends', '#/friends'],
];

fs.mkdirSync(OUT, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: edge,
  headless: 'shell',
  args: ['--no-first-run', '--disable-gpu', '--hide-scrollbars'],
});

const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 2 });
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));

// 官网图版不展示年度报告页里的第三方网易云播放器（会带上别人的封面和歌名）：
// 拦掉请求，并在每页注入样式把播放器容器藏起来。
await page.setRequestInterception(true);
page.on('request', (req) => {
  if (req.url().includes('music.163.com')) req.abort();
  else req.continue();
});

for (const [name, hash] of PAGES) {
  await page.goto(BASE + hash, { waitUntil: 'networkidle0', timeout: 60000 });
  await page.addStyleTag({ content: '.rp-music { display: none !important; }' });
  // 年度报告有入场动画，多等一会
  await new Promise((r) => setTimeout(r, name === 'report' ? 4200 : 2200));
  await page.screenshot({ path: path.join(OUT, `demo-${name}.png`) });
  console.log('shot', name);
}

if (errors.length) console.warn('page errors:', errors.slice(0, 5));
await browser.close();
