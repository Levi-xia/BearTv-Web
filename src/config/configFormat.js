import {
  normalizeSourceApi,
  normalizeSourceId,
  validateSourceId,
} from '../services/sourceIdentity.js'

export class ConfigFormatError extends Error {
  constructor(message) {
    super(message)
    this.name = 'ConfigFormatError'
  }
}

const hasOwn = (value, key) => Object.prototype.hasOwnProperty.call(value, key)

function httpUrl(value, field, { originOnly = false } = {}) {
  let url
  try {
    url = new URL(String(value || '').trim())
  } catch {
    throw new ConfigFormatError(`${field} 必须是完整的 http(s) 地址`)
  }
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new ConfigFormatError(`${field} 必须使用 http 或 https`)
  }
  if (originOnly && (url.username || url.password || url.pathname !== '/' || url.search || url.hash)) {
    throw new ConfigFormatError(`${field} 必须是完整 origin，不能包含路径、查询或账号信息`)
  }
  return originOnly ? url.origin : url.toString().replace(/\/+$/, '')
}

function arrayValue(value, field) {
  if (Array.isArray(value)) return value
  if (typeof value !== 'string') throw new ConfigFormatError(`${field} 必须是 JSON 数组`)
  const text = value.trim()
  if (!text) return []
  try {
    const parsed = JSON.parse(text)
    if (Array.isArray(parsed)) return parsed
  } catch {
    // Report one consistent configuration error below.
  }
  throw new ConfigFormatError(`${field} 必须是 JSON 数组`)
}

function sourceRows(value) {
  const rows = arrayValue(value, 'CMS_SITES_JSON')
  const ids = new Set()
  const apis = new Set()
  return rows.map((row, index) => {
    if (!row || typeof row !== 'object' || Array.isArray(row)) {
      throw new ConfigFormatError(`CMS_SITES_JSON 第 ${index + 1} 项不是对象`)
    }
    const id = normalizeSourceId(row.id)
    const idError = validateSourceId(id)
    if (idError) throw new ConfigFormatError(`资源源「${id || index + 1}」：${idError}`)
    if (ids.has(id)) throw new ConfigFormatError(`资源源 ID「${id}」重复`)
    const rawApi = row.api || row.url
    const api = normalizeSourceApi(rawApi)
    if (!api) throw new ConfigFormatError(`资源源「${id}」的 API 地址无效`)
    if (apis.has(api)) throw new ConfigFormatError(`资源源「${id}」的 API 地址重复`)
    ids.add(id)
    apis.add(api)
    let detail = ''
    if (row.detail) detail = httpUrl(row.detail, `资源源「${id}」的 detail`)
    const headers = row.headers && typeof row.headers === 'object' && !Array.isArray(row.headers)
      ? Object.fromEntries(
          Object.entries(row.headers).filter(([key, value]) => key && typeof value === 'string'),
        )
      : {}
    const name = String(row.name || '').trim() || new URL(api).hostname
    return {
      id,
      name,
      api,
      detail,
      headers,
      adult: Boolean(row.adult || row.isAdult),
    }
  })
}

function selectedRows(value) {
  const rows = arrayValue(value, 'DEFAULT_SELECTED_JSON')
  const seen = new Set()
  return rows.map((raw, index) => {
    const id = normalizeSourceId(raw)
    const idError = validateSourceId(id)
    if (idError) throw new ConfigFormatError(`DEFAULT_SELECTED_JSON 第 ${index + 1} 项：${idError}`)
    if (seen.has(id)) throw new ConfigFormatError(`DEFAULT_SELECTED_JSON 中「${id}」重复`)
    seen.add(id)
    return id
  })
}

function optionalText(secrets, key) {
  if (!hasOwn(secrets, key)) return null
  const value = secrets[key]
  if (value == null) return ''
  return String(value).trim()
}

function present(value) {
  return Array.isArray(value) || Boolean(String(value ?? '').trim())
}

