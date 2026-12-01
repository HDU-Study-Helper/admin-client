export class ApiError extends Error {
  status: number
  code: string
  constructor(status: number, code: string, message: string) {
    super(message || code || `HTTP ${status}`)
    this.status = status
    this.code = code
  }
}

function readCookie(name: string): string {
  const prefix = `${name}=`
  for (const raw of document.cookie.split(';')) {
    const part = raw.trim()
    if (part.startsWith(prefix)) return decodeURIComponent(part.slice(prefix.length))
  }
  return ''
}

export async function api<T = unknown>(
  path: string,
  options: { method?: string; body?: unknown; signal?: AbortSignal } = {},
): Promise<T> {
  const method = (options.method || 'GET').toUpperCase()
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (options.body !== undefined) headers['Content-Type'] = 'application/json'
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    const csrf = readCookie('academic_csrf') || readCookie('csrf_token')
    if (csrf) headers['X-CSRF-Token'] = csrf
  }
  const url = path.startsWith('/api/') ? path : `/api/v1${path.startsWith('/') ? '' : '/'}${path}`
  const res = await fetch(url, {
    method,
    credentials: 'same-origin',
    cache: 'no-store',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    signal: options.signal,
  })
  const text = await res.text()
  let parsed: unknown = null
  if (text) {
    try {
      parsed = JSON.parse(text)
    } catch {
      parsed = { raw: text }
    }
  }
  if (!res.ok) {
    const errObj = (parsed as { error?: { code?: string; message?: string } })?.error
    throw new ApiError(res.status, errObj?.code || `HTTP_${res.status}`, errObj?.message || res.statusText || '请求失败')
  }
  return parsed as T
}
