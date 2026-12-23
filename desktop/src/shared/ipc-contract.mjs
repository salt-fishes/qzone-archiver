/**
 * IPC 通道契约单一来源（P1）
 *
 * 消费方：
 *   - main（ESM）：ipc/* 注册 handler、services/* 推送 UI 时引用
 *   - preload（.mjs）：白名单校验 + api 装配时引用
 *
 * 约束：
 *   - 本模块必须保持零依赖（不 import electron / node 内置模块），
 *     以便 preload（渲染进程侧）与未来渲染层 TS 类型生成共用
 *   - 通道值一旦发布即冻结：只增不改；废弃通道先标记 @deprecated 再清理
 */

/** UI invoke 类通道（renderer → main，ipcMain.handle） */
export const Channels = {
  app: {
    getInfo: 'app:get-info',
    openExternal: 'app:open-external',
    /** v4.6 只增：GitHub Releases 检查更新 */
    checkUpdate: 'app:check-update',
    /** v4.9 §K 只增：打开日志目录（main.log + backup-<taskId>.log，用户自助取证） */
    openLogs: 'app:open-logs',
  },
  auth: {
    getStatus: 'auth:get-status',
    /** v5.6：打开应用内嵌登录视图（payload 为内容容器矩形 {x,y,width,height}） */
    showLogin: 'auth:show-login',
    /** v5.6 只增：登录弹窗尺寸/位置变化时同步内嵌视图矩形 */
    setLoginBounds: 'auth:set-login-bounds',
    /** v5.6 只增：关闭内嵌登录视图（用户取消/关闭弹窗） */
    hideLogin: 'auth:hide-login',
    getOverview: 'auth:get-overview',
    logout: 'auth:logout',
    /** v5.5 M0 只增：打开 QQ 空间页面（引擎窗置前，不弹扫码前提示） */
    openEngine: 'auth:open-engine',
  },
  config: {
    get: 'config:get',
    set: 'config:set',
    reset: 'config:reset',
    import: 'config:import',
    export: 'config:export',
  },
  backup: {
    start: 'backup:start',
    pause: 'backup:pause',
    resume: 'backup:resume',
    cancel: 'backup:cancel',
    getState: 'backup:get-state',
    getHistory: 'backup:get-history',
    listAlbums: 'backup:list-albums',
    engineInject: 'backup:engine-inject',
    /** 他人模式（v4.6 只增）：好友列表（目标选择器数据源）与目标空间可访问性探测 */
    listFriends: 'backup:list-friends',
    validateTarget: 'backup:validate-target',
    /** v5.0 只增：删除一条备份历史记录（档案列表/最近备份的删除按钮） */
    deleteHistory: 'backup:delete-history',
  },
  download: {
    pause: 'download:pause',
    resume: 'download:resume',
    /** v6 只增：下载中心按任务暂停/恢复 */
    pauseTask: 'download:pause-task',
    resumeTask: 'download:resume-task',
    cancel: 'download:cancel',
    clearDone: 'download:clear-done',
    retryFailed: 'download:retry-failed',
    getState: 'download:get-state',
  },
  fs: {
    selectDirectory: 'fs:select-directory',
    openPath: 'fs:open-path',
    showInFolder: 'fs:show-in-folder',
    saveDialog: 'fs:save-dialog',
    writeText: 'fs:write-text',
    scanBackups: 'fs:scan-backups',
  },
  zip: {
    create: 'zip:create',
  },
  /** v4.7 只增：备份目标头像（主进程按 uin 本地缓存，返回 data URL） */
  avatars: {
    get: 'avatars:get',
  },
  /**
   * v4.7.4 只增：内置表情图片（主进程读 assets/emoticons → data URL）
   * 渲染层此前用相对路径 `./emoticons/qq/e{id}.gif` 引图，实机上加载失败导致
   * 界面显示原始表情代码；改为主进程内联返回 data URL，不走 URL 解析与网络。
   */
  emoticons: {
    get: 'emoticons:get',
  },
  viewer: {
    open: 'viewer:open',
  },
  /** 旧档案迁移（应用内「档案列表 → 迁移旧档案」只增） */
  archive: {
    migratePreview: 'archive:migrate-preview',
    migrate: 'archive:migrate',
  },

  /** v5.5 M0 只增：任务运行时快照（渲染层初始化/重载后恢复 stalled 与任务态） */
  task: {
    getState: 'task:get-state',
    /** v6 只增：应用重启后从恢复卡片继续/放弃未完成任务 */
    resume: 'task:resume',
    abandon: 'task:abandon',
  },

  /** 引擎窗通道（隔离世界 engineBridge → main） */
  engine: {
    notify: 'engine:notify',
    storageGet: 'engine:storage-get',
    storageSet: 'engine:storage-set',
    storageRemove: 'engine:storage-remove',
    fsWrite: 'engine:fs-write',
    fsRead: 'engine:fs-read',
    fsExists: 'engine:fs-exists',
    fsMkdir: 'engine:fs-mkdir',
    fsRemove: 'engine:fs-remove',
    fsList: 'engine:fs-list',
    resourceRead: 'engine:resource-read',
    cookieGet: 'engine:cookie-get',
    downloadEnqueue: 'engine:download-enqueue',
    networkMimetype: 'engine:network-mimetype',
    networkJson: 'engine:network-json',
    /** v5.6 Node 化：引擎通过主进程 utilityProcess 调用 api-kernel 只读端点 */
    apiCall: 'engine:api-call',
  },
};

/** main → UI 推送通道（sendToUi；ui-bridge 白名单的唯一来源） */
export const PushChannels = {
  authStatusChanged: 'auth:status-changed',
  /** v4.9 §E 只增：登录成功提示（主窗 toast，与登录状态变化分开） */
  authLoginNotice: 'auth:login-notice',
  /** v5.6 只增：内嵌登录视图状态 loading|ready|error|closed */
  authLoginState: 'auth:login-state',

  backupProgress: 'backup:progress',
  backupLog: 'backup:log',
  backupModuleDone: 'backup:module-done',
  backupStateChanged: 'backup:state-changed',
  backupCompleted: 'backup:completed',
  backupHistoryChanged: 'backup:history-changed',
  /**
   * 只增：备份收尾可见状态（引擎已采集完、主进程还在等媒体下载落盘/统计归档）。
   * payload { active, phase: 'downloads'|'stats', pending, running, total }；
   * active:false 表示收尾结束（随后 backup:completed 到达）。
   * 背景：收尾最长 120s，此前界面只停在进度面板干等，看起来像死机（2026-10-11 实机反馈）。
   */
  backupFinalizing: 'backup:finalizing',

  /**
   * v5.5 M0 只增：备份任务停滞告警（running 态 30s 无引擎心跳）。
   * payload { taskId, lastHeartbeatAt, silentMs, lastModule, lastPhase }。
   * 只推事实，不改状态机状态（v5.5 M1 TaskRunner 才引入 stalled 终态）。
   */
  backupStalled: 'backup:stalled',

  downloadProgress: 'download:progress',
  downloadItemFailed: 'download:item-failed',
  downloadStateChanged: 'download:state-changed',

  /** v4.9 §B 只增：引擎窗口状态广播（payload {state: loading|ready|closed|crashed, reason?}） */
  engineStatusChanged: 'engine:status-changed',

  zipProgress: 'zip:progress',
};

/** ui-bridge on() 白名单（由契约自动派生，杜绝双处维护漂移） */
export const PUSH_CHANNEL_LIST = Object.values(PushChannels);
