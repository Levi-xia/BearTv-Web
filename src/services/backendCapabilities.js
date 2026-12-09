import { reactive, computed } from 'vue'
import { request } from './accountClient.js'
export const capabilities = reactive({ checked: false, accounts: false, watchRooms: false, initialized: false })
export const roomsEnabled = computed(() => capabilities.watchRooms)
let task
export async function checkCapabilities() {
  if (task) return task
  task = request('/capabilities').then(data => {
    if (data.service !== 'beartv-server' || data.apiVersion !== 1) throw Error('后端接口版本不兼容')
    capabilities.accounts = Boolean(data.features?.accounts)
    capabilities.watchRooms = Boolean(data.features?.watchRooms)
    capabilities.initialized = data.initialized !== false
    capabilities.checked = true
    return data
  }).catch(error => {
    capabilities.checked = true
    capabilities.accounts = false
    capabilities.watchRooms = false
    throw error
  }).finally(() => { task = null })
  return task
}
