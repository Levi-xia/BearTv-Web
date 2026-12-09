import { getEffectiveBackendUrl, reloadConfig } from '../config/configRuntime.js'

function publicUrl(runtime, build) {
  const value = runtime && !runtime.startsWith('{{') ? runtime : build
  if (!value) return ''
  let url
  try { url = new URL(value) } catch { throw new Error('后端及邀请页地址必须是完整的 http(s) origin') }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('后端及邀请页地址必须是完整的 http(s) origin')
  }
  return url.origin
}

function rawBackendUrlCandidate() {
  const runtime = globalThis.window?.__ENV__ || {}
  const compiled = typeof __BEARTV_CONFIG__ !== 'undefined' ? __BEARTV_CONFIG__ : {}
  const values = [
    runtime.BEARTV_API_URL,
    compiled.BEARTV_API_URL,
  ]
  return values.find(value => value && !String(value).startsWith('{{')) || ''
}

export function getBackendUrl() {
  // Runtime values can change after this module is first imported.
  reloadConfig()
  const effective = getEffectiveBackendUrl()
  // If validation rejected the only deployment value, surface that error
  // instead of treating it as an intentionally unconfigured backend.
  return publicUrl(effective || rawBackendUrlCandidate())
}
export function getPublicWebUrl() {
  return publicUrl(globalThis.window?.__ENV__?.PUBLIC_WEB_URL) || globalThis.location?.origin || ''
}
export function mutationId() {
  if (crypto.randomUUID) return crypto.randomUUID()
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 15) | 64
  bytes[8] = (bytes[8] & 63) | 128
  const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`
}
