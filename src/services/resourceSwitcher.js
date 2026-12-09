import { fetchVideoDetail, searchSource } from './cmsClient'

const VIDEO_TEST_TIMEOUT = 5000
const VIDEO_TEST_CACHE_TTL = 5 * 60 * 1000
const MAX_VIDEO_TESTS = 5
const videoTestCache = new Map()

function throwIfAborted(signal) {
  if (signal?.aborted) {
    const error = new Error('资源切换已取消')
    error.name = 'AbortError'
    throw error
  }
}

function normalizeTitle(value) {
  return String(value || '').trim().toLowerCase()
}

function getDetailId(result) {
  return String(result?.vod_id ?? result?.id ?? '').trim()
}

function getTitle(result) {
  return result?.title || result?.vod_name || ''
}

function getFirstEpisode(playLines) {
  for (const line of playLines || []) {
    const episode = line?.find(item => item?.url)
    if (episode?.url) return episode
  }
  return null
}

function countEpisodes(playLines) {
  return (playLines || []).reduce((total, line) => total + (line?.length || 0), 0)
}

function createResourceKey(sourceId, detailId) {
  return `${sourceId || ''}:${detailId || ''}`
}

function createAbortError() {
  const error = new Error('资源切换已取消')
  error.name = 'AbortError'
  return error
}

async function testVideoUrl(url, apiElapsed, signal) {
  throwIfAborted(signal)
  const cached = videoTestCache.get(url)
  if (cached && Date.now() - cached.at < VIDEO_TEST_CACHE_TTL) {
    return {
      latencyNote: cached.result.latencyNote,
      latency: Math.round(performance.now() - apiElapsed.startedAt) + cached.probeMs,
    }
  }

  const probeStart = performance.now()
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), VIDEO_TEST_TIMEOUT)
  const abortHandler = () => controller.abort()
  signal?.addEventListener('abort', abortHandler, { once: true })

  try {
    await fetch(url, {
      method: 'HEAD',
      mode: 'no-cors',
      cache: 'no-store',
      signal: controller.signal,
    })
    throwIfAborted(signal)
    const result = {
      latency: Math.round(performance.now() - apiElapsed.startedAt),
      latencyNote: '',
    }
    if (videoTestCache.size >= 128) videoTestCache.delete(videoTestCache.keys().next().value)
    videoTestCache.set(url, { at: Date.now(), result, probeMs: Math.round(performance.now() - probeStart) })
    return result
  } catch (error) {
    if (signal?.aborted) throw createAbortError()
    const result = {
      // Some video hosts reject HEAD or CORS requests. The CMS request still
      // gives a useful comparison and is the same fallback used by LeviTV.
      latency: Math.round(performance.now() - apiElapsed.startedAt),
      latencyNote: error?.name === 'AbortError' ? 'API响应' : 'API响应',
    }
    return result
  } finally {
    clearTimeout(timeoutId)
    signal?.removeEventListener('abort', abortHandler)
  }
}

async function loadCandidate(sourceRef, query, customApis, signal, order) {
  throwIfAborted(signal)
  const searchResults = await searchSource(sourceRef, query, customApis)
  throwIfAborted(signal)

  if (!searchResults.length) {
    return {
      key: createResourceKey(sourceRef.id, ''),
      sourceId: sourceRef.id,
      sourceName: sourceRef.name || sourceRef.id,
      detailId: '',
      title: query,
      cover: '',
      playLines: [],
      episodeCount: 0,
      available: false,
      status: 'not-found',
      error: '未找到同名资源',
      latency: null,
      latencyNote: '',
      isCurrent: false,
      order,
    }
  }

  const exactMatch = searchResults.find(item => normalizeTitle(getTitle(item)) === normalizeTitle(query))
  const result = exactMatch || searchResults[0]
  const detailId = getDetailId(result)
  if (!detailId) {
    return {
      key: createResourceKey(sourceRef.id, ''),
      sourceId: sourceRef.id,
      sourceName: sourceRef.name || sourceRef.id,
      detailId: '',
      title: getTitle(result) || query,
      cover: result?.vod_pic || result?.cover || '',
      playLines: [],
      episodeCount: 0,
      available: false,
      status: 'failed',
      error: '资源 ID 无效',
      latency: null,
      latencyNote: '',
      isCurrent: false,
      order,
    }
  }

  const startedAt = performance.now()
  try {
    const detail = await fetchVideoDetail(sourceRef, detailId, customApis)
    throwIfAborted(signal)
    const playLines = Array.isArray(detail?.playLines) ? detail.playLines : []
    const firstEpisode = getFirstEpisode(playLines)
    if (!firstEpisode) {
      return {
        key: createResourceKey(sourceRef.id, detailId),
        sourceId: sourceRef.id,
        sourceName: sourceRef.name || detail?.sourceName || sourceRef.id,
        detailId,
        title: detail?.title || getTitle(result) || query,
        cover: detail?.cover || result?.vod_pic || result?.cover || '',
        playLines,
        episodeCount: countEpisodes(playLines),
        available: false,
        status: 'failed',
        error: '暂无可播放地址',
        latency: null,
        latencyNote: '',
        isCurrent: false,
        order,
      }
    }

    const latencyResult = order < MAX_VIDEO_TESTS
      ? await testVideoUrl(firstEpisode.url, { startedAt }, signal)
      : {
          latency: Math.round(performance.now() - startedAt),
          latencyNote: 'API响应',
        }
    return {
      key: createResourceKey(sourceRef.id, detailId),
      sourceId: sourceRef.id,
      sourceName: sourceRef.name || detail?.sourceName || sourceRef.id,
      detailId,
      title: detail?.title || getTitle(result) || query,
      cover: detail?.cover || result?.vod_pic || result?.cover || '',
      playLines,
      episodeCount: countEpisodes(playLines),
      available: true,
      status: 'available',
      error: '',
      latency: latencyResult.latency,
      latencyNote: latencyResult.latencyNote,
      isCurrent: false,
      order,
    }
  } catch (error) {
    if (error?.name === 'AbortError') throw error
    return {
      key: createResourceKey(sourceRef.id, detailId),
      sourceId: sourceRef.id,
      sourceName: sourceRef.name || sourceRef.id,
      detailId,
      title: getTitle(result) || query,
      cover: result?.vod_pic || result?.cover || '',
      playLines: [],
      episodeCount: 0,
      available: false,
      status: 'failed',
      error: error?.message || '详情加载失败',
      latency: null,
      latencyNote: '',
      isCurrent: false,
      order,
    }
  }
}

