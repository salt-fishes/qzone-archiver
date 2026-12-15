/**
 * QQ空间分享模块的导出API
 * @author https://github.com/ShunCai/
 */

/**
 * QQ空间分享模块的导出API
 * @author https://github.com/ShunCai/
 */

API.Shares.export = async() => {

    // 模块总进度更新器
    const indicator = new StatusIndicator('Shares_Row_Infos');
    indicator.print();

    try {
        // 获取所有的分享列表
        let items = await API.Shares.getAllList();
        console.log('分享列表获取完成，共有分享%i条', items.length);

        // 获取所有的分享评论
        items = await API.Shares.getItemsAllCommentList(items);
        console.log('分享列表评论获取完成');

        // 添加表情下载任务
        API.Videos.addDownloadEmoticonTasks(items);

        // 添加多媒体下载任务
        items = await API.Shares.addMediaToTasks(items);

        // 获取分享点赞列表
        await API.Shares.getAllLikeList(items);

        // 获取分享最近浏览
        await API.Shares.getAllVisitorList(items);

        // 根据导出类型导出数据    
        await API.Shares.exportAllListToFiles(items);

    } catch (error) {
        // P2-5 错误处理协议：进度复位后包装上抛，orchestrator 统一捕获记录
        indicator.complete();
        throw new ModuleError({ module: 'Shares', phase: 'run', cause: error });
    }

    // 完成
    indicator.complete();
}

/** 五层实现别名：collectors / exporters / repos / packagers（保持方法引用全等） */
Object.assign(API.Shares, {
    getAllList: QZoneCollectors.Shares.getAllList,
    convert: QZoneRepo.Shares.convert,
    getItemAllCommentList: QZoneCollectors.Shares.getItemAllCommentList,
    getItemsAllCommentList: QZoneCollectors.Shares.getItemsAllCommentList,
    getAllLikeList: QZoneCollectors.Shares.getAllLikeList,
    getItemAllVisitorsList: QZoneCollectors.Shares.getItemAllVisitorsList,
    getAllVisitorList: QZoneCollectors.Shares.getAllVisitorList,
    addMediaToTasks: QZoneCollectors.Shares.addMediaToTasks,
    exportAllListToFiles: QZoneExporters.Shares.exportAllListToFiles,
    exportToSpa: QZoneExporters.Shares.exportToSpa,
    exportToHtml: QZoneExporters.Shares.exportToHtml,
    getMarkdown: QZoneExporters.Shares.getMarkdown,
    exportToMarkdown: QZoneExporters.Shares.exportToMarkdown,
    exportToJson: QZoneExporters.Shares.exportToJson,
    addDownloadEmoticonTasks: QZoneCollectors.Shares.addDownloadEmoticonTasks,
});
