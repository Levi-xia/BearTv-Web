import { defineStore } from 'pinia'
import { ref } from 'vue'
import { STORAGE_KEYS } from '@/config/constants'
import { readString, writeString } from '@/services/storage'
import { isPasswordProtected, isPasswordRequired, isPasswordVerified, verifyPassword } from '@/services/passwordService'

export const useAuthStore = defineStore('auth', () => {
  const passwordModalOpen = ref(false)
  const passwordError = ref('')
  const hasSeenDisclaimer = ref(readString(STORAGE_KEYS.hasSeenDisclaimer, '') === 'true')
  const disclaimerOpen = ref(!hasSeenDisclaimer.value)

  /**
   * 强门禁 guard：搜索、详情、播放、代理等关键操作前必须调用。
   * 已验证（或未启用密码保护）时返回 true，可继续执行。
   * 未验证时打开强制弹窗（不可关闭）并返回 false，调用方必须中止当前操作。
   */
  function requirePassword() {
    if (isPasswordRequired()) {
      passwordError.value = ''
      passwordModalOpen.value = true
      return false
    }
    passwordModalOpen.value = false
    return true
  }

  /** 页面加载时调用，仅用于决定是否需要立即弹出密码框，不代表允许关闭 */
  function refreshGate() {
    return requirePassword()
  }

  async function submitPassword(password) {
    const ok = await verifyPassword(password)
    if (ok) {
      passwordModalOpen.value = false
      passwordError.value = ''
    } else {
      passwordError.value = '密码错误，请重试'
    }
    return ok
  }

  function acknowledgeDisclaimer() {
    hasSeenDisclaimer.value = true
    disclaimerOpen.value = false
    writeString(STORAGE_KEYS.hasSeenDisclaimer, 'true')
  }

  return {
    passwordModalOpen,
    passwordError,
    disclaimerOpen,
    hasSeenDisclaimer,
    isPasswordRequired,
    isPasswordProtected,
    isPasswordVerified,
    requirePassword,
    refreshGate,
    submitPassword,
    acknowledgeDisclaimer,
  }
})
