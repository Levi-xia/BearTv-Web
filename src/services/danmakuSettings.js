/**
 * 弹幕外观设置持久化。
 *
 * artplayer-plugin-danmuku 自带的设置面板（字号 / 速度 / 不透明度 / 颜色 / 显示区域 /
 * 显示模式 / 防重叠 / 同步播放 / 弹幕开关）只保存在插件实例的内存里。本应用切集时
 * 会销毁并重建 Artplayer 实例（ArtPlayerHost.vue 的 playerKey），插件随默认值重新
 * 初始化，用户调过的设置就丢了。
 *
 * 插件在配置变化时派发 `artplayerPluginDanmuku:config`（payload 是完整 option），
 * 这里只挑「与具体视频无关、用户可调」的字段落盘，建播放器时再合并回插件参数。
 */
import { STORAGE_KEYS } from '@/config/constants'
import { readJson, writeJson } from './storage'

const FONT_SIZE_MIN = 12
const FONT_SIZE_MAX = 120
const SPEED_MIN = 1
const SPEED_MAX = 10

const PERCENT_PATTERN = /^\d+(\.\d+)?%$/

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max)
}

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value)
}

function normalizeFontSize(value) {
  if (isFiniteNumber(value)) return Math.round(clamp(value, FONT_SIZE_MIN, FONT_SIZE_MAX))
  // 插件同样接受 '80%' 这类相对字号
  if (typeof value === 'string' && PERCENT_PATTERN.test(value)) return value
  return null
}

function normalizeMargin(value) {
  if (!Array.isArray(value) || value.length !== 2) return null
  const [top, bottom] = value
  const topValid = isFiniteNumber(top)
  const bottomValid = isFiniteNumber(bottom) || (typeof bottom === 'string' && PERCENT_PATTERN.test(bottom))
  return topValid && bottomValid ? [top, bottom] : null
}

function normalizeModes(value) {
  if (!Array.isArray(value)) return null
  const modes = [...new Set(value.map(Number).filter(mode => [0, 1, 2].includes(mode)))]
  // 空数组是合法的（用户可以把三种显示模式都关掉）；非空输入却被全部过滤掉，说明是脏数据
  return value.length > 0 && modes.length === 0 ? null : modes
}

function normalizeColor(value) {
  return typeof value === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value) ? value : null
}

function normalizeMode(value) {
  const mode = Number(value)
  return [0, 1, 2].includes(mode) ? mode : null
}

function normalizeBoolean(value) {
  return typeof value === 'boolean' ? value : null
}

/**
 * 每个字段独立的校验与兜底：localStorage 里的数据可能被手改或来自旧版本，
 * 而插件初始化时会拿 scheme 校验并在不通过时抛错，脏数据会直接让播放器建不起来。
 */
const NORMALIZERS = {
  fontSize: normalizeFontSize,
  speed: value => (isFiniteNumber(value) ? clamp(value, SPEED_MIN, SPEED_MAX) : null),
  opacity: value => (isFiniteNumber(value) ? clamp(value, 0, 1) : null),
  margin: normalizeMargin,
  color: normalizeColor,
  mode: normalizeMode,
  modes: normalizeModes,
  visible: normalizeBoolean,
  antiOverlap: normalizeBoolean,
  synchronousPlayback: normalizeBoolean,
}

/** 只保留校验通过的字段，未出现或不合法的字段交给调用方的默认值兜底 */
export function normalizeDanmakuSettings(input) {
  const raw = input && typeof input === 'object' ? input : {}
  const result = {}
  for (const [key, normalize] of Object.entries(NORMALIZERS)) {
    if (!(key in raw)) continue
    const value = normalize(raw[key])
    if (value !== null) result[key] = value
  }
  return result
}

export function loadDanmakuSettings() {
  return normalizeDanmakuSettings(readJson(STORAGE_KEYS.danmakuSettings, null))
}

/**
 * 弹幕窗口刷新时插件会频繁 config({ danmuku }) 并触发事件，
 * 只在这些字段真的变化时才写盘，避免把 localStorage 当成每帧写的高频存储。
 */
let lastSaved = ''

/** 直接作为 `artplayerPluginDanmuku:config` 的监听器使用 */
export function saveDanmakuSettings(option) {
  if (!option || typeof option !== 'object') return
  const picked = {}
  for (const key of Object.keys(NORMALIZERS)) {
    if (key in option) picked[key] = option[key]
  }
  const settings = normalizeDanmakuSettings(picked)
  const serialized = JSON.stringify(settings)
  if (serialized === lastSaved) return
  lastSaved = serialized
  writeJson(STORAGE_KEYS.danmakuSettings, settings)
}
