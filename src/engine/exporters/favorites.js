/**
 * 收藏导出（P4，迁移自 modules/favorites.js）
 */
window.QZoneExporters = window.QZoneExporters || {};

QZoneExporters.Favorites = {
  /**
   * 导出收藏到 SPA（迁移自 modules/favorites.js exportToSpa）
   * 生成轻量索引（favorites-index.js）和按年份分片的全量数据（favorites-YYYY.js）
   * 索引字段对齐前端 FavoriteIndex 类型，全量数据保留原始结构以支撑详情展示
   * @param {Array} favorites 收藏列表
   */
  exportToSpa: async(favorites) => {
    // 进度更新器
    const indicator = new StatusIndicator('Favorites_Export_Other');
    await indicator.setIndex('SPA');

    try {
        const A = window.QZoneArchiveV2;
        const list = A.normalizeFavorites(favorites || [], { module: 'Favorites' });
        const yearMaps = new Map();
        for (const item of list) {
            const year = A.yearKey(item.createdAt);
            if (!yearMaps.has(year)) yearMaps.set(year, []);
            yearMaps.get(year).push(item);
        }
        indicator.setTotal(yearMaps.size + 1);
        let step = 0;

        await indicator.setIndex(++step);
        await A.writeDocWithApi(API, A.indexDocKey('Favorites'), A.favoritesIndexFrom(list));
        console.info('生成 v2 收藏索引完成', { total: list.length });

        for (const [year, yearItems] of yearMaps) {
            await indicator.setIndex(++step);
            await A.writeDocWithApi(API, A.yearDocKey('Favorites', year), yearItems);
            console.info('生成 v2 收藏年份文档完成', { year, count: yearItems.length });
        }

        console.info('导出收藏到 v2 完成', { total: list.length, years: yearMaps.size });
    } catch (error) {
        console.error('导出收藏到 v2 异常', error, favorites);
    }

    // 完成
    indicator.complete();
    return favorites;
  },

  /**
   * 导出收藏到JSON文件（迁移自 modules/favorites.js exportToJson）
   * @param {Array} favorites 收藏列表
   */
  exportToJson: async(favorites) => {
    // 进度更新器
    const indicator = new StatusIndicator('Favorites_Export_Other');
    await indicator.setIndex('JSON');
    // 收藏根据年份分组
    let yearDataMap = API.Utils.groupedByTime(favorites, "create_time");
    for (let yearEntry of yearDataMap) {
        let year = yearEntry[0];
        let monthDataMap = yearEntry[1];

        let yearItems = [];
        for (let monthEntry of monthDataMap) {
            let items = monthEntry[1];
            yearItems = yearItems.concat(items);
        }

        const yearFilePath = API.Common.getModuleRoot('Favorites') + "/" + year + ".json";
        await API.Utils.writeText(JSON.stringify(yearItems), yearFilePath).then(fileEntry => {
            console.info('备份收藏列表完成，当前年份=', year, yearItems, fileEntry);
        }).catch(error => {
            console.error('备份收藏列表失败，当前年份=', year, yearItems, error);
        });
    }

    let json = JSON.stringify(favorites);
    await API.Utils.writeText(json, API.Common.getModuleRoot('Favorites') + '/favorites.json').then(fileEntry => {
        console.info('备份收藏列表完成', favorites, fileEntry);
    }).catch(error => {
        console.error('备份收藏列表失败', favorites, error);
    });
    // 完成
    indicator.complete();
    return favorites;
  },

  /**
   * 导出收藏（P2-4：迁自 modules/favorites.js exportAllToFiles）
   * @param {Array} favorites 收藏列表
   */
  exportAllToFiles: async(favorites) => {
    if (QZone_Config.Favorites && QZone_Config.Favorites.exportType === 'JSON') {
      await API.Favorites.exportToJson(favorites);
    } else {
      await API.Favorites.exportToSpa(favorites);
    }
  },

};
