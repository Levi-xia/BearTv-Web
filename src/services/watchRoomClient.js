import { request } from './accountClient.js'
import { getBackendUrl } from './backendConfig.js'
export { roomsEnabled } from './backendCapabilities.js'
const tickets = new Map()
function remember(id, data) {
  if (data.ticket) tickets.set(id, { ticket: data.ticket, expiresAt: data.ticketExpiresAt })
  return data
}
export async function createWatchRoom(content, playback) {
  const data = await request('/watch/rooms', { method: 'POST', body: { content, playback } })
  return remember(data.roomId, data)
}
export async function joinWatchRoom(id, invite) {
  return remember(id, await request(`/watch/rooms/${id}/join`, { method: 'POST', body: { invite } }))
}
export const leaveWatchRoom = id => request(`/watch/rooms/${id}/leave`, { method: 'POST', body: {} })
export async function watchRoomSocket(id) {
  let item = tickets.get(id)
  tickets.delete(id)
  if (!item || item.expiresAt <= Date.now()) {
    const data = await request(`/watch/rooms/${id}/connection-ticket`, { method: 'POST', body: {} })
    item = { ticket: data.ticket }
  }
  const url = new URL(`/api/v1/watch/rooms/${id}/socket`, getBackendUrl())
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  url.searchParams.set('ticket', item.ticket)
  return new WebSocket(url)
}
