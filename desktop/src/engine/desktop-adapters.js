/**
 * 平台适配层（P1）：QZonePlatform 桌面实现
 *
 * 引擎五层只允许调用本接口，禁止直接调用 chrome.* / Filer / JSZip / saveAs。
 * 所有能力经 window.engineBridge（preload 最小桥）→ 主进程。
 *
 * 接口契约（同时为扩展端未来同构预留）：
 *   storage / fs / zip / download / notify / cookies / network / resources
 */
(function () {
  // 引擎侧 console 包装：格式化 %s/%d/%i/%f/%o/%% 占位符、对象转 JSON。
  // 主进程 console-message 事件拿不到调用参数，不预格式化会导致日志出现原始占位符（如 共有日志%i篇 0）
  // 或 [object Object]，影响排查可读性。
  // P6.1：同时为每条引擎日志加 [e:level] 分级标记——主进程 console-message 只透传带标记的
  // 引擎日志（qzone 页面自身噪音无标记，整体降噪丢弃，取代原正则黑名单）。
  (function () {
    const fmt = (format, args) => {
      let i = 0;
      return String(format).replace(/%[sdifoO%]/g, (m) => {
        if (m === '%%') return '%';
        const v = args[i++];
        if (m === '%o' || m === '%O') {
          try {
            return JSON.stringify(v);
          } catch (e) {
            return String(v);
          }
        }
        if (m === '%d' || m === '%i') return String(parseInt(v, 10));
        if (m === '%f') return String(parseFloat(v));
        return v === undefined ? 'undefined' : String(v);
      });
    };
    const plain = (v) =>
      typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v);
    for (const name of ['log', 'info', 'warn', 'error', 'debug']) {
      const orig = console[name];
      const lvl = name === 'log' ? 'info' : name;
      console[name] = function (...args) {
        let text;
        if (typeof args[0] === 'string' && /%[sdifoO%]/.test(args[0])) {
          text = fmt(args[0], args.slice(1));
        } else if (args.length > 1) {
          // 无占位符但带附加参数：对象转 JSON，避免 [object Object]
          const tail = args.slice(1).map(plain).join(' ');
          text = String(args[0]) + (tail ? ' ' + tail : '');
        } else {
          text = plain(args[0]);
        }
        return orig.call(console, `[e:${lvl}] ` + text);
      };
    }
  })();

  const bridge = window.engineBridge;
  if (!bridge) {
    console.error('[QZonePlatform] 未检测到 engineBridge preload，适配层不可用');
    return;
  }

  let targetDir = null;

  /** 将待写数据转为可跨 IPC 的 { encoding, data } */
  async function toTransfer(data) {
    if (typeof data === 'string') {
      return { encoding: 'utf8', data };
    }
    if (data instanceof Blob) {
      data = await data.arrayBuffer();
    }
    if (data instanceof ArrayBuffer) {
      return { encoding: 'binary', data: new Uint8Array(data) };
    }
    if (ArrayBuffer.isView(data)) {
      return {
        encoding: 'binary',
        data: new Uint8Array(data.buffer, data.byteOffset, data.byteLength),
      };
    }
    return { encoding: 'utf8', data: String(data) };
  }

  /** base64 → Uint8Array */
  function base64ToUint8(b64) {
    const bin = atob(b64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      arr[i] = bin.charCodeAt(i);
    }
    return arr;
  }

  /**
   * 引擎资源访问（等价扩展端 chrome.runtime.getURL + fetch）
   * 说明：Chromium 不允许 https 页面跨源 fetch 自定义 scheme，故引擎资源一律经 IPC 读取
   *   export/...         → engine/export-resources/...（查看器产物 spa-dist）
   *   html/... 等扩展页面资源：桌面端 UI 另行实现，返回空
   */
  function resolveResourcePath(rel) {
    if (!rel) return '';
    let p = String(rel).replace(/^\/+/, '');
    if (p.startsWith('export/')) {
      p = 'export-resources/' + p.slice('export/'.length);
    }
    if (p.startsWith('html/')) {
      console.warn('[QZonePlatform] 扩展页面资源在桌面端不存在:', rel);
      return '';
    }
    return p;
  }

  window.QZonePlatform = {
    setTargetDir(dir) {
      targetDir = dir;
    },
    getTargetDir() {
      return targetDir;
    },

    storage: {
      /** keys: string | string[] | null（null 返回全量） */
      get(keys) {
        const normalized = keys == null ? null : Array.isArray(keys) ? keys : [keys];
        return bridge.invoke('engine:storage-get', { keys: normalized });
      },
      set(items) {
        return bridge.invoke('engine:storage-set', { items: items || {} });
      },
      remove(keys) {
        return bridge.invoke('engine:storage-remove', {
          keys: Array.isArray(keys) ? keys : [keys],
        });
      },
    },

    fs: {
      async writeFile(filepath, data) {
        const t = await toTransfer(data);
        return bridge.invoke('engine:fs-write', { path: filepath, ...t });
      },
      /** encoding: 'utf8' → string；'binary' → Uint8Array */
      async readFile(filepath, encoding = 'utf8') {
        const r = await bridge.invoke('engine:fs-read', { path: filepath, encoding });
        if (!r || r.ok === false) {
          const err = new Error(`readFile 失败: ${filepath}`);
          err.code = r && r.error;
          throw err;
        }
        return r.encoding === 'binary' ? base64ToUint8(r.data) : r.data;
      },
      exists(filepath) {
        return bridge.invoke('engine:fs-exists', { path: filepath });
      },
      mkdir(filepath) {
        return bridge.invoke('engine:fs-mkdir', { path: filepath });
      },
      remove(filepath) {
        return bridge.invoke('engine:fs-remove', { path: filepath });
      },
      /** 返回 Filer 风格条目 [{ name, isDirectory, fullPath }] */
      async list(filepath) {
        const r = await bridge.invoke('engine:fs-list', { path: filepath });
        if (!r || r.ok === false) {
          throw new Error(`list 失败: ${filepath}`);
        }
        return r.entries;
      },
    },

    zip: {
      /** 桌面端打包由主进程 archiver 承担（M2b）；引擎侧仅保留 links.js */
      generate() {
        return Promise.reject(new Error('打包由主进程 archiver 承担（M2b）'));
      },
    },

    download: {
      enqueue(task) {
        // v6：把任务归属随下载请求带上，主进程可拒绝旧任务的迟到入队
        const taskId =
          (window.__engineExportState && window.__engineExportState.taskId) || null;
        return bridge.invoke('engine:download-enqueue', {
          task: { ...(task || {}), taskId },
        });
      },
      pause() {
        return bridge.invoke('download:pause');
      },
      resume() {
        return bridge.invoke('download:resume');
      },
      cancel() {
        return bridge.invoke('download:cancel');
      },
    },

    cookies: {
      /** 读取 httpOnly cookie（主进程 session） */
      get(name) {
        return bridge.invoke('engine:cookie-get', { name });
      },
    },

    api: {
      /**
       * v5.6 Node 化：调用主进程 utilityProcess 中的 api-kernel 只读接口。
       * 返回 { ok:true, status, data, bytes, durationMs, attempts, responseKind }
       * 或 { ok:false, error:{ kind, message, code?, httpStatus?, retryable } }。
       * 鉴权 Cookie 由主进程从 persist:qzone session 读取，引擎不传 Cookie。
       */
      call(endpointId, params, options) {
        return bridge.invoke('engine:api-call', {
          endpointId,
          params: params || {},
          options: options || {},
        });
      },
      /**
       * 旧网络层透明切换：按原始 URL 由内核反查端点并返回 raw 文本（JSONP/JSON/HTML 原样）。
       * 未注册 URL 由主进程返回 UNKNOWN_ENDPOINT，调用方回退旧 XHR。
       */
      callByUrl(url, params, options) {
        return bridge.invoke('engine:api-call', {
          url: String(url || ''),
          params: params || {},
          options: options || {},
          includeRaw: true,
        });
      },
    },

    network: {
      /** 主进程带 Referer 探测 MIME（等价扩展 background getMimeType） */
      getMimeType(url, timeout) {
        // v5.5 M0 补：timeout 以【秒】传入（QZone_Config.Common.autoFileSuffixTimeOut），
        // 主进程 setTimeout 按【毫秒】解释。此前直接透传 30 → 30ms 即 abort，
        // 自动后缀识别几乎必然失败（现场无后缀媒体文件的根因）。
        const seconds = Number(timeout) > 0 ? Number(timeout) : 30;
        return bridge.invoke('engine:network-mimetype', {
          url,
          timeout: Math.round(seconds * 1000),
        });
      },
      /** 主进程带 Referer 获取 JSON（等价扩展 background getMapJson） */
      getJson(url) {
        return bridge.invoke('engine:network-json', { url });
      },
    },

    resources: {
      /** 读取引擎本地资源文本（SPA 入口等），等价扩展端 fetch(chrome.runtime.getURL) */
      async readText(rel) {
        const p = resolveResourcePath(rel);
        if (!p) throw new Error(`引擎资源不存在: ${rel}`);
        const r = await bridge.invoke('engine:resource-read', { path: p, encoding: 'utf8' });
        if (!r || r.ok === false) {
          throw new Error(`读取引擎资源失败: ${rel}`);
        }
        return r.data;
      },
      /** 读取引擎本地资源二进制（export-resources 等），返回 Uint8Array */
      async readBinary(rel) {
        const p = resolveResourcePath(rel);
        if (!p) throw new Error(`引擎资源不存在: ${rel}`);
        const r = await bridge.invoke('engine:resource-read', { path: p, encoding: 'binary' });
        if (!r || r.ok === false) {
          throw new Error(`读取引擎资源失败: ${rel}`);
        }
        return base64ToUint8(r.data);
      },
      /** 读取资源并按原样写入目标路径（资源复制） */
      async copyToFile(rel, destPath) {
        const buf = await this.readBinary(rel);
        return bridge.invoke('engine:fs-write', { path: destPath, encoding: 'binary', data: buf });
      },
    },

    notify: {
      progress(data) {
        bridge.post('engine:notify', { type: 'progress', data });
      },
      log(data) {
        bridge.post('engine:notify', { type: 'log', data });
      },
      state(data) {
        bridge.post('engine:notify', { type: 'state', data });
      },
      moduleDone(data) {
        bridge.post('engine:notify', { type: 'module-done', data });
      },
      /** v5.5 M1：引擎已接受 start（早于配置/预取，避免 10s 启动确认被预取拖超时） */
      started(data) {
        bridge.post('engine:notify', { type: 'started', data });
      },
      /** v5.5 M0：引擎心跳（orchestrator 每 2s 一次；主进程 30s 无心跳判 stalled） */
      heartbeat(data) {
        bridge.post('engine:notify', { type: 'heartbeat', data });
      },
    },
  };

  console.info('[QZonePlatform] 桌面适配层装配完成');
})();
