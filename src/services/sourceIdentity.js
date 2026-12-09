const SOURCE_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/

export function normalizeSourceId(value) {
  return String(value || '').trim()
}

export function validateSourceId(value) {
  const id = normalizeSourceId(value)
  if (!id) return '必须填写资源站 ID'
  if (!SOURCE_ID_PATTERN.test(id)) {
    return 'ID 只能使用 1-64 位小写字母、数字、下划线或短横线，首字符需为字母或数字'
  }
  return ''
}

export function normalizeSourceApi(value) {
  try {
    const url = new URL(String(value || '').trim())
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return ''
    const path = url.pathname.replace(/\/+$/, '')
    return `${url.protocol}//${url.host.toLowerCase()}${path}${url.search}`
  } catch {
    return ''
  }
}

export function sameSourceId(a, b) {
  return normalizeSourceId(a).toLowerCase() === normalizeSourceId(b).toLowerCase()
}

export function findCustomSource(sourceId, customSources = []) {
  return customSources.find((site, index) => (
    String(site.id || `custom_${index}`) === String(sourceId || '')
  )) || null
}

export function validateCustomSource(source, {
  customSources = [],
  builtinIds = [],
  builtinSources = [],
  ignoreIndex = null,
} = {}) {
  if (!source?.name?.trim() || !source?.url?.trim()) {
    return '请填写名称，并提供合法的 http(s) 地址'
  }
  const id = normalizeSourceId(source.id)
  const idError = validateSourceId(id)
  if (idError) return idError
  if (builtinIds.some(value => sameSourceId(value, id))) {
    return `资源站 ID「${id}」与内置源冲突`
  }
  if (customSources.some((site, index) => (
    index !== ignoreIndex && sameSourceId(site.id || `custom_${index}`, id)
  ))) {
    return `资源站 ID「${id}」已存在`
  }
  const normalizedUrl = normalizeSourceApi(source.url)
  if (!normalizedUrl) return 'API 地址必须为合法的 http(s) 地址'
  if (builtinSources.some(site => normalizeSourceApi(site.api) === normalizedUrl)) {
    return '该 API 地址与内置源冲突'
  }
  if (customSources.some((site, index) => (
    index !== ignoreIndex && normalizeSourceApi(site.url) === normalizedUrl
  ))) {
    return '该 API 地址已存在'
  }
  return ''
}
