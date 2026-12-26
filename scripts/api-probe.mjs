#!/usr/bin/env node
/**
 * QQ 空间只读接口体检工具（Node 侧 api-kernel）
 *
 * 用法：
 *   node scripts/api-probe.mjs --cookie "p_skey=...; uin=o123456" [--target 123456]
 *   QZONE_COOKIE="..." node scripts/api-probe.mjs --endpoint messagesList,friendsList
 *   node scripts/api-probe.mjs --cookie-file cookie.txt --json
 *   node scripts/api-probe.mjs --cookie "..." --endpoint userInfo --params-json '{"uin":"123"}'
 *   node scripts/api-probe.mjs --list
 *
 * 安全约束：
 *  - 只发 GET 只读请求；默认不重试（--retries 0），请求间隔 300ms；
 *  - 不在输出中打印 Cookie、qzonetoken、请求 query；
 *  - 摘要只包含结构/计数/元信息，不输出响应原文。
 */

import { readFileSync } from 'node:fs';
import {
  QzoneClient,
  buildCoreProbeRequests,
  createAuthContext,
  formatProbeLine,
  isEndpointId,
  listEndpoints,
  runProbe,
} from '../src/api-kernel/index.ts';

const HELP = `QQ 空间 API 只读体检

选项：
  --cookie <string>         Cookie 请求头（也可用环境变量 QZONE_COOKIE）
  --cookie-file <path>      从文件读取 Cookie（纯文本或 {"cookie":"..."} JSON）
  --target <uin>            备份目标 QQ（默认等于登录账号）
  --owner <uin>             显式覆盖登录 QQ（默认从 Cookie uin 解析）
  --qzonetoken <token>      可选；当前页面通常不需要
  --route <idc>             相册路由 idcNum（默认 102）
  --endpoint <id[,id]>     只探测指定端点/探测项（可重复）
  --params-json <json>      配合单个 --endpoint 使用，自定义查询参数
  --friend <uin>            追加一次其他用户 userInfo 权限探测
  --no-heavy               跳过约 90KB 的 feeds3HtmlMore
  --no-interactions        跳过根据首条说说追加的点赞数/点赞列表探测
  --delay <ms>              请求间隔（默认 300）
  --timeout <ms>            单次超时（默认 30000）
  --retries <n>             失败重试次数（默认 0，只读体检不重试）
  --user-agent <string>     覆盖 User-Agent
  --json                    输出 JSON
  --strict                  存在失败探测时以退出码 1 结束
  --list                    列出端点注册表
  -h, --help                显示帮助
`;

function parseArgs(argv) {
  const opts = {
    cookie: undefined,
    cookieFile: undefined,
    target: undefined,
    owner: undefined,
    qzonetoken: undefined,
    route: undefined,
    endpoints: [],
    paramsJson: undefined,
    friend: undefined,
    heavy: true,
    interactions: true,
    delayMs: 300,
    timeoutMs: 30_000,
    retries: 0,
    userAgent: undefined,
    json: false,
    strict: false,
    list: false,
    help: false,
  };
  const needValue = (args, index, flag) => {
    if (index + 1 >= args.length) throw new Error(`${flag} 需要参数值`);
    return args[index + 1];
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    switch (arg) {
      case '--cookie':
        opts.cookie = needValue(argv, i, arg);
        i += 1;
        break;
      case '--cookie-file':
        opts.cookieFile = needValue(argv, i, arg);
        i += 1;
        break;
      case '--target':
        opts.target = needValue(argv, i, arg);
        i += 1;
        break;
      case '--owner':
        opts.owner = needValue(argv, i, arg);
        i += 1;
        break;
      case '--qzonetoken':
        opts.qzonetoken = needValue(argv, i, arg);
        i += 1;
        break;
      case '--route':
        opts.route = Number(needValue(argv, i, arg));
        i += 1;
        break;
      case '--endpoint':
      case '-e':
        opts.endpoints.push(
          ...needValue(argv, i, arg)
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
        );
        i += 1;
        break;
      case '--params-json':
        opts.paramsJson = needValue(argv, i, arg);
        i += 1;
        break;
      case '--friend':
        opts.friend = needValue(argv, i, arg);
        i += 1;
        break;
      case '--no-heavy':
        opts.heavy = false;
        break;
      case '--no-interactions':
        opts.interactions = false;
        break;
      case '--delay':
        opts.delayMs = Number(needValue(argv, i, arg));
        i += 1;
        break;
      case '--timeout':
        opts.timeoutMs = Number(needValue(argv, i, arg));
        i += 1;
        break;
      case '--retries':
        opts.retries = Number(needValue(argv, i, arg));
        i += 1;
        break;
      case '--user-agent':
        opts.userAgent = needValue(argv, i, arg);
        i += 1;
        break;
      case '--json':
        opts.json = true;
        break;
      case '--strict':
        opts.strict = true;
        break;
      case '--list':
        opts.list = true;
        break;
      case '-h':
      case '--help':
        opts.help = true;
        break;
      default:
        throw new Error(`未知参数：${arg}`);
    }
  }
  return opts;
}

