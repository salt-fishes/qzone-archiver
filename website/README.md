# 官网（qzone-archiver website）

空间档案的官方站点：Vue 3 + Vite 单页长滚动，纯静态产物，可直接部署到 GitHub Pages / 任意静态托管。

视觉主张：**一本为普通人装订的个人史书**（`plans/v5.2-design.md` §1）。

- **文艺的骨**：纸张 / 墨 / 朱砂三色，`2px` 圆角、静止元素无阴影、双线全页仅两处、汉字卷号 + 衬线标题。
- **科技的肉**：等宽元数据（版本 / 尺寸 / 时间码 / 类型）、图版裁切线、32px 蓝图网格、运行日志、流向示意、规格表。
- **真实的图**：桌面端与归档查看器的实拍截图作为「图版」，带编号与尺寸图注。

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
│  ├─ data.js            全部文案 / 图版 / 技术参数（改内容只动这里）
│  ├─ main.js            挂载 + v-reveal 滚动入场指令
│  ├─ book/              版式组件
│  │  ├─ BookSite.vue        骨架：报头 + 封面 + 五卷 + 发行 + 附录 + 版权页
│  │  ├─ BookMasthead.vue    报头（含朱砂阅读进度线）
│  │  ├─ CoverSection.vue    封面 + 图版 Ⅰ（桌面端实拍）
│  │  ├─ FigurePlate.vue     图版：细墨线框 + 四角裁切线 + 元数据图注
│  │  ├─ VolumeWhy.vue       卷一 · 缘起
│  │  ├─ VolumeCapability.vue卷二 · 能力（目次表 / 能力 / 流向示意）
│  │  ├─ VolumeFlow.vue      卷三 · 流程（四步 / 运行日志 / 运行条件）
│  │  ├─ VolumePlates.vue    卷四 · 图版（页签 + 大图 + 印样条）
│  │  ├─ VolumeStatement.vue 卷五 · 声明（条款 / 技术参数）
│  │  ├─ VolumeRelease.vue   发行页（版本 / 下载文件 / 源码）
│  │  ├─ VolumeQuestions.vue 附录 · 答问
│  │  └─ BookColophon.vue    版权页
│  ├─ styles/
│  │  ├─ tokens.css      色板 / 字体 / 圆角 / 动效令牌（与桌面端同源）
│  │  └─ book.css        印刷体版式：线、卷章、图版、索引、日志、流程图
│  ├─ assets/fonts/      Fraunces + JetBrains Mono（自托管，离线可用）
│  └─ utils/asset.js     静态资源地址（兼容子路径部署）
├─ public/img/           截图素材（全部来自示例档案，已压成 jpg）
├─ scripts/
│  ├─ deploy.ps1              一键发布（构建 + 上传 + nginx 注入）
│  ├─ deploy-remote.sh        服务器端部署脚本
│  ├─ make-demo-archive.py    生成合成的示例档案（脱敏）
│  ├─ capture-demo.mjs        截取示例档案的五个页面
│  ├─ optimize_demo_shots.py  截图压成站点素材
│  └─ shoot-site.ps1          官网本地预览截图
└─ .archive/v1/          旧版暖卡片设计存档（本地保留，已 gitignore）
```

## 素材

站点里所有软件截图都来自**合成的示例档案**（`scripts/make-demo-archive.py`）：
结构沿用真实导出，姓名、正文、头像、照片全部替换为虚构内容，因此可以公开发布。

| 文件 | 内容 |
| --- | --- |
| `viewer-messages.jpg` | 档案 · 说说（图版 Ⅰ） |
| `viewer-photos.jpg` | 档案 · 相册（图版 Ⅱ） |
| `viewer-report.jpg` | 档案 · 年度报告（图版 Ⅲ） |
| `viewer-dashboard.jpg` | 档案 · 看板（图版 Ⅳ） |
| `viewer-friends.jpg` | 档案 · 好友（图版 Ⅴ） |
| `app-icon.png` | 应用图标 |

> 示例档案里的照片是脚本生成的胶片感风景，不是任何人的真实相册。

重新生成素材：

```bash
# 1) 生成示例档案（约 28 MB，输出到 website/.demo-archive，已 gitignore）
python website/scripts/make-demo-archive.py

# 2) 起静态服务（新开一个终端）
python -m http.server 5178 --bind 127.0.0.1 --directory website/.demo-archive/public

# 3) 截图（1440×900 @2x）→ 临时目录
node website/scripts/capture-demo.mjs

# 4) 压成站点素材（1600 宽，JPG q84）
python website/scripts/optimize_demo_shots.py
```

需要换文案里的数字（条数 / 相册数 / 年份）时，改 `make-demo-archive.py` 里的
`POSTS`、`ALBUMS`、`FRIENDS` 与 `user.js` 计数即可，重跑上面四步。

## 设计约束（改版时请遵守）

1. 圆角只有 `2px`；静止元素不加阴影。
2. 双线（`3px double`）全页最多两处：报头下缘、卷一开篇。新增区块用 1px 墨线或线色分隔。
3. 朱砂是唯一强调色：阅读进度线、印章、图版编号、当前页签、失效戳、引文竖线。不要再扩散到普通链接或图标。
4. 科技感靠**结构**（等宽元数据、裁切线、蓝图网格、日志、规格表），不靠蓝色渐变或发光。
5. 动效只有两种来由：朱砂扫版（封面一次性）与细条划卡（入场）；`prefers-reduced-motion` 一律直切。
6. 站点只做浅色——它与归档 SPA 一致，都是「纸」。

## 部署

**线上地址**

- 主入口：<https://qzone.saltfish.top/>
- 兜底入口：<https://saltfish.top/qzone/>

产物在服务器 `/var/www/qzone`，nginx 配置为 `/etc/nginx/sites-available/qzone`（`sites-enabled` 软链），
另有 `saltfish.top` 上的 `/qzone/` 兜底 location（写在 landing 的 vhost 里，带 `# >>> qzone-archiver` 标记）。

发布：

```bash
cd website
npm run deploy
```

脚本做的事：构建 → 打包 `dist/` → `scp` 到服务器 → 解包到 `/var/www/qzone`
→ 写入独立 server 块（子域）与 `saltfish.top/qzone/` 兜底入口（幂等、改前备份、`nginx -t` 失败自动回滚）→ reload → 自检
→ 预热边缘缓存（HTML 与静态资源各打一遍）。

- SSH 登录默认复用 `C:\Users\15572\Documents\blog\deploy\run-remote.ps1`，本仓库不保存服务器地址；可用 `-Runner` / `-SshHost` 覆盖。
- 子域名走 **Cloudflare Tunnel**（与 blog / atlas 等子域一致）：DNS 为 CNAME `qzone` → `840b542b-7236-4963-ade4-8365339c4565.cfargotunnel.com`（Proxied），
  隧道 ingress 里是 `qzone.saltfish.top → http://localhost:80`。两者只在首次接入时配置，之后的发布不需要再动。
- HTTPS 由 Universal SSL 覆盖 `*.saltfish.top`，源站 nginx 只监听 80。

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
