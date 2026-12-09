import { reactive } from 'vue'
import { STORAGE_KEYS } from './constants.js'
import { ConfigFormatError, decodeConfigPayload, parseConfigSecrets } from './configFormat.js'

const APP_FORMAT_KEYS = [
  'CMS_SITES_JSON',
  'DEFAULT_SELECTED_JSON',
  'DANMAKU_BASE_URL',
  'DANMAKU_TOKEN',
  'DANMAKU_NAME',
  'BEARTV_API_URL',
]

const buildEnv = typeof __BEARTV_CONFIG__ !== 'undefined' ? __BEARTV_CONFIG__ : {}
const hasOwn = (value, key) => Object.prototype.hasOwnProperty.call(value, key)

function storage() {
  try {
    return globalThis.localStorage || null
  } catch {
    return null
  }
}

function readStorageJson(key, fallback) {
  try {
    const raw = storage()?.getItem(key)
    return raw ? JSON.parse(raw) : fallback
  } catch {
    return fallback
  }
}

function writeStorageJson(key, value) {
  storage()?.setItem(key, JSON.stringify(value))
}

function deleteStorage(key) {
  storage()?.removeItem(key)
}

function runtimeEnv() {
  return globalThis.window?.__ENV__ && typeof globalThis.window.__ENV__ === 'object'
    ? globalThis.window.__ENV__
    : {}
}

function useRuntimeValue(value) {
  if (value == null) return false
  const text = String(value).trim()
  return Boolean(text) && !/^\{\{[^}]+\}\}$/.test(text)
}

function fromValues(values, source) {
  const object = {}
  for (const key of APP_FORMAT_KEYS) {
    const value = values[key]
    if (!useRuntimeValue(value)) continue
    object[key] = value
  }
  if (!Object.keys(object).length) return { normalized: null, error: null }
  try {
    return { normalized: parseConfigSecrets(object), error: null }
  } catch (error) {
    return {
      normalized: null,
      error: `${source}：${error instanceof Error ? error.message : String(error)}`,
    }
  }
}

function environmentLayer() {
  const env = runtimeEnv()
  const value = key => useRuntimeValue(env[key]) ? env[key] : buildEnv[key]
  return fromValues({
    CMS_SITES_JSON: value('CMS_SITES_JSON'),
    DEFAULT_SELECTED_JSON: value('DEFAULT_SELECTED_JSON'),
    DANMAKU_BASE_URL: value('DANMAKU_BASE_URL'),
    DANMAKU_TOKEN: value('DANMAKU_TOKEN'),
    DANMAKU_NAME: value('DANMAKU_NAME'),
    BEARTV_API_URL: value('BEARTV_API_URL'),
  }, '环境变量')
}

function importedLayer() {
  const saved = readStorageJson(STORAGE_KEYS.importedConfig, null)
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) {
    return { normalized: null, error: null, stored: Boolean(saved) }
  }
  try {
    const candidate = {}
    if (hasOwn(saved, 'cmsSites')) candidate.CMS_SITES_JSON = saved.cmsSites
    if (hasOwn(saved, 'selectedSourceIds')) candidate.DEFAULT_SELECTED_JSON = saved.selectedSourceIds
    if (hasOwn(saved, 'danmakuHosts')) {
      const host = Array.isArray(saved.danmakuHosts) ? saved.danmakuHosts[0] : null
      candidate.DANMAKU_BASE_URL = host?.baseUrl || ''
      candidate.DANMAKU_TOKEN = host?.token || ''
      candidate.DANMAKU_NAME = host?.name || ''
    }
    if (hasOwn(saved, 'accountApiUrl')) candidate.BEARTV_API_URL = saved.accountApiUrl
    const normalized = parseConfigSecrets(candidate)
    const savedDanmakuId = saved.danmakuHosts?.[0]?.id
    if (normalized.danmakuHosts?.length && /^[\w-]+$/.test(String(savedDanmakuId || ''))) {
      normalized.danmakuHosts[0].id = String(savedDanmakuId)
    }
    return { normalized, error: null, stored: true }
  } catch (error) {
    return {
      normalized: null,
      error: `本机导入配置：${error instanceof Error ? error.message : String(error)}`,
      stored: true,
    }
  }
}

function choose(layerValues, key) {
  for (const layer of layerValues) {
    if (layer && Object.prototype.hasOwnProperty.call(layer, key)) return layer[key]
  }
  return undefined
}

