'use client'

import { RefreshCw } from 'lucide-react'
import { Sidebar } from '@/components/shell/Sidebar'
import { Topbar } from '@/components/shell/Topbar'
import { Button } from '@/components/ui/Button'
import { Logo } from '@/components/ui/Logo'
import { useMe } from '@/features/auth/useMe'
import { isApiError } from '@/lib/api'

function Splash({ children }: { children?: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh place-items-center px-4">
      <div className="flex flex-col items-center gap-6 text-center">
        <Logo />
        {children ?? (
          <div aria-live="polite" className="flex flex-col items-center gap-3">
            <div className="relative h-[3px] w-40 overflow-hidden rounded-full bg-white/[0.06]">
              <span className="absolute inset-y-0 left-0 w-1/3 animate-progress rounded-full bg-ember" />
            </div>
            <span className="sr-only">Loading your account…</span>
          </div>
        )}
      </div>
    </div>
  )
}

export default function PanelLayout({ children }: { children: React.ReactNode }) {
  const me = useMe()

  if (me.isPending) return <Splash />

  if (me.isError) {
    // 401: apiFetch is already sending the browser to /login
    if (isApiError(me.error) && me.error.status === 401) return <Splash />
    return (
      <Splash>
        <div className="max-w-sm">
          <p className="text-sm text-ice">We couldn&apos;t load your account.</p>
          <p className="mt-1 text-sm text-mist">{me.error.message}</p>
          <Button
            variant="secondary"
            className="mt-5"
            icon={<RefreshCw aria-hidden className="size-4" />}
            loading={me.isFetching}
            onClick={() => void me.refetch()}
          >
            Try again
          </Button>
        </div>
      </Splash>
    )
  }

  const user = me.data
  return (
    <div className="flex min-h-dvh">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-ember focus:px-3 focus:py-2 focus:text-ink"
      >
        Skip to content
      </a>
      <Sidebar user={user} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar user={user} />
        <main id="main" className="flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  )
}
