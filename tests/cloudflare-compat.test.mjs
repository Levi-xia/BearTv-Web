import assert from 'node:assert/strict'
import { createHash, webcrypto } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { onRequest as proxy } from '../functions/proxy/[[path]].js'
import { onRequest as middleware } from '../functions/_middleware.js'

test('Cloudflare keeps its existing proxy path, auth and password injection', async t => {
  const originalFetch = globalThis.fetch
  const originalCrypto = globalThis.crypto
  if (!originalCrypto) globalThis.crypto = webcrypto
  t.after(() => {
    globalThis.fetch = originalFetch
    if (!originalCrypto) delete globalThis.crypto
  })

  const password = 'cloudflare-test-password'
  const auth = createHash('sha256').update(password).digest('hex')
  const timestamp = String(Date.now())
  const target = 'https://example.com/api.php?ac=videolist&wd=%E8%9C%97%E5%B1%85%26%23%25'
  const proxyUrl = url => `https://beartv.example/proxy/${encodeURIComponent(url)}?auth=${auth}&t=${timestamp}`
  const context = (url, env = { PASSWORD: password }) => ({
    request: new Request(proxyUrl(url)),
    env,
    waitUntil() {},
  })

  await t.test('existing /proxy/<encoded-url> returns search JSON unchanged', async () => {
    let requestedUrl
    globalThis.fetch = async url => {
      requestedUrl = url
      return new Response('{"list":[{"vod_id":1}]}', {
        headers: { 'content-type': 'application/json' },
      })
    }
    const res = await proxy(context(target))
    assert.equal(res.status, 200)
    assert.equal(requestedUrl, target)
    assert.equal((await res.json()).list[0].vod_id, 1)
  })

  await t.test('missing password and invalid authentication still return 401', async () => {
    globalThis.fetch = async () => { throw new Error('Unauthorized request reached upstream') }
    for (const env of [{}, { PASSWORD: 'wrong-password' }]) {
      const res = await proxy(context(target, env))
      assert.equal(res.status, 401)
    }
  })

  await t.test('playlists retain /proxy/ paths and authentication for segments and keys', async () => {
    globalThis.fetch = async () => new Response(
      '#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="secret.key"\n#EXTINF:5,\nsegment.ts\n#EXT-X-ENDLIST\n',
      { headers: { 'content-type': 'application/vnd.apple.mpegurl' } },
    )
    const res = await proxy(context('https://example.com/video/index.m3u8'))
    assert.equal(res.status, 200)
    const playlist = await res.text()
    for (const file of ['secret.key', 'segment.ts']) {
      assert.ok(playlist.includes(`/proxy/${encodeURIComponent(`https://example.com/video/${file}`)}?auth=${auth}&t=${timestamp}`))
    }
  })

  await t.test('plain Vite HTML retains the placeholder for Cloudflare runtime injection', async () => {
    const html = await readFile(new URL('../dist/index.html', import.meta.url), 'utf8')
    assert.ok(html.includes('window.__ENV__.PASSWORD = "{{PASSWORD}}";'))
    const res = await middleware({
      env: { PASSWORD: password },
      next: async () => new Response(html, { headers: { 'content-type': 'text/html' } }),
    })
    const injected = await res.text()
    assert.ok(injected.includes(`window.__ENV__.PASSWORD = "${auth}";`))
    assert.ok(!injected.includes('window.__ENV__.PASSWORD = "{{PASSWORD}}";'))
  })

  await t.test('middleware preserves JSON responses used by account and sync APIs', async () => {
    const upstream = new Response('{"ok":true}', { headers: { 'content-type': 'application/json' } })
    const res = await middleware({ env: { PASSWORD: password }, next: async () => upstream })
    assert.equal(res, upstream)
    assert.deepEqual(await res.json(), { ok: true })
  })
})
