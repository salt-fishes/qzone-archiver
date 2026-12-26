/**
 * 访客导出（P4，迁移自 modules/visitors.js）
 */
window.QZoneExporters = window.QZoneExporters || {};

QZoneExporters.Visitors = {
  /**
   * 所有访客转换成导出文件（迁移自 modules/visitors.js exportAllListToFiles）
   * @param {Array} visitorInfo 访客列表
   */
  exportAllListToFiles: async(visitorInfo) => {
    if (QZone_Config.Visitors && QZone_Config.Visitors.exportType === 'JSON') {
      await API.Visitors.exportToJson(visitorInfo);
    } else {
      await API.Visitors.exportToSpa(visitorInfo);
    }
  },

  /**
   * 导出访客到 SPA（迁移自 modules/visitors.js exportToSpa）
   * 数据策略：
   *   1. 轻量索引 visitorsIndex（uin/姓名/时间/来源/互动数）—— SPA 启动时立即加载
   *   2. 按年分片全量数据 visitors_<year> —— 用户滚动到某年时按需 <script> 加载
   *
   * 注意：visitorInfo 是 { items: [...], total, totalPage } 对象，
   *   与 messages 数组不同，这里取 items 数组进行分组。
   *   time 字段是 unix 秒，需要格式化为字符串供 SPA 端展示。
   */
  exportToSpa: async(visitorInfo) => {
    // 进度更新器
    const indicator = new StatusIndicator('Visitors_Export_Other');
    await indicator.setIndex('SPA');

    try {
        const A = window.QZoneArchiveV2;
        const info = Array.isArray(visitorInfo) ? { items: visitorInfo } : visitorInfo || {};
        const list = A.normalizeVisitors(info.items || [], { module: 'Visitors' });
        const yearMaps = new Map();
        for (const item of list) {
            const year = A.yearKey(item.visitedAt);
            if (!yearMaps.has(year)) yearMaps.set(year, []);
            yearMaps.get(year).push(item);
        }
        indicator.setTotal(yearMaps.size + 1);
        let step = 0;

        await indicator.setIndex(++step);
        await A.writeDocWithApi(API, A.indexDocKey('Visitors'), A.visitorsIndexFrom(list));
        console.info('生成 v2 访客索引完成', { total: list.length });

        for (const [year, yearItems] of yearMaps) {
            await indicator.setIndex(++step);
            await A.writeDocWithApi(API, A.yearDocKey('Visitors', year), yearItems);
            console.info('生成 v2 访客年份文档完成', { year, count: yearItems.length });
        }

        console.info('导出访客到 v2 完成', { total: list.length, years: yearMaps.size });
    } catch (error) {
        console.error('导出访客到 v2 异常', error, visitorInfo);
    }

    // 完成
    indicator.complete();
    return visitorInfo;
  },

  /**
   * 导出访客到JSON文件（迁移自 modules/visitors.js exportToJson）
   * @param {Array|object} visitorInfo 访客数据（数组或 { items, total } 对象）
   */
  exportToJson: async(visitorInfo) => {
    // 进度功能性期
    const indicator = new StatusIndicator('Visitors_Export_Other');
    await indicator.setIndex('JSON');

    // 生成年份JSON
    // 访客数据根据年份分组
    const items = Array.isArray(visitorInfo) ? visitorInfo : ((visitorInfo && visitorInfo.items) || []);
    const yearDataMap = API.Utils.groupedByTime(items, "time", "year");
    for (const [year, yearItems] of yearDataMap) {
        console.info('正在生成年份访客JSON文件', year);
        const yearFilePath = API.Common.getModuleRoot('Visitors') + "/" + year + ".json";
        const yearInfo = {
            total: yearItems.length,
            items: yearItems
        }
        await API.Utils.writeText(JSON.stringify(yearInfo), yearFilePath).then((fileEntry) => {
            console.info('生成年份访客JSON文件完成', year, fileEntry);
        }).catch((e) => {
            console.error("生成年份访客JSON文件异常", yearInfo, e)
        });
    }

    // 生成汇总JSON
    const json = JSON.stringify(visitorInfo);
    await API.Utils.writeText(json, API.Common.getModuleRoot('Visitors') + '/visitors.json').then((fileEntry) => {
        console.info('生成汇总访客JSON文件完成', visitorInfo, fileEntry);
    }).catch((e) => {
        console.error("生成汇总访客JSON文件异常", visitorInfo, e)
    });

    // 完成
    indicator.complete();
    return visitorInfo;
  },

};
