import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { computePlaybackRate, computeTargetPosition, isHostStalled, shouldReanchor, shouldSeek } from '../src/services/watchRoomSync.js'

const now = 1_700_000_000_000

test('锚点外推：播放中按墙钟推进，暂停用原位置，clockOffset 与倍速生效', () => {
  const playback = { state: 'playing', position: 100, playbackRate: 1, effectiveAt: now - 5000 }
  assert.equal(computeTargetPosition(playback, now, 0), 105)
  assert.equal(computeTargetPosition({ ...playback, state: 'paused' }, now, 0), 100, '暂停不推进')
  assert.equal(computeTargetPosition(playback, now, 2000), 107, '时钟偏移参与外推')
  assert.equal(computeTargetPosition({ ...playback, playbackRate: 2, effectiveAt: now - 3000 }, now, 0), 106)
  assert.equal(computeTargetPosition(null, now, 0), 0, '无锚点回退到 0')
})

test('卡住检测只针对「播放中但进度不推进」', () => {
  assert.equal(isHostStalled({ paused: true, currentTime: 100, lastAdvanceAt: now - 10000, now }), false, '暂停不算卡住')
  assert.equal(isHostStalled({ paused: false, currentTime: 100, lastAdvanceAt: now - 200, now }), false, '刚推进过不算卡住')
  assert.equal(isHostStalled({ paused: false, currentTime: 100, lastAdvanceAt: now - 2000, now }), true)
  assert.equal(isHostStalled({ paused: false, currentTime: NaN, lastAdvanceAt: 0, now }), false, '无效进度不算卡住')
})

// 核心回归：房主卡住时若继续 re-anchor，会把停滞位置当新锚点发给成员，
// 成员被反复 seek 回旧点重播一小段，IM 同时刷「开始播放/暂停了播放」。
test('房主卡住时停止重新锚定，恢复且锚点过期后才补锚', () => {
  const args = { drift: 5, effectiveAt: now - 10000, now, clockOffset: 0 }
  assert.equal(shouldReanchor({ ...args, stalled: true }), false, '卡住时一次都不发')
  assert.equal(shouldReanchor({ ...args, stalled: false }), true, '恢复正常且 drift>1、超过 4 秒时锚定')
  assert.equal(shouldReanchor({ ...args, drift: 0.5, stalled: false }), false, 'drift 小于 1 秒不锚定')
  assert.equal(shouldReanchor({ ...args, effectiveAt: now - 1000, stalled: false }), false, '锚点未超过 4 秒不锚定')
})

test('re-anchor 的 4 秒门槛与外推使用同一时钟偏移', () => {
  const base = { drift: 2, now, effectiveAt: now - 3500 }
  assert.equal(shouldReanchor({ ...base, clockOffset: -1000 }), false, '房主时钟快，实际才过 2.5 秒')
  assert.equal(shouldReanchor({ ...base, clockOffset: 1000 }), true, '房主时钟慢，实际已过 4.5 秒')
})

test('手动同步仍跳过 re-anchor，保持既有语义', () => {
  assert.equal(shouldReanchor({ drift: 9, effectiveAt: 0, now, forceSync: true }), false)
})

test('成员 seek 条件与原 followRoom 等价', () => {
  assert.equal(shouldSeek({ drift: 2, now, lastSeek: now - 4000, readyState: 3 }), true)
  assert.equal(shouldSeek({ drift: 2, now, lastSeek: now - 2000, readyState: 3 }), false, '3.5 秒节流保留')
  assert.equal(shouldSeek({ drift: 2, now, lastSeek: now - 4000, readyState: 1 }), false, '缓冲不足不 seek')
  assert.equal(shouldSeek({ drift: 0.3, paused: true, now, lastSeek: now, readyState: 0 }), true, '暂停态 0.25 秒容差保留')
  assert.equal(shouldSeek({ drift: 5, forceSync: true, now, lastSeek: now, readyState: 0 }), true, '手动同步强制 seek')
})

test('倍速微调保持 ±0.04 且只在播放态生效', () => {
  assert.equal(computePlaybackRate({ state: 'playing', drift: 1, baseRate: 1 }), 1.04)
  assert.equal(computePlaybackRate({ state: 'playing', drift: -1, baseRate: 1 }), 0.96)
  assert.equal(computePlaybackRate({ state: 'paused', drift: 1, baseRate: 1 }), 1)
  assert.equal(computePlaybackRate({ state: 'playing', drift: 0.1, baseRate: 1.5 }), 1.5)
})

test('整段卡住模拟：旧逻辑反复锚定，新逻辑全程静默', () => {
  const playback = { state: 'playing', position: 100, playbackRate: 1, effectiveAt: now - 5000 }
  let legacy = 0
  let fixed = 0
  for (let second = 0; second < 20; second += 1) {
    const t = now + second * 1000
    const target = computeTargetPosition(playback, t, 0)
    const drift = target - 100
    if (Math.abs(drift) > 1 && t - playback.effectiveAt > 4000) legacy += 1
    if (shouldReanchor({ drift, effectiveAt: playback.effectiveAt, now: t, stalled: true })) fixed += 1
  }
  assert.ok(legacy >= 3, '旧逻辑 20 秒内至少触发 3 次（复现问题存在）')
  assert.equal(fixed, 0, '新逻辑卡住期间不触发')
})

test('组件接线：playing 事件补锚，播放被拒后复位 blockedPlay', () => {
  const view = readFileSync(new URL('../src/views/PlayerView.vue', import.meta.url), 'utf8')
  const host = readFileSync(new URL('../src/components/player/ArtPlayerHost.vue', import.meta.url), 'utf8')
  assert.match(view, /@playing="handlePlayerPlaying"/, '父组件监听 playing')
  assert.match(host, /art\.on\('video:playing',[\s\S]{0,200}emit\('playing'/, '播放器转发 video:playing（带实测分辨率）')
  assert.match(view, /catch\(\(\)=>\{blockedPlay=false/, 'autoplay 被拒后复位，允许下次重试')
  assert.doesNotMatch(view, /Date\.now\(\)-p\.effectiveAt>4000/, '旧的定时 re-anchor 表达式已移除')
  assert.match(view, /shouldReanchor\(/, '改用纯函数判断')
})
