/**
 * 画质缓存：搜索结果后台探测 + 播放实测回填。
 *
 * 探测请求走现有 /proxy 的 raw 模式，不新增服务端接口；结果按「源 + 影片」
 * 缓存在 localStorage，成功 30 天、失败 2 分钟，避免每次搜索都重复打源站。
 */
import { defineStore } from 'pinia'
import { ref } from 'vue'
import { QUALITY_FAIL_TTL_MS, QUALITY_TTL_MS, probePlayUrl, qualityLabel } from '@/services/qualityProbe'
import { STORAGE_KEYS } from '@/config/constants'
import { readJson, writeJson } from '@/services/storage'
import { buildProxyUrl } from '@/services/proxyClient'

const MAX_ENTRIES = 400
const MAX_PROBE_PER_SEARCH = 24
const CONCURRENCY = 3
const REQUEST_TIMEOUT_MS = 8000

export function qualityKey(sourceId, id) {
  return `${sourceId || ''}::${id || ''}`
}

function normalizeEntries(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const next = {}
  for (const [key, value] of Object.entries(raw)) {
    const height = Number(value?.height)
    const timestamp = Number(value?.timestamp)
    if (!key || !timestamp || timestamp <= 0) continue
    next[key] = {
      ...(height > 0 ? { height } : {}),
      ...(value.error ? { error: String(value.error).slice(0, 120) } : {}),
      from: value.from === 'play' ? 'play' : 'probe',
      timestamp,
    }
  }
  return next
}

function isFresh(entry, now = Date.now()) {
  if (!entry?.timestamp) return false
  // 只有探到真实画质才长期缓存；「未测到」（无 height）短缓存，
  // 否则代理/线路升级后仍显示旧结论，永远没有重探机会。
  const ttl = entry.height ? QUALITY_TTL_MS : QUALITY_FAIL_TTL_MS
  return now - entry.timestamp < ttl
}

/** 实测优先于探测；同为实测取较大值（ABR 起播常先选低档） */
function mergeEntry(previous, incoming, now = Date.now()) {
  if (!incoming) return previous
  if (previous?.from === 'play' && incoming.from !== 'play') return previous
  if (previous?.from === 'play' && incoming.from === 'play') {
    return { from: 'play', height: Math.max(previous.height || 0, incoming.height || 0) || undefined, timestamp: now }
  }
  return incoming
}

async function fetchThroughProxy(url, asBytes) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  try {
    const target = await buildProxyUrl(url, { raw: true })
    const response = await fetch(target, { signal: controller.signal })
    if (!response.ok) return { ok: false, status: response.status }
    return asBytes
      ? { ok: true, bytes: new Uint8Array(await response.arrayBuffer()) }
      : { ok: true, text: await response.text() }
  } catch {
    return { ok: false }
  } finally {
    clearTimeout(timer)
  }
}

export const useQualityStore = defineStore('quality', () => {
  const entries = ref(normalizeEntries(readJson(STORAGE_KEYS.qualityMap, {})))
  const pending = ref({})

  function persist() {
    const now = Date.now()
    const fresh = Object.entries(entries.value).filter(([, entry]) => isFresh(entry, now))
    // 顺带淘汰过期条目，避免 localStorage 无限膨胀
    if (fresh.length < Object.keys(entries.value).length) {
      entries.value = Object.fromEntries(fresh)
    }
    const overflow = fresh.length - MAX_ENTRIES
    if (overflow > 0) {
      const keep = fresh.sort((a, b) => b[1].timestamp - a[1].timestamp).slice(0, MAX_ENTRIES)
      entries.value = Object.fromEntries(keep)
    }
    writeJson(STORAGE_KEYS.qualityMap, entries.value)
  }

  function getEntry(key) {
    const entry = entries.value[key]
    return isFresh(entry) ? entry : undefined
  }

  /** 卡片徽章状态：未探测过返回 null，避免把「还没探」画成「未知」 */
  function badge(key) {
    if (pending.value[key]) return { kind: 'loading', label: '探测中' }
    const entry = getEntry(key)
    if (!entry) return null
    const label = qualityLabel(entry.height)
    if (label) return { kind: 'value', label }
    if (entry.error) return { kind: 'failed', label: '未测到' }
    return { kind: 'unknown', label: '未知' }
  }

  async function probeOne(key, playUrl) {
    try {
      const result = await probePlayUrl(playUrl, {
        fetchText: url => fetchThroughProxy(url, false),
        fetchBytes: url => fetchThroughProxy(url, true),
      })
      const now = Date.now()
      const incoming = {
        ...(result.height ? { height: result.height } : {}),
        ...(result.error ? { error: result.error } : {}),
        from: 'probe',
        timestamp: now,
      }
      entries.value = { ...entries.value, [key]: mergeEntry(getEntry(key), incoming, now) }
      persist()
    } catch {
      entries.value = { ...entries.value, [key]: { from: 'probe', error: '探测失败', timestamp: Date.now() } }
      persist()
    } finally {
      const next = { ...pending.value }
      delete next[key]
      pending.value = next
    }
  }

  /** 搜索结果后台探测：限条目数、限并发，探测失败不影响搜索本身 */
  function probeResults(items) {
    if (!Array.isArray(items)) return
    const targets = []
    const seen = new Set()
    for (const item of items) {
      const key = qualityKey(item.source_id || item.sourceId, item.vod_id || item.id)
      const playUrl = item.vod_play_url || item.vodPlayUrl
      if (!key || seen.has(key) || !playUrl) continue
      if (getEntry(key) || pending.value[key]) continue
      seen.add(key)
      targets.push({ key, playUrl })
      if (targets.length >= MAX_PROBE_PER_SEARCH) break
    }
    if (!targets.length) return
    for (const target of targets) pending.value = { ...pending.value, [target.key]: true }

    let cursor = 0
    const lanes = Array.from({ length: Math.min(CONCURRENCY, targets.length) }, async () => {
      for (;;) {
        const index = cursor++
        if (index >= targets.length) return
        await probeOne(targets[index].key, targets[index].playUrl)
      }
    })
    // 探测是后台任务，异常已在 probeOne 内兜住，这里只防未预期错误
    Promise.all(lanes).catch(() => {})
  }

  /** 播放后读 video.videoHeight，覆盖探测值；真实分辨率优先 */
  function recordPlayback(sourceId, id, height) {
    const value = Number(height)
    if (!value || value <= 0) return
    const key = qualityKey(sourceId, id)
    const now = Date.now()
    entries.value = {
      ...entries.value,
      [key]: mergeEntry(getEntry(key), { from: 'play', height: value, timestamp: now }, now),
    }
    persist()
  }

  return { entries, pending, badge, probeResults, recordPlayback, getEntry }
})
