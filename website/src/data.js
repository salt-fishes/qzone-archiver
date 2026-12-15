/**
 * 站点内容源 —— 所有文案/链接集中在此，改内容不用动组件。
 * 版本号与下载地址需与 RELEASE_*.md、GitHub Releases 保持一致。
 */

export const PRODUCT = {
  name: '空间档案',
  repo: 'qzone-archiver',
  version: '5.4.0',
  versionDate: '2026-10',
  platform: 'Windows 10+ x64',
  releasesUrl: 'https://github.com/salt-fishes/qzone-archiver/releases',
  repoUrl: 'https://github.com/salt-fishes/qzone-archiver',
  upstreamUrl: 'https://github.com/ShunCai/QZoneExport',
  license: 'Apache-2.0',
};

/** 首屏打字机文案（与桌面端首页 LOGIN_PHRASES 同源，封面保留一条主句） */
export const HERO_PHRASES = [
  '把 QQ 空间的青春搬回自己硬盘',
  '说说、相册、日志，一次备份',
  '离线也能翻看十年前的那条说说',
  '数据只存在你自己的电脑上',
];

/** 备份内容类型（10 类）—— no/en/kind 用于目次式索引表 */
export const CONTENT_TYPES = [
  { no: '01', label: '说说', en: 'MESSAGES', desc: '时间线动态', kind: 'TEXT' },
  { no: '02', label: '日志', en: 'BLOGS', desc: '长篇文章', kind: 'TEXT' },
  { no: '03', label: '日记', en: 'DIARIES', desc: '私密记录', kind: 'TEXT' },
  { no: '04', label: '相册', en: 'ALBUMS', desc: '影像档案', kind: 'MEDIA' },
  { no: '05', label: '视频', en: 'VIDEOS', desc: '动态影像', kind: 'MEDIA' },
  { no: '06', label: '留言', en: 'BOARDS', desc: '访客留言', kind: 'TEXT' },
  { no: '07', label: '好友', en: 'FRIENDS', desc: '好友档案', kind: 'RELATION' },
  { no: '08', label: '收藏', en: 'FAVORITES', desc: '收藏内容', kind: 'RELATION' },
  { no: '09', label: '分享', en: 'SHARES', desc: '转发分享', kind: 'TEXT' },
  { no: '10', label: '访客', en: 'VISITORS', desc: '访问足迹', kind: 'RELATION' },
];

/** 六项能力（卷二） */
export const CAPABILITIES = [
  {
    no: '01',
    title: '一键备份',
    en: 'ONE-CLICK',
    desc: '十类内容勾选即备，不必逐页手动翻。',
  },
  {
    no: '02',
    title: '离线档案',
    en: 'OFFLINE',
    desc: '双击 index.html 就能读，断网也在。',
  },
  {
    no: '03',
    title: '增量同步',
    en: 'INCREMENTAL',
    desc: '只取上次之后的新内容，日常几分钟。',
  },
  {
    no: '04',
    title: '断点续传',
    en: 'RESUMABLE',
    desc: '暂停、恢复、取消，进度都不会丢。',
  },
  {
    no: '05',
    title: '好友空间',
    en: 'FRIENDS',
    desc: '输入 QQ 号，单独归档其公开内容。',
  },
  {
    no: '06',
    title: '完全本地',
    en: 'LOCAL-ONLY',
    desc: '没有后端，凭证与数据不出本机。',
  },
];

export const STEPS = [
  {
    no: '壹',
    en: 'STEP 01',
    title: '扫码登录',
    desc: '启动应用，点右上角「扫码登录」，用手机 QQ 扫一下。',
  },
  {
    no: '貳',
    en: 'STEP 02',
    title: '新建任务',
    desc: '选择备份谁的空间、要哪几类内容、存到哪个目录。',
  },
  {
    no: '叁',
    en: 'STEP 03',
    title: '开始备份',
    desc: '进度、收尾日志、实际执行清单全程可见，可暂停可恢复。',
  },
  {
    no: '肆',
    en: 'STEP 04',
    title: '离线浏览',
    desc: '打开备份目录里的 index.html，翻、搜、看图看视频都不联网。',
  },
];

/** 示例运行日志（卷三）——依据真实任务输出重排，数字取自示例档案 */
export const LOG_LINES = [
  { t: '20:41:03', k: '登录', v: '扫码成功 · 会话已写入本机' },
  { t: '20:41:17', k: '解析', v: '10 类内容 · 共 1,854 条' },
  { t: '20:42:40', k: '采集', v: '说说 214 / 214' },
  { t: '20:43:12', k: '媒体', v: '照片 1,326 · 视频 162' },
  { t: '20:43:30', k: '装订', v: 'index.html 已生成 · 收尾完成' },
];

