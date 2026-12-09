import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { STORAGE_KEYS, VIEWING_HISTORY_MAX_ITEMS } from '@/config/constants'
import { readJson, writeJson } from '@/services/storage'

function historyKey(item) {
  return `${item?.sourceId || ''}::${item?.id || ''}`
}

function byUpdatedAtDesc(a, b) {
  return (Number(b?.updatedAt) || 0) - (Number(a?.updatedAt) || 0)
}

function normalizeHistory(list) {
  if (!Array.isArray(list)) return []
  return list
    .filter(item => item && item.id && item.sourceId)
    .map(item => ({ ...item, updatedAt: Number(item.updatedAt) || 0 }))
    .sort(byUpdatedAtDesc)
    .slice(0, VIEWING_HISTORY_MAX_ITEMS)
}

function normalizeProgress(map) {
  if (!map || typeof map !== 'object') return {}
  const next = {}
  for (const [key, value] of Object.entries(map)) {
    if (!key || !value || typeof value !== 'object') continue
    next[key] = { ...value, updatedAt: Number(value.updatedAt) || 0 }
  }
  return next
}

/** 清空记录时留下水位线：早于它的进度视为已删除，避免从云端又拉回来 */
function omitProgressBefore(map, watermark) {
  if (!watermark) return map
  const next = {}
  for (const [key, value] of Object.entries(map)) {
    if ((Number(value?.updatedAt) || 0) > watermark) next[key] = value
  }
  return next
}

/**
 * 播放记录 / 进度存储。
 *
 * persistenceMode = 'local'：游客模式，读写 localStorage（和以前完全一致）。
 * persistenceMode = 'cloud'：登录模式，只在内存里维护，由 syncEngine 写入云端；
 *                             本地 localStorage 里只保留游客数据，登录状态下不读也不写。
 */
