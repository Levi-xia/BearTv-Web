import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

// CSS 显隐契约：气泡层与入口必须是两套独立规则。
// 回归背景：曾把两者绑在同一个「控制栏可见」开关上，导致清屏看剧时
// 所有新消息都被藏住（双方都看不到）。气泡只要网页全屏就该显示。
test('聊天气泡显隐与控制栏解耦：气泡只看网页全屏，入口才看控制栏', () => {
  const css = readFileSync(new URL('../src/styles/tailwind.css', import.meta.url), 'utf8')

  // 气泡层：visibility 由 .art-fullscreen-web 单独控制，不带 beartv-controls-visible
  assert.match(
    css,
    /\.art-video-player\.art-fullscreen-web \.room-chat-bubbles\s*\{\s*visibility:\s*visible/,
    '气泡层只要网页全屏就可见，不依赖控制栏类名',
  )
  // 入口：仍需控制栏可见 + 未锁屏
  assert.match(
    css,
    /\.art-fullscreen-web\.beartv-controls-visible:not\(\.art-lock\) \.room-chat-toggle/,
    '入口依赖控制栏可见且未锁屏',
  )
  // 淡出用 data-expired + transition，不靠切换 animation 列表（否则 fill-mode 会把 opacity 卡在 0）
  assert.match(css, /\.room-chat-bubble\[data-expired='true'\]\s*\{\s*opacity:\s*0/, '过期气泡淡出规则存在')
  assert.match(
    css,
    /beartv-controls-visible:not\(\.art-lock\) \.room-chat-bubble\[data-expired='true'\]\s*\{\s*opacity:\s*1/,
    '控制栏出现时过期气泡重新常驻',
  )
  assert.doesNotMatch(css, /@keyframes room-chat-out/, '不应再定义会卡住 opacity 的淡出动画')
  assert.doesNotMatch(
    css.slice(css.indexOf('@keyframes room-chat-in'), css.indexOf('@keyframes room-chat-in') + 120),
    /opacity/,
    '入场动画不碰 opacity，避免 fill-mode 把气泡卡在透明',
  )
})

// 气泡宽度回归：root 必须左右钉住撑满播放器，气泡层 max-width 保留 360px 上限。
// 背景：root 曾只设 right、靠内容 shrink-to-fit，手机旋转后 $player 布局宽虽有 844px，
// root 却被压到 ~300px，气泡层 min(360px, 80%) 的 80% 只剩 ~240px，名字+15 字就折行。
test('气泡层宽度基准：root 左右钉住撑满，气泡上限 360px', () => {
  const css = readFileSync(new URL('../src/styles/tailwind.css', import.meta.url), 'utf8')
  const rootRule = css.match(/\.art-video-player \.room-chat-root\s*\{([^}]*)\}/)?.[1] || ''
  assert.match(rootRule, /left:\s*calc\(24px/, 'root 必须设 left 撑满，不能只设 right 收缩')
  assert.match(rootRule, /right:\s*calc\(24px/, 'root 保留 right 安全区 padding')
  assert.match(css, /\.room-chat-bubbles\s*\{[^}]*max-width:\s*min\(360px,\s*80%\)/, '气泡层保留 360px 上限')
})
