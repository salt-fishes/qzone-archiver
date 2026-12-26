/**
 * 说说导出（P4，迁移自 modules/messages.js）
 */
window.QZoneExporters = window.QZoneExporters || {};

QZoneExporters.Messages = {
  /**
   * 所有说说转换成导出文件（迁移自 modules/messages.js exportAllListToFiles）
   */
  exportAllListToFiles: async(items) => {
    if (QZone_Config.Messages && QZone_Config.Messages.exportType === 'JSON') {
      await API.Messages.exportToJson(items);
    } else {
      await API.Messages.exportToSpa(items);
    }
  },

  /**
   * 导出说说到JSON文件（迁移自 modules/messages.js exportToJson）
   * @param {Array} items 数据
   */
  exportToJson: async(items) => {
    // 进度功能性期
    const indicator = new StatusIndicator('Messages_Export_Other');
    await indicator.setIndex('JSON');

    // 生成年份JSON
    // 说说数据根据年份分组
    const yearDataMap = API.Utils.groupedByTime(items, "custom_create_time", "year");
    for (const [year, yearItems] of yearDataMap) {
        console.info('正在生成年份说说JSON文件', year);
        const yearFilePath = API.Common.getModuleRoot('Messages') + "/" + year + ".json";
        await API.Utils.writeText(JSON.stringify(yearItems), yearFilePath).then((fileEntry) => {
            console.info('生成年份说说JSON文件完成', year, fileEntry);
        }).catch((e) => {
            console.error("生成年份说说JSON文件异常", yearItems, e)
        });
    }

    // 生成汇总JSON
    const json = JSON.stringify(items);
    await API.Utils.writeText(json, API.Common.getModuleRoot('Messages') + '/messages.json').then((fileEntry) => {
        console.info('生成汇总说说JSON文件完成', items, fileEntry);
    }).catch((e) => {
        console.error("生成汇总说说JSON文件异常", items, e)
    });

    // 完成
    indicator.complete();
    return items;
  },

  /**
   * 导出说说到 SPA（单页应用）（迁移自 modules/messages.js exportToSpa）
   * 数据策略：
   *   1. 轻量索引 messagesIndex（年份/月份/标题/摘要/统计字段，~50KB）
   *      —— SPA 启动时立即 <script> 加载，用于侧边栏目录与搜索
   *   2. 按年分片全量数据 messages_<year>
   *      —— 用户滚动到某年时按需 <script> 加载，避开一次性加载万条数据卡顿
   *   3. 已删除说说 messagesDeleted（实验性）
   *      —— 通过好友互动消息恢复，与主列表分开存放
   *
   * 数据文件格式统一为 window.<key> = [...]，由 SPA 端 data-loader 读取
   * @param {Array} messages 说说列表
   */
  exportToSpa: async(messages) => {
    // 进度更新器
    const indicator = new StatusIndicator('Messages_Export_Other');

    try {
        const A = window.QZoneArchiveV2;
        const list = A.normalizeMessages(messages || [], { module: 'Messages' });
        const yearMaps = new Map();
        for (const item of list) {
            const year = A.yearKey(item.createdAt);
            if (!yearMaps.has(year)) yearMaps.set(year, []);
            yearMaps.get(year).push(item);
        }

        indicator.setTotal(yearMaps.size + 1);
        let step = 0;

        // 1. 轻量索引（v2 文档注册表）
        await indicator.setIndex(++step);
        await A.writeDocWithApi(API, A.indexDocKey('Messages'), A.messagesIndexFrom(list));
        console.info('生成 v2 说说索引完成', { total: list.length });

        // 2. 按年分片全量数据
        for (const [year, yearItems] of yearMaps) {
            await indicator.setIndex(++step);
            await A.writeDocWithApi(API, A.yearDocKey('Messages', year), yearItems);
            console.info('生成 v2 说说年份文档完成', { year, count: yearItems.length });
        }

        console.info('导出说说到 v2 完成', { total: list.length, years: yearMaps.size });
    } catch (error) {
        console.error('导出说说到 v2 异常', error, messages);
    }

    // 完成
    indicator.complete();
    return messages;
  },

};
