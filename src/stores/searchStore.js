import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { SEARCH_HISTORY_MAX_ITEMS, STORAGE_KEYS } from '@/config/constants'
import { readJson, writeJson } from '@/services/storage'
import { ensurePasswordProtection } from '@/services/passwordService'
import { searchMultipleSources } from '@/services/cmsClient'
import { useSourceStore } from './sourceStore'
import { useQualityStore } from './qualityStore'

export const useSearchStore = defineStore('search', () => {
  const query = ref('')
  const loading = ref(false)
  const error = ref('')
  const results = ref([])
  const searchHistory = ref(readJson(STORAGE_KEYS.searchHistory, []))
  const lastQuery = ref('')

  const hasResults = computed(() => results.value.length > 0)

  function persistHistory() {
    writeJson(STORAGE_KEYS.searchHistory, searchHistory.value.slice(0, SEARCH_HISTORY_MAX_ITEMS))
  }

  function pushHistory(keyword) {
    const value = String(keyword || '').trim()
    if (!value) return
    const next = searchHistory.value.filter(item => item !== value)
    next.unshift(value)
    searchHistory.value = next.slice(0, SEARCH_HISTORY_MAX_ITEMS)
    persistHistory()
  }

  function clearHistory() {
    searchHistory.value = []
    persistHistory()
  }

  function clearResults() {
    results.value = []
    error.value = ''
  }

  function resetSearch() {
    query.value = ''
    lastQuery.value = ''
    clearResults()
  }

  async function search(keyword) {
    const value = String(keyword || query.value || '').trim()
    if (!value) {
      clearResults()
      error.value = '请输入搜索关键词'
      return []
    }

    if (!ensurePasswordProtection()) {
      error.value = '需要先完成密码验证'
      return []
    }

    const sourceStore = useSourceStore()
    const activeSources = sourceStore.selectedSourceRefs
    if (!activeSources.length) {
      clearResults()
      error.value = '还没有启用任何数据源，请先在设置中勾选内置源或添加自定义 API'
      return []
    }

    loading.value = true
    error.value = ''
    lastQuery.value = value
    query.value = value

    try {
      const customApis = sourceStore.customApis
      const data = await searchMultipleSources(activeSources, value, customApis)
      results.value = data
      // 画质探测走后台，不阻塞搜索结果展示；失败只影响徽章
      useQualityStore().probeResults(data)
      if (data.length === 0) {
        error.value = ''
      }
      pushHistory(value)
      return data
    } catch (err) {
      console.error(err)
      error.value = err?.message || '搜索失败，请检查本地代理是否正常运行'
      results.value = []
      return []
    } finally {
      loading.value = false
    }
  }

  function setQuery(value) {
    query.value = value
  }

  return {
    query,
    loading,
    error,
    results,
    searchHistory,
    lastQuery,
    hasResults,
    search,
    setQuery,
    pushHistory,
    clearHistory,
    clearResults,
    resetSearch,
  }
})
