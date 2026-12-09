/**
 * 云端同步引擎（仅登录状态生效）
 *
 * 登录后播放记录与进度只存在内存中，由这里按关键节点写回云端：
 * - 暂停 / 拖动 / 切集 / 离开播放页
 * - 播放中的心跳（默认 30s，可在账号面板调整）
 * - 页面隐藏 / 关闭（keepalive fetch 补充提交）
 * 拉取：登录时由 accountStore 首次加载；之后定时 / 回到前台时刷新受限的完整状态。
 */
import { reactive } from 'vue'
import { RETENTION_MS, STORAGE_KEYS, SYNC_CONFIG } from '@/config/constants'
import { readJson, writeJson } from './storage'
import { request, sendKeepalive } from './accountClient'
import { mutationId } from './backendConfig'
import { useVideoStore } from '@/stores/videoStore'

export const syncStatus = reactive({
  active: false,
  pending: false,
  lastPushAt: 0,
  lastPullAt: 0,
  lastError: '',
})

let store = null
let unsubscribe = null
let heartbeatTimer = null
let pullTimer = null
let pushTimer = null
let pushDueAt = 0
let retryTimer = null
let retryIndex = 0
let pushing = false
let pushTask = null
let pulling = false
let pullAgain = false
let pushAgain = false
let lifecycleInstalled = false
let unauthorizedHandler = null
let intervalSeconds = SYNC_CONFIG.defaultIntervalSeconds
let syncGeneration = 0
let pendingMutation = null
let deleteVersion = 0
const deleteVersions = new Map()

const dirtyHistory = new Set()
const dirtyProgress = new Set()
const dirtyDeletes = new Set()
let dirtyClearAt = 0

function getStore() {
  if (!store) store = useVideoStore()
  return store
}

function historyKey(item) {
  return `${item?.sourceId || ''}::${item?.id || ''}`
}

function findHistory(key) {
  return getStore().viewingHistory.find(item => historyKey(item) === key) || null
}

function readInterval() {
  const stored = Number(readJson(STORAGE_KEYS.syncIntervalSeconds, SYNC_CONFIG.defaultIntervalSeconds))
  return SYNC_CONFIG.intervalOptions.includes(stored) ? stored : SYNC_CONFIG.defaultIntervalSeconds
}

function dirtyRemaining() {
  return dirtyClearAt > 0 || dirtyHistory.size > 0 || dirtyProgress.size > 0 || dirtyDeletes.size > 0
}

function handleStoreChange(event) {
  if (!syncStatus.active) return
  if (event?.type === 'history' && event.key) {
    dirtyHistory.add(event.key)
    // 播放中 timeupdate 频率高于 quietDebounceMs，会不断重置等待期，
    // 因此播放期间不会触发推送；暂停/切集/离开由显式 notify 负责。
    schedulePush(SYNC_CONFIG.quietDebounceMs, true)
  } else if (event?.type === 'progress' && event.key) {
    dirtyProgress.add(event.key)
    schedulePush(SYNC_CONFIG.quietDebounceMs, true)
  } else if (event?.type === 'clear') {
    dirtyClearAt = Math.max(dirtyClearAt, Number(event.at) || Date.now())
    schedulePush(SYNC_CONFIG.clearDebounceMs)
  } else if (event?.type === 'history-delete' && event.key) {
    dirtyDeletes.add(event.key)
    deleteVersions.set(event.key, ++deleteVersion)
    schedulePush(SYNC_CONFIG.clearDebounceMs)
  }
  syncStatus.pending = dirtyRemaining()
}

/**
 * 安排一次推送。
 * reset=true 用于合并高频变更（重置等待期）；默认 false 表示“已有更早的计划就保留”，
 * 让暂停/拖动等关键节点不会被更晚的计划推迟。
 */
function schedulePush(delay, reset = false) {
  if (!syncStatus.active) return
  const dueAt = Date.now() + Math.max(0, delay)
  if (pushTimer && !reset && pushDueAt <= dueAt) return
  window.clearTimeout(pushTimer)
  pushDueAt = dueAt
  pushTimer = window.setTimeout(() => {
    pushTimer = null
    pushDueAt = 0
    void doPush('scheduled')
  }, Math.max(0, delay))
}

/**
 * 收集待推送数据并生成请求体。
 * 只发送 30 天内、本地确实存在、且未超过单次批量的记录。
 */
