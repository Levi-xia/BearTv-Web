/**
 * HLS 播放支持：仅在 m3u8 且浏览器不原生支持时才动态加载 hls.js
 * 对应 LeviTV js/player/modules/ad-filter.js 的自定义 loader（去除 #EXT-X-DISCONTINUITY）
 */
import { readString } from '@/services/storage'
import { STORAGE_KEYS } from '@/config/constants'

function filterAdsFromM3U8(content) {
  if (!content) return ''
  return content
    .split('\n')
    .filter(line => !line.includes('#EXT-X-DISCONTINUITY'))
    .join('\n')
}

function isAdFilteringEnabled() {
  return readString(STORAGE_KEYS.adFilteringEnabled, 'true') !== 'false'
}

export function isHlsUrl(url) {
  return typeof url === 'string' && /\.m3u8($|\?)/i.test(url)
}

export function canPlayNativeHls(videoEl) {
  return Boolean(videoEl && videoEl.canPlayType('application/vnd.apple.mpegurl'))
}

/**
 * HLS 调优配置：点播场景尽量多缓冲、起播快、超时宽松。
 * 默认 hls.js 配置对点播过于保守（maxBufferLength 仅 30s），会导致进度条已缓冲
 * 的"小白条"前进很慢、起播测速偏慢。这里针对点播场景放开。
 */
function buildHlsTuning() {
  return {
    lowLatencyMode: false,
    // 预缓冲更激进：进度条的已缓冲白条会明显往前多走
    maxBufferLength: 60,
    maxMaxBufferLength: 600,
    maxBufferSize: 120 * 1000 * 1000, // 120MB
    backBufferLength: 90,
    // 起播加速：提高初始带宽估计，减少起播前的保守测速
    abrEwmaDefaultEstimate: 1_000_000, // 1Mbps
    startFragPrefetch: true,
    // 慢资源站容错：放宽超时、增加重试
    manifestLoadingTimeOut: 10000,
    manifestLoadingMaxRetry: 4,
    levelLoadingTimeOut: 10000,
    fragLoadingTimeOut: 20000,
    fragLoadingMaxRetry: 6,
    maxBufferHole: 0.5,
  }
}

/**
 * 按需加载 hls.js，并返回一个绑定了广告过滤 loader 的 Hls 实例
 * @returns {Promise<{Hls: any, hls: any}>}
 */
export async function createHlsInstance() {
  const { default: Hls } = await import('hls.js')

  class AdFilterLoader extends Hls.DefaultConfig.loader {
    constructor(config) {
      super(config)
      const load = this.load.bind(this)
      this.load = (context, config2, callbacks) => {
        if ((context.type === 'manifest' || context.type === 'level') && isAdFilteringEnabled()) {
          const onSuccess = callbacks.onSuccess
          callbacks.onSuccess = (response, stats, ctx) => {
            if (response.data && typeof response.data === 'string') {
              response.data = filterAdsFromM3U8(response.data)
            }
            return onSuccess(response, stats, ctx)
          }
        }
        load(context, config2, callbacks)
      }
    }
  }

  const hls = new Hls({ loader: AdFilterLoader, ...buildHlsTuning() })
  return { Hls, hls }
}
