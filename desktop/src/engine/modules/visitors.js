/**
 * QQ空间访客模块的导出API
 * @author https://github.com/ShunCai/
 */

/**
 * QQ空间访客模块的导出API
 * @author https://github.com/ShunCai/
 */

API.Visitors.export = async() => {

    // 模块总进度更新器
    const indicator = new StatusIndicator('Visitors_Row_Infos');
    indicator.print();

    try {

        // 获取所有的访客列表
        const visitorInfo = await API.Visitors.getAllList();
        // v4.9.2：只落条数——完整 items 整包打进任务日志（一条 1KB+，噪音）
        console.info('访客列表获取完成', { total: visitorInfo && visitorInfo.total, pageItems: visitorInfo && visitorInfo.items ? visitorInfo.items.length : 0 });

        // 添加多媒体下载任务
        await API.Visitors.addMediaToTasks(visitorInfo);

        // 根据导出类型导出数据    
        await API.Visitors.exportAllListToFiles(visitorInfo);

    } catch (error) {
        // P2-5 错误处理协议：进度复位后包装上抛，orchestrator 统一捕获记录
        indicator.complete();
        throw new ModuleError({ module: 'Visitors', phase: 'run', cause: error });
    }

    // 完成
    indicator.complete();
}

/** 五层实现别名：collectors / exporters / repos / packagers（保持方法引用全等） */
Object.assign(API.Visitors, {
    getAllList: QZoneCollectors.Visitors.getAllList,
    addMediaToTasks: QZoneCollectors.Visitors.addMediaToTasks,
    exportAllListToFiles: QZoneExporters.Visitors.exportAllListToFiles,
    exportToSpa: QZoneExporters.Visitors.exportToSpa,
    exportToHtml: QZoneExporters.Visitors.exportToHtml,
    getMarkdown: QZoneExporters.Visitors.getMarkdown,
    exportToMarkdown: QZoneExporters.Visitors.exportToMarkdown,
    exportToJson: QZoneExporters.Visitors.exportToJson,
    addDownloadImagesTasks: QZoneCollectors.Visitors.addDownloadImagesTasks,
    addDownloadEmoticonTasks: QZoneCollectors.Visitors.addDownloadEmoticonTasks,
});
