'use client'

import type { SessionUser } from '@/shared'
import { Menu } from 'lucide-react'
import { useUi } from '@/stores/ui'
import { UserMenu } from './UserMenu'

export function Topbar({ user }: { user: SessionUser }) {
  const drawerOpen = useUi((s) => s.drawerOpen)
  const setDrawerOpen = useUi((s) => s.setDrawerOpen)

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-white/[0.08] bg-ink/80 px-4 backdrop-blur-xl sm:px-6">
      <button
        type="button"
        onClick={() => setDrawerOpen(true)}
        aria-label="Open navigation"
        aria-controls="mobile-nav"
        aria-expanded={drawerOpen}
        className="-ml-1.5 grid size-9 place-items-center rounded-lg text-ice hover:bg-white/[0.06] hover:text-bone lg:hidden"
      >
        <Menu aria-hidden className="size-5" />
      </button>

      <div className="ml-auto flex min-w-0 items-center">
        <UserMenu user={user} />
      </div>
    </header>
  )
}
