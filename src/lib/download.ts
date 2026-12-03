import { CSRF_HEADER } from '@/shared'
import { ApiError, apiFetch } from './api'

async function errorFrom(res: Response): Promise<ApiError> {
  try {
    const body = (await res.json()) as { code?: string; message?: string }
    return new ApiError(res.status, body.code ?? `HTTP_${res.status}`, body.message ?? 'The download failed. Try again.')
  } catch {
    return new ApiError(res.status, `HTTP_${res.status}`, 'The download failed. Try again.')
  }
}

/** File name from Content-Disposition, if the API sent one. */
function fileNameFrom(res: Response): string | null {
  const header = res.headers.get('content-disposition') ?? ''
  const star = /filename\*=UTF-8''([^;]+)/i.exec(header)
  if (star?.[1]) return decodeURIComponent(star[1])
  const plain = /filename="?([^";]+)"?/i.exec(header)
  return plain?.[1] ?? null
}

/**
 * Downloads a file the API builds (CSV exports) through the admin origin and saves it in the browser.
 * An expired access cookie is refreshed once (via apiFetch on /auth/me) before giving up.
 */
export async function downloadFile(path: string, fallbackName: string): Promise<string> {
  const url = `/api${path.startsWith('/') ? path : `/${path}`}`
  const send = () =>
    fetch(url, { credentials: 'include', headers: { accept: 'text/csv, application/json', [CSRF_HEADER]: '1' } }).catch(() => {
      throw new ApiError(0, 'NETWORK', 'Cannot reach the server. Check your connection and try again.')
    })

  let res = await send()
  if (res.status === 401) {
    // apiFetch refreshes the session (or ends it and goes to /login)
    await apiFetch('/auth/me')
    res = await send()
  }
  if (!res.ok) throw await errorFrom(res)

  const blob = await res.blob()
  const name = fileNameFrom(res) ?? fallbackName
  const href = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = href
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(href), 1_000)
  return name
}
