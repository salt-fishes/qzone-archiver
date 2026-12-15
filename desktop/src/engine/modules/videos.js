/**
 * QQ空间视频模块导出API
 * @author https://github.com/ShunCai/
 */

/**
 * 导出视频数据
 */
API.Videos.export = async() => {

    // 模块总进度更新器
    const indicator = new StatusIndicator('Videos_Row_Infos');
    indicator.print();

    try {

        // 获取所有的视频列表
        let videos = await API.Videos.getAllList();

        // 获取所有视频的详情，TODO，待确认，
        // 理论上不需要获取，如若涉及权限、点赞是否需要获取？

        // 获取所有视频的评论列表
        videos = await API.Videos.getAllComments(videos);

        // 获取视频赞记录
        await API.Videos.getAllLikeList(videos);

        // 添加评论的表情下载任务
        API.Videos.addDownloadEmoticonTasks(videos);

        // 添加视频下载任务
        API.Videos.addDownloadTasks('Videos', videos, 'Videos/images');

        // 根据导出类型导出数据
        await API.Videos.exportAllToFiles(videos);

    } catch (error) {
        // P2-5 错误处理协议：进度复位后包装上抛，orchestrator 统一捕获记录
        indicator.complete();
        throw new ModuleError({ module: 'Videos', phase: 'run', cause: error });
    }

    // 完成
    indicator.complete();
}

/** 五层实现别名：collectors / exporters / repos / packagers（保持方法引用全等） */
Object.assign(API.Videos, {
    getPageList: QZoneCollectors.Videos.getPageList,
    getAllList: QZoneCollectors.Videos.getAllList,
    getAllComments: QZoneCollectors.Videos.getAllComments,
    addDownloadTasks: QZoneCollectors.Videos.addDownloadTasks,
    exportAllToFiles: QZoneExporters.Videos.exportAllToFiles,
    exportToSpa: QZoneExporters.Videos.exportToSpa,
    exportToHtml: QZoneExporters.Videos.exportToHtml,
    exportToMarkdown: QZoneExporters.Videos.exportToMarkdown,
    getMarkdowns: QZoneExporters.Videos.getMarkdowns,
    exportToLink: QZoneExporters.Videos.exportToLink,
    exportToJson: QZoneExporters.Videos.exportToJson,
    getTencentVideoUrl: QZoneCollectors.Videos.getTencentVideoUrl,
    getVideoUrl: QZoneCollectors.Videos.getVideoUrl,
    isTencentVideo: QZoneCollectors.Videos.isTencentVideo,
    isExternalVideo: QZoneCollectors.Videos.isExternalVideo,
    isFile: QZoneCollectors.Videos.isFile,
    getAllLikeList: QZoneCollectors.Videos.getAllLikeList,
    getVideoFileName: QZoneCollectors.Videos.getVideoFileName,
    addDownloadEmoticonTasks: QZoneCollectors.Videos.addDownloadEmoticonTasks,
});
