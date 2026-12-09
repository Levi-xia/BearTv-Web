// dev/proxyCore.mjs
// 本地 Vite dev server 专用的代理核心逻辑，与
// functions/proxy/[[path]].js（Cloudflare）、api/proxy.js（Vercel）
// 保持同一套鉴权 + m3u8 重写规则，避免三处实现互相漂移。
// 仅在 `vite dev` 时通过 vite.config.js 的 configureServer 挂载，不参与生产构建/部署。

const MEDIA_CONTENT_TYPES = ['video/', 'audio/', 'image/']

export function logDebug(debugEnabled, message) {
  if (debugEnabled) {
    console.log(`[本地代理] ${message}`)
  }
}

/** 计算 SHA-256 十六进制字符串（Node crypto，与 Cloudflare/Vercel 保持一致算法） */
export async function sha256Hex(text) {
  const { createHash } = await import('node:crypto')
  return createHash('sha256').update(text).digest('hex')
}

/**
 * 校验 /proxy/* 请求的鉴权参数
 * @param {URL} url
 * @param {string} password - 本地 .env 中的明文密码，未配置则视为本地不启用密码保护
 */
export async function validateAuth(url, password) {
  if (!password) return true

  const authHash = url.searchParams.get('auth')
  const timestamp = url.searchParams.get('t')
  const expectedHash = await sha256Hex(password)

  if (!authHash || authHash !== expectedHash) return false

  if (timestamp) {
    const maxAge = 10 * 60 * 1000 // 10 分钟，与 functions/proxy 保持一致
    if (Date.now() - parseInt(timestamp, 10) > maxAge) return false
  }

  return true
}

/** 从 /proxy/<encoded-url> 中解出目标 URL */
export function getTargetUrlFromPath(pathname) {
  const encodedUrl = pathname.replace(/^\/proxy\//, '')
  if (!encodedUrl) return null
  try {
    const decoded = decodeURIComponent(encodedUrl)
    if (/^https?:\/\//i.test(decoded)) return decoded
    if (/^https?:\/\//i.test(encodedUrl)) return encodedUrl
    return null
  } catch {
    return null
  }
}

function getBaseUrl(urlStr) {
  try {
    const parsed = new URL(urlStr)
    if (!parsed.pathname || parsed.pathname === '/') return `${parsed.origin}/`
    const parts = parsed.pathname.split('/')
    parts.pop()
    return `${parsed.origin}${parts.join('/')}/`
  } catch {
    const lastSlash = urlStr.lastIndexOf('/')
    return lastSlash > urlStr.indexOf('://') + 2 ? urlStr.substring(0, lastSlash + 1) : `${urlStr}/`
  }
}

function resolveUrl(baseUrl, relativeUrl) {
  if (/^https?:\/\//i.test(relativeUrl)) return relativeUrl
  try {
    return new URL(relativeUrl, baseUrl).toString()
  } catch {
    if (relativeUrl.startsWith('/')) {
      const origin = new URL(baseUrl).origin
      return `${origin}${relativeUrl}`
    }
    return `${baseUrl.replace(/\/[^/]*$/, '/')}${relativeUrl}`
  }
}

function rewriteUrlToProxy(targetUrl, ctx = {}) {
  return `/proxy/${encodeURIComponent(targetUrl)}${ctx.authQuery || ''}`
}

function getRandomUserAgent(userAgents) {
  return userAgents[Math.floor(Math.random() * userAgents.length)]
}

function isM3u8Content(content, contentType) {
  if (contentType && /application\/(vnd\.apple\.mpegurl|x-mpegurl)|audio\/mpegurl/.test(contentType)) return true
  return typeof content === 'string' && content.trim().startsWith('#EXTM3U')
}

function isMediaUrl(url) {
  return /\.(ts|m4s|mp4|m4v|aac|mp3|key)(\?|$)/i.test(url)
}

function isMediaContent(contentType, targetUrl) {
  return MEDIA_CONTENT_TYPES.some(type => contentType.startsWith(type)) || isMediaUrl(targetUrl)
}

function processKeyLine(line, baseUrl, ctx) {
  return line.replace(/URI="([^"]+)"/, (_match, uri) => `URI="${rewriteUrlToProxy(resolveUrl(baseUrl, uri), ctx)}"`)
}

function processMapLine(line, baseUrl, ctx) {
  return line.replace(/URI="([^"]+)"/, (_match, uri) => `URI="${rewriteUrlToProxy(resolveUrl(baseUrl, uri), ctx)}"`)
}

function processMediaPlaylist(url, content, ctx) {
  const baseUrl = getBaseUrl(url)
  const lines = content.split('\n')
  const output = []

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim()
    if (!line && i === lines.length - 1) {
      output.push(line)
      continue
    }
    if (!line) continue

    if (line.startsWith('#EXT-X-KEY')) {
      output.push(processKeyLine(line, baseUrl, ctx))
      continue
    }
    if (line.startsWith('#EXT-X-MAP')) {
      output.push(processMapLine(line, baseUrl, ctx))
      continue
    }
    if (line.startsWith('#EXTINF')) {
      output.push(line)
      continue
    }
    if (!line.startsWith('#')) {
      output.push(rewriteUrlToProxy(resolveUrl(baseUrl, line), ctx))
      continue
    }
    output.push(line)
  }
  return output.join('\n')
}

async function processM3u8Content(targetUrl, content, recursionDepth, ctx) {
  if (content.includes('#EXT-X-STREAM-INF') || content.includes('#EXT-X-MEDIA:')) {
    return processMasterPlaylist(targetUrl, content, recursionDepth, ctx)
  }
  return processMediaPlaylist(targetUrl, content, ctx)
}

async function processMasterPlaylist(url, content, recursionDepth, ctx) {
  if (recursionDepth > ctx.maxRecursion) {
    throw new Error(`处理主列表时递归层数过多 (${ctx.maxRecursion}): ${url}`)
  }

  const baseUrl = getBaseUrl(url)
  const lines = content.split('\n')
  let highestBandwidth = -1
  let bestVariantUrl = ''

  for (let i = 0; i < lines.length; i += 1) {
    if (lines[i].startsWith('#EXT-X-STREAM-INF')) {
      const bandwidthMatch = lines[i].match(/BANDWIDTH=(\d+)/)
      const currentBandwidth = bandwidthMatch ? parseInt(bandwidthMatch[1], 10) : 0
      let variantUriLine = ''
      for (let j = i + 1; j < lines.length; j += 1) {
        const line = lines[j].trim()
        if (line && !line.startsWith('#')) {
          variantUriLine = line
          i = j
          break
        }
      }
      if (variantUriLine && currentBandwidth >= highestBandwidth) {
        highestBandwidth = currentBandwidth
        bestVariantUrl = resolveUrl(baseUrl, variantUriLine)
      }
    }
  }

  if (!bestVariantUrl) {
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i].trim()
      if (line && !line.startsWith('#') && /\.m3u8($|\?)/i.test(line)) {
        bestVariantUrl = resolveUrl(baseUrl, line)
        break
      }
    }
  }

  if (!bestVariantUrl) {
    return processMediaPlaylist(url, content, ctx)
  }

  const { content: variantContent, contentType: variantContentType } = await fetchContentWithType(bestVariantUrl, ctx)

  if (!isM3u8Content(variantContent, variantContentType)) {
    return processMediaPlaylist(bestVariantUrl, variantContent, ctx)
  }

  return processM3u8Content(bestVariantUrl, variantContent, recursionDepth + 1, ctx)
}

