import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { runInNewContext } from 'node:vm'
import { onRequest } from '../functions/_middleware.js'

test('Docker runtime config sets public client configuration and preserves password injection', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'beartv-runtime-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const file = join(directory, 'runtime-config.js')
  const result = spawnSync(process.execPath, ['scripts/write-runtime-config.mjs', file], {
    env: {
      ...process.env,
      BEARTV_API_URL: 'https://api.example',
      PUBLIC_WEB_URL: 'https://watch.example',
      CMS_SITES_JSON: '[{"id":"source_a"}]',
      DEFAULT_SELECTED_JSON: '["source_a"]',
      DANMAKU_BASE_URL: 'https://danmu.example',
      DANMAKU_TOKEN: 'runtime-token',
      DANMAKU_NAME: 'Runtime host',
      PASSWORD: 'never-expose-this',
    },
  })
  assert.equal(result.status, 0, result.stderr.toString())
  const script = await readFile(file, 'utf8')
  const context = { window: { __ENV__: { PASSWORD: 'existing-hash' } } }
  runInNewContext(script, context)
  assert.equal(context.window.__ENV__.BEARTV_API_URL, 'https://api.example')
  assert.equal(context.window.__ENV__.PASSWORD, 'existing-hash')
  assert.equal(context.window.__ENV__.CMS_SITES_JSON, '[{"id":"source_a"}]')
  assert.equal(context.window.__ENV__.DANMAKU_TOKEN, 'runtime-token')
  assert.ok(!script.includes('never-expose-this'))
})

test('Pages config injection needs no DB or room binding and escapes script markup', async () => {
  const html = await readFile('index.html', 'utf8')
  const response = await onRequest({
    env: { BEARTV_API_URL: 'https://api.example', PUBLIC_WEB_URL: '</script>' },
    next: async () => new Response(html, { headers: { 'content-type': 'text/html' } }),
  })
  const output = await response.text()
  assert.ok(output.includes('window.__ENV__.BEARTV_API_URL = \"https://api.example\";'))
  assert.ok(output.includes('window.__ENV__.PUBLIC_WEB_URL = \"\\u003c/script>\";'))
  assert.ok(!output.includes('WATCH_ROOM'))
  assert.ok(output.includes('window.__ENV__.PASSWORD = \"\";'))
})

test('invalid backend config does not fail container initialization or publish URL credentials', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'beartv-runtime-invalid-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const file = join(directory, 'runtime-config.js')
  const result = spawnSync(process.execPath, ['scripts/write-runtime-config.mjs', file], {
    env: { ...process.env, BEARTV_API_URL: 'https://user:private-password@api.example', PUBLIC_WEB_URL: '' },
  })
  assert.equal(result.status, 0)
  const script = await readFile(file, 'utf8')
  assert.ok(!script.includes('private-password'))
  assert.ok(script.includes('invalid-backend-configuration'))
})
