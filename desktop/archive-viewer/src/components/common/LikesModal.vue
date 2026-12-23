<template>
  <ModalDialog
    v-model="visible"
    :title="titleText"
    kicker="Likes"
    size="sm"
    @close="$emit('close')"
  >
    <div v-if="loading" class="loading-tip">加载中…</div>
    <div v-else-if="!likes.length" class="empty-tip">暂无点赞</div>
    <ul v-else ref="likesListRef" class="likes-list">
      <li v-for="(item, i) in likes" :key="itemKey(item, i)" class="like-item">
        <div class="like-avatar">
          <img
            v-if="avatarUrl(item)"
            :src="avatarUrl(item)"
            :alt="displayName(item)"
            loading="lazy"
            @error="onAvatarError"
          />
          <span v-else class="like-avatar-placeholder">{{ (displayName(item) || '?')[0] }}</span>
        </div>
        <div class="like-info">
          <span class="like-name">{{ displayName(item) }}</span>
          <span v-if="item.uin" class="like-uin">№ {{ item.uin }}</span>
        </div>
      </li>
    </ul>
    <template #footer>
      <span class="meta">共 {{ likes.length }} 人</span>
    </template>
  </ModalDialog>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import ModalDialog from './ModalDialog.vue'
import { buildQzoneAvatarUrl } from '@/utils/formatContent'
import { personAvatarUrl, personName } from '@/utils/people'
import type { Person } from '@/types'

const props = withDefaults(defineProps<{
  modelValue: boolean
  likes: Person[]
  loading?: boolean
  count?: number
}>(), {
  loading: false
})

const emit = defineEmits<{ 'update:modelValue': [boolean]; close: [] }>()

const visible = computed({
  get: () => props.modelValue,
  set: v => emit('update:modelValue', v)
})

const titleText = computed(() => {
  const c = props.count ?? props.likes.length
  return `点赞列表 · ${c}`
})

function displayName(item: Person): string {
  return personName(item, '匿名')
}

function avatarUrl(item: Person): string {
  return personAvatarUrl(item)
}

function onAvatarError(e: Event) {
  const img = e.target as HTMLImageElement
  if (!img.dataset.uin) return
  if (img.src.includes('qlogo')) {
    img.style.display = 'none'
    return
  }
  img.src = buildQzoneAvatarUrl(img.dataset.uin)
}

function itemKey(item: Person, i: number): string {
  return item.uin ? String(item.uin) : `k${i}`
}
</script>

<style scoped>
.likes-list {
  list-style: none;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
  gap: var(--sp-2);
}

.like-item {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
  padding: var(--sp-2);
  border: var(--rule-dot);
  background: rgba(255, 255, 255, 0.2);
  transition: background 0.15s;
}

.like-item:hover {
  background: rgba(255, 255, 255, 0.4);
}

.like-avatar {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  border: var(--rule);
  overflow: hidden;
  flex-shrink: 0;
  background: var(--paper-3);
  display: flex;
  align-items: center;
  justify-content: center;
}

.like-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.like-avatar-placeholder {
  font-family: var(--font-display);
  font-size: 0.85rem;
  color: var(--ink-2);
}

.like-info {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.like-name {
  font-family: var(--font-serif-cn);
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.like-uin {
  font-family: var(--font-mono);
  font-size: 0.65rem;
  color: var(--ink-3);
}

.loading-tip,
.empty-tip {
  padding: var(--sp-5);
  text-align: center;
  font-family: var(--font-mono);
  font-size: 0.8rem;
  color: var(--ink-3);
}
</style>
