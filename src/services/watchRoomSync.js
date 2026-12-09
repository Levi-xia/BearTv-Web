/**
 * 房间同步决策（纯函数，不碰 DOM / Pinia / WebSocket）
 *
 * 从 PlayerView 的 followRoom 抽离，方便在 Node 下直接覆盖边界行为。
 * 数值判断必须和播放器侧保持一致：房主卡住时若继续按墙钟外推并重新锚定，
 * 会把停滞的 currentTime 当成新锚点反复发给成员，造成成员来回重播一小段。
 */

/** 按锚点外推目标进度；暂停时用锚点原始位置 */
export function computeTargetPosition(playback, now, clockOffset = 0) {
  if (!playback) return 0
  const base = Number(playback.position)
  if (!Number.isFinite(base)) return 0
  if (playback.state !== 'playing') return base
  const elapsed = Math.max(0, now + clockOffset - Number(playback.effectiveAt || 0))
  const rate = Number(playback.playbackRate)
  return base + elapsed * (Number.isFinite(rate) ? rate : 1) / 1000
}

/**
 * 房主是否卡在缓冲里：画面仍在「播放中」（paused=false），但 currentTime 长时间不推进。
 * timeupdate 约每 250ms 一次，阈值 1500ms 足够区分正常播放与解码/网络卡顿。
 */
export function isHostStalled({ paused, currentTime, lastAdvanceAt, now, threshold = 1500 }) {
  if (paused || !Number.isFinite(currentTime)) return false
  return now - lastAdvanceAt > threshold
}

/**
 * 是否需要房主重新锚定成员。
 * 卡住时必须返回 false —— 否则会把停滞位置反复塞给成员形成重播循环。
 * 恢复播放由 video:playing 事件补一次锚点，不依赖这里的轮询。
 */
export function shouldReanchor({ drift, effectiveAt, now, clockOffset = 0, stalled = false, forceSync = false }) {
  if (forceSync || stalled) return false
  const elapsed = Math.max(0, now + clockOffset - Number(effectiveAt || 0))
  return Math.abs(drift) > 1 && elapsed > 4000
}

/** 成员是否需要 seek。条件与原 followRoom 完全一致，仅做参数化。 */
export function shouldSeek({ drift, forceSync = false, paused = false, now, lastSeek = 0, readyState = 0 }) {
  if (forceSync) return true
  if (paused && Math.abs(drift) > 0.25) return true
  return Math.abs(drift) > 1.5 && now - lastSeek > 3500 && readyState >= 2
}

/** 播放 Rate 微调（±0.04 逐步追平），与原逻辑一致 */
export function computePlaybackRate({ state, drift, baseRate }) {
  const correction = state === 'playing' && Math.abs(drift) > 0.25 ? Math.sign(drift) * 0.04 : 0
  const rate = Number(baseRate)
  return (Number.isFinite(rate) ? rate : 1) + correction
}