/** 图版：五张查看器截图（全部来自示例档案，无真实个人信息） */
export const PLATES = [
  {
    id: 'messages',
    no: 'Ⅰ',
    label: '说说流',
    title: '档案 · 说说',
    img: 'viewer-messages.jpg',
    meta: '1440 × 900 · VIEWER 4.3.0',
    desc: '按年分段的流式时间线，图文混排，支持流式 / 网格两种密度。',
  },
  {
    id: 'photos',
    no: 'Ⅱ',
    label: '相册',
    title: '档案 · 相册',
    img: 'viewer-photos.jpg',
    meta: '1440 × 900 · VIEWER 4.3.0',
    desc: '相册封面自动拼图，照片、视频、评论与赞数一并归档。',
  },
  {
    id: 'report',
    no: 'Ⅲ',
    label: '年度档案',
    title: '档案 · 年度报告',
    img: 'viewer-report.jpg',
    meta: '1440 × 900 · VIEWER 4.3.0',
    desc: '把多年的光阴铺成一条长卷，还能导出成长图。',
  },
  {
    id: 'dashboard',
    no: 'Ⅳ',
    label: '看板',
    title: '档案 · 看板',
    img: 'viewer-dashboard.jpg',
    meta: '1440 × 900 · VIEWER 4.3.0',
    desc: '主人、条数、年代跨度与十类入口，一屏看全。',
  },
  {
    id: 'friends',
    no: 'Ⅴ',
    label: '好友',
    title: '档案 · 好友',
    img: 'viewer-friends.jpg',
    meta: '1440 × 900 · VIEWER 4.3.0',
    desc: '好友与访客足迹同样归档——来过的人，也都在。',
  },
];

/** 卷五「声明」的技术参数表 */
export const TECH_SPECS = [
  { k: '引擎', v: 'Chromium · Electron' },
  { k: '接口', v: 'QQ 空间 Web' },
  { k: '存储', v: '本地文件系统' },
  { k: '传输', v: '无中转服务器' },
  { k: '遥测', v: '无' },
];

export const PRIVACY = [
  {
    no: '一',
    title: '不接入任何服务器',
    desc: '空间档案没有自己的后端，也不把数据同步到云端。备份动作发生在你的电脑与 QQ 空间之间。',
  },
  {
    no: '二',
    title: '凭证只在本机',
    desc: '扫码登录后的会话保存在本机配置文件里，退出登录即失效，不会流向第三方。',
  },
  {
    no: '三',
    title: '产物就是你的文件夹',
    desc: '备份结果是 HTML / JSON / 图片 / 视频文件，落在你指定的目录里，随时可以拷走或删除。',
  },
];

export const FAQS = [
  {
    q: '会被 QQ 封号吗？',
    a: '空间档案走的是与普通网页访问一致的官方接口和频率，不做任何暴力请求。备份好友空间时也会像普通访客一样留下访问记录。',
  },
  {
    q: '备份下来的东西能保存很久吗？',
    a: '可以。备份产物是纯静态的 HTML / JSON 加上原始图片与视频文件，不依赖任何数据库或后台服务。十年后、换台电脑、断网状态下打开 index.html 依然能翻。',
  },
  {
    q: '浏览档案需要一直联网吗？',
    a: '不需要。只有登录和执行备份时需要联网；备份完成后的浏览、搜索、看图看视频全部在本地完成。',
  },
  {
    q: '备份好友的空间合规吗？',
    a: '只采集对方公开可见的内容，不会尝试访问私密或仅好友可见的部分。即便如此，访问本身仍会留下访客记录，请尊重他人隐私。',
  },
  {
    q: '支持 macOS 或 Linux 吗？',
    a: '目前只提供 Windows 10+ x64 版本（含安装版与免安装版）。仓库使用 Electron，其他平台的适配已在计划中。',
  },
  {
    q: '以前那个 Chrome 扩展还能用吗？',
    a: '本仓库的扩展端自 v4.9 起停止维护，历史源码保留在 extension 分支。需要浏览器扩展请改用上游项目的 V3.0 版本。',
  },
];

export const DOWNLOADS = [
  {
    name: `QZoneArchiver-${PRODUCT.version}-setup.exe`,
    desc: '安装版',
    en: 'INSTALLER',
    note: '体积小、启动快，带桌面快捷方式与卸载入口。',
    primary: true,
  },
  {
    name: `QZoneArchiver-${PRODUCT.version}-portable.exe`,
    desc: '免安装版',
    en: 'PORTABLE',
    note: '单文件自解压，免安装。首次启动需解压，耗时明显长于安装版。',
    primary: false,
  },
];

export const REQUIREMENTS = [
  { k: '系统', v: 'Windows 10 及以上 · x64' },
  { k: '网络', v: '仅登录与备份时需要' },
  { k: '许可', v: `${PRODUCT.license} 开源` },
  { k: '依赖', v: '无需运行时 · 单机可用' },
];
