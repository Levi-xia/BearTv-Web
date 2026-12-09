/**
 * 代理请求鉴权
 * 对应 LeviTV js/proxy-auth.js：给 /proxy/* 请求附带 auth(密码hash) + t(时间戳)
 */
import { PASSWORD_CONFIG, PROXY_URL, STORAGE_KEYS } from '@/config/constants'
import { isPasswordProtected } from './passwordService'

let cachedHash = null

/**
 * 只从「密码验证成功后写入」的 STORAGE_KEYS.proxyAuthHash 取 auth hash。
 * 不再回退读取 window.__ENV__.PASSWORD ——
 * 否则即使用户从未在本次会话通过密码校验，也能拼出合法的 /proxy/* 请求，
 * 使密码保护形同虚设。
 */
function getAuthHash() {
  if (cachedHash) return cachedHash
  const storedHash = localStorage.getItem(STORAGE_KEYS.proxyAuthHash)
  if (storedHash) {
    cachedHash = storedHash
    return storedHash
  }

  try {
    const verified = JSON.parse(localStorage.getItem(STORAGE_KEYS.passwordVerified) || 'null')
    if (verified?.passwordHash && Date.now() - verified.timestamp < PASSWORD_CONFIG.verificationTTL) {
      cachedHash = verified.passwordHash
      localStorage.setItem(STORAGE_KEYS.proxyAuthHash, cachedHash)
      return cachedHash
    }
  } catch {
    return null
  }

  return null
}

/**
 * 给代理目标 URL（未编码）拼出完整的 /proxy/... 请求地址，附带鉴权参数。
 * 已启用密码保护但未验证时直接抛错，调用方（cmsClient/danmakuClient/播放器）
 * 不应在未验证状态下发出任何代理请求。
 */
export async function buildProxyUrl(targetUrl, { raw = false } = {}) {
  // raw=1 必须拼在编码后的路径后面：若拼进 targetUrl，会被 encodeURIComponent
  // 一起编码成 %3Fraw%3D1，代理端读不到这个参数。
  const encoded = PROXY_URL + encodeURIComponent(targetUrl) + (raw ? '?raw=1' : '')

  if (!isPasswordProtected()) {
    return encoded
  }

  const hash = await getAuthHash()
  if (!hash) {
    throw new Error('需要先完成密码验证才能使用代理')
  }
  const separator = encoded.includes('?') ? '&' : '?'
  return `${encoded}${separator}auth=${encodeURIComponent(hash)}&t=${Date.now()}`
}

export function clearAuthCache() {
  cachedHash = null
  localStorage.removeItem(STORAGE_KEYS.proxyAuthHash)
}
