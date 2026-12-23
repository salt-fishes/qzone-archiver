/**
 * Utility Process 入口：档案旧数据迁移宿主
 *
 * 仅通过 process.parentPort 与主进程通信；迁移核心为纯 Node 模块。
 */
import { handleArchiveMigratorMessage } from './archive-migrator-handler.mjs';

const port = process.parentPort;
if (!port) {
  process.stderr.write('[archive-migrator-worker] parentPort 不可用，退出\n');
  process.exit(1);
}

port.on('message', (event) => {
  const message = event && typeof event === 'object' && 'data' in event ? event.data : event;
  port.postMessage(handleArchiveMigratorMessage(message));
});
