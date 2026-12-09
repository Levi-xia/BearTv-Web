import { ref } from 'vue'

const TOAST_DURATION = 2600
const TOAST_LIMIT = 3

let seq = 0
const toasts = ref([])

function dismiss(id) {
  const index = toasts.value.findIndex(item => item.id === id)
  if (index !== -1) toasts.value.splice(index, 1)
}

/**
 * 展示一个较弱样式的全局提示，用于替代静默失败（如弹幕未找到/请求出错）
 * @param {string} message
 * @param {'error'|'warning'|'info'} [type]
 */
function showToast(message, type = 'info') {
  if (!message) return
  const id = ++seq
  toasts.value.push({ id, message, type })
  if (toasts.value.length > TOAST_LIMIT) {
    toasts.value.splice(0, toasts.value.length - TOAST_LIMIT)
  }
  setTimeout(() => dismiss(id), TOAST_DURATION)
}

export function useToast() {
  return { toasts, showToast, dismiss }
}
