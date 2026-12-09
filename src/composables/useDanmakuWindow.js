/**
 * 弹幕分片窗口加载
 * 对应 LeviTV js/player/modules/danmu.js 中的 buildDanmuBuckets/applyDanmuWindow 等
 * 避免一次性把整集弹幕塞给播放器插件，只保留当前进度附近的窗口，降低长时间播放的内存/渲染开销
 */
import {
  DANMU_CHUNK_SECONDS,
  DANMU_WINDOW_BEFORE,
  DANMU_WINDOW_AFTER,
  DANMU_WINDOW_REFRESH_THRESHOLD,
  DANMU_CHUNK_MIN_COUNT,
  DANMU_WINDOW_MAX_COUNT,
} from '@/config/danmakuHosts'
import { isDanmakuPowerSaveEnabled } from '@/services/danmakuPowerSave'

// 抽稀的时间桶粒度：足够细，保证同一时段内的弹幕不会被整体保留或整体丢弃，
// 抽稀后各时段密度仍大致均匀
const DENSITY_SAMPLE_BUCKET_SECONDS = 5

/**
 * 弹幕总量超过 threshold 时按时间桶均匀抽稀，而不是简单截断前 N 条，
 * 保证抽稀后每个时间段的弹幕密度都按比例降低，观感仍是「均匀变少」
 * 而不是「某几分钟完全没弹幕」。threshold 未传或 <=0 时不抽稀。
 */
export function sampleDanmuByDensity(danmuArray, threshold) {
  if (!Array.isArray(danmuArray) || !threshold || threshold <= 0) return danmuArray
  if (danmuArray.length <= threshold) return danmuArray

  const buckets = new Map()
  for (const item of danmuArray) {
    const key = Math.floor(item.time / DENSITY_SAMPLE_BUCKET_SECONDS)
    if (!buckets.has(key)) buckets.set(key, [])
    buckets.get(key).push(item)
  }

  const keepRatio = threshold / danmuArray.length
  const result = []
  for (const bucket of buckets.values()) {
    // 每个桶至少保留 1 条（弹幕本来就少的时间段不应被抽成空），按比例保留其余
    const keepCount = Math.max(1, Math.round(bucket.length * keepRatio))
    if (keepCount >= bucket.length) {
      result.push(...bucket)
      continue
    }
    // 桶内等间距抽样，而不是只取前几条，避免同一时段内的弹幕全部偏向某个瞬间
    const step = bucket.length / keepCount
    for (let i = 0; i < keepCount; i += 1) {
      result.push(bucket[Math.floor(i * step)])
    }
  }
  result.sort((a, b) => a.time - b.time)
  return result
}

export function createDanmuWindowController(danmukuPlugin) {
  let buckets = null
  let windowStart = null
  let windowEnd = null

  function buildBuckets(danmuArray) {
    const map = new Map()
    for (const item of danmuArray) {
      const key = Math.floor(item.time / DANMU_CHUNK_SECONDS)
      if (!map.has(key)) map.set(key, [])
      map.get(key).push(item)
    }
    return map
  }

  function collectWindow(start, end) {
    if (!buckets) return []
    const startKey = Math.floor(start / DANMU_CHUNK_SECONDS)
    const endKey = Math.floor(end / DANMU_CHUNK_SECONDS)
    const result = []
    for (let key = startKey; key <= endKey; key += 1) {
      const chunk = buckets.get(key)
      if (!chunk) continue
      for (const item of chunk) {
        if (item.time >= start && item.time <= end) result.push(item)
      }
    }
    return result
  }

  function applyWindow(currentTime, force = false) {
    if (!buckets || !danmukuPlugin) return
    if (!force && windowStart !== null && windowEnd !== null) {
      const withinWindow = currentTime >= windowStart && currentTime <= windowEnd
      const remaining = windowEnd - currentTime
      if (withinWindow && remaining > DANMU_WINDOW_REFRESH_THRESHOLD) return
    }

    const start = Math.max(0, currentTime - DANMU_WINDOW_BEFORE)
    const end = currentTime + DANMU_WINDOW_AFTER
    windowStart = start
    windowEnd = end

    let windowDanmu = collectWindow(start, end)
    // 兜底：即使源头已抽稀，seek 跳转到弹幕密集区时窗口内仍可能瞬间涌入较多弹幕，
    // 这里再按时间均匀抽一次样，防止单次窗口切换时的计算量突增。
    // 仅在省电模式开启时生效——关闭省电时弹幕应保持原始密度，不做任何限流。
    if (isDanmakuPowerSaveEnabled() && windowDanmu.length > DANMU_WINDOW_MAX_COUNT) {
      windowDanmu = sampleDanmuByDensity(windowDanmu, DANMU_WINDOW_MAX_COUNT)
    }
    danmukuPlugin.config({ danmuku: windowDanmu })
    danmukuPlugin.load()
  }

  function load(danmuArray, currentTime = 0) {
    if (danmuArray.length < DANMU_CHUNK_MIN_COUNT) {
      buckets = null
      windowStart = null
      windowEnd = null
      if (danmukuPlugin) {
        danmukuPlugin.config({ danmuku: danmuArray })
        danmukuPlugin.load()
      }
      return
    }
    buckets = buildBuckets(danmuArray)
    windowStart = null
    windowEnd = null
    applyWindow(currentTime, true)
  }

  function onTimeUpdate(currentTime) {
    if (!buckets) return
    applyWindow(currentTime, false)
  }

  function onSeek(currentTime) {
    if (!buckets) return
    applyWindow(currentTime, true)
  }

  function reset() {
    buckets = null
    windowStart = null
    windowEnd = null
  }

  return { load, onTimeUpdate, onSeek, reset }
}

