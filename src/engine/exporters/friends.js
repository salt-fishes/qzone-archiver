/**
 * 好友导出（P4，迁移自 modules/friends.js）
 */
window.QZoneExporters = window.QZoneExporters || {};

QZoneExporters.Friends = {
  /**
   * 导出好友到 v2 档案（单一文档 friends.index，昵称/备注统一由共享 QZoneFields 归一化）
   * @param {Array} friends 好友列表
   */
  exportToSpa: async(friends) => {
    // 进度更新器
    const indicator = new StatusIndicator('Friends_Export');
    await indicator.setIndex('SPA');

    try {
        const A = window.QZoneArchiveV2;
        const list = A.normalizeFriends(friends || [], { module: 'Common' });
        // v2：全量好友直接写单一文档 friends.index（不再生成 friends-group）
        await A.writeDocWithApi(API, A.indexDocKey('Friends'), list);
        console.info('导出好友到 v2 完成', { total: list.length });
    } catch (error) {
        console.error('导出好友到 v2 异常', error, friends);
    }

    // 完成
    indicator.complete();
    return friends;
  },

  /**
   * 导出QQ好友到JSON（迁移自 modules/friends.js exportToJson）
   * @param {Array} friends 好友列表
   */
  exportToJson: async(friends) => {
    // 状态更新器
    const indicator = new StatusIndicator('Friends_Export');
    await indicator.setIndex('JSON');

    let json = JSON.stringify(friends);
    await API.Utils.writeText(json, API.Common.getModuleRoot('Friends') + '/friends.json').then((fileEntry) => {
        console.info("导出QQ好友的JSON文件到FileSystem完成", fileEntry);
    }).catch((error) => {
        console.error("导出QQ好友的JSON文件到FileSystem异常", error);
    });

    // 完成
    indicator.complete();
    return friends;
  },

  /**
   * 导出好友（P2-4：迁自 modules/friends.js exportAllToFiles）
   * @param {Array} friends 好友列表
   */
  exportAllToFiles: async(friends) => {
    if (QZone_Config.Friends && QZone_Config.Friends.exportType === 'JSON') {
      await API.Friends.exportToJson(friends);
    } else {
      await API.Friends.exportToSpa(friends);
    }
  },

};