function buildPayload(maxBytes = Infinity) {
  const videoStore = getStore()
  const cutoff = Date.now() - RETENTION_MS
  const history = []
  const sentHistory = new Map()
  const progress = {}
  const sentProgress = new Map()

  for (const key of dirtyHistory) {
    if (dirtyDeletes.size) break
    if (history.length >= SYNC_CONFIG.historyBatchSize) break
    const item = findHistory(key)
    if (!item) {
      dirtyHistory.delete(key)
      continue
    }
    const updatedAt = Number(item.updatedAt) || 0
    if (updatedAt < cutoff) {
      dirtyHistory.delete(key)
      continue
    }
    history.push(item)
    sentHistory.set(key, updatedAt)
  }

  for (const key of dirtyProgress) {
    if (dirtyDeletes.size) break
    if (Object.keys(progress).length >= SYNC_CONFIG.progressBatchSize) break
    const item = videoStore.playbackProgress[key]
    if (!item) {
      dirtyProgress.delete(key)
      continue
    }
    const updatedAt = Number(item.updatedAt) || 0
    if (updatedAt < cutoff) {
      dirtyProgress.delete(key)
      continue
    }
    progress[key] = item
    sentProgress.set(key, updatedAt)
  }

  const deletedHistory = [...dirtyDeletes].slice(0, SYNC_CONFIG.historyBatchSize)

  const payload = {}
  if (history.length) payload.history = history
  if (Object.keys(progress).length) payload.progress = progress
  if (dirtyClearAt) payload.historyClearedAt = dirtyClearAt
  if (deletedHistory.length) payload.deletedHistory = deletedHistory

  if (!payload.history && !payload.progress && !payload.historyClearedAt && !payload.deletedHistory) return null
  while (new TextEncoder().encode(JSON.stringify(payload)).length > maxBytes - 100) {
    if (payload.progress && Object.keys(payload.progress).length) {
      const key = Object.keys(payload.progress).at(-1)
      delete payload.progress[key]; sentProgress.delete(key)
      if (!Object.keys(payload.progress).length) delete payload.progress
    } else if (payload.history?.length) {
      const item = payload.history.pop(); sentHistory.delete(historyKey(item))
      if (!payload.history.length) delete payload.history
    } else return null
  }
  const fingerprint = JSON.stringify({ payload, deleteVersions: deletedHistory.map(key => deleteVersions.get(key)) })
  if (!pendingMutation || pendingMutation.fingerprint !== fingerprint) pendingMutation = { fingerprint, id: mutationId() }
  payload.mutationId = pendingMutation.id
  return { payload, sentHistory, sentProgress, sentDeletes: deletedHistory,
    sentDeleteVersions: new Map(deletedHistory.map(key => [key, deleteVersions.get(key)])), sentClearAt: dirtyClearAt }
}

/** 只清除“发送后没有被再次修改”的脏标记，避免丢失请求期间产生的新进度 */
function applySent(sent, ack) {
  const terminal = (ack.rejected || []).filter(item => item.code !== 'BATCH_LIMIT')
  for (const [key, updatedAt] of sent.sentHistory) {
    if (!ack.acceptedHistory?.includes(key) && !terminal.some(item => item.type === 'history' && item.key === key)) continue
    const current = findHistory(key)
    if (!current || Number(current.updatedAt) === updatedAt) dirtyHistory.delete(key)
  }
  for (const [key, updatedAt] of sent.sentProgress) {
    if (!ack.acceptedProgress?.includes(key) && !terminal.some(item => item.type === 'progress' && item.key === key)) continue
    const current = getStore().playbackProgress[key]
    if (!current || Number(current.updatedAt) === updatedAt) dirtyProgress.delete(key)
  }
  for (const key of sent.sentDeletes || []) {
    if ((ack.acceptedDeletes?.includes(key) || terminal.some(item => item.type === 'delete' && item.key === key))
      && deleteVersions.get(key) === sent.sentDeleteVersions.get(key)) { dirtyDeletes.delete(key); deleteVersions.delete(key) }
  }
  if (ack.acceptedClearAt && sent.sentClearAt && sent.sentClearAt === dirtyClearAt) dirtyClearAt = 0
  pendingMutation = null
  syncStatus.pending = dirtyRemaining()
}

function clearRetry() {
  window.clearTimeout(retryTimer)
  retryTimer = null
  retryIndex = 0
}

function scheduleRetry() {
  if (!syncStatus.active || retryTimer) return
  const delay = SYNC_CONFIG.retryDelays[Math.min(retryIndex, SYNC_CONFIG.retryDelays.length - 1)]
  retryIndex += 1
  retryTimer = window.setTimeout(() => {
    retryTimer = null
    void doPush('retry')
  }, delay)
}

function handleUnauthorized() {
  const handler = unauthorizedHandler
  stopSync()
  if (handler) handler()
}

