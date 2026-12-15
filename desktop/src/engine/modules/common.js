/**
 * 用户个人档模块导出API
 * @author https://github.com/ShunCai/
 *
 * P2-4：modules 瘦身为纯编排。实现委托 collectors/exporters/repos/packagers，
 * 本文件仅保留 exportOthers 编排与 formatContent 胶水。
 */

/**
 * 其它的导出
 */
API.Common.exportOthers = async() => {

    // 模块总进度更新器
    const indicator = new StatusIndicator('Common_Row_Infos');
    indicator.print();

    try {

        // 初始化用户信息
        await API.Common.initUserInfo();

        // 导出用户信息
        await API.Common.exportUser();

        // 导出用户头像
        await API.Common.exportUserAvatar();

        // 下载助手配置信息
        await API.Common.exportConfigToJson();

        // 保存备份数据
        const backupInfos = await API.Common.saveBackupItems();

        // 导出备份数据到JSON
        await API.Common.exportBackupItemsToJson(backupInfos);

        // 下载文件
        await API.Utils.downloadAllFiles();

    } catch (error) {
        // P2-5 错误处理协议：进度复位后包装上抛，orchestrator 统一捕获记录
        indicator.complete();
        throw new ModuleError({ module: 'Common', phase: 'run', cause: error });
    }

    // 完成
    indicator.complete();

}

/**
 * 转换内容
 * @param {string} contet 内容
 * @param {string} type 转换类型，默认TEXT,可选HTML,MD
 * @param {boolean} isRt 是否是处理转发内容
 * @param {boolean} isSupportedHtml 内容本身是否支持HTML
 * @param {boolean} isEscHTML 是否全部转换HTML标签
 * @param {boolean} isDownloadEmoticon 是否下载表情
 * @param {boolean} isFormatEmoticonPath 是否转换本地地址
 */
API.Common.formatContent = (item, type, isRt, isSupportedHtml, isEscHTML, isDownloadEmoticon, isFormatEmoticonPath) => {
    // 默认调用原先的内容转换
    return API.Utils.formatContent(item, type, isRt, isSupportedHtml, isEscHTML, isDownloadEmoticon, isFormatEmoticonPath);
}

/** 五层实现别名：collectors / exporters / repos / packagers（保持方法引用全等） */
Object.assign(API.Common, {
    initUserInfo: QZoneCollectors.Common.initUserInfo,
    exportUser: QZoneExporters.Common.exportUser,
    exportUserToJson: QZoneExporters.Common.exportUserToJson,
    exportUserToMd: QZoneExporters.Common.exportUserToMd,
    exportUserToHtml: QZoneExporters.Common.exportUserToHtml,
    hasExportType: QZoneExporters.Common.hasExportType,
    exportUserToSpa: QZoneExporters.Common.exportUserToSpa,
    writeHtmlofTpl: QZoneExporters.Common.writeHtmlofTpl,
    getHtmlTemplate: QZoneExporters.Common.getHtmlTemplate,
    writeJsonToJs: QZoneRepo.writer.writeJsonToJs,
    downloadsByAjax: QZoneCollectors.Common.downloadsByAjax,
    downloadsByBrowser: QZoneCollectors.Common.downloadsByBrowser,
    downloadByAria2: QZoneCollectors.Common.downloadByAria2,
    invokeThunder: QZoneCollectors.Common.invokeThunder,
    copyThunderTasksToClipboard: QZoneCollectors.Common.copyThunderTasksToClipboard,
    writeThunderTaskToFile: QZonePackagers.Links.writeThunderTaskToFile,
    handerThunderInfo: QZonePackagers.Links.handerThunderInfo,
    isFullBackup: QZoneRepo.incremental.isFullBackup,
    isLast: QZoneRepo.incremental.isLast,
    isCustom: QZoneRepo.incremental.isCustom,
    isPreBackupPos: QZoneRepo.incremental.isPreBackupPos,
    isNewItem: QZoneRepo.incremental.isNewItem,
    removeOldItems: QZoneRepo.incremental.removeOldItems,
    removeNewItems: QZoneRepo.incremental.removeNewItems,
    unionBackedUpItems: QZoneRepo.incremental.unionBackedUpItems,
    saveBackupItems: QZoneRepo.incremental.saveBackupItems,
    getOldModuleData: QZoneRepo.incremental.getOldModuleData,
    getNewModuleData: QZoneRepo.incremental.getNewModuleData,
    getSaveModuleData: QZoneRepo.incremental.getSaveModuleData,
    isNewExport: QZoneRepo.incremental.isNewExport,
    exportBackupItemsToJson: QZoneExporters.Common.exportBackupItemsToJson,
    hasIncrementBackup: QZoneRepo.incremental.hasIncrementBackup,
    getBackupItems: QZoneRepo.incremental.getBackupItems,
    resetQZoneBackupItems: QZoneRepo.incremental.resetQZoneBackupItems,
    initBackedUpItems: QZoneRepo.incremental.initBackedUpItems,
    hasNextPage: QZoneCollectors.Common.hasNextPage,
    callNextPage: QZoneCollectors.Common.callNextPage,
    isExport: QZoneRepo.incremental.isExport,
    setCompareFiledInfo: QZoneCollectors.Common.setCompareFiledInfo,
    isGetLike: QZoneCollectors.Common.isGetLike,
    shouldAbortTask: QZoneCollectors.Common.shouldAbortTask,
    maybeWarnHeavy: QZoneCollectors.Common.maybeWarnHeavy,
    isGetVisitor: QZoneCollectors.Common.isGetVisitor,
    getModulesLikeList: QZoneCollectors.Common.getModulesLikeList,
    downloadUserAvatar: QZoneCollectors.Common.downloadUserAvatar,
    downloadUserAvatars: QZoneCollectors.Common.downloadUserAvatars,
    exportConfigToJson: QZoneExporters.Common.exportConfigToJson,
    isOnlyFileExport: QZoneRepo.incremental.isOnlyFileExport,
    isGetNextPage: QZoneCollectors.Common.isGetNextPage,
    exportUserAvatar: QZoneCollectors.Common.exportUserAvatar,
});
