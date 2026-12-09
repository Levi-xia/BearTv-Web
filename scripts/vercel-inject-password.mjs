import { readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { loadEnv } from 'vite'

const indexPath = join(process.cwd(), 'dist', 'index.html')
const env = loadEnv('production', process.cwd(), '')
const value = key => process.env[key] ?? env[key] ?? ''
const password = value('PASSWORD')
const passwordHash = password ? createHash('sha256').update(password).digest('hex') : ''

const html = await readFile(indexPath, 'utf8')
let nextHtml = html.replace(
  'window.__ENV__.PASSWORD = "{{PASSWORD}}";',
  `window.__ENV__.PASSWORD = "${passwordHash}";`,
)
for (const key of [
  'BEARTV_API_URL',
  'PUBLIC_WEB_URL',
  'CMS_SITES_JSON',
  'DEFAULT_SELECTED_JSON',
  'DANMAKU_BASE_URL',
  'DANMAKU_TOKEN',
  'DANMAKU_NAME',
]) {
  nextHtml = nextHtml.replace(`window.__ENV__.${key} = "{{${key}}}";`, `window.__ENV__.${key} = ${JSON.stringify(value(key)).replace(/</g, '\\u003c')};`)
}

await writeFile(indexPath, nextHtml)