async function doPush(reason = 'manual') {
  if (!syncStatus.active) return
  const epoch = syncGeneration
  if (pushing) {
    pushAgain = true
    if (pushTask) {
      try {
        await pushTask
      } catch {
        // 由发起请求的那次调用负责错误处理
      }
    }
    return
  }
  const built = buildPayload()
  if (!built) {
    syncStatus.pending = false
    return
  }

  pushing = true
  syncStatus.pending = true
  try {
    pushTask = request('/sync', { method: 'POST', body: built.payload, timeout: 15000 })
    const ack = await pushTask
    if (epoch !== syncGeneration) return
    applySent(built, ack)
    syncStatus.lastPushAt = Date.now()
    syncStatus.lastError = ack.rejected?.some(item => item.code !== 'BATCH_LIMIT') ? '部分记录格式无效，未能同步，请检查记录' : ''
    clearRetry()
  } catch (error) {
    if (epoch !== syncGeneration) return
    syncStatus.lastError = error?.message || '同步失败'
    if (error?.status === 401) {
      handleUnauthorized()
      return
    }
    scheduleRetry()
  } finally {
    if (epoch !== syncGeneration) return
    pushing = false
    pushTask = null
    if (syncStatus.active && dirtyRemaining()) {
      if (pushAgain) {
        pushAgain = false
        schedulePush(0)
      } else if (!retryTimer) {
        schedulePush(SYNC_CONFIG.quietDebounceMs)
      }
    } else {
      syncStatus.pending = false
    }
  }
}

async function doPull() {
  if (!syncStatus.active) return
  const epoch = syncGeneration
  if (pulling) {
    pullAgain = true
    return
  }
  pulling = true
  try {
    do {
      pullAgain = false
      const revision = getStore().playbackRevision
      try {
        let data = await request('/sync', { timeout: 15000 })
        if (!syncStatus.active || epoch !== syncGeneration) return
        // Keep pending deletes and clears from being restored by an older pull.
        data = {
          ...data,
          historyClearedAt: Math.max(Number(data.historyClearedAt) || 0, dirtyClearAt),
          history: (data.history || []).filter(item => !dirtyDeletes.has(historyKey(item))),
          progress: Object.fromEntries(Object.entries(data.progress || {}).filter(([key]) => ![...dirtyDeletes].some(deleted => {
            const base = deleted.replace('::', '_')
            return key === base || key.startsWith(`${base}_`)
          }))),
        }
        // 拉取期间如果本地产生了新进度，用合并而不是整体替换，避免回退刚写入的记录
        if (getStore().playbackRevision === revision && !dirtyRemaining()) getStore().replaceCloudState(data)
        else getStore().mergeCloudState(data)
        syncStatus.lastPullAt = Date.now()
        syncStatus.lastError = ''
      } catch (error) {
        if (epoch !== syncGeneration) return
        if (error?.status === 401) {
          handleUnauthorized()
          return
        }
        syncStatus.lastError = error?.message || '同步失败'
        break
      }
    } while (pullAgain && syncStatus.active)
  } finally {
    if (epoch === syncGeneration) pulling = false
  }
}

function maybePull(reason = 'timer') {
  if (!syncStatus.active || document.hidden) return
  if (Date.now() - syncStatus.lastPullAt < SYNC_CONFIG.pullMinIntervalMs) return
  void doPull(reason)
}

function handleVisibilityChange() {
  if (document.hidden) {
    void flushNow('hidden', { keepalive: true })
    return
  }
  maybePull('visible')
}

function handlePageHide() {
  void flushNow('pagehide', { keepalive: true })
}

function handleOnline() {
  if (!syncStatus.active) return
  void doPush('online')
  maybePull('online')
}

function installLifecycle() {
  if (lifecycleInstalled) return
  document.addEventListener('visibilitychange', handleVisibilityChange)
  window.addEventListener('pagehide', handlePageHide)
  window.addEventListener('online', handleOnline)
  lifecycleInstalled = true
}

function uninstallLifecycle() {
  if (!lifecycleInstalled) return
  document.removeEventListener('visibilitychange', handleVisibilityChange)
  window.removeEventListener('pagehide', handlePageHide)
  window.removeEventListener('online', handleOnline)
  lifecycleInstalled = false
}

function startHeartbeat() {
  window.clearInterval(heartbeatTimer)
  heartbeatTimer = window.setInterval(() => {
    if (!syncStatus.active) return
    if (document.hidden) return
    void doPush('heartbeat')
  }, Math.max(5, intervalSeconds) * 1000)
}

function startPullTimer() {
  window.clearInterval(pullTimer)
  pullTimer = window.setInterval(() => maybePull('timer'), SYNC_CONFIG.pullIntervalMs)
}

