<template>
  <ModalDialog
    v-model="visible"
    :title="titleText"
    kicker="Friend"
    size="md"
    @close="handleClose"
  >
    <div v-if="loading" class="loading-tip">正在加载好友详情…</div>
    <div v-else-if="!friend" class="empty-tip">好友数据未找到</div>
    <DetailSheet v-else>
      <!-- 头部：头像 + 主信息 -->
      <div class="detail-head">
        <div class="avatar-wrap">
          <img
            v-if="avatarSrc"
            :src="avatarSrc"
            :alt="displayName"
            class="avatar"
            @error="onAvatarError"
          />
          <span v-else class="avatar avatar-placeholder">{{ avatarFallback }}</span>
        </div>
        <div class="head-info">
          <h3 class="detail-title">{{ displayName }}</h3>
          <p v-if="friend.remark && nickname && friend.remark !== nickname" class="head-sub">
            昵称 · {{ nickname }}
          </p>
          <p class="head-sub head-uin">QQ · {{ friend.uin || index?.uin }}</p>
        </div>
      </div>

      <!-- 元数据栏 -->
      <div class="detail-meta">
        <span class="meta">{{ groupLabel }}</span>
        <span v-if="addTimeText" class="meta">{{ addTimeText }}</span>
        <span v-if="friend.intimacyScore !== undefined && friend.intimacyScore > 0" class="meta meta-tag">
          亲密度 {{ friend.intimacyScore }}
        </span>
        <span v-if="friend.care" class="meta meta-tag meta-tag-care">特别关心</span>
        <span v-if="isDeleted" class="meta meta-tag meta-tag-deleted">已删除</span>
        <span v-else-if="friend.isFriend === false" class="meta meta-tag meta-tag-deleted">非好友</span>
      </div>

      <!-- QQ 主页链接 -->
      <a
        v-if="friend.uin"
        class="detail-link"
        :href="`https://user.qzone.qq.com/${friend.uin}`"
        target="_blank"
        rel="noopener"
      >
        <span class="link-icon">→</span>
        <span class="link-text">访问 QQ 空间主页</span>
      </a>
    </DetailSheet>
  </ModalDialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import ModalDialog from '@/components/common/ModalDialog.vue'
import DetailSheet from '@/components/common/DetailSheet.vue'
import { formatTime } from '@/utils/formatContent'
import { friendDisplayName, friendNickname, personAvatarFallback, personAvatarUrl } from '@/utils/people'
import type { Friend } from '@/types'

const props = withDefaults(defineProps<{
  modelValue: boolean
  friend: Friend | null
  index?: Friend | null
  loading?: boolean
}>(), {
  loading: false
})

const emit = defineEmits<{ 'update:modelValue': [boolean]; close: [] }>()

const visible = computed({
  get: () => props.modelValue,
  set: v => emit('update:modelValue', v)
})

// 主标题：备注名 → 昵称 → QQ 号（统一走共享 QZoneFields.friendDisplayName）
const displayName = computed(() => {
  const f = props.friend
  if (!f) return ''
  return friendDisplayName(f, f.uin ? String(f.uin) : '(未知好友)')
})

// 昵称副行：统一走共享 friendNickname
const nickname = computed(() => {
  const f = props.friend
  return f ? friendNickname(f) : ''
})

const titleText = computed(() => {
  const uin = props.friend?.uin ?? props.index?.uin
  return uin ? `${displayName.value} · ${uin}` : displayName.value
})

// 头像：MediaRef（本地优先 / 远程回退）→ 在线 qlogo → 占位字
const avatarState = ref<'primary' | 'fallback' | 'none'>('primary')

const avatarSrc = computed(() => {
  const f = props.friend
  if (!f || avatarState.value === 'none') return ''
  if (avatarState.value === 'fallback') return personAvatarFallback(f)
  return personAvatarUrl(f)
})

function onAvatarError() {
  const f = props.friend
  if (!f) return
  if (avatarState.value === 'primary') {
    const fallback = personAvatarFallback(f)
    if (fallback && fallback !== personAvatarUrl(f)) {
      avatarState.value = 'fallback'
      return
    }
  }
  avatarState.value = 'none'
}

// 切换好友时重置头像回退状态
watch(() => props.friend, () => {
  avatarState.value = 'primary'
})

// 无头像时的占位字符（取 displayName 首字）
const avatarFallback = computed(() => {
  const n = displayName.value
  return n ? n.charAt(0) : '?'
})

const groupLabel = computed(() => {
  const g = props.friend?.groupName ?? props.index?.groupName ?? ''
  return g ? `分组 · ${g}` : '分组 · (未分组)'
})

// 添加时间：v2 addedAt 为 Unix 秒
const addTimeText = computed(() => {
  const t = props.friend?.addedAt ?? props.index?.addedAt ?? 0
  if (!t || !Number.isFinite(t) || t <= 0) return ''
  const s = formatTime(t)
  return s ? `添加于 ${s.substring(0, 10)}` : ''
})

const isDeleted = computed(() => {
  if (props.friend?.deleted ?? props.index?.deleted) return true
  if (props.friend?.isFriend === false) return false
  return false
})

function handleClose() {
  emit('close')
}
</script>

<style scoped>
.detail-head {
  display: flex;
  align-items: center;
  gap: var(--sp-3);
}

.avatar-wrap {
  flex: none;
}

.avatar {
  display: block;
  width: 72px;
  height: 72px;
  border: var(--line-1);
  background: var(--paper);
  object-fit: cover;
}

.avatar-placeholder {
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: var(--font-serif-cn);
  font-size: 1.6rem;
  color: var(--ink-muted);
}

.head-info {
  flex: 1;
  min-width: 0;
}

.head-sub {
  margin: var(--sp-1) 0 0;
  font-family: var(--font-mono);
  font-size: 0.72rem;
  color: var(--ink-muted);
}

.head-uin {
  color: var(--ink);
}

.detail-link {
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: var(--sp-1);
  padding: var(--sp-1) var(--sp-2);
  border: var(--line-1);
  background: var(--paper);
  color: var(--indigo);
  font-family: var(--font-mono);
  font-size: 0.75rem;
  text-decoration: none;
  transition: border-color var(--dur-1) var(--ease-out), color var(--dur-1) var(--ease-out),
    background var(--dur-1) var(--ease-out);
}

.detail-link:hover {
  border-color: var(--indigo);
  color: var(--indigo);
  background: var(--paper-raised);
}

.link-icon {
  font-size: 0.95rem;
  line-height: 1;
}

@media (max-width: 600px) {
  .detail-head {
    gap: var(--sp-2);
  }
  .avatar {
    width: 56px;
    height: 56px;
  }
}
</style>
