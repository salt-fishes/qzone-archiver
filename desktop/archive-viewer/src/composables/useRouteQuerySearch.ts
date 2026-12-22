import { ref, watch, type Ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'

/**
 * 搜索词 ↔ URL query.q 双向同步
 *
 * 各列表页原本各自复制两份 watch；抽出后统一延迟策略由 Masthead 输入框负责，
 * 这里只做路由 query 与本地搜索 ref 的同步（外部链接 ?q=xx 与前进/后退也生效）。
 */
export function useQuerySync(query: Ref<string>): void {
  const route = useRoute()
  const router = useRouter()

  watch(() => route.query.q, (q) => {
    const next = String(q || '')
    if (next !== query.value) query.value = next
  }, { immediate: true })

  watch(query, (v) => {
    const q = (v || '').trim()
    if (String(route.query.q || '') === q) return
    const next = { ...route.query }
    if (q) next.q = q
    else delete next.q
    router.replace({ query: next })
  })
}

/** 列表页常用：创建搜索词 ref 并接入 URL query 同步 */
export function useRouteQuerySearch(): Ref<string> {
  const query = ref('')
  useQuerySync(query)
  return query
}
