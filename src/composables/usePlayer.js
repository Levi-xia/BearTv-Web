/**
 * ArtPlayer 生命周期封装
 * 对应 LeviTV js/player.js 的 initPlayer()：HLS 自定义 loader、danmuku 插件、
 * 网页全屏、销毁重建等逻辑，改为组件 mount/unmount 驱动。
 */
import artplayerPluginDanmuku from 'artplayer-plugin-danmuku'
import { loadDanmakuSettings, saveDanmakuSettings } from '@/services/danmakuSettings'
import { canPlayNativeHls, createHlsInstance, isHlsUrl } from './useHls'
import {
  FULLSCREEN_COVER_CHANGE_EVENT,
  syncFullscreenCover,
} from '@/services/fullscreenCover'
import { setPageScrollLocked } from '@/services/pageScrollLock'
import {
  normalizePlaybackRate,
  setPlaybackRate as savePlaybackRate,
} from '@/services/playbackRate'
import { createPlayerLock } from './usePlayerLock'

const fullscreenCleanupMap = new WeakMap()
const playerLockMap = new WeakMap()

const isMobile = () =>
  /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) ||
  window.innerWidth < 768

/**
 * 「下一集」图标（三角 + 竖条）。和 ArtPlayer 自带图标一样只写形状不写 fill，
 * 颜色由播放器的 `.art-video-player svg { fill: var(--art-font-color) }` 统一接管。
 */
const NEXT_EPISODE_ICON = `
<svg xmlns="http://www.w3.org/2000/svg" height="22" width="22" viewBox="0 0 22 22">
  <path d="M6 4.6v12.8l9.2-6.4z"></path>
  <rect x="16.4" y="4.6" width="1.8" height="12.8" rx="0.9"></rect>
</svg>`

/**
 * 创建 ArtPlayer 实例并接管 m3u8 播放
 * @param {HTMLElement} container
 * @param {{url: string, title: string, resumeTime?: number, playbackRate?: number,
 *          hasNext?: boolean, onNext?: Function}} options
 * @returns {Promise<{art: any, hls: any, danmuku: any}>}
 */
