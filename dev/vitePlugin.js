// dev/vitePlugin.js
// Vite dev-only 插件：本地开发环境下还原 Cloudflare/Vercel 部署时才有的两个能力：
// 1. 把 index.html 里的 {{PASSWORD}} 占位符替换成 sha256(PASSWORD)，与生产注入行为一致
// 2. 接管 /proxy/* 请求，复用 dev/proxyCore.mjs 做鉴权 + m3u8 重写，替代生产环境的
//    functions/proxy/[[path]].js（Cloudflare）/ api/proxy.js（Vercel）
//
// 只在 `vite dev`（serve）阶段生效，不影响 `vite build` 产物；构建产物的密码注入仍由
// Cloudflare middleware / scripts/vercel-inject-password.mjs 负责。
import { handleProxyRequest, sha256Hex } from './proxyCore.mjs'

/**
 * @param {{password: string, BEARTV_API_URL?: string, PUBLIC_WEB_URL?: string, debug?: boolean, cacheTtl?: number, maxRecursion?: number, userAgents?: string[]}} options
 */
export function localDevPlugin(options) {
  const password = options.password || ''
  const debug = Boolean(options.debug)
  const cacheTtl = options.cacheTtl || 86400
  const maxRecursion = options.maxRecursion || 5
  const userAgents = options.userAgents && options.userAgents.length
    ? options.userAgents
    : ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36']

  return {
    name: 'beartv-local-dev',
    apply: 'serve',

    async transformIndexHtml(html) {
      const hash = password ? await sha256Hex(password) : ''
      let result = html.replace(
        'window.__ENV__.PASSWORD = "{{PASSWORD}}";',
        `window.__ENV__.PASSWORD = "${hash}";`,
      )
      for (const key of ['BEARTV_API_URL', 'PUBLIC_WEB_URL']) {
        result = result.replace(`window.__ENV__.${key} = "{{${key}}}";`, `window.__ENV__.${key} = ${JSON.stringify(options[key] || '').replace(/</g, '\\u003c')};`)
      }
      return result
    },

    configureServer(server) {
      if (password) {
        console.log('[beartv] 本地密码保护已启用（读取自 .env.local 的 PASSWORD）')
      } else {
        console.log('[beartv] 未配置 PASSWORD，本地开发不启用密码保护。可复制 .env.example 为 .env.local 并设置 PASSWORD 来启用。')
      }

      server.middlewares.use(async (req, res, next) => {
        if (!req.url || !req.url.startsWith('/proxy/')) {
          next()
          return
        }

        if (req.method === 'OPTIONS') {
          res.statusCode = 204
          res.setHeader('Access-Control-Allow-Origin', '*')
          res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, POST, OPTIONS')
          res.setHeader('Access-Control-Allow-Headers', '*')
          res.end()
          return
        }

        try {
          const url = new URL(req.url, 'http://localhost')
          const result = await handleProxyRequest(url, { password, debug, cacheTtl, maxRecursion, userAgents })
          res.statusCode = result.status
          for (const [key, value] of Object.entries(result.headers)) {
            res.setHeader(key, value)
          }
          res.end(result.body)
        } catch (error) {
          console.error('[beartv] 本地代理中间件异常:', error)
          res.statusCode = 500
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ success: false, error: error.message }))
        }
      })
    },
  }
}
