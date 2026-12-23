/**
 * 备份历史统计（S2 概览）：备份完成时由主进程自动记录，渲染器直接读取，不依赖目录扫描
 * 存储：userData/state/backup-history.json（每条 = 一次完成的备份）
 * 字段：完成时间 / 目标目录 / 模块 / 条目数（manifest）/ 目录大小 / 文件数
 */
import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

function historyFile() {
  return path.join(app.getPath('userData'), 'state', 'backup-history.json');
}

function readJson(file, fallback) {
  try {
    if (fs.existsSync(file)) {
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    }
  } catch (e) {
    console.error('[backup-stats] 读取失败', file, e);
  }
  return fallback;
}

function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

/** 统计目录字节数（限制遍历量，避免大目录卡 UI；P3-4：fs.promises 逐目录 await 让出主线程）
 *  v5.0：sinceMs 传入时只统计该时间点之后写入的文件——目标目录跨多次备份复用时，
 *  完成页不应把上几次备份残留的文件算进本次的"占用空间/文件数"。 */
export async function dirBytes(dir, budget = 5000, sinceMs = 0) {
  let total = 0;
  let visited = 0;
  const walk = async (d) => {
    if (visited > budget) return;
    let list = [];
    try {
      list = await fs.promises.readdir(d, { withFileTypes: true });
    } catch (e) {
      return;
    }
    for (const e of list) {
      if (visited > budget) return;
      visited += 1;
      const p = path.join(d, e.name);
      try {
        if (e.isDirectory()) await walk(p);
        else if (e.isFile()) {
          const st = await fs.promises.stat(p);
          if (!sinceMs || st.mtimeMs >= sinceMs) total += st.size;
        }
      } catch (err) {
        /* ignore */
      }
    }
  };
  await walk(dir);
  return total;
}

/** 统计文件数（截断到上限，防止慢；P3-4：异步遍历不再阻塞主线程；sinceMs 同 dirBytes） */
export async function countFiles(dir, count = 0, limit = 20000, sinceMs = 0) {
  let list = [];
  try {
    list = await fs.promises.readdir(dir, { withFileTypes: true });
  } catch (e) {
    return count;
  }
  for (const e of list) {
    if (count >= limit) break;
    if (e.isDirectory()) count = await countFiles(path.join(dir, e.name), count, limit, sinceMs);
    else if (e.isFile()) {
      if (sinceMs) {
        try {
          if ((await fs.promises.stat(path.join(dir, e.name))).mtimeMs < sinceMs) continue;
        } catch (err) {
          /* ignore */
        }
      }
      count += 1;
    }
  }
  return count;
}