async function fetchContentWithType(targetUrl, ctx) {
  const headers = {
    'User-Agent': getRandomUserAgent(ctx.userAgents),
    Accept: '*/*',
    'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
    Referer: new URL(targetUrl).origin,
  }

  const response = await fetch(targetUrl, { headers, redirect: 'follow' })
  if (!response.ok) {
    const errorBody = await response.text().catch(() => '')
    throw new Error(`HTTP error ${response.status}: ${response.statusText}. URL: ${targetUrl}. Body: ${errorBody.substring(0, 150)}`)
  }

  const contentType = response.headers.get('content-type') || ''
  const content = isMediaContent(contentType, targetUrl) && !/mpegurl|m3u8/i.test(contentType)
    ? Buffer.from(await response.arrayBuffer())
    : await response.text()
  return { content, contentType, responseHeaders: response.headers }
}

/**
 * 处理一次 /proxy/* 请求，返回 { status, headers, body }
 * @param {URL} url
 * @param {{password: string, debug: boolean, cacheTtl: number, maxRecursion: number, userAgents: string[]}} options
 */
export async function handleProxyRequest(url, options) {
  const { password, debug, cacheTtl, maxRecursion, userAgents } = options
  const auth = url.searchParams.get('auth')
  const timestamp = url.searchParams.get('t')
  const authQuery = auth ? `?auth=${encodeURIComponent(auth)}${timestamp ? `&t=${encodeURIComponent(timestamp)}` : ''}` : ''
  const ctx = { maxRecursion, userAgents, authQuery }

  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, HEAD, POST, OPTIONS',
    'Access-Control-Allow-Headers': '*',
  }

  const authorized = await validateAuth(url, password)
  if (!authorized) {
    return {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ success: false, error: '代理访问未授权：请检查本地密码配置或鉴权参数' }),
    }
  }

  const targetUrl = getTargetUrlFromPath(url.pathname)
  if (!targetUrl) {
    return {
      status: 400,
      headers: corsHeaders,
      body: '无效的代理请求。路径应为 /proxy/<经过编码的URL>',
    }
  }

  logDebug(debug, `收到代理请求: ${targetUrl}`)

  try {
    const { content, contentType, responseHeaders } = await fetchContentWithType(targetUrl, ctx)

    // raw=1：原样返回上游内容，不重写 m3u8。给画质探测读 master playlist 的
    // RESOLUTION 和分片前缀用；重写后的列表会丢掉这些信息。
    if (url.searchParams.get('raw') === '1') {
      const rawHeaders = { ...corsHeaders, 'Cache-Control': `public, max-age=${cacheTtl}` }
      const upstreamContentType = responseHeaders.get('content-type')
      if (upstreamContentType) rawHeaders['Content-Type'] = upstreamContentType
      return { status: 200, headers: rawHeaders, body: content }
    }

    if (isM3u8Content(content, contentType)) {
      const processed = await processM3u8Content(targetUrl, content, 0, ctx)
      return {
        status: 200,
        headers: {
          ...corsHeaders,
          'Content-Type': 'application/vnd.apple.mpegurl',
          'Cache-Control': `public, max-age=${cacheTtl}`,
        },
        body: processed,
      }
    }

    const passthroughHeaders = { ...corsHeaders, 'Cache-Control': `public, max-age=${cacheTtl}` }
    const upstreamContentType = responseHeaders.get('content-type')
    if (upstreamContentType) {
      passthroughHeaders['Content-Type'] = upstreamContentType
    } else if (/\.ts(\?|$)/i.test(targetUrl)) {
      passthroughHeaders['Content-Type'] = 'video/mp2t'
    }

    return { status: 200, headers: passthroughHeaders, body: content }
  } catch (error) {
    logDebug(debug, `代理处理错误: ${error.message}`)
    return {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ success: false, error: `代理处理错误: ${error.message}`, targetUrl }),
    }
  }
}

export { MEDIA_CONTENT_TYPES }
