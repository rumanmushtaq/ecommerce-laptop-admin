import { AUTH_COOKIES } from '@/shared'
import { NextResponse, type NextRequest } from 'next/server'
import { safeNext } from '@/lib/safe-next'

/** Pages anyone can open without a session. */
const PUBLIC_PATHS = new Set(['/login', '/forgot-password', '/reset-password'])

/**
 * Optimistic auth check before a page renders (the API still checks every request):
 * - a panel page without the refresh cookie → /login?next=<page>
 * - /login with the refresh cookie → ?next or / (unless the client said the session expired)
 * - /forgot-password and /reset-password are always reachable
 */
export function proxy(request: NextRequest) {
  const { pathname, search, searchParams } = request.nextUrl
  const signedIn = request.cookies.has(AUTH_COOKIES.refresh)

  if (PUBLIC_PATHS.has(pathname)) {
    if (pathname === '/login' && signedIn && !searchParams.has('expired')) {
      return NextResponse.redirect(new URL(safeNext(searchParams.get('next')), request.url))
    }
    return NextResponse.next()
  }

  if (!signedIn) {
    const url = new URL('/login', request.url)
    if (pathname !== '/' || search) url.searchParams.set('next', `${pathname}${search}`)
    return NextResponse.redirect(url)
  }
  return NextResponse.next()
}

export const config = {
  // Skip the API rewrite, Next internals and any file with an extension (icons, images, fonts)
  matcher: ['/((?!api/|_next/static|_next/image|.*\\.[\\w]+$).*)'],
}
