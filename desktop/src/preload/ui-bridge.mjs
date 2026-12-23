/**
 * 主 UI preload：window.api（白名单，契约见设计文档 §3.2）
 * on(channel, cb) 返回取消订阅函数
 *
 * P1-2：迁移为 ESM（sandbox:false 前提），通道常量统一引用 shared/ipc-contract.mjs
 */
import { contextBridge, ipcRenderer } from 'electron';
import { Channels, PUSH_CHANNEL_LIST } from '../shared/ipc-contract.mjs';

function invoke(channel, payload) {
  return ipcRenderer.invoke(channel, payload);
}

const api = {
  app: {
    getInfo: () => invoke(Channels.app.getInfo),
    openExternal: (url) => invoke(Channels.app.openExternal, { url }),
    // v4.6：GitHub Releases 检查更新
    checkUpdate: () => invoke(Channels.app.checkUpdate),
    // v4.9 §K：打开日志目录（main.log + backup-<taskId>.log）
    openLogs: () => invoke(Channels.app.openLogs),
  },
  auth: {
    getStatus: () => invoke(Channels.auth.getStatus),
    // v5.6：应用内嵌登录视图（bounds = 渲染层内容容器矩形）
    showLogin: (bounds) => invoke(Channels.auth.showLogin, bounds),
    setLoginBounds: (bounds) => invoke(Channels.auth.setLoginBounds, bounds),
    hideLogin: () => invoke(Channels.auth.hideLogin),
    getOverview: () => invoke(Channels.auth.getOverview),
    logout: () => invoke(Channels.auth.logout),
    // v5.5 M0：打开 QQ 空间页面（引擎窗置前，不弹扫码前提示）
    openEngine: () => invoke(Channels.auth.openEngine),
  },
  config: {
    get: () => invoke(Channels.config.get),
    set: (partial) => invoke(Channels.config.set, partial),
    reset: () => invoke(Channels.config.reset),
    import: (path) => invoke(Channels.config.import, { path }),
    export: (path) => invoke(Channels.config.export, { path }),
  },
  backup: {
    start: (payload) => invoke(Channels.backup.start, payload),
    pause: (taskId) => invoke(Channels.backup.pause, { taskId }),
    resume: (taskId) => invoke(Channels.backup.resume, { taskId }),
    cancel: (taskId) => invoke(Channels.backup.cancel, { taskId }),
    getState: () => invoke(Channels.backup.getState),
    getHistory: () => invoke(Channels.backup.getHistory),
    listAlbums: () => invoke(Channels.backup.listAlbums),
    engineInject: () => invoke(Channels.backup.engineInject),
    // v4.6 他人模式：好友列表 / 目标空间可访问性探测
    listFriends: () => invoke(Channels.backup.listFriends),
    validateTarget: (targetUin) => invoke(Channels.backup.validateTarget, targetUin),
    // v5.0：删除一条备份历史记录
    deleteHistory: (taskId) => invoke(Channels.backup.deleteHistory, { taskId }),
  },
  download: {
    pause: () => invoke(Channels.download.pause),
    resume: () => invoke(Channels.download.resume),
    pauseTask: (taskId) => invoke(Channels.download.pauseTask, { taskId }),
    resumeTask: (taskId) => invoke(Channels.download.resumeTask, { taskId }),
    cancel: () => invoke(Channels.download.cancel),
    clearDone: () => invoke(Channels.download.clearDone),
    retryFailed: (taskId) => invoke(Channels.download.retryFailed, { taskId }),
    getState: () => invoke(Channels.download.getState),
  },
  fs: {
    selectDirectory: (title) => invoke(Channels.fs.selectDirectory, { title }),
    openPath: (path) => invoke(Channels.fs.openPath, { path }),
    showInFolder: (path) => invoke(Channels.fs.showInFolder, { path }),
    scanBackups: (root) => invoke(Channels.fs.scanBackups, { root }),
    saveDialog: (opts) => invoke(Channels.fs.saveDialog, opts || {}),
    writeText: (path, content) => invoke(Channels.fs.writeText, { path, content }),
  },
  zip: {
    create: (srcDir, destPath) => invoke(Channels.zip.create, { srcDir, destPath }),
  },
  /** v4.7：备份目标头像（主进程本地缓存 → data URL，离线可用） */
  avatars: {
    get: (uin) => invoke(Channels.avatars.get, { uin }),
  },
  /** v4.7.4：内置表情图片（主进程读 assets/emoticons → data URL） */
  emoticons: {
    get: (id) => invoke(Channels.emoticons.get, { id }),
  },
  viewer: {
    open: (backupPath) => invoke(Channels.viewer.open, { backupPath }),
  },
  // 旧档案迁移：只读预览 / 原地写入
  archive: {
    migratePreview: (dir) => invoke(Channels.archive.migratePreview, { root: dir }),
    migrate: (dir) => invoke(Channels.archive.migrate, { root: dir }),
  },
  // v5.5 M0：任务运行时快照（状态机 + 心跳/停滞）
  // v6：恢复卡片继续/放弃
  task: {
    getState: () => invoke(Channels.task.getState),
    resume: (taskId) => invoke(Channels.task.resume, { taskId }),
    abandon: (taskId) => invoke(Channels.task.abandon, { taskId }),
  },
  /** 订阅主进程推送事件，返回取消订阅函数 */
  on(channel, cb) {
    if (!PUSH_CHANNEL_LIST.includes(channel)) {
      console.warn('[ui-bridge] 未授权通道:', channel);
      return () => {};
    }
    const listener = (_event, payload) => cb(payload);
    ipcRenderer.on(channel, listener);
    return () => ipcRenderer.removeListener(channel, listener);
  },
};

contextBridge.exposeInMainWorld('api', api);
