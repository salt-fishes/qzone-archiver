/**
 * 分享导出（P4，迁移自 modules/shares.js）
 */
window.QZoneExporters = window.QZoneExporters || {};

QZoneExporters.Shares = {
  /**
   * 所有分享转换成导出文件（迁移自 modules/shares.js exportAllListToFiles）
   * @param {Array} items 分享列表
   */
  exportAllListToFiles: async(items) => {
    if (QZone_Config.Shares && QZone_Config.Shares.exportType === 'JSON') {
      await API.Shares.exportToJson(items);
    } else {
      await API.Shares.exportToSpa(items);
    }
  },

  /**
   * 导出分享到 SPA（迁移自 modules/shares.js exportToSpa）
   *
   * 数据策略：
   *   1. 轻量索引 sharesIndex（uin/昵称/类型/时间/描述/来源/评论数/点赞数）—— SPA 启动时立即加载
   *   2. 按年分片全量数据 shares_<year> —— 用户滚动到某年时按需 <script> 加载
   *
   * 注意：items 是纯数组（ShareInfo[]），与 favorites.js 一致。
   *   shareTime 是 unix 秒，需格式化为字符串供 SPA 端展示。
   *   source.images 已下载并含 custom_url/custom_filepath，全量数据保留供详情页渲染。
   *   Shares 不支持视频/音乐下载（仅图片），无需考虑 video_list/music_list。
   */
  exportToSpa: async(items) => {
    // 进度更新器
    const indicator = new StatusIndicator('Shares_Export_Other');
    await indicator.setIndex('SPA');

    try {
        const A = window.QZoneArchiveV2;
        const list = A.normalizeShares(items || [], { module: 'Shares' });
        const yearMaps = new Map();
        for (const item of list) {
            const year = A.yearKey(item.createdAt);
            if (!yearMaps.has(year)) yearMaps.set(year, []);
            yearMaps.get(year).push(item);
        }
        indicator.setTotal(yearMaps.size + 1);
        let step = 0;

        await indicator.setIndex(++step);
        await A.writeDocWithApi(API, A.indexDocKey('Shares'), A.sharesIndexFrom(list));
        console.info('生成 v2 分享索引完成', { total: list.length });

        for (const [year, yearItems] of yearMaps) {
            await indicator.setIndex(++step);
            await A.writeDocWithApi(API, A.yearDocKey('Shares', year), yearItems);
            console.info('生成 v2 分享年份文档完成', { year, count: yearItems.length });
        }

        console.info('导出分享到 v2 完成', { total: list.length, years: yearMaps.size });
    } catch (error) {
        console.error('导出分享到 v2 异常', error, items);
    }

    // 完成
    indicator.complete();
    return items;
  },

  /**
   * 导出分享到JSON文件（迁移自 modules/shares.js exportToJson）
   * @param {Array} items 数据
   */
  exportToJson: async(items) => {
    // 进度功能性期
    const indicator = new StatusIndicator('Shares_Export_Other');
    await indicator.setIndex('JSON');

    // 生成年份JSON
    // 分享数据根据年份分组
    const yearDataMap = API.Utils.groupedByTime(items, "shareTime", "year");
    for (const [year, yearItems] of yearDataMap) {
        console.info('正在生成年份分享JSON文件', year);
        const yearFilePath = API.Common.getModuleRoot('Shares') + "/" + year + ".json";
        await API.Utils.writeText(JSON.stringify(yearItems), yearFilePath).then((fileEntry) => {
            console.info('生成年份分享JSON文件完成', year, fileEntry);
        }).catch((e) => {
            console.error("生成年份分享JSON文件异常", yearItems, e)
        });
    }

    // 生成汇总JSON
    const json = JSON.stringify(items);
    await API.Utils.writeText(json, API.Common.getModuleRoot('Shares') + '/shares.json').then((fileEntry) => {
        console.info('生成汇总分享JSON文件完成', items, fileEntry);
    }).catch((e) => {
        console.error("生成汇总分享JSON文件异常", items, e)
    });

    // 完成
    indicator.complete();
    return items;
  },

};
