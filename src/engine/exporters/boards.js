/**
 * 留言导出（P4，迁移自 modules/boards.js）
 */
window.QZoneExporters = window.QZoneExporters || {};

QZoneExporters.Boards = {
  /**
   * 导出留言到 SPA（迁移自 modules/boards.js exportToSpa）
   *
   * 数据策略：
   *   1. 轻量索引 boardsIndex（uin/昵称/时间/私密/回复数/摘要）—— SPA 启动时立即加载
   *   2. 按年分片全量数据 boards_<year> —— 用户滚动到某年时按需 <script> 加载
   *   3. 主人寄语 authorInfo 单独写入 boards-author.js，SPA 端在留言页顶部展示
   *
   * 注意：boardInfo 是 { items: [...], authorInfo, total } 对象（与 visitorInfo 一致）。
   *   pubtime 是 unix 秒，需格式化为字符串供 SPA 端展示。
   *   htmlContent 中已将图片下载到 Boards/images/ 并改写为相对路径，SPA 端直接渲染即可。
   */
  exportToSpa: async(boardInfo) => {
    // 进度更新器
    const indicator = new StatusIndicator('Boards_Export_Other');
    await indicator.setIndex('SPA');

    try {
        const A = window.QZoneArchiveV2;
        const info = Array.isArray(boardInfo) ? { items: boardInfo } : boardInfo || {};
        const list = A.normalizeBoards(info.items || [], { module: 'Boards' });
        const yearMaps = new Map();
        for (const item of list) {
            const year = A.yearKey(item.createdAt);
            if (!yearMaps.has(year)) yearMaps.set(year, []);
            yearMaps.get(year).push(item);
        }
        indicator.setTotal(yearMaps.size + 2);
        let step = 0;

        await indicator.setIndex(++step);
        await A.writeDocWithApi(API, A.boardsAuthorDocKey(), A.normalizeBoardAuthor(info.authorInfo || {}, { module: 'Boards' }));

        await indicator.setIndex(++step);
        await A.writeDocWithApi(API, A.indexDocKey('Boards'), A.boardsIndexFrom(list));
        console.info('生成 v2 留言索引完成', { total: list.length });

        for (const [year, yearItems] of yearMaps) {
            await indicator.setIndex(++step);
            await A.writeDocWithApi(API, A.yearDocKey('Boards', year), yearItems);
            console.info('生成 v2 留言年份文档完成', { year, count: yearItems.length });
        }

        console.info('导出留言到 v2 完成', { total: list.length, years: yearMaps.size });
    } catch (error) {
        console.error('导出留言到 v2 异常', error, boardInfo);
    }

    // 完成
    indicator.complete();
    return boardInfo;
  },

  /**
   * 导出留言到JSON文件（迁移自 modules/boards.js exportToJson）
   * @param {Array} boardInfo 留言信息
   */
  exportToJson: async(boardInfo) => {
    // 进度更新器
    const indicator = new StatusIndicator('Boards_Export_Other');
    await indicator.setIndex('JSON');

    // 根据年份分组
    const yearDataMap = API.Utils.groupedByTime(boardInfo.items, "pubtime", 'year');
    for (const [year, yearItems] of yearDataMap) {
        // 每年信息
        const yearInfo = {
            items: yearItems,
            authorInfo: boardInfo.authorInfo,
            total: yearItems.length
        }
        const yearFilePath = API.Common.getModuleRoot('Boards') + "/" + year + ".json";
        await API.Utils.writeText(JSON.stringify(yearInfo), yearFilePath).then(fileEntry => {
            console.info('备份留言列表完成，当前年份=', year, yearInfo, fileEntry);
        }).catch(error => {
            console.error('备份留言列表失败，当前年份=', year, yearInfo, error);
        });
    }

    await API.Utils.writeText(JSON.stringify(boardInfo), API.Common.getModuleRoot('Boards') + '/boards.json').then(fileEntry => {
        console.info('备份留言列表完成', boardInfo, fileEntry);
    }).catch(error => {
        console.error('备份留言列表失败', boardInfo, error);
    });

    // 完成
    indicator.complete();
    return boardInfo;
  },

  /**
   * 导出留言（P2-4：迁自 modules/boards.js exportAllToFiles）
   * @param {Array} boardInfo 留言信息
   */
  exportAllToFiles: async(boardInfo) => {
    if (QZone_Config.Boards && QZone_Config.Boards.exportType === 'JSON') {
      await API.Boards.exportToJson(boardInfo);
    } else {
      await API.Boards.exportToSpa(boardInfo);
    }
  },

};
