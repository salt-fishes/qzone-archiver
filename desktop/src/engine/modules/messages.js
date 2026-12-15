/**
 * QQ空间说说模块的导出API
 * @author https://github.com/ShunCai/
 */

/**
 * 导出说说数据
 */
API.Messages.export = async() => {

    // 模块总进度更新器
    const indicator = new StatusIndicator('Messages_Row_Infos');
    indicator.print();

    try {

        // 获取所有的说说数据
        let items = await API.Messages.getAllList();

        // 过滤指定屏蔽词说说
        items = API.Messages.filterKeyWords(items);

        // 获取所有说说的全文
        items = await API.Messages.getAllFullContent(items);

        // 获取所有图片（超9张需单独获取）
        items = await API.Messages.getAllImages(items);

        // 获取所有的说说评论
        items = await API.Messages.getItemsAllCommentList(items);

        // 获取说说赞记录
        items = await API.Messages.getAllLikeList(items);

        // 获取最近访问
        items = await API.Messages.getAllVisitorList(items);

        // 添加说说多媒体下载任务
        items = await API.Messages.addMediaToTasks(items);

        // 处理特殊坐标数据，避免地图跳转错误
        API.Messages.dealLbs(items);

        // 优化微信同步说说的坐标信息
        await API.Messages.refreshWeChatLbsInfo(items);

        // 根据导出类型导出数据
        await API.Messages.exportAllListToFiles(items);

    } catch (error) {
        // P2-5 错误处理协议：进度复位后包装上抛，orchestrator 统一捕获记录
        indicator.complete();
        throw new ModuleError({ module: 'Messages', phase: 'run', cause: error });
    }

    // 完成
    indicator.complete();
}

/** 五层实现别名：collectors / exporters / repos / packagers（保持方法引用全等） */
Object.assign(API.Messages, {
    getList: QZoneCollectors.Messages.getList,
    getAllList: QZoneCollectors.Messages.getAllList,
    getAllFullContent: QZoneCollectors.Messages.getAllFullContent,
    getItemCommentList: QZoneCollectors.Messages.getItemCommentList,
    getItemAllCommentList: QZoneCollectors.Messages.getItemAllCommentList,
    getItemsAllCommentList: QZoneCollectors.Messages.getItemsAllCommentList,
    exportAllListToFiles: QZoneExporters.Messages.exportAllListToFiles,
    exportToHtml: QZoneExporters.Messages.exportToHtml,
    exportToMarkdown: QZoneExporters.Messages.exportToMarkdown,
    exportToJson: QZoneExporters.Messages.exportToJson,
    exportToSpa: QZoneExporters.Messages.exportToSpa,
    getMarkdown: QZoneExporters.Messages.getMarkdown,
    addMediaToTasks: QZoneCollectors.Messages.addMediaToTasks,
    getAllImages: QZoneCollectors.Messages.getAllImages,
    convert: QZoneRepo.Messages.convert,
    isMatchFilterKey: QZoneCollectors.Messages.isMatchFilterKey,
    filterKeyWords: QZoneCollectors.Messages.filterKeyWords,
    getAllLikeList: QZoneCollectors.Messages.getAllLikeList,
    getItemAllVisitorsList: QZoneCollectors.Messages.getItemAllVisitorsList,
    getAllVisitorList: QZoneCollectors.Messages.getAllVisitorList,
    dealLbs: QZoneCollectors.Messages.dealLbs,
    refreshWeChatLbsInfo: QZoneCollectors.Messages.refreshWeChatLbsInfo,
    addDownloadEmoticonTasks: QZoneCollectors.Messages.addDownloadEmoticonTasks,
});
