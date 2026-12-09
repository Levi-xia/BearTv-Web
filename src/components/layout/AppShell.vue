<template>
  <div class="min-h-screen bg-[radial-gradient(circle_at_top,_rgba(255,207,107,0.45),_transparent_44%),linear-gradient(160deg,_#fff6e6_0%,_#fff0d3_40%,_#ffd9e6_100%)] text-brown">
    <!-- <div v-if="showDecor" class="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
      <div class="absolute left-8 top-10 text-5xl opacity-70 animate-floaty">🐻</div>
      <div class="absolute right-10 top-16 text-4xl opacity-70 animate-wobble">🍯</div>
      <div class="absolute bottom-10 left-1/4 text-3xl opacity-50">🌿</div>
    </div> -->

    <header class="relative z-30 border-b border-white/50 bg-white/20 backdrop-blur-xl">
      <div class="mx-auto grid max-w-7xl grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 px-4 py-3 sm:gap-4 sm:px-6 lg:px-8">
        <div />

        <button
          class="flex items-center gap-3 rounded-full px-3 py-1.5 transition hover:bg-white/35"
          aria-label="回到首页初始状态"
          @click="resetHome"
        >
          <img src="/favicon.png" alt="" class="h-12 w-12 shrink-0 rounded-full" />
          <h1 class="text-lg font-black leading-tight text-brown sm:text-xl">熊熊 TV</h1>
        </button>

        <div id="app-header-actions" class="flex min-w-0 items-center justify-end gap-2 text-sm font-bold text-brown-soft">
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

    <main class="relative mx-auto w-full max-w-7xl px-4 py-5 sm:px-6 lg:px-8 lg:py-6">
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
