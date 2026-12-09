import { writeFile } from 'node:fs/promises'
const target = process.argv[2]
if (!target) throw new Error('Usage: node scripts/write-runtime-config.mjs <runtime-config.js>')
const keys = [
  'BEARTV_API_URL',
  'PUBLIC_WEB_URL',
  'CMS_SITES_JSON',
  'DEFAULT_SELECTED_JSON',
  'DANMAKU_BASE_URL',
  'DANMAKU_TOKEN',
  'DANMAKU_NAME',
]
const config = Object.fromEntries(keys.map(key => [
  key,
  process.env[key] || '',
]))
for (const [key, value] of Object.entries(config)) {
  if (!value || !['BEARTV_API_URL', 'PUBLIC_WEB_URL'].includes(key)) continue
  try {
    const url = new URL(value)
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw new Error()
  } catch {
    // Keep basic playback running; do not publish accidental URL credentials.
    config[key] = 'invalid-backend-configuration'
    console.warn(`[beartv] ${key} is invalid; cloud configuration needs correction`)
  }
}
await writeFile(target, `window.__ENV__ = window.__ENV__ || {};\nObject.assign(window.__ENV__, ${JSON.stringify(config).replace(/</g, '\\u003c')});\n`)
