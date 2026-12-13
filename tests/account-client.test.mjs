import { test, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { getBackendUrl, getPublicWebUrl, mutationId } from '../src/services/backendConfig.js'
import { request, saveCloudSession, clearCloudSession, getCloudSession, sendKeepalive } from '../src/services/accountClient.js'
import { watchRoomSocket, joinWatchRoom } from '../src/services/watchRoomClient.js'

const originalFetch = globalThis.fetch
const originalWindow = globalThis.window
const originalStorage = globalThis.localStorage
const originalSocket = globalThis.WebSocket
let values
beforeEach(() => {
  values = new Map()
  globalThis.window = { __ENV__: { BEARTV_API_URL: 'https://api.example', PUBLIC_WEB_URL: 'https://public.example' } }
  globalThis.localStorage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) }
  clearCloudSession()
})
afterEach(() => {
  clearCloudSession()
  globalThis.fetch = originalFetch
  globalThis.window = originalWindow
  globalThis.localStorage = originalStorage
  globalThis.WebSocket = originalSocket
})
const success = data => Response.json({ success: true, data })

test('cross-origin requests use configured backend and Bearer, omit cookies', async () => {
  saveCloudSession({ token: 'a'.repeat(43), expiresAt: Date.now() + 15 * 86400000, sessionId: 's1', user: { id: 'u1' } })
  let sent
  globalThis.fetch = async (url, options) => { sent = { url, options }; return success({ user: { id: 'u1' } }) }
  await request('/auth/me')
  assert.equal(sent.url, 'https://api.example/api/v1/auth/me')
  assert.equal(sent.options.credentials, 'omit')
  assert.equal(sent.options.headers.authorization, `Bearer ${'a'.repeat(43)}`)
  assert.equal(values.has('beartv.cloudSession.v1'), true)
  assert.equal(getPublicWebUrl(), 'https://public.example')
})

test('expired sessions and sessions from a different backend are removed', () => {
  saveCloudSession({ token: 'a'.repeat(43), expiresAt: Date.now() - 1 })
  assert.equal(getCloudSession(), null)
  assert.equal(values.size, 0)
  saveCloudSession({ token: 'a'.repeat(43), expiresAt: Date.now() + 100000 })
  window.__ENV__.BEARTV_API_URL = 'https://different.example'
  assert.equal(getCloudSession(), null)
  assert.equal(values.size, 0)
})

test('no backend does not silently fall back to Pages /api; unsafe URLs are rejected', async () => {
  window.__ENV__.BEARTV_API_URL = ''
  await assert.rejects(request('/auth/me'), error => error.code === 'UNSUPPORTED')
  window.__ENV__.BEARTV_API_URL = 'https://username:password@example.com'
  assert.throws(getBackendUrl, /origin/)
  window.__ENV__.BEARTV_API_URL = 'https://example.com/path'
  await assert.rejects(request('/auth/me'), error => error.code === 'BAD_CONFIG')
})

test('late response from a previous account cannot apply after session changes', async () => {
  saveCloudSession({ token: 'a'.repeat(43), expiresAt: Date.now() + 100000 })
  let respond
  globalThis.fetch = () => new Promise(resolve => { respond = resolve })
  const pending = request('/sync')
  saveCloudSession({ token: 'b'.repeat(43), expiresAt: Date.now() + 100000 })
  respond(success({ history: [{ id: 'old-account' }] }))
  await assert.rejects(pending, error => error.code === 'SESSION_CHANGED')
  assert.equal(getCloudSession().token, 'b'.repeat(43))
})

test('keepalive waits for acknowledgement and includes authentication and mutation id', async () => {
  saveCloudSession({ token: 'a'.repeat(43), expiresAt: Date.now() + 100000 })
  let sent
  globalThis.fetch = async (url, options) => { sent = { url, options }; return success({ acceptedHistory: ['ffzy::42'] }) }
  const ack = await sendKeepalive('/sync', { history: [{ id: '42', sourceId: 'ffzy' }] })
  assert.deepEqual(ack.acceptedHistory, ['ffzy::42'])
  assert.equal(sent.url, 'https://api.example/api/v1/playback/sync')
  assert.equal(sent.options.keepalive, true)
  assert.match(JSON.parse(sent.options.body).mutationId, /^[a-f0-9-]{36}$/)
  globalThis.fetch = () => { throw Error('oversized body reached network') }
  assert.equal(await sendKeepalive('/sync', { history: ['x'.repeat(50 * 1024)] }), null)
})

test('socket uses initial join ticket then gets a fresh ticket on reconnect; session token stays out of URL', async () => {
  saveCloudSession({ token: 'a'.repeat(43), expiresAt: Date.now() + 100000 })
  const requests = []
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options })
    return success(url.endsWith('/join')
      ? { ticket: 'first-ticket', ticketExpiresAt: Date.now() + 60000 }
      : { ticket: 'fresh-ticket', ticketExpiresAt: Date.now() + 60000 })
  }
  globalThis.WebSocket = class { constructor(url) { this.url = String(url) } }
  const id = 'a'.repeat(32)
  await joinWatchRoom(id, 'invite')
  const first = await watchRoomSocket(id)
  assert.match(first.url, /^wss:\/\/api.example\/api\/v1\/watch\/rooms\//)
  assert.equal(new URL(first.url).searchParams.get('ticket'), 'first-ticket')
  assert.equal(requests.length, 1)
  const second = await watchRoomSocket(id)
  assert.equal(new URL(second.url).searchParams.get('ticket'), 'fresh-ticket')
  assert.equal(requests.length, 2)
  assert.ok(requests[1].url.endsWith('/connection-ticket'))
  assert.ok(!second.url.includes('a'.repeat(43)))
})

test('HTTP NAS without crypto.randomUUID still generates a valid mutation id', () => {
  const descriptor = Object.getOwnPropertyDescriptor(crypto, 'randomUUID')
  Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true })
  try {
    assert.match(mutationId(), /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/)
  } finally {
    if (descriptor) Object.defineProperty(crypto, 'randomUUID', descriptor)
    else delete crypto.randomUUID
  }
})
