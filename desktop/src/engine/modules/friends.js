/**
 * QQ空间好友模块导出API
 * @author https://github.com/ShunCai/
 */

/**
 * 导出QQ空间好友
 */
API.Friends.export = async() => {

    // 模块总进度更新器
    const indicator = new StatusIndicator('Friends_Row_Infos');
    indicator.print();

    try {
        // 获取所有的QQ好友
        let friends = await API.Friends.getAllList();
        console.log('好友列表获取完成，共有好友%i个', friends.length);

        // 添加QQ好友的头像下载
        API.Common.downloadUserAvatars(_.filter(friends, API.Friends.isNewItem));

        // 根据分组名称（非分组ID）进行排序
        friends = API.Utils.sort(friends, 'groupSortNo');
        console.log('好友列表排序完成');

        // 根据导出类型导出数据
        await API.Friends.exportAllToFiles(friends);

    } catch (error) {
        // P2-5 错误处理协议：进度复位后包装上抛，orchestrator 统一捕获记录
        indicator.complete();
        throw new ModuleError({ module: 'Friends', phase: 'run', cause: error });
    }

    // 完成
    indicator.complete();
}

/** 五层实现别名：collectors / exporters / repos / packagers（保持方法引用全等） */
Object.assign(API.Friends, {
    getAllList: QZoneCollectors.Friends.getAllList,
    initGroupName: QZoneRepo.Friends.initGroupName,
    getFriendsTime: QZoneRepo.Friends.getFriendsTime,
    isNewItem: QZoneRepo.Friends.isNewItem,
    exportAllToFiles: QZoneExporters.Friends.exportAllToFiles,
    exportToSpa: QZoneExporters.Friends.exportToSpa,
    exportToExcel: QZoneExporters.Friends.exportToExcel,
    exportToHtml: QZoneExporters.Friends.exportToHtml,
    exportToMarkDown: QZoneExporters.Friends.exportToMarkDown,
    exportToJson: QZoneExporters.Friends.exportToJson,
    getZoneAccessList: QZoneCollectors.Friends.getZoneAccessList,
    getCareFriendList: QZoneCollectors.Friends.getCareFriendList,
});
