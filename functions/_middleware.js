async function sha256(message) {
  const msgBuffer = new TextEncoder().encode(message)
  const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer)
  const hashArray = Array.from(new Uint8Array(hashBuffer))
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('')
}

export async function onRequest(context) {
  const { env, next } = context
  const response = await next()
  const contentType = response.headers.get('content-type') || ''

  if (!contentType.includes('text/html')) {
    return response
  }

  let html = await response.text()
  const password = env.PASSWORD || ''
  const passwordHash = password ? await sha256(password) : ''
  html = html.replace(
    'window.__ENV__.PASSWORD = "{{PASSWORD}}";',
    `window.__ENV__.PASSWORD = "${passwordHash}";`,
  )
  for (const key of [
    'BEARTV_API_URL',
    'PUBLIC_WEB_URL',
    'CMS_SITES_JSON',
    'DEFAULT_SELECTED_JSON',
    'DANMAKU_BASE_URL',
    'DANMAKU_TOKEN',
    'DANMAKU_NAME',
  ]) {
    const value = JSON.stringify(env[key] || '').replace(/</g, '\\u003c')
    html = html.replace(`window.__ENV__.${key} = "{{${key}}}";`, `window.__ENV__.${key} = ${value};`)
  }

  return new Response(html, {
    headers: response.headers,
    status: response.status,
    statusText: response.statusText,
  })
}