function buildCurrentResource({ currentSource, currentDetail }) {
  const playLines = Array.isArray(currentDetail?.playLines) ? currentDetail.playLines : []
  const detailId = String(currentDetail?.id || '').trim()
  return {
    key: createResourceKey(currentSource.id, detailId),
    sourceId: currentSource.id,
    sourceName: currentDetail?.sourceName || currentSource.name || currentSource.id,
    detailId,
    title: currentDetail?.title || currentDetail?.vod_name || '',
    cover: currentDetail?.cover || currentDetail?.vod_pic || '',
    playLines,
    episodeCount: countEpisodes(playLines),
    available: Boolean(getFirstEpisode(playLines)),
    status: 'available',
    error: '',
    latency: null,
    latencyNote: '',
    isCurrent: true,
    order: -1,
  }
}

function sortResources(resources, currentKey) {
  return resources.sort((a, b) => {
    if (a.key === currentKey && b.key !== currentKey) return -1
    if (a.key !== currentKey && b.key === currentKey) return 1

    if (a.available !== b.available) return a.available ? -1 : 1
    if (a.available && b.available) {
      const latencyA = Number.isFinite(a.latency) ? a.latency : Number.MAX_SAFE_INTEGER
      const latencyB = Number.isFinite(b.latency) ? b.latency : Number.MAX_SAFE_INTEGER
      if (latencyA !== latencyB) return latencyA - latencyB
    }

    return a.order - b.order
  })
}

/**
 * Search all enabled sources for the current show and prepare sorted switch options.
 * Individual sources fail independently so one unavailable provider does not block the modal.
 */
export async function loadResourceOptions({
  title,
  sourceRefs = [],
  customApis = [],
  currentSource,
  currentDetail,
  signal,
}) {
  const query = String(title || '').trim()
  if (!query) return []
  if (!currentSource?.id || !currentDetail) return []
  throwIfAborted(signal)

  const refs = []
  const seenSourceIds = new Set()
  for (const sourceRef of sourceRefs) {
    if (!sourceRef?.id || seenSourceIds.has(sourceRef.id)) continue
    seenSourceIds.add(sourceRef.id)
    refs.push({ id: String(sourceRef.id), name: sourceRef.name || sourceRef.id })
  }
  if (!seenSourceIds.has(currentSource.id)) {
    refs.unshift({ id: String(currentSource.id), name: currentSource.name || currentSource.id })
  }

  const currentResource = buildCurrentResource({ currentSource, currentDetail })
  const currentKey = currentResource.key
  const candidates = await Promise.all(refs.map(async (sourceRef, order) => {
    if (sourceRef.id === currentSource.id) return null
    try {
      return await loadCandidate(sourceRef, query, customApis, signal, order)
    } catch (error) {
      if (error?.name === 'AbortError') throw error
      return null
    }
  }))

  throwIfAborted(signal)
  const resources = [currentResource, ...candidates.filter(Boolean)]
  const unique = []
  const keys = new Set()
  for (const resource of resources) {
    if (keys.has(resource.key)) continue
    keys.add(resource.key)
    unique.push(resource)
  }
  return sortResources(unique, currentKey)
}
