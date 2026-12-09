import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import test from 'node:test'
import axios from 'axios'
import handler from '../api/proxy.js'

function response() {
  return {
    headers: {},
    statusCode: 200,
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; return this },
    removeHeader(name) { delete this.headers[name.toLowerCase()]; return this },
    status(code) { this.statusCode = code; return this },
    send(body) { this.body = body; return this },
    json(body) { this.body = body; return this },
    end() { this.writableEnded = true; return this },
  }
}

test('Vercel proxy routing, target encoding and password modes', async t => {
  const previousPassword = process.env.PASSWORD
  const previousAdapter = axios.defaults.adapter
  const requests = []
  axios.defaults.adapter = async config => {
    requests.push(config.url)
    return {
      data: '{"list":[{"vod_id":1}]}',
      status: 200,
      headers: { 'content-type': 'application/json' },
      config,
    }
  }
  t.after(() => {
    axios.defaults.adapter = previousAdapter
    if (previousPassword === undefined) delete process.env.PASSWORD
    else process.env.PASSWORD = previousPassword
  })

  const target = 'https://example.com/api.php?ac=videolist&wd=%E8%9C%97%E5%B1%85%26%23%25'
  const config = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8'))
  const rewrite = config.rewrites.find(rule => rule.source === '/proxy/:path*')
  const destination = rewrite.destination.replace(':path*', encodeURIComponent(target))
  const query = Object.fromEntries(new URL(destination, 'https://beartv.example').searchParams)

  await t.test('rewrite invokes a fixed function and excludes API from the SPA fallback', () => {
    assert.equal(destination.split('?')[0], '/api/proxy')
    assert.equal(query.url, target)
    assert.deepEqual(config.rewrites.map(rule => rule.source), ['/proxy/:path*', '/play', '/watch-room/:roomId', '/'])
  })

  await t.test('missing PASSWORD rejects requests like LeviTV and Cloudflare', async () => {
    delete process.env.PASSWORD
    const res = response()
    await handler({ method: 'GET', url: destination, query, headers: {} }, res)
    assert.equal(res.statusCode, 401)
    assert.equal(requests.length, 0)
  })

  await t.test('protected requests require valid authentication', async () => {
    process.env.PASSWORD = 'proxy-test-password'
    const count = requests.length
    const denied = response()
    await handler({ method: 'GET', url: '/api/proxy', query, headers: {} }, denied)
    assert.equal(denied.statusCode, 401)
    assert.equal(requests.length, count)

    const auth = createHash('sha256').update(process.env.PASSWORD).digest('hex')
    const allowed = response()
    await handler({
      method: 'GET', url: '/api/proxy',
      query: { ...query, auth, t: String(Date.now()) }, headers: {},
    }, allowed)
    assert.equal(allowed.statusCode, 200)
    assert.equal(allowed.headers['content-type'], 'application/json')
    assert.equal(JSON.parse(allowed.body).list[0].vod_id, 1)
    assert.equal(requests.at(-1), target)

    const expired = response()
    await handler({
      method: 'GET', url: '/api/proxy',
      query: { ...query, auth, t: String(Date.now() - 11 * 60 * 1000) }, headers: {},
    }, expired)
    assert.equal(expired.statusCode, 401)
  })

  await t.test('OPTIONS does not fetch upstream', async () => {
    const count = requests.length
    const res = response()
    await handler({ method: 'OPTIONS', url: '/api/proxy', query: {}, headers: {} }, res)
    assert.equal(res.statusCode, 204)
    assert.equal(requests.length, count)
  })
})
