/**
 * 站点内容源 —— 所有文案/链接集中在此，改内容不用动组件。
 *
 * 写作规则：面向普通用户，说人话。不写字段名、格式版本、校验算法这类技术名词；
 * 版本号与下载地址需与 RELEASE_*.md、GitHub Releases 保持一致。
 */

export const PRODUCT = {
  name: '空间档案',
  repo: 'qzone-archiver',
  version: '6.0.0',
  versionDate: '2026-12',
  platform: 'Windows 10 及以上（64 位）',
  siteUrl: 'https://qzone.saltfish.top/',
  releasesUrl: 'https://github.com/salt-fishes/qzone-archiver/releases',
  repoUrl: 'https://github.com/salt-fishes/qzone-archiver',
  upstreamUrl: 'https://github.com/ShunCai/QZoneExport',
  license: 'Apache-2.0',
};

/** 首屏 */
export const HERO = {
  kicker: 'QQ 空间备份工具 · Windows 10 及以上 · 免费开源',
  titleLines: ['把 QQ 空间里的青春，', '存回自己电脑'],
  lead: '说说、相册、日志、留言……你留在 QQ 空间里的东西，一键备份到自己的硬盘。备份完断网也能翻，数据只在你的电脑上。',
  primaryCta: '下载 Windows 版',
  secondaryCta: '先看看怎么用',
  facts: ['10 类内容', '4 步完成', '1 次扫码', '0 台服务器'],
  shot: {
    img: 'viewer-messages.jpg',
    alt: '备份完成后打开的说说页面，按年份排列',
    caption: '备份完打开的样子：按年份翻，配图和评论都在',
  },
};

/** 能备份的十类内容 */
export const CONTENT_TYPES = [
  { label: '说说', desc: '你发过的每一条动态，配图和评论一起存下来。' },
  { label: '日志', desc: '长文章和它的配图、评论。' },
  { label: '日记', desc: '空间里的私密记录，只备份你自己能看到的。' },
  { label: '相册', desc: '照片和视频原图，按原来的相册整理好。' },
  { label: '视频', desc: '空间里发过的视频文件。' },
  { label: '留言', desc: '别人在你空间里留下的话。' },
  { label: '好友', desc: '好友列表和分组。' },
  { label: '收藏', desc: '你收藏过的内容。' },
  { label: '分享', desc: '你转发过的分享。' },
  { label: '访客', desc: '谁来过你的空间。' },
];

/** 四步 */
export const STEPS = [
  { no: '1', title: '扫码登录', desc: '打开软件，点右上角「扫码登录」，用手机 QQ 扫一下。' },
  { no: '2', title: '选要备份的内容', desc: '勾选想要的几类，选好存到哪个文件夹。' },
  { no: '3', title: '开始备份', desc: '进度全程看得见，中途可以暂停，下次接着跑。' },
  { no: '4', title: '打开就能看', desc: '双击文件夹里的 index.html，断网也能翻、看图、看视频。' },
];

/** 备份完怎么看：五张查看器截图（全部来自示例档案，无真实个人信息） */
export const SHOTS = [
  {
    img: 'viewer-messages.jpg',
    title: '说说',
    desc: '按年份往下翻，每条说说的配图、评论、点赞都在。',
    alt: '备份后的说说页面',
  },
  {
    img: 'viewer-photos.jpg',
    title: '相册',
    desc: '照片按相册整理，封面自动拼成一张。',
    alt: '备份后的相册页面',
  },
  {
    img: 'viewer-report.jpg',
    title: '年度报告',
    desc: '把这些年的记录汇总成一页报告，还能导出成图片。',
    alt: '备份后的年度报告页面',
  },
  {
    img: 'viewer-dashboard.jpg',
    title: '总览',
    desc: '一屏看全：备份了多少条、跨了多少年。',
    alt: '备份后的总览页面',
  },
  {
    img: 'viewer-friends.jpg',
    title: '好友',
    desc: '好友、分组和访客记录都在。',
    alt: '备份后的好友页面',
  },
];

