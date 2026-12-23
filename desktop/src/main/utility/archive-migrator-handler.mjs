/**
 * 档案迁移 utilityProcess 消息处理器（纯函数、可单测）
 *
 * 请求：{ id, action: 'preview' | 'migrate', root }
 * 响应：{ id, ok: true, result } 或 { id, ok: false, error: { message } }
 */
import { migrateArchiveFields } from '../services/archive-migrator.mjs';

export function handleArchiveMigratorMessage(message = {}) {
  const id = message && message.id !== undefined ? message.id : null;
  try {
    const action = String((message && message.action) || '').trim();
    if (action !== 'preview' && action !== 'migrate') {
      return { id, ok: false, error: { message: `未知迁移动作：${action || '(空)'}` } };
    }
    const root = String((message && message.root) || '').trim();
    if (!root) {
      return { id, ok: false, error: { message: '缺少档案目录' } };
    }
    const result = migrateArchiveFields(root, { write: action === 'migrate' });
    return { id, ok: true, result };
  } catch (error) {
    return {
      id,
      ok: false,
      error: { message: error instanceof Error ? error.message : String(error) },
    };
  }
}
