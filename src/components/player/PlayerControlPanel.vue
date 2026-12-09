<template>
  <Teleport to="body">
    <div v-if="open" class="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 px-4 backdrop-blur-md" @click.self="close">
      <div
        class="w-full max-w-sm rounded-panel border border-white/[0.10] bg-ui-surface/95 p-5 shadow-ui-card backdrop-blur-xl"
      >
        <div class="mb-4 flex items-center justify-between">
          <h3 class="text-base font-extrabold text-ui-text">播放控制</h3>
          <button
            type="button"
            class="flex h-9 w-9 items-center justify-center rounded-full text-ui-muted transition hover:bg-white/[0.075] hover:text-ui-text"
            @click="close"
          >
            <AppIcon name="close" :size="19" />
          </button>
        </div>

        <div class="space-y-3">
          <button
            type="button"
            class="ui-card flex w-full items-center justify-between px-4 py-3 text-sm font-semibold text-ui-text transition hover:border-ui-accent/30 hover:bg-white/[0.065]"
            @click="toggleWebFullscreen"
          >
            <span>网页全屏</span>
            <span class="text-xs font-medium text-ui-muted">{{ webFullscreen ? '退出' : '进入' }}</span>
          </button>

          <button
            type="button"
            class="ui-card flex w-full items-center justify-between px-4 py-3 text-sm font-semibold text-ui-text transition hover:border-ui-accent/30 hover:bg-white/[0.065]"
            @click="toggleSystemFullscreen"
          >
            <span>系统全屏</span>
            <span class="text-xs font-medium text-ui-muted">{{ systemFullscreen ? '退出' : '进入' }}</span>
          </button>

          <div class="ui-card px-4 py-3">
            <p class="mb-2 text-sm font-semibold text-ui-text">倍速播放</p>
            <div class="grid grid-cols-4 gap-2">
              <button
                v-for="rate in playbackRates"
                :key="rate"
                type="button"
                class="h-10 rounded-ui border text-xs font-semibold transition focus:outline-none"
                :class="currentRate === rate ? 'border-ui-accent/[0.35] bg-ui-accent/[0.15] text-ui-text' : 'border-white/[0.10] bg-white/[0.035] text-ui-muted hover:text-ui-text'"
                @click="setPlaybackRate(rate)"
              >
                {{ rate }}x
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { ref, onBeforeUnmount, onMounted, watch } from 'vue'
import AppIcon from '@/components/common/AppIcon.vue'
import { PLAYBACK_RATES } from '@/services/playbackRate'

const props = defineProps({
  getPlayer: { type: Function, required: true },
  playbackTitle: { type: String, default: '' },
  playbackRate: { type: Number, default: 1 },
})

const emit = defineEmits(['playback-rate-change'])

const open = ref(false)
const webFullscreen = ref(false)
const systemFullscreen = ref(false)
const currentRate = ref(1)

const playbackRates = PLAYBACK_RATES

function syncState() {
  const art = props.getPlayer?.()
  if (!art) {
    currentRate.value = props.playbackRate || 1
    return
  }
  webFullscreen.value = Boolean(art.fullscreenWeb)
  systemFullscreen.value = Boolean(art.fullscreen)
  currentRate.value = props.playbackRate || art.playbackRate || 1
}

function show() {
  syncState()
  open.value = true
}

function close() {
  open.value = false
}

function toggleWebFullscreen() {
  const art = props.getPlayer?.()
  if (!art) return
  art.fullscreenWeb = !art.fullscreenWeb
  webFullscreen.value = art.fullscreenWeb
}

function toggleSystemFullscreen() {
  const art = props.getPlayer?.()
  if (!art) return
  art.fullscreen = !art.fullscreen
  systemFullscreen.value = art.fullscreen
}

function setPlaybackRate(rate) {
  const art = props.getPlayer?.()
  if (!art) return
  art.playbackRate = rate
  currentRate.value = rate
  emit('playback-rate-change', rate)
}

watch([() => props.playbackTitle, () => props.playbackRate], () => {
  syncState()
})

function onRemoteSettings(event) {
  const action = event.detail?.action
  if (action !== 'settings') return
  if (open.value) {
    close()
  } else {
    show()
  }
  event.preventDefault()
}

onMounted(() => {
  window.addEventListener('beartv:remote-action', onRemoteSettings)
})

onBeforeUnmount(() => {
  window.removeEventListener('beartv:remote-action', onRemoteSettings)
})

defineExpose({ show, close })
</script>
