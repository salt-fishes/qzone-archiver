/**
 * QQ空间收藏模块导出API
 * @author https://github.com/ShunCai/
 */

/**
 * 导出收藏板
 */
API.Favorites.export = async() => {

    // 模块总进度更新器
    const indicator = new StatusIndicator('Favorites_Row_Infos');
    indicator.print();

    try {
        // 获取所有的收藏列表
        let dataList = await API.Favorites.getAllList();

        // 添加多媒体下载任务
        dataList = await API.Favorites.addMediaToTasks(dataList);

        // 根据导出类型导出数据
        await API.Favorites.exportAllToFiles(dataList);

    } catch (error) {
        // P2-5 错误处理协议：进度复位后包装上抛，orchestrator 统一捕获记录
        indicator.complete();
        throw new ModuleError({ module: 'Favorites', phase: 'run', cause: error });
    }

    // 完成
    indicator.complete();
}

/** 五层实现别名：collectors / exporters / repos / packagers（保持方法引用全等） */
Object.assign(API.Favorites, {
    getPageList: QZoneCollectors.Favorites.getPageList,
    getAllList: QZoneCollectors.Favorites.getAllList,
    convert: QZoneRepo.Favorites.convert,
    exportAllToFiles: QZoneExporters.Favorites.exportAllToFiles,
    exportToSpa: QZoneExporters.Favorites.exportToSpa,
    exportToHtml: QZoneExporters.Favorites.exportToHtml,
    exportToMarkdown: QZoneExporters.Favorites.exportToMarkdown,
    getMarkdown: QZoneExporters.Favorites.getMarkdown,
    exportToJson: QZoneExporters.Favorites.exportToJson,
    addMediaToTasks: QZoneCollectors.Favorites.addMediaToTasks,
    addDownloadEmoticonTasks: QZoneCollectors.Favorites.addDownloadEmoticonTasks,
});
