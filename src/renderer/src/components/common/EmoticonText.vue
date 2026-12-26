<script setup lang="ts">
/**
 * QQ 空间昵称/文本的表情渲染（v4.7 反馈 ②）
 *
 * QZone 昵称与内容里的表情是 `[em]e327806[/em]` 这类代码，界面上必须转成图片，
 * 否则用户看到的就是原始代码。取图链（v5.6 瘦身：去掉渲染层第二份表情文件）：
 *   1. 主进程内联 data URL（IPC emoticons:get）—— 唯一的内置表情来源（assets/emoticons），
 *      不依赖 URL 解析/协议/网络，也不再往 renderer/public 复制 543 个文件
 *   2. 腾讯 CDN（内置库未收录、或 IPC 不可用/返回空时的兜底）
 * 全部失败才显示原始代码文本（不出破图）。
 *
 * 安全性：文本一律转义，只有我们自己生成的 <img> 参与渲染，避免昵称注入 HTML。
 * 缓存：id → 可用 src 记在组件级 ref 里，切换页面/重渲染不重复请求。
 */
import { computed, ref, watch } from 'vue';

const props = withDefaults(
  defineProps<{
    /** 原始文本（可能含 [em]e123[/em]） */
    text?: string | null;
    /** 表情渲染尺寸（px） */
    size?: number;
  }>(),
  { text: '', size: 16 }
);

/** id → 已解析的图片 src（data URL 或 CDN URL） */
const resolved = ref<Record<number, string>>({});
/** 正在请求的 id（避免并发重复 IPC） */
const loading = new Set<number>();

function cdnUrl(id: number): string {
  return `https://qzonestyle.gtimg.cn/qzone/em/e${id}.gif`;
}

function setResolved(id: number, src: string) {
  resolved.value = { ...resolved.value, [id]: src };
}

/** 需要渲染的表情 id 列表 */
const emIds = computed<number[]>(() => {
  const raw = String(props.text ?? '');
  const ids: number[] = [];
  const re = /\[em\]e(\d+)\[\/em\]/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw)) !== null) ids.push(Number(m[1]));
  return ids;
});

/** 通过主进程内联取图（唯一内置表情路径），失败回落 CDN */
function loadEmoticon(id: number) {
  if (resolved.value[id] || loading.has(id)) return;
  if (typeof window === 'undefined' || !window.api?.emoticons?.get) {
    setResolved(id, cdnUrl(id));
    return;
  }
  loading.add(id);
  void (async () => {
    try {
      const r = await window.api.emoticons.get(id);
      setResolved(id, r?.dataUrl || cdnUrl(id));
    } catch (e) {
      console.warn('[EmoticonText] 内联取表情失败', id, e);
      setResolved(id, cdnUrl(id));
    } finally {
      loading.delete(id);
    }
  })();
}

/** 有表情就预取（组件挂载/文本变化时），避免首次渲染闪烁 */
watch(
  emIds,
  (ids) => {
    for (const id of ids) loadEmoticon(id);
  },
  { immediate: true }
);

/** 该 id 当前应显示的图（未就绪返回空串 → 由模板决定是否隐藏） */
function srcOf(id: number): string {
  return resolved.value[id] || '';
}

type Part = { type: 'text'; value: string } | { type: 'em'; id: number; alt: string; src: string };

/** 解析 `[em]e123[/em]`：其余内容作为文本段（渲染时由 Vue 转义） */
const parts = computed<Part[]>(() => {
  const raw = String(props.text ?? '');
  const out: Part[] = [];
  const re = /\[em\]e(\d+)\[\/em\]/gi;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw)) !== null) {
    if (m.index > last) out.push({ type: 'text', value: raw.slice(last, m.index) });
    const id = Number(m[1]);
    out.push({ type: 'em', id, alt: m[0], src: srcOf(id) });
    last = m.index + m[0].length;
  }
  if (last < raw.length) out.push({ type: 'text', value: raw.slice(last) });
  return out;
});

/**
 * 图片加载失败的处理链：
 *   data URL 失败 → CDN → 仍失败 → 显示原始代码
 */
function onImgError(e: Event) {
  const img = e.target as HTMLImageElement;
  const id = Number(img.dataset.id || '0');
  const alt = img.dataset.alt || '';
  const src = img.getAttribute('src') || '';

  if (src.startsWith('data:')) {
    // 内联图失败（极少见）：回落 CDN
    setResolved(id, cdnUrl(id));
    img.style.display = 'none';
    return;
  }
  // 已是 CDN 仍失败 → 显示原始代码，避免破图
  const span = document.createElement('span');
  span.className = 'em-fallback';
  span.textContent = alt;
  img.replaceWith(span);
}
</script>

<template>
  <span class="em-text">
    <template
      v-for="(p, i) in parts"
      :key="i"
    >
      <span v-if="p.type === 'text'">{{ p.value }}</span>
      <img
        v-else-if="p.src"
        class="em-img"
        :src="p.src"
        :data-alt="p.alt"
        :data-id="p.id"
        :alt="p.alt"
        :style="{ width: size + 'px', height: size + 'px' }"
        loading="lazy"
        referrerpolicy="no-referrer"
        @error="onImgError"
      >
      <!-- 尚未取到图：先不显示任何东西（避免闪出原始代码） -->
      <span
        v-else
        class="em-pending"
        :style="{ width: size + 'px', height: size + 'px' }"
      />
    </template>
  </span>
</template>

<style scoped>
.em-text {
  display: inline;
}
.em-img {
  display: inline-block;
  vertical-align: -0.18em;
  margin: 0 1px;
}
.em-pending {
  display: inline-block;
  vertical-align: -0.18em;
}
.em-fallback {
  opacity: 0.7;
}
</style>
