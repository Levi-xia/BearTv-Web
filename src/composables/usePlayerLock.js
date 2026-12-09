/**
 * 播放器锁屏 + 网页全屏 UI 显隐
 *
 * 锁屏：
 * - 锁定后盖一层透明遮罩吞掉所有指针/手势事件，避免误触控制条、进度条、弹幕设置和手势；
 * - 视觉复用 ArtPlayer 的 .art-lock：控制条滑出，只留贴底的只读进度条；
 * - 普通窗口锁定后立即显示锁按钮；网页全屏锁定后先清屏，点一下才显示（与播放器点击清屏一致）。
 *
 * 网页全屏：
 * - 显隐的唯一真相源是 art.controls.show（ArtPlayer 的 Control 组件）与这里的 lockUiVisible。
 *   本模块只负责把这两个源映射成 CSS 类名，供状态条/锁按钮/进度条共用：
 *     beartv-controls-visible ← art.controls.show
 *     beartv-lock-ui-visible  ← lockUiVisible
 * - 点击显隐复用 ArtPlayer 原生行为：移动端 art.on('click') 已是 toggle，桌面端是 show=true。
 *   绝不在 $player 上再做一次 show = !show —— 那会与 ArtPlayer 在 $video 上的处理互相抵消，
 *   表现为「点了没反应」和「控制栏被反转隐藏」。
 * - 桌面端「再点清屏」：捕获阶段记录点击前的 show，ArtPlayer 处理完后若 show 没变化
 *   （桌面端特征）就补一次 show=false。用前后变化识别设备，不依赖 UA 字符串。
 * - 阻止自动隐藏：ArtPlayer 播放中 3 秒会把 show 置 false；用户没有主动清屏时在
 *   timeupdate 里置回，做到「显示后一直显示，直到再点一次」。
 */
import { ref } from 'vue'

const TAP_MOVE_LIMIT = 10
const TAP_TIME_LIMIT = 600

/**
 * 房间状态条的显隐判定（纯函数，参数均为已解包的 boolean）。
 * 与 CSS 选择器 .art-fullscreen-web.beartv-controls-visible /
 * .art-fullscreen-web.art-lock.beartv-lock-ui-visible 一一对应，供单元测试锁定 5 种场景。
 */
export function isRoomStatusVisible({ webFullscreen, locked, lockUiVisible, controlsVisible }) {
  if (!webFullscreen) return false
  return locked ? Boolean(lockUiVisible) : Boolean(controlsVisible)
}

