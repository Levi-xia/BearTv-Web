/**
 * SHA-256 工具：优先使用 Web Crypto，HTTP 环境下不可用时给出明确报错
 * （LeviTV 还内置了 js-sha256 作为纯 JS 兜底，BearTV 目前只走 HTTPS 部署，
 *  暂不引入额外依赖；如需支持 HTTP 部署可在此补充 fallback）
 */
export async function sha256(message) {
  if (window.crypto && window.crypto.subtle && window.crypto.subtle.digest) {
    const msgBuffer = new TextEncoder().encode(message)
    const hashBuffer = await window.crypto.subtle.digest('SHA-256', msgBuffer)
    const hashArray = Array.from(new Uint8Array(hashBuffer))
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('')
  }
  throw new Error('当前环境不支持 Web Crypto SHA-256（请使用 HTTPS 访问）')
}
