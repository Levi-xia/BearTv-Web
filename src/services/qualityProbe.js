/**
 * 画质探测：从 CMS 搜索结果自带的 vod_play_url 里取播放地址，
 * 解析 m3u8 的 RESOLUTION，必要时读一小段分片从 H.264 SPS / MP4 盒子里挖分辨率。
 *
 * 只放解析逻辑，不发请求：请求由 qualityStore 通过注入的 fetchText/fetchBytes 完成，
 * 这样三端（浏览器 / Node 测试）共用同一套规则，也便于单测。
 */

/** 成功结果缓存 30 天：源站短期内不会换片源 */
export const QUALITY_TTL_MS = 30 * 24 * 60 * 60 * 1000
/** 失败结果短缓存：瞬时故障不该被当成永久结论 */
export const QUALITY_FAIL_TTL_MS = 2 * 60 * 1000

const TIER_TOLERANCE = 0.15
const TIERS = [
  [2160, '4K'],
  [1440, '2K'],
  [1080, '1080P'],
  [720, '720P'],
  [540, '540P'],
  [480, '480P'],
  [360, '360P'],
]

/** 高度 → 档位标签。采集站常裁边（1924×1040），按 15% 容差就近取档 */
export function qualityLabel(height) {
  if (!height || height <= 0) return undefined
  let best
  for (const tier of TIERS) {
    if (Math.abs(tier[0] - height) > tier[0] * TIER_TOLERANCE) continue
    if (!best || Math.abs(tier[0] - height) < Math.abs(best[0] - height)) best = tier
  }
  return best ? best[1] : `${height}P`
}

/** 只有 BANDWIDTH 没有 RESOLUTION 时，按常见转码参数反推高度 */
export function inferHeightFromBitrate(bandwidth) {
  const tiers = [
    [20_000_000, 4320],
    [10_000_000, 2160],
    [5_000_000, 1080],
    [3_000_000, 720],
    [1_500_000, 540],
    [800_000, 480],
    [400_000, 360],
  ]
  for (const [bps, height] of tiers) {
    if (bandwidth >= bps) return height
  }
  return 240
}

/**
 * 从 master playlist 解析最高档的短边高度。
 * 取短边而不是第二个数字：档位按短边定义，采集站常把 1280×720 写成 720x1280。
 */
export function parseBestHeight(text) {
  if (!text || !text.includes('#EXT-X-STREAM-INF')) return undefined
  let best
  let pending
  for (const raw of String(text).split('\n')) {
    const line = raw.trim()
    if (line.startsWith('#EXT-X-STREAM-INF')) {
      const bandwidth = parseInt(line.match(/BANDWIDTH=(\d+)/)?.[1] || '0', 10)
      const resolution = line.match(/RESOLUTION=(\d+)x(\d+)/i)
      pending = {
        bandwidth,
        height: resolution ? Math.min(Number(resolution[1]), Number(resolution[2])) : undefined,
      }
      continue
    }
    if (!line || line.startsWith('#') || !pending) continue
    const height = pending.height ?? (pending.bandwidth > 0 ? inferHeightFromBitrate(pending.bandwidth) : undefined)
    if (height && (best === undefined || height > best)) best = height
    pending = undefined
  }
  return best
}

/**
 * 从 vod_play_url 里取待探测的集数 URL，与 LibreTV extractEpisodesFromPlayUrl 对齐：
 * - 按 $$$ 分线路，优先取「含 m3u8 直链」的线路；部分源第一条线路是分享页/中转页，
 *   真实 m3u8 在后面的线路里（非凡 ffzy 即如此）。
 * - 取中集 + 末集兜底（LibreTV probeEpisodeOrder）：中集可能恰好分片缺失或换编码，
 *   电视补一次末集；只有一集就直接探它。
 */