export function parseConfigSecrets(secrets) {
  if (!secrets || typeof secrets !== 'object' || Array.isArray(secrets)) {
    throw new ConfigFormatError('配置内容必须是 JSON 对象')
  }

  let cmsSites
  if (hasOwn(secrets, 'CMS_SITES_JSON') && present(secrets.CMS_SITES_JSON)) {
    cmsSites = sourceRows(secrets.CMS_SITES_JSON)
  }

  let selectedSourceIds
  if (hasOwn(secrets, 'DEFAULT_SELECTED_JSON') && present(secrets.DEFAULT_SELECTED_JSON)) {
    selectedSourceIds = selectedRows(secrets.DEFAULT_SELECTED_JSON)
  }
  if (cmsSites) {
    const validIds = new Set(cmsSites.map(site => site.id))
    const unknown = selectedSourceIds?.find(id => !validIds.has(id))
    if (unknown) throw new ConfigFormatError(`DEFAULT_SELECTED_JSON 引用了不存在的资源源「${unknown}」`)
    if (!selectedSourceIds?.length) selectedSourceIds = [...validIds]
  } else {
    selectedSourceIds = undefined
  }

  let danmakuHosts
  const danmakuBaseUrl = optionalText(secrets, 'DANMAKU_BASE_URL')
  const danmakuToken = optionalText(secrets, 'DANMAKU_TOKEN')
  if (danmakuBaseUrl !== null || danmakuToken !== null) {
    if (!danmakuBaseUrl && !danmakuToken) {
      // Empty seed values mean "not configured", matching the App format.
    } else if (!danmakuBaseUrl || !danmakuToken) {
      throw new ConfigFormatError('DANMAKU_BASE_URL 与 DANMAKU_TOKEN 需同时填写')
    } else {
      danmakuHosts = [{
        id: 'danmaku_default',
        name: optionalText(secrets, 'DANMAKU_NAME') || '默认弹幕源',
        baseUrl: httpUrl(danmakuBaseUrl, 'DANMAKU_BASE_URL'),
        token: danmakuToken,
        builtin: true,
      }]
    }
  }

  let accountApiUrl
  const rawAccountApiUrl = optionalText(secrets, 'BEARTV_API_URL')
  if (rawAccountApiUrl) {
    accountApiUrl = httpUrl(rawAccountApiUrl, 'BEARTV_API_URL', { originOnly: true })
  }

  const normalized = {
    cmsSites,
    selectedSourceIds,
    danmakuHosts,
    accountApiUrl,
  }
  if (!Object.values(normalized).some(value => value !== undefined)) {
    throw new ConfigFormatError('配置中没有 Web 可用的非空字段')
  }
  return normalized
}

export function decodeConfigPayload(body) {
  const text = String(body || '').trim()
  if (!text) throw new ConfigFormatError('配置内容为空')
  let outer
  try {
    outer = JSON.parse(text)
  } catch {
    throw new ConfigFormatError('配置内容不是有效 JSON')
  }
  if (outer && typeof outer === 'object' && !Array.isArray(outer)) {
    return parseConfigSecrets(outer)
  }
  if (!Array.isArray(outer) || outer.length !== 1 || typeof outer[0] !== 'string') {
    throw new ConfigFormatError('配置链接应返回 App 格式的 base64 数组，或直接的 secrets JSON 对象')
  }
  let decoded
  try {
    const normalized = outer[0]
      .replace(/\s+/g, '')
      .replace(/-/g, '+')
      .replace(/_/g, '/')
    decoded = new TextDecoder().decode(Uint8Array.from(atob(normalized), char => char.charCodeAt(0)))
  } catch {
    throw new ConfigFormatError('配置 base64 解码失败')
  }
  try {
    const secrets = JSON.parse(decoded)
    return parseConfigSecrets(secrets)
  } catch (error) {
    if (error instanceof ConfigFormatError) throw error
    throw new ConfigFormatError('解码后的配置不是有效 JSON 对象')
  }
}