/** 登录成功后调用：订阅本地变更并开始心跳 */
export function startSync() {
  stopSync(false)
  intervalSeconds = readInterval()
  syncStatus.active = true
  syncStatus.pending = false
  syncStatus.lastError = ''
  syncStatus.lastPushAt = 0
  syncStatus.lastPullAt = Date.now()
  unsubscribe = getStore().subscribeChanges(handleStoreChange)
  installLifecycle()
  startHeartbeat()
  startPullTimer()
}

/** Password rotation changes credentials, but must not discard unsent playback. */
export function restartSyncPreservingChanges() {
  const history = [...dirtyHistory], progress = [...dirtyProgress], deletes = [...dirtyDeletes]
  const versions = new Map(deleteVersions), clearedAt = dirtyClearAt
  const mutation = pendingMutation
  startSync()
  pendingMutation = mutation
  for (const key of history) dirtyHistory.add(key)
  for (const key of progress) dirtyProgress.add(key)
  for (const key of deletes) { dirtyDeletes.add(key); deleteVersions.set(key, versions.get(key)) }
  dirtyClearAt = clearedAt
  syncStatus.pending = dirtyRemaining()
  if (syncStatus.pending) schedulePush(0)
}

/** 退出登录 / 会话失效时调用 */
export function stopSync(resetStatus = true) {
  syncGeneration++
  pendingMutation = null
  deleteVersions.clear()
  pushing = false
  pulling = false
  syncStatus.active = false
  window.clearInterval(heartbeatTimer)
  window.clearInterval(pullTimer)
  window.clearTimeout(pushTimer)
  window.clearTimeout(retryTimer)
  heartbeatTimer = null
  pullTimer = null
  pushTimer = null
  pushDueAt = 0
  retryTimer = null
  retryIndex = 0
  pushAgain = false
  pullAgain = false
  pushTask = null
  dirtyHistory.clear()
  dirtyProgress.clear()
  dirtyDeletes.clear()
  dirtyClearAt = 0
  if (unsubscribe) unsubscribe()
  unsubscribe = null
  uninstallLifecycle()
  if (resetStatus) {
    syncStatus.pending = false
    syncStatus.lastError = ''
  }
}

/** 关键节点触发：pause / seek / episode / ended / leave / heartbeat */
export function notifySync(reason = 'manual') {
  if (!syncStatus.active) return
  const delays = {
    pause: SYNC_CONFIG.pauseDebounceMs,
    seek: SYNC_CONFIG.seekDebounceMs,
    episode: 0,
    ended: 0,
    leave: 0,
    heartbeat: 0,
  }
  schedulePush(delays[reason] ?? 0)
}

/**
 * 立即推送。keepalive=true 时使用 sendKeepalive，适合页面隐藏/关闭等无法等待响应的时间点。
 */
export async function flushNow(reason = 'manual', { keepalive = false } = {}) {
  if (!syncStatus.active) return
  const epoch = syncGeneration
  window.clearTimeout(pushTimer)
  pushTimer = null
  pushDueAt = 0
  if (!keepalive) {
    // 先等正在进行的请求结束，确保退出登录/离开前的最新进度不会丢；
    // 请求期间若又产生了新进度，再补推一轮。
    for (let round = 0; round < 3 && syncStatus.active && syncGeneration === epoch; round += 1) {
      if (pushing && pushTask) {
        try {
          await pushTask
        } catch {
          // 由发起请求的那次调用负责错误处理
        }
      }
      if (syncGeneration !== epoch) return
      await doPush(reason)
      if (!dirtyRemaining() || !syncStatus.active) break
    }
    return
  }
  const built = buildPayload(48 * 1024)
  if (!built) return
  try {
    const ack = await sendKeepalive('/sync', built.payload)
    if (ack && epoch === syncGeneration) applySent(built, ack)
  } catch (error) {
    if (epoch !== syncGeneration) return
    if (error.status === 401) handleUnauthorized()
    else { syncStatus.lastError = error.message; scheduleRetry() }
  }
}

/** 主动拉取云端数据（登录后导入游客记录等场景） */
export async function pullNow() {
  await doPull()
}

export function setSyncIntervalSeconds(seconds) {
  const next = SYNC_CONFIG.intervalOptions.includes(Number(seconds))
    ? Number(seconds)
    : SYNC_CONFIG.defaultIntervalSeconds
  intervalSeconds = next
  writeJson(STORAGE_KEYS.syncIntervalSeconds, next)
  if (syncStatus.active) startHeartbeat()
  return next
}

export function getSyncIntervalSeconds() {
  return readInterval()
}

export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = handler
}