export function pickEpisodeUrls(playUrl) {
  if (typeof playUrl !== 'string' || !playUrl) return []
  const groups = playUrl
    .split('$$$')
    .map(group => group
      .split('#')
      .map(part => {
        const separator = part.indexOf('$')
        return (separator >= 0 ? part.slice(separator + 1) : part).trim()
      })
      .filter(url => /^https?:\/\//i.test(url)))
    .filter(group => group.length > 0)
  if (!groups.length) return []
  const episodes = groups.find(group => group.some(url => /\.m3u8/i.test(url))) || groups[0]
  const unique = [...new Set(episodes)]
  if (unique.length < 2) return unique.slice(0, 1)
  const mid = unique[Math.floor(unique.length / 2)]
  const last = unique[unique.length - 1]
  return mid === last ? [mid] : [mid, last]
}

/** 去掉 URL 尾部的片源锚点，避免拼 raw=1 时跑到 fragment 后面 */
function stripFragment(url) {
  return String(url || '').split('#')[0]
}

function resolveUrl(base, ref) {
  try {
    return new URL(ref, base).toString()
  } catch {
    return undefined
  }
}

function hexToBytes(hex) {
  if (!hex || hex.length % 2 !== 0) return undefined
  const out = new Uint8Array(hex.length / 2)
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
    if (Number.isNaN(out[i])) return undefined
  }
  return out
}

/** 解析媒体列表里的 init segment、首个分片、加密方式与 IV */
export function parseMediaPlaylist(text) {
  const info = { mediaSequence: 0 }
  for (const raw of String(text || '').split('\n')) {
    const line = raw.trim()
    if (!line) continue
    if (line.startsWith('#EXT-X-MAP:')) {
      info.initUri = line.match(/URI="([^"]+)"/)?.[1]
      continue
    }
    if (line.startsWith('#EXT-X-KEY:')) {
      info.keyMethod = line.match(/METHOD=([^,]+)/)?.[1]?.trim()
      info.keyUri = line.match(/URI="([^"]+)"/)?.[1]
      const iv = line.match(/IV=0x([0-9a-fA-F]+)/)?.[1]
      info.keyIv = iv ? hexToBytes(iv) : undefined
      continue
    }
    if (line.startsWith('#EXT-X-MEDIA-SEQUENCE:')) {
      const seq = parseInt(line.slice(line.indexOf(':') + 1).trim(), 10)
      info.mediaSequence = Number.isNaN(seq) ? 0 : seq
      continue
    }
    if (!line.startsWith('#') && info.firstSegment === undefined) info.firstSegment = line
  }
  return info
}

/** HLS 未显式给 IV 时，用媒体序列号作大端 128 位 IV */
function defaultIv(sequence) {
  const iv = new Uint8Array(16)
  const seq = sequence >>> 0
  iv[12] = (seq >>> 24) & 0xff
  iv[13] = (seq >>> 16) & 0xff
  iv[14] = (seq >>> 8) & 0xff
  iv[15] = seq & 0xff
  return iv
}

/** AES-128-CBC 解密前缀，只处理完整的 16 字节块（末尾残块丢掉） */
export async function decryptAes128CbcPrefix(buf, key, iv) {
  const usable = Math.floor(buf.length / 16) * 16
  if (!usable || key.length < 16 || iv.length < 16 || !globalThis.crypto?.subtle) return undefined
  try {
    const cryptoKey = await globalThis.crypto.subtle.importKey(
      'raw', key.slice(0, 16), { name: 'AES-CBC' }, false, ['decrypt'],
    )
    const out = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-CBC', iv: iv.slice(0, 16) }, cryptoKey, buf.slice(0, usable),
    )
    return new Uint8Array(out)
  } catch {
    return undefined
  }
}

// —— H.264 SPS ——

const HIGH_PROFILES = new Set([100, 110, 122, 244, 44, 83, 86, 118, 128, 138, 139, 134, 135])

class BitReader {
  constructor(data) {
    this.data = data
    this.pos = 0
  }

  readBits(n) {
    let value = 0
    for (let i = 0; i < n; i += 1) {
      const byte = this.data[this.pos >> 3]
      if (byte === undefined) throw new Error('位流已耗尽')
      value = (value << 1) | ((byte >> (7 - (this.pos & 7))) & 1)
      this.pos += 1
    }
    return value
  }

  readUE() {
    let zeros = 0
    while (this.readBits(1) === 0) {
      zeros += 1
      if (zeros > 32) throw new Error('非法 exp-golomb')
    }
    return zeros === 0 ? 0 : (1 << zeros) - 1 + this.readBits(zeros)
  }

  readSE() {
    const k = this.readUE()
    return k % 2 === 1 ? (k + 1) / 2 : -k / 2
  }
}

export function unescapeRbsp(src) {
  const out = []
  let zeros = 0
  for (let i = 0; i < src.length; i += 1) {
    const byte = src[i]
    if (zeros === 2 && byte === 3) {
      zeros = 0
      continue
    }
    out.push(byte)
    zeros = byte === 0 ? zeros + 1 : 0
  }
  return new Uint8Array(out)
}

