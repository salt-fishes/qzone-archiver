<script setup lang="ts">
/**
 * 向导第①步：选择备份目标（v4.6 他人模式）
 * 我的空间 / 访问空间 两个入口；他人模式 = QQ 号输入 + 好友远程搜索 + 空间可访问性校验
 */
import { computed, h, ref } from 'vue';
import { NInput, NSelect, NButton, NAlert, NSpin } from 'naive-ui';
import type { SelectOption } from 'naive-ui';
import { useTargetStore } from '../../stores/target';
import { useAuthStore } from '../../stores/auth';
import { VALIDATE_HELP_TEXT, BACKUP_ACCESS_NOTICE } from '../../utils/access-copy';
import EmoticonText from '../common/EmoticonText.vue';
import TargetAvatar from '../common/TargetAvatar.vue';
import QZoneFields from '../../../../shared/qzone-fields.cjs';

const target = useTargetStore();
const { auth } = useAuthStore();

const TYPE_SELF = 'M8 10V7a4 4 0 0 1 8 0v3 M5 10h14v10H5V10Z M10 14h4';
const TYPE_OTHER = 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z M3 20c0-3 2.7-5 6-5s6 2 6 5 M16 8a3 3 0 1 0 0-6 M21 20c0-2.4-1.6-4.3-4-4.8';

const OPTIONS = [
  { key: 'self', title: '我的空间', desc: '备份登录账号的全部内容，包括日记、收藏等私密内容', icon: TYPE_SELF },
  { key: 'other', title: '访问空间', desc: '输入任意 QQ 号（好友可从列表选择），备份其公开的说说、相册、日志等内容；非好友仅能备份公开内容', icon: TYPE_OTHER },
] as const;

const manualUin = ref('');

/** v5.2 N3：显示名 = 备注（昵称）——统一走共享 QZoneFields（与查看器/主进程同一规则） */
function friendDisplayName(f: { remark?: string; nickname?: string }): string {
  return QZoneFields.friendDisplayName(f, { combined: true, fallback: '好友' });
}

const friendOptions = computed(() =>
  target.friends.map((f) => ({
    label: `${friendDisplayName(f)}（${f.uin}）`,
    name: friendDisplayName(f),
    value: f.uin,
    remark: f.remark,
    nickname: f.nickname,
    searchField: f.searchField,
  }))
);

/**
 * v5.2 N3：自定义过滤——NSelect 默认只匹配 label 文本，按昵称（尤其拼音/缩写）搜不到。
 * 匹配范围：QQ 号 + label + 昵称 + 接口原生 searchField（"QQ号 备注 昵称 拼音 缩写"）。
 */
function filterFriendOption(pattern: string, option: SelectOption) {
  const q = pattern.trim().toLowerCase();
  if (!q) return true;
  const hay = [
    String(option.value ?? ''),
    String(option.label ?? ''),
    String(option.nickname ?? ''),
    String(option.searchField ?? ''),
  ]
    .join(' ')
    .toLowerCase();
  return hay.includes(q);
}

/**
 * 下拉选项里的昵称同样要把 `[em]e123[/em]` 渲染成图片（v4.7.5）：
 * NSelect 的 options.label 是纯字符串，必须用 render-label 才能塞组件。
 */
function renderFriendLabel(option: SelectOption) {
  const name = String(option.name || option.remark || option.nickname || '好友');
  return [
    h(EmoticonText, { text: name, size: 15 }),
    h('span', { class: 'fo-uin' }, `（${String(option.value ?? '')}）`),
  ];
}

const friendPlaceholder = computed(() =>
  target.friends.length
    ? `或从好友列表选择（${target.friends.length} 位好友，备注 / 昵称 / QQ 号 / 拼音搜索）`
    : '或从好友列表选择（备注 / 昵称 / QQ 号 / 拼音搜索）'
);

/** 显示中的目标 QQ 号（输入框 / 下拉选中同步） */
const draftUin = computed({
  get: () => target.inputUin || manualUin.value,
  set: (v: string) => {
    manualUin.value = v;
    target.inputUin = QZoneFields.cleanUin(v);
    target.profile = null;
    target.validateError = '';
  },
});

function pick(uin: string) {
  target.pickFriend(uin);
  manualUin.value = uin;
}

async function doValidate() {
  await target.validate();
}
</script>

