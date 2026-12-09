import assert from 'node:assert/strict'
import test from 'node:test'
import { createPlayerLock, isRoomStatusVisible } from '../src/composables/usePlayerLock.js'

const state = (overrides = {}) => ({
  webFullscreen: false,
  locked: false,
  lockUiVisible: false,
  controlsVisible: false,
  ...overrides,
})

test('房间状态条只在网页全屏且有 UI 时显示', () => {
  // 需求里的 5 种场景逐条固化，避免再改回「轮询猜显隐」
  assert.equal(isRoomStatusVisible(state()), false, '普通窗口：不显示')
  assert.equal(
    isRoomStatusVisible(state({ webFullscreen: true })),
    false,
    '网页全屏清屏：不显示',
  )
  assert.equal(
    isRoomStatusVisible(state({ webFullscreen: true, controlsVisible: true })),
    true,
    '网页全屏点击屏幕（控制栏出现）：显示',
  )
  assert.equal(
    isRoomStatusVisible(state({ webFullscreen: true, locked: true })),
    false,
    '网页全屏锁屏后清屏：不显示',
  )
  assert.equal(
    isRoomStatusVisible(state({ webFullscreen: true, locked: true, lockUiVisible: true })),
    true,
    '网页全屏锁屏后点击屏幕（锁按钮/进度条出现）：显示',
  )
})

test('显隐只由 art.controls.show 的镜像类名决定，不与第二套 ref 打架', () => {
  // 模拟：ArtPlayer 是唯一真相源，类名只是它的镜像。桌面端 ArtPlayer 的 click/mousemove
  // 会直接改 show=true，镜像类名必须跟着变，不能靠第二套 ref 自己 toggle（那样会互相抵消）。
  const player = { show: false }
  const classes = new Set()
  const syncControlsVisible = () => {
    if (player.show) classes.add('beartv-controls-visible')
    else classes.delete('beartv-controls-visible')
  }

  // 进入网页全屏：先清屏
  player.show = false
  syncControlsVisible()
  assert.equal(
    isRoomStatusVisible({
      webFullscreen: true,
      locked: false,
      lockUiVisible: false,
      controlsVisible: classes.has('beartv-controls-visible'),
    }),
    false,
    '刚进全屏是清屏态',
  )

  // 桌面端 ArtPlayer 的 click 把 show 置 true；镜像同步后状态条显示
  player.show = true
  syncControlsVisible()
  assert.equal(
    isRoomStatusVisible({
      webFullscreen: true,
      locked: false,
      lockUiVisible: false,
      controlsVisible: classes.has('beartv-controls-visible'),
    }),
    true,
    '控制栏出现时状态条同步显示',
  )

  // 再点清屏：读真相源取反
  player.show = !player.show
  syncControlsVisible()
  assert.equal(
    isRoomStatusVisible({
      webFullscreen: true,
      locked: false,
      lockUiVisible: false,
      controlsVisible: classes.has('beartv-controls-visible'),
    }),
    false,
    '再点清屏后状态条同步隐藏',
  )
})

// ===== 真实事件链路回归：直接驱动 createPlayerLock =====
// 这里不再复制业务判断，而是搭一个最小 ArtPlayer 替身，模拟它在 $video 上的原生 click
// 处理（移动端 toggle / 桌面端 show=true），确认我们不再做第二次 toggle 把效果抵消掉。

function createElementStub() {
  const classes = new Set()
  return {
    children: [],
    style: {},
    classList: {
      add: (...names) => names.forEach(n => classes.add(n)),
      remove: (...names) => names.forEach(n => classes.delete(n)),
      contains: name => classes.has(name),
      toggle: (name, force) => {
        const on = force === undefined ? !classes.has(name) : Boolean(force)
        if (on) classes.add(name)
        else classes.delete(name)
        return on
      },
    },
    append(...nodes) {
      this.children.push(...nodes)
    },
    remove() {},
    setAttribute() {},
    addEventListener() {},
    removeEventListener() {},
  }
}

// createPlayerLock 会用 document.createElement 造锁层/锁按钮，Node 环境补一个最小实现
globalThis.document = { createElement: () => createElementStub() }

