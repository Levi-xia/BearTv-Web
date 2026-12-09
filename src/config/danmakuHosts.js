/**
 * 弹幕 Host 配置
 * 对应 LeviTV js/config.js 中的 DANMU_HOST_CONFIG + normalizeDanmuHost 等
 */
import { getConfiguredDanmakuHosts } from './configRuntime'

export const DANMU_HOST_CONFIG = {
  matchEndpoint: '/api/v2/match',
  commentEndpoint: '/api/v2/comment',
}

export function generateDanmuHostId() {
  return `danmu_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

export function getDefaultDanmuHostDefinition() {
  return getConfiguredDanmakuHosts()[0] || null
}

/**
 * 校验并规整弹幕 host 对象
 * @param {object} host
 * @param {string} [fallbackId]
 * @returns {object|null}
 */
export function normalizeDanmuHost(host, fallbackId) {
  if (!host || typeof host !== 'object') return null

  const name = String(host.name || '').trim()
  const token = String(host.token || '').trim()
  const rawBaseUrl = String(host.baseUrl || '').trim()

  if (!name || !token || !/^https?:\/\/.+/i.test(rawBaseUrl)) {
    return null
  }

  let id = String(host.id || fallbackId || generateDanmuHostId()).trim().replace(/[^\w-]/g, '')
  let builtin = Boolean(host.builtin)

  if (!id) {
    id = generateDanmuHostId()
  }

  const baseUrl = rawBaseUrl.replace(/\/+$/, '')

  return { id, name, baseUrl, token, builtin }
}

// 弹幕分片加载参数（对应 LeviTV js/player/modules/danmu.js）
export const DANMU_CHUNK_SECONDS = 60
export const DANMU_WINDOW_BEFORE = 5
export const DANMU_WINDOW_AFTER = 120
export const DANMU_WINDOW_REFRESH_THRESHOLD = 20
export const DANMU_CHUNK_MIN_COUNT = 2000

// 窗口内兜底密度上限：正常滚动播放时窗口内弹幕量应远低于此值；主要用于兜底
// seek 跳转到弹幕密集区时，瞬间涌入窗口的弹幕数量也不会失控。
export const DANMU_WINDOW_MAX_COUNT = 350
