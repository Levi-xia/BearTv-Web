/**
 * localStorage 读写封装（BearTV 独立命名空间，不与 LeviTV 共享）
 */
export function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key)
    if (raw === null || raw === undefined) return fallback
    return JSON.parse(raw)
  } catch (error) {
    console.warn(`[storage] 读取 ${key} 失败:`, error)
    return fallback
  }
}

export function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch (error) {
    console.warn(`[storage] 写入 ${key} 失败:`, error)
  }
}

export function readString(key, fallback = '') {
  const value = localStorage.getItem(key)
  return value === null ? fallback : value
}

export function writeString(key, value) {
  try {
    localStorage.setItem(key, value)
  } catch (error) {
    console.warn(`[storage] 写入 ${key} 失败:`, error)
  }
}

export function remove(key) {
  try {
    localStorage.removeItem(key)
  } catch {
    // ignore
  }
}
