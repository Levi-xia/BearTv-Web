<template>
  <div
    class="art-player-shell max-w-full overflow-hidden rounded-card border border-white/[0.08] bg-ui-canvas shadow-ui-card"
  >
    <div ref="containerRef" class="aspect-video w-full max-w-full" />
    <!-- 状态条必须挂进 ArtPlayer 的 $player 内部，跟随它一起 rotate(90deg)。
         手机网页全屏时 autoOrientation 会旋转整个播放器，挂在 body/fixed 上不会转，
         横过手机看就会落到右下角；挂在播放器里则始终在画面的左下角。
         显隐走 CSS 祖先类名（与控制栏/锁定键同源），不用 JS computed。 -->
    <Teleport v-if="roomActive && playerTarget" :to="playerTarget">
      <div class="room-status-overlay" aria-live="polite">
        <span class="room-status-dot" :class="roomConnected ? 'is-connected' : 'is-reconnecting'" />
        <span>{{ roomConnected ? '已连接' : '重连中' }}</span>
        <span>{{ roomMemberCount }} 人</span>
        <span>延迟 {{ roomLatency ?? '--' }} ms</span>
        <span>进度差 {{ formatDrift(roomDrift) }}</span>
      </div>
    </Teleport>
    <!-- 聊天入口/气泡同样挂进 $player，跟随网页全屏的搬移与旋转；显隐规则在全局 tailwind.css -->
    <Teleport v-if="roomActive && playerTarget" :to="playerTarget">
      <RoomChatOverlay :member-id="roomMemberId" />
    </Teleport>
  </div>
</template>

<script>
// 切换剧集（如自动连播）时父组件会用 :key 强制重建整个 ArtPlayerHost 实例，
// <script setup> 里声明的变量是实例级的，重建后就没了；这里用普通 <script>
// 块（模块作用域，只在模块加载时执行一次）存住旧实例销毁前记下的全屏状态，
// 让新实例能在自己的 setup 里读到并恢复。
let pendingFullscreenState = null
</script>

<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { createPlayer, destroyPlayer } from '@/composables/usePlayer'
import { createDanmuWindowController } from '@/composables/useDanmakuWindow'
import RoomChatOverlay from './RoomChatOverlay.vue'

const props = defineProps({
  url: { type: String, default: '' },
  title: { type: String, default: '' },
  episodeLabel: { type: String, default: '' },
  roomFollower: Boolean,
  roomActive: Boolean,
  roomConnected: Boolean,
  roomMemberCount: { type: Number, default: 0 },
  roomMemberId: { type: String, default: '' },
  roomLatency: { type: Number, default: null },
  roomDrift: { type: Number, default: 0 },
  danmakuItems: { type: Array, default: () => [] },
  danmakuOffset: { type: Number, default: 0 },
  resumeTime: { type: Number, default: 0 },
  playbackRate: { type: Number, default: 1 },
  skipProfile: {
    type: Object,
    default: () => ({ enabled: false, introDuration: 0, endingDuration: 0 }),
  },
  hasNext: { type: Boolean, default: false },
})

const emit = defineEmits(['time-update', 'ended', 'play', 'playing', 'playback-rate-change', 'error', 'next', 'pause', 'seeked'])
const containerRef = ref(null)
const playerRef = ref(null)
const hlsRef = ref(null)
const danmuWindow = ref(null)
const danmukuRef = ref(null)
const playerTarget = ref(null)
let playbackRateHandler = null
let seekTimer = null

function formatDrift(value) {
  const seconds = Number(value)
  if (!Number.isFinite(seconds)) return '--'
  return `${seconds >= 0 ? '+' : ''}${seconds.toFixed(1)} 秒`
}

/** 拖动进度条时 seek 事件会连续触发，弹幕窗口重建做防抖，避免每帧重建弹幕 DOM */
const SEEK_DANMAKU_DEBOUNCE_MS = 200

/** 页面隐藏时暂停弹幕渲染循环省电，恢复可见时继续；不影响视频本身的播放/暂停 */
function handleDanmakuVisibility() {
  const danmuku = danmukuRef.value
  if (!danmuku) return
  if (document.hidden) {
    danmuku.stop?.()
  } else if (playerRef.value?.playing) {
    danmuku.start?.()
  }
}

function captureFullscreenState() {
  const art = playerRef.value
  if (!art) return null
  return { fullscreen: Boolean(art.fullscreen), fullscreenWeb: Boolean(art.fullscreenWeb) }
}

