'use client'

import { can, ROLE_LABELS, type Role } from '@/shared'
import { clsx } from 'clsx'
import { ArrowRight } from 'lucide-react'
import Link from 'next/link'
import { Suspense, useEffect, useState } from 'react'
import { isLive, navFor, type NavItem } from '@/components/shell/nav'
import { RoleBadge } from '@/components/ui/RoleBadge'
import { useMe } from '@/features/auth/useMe'
import { Dashboard } from '@/features/dashboard/Dashboard'

function greeting(hour: number) {
  if (hour < 5) return 'Working late'
  if (hour < 12) return 'Good morning'
  if (hour < 17) return 'Good afternoon'
  return 'Good evening'
}

function ModuleCard({ item }: { item: NavItem }) {
  const Icon = item.icon
  const live = isLive(item)
  const body = (
    <>
      <div className="flex items-start justify-between">
        <span
          className={clsx(
            'grid size-10 place-items-center rounded-xl border',
            live ? 'border-ember/30 bg-ember/10 text-ember' : 'border-white/[0.08] bg-white/[0.03] text-mist',
          )}
        >
          <Icon aria-hidden className="size-[18px]" />
        </span>
        {live ? (
          <ArrowRight
            aria-hidden
            className="size-4 text-mist transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-ember"
          />
        ) : (
          <span className="rounded-full border border-white/[0.08] px-2 py-0.5 text-[10px] font-medium tracking-wider text-mist uppercase">
            Soon
          </span>
        )}
      </div>
      <h2 className={clsx('mt-5 text-[15px] font-semibold', !live && 'text-ice')}>{item.label}</h2>
      <p className="mt-1 text-[13px] leading-relaxed text-mist">{item.description}</p>
    </>
  )

  const cls = 'group block h-full rounded-2xl border p-5 transition-colors duration-200'
  return live ? (
    <Link
      href={item.href}
      className={clsx(cls, 'border-white/[0.08] bg-graphite hover:border-ember/40 hover:bg-[#1d1d20]')}
    >
      {body}
    </Link>
  ) : (
    <div aria-disabled="true" className={clsx(cls, 'border-white/[0.06] bg-graphite/50 opacity-70')}>
      {body}
    </div>
  )
}

export default function OverviewPage() {
  const { data: user } = useMe()
  // Greeting depends on the viewer's clock: computed after mount
  const [hello, setHello] = useState('Welcome')
  useEffect(() => setHello(greeting(new Date().getHours())), [])

  if (!user) return null
  const modules = navFor(user.role).filter((i) => i.href !== '/')
  const live = modules.filter(isLive)
  const soon = modules.filter((i) => !isLive(i))
  const firstName = user.name.split(/\s+/)[0]

  return (
    <div className="mx-auto max-w-7xl">
      <section className="relative overflow-hidden rounded-3xl border border-white/[0.08] bg-graphite px-6 py-8 sm:px-8 sm:py-10">
        <div className="pointer-events-none absolute -top-32 -right-24 size-[420px] rounded-full bg-[radial-gradient(circle,rgba(255,122,26,0.18),transparent_65%)]" />
        <p className="relative text-[11px] font-medium tracking-[0.2em] text-ember uppercase">Overview</p>
        <h1 className="relative mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
          {hello}, <span className="font-serif font-normal italic text-ember-soft">{firstName}</span>
        </h1>
        <div className="relative mt-4 flex flex-wrap items-center gap-2.5 text-sm text-mist">
          <span>Signed in as</span>
          <RoleBadge role={user.role} />
          <span className="hidden sm:inline">·</span>
          <span className="truncate">{user.email}</span>
        </div>
      </section>

      {can(user.role, 'dashboard.view') ? (
        <div className="mt-8">
          {/* The range lives in the URL (useSearchParams) */}
          <Suspense fallback={null}>
            <Dashboard />
          </Suspense>
        </div>
      ) : (
        <StartModules live={live} soon={soon} role={user.role} />
      )}
    </div>
  )
}

/** Simple start page for roles without the dashboard (staff): the sections they can open. */
function StartModules({ live, soon, role }: { live: NavItem[]; soon: NavItem[]; role: Role }) {
  return (
    <>
      <section aria-labelledby="open-now" className="mt-10">
        <h2 id="open-now" className="text-sm font-medium text-ice">
          Open now
        </h2>
        {live.length ? (
          <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {live.map((item) => (
              <li key={item.href}>
                <ModuleCard item={item} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 rounded-2xl border border-dashed border-white/10 px-5 py-6 text-sm text-mist">
            Nothing to manage yet for the {ROLE_LABELS[role].toLowerCase()} role. Your sections arrive with the
            next updates below.
          </p>
        )}
      </section>

      {soon.length ? (
        <section aria-labelledby="coming-soon" className="mt-10">
          <h2 id="coming-soon" className="text-sm font-medium text-ice">
            Coming soon
          </h2>
          <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {soon.map((item) => (
              <li key={item.href}>
                <ModuleCard item={item} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  )
}
