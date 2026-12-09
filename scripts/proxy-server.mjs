import { createServer } from 'node:http'
import { handleProxyRequest } from '../dev/proxyCore.mjs'

const host = process.env.PROXY_HOST || '127.0.0.1'
const port = Number.parseInt(process.env.PROXY_PORT || process.env.PORT || '3000', 10)
const password = process.env.PASSWORD || ''
const debug = process.env.DEBUG === 'true'
const cacheTtl = process.env.CACHE_TTL ? Number.parseInt(process.env.CACHE_TTL, 10) : 86400
const maxRecursion = process.env.MAX_RECURSION ? Number.parseInt(process.env.MAX_RECURSION, 10) : 5

const defaultUserAgents = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15',
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
]

let userAgents = defaultUserAgents
try {
  userAgents = process.env.USER_AGENTS_JSON ? JSON.parse(process.env.USER_AGENTS_JSON) : defaultUserAgents
} catch {
  console.warn('[beartv] USER_AGENTS_JSON is invalid; falling back to default user agents.')
}

function writeCorsPreflight(res) {
  res.statusCode = 204
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', '*')
  res.setHeader('Access-Control-Max-Age', '86400')
  res.end()
}

function writeNotFound(res) {
  res.statusCode = 404
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.end(JSON.stringify({ success: false, error: 'Not found' }))
}

const server = createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    writeCorsPreflight(res)
    return
  }

  if (!req.url || !req.url.startsWith('/proxy/')) {
    writeNotFound(res)
    return
  }

  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`)
    const result = await handleProxyRequest(url, { password, debug, cacheTtl, maxRecursion, userAgents })

    res.statusCode = result.status
    for (const [key, value] of Object.entries(result.headers)) {
      res.setHeader(key, value)
    }

    if (req.method === 'HEAD') {
      res.end()
      return
    }

    res.end(result.body)
  } catch (error) {
    console.error('[beartv] proxy server error:', error)
    res.statusCode = 500
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.end(JSON.stringify({ success: false, error: error.message }))
  }
})

server.listen(port, host, () => {
  console.log(`[beartv] proxy server listening at http://${host}:${port}`)
  if (password) {
    console.log('[beartv] proxy password protection is enabled.')
  }
})
