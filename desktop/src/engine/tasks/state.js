/**
 * 任务层——状态与检查点（P6，迁移自 desktop-runner.js 垫片）
 * 全局备份状态 __engineExportState + 检查点 checkExportState + 配置深度合并。
 */
(function () {
  'use strict';

  // ---------- 配置深度合并（UI 设置的 QZone_Config 为部分结构，须逐级并入默认，避免丢失子项） ----------
  function mergeDeep(...sources) {
    const out = {};
    for (const src of sources) {
      if (!src || typeof src !== 'object' || Array.isArray(src)) continue;
      for (const [key, val] of Object.entries(src)) {
        if (val && typeof val === 'object' && !Array.isArray(val) && out[key] && typeof out[key] === 'object') {
          out[key] = mergeDeep(out[key], val);
        } else {
          out[key] = val;
        }
      }
    }
    return out;
  }
  window.__mergeDeep = mergeDeep;

  // ---------- 全局导出状态 ----------
  window.__engineExportState = {
    running: false,
    paused: false,
    // v6：暂停命令已收到、但还没到达检查点（主进程保持 pausing，不谎报 paused）
    pausing: false,
    pauseNotified: false,
    // 到达第一个暂停检查点时回调（orchestrator 用它发 state=paused）
    onPaused: null,
    cancelled: false,
    taskId: null,
    pauseToken: null, // 兼容保留（pauseWaiters 为主）
    pauseWaiters: [], // 暂停时挂起的所有等待者（并发检查点会同时挂起，须全部唤醒）
    currentModule: null,
    modules: [], // 本次备份勾选的模块（首页 SPA/HTML 判断依据）
  };

  /**
   * 检查点：在分页/批次循环中调用（语义对齐 content.js checkExportState）
   * - 已取消：抛错中止
   * - 已暂停：挂起等待恢复（并发到达的多个检查点全部收集到 pauseWaiters，
   *   resume 时逐个 resolve——单值 pauseToken 只保存最后一个会丢唤醒，导致流程永久卡死）
   */
  async function checkExportState() {
    const s = window.__engineExportState;
    const cancelledError = () => {
      const err = new Error('[ExportState] 导出已取消');
      err.__exportCancelled = true;
      return err;
    };
    if (s.cancelled) {
      throw cancelledError();
    }
    if (s.paused) {
      // v6：只有真正到达检查点才通知主进程 paused（此前 pause() 立即回 ack，
      // UI 显示已暂停但引擎还在跑在途请求）。
      if (!s.pauseNotified) {
        s.pauseNotified = true;
        try {
          if (typeof s.onPaused === 'function') s.onPaused();
        } catch (_) { /* 通知失败不阻断暂停 */ }
      }
      await new Promise((resolve) => {
        s.pauseWaiters.push(resolve);
      });
      s.pauseNotified = false;
      // v5.5 M0：唤醒后必须重查取消——暂停中取消由 cancel() 唤醒等待者，
      // 此处不抛错的话流程会从暂停点继续跑（等于取消失效）
      if (s.cancelled) {
        throw cancelledError();
      }
    }
    return s.cancelled;
  }
  // api.js 及各模块通过全局 checkExportState() 调用
  window.checkExportState = checkExportState;

  window.QZoneTasks = window.QZoneTasks || {};
  window.QZoneTasks.State = { mergeDeep, checkExportState };
})();
