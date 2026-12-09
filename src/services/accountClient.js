import { getBackendUrl, mutationId } from './backendConfig.js'

const SESSION_KEY = 'beartv.cloudSession.v1'
const controllers = new Set()
let generation = 0
let memorySession = null
export class AccountApiError extends Error {
  constructor(status, code, message) {
    super(message)
    this.name = 'AccountApiError'
    this.status = status
    this.code = code
  }
}
export const getSessionGeneration = () => generation
function cancelRequests() { generation++; for (const controller of controllers) controller.abort(); controllers.clear() }
export function clearCloudSession() {
  cancelRequests()
  try { localStorage.removeItem(SESSION_KEY) } catch { /* storage unavailable */ }
  memorySession = null
}
export function getCloudSession() {
  let session = memorySession
  if (!session) {
    try { session = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null') } catch { /* private mode */ }
  }
  if (!session) return null
  if (session.backend !== getBackendUrl() || !Number.isFinite(session.expiresAt) || session.expiresAt <= Date.now()
    || !/^[A-Za-z0-9_-]{43}$/.test(session.token || '')) { clearCloudSession(); return null }
  memorySession = session
  return session
}
export function saveCloudSession(data) {
  if (!data?.token) return
  const previous = getCloudSession()
  cancelRequests()
  memorySession = { token: data.token, backend: getBackendUrl(), userId: data.user?.id || previous?.userId,
    expiresAt: data.expiresAt, sessionId: data.sessionId }
  try { localStorage.setItem(SESSION_KEY, JSON.stringify(memorySession)) } catch { /* memory-only fallback */ }
}
export function installSessionStorageListener(handler) {
  window.addEventListener('storage', event => {
    if (event.key !== SESSION_KEY && event.key !== null) return
    cancelRequests(); memorySession = null
    handler()
  })
}
function endpoint(path, method) {
  if (path === '/sync') return method === 'GET' ? '/playback' : '/playback/sync'
  return path
}
export async function request(path, { method = 'GET', body, timeout = 10000, keepalive = false } = {}) {
  let backend
  try { backend = getBackendUrl() } catch (error) { throw new AccountApiError(0, 'BAD_CONFIG', error.message) }
  if (!backend) throw new AccountApiError(0, 'UNSUPPORTED', '请为当前 Web 配置 BEARTV_API_URL，连接统一后端')
  const session = getCloudSession()
  const epoch = generation
  const controller = new AbortController()
  controllers.add(controller)
  const timer = setTimeout(() => controller.abort(), timeout)
  if (path === '/sync' && method === 'POST' && !body?.mutationId) body = { ...body, mutationId: mutationId() }
  const headers = {}
  if (body !== undefined) headers['content-type'] = 'application/json'
  if (session) headers.authorization = `Bearer ${session.token}`
  try {
    const response = await fetch(`${backend}/api/v1${endpoint(path, method)}`, {
      method, credentials: 'omit', headers, signal: controller.signal, keepalive,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    if (epoch !== generation) throw new AccountApiError(0, 'SESSION_CHANGED', '登录状态已变化')
    if (!response.headers.get('content-type')?.includes('application/json')) throw new AccountApiError(response.status, 'BAD_RESPONSE', '后端地址未返回有效 API 响应')
    const payload = await response.json()
    if (epoch !== generation) throw new AccountApiError(0, 'SESSION_CHANGED', '登录状态已变化')
    if (!response.ok || payload?.success === false) throw new AccountApiError(response.status, payload.error?.code || 'ERROR', payload.error?.message || '请求失败')
    return payload.data ?? {}
  } catch (error) {
    if (error instanceof AccountApiError) throw error
    if (epoch !== generation) throw new AccountApiError(0, 'SESSION_CHANGED', '登录状态已变化')
    throw new AccountApiError(0, error?.name === 'AbortError' ? 'TIMEOUT' : 'NETWORK_ERROR', error?.name === 'AbortError' ? '请求超时，请稍后重试' : '后端连接失败，请检查网络或配置')
  } finally {
    clearTimeout(timer); controllers.delete(controller)
  }
}
/** Await the backend acknowledgement; queueing a keepalive request is not success. */
export async function sendKeepalive(path, payload) {
  if (new TextEncoder().encode(JSON.stringify(payload)).length > 48 * 1024) return null
  return request(path, { method: 'POST', body: payload, keepalive: true })
}
