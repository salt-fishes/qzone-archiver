/**
 * 公共导出（P4，迁移自 modules/common.js）
 */
window.QZoneExporters = window.QZoneExporters || {};

QZoneExporters.Common = {

    /**
     * 检测指定导出类型是否被任一模块启用
     * 用于判断是否需要复制 SPA 静态资源等共享行为
     * 仅检查本次实际备份的模块（桌面端），未备份模块的配置不参与判断
     * @param {string} exportType 导出类型，如 'SPA' / 'JSON'
     * @returns {boolean}
     */
    hasExportType: (exportType) => {
        const backupModules = (window.__engineExportState && window.__engineExportState.modules) || [];
        const modules = backupModules.length
            ? backupModules
            : ['Messages', 'Blogs', 'Diaries', 'Photos', 'Videos',
                'Boards', 'Friends', 'Favorites', 'Shares', 'Visitors'];
        return modules.some(m => QZone_Config[m] && QZone_Config[m].exportType === exportType);
    },

    /**
     * 导出个人信息到 SPA
     * v2 档案固定复制 SPA 静态资源到 Common/spa/，
     * 并在备份根目录生成入口 index.html（重定向到 Common/spa/index.html）
     * @param {object} userInfo 用户信息
     */
    exportUserToSpa: async(userInfo) => {
        // v2 档案：查看器只通过 SPA 呈现，始终复制 SPA 静态资源到 Common/spa/
        console.info('复制 SPA 静态资源开始', userInfo);
        // 复制 SPA 静态资源（index.html / assets/*）到 Common/spa/
        for (const pathInfo of QZone.Common.SpaExportFiles) {
            const paths = (API.Common.getRootFolder() + '/' + pathInfo.target).split('/');
            const filename = paths.pop();
            await API.Utils.createFolder(paths.join('/'));
            // 桌面端：资源经 QZonePlatform.resources 读取
            await window.QZonePlatform.resources.copyToFile(pathInfo.original, paths.join('/') + '/' + filename);
        }
        console.info('复制 SPA 静态资源结束');

        // 生成备份根目录入口 index.html（重定向到 Common/spa/index.html）
        // 优先使用 spa-dist 内置的 export-entry.html，若不存在则用内联兜底模板
        let entryHtml = '';
        try {
            entryHtml = await window.QZonePlatform.resources.readText('export/spa-dist/export-entry.html');
        } catch (e) {
            console.warn('SPA export-entry.html 未找到，使用内联兜底模板', e);
        }
        if (!entryHtml) {
            entryHtml = [
                '<!DOCTYPE html>',
                '<html lang="zh-CN">',
                '<head>',
                '  <meta charset="UTF-8">',
                '  <title>QQ空间档案</title>',
                '  <meta http-equiv="refresh" content="0; url=Common/spa/index.html">',
                '  <script>location.href = \'Common/spa/index.html\';</script>',
                '</head>',
                '<body>',
                '  <a href="Common/spa/index.html">进入档案</a>',
                '</body>',
                '</html>'
            ].join('\r\n');
        }
        await API.Utils.writeText(entryHtml, API.Common.getRootFolder() + '/index.html');
        console.info('生成 SPA 入口 index.html 完成');
    },

    /**
     * 导出用户个人档信息
     * JSON 模式输出原始数据（userInfo 附带各模块统计与 isOwner）；
     * 存在非 JSON（SPA，含旧 HTML/Markdown 配置回退）模块时生成 v2 清单并复制 SPA 查看器。
     */
    exportUser: async() => {

        if (API.Common.isOnlyFileExport()) {
            // 仅文件导出，无需生成首页文件
            console.log('仅文件导出，无需生成首页文件');
            return;
        }

        // 状态更新器
        const indicator = new StatusIndicator('Init_User_Info_Export_Other');
        indicator.print();

        try {
            const A = window.QZoneArchiveV2;
            const userInfo = QZone.Common.Target || {};

            let photoCount = 0;
            const albums = (QZone.Photos && QZone.Photos.Album && QZone.Photos.Album.Data) || [];
            for (const album of albums) {
                photoCount += ((album && (album.photoList || album.photos)) || []).length;
            }
            const arrayOrItems = (value) => {
                if (Array.isArray(value)) return value;
                if (value && Array.isArray(value.items)) return value.items;
                return [];
            };
            const stats = A.normalizeStats({
                messages: arrayOrItems(QZone.Messages && QZone.Messages.Data).length,
                blogs: arrayOrItems(QZone.Blogs && QZone.Blogs.Data).length,
                diaries: arrayOrItems(QZone.Diaries && QZone.Diaries.Data).length,
                photos: photoCount,
                videos: arrayOrItems(QZone.Videos && QZone.Videos.Data).length,
                boards: arrayOrItems(QZone.Boards && QZone.Boards.Data).length,
                favorites: arrayOrItems(QZone.Favorites && QZone.Favorites.Data).length,
                shares: arrayOrItems(QZone.Shares && QZone.Shares.Data).length,
                friends: arrayOrItems(QZone.Friends && QZone.Friends.Data).length,
                visitors: arrayOrItems(QZone.Visitors && QZone.Visitors.Data).length,
            });

            const ownerUin = A.cleanUin(QZone.Common && QZone.Common.Owner && QZone.Common.Owner.uin);
            const targetUin = A.cleanUin(userInfo.uin);
            const isOwner = ownerUin ? targetUin === ownerUin : userInfo.isOwner === true;

            const backupModules = (window.__engineExportState && window.__engineExportState.modules) || [];
            const moduleList = (backupModules.length
                ? backupModules
                : ['Messages', 'Blogs', 'Diaries', 'Photos', 'Videos',
                    'Boards', 'Friends', 'Favorites', 'Shares', 'Visitors'])
                .filter(m => m !== 'Statistics');
            const hasJson = moduleList.some(m => QZone_Config[m] && QZone_Config[m].exportType === 'JSON');
            const hasSpa = moduleList.some(m => QZone_Config[m] && QZone_Config[m].exportType !== 'JSON');

            if (hasJson) {
                // JSON 原始数据导出保留旧语义：userInfo 附带各模块统计与 isOwner
                const boardsData = QZone.Boards && QZone.Boards.Data;
                const visitorsData = QZone.Visitors && QZone.Visitors.Data;
                Object.assign(userInfo, {
                    messages: stats.messages,
                    blogs: stats.blogs,
                    diaries: stats.diaries,
                    photos: stats.photos,
                    videos: stats.videos,
                    boards: boardsData && typeof boardsData.total === 'number' ? boardsData.total : stats.boards,
                    favorites: stats.favorites,
                    shares: stats.shares,
                    friends: stats.friends,
                    visitors: visitorsData && typeof visitorsData.total === 'number' ? visitorsData.total : stats.visitors,
                    isOwner,
                });
                await API.Common.exportUserToJson(userInfo);
            }

            if (hasSpa) {
                const profile = A.normalizeProfile(userInfo, { uin: targetUin || userInfo.uin, isOwner });
                const manifest = A.buildManifest({
                    profile,
                    stats,
                    generatedAt: Math.floor(Date.now() / 1000),
                });

                // v2 清单 Common/archive.js
                await A.writeManifestWithApi(API, manifest);

                // 复制 SPA 查看器资源并生成根入口 index.html
                await API.Common.exportUserToSpa(userInfo);
            }

            indicator.complete();
        } catch (error) {
            console.error('导出用户 v2 清单异常', error);
            indicator.complete();
            throw error;
        }
    },

    /**
     * 导出个人信息到JSON文件
     * @param {object} jsonObj 用户信息
     */
    exportUserToJson: async(jsonObj) => {
        const path = API.Common.getModuleRoot('Common') + '/json';

        // 创建JSON文件夹
        await API.Utils.createFolder(path);

        // 写入JOSN
        await API.Common.writeJsonToJs('userInfo', jsonObj, path + '/user.js').then((fileEntry) => {
            console.info("导出用户个人档信息完成", fileEntry);
        }).catch((error) => {
            console.error("导出用户个人档信息异常", error);
        });
    },

    /**
     * 导入备份数据到JSON文件
     * @param {Object} backupInfos 已备份数据
     */
    exportBackupItemsToJson: async(backupInfos) => {

        // 状态更新器
        const indicator = new StatusIndicator('Backup_Export');
        indicator.print();

        const path = API.Common.getModuleRoot('Common') + '/json';

        // 创建JSON文件夹
        await API.Utils.createFolder(path);

        // 导出的数据
        const exportData = {
            Backedup: {}
        };
        // 仅导出备份QQ
        exportData.Backedup[QZone.Common.Target.uin] = backupInfos.Backedup[QZone.Common.Target.uin];

        // 写入JOSN
        await API.Utils.writeText(JSON.stringify(exportData), path + '/助手备份数据_' + QZone.Common.Target.uin + '.json').then((fileEntry) => {
            console.info("导出助手备份数据完成", fileEntry);
        }).catch((error) => {
            console.error("导出助手备份数据异常", error);
        });

        // 完成
        indicator.complete();
    },

    /**
     * 导出助手配置到JSON文件
     */
    exportConfigToJson: async() => {

        if (API.Common.isOnlyFileExport()) {
            // 仅文件导出，无需导出配置文件
            console.log('仅文件导出，无需导出配置文件');
            return;
        }

        // 状态更新器
        const indicator = new StatusIndicator('User_Config_Infos');
        indicator.print();

        const path = API.Common.getModuleRoot('Common') + '/json';

        // v4.9.2：完整 QZone_Config 不再打进日志（含全量 SourceType 等长表）
        console.info('生成助手配置JSON开始');
        // 创建JSON文件夹
        await API.Utils.createFolder(path);
        // 写入JOSN
        const jsonFile = await API.Common.writeJsonToJs('QZone_Config', QZone_Config, API.Common.getModuleRoot('Common') + '/json/config.js');
        console.info('生成助手配置JSON结束', jsonFile);

        // 完成
        indicator.complete();
    },
};
