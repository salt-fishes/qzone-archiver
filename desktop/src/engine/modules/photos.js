/**
 * QQ空间相册模块的导出A
 * @author https://github.com/ShunCai/
 */

/**
 * 导出相册数据
 */
API.Photos.export = async() => {

    // 模块总进度更新器
    const indicator = new StatusIndicator('Photos_Row_Infos');
    indicator.print();

    try {
        // 用户选择的备份相册列表
        const albumList = await API.Photos.initAlbums();

        // 获取相册的评论列表
        await API.Photos.getAllAlbumsComments(albumList);

        // 获取相册赞记录
        await API.Photos.getAlbumsLikeList(albumList);

        // 获取相册最近访问
        await API.Photos.getAllVisitorList(albumList);

        // 获取所有相册的相片列表
        const imagesMapping = await API.Photos.getAllAlbumImageListByListType(albumList);

        // 获取所有相片的详情
        await API.Photos.getAllImagesInfos(albumList);

        // 刷新相片的相册信息
        API.Photos.refreshAllPhotoAlbumInfo(albumList);

        // 获取相片的评论列表
        const images = API.Photos.toImages(imagesMapping);
        await API.Photos.getAllImagesComments(images);

        // 添加点赞Key
        API.Photos.addPhotoUniKey(images);

        // 获取相片赞记录
        await API.Photos.getPhotosLikeList(images);

        // 添加表情下载任务
        API.Photos.addDownloadEmoticonTasks(albumList);

        // 添加相片下载任务
        await API.Photos.addAlbumsDownloadTasks(albumList);

        // 根据导出类型导出数据
        await API.Photos.exportAllListToFiles(albumList);

    } catch (error) {
        // P2-5 错误处理协议：进度复位后包装上抛，orchestrator 统一捕获记录
        indicator.complete();
        throw new ModuleError({ module: 'Photos', phase: 'run', cause: error });
    }

    // 完成
    indicator.complete();
}

/** 五层实现别名：collectors / exporters / repos / packagers（保持方法引用全等） */
Object.assign(API.Photos, {
    toImages: QZoneCollectors.Photos.toImages,
    getAllImagesInfos: QZoneCollectors.Photos.getAllImagesInfos,
    refreshAllPhotoAlbumInfo: QZoneCollectors.Photos.refreshAllPhotoAlbumInfo,
    refreshPhotoAlbumInfo: QZoneCollectors.Photos.refreshPhotoAlbumInfo,
    getAlbumPageList: QZoneCollectors.Photos.getAlbumPageList,
    getAllAlbumList: QZoneCollectors.Photos.getAllAlbumList,
    getAlbumImagePageList: QZoneCollectors.Photos.getAlbumImagePageList,
    getAlbumImageAllList: QZoneCollectors.Photos.getAlbumImageAllList,
    getAlbumImageAllListByDetail: QZoneCollectors.Photos.getAlbumImageAllListByDetail,
    getAllAlbumImageList: QZoneCollectors.Photos.getAllAlbumImageList,
    getAllAlbumImageListByDetail: QZoneCollectors.Photos.getAllAlbumImageListByDetail,
    getAllAlbumImageListByListType: QZoneCollectors.Photos.getAllAlbumImageListByListType,
    getAlbumAllComments: QZoneCollectors.Photos.getAlbumAllComments,
    getAllAlbumsComments: QZoneCollectors.Photos.getAllAlbumsComments,
    getImageAllComments: QZoneCollectors.Photos.getImageAllComments,
    getAllImagesComments: QZoneCollectors.Photos.getAllImagesComments,
    addAlbumsDownloadTasks: QZoneCollectors.Photos.addAlbumsDownloadTasks,
    addPreviewDownloadTasks: QZoneCollectors.Photos.addPreviewDownloadTasks,
    addCommentDownloadTasks: QZoneCollectors.Photos.addCommentDownloadTasks,
    addPhotosDownloadTasks: QZoneCollectors.Photos.addPhotosDownloadTasks,
    exportAllListToFiles: QZoneExporters.Photos.exportAllListToFiles,
    exportAlbumsToFiles: QZoneExporters.Photos.exportAlbumsToFiles,
    exportAlbumsToHtml: QZoneExporters.Photos.exportAlbumsToHtml,
    exportAlbumsToMarkdown: QZoneExporters.Photos.exportAlbumsToMarkdown,
    getAlbumsMarkdown: QZoneExporters.Photos.getAlbumsMarkdown,
    exportAlbumsToJson: QZoneExporters.Photos.exportAlbumsToJson,
    exportPhotosToFiles: QZoneExporters.Photos.exportPhotosToFiles,
    exportToSpa: QZoneExporters.Photos.exportToSpa,
    exportPhotosToHtml: QZoneExporters.Photos.exportPhotosToHtml,
    exportPhotosToMarkdown: QZoneExporters.Photos.exportPhotosToMarkdown,
    getPhotosMarkdownContents: QZoneExporters.Photos.getPhotosMarkdownContents,
    exportPhotosToJson: QZoneExporters.Photos.exportPhotosToJson,
    isFile: QZoneCollectors.Photos.isFile,
    getAlbumById: QZoneRepo.Photos.getAlbumById,
    getPhotosByAlbumId: QZoneRepo.Photos.getPhotosByAlbumId,
    isNewAlbum: QZoneRepo.Photos.isNewAlbum,
    isNewItem: QZoneRepo.Photos.isNewItem,
    initAlbums: QZoneCollectors.Photos.initAlbums,
    getAlbumsLikeList: QZoneCollectors.Photos.getAlbumsLikeList,
    getPhotosLikeList: QZoneCollectors.Photos.getPhotosLikeList,
    addPhotoUniKey: QZoneCollectors.Photos.addPhotoUniKey,
    getItemAllVisitorsList: QZoneCollectors.Photos.getItemAllVisitorsList,
    getAllVisitorList: QZoneCollectors.Photos.getAllVisitorList,
    getAlbumFolderPath: QZoneCollectors.Photos.getAlbumFolderPath,
    sortAlbums: QZoneCollectors.Photos.sortAlbums,
    resetAlbumOrderNumber: QZoneCollectors.Photos.resetAlbumOrderNumber,
    getImageFileName: QZoneCollectors.Photos.getImageFileName,
    addDownloadEmoticonTasks: QZoneCollectors.Photos.addDownloadEmoticonTasks,
});
