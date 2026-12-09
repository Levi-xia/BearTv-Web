/**
 * 弹幕客户端：兼容 LeviDanmu 协议
 * 对应 LeviTV js/player/modules/danmu.js 的 match/comment 请求 + XML 解析
 */
import { DANMU_HOST_CONFIG } from '@/config/danmakuHosts'

/**
 * 格式化剧集名称为弹幕匹配格式，如 "逐玉 S01E10"
 */
export function formatDanmuSearchName(title, episodeIndex) {
  if (!title) return ''
  const cleanTitle = title
    .replace(/\s*第\s*\d+\s*集.*/g, '')
    .replace(/\s*第\s*\d+\s*期.*/g, '')
    .replace(/\s*S\d+E\d+.*/gi, '')
    .replace(/\s*\d+集.*/g, '')
    .replace(/\s*\(\d{4}\).*/g, '')
    .replace(/\s*【.*?】.*/g, '')
    .trim()
  const episodeNumber = (episodeIndex || 0) + 1
  return `${cleanTitle} S01E${episodeNumber.toString().padStart(2, '0')}`
}

/** 向指定 host 搜索弹幕匹配项 */
export async function matchDanmu(host, fileName) {
  const url = `${host.baseUrl}/${host.token}${DANMU_HOST_CONFIG.matchEndpoint}`
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fileName }),
  })
  if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`)
  return response.json()
}

/** 拉取指定弹幕库 ID 的评论并解析为弹幕数组 */
export async function fetchDanmuComments(host, episodeId) {
  const url = `${host.baseUrl}/${host.token}${DANMU_HOST_CONFIG.commentEndpoint}/${episodeId}?format=xml&duration=true`
  const response = await fetch(url)
  if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`)
  const xmlText = await response.text()
  if (!xmlText || !xmlText.trim()) return []
  return parseDanmuXml(xmlText)
}

/**
 * 解析 bilibili 风格 XML 弹幕为 ArtPlayer 弹幕插件所需格式
 * bilibili mode: 1-3 滚动, 4 底部, 5 顶部 -> artplayer: 0 滚动, 1 顶部, 2 底部
 */
export function parseDanmuXml(xmlText) {
  const danmuArray = []
  const parser = new DOMParser()
  const xmlDoc = parser.parseFromString(xmlText, 'text/xml')
  const danmuElements = xmlDoc.querySelectorAll('d')

  danmuElements.forEach(d => {
    const pAttr = d.getAttribute('p')
    const text = d.textContent
    if (!pAttr || !text) return

    const pValues = pAttr.split(',')
    if (pValues.length < 3) return

    const time = parseFloat(pValues[0])
    const mode = parseInt(pValues[1], 10)
    const colorValue = parseInt(pValues[3], 10)

    let artMode = 0
    if (mode === 4 || mode === 5) {
      artMode = mode === 4 ? 2 : 1
    }

    danmuArray.push({
      text: text.trim(),
      time,
      mode: artMode,
      color: `#${colorValue.toString(16).padStart(6, '0')}`,
    })
  })

  danmuArray.sort((a, b) => a.time - b.time)
  return danmuArray
}
