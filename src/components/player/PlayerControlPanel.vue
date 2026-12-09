<template>
  <Teleport to="body">
    <div v-if="open" class="fixed inset-0 z-[100] flex items-center justify-center bg-[#120d09]/70 px-4 backdrop-blur-sm" @click.self="close">
      <div
        class="w-full max-w-sm rounded-[2rem] border-4 border-white/75 bg-[#fff7e8] p-5 shadow-[0_12px_35px_rgba(60,37,24,0.25)]"
      >
        <div class="mb-4 flex items-center justify-between">
          <h3 class="text-base font-black text-brown">播放控制</h3>
          <button
            type="button"
            class="flex h-9 w-9 items-center justify-center rounded-full border-2 border-[#c47d2c] bg-white text-sm font-black text-brown"
            @click="close"
          >
            ×
          </button>
        </div>

        <div class="space-y-3">
          <button
            type="button"
            class="flex w-full items-center justify-between rounded-2xl border-2 border-[#c47d2c] bg-white px-4 py-3 text-sm font-black text-brown shadow-paw-sm transition focus:outline-none"
            @click="toggleWebFullscreen"
          >
            <span>网页全屏</span>
            <span class="text-xs font-bold text-brown-soft">{{ webFullscreen ? '退出' : '进入' }}</span>
          </button>

          <button
            type="button"
            class="flex w-full items-center justify-between rounded-2xl border-2 border-[#c47d2c] bg-white px-4 py-3 text-sm font-black text-brown shadow-paw-sm transition focus:outline-none"
            @click="toggleSystemFullscreen"
          >
            <span>系统全屏</span>
            <span class="text-xs font-bold text-brown-soft">{{ systemFullscreen ? '退出' : '进入' }}</span>
          </button>

          <div class="rounded-2xl border-2 border-[#c47d2c] bg-white px-4 py-3">
            <p class="mb-2 text-sm font-black text-brown">倍速播放</p>
            <div class="grid grid-cols-4 gap-2">
              <button
                v-for="rate in playbackRates"
                :key="rate"
                type="button"
                class="h-10 rounded-xl border-2 text-xs font-black transition focus:outline-none"
                :class="currentRate === rate ? 'border-[#c47d2c] bg-honey text-brown' : 'border-white/80 bg-white/70 text-brown-soft'"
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
