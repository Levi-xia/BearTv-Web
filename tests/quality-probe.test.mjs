import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  qualityLabel,
  inferHeightFromBitrate,
  parseBestHeight,
  parseMediaPlaylist,
  pickEpisodeUrls,
  parseH264Sps,
  parseMp4VideoResolution,
  parseJpegResolution,
  probePlayUrl,
} from '../src/services/qualityProbe.js'
import { handleProxyRequest, sha256Hex } from '../dev/proxyCore.mjs'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

/** 按位拼一个最小 H.264 SPS（Baseline，1280×720，无裁剪） */
function spsBits(width, height) {
  const ue = value => {
    const bits = (value + 1).toString(2)
    return '0'.repeat(bits.length - 1) + bits
  }
  let bits = ''
  bits += '01000010' // profile_idc = 66
  bits += '00000000' // constraints
  bits += '00011110' // level_idc = 30
  bits += ue(0) // seq_parameter_set_id
  bits += ue(0) // log2_max_frame_num_minus4
  bits += ue(0) // pic_order_cnt_type = 0
  bits += ue(0) // log2_max_pic_order_cnt_lsb_minus4
  bits += ue(1) // max_num_ref_frames
  bits += '0' // gaps_in_frame_num_value_allowed_flag
  bits += ue(width / 16 - 1)
  bits += ue(height / 16 - 1)
  bits += '1' // frame_mbs_only_flag
  bits += '1' // direct_8x8_inference_flag
  bits += '0' // frame_cropping_flag
  bits += '0'.repeat((8 - (bits.length % 8)) % 8)
  const bytes = new Uint8Array(bits.length / 8)
  for (let i = 0; i < bytes.length; i += 1) bytes[i] = parseInt(bits.slice(i * 8, i * 8 + 8), 2)
  return bytes
}

function box(type, payload) {
  const size = 8 + payload.length
  const out = new Uint8Array(size)
  out[0] = (size >>> 24) & 0xff
  out[1] = (size >>> 16) & 0xff
  out[2] = (size >>> 8) & 0xff
  out[3] = size & 0xff
  for (let i = 0; i < 4; i += 1) out[4 + i] = type.charCodeAt(i)
  out.set(payload, 8)
  return out
}

function concat(...parts) {
  const out = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0))
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

test('qualityLabel 就近取档并容忍采集站裁边', () => {
  assert.equal(qualityLabel(2160), '4K')
  assert.equal(qualityLabel(1440), '2K')
  assert.equal(qualityLabel(1080), '1080P')
  assert.equal(qualityLabel(1040), '1080P')
  assert.equal(qualityLabel(720), '720P')
  assert.equal(qualityLabel(680), '720P')
  assert.equal(qualityLabel(144), '144P')
  assert.equal(qualityLabel(0), undefined)
  assert.equal(qualityLabel(undefined), undefined)
})

test('只有 BANDWIDTH 时按码率反推高度', () => {
  assert.equal(inferHeightFromBitrate(6_000_000), 1080)
  assert.equal(inferHeightFromBitrate(3_000_000), 720)
  assert.equal(inferHeightFromBitrate(100_000), 240)
})

test('parseBestHeight 取最高档短边，宽高写反也不误判', () => {
  const playlists = [
    '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=720x1280\na.m3u8\n'
    + '#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1920x1080\nb.m3u8\n',
    '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1000000,RESOLUTION=1280x720\n720p/index.m3u8\n',
  ]
  assert.equal(parseBestHeight(playlists[0]), 1080)
  assert.equal(parseBestHeight(playlists[1]), 720)
  assert.equal(parseBestHeight('#EXTM3U\n#EXTINF:10\nseg.ts\n'), undefined)
  // 只有带宽没有 RESOLUTION 时仍可给出档位
  assert.equal(parseBestHeight('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=6000000\nhigh.m3u8\n'), 1080)
})

test('parseMediaPlaylist 提取 init/key/首个分片', () => {
  const text = [
    '#EXTM3U',
    '#EXT-X-MEDIA-SEQUENCE:12',
    '#EXT-X-KEY:METHOD=AES-128,URI="key.bin",IV=0x0000000000000000000000000000000c',
    '#EXT-X-MAP:URI="init.mp4"',
    '#EXTINF:10,',
    'seg1.ts',
  ].join('\n')
  const info = parseMediaPlaylist(text)
  assert.equal(info.mediaSequence, 12)
  assert.equal(info.keyMethod, 'AES-128')
  assert.equal(info.keyUri, 'key.bin')
  assert.equal(info.keyIv.length, 16)
  assert.equal(info.initUri, 'init.mp4')
  assert.equal(info.firstSegment, 'seg1.ts')
})

