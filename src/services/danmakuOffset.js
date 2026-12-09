import { STORAGE_KEYS } from '@/config/constants'
import { readJson, writeJson } from './storage'

export const DANMAKU_OFFSET_MIN = -300
export const DANMAKU_OFFSET_MAX = 300

function makeKey(title, source) {
  return `${String(title || '').trim().toLowerCase()}::${String(source || '').trim().toLowerCase()}`
}

function clamp(value) {
  const number = Number(value)
  if (!Number.isFinite(number)) return 0
  return Math.min(DANMAKU_OFFSET_MAX, Math.max(DANMAKU_OFFSET_MIN, Math.round(number)))
}

export function getDanmakuOffset(title, source) {
  const offsets = readJson(STORAGE_KEYS.danmakuOffsets, {})
  return clamp(offsets?.[makeKey(title, source)])
}

export function setDanmakuOffset(title, source, value) {
  const stored = readJson(STORAGE_KEYS.danmakuOffsets, {})
  const offsets = stored && typeof stored === 'object' ? { ...stored } : {}
  offsets[makeKey(title, source)] = clamp(value)
  writeJson(STORAGE_KEYS.danmakuOffsets, offsets)
  return offsets[makeKey(title, source)]
}
