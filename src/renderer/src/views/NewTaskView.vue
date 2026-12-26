<script setup lang="ts">
/**
 * 新建任务视图（v4.6）：三步向导（备份谁 → 选内容 → 位置与确认）→ 进行中 → 结果
 * 进行中/结果面板复用全局 backup store 状态，路由切换不中断任务
 */
import { ref, computed, onMounted } from 'vue';
import { storeToRefs } from 'pinia';
import { useRouter } from 'vue-router';
import { NSteps, NStep, NButton, NInput, NAlert } from 'naive-ui';
import { useAuthStore } from '../stores/auth';
import { useConfigStore, MODULE_META, MODULE_KEYS, getPath } from '../stores/config';
import { useBackupStore } from '../stores/backup';
import { useTargetStore } from '../stores/target';
import { BACKUP_ACCESS_NOTICE } from '../utils/access-copy';
import TargetPicker from '../components/task/TargetPicker.vue';
import EmoticonText from '../components/common/EmoticonText.vue';
import ContentPicker from '../components/task/ContentPicker.vue';
import RunningPanel from '../components/task/RunningPanel.vue';
import ResultPanel from '../components/task/ResultPanel.vue';

const router = useRouter();
const { auth, login, ensureProfile } = useAuthStore();
const cfg = useConfigStore();
const { selectedCount, selectedModules, targetDir, settings } = storeToRefs(cfg);
const bk = useBackupStore();
const { busy, lastResult } = storeToRefs(bk);
const { startBackup, resetResult, pushLog } = bk;
const target = useTargetStore();

/* ============ 数据量参考（同一备份目标的上次记录） ============ */
type HistoryEntryLite = {
  moduleCounts?: Record<string, number>;
  size?: number;
  total?: number;
  target?: { uin?: string; nickname?: string };
};
const history = ref<HistoryEntryLite[]>([]);
onMounted(async () => {
  // §A：已登录但昵称缺失时后台重试补齐（本人卡片/问候语自动更新）
  ensureProfile();
  try {
    const r = await window.api.backup.getHistory();
    history.value = r?.history || [];
  } catch (e) {
    console.warn('读取备份历史失败', e);
  }
});

/** 当前备份目标标识：本人 = ''，好友 = uin（与历史记录的 target.uin 口径一致） */
const currentTargetKey = computed(() => String(target.effectiveUin || ''));

/**
 * v4.7 修复（反馈 ③④）：数据量参考只取**同一个 QQ** 的上次记录。
 * 此前无条件取历史第一条，导致备份不同好友时也显示上一个好友的条数，容易误导。
 */
const lastSameTarget = computed<HistoryEntryLite | null>(() => {
  const key = currentTargetKey.value;
  return history.value.find((h) => String(h.target?.uin || '') === key) || null;
});
const estimates = computed(() => lastSameTarget.value?.moduleCounts || {});
const lastSize = computed(() => lastSameTarget.value?.size || 0);
const lastTotal = computed(() => lastSameTarget.value?.total || 0);

/**
 * 备份方式文案（v4.7 反馈 ④）：优先反映「本次备份方式」的选择，
 * 未选择（按设置）时回落到各模块自己的增量配置。
 */
const MODE_LABEL: Record<string, string> = {
  Full: '全量备份（本次从头备份）',
  Last: '只备份新增内容（上次之后）',
  Custom: '按自定义时间备份',
};
const isIncremental = computed(() => {
  if (cfg.backupMode !== 'default') return cfg.backupMode === 'Last' || cfg.backupMode === 'Custom';
  const first = selectedModules.value.find((m) => MODULE_KEYS.includes(m));
  if (!first) return false;
  return getPath(settings.value[first], 'IncrementType') === 'Last';
});
const backupModeLabel = computed(
  () => MODE_LABEL[cfg.backupMode] || (isIncremental.value ? '只备份新增内容（上次之后）' : '全量备份')
);

/* ============ 向导状态 ============ */
const step = ref(1);
const starting = ref(false);

/** 向导有效状态：他人模式必须完成校验 */
const targetValid = computed(() => target.mode === 'self' || !!target.profile);

function canNext() {
  if (step.value === 1) return targetValid.value;
  if (step.value === 2) return selectedCount.value > 0;
  return true;
}

async function doStart() {
  if (!auth.loggedIn) {
    pushLog('warn', '请先扫码登录 QQ 空间再开始备份');
    return;
  }
  starting.value = true;
  try {
    await startBackup(
      target.effectiveUin,
      target.profile?.nickname || (target.mode === 'self' ? auth.nickname : '')
    );
  } finally {
    starting.value = false;
  }
}

function onAgain() {
  resetResult();
  target.reset();
  step.value = 1;
}

function onHome() {
  resetResult();
  target.reset();
  router.push('/');
}