test('pickEpisodeUrls 优先含 m3u8 的线路，再取中集与末集（对齐 LibreTV）', () => {
  const playUrl = [
    '第01集$https://cdn.example.com/1.m3u8',
    '第02集$https://cdn.example.com/2.m3u8',
    '第03集$https://cdn.example.com/3.m3u8',
  ].join('#')
  assert.deepEqual(pickEpisodeUrls(playUrl), ['https://cdn.example.com/2.m3u8', 'https://cdn.example.com/3.m3u8'])

  // 第一条线路是分享页，真实 m3u8 在第二条线路（非凡 ffzy 的结构）
  const shareFirst = [
    ['第01集$https://share.example.com/a', '第02集$https://share.example.com/b'].join('#'),
    ['第01集$https://cdn.example.com/1.m3u8', '第02集$https://cdn.example.com/2.m3u8'].join('#'),
  ].join('$$$')
  // 2 集时中间集就是末集（index 1），LibreTV probeEpisodeOrder 只探这一条
  assert.deepEqual(pickEpisodeUrls(shareFirst), ['https://cdn.example.com/2.m3u8'])

  assert.deepEqual(pickEpisodeUrls('第01集$https://cdn.example.com/only.m3u8'), ['https://cdn.example.com/only.m3u8'])
})

test('H.264 SPS 与 MP4 盒子能解析出真实分辨率', () => {
  assert.deepEqual(parseH264Sps(spsBits(1280, 720)), { width: 1280, height: 720 })

  const visual = new Uint8Array(28)
  visual[24] = 0x07
  visual[25] = 0x80 // 1920
  visual[26] = 0x04
  visual[27] = 0x38 // 1080
  const stsd = box('stsd', concat(new Uint8Array(4), new Uint8Array([0, 0, 0, 1]), box('avc1', visual)))
  const stbl = box('stbl', stsd)
  const minf = box('minf', stbl)
  const mdia = box('mdia', minf)
  const trak = box('trak', mdia)
  const moov = box('moov', trak)
  assert.deepEqual(parseMp4VideoResolution(concat(box('ftyp', new Uint8Array(4)), moov)), { width: 1920, height: 1080 })
})

test('probePlayUrl 从 master playlist 拿档位，不下载分片', async () => {
  const calls = []
  const playUrl = '第01集$https://cdn.example.com/index.m3u8'
  const result = await probePlayUrl(playUrl, {
    fetchText: async url => {
      calls.push(url)
      return { ok: true, text: '#EXTM3U\n#EXT-X-STREAM-INF:PROGRAM-ID=1,BANDWIDTH=800000,RESOLUTION=1920x1080\n2000k/hls/index.m3u8\n' }
    },
    fetchBytes: async () => { throw new Error('不应下载分片') },
  })
  assert.deepEqual(result, { height: 1080 })
  assert.deepEqual(calls, ['https://cdn.example.com/index.m3u8'])
})

test('probePlayUrl 走分片时正确解包 fetchBytes 的 {ok,bytes}（回归：曾把包装对象当字节数组）', async () => {
  const media = '#EXTM3U\n#EXT-X-TARGETDURATION:10\n#EXTINF:10,\nseg0.ts\n'
  const segment = new Uint8Array(8)
  const calls = []
  const result = await probePlayUrl('第01集$https://cdn.example.com/index.m3u8', {
    fetchText: async () => ({ ok: true, text: media }),
    fetchBytes: async url => {
      calls.push(url)
      return { ok: true, bytes: segment }
    },
  })
  assert.deepEqual(calls, ['https://cdn.example.com/seg0.ts'])
  assert.deepEqual(result, {})
})

test('probePlayUrl 用真实分片解析出分辨率（对齐 LibreTV 单码率兜底）', async () => {
  const media = '#EXTM3U\n#EXT-X-TARGETDURATION:10\n#EXTINF:10,\nseg0.ts\n'
  const visual = new Uint8Array(28)
  visual[24] = 0x05
  visual[25] = 0x80 // 1280
  visual[26] = 0x02
  visual[27] = 0xd0 // 720
  const stsd = box('stsd', concat(new Uint8Array(4), new Uint8Array([0, 0, 0, 1]), box('avc1', visual)))
  const trak = box('trak', box('mdia', box('minf', box('stbl', stsd))))
  const init = concat(box('ftyp', new Uint8Array(4)), box('moov', trak))
  const mediaWithMap = '#EXTM3U\n#EXT-X-MAP:URI="init.mp4"\n#EXTINF:10,\nseg0.ts\n'
  const result = await probePlayUrl('第01集$https://cdn.example.com/index.m3u8', {
    fetchText: async () => ({ ok: true, text: mediaWithMap }),
    fetchBytes: async url => ({ ok: true, bytes: url.endsWith('init.mp4') ? init : new Uint8Array(4) }),
  })
  assert.deepEqual(result, { height: 720 })
})

