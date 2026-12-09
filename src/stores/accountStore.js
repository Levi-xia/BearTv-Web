import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { STORAGE_KEYS, SYNC_CONFIG } from '@/config/constants'
import { readJson, readString, writeJson, writeString, remove } from '@/services/storage'
import { request, saveCloudSession, clearCloudSession, getCloudSession, installSessionStorageListener, AccountApiError } from '@/services/accountClient'
import { checkCapabilities } from '@/services/backendCapabilities'
import { useWatchRoomStore } from '@/stores/watchRoomStore'
import {
  startSync,
  stopSync,
  flushNow,
  pullNow,
  syncStatus,
  setSyncIntervalSeconds,
  getSyncIntervalSeconds,
  setUnauthorizedHandler,
  restartSyncPreservingChanges,
} from '@/services/syncEngine'
import { useVideoStore } from '@/stores/videoStore'
import { useToast } from '@/composables/useToast'

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

function chunk(list, size) {
  const result = []
  for (let index = 0; index < list.length; index += size) {
    result.push(list.slice(index, index + size))
  }
  return result
}

function readHint() {
  return readString(STORAGE_KEYS.lastAccountId, '')
}

function guestImportKey(userId) {
  return `${STORAGE_KEYS.guestImported}.${userId}`
}

function readGuestSnapshot() {
  const history = readJson(STORAGE_KEYS.viewingHistory, [])
  const progress = readJson(STORAGE_KEYS.videoProgressPrefix, {})
  const safeHistory = Array.isArray(history) ? history : []
  const safeProgress = progress && typeof progress === 'object' && !Array.isArray(progress) ? progress : {}
  return {
    history: safeHistory,
    progress: safeProgress,
    count: safeHistory.length + Object.keys(safeProgress).length,
    hasData: safeHistory.length > 0 || Object.keys(safeProgress).length > 0,
  }
}

