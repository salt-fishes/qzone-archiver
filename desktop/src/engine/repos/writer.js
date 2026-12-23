/**
 * 仓库层：持久化（P3）
 * 写文件函数逐字迁自 modules/common.js（行为零变化）：
 * 纯持久化逻辑集中于此，模块层 API.Common 单行委托本层。
 * 说明：P3 阶段该函数仍引用 API.Utils 全局（委托后仍可解析）。
 */
window.QZoneRepo = window.QZoneRepo || {};

QZoneRepo.writer = QZoneRepo.writer || {};

/**
 * 基于JSON生成JS文件
 * @param {string} key js变量名
 * @param {object} object 对象
 * @param {string} path js文件路径
 */
QZoneRepo.writer.writeJsonToJs = async(key, object, path) => {
    const json = JSON.stringify(object);
    const js = 'window.' + key + ' = ' + json;
    return await API.Utils.writeText(js, path);
};

/**
 * 写档案 v2 数据文档（格式由 QZoneArchiveV2.serializeDoc 统一）
 * @param {string} docKey 文档 key（如 messages.index）
 * @param {any} value 文档载荷
 */
QZoneRepo.writer.writeArchiveDoc = async(docKey, value) => {
    const archive = window.QZoneArchiveV2;
    const rel = archive.docPath(docKey);
    if (!rel) throw new Error('未知的档案 v2 文档 key：' + docKey);
    const filepath = API.Common.getRootFolder() + '/' + rel;
    const slash = filepath.lastIndexOf('/');
    if (slash > 0) await API.Utils.createFolder(filepath.slice(0, slash));
    return await API.Utils.writeText(archive.serializeDoc(docKey, value), filepath);
};

/**
 * 写档案 v2 清单 Common/archive.js
 * @param {object} manifest 清单对象
 */
QZoneRepo.writer.writeArchiveManifest = async(manifest) => {
    const archive = window.QZoneArchiveV2;
    const filepath = API.Common.getRootFolder() + '/' + archive.manifestPath();
    const slash = filepath.lastIndexOf('/');
    if (slash > 0) await API.Utils.createFolder(filepath.slice(0, slash));
    return await API.Utils.writeText(archive.serializeManifest(manifest), filepath);
};