function skipScalingLists(reader, chromaFormatIdc) {
  const count = chromaFormatIdc !== 3 ? 8 : 12
  for (let i = 0; i < count; i += 1) {
    if (reader.readBits(1) === 0) continue
    const size = i < 6 ? 16 : 64
    for (let j = 0; j < size; j += 1) reader.readSE()
  }
}

/** 解析 H.264 SPS 的宽高，读到裁剪信息就够，后面字段不关心 */
export function parseH264Sps(rbsp) {
  try {
    const reader = new BitReader(rbsp)
    const profileIdc = reader.readBits(8)
    reader.readBits(16) // constraints + level
    reader.readUE()

    let chromaFormatIdc = 1
    if (HIGH_PROFILES.has(profileIdc)) {
      chromaFormatIdc = reader.readUE()
      if (chromaFormatIdc === 3) reader.readBits(1)
      reader.readUE()
      reader.readUE()
      reader.readBits(1)
      if (reader.readBits(1)) skipScalingLists(reader, chromaFormatIdc)
    }

    reader.readUE()
    const picOrderCntType = reader.readUE()
    if (picOrderCntType === 0) {
      reader.readUE()
    } else if (picOrderCntType === 1) {
      reader.readBits(1)
      reader.readSE()
      reader.readSE()
      const cycles = reader.readUE()
      for (let i = 0; i < cycles; i += 1) reader.readSE()
    }

    reader.readUE()
    reader.readBits(1)
    const widthInMbs = reader.readUE() + 1
    const heightInMapUnits = reader.readUE() + 1
    const frameMbsOnly = reader.readBits(1)
    if (!frameMbsOnly) reader.readBits(1)
    reader.readBits(1)

    let cropLeft = 0
    let cropRight = 0
    let cropTop = 0
    let cropBottom = 0
    if (reader.readBits(1)) {
      cropLeft = reader.readUE()
      cropRight = reader.readUE()
      cropTop = reader.readUE()
      cropBottom = reader.readUE()
    }

    const subWidth = chromaFormatIdc === 0 || chromaFormatIdc === 3 ? 1 : 2
    const subHeight = chromaFormatIdc === 2 ? 1 : 2
    const width = widthInMbs * 16 - (cropLeft + cropRight) * subWidth
    const height = (2 - frameMbsOnly) * heightInMapUnits * 16
      - (cropTop + cropBottom) * subHeight * (2 - frameMbsOnly)
    if (width <= 0 || height <= 0) return undefined
    return { width, height }
  } catch {
    return undefined
  }
}

function findStartCodes(es, limit = 64) {
  const positions = []
  for (let i = 2; i < es.length && positions.length < limit; i += 1) {
    if (es[i] === 1 && es[i - 1] === 0 && es[i - 2] === 0) positions.push(i + 1)
  }
  return positions
}

export function findH264Sps(es) {
  const starts = findStartCodes(es)
  for (let i = 0; i < starts.length; i += 1) {
    const from = starts[i]
    const to = i + 1 < starts.length ? starts[i + 1] - 3 : es.length
    if (to <= from) continue
    const nal = es.subarray(from, to)
    if ((nal[0] & 0x1f) === 7) return unescapeRbsp(nal.subarray(1))
  }
  return undefined
}

// —— MPEG-TS ——

const TS_PACKET_SIZE = 188

function findTsOffset(buf) {
  const max = Math.min(buf.length, TS_PACKET_SIZE * 4)
  for (let i = 0; i < max; i += 1) {
    if (buf[i] === 0x47 && buf[i + TS_PACKET_SIZE] === 0x47 && buf[i + TS_PACKET_SIZE * 2] === 0x47) return i
  }
  return buf[0] === 0x47 ? 0 : -1
}

function* readTsPackets(buf, start) {
  for (let i = start; i + TS_PACKET_SIZE <= buf.length; i += TS_PACKET_SIZE) {
    if (buf[i] !== 0x47) continue
    const pid = ((buf[i + 1] & 0x1f) << 8) | buf[i + 2]
    const payloadStart = (buf[i + 1] & 0x40) !== 0
    const hasAdaptation = (buf[i + 3] & 0x20) !== 0
    const hasPayload = (buf[i + 3] & 0x10) !== 0
    if (!hasPayload) continue
    let begin = i + 4
    if (hasAdaptation) begin += 1 + buf[i + 4]
    if (begin >= i + TS_PACKET_SIZE) continue
    yield { pid, payloadStart, payload: buf.subarray(begin, i + TS_PACKET_SIZE) }
  }
}