export const useAccountStore = defineStore('account', () => {
  const videoStore = useVideoStore()
  const { showToast } = useToast()

  /** idle | loading | guest | authed */
  const status = ref('idle')
  const supported = ref(false)
  /** 是否已经完成一次 /auth/me 探测，用于区分“未检测”和“不可用” */
  const backendChecked = ref(false)
  /** 服务端配置问题（如 D1 未绑定/未执行 schema），优先于 supported 展示给用户 */
  const configError = ref('')
  const user = ref(null)
  const busy = ref(false)
  const error = ref('')

  const loginOpen = ref(false)
  const panelOpen = ref(false)
  const adminOpen = ref(false)

  const syncIntervalSeconds = ref(getSyncIntervalSeconds())
  const guestImportable = ref(false)
  const guestHistoryCount = ref(0)

  let initialized = false
  let onlineBound = false
  let unauthorizedNotified = false
  let expiryTimer = null
  function scheduleExpiry() {
    clearTimeout(expiryTimer)
    const session = getCloudSession()
    if (session) expiryTimer = setTimeout(handleUnauthorized, Math.max(0, session.expiresAt - Date.now()))
  }

  const isAuthed = computed(() => status.value === 'authed' && Boolean(user.value))
  const isAdmin = computed(() => isAuthed.value && user.value?.role === 'admin')
  const displayName = computed(() => user.value?.username || '未登录')
  /** 账号能力是否可用：接口存在且服务端配置正常 */
  const accountReady = computed(() => supported.value && !configError.value)

  function backendMessage() {
    if (configError.value) return configError.value
    if (!supported.value) return '请配置统一后端 BEARTV_API_URL；当前 Web 的本机观看功能仍可使用'
    return ''
  }

  function refreshGuestImportable() {
    const snapshot = readGuestSnapshot()
    guestHistoryCount.value = snapshot.count
    if (!isAuthed.value || !snapshot.hasData) {
      guestImportable.value = false
      return
    }
    // 之前导入过、且之后本机没有产生新记录时不再提示；
    // 退出登录后新增的游客记录仍可再次导入。
    const importedAt = Number(readJson(guestImportKey(user.value.id), 0)) || 0
    const hasNew = !importedAt
      || snapshot.history.some(item => (Number(item.updatedAt) || 0) > importedAt)
      || Object.values(snapshot.progress).some(item => (Number(item.updatedAt) || 0) > importedAt)
    guestImportable.value = hasNew
  }

  /** 把服务端会话数据落到内存商店；登录成功与启动时恢复共用 */
  function applyCloudSession(data) {
    if (!data?.user) return
    saveCloudSession(data)
    user.value = {
      id: String(data.user.id),
      username: String(data.user.username || ''),
      role: data.user.role === 'admin' ? 'admin' : 'user',
      createdAt: Number(data.user.createdAt) || 0,
    }
    status.value = 'authed'
    supported.value = true
    backendChecked.value = true
    configError.value = ''
    writeString(STORAGE_KEYS.lastAccountId, user.value.id)
    // 登录后：播放记录/进度只保留在内存，并立即以云端数据为准
    videoStore.setPersistenceMode('cloud')
    videoStore.replaceCloudState(data.state || {})
    syncIntervalSeconds.value = getSyncIntervalSeconds()
    startSync()
    scheduleExpiry()
    refreshGuestImportable()
  }

  /** 回到本地游客模式；keepHint 用于网络失败时保留“上次登录过”的提示 */
  function applyGuest({ keepHint = false } = {}) {
    stopSync()
    useWatchRoomStore().disconnect()
    clearTimeout(expiryTimer)
    if (!keepHint) clearCloudSession()
    user.value = null
    status.value = 'guest'
    if (!keepHint) remove(STORAGE_KEYS.lastAccountId)
    videoStore.setPersistenceMode('local')
    refreshGuestImportable()
  }

  function handleUnauthorized() {
    if (!isAuthed.value) return
    applyGuest()
    loginOpen.value = false
    if (!unauthorizedNotified) {
      unauthorizedNotified = true
      showToast('登录状态已失效，已切换为本机记录模式', 'warning')
      setTimeout(() => {
        unauthorizedNotified = false
      }, 10000)
    }
  }

  async function loadSession() {
    try {
      const backend = await checkCapabilities()
      if (!backend.initialized) throw new AccountApiError(503, 'SERVER_UNINITIALIZED', '后端尚未初始化管理员，请联系部署者')
      const data = await request('/auth/me', { timeout: 10000 })
      supported.value = true
      configError.value = ''
      if (data?.user) {
        applyCloudSession(data)
        return true
      }
      applyGuest()
      return false
    } catch (err) {
      if (err?.code === 'SESSION_CHANGED') return false
      if (err?.code === 'UNSUPPORTED') {
        supported.value = false
        configError.value = ''
        applyGuest()
        return false
      }
      if (err?.status === 503) {
        supported.value = true
        configError.value = err?.message || '云端数据库未就绪'
        console.warn('[account] 云端数据库不可用:', configError.value)
        applyGuest()
        return false
      }
      console.warn('[account] 会话检查失败:', err)
      if (!isAuthed.value) {
        configError.value = err?.message || '后端连接失败，请稍后重试'
        applyGuest({ keepHint: Boolean(readHint()) })
      }
      return false
    } finally {
      backendChecked.value = true
    }
  }

  /** 用户手动重新检测账号能力（入口提示不可用时提供） */
  async function recheck() {
    if (busy.value) return false
    busy.value = true
    try {
      const ok = await loadSession()
      if (ok) loginOpen.value = false
      return ok
    } finally {
      busy.value = false
    }
  }

  function installOnlineRetry() {
    if (onlineBound) return
    onlineBound = true
    window.addEventListener('online', () => {
      if (!isAuthed.value && readHint()) void loadSession()
    })
  }

  /**
   * 应用启动时调用（mount 前）。
   * 上次登录过的话最多等 3 秒拉云端数据，避免先闪一下游客记录；
   * 游客模式不阻塞首屏，账号能力在后台探测。
   */
  async function init() {
    if (initialized) return
    initialized = true
    setUnauthorizedHandler(handleUnauthorized)
    installSessionStorageListener(() => {
      applyGuest({ keepHint: true })
      void loadSession()
    })
    installOnlineRetry()
    status.value = 'loading'
    refreshGuestImportable()

    if (readHint()) {
      await Promise.race([loadSession(), delay(3000)])
      if (status.value === 'loading') applyGuest({ keepHint: true })
      return
    }
    void loadSession()
  }

  async function login(username, password) {
    if (busy.value) return false
    busy.value = true
    error.value = ''
    try {
      const data = await request('/auth/login', {
        method: 'POST',
        body: { username: String(username || '').trim(), password: String(password || '') },
        timeout: 20000,
      })
      applyCloudSession(data)
      loginOpen.value = false
      return true
    } catch (err) {
      error.value = err?.message || '登录失败，请稍后重试'
      return false
    } finally {
      busy.value = false
    }
  }

  async function logout() {
    if (busy.value) return
    busy.value = true
    // 尽量把最后一段进度送达云端；失败也继续退出
    try {
      await flushNow('logout')
    } catch (err) {
      console.warn('[account] 退出前同步失败:', err)
    }
    try {
      await request('/auth/logout', { method: 'POST', body: {}, timeout: 10000 })
    } catch (err) {
      console.warn('[account] 退出请求失败:', err)
    }
    applyGuest()
    panelOpen.value = false
    adminOpen.value = false
    busy.value = false
  }

  async function changePassword(currentPassword, newPassword) {
    if (busy.value) return false
    busy.value = true
    error.value = ''
    try {
      await flushNow('password')
      const data = await request('/auth/password', {
        method: 'POST',
        body: { currentPassword, newPassword },
        timeout: 25000,
      })
      saveCloudSession(data)
      useWatchRoomStore().disconnect()
      restartSyncPreservingChanges()
      scheduleExpiry()
      return true
    } catch (err) {
      error.value = err?.message || '修改密码失败'
      return false
    } finally {
      busy.value = false
    }
  }

  function setSyncInterval(seconds) {
    syncIntervalSeconds.value = setSyncIntervalSeconds(seconds)
  }

  /** 把本机游客记录分批并入云端（同一记录按 updatedAt 较新的为准） */
  async function importGuestData() {
    if (!isAuthed.value || busy.value) return false
    const snapshot = readGuestSnapshot()
    if (!snapshot.hasData) {
      guestImportable.value = false
      return false
    }
    busy.value = true
    error.value = ''
    try {
      const historyChunks = chunk(snapshot.history, SYNC_CONFIG.historyBatchSize)
      const progressChunks = chunk(Object.entries(snapshot.progress), SYNC_CONFIG.progressBatchSize)
      const rounds = Math.max(historyChunks.length, progressChunks.length)
      for (let index = 0; index < rounds; index += 1) {
        const body = {}
        if (historyChunks[index]) body.history = historyChunks[index]
        if (progressChunks[index]) body.progress = Object.fromEntries(progressChunks[index])
        if (!body.history && !body.progress) continue
        const ack = await request('/sync', { method: 'POST', body, timeout: 20000 })
        if (ack.rejected?.length) throw new Error('部分本机记录格式无效，未全部导入云端')
      }
      writeJson(guestImportKey(user.value.id), Date.now())
      guestImportable.value = false
      await pullNow()
      return true
    } catch (err) {
      error.value = err?.message || '导入本机记录失败'
      return false
    } finally {
      busy.value = false
    }
  }

  function openLogin() {
    error.value = ''
    loginOpen.value = true
  }

  function closeLogin() {
    loginOpen.value = false
    error.value = ''
  }

  function openPanel() {
    refreshGuestImportable()
    error.value = ''
    panelOpen.value = true
  }

  function openAdmin() {
    panelOpen.value = false
    adminOpen.value = true
  }

  // ---- 管理员接口 ----
  async function fetchUsers() {
    const data = await request('/admin/users', { timeout: 15000 })
    return Array.isArray(data?.users) ? data.users : []
  }

  async function createUser(payload) {
    const data = await request('/admin/users', { method: 'POST', body: payload, timeout: 20000 })
    return data?.user || null
  }

  async function updateUser(id, payload) {
    const data = await request(`/admin/users/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: payload,
      timeout: 20000,
    })
    return data?.user || null
  }

  async function resetUserPassword(id, password) {
    await request(`/admin/users/${encodeURIComponent(id)}/reset-password`, {
      method: 'POST',
      body: { password },
      timeout: 25000,
    })
  }

  async function deleteUser(id) {
    await request(`/admin/users/${encodeURIComponent(id)}`, { method: 'DELETE', timeout: 15000 })
  }

  return {
    status,
    supported,
    backendChecked,
    configError,
    user,
    busy,
    error,
    loginOpen,
    panelOpen,
    adminOpen,
    syncIntervalSeconds,
    guestImportable,
    guestHistoryCount,
    syncStatus,
    isAuthed,
    isAdmin,
    displayName,
    accountReady,
    backendMessage,
    init,
    recheck,
    login,
    logout,
    changePassword,
    setSyncInterval,
    importGuestData,
    openLogin,
    closeLogin,
    openPanel,
    openAdmin,
    refreshGuestImportable,
    fetchUsers,
    createUser,
    updateUser,
    resetUserPassword,
    deleteUser,
    syncIntervalOptions: SYNC_CONFIG.intervalOptions,
  }
})
