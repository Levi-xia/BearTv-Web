/**
 * CMS 客户端：多源搜索 + 详情解析
 * 对应 LeviTV js/search.js（searchByAPIAndKeyWord）+ js/api.js（详情/特殊源抓取）
 */
import { API_CONFIG } from '@/config/sources'
import { getConfiguredSourceMap } from '@/config/configRuntime'
import { M3U8_PATTERN } from '@/config/constants'
import { buildProxyUrl } from './proxyClient'
import { findCustomSource } from './sourceIdentity'

/**
 * @typedef {object} SearchSourceRef
 * @property {string} id - 内置源 key，或 `custom_<index>` 形式的自定义源引用
 * @property {string} [name]
 * @property {string} [apiUrl]
 */

function resolveSourceMeta(sourceRef, customApis = []) {
  const site = getConfiguredSourceMap()[sourceRef.id]
  if (site) {
    return {
      apiBaseUrl: site.api,
      name: site.name,
      detail: site.detail,
      headers: site.headers || {},
      isAdult: Boolean(site.adult),
    }
  }
  const custom = findCustomSource(sourceRef.id, customApis)
  if (!custom) return null
  return {
    apiBaseUrl: custom.url,
    name: custom.name,
    detail: custom.detail,
    headers: {},
    isAdult: Boolean(custom.isAdult),
  }
}

async function fetchJson(targetUrl, headers, timeoutMs) {
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const proxied = await buildProxyUrl(targetUrl)
    const response = await fetch(proxied, { headers, signal: controller.signal })
    if (!response.ok) {
      const body = await response.text().catch(() => '')
      throw new Error(`请求失败 ${response.status}: ${body.slice(0, 120) || response.statusText}`)
    }
    const body = await response.text()
    if (/^\s*</.test(body)) {
      const isAppHtml = /\/assets\/|<div[^>]+id=["']app["']/i.test(body)
      throw new Error(isAppHtml
        ? '代理请求返回了网站首页 HTML，请检查 Vercel 的 /proxy 路由和 /api/proxy 函数部署'
        : '数据源返回了 HTML 页面而非 JSON，可能是源站拦截、维护或接口地址失效')
    }
    try {
      return JSON.parse(body)
    } catch {
      throw new Error(`数据源返回了无效 JSON（Content-Type: ${response.headers.get('content-type') || '未设置'}）`)
    }
  } catch (error) {
    console.warn(`[cmsClient] 请求失败: ${targetUrl}`, error)
    if (error?.name === 'AbortError') {
      throw new Error('请求超时，请检查本地代理或数据源可用性')
    }
    throw error
  } finally {
    clearTimeout(timeoutId)
  }
}

/**
 * 搜索单个源（内置或自定义），自动翻页聚合，超时/失败静默返回空数组
 * @param {SearchSourceRef} sourceRef
 * @param {string} query
 * @param {Array} customApis
 * @returns {Promise<Array>}
 */
export async function searchSource(sourceRef, query, customApis) {
  const meta = resolveSourceMeta(sourceRef, customApis)
  if (!meta) return []

  const firstUrl = meta.apiBaseUrl + API_CONFIG.search.path + encodeURIComponent(query)
  let firstData
  try {
    firstData = await fetchJson(firstUrl, { ...API_CONFIG.search.headers, ...meta.headers }, 15000)
  } catch (error) {
    // 单个源失败不应影响其他源的搜索结果，这里静默降级为空数组
    console.warn(`[cmsClient] 源 ${meta.name} 搜索失败`, error)
    return []
  }

  if (!firstData || !Array.isArray(firstData.list) || firstData.list.length === 0) {
    return []
  }

  const withMeta = item => ({
    ...item,
    source_id: sourceRef.id,
    source_name: meta.name,
    is_adult: meta.isAdult,
  })

  const results = firstData.list.map(withMeta)

  const pageCount = firstData.pagecount || 1
  const pagesToFetch = Math.min(pageCount - 1, API_CONFIG.search.maxPages - 1)

  if (pagesToFetch > 0) {
    const pagePromises = []
    for (let page = 2; page <= pagesToFetch + 1; page += 1) {
      const pageUrl = meta.apiBaseUrl + API_CONFIG.search.pagePath
        .replace('{query}', encodeURIComponent(query))
        .replace('{page}', String(page))
      pagePromises.push(
        fetchJson(pageUrl, { ...API_CONFIG.search.headers, ...meta.headers }, 15000)
          .then(data => (data && Array.isArray(data.list) ? data.list.map(withMeta) : []))
          .catch(error => {
            console.warn(`[cmsClient] 源 ${meta.name} 第 ${page} 页搜索失败`, error)
            return []
          }),
      )
    }
    const pages = await Promise.all(pagePromises)
    pages.forEach(list => results.push(...list))
  }

  return results
}

/**
 * 并发搜索多个源并合并结果
 * @param {SearchSourceRef[]} sourceRefs
 * @param {string} query
 * @param {Array} customApis
 */
export async function searchMultipleSources(sourceRefs, query, customApis) {
  const perSourceResults = await Promise.all(
    sourceRefs.map(ref => searchSource(ref, query, customApis)),
  )
  return perSourceResults.flat()
}

function parsePlayUrlEpisodes(vodPlayUrl) {
  if (!vodPlayUrl) return []
  const playSources = vodPlayUrl.split('$$$')
  if (playSources.length === 0) return []
  const lines = playSources.map(source =>
    source
      .split('#')
      .map(ep => {
        const parts = ep.split('$')
        return {
          title: parts[0] || '',
          url: parts.length > 1 ? parts[1] : '',
        }
      })
      .filter(ep => ep.url && (ep.url.startsWith('http://') || ep.url.startsWith('https://'))),
  )
  return reorderM3u8First(lines)
}

