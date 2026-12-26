/**
 * 网络层：请求方法、WAF 检测、g_tk/uin 鉴权、重试/稍候
 * P2-1 自 api.js 逐字拆出（机械切分，重组校验通过）。
 */
const API_NETWORK_METHODS = {
    /**
     * 连续服务端异常熔断计数（v4.7 P2）
     * 背景：issue #1/#2 反馈 501 成片出现，属于账号/网络侧访问频率限制；
     * 此前每次失败都按 listRetryCount 重试（6 次请求 × 每接口），反而持续加重风控。
     * 策略：连续 5xx/请求失败累计到阈值后短路后续请求，只提示用户等待，
     *       任何一次成功响应（HTTP 层或业务 code=0）即清零。
     */
    _serverFailureStreak: 0,
    _serverFailureTripped: false,
    SERVER_FAILURE_THRESHOLD: 5,

    /** 记录一次服务端异常；达阈值则触发熔断并返回 true */
    noteServerFailure(status) {
        this._serverFailureStreak += 1;
        if (this._serverFailureStreak >= this.SERVER_FAILURE_THRESHOLD && !this._serverFailureTripped) {
            this._serverFailureTripped = true;
            console.warn(
                '[network] 连续 %d 次服务端异常（最近 HTTP %s），已暂停后续接口请求：建议等待风控解除后重试',
                this._serverFailureStreak, status
            );
            try {
                if (typeof window !== 'undefined' && window.QZonePlatform && window.QZonePlatform.notify) {
                    window.QZonePlatform.notify.progress({
                        module: 'Common',
                        phase: '限流保护',
                        tip: `连续 ${this._serverFailureStreak} 次接口异常（HTTP ${status}），已暂停请求。建议等待 10~30 分钟或更换网络后重试。`,
                        percent: 0,
                    });
                }
            } catch (_) { /* 提示失败不影响主流程 */ }
            return true;
        }
        return false;
    },

    /** 请求成功（HTTP 2xx）时清零熔断状态 */
    noteServerSuccess() {
        if (this._serverFailureStreak || this._serverFailureTripped) {
            this._serverFailureStreak = 0;
            this._serverFailureTripped = false;
        }
    },

    /** 是否处于熔断状态（供调用方提前短路） */
    isServerFailureTripped() {
        return this._serverFailureTripped === true;
    },

    /** 组装熔断提示文案（统一给 UI 与 console 用） */
    serverFailureMessage(status) {
        return `QQ 空间接口连续异常（HTTP ${status}），已暂停请求以避免加重限制` +
            "<br/><span style='color:#f39c12'>💡 建议：等待 10~30 分钟或更换网络后重试；期间不要反复重跑完整备份。</span>";
    },

    /**
     * 根据 xhr/status/error/url 组装具体可读的错误信息，
     * 并识别 WAF/风控拦截（403 特征）、登录态失效（302/401）等常见场景。
     * 返回 string，可直接赋给 customMessage 或塞进 innerHTML（包含 <br/> + <span> 建议）。
     * @param {XMLHttpRequest} xhr XHR 对象（可为 jQuery 包装的 jqXHR）
     * @param {string} status jQuery textStatus（'timeout'/'error'/'abort'/'parsererror'）
     * @param {string|Error} error 原始错误对象/字符串
     * @param {string} url 请求 URL（用于附带接口短名 + Aria2/Motrix 端口检测）
     * @returns {string} 可读错误信息（可能含 HTML 标签，给 innerHTML 用）
     */
    buildNetworkErrorMessage(xhr, status, error, url) {
        let msg = '';
        let hint = ''; // 附加建议
        const statusCode = xhr && xhr.status ? xhr.status : 0;

        // --- HTTP 状态码分类 ---
        if (statusCode > 0) {
            msg += 'HTTP ' + statusCode;
            if (xhr.statusText) msg += ' ' + xhr.statusText;

            if (statusCode === 403) {
                // ========== 重点：WAF / 风控 拦截检测 ==========
                let isWAF = false;
                const wafHeaders = [
                    { name: 'Server',         re: /\bwaf\b/i },
                    { name: 'X-Powered-By',   re: /\bwaf\b/i },
                    { name: 'X-Response-By',  re: /\bwaf\b/i },
                    { name: 'X-Waf-Event',    re: /./ },       // 只要存在这个头就是 WAF
                    { name: 'X-Cdn-Error',    re: /\bwaf\b/i },
                ];
                try {
                    for (const h of wafHeaders) {
                        const v = xhr.getResponseHeader ? xhr.getResponseHeader(h.name) : null;
                        if (v && h.re.test(v)) { isWAF = true; break; }
                    }
                } catch (_) {}
                // 退而求其次：检查响应体文本里的关键词（常见 WAF block 页）
                if (!isWAF && xhr.responseText && typeof xhr.responseText === 'string') {
                    const body = xhr.responseText.slice(0, 2000);
                    if (/\bwaf\b|intercept|拦截|安全加固|cloudflare|tencent.?sec|访问被拒绝|forbidden.*html|访问频率/i.test(body)) {
                        isWAF = true;
                    }
                }
                if (isWAF) {
                    msg = 'WAF 风控拦截（HTTP 403）';
                    hint = '请求过于频繁被腾讯安全策略拦截，建议：① 调大「查询间隔 / 翻页随机间隔」；② 调大「列表重试间隔」并勾选「稍候重试接口」对应模块；③ 暂停 10-30 分钟或换网络环境后再试。';
                } else {
                    // 非 WAF 特征的 403，可能是接口本身的访问控制（如登录态失效后返回 403）
                    msg += '（疑似登录态失效或权限不足）';
                    hint = '请在新标签打开 QQ 空间首页确认是否需要重新登录，登录后刷新当前备份页面重新开始。';
                }
            }
            else if (statusCode === 401) {
                msg += '（未授权/登录态失效）';
                hint = '请重新登录 QQ 空间后刷新当前备份页面。';
            }
            else if (statusCode === 429) {
                msg = '接口请求频率超限（HTTP 429）';
                hint = '调大「查询间隔」或减少下载并发数。';
            }
            else if (statusCode >= 500) {
                msg += '（QQ 空间服务端异常）';
                hint = '稍后重试即可。若持续出现，可能是接口变更，请到项目提 issue。';
            }
            else if (statusCode === 302 || statusCode === 301) {
                msg += '（被重定向，疑似登录态过期跳登录页）';
                hint = '请重新登录 QQ 空间后刷新当前备份页面。';
            }
        }

        // --- jQuery textStatus ---
        if (status) {
            let statusZh = status;
            switch (status) {
                case 'timeout':    statusZh = '请求超时'; break;
                case 'error':      statusZh = '网络错误'; break;
                case 'abort':      statusZh = '请求被中止'; break;
                case 'parsererror':statusZh = '响应解析失败'; break;
            }
            if (!msg || !statusCode) {
                msg = statusZh;
            } else if (status !== 'error') { // status='error' 时与 HTTP 码信息重复，省去
                msg += ' · ' + statusZh;
            }
            if (status === 'timeout') {
                hint = hint || '网络不稳定或接口响应慢，可在选项里调大「超时秒数」或稍后重试。';
            }
        }

        // --- 原生错误字符串 ---
        if (error && typeof error === 'string' && error !== status) {
            const e = error.toLowerCase();
            if (e.includes('cors') || e.includes('access-control-allow-origin')) {
                msg += (msg ? ' · ' : '') + '跨域被拒绝（CORS）';
                hint = hint || 'QQ 空间接口未返回跨域头。请确认当前页面在 user.qzone.qq.com 域名下，或检查是否被广告拦截插件篡改响应头。';
            } else if (e.includes('failed to fetch') || e.includes('networkerror')) {
                msg += (msg ? ' · ' : '') + '连接失败（无法建立连接）';
                hint = hint || '请检查本机网络是否正常，QQ 空间首页能否打开；代理/VPN 可能导致连接中断。';
            } else {
                msg += (msg ? '：' : '') + error;
            }
        }

        if (!msg) msg = '网络请求失败';

        // --- 附带接口短名（隐私友好：去掉 query/token）---
        if (url) {
            try {
                const u = new URL(url, location.href);
                const parts = u.pathname.split('/').filter(Boolean);
                const short = parts.slice(-2).join('/') || u.pathname;
                msg += ` [${short}]`;
            } catch (_) {
                if (url.length < 80) msg += ` [${url}]`;
            }
        }

        // --- 本地 Aria2 / Motrix RPC 端口检测（downloadByAria2 场景） ---
        if (url) {
            try {
                const u = new URL(url, location.href);
                if ((u.hostname === 'localhost' || u.hostname === '127.0.0.1') && /\/jsonrpc$/.test(u.pathname)) {
                    const port = u.port || (u.protocol === 'https:' ? '443' : '80');
                    if (port === '6800') {
                        hint = hint || '当前 RPC 端口为 6800（Aria2 原生默认）。' +
                            '· 若你使用的是 Motrix，请将端口改为 <b>16800</b>（Motrix 默认端口）；' +
                            '· 若使用 aria2 原生版，请确认 aria2c 已启动并监听了 6800；' +
                            '· 请在「选项 → 公共 → Aria2 RPC地址」中修改，修改后可点击旁边的「测试」按钮验证。';
                    } else if (port === '16800') {
                        hint = hint || '当前 RPC 端口为 16800（Motrix 默认）。请确认 Motrix 已启动：' +
                            '· 打开 Motrix 主界面（系统托盘有图标不代表 RPC 已就绪）；' +
                            '· 检查 Motrix 设置 → 高级设置 → RPC 是否启用、端口是否为 16800；' +
                            '· 若设置了 RPC 密钥，请在「Aria2 密钥」中填入相同密钥；' +
                            '· 关闭可能拦截本地端口的杀毒软件/防火墙。';
                    } else {
                        hint = hint || `RPC 端口 ${port} 非标准端口。Aria2 原生默认 6800，Motrix 默认 16800。请确认端口配置与下载工具实际监听端口一致。`;
                    }
                    // JSON-RPC 错误码翻译
                    if (xhr && xhr.responseJSON && xhr.responseJSON.error) {
                        const rpcErr = xhr.responseJSON.error;
                        if (rpcErr.code === 1) {
                            hint = 'Aria2/Motrix RPC 密钥不正确，请在「选项 → 公共 → Aria2 密钥」中配置与下载工具设置相同的 RPC Secret。' + (hint || '');
                        }
                    }
                }
            } catch (_) {}
        }

        // --- 追加操作建议（换行用 <br>，因为会被塞进 innerHTML）---
        if (hint) {
            msg += "<br/><span style='color:#f39c12'>💡 建议：" + hint + "</span>";
        }
        return msg;
    },

    /**
     * 发送请求
     * @param {string} url 
     * @param {string} responseType 
     * @param {integer} timeout 超时秒数 
     */
    send(url, responseType, timeout) {
        return new Promise(function(resolve, reject) {
            var request = new XMLHttpRequest();
            request.open("GET", url);
            if (responseType) {
                request.responseType = responseType;
            }
            // 允许跨域
            request.withCredentials = true;
            // 超时秒数
            if (timeout) {
                request.timeout = timeout * 1000;
            }
            request.onload = function() {
                if ((request.status >= 200 && request.status < 300) || request.status === 304) {
                    resolve(this);
                    return;
                }
                // 注意：onload 在 HTTP 403/404/5xx 时也会触发！原生 XHR 只有真正网络错误才走 onerror。
                // 这里也需要走 buildNetworkErrorMessage 处理 HTTP 403 WAF 场景
                const msg = API.Utils.buildNetworkErrorMessage(
                    request, request.status >= 400 ? 'error' : '',
                    request.statusText || '', url
                );
                const err = new Error(msg.replace(/<[^>]+>/g, ''));
                err.fullMessage = msg;
                err.status = request.status;
                reject(err);
            };
            request.onerror = function() {
                const msg = API.Utils.buildNetworkErrorMessage(request, 'error', 'NetworkError', url);
                const err = new Error(msg.replace(/<[^>]+>/g, ''));
                err.fullMessage = msg;
                err.status = request.status;
                reject(err);
                try { this.abort(); } catch (_) {}
            };
            request.ontimeout = function() {
                const msg = API.Utils.buildNetworkErrorMessage(request, 'timeout', '', url);
                const err = new Error(msg.replace(/<[^>]+>/g, ''));
                err.fullMessage = msg;
                err.status = 0;
                reject(err);
                try { this.abort(); } catch (_) {}
            };
            request.send();
        });
    },

    /**
     * 下载文件
     * @param {string} url 
     */
    downloadFile(url) {
        return API.Utils.send(url, 'blob');
    },

    /**
     * v5.6 Phase 3：旧采集模块统一经这里透明切到主进程 Node 内核（api-kernel）。
     * 仅返回旧调用方期望的 raw 文本；未注册 URL / 内核解析失败回退旧 XHR 路径。
     * 错误映射回旧 request.js 标记：__networkKind / __permanent / __authLost /
     * __rateLimited / __timeout / __budgetExceeded / __exportCancelled。
     */
    async _getViaNode(url, params, nodeApi) {
        const stateOf = () => {
            try {
                return typeof window !== 'undefined' ? window.__engineExportState : null;
            } catch (_) {
                return null;
            }
        };
        const makeAbortError = (reason) => {
            if (typeof window !== 'undefined' && window.QZoneRequest && typeof window.QZoneRequest.abortError === 'function') {
                return window.QZoneRequest.abortError(reason);
            }
            const err = new Error(reason || '请求已取消');
            err.name = 'AbortError';
            err.__exportCancelled = true;
            err.__networkKind = 'aborted';
            return err;
        };
        const isCancelled = () => {
            const st = stateOf();
            return !!(st && st.cancelled);
        };
        if (isCancelled()) throw makeAbortError('请求已取消');

        const cfg = (typeof QZone_Config !== 'undefined' && QZone_Config && QZone_Config.Common)
            ? QZone_Config.Common
            : {};
        const retries = Number.isFinite(Number(cfg.listRetryCount))
            ? Math.max(0, Math.floor(Number(cfg.listRetryCount)))
            : 3;
        const retryBaseMs = (Number(cfg.listRetrySleep) > 0 ? Number(cfg.listRetrySleep) : 2) * 1000;
        const options = {
            timeoutMs: 30_000,
            totalBudgetMs: 120_000,
            retries,
            retryBaseMs,
            retryMaxMs: 15_000,
        };

        let cancelTimer = null;
        let cancelReject = null;
        const cancelPromise = new Promise((_, reject) => { cancelReject = reject; });
        cancelPromise.catch(() => {});
        cancelTimer = setInterval(() => {
            if (!isCancelled()) return;
            clearInterval(cancelTimer);
            cancelTimer = null;
            cancelReject(makeAbortError('请求已取消'));
        }, 50);

        let res;
        try {
            res = await Promise.race([
                Promise.resolve().then(() => nodeApi.callByUrl(url, params || {}, options)),
                cancelPromise,
            ]);
        } catch (err) {
            if (cancelTimer) clearInterval(cancelTimer);
            if (isCancelled() || (err && err.__exportCancelled)) throw makeAbortError('请求已取消');
            console.warn('[network] Node 内核调用异常，回退旧 XHR：%s', (err && err.message) || err);
            return { fallback: true };
        } finally {
            if (cancelTimer) clearInterval(cancelTimer);
        }
        if (isCancelled()) throw makeAbortError('请求已取消');

        if (res && res.ok) {
            try {
                if (API.Utils && API.Utils.noteServerSuccess) API.Utils.noteServerSuccess();
            } catch (_) { /* ignore */ }
            if (typeof res.raw === 'string') return { fallback: false, value: res.raw };
            if (res.data === undefined || res.data === null) return { fallback: false, value: '' };
            return { fallback: false, value: JSON.stringify(res.data) };
        }

        const info = (res && res.error) || { kind: 'transient', message: '接口请求失败' };
        // UNKNOWN_ENDPOINT / parse：交还旧 XHR + 旧 toJson（JSON5/jsonrepair）兜底
        if (info.code === 'UNKNOWN_ENDPOINT' || info.kind === 'parse') {
            return { fallback: true };
        }
        if (info.kind === 'aborted') throw makeAbortError(info.message);

        const msg = info.message || '接口请求失败';
        const status = Number(info.httpStatus) > 0 ? Number(info.httpStatus) : 0;
        const details = info.details && typeof info.details === 'object' ? info.details : {};
        const err = new Error(msg);
        err.fullMessage = msg;
        if (info.code !== undefined) err.code = info.code;
        if (info.subcode !== undefined) err.subcode = info.subcode;
        if (status) err.status = status;
        err.__networkKind = 'transient';

        if (info.kind === 'auth') {
            err.__networkKind = 'auth';
            err.__authLost = true;
        } else if (info.kind === 'forbidden') {
            // 业务 -4009 属于永久无权限；HTTP 403（非 WAF）保持旧语义按登录态/权限处理
            if (status === 403) {
                err.__networkKind = 'auth';
                err.__authLost = true;
            } else {
                err.__networkKind = 'permanent';
                err.__permanent = true;
            }
        } else if (info.kind === 'deleted') {
            err.__networkKind = 'permanent';
            err.__permanent = true;
        } else if (info.kind === 'rate_limited') {
            err.__networkKind = 'rate_limited';
            err.__rateLimited = true;
        } else if (status === 501) {
            err.__networkKind = 'permanent';
            err.__permanent = true;
        } else if (details.budgetExceeded) {
            err.__networkKind = 'budget';
            err.__budgetExceeded = true;
        } else if (details.timeout) {
            err.__networkKind = 'transient';
            err.__timeout = true;
        } else if (!status || status >= 500) {
            let tripped = false;
            try {
                tripped = !!(API.Utils && API.Utils.noteServerFailure && API.Utils.noteServerFailure(status || 0));
            } catch (_) { /* ignore */ }
            if (tripped) {
                const circuitMsg = (API.Utils && API.Utils.serverFailureMessage)
                    ? API.Utils.serverFailureMessage(status || '网络错误')
                    : msg;
                const circuit = new Error(circuitMsg);
                circuit.fullMessage = circuitMsg;
                circuit.__networkKind = 'permanent';
                circuit.__permanent = true;
                throw circuit;
            }
        }
        throw err;
    },

    /**
     * GET 请求
     * @param {string} url 请求URL
     */
    get(url, params, internalOpts) {
        // v5.6 Phase 3：桌面端优先走主进程 Node 内核（Cookie 由主进程 session 读取）
        if (!(internalOpts && internalOpts.forceLegacy)) {
            const nodeApi = typeof window !== 'undefined' && window.QZonePlatform && window.QZonePlatform.api;
            if (nodeApi && typeof nodeApi.callByUrl === 'function') {
                return API_NETWORK_METHODS._getViaNode(url, params, nodeApi).then((outcome) => {
                    if (outcome && outcome.fallback) {
                        console.warn('[network] Node 内核未处理该响应，回退旧 XHR：%s', url);
                        return API_NETWORK_METHODS.get(url, params, { forceLegacy: true });
                    }
                    return outcome.value;
                });
            }
        }
        // 引擎日志 → UI 日志（重试/放弃是长耗时阶段唯一的"还活着"证据：
        // 2026-10-11 实机，说说列表首屏重试 8 分钟期间界面无任何输出，被当成死机）
        const notifyLog = (level, message) => {
            try {
                if (typeof window !== 'undefined' && window.QZonePlatform && window.QZonePlatform.notify) {
                    window.QZonePlatform.notify.log({ level, message });
                }
            } catch (_) { /* 日志推送失败不影响请求流程 */ }
        };
        // v5.5 M1：统一请求层（超时/总预算/可中断退避/错误分类）——
        // 此处保留旧实现作为缺脚本兜底；正常注入顺序下 request.js 先于本文件加载。
        if (typeof window !== 'undefined' && window.QZoneRequest && window.QZoneRequest.request) {
            return window.QZoneRequest.request({
                url,
                data: params,
                method: 'GET',
                timeoutMs: 30_000,
                totalBudgetMs: 120_000,
                retries: QZone_Config.Common.listRetryCount,
                retryBaseMs: (QZone_Config.Common.listRetrySleep || 2) * 1000,
                onRetry: (info) => {
                    const msgText = (info.error && info.error.message) || '未知错误';
                    console.warn('请求接口异常，正在重试，接口：%s，参数：%o，剩余重试次数：%i，错误：%s', url, params, info.remaining, msgText);
                    notifyLog('warn', `接口请求失败，${Math.round(info.delay / 1000)}s 后重试（剩余 ${info.remaining} 次）：${msgText.slice(0, 160)}`);
                    $('#errorTips').show();
                    $('#errorTips').html("<span style='color:red'>请求发生错误，错误信息：{0}，将会在{1}重试，剩余次数：{2}</span>".format((info.error && info.error.fullMessage) || msgText, API.Utils.formatDate((Date.now() + info.delay) / 1000, 'MM-dd hh:mm:ss'), info.remaining));
                },
            }).catch((e) => {
                if (e && e.__exportCancelled) throw e;
                const msgText = (e && e.message) || '未知错误';
                console.warn('重试次数已用完，准备回调，接口：%s，参数：%o，错误：%s', url, params, msgText);
                notifyLog('error', `接口请求重试次数已用完，已放弃：${msgText.slice(0, 160)}`);
                $('#errorTips').show();
                $('#errorTips').html("<span style='color:red'>请求发生错误，错误信息：{0}，重试次数用完，已取消</span>".format((e && e.fullMessage) || msgText, API.Utils.formatDate(Date.now() / 1000, 'MM-dd hh:mm:ss'), 0));
                throw e;
            });
        }
        // 重试
        const retryRequest = (ajax, reject, error) => {
            // 纯文本版（给 console 用，去 HTML 标签）
            const msgText = (ajax.customMessage || '未知错误').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
            if (ajax.retries > 0) {
                console.warn('请求接口异常，正在重试，接口：%s，参数：%o，剩余重试次数：%i，错误：%s', url, params, ajax.retries, msgText);
                notifyLog('warn', `接口请求失败，${Math.round(ajax.retryInterval / 1000)}s 后重试（剩余 ${ajax.retries} 次）：${msgText.slice(0, 160)}`);
                $('#errorTips').show();
                $('#errorTips').html("<span style='color:red'>请求发生错误，错误信息：{0}，将会在{1}重试，剩余次数：{2}</span>".format(ajax.customMessage || '未知错误', API.Utils.formatDate((Date.now() + ajax.retryInterval) / 1000, 'MM-dd hh:mm:ss'), ajax.retries));
                ajax.retries--;
                // v5.5 M0：退避可取消——等待期间用户取消备份则立即结算，不再发下一发
                setTimeout(function() {
                    const st = window.__engineExportState;
                    if (st && st.cancelled && reject) {
                        const cancelErr = error || new Error('请求在重试退避期间被取消');
                        cancelErr.__exportCancelled = true;
                        reject(cancelErr);
                        return;
                    }
                    $.ajax(ajax);
                }, ajax.retryInterval);
                return;
            }
            console.warn('重试次数已用完，准备回调，接口：%s，参数：%o，错误：%s', url, params, msgText);
            notifyLog('error', `接口请求重试次数已用完，已放弃：${msgText.slice(0, 160)}`);
            $('#errorTips').show();
            $('#errorTips').html("<span style='color:red'>请求发生错误，错误信息：{0}，重试次数用完，已取消</span>".format(ajax.customMessage || '未知错误', API.Utils.formatDate((Date.now() + ajax.retryInterval) / 1000, 'MM-dd hh:mm:ss'), ajax.retries));
            // v5.5 M0：success 路径此前不传 reject——业务错误（如 -10000）重试耗尽后
            // reject(error) 对 undefined 调用抛 TypeError，Promise 永不结算 → 调用方永久挂死
            if (reject) reject(error);
        }
        return new Promise(function(resolve, reject) {
            // v5.5 M0：settle 守卫——无论哪条路径只允许结算一次（防重试链与超时分支重复结算）
            let settled = false;
            const settleResolve = function(v) {
                if (settled) return;
                settled = true;
                resolve(v);
            };
            const settleReject = function(e) {
                if (settled) return;
                settled = true;
                reject(e);
            };
            $.ajax({
                url: url,
                type: 'GET',
                data: params,
                // 强制按文本处理：qzone JSONP 接口返回 text/javascript，jQuery 会误判为 script 并 globalEval 执行
                // （如 shine0_Callback({...})），依赖页面定义的回调——桌面引擎窗口页面未定义该回调会 ReferenceError 导致请求失败。
                // 统一按文本返回后由 toJson 字符串截取解析，行为与扩展端一致。
                dataType: 'text',
                xhrFields: {
                    withCredentials: true
                },
                // 请求超时：qzone 接口偶发无响应时 jQuery 默认无限等待（timeout=0），
                // 相册等翻页采集会永久卡住；30s 无响应走 error 分支重试，避免卡死
                timeout: 30000,
                retries: QZone_Config.Common.listRetryCount, // 重试次数
                retryInterval: QZone_Config.Common.listRetrySleep * 1000, // 每次重试间隔秒数
                success: function(result) {
                    // v4.7：HTTP 层成功，清空连续异常计数
                    API.Utils.noteServerSuccess();
                    try {
                        const resJson = API.Utils.toJson(result);
                        // 0 正常场景
                        // -4009 权限问题，无需重试；内容已删除等永久错误同样不重试（重试只会浪费请求、增加限流风险）
                        const code = resJson && resJson.code;
                        const msgText = (resJson && resJson.message) || '';
                        const isPermanent = code === -4009 || /原文已经被删除|已被删除|无法查看|无权限/.test(msgText);
                        if (code && code != 0 && !isPermanent) {
                            console.warn('接口请求成功，接口处理返回错误，将尝试重试，接口：%s，参数：%o，返回值：%o', this.url, params, resJson);
                            // v5.5 M0：删除 -10000「使用人数过多」的 waitTime（3600s）专用长等待——
                            // 每次重试静默等 1 小时且不可取消（waitCount=2 即 2 小时），
                            // 是 2026-10-22 备份 30 分钟无日志卡死的直接来源；
                            // 统一走 listRetrySleep 常规退避（可取消），用户可在 UI 暂停/取消。
                            this.customMessage = msgText;
                            retryRequest(this, settleReject, new Error(msgText || ('接口返回 code ' + code)));
                            return;
                        }
                    } catch (error) {
                        $('#errorTips').hide();
                        // 转换JSON错误时，当作成功返回
                        settleResolve(result);
                        return;
                    }
                    $('#errorTips').hide();
                    settleResolve(result);
                },
                error: function(xhr, status, error) {
                    // 使用统一的错误构造器，自动识别 WAF 403 / 超时 / CORS / Motrix 端口 等
                    this.customMessage = API.Utils.buildNetworkErrorMessage(xhr, status, error, this.url);
                    // v4.7 P2：5xx / 无响应计入连续异常；达阈值直接熔断，后续请求短路
                    const is5xx = xhr.status >= 500;
                    const isNetFail = !xhr.status;
                    if (is5xx || isNetFail) {
                        if (API.Utils.noteServerFailure(xhr.status || 0)) {
                            $('#errorTips').hide();
                            settleReject(new Error(API.Utils.serverFailureMessage(xhr.status || '网络错误')));
                            return;
                        }
                    }
                    // HTTP 501：服务端异常（接口不支持/该请求不可用），重试无法恢复，快速失败避免请求风暴
                    if (xhr.status === 501) {
                        $('#errorTips').hide();
                        settleReject(new Error(this.customMessage));
                        return;
                    }
                    // 401/403：登录态失效 / 权限 / WAF 风控拦截，重试无法恢复（WAF 重试反而加重风控），与 POST 保持一致快速失败
                    if (xhr.status === 401 || xhr.status === 403) {
                        $('#errorTips').hide();
                        settleReject(new Error(this.customMessage));
                        return;
                    }
                    retryRequest(this, settleReject, error);
                }
            });
        });
    },

    /**
     * POST 请求
     * @param {string} url 请求URL
     * @param {object} data 请求数据
     * @param {object} [options] 可选配置：{ retries, retryInterval, contentType, timeout }
     */
    post(url, data, options) {
        options = options || {};
        // v5.5 M1：统一请求层（POST 不做业务 code 重试，保持旧 post 语义）
        if (typeof window !== 'undefined' && window.QZoneRequest && window.QZoneRequest.request) {
            const timeoutMs = (options.timeout || 15) * 1000;
            const retries = options.retries != null ? options.retries : 2;
            return window.QZoneRequest.request({
                url,
                data,
                method: 'POST',
                timeoutMs,
                totalBudgetMs: timeoutMs * (retries + 1) + 60_000,
                retries,
                retryBaseMs: (options.retryInterval || 2) * 1000,
                contentType: options.contentType || "application/json;charset=utf-8",
                classifyBusiness: false,
                onRetry: (info) => {
                    const msgText = (info.error && info.error.message) || '未知错误';
                    console.warn('POST 接口异常，正在重试，接口：%s，剩余次数：%i，错误：%s', url, info.remaining, msgText);
                },
            });
        }
        const retries = options.retries != null ? options.retries : 2;
        const retryInterval = (options.retryInterval || 2) * 1000;
        let attempt = 0;

        const doRequest = () => new Promise(function(resolve, reject) {
            $.ajax({
                url: url,
                type: 'POST',
                data: data,
                // 同上：POST 接口同样按文本返回，避免 jQuery 误判 script 执行 JSONP 回调
                dataType: 'text',
                contentType: options.contentType || "application/json;charset=utf-8",
                timeout: (options.timeout || 15) * 1000,
                success: function(result) {
                    resolve(result);
                },
                error: function(xhr, status, err) {
                    const msg = API.Utils.buildNetworkErrorMessage(xhr, status, err, url);
                    const msgText = msg.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
                    // 401/403 不重试（重试也不会过，反而消耗次数），其它类型继续
                    const isAuthFail = !!(xhr && (xhr.status === 401 || xhr.status === 403));
                    if (attempt < retries && !isAuthFail) {
                        attempt++;
                        console.warn('POST 接口异常，正在重试，接口：%s，剩余次数：%i，错误：%s',
                            url, retries - attempt + 1, msgText);
                        setTimeout(doRequest, retryInterval);
                    } else {
                        const wrapped = new Error(msgText); // Error 消息为纯文本
                        wrapped.fullMessage = msg; // 保留带 HTML 版本给 UI 用
                        wrapped.xhr = xhr; wrapped.status = status; wrapped.raw = err;
                        reject(wrapped);
                    }
                }
            });
        });
        return doRequest();
    },

    /**
     * 获得一个Cookie值
     * @param {string} name 
     */
    getCookie(name) {
        // 桌面端：引擎窗口运行于 qzone 同源页面，直接读 document.cookie；
        // httpOnly cookie 经 QZonePlatform.cookies.get 读取
        var value = "; " + document.cookie;
        var parts = value.split("; " + name + "=");
        if (parts.length == 2) {
            return parts.pop().split(";").shift();
        }
    },

    /**
     * 从 HTML 页面找到 token 保存起来
     */
    getQZoneToken() {
        $("script").each(function() {
            var t = $(this).text();
            t = t.replace(/\ /g, "");
            if (t.indexOf('window.g_qzonetoken') !== -1) {
                var qzonetokenM = /return"(\w*?)";/g;
                var qzonetoken = qzonetokenM.exec(t);
                if (qzonetoken != null && qzonetoken != '') {
                    QZone.Common.Config.token = qzonetoken[1];
                    return false;
                }
            }
        });
        return QZone.Common.Config.token;
    },

    /**
     * 获取QQ号
     */
    initUin() {

        let rs = /\/user\.qzone\.qq\.com\/([\d]+)/.exec(window.location.href);
        if (rs) {
            // 获取登录QQ
            const res = /\d.+/g.exec(API.Utils.getCookie('uin'));
            if (res && res.length > 0) {

                // 当前登录用户信息
                const $ownerInfoDom = document.querySelector('#QZ_Toolbar_Container > div > div.user-info > a.user-home > span');
                QZone.Common.Owner.uin = /\d.+/g.exec(API.Utils.getCookie('uin'))[0] - 0;
                QZone.Common.Owner.name = $ownerInfoDom && $ownerInfoDom.innerText.trim() || '我';
                QZone.Common.Owner.nickname = QZone.Common.Owner.name;

                // v5.5 M1 补：任务运行中不得把 Target 重置成登录者。
                // 2026-11-16 实机：他人备份途中 UI 刷新相册列表调用 initUin，
                // Target 被改回本人，Photos 之后的模块都写成了本人数据。
                const state = window.__engineExportState;
                const keepTarget = !!(
                    state &&
                    state.running &&
                    QZone.Common.Target &&
                    QZone.Common.Target.uin
                );
                if (!keepTarget) {
                    // 备份目标用户信息
                    const $targetInfoDom = document.querySelector('#headContainer > div.head-detail > div.head-detail-name > span.user-name.textoverflow');

                    QZone.Common.Target = {
                        uin: rs[1] - 0,
                        title: document.title,
                        description: $('meta[name="description"]').attr("content") || document.title,
                        name: $targetInfoDom && $targetInfoDom.innerText.trim() || 'TA',
                        nickname: $targetInfoDom && $targetInfoDom.innerText.trim() || 'TA'
                    }
                }
            }
        }
        return QZone.Common;
    },

    /**
     * 生成 g_tk
     * @param {string} url
     */
    initGtk(url) {
        var skey;
        url = url || window.location.href;
        if (url.indexOf("qzone.qq.com") > 0) {
            skey = API.Utils.getCookie("p_skey");
        } else {
            if (url.indexOf("qq.com") > 0) {
                skey = API.Utils.getCookie("skey") || API.Utils.getCookie("rv2");
            }
        }
        if (!skey) {
            return undefined;
        }
        var hash = 5381;
        for (var i = 0, len = skey.length; i < len; ++i) {
            hash += (hash << 5) + skey.charAt(i).charCodeAt();
        }
        return QZone.Common.Config.gtk = hash & 2147483647;
    },

    /**
     * @param {integer} ms 毫秒
     */
    sleep(ms) {
        return new Promise(resolve => setTimeout(resolve, ms))
    },

    /**
     * Promise超时
     */
    timeoutPromise(promise, ms) {
        const timeout = API.Utils.sleep(ms).then(function() {
            throw new Error('Operation timed out after ' + ms + ' ms');
        });
        return Promise.race([promise, timeout]);
    },

    /**
     * 转换JSON对象
     *  @param {string} json 
     *  @param {string} jsonpKey 
     */
    toJson(json, jsonpKey) {
        // 前后去空格
        json = json.trim();

        if (jsonpKey && json.match(jsonpKey)) {
            //JSONP转换

            // JSONP的函数部分仍使用正则替换
            json = json.replace(jsonpKey, "");

            // 不基于正则替换，如果JSON本身有这些字符，会被替换掉
            // 懒得折腾了，还是直接截取简单
            if (json.endsWith(';')) {
                // 截取掉最后一个;
                json = json.substring(0, json.length - 1);
                // 前后去空格
                json = json.trim();
            }
            if (json.endsWith(')')) {
                // 截取掉最后一个)
                json = json.substring(0, json.length - 1);
                // 前后去空格
                json = json.trim();
            }

        } else {
            // 兼容旧式 JSONP：任意回调名（如 _preloadCallback / shine0_Callback），
            // 原实现只识别大小写完全一致的 'Callback('；限制前缀长度避免误截正文。
            const callbackMatch = /^[^({]{0,50}?callback\s*\(/i.exec(json) || /Callback\(/.exec(json);
            if (callbackMatch) {
                // 截取掉回调函数前缀
                json = json.substring(callbackMatch.index + callbackMatch[0].length);
                if (json.endsWith(';')) {
                    // 截取掉最后一个;
                    json = json.substring(0, json.length - 1);
                    // 前后去空格
                    json = json.trim();
                }
                if (json.endsWith(')')) {
                    // 截取掉最后一个)
                    json = json.substring(0, json.length - 1);
                    // 前后去空格
                    json = json.trim();
                }
            }
        }

        // v5.6.2：四级兜底替代 eval（避免代码注入风险，同时兼容 QQ 接口脏 JSON）
        // 1) 标准 JSON.parse
        // 2) 修复非法转义后重试（如字符串里的裸反斜杠 \x）
        // 3) JSON5.parse（单引号 / 尾逗号 / 注释 / 未加引号的键）
        // 4) jsonrepair 修复未闭合字符串 / 裸换行等脏 JSON 后再 JSON.parse
        const repairEscapes = (text) => {
            let out = '';
            for (let i = 0; i < text.length; i++) {
                const ch = text[i];
                if (ch !== '\\') {
                    out += ch;
                    continue;
                }
                if (i + 1 < text.length && '"\\/bfnrtu'.indexOf(text[i + 1]) > -1) {
                    // 合法转义（含 \\ 成对反斜杠）原样保留
                    out += ch + text[i + 1];
                    i++;
                } else {
                    // 裸反斜杠补成字面量反斜杠
                    out += '\\\\';
                }
            }
            return out;
        };
        let retryError = null;
        try {
            return JSON.parse(json);
        } catch (error) {
            try {
                return JSON.parse(repairEscapes(json));
            } catch (retryErr) {
                retryError = retryErr;
            }
        }
        if (typeof JSON5 !== 'undefined' && JSON5 && typeof JSON5.parse === 'function') {
            try {
                return JSON5.parse(json);
            } catch (json5Err) {
                // 继续尝试最后一级修复
            }
        }
        if (typeof JSONRepair !== 'undefined' && JSONRepair && typeof JSONRepair.jsonrepair === 'function') {
            try {
                return JSON.parse(JSONRepair.jsonrepair(json));
            } catch (repairError) {
                if (retryError) retryError.cause = repairError;
                throw retryError || repairError;
            }
        }
        throw retryError || new Error('JSON 解析失败');
    },

    /**
     * 随机秒数
     */
    randomSeconds(min, max) {
        min = min - 0;
        max = max - 0;
        var range = max - min;
        var random = Math.random();
        var num = min + Math.round(random * range); //四舍五入
        return num;
    }
};
