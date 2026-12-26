# 官网（qzone-archiver website）

空间档案的官方站点：Vue 3 + Vite 单页静态站，可直接部署到 GitHub Pages / 任意静态托管。

## 定位

面向普通用户：一眼看懂「是什么、怎么用、备份完什么样、怎么下载」。文案说人话，不堆技术名词。

## 视觉

- 纸底 + 墨字 + 朱砂唯一强调色（与桌面端「时光档案」同一套色板）。
- 正文 16px、行高 1.75；次级文字对比度 ≥ 4.5:1（`--ink-muted` 在纸底上约 5.3:1）。
- 圆角 8 / 12 / 16px、轻阴影，对齐桌面端令牌。
- 动效只有滚动入场（`v-reveal`），`prefers-reduced-motion` 一律直切。

## 开发

```bash
cd website
npm install
npm run dev        # http://127.0.0.1:5180
npm run build      # 产物在 dist/（相对路径 base，可放子目录）
npm run preview
```

## 目录

```
website/
├─ index.html            入口
├─ src/
│  ├─ data.js            全部文案 / 截图 / 下载信息（改内容只动这里）
│  ├─ main.js            挂载 + v-reveal 滚动入场指令
│  ├─ site/              页面组件
│  │  ├─ SitePage.vue        骨架：导航 + 首屏 + 五个区块 + 页脚
│  │  ├─ SiteHeader.vue      顶部导航（宽屏行内 / 窄屏弹出菜单）
│  │  ├─ HeroSection.vue     首屏
│  │  ├─ WhatSection.vue     能备份什么（十类内容）
│  │  ├─ HowSection.vue      怎么用（四步）
│  │  ├─ LookSection.vue     备份完怎么看（五张截图）
│  │  ├─ TrustSection.vue    放心用（三条承诺）
│  │  ├─ FaqSection.vue      常见问题
│  │  ├─ DownloadSection.vue 下载（直链 + 大小 + 折叠的校验值）
│  │  └─ SiteFooter.vue      页脚
│  ├─ styles/
│  │  ├─ tokens.css      色板 / 圆角 / 阴影 / 字体 / 动效令牌
│  │  └─ site.css        基础版式：版心、标题、按钮、卡片、入场
│  ├─ assets/fonts/      JetBrains Mono（自托管，离线可用）
│  │                     fraunces-var-latin.woff2 已不再引用，可以删除
│  └─ utils/asset.js     静态资源地址（兼容子路径部署）
├─ public/img/           截图素材（全部来自示例档案，已压成 jpg）
├─ scripts/
│  ├─ deploy.ps1              一键发布（构建 + 上传 Cloudflare Pages + 线上自检）
│  ├─ deploy-remote.sh        旧服务器端部署脚本（仅作回滚兜底）
│  ├─ make-demo-archive.py    生成纯合成的 v2 示例档案
│  ├─ capture-demo.mjs        截取示例档案的五个页面
│  ├─ optimize_demo_shots.py  截图压成站点素材
│  ├─ shoot-site.ps1          官网本地预览截图
│  └─ qzone-fastip-worker.js  早期优选实验代码（未部署）
└─ .archive/v1/          旧版暖卡片设计存档（本地保留，已 gitignore）
```

## 素材

站点里所有软件截图都来自**纯合成的示例档案**（`scripts/make-demo-archive.py`）：
按 v2 档案规范直接生成，姓名、正文、头像、照片全部是虚构内容，脚本不读取任何真实档案，因此可以公开发布。

| 文件 | 内容 |
| --- | --- |
| `viewer-messages.jpg` | 说说 |
| `viewer-photos.jpg` | 相册 |
| `viewer-report.jpg` | 年度报告 |
| `viewer-dashboard.jpg` | 总览 |
| `viewer-friends.jpg` | 好友 |
| `app-icon.png` | 应用图标 |

> 示例档案里的照片是脚本生成的胶片感风景，不是任何人的真实相册。

重新生成素材：

