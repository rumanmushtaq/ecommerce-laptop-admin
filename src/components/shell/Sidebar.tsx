'use client'

import type { SessionUser } from '@/shared'
import { clsx } from 'clsx'
import { PanelLeftClose, PanelLeftOpen, X } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect } from 'react'
import { Logo } from '@/components/ui/Logo'
import { useUi } from '@/stores/ui'
import { groupNav, isActive, isLive, navFor, type NavItem } from './nav'

function NavEntry({ item, pathname, collapsed }: { item: NavItem; pathname: string; collapsed: boolean }) {
  const Icon = item.icon
  const live = isLive(item)
  const active = live && isActive(item, pathname)
  const base = clsx(
    'group relative flex h-10 items-center gap-3 rounded-lg text-sm transition-colors duration-150',
    collapsed ? 'justify-center px-0' : 'px-3',
  )

  if (!live) {
    return (
      <li>
        <span
          aria-disabled="true"
          title={collapsed ? `${item.label} (coming soon)` : undefined}
          className={clsx(base, 'cursor-default text-mist/45')}
        >
          <Icon aria-hidden className="size-[18px] shrink-0" />
          {collapsed ? (
            <span className="sr-only">{item.label} (coming soon)</span>
          ) : (
            <>
              <span className="flex-1 truncate">{item.label}</span>
              <span className="rounded-full border border-white/[0.08] px-1.5 py-px text-[10px] font-medium tracking-wider text-mist/60 uppercase">
                Soon
              </span>
            </>
          )}
        </span>
      </li>
    )
  }

  return (
    <li>
      <Link
        href={item.href}
        aria-current={active ? 'page' : undefined}
        title={collapsed ? item.label : undefined}
        className={clsx(
          base,
          active ? 'bg-ember/10 text-bone' : 'text-ice hover:bg-white/[0.05] hover:text-bone',
        )}
      >
        {active ? (
          <span aria-hidden className="absolute top-2 bottom-2 left-0 w-[3px] rounded-r-full bg-ember" />
        ) : null}
        <Icon
          aria-hidden
          className={clsx('size-[18px] shrink-0', active ? 'text-ember' : 'text-mist group-hover:text-bone')}
        />
        {collapsed ? <span className="sr-only">{item.label}</span> : <span className="truncate">{item.label}</span>}
      </Link>
    </li>
  )
}

function NavList({ user, collapsed }: { user: SessionUser; collapsed: boolean }) {
  const pathname = usePathname()
  return (
    <nav aria-label="Main" className="nx-scroll flex-1 overflow-y-auto px-3 pb-6">
      {groupNav(navFor(user.role)).map(({ section, items }) => (
        <div key={section} className="mt-5 first:mt-2">
          {collapsed ? (
            <div aria-hidden className="mx-auto mb-2 h-px w-6 bg-white/[0.08]" />
          ) : (
            <p className="mb-1.5 px-3 text-[11px] font-medium tracking-[0.16em] text-mist/70 uppercase">{section}</p>
          )}
          <ul className="flex flex-col gap-0.5">
            {items.map((item) => (
              <NavEntry key={item.href} item={item} pathname={pathname} collapsed={collapsed} />
            ))}
          </ul>
        </div>
      ))}
    </nav>
  )
}

/** Desktop: fixed sidebar that collapses to an icon rail. Phone/tablet: slide-in drawer. */
export function Sidebar({ user }: { user: SessionUser }) {
  const sidebarOpen = useUi((s) => s.sidebarOpen)
  const toggleSidebar = useUi((s) => s.toggleSidebar)
  const drawerOpen = useUi((s) => s.drawerOpen)
  const setDrawerOpen = useUi((s) => s.setDrawerOpen)
  const pathname = usePathname()

  // Close the drawer after navigating
  useEffect(() => setDrawerOpen(false), [pathname, setDrawerOpen])

  // Escape closes the drawer
  useEffect(() => {
    if (!drawerOpen) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setDrawerOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [drawerOpen, setDrawerOpen])

  const collapsed = !sidebarOpen

  return (
    <>
      {/* Desktop */}
      <aside
        className={clsx(
          'sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-white/[0.08] bg-coal transition-[width] duration-200 ease-out lg:flex',
          collapsed ? 'w-[72px]' : 'w-[248px]',
        )}
      >
        <div className={clsx('flex h-16 items-center', collapsed ? 'justify-center' : 'px-5')}>
          <Link href="/" aria-label="Elite IT Traders Admin home" className="rounded-lg">
            <Logo compact={collapsed} />
          </Link>
        </div>
        <NavList user={user} collapsed={collapsed} />
        <div className={clsx('border-t border-white/[0.08] p-3', collapsed && 'flex justify-center')}>
          <button
            type="button"
            onClick={toggleSidebar}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!collapsed}
            className={clsx(
              'flex h-9 items-center gap-2.5 rounded-lg text-[13px] text-mist transition-colors hover:bg-white/[0.05] hover:text-bone',
              collapsed ? 'w-9 justify-center' : 'w-full px-3',
            )}
          >
            {collapsed ? (
              <PanelLeftOpen aria-hidden className="size-4" />
            ) : (
              <>
                <PanelLeftClose aria-hidden className="size-4" />
                <span>Collapse</span>
              </>
            )}
          </button>
        </div>
      </aside>

      {/* Phone / tablet drawer */}
      <div className={clsx('fixed inset-0 z-40 lg:hidden', drawerOpen ? 'visible' : 'invisible')} aria-hidden={!drawerOpen}>
        <div
          onClick={() => setDrawerOpen(false)}
          className={clsx(
            'absolute inset-0 bg-black/60 backdrop-blur-sm transition-opacity duration-200',
            drawerOpen ? 'opacity-100' : 'opacity-0',
          )}
        />
        <aside
          id="mobile-nav"
          aria-label="Navigation"
          inert={!drawerOpen}
          className={clsx(
            'absolute inset-y-0 left-0 flex w-[280px] max-w-[85vw] flex-col border-r border-white/10 bg-coal shadow-2xl transition-transform duration-200 ease-out',
            drawerOpen ? 'translate-x-0' : '-translate-x-full',
          )}
        >
          <div className="flex h-16 items-center justify-between px-5">
            <Logo />
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              aria-label="Close navigation"
              className="-mr-2 grid size-9 place-items-center rounded-lg text-mist hover:bg-white/[0.06] hover:text-bone"
            >
              <X aria-hidden className="size-4" />
            </button>
          </div>
          <NavList user={user} collapsed={false} />
        </aside>
      </div>
    </>
  )
}