function createArtStub({ isMobile }) {
  const events = new Map()
  const $player = createElementStub()
  const art = {
    template: { $player },
    icons: { lock: createElementStub(), unlock: createElementStub() },
    isLock: false,
    setting: { show: false },
    // createPlayerLock 注册时会读一次当前值，模拟「已经在网页全屏里」
    fullscreenWeb: true,
    controls: {
      _show: false,
      // 真实 ArtPlayer 的 setter 会 emit('control')，镜像类名的监听依赖它
      get show() {
        return this._show
      },
      set show(value) {
        this._show = Boolean(value)
        art.emit('control', this._show)
      },
      _setShow(value) {
        this.show = value
      },
    },
    on(name, handler) {
      if (!events.has(name)) events.set(name, [])
      events.get(name).push(handler)
    },
    off(name, handler) {
      const list = events.get(name) || []
      const i = list.indexOf(handler)
      if (i >= 0) list.splice(i, 1)
    },
    emit(name, ...args) {
      for (const handler of events.get(name) || []) handler(...args)
    },
    // 模拟真实页面：ArtPlayer 的 Control 监听器先注册，然后才是 usePlayerLock 的补偿器
    installNativeControl() {
      art.on('click', () => {
        if (isMobile) art.controls._setShow(!art.controls.show)
        else art.controls._setShow(true)
      })
    },
  }
  return art
}

test('移动端点屏幕：原生 toggle 不被抵消，显示/清屏交替', () => {
  const art = createArtStub({ isMobile: true })
  art.installNativeControl()
  // 给 $player 捕获注册打补丁：createPlayerLock 会调用 addEventListener
  const captureHandlers = []
  art.template.$player.addEventListener = (type, handler, capture) => {
    if (type === 'click' && capture) captureHandlers.push(handler)
  }
  art.template.$player.removeEventListener = () => {}

  const lock = createPlayerLock(art)
  art.controls._setShow(false) // 进入网页全屏后清屏
  assert.equal(
    isRoomStatusVisible({
      webFullscreen: true,
      locked: false,
      lockUiVisible: false,
      controlsVisible: art.template.$player.classList.contains('beartv-controls-visible'),
    }),
    false,
    '清屏态状态条隐藏',
  )

  // 第一次点：捕获记录 before=false，ArtPlayer toggle → true，不应被补偿
  captureHandlers.forEach(h => h())
  art.emit('click')
  assert.equal(art.controls.show, true, '手机点一下应显示控制栏（不能被二次 toggle 抵消）')
  assert.equal(
    art.template.$player.classList.contains('beartv-controls-visible'),
    true,
    '状态条随控制栏一起显示',
  )

  // 第二次点：before=true，ArtPlayer toggle → false，不应被补偿
  captureHandlers.forEach(h => h())
  art.emit('click')
  assert.equal(art.controls.show, false, '手机再点一下应清屏')
  assert.equal(
    art.template.$player.classList.contains('beartv-controls-visible'),
    false,
    '状态条随控制栏一起隐藏',
  )
  lock.destroy()
})

test('桌面端点屏幕：第一次显示、第二次清屏（补偿不被 ArtPlayer 覆盖）', () => {
  const art = createArtStub({ isMobile: false })
  art.installNativeControl()
  const captureHandlers = []
  art.template.$player.addEventListener = (type, handler, capture) => {
    if (type === 'click' && capture) captureHandlers.push(handler)
  }
  art.template.$player.removeEventListener = () => {}

  const lock = createPlayerLock(art)
  art.controls._setShow(false)

  captureHandlers.forEach(h => h())
  art.emit('click')
  assert.equal(art.controls.show, true, '桌面第一次点显示')
  assert.equal(art.template.$player.classList.contains('beartv-controls-visible'), true)

  // 关键回归：桌面端 ArtPlayer 只会 show=true，showBeforeClick=true 时必须补一次清屏
  captureHandlers.forEach(h => h())
  art.emit('click')
  assert.equal(art.controls.show, false, '桌面第二次点必须清屏（曾因双重 toggle 被反转成常显）')
  assert.equal(art.template.$player.classList.contains('beartv-controls-visible'), false)
  lock.destroy()
})

test('显示后 3 秒自动隐藏被拦住，但主动清屏后不会误点亮', () => {
  const art = createArtStub({ isMobile: false })
  art.installNativeControl()
  const captureHandlers = []
  art.template.$player.addEventListener = (type, handler, capture) => {
    if (type === 'click' && capture) captureHandlers.push(handler)
  }
  art.template.$player.removeEventListener = () => {}
  const lock = createPlayerLock(art)
  art.controls._setShow(false)

  // 点一下显示
  captureHandlers.forEach(h => h())
  art.emit('click')
  assert.equal(art.controls.show, true)

  // ArtPlayer 播放中 3 秒自动隐藏，timeupdate 应把它置回
  art.controls._setShow(false)
  art.emit('video:timeupdate')
  assert.equal(art.controls.show, true, '未主动清屏时，3 秒自动隐藏被拦住')

  // 主动清屏后，timeupdate 不再点亮
  captureHandlers.forEach(h => h())
  art.emit('click')
  assert.equal(art.controls.show, false, '第二次点主动清屏')
  art.emit('video:timeupdate')
  assert.equal(art.controls.show, false, '主动清屏后保持隐藏')
  lock.destroy()
})