function parsePat(payload) {
  const begin = 1 + payload[0]
  if (begin + 8 > payload.length || payload[begin] !== 0x00) return -1
  const sectionLength = ((payload[begin + 1] & 0x0f) << 8) | payload[begin + 2]
  const end = begin + 3 + sectionLength - 4
  for (let p = begin + 8; p + 4 <= end && p + 4 <= payload.length; p += 4) {
    const programNumber = (payload[p] << 8) | payload[p + 1]
    if (programNumber === 0) continue
    return ((payload[p + 2] & 0x1f) << 8) | payload[p + 3]
  }
  return -1
}

function parsePmt(payload) {
  const begin = 1 + payload[0]
  if (begin + 12 > payload.length || payload[begin] !== 0x02) return -1
  const sectionLength = ((payload[begin + 1] & 0x0f) << 8) | payload[begin + 2]
  const end = begin + 3 + sectionLength - 4
  const programInfoLength = ((payload[begin + 10] & 0x0f) << 8) | payload[begin + 11]
  let p = begin + 12 + programInfoLength
  while (p + 5 <= end && p + 5 <= payload.length) {
    if (payload[p] === 0x1b) return ((payload[p + 1] & 0x1f) << 8) | payload[p + 2]
    p += 5 + (((payload[p + 3] & 0x0f) << 8) | payload[p + 4])
  }
  return -1
}

function collectElementaryStream(buf, start, videoPid) {
  const chunks = []
  let total = 0
  for (const packet of readTsPackets(buf, start)) {
    if (videoPid >= 0 && packet.pid !== videoPid) continue
    let payload = packet.payload
    if (packet.payloadStart && payload.length > 9 && payload[0] === 0 && payload[1] === 0 && payload[2] === 1) {
      const esBegin = 9 + payload[8]
      if (esBegin >= payload.length) continue
      payload = payload.subarray(esBegin)
    }
    chunks.push(payload)
    total += payload.length
    if (total > 256 * 1024) break
  }
  const es = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    es.set(chunk, offset)
    offset += chunk.length
  }
  return es
}

export function parseTsVideoResolution(buf) {
  const start = findTsOffset(buf)
  if (start < 0) return undefined
  let pmtPid = -1
  let videoPid = -1
  for (const packet of readTsPackets(buf, start)) {
    if (!packet.payloadStart) continue
    if (pmtPid < 0 && packet.pid === 0x0000) {
      pmtPid = parsePat(packet.payload)
      continue
    }
    if (pmtPid >= 0 && packet.pid === pmtPid) {
      videoPid = parsePmt(packet.payload)
      break
    }
  }
  const sps = findH264Sps(collectElementaryStream(buf, start, videoPid))
  return sps ? parseH264Sps(sps) : undefined
}

// —— MP4 / fMP4 ——

const VISUAL_BOXES = new Set(['avc1', 'avc3', 'hvc1', 'hev1', 'mp4v', 'encv', 'dvh1', 'dvhe'])
const CONTAINER_BOXES = { moov: 8, trak: 8, mdia: 8, minf: 8, stbl: 8, stsd: 16 }

function readU32(buf, offset) {
  return ((buf[offset] << 24) >>> 0) + (buf[offset + 1] << 16) + (buf[offset + 2] << 8) + buf[offset + 3]
}

function boxType(buf, offset) {
  return String.fromCharCode(buf[offset], buf[offset + 1], buf[offset + 2], buf[offset + 3])
}

function printable(type) {
  for (let i = 0; i < type.length; i += 1) {
    const code = type.charCodeAt(i)
    if (code < 0x20 || code > 0x7e) return false
  }
  return true
}

function scanBoxes(buf, from, to) {
  let p = from
  while (p + 8 <= to) {
    const type = boxType(buf, p + 4)
    if (!printable(type)) return undefined
    let size = readU32(buf, p)
    let header = 8
    if (size === 1) {
      if (p + 16 > to || readU32(buf, p + 8) !== 0) return undefined
      size = readU32(buf, p + 12)
      header = 16
    }
    if (size === 0) size = to - p
    if (size < header || p + size > to) return undefined
    if (VISUAL_BOXES.has(type)) {
      const offset = p + header + 24 // SampleEntry 头 6+2，再 2+2+12 才到宽高
      if (offset + 4 <= to) {
        const width = (buf[offset] << 8) | buf[offset + 1]
        const height = (buf[offset + 2] << 8) | buf[offset + 3]
        if (width > 0 && height > 0) return { width, height }
      }
    }
    const childHeader = CONTAINER_BOXES[type]
    if (childHeader !== undefined) {
      const found = scanBoxes(buf, p + childHeader, p + size)
      if (found) return found
    }
    p += size
  }
  return undefined
}

