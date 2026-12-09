import { defineStore } from 'pinia'
import { ref } from 'vue'

/**
 * 全局 UI 状态。
 * 顶栏菜单常驻 AppShell，它打开的弹层由这里控制，
 * 避免通过 Teleport 跨组件搬运 DOM 造成补丁异常。
 */
export const useUiStore = defineStore('ui', () => {
  const settingsOpen = ref(false)
  const historyOpen = ref(false)

  function openSettings() {
    settingsOpen.value = true
  }

  function openHistory() {
    historyOpen.value = true
  }

  function closeAll() {
    settingsOpen.value = false
    historyOpen.value = false
  }

  return {
    settingsOpen,
    historyOpen,
    openSettings,
    openHistory,
    closeAll,
  }
})
