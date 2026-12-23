/**
 * 视频导出（P4，迁移自 modules/videos.js）
 */
window.QZoneExporters = window.QZoneExporters || {};

QZoneExporters.Videos = {
  /**
   * 导出视频到 SPA（迁移自 modules/videos.js exportToSpa）
   *
   * 生成文件结构：
   *   Videos/data/
   *     - videos-index.js          → window.videosIndex   （轻量索引，首屏加载）
   *     - videos-YYYY.js           → window.videos_YYYY   （按年份分片全量数据）
   *
   * 索引字段：vid, title, desc(摘要), time(格式化时间), uploadTime(unix秒),
   *           commentCount, likeCount, hasLocalVideo, hasCover, coverUrl, videoSrc
   *
   * 全量数据保留扩展端原始结构，SPA 端按需加载年份分片后渲染详情。
   *
   * @param {Array} videos 视频列表
   */
  exportToSpa: async(videos) => {
    // 进度更新器
    const indicator = new StatusIndicator('Videos_Export');
    await indicator.setIndex('SPA');

    try {
        const A = window.QZoneArchiveV2;
        const list = A.normalizeVideos(videos || [], { module: 'Videos' });
        const yearMaps = new Map();
        for (const item of list) {
            const year = A.yearKey(item.createdAt);
            if (!yearMaps.has(year)) yearMaps.set(year, []);
            yearMaps.get(year).push(item);
        }
        indicator.setTotal(yearMaps.size + 1);
        let step = 0;

        await indicator.setIndex(++step);
        await A.writeDocWithApi(API, A.indexDocKey('Videos'), A.videosIndexFrom(list));
        console.info('生成 v2 视频索引完成', { total: list.length });

        for (const [year, yearItems] of yearMaps) {
            await indicator.setIndex(++step);
            await A.writeDocWithApi(API, A.yearDocKey('Videos', year), yearItems);
            console.info('生成 v2 视频年份文档完成', { year, count: yearItems.length });
        }

        console.info('导出视频到 v2 完成', { total: list.length, years: yearMaps.size });
    } catch (error) {
        console.error('导出视频到 v2 异常', error, videos);
    }

    // 完成
    indicator.complete();
    return videos;
  },

  /**
   * 导出视频到JSON文件（迁移自 modules/videos.js exportToJson）
   * @param {Array} videos 视频列表
   */
  exportToJson: async(videos) => {
    // 状态更新器
    const indicator = new StatusIndicator('Videos_Export');
    await indicator.setIndex('JSON');

    let json = JSON.stringify(videos);
    await API.Utils.writeText(json, API.Common.getModuleRoot('Videos') + '/videos.json').then((file) => {
        console.info('导出视频到JSON成功', file);
    }).catch((e) => {
        console.error('导出视频到JSON异常', e);
    });

    // 完成
    indicator.complete();
    return videos;
  },

  /**
   * 导出视频（迁移自 modules/videos.js exportAllToFiles）
   * @param {Array} videos 视频列表
   */
  exportAllToFiles: async(videos) => {
    if (QZone_Config.Videos && QZone_Config.Videos.exportType === 'JSON') {
      await API.Videos.exportToJson(videos);
    } else {
      await API.Videos.exportToSpa(videos);
    }
  },

};
