/**
 * 弹幕省电模式
 *
 * 参考主流弹幕系统（B站等）的做法：省电不通过降级防重叠算法（那样会导致弹幕
 * 大量重叠、核心体验变差），而是限制弹幕密度——同时存在的弹幕数量越多，插件
 * 每帧要做的防重叠计算和 worker round-trip 就越多，这才是发热的根源。
 *
 * 具体手段：
 * 1. 源头抽稀：整集弹幕总量超过可配置的阈值时，按时间均匀抽稀到阈值以内，
 *    抽稀在加载时一次性完成，不影响播放时的实时计算。
 * 2. 运行时兜底限流：即使源头已抽稀，seek 跳转到弹幕密集区时窗口内仍可能
 *    瞬间涌入较多弹幕，播放中对同屏弹幕数做兜底限流。
 * 关闭省电模式时以上两项均不生效，弹幕保持原始密度与排布，不做任何裁剪。
 */
import { STORAGE_KEYS } from '@/config/constants'
import { readJson, writeJson } from './storage'

// 抽稀阈值默认值：整集弹幕量超过它才会被抽稀
export const DANMAKU_SAMPLE_THRESHOLD_DEFAULT = 10000
export const DANMAKU_SAMPLE_THRESHOLD_MIN = 1000
export const DANMAKU_SAMPLE_THRESHOLD_MAX = 20000

export function isDanmakuPowerSaveEnabled() {
  return readJson(STORAGE_KEYS.danmakuPowerSaveEnabled, true) === true
}

export function setDanmakuPowerSaveEnabled(enabled) {
  writeJson(STORAGE_KEYS.danmakuPowerSaveEnabled, Boolean(enabled))
}

function clampThreshold(value) {
  const num = Math.round(Number(value))
  if (!Number.isFinite(num)) return DANMAKU_SAMPLE_THRESHOLD_DEFAULT
  return Math.min(DANMAKU_SAMPLE_THRESHOLD_MAX, Math.max(DANMAKU_SAMPLE_THRESHOLD_MIN, num))
}

export function getDanmakuSampleThreshold() {
  return clampThreshold(readJson(STORAGE_KEYS.danmakuSampleThreshold, DANMAKU_SAMPLE_THRESHOLD_DEFAULT))
}

export function setDanmakuSampleThreshold(value) {
  writeJson(STORAGE_KEYS.danmakuSampleThreshold, clampThreshold(value))
}
