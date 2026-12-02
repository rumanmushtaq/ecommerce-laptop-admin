'use client'

import type { SessionUser } from '@/shared'
import { clsx } from 'clsx'
import { ChevronDown, LogOut, UserRound } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { RoleBadge } from '@/components/ui/RoleBadge'
import { useLogout } from '@/features/auth/useMe'

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('')
}

const itemClass =
  'flex h-10 w-full items-center gap-2.5 rounded-lg px-3 text-left text-sm text-ice outline-none transition-colors hover:bg-white/[0.06] hover:text-bone focus-visible:bg-white/[0.06] focus-visible:text-bone disabled:opacity-50'

/** Avatar button in the top bar opening a menu with Profile and Log out. */
export function UserMenu({ user }: { user: SessionUser }) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const menuId = useId()
  const pathname = usePathname()
  const logout = useLogout()

  // Close after navigating
  useEffect(() => setOpen(false), [pathname])

  // Outside click closes; the first item gets focus when the menu opens
  useEffect(() => {
    if (!open) return
    menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  const onMenuKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const items = [...(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])]
    const index = items.indexOf(document.activeElement as HTMLElement)
    if (e.key === 'Escape') {
      e.preventDefault()
      setOpen(false)
      buttonRef.current?.focus()
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const step = e.key === 'ArrowDown' ? 1 : -1
      items[(index + step + items.length) % items.length]?.focus()
    } else if (e.key === 'Tab') {
      setOpen(false)
    }
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`Account menu for ${user.name}`}
        className="flex h-10 min-w-0 items-center gap-2.5 rounded-lg px-1.5 transition-colors hover:bg-white/[0.05] sm:pr-2.5"
      >
        <span
          aria-hidden
          className="grid size-8 shrink-0 place-items-center rounded-full border border-white/10 bg-graphite text-xs font-semibold text-ember-soft"
        >
          {initials(user.name)}
        </span>
        <span className="hidden max-w-[180px] truncate text-sm font-medium sm:block" title={user.email}>
          {user.name}
        </span>
        <RoleBadge role={user.role} />
        <ChevronDown
          aria-hidden
          className={clsx('size-4 shrink-0 text-mist transition-transform duration-150', open && 'rotate-180')}
        />
      </button>

      {open ? (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label="Account"
          onKeyDown={onMenuKeyDown}
          className="absolute top-[calc(100%+8px)] right-0 z-40 w-64 animate-fade-in rounded-xl border border-white/10 bg-graphite p-1.5 shadow-[0_20px_50px_-12px_rgba(0,0,0,0.8)]"
        >
          <div className="border-b border-white/[0.08] px-3 pt-2 pb-3">
            <p className="truncate text-sm font-medium text-bone">{user.name}</p>
            <p className="truncate text-[13px] text-mist">{user.email}</p>
          </div>
          <div className="pt-1.5">
            <Link href="/profile" role="menuitem" className={itemClass} onClick={() => setOpen(false)}>
              <UserRound aria-hidden className="size-4 text-mist" />
              Profile
            </Link>
            <button
              type="button"
              role="menuitem"
              className={itemClass}
              disabled={logout.isPending}
              onClick={() => logout.mutate()}
            >
              <LogOut aria-hidden className="size-4 text-mist" />
              {logout.isPending ? 'Logging out…' : 'Log out'}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
