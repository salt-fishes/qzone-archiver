/// <reference types="vite/client" />

declare module '*.vue' {
  const component: any;
  export default component;
}

declare global {
  type TaskPhase =
    | 'idle'
    | 'preparing'
    | 'running'
    | 'paused'
    | 'finalizing'
    | 'completed'
    | 'cancelled'
    | 'failed';

  type TaskFlags = {
    pausing?: boolean;
    resuming?: boolean;
    stalled?: boolean;
    cancelling?: boolean;
  };

  type TaskDownloads = {
    pending: number;
    running: number;
    done: number;
    failed: number;
    total: number;
    legacy?: number;
    totalBytes?: number;
    doneBytes?: number;
    speed?: number;
    etaSec?: number | null;
    archiveReady?: boolean;
  };

  type TaskSnapshot = {
    taskId: string | null;
    runId?: string | null;
    label?: string;
    target?: { uin?: string; nickname?: string };
    targetDir?: string | null;
    phase: TaskPhase;
    pausedReason?: string | null;
    flags: TaskFlags;
    cancellingAt?: number | null;
    progress?: {
      module?: string;
      phase?: string;
      percent?: number;
      tip?: string;
      extra?: Record<string, any>;
    };
    downloads?: TaskDownloads;
    archiveReady?: boolean;
    archiveReadyAt?: number | null;
    canPause?: boolean;
    canResume?: boolean;
    canCancel?: boolean;
    modules?: string[];
    startedAt?: number | null;
    completedAt?: number | null;
    updatedAt?: number;
    errors?: { module?: string; message?: string }[];
    error?: string | null;
    checkpoint?: { module?: string | null; phase?: string | null };
  };

  type DownloadFailureReason = 'expired' | 'timeout' | 'network' | 'disk' | 'other';

  type DownloadTaskGroup = {
    taskId: string | null;
    label: string;
    targetDir?: string | null;
    pending: number;
    running: number;
    done: number;
    failed: number;
    total: number;
    legacyCount: number;
    legacyOnly: boolean;
    totalBytes: number;
    doneBytes: number;
    speed: number;
    etaSec: number | null;
    percent: number;
    archiveReady: boolean;
    paused: boolean;
    active: boolean;
    firstAt?: number;
    lastAt?: number;
    modules: {
      module: string;
      pending: number;
      running: number;
      done: number;
      failed: number;
      total: number;
      totalBytes: number;
      doneBytes: number;
    }[];
    failures: {
      reason: DownloadFailureReason;
      count: number;
      samples: { name?: string; module?: string; error?: string }[];
    }[];
  };

  type RecoverableTask = {
    taskId: string;
    label?: string;
    state?: string;
    module?: string | null;
    phase?: string | null;
    targetDir?: string | null;
    modules?: string[];
    createdAt?: number | null;
    updatedAt?: number | null;
  };

  type ArchiveMigrationSourceType = 'spa' | 'html' | 'json';

  type ArchiveMigrationSource = {
    module: string;
    type: ArchiveMigrationSourceType;
    files: string[];
  };

  type ArchiveMigrationError = {
    file: string;
    message: string;
  };

  type ArchiveMigrationResult = {
    alreadyV2: boolean;
    aborted: boolean;
    unsupported: boolean;
    filesScanned: number;
    filesMatched: number;
    filesChanged: number;
    changedFiles: string[];
    writtenFiles: string[];
    deletedFiles: string[];
    preservedFiles: string[];
    sources: ArchiveMigrationSource[];
    skipped: string[];
    errors: ArchiveMigrationError[];
    stats: Record<string, number> | null;
    documents?: number;
    profile?: { uin?: string; nickname?: string; [key: string]: unknown } | null;
  };

  type ArchiveMigrationIpcResult = {
    ok: boolean;
    error?: string;
    result?: ArchiveMigrationResult;
    history?: {
      taskId?: string | null;
      source?: string;
      completedAt: number;
      targetDir: string;
      [key: string]: unknown;
    } | null;
  };

  interface Window {
    api: {
      app: {
        getInfo(): Promise<{ version: string; platform: string; arch: string }>;
        openExternal(url: string): Promise<void>;
        checkUpdate(): Promise<{
          ok: boolean;
          current?: string;
          latest?: string;
          hasUpdate?: boolean;
          url?: string;
          name?: string;
          notes?: string;
          publishedAt?: string | null;
          assets?: { name: string; size: number; url: string }[];
          error?: string;
        }>;
        /** v4.9：打开日志目录（main.log + backup-<taskId>.log） */
        openLogs(): Promise<void>;
      };
      auth: {
        getStatus(): Promise<{ loggedIn: boolean; qqNumber?: string; nickname?: string; avatar?: string; fromCache?: boolean }>;
        /** v5.6：应用内嵌登录视图（bounds 为登录弹窗内容容器矩形） */
        showLogin(bounds: { x: number; y: number; width: number; height: number }): Promise<{ ok: boolean; error?: string }>;
        setLoginBounds(bounds: { x: number; y: number; width: number; height: number }): Promise<{ ok: boolean }>;
        hideLogin(): Promise<{ ok: boolean }>;
        /** v5.5 M0：打开 QQ 空间页面（引擎窗置前，不弹扫码前提示） */
        openEngine(): Promise<void>;
        getOverview(): Promise<any>;
        logout(): Promise<{ error?: string } | null>;
      };
      config: {
        get(): Promise<any>;
        set(partial: any): Promise<any>;
        reset(): Promise<any>;
        import(path?: string): Promise<any>;
        export(path?: string): Promise<any>;
      };
      backup: {
        start(payload: { taskId?: string; modules: string[]; config?: any; targetDir: string; targetUin?: string; targetNickname?: string; targetLabel?: string }): Promise<{ ok: boolean; taskId?: string; error?: string }>;
        pause(taskId?: string): Promise<{ ok: boolean; error?: string; pausing?: boolean }>;
        resume(taskId?: string): Promise<{ ok: boolean; error?: string; resuming?: boolean }>;
        cancel(taskId?: string): Promise<{ ok: boolean; error?: string }>;
        getState(): Promise<any>;
        getHistory(): Promise<{
          ok?: boolean;
          history?: {
            taskId?: string | null;
            source?: string;
            completedAt: number;
            targetDir: string;
            name: string;
            modules: string[];
            results: Record<string, string>;
            total: number;
            moduleCounts: Record<string, number>;
            size: number;
            files: number;
            target?: { uin: string; nickname?: string };
          }[];
        }>;
        listAlbums(): Promise<{ ok: boolean; albums?: { id: string | number; name: string; classid?: string | number; className?: string; total?: number; desc?: string; allowAccess?: number }[]; error?: string }>;
        /** v5.2 N1/N3：nickname 已由接口 nick 映射；searchField 供选择器拼音/缩写整串搜索（只增） */
        listFriends(): Promise<{ ok: boolean; friends?: { uin: string; nickname?: string; remark?: string; searchField?: string; avatar?: string }[]; error?: string }>;
        validateTarget(uin: string): Promise<{ ok: boolean; isOwner?: boolean; uin?: string; nickname?: string; avatar?: string; code?: number; notice?: string; error?: string }>;
        engineInject(): Promise<{ ok: boolean; error?: string }>;
        /** v5.0：删除一条备份历史记录（只删记录不动文件） */
        deleteHistory(taskId: string): Promise<{ ok: boolean; removed?: number; error?: string }>;
      };
      download: {
        pause(): Promise<{ ok: boolean; affected?: number }>;
        resume(): Promise<{ ok: boolean; pending?: number }>;
        pauseTask(taskId: string): Promise<{ ok: boolean; affected?: number }>;
        resumeTask(taskId: string): Promise<{ ok: boolean; pending?: number }>;
        cancel(): Promise<any>;
        clearDone(): Promise<any>;
        retryFailed(taskId?: string): Promise<any>;
        getState(): Promise<{
          queue: any[];
          groups?: DownloadTaskGroup[];
          pausedTasks?: string[];
          allPaused?: boolean;
        }>;
      };
      fs: {
        selectDirectory(title?: string): Promise<{ canceled: boolean; path?: string }>;
        openPath(path: string): Promise<void>;
        showInFolder(path: string): Promise<void>;
        scanBackups(root: string): Promise<{ backups: { path: string; name: string; mtime: number; size: number; files: number }[] }>;
        saveDialog(opts: { title?: string; defaultPath?: string }): Promise<{ canceled: boolean; path?: string }>;
        writeText(path: string, content: string): Promise<{ ok: boolean; error?: string }>;
      };
      zip: {
        create(srcDir: string, destPath: string): Promise<any>;
      };
      /** v4.7：备份目标头像（主进程本地缓存 → data URL） */
      avatars: {
        get(uin: string | number): Promise<{ ok: boolean; dataUrl: string | null }>;
      };
      /** v4.7.4：内置表情图片（主进程读 assets/emoticons → data URL） */
      emoticons: {
        get(id: string | number): Promise<{ ok: boolean; dataUrl: string | null }>;
      };
      viewer: {
        open(backupPath: string): Promise<any>;
      };
      /** 旧档案迁移：只读预览 / 原地迁移（成功后自动写入带「迁移」标记的档案历史） */
      archive: {
        migratePreview(dir: string): Promise<ArchiveMigrationIpcResult>;
        migrate(dir: string): Promise<ArchiveMigrationIpcResult>;
      };
      /** v5.5 M0：任务运行时快照（状态机 + 心跳/停滞），渲染层初始化恢复用 */
      task: {
        getState(): Promise<{
          task?: { taskId?: string | null; state?: string; phase?: string; pausedReason?: string | null; modules?: string[]; flags?: TaskFlags };
          snapshot?: TaskSnapshot;
          runtime?: { lastHeartbeatAt?: number | null; stalled?: boolean; msSinceHeartbeat?: number | null; lastHeartbeat?: { module?: string; phase?: string } | null };
          recoverable?: RecoverableTask[];
          legacyCheckpoints?: any[];
        }>;
        resume(taskId: string): Promise<{ ok: boolean; taskId?: string; runId?: string; error?: string }>;
        abandon(taskId: string): Promise<{ ok: boolean; error?: string }>;
      };
      on(channel: string, cb: (payload: any) => void): () => void;
    };
  }
}

export {};