export const configState = reactive({
  cmsSites: [],
  selectedSourceIds: [],
  danmakuHosts: [],
  accountApiUrl: '',
  deploymentAccountApiUrl: '',
  localBackendUrl: '',
  importedMeta: null,
  hasDeploymentConfig: false,
  hasImportedConfig: false,
  errors: [],
})

export function normalizeBackendOrigin(value) {
  if (!value) return ''
  try {
    const url = new URL(String(value).trim())
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) return ''
    return url.origin
  } catch {
    return ''
  }
}

export function reloadConfig() {
  const imported = importedLayer()
  const environment = environmentLayer()
  const layers = [imported.normalized, environment.normalized]
  const errors = [imported.error, environment.error].filter(Boolean)

  configState.cmsSites = choose(layers, 'cmsSites') || []
  configState.selectedSourceIds = choose(layers, 'selectedSourceIds') || []
  configState.danmakuHosts = choose(layers, 'danmakuHosts') || []
  configState.accountApiUrl = choose(layers, 'accountApiUrl') || ''
  configState.deploymentAccountApiUrl = environment.normalized?.accountApiUrl || ''
  configState.hasImportedConfig = imported.stored
  configState.hasDeploymentConfig = Boolean(environment.normalized)
  configState.importedMeta = readStorageJson(STORAGE_KEYS.importedConfigMeta, null)
  configState.localBackendUrl = normalizeBackendOrigin(storage()?.getItem(STORAGE_KEYS.localBackendUrl))
  configState.errors = errors
  return configState
}

export function getConfiguredSources() {
  return configState.cmsSites
}

export function getConfiguredSourceMap() {
  return Object.fromEntries(configState.cmsSites.map(site => [site.id, site]))
}

export function getDefaultSelectedSourceIds() {
  if (configState.selectedSourceIds.length) return [...configState.selectedSourceIds]
  return configState.cmsSites.map(site => site.id)
}

export function getConfiguredDanmakuHosts() {
  return configState.danmakuHosts.map(host => ({ ...host }))
}

export function getEffectiveBackendUrl() {
  return configState.localBackendUrl || configState.accountApiUrl || ''
}

export function previewImportedBackendUrl(imported) {
  if (configState.localBackendUrl) return configState.localBackendUrl
  if (imported && hasOwn(imported, 'accountApiUrl')) return imported.accountApiUrl || ''
  return configState.deploymentAccountApiUrl
}

export function previewDeploymentBackendUrl() {
  return configState.localBackendUrl || configState.deploymentAccountApiUrl
}

export function saveLocalBackendUrl(value) {
  const text = String(value || '').trim()
  if (!text) {
    deleteStorage(STORAGE_KEYS.localBackendUrl)
    configState.localBackendUrl = ''
    return { ok: true, value: '' }
  }
  const normalized = normalizeBackendOrigin(value)
  if (!normalized) return { ok: false, error: '后端地址必须是完整的 http(s) origin' }
  storage()?.setItem(STORAGE_KEYS.localBackendUrl, normalized)
  configState.localBackendUrl = normalized
  return { ok: true, value: normalized }
}

export function saveImportedConfig(normalized, meta = {}) {
  if (!normalized || typeof normalized !== 'object') {
    throw new ConfigFormatError('没有可保存的配置')
  }
  writeStorageJson(STORAGE_KEYS.importedConfig, normalized)
  writeStorageJson(STORAGE_KEYS.importedConfigMeta, {
    importedAt: Date.now(),
    ...meta,
  })
  reloadConfig()
}

export function clearImportedConfig() {
  deleteStorage(STORAGE_KEYS.importedConfig)
  deleteStorage(STORAGE_KEYS.importedConfigMeta)
  reloadConfig()
}

export async function fetchImportedConfig(url, { fetchImpl = globalThis.fetch, timeoutMs = 15000 } = {}) {
  let parsed
  try {
    parsed = new URL(String(url || '').trim())
  } catch {
    throw new ConfigFormatError('请输入完整的 http(s) 配置链接')
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new ConfigFormatError('配置链接必须使用 http 或 https')
  }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetchImpl(parsed.toString(), {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })
    if (!response.ok) throw new ConfigFormatError(`配置下载失败：HTTP ${response.status}`)
    const text = await response.text()
    if (new TextEncoder().encode(text).length > 512 * 1024) {
      throw new ConfigFormatError('配置内容超过 512KB')
    }
    return decodeConfigPayload(text)
  } catch (error) {
    if (error?.name === 'AbortError') throw new ConfigFormatError('配置下载超时')
    throw error
  } finally {
    clearTimeout(timer)
  }
}

reloadConfig()
