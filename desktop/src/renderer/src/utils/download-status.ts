/**
 * 完成页尾部媒体状态（v6）
 *
 * 背景：`backup:completed` 里的 downloads 是「采集完成瞬间」的快照，尾部媒体
 * 稍后才落盘。完成页如果一直读这个快照，就会出现「下载列表已全部完成，
 * 页面仍提示媒体下载中（剩余 N 项）」的假提示（2026-12-09 实机）。
 *
 * 规则：任务有 taskId 时以实时任务分组为准；分组尚未加载/已被清理时视为已结束
 * （完成页只在本次会话展示，不会在冷启动后凭空出现）。无 taskId 的旧结果才回退快照。
 */
export type DownloadCounts = { pending: number; failed: number };

type Fallback = { pending?: number; running?: number; failed?: number } | null | undefined;

type GroupLike = {
  taskId: string | null;
  pending: number;
  running: number;
  failed: number;
};

export function resolveDownloadCounts(
  taskId: string | null | undefined,
  fallback: Fallback,
  groups: GroupLike[]
): DownloadCounts {
  if (taskId) {
    const g = groups.find((x) => x.taskId === taskId);
    return g
      ? { pending: g.pending + g.running, failed: g.failed }
      : { pending: 0, failed: 0 };
  }
  return {
    pending: fallback ? (fallback.pending || 0) + (fallback.running || 0) : 0,
    failed: fallback?.failed || 0,
  };
}
