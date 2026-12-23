/**
 * 日记导出（P4，迁移自 modules/diaries.js）
 */
window.QZoneExporters = window.QZoneExporters || {};

QZoneExporters.Diaries = {
  /**
   * 所有日记转换成导出文件（迁移自 modules/diaries.js exportAllListToFiles）
   * @param {Array} items 日记列表
   */
  exportAllListToFiles: async(items) => {
    if (QZone_Config.Diaries && QZone_Config.Diaries.exportType === 'JSON') {
      await API.Diaries.exportToJson(items);
    } else {
      await API.Diaries.exportToSpa(items);
    }
  },

  /**
   * 导出日记到 SPA（迁移自 modules/diaries.js exportToSpa）
   *
   * 生成文件结构：
   *   Diaries/data/
   *     - diaries-index.js          → window.diariesIndex   （轻量索引，首屏加载）
   *     - diaries-YYYY.js           → window.diaries_YYYY   （按年份分片全量数据）
   *
   * 索引字段：blogId, title, category, time(格式化), pubTime(unix秒),
   *           commentCount, likeCount, hasContent
   *
   * 全量数据保留扩展端原始结构（含 base64 编码的 html 内容），
   * SPA 端按需加载年份分片后 atob 解码渲染。
   *
   * @param {Array} items 日记列表
   */
  exportToSpa: async(items) => {
    // 进度更新器
    const indicator = new StatusIndicator('Diaries_Export_Other');
    await indicator.setIndex('SPA');

    try {
        const A = window.QZoneArchiveV2;
        const list = A.normalizeArticles(items || [], { module: 'Diaries' });
        const yearMaps = new Map();
        for (const item of list) {
            const year = A.yearKey(item.createdAt);
            if (!yearMaps.has(year)) yearMaps.set(year, []);
            yearMaps.get(year).push(item);
        }
        indicator.setTotal(yearMaps.size + 1);
        let step = 0;

        await indicator.setIndex(++step);
        await A.writeDocWithApi(API, A.indexDocKey('Diaries'), A.articlesIndexFrom(list));
        console.info('生成 v2 日记索引完成', { total: list.length });

        for (const [year, yearItems] of yearMaps) {
            await indicator.setIndex(++step);
            await A.writeDocWithApi(API, A.yearDocKey('Diaries', year), yearItems);
            console.info('生成 v2 日记年份文档完成', { year, count: yearItems.length });
        }

        console.info('导出日记到 v2 完成', { total: list.length, years: yearMaps.size });
    } catch (error) {
        console.error('导出日记到 v2 异常', error, items);
    }

    // 完成
    indicator.complete();
    return items;
  },

  /**
   * 导出日记到JSON文件（迁移自 modules/diaries.js exportToJson）
   * @param {Array} items 日记列表
   */
  exportToJson: async(items) => {
    const indicator = new StatusIndicator('Diaries_Export_Other');
    await indicator.setIndex('JSON');
    let json = JSON.stringify(items);
    await API.Utils.writeText(json, API.Common.getModuleRoot('Diaries') + '/diaries.json');
    indicator.complete();
    return items;
  },

};
