/**
 * QQ空间留言模块导出API
 * @author https://github.com/ShunCai/
 */

/**
 * 导出留言
 */
API.Boards.export = async() => {

    // 模块总进度更新器
    const indicator = new StatusIndicator('Boards_Row_Infos');
    indicator.print();

    try {
        // 获取所有的留言
        let boardInfo = await API.Boards.getAllList();

        // 处理数据
        boardInfo = await API.Boards.handerData(boardInfo);

        // 添加留言的回复表情，留言内容中的表情，当作一般图片下载即可
        API.Boards.addDownloadEmoticonTasks(boardInfo.items);

        // 根据导出类型导出数据
        await API.Boards.exportAllToFiles(boardInfo);

    } catch (error) {
        // P2-5 错误处理协议：进度复位后包装上抛，orchestrator 统一捕获记录
        indicator.complete();
        throw new ModuleError({ module: 'Boards', phase: 'run', cause: error });
    }

    // 完成
    indicator.complete();
}

/** 五层实现别名：collectors / exporters / repos / packagers（保持方法引用全等） */
Object.assign(API.Boards, {
    getPageList: QZoneCollectors.Boards.getPageList,
    getAllList: QZoneCollectors.Boards.getAllList,
    handerData: QZoneCollectors.Boards.handerData,
    exportAllToFiles: QZoneExporters.Boards.exportAllToFiles,
    exportToSpa: QZoneExporters.Boards.exportToSpa,
    exportToHtml: QZoneExporters.Boards.exportToHtml,
    exportToMarkdown: QZoneExporters.Boards.exportToMarkdown,
    getMarkdown: QZoneExporters.Boards.getMarkdown,
    exportToJson: QZoneExporters.Boards.exportToJson,
    addDownloadEmoticonTasks: QZoneCollectors.Boards.addDownloadEmoticonTasks,
});