<template>
  <div class="target-picker">
    <div class="type-cards">
      <button
        v-for="o in OPTIONS"
        :key="o.key"
        class="type-card"
        :class="{ active: target.mode === o.key }"
        @click="target.setMode(o.key)"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.6"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path :d="o.icon" />
        </svg>
        <span class="tc-title">{{ o.title }}</span>
        <span class="tc-desc">{{ o.desc }}</span>
      </button>
    </div>

    <!-- 他人模式：QQ 号输入 + 好友搜索 + 校验 -->
    <template v-if="target.mode === 'other'">
      <NAlert
        v-if="!target.profile"
        type="warning"
        :show-icon="true"
        class="val-alert"
      >
        请输入或选择好友 QQ 号后，先点击「校验」确认对方空间可以访问；校验通过后才能进入下一步。
      </NAlert>
      <div class="other-form">
        <div class="form-row">
          <NInput
            v-model:value="draftUin"
            placeholder="输入好友 QQ 号"
            size="large"
            :maxlength="12"
            :disabled="target.validating"
            class="uin-input"
          />
          <NButton
            type="primary"
            size="large"
            :loading="target.validating"
            @click="doValidate"
          >
            校验
          </NButton>
        </div>

        <!-- §G：判定依据与留痕口径常驻可见（单一来源 access-copy.ts，2026-09-19 实测确认校验不留痕） -->
        <p class="validate-help">
          {{ VALIDATE_HELP_TEXT }}
        </p>

        <div class="form-row">
          <NSelect
            filterable
            clearable
            :options="friendOptions"
            :filter="filterFriendOption"
            :loading="target.friendsLoading"
            :value="target.inputUin || null"
            :placeholder="friendPlaceholder"
            :render-label="renderFriendLabel"
            size="large"
            @update:value="(v: string | null) => v && pick(v)"
          >
            <template #empty>
              {{ target.friendsLoading ? '正在加载好友列表…' : '没有可选好友' }}
            </template>
          </NSelect>
        </div>

        <!-- 好友列表加载失败/为空：原因可见 + 一键重试 -->
        <div
          v-if="target.friendsError && !target.friendsLoading"
          class="friends-state"
        >
          <span class="fs-text">{{ target.friendsError }}</span>
          <NButton
            size="tiny"
            quaternary
            type="primary"
            @click="target.loadFriends(true)"
          >
            重新加载
          </NButton>
        </div>

        <NAlert
          v-if="target.validateError"
          type="error"
          :show-icon="true"
          class="val-alert"
        >
          {{ target.validateError }}
        </NAlert>

        <NSpin :show="target.validating">
          <div
            v-if="target.profile"
            class="profile-card"
          >
            <TargetAvatar
              :uin="target.profile.uin"
              :label="target.profile.nickname"
              :size="44"
            />
            <div class="pc-info">
              <div class="pc-name">
                <EmoticonText
                  v-if="target.profile.nickname"
                  :text="target.profile.nickname"
                  :size="16"
                />
                <template v-else>
                  {{ target.profile.uin }}
                </template>
                <NTag
                  v-if="target.profile.isOwner"
                  size="tiny"
                  :bordered="false"
                >
                  这就是你
                </NTag>
              </div>
              <div class="pc-uin">
                QQ {{ target.profile.uin }} · 空间可访问
              </div>
              <div
                v-if="target.profile.notice"
                class="pc-notice"
              >
                {{ target.profile.notice }}
              </div>
            </div>
          </div>
        </NSpin>

        <NAlert
          type="warning"
          :show-icon="true"
          class="val-alert"
        >
          {{ BACKUP_ACCESS_NOTICE }}
        </NAlert>
      </div>
    </template>

    <!-- 本人模式：显示登录账号卡片（§A：无昵称时主行 QQ 号、副行只写「已登录」，不再两行 QQ 号） -->
    <div
      v-else
      class="profile-card self"
    >
      <TargetAvatar
        :uin="auth.qqNumber"
        :label="auth.nickname || auth.qqNumber"
        :size="44"
      />
      <div class="pc-info">
        <div class="pc-name">
          <EmoticonText
            v-if="auth.nickname"
            :text="auth.nickname"
            :size="16"
          />
          <template v-else-if="auth.loggedIn">
            QQ {{ auth.qqNumber || '—' }}
          </template>
          <template v-else>
            未登录
          </template>
        </div>
        <div class="pc-uin">
          {{ !auth.loggedIn ? '请先在顶栏扫码登录' : auth.nickname ? `QQ ${auth.qqNumber} · 已登录` : '已登录' }}
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.target-picker {
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
}
.type-cards {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--sp-2);
}
@media (max-width: 1100px) {
  .type-cards {
    grid-template-columns: 1fr;
  }
}
.type-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--sp-half);
  padding: var(--sp-2);
  border-radius: var(--radius);
  border: var(--line-1);
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: border-color var(--dur-1) var(--ease-out), background var(--dur-1) var(--ease-out);
}
.type-card:hover {
  border-color: var(--ink-muted);
  background: var(--ink-soft);
}
.type-card.active {
  border-color: var(--vermilion);
  background: var(--vermilion-soft);
  box-shadow: inset 3px 0 0 var(--vermilion);
}
.type-card svg {
  width: 22px;
  height: 22px;
  color: var(--vermilion);
  margin-bottom: var(--sp-half);
}
.tc-title {
  font-family: var(--font-display);
  font-size: var(--fs-h2);
  font-weight: 600;
}
.tc-desc {
  font-size: var(--fs-small);
  line-height: 1.75;
  color: var(--ink-muted);
}
.other-form {
  display: flex;
  flex-direction: column;
  gap: var(--sp-1);
}
.form-row {
  display: flex;
  gap: var(--sp-1);
}
.form-row > :first-child {
  flex: 1;
  min-width: 0;
}
.uin-input :deep(input) {
  font-family: var(--mono-font);
}
.friends-state {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp-1);
  padding: var(--sp-1) var(--sp-2);
  border: 1px solid var(--gold-line);
  border-radius: var(--radius);
  background: var(--gold-soft);
  font-size: var(--fs-small);
  color: var(--gold-ink);
}
.fs-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.val-alert {
  --n-padding: 10px 14px;
}
.validate-help {
  margin: 0;
  font-size: var(--fs-small);
  line-height: 1.75;
  color: var(--ink-muted);
}
.profile-card {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
  padding: var(--sp-2);
  border-radius: var(--radius);
  border: var(--line-1);
  background: var(--surface);
}
.profile-card.self {
  border-style: dashed;
}
.pc-name {
  display: flex;
  align-items: center;
  gap: var(--sp-1);
  font-size: var(--fs-h2);
  font-weight: 600;
}
.pc-uin {
  margin-top: 2px;
  font-family: var(--mono-font);
  font-size: var(--fs-meta);
  color: var(--ink-muted);
}
.pc-notice {
  margin-top: var(--sp-half);
  font-size: var(--fs-small);
  color: var(--gold-ink);
}
</style>