function fmtSize(n: number) {
  if (!n) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

function pickDir() {
  cfg.pickDir();
}
</script>

<template>
  <section class="new-task">
    <!-- 进行中（含收尾阶段：引擎已采集完、等待媒体下载落盘/统计归档） -->
    <RunningPanel v-if="busy || bk.finalizingActive" />

    <!-- 结果 -->
    <ResultPanel
      v-else-if="lastResult"
      :result="lastResult"
      :elapsed="bk.elapsedSec"
      @again="onAgain"
      @home="onHome"
    />

    <!-- 向导 -->
    <template v-else>
      <div class="page-head nt-head">
        <div class="page-head-main">
          <h2 class="page-title">
            新建备份任务
          </h2>
          <p class="page-sub">
            {{ target.mode === 'other' ? '备份好友空间的公开内容' : '把你的空间记忆保存到本地' }}
          </p>
        </div>
      </div>

      <NSteps
        :current="step"
        size="small"
        class="nt-steps"
      >
        <NStep title="备份谁的空间" />
        <NStep title="选择内容" />
        <NStep title="保存位置" />
      </NSteps>

      <div class="nt-card">
        <!-- 第①步：目标 -->
        <template v-if="step === 1">
          <TargetPicker />
        </template>

        <!-- 第②步：内容 -->
        <template v-else-if="step === 2">
          <ContentPicker :estimates="estimates" />
        </template>

        <!-- 第③步：位置与确认 -->
        <template v-else>
          <div class="loc-block">
            <h4>保存到哪里？</h4>
            <div class="loc-row">
              <NInput
                :value="targetDir"
                readonly
                placeholder="尚未选择文件夹"
                class="loc-input"
              />
              <NButton @click="pickDir">
                选择文件夹
              </NButton>
            </div>
          </div>

          <div class="confirm-block">
            <h4>确认备份</h4>
            <div class="c-row">
              <span class="c-k">备份目标</span>
              <span class="c-v">
                <template v-if="target.isOtherUser">
                  他人空间（<EmoticonText
                    v-if="target.profile?.nickname"
                    :text="target.profile.nickname"
                    :size="15"
                  />{{ target.profile?.nickname ? ' · ' : '' }}QQ {{ target.profile?.uin }}）的公开内容
                </template>
                <template v-else>我的空间（{{ auth.qqNumber || '未登录' }}）</template>
              </span>
            </div>
            <div class="c-row">
              <span class="c-k">备份内容</span>
              <span class="c-v">共 {{ selectedCount }} 项：{{ selectedModules.map((m) => MODULE_META[m].label).join('、') }}</span>
            </div>
            <div class="c-row">
              <span class="c-k">备份方式</span>
              <span class="c-v">{{ backupModeLabel }}</span>
            </div>
            <div
              v-if="lastTotal || lastSize"
              class="c-row"
            >
              <span class="c-k">数据量参考</span>
              <span class="c-v">
                {{ lastTotal ? lastTotal.toLocaleString() + ' 条' : '' }}
                {{ lastTotal && lastSize ? ' · ' : '' }}
                {{ lastSize ? fmtSize(lastSize) : '' }}
                <span class="c-hint">（按该目标上次备份估算）</span>
              </span>
            </div>
          </div>

          <NAlert
            v-if="target.isOtherUser"
            type="warning"
            :show-icon="true"
          >
            备份目标：他人空间（QQ {{ target.profile?.uin }}）的公开内容。{{ BACKUP_ACCESS_NOTICE }}
          </NAlert>

          <NAlert
            v-if="!auth.loggedIn"
            type="info"
            :show-icon="true"
          >
            <div class="login-row">
              <span>备份前需要先登录你的 QQ 空间。</span>
              <NButton
                size="small"
                type="primary"
                @click="login"
              >
                去扫码登录
              </NButton>
            </div>
          </NAlert>
        </template>

        <!-- 底部导航 -->
        <div class="nt-nav">
          <NButton
            v-if="step > 1"
            quaternary
            @click="step--"
          >
            上一步
          </NButton>
          <span class="flex1" />
          <NButton
            v-if="step < 3"
            type="primary"
            :disabled="!canNext()"
            @click="step++"
          >
            下一步
          </NButton>
          <NButton
            v-else
            type="primary"
            size="large"
            :loading="starting"
            :disabled="!auth.loggedIn || !targetDir || starting"
            @click="doStart"
          >
            开始备份
          </NButton>
        </div>
      </div>
    </template>
  </section>
</template>

<style scoped>
.new-task {
  display: flex;
  flex-direction: column;
  gap: var(--sp-3);
}
.nt-head {
  margin-bottom: var(--sp-half);
}
.nt-steps {
  padding: var(--sp-half) var(--sp-half) 0;
}
.nt-card {
  display: flex;
  flex-direction: column;
  gap: var(--sp-3);
  padding: var(--sp-3);
  border-radius: var(--radius);
  background: var(--surface);
  border: var(--line-1);
}
.loc-block h4,
.confirm-block h4 {
  margin: 0 0 var(--sp-1);
  font-family: var(--font-display);
  font-size: var(--fs-h2);
  font-weight: 600;
  color: var(--ink);
}
.loc-row {
  display: flex;
  gap: var(--sp-1);
}
.loc-input {
  flex: 1;
}
.loc-input :deep(input) {
  font-family: var(--mono-font);
  font-size: var(--fs-small);
}
.confirm-block {
  display: flex;
  flex-direction: column;
}
.c-row {
  display: flex;
  align-items: baseline;
  gap: var(--sp-2);
  padding: var(--sp-1) 0;
  border-bottom: var(--line-1);
  font-size: var(--fs-body);
}
.c-row:first-of-type {
  border-top: var(--line-1);
}
.c-k {
  flex-shrink: 0;
  width: 84px;
  font-family: var(--mono-font);
  font-size: var(--fs-meta);
  letter-spacing: 0.04em;
  color: var(--ink-muted);
}
.c-v {
  min-width: 0;
  word-break: break-all;
  color: var(--ink);
}
.c-hint {
  font-size: var(--fs-meta);
  color: var(--ink-muted);
}
.login-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp-2);
}
.nt-nav {
  display: flex;
  align-items: center;
  gap: var(--sp-1);
  padding-top: var(--sp-2);
  border-top: var(--line-1);
}
.flex1 {
  flex: 1;
}
</style>
