const AUTH_PAGES = ['/login', '/forgot-password', '/reset-password']

/**
 * The page to open after signing in. Only same-site paths are allowed (no "//host" or "/\host"
 * open redirects), and never an auth page, so ?next can't bounce between them.
 */
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return '/'
  const pathname = next.split(/[?#]/, 1)[0]!
  if (AUTH_PAGES.includes(pathname)) return '/'
  return next
}