test('parseJpegResolution 从 JPEG 分片读宽高（百度云资源）', () => {
  // SOI + APP0 + SOF0(1280x536) + SOS
  const jpeg = new Uint8Array([
    0xff, 0xd8,
    0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
    0xff, 0xc0, 0x00, 0x11, 0x08, 0x02, 0x18, 0x05, 0x00, 0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01,
    0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00,
  ])
  assert.deepEqual(parseJpegResolution(jpeg), { width: 1280, height: 536 })
  assert.equal(parseJpegResolution(new Uint8Array([0x47, 0x00, 0x00])), undefined)
})

test('proxy raw=1 返回未重写的 master playlist', async () => {
  const originalFetch = globalThis.fetch
  const master = '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1920x1080\nhigh.m3u8\n'
  globalThis.fetch = async (url) => new Response(
    String(url).includes('high.m3u8') ? '#EXTM3U\n#EXTINF:10,\nseg.ts\n' : master,
    { status: 200, headers: { 'content-type': 'application/vnd.apple.mpegurl' } },
  )
  try {
    const target = encodeURIComponent('https://cdn.example.com/index.m3u8')
    const raw = await handleProxyRequest(
      new URL(`https://local.test/proxy/${target}?raw=1`),
      { password: '', debug: false, cacheTtl: 60, maxRecursion: 5, userAgents: ['UA'] },
    )
    assert.equal(raw.status, 200)
    assert.match(raw.body, /#EXT-X-STREAM-INF/)

    const rewritten = await handleProxyRequest(
      new URL(`https://local.test/proxy/${target}`),
      { password: '', debug: false, cacheTtl: 60, maxRecursion: 5, userAgents: ['UA'] },
    )
    assert.doesNotMatch(rewritten.body, /#EXT-X-STREAM-INF/)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('raw 模式仍受密码保护', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => new Response('#EXTM3U\n', { status: 200 })
  const password = 'secret'
  const url = new URL(`https://local.test/proxy/${encodeURIComponent('https://cdn.example.com/a.m3u8')}?raw=1`)
  const denied = await handleProxyRequest(url, {
    password, debug: false, cacheTtl: 60, maxRecursion: 5, userAgents: ['UA'],
  })
  assert.equal(denied.status, 401)

  const hash = await sha256Hex(password)
  url.searchParams.set('auth', hash)
  const allowed = await handleProxyRequest(url, {
    password, debug: false, cacheTtl: 60, maxRecursion: 5, userAgents: ['UA'],
  })
  assert.equal(allowed.status, 200)
  globalThis.fetch = originalFetch
})

test('前端接线：搜索触发探测、卡片显示徽章、播放实测回填', () => {
  const searchStore = read('src/stores/searchStore.js')
  assert.match(searchStore, /useQualityStore\(\)\.probeResults\(data\)/)

  const grid = read('src/components/search/ResultGrid.vue')
  assert.match(grid, /qualityStore\.badge\(qualityKey\(/)
  assert.match(grid, /badgeFor\(item\)\.label/)
  assert.doesNotMatch(grid, /absolute left-2 top-2/, '徽章不应再压在海报左上角')
  assert.match(
    grid,
    /source_name \|\| item\.sourceName[\s\S]*?badgeFor\(item\)\.label/,
    '徽章应与来源标签同在卡片下方的信息区',
  )

  const player = read('src/views/PlayerView.vue')
  assert.match(player, /qualityStore\.recordPlayback\(/)
  const host = read('src/components/player/ArtPlayerHost.vue')
  assert.match(host, /videoHeight/)

  const proxyClient = read('src/services/proxyClient.js')
  assert.match(proxyClient, /buildProxyUrl\(targetUrl, \{ raw = false \} = \{\}\)/)

  for (const path of ['functions/proxy/[[path]].js', 'api/proxy.js']) {
    assert.match(read(path), /raw=1/, `${path} 应支持 raw 直通`)
  }
})
