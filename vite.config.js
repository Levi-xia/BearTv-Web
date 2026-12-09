import { fileURLToPath, URL } from 'node:url'
import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import { localDevPlugin } from './dev/vitePlugin.js'

function configString(value) {
  if (value == null || value === '') return ''
  return typeof value === 'string' ? value : JSON.stringify(value)
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // 配置文件与环境变量统一使用无 VITE_ 前缀的公开配置键。
  // 这里只在 Node 侧读取，再转换成客户端需要的内部构建变量。
  const env = loadEnv(mode, process.cwd(), '')
  const appConfig = Object.fromEntries([
    ['CMS_SITES_JSON', env.CMS_SITES_JSON],
    ['DEFAULT_SELECTED_JSON', env.DEFAULT_SELECTED_JSON],
    ['DANMAKU_BASE_URL', env.DANMAKU_BASE_URL],
    ['DANMAKU_TOKEN', env.DANMAKU_TOKEN],
    ['DANMAKU_NAME', env.DANMAKU_NAME],
    ['BEARTV_API_URL', env.BEARTV_API_URL],
  ].map(([key, value]) => [key, configString(value)]))
  const define = {
    __BEARTV_CONFIG__: JSON.stringify(appConfig),
  }

  let userAgents
  try {
    userAgents = env.USER_AGENTS_JSON ? JSON.parse(env.USER_AGENTS_JSON) : undefined
  } catch {
    userAgents = undefined
  }

  return {
    plugins: [
      vue(),
      localDevPlugin({
        BEARTV_API_URL: appConfig.BEARTV_API_URL,
        PUBLIC_WEB_URL: env.PUBLIC_WEB_URL || '',
        password: env.PASSWORD || '',
        debug: env.DEBUG === 'true',
        cacheTtl: env.CACHE_TTL ? parseInt(env.CACHE_TTL, 10) : undefined,
        maxRecursion: env.MAX_RECURSION ? parseInt(env.MAX_RECURSION, 10) : undefined,
        userAgents,
      }),
    ],
    define,
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
  }
})