export function createPlayerLock(art) {
  const { $player } = art.template

  const locked = ref(false)
  const lockUiVisible = ref(false)
  const webFullscreen = ref(false)

  const layer = document.createElement('div')
  layer.className = 'beartv-lock-layer'

  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'beartv-lock-toggle'
  button.setAttribute('aria-label', '锁定屏幕')
  // 图标展示「当前锁定状态」：未锁定显示开锁图标，锁定后显示闭合的锁。
  // 颜色由 .art-video-player svg { fill: var(--art-font-color) } 接管。
  button.append(art.icons.lock, art.icons.unlock)
  layer.append(button)
  $player.append(layer)

  let tapStart = null
  // 捕获阶段记录点击前的 controls 状态，给 art.on('click') 里的桌面端补偿用
  let showBeforeClick = null
  // 用户主动清屏后，阻止 timeupdate 的保护逻辑把控制栏重新点亮
  let userClearedWebControls = false

  function sync() {
    art.isLock = locked.value
    $player.classList.toggle('art-lock', locked.value)
    $player.classList.toggle('beartv-lock-ui-visible', locked.value && lockUiVisible.value)
    button.setAttribute('aria-label', locked.value ? '解锁屏幕' : '锁定屏幕')
  }

  // 把 art.controls.show 镜像成类名。所有消费者（状态条、锁按钮）都读这个类名，
  // 不再各自维护 ref，从根上消除「两套状态打架」。
  function syncControlsVisible() {
    $player.classList.toggle('beartv-controls-visible', Boolean(art.controls?.show))
  }

  function setLocked(value) {
    const next = Boolean(value)
    locked.value = next
    // 网页全屏里锁屏后先清屏，点一下再显示锁按钮 + 进度条；普通窗口保持原来的即时反馈
    lockUiVisible.value = next && !webFullscreen.value
    tapStart = null

    if (next) {
      if (art.setting) art.setting.show = false
      if (webFullscreen.value) art.controls.show = false
    } else {
      art.controls.show = true
    }
    userClearedWebControls = false
    sync()
    syncControlsVisible()
  }

  // 捕获阶段：先于 ArtPlayer 在 $video 上的 click 冒泡处理记录原始状态。
  function onPlayerClickCapture() {
    showBeforeClick = Boolean(art.controls?.show)
  }

  // ArtPlayer 原生 click 处理之后执行（Control 的监听器注册更早，先于本函数）。
  // - 移动端：ArtPlayer 已 toggle，show 必然变化，这里不干预。
  // - 桌面端：ArtPlayer 只做 show=true，若点击前已可见则 show 不变 → 补一次清屏。
  function onArtClick() {
    const before = showBeforeClick
    showBeforeClick = null
    if (before === null || !webFullscreen.value || locked.value) return

    const after = Boolean(art.controls?.show)
    if (before === true && after === true) {
      art.controls.show = false
    }
    userClearedWebControls = !art.controls.show
    syncControlsVisible()
  }

  // ArtPlayer 播放中 3 秒会自动 show=false；网页全屏期间用户没有主动清屏时置回，
  // 做到「显示后一直显示，直到再点一次」。
  function keepWebControls() {
    if (!webFullscreen.value || locked.value || userClearedWebControls) return
    if (!art.controls?.show) {
      art.controls.show = true
    }
  }

  function onFullscreenWeb() {
    const active = Boolean(art.fullscreenWeb)
    webFullscreen.value = active
    lockUiVisible.value = locked.value ? !active : false
    // 进入全屏先清屏，退出全屏恢复控制栏（普通窗口不需要隐藏）
    userClearedWebControls = active
    art.controls.show = !active
    if (active && art.setting) art.setting.show = false
    sync()
    syncControlsVisible()
  }

  art.on('control', syncControlsVisible)
  art.on('fullscreenWeb', onFullscreenWeb)
  art.on('click', onArtClick)
  art.on('video:timeupdate', keepWebControls)
  // 捕获阶段挂在 $player 上，保证先于 $video 的冒泡处理
  $player.addEventListener('click', onPlayerClickCapture, true)
  // 注册时先读一次当前状态：切集重建时 ArtPlayer 可能在 canplay 阶段恢复了网页全屏，
  // 那个事件早于这里的监听，靠初始读取兜住，不需要定时器轮询。
  onFullscreenWeb()

  button.addEventListener('click', event => {
    event.preventDefault()
    event.stopPropagation()
    setLocked(!locked.value)
  })

  // 遮罩只在锁定时接收事件（未锁定时 CSS 上是 pointer-events: none）
  layer.addEventListener('pointerdown', event => {
    if (!locked.value || event.target.closest('.beartv-lock-toggle')) return
    tapStart = { x: event.clientX, y: event.clientY, time: Date.now() }
  })

  layer.addEventListener('pointerup', event => {
    const start = tapStart
    tapStart = null
    if (!locked.value || !start) return
    // 拖动不算点击，只有原地轻点才切换 UI
    if (Math.abs(event.clientX - start.x) > TAP_MOVE_LIMIT) return
    if (Math.abs(event.clientY - start.y) > TAP_MOVE_LIMIT) return
    if (Date.now() - start.time > TAP_TIME_LIMIT) return
    lockUiVisible.value = !lockUiVisible.value
    sync()
  })

  layer.addEventListener('pointercancel', () => {
    tapStart = null
  })

  return {
    locked,
    lockUiVisible,
    webFullscreen,
    setLocked,
    toggle: () => setLocked(!locked.value),
    destroy() {
      art.off('control', syncControlsVisible)
      art.off('fullscreenWeb', onFullscreenWeb)
      art.off('click', onArtClick)
      art.off('video:timeupdate', keepWebControls)
      $player.removeEventListener('click', onPlayerClickCapture, true)
      layer.remove()
    },
  }
}