function removePlayerEventListeners() {
  window.clearTimeout(seekTimer)
  seekTimer = null
  const art = playerRef.value
  if (art && playbackRateHandler) {
    art.off('video:ratechange', playbackRateHandler)
  }
  playbackRateHandler = null
}

function togglePlay() {
  const art = playerRef.value
  if (!art?.video) return
  if (art.video.paused) {
    art.play?.()
    return
  }
  art.pause?.()
}

function seekBy(seconds) {
  const art = playerRef.value
  const duration = art?.video?.duration || 0
  if (!art?.video || !Number.isFinite(duration) || duration <= 0) return
  art.seek = Math.min(duration, Math.max(0, (art.video.currentTime || 0) + seconds))
}

const introSkipped = ref(false)
const endingSkipped = ref(false)

function resetSkipState() {
  introSkipped.value = false
  endingSkipped.value = false
}

function applyDanmakuOffset(items) {
  const offset = Number(props.danmakuOffset) || 0
  if (!offset) return items
  return items.map(item => ({
    ...item,
    time: Math.max(0, Number(item.time) - offset),
  }))
}

function runAutoSkip(art, currentTime) {
  const profile = props.skipProfile || {}
  const duration = art.video?.duration || 0
  if (!profile.enabled || !Number.isFinite(duration) || duration <= 0) return

  const introDuration = Math.max(0, Math.floor(Number(profile.introDuration) || 0))
  if (!introSkipped.value && introDuration > 0 && currentTime > 0 && currentTime < introDuration) {
    introSkipped.value = true
    art.seek = Math.min(introDuration, Math.max(0, duration - 1))
    return
  }

  const endingDuration = Math.max(0, Math.floor(Number(profile.endingDuration) || 0))
  if (!endingSkipped.value && endingDuration > 0 && duration - currentTime <= endingDuration) {
    endingSkipped.value = true
    art.seek = Math.max(0, duration - 0.3)
  }
}

async function mountPlayer() {
  if (!containerRef.value || !props.url) return
  resetSkipState()
  const { art, getHls, danmuku } = await createPlayer(containerRef.value, {
    url: props.url,
    title: props.title,
    resumeTime: props.resumeTime,
    rememberRate: () => !props.roomFollower,
    playbackRate: props.playbackRate,
    hasNext: props.hasNext,
    onNext: () => emit('next'),
    onError: () => emit('error'),
  })
  playerRef.value = art
  // $player 在网页全屏时会被移到 body 并旋转；Teleport 必须指向它，状态条才会跟着转
  playerTarget.value = art.template.$player
  hlsRef.value = getHls()
  danmukuRef.value = danmuku
  danmuWindow.value = createDanmuWindowController(danmuku)
  if (props.danmakuItems.length) {
    danmuWindow.value.load(applyDanmakuOffset(props.danmakuItems), 0)
  }

  art.on('video:timeupdate', () => {
    const currentTime = art.video?.currentTime || 0
    danmuWindow.value?.onTimeUpdate(currentTime)
    emit('time-update', { currentTime, duration: art.video?.duration || 0 })
    runAutoSkip(art, currentTime)
  })

  art.on('seek', () => {
    // 手机上拖进度条时，ArtPlayer 每收到一个 touchmove 就会设置一次 currentTime，
    // 也就是每一帧都会触发 seek。弹幕窗口重建（config + load，会清空并重新插入
    // 所有弹幕 DOM）成本不低，按帧重建会让拖动明显掉帧。等手势停下来再重建一次。
    window.clearTimeout(seekTimer)
    seekTimer = window.setTimeout(() => {
      if (playerRef.value !== art) return
      danmuWindow.value?.onSeek(art.video?.currentTime || 0)
    }, SEEK_DANMAKU_DEBOUNCE_MS)
    // 云端进度同步自带防抖，这里直接上报，手势停下后会合并成一次写入

  })

  art.on('video:seeked', () => emit('seeked'))
  art.on('video:pause', () => emit('pause'))
  art.on('video:play', () => emit('play'))
  // 缓冲恢复时不一定重发 video:play，只有 video:playing 能标记「真正又开始走了」
  art.on('video:playing', () => emit('playing', {
    width: art.video?.videoWidth || 0,
    height: art.video?.videoHeight || 0,
  }))
  art.on('video:ended', () => emit('ended'))
  playbackRateHandler = () => emit('playback-rate-change', art.playbackRate)
  art.on('video:ratechange', playbackRateHandler)
  if (pendingFullscreenState) {
    const { fullscreen, fullscreenWeb } = pendingFullscreenState
    pendingFullscreenState = null
    if (fullscreen || fullscreenWeb) {
      // 用 loadedmetadata 时机太早，视频宽高可能还没就绪，导致 ArtPlayer 的
      // autoOrientation 插件判断不出「视频是横的但屏幕是竖的」，就不会旋转。
      // canplay 时视频尺寸已确定，和用户手动点击全屏按钮时的时机一致。
      art.once('video:canplay', () => {
        if (fullscreen) art.fullscreen = true
        else if (fullscreenWeb) art.fullscreenWeb = true
      })
    }
  }
}

