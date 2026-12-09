/**
 * 网页全屏（ArtPlayer 的 fullscreenWeb）期间锁住文档滚动。
 *
 * 网页全屏只是把播放器元素变成 position: fixed 盖住视口，**文档本身仍然可以滚动**，
 * 于是手机上的触摸会被浏览器当成页面滚动来消费：
 * - 拖进度条时浏览器判定成滚动手势，会发出 touchcancel 打断 ArtPlayer 的
 *   touchmove，进度条表现成"拖不动 / 一卡一卡 / 松手后跳变"；
 * - 页面一滚动，touch 事件的 pageY 就跟着偏，而 ArtPlayer 的拖动是按
 *   pageX/pageY 差值算进度的，进度会跳；
 * - 滚动还会带出浏览器滚动条、收起地址栏（视口高度变化 → 播放器反复 resize）。
 * 所以全屏期间把文档滚动彻底关掉，退出时再恢复原来的滚动位置。
 */
const LOCK_CLASS = 'beartv-page-locked'

let locked = false
let lockedScrollY = 0

export function isPageScrollLocked() {
  return locked
}

export function lockPageScroll() {
  if (locked || typeof document === 'undefined') return
  const body = document.body
  if (!body) return

  locked = true
  lockedScrollY = window.scrollY || window.pageYOffset || 0
  // iOS Safari 对 body overflow: hidden 并不完全生效，把 body 固定住才可靠：
  // 用负 top 抵消当前滚动量，页面视觉上停在原处。
  body.style.position = 'fixed'
  body.style.top = `-${lockedScrollY}px`
  body.style.left = '0'
  body.style.right = '0'
  body.style.width = '100%'
  body.style.overflow = 'hidden'
  document.documentElement.classList.add(LOCK_CLASS)
}

export function unlockPageScroll() {
  if (!locked || typeof document === 'undefined') return

  locked = false
  const style = document.body?.style
  if (style) {
    style.position = ''
    style.top = ''
    style.left = ''
    style.right = ''
    style.width = ''
    style.overflow = ''
  }
  document.documentElement.classList.remove(LOCK_CLASS)
  // 恢复到进入全屏前的滚动位置，否则退出全屏会停在页面顶部
  window.scrollTo(0, lockedScrollY)
  lockedScrollY = 0
}

export function setPageScrollLocked(shouldLock) {
  if (shouldLock) lockPageScroll()
  else unlockPageScroll()
}
