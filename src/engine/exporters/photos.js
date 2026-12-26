/**
 * 相册导出（P4，迁移自 modules/photos.js）
 */
window.QZoneExporters = window.QZoneExporters || {};

QZoneExporters.Photos = {
  /**
   * 导出相册与相片（迁移自 modules/photos.js exportAllListToFiles）
   * @param {Array} albums 相册列表
   */
  exportAllListToFiles: async(albums) => {
    if (QZone_Config.Photos && QZone_Config.Photos.exportType === 'JSON') {
      await API.Photos.exportAlbumsToJson(albums);
      await API.Photos.exportPhotosToJson(albums);
    } else {
      await API.Photos.exportToSpa(albums);
    }
  },

  /**
   * 导出相册与相片到 SPA（迁移自 modules/photos.js exportToSpa）
   *
   * 生成文件结构：
   *   Photos/data/
   *     - photos-index.js            → window.photosIndex     （相册级轻量索引，首屏加载）
   *     - photos-album-<id>.js       → window.photos_album_<id> （单个相册的相片全量数据，按需加载）
   *
   * 由于相片数据量巨大（单相册可能成千上万张），采用按相册分片而非按年份分片。
   * 索引保留相册元信息 + 相片数量 + 封面图，不含相片列表。
   *
   * 索引字段：albumId, name, desc, className, classid, createTime, modifyTime,
   *           photoCount, commentCount, likeCount, hasCover, coverUrl,
   *           noAccess（无权限相册=未备份：他人空间设为私密/仅好友可见，
   *           照片/评论/赞/封面均未采集，档案侧展示「未备份」条目而非空壳相册）
   *
   * 全量数据保留扩展端原始相册结构（含 photoList, comments, likes, custom_visitor），
   * SPA 端点击相册后按需加载对应分片。
   *
   * @param {Array} albums 相册列表
   */
  exportToSpa: async(albums) => {
    // 进度更新器
    const indicator = new StatusIndicator('Photos_Export');
    await indicator.setIndex('SPA');

    try {
        const A = window.QZoneArchiveV2;
        const list = A.normalizeAlbums(albums || [], { module: 'Photos' });
        indicator.setTotal(list.length + 1);
        let step = 0;

        await indicator.setIndex(++step);
        await A.writeDocWithApi(API, A.indexDocKey('Photos'), A.albumsIndexFrom(list));
        console.info('生成 v2 相册索引完成', {
            total: list.length,
            photos: list.reduce((sum, album) => sum + album.photos.length, 0),
        });

        for (const album of list) {
            if (!album.id) {
                console.warn('相册缺少 ID，跳过详情文档', album);
                continue;
            }
            await indicator.setIndex(++step);
            await A.writeDocWithApi(API, A.albumDocKey(album.id), album);
        }
        console.info('导出相册到 v2 完成', { albums: list.length });
    } catch (error) {
        console.error('导出相册到 v2 异常', error, albums);
    }

    // 完成
    indicator.complete();
    return albums;
  },

  // ==================== P2-4 批次3b：以下方法逐字迁自 modules/photos.js（导出侧） ====================

  /**
   * 导出相册（迁移自 modules/photos.js exportAlbumsToFiles）
   * @param {Array} albums 相册列表
   */
  exportAlbumsToFiles: async(albums) => {
    if (QZone_Config.Photos && QZone_Config.Photos.exportType === 'JSON') {
      await API.Photos.exportAlbumsToJson(albums);
    }
    return albums;
  },

  /**
   * 导出相册到JSON文件（迁移自 modules/photos.js exportAlbumsToJson）
   * @param {Array} albums 相册列表
   */
  exportAlbumsToJson: async(albums) => {
    const indicator = new StatusIndicator('Photos_Export');
    await indicator.setIndex('JSON')
    let json = JSON.stringify(albums);
    await API.Utils.writeText(json, API.Common.getModuleRoot('Photos') + '/albums.json').then((fileEntry) => {
        console.info('导出相册JSON文件到FileSystem完成', albums, fileEntry);
    }).catch((error) => {
        console.info('导出相册JSON文件到FileSystem异常', albums, error);
    });
    indicator.complete();
    return albums;
  },

  /**
   * 导出相片（迁移自 modules/photos.js exportPhotosToFiles）
   * @param {Array} albums 相册列表
   */
  exportPhotosToFiles: async(albums) => {
    if (QZone_Config.Photos && QZone_Config.Photos.exportType === 'JSON') {
      await API.Photos.exportPhotosToJson(albums);
    } else {
      await API.Photos.exportToSpa(albums);
    }
    return albums;
  },

  /**
   * 导出相片到JSON文件（迁移自 modules/photos.js exportPhotosToJson）
   * @param {Array} albums 相册列表
   */
  exportPhotosToJson: async(albums) => {
    // 进度显示器
    const indicator = new StatusIndicator('Photos_Images_Export_Other');

    for (const album of albums) {
        // 相册文件夹
        const folderName = API.Common.getRootFolder() + '/' + API.Photos.getAlbumFolderPath(album, QZone.Photos.Album.Data.length);
        await API.Utils.createFolder(folderName);

        // 相册列表
        const photos = album.photoList || [];

        // 相册名称
        const albumName = API.Utils.filenameValidate(album.name);
        await API.Utils.writeText(JSON.stringify(photos), folderName + '/' + albumName + '.json');
    }

    // 完成
    indicator.complete();
    return albums;
  },
};
