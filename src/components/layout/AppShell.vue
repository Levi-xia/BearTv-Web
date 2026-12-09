<template>
  <div class="min-h-screen bg-[radial-gradient(circle_at_50%_-10%,_rgba(78,168,255,0.16),_transparent_34%),radial-gradient(circle_at_100%_18%,_rgba(0,229,255,0.07),_transparent_28%),linear-gradient(180deg,_#04060D_0%,_#060A14_100%)] text-ui-text">
    <header class="relative z-30 border-b border-white/[0.08] bg-ui-canvas/75 backdrop-blur-xl">
      <div class="mx-auto grid max-w-7xl grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 px-4 py-3 sm:gap-4 sm:px-6 lg:px-8">
        <div />

        <button
          class="flex items-center gap-3 rounded-full px-3 py-1.5 transition hover:bg-white/[0.07]"
          aria-label="回到首页初始状态"
          @click="resetHome"
        >
          <img src="/favicon.png" alt="" class="h-10 w-10 shrink-0 rounded-xl object-cover shadow-ui-soft sm:h-11 sm:w-11" />
          <h1 class="text-lg font-extrabold leading-tight tracking-wide text-ui-text sm:text-xl">熊熊 TV</h1>
        </button>

        <div id="app-header-actions" class="flex min-w-0 items-center justify-end gap-2 text-sm font-bold text-ui-muted">
          <!-- 菜单常驻顶栏：不依赖任何页面 Teleport，任何状态下都不会消失 -->
          <HomeActionMenu
            v-if="isHome"
            :history-count="videoStore.viewingHistory.length"
            @settings="uiStore.openSettings()"
            @history="uiStore.openHistory()"
            @account="openAccount"
            @join-room="$emit('join-room')"
          />
          <slot name="header-actions" />
        </div>
      </div>
    </header>

    <main class="relative mx-auto w-full max-w-7xl px-4 py-5 sm:px-6 lg:px-8 lg:py-7">
      <slot />
    </main>

    <AccountOverlays />
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useSearchStore } from '@/stores/searchStore'
import { useVideoStore } from '@/stores/videoStore'
import { useAccountStore } from '@/stores/accountStore'
import { useUiStore } from '@/stores/uiStore'
import HomeActionMenu from '@/components/common/HomeActionMenu.vue'
import AccountOverlays from '@/components/account/AccountOverlays.vue'

const emit = defineEmits(['join-room'])

const route = useRoute()
const router = useRouter()
const searchStore = useSearchStore()
const videoStore = useVideoStore()
const accountStore = useAccountStore()
const uiStore = useUiStore()

const isHome = computed(() => route.name === 'home')

function openAccount() {
  if (accountStore.isAuthed) accountStore.openPanel()
  else accountStore.openLogin()
}

function resetHome() {
  searchStore.resetSearch()
  uiStore.closeAll()
  if (route.name !== 'home') {
    router.push({ name: 'home' })
  }
}
</script>
