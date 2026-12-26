/**
 * 日志导出（P4，迁移自 modules/blogs.js）
 */
window.QZoneExporters = window.QZoneExporters || {};

QZoneExporters.Blogs = {
  /**
   * 所有日志转换成导出文件（迁移自 modules/blogs.js exportAllListToFiles）
   * @param {Array} items 日志列表
   */
  exportAllListToFiles: async(items) => {
    if (QZone_Config.Blogs && QZone_Config.Blogs.exportType === 'JSON') {
      await API.Blogs.exportToJson(items);
    } else {
      await API.Blogs.exportToSpa(items);
    }
  },

  /**
   * 导出日志到 SPA（迁移自 modules/blogs.js exportToSpa）
   *
   * 生成文件结构：
   *   Blogs/data/
   *     - blogs-index.js            → window.blogsIndex     （轻量索引，首屏加载）
   *     - blogs-YYYY.js             → window.blogs_YYYY     （按年份分片全量数据）
   *
   * 索引字段：blogId, title, category, time(格式化), pubTime(unix秒),
   *           commentCount, likeCount, hasContent, hasImages
   *
   * 全量数据保留扩展端原始结构（含 base64 编码的 html 内容），
   * SPA 端按需加载年份分片后 atob 解码渲染。
   *
   * @param {Array} items 日志列表
   */
  exportToSpa: async(items) => {
    // 进度更新器
    const indicator = new StatusIndicator('Blogs_Export_Other');
    await indicator.setIndex('SPA');

    try {
        const A = window.QZoneArchiveV2;
        const list = A.normalizeArticles(items || [], { module: 'Blogs' });
        const yearMaps = new Map();
        for (const item of list) {
            const year = A.yearKey(item.createdAt);
            if (!yearMaps.has(year)) yearMaps.set(year, []);
            yearMaps.get(year).push(item);
        }
        indicator.setTotal(yearMaps.size + 1);
        let step = 0;

        await indicator.setIndex(++step);
        await A.writeDocWithApi(API, A.indexDocKey('Blogs'), A.articlesIndexFrom(list));
        console.info('生成 v2 日志索引完成', { total: list.length });

        for (const [year, yearItems] of yearMaps) {
            await indicator.setIndex(++step);
            await A.writeDocWithApi(API, A.yearDocKey('Blogs', year), yearItems);
            console.info('生成 v2 日志年份文档完成', { year, count: yearItems.length });
        }

        console.info('导出日志到 v2 完成', { total: list.length, years: yearMaps.size });
    } catch (error) {
        console.error('导出日志到 v2 异常', error, items);
    }

    // 完成
    indicator.complete();
    return items;
  },

  /**
   * 导出日志到JSON文件（迁移自 modules/blogs.js exportToJson）
   * @param {Array} items 日志列表
   */
  exportToJson: async(items) => {
    let indicator = new StatusIndicator('Blogs_Export_Other');
    await indicator.setIndex('JSON');
    let json = JSON.stringify(items);
    await API.Utils.writeText(json, API.Common.getModuleRoot('Blogs') + '/blogs.json');
    indicator.complete();
    return items;
  },

};