watch(() => props.url, async next => {
  pendingFullscreenState = captureFullscreenState()
  removePlayerEventListeners()
  destroyPlayer(playerRef.value, hlsRef.value)
  playerRef.value = null
  hlsRef.value = null
  danmuWindow.value = null
  danmukuRef.value = null
  playerTarget.value = null
  resetSkipState()
  if (next) await mountPlayer()
  else pendingFullscreenState = null
})

watch(() => props.danmakuItems, items => {
  if (danmuWindow.value && Array.isArray(items)) {
    const currentTime = playerRef.value?.video?.currentTime || 0
    danmuWindow.value.load(applyDanmakuOffset(items), currentTime)
  }
})

watch(() => props.danmakuOffset, () => {
  if (danmuWindow.value) {
    danmuWindow.value.load(
      applyDanmakuOffset(props.danmakuItems),
      playerRef.value?.video?.currentTime || 0,
    )
  }
})

defineExpose({ danmuWindow, togglePlay, seekBy, getPlayer: () => playerRef.value })

onMounted(async () => {
  document.addEventListener('visibilitychange', handleDanmakuVisibility)
  await mountPlayer()
})

onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', handleDanmakuVisibility)
  playerTarget.value = null
  pendingFullscreenState = captureFullscreenState()
  removePlayerEventListeners()
  destroyPlayer(playerRef.value, hlsRef.value)
  danmukuRef.value = null
  resetSkipState()
})
</script>

<style scoped>
.art-player-shell {
  position: relative;
  min-width: 0;
  width: 100%;
}

.art-player-shell :deep(.artplayer),
.art-player-shell :deep(.art-video),
.art-player-shell :deep(video) {
  max-width: 100%;
  width: 100% !important;
}

.art-player-shell :deep(.artplayer) {
  min-width: 0;
}

/* 房间状态条：Teleport 到 ArtPlayer 的 $player 内部，absolute 定位在「画面左下角」。
   手机网页全屏时 autoOrientation 会把 $player 整个 rotate(90deg)，状态条跟着转，
   横屏握持看时它就在视频画面的左下角、控制条上方（不会像 fixed 那样落到右下角）。
   显隐走祖先类名，与锁定键/进度条同源：普通窗口(.art-fullscreen-web 缺失)恒隐藏，
   网页全屏只在控制栏出现或未锁时点按出现时显示。显隐规则必须写在全局样式
   src/styles/tailwind.css，放这里用 :global() 会被 Vue 编译掉目标选择器。 */
.room-status-overlay {
  position: absolute;
  z-index: 105;
  left: var(--art-padding, 12px);
  bottom: calc(var(--art-bottom-height, 46px) + 8px);
  display: flex;
  align-items: center;
  gap: 7px;
  max-width: calc(100% - 24px);
  padding: 6px 9px;
  border: 1px solid rgb(255 255 255 / 0.18);
  border-radius: 999px;
  color: rgb(255 255 255 / 0.92);
  background: rgb(11 16 32 / 0.72);
  box-shadow: 0 3px 12px rgb(0 0 0 / 0.2);
  backdrop-filter: blur(6px);
  font-size: 11px;
  font-weight: 700;
  line-height: 1;
  pointer-events: none;
  white-space: nowrap;
  opacity: 0;
  transition: opacity var(--art-transition-duration, 0.2s) ease;
}

.room-status-dot {
  width: 6px;
  height: 6px;
  flex: 0 0 auto;
  border-radius: 50%;
  background: #00e5ff;
  box-shadow: 0 0 0 3px rgb(0 229 255 / 0.16);
}

.room-status-dot.is-connected {
  background: #48e08a;
  box-shadow: 0 0 0 3px rgb(72 224 138 / 0.16);
}

.room-status-dot.is-reconnecting {
  background: #00e5ff;
}

</style>