/** 线路内 m3u8 地址过半即视为「m3u8 线路」，避免个别异常地址影响整体判断 */
function lineIsM3u8(line) {
  if (!line || line.length === 0) return false
  const m3u8Count = line.filter(ep => /\.m3u8(\?|$)/i.test(ep.url)).length
  return m3u8Count * 2 >= line.length
}

/**
 * 稳定排序：把 m3u8 线路排在最前（默认 lineIndex=0 即选中可播放的 m3u8 线路），
 * 其余线路（含非 m3u8、空线路）保持原有相对顺序排在后面。
 */
function reorderM3u8First(lines) {
  return lines
    .map((line, index) => ({ line, index, m3u8: lineIsM3u8(line) }))
    .sort((a, b) => Number(b.m3u8) - Number(a.m3u8) || a.index - b.index)
    .map(item => item.line)
}

/**
 * 常规 CMS detail 接口：GET ?ac=videolist&ids=<id>
 */
async function fetchStandardDetail(sourceRef, id, customApis) {
  const meta = resolveSourceMeta(sourceRef, customApis)
  if (!meta) throw new Error('无效的视频源')

  const detailUrl = meta.apiBaseUrl + API_CONFIG.detail.path + id
  const data = await fetchJson(detailUrl, { ...API_CONFIG.detail.headers, ...meta.headers }, 10000)

  if (!data || !Array.isArray(data.list) || data.list.length === 0) {
    throw new Error('获取到的详情内容无效')
  }

  const info = data.list[0]
  let episodeLines = parsePlayUrlEpisodes(info.vod_play_url)

  if (episodeLines.length === 0 && info.vod_content) {
    const matches = info.vod_content.match(M3U8_PATTERN) || []
    episodeLines = [matches.map(link => ({ title: '', url: link.replace(/^\$/, '') }))]
  }

  return {
    title: info.vod_name,
    cover: info.vod_pic,
    desc: (info.vod_content || '').replace(/<[^>]+>/g, ' ').trim(),
    type: info.type_name,
    year: info.vod_year,
    area: info.vod_area,
    director: info.vod_director,
    actor: info.vod_actor,
    remarks: info.vod_remarks,
    sourceId: sourceRef.id,
    sourceName: meta.name,
    playLines: episodeLines, // Array<Array<{title, url}>>，每条线路一个数组
  }
}

/**
 * 特殊源（配置了 detail 域名）走 HTML 抓取兜底，正则提取 m3u8 链接
 * 对应 LeviTV js/api.js 的 handleSpecialSourceDetail / handleCustomApiSpecialDetail
 */
async function fetchScrapedDetail(sourceRef, id, detailBaseUrl, sourceName, headers) {
  const detailUrl = `${detailBaseUrl}/index.php/vod/detail/id/${id}.html`
  const proxied = await buildProxyUrl(detailUrl)

  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), 10000)
  let html = ''
  try {
    const response = await fetch(proxied, { headers, signal: controller.signal })
    if (!response.ok) throw new Error(`详情页请求失败: ${response.status}`)
    html = await response.text()
  } finally {
    clearTimeout(timeoutId)
  }

  let matches = []
  if (sourceRef.id === 'ffzy') {
    const ffzyPattern = /\$(https?:\/\/[^"'\s]+?\/\d{8}\/\d+_[a-f0-9]+\/index\.m3u8)/g
    matches = html.match(ffzyPattern) || []
  }
  if (matches.length === 0) {
    const generalPattern = /\$(https?:\/\/[^"'\s]+?\.m3u8)/g
    matches = html.match(generalPattern) || []
  }
  matches = [...new Set(matches)].map(link => {
    const stripped = link.slice(1)
    const parenIndex = stripped.indexOf('(')
    return parenIndex > 0 ? stripped.slice(0, parenIndex) : stripped
  })

  const titleMatch = html.match(/<h1[^>]*>([^<]+)<\/h1>/)
  const descMatch = html.match(/<div[^>]*class=["']sketch["'][^>]*>([\s\S]*?)<\/div>/)

  return {
    title: titleMatch ? titleMatch[1].trim() : '',
    cover: '',
    desc: descMatch ? descMatch[1].replace(/<[^>]+>/g, ' ').trim() : '',
    sourceId: sourceRef.id,
    sourceName,
    playLines: [matches.map(url => ({ title: '', url }))],
  }
}

/**
 * 统一详情入口：根据源是否配置了 detail 抓取地址选择解析策略
 * @param {SearchSourceRef} sourceRef
 * @param {string} id
 * @param {Array} customApis
 */
export async function fetchVideoDetail(sourceRef, id, customApis) {
  if (!/^[\w-]+$/.test(id)) {
    throw new Error('无效的视频 ID')
  }

  const meta = resolveSourceMeta(sourceRef, customApis)
  if (!meta) {
    throw new Error(`未找到资源来源（ID: ${sourceRef.id || '空'}），无法播放`)
  }
  if (meta.detail) {
    return fetchScrapedDetail(sourceRef, id, meta.detail, meta.name, meta.headers)
  }
  return fetchStandardDetail(sourceRef, id, customApis)
}

/** 测试一个 CMS API 地址是否可用（用于自定义源新增时的连通性检测） */
export async function testSiteAvailability(apiUrl) {
  try {
    const testUrl = apiUrl + API_CONFIG.search.path + encodeURIComponent('test')
    const data = await fetchJson(testUrl, API_CONFIG.search.headers, 5000)
    return Boolean(data && Array.isArray(data.list))
  } catch {
    return false
  }
}