export const backupStats = {
  /** 全部历史记录（最新在前）；v5.0：标注目标目录是否仍存在（用户手工删除文件夹后 UI 可提示） */
  loadHistory() {
    const list = readJson(historyFile(), []);
    if (!Array.isArray(list)) return [];
    for (const e of list) {
      try {
        e.exists = !e.targetDir || fs.existsSync(e.targetDir);
      } catch {
        e.exists = true;
      }
    }
    return list;
  },

  getHistory() {
    return this.loadHistory();
  },

  /**
   * 备份完成时自动记录（引擎此时已生成 manifest.json / report.json）
   * 幂等：同 taskId 不重复追加
   * P3-4：目录统计异步化，本函数为 async，调用方 fire-and-forget 即可
   * v5.0：startedAt 传入任务开始时间——目标目录跨多次备份复用时，
   * "文件数/占用空间"只统计本次任务实际写入的文件，不再混入之前的残留
   * @param {object} p.errors 模块级失败明细（P3-1：P0-3 遗留项落库，重启后历史不再显示假成功）
   */
  async recordBackup({
    taskId,
    targetDir,
    modules,
    results,
    errors,
    target,
    startedAt,
    downloads,
    archiveReady,
  }) {
    const dir = String(targetDir || '');
    if (!dir) return null;

    // 2s 余量：引擎写盘与状态事件之间可能有小间隔
    const sinceMs = startedAt ? startedAt - 2000 : 0;

    const entry = {
      taskId: taskId || null,
      completedAt: Date.now(),
      // v5.5 M1：保留任务开始时间——后台下载排空后 updateStats 仍能按同一 sinceMs 重算
      startedAt: startedAt || null,
      targetDir: dir,
      name: path.basename(dir),
      modules: Array.isArray(modules) ? modules : [],
      results: results || {},
      // 部分模块失败时记录明细（module/phase/code/message），全成功不落字段
      errors: Array.isArray(errors) && errors.length ? errors : undefined,
      // v4.6：采集目标（uin/昵称），他人模式档案按目标分组展示（旧记录无此字段，回退为本人）
      target: target && target.uin ? { uin: String(target.uin), nickname: target.nickname || '' } : undefined,
      total: 0,
      moduleCounts: {},
      size: 0,
      files: 0,
      // v6：采集完成 / 档案就绪两个标签（媒体后台下完前 archiveReady=false）
      downloads: downloads || undefined,
      archiveReady: archiveReady === true,
    };

    // 读取引擎生成的备份清单（各模块条目数），可选
    const manifest = readJson(path.join(dir, 'manifest.json'), null);
    if (manifest && manifest.modules) {
      const moduleCounts = {};
      for (const [name, m] of Object.entries(manifest.modules)) {
        moduleCounts[name] = (m && m.count) || 0;
      }
      entry.moduleCounts = moduleCounts;
      entry.total = Object.values(moduleCounts).reduce((s, n) => s + (n || 0), 0);
      if (manifest.createdAt) entry.createdAt = manifest.createdAt;
    }

    // 目录大小 / 文件数（只算本次任务写入：目标目录复用时不混入旧备份；截断避免卡顿）
    try {
      entry.size = await dirBytes(dir, 5000, sinceMs);
      entry.files = await countFiles(dir, 0, 20000, sinceMs);
    } catch (e) {
      console.warn('[backup-stats] 统计目录失败', e);
    }

    // 同 taskId 去重后最新记录置顶
    const list = this.loadHistory().filter((x) => x.taskId !== entry.taskId);
    list.unshift(entry);
    writeJson(historyFile(), list);
    return entry;
  },

  /**
   * 旧档案迁移成功后记录到档案列表（source: 'migration'，只写历史记录，不移动/复制档案）。
   * 统计口径为迁移后的完整档案目录（不是本次新增文件）。
   */
  async recordMigration({ targetDir, profile, stats, sources, startedAt }) {
    const dir = String(targetDir || '');
    if (!dir) return null;

    const MODULE_BY_STAT = {
      messages: 'Messages',
      blogs: 'Blogs',
      diaries: 'Diaries',
      photos: 'Photos',
      videos: 'Videos',
      boards: 'Boards',
      favorites: 'Favorites',
      shares: 'Shares',
      friends: 'Friends',
      visitors: 'Visitors',
    };
    const rawStats = stats && typeof stats === 'object' ? stats : {};
    const moduleCounts = {};
    let total = 0;
    for (const [statKey, moduleName] of Object.entries(MODULE_BY_STAT)) {
      const n = Math.max(0, Number(rawStats[statKey]) || 0);
      moduleCounts[moduleName] = n;
      total += n;
    }
    let modules = Object.values(MODULE_BY_STAT).filter((m) => (moduleCounts[m] || 0) > 0);
    if (!modules.length && Array.isArray(sources)) {
      const knownModules = new Set(Object.values(MODULE_BY_STAT));
      modules = Array.from(new Set(sources.map((s) => s && s.module).filter((m) => knownModules.has(m))));
    }

    const uin = profile && profile.uin !== undefined && profile.uin !== null ? String(profile.uin) : '';
    const entry = {
      taskId: `migration-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      source: 'migration',
      completedAt: Date.now(),
      startedAt: startedAt || null,
      targetDir: dir,
      name: path.basename(dir),
      modules,
      results: {},
      moduleCounts,
      total,
      size: 0,
      files: 0,
      target: uin ? { uin, nickname: (profile && profile.nickname) || '' } : undefined,
      archiveReady: true,
    };

    try {
      entry.size = await dirBytes(dir, 5000, 0);
      entry.files = await countFiles(dir, 0, 20000, 0);
    } catch (e) {
      console.warn('[backup-stats] 统计迁移档案目录失败', e);
    }

    const list = this.loadHistory().filter((x) => x.taskId !== entry.taskId);
    list.unshift(entry);
    writeJson(historyFile(), list);
    return entry;
  },

  /**
   * v5.5 M1：下载排空后重算某次备份的「文件数/占用空间」。
   *
   * 背景：完成页不再等待媒体下载（决策 D4），recordBackup 记录的是完成瞬间的
   * 目录统计；尾部媒体（头像/大图/视频）稍后落盘，档案列表里的体积会偏小。
   * 下载队列排空时调用本方法，按同一条记录的 startedAt 重新扫描目标目录。
   *
   * @param {string} taskId
   * @returns {Promise<object|null>} 更新后的记录；无记录/目录不存在时返回 null
   */
  async updateStats(taskId) {
    const id = String(taskId || '');
    if (!id) return null;
    const list = this.loadHistory();
    const entry = list.find((x) => String(x.taskId || '') === id);
    if (!entry || !entry.targetDir) return null;
    if (!fs.existsSync(entry.targetDir)) return null;
    // 与 recordBackup 一致：startedAt 前 2s 余量；旧记录无 startedAt 时统计全目录
    const sinceMs = entry.startedAt ? entry.startedAt - 2000 : 0;
    try {
      entry.size = await dirBytes(entry.targetDir, 5000, sinceMs);
      entry.files = await countFiles(entry.targetDir, 0, 20000, sinceMs);
    } catch (e) {
      console.warn('[backup-stats] 重算目录统计失败', e);
      return null;
    }
    entry.updatedAt = Date.now();
    // 下载队列已排空（done/failed 均为终态）→ 档案就绪
    entry.archiveReady = true;
    writeJson(historyFile(), list);
    return entry;
  },

  /**
   * v5.0：删除一条历史记录（档案列表/最近备份的删除按钮）。
   * 只删记录不动文件——用户手工删目录后可清掉失效条目；要删文件请自行到文件夹操作。
   */
  deleteHistory(taskId) {
    const id = String(taskId || '');
    if (!id) return { ok: false, error: '缺少 taskId' };
    const list = this.loadHistory();
    const next = list.filter((x) => String(x.taskId || '') !== id);
    if (next.length === list.length) return { ok: false, error: '记录不存在或已删除' };
    writeJson(historyFile(), next);
    return { ok: true, removed: list.length - next.length };
  },
};