export async function createPlayer(container, { url, title, resumeTime, playbackRate = 1, rememberRate = () => true, onError, hasNext = false, onNext }) {
  const { default: Artplayer } = await import('artplayer')
  Artplayer.FULLSCREEN_WEB_IN_BODY = true

  const mobile = isMobile()
  let hlsInstance = null

  const art = new Artplayer({
    container,
    url,
    title,
    volume: 0.8,
    muted: false,
    autoplay: true,
    pip: !mobile,
    autoSize: false,
    autoMini: false,
    screenshot: !mobile,
    setting: true,
    loop: false,
    flip: false,
    playbackRate: true,
    aspectRatio: false,
    fullscreen: true,
    fullscreenWeb: true,
    miniProgressBar: true,
    mutex: true,
    backdrop: true,
    playsInline: true,
    autoPlayback: false,
    hotkey: false,
    autoOrientation: true,
    theme: '#4EA8FF',
    lang: navigator.language.toLowerCase(),
    moreVideoAttr: { crossOrigin: 'anonymous' },
    // ArtPlayer 校验 customType 必须是对象，不能是 undefined（否则构造函数抛
    // "'option.customType' require 'object' type" 导致整个播放器初始化失败→黑屏且点击无反应）。
    // 非 m3u8 地址用空对象即可，让 ArtPlayer 走原生 video.src。
    customType: isHlsUrl(url)
      ? {
          m3u8: async (video, videoUrl) => {
            if (canPlayNativeHls(video)) {
              video.src = videoUrl
              return
            }
            const { Hls, hls } = await createHlsInstance()
            hlsInstance = hls
            hls.loadSource(videoUrl)
            hls.attachMedia(video)
            hls.on(hls.constructor.Events?.MANIFEST_PARSED || 'hlsManifestParsed', () => {
              video.play().catch(() => {})
            })
            // HLS 致命错误（清单/分片加载失败、地址不是流等）向上通知，避免静默黑屏
            hls.on(Hls.Events?.ERROR || 'hlsError', (_event, data) => {
              if (data?.fatal) onError?.(data)
            })
          },
        }
      : {},
    plugins: [
      artplayerPluginDanmuku({
        danmuku: [],
        speed: 10,
        margin: [10, '75%'],
        opacity: 1,
        color: '#FFFFFF',
        mode: 0,
        modes: [0, 1, 2],
        // 手机端屏幕更小，字号比 iPad/大屏网页降两级，避免弹幕过度拥挤
        fontSize: mobile ? 16 : 20,
        // 防重叠始终保持开启：这是弹幕可读性的核心体验，不能为了省电牺牲。
        // 省电改为在弹幕源头/窗口层做密度抽稀（见 useDanmakuWindow.js、
        // danmakuStore.js），而不是在这里降级算法或限流。
        antiOverlap: true,
        synchronousPlayback: true,
        visible: true,
        emitter: false,
        maxLength: 200,
        lockTime: 5,
        filter(danmu) {
          return danmu.text.length <= 200
        },
        // 用户上次在弹幕设置面板里调过的外观（字号/速度/透明度/颜色等）覆盖上面的默认值。
        // 切集会重建播放器，不恢复的话每次都要重新调一遍。
        ...loadDanmakuSettings(),
      }),
    ],
  })

  // 插件的配置面板只把设置留在实例内存里，这里统一落盘，下次 createPlayer 时再合并回来。
  // 注意不要监听后再手动 config，事件本身已经带上了最新的完整 option。
  art.on('artplayerPluginDanmuku:config', saveDanmakuSettings)

  // 底部左侧「下一集」，插在播放/暂停（index 10）和音量（20）之间。
  // 只有确实存在下一集时才添加：最后一集不出现，避免一个点了没反应的死按钮。
  if (hasNext) {
    art.controls.add({
      name: 'nextEpisode',
      position: 'left',
      index: 15,
      html: NEXT_EPISODE_ICON,
      tooltip: '下一集',
      click: () => onNext?.(),
    })
  }

  // 锁屏 + 网页全屏 UI 状态：遮罩、锁按钮、点击清屏显隐共用同一个状态源
  const lock = createPlayerLock(art)
  playerLockMap.set(art, lock)

  const initialRate = normalizePlaybackRate(playbackRate)

  // 原生播放错误（地址不是视频流、网络失败、解码失败等）统一上报，
  // 让上层能提示"该线路无法播放，请切换线路"而不是黑屏无反馈。
  const onMediaError = () => onError?.()
  art.on('error', onMediaError)
  art.on('video:error', onMediaError)

  // 此时 video 还没有加载媒体（HLS attachMedia / video.src 尚未执行），
  // 直接设置 art.playbackRate 会在媒体加载完成后被浏览器重置回 1。
  // 必须等 loadedmetadata（媒体已就绪）之后再设置，和下面续播 seek 的时机一致。
  art.once('video:loadedmetadata', () => {
    art.playbackRate = initialRate
  })

  // 初始化设置倍速会触发一次 ratechange，这次是"回放"记忆值而不是用户操作，
  // 不能当成新的用户选择存回去，否则会把刚读出来的记忆值又覆盖掉。跳过这一次即可。
  let skipInitialRateChange = true
  const onPlaybackRateChange = () => {
    if (skipInitialRateChange) {
      skipInitialRateChange = false
      return
    }
    if (rememberRate()) savePlaybackRate(title, art.playbackRate)
  }
  art.on('video:ratechange', onPlaybackRateChange)

  // 网页全屏只是把播放器盖在视口上，文档本身还能滚动，手机上的拖动手势会被
  // 浏览器当成页面滚动消费掉（进度条卡顿/跳变）；所以进出全屏时同步锁放页面滚动。
  const onFullscreenWeb = state => {
    setPageScrollLocked(Boolean(state))
    syncFullscreenCover(state)
  }
  const onFullscreenCoverChange = () => syncFullscreenCover(Boolean(art.fullscreenWeb))
  art.on('fullscreenWeb', onFullscreenWeb)
  window.addEventListener(FULLSCREEN_COVER_CHANGE_EVENT, onFullscreenCoverChange)
  syncFullscreenCover(Boolean(art.fullscreenWeb))
  fullscreenCleanupMap.set(art, () => {
    art.off('video:ratechange', onPlaybackRateChange)
    art.off('fullscreenWeb', onFullscreenWeb)
    window.removeEventListener(FULLSCREEN_COVER_CHANGE_EVENT, onFullscreenCoverChange)
    setPageScrollLocked(false)
    syncFullscreenCover(false)
  })

  // 续播：等首帧元数据可用后再 seek，避免 duration/currentTime 还未就绪导致跳转失败
  if (resumeTime > 0) {
    art.once('video:loadedmetadata', () => {
      if (resumeTime < (art.video?.duration || Infinity) - 2) {
        art.seek = resumeTime
      }
    })
  }

  return {
    art,
    getHls: () => hlsInstance,
    danmuku: art.plugins?.artplayerPluginDanmuku,
    lock,
  }
}

/** 安全销毁播放器与关联的 HLS 实例，避免内存/后台耗电残留 */
export function destroyPlayer(art, hls) {
  try {
    if (hls && typeof hls.destroy === 'function') hls.destroy()
  } catch {
    // ignore
  }
  try {
    if (art) {
      playerLockMap.get(art)?.destroy()
      playerLockMap.delete(art)
      fullscreenCleanupMap.get(art)?.()
      fullscreenCleanupMap.delete(art)
      if (art.fullscreenWeb) art.fullscreenWeb = false
      if (art.fullscreen) art.fullscreen = false
      art.destroy()
    }
  } catch {
    // ignore
  }
}
