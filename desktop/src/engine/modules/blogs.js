/**
 * QQ空间日志模块的导出API
 * @author https://github.com/ShunCai/
 */

/**
 * 导出日志数据
 */
API.Blogs.export = async() => {

    // 模块总进度更新器
    const indicator = new StatusIndicator('Blogs_Row_Infos');
    indicator.print();

    try {
        // 获取所有的日志数据
        let items = await API.Blogs.getAllList();
        console.log('日志列表获取完成，共有日志%i篇', items.length);

        // 添加下载任务
        API.Blogs.handerListImages(items);

        // 获取日志内容
        items = await API.Blogs.getAllContents(items);
        console.log('日志内容获取完成，共有日志%i篇', items.length);

        // 获取所有的日志评论
        items = await API.Blogs.getItemsAllCommentList(items);

        // 添加评论的表情下载任务，日志内容的，统一按普通图片下载即可
        API.Common.addAllCommentEmoticonDownloadTasks(items);

        // 获取日志点赞列表
        await API.Blogs.getAllLikeList(items);

        // 获取日志最近浏览
        await API.Blogs.getAllVisitorList(items);

        // 根据导出类型导出数据    
        await API.Blogs.exportAllListToFiles(items);

    } catch (error) {
        // P2-5 错误处理协议：进度复位后包装上抛，orchestrator 统一捕获记录
        indicator.complete();
        throw new ModuleError({ module: 'Blogs', phase: 'run', cause: error });
    }

    // 完成
    indicator.complete();
}

/** 五层实现别名：collectors / exporters / repos / packagers（保持方法引用全等） */
Object.assign(API.Blogs, {
    getAllContents: QZoneCollectors.Blogs.getAllContents,
    getList: QZoneCollectors.Blogs.getList,
    getAllList: QZoneCollectors.Blogs.getAllList,
    getItemsAllCommentList: QZoneCollectors.Blogs.getItemsAllCommentList,
    getItemCommentList: QZoneCollectors.Blogs.getItemCommentList,
    getItemAllCommentList: QZoneCollectors.Blogs.getItemAllCommentList,
    exportAllListToFiles: QZoneExporters.Blogs.exportAllListToFiles,
    exportToSpa: QZoneExporters.Blogs.exportToSpa,
    exportToHtml: QZoneExporters.Blogs.exportToHtml,
    exportToPDF: QZoneExporters.Blogs.exportToPDF,
    exportToMarkdown: QZoneExporters.Blogs.exportToMarkdown,
    getMarkdown: QZoneExporters.Blogs.getMarkdown,
    handerListImages: QZoneCollectors.Blogs.handerListImages,
    handerContentImages: QZoneCollectors.Blogs.handerContentImages,
    handerMedias: QZoneCollectors.Blogs.handerMedias,
    exportToJson: QZoneExporters.Blogs.exportToJson,
    sort: QZoneCollectors.Blogs.sort,
    getAllLikeList: QZoneCollectors.Blogs.getAllLikeList,
    getItemAllVisitorsList: QZoneCollectors.Blogs.getItemAllVisitorsList,
    getAllVisitorList: QZoneCollectors.Blogs.getAllVisitorList,
    getAllReadCount: QZoneCollectors.Blogs.getAllReadCount,
});
