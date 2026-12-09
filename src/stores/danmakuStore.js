import { defineStore } from 'pinia'
import { ref } from 'vue'
import { matchDanmu, fetchDanmuComments, formatDanmuSearchName } from '@/services/danmakuClient'
import { useToast } from '@/composables/useToast'
import { sampleDanmuByDensity } from '@/composables/useDanmakuWindow'
import { isDanmakuPowerSaveEnabled, getDanmakuSampleThreshold } from '@/services/danmakuPowerSave'

const CACHE_LIMIT = 24

/**
 * 省电模式开启时，按当前配置的阈值对整集弹幕做密度抽稀；关闭时原样返回。
 * 抽稀只作用于「输出」，缓存里始终保存未抽稀的原始弹幕，这样用户中途修改
 * 省电阈值或关闭省电后，再从播放历史/手动匹配进入命中缓存时，能按最新设置
 * 重新抽稀，而不是返回上次已被裁剪的条数。
 */
function applyDensitySampling(items) {
  if (!isDanmakuPowerSaveEnabled()) return items
  return sampleDanmuByDensity(items, getDanmakuSampleThreshold())
}

export const useDanmakuStore = defineStore('danmaku', () => {
  const { showToast } = useToast()
  const matches = ref([])
  const matchesHostId = ref(null)
  const loading = ref(false)
  const error = ref('')
  const currentEpisodeId = ref(null)
  const danmuItems = ref([])

  const cache = new Map()

  function titleCacheKey(host, title, episodeIndex) {
    return `${host?.id || host?.baseUrl || 'unknown'}::${formatDanmuSearchName(title, episodeIndex)}`
  }

  function episodeCacheKey(host, episodeId) {
    return `${host?.id || host?.baseUrl || 'unknown'}::episode::${episodeId}`
  }

  function readCache(key) {
    if (!cache.has(key)) return null
    const value = cache.get(key)
    cache.delete(key)
    cache.set(key, value)
    return value
  }

  function writeCache(key, value) {
    if (!key) return
    cache.delete(key)
    cache.set(key, value)
    if (cache.size > CACHE_LIMIT) {
      cache.delete(cache.keys().next().value)
    }
  }

  function clearCurrentDanmaku() {
    currentEpisodeId.value = null
    danmuItems.value = []
  }

  /**
   * 以原始弹幕为输入设置当前剧集弹幕：缓存存原始数据，展示前按当前省电设置抽稀。
   * 返回抽稀后的弹幕，供调用方直接送入播放器。
   */
  function setCurrentDanmaku(episodeId, rawItems) {
    const items = applyDensitySampling(rawItems)
    currentEpisodeId.value = episodeId
    danmuItems.value = items
    return items
  }

  /** 手动搜索：清空上一次的匹配结果与弹幕，按关键词重新匹配 */
  async function search(host, fileName) {
    if (!fileName || !fileName.trim()) {
      error.value = '请输入剧集名称'
      showToast(error.value, 'warning')
      return []
    }

    loading.value = true
    error.value = ''
    matches.value = []
    matchesHostId.value = host?.id || null

    try {
      const data = await matchDanmu(host, fileName.trim())
      if (data.success && data.isMatched && Array.isArray(data.matches) && data.matches.length > 0) {
        matches.value = data.matches.map(match => ({ ...match, __hostId: host.id }))
        return matches.value
      }
      const message = data.errorMessage || '未找到匹配的弹幕'
      error.value = message
      showToast(message, 'warning')
      return []
    } catch (err) {
      console.warn('[danmakuStore] 搜索失败', err)
      error.value = '弹幕搜索失败，请检查网络连接'
      showToast(error.value, 'error')
      return []
    } finally {
      loading.value = false
    }
  }

  /** 静默自动匹配：找不到就直接放弃，不打断播放 */
  async function autoLoad(host, title, episodeIndex) {
    if (!host || !title) {
      clearCurrentDanmaku()
      return []
    }

    const key = titleCacheKey(host, title, episodeIndex)
    const cached = readCache(key)
    error.value = ''
    loading.value = true

    if (cached) {
      loading.value = false
      return setCurrentDanmaku(cached.episodeId, cached.items)
    }

    // 尚未命中缓存，先清空上一部剧集的弹幕，避免切换时短暂显示旧内容
    clearCurrentDanmaku()

    try {
      const fileName = formatDanmuSearchName(title, episodeIndex)
      const data = await matchDanmu(host, fileName)
      if (!data.success || !data.isMatched || !data.matches?.length) {
        showToast(data.errorMessage || '未找到匹配的弹幕', 'warning')
        return []
      }

      const first = data.matches[0]
      const rawItems = await fetchDanmuComments(host, first.episodeId)

      writeCache(key, { episodeId: first.episodeId, items: rawItems })
      writeCache(episodeCacheKey(host, first.episodeId), { episodeId: first.episodeId, items: rawItems })
      return setCurrentDanmaku(first.episodeId, rawItems)
    } catch (err) {
      console.warn('[danmakuStore] 自动加载弹幕失败', err)
      showToast('弹幕自动加载失败，请稍后重试', 'error')
      return []
    } finally {
      loading.value = false
    }
  }

  /** 手动从匹配结果中选择一项并加载其弹幕 */
  async function loadFromMatch(host, match) {
    if (!match?.episodeId) {
      clearCurrentDanmaku()
      return []
    }

    const key = episodeCacheKey(host, match.episodeId)
    const cached = readCache(key)
    error.value = ''
    loading.value = true

    if (cached) {
      loading.value = false
      return setCurrentDanmaku(cached.episodeId, cached.items)
    }

    // 尚未命中缓存，先清空当前弹幕，避免切换时短暂显示旧内容
    clearCurrentDanmaku()

    try {
      const rawItems = await fetchDanmuComments(host, match.episodeId)
      writeCache(key, { episodeId: match.episodeId, items: rawItems })
      return setCurrentDanmaku(match.episodeId, rawItems)
    } catch (err) {
      console.warn('[danmakuStore] 加载弹幕失败', err)
      error.value = '弹幕加载失败，请稍后重试'
      showToast(error.value, 'error')
      return []
    } finally {
      loading.value = false
    }
  }

  function reset() {
    matches.value = []
    matchesHostId.value = null
    clearCurrentDanmaku()
    error.value = ''
    loading.value = false
  }

  return {
    matches,
    matchesHostId,
    loading,
    error,
    currentEpisodeId,
    danmuItems,
    search,
    autoLoad,
    loadFromMatch,
    reset,
  }
})