```bash
# 1) 生成示例档案（输出到 website/.demo-archive，已 gitignore）
python website/scripts/make-demo-archive.py

# 2) 起静态服务（新开一个终端）
python -m http.server 5178 --bind 127.0.0.1 --directory website/.demo-archive/public

# 3) 截图（1440×900 @2x）→ 临时目录
node website/scripts/capture-demo.mjs

# 4) 压成站点素材（1600 宽，JPG q84）
python website/scripts/optimize_demo_shots.py
```

## 改版约束

1. 文案说人话：不写字段名、格式版本、校验算法这类技术名词；专业信息（校验值）折叠起来。
2. 朱砂是唯一强调色，只用在主按钮、当前导航、步骤编号、推荐标记上。
3. 站点只做浅色——它与归档查看器一致，都是「纸」。
4. 导航只有一棵语义树：宽屏行内、窄屏弹出（原生 popover），由脚本测量「一行放不放得下」决定，不写死断点。
5. 动效只有滚动入场；`prefers-reduced-motion` 一律直切。

## 部署

**线上地址**

- 主入口：<https://qzone.saltfish.top/>
- 旧兜底入口：<https://saltfish.top/qzone/>（2026-12-15 起由 landing 的 `_redirects` 301 到主入口）

2026-12-15 起站点托管在 **Cloudflare Pages**（项目 `qzone`，Pages 子域 `qzone-yav.pages.dev`）；
DNS 为 CNAME `qzone.saltfish.top` → `qzone-yav.pages.dev`（Proxied），HTTPS 由边缘签发。

发布：

```bash
cd website
npm run deploy
```

脚本做的事：`vite build` 生成 `dist/` → `wrangler pages deploy dist --project-name qzone --branch main` → 线上自检。

- 2026-12-15 之前是「打包 `dist/` → scp 到服务器 `/var/www/qzone` → nginx 注入」；旧脚本 `scripts/deploy-remote.sh` 仍留在仓库里，仅作回滚兜底。
- 下面「Cloudflare 优选实验」是 2026-10-28 在旧 Tunnel 方案上做的历史实验，已回滚，仅作记录。

### Cloudflare 优选实验（2026-10-28，已回滚）

试过社区常用的「灰云 CNAME → 优选域名 + Worker 路由」方案，结论：**入口延迟确实降了，但整体体验不稳，已回滚**。

做法与数据：

```
用户 → qzone.saltfish.top（灰云 CNAME → cf.090227.xyz）
     → HKG 边缘（TCP 200ms → 40ms）
     → Worker qzone-fastip（Cache API）
     → qz-origin.saltfish.top（橙云 → 隧道）→ nginx:80
```

- 直接把 `qzone` 改成灰云 A / CNAME → 优选 IP：**403**，Tunnel 站点不能用；
  必须加 Worker 路由，把「路由规则」和「DNS 解析」拆开。
- 优选入口 HTML TTFB：0.9–1.9s → 0.35–0.55s（缓存命中），效果明显。
- 但静态资源吞吐抖动很大：同一个 95KB 的 JS，优选路径 0.8–5.5s（17–114 KB/s），
  普通隧道 1.4–2.1s（45–67 KB/s）；整页加载出现过 15–17s。
  原因是 `cf.090227.xyz` 返回 40+ 个 IP，浏览器随机落一个，部分 IP 对本线路很差。
- 因此保留普通橙云 + 隧道；`scripts/qzone-fastip-worker.js` 留作实验代码（当前未部署）。

如果以后还想再试：换成单 IP（`saas.sin.fan` 这类只返回 1 个 IP 的优选域名）或按运营商分线路解析，
再决定是否常开。注意 Worker 路由一旦删除、qzone 还是灰云 CNAME 的话站点会 403，回滚时先改回橙云。

另外，`saltfish.top` 区域的 **Browser Cache TTL** 已从固定 4 小时改为 `Respect Existing Headers`：
原来 Cloudflare 会把 nginx 的 `no-cache` 改写成 `max-age=14400`，发布后浏览器可能 4 小时不更新；
现在按源站的 `no-cache` / 30d 执行，对这个站点组更合适。
