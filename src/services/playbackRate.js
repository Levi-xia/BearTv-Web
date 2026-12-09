import { STORAGE_KEYS } from '@/config/constants'
import { readJson, writeJson } from './storage'

export const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3]

export function normalizePlaybackTitle(title) {
  return String(title || '').trim().replace(/\s+/g, ' ')
}

export function normalizePlaybackRate(rate) {
  const value = Number(rate)
  return PLAYBACK_RATES.includes(value) ? value : 1
}

function readPlaybackRates() {
  const stored = readJson(STORAGE_KEYS.playbackRates, {})
  return stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {}
}

export function getPlaybackRate(title) {
  const key = normalizePlaybackTitle(title)
  if (!key) return 1
  return normalizePlaybackRate(readPlaybackRates()[key])
}

export function setPlaybackRate(title, rate) {
  const key = normalizePlaybackTitle(title)
  if (!key) return

  const rates = readPlaybackRates()
  rates[key] = normalizePlaybackRate(rate)
  writeJson(STORAGE_KEYS.playbackRates, rates)
}
