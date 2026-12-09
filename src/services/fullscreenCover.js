import { STORAGE_KEYS } from '@/config/constants'
import { readJson, writeJson } from './storage'

export const FULLSCREEN_COVER_CHANGE_EVENT = 'beartv:fullscreen-cover-change'
export const FULLSCREEN_COVER_CLASS = 'beartv-fullscreen-cover'

const DEFAULT_THEME_COLOR = '#04060D'
const DEFAULT_STATUS_BAR_STYLE = 'default'
const COVER_THEME_COLOR = '#000000'
const COVER_STATUS_BAR_STYLE = 'black-translucent'

let originalThemeColor = null
let originalStatusBarStyle = null

function getMeta(name) {
  return document.querySelector(`meta[name="${name}"]`)
}

function rememberMetaDefaults() {
  if (originalThemeColor === null) {
    originalThemeColor = getMeta('theme-color')?.getAttribute('content') || DEFAULT_THEME_COLOR
  }
  if (originalStatusBarStyle === null) {
    originalStatusBarStyle = getMeta('apple-mobile-web-app-status-bar-style')?.getAttribute('content') || DEFAULT_STATUS_BAR_STYLE
  }
}

export function isFullscreenCoverEnabled() {
  return readJson(STORAGE_KEYS.fullscreenCoverEnabled, true) === true
}

export function setFullscreenCoverEnabled(enabled) {
  const value = Boolean(enabled)
  writeJson(STORAGE_KEYS.fullscreenCoverEnabled, value)
  window.dispatchEvent(new CustomEvent(FULLSCREEN_COVER_CHANGE_EVENT, { detail: { enabled: value } }))
}

export function syncFullscreenCover(isWebFullscreen) {
  if (typeof document === 'undefined') return

  const root = document.documentElement
  const shouldCover = Boolean(isWebFullscreen && isFullscreenCoverEnabled())
  const themeMeta = getMeta('theme-color')
  const statusBarMeta = getMeta('apple-mobile-web-app-status-bar-style')

  if (shouldCover) {
    rememberMetaDefaults()
    root.classList.add(FULLSCREEN_COVER_CLASS)
    themeMeta?.setAttribute('content', COVER_THEME_COLOR)
    statusBarMeta?.setAttribute('content', COVER_STATUS_BAR_STYLE)
    return
  }

  root.classList.remove(FULLSCREEN_COVER_CLASS)
  if (originalThemeColor !== null) themeMeta?.setAttribute('content', originalThemeColor)
  if (originalStatusBarStyle !== null) statusBarMeta?.setAttribute('content', originalStatusBarStyle)
  originalThemeColor = null
  originalStatusBarStyle = null
}
