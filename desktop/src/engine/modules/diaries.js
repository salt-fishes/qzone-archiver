/**
 * QQ空间日记模块的导出API
 * @author https://github.com/ShunCai/
 */

/**
 * 导出日记数据
 */
API.Diaries.export = async() => {

    // 模块总进度更新器
    const indicator = new StatusIndicator('Diaries_Row_Infos');
    indicator.print();

    try {

        // 获取所有的日记数据
        let items = await API.Diaries.getAllList();
        console.log('日记列表获取完成，共有日志%i篇', items.length);

        // 获取日记内容
        items = await API.Diaries.getAllContents(items);
        console.log('日记内容列表获取完成，共有日志%i篇', items.length);

        // 获取所有的日记评论，由普通日志转日记的，会保留评论
        items = await API.Diaries.getItemsAllCommentList(items);

        // 添加评论的表情下载任务，日记内容的，统一按普通图片下载即可
        API.Common.addAllCommentEmoticonDownloadTasks(items);

        // 获取日志点赞列表
        await API.Diaries.getAllLikeList(items);

        // 获取日志最近浏览
        await API.Diaries.getAllVisitorList(items);

        // 根据导出类型导出数据    
        await API.Diaries.exportAllListToFiles(items);

    } catch (error) {
        // P2-5 错误处理协议：进度复位后包装上抛，orchestrator 统一捕获记录
        indicator.complete();
        throw new ModuleError({ module: 'Diaries', phase: 'run', cause: error });
    }

    // 完成
    indicator.complete();
}

/** 五层实现别名：collectors / exporters / repos / packagers（保持方法引用全等） */
Object.assign(API.Diaries, {
    getAllContents: QZoneCollectors.Diaries.getAllContents,
    getList: QZoneCollectors.Diaries.getList,
    getAllList: QZoneCollectors.Diaries.getAllList,
    getItemsAllCommentList: QZoneCollectors.Diaries.getItemsAllCommentList,
    getItemCommentList: QZoneCollectors.Diaries.getItemCommentList,
    getItemAllCommentList: QZoneCollectors.Diaries.getItemAllCommentList,
    getAllLikeList: QZoneCollectors.Diaries.getAllLikeList,
    getItemAllVisitorsList: QZoneCollectors.Diaries.getItemAllVisitorsList,
    getAllVisitorList: QZoneCollectors.Diaries.getAllVisitorList,
    getAllReadCount: QZoneCollectors.Diaries.getAllReadCount,
    exportAllListToFiles: QZoneExporters.Diaries.exportAllListToFiles,
    exportToSpa: QZoneExporters.Diaries.exportToSpa,
    exportToHtml: QZoneExporters.Diaries.exportToHtml,
    exportToMarkdown: QZoneExporters.Diaries.exportToMarkdown,
    getMarkdown: QZoneExporters.Diaries.getMarkdown,
    handerImages: QZoneCollectors.Diaries.handerImages,
    handerMedias: QZoneCollectors.Diaries.handerMedias,
    exportToJson: QZoneExporters.Diaries.exportToJson,
});
