/**
 * 说说采集（P2）
 * 采集循环逐字迁自 modules/messages.js（行为零变化）：
 * 纯采集逻辑集中于此，模块层 export() 编排委托本层。
 * 说明：P2 阶段这些函数仍引用 API.Common/StatusIndicator/QZone 全局（任务层/仓库层在 P3/P6 收口）。
 */
window.QZoneCollectors = window.QZoneCollectors || {};

QZoneCollectors.Messages = {
  /**
   * 获取单页说说原始数据
   * @param {integer} pageIndex 页索引（0 起）
   * @returns {Promise<{code:number, total:number, msglist:Array}>}
   */
  async getListRaw(pageIndex) {
    const data = await API.Messages.getMessages(pageIndex);
    const json = QZoneCollectors.base.toJson(data, /^_preloadCallback\(/);
    if (json.code && json.code != 0) {
      console.warn('获取单页的说说列表异常：', json);
    }
    return json;
  },

  /**
   * 获取所有说说列表（迁移自 modules/messages.js getAllList）
   */
  async getAllList() {
    // 说说状态更新器
    const indicator = new StatusIndicator('Messages');
    await indicator.setIndex(1);
    indicator.print();

    // 说说配置项
    const CONFIG = QZone_Config.Messages;

    const nextPage = async function (pageIndex, indicator) {
      // 下一页索引
      const nextPageIndex = pageIndex + 1;

      return await API.Messages.getList(pageIndex, indicator).then(async (dataList) => {
        // 合并数据
        QZone.Messages.Data = API.Utils.unionItems(QZone.Messages.Data, dataList);
        if (!API.Common.isGetNextPage(QZone.Messages.OLD_Data, dataList, CONFIG)) {
          // 不再继续获取下一页
          return QZone.Messages.Data;
        }
        // 递归获取下一页
        return await API.Common.callNextPage(nextPageIndex, CONFIG, QZone.Messages.total, QZone.Messages.Data, arguments.callee, nextPageIndex, indicator);
      }).catch(async (e) => {
        console.error("获取说说列表异常，当前页：", nextPageIndex, e);
        // v5.5 M1：限流/登录失效或首页失败必须向上抛，
        // 否则 0 条数据也会被当成“模块成功”，造成静默丢数据（2026-11-16 实机 WAF 501）。
        if (API.Common.shouldAbortTask(e) || pageIndex === 0) throw e;
        indicator.addFailed(new PageInfo(pageIndex, CONFIG.pageSize));
        // 当前页失败后，跳过继续请求下一页
        // 递归获取下一页
        return await API.Common.callNextPage(nextPageIndex, CONFIG, QZone.Messages.total, QZone.Messages.Data, arguments.callee, nextPageIndex, indicator);
      });
    };

    // 获取第一页
    await nextPage(0, indicator);

    // 合并、过滤数据
    QZone.Messages.Data = API.Common.unionBackedUpItems(CONFIG, QZone.Messages.OLD_Data, QZone.Messages.Data);

    // 发表时间倒序
    QZone.Messages.Data = API.Utils.sort(QZone.Messages.Data, CONFIG.IncrementField, true);

    // 完成
    indicator.complete();

    return QZone.Messages.Data;
  },

  /**
   * 获取所有说说的全文内容（迁移自 modules/messages.js getAllFullContent）
   * @param {Array} items 说说列表
   */
  async getAllFullContent(items) {
    if (!QZone_Config.Messages.isFull) {
      // 不获取全文内容时，跳过不处理
      return items;
    }

    // 状态更新器
    const indicator = new StatusIndicator('Messages_Full_Content');

    // 更新总数
    indicator.setTotal(items.length);

    for (let i = 0; i < items.length; i++) {
      const item = items[i];

      // 更新状态-当前位置
      await indicator.setIndex(i + 1);

      // 当前处理说说（更详细的进度提示：内容摘要前 20 字）
      // 先剥掉 HTML 标签再截断，避免日志里显示原始标签
      const contentSnippet = (item.content || item.custom_content || '')
        .replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').substring(0, 20);
      indicator.setItem(contentSnippet || item.tid);

      // 是否有全文（v5.6.2：接口可能返回 1 / "1" / true，统一兼容）
      const hasMoreContent = [item.has_more_con, item.rt_has_more_con]
        .some(v => v === 1 || v === true || v === '1');

      if (!hasMoreContent || !API.Common.isNewItem(item)) {
        // 不需要获取全文或者已备份数据跳过不处理
        indicator.addSkip(item);
        continue;
      }

      // 更新状态-下载中的数量
      indicator.addDownload(1);

      // 获取自身说说的全文
      await API.Messages.getFullContent(item.tid).then((data) => {
        // 更新状态-下载成功数
        indicator.addSuccess(item);
        data = API.Utils.toJson(data, /^_Callback\(/);
        if (data.code && data.code != 0) {
          // 获取异常
          console.warn('获取所有说说的全文内容异常：', data);
        }

        // 自身全文
        item.content = data.content;
        item.conlist = data.conlist || [];
        // 转发全文
        if (item.rt_tid) {
          item.rt_con = data.rt_con;
        }
      }).catch((e) => {
        console.error("获取说说自身全文异常", item, e);
        indicator.addFailed(item);
      });
    }

    // 完成
    indicator.complete();

    return items;
  },

  /**
   * 获取单条说说的单页评论列表（迁移自 modules/messages.js getItemCommentList）
   */
  async getItemCommentList(item, pageIndex) {
    return await API.Messages.getComments(item.tid, pageIndex).then(async (data) => {
      // 去掉函数，保留json
      data = API.Utils.toJson(data, /^_Callback\(/);
      if (data.code && data.code != 0) {
        // 获取异常
        console.warn('获取单条说说的单页评论列表异常：', data);
        return [];
      }

      // 下载相对目录
      let module_dir = 'Messages/images';

      // 处理说说评论的配图
      let comments = data.commentlist || data.data && data.data.comments || [];

      for (let i = 0; i < comments.length; i++) {
        const comment = comments[i];
        let images = comment.pic || [];
        for (let j = 0; j < images.length; j++) {
          // 处理说说评论的配图
          const image = images[j];
          await API.Utils.addDownloadTasks('Messages', image, image.hd_url || image.b_url, module_dir, item, QZone.Messages.FILE_URLS);
        }

        // 获取评论回复
        let replies = comment.list_3 || [];
        for (let k = 0; k < replies.length; k++) {
          const repItem = replies[k];
          let images = repItem.pic || [];
          for (let r = 0; r < images.length; r++) {
            const image = images[r];
            await API.Utils.addDownloadTasks('Messages', image, image.hd_url || image.b_url, module_dir, item, QZone.Messages.FILE_URLS);
          }
        }
      }
      return comments;
    });
  },

  /**
   * 获取单条说说的全部评论列表（迁移自 modules/messages.js getItemAllCommentList）
   * @param {object} item 说说
   */
  async getItemAllCommentList(item) {
    if (!(item.commenttotal > item.custom_comments.length)) {
      // 当前列表比评论总数小的时候才需要获取全部评论，否则则跳过
      return item.custom_comments;
    }

    // 清空原有的评论列表
    item.custom_comments = [];

    // 说说评论配置
    const CONFIG = QZone_Config.Messages.Comments;

    // 更新总数
    const total = API.Utils.getCommentCount(item);

    const nextPage = async function (item, pageIndex) {
      // 下一页索引
      const nextPageIndex = pageIndex + 1;

      return await API.Messages.getItemCommentList(item, pageIndex).then(async (dataList) => {
        // 合并评论列表
        item.custom_comments = item.custom_comments.concat(dataList || []);

        // 递归获取下一页
        return await API.Common.callNextPage(nextPageIndex, CONFIG, total, item.custom_comments, arguments.callee, item, nextPageIndex);
      }).catch(async (e) => {
        console.error("获取说说评论列表异常，当前页：", pageIndex + 1, item, e);
        // v5.5 M1：限流/登录失效向上抛，交给 plan-executor 暂停任务
        if (API.Common.shouldAbortTask(e)) throw e;
        // 当前页失败后，跳过继续请求下一页
        // 递归获取下一页
        return await API.Common.callNextPage(nextPageIndex, CONFIG, total, item.custom_comments, arguments.callee, item, nextPageIndex);
      });
    };

    await nextPage(item, 0);

    return item.custom_comments;
  },

  /**
   * 获取所有说说的评论列表（迁移自 modules/messages.js getItemsAllCommentList）
   * @param {string} item 说说
   */
  async getItemsAllCommentList(items) {
    if (!QZone_Config.Messages.Comments.isFull) {
      // 不获取全部评论时，跳过
      return items;
    }

    // 状态更新器
    const indicator = new StatusIndicator('Messages_Comments');
    indicator.setTotal(items.length);

    for (let i = 0; i < items.length; i++) {
      const item = items[i];

      // 更新当前位置
      await indicator.setIndex(i + 1);

      if (!API.Common.isNewItem(item)) {
        // 已备份数据跳过不处理
        indicator.addSkip(item);
        continue;
      }

      // 获取说说的全部评论
      await API.Messages.getItemAllCommentList(item);

      // 添加成功
      indicator.addSuccess(item);
    }

    // 完成
    indicator.complete();
    return items;
  },

  /**
   * 获取所有图片（超9张需单独获取）（迁移自 modules/messages.js getAllImages）
   * @param {Array} items 说说列表
   */
  async getAllImages(items) {
    if (!items) {
      return items;
    }

    // 状态更新器
    const indicator = new StatusIndicator('Messages_More_Images');
    indicator.setTotal(items.length);

    for (let index = 0; index < items.length; index++) {
      const item = items[index];

      // 当前处理位置
      await indicator.setIndex(index + 1);

      if (!API.Common.isNewItem(item)) {
        // 已备份数据跳过不处理
        indicator.addSkip(item);
        continue;
      }

      const images = item.custom_images;
      // 如果图片总数大于图片实际数，则获取更多图片
      if (item.imagetotal <= images.length) {
        // 已备份数据跳过不处理
        indicator.addSkip(item);
        continue;
      }
      await API.Messages.getImageInfos(item.tid).then((data) => {
        data = API.Utils.toJson(data, /^_Callback\(/);
        if (data.code && data.code != 0) {
          // 获取异常
          console.warn('获取所有图片异常：', data);
        }

        const imageUrls = data.imageUrls || [];
        for (let index = 0; index < imageUrls.length; index++) {
          // 返回的图片URL
          const url = imageUrls[index];
          // 说说原来的图片对象
          const oldImage = images[index];
          if (oldImage) {
            // 匹配上，则替换(可不替换？)
            oldImage.url1 = url;
            oldImage.url2 = url;
            oldImage.url3 = url;
          } else {
            images.push({
              url1: url,
              url2: url,
              url3: url
            });
          }
        }
        // 已处理
        indicator.addSuccess(item);
      }).catch((error) => {
        // 已失败
        indicator.addFailed(item);
        console.error('获取说说更多图片异常', item, error);
      });
    }

    // 完成
    indicator.complete();
    return items;
  },

  /**
   * 获取说说赞记录（迁移自 modules/messages.js getAllLikeList）
   * @param {Array} items 说说列表
   */
  async getAllLikeList(items) {
    if (!API.Common.isGetLike(QZone_Config.Messages)) {
      // 不获取赞
      return items;
    }
    // 进度更新器
    const indicator = new StatusIndicator('Messages_Like');
    indicator.setTotal(items.length);

    // 同时请求数（15 并发 + 页间限流，兼顾速度与风控）
    const _items = _.chunk(items, 15);

    // 获取点赞列表
    let count = 0;
    end: for (let i = 0; i < _items.length; i++) {
      const list = _items[i];

      let tasks = [];
      for (let j = 0; j < list.length; j++) {

        const item = list[j];
        item.likes = item.likes || [];

        if (!API.Common.isNewItem(item)) {
          // 列表由新到旧，只要遍历到旧项，后续的都是旧的，跳出循环
          await Promise.all(tasks);
          break end;
        }
        await indicator.setIndex(++count);
        tasks.push(API.Common.getModulesLikeList(item, QZone_Config.Messages).then((likes) => {
          // 获取完成
          indicator.addSuccess(item);
        }).catch((e) => {
          console.error("获取说说点赞异常：", item, e);
          indicator.addFailed(item);
          if (QZoneCollectors.Common.shouldAbortTask(e)) throw e;
        }));

      }

      await Promise.all(tasks);
      // 每一批次完成后短暂停留（页内已有 0.3~0.8s 限流，批次间隔从 500ms 降至 200ms）
      await API.Utils.sleep(200);
    }

    // 已备份数据跳过不处理
    indicator.setSkip(items.length - count);

    // 完成
    indicator.complete();

    return items;
  },

  /**
   * 获取单条说说的全部最近访问（迁移自 modules/messages.js getItemAllVisitorsList）
   * @param {object} item 说说
   */
  async getItemAllVisitorsList(item) {
    // 清空原有的最近访问信息
    item.custom_visitor = {
      viewCount: 0,
      totalNum: 0,
      list: []
    };

    // 说说最近访问配置
    const CONFIG = QZone_Config.Messages.Visitor;

    const nextPage = async function (item, pageIndex) {
      // 下一页索引
      const nextPageIndex = pageIndex + 1;

      return await API.Messages.getVisitors(item.tid, pageIndex).then(async (data) => {
        data = API.Utils.toJson(data, /^_Callback\(/);
        if (data.code && data.code != 0) {
          // 获取异常
          console.warn('获取单条说说的全部最近访问异常：', data);
        }
        data = data.data || {};

        // 合并
        item.custom_visitor.viewCount = data.viewCount || 0;
        item.custom_visitor.totalNum = data.totalNum || 0;
        item.custom_visitor.list = item.custom_visitor.list.concat(data.list || []);

        // 递归获取下一页
        return await API.Common.callNextPage(nextPageIndex, CONFIG, item.custom_visitor.totalNum, item.custom_visitor.list, arguments.callee, item, nextPageIndex);
      }).catch(async (e) => {
        console.error("获取说说最近访问列表异常，当前页：", pageIndex + 1, item, e);
        // v5.5 M1：限流/登录失效向上抛，交给 plan-executor 暂停任务
        if (API.Common.shouldAbortTask(e)) throw e;

        // 当前页失败后，跳过继续请求下一页
        // 递归获取下一页
        return await API.Common.callNextPage(nextPageIndex, CONFIG, item.custom_visitor.totalNum, item.custom_visitor.list, arguments.callee, item, nextPageIndex);
      });
    };

    await nextPage(item, 0);

    return item.custom_visitor;
  },

  /**
   * 获取说说最近访问（迁移自 modules/messages.js getAllVisitorList）
   * @param {Array} items 说说列表
   */
  async getAllVisitorList(items) {
    if (!API.Common.isGetVisitor(QZone_Config.Messages)) {
      // 不获取最近访问
      return items;
    }
    // 进度更新器
    const indicator = new StatusIndicator('Messages_Visitor');
    indicator.setTotal(items.length);

    // 同时请求数
    const _items = _.chunk(items, 10);

    // 获取最近访问
    let count = 0;
    end: for (let i = 0; i < _items.length; i++) {
      const list = _items[i];

      let tasks = [];
      for (let j = 0; j < list.length; j++) {
        const item = list[j];
        if (!API.Common.isNewItem(item)) {
          // 列表由新到旧，只要遍历到旧项，后续的都是旧的，跳出循环
          await Promise.all(tasks);
          break end;
        }
        await indicator.setIndex(++count);
        tasks.push(API.Messages.getItemAllVisitorsList(item).then((visitor) => {
          // 获取完成
          indicator.addSuccess(item);
        }).catch((e) => {
          console.error("获取说说最近访问异常：", item, e);
          indicator.addFailed(item);
        }));

      }

      await Promise.all(tasks);
      // 每一批次完成后暂停半秒
      await API.Utils.sleep(500);
    }

    // 已备份数据跳过不处理
    indicator.setSkip(items.length - count);

    // 完成
    indicator.complete();

    return items;
  },

  /**
   * 获取单页的说说列表（迁移自 modules/messages.js getList）
   * @param {integer} pageIndex 指定页的索引
   * @param {StatusIndicator} indicator 状态更新器
   */
  async getList(pageIndex, indicator) {
    // 状态更新器当前页
    indicator.index = pageIndex + 1;
    // 网络获取委托采集层（P2），模块保留 indicator/convert 编排
    const data = await QZoneCollectors.Messages.getListRaw(pageIndex);

    // 更新状态-下载中的数量
    indicator.addDownload(QZone_Config.Messages.pageSize);

    // 返回的总数包括无权限的说说的条目数，这里返回为空时表示无权限获取其他的数据
    if (data.msglist == null || data.msglist.length == 0) {
        return [];
    }

    // 更新状态-总数
    QZone.Messages.total = data.total || QZone.Messages.total || 0;
    indicator.setTotal(QZone.Messages.total);

    let items = data.msglist || [];

    // 转换数据
    items = API.Messages.convert(items);

    // 更新状态-下载成功数
    indicator.addSuccess(items);

    return items;
  },


  /**
   * 添加说说的多媒体下载任务（迁移自 modules/messages.js addMediaToTasks）
   * @param {Array} dataList
   */
  async addMediaToTasks(dataList) {
    if (!dataList) {
        return dataList;
    }
    // 进度更新器
    const indicator = new StatusIndicator('Messages_Images_Mime');

    // 下载相对目录
    let module_dir = 'Messages/images';

    for (const item of dataList) {

        if (!API.Common.isNewItem(item)) {
            // 已备份数据跳过不处理
            continue;
        }

        // 下载说说配图
        for (const image of item.custom_images) {
            // 说说同时包含图片与视频，需要单独处理视频
            if (image.is_video && image.video_info) {
                // 视频
                const video = image.video_info;
                if (API.Videos.isExternalVideo(video)) {
                    // 外部视频（腾讯视频、第三方视频）不做处理
                    continue;
                }
                // 添加视频下载任务
                API.Videos.addDownloadTasks('Messages', [video], module_dir, item);
            } else {
                // 普通图片
                let url = image.url2 || image.url1;
                await API.Utils.addDownloadTasks('Messages', image, url, module_dir, item, QZone.Messages.FILE_URLS);
            }
            indicator.addSuccess(image);
        }

        // 下载视频预览图及视频
        API.Videos.addDownloadTasks('Messages', item.custom_videos, module_dir, item);
        indicator.addSuccess(item.custom_videos);

        // 下载音乐预览图
        for (const audio of item.custom_audios) {
            // 音乐预览图不识别后缀，直接使用JEPG
            await API.Utils.addDownloadTasks('Messages', audio, audio.image, module_dir, item, QZone.Messages.FILE_URLS, '.jpeg');
            indicator.addSuccess(1);
        }

        // 下载表情
        API.Messages.addDownloadEmoticonTasks(item);

        // 下载趣味表情
        for (const magic of item.custom_magics) {
            await API.Utils.addDownloadTasks('Messages', magic, magic.custom_url, module_dir, item, QZone.Messages.FILE_URLS, '.jpeg');
            indicator.addSuccess(1);
        }

        // 添加评论的配图下载任务
        await API.Common.addCommentImageDownloadTasks(item, 'Messages', indicator)

        // 检查点：每条说说处理完（含视频/表情等同步任务）检查暂停/取消
        if (await checkExportState()) {
            const err = new Error('[ExportState] 导出已取消')
            err.__exportCancelled = true
            throw err
        }
    }

    // 完成
    indicator.complete();
    return dataList;
  },

  /**
   * 说说内容是否包含指定屏蔽词（迁移自 modules/messages.js isMatchFilterKey）
   * @param {string} content 说说内容
   */
  isMatchFilterKey(content) {
    let isMatch = false;
    for (const keyWord of QZone_Config.Messages.FilterKeyWords) {
        const keyWords = keyWord.split('&&');
        let matchCount = 0;
        for (const key of keyWords) {
            const regex = new RegExp(key, 'ig');
            if (content.match(regex)) {
                matchCount++;
            }
        }
        if (matchCount === keyWords.length) {
            isMatch = true;
            break;
        }
    }
    return isMatch;
  },

  /**
   * 过滤含屏蔽词的说说（迁移自 modules/messages.js filterKeyWords）
   * @param {Array} items 说说列表
   */
  filterKeyWords(items) {
    if (!QZone_Config.Messages.isFilterKeyword || QZone_Config.Messages.FilterKeyWords.length === 0) {
        return items;
    }

    // 状态更新器
    const indicator = new StatusIndicator('Messages_Filter');
    indicator.setTotal(items.length);

    for (let i = items.length - 1; i >= 0; i--) {
        let item = items[i];
        const isMatch = API.Messages.isMatchFilterKey(item.custom_content);
        if (isMatch) {
            // 包含屏蔽词，移除
            items.splice(i, 1);
            indicator.addSuccess(item);
            continue;
        }
        indicator.addSkip(item);
    }
    // 完成
    indicator.complete();
    return items;
  },

  /**
   * 处理特殊坐标（迁移自 modules/messages.js dealLbs）
   * @param {Array} items 说说列表
   */
  dealLbs(items) {
    for (const item of items) {
        const lbs = item.lbs;
        if (!lbs || !lbs.pos_x || !lbs.pos_y) {
            continue;
        }
        // 特殊坐标处理
        if (Number.parseInt(lbs.pos_x) > 1000000) {
            lbs.pos_x = lbs.pos_x / 1000000
        }
        if (Number.parseInt(lbs.pos_y) > 1000000) {
            lbs.pos_y = lbs.pos_y / 1000000
        }
        // 科学计算法处理
        lbs.pos_x = Number.parseFloat(lbs.pos_x).toString() * 1;
        lbs.pos_y = Number.parseFloat(lbs.pos_y).toString() * 1;
    }
  },

  /**
   * 刷新微信同步说说的坐标信息（迁移自 modules/messages.js refreshWeChatLbsInfo）
   * @param {Array} items 说说
   */
  async refreshWeChatLbsInfo(items) {
    if (!QZone_Config.Messages.refreshWeChatLbs) {
        return;
    }
    // 状态更新器
    const indicator = new StatusIndicator('Messages_Lbs_Info');

    // 更新总数
    indicator.setTotal(items.length);

    for (let idx = 0; idx < items.length; idx++) {
        const item = items[idx];
        await indicator.setIndex(idx + 1);

        if (!API.Common.isNewItem(item)) {
            // 已备份的，跳过
            indicator.addSkip(item);
        }

        if (item.custom_lbsInfo) {
            // 已有坐标信息的，跳过
            indicator.addSkip(item);
            continue;
        }
        if (!API.Messages.isWeChat(item)) {
            // 不是微信的，跳过
            indicator.addSkip(item);
            continue;
        }
        if (!item.lbs || !item.lbs.idname) {
            // 没有坐标信息的，跳过
            indicator.addSkip(item);
            continue;
        }
        if (!QZone_Config.Dev.Maps.TxKey) {
            // 没有API Key的，跳过
            indicator.addSkip(item);
            continue;
        }
        await API.Common.toTxLbs(item.lbs.pos_y, item.lbs.pos_x).then(lbsInfo => {
            if (lbsInfo.status === 0) {
                item.lbs.pos_y = lbsInfo.locations[0].lat;
                item.lbs.pos_x = lbsInfo.locations[0].lng;
            }
        }).catch(e => {
            console.error('转换微信GPS坐标到腾讯火星系坐标异常', item, e);
        });

        await API.Common.getLbsInfo(item.lbs.pos_y, item.lbs.pos_x).then(lbsInfo => {
            if (lbsInfo.status === 0) {
                item.custom_lbsInfo = lbsInfo.result;
                item.lbs.idname = item.custom_lbsInfo.formatted_addresses.recommend;
                item.lbs.name = item.custom_lbsInfo.address;
            }
            indicator.addSuccess(item);
        }).catch(e => {
            console.error('请求坐标信息异常', item, e);
            indicator.addFailed(item);
        });

        await API.Utils.sleep(500);
    }

    // 完成
    indicator.complete();
  },

  /**
   * 添加下载表情任务（迁移自 modules/messages.js addDownloadEmoticonTasks）
   * @param {Message} item
   */
  addDownloadEmoticonTasks(item) {
    if (API.Common.isQzoneUrl() || !API.Common.isNewItem(item)) {
        // QQ空间外链或已备份项，跳过
        return;
    }

    // 说说作者
    API.Common.formatContent(item.name, "HTML", false, false, false, true, false);
    // 说说原文
    API.Common.formatContent(item, "HTML", false, false, false, true, false);

    // 转发说说原文
    item.rt_tid && API.Common.formatContent(item, "HTML", true, false, false, true, false);
    // 转发说说原文作者
    item.rt_tid && API.Common.formatContent(item.rt_uinname, "HTML", true, false, false, true, false);

    // 添加评论的表情下载任务
    API.Common.addCommentEmoticonDownloadTasks(item);

  },
};
