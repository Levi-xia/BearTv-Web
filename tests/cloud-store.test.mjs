import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const directory = await mkdtemp(join(tmpdir(), 'beartv-store-tests-'))
after(() => rm(directory, { recursive: true, force: true }))
const bundle = await build({
  stdin: {
    contents: `
      export {createPinia,setActivePinia} from 'pinia';
      export {useAccountStore} from '@/stores/accountStore';
      export {useVideoStore} from '@/stores/videoStore';
      export {startSync,stopSync,flushNow,pullNow,syncStatus,restartSyncPreservingChanges} from '@/services/syncEngine';
      export {saveCloudSession,getCloudSession,clearCloudSession} from '@/services/accountClient';
      export {STORAGE_KEYS} from '@/config/constants';
    `,
    resolveDir: process.cwd(), sourcefile: 'cloud-store-fixture.js',
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
  define: { 'import.meta.env': '{}', 'process.env.NODE_ENV': '"production"', '__VUE_OPTIONS_API__': 'true', '__VUE_PROD_DEVTOOLS__': 'false', '__VUE_PROD_HYDRATION_MISMATCH_DETAILS__': 'false' },
  plugins: [{
    name: 'source-alias',
    setup(builder) { builder.onResolve({ filter: /^@\// }, args => ({ path: resolve('src', `${args.path.slice(2)}.js`) })) },
  }],
})
let number = 0
async function fixture(t) {
  const original = { window: globalThis.window, document: globalThis.document, localStorage: globalThis.localStorage, fetch: globalThis.fetch, setTimeout: globalThis.setTimeout }
  const timer = globalThis.setTimeout
  globalThis.setTimeout = (...args) => { const handle = timer(...args); handle.unref?.(); return handle }
  const values = new Map()
  const target = new EventTarget()
  globalThis.window = Object.assign(target, {
    __ENV__: { BEARTV_API_URL: 'https://api.example' },
    setTimeout: globalThis.setTimeout, clearTimeout,
    setInterval: (...args) => { const handle = setInterval(...args); handle.unref?.(); return handle }, clearInterval,
  })
  globalThis.document = Object.assign(new EventTarget(), { hidden: false, createElement: () => ({}) })
  globalThis.localStorage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) }
  const file = join(directory, `fixture-${++number}.mjs`)
  await writeFile(file, bundle.outputFiles[0].text)
  const m = await import(pathToFileURL(file))
  m.setActivePinia(m.createPinia())
  const video = m.useVideoStore()
  const requests = []
  const defaultFetch = async (url, options) => {
    requests.push({ url, options })
    const body = options.body ? JSON.parse(options.body) : {}
    const data = url.endsWith('/capabilities') ? { service: 'beartv-server', apiVersion: 1, initialized: true, features: { accounts: true, watchRooms: true }, room: { requiresLogin: true } }
      : url.endsWith('/auth/me') ? { user: null }
      : url.endsWith('/playback/sync') ? {
        acceptedHistory: (body.history || []).map(item => `${item.sourceId}::${item.id}`),
        acceptedProgress: Object.keys(body.progress || {}), acceptedDeletes: body.deletedHistory || [], acceptedClearAt: body.historyClearedAt || 0, rejected: [],
      } : { history: [], progress: {}, historyClearedAt: 0 }
    return Response.json({ success: true, data })
  }
  globalThis.fetch = defaultFetch
  t.after(async () => {
    globalThis.fetch = defaultFetch
    await m.useAccountStore().logout()
    m.stopSync()
    Object.assign(globalThis, original)
  })
  return { m, video, values, requests }
}

test('login keeps guest browser data separate; logout restores the exact guest record', async t => {
  const { m, video, values } = await fixture(t)
  const guest = [{ sourceId: 'guest', id: 'local', updatedAt: Date.now(), title: '本机记录' }]
  values.set(m.STORAGE_KEYS.viewingHistory, JSON.stringify(guest))
  video.setPersistenceMode('cloud'); video.setPersistenceMode('local')
  const defaultFetch = globalThis.fetch
  const cloud = [{ sourceId: 'ffzy', id: '42', title: '云端记录', updatedAt: Date.now() }]
  globalThis.fetch = async (url, options) => url.endsWith('/auth/login')
    ? Response.json({ success: true, data: { token: 'a'.repeat(43), expiresAt: Date.now() + 15 * 86400000, sessionId: 's1', user: { id: 'user1', username: 'user1', role: 'user' }, state: { history: cloud, progress: {} } } })
    : defaultFetch(url, options)
  const account = m.useAccountStore()
  assert.equal(await account.login('user1', 'test-password'), true)
  assert.equal(video.persistenceMode, 'cloud')
  assert.equal(video.viewingHistory[0].id, '42')
  video.setCurrentDetail({ sourceId: 'ffzy', id: '43', title: '新播放' })
  assert.deepEqual(JSON.parse(values.get(m.STORAGE_KEYS.viewingHistory)), guest)
  assert.ok(values.get('beartv.cloudSession.v1'))
  await account.logout()
  assert.equal(video.persistenceMode, 'local')
  assert.deepEqual(video.viewingHistory.map(item => item.id), ['local'])
  assert.equal(values.has('beartv.cloudSession.v1'), false)
})

test('a fresh app instance restores the persisted session without mixing guest records', async t => {
  const { m, video, values } = await fixture(t)
  values.set('beartv.cloudSession.v1', JSON.stringify({ backend: 'https://api.example', token: 'a'.repeat(43), expiresAt: Date.now() + 15 * 86400000, sessionId: 's1', userId: 'user1' }))
  values.set(m.STORAGE_KEYS.lastAccountId, 'user1')
  const defaultFetch = globalThis.fetch
  globalThis.fetch = async (url, options) => url.endsWith('/auth/me')
    ? Response.json({ success: true, data: { user: { id: 'user1', username: 'user1', role: 'user' }, state: { history: [{ sourceId: 'ffzy', id: '42', updatedAt: Date.now() }], progress: {} } } })
    : defaultFetch(url, options)
  const account = m.useAccountStore()
  await account.init()
  assert.equal(account.isAuthed, true)
  assert.equal(video.persistenceMode, 'cloud')
  assert.equal(video.viewingHistory[0].id, '42')
})

test('pull cannot restore a pending deletion', async t => {
  const { m, video } = await fixture(t)
  m.saveCloudSession({ token: 'a'.repeat(43), expiresAt: Date.now() + 100000 })
  video.setPersistenceMode('cloud')
  video.replaceCloudState({
    history: [{ sourceId: 'ffzy', id: '42', updatedAt: Date.now() }],
    progress: { ffzy_42_0_0: { currentTime: 20, duration: 100, updatedAt: Date.now() } },
  })
  m.startSync()
  video.removeHistoryItem('ffzy', '42')
  globalThis.fetch = async () => Response.json({ success: true, data: {
    history: [{ sourceId: 'ffzy', id: '42', updatedAt: Date.now() }],
    progress: { ffzy_42_0_0: { currentTime: 20, duration: 100, updatedAt: Date.now() } },
  } })
  await m.pullNow()
  assert.equal(video.viewingHistory.length, 0)
  assert.deepEqual(Object.keys(video.playbackProgress), [])
  m.stopSync()
})

test('playback changed while pulling is merged instead of overwritten', async t => {
  const { m, video } = await fixture(t)
  m.saveCloudSession({ token: 'a'.repeat(43), expiresAt: Date.now() + 100000 })
  video.setPersistenceMode('cloud')
  m.startSync()
  let respond
  globalThis.fetch = () => new Promise(resolve => { respond = resolve })
  const pulling = m.pullNow()
  video.setProgress('ffzy_42_0_0', { currentTime: 30, duration: 100 })
  respond(Response.json({ success: true, data: { history: [], progress: { ffzy_42_0_0: { currentTime: 3, duration: 100, updatedAt: Date.now() - 1000 } } } }))
  await pulling
  assert.equal(video.playbackProgress.ffzy_42_0_0.currentTime, 30)
  m.stopSync()
})

test('old account push response cannot clear the new account pending state', async t => {
  const { m, video } = await fixture(t)
  video.setPersistenceMode('cloud')
  m.saveCloudSession({ token: 'a'.repeat(43), expiresAt: Date.now() + 100000 })
  m.startSync()
  video.setProgress('ffzy_42_0_0', { currentTime: 10, duration: 100 })
  let respond
  const defaultFetch = globalThis.fetch
  globalThis.fetch = () => new Promise(resolve => { respond = resolve })
  const pushing = m.flushNow()
  m.stopSync()
  m.saveCloudSession({ token: 'b'.repeat(43), expiresAt: Date.now() + 100000 })
  video.replaceCloudState({})
  m.startSync()
  video.setProgress('ffzy_99_0_0', { currentTime: 99, duration: 100 })
  respond(Response.json({ success: true, data: { acceptedProgress: ['ffzy_42_0_0'], acceptedHistory: [], acceptedDeletes: [] } }))
  await pushing
  assert.equal(m.syncStatus.pending, true)
  assert.equal(video.playbackProgress.ffzy_99_0_0.currentTime, 99)
  globalThis.fetch = defaultFetch
  await m.flushNow()
  assert.equal(m.syncStatus.pending, false)
})

test('rotating credentials preserves unsent progress until the new session confirms it', async t => {
  const { m, video, requests } = await fixture(t)
  video.setPersistenceMode('cloud')
  m.saveCloudSession({ token: 'a'.repeat(43), expiresAt: Date.now() + 100000 })
  m.startSync()
  video.setProgress('ffzy_42_0_0', { currentTime: 40, duration: 100 })
  const defaultFetch = globalThis.fetch
  const attempted = []
  globalThis.fetch = async (url, options) => { attempted.push(JSON.parse(options.body).mutationId); throw Error('network unavailable') }
  await m.flushNow()
  assert.equal(m.syncStatus.pending, true)
  globalThis.fetch = defaultFetch
  m.saveCloudSession({ token: 'b'.repeat(43), expiresAt: Date.now() + 100000 })
  m.restartSyncPreservingChanges()
  assert.equal(m.syncStatus.pending, true)
  await m.flushNow()
  assert.equal(JSON.parse(requests.at(-1).options.body).mutationId, attempted[0])
  assert.equal(m.syncStatus.pending, false)
  assert.equal(video.playbackProgress.ffzy_42_0_0.currentTime, 40)
})

test('clearing cloud playback waits for explicit clear-watermark acknowledgement', async t => {
  const { m, video } = await fixture(t)
  video.setPersistenceMode('cloud')
  m.saveCloudSession({ token: 'a'.repeat(43), expiresAt: Date.now() + 100000 })
  video.replaceCloudState({ history: [{ sourceId: 'ffzy', id: '42', updatedAt: Date.now() }] })
  m.startSync()
  video.clearViewingHistory()
  assert.equal(m.syncStatus.pending, true)
  await m.flushNow()
  assert.equal(m.syncStatus.pending, false)
  assert.equal(video.viewingHistory.length, 0)
})
