import { useSearchStore } from '@/stores/searchStore'

/**
 * 首页搜索用组合式函数：包在 store 上，暴露给组件用的最小接口
 * （HomeView 目前直接使用 searchStore，本文件保留给后续需要脱离组件复用搜索逻辑的场景）
 */
export function useSearch() {
  const searchStore = useSearchStore()

  function submit(keyword) {
    return searchStore.search(keyword ?? searchStore.query)
  }

  function useHistoryKeyword(keyword) {
    searchStore.setQuery(keyword)
    return searchStore.search(keyword)
  }

  return {
    searchStore,
    submit,
    useHistoryKeyword,
  }
}
