/**
 * Utility Process 入口：Node 侧 QZone API 内核宿主
 *
 * 仅通过 process.parentPort 与主进程通信；不暴露任何网络监听端口。
 * 永远只调用内核注册表中的只读 GET 端点。
 */

import { handleApiCall } from './api-worker-handler.mjs';

const port = process.parentPort;
if (!port) {
  process.stderr.write('[api-worker] parentPort 不可用，退出\n');
  process.exit(1);
}

port.on('message', async (event) => {
  const message = event && typeof event === 'object' && 'data' in event ? event.data : event;
  let response;
  try {
    response = await handleApiCall(message);
  } catch (error) {
    response = {
      id: message && message.id !== undefined ? message.id : null,
      ok: false,
      error: {
        kind: 'transient',
        message: error instanceof Error ? error.message : String(error),
        retryable: false,
      },
    };
  }
  port.postMessage(response);
});
