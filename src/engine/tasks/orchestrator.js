/**
 * 任务层——编排（P6，迁移自 desktop-runner.js 垫片）
 * 模块序列执行 + __engineCommands（start/pause/resume/cancel/getLoginStatus）。
 * 主进程 engine-bridge 通过 window.__engineCommands 驱动备份流程。
 */
(function () {
  'use strict';

  const P = window.QZonePlatform;

  /** 模块中文名（日志展示用；P1-4 单一来源：复用 config.js 从 shared/modules.json 派生的全局映射） */
  function modName(mod) {
    return (typeof MODULE_NAME_MAPS === 'object' && MODULE_NAME_MAPS[mod]) || mod;
  }

  // ---------- 模块序列执行 ----------

  /**
   * 他人空间不可见的隐私模块（与原版扩展 popup.js 的 privateTypeList 同源）。
   * v5.5：补 Visitors —— cgi_get_visitor_simple 对非本人固定返回 -99996
   * “抱歉，您没有权限访问”，此前会被当成模块失败；他人模式直接跳过并提示。
   */
  const PRIVATE_MODULES = ['Diaries', 'Friends', 'Favorites', 'Visitors'];

  /**
   * v4.6 他人模式：显式指定采集目标。
   * 引擎的采集目标由引擎窗口所在空间页决定（initUin 从 URL 提取 Target），
   * 桌面版固定停在登录者空间，此处在其后覆写 Target，使「输入好友 QQ 号采集」成为可能。
   * Owner/Target 分离在 API 层早已就绪（采集列表用 Target.uin、鉴权用 Owner.uin），
   * 增量仓库亦按 Target.uin 分桶，覆写后天然隔离。
   * @param {string|number|undefined} targetUin 目标 QQ 号（缺省 = 引擎窗口所在空间 = 登录者）
   * @returns {boolean} 是否处于他人模式
   */
  function applyTargetUin(targetUin) {
    if (!targetUin) return false;
    const ownerUin = QZone.Common.Owner && QZone.Common.Owner.uin;
    const target = window.QZoneFields.cleanUin(targetUin);
    if (!target) return false;
    if (String(ownerUin) === target) return false; // 目标即登录者，等价本人模式
    const prev = QZone.Common.Target;
    QZone.Common.Target = {
      uin: target - 0,
      route: (prev && prev.route) || 102,
      title: `${targetUin} 的空间`,
      name: 'TA',
      nickname: 'TA',
    };
    return true;
  }

  /**
   * v4.6 他人模式：覆写 Target 后拉取对方资料，回填昵称/头像（不阻塞，失败保持占位）。
   * 用 USER_INFO_URL（uin=目标, vuin=登录者），code=-4009 表示无权限。
   */
  async function fetchTargetProfile() {
    try {
      const raw = await API.Friends.getQZoneUserInfo();
      const data = typeof raw === 'string'
        ? API.Utils.toJson(raw, /^_Callback\(/)
        : raw;
      if (data && data.code && data.code < 0) {
        console.warn('[tasks/orchestrator] 获取目标用户资料被拒绝', data.code);
        return;
      }
      const fields = window.QZoneFields;
      const profile = fields
        ? fields.normalizeUserProfile(data, {
            uin: (QZone.Common.Target && QZone.Common.Target.uin) || (data && data.uin),
            avatarSize: 100,
          })
        : null;
      if (profile && (profile.nickname || profile.avatar)) {
        if (profile.nickname) {
          QZone.Common.Target.nickname = profile.nickname;
          QZone.Common.Target.name = profile.nickname;
        }
        if (profile.avatar) QZone.Common.Target.avatar = profile.avatar;
      }
    } catch (e) {
      console.warn('[tasks/orchestrator] 获取目标用户资料失败（不阻塞）', e);
    }
  }

  /**
   * P0-3/P2-5：模块失败记录为结构化错误（随 completed 通知透传给渲染层展示）。
   * P2-5 起模块层抛 ModuleError（含 module/phase/code/cause），此处统一取结构化字段；
   * 兼容普通 Error（缺省 phase='run'、code='MODULE_FAILED'）。
   * @param {{errors?:Array}} s 引擎导出状态
   * @param {string} mod 模块名
   * @param {Error} e 捕获的异常
   */
  function recordModuleError(s, mod, e) {
    (s.errors = s.errors || []).push({
      module: mod,
      phase: (e && e.phase) || 'run',
      code: (e && e.code) || 'MODULE_FAILED',
      message: (e && (e.message || String(e))) || '未知错误',
    });
  }

  async function runModule(mod) {
    // v5.5 M1：每个模块开始前校正采集目标（防 UI 命令中途改写 Target）
    const state = window.__engineExportState;
    if (state && state.taskTargetUin) {
      const want = Number(state.taskTargetUin);
      const cur = (window.QZone && QZone.Common && QZone.Common.Target) || null;
      if (!cur || Number(cur.uin) !== want) {
        const owner = (QZone.Common && QZone.Common.Owner) || {};
        const isOwner = Number(owner.uin) === want;
        QZone.Common.Target = {
          ...(cur || {}),
          uin: want,
          title: `${state.taskTargetUin} 的空间`,
          name: isOwner ? owner.name || '我' : (cur && cur.name) || 'TA',
          nickname: isOwner ? owner.nickname || owner.name || '我' : (cur && cur.nickname) || 'TA',
        };
        console.warn(`[tasks/orchestrator] 采集目标被改写，已恢复为 ${state.taskTargetUin}`);
      }
    }
    if (mod === 'Statistics') {
      // Statistics 模块 = 其它信息收尾（等价扩展 OperatorType.OTHERS_INFO）：
      // 用户信息 / 头像 / 配置 / 备份清单 / index.html 首页与 SPA 入口
      P.notify.log({ level: 'info', message: `开始模块：${modName(mod)}` });
      await API.Common.exportOthers();
      // 完成日志由主进程 module-done 轨道统一落（UI「模块完成」+ 任务日志），此处不再重复
      P.notify.moduleDone({ module: mod });
      return;
    }
    // 注意：API 由 api.js 以 `const API` 声明（词法全局，不挂 window），此处直接引用
    const fn = API && API[mod] && API[mod].export;
    if (!fn) {
      P.notify.log({ level: 'warn', message: `模块 ${modName(mod)} 无导出入口` });
      return;
    }
    P.notify.log({ level: 'info', message: `开始模块：${modName(mod)}` });
    await fn();
    P.notify.moduleDone({ module: mod });
  }

  // ---------- __engineCommands ----------
  window.__engineCommands = {
    /** 协议版本（v6）：暂停/取消带 taskId，暂停到检查点才回 paused */
    v: 3,

    /**
     * 启动备份：装配配置 → 初始化身份 → 逐模块执行 export()
     * @param {{taskId:string, config?:object, modules:string[], targetDir:string, targetUin?:string, resumeFrom?:{module?:string,phase?:string}}} payload
     *        targetUin 为 v4.6 他人模式可选参数（缺省 = 备份本人空间，行为与旧版一致）
     */
    async start({ taskId, config, modules, targetDir, targetUin, resumeFrom }) {
      P.setTargetDir(targetDir);
      // v5.5 M1：启动确认（ack）——必须在配置合并/相册预取之前发出，
      // 否则大账号预取超过 10s 会让主进程误判"引擎未接受任务"。
      try {
        if (P.notify.started) P.notify.started({ v: 3, taskId });
      } catch (_) { /* 启动确认失败不影响任务，主进程会按超时处理 */ }

      // v5.5 M0：心跳——每 2s 通知主进程 task-runtime「引擎还活着」。
      // 背景：最小化窗口被 Chromium 定时器节流 / 引擎静默挂死时，界面停在 running 无任何证据；
      // 主进程 30s 无心跳即推 backup:stalled（见 main/services/task-runtime.js）。
      // phase 捕获：包装 notify.progress，各采集层推送进度时顺带记录当前阶段。
      const s = window.__engineExportState;
      // v5.5 M1：恢复上下文——suspended 表示因限流/登录失效主动挂起，
      // lastPayload 保存原始模块清单供 resume 重新执行计划。
      s.suspended = false;
      s.suspendedReason = null;
      s.taskId = taskId;
      s.pausing = false;
      s.pauseNotified = false;
      s.onPaused = () => {
        try {
          P.notify.state({ state: 'paused', taskId });
        } catch (_) { /* 通知失败由主进程 pausing 超时兜底 */ }
      };
      s.resumeFrom = resumeFrom && typeof resumeFrom === 'object' ? resumeFrom : null;
      s.lastPayload = { taskId, config: config || null, modules: modules || [], targetDir, targetUin };
      // v5.5 M1：数据量提示按任务重新计数（点赞/评论过多提示每任务一次）
      s.__heavyWarned = {};
      let lastPhase = '';
      const origProgressNotify = typeof P.notify.progress === 'function'
        ? P.notify.progress.bind(P.notify)
        : function() {};
      P.notify.progress = (data) => {
        if (data && data.phase) lastPhase = data.phase;
        origProgressNotify(data);
      };
      const heartbeat = () => {
        try {
          P.notify.heartbeat({ v: 3, taskId, module: (s && s.currentModule) || '', phase: lastPhase });
        } catch (_) { /* 心跳失败不影响任务 */ }
      };
      let heartbeatTimer = null;
      try {
        heartbeat();
        heartbeatTimer = setInterval(heartbeat, 2000);

      // 装配配置：引擎默认打底 → 深度合入已保存 → 深度合入本次备份配置，并持久化
      // （UI 设置传部分结构（如 { Messages: { exportType } }），深度合并保留其余子项）
      if (config) {
        try {
          const saved = await P.storage.get('QZone_Config');
          const savedCfg = (saved && saved.QZone_Config) || {};
          window.QZone_Config = window.__mergeDeep(window.QZone_Config || {}, savedCfg, config);
          await P.storage.set({ QZone_Config: window.QZone_Config });
        } catch (e) {
          console.error('[tasks/orchestrator] 配置保存失败', e);
        }
      }

      // 初始化 QQ 身份（uin / g_tk）
      try {
        if (API && API.Utils && API.Utils.initUin) {
          API.Utils.initUin();
        }
      } catch (e) {
        console.warn('[tasks/orchestrator] initUin 失败（不阻塞）', e);
      }

      // v4.6 他人模式：覆写采集目标（必须在 initBackedUpItems 之前——增量仓库按 Target.uin 分桶）
      const isOtherUser = applyTargetUin(targetUin);
      if (isOtherUser) {
        P.notify.log({ level: 'info', message: `他人模式：采集目标 ${targetUin}（登录 ${QZone.Common.Owner.uin}），仅采集对方公开内容` });
        await fetchTargetProfile();
      }
      // v5.5 M1：本次任务的目标 uin 固化下来；每个模块执行前校正，
      // 防止 UI 命令（相册列表/好友列表/目标校验）中途把 Target 改回登录者。
      const ownerUinForTask = QZone.Common.Owner && QZone.Common.Owner.uin;
      s.taskTargetUin = isOtherUser
        ? window.QZoneFields.cleanUin(targetUin)
        : (ownerUinForTask ? String(ownerUinForTask) : null);
      // 立即上报一条启动日志：确认 notify 链路存活（排障锚点）
      P.notify.log({ level: 'info', message: `备份任务已启动（${taskId}）` });

      // 先重置导出状态（清空上次取消/暂停残留），再进入各采集环节
      s.running = true;
      s.paused = false;
      s.cancelled = false;
      s.pauseToken = null;
      s.pauseWaiters = [];
      s.errors = []; // P0-3：本次备份的模块级结构化错误，随 completed 通知透传

      // 重置各模块备份数据 + 初始化上次备份信息（等价扩展 INIT_USER_INFO 阶段）。
      // 缺失重置会让依赖 { items: [] } 结构的模块（日记/留言/收藏/访客）在读取 .items 时崩溃
      try {
        API.Common.resetQZoneBackupItems();
        await API.Common.initBackedUpItems();
      } catch (e) {
        console.warn('[tasks/orchestrator] 重置/初始化备份数据失败（不阻塞）', e);
      }

      // 相册选择：QZone_Config.Photos.albumSelect 三态语义
      //   undefined/未配置 = 备份全部相册；[] = 明确不备份相册；非空 = 按选择备份
      // 预取完整相册对象写入 QZone.Photos.Album.Select，initAlbums 会据此处理
      // v4.6 他人模式忽略相册多选（选择列表基于登录者相册 ID，对他人空间无意义）→ 备份对方全部相册
      // v5.5 M1 补：清空上一任务/UI 预取留下的相册缓存，避免跨任务串号
      if (window.QZone && window.QZone.Photos) {
        if (window.QZone.Photos.Album) {
          window.QZone.Photos.Album.Data = [];
          window.QZone.Photos.Album.total = 0;
          // OLD_Data / Select 保留（增量基线与本次选择）
        }
        window.QZone.Photos.Images = {};
        window.QZone.Photos.Class = {};
      }
      const selIds = isOtherUser ? undefined : window.QZone_Config.Photos && window.QZone_Config.Photos.albumSelect;
      const prevSuppress = s._suppressProgress;
      s._suppressProgress = true; // 预取列表不让进度/日志刷屏
      try {
        try {
          const all = await API.Photos.getAllAlbumList();
          if (Array.isArray(selIds) && selIds.length) {
            const ids = new Set(selIds.map(String));
            window.QZone.Photos.Album.Select = all.filter((a) => ids.has(String(a.id)));
            console.info(`[tasks/orchestrator] 按用户选择备份相册 ${window.QZone.Photos.Album.Select.length} 个`);
          } else if (Array.isArray(selIds)) {
            // 明确清空（空数组）= 不备份相册：Select 置空，initAlbums 对空数组不拉相册
            window.QZone.Photos.Album.Select = [];
            console.info('[tasks/orchestrator] 相册选择为空，本次不备份相册');
          } else {
            // 未配置（undefined）= 默认全部相册
            window.QZone.Photos.Album.Select = all;
          }
        } catch (e) {
          console.warn('[tasks/orchestrator] 预取相册列表失败，按全量备份', e);
          // 预取失败时置 null：initAlbums 对 null 走全量，避免相册全跳过
          window.QZone.Photos.Album.Select = null;
        }
      } finally {
        s._suppressProgress = prevSuppress;
      }

      const results = {};
      let moduleList = modules || [];
      // v4.6 他人模式：剔除隐私模块（日记/好友/收藏，对方空间不可见）+ 强制开启照片详情（取原图/免权限地址）
      if (isOtherUser) {
        const blocked = moduleList.filter((m) => PRIVATE_MODULES.includes(m));
        if (blocked.length) {
          P.notify.log({
            level: 'warn',
            message: `他人模式下已跳过仅本人可见的内容：${blocked.map((m) => modName(m)).join('、')}`,
          });
        }
        moduleList = moduleList.filter((m) => !PRIVATE_MODULES.includes(m));
        const photos = (window.QZone_Config.Photos = window.QZone_Config.Photos || {});
        photos.Images = photos.Images || {};
        photos.Images.Info = photos.Images.Info || {};
        photos.Images.Info.isGet = true;
      }
      s.modules = moduleList;
      // v5.5 M1：按 resumeFrom 跳过已完成模块（模块级续跑；阶段信息用于 UI/诊断）
      const fullModules = [...moduleList];
      const planner = window.QZoneTasks && window.QZoneTasks.PlanExecutor;
      const plan = planner
        ? planner.buildPlan({ modules: fullModules, resumeFrom: s.resumeFrom })
        : { modules: fullModules, skipped: [], invalidResume: false };
      if (plan.invalidResume) {
        P.notify.log({
          level: 'warn',
          message: `续跑模块 ${s.resumeFrom && s.resumeFrom.module} 不在本次清单，改为从头执行`,
        });
      }
      if (plan.skipped.length) {
        P.notify.log({
          level: 'info',
          message: `继续任务：跳过已完成模块 ${plan.skipped.map((m) => modName(m)).join('、')}`,
        });
      }
      moduleList = plan.modules;
      s.modules = moduleList;
      // running 状态携带**实际执行清单**（过滤后/续跑后）：UI 模块清单与总进度分母据此计算。
      P.notify.state({ taskId, state: 'running', modules: moduleList, skipped: plan.skipped });
      for (const mod of moduleList) {
        if (s.cancelled) break;
        s.currentModule = mod;
        try {
          await runModule(mod);
          results[mod] = 'ok';
        } catch (e) {
          const kind = planner
            ? planner.classifyModuleError(e)
            : 'module';
          if (kind === 'auth_lost' || kind === 'rate_limited') {
            // 挂起整个计划：保留 checkpoint（module+phase），resume 时从该模块重跑
            s.suspended = true;
            s.suspendedReason = kind;
            s.resumeFrom = { module: mod, phase: lastPhase || null };
            P.notify.log({
              level: 'warn',
              message:
                kind === 'auth_lost'
                  ? `登录态失效，任务已暂停（停在 ${modName(mod)}）`
                  : `QQ 空间限流，任务已暂停（停在 ${modName(mod)}），建议稍后继续`,
            });
            P.notify.state({ state: 'paused', reason: kind });
            return;
          }
          if (kind === 'fatal') {
            s.suspended = false;
            P.notify.log({
              level: 'error',
              message: `模块 ${modName(mod)} 发生致命错误：${(e && e.message) || e}`,
            });
            P.notify.state({ state: 'failed', error: (e && e.message) || String(e) });
            s.running = false;
            return;
          }
          results[mod] = 'error';
          recordModuleError(s, mod, e);
          P.notify.log({
            level: 'error',
            message: `模块 ${modName(mod)} 失败：${(e && e.message) || e}`,
          });
        }
      }
      if (s.suspended) {
        // 暂停/挂起：任务不再占用引擎；running=false 供任务外请求（登录轮询）继续工作
        s.running = false;
        return;
      }
      // 收尾：未勾选 Statistics 时也补跑，确保生成 index.html 首页 / SPA 入口（等价扩展 OTHERS_INFO 阶段）
      if (!s.cancelled && !moduleList.includes('Statistics')) {
        s.currentModule = 'Statistics';
        try {
          await runModule('Statistics');
          results['Statistics'] = 'ok';
        } catch (e) {
          results['Statistics'] = 'error';
          recordModuleError(s, 'Statistics', e);
          P.notify.log({
            level: 'error',
            message: `模块 ${modName('Statistics')} 失败：${(e && e.message) || e}`,
          });
        }
      }
      // 收尾：生成备份清单与统计报告（manifest.json / report.json）
      if (!s.cancelled) {
        try {
          if (window.QZonePackagers && QZonePackagers.Manifest) {
            await QZonePackagers.Manifest.generate();
          }
        } catch (e) {
          P.notify.log({ level: 'warn', message: `生成备份清单失败：${(e && e.message) || e}` });
        }
      }
      const wasCancelled = s.cancelled;
      s.currentModule = null;
      s.running = false;
      // v5.5 M1：任务已结束，清除取消标记——否则登录状态轮询（getUserInfos）
      // 会被 request.js 当成"取消中"永久 abort（2026-10-28 实机日志每 5s 刷屏）。
      s.cancelled = false;
      if (!wasCancelled) {
        // P0-3：errors 随 completed 通知透传（主进程 backup:completed 原样转发 → 成功页展示）
        // v4.6：附采集目标信息（他人模式档案页按目标分组展示）
        P.notify.state({
          taskId,
          state: 'completed',
          results,
          errors: s.errors || [],
          target: { uin: String(QZone.Common.Target.uin || ''), nickname: QZone.Common.Target.nickname || '' },
        });
        if (s.errors && s.errors.length) {
          P.notify.log({
            level: 'warn',
            message: `备份完成，但有 ${s.errors.length} 个模块失败：${s.errors.map((e) => modName(e.module)).join('、')}`,
          });
        }
        P.notify.log({ level: 'info', message: '备份完成' });
      }
      } finally {
        // v5.5 M0：心跳与 progress 包装随任务结束清理（start 正常结束或抛错都走这里）
        if (heartbeatTimer) clearInterval(heartbeatTimer);
        P.notify.progress = origProgressNotify;
      }
    },

    /**
     * v4.6 他人模式：获取登录者的好友列表（备份目标选择器数据源）
     * 直接走好友接口（登录者视角），不触碰 QZone.Common.Target，也不写进度。
     * 返回 { ok, friends?, error? }：getFriends 失败/为空时回退 getSortFriends，
     * 错误原样上报（未登录 / code / 异常），供 UI 展示并可重试。
     */
    async listFriends() {
      const s = window.__engineExportState;
      const prevSuppress = s ? s._suppressProgress : undefined;
      if (s) s._suppressProgress = true;
      try {
        try {
          if (API && API.Utils && API.Utils.initUin) {
            API.Utils.initUin();
          }
        } catch (e) {
          console.warn('[tasks/orchestrator] listFriends initUin 失败', e);
        }
        const owner = QZone.Common.Owner && QZone.Common.Owner.uin;
        if (!owner) {
          return { ok: false, error: '尚未登录 QQ 空间，请先扫码登录' };
        }
        try {
          if (API && API.Utils && API.Utils.initGtk) {
            API.Utils.initGtk();
          }
        } catch (_) { /* ignore */ }

        /** 解析响应：toJson 只接受字符串，兼容已解析对象 */
        const parse = (raw) => {
          let d = raw;
          if (typeof d === 'string') {
            d = API.Utils.toJson(d, /^_Callback\(/);
          }
          return d;
        };
        // 统一走共享字段归一化（window.QZoneFields，由 engine-bridge 注入 ../shared/qzone-fields.cjs）
        const fields = window.QZoneFields;
        const fetchList = async (fetcher) => {
          try {
            const d = parse(await fetcher.call(API.Friends));
            if (d && d.code && d.code != 0) {
              lastErr = `接口返回 code ${d.code}${d.message ? `（${d.message}）` : ''}`;
              return [];
            }
            const list = (d && d.data && (d.data.items || d.data.list)) || [];
            if (!list.length) lastErr = lastErr || '接口返回列表为空';
            return fields ? fields.normalizeFriendList(list) : [];
          } catch (e) {
            lastErr = (e && e.message) || String(e);
            console.warn('[tasks/orchestrator] 好友接口调用失败', e);
            return [];
          }
        };

        let lastErr = null;
        const primary = await fetchList(API.Friends.getFriends);
        const secondary = await fetchList(API.Friends.getSortFriends);
        const friends = fields ? fields.mergeFriendItems(primary, secondary) : [];
        if (friends.length) {
          return { ok: true, friends };
        }
        return { ok: false, error: `获取好友列表失败：${lastErr || '未知原因'}` };
      } finally {
        if (s) s._suppressProgress = prevSuppress;
      }
    },

    /**
     * v4.6 他人模式：探测目标空间可访问性。
     * 临时覆写 Target 调 USER_INFO_URL（uin=目标, vuin=登录者），结束后还原。
     * 返回 { ok, isOwner, uin, nickname?, avatar?, error? }
     */
    async validateTarget(targetUin) {
      const clean = window.QZoneFields.cleanUin(targetUin);
      if (!clean) return { ok: false, error: 'QQ 号不能为空' };
      // v5.5 M1 补：任务运行中禁止临时改写 Target（会与采集模块竞争）
      const st = window.__engineExportState;
      if (st && st.running) {
        return { ok: false, error: '备份任务进行中，请结束当前任务后再校验目标' };
      }
      const ownerUin = QZone.Common.Owner && QZone.Common.Owner.uin;
      if (!ownerUin) {
        try {
          if (API && API.Utils && API.Utils.initUin) API.Utils.initUin();
        } catch (_) { /* ignore */ }
      }
      const owner = QZone.Common.Owner && QZone.Common.Owner.uin;
      if (!owner) return { ok: false, error: '尚未登录 QQ 空间，请先扫码登录' };
      if (String(owner) === clean) return { ok: true, isOwner: true, uin: clean };

      const prevTarget = QZone.Common.Target;
      QZone.Common.Target = { uin: clean - 0, route: (prevTarget && prevTarget.route) || 102 };
      try {
        try {
          if (API && API.Utils && API.Utils.initGtk) API.Utils.initGtk();
        } catch (_) { /* ignore */ }
        const raw = await API.Friends.getQZoneUserInfo();
        // v5.0：同 getLoginStatus——Utils.get 返回的是 JSONP 文本，先解析再取字段；
        // 原实现对字符串取 .code/.nickname 恒为空 → 资料卡昵称永远回退 QQ 号、notice 常驻
        const data = typeof raw === 'string' ? API.Utils.toJson(raw, /^_Callback\(/) : raw;
        // v5.6：统一走共享资料归一化（nickname 兼容 nick，avatar 空值回退 qlogo）
        const profile = window.QZoneFields.normalizeUserProfile(data, { uin: clean, avatarSize: 100 });
        // §G：判定口径透明化——返回原始 code 供 UI 区分提示
        // code=-4009 无权限 / code<0 异常：对方空间对登录者不可见或接口拒绝
        if (data && data.code && data.code < 0) {
          return {
            ok: false,
            code: data.code,
            error: data.code === -4009 ? '对方空间不公开，或你无权限访问' : `探测失败（code ${data.code}）`,
          };
        }
        const nickname = profile.nickname;
        return {
          ok: true,
          isOwner: false,
          uin: clean,
          code: data ? data.code : undefined,
          nickname,
          avatar: profile.avatar,
          // §G：接口通但公开资料读不到（如对方关闭资料展示）——允许继续，提示昵称将回退 QQ 号
          ...(nickname ? {} : { notice: '空间可访问，但未读到对方公开资料（昵称将显示为 QQ 号）' }),
        };
      } catch (e) {
        return { ok: false, error: `探测失败：${(e && e.message) || e}` };
      } finally {
        QZone.Common.Target = prevTarget;
      }
    },

    async pause(payload = {}) {
      const s = window.__engineExportState;
      if (s.taskId && payload.taskId && String(payload.taskId) !== String(s.taskId)) {
        return { ok: false, error: 'TASK_MISMATCH' };
      }
      if (s.cancelled || s.paused || s.suspended) return { ok: true };
      // v6：只置位，不回 paused；checkExportState 到达检查点后经 s.onPaused 发事实
      s.paused = true;
      s.pausing = true;
      return { ok: true, pausing: true };
    },

    async resume(payload = {}) {
      const s = window.__engineExportState;
      if (s.taskId && payload.taskId && String(payload.taskId) !== String(s.taskId)) {
        return { ok: false, error: 'TASK_MISMATCH' };
      }
      // v5.5 M1：限流/登录失效导致计划挂起——从 checkpoint 模块重新执行计划
      if (s.suspended) {
        const payloadPlan = s.lastPayload;
        const nextResume = s.resumeFrom;
        s.suspended = false;
        s.suspendedReason = null;
        s.paused = false;
        s.pausing = false;
        if (!payloadPlan) return { ok: false, error: 'NO_PLAN' };
        P.notify.state({ state: 'running', taskId: s.taskId });
        // 重新走 start：内部会重置状态并按 resumeFrom 跳过已完成模块
        window.__engineCommands.start({ ...payloadPlan, resumeFrom: nextResume }).catch((e) => {
          try {
            P.notify.log({ level: 'error', message: `恢复执行失败：${(e && e.message) || e}` });
          } catch (_) { /* ignore */ }
        });
        return { ok: true };
      }
      if (!s.paused) return { ok: true };
      s.paused = false;
      s.pausing = false;
      s.pauseNotified = false;
      // 唤醒全部挂起的检查点（并发任务可能同时撞上暂停，须逐个 resolve）
      const waiters = s.pauseWaiters || [];
      s.pauseWaiters = [];
      for (const resolve of waiters) {
        resolve();
      }
      if (s.pauseToken) {
        s.pauseToken.resolve();
        s.pauseToken = null;
      }
      P.notify.state({ state: 'running', taskId: s.taskId });
      return { ok: true };
    },

    async cancel(payload = {}) {
      const s = window.__engineExportState;
      if (s.taskId && payload.taskId && String(payload.taskId) !== String(s.taskId)) {
        // v6：迟到的全局 cancel 不得误伤新任务
        return { ok: false, error: 'TASK_MISMATCH' };
      }
      const wasSuspended = s.suspended;
      const wasRunning = s.running;
      s.cancelled = true;
      s.suspended = false;
      s.suspendedReason = null;
      s.pausing = false;
      // v5.5 M0：暂停中取消——清除暂停位并唤醒全部检查点等待者。
      // 此前 cancel 只置 cancelled 标志、不唤醒 pauseWaiters，暂停中的任务被取消后
      // 永远走不到下一个检查点 → checkExportState 永久挂起（2026-10-22 现场事件确认路径之一）。
      s.paused = false;
      s.pauseNotified = false;
      const waiters = s.pauseWaiters || [];
      s.pauseWaiters = [];
      for (const resolve of waiters) {
        resolve();
      }
      if (s.pauseToken) {
        s.pauseToken.resolve();
        s.pauseToken = null;
      }
      P.notify.state({ state: 'cancelled', taskId: s.taskId });
      // v5.5 M1：挂起（限流/登录失效）或任务已结束时没有模块循环会走到
      // checkExportState 的取消分支。立即清除 cancelled，否则登录/好友列表等
      // 任务外请求会被 request.js 当成"取消中"永久 abort（2026-10-28 实机）。
      if (wasSuspended || !wasRunning) {
        s.cancelled = false;
      }
      return { ok: true };
    },

    async getLoginStatus() {
      try {
        // 登录态检测只报告【登录者本人】。此前 qqNumber 取 (targetUin || uin)、
        // getUserInfos 也按 Target 查询——他人备份期间 Target 被覆写为对方，
        // 会把对方的 QQ 号/昵称/头像推给 UI（顶栏变成对方的头像昵称）。
        const uin = window.QZoneFields.cleanUin(API.Utils.getCookie('uin') || '');
        const ownerUin = String((window.QZone.Common.Owner && window.QZone.Common.Owner.uin) || uin || '');
        const targetUin = window.QZone.Common.Target && window.QZone.Common.Target.uin;
        let profile = null;
        // 仅当采集目标即登录者（或未覆写）时才拉取公开资料；他人备份期间跳过，
        // UI 侧保留上一次的本人昵称/头像（推送过滤 undefined，不会清空）
        if (!targetUin || String(targetUin) === ownerUin) {
          try {
            const raw = await API.Common.getUserInfos();
            // v5.0：Utils.get 统一按文本返回（dataType:'text'，JSONP/JSON 字符串），
            // 必须先解析——原实现直接对字符串取 .data/.nickname 恒为 undefined，
            // 昵称永远为空 → 重试 8 次全空 → UI 永远回退 QQ 号（2026-09-22 装机发现）
            const data = typeof raw === 'string' ? API.Utils.toJson(raw, /^_Callback\(/) : raw;
            profile = window.QZoneFields.normalizeUserProfile(data, {
              uin: ownerUin,
              avatarSize: 100,
            });
          } catch (e) {
            console.warn('[tasks/orchestrator] getUserInfos 失败', e);
          }
        }
        return {
          loggedIn: !!ownerUin,
          qqNumber: ownerUin,
          nickname: profile ? profile.nickname : undefined,
          avatar: profile ? profile.avatar : undefined,
        };
      } catch (e) {
        return { loggedIn: false, error: e.message };
      }
    },

    /**
     * 获取相册列表（供设置页相册多选用）
     * 静默执行：临时抑制进度/日志上报，避免设置页操作刷屏备份进度
     */
    async getAlbumList() {
      const s = window.__engineExportState;
      // v5.5 M1 补：任务运行中禁止 UI 刷新相册列表。
      // 该命令会 initUin + 清空 QZone.Photos.Album 缓存，曾把他人备份的 Target
      // 重置成登录者并污染相册数据（2026-11-16 实机）。
      if (s && s.running) {
        const current = (window.QZone && window.QZone.Photos && window.QZone.Photos.Album && window.QZone.Photos.Album.Data) || [];
        return current.map((a) => ({
          id: a.id,
          name: a.name,
          classid: a.classid,
          className: a.className,
          total: a.total,
          pre: a.pre,
          url: a.url,
          desc: a.desc,
          allowAccess: a.allowAccess,
        }));
      }
      const prevSuppress = s._suppressProgress;
      s._suppressProgress = true;
      try {
        try {
          if (API && API.Utils && API.Utils.initUin) {
            API.Utils.initUin();
          }
        } catch (e) {
          console.warn('[tasks/orchestrator] initUin 失败（不阻塞）', e);
        }
        // 重置相册全局缓存，避免重复加载/换号导致数据累积
        // （unionItems 为 concat 无去重，getAllAlbumList 把结果并进 QZone.Photos.Album.Data，不重置会翻倍）
        if (window.QZone && window.QZone.Photos) {
          const prevSelect = (window.QZone.Photos.Album || {}).Select;
          window.QZone.Photos.Album = { Data: [], OLD_Data: [], total: 0 };
          if (prevSelect) window.QZone.Photos.Album.Select = prevSelect;
          window.QZone.Photos.Class = {};
        }
        const data = await API.Photos.getAllAlbumList();
        return (data || []).map((a) => ({
          id: a.id,
          name: a.name,
          classid: a.classid,
          className: a.className,
          total: a.total,
          pre: a.pre,
          url: a.url,
          desc: a.desc,
          // 无权限相册（allowAccess=0）：选择器置灰不可选（备份时会跳过采集）
          allowAccess: a.allowAccess,
        }));
      } finally {
        s._suppressProgress = prevSuppress;
      }
    },
  };

  window.QZoneTasks = window.QZoneTasks || {};
  window.QZoneTasks.Orchestrator = { runModule };
})();