export const useVideoStore = defineStore('video', () => {
  const persistenceMode = ref('local')
  /** 每次本地产生变更自增；拉取云端数据前记录，若期间有变更则改用合并策略 */
  const playbackRevision = ref(0)
  const changeListeners = new Set()

  const currentVideo = ref(null)
  const currentDetail = ref(null)
  const viewingHistory = ref(readJson(STORAGE_KEYS.viewingHistory, []))
  const playbackProgress = ref(readJson(STORAGE_KEYS.videoProgressPrefix, {}))
  const skipProfiles = ref(readJson(STORAGE_KEYS.skipProfiles, {}))
  const historyClearedAt = ref(Number(readJson(STORAGE_KEYS.historyClearedAt, 0)) || 0)
  const currentSourceRef = ref(null)
  const currentEpisode = ref({ lineIndex: 0, episodeIndex: 0, url: '' })

  const hasCurrentVideo = computed(() => Boolean(currentVideo.value))

  function subscribeChanges(listener) {
    changeListeners.add(listener)
    return () => changeListeners.delete(listener)
  }

  function emitChange(event) {
    playbackRevision.value += 1
    for (const listener of changeListeners) {
      try {
        listener(event)
      } catch (error) {
        console.warn('[videoStore] 变更通知处理失败:', error)
      }
    }
  }

  function persistViewingHistory(changedKey) {
    viewingHistory.value = viewingHistory.value.slice(0, VIEWING_HISTORY_MAX_ITEMS)
    if (persistenceMode.value === 'local') {
      writeJson(STORAGE_KEYS.viewingHistory, viewingHistory.value)
    }
    if (changedKey) emitChange({ type: 'history', key: changedKey })
  }

  function persistPlaybackProgress(changedKey) {
    if (persistenceMode.value === 'local') {
      writeJson(STORAGE_KEYS.videoProgressPrefix, playbackProgress.value)
    }
    if (changedKey) emitChange({ type: 'progress', key: changedKey })
  }

  function persistHistoryClearedAt() {
    if (persistenceMode.value === 'local') {
      writeJson(STORAGE_KEYS.historyClearedAt, historyClearedAt.value)
    }
  }

  function reloadLocalState() {
    viewingHistory.value = normalizeHistory(readJson(STORAGE_KEYS.viewingHistory, []))
    playbackProgress.value = normalizeProgress(readJson(STORAGE_KEYS.videoProgressPrefix, {}))
    historyClearedAt.value = Number(readJson(STORAGE_KEYS.historyClearedAt, 0)) || 0
  }

  function resetCloudState() {
    viewingHistory.value = []
    playbackProgress.value = {}
    historyClearedAt.value = 0
  }

  /**
   * 切换数据来源。登录时清空内存等待云端数据；退出时重新载入本地游客数据。
   * 只处理播放记录与进度，当前正在播放的运行时状态不受影响。
   */
  function setPersistenceMode(mode) {
    const next = mode === 'cloud' ? 'cloud' : 'local'
    if (next === persistenceMode.value) return
    persistenceMode.value = next
    if (next === 'local') reloadLocalState()
    else resetCloudState()
  }

  /** 云端首次加载 / 强制刷新：以服务端数据为准 */
  function replaceCloudState({ history, progress, historyClearedAt: clearedAt } = {}) {
    const watermark = Number(clearedAt) || 0
    historyClearedAt.value = watermark
    const nextHistory = normalizeHistory(history)
    viewingHistory.value = watermark
      ? nextHistory.filter(item => (Number(item.updatedAt) || 0) > watermark)
      : nextHistory
    playbackProgress.value = omitProgressBefore(normalizeProgress(progress), watermark)
  }

  /** 增量拉取：同一 key 以 updatedAt 较大的为准，避免覆盖刚发生的播放进度 */
  function mergeCloudState({ history, progress, historyClearedAt: clearedAt } = {}) {
    const watermark = Math.max(historyClearedAt.value, Number(clearedAt) || 0)
    if (watermark > historyClearedAt.value) {
      historyClearedAt.value = watermark
      viewingHistory.value = viewingHistory.value.filter(
        item => (Number(item.updatedAt) || 0) > watermark,
      )
      playbackProgress.value = omitProgressBefore(playbackProgress.value, watermark)
    }

    const merged = new Map(viewingHistory.value.map(item => [historyKey(item), item]))
    for (const item of normalizeHistory(history)) {
      if (watermark && (Number(item.updatedAt) || 0) <= watermark) continue
      const key = historyKey(item)
      const local = merged.get(key)
      if (!local || (Number(item.updatedAt) || 0) >= (Number(local.updatedAt) || 0)) {
        merged.set(key, item)
      }
    }
    viewingHistory.value = [...merged.values()].sort(byUpdatedAtDesc).slice(0, VIEWING_HISTORY_MAX_ITEMS)

    const nextProgress = { ...playbackProgress.value }
    for (const [key, value] of Object.entries(omitProgressBefore(normalizeProgress(progress), watermark))) {
      const local = nextProgress[key]
      if (!local || (Number(value.updatedAt) || 0) >= (Number(local.updatedAt) || 0)) {
        nextProgress[key] = value
      }
    }
    playbackProgress.value = nextProgress
  }

  function setCurrentVideo(video) {
    currentVideo.value = video || null
  }

  function setCurrentDetail(detail) {
    currentDetail.value = detail || null
    if (detail) {
      const existing = viewingHistory.value.find(item => item.id === detail.id && item.sourceId === detail.sourceId)
      const next = viewingHistory.value.filter(item => !(item.id === detail.id && item.sourceId === detail.sourceId))
      next.unshift({
        ...existing,
        id: detail.id,
        title: detail.title || detail.vod_name,
        cover: detail.cover || detail.vod_pic,
        sourceId: detail.sourceId,
        sourceName: detail.sourceName,
        updatedAt: Date.now(),
      })
      viewingHistory.value = next
      persistViewingHistory(historyKey(next[0]))
    }
  }

  function setCurrentSourceRef(sourceRef) {
    currentSourceRef.value = sourceRef
  }

  function setCurrentEpisode(payload) {
    currentEpisode.value = {
      lineIndex: payload?.lineIndex ?? 0,
      episodeIndex: payload?.episodeIndex ?? 0,
      url: payload?.url || '',
    }
  }

  function setProgress(videoKey, payload) {
    if (!videoKey) return
    const progress = {
      ...payload,
      updatedAt: Date.now(),
    }
    playbackProgress.value[videoKey] = progress
    persistPlaybackProgress(videoKey)

    if (currentDetail.value) {
      const lineIndex = currentEpisode.value.lineIndex ?? 0
      const episodeIndex = currentEpisode.value.episodeIndex ?? 0
      const line = currentDetail.value.playLines?.[lineIndex] || []
      const episode = line[episodeIndex]
      const idx = viewingHistory.value.findIndex(item => item.id === currentDetail.value.id && item.sourceId === currentDetail.value.sourceId)
      if (idx !== -1) {
        viewingHistory.value[idx] = {
          ...viewingHistory.value[idx],
          lineIndex,
          episodeIndex,
          episodeTitle: episode?.title || `第 ${episodeIndex + 1} 集`,
          url: episode?.url || currentEpisode.value.url || '',
          currentTime: payload?.currentTime || 0,
          duration: payload?.duration || 0,
          progressUpdatedAt: progress.updatedAt,
          updatedAt: Date.now(),
        }
        persistViewingHistory(historyKey(viewingHistory.value[idx]))
      }
    }
  }

  function normalizeSkipProfile(payload) {
    return {
      enabled: Boolean(payload?.enabled),
      introDuration: Math.max(0, Math.floor(Number(payload?.introDuration) || 0)),
      endingDuration: Math.max(0, Math.floor(Number(payload?.endingDuration) || 0)),
    }
  }

  function setSkipProfile(videoKey, payload) {
    if (!videoKey) return
    skipProfiles.value[videoKey] = normalizeSkipProfile(payload)
    writeJson(STORAGE_KEYS.skipProfiles, skipProfiles.value)
  }

  function getSkipProfile(videoKey) {
    return normalizeSkipProfile(skipProfiles.value[videoKey])
  }

  function getProgress(videoKey) {
    return playbackProgress.value[videoKey] || null
  }

  function clearCurrent() {
    currentVideo.value = null
    currentDetail.value = null
    currentSourceRef.value = null
    currentEpisode.value = { lineIndex: 0, episodeIndex: 0, url: '' }
  }

  /**
   * 清空播放记录：历史与播放进度一起清掉。
   * 只清历史会留下进度，再次进入同一集会从上次位置续播，与“已删除记录”的预期不符。
   */
  function clearViewingHistory() {
    const clearedAt = Date.now()
    viewingHistory.value = []
    playbackProgress.value = {}
    historyClearedAt.value = clearedAt
    persistViewingHistory()
    persistPlaybackProgress()
    persistHistoryClearedAt()
    // 水位线随 clear 事件上报，云端据此删除对应历史与进度
    emitChange({ type: 'clear', at: clearedAt })
  }

  /**
   * 删除单条播放记录，连同该剧集所有集的进度一起清掉。
   * 登录后由 syncEngine 把 key 推到云端做同样的删除。
   */
  function removeHistoryItem(sourceId, id) {
    const sid = String(sourceId || '')
    const vid = String(id || '')
    if (!viewingHistory.value.some(item => String(item.sourceId) === sid && String(item.id) === vid)) return false
    viewingHistory.value = viewingHistory.value.filter(
      item => !(String(item.sourceId) === sid && String(item.id) === vid),
    )
    const progressBase = `${sid}_${vid}`
    for (const key of Object.keys(playbackProgress.value)) {
      if (key === progressBase || key.startsWith(`${progressBase}_`)) {
        delete playbackProgress.value[key]
      }
    }
    persistViewingHistory()
    persistPlaybackProgress()
    emitChange({ type: 'history-delete', key: `${sid}::${vid}` })
    return true
  }

  return {
    persistenceMode,
    playbackRevision,
    currentVideo,
    currentDetail,
    currentSourceRef,
    currentEpisode,
    viewingHistory,
    playbackProgress,
    skipProfiles,
    historyClearedAt,
    hasCurrentVideo,
    subscribeChanges,
    setPersistenceMode,
    replaceCloudState,
    mergeCloudState,
    reloadLocalState,
    setCurrentVideo,
    setCurrentDetail,
    setCurrentSourceRef,
    setCurrentEpisode,
    setProgress,
    getProgress,
    setSkipProfile,
    getSkipProfile,
    clearCurrent,
    clearViewingHistory,
    removeHistoryItem,
  }
})