function loadCookieFromFile(filePath) {
  let raw = readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '').trim();
  if (!raw) return '';
  if (raw.startsWith('{')) {
    try {
      const parsed = JSON.parse(raw);
      if (typeof parsed === 'string') return parsed;
      if (typeof parsed.cookie === 'string') return parsed.cookie;
      if (typeof parsed.cookieHeader === 'string') return parsed.cookieHeader;
      if (Array.isArray(parsed.cookies)) {
        return parsed.cookies
          .filter((c) => c && c.name && c.value !== undefined)
          .map((c) => `${c.name}=${c.value}`)
          .join('; ');
      }
    } catch {
      // 当普通 Cookie 文本处理
    }
  }
  return raw;
}

function listEndpointTable() {
  const rows = listEndpoints().map((ep) => ({
    id: ep.id,
    auth: ep.auth,
    kind: ep.responseKind,
    charset: ep.charset ?? '',
    deprecated: ep.deprecated ? 'yes' : '',
    url: ep.url,
    description: ep.description,
  }));
  const widths = {
    id: Math.max(4, ...rows.map((r) => r.id.length)),
    auth: 6,
    kind: 7,
  };
  for (const row of rows) {
    const flags = [row.charset, row.deprecated ? 'DEPRECATED' : ''].filter(Boolean).join(',');
    console.log(
      `${row.id.padEnd(widths.id)}  ${row.auth.padEnd(widths.auth)}  ${row.kind.padEnd(widths.kind)}  ${row.url}  ${flags ? `[${flags}] ` : ''}${row.description}`,
    );
  }
  console.log(`\n共 ${rows.length} 个端点`);
}