/** 三条承诺 */
export const PROMISES = [
  {
    title: '不上传到任何服务器',
    desc: '软件没有自己的服务器，备份只在你的电脑和 QQ 空间之间进行。',
  },
  {
    title: '登录信息只留在本机',
    desc: '扫码后的登录状态存在你自己的电脑里，退出登录就失效。',
  },
  {
    title: '备份结果就是你的文件夹',
    desc: '一个普通文件夹，里面是网页和图片视频，随时能拷走、能删除。',
  },
];

/** 常见问题 */
export const FAQS = [
  {
    q: '会被 QQ 封号吗？',
    a: '正常使用不会。软件用的是和平时刷网页版空间一样的方式，不做疯狂请求。备份好友空间时，会像普通访客一样留下访问记录。',
  },
  {
    q: '备份的东西会传到你们的服务器吗？',
    a: '不会。软件没有自己的服务器，也没有云端存储，备份只在你的电脑和 QQ 空间之间进行。',
  },
  {
    q: '备份完断网还能看吗？',
    a: '能。备份结果是一个自带查看器的网页，双击文件夹里的 index.html 就能翻、看图、看视频，不需要联网，也不用装任何东西。',
  },
  {
    q: '以前备份过的还能用吗？',
    a: '能，老备份照常能打开。想升级成新版，用软件里的「迁移旧档案」：选文件夹 → 先看预览 → 确认迁移。',
  },
  {
    q: '以前导出的 Markdown / Excel 还能用吗？',
    a: '文件本身不受影响，照常能打开。但这两种导出没法升级成新版备份。',
  },
  {
    q: '能备份好友的空间吗？',
    a: '可以，但只能备份对方公开可见的内容，私密或仅好友可见的部分不会去碰。访问会留下访客记录，请尊重别人的隐私。',
  },
  {
    q: '苹果电脑能用吗？',
    a: '目前只有 Windows 10 及以上的 64 位版本。',
  },
  {
    q: '要收费吗？',
    a: '不收费。软件开源（Apache-2.0），下载地址和源码都在 GitHub 上。',
  },
];

/** v6.0 有什么变化 */
export const WHATS_NEW = [
  {
    title: '档案更稳了',
    desc: '十类内容统一整理过一遍，时间、名字、图片的对应关系不再错乱，翻旧账更放心。',
  },
  {
    title: '旧档案可以一键搬家',
    desc: '以前备份的也能升级成新版：选文件夹、先看预览、再确认。',
  },
  {
    title: '备份结果只有两种',
    desc: '能直接打开看的网页版，和给高手用的原始数据，不用再纠结选哪个格式。',
  },
];

/**
 * 下载文件 —— 每次发版需与 GitHub Releases 资产保持一致（文件名 / 大小 / SHA256）。
 * 大小按十进制 MB 取一位小数，与 Releases 页面显示一致。
 */
export const DOWNLOADS = [
  {
    name: `QZoneArchiver-${PRODUCT.version}-setup.exe`,
    label: '安装版',
    desc: '像普通软件一样安装，带桌面图标，卸载方便。',
    primary: true,
    url: `https://github.com/salt-fishes/qzone-archiver/releases/download/v${PRODUCT.version}/QZoneArchiver-${PRODUCT.version}-setup.exe`,
    size: '106.8 MB',
    sha256: 'f5c8ea3049ef474397b6818ea602a9b1aea55a7b07f035d508d0b191c8c066a2',
  },
  {
    name: `QZoneArchiver-${PRODUCT.version}-portable.exe`,
    label: '免安装版',
    desc: '一个文件，双击就能用，适合放 U 盘。第一次打开要解压，会慢一点。',
    primary: false,
    url: `https://github.com/salt-fishes/qzone-archiver/releases/download/v${PRODUCT.version}/QZoneArchiver-${PRODUCT.version}-portable.exe`,
    size: '106.5 MB',
    sha256: '1648a9fe8ee263d142ed513cba3a829de491da73a11f942b0ab0e9daf7d974b8',
  },
];

/** 运行条件 */
export const REQUIREMENTS = [
  'Windows 10 及以上（64 位）',
  '备份时需要联网，备份完浏览不需要',
  '免费开源（Apache-2.0）',
];
