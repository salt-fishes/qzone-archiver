/**
 * 字段统一静态守卫（v5.6）：
 * 头像 URL / UIN 清洗 / 好友展示名 / 作者名必须走共享 QZoneFields，
 * 禁止重新在各模块内拷贝表达式或硬编码 qlogo 规则。
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');

describe('字段统一守卫', () => {
  it('共享 QZoneFields 提供完整统一 API', () => {
    const shared = read('src/shared/qzone-fields.cjs');
    for (const fn of [
      'cleanUin',
      'fallbackAvatar',
      'qzoneAvatarUrl',
      'avatarUrlCandidates',
      'personName',
      'personUin',
      'friendNickname',
      'friendRemark',
      'friendDisplayName',
      'commentAuthor',
      'normalizeUserProfile',
    ]) {
      expect(shared, `缺少 ${fn}`).toContain(fn);
    }
  });

  it('头像 URL 规则只在共享模块实现', () => {
    const engineCommon = read('src/engine/api/common.js');
    expect(engineCommon).toContain('window.QZoneFields.qzoneAvatarUrl');
    expect(engineCommon).not.toContain('https://qlogo{host}.store.qq.com/qzone/');

    const viewerFormat = read('archive-viewer/src/utils/formatContent.ts');
    expect(viewerFormat).toContain('QZoneFields.qzoneAvatarUrl');
    expect(viewerFormat).not.toContain('qlogo${host}.store.qq.com');

    const avatarStore = read('src/main/services/avatar-store.js');
    expect(avatarStore).toContain('QZoneFields.avatarUrlCandidates');
    expect(avatarStore).not.toContain('qlogo1.store.qq.com/qzone/');
    expect(avatarStore).not.toContain('nk=${u}');

    const migrator = read('src/main/services/archive-migrator.mjs');
    expect(migrator).toContain('QZoneFields');
    const cliMigrator = read('scripts/migrate-archive-fields.mjs');
    expect(cliMigrator).toContain('archive-migrator.mjs');
  });

  it('主进程/渲染层/引擎不再各自清洗 UIN 数字', () => {
    const files = [
      'src/main/ipc/auth.js',
      'src/main/ipc/backup.js',
      'src/main/services/avatar-store.js',
      'src/renderer/src/stores/target.ts',
      'src/renderer/src/stores/avatars.ts',
      'src/renderer/src/components/task/TargetPicker.vue',
      'src/engine/tasks/orchestrator.js',
    ];
    for (const file of files) {
      const src = read(file);
      expect(src, file).toContain('cleanUin');
      expect(src, file).not.toContain("replace(/\\D/g, '')");
    }
  });

  it('作者/好友展示名统一走共享 helper', () => {
    expect(read('src/renderer/src/components/task/TargetPicker.vue')).toContain(
      'QZoneFields.friendDisplayName',
    );
    expect(read('archive-viewer/src/components/friend/FriendCard.vue')).toContain(
      'friendDisplayName',
    );
    expect(read('archive-viewer/src/components/friend/FriendDetailModal.vue')).toContain(
      'friendDisplayName',
    );
    expect(read('archive-viewer/src/components/common/CommentsModal.vue')).toContain(
      'commentAuthorName',
    );
    expect(read('archive-viewer/src/components/common/LikesModal.vue')).toContain('personName');
    expect(read('archive-viewer/src/components/board/BoardDetailModal.vue')).toContain('personName');
    expect(read('archive-viewer/src/composables/useAnnualReport.ts')).toContain('friendDisplayName');
    expect(read('archive-viewer/src/composables/useAnnualReport.ts')).toContain('commentAuthor');
    expect(read('src/engine/api/modules/boards.js')).toContain('window.QZoneFields.personName');
    expect(read('src/engine/api/modules/statistics.js')).toContain(
      'window.QZoneFields.personName',
    );
    expect(read('src/engine/api/common.js')).toContain('fields.commentAuthor');
    expect(read('src/engine/collectors/common.js')).toContain('normalizeUserProfile');
    expect(read('src/engine/tasks/orchestrator.js')).toContain('normalizeUserProfile');
  });

  it('查看器详情模态不再各自拼 poster.name / nick 别名链，评论统一走 CommentList', () => {
    const modals = [
      'archive-viewer/src/components/blog/BlogDetailModal.vue',
      'archive-viewer/src/components/diary/DiaryDetailModal.vue',
      'archive-viewer/src/components/video/VideoDetailModal.vue',
      'archive-viewer/src/components/share/ShareDetailModal.vue',
      'archive-viewer/src/components/photo/AlbumDetailModal.vue',
    ];
    for (const file of modals) {
      const src = read(file);
      expect(src, file).toContain('CommentList');
      expect(src, file).not.toContain('c.poster.name || c.poster.id');
      expect(src, file).not.toContain("c.poster?.name || '匿名'");
    }
    const commentList = read('archive-viewer/src/components/common/CommentList.vue');
    expect(commentList).toContain('commentAuthorName');
    expect(commentList).toContain('personAvatarUrl');
  });
});