async function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    console.error('使用 --help 查看用法');
    process.exitCode = 1;
    return;
  }

  if (opts.help) {
    console.log(HELP);
    return;
  }
  if (opts.list) {
    listEndpointTable();
    return;
  }

  const cookieHeader =
    opts.cookie ??
    (opts.cookieFile ? loadCookieFromFile(opts.cookieFile) : undefined) ??
    process.env.QZONE_COOKIE ??
    '';
  if (!cookieHeader.trim()) {
    console.error('缺少 Cookie：请使用 --cookie、--cookie-file 或环境变量 QZONE_COOKIE');
    process.exitCode = 1;
    return;
  }

  let auth;
  try {
    auth = createAuthContext({
      cookieHeader,
      ownerUin: opts.owner,
      targetUin: opts.target,
      qzonetoken: opts.qzonetoken ?? process.env.QZONE_QZONETOKEN,
      route: opts.route,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`创建鉴权上下文失败：${message}`);
    process.exitCode = 1;
    return;
  }

  const client = new QzoneClient({
    auth,
    userAgent: opts.userAgent,
    transport: {
      timeoutMs: opts.timeoutMs,
      retries: opts.retries,
      retryBaseMs: 1000,
      retryMaxMs: 5000,
      onRetry: (event) => {
        if (!opts.json) {
          console.error(
            `  ↻ 重试 ${event.attempt}/${event.maxAttempts - 1}，${event.delayMs}ms 后：${event.error.kind} ${event.error.message}`,
          );
        }
      },
    },
  });

  const endpointFilter = opts.endpoints;
  if (opts.paramsJson !== undefined) {
    if (endpointFilter.length !== 1) {
      console.error('--params-json 需要且只能配合一个 --endpoint 使用');
      process.exitCode = 1;
      return;
    }
    const endpointId = endpointFilter[0];
    if (!isEndpointId(endpointId)) {
      console.error(`未知端点：${endpointId}（可使用 --list 查看端点）`);
      process.exitCode = 1;
      return;
    }
    let customParams;
    try {
      customParams = JSON.parse(opts.paramsJson);
      if (!customParams || typeof customParams !== 'object' || Array.isArray(customParams)) {
        throw new Error('必须是 JSON 对象');
      }
    } catch (error) {
      console.error(
        `--params-json 解析失败：${error instanceof Error ? error.message : String(error)}`,
      );
      process.exitCode = 1;
      return;
    }
    const results = await runProbe(
      client,
      [{ id: `${endpointId}_custom`, endpointId, params: customParams }],
      { delayMs: 0, includeMessageInteractions: false },
    );
    const response = results[0];
    if (opts.json) {
      console.log(JSON.stringify([response], null, 2));
    } else {
      console.log(formatProbeLine(response));
    }
    if (opts.strict && !response.ok) process.exitCode = 1;
    return;
  }

  const allCore = buildCoreProbeRequests(auth, {
    friendUin: opts.friend,
    includeHeavy: opts.heavy,
  });

  let requests;
  if (endpointFilter.length > 0) {
    const unknown = endpointFilter.filter(
      (name) =>
        !isEndpointId(name) &&
        !allCore.some((request) => request.id === name || request.endpointId === name),
    );
    if (unknown.length > 0) {
      console.error(`未知端点/探测项：${unknown.join(', ')}（可使用 --list 查看端点）`);
      process.exitCode = 1;
      return;
    }
    requests = allCore.filter(
      (request) =>
        endpointFilter.includes(request.id) || endpointFilter.includes(request.endpointId),
    );
    if (requests.length === 0) {
      console.error(
        `端点 ${endpointFilter.join(', ')} 没有内置探测参数；请追加 --params-json 自定义参数`,
      );
      process.exitCode = 1;
      return;
    }
  } else {
    requests = allCore;
  }

  if (!opts.json) {
    console.log(
      `只读体检：owner=${auth.ownerUin} target=${auth.targetUin} gtk=${auth.gtk ? '已计算' : '-'} qzonetoken=${auth.qzonetoken ? '有' : '无（可选）'}`,
    );
  }

  const results = await runProbe(client, requests, {
    delayMs: opts.delayMs,
    endpointFilter: endpointFilter.length > 0 ? endpointFilter : undefined,
    includeMessageInteractions: opts.interactions && endpointFilter.length === 0,
    onResult: (result) => {
      if (!opts.json) console.log(formatProbeLine(result));
    },
  });

  const okCount = results.filter((r) => r.ok).length;
  if (opts.json) {
    console.log(
      JSON.stringify(
        {
          owner: auth.ownerUin,
          target: auth.targetUin,
          hasQzonetoken: !!auth.qzonetoken,
          total: results.length,
          ok: okCount,
          failed: results.length - okCount,
          results,
        },
        null,
        2,
      ),
    );
  } else {
    console.log(`\n完成：${okCount}/${results.length} 成功，${results.length - okCount} 失败`);
  }

  if (opts.strict && okCount !== results.length) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`api:probe 执行失败：${message}`);
  process.exitCode = 1;
});
