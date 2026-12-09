/**
 * 密码保护服务
 * 对应 LeviTV js/password.js：共享密码 + SHA-256 hash 校验 + 90 天 TTL
 */
import { PASSWORD_CONFIG, STORAGE_KEYS } from '@/config/constants'
import { readJson, writeJson } from './storage'
import { sha256 } from './sha256'

/** 服务端注入的密码 hash（HTML 中 window.__ENV__.PASSWORD） */
function getInjectedHash() {
  return window.__ENV__ && window.__ENV__.PASSWORD
}

/** 是否已配置密码保护（部署平台是否设置了 PASSWORD 环境变量） */
export function isPasswordProtected() {
  const pwd = getInjectedHash()
  return typeof pwd === 'string' && pwd.length === 64 && !/^0+$/.test(pwd)
}

/**
 * 是否需要用户输入密码才能继续（即：已配置密码保护，但当前会话尚未通过校验）
 * 未配置 PASSWORD 时（本地开发未设置 .env 或部署未设置环境变量）视为不启用密码保护，
 * 不阻塞使用；一旦配置了密码，则必须校验通过才能使用搜索/详情/播放/代理。
 */
export function isPasswordRequired() {
  return isPasswordProtected() && !isPasswordVerified()
}

/** 校验用户输入密码是否正确；成功则写入验证态并缓存代理鉴权 hash */
export async function verifyPassword(password) {
  const correctHash = getInjectedHash()
  if (!correctHash) return false

  const inputHash = await sha256(password)
  const isValid = inputHash === correctHash

  if (isValid) {
    writeJson(STORAGE_KEYS.passwordVerified, {
      verified: true,
      timestamp: Date.now(),
      passwordHash: correctHash,
    })
    // 代理鉴权直接复用同一个 hash，供 proxyClient 使用
    localStorage.setItem(STORAGE_KEYS.proxyAuthHash, correctHash)
  }
  return isValid
}

/** 当前是否已通过校验且未过期 */
export function isPasswordVerified() {
  if (!isPasswordProtected()) return true

  const stored = readJson(STORAGE_KEYS.passwordVerified, null)
  if (!stored) return false

  const { timestamp, passwordHash } = stored
  const currentHash = getInjectedHash()

  return Boolean(
    timestamp &&
      passwordHash === currentHash &&
      Date.now() - timestamp < PASSWORD_CONFIG.verificationTTL,
  )
}

/**
 * 强门禁 guard：在搜索/详情/播放/代理等关键操作前调用。
 * 返回 false 时调用方必须中止操作（不能静默继续），并引导用户完成密码校验。
 */
export function ensurePasswordProtection() {
  return !isPasswordRequired()
}