export function parseMp4VideoResolution(buf) {
  return scanBoxes(buf, 0, buf.length)
}

export function looksLikeMp4(buf) {
  if (buf.length < 12) return false
  const type = boxType(buf, 4)
  return type === 'ftyp' || type === 'styp' || type === 'moov' || type === 'moof'
}

// —— JPEG 分片 ——
// 少数源（如百度云）的 m3u8 分片是 JPEG 图片，宽高写在 SOF 段里。
const JPEG_SOF = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf])

/** 从 JPEG 前缀里读 SOF 段拿宽高，扫到 SOS 就停（图像数据里可能有 0xff 字节） */
export function parseJpegResolution(buf) {
  if (!buf || buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return undefined
  let p = 2
  while (p + 9 < buf.length) {
    if (buf[p] !== 0xff) { p += 1; continue }
    const marker = buf[p + 1]
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { p += 2; continue }
    if (marker === 0xd9 || marker === 0xda) break
    const length = (buf[p + 2] << 8) | buf[p + 3]
    if (length < 2 || p + 2 + length > buf.length) break
    if (JPEG_SOF.has(marker)) {
      const height = (buf[p + 5] << 8) | buf[p + 6]
      const width = (buf[p + 7] << 8) | buf[p + 8]
      if (width > 0 && height > 0) return { width, height }
    }
    p += 2 + length
  }
  return undefined
}

/** 从分片前缀里拿分辨率：fMP4 init segment 优先，否则解 AES 后判容器 */
/** fetchBytes 统一返回 { ok, bytes }，这里只认 bytes，别把包装对象当字节数组用 */
function bytesOf(result) {
  if (!result?.ok) return undefined
  return result.bytes instanceof Uint8Array ? result.bytes : undefined
}

async function probeSegment(playlistUrl, text, fetchBytes) {
  const list = parseMediaPlaylist(text)
  if (list.initUri) {
    const url = resolveUrl(playlistUrl, list.initUri)
    if (url) {
      const bytes = bytesOf(await fetchBytes(url))
      const found = bytes ? parseMp4VideoResolution(bytes) : undefined
      if (found) return found.height
    }
  }
  if (!list.firstSegment) return undefined
  const segmentUrl = resolveUrl(playlistUrl, list.firstSegment)
  if (!segmentUrl) return undefined
  let buf = bytesOf(await fetchBytes(segmentUrl))
  if (!buf || buf.length === 0) return undefined

  if (list.keyMethod && list.keyMethod !== 'NONE') {
    if (list.keyMethod !== 'AES-128' || !list.keyUri) return undefined
    const keyUrl = resolveUrl(playlistUrl, list.keyUri)
    const key = keyUrl ? bytesOf(await fetchBytes(keyUrl)) : undefined
    if (!key) return undefined
    buf = await decryptAes128CbcPrefix(buf, key, list.keyIv ?? defaultIv(list.mediaSequence))
    if (!buf) return undefined
  }
  return looksLikeMp4(buf)
    ? parseMp4VideoResolution(buf)?.height
    : parseTsVideoResolution(buf)?.height ?? parseJpegResolution(buf)?.height
}

/**
 * 探测一条播放地址链的画质。
 * fetchText/fetchBytes 返回 { ok, status, text|bytes }，由调用方负责走代理与超时。
 */
export async function probePlayUrl(playUrl, { fetchText, fetchBytes }) {
  for (const target of pickEpisodeUrls(playUrl)) {
    const url = stripFragment(target)
    if (/\.mp4([?#]|$)/i.test(url)) {
      const res = await fetchBytes(url)
      if (res?.ok) {
        const height = parseMp4VideoResolution(res.bytes)?.height
        if (height) return { height }
      }
      continue
    }
    const res = await fetchText(url)
    if (!res?.ok) {
      if (res?.status === 401 || res?.status === 403) return { error: `HTTP ${res.status}` }
      continue
    }
    const text = String(res.text || '').slice(0, 64 * 1024)
    if (!text.includes('#EXTM3U')) continue
    const masterHeight = parseBestHeight(text)
    if (masterHeight !== undefined) return { height: masterHeight }
    const height = await probeSegment(url, text, fetchBytes)
    if (height) return { height }
  }
  return {}
}
