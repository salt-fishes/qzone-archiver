import { describe, it, expect } from 'vitest';
import { resolveDownloadCounts } from '../../src/renderer/src/utils/download-status';

const group = (over = {}) => ({
  taskId: 't1',
  pending: 0,
  running: 0,
  failed: 0,
  ...over,
});

describe('完成页下载状态（实时分组优先）', () => {
  it('完成瞬间快照仍有 150 项，但实时分组已排空 → 不再提示下载中', () => {
    const counts = resolveDownloadCounts(
      't1',
      { pending: 150, running: 0, failed: 0 },
      [group({ pending: 0, running: 0 })]
    );
    expect(counts).toEqual({ pending: 0, failed: 0 });
  });

  it('实时分组仍有排队/下载中 → 取实时数量', () => {
    expect(
      resolveDownloadCounts('t1', { pending: 3, running: 1, failed: 0 }, [
        group({ pending: 7, running: 2 }),
      ])
    ).toEqual({ pending: 9, failed: 0 });
  });

  it('实时失败数优先于完成快照', () => {
    expect(
      resolveDownloadCounts('t1', { pending: 0, running: 0, failed: 0 }, [
        group({ failed: 4 }),
      ])
    ).toEqual({ pending: 0, failed: 4 });
  });

  it('有 taskId 但分组不存在（已清理）→ 视为结束，不回退旧快照', () => {
    expect(
      resolveDownloadCounts('t-missing', { pending: 150, running: 0, failed: 5 }, [])
    ).toEqual({ pending: 0, failed: 0 });
  });

  it('旧结果无 taskId → 回退完成快照', () => {
    expect(
      resolveDownloadCounts(null, { pending: 2, running: 1, failed: 3 }, [group()])
    ).toEqual({ pending: 3, failed: 3 });
  });
});
