'use client'

import { can, type TeamMember } from '@/shared'
import { createColumnHelper } from '@tanstack/react-table'
import { clsx } from 'clsx'
import { RefreshCw, Search, UserPlus, Users, X } from 'lucide-react'
import { useDeferredValue, useMemo, useState } from 'react'
import { VirtualTable } from '@/components/table/VirtualTable'
import { Button } from '@/components/ui/Button'
import { ForbiddenView } from '@/components/ui/Forbidden'
import { PageHeader } from '@/components/ui/PageHeader'
import { RoleBadge } from '@/components/ui/RoleBadge'
import { useMe } from '@/features/auth/useMe'
import { MemberDialog, type MemberDialogState } from '@/features/team/MemberDialog'
import { useTeam } from '@/features/team/useTeam'
import { isApiError } from '@/lib/api'
import { formatDate, formatDateTime, timeAgo } from '@/lib/format'

const col = createColumnHelper<TeamMember>()

const columns = [
  col.accessor('name', {
    header: 'Name',
    meta: { width: 'minmax(180px, 1.3fr)' },
    cell: (info) => <span className="font-medium text-bone">{info.getValue()}</span>,
  }),
  col.accessor('email', {
    header: 'Email',
    meta: { width: 'minmax(200px, 1.5fr)' },
    cell: (info) => <span className="text-ice">{info.getValue()}</span>,
  }),
  col.accessor('role', {
    header: 'Role',
    meta: { width: '130px' },
    cell: (info) => <RoleBadge role={info.getValue()} />,
  }),
  col.accessor('active', {
    header: 'Status',
    meta: { width: '120px' },
    enableGlobalFilter: false,
    cell: (info) => {
      const active = info.getValue()
      return (
        <span className={clsx('inline-flex items-center gap-2 text-[13px]', active ? 'text-ice' : 'text-mist')}>
          <span
            aria-hidden
            className={clsx(
              'size-2 rounded-full',
              active ? 'bg-emerald-400 shadow-[0_0_0_3px_rgba(52,211,153,0.15)]' : 'bg-steel ring-1 ring-white/20',
            )}
          />
          {active ? 'Active' : 'Disabled'}
        </span>
      )
    },
  }),
  col.accessor('lastLoginAt', {
    header: 'Last login',
    meta: { width: '140px' },
    enableGlobalFilter: false,
    sortUndefined: 'last',
    sortingFn: (a, b) =>
      (a.original.lastLoginAt ? Date.parse(a.original.lastLoginAt) : 0) -
      (b.original.lastLoginAt ? Date.parse(b.original.lastLoginAt) : 0),
    cell: (info) => {
      const v = info.getValue()
      return v ? (
        <time dateTime={v} title={formatDateTime(v)} className="text-[13px] text-ice">
          {timeAgo(v)}
        </time>
      ) : (
        <span className="text-[13px] text-mist">Never</span>
      )
    },
  }),
  col.accessor('createdAt', {
    header: 'Created',
    meta: { width: '130px' },
    enableGlobalFilter: false,
    cell: (info) => (
      <time dateTime={info.getValue()} title={formatDateTime(info.getValue())} className="text-[13px] text-mist">
        {formatDate(info.getValue())}
      </time>
    ),
  }),
]

export default function TeamPage() {
  const { data: me } = useMe()
  const allowed = me ? can(me.role, 'team.manage') : false
  const team = useTeam(allowed)
  const [search, setSearch] = useState('')
  const query = useDeferredValue(search.trim())
  const [dialog, setDialog] = useState<MemberDialogState>({ mode: 'closed' })

  const items = team.data?.items
  const counts = useMemo(() => {
    const list = items ?? []
    return { total: list.length, active: list.filter((m) => m.active).length }
  }, [items])

  if (!me) return null
  if (!allowed || (isApiError(team.error) && team.error.status === 403)) return <ForbiddenView />

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <PageHeader
        eyebrow="Store"
        title="Team"
        description={
          team.data
            ? `${counts.total} ${counts.total === 1 ? 'member' : 'members'} · ${counts.active} active`
            : 'People who can sign in to this admin.'
        }
        actions={
          <Button icon={<UserPlus aria-hidden className="size-4" />} onClick={() => setDialog({ mode: 'create' })}>
            Add member
          </Button>
        }
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative w-full sm:max-w-sm">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-mist" />
          <label htmlFor="team-search" className="sr-only">
            Search team
          </label>
          <input
            id="team-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, email or role"
            autoComplete="off"
            className="h-10 w-full rounded-lg border border-white/10 bg-graphite pr-10 pl-10 text-sm text-bone placeholder:text-mist/70 outline-none transition-[border-color,box-shadow] hover:border-white/20 focus-visible:border-ember/70 focus-visible:shadow-[0_0_0_3px_rgba(255,122,26,0.18)] focus-visible:outline-none [&::-webkit-search-cancel-button]:hidden"
          />
          {search ? (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Clear search"
              className="absolute top-1/2 right-2 grid size-7 -translate-y-1/2 place-items-center rounded-md text-mist hover:bg-white/[0.06] hover:text-bone"
            >
              <X aria-hidden className="size-3.5" />
            </button>
          ) : null}
        </div>
        {team.isError && !team.data ? (
          <div role="alert" className="flex items-center gap-3 text-sm text-ember-soft">
            <span>{team.error.message}</span>
            <Button
              size="sm"
              variant="secondary"
              icon={<RefreshCw aria-hidden className="size-3.5" />}
              onClick={() => void team.refetch()}
            >
              Retry
            </Button>
          </div>
        ) : null}
      </div>

      <VirtualTable
        caption="Team members"
        columns={columns}
        data={items ?? []}
        loading={team.isPending}
        fetching={team.isFetching}
        globalFilter={query}
        getRowId={(m) => m.id}
        onRowClick={(member) => setDialog({ mode: 'edit', member })}
        rowLabel={(m) => `Edit ${m.name}`}
        initialSorting={[{ id: 'createdAt', desc: true }]}
        rowHeight={56}
        height="calc(100dvh - 300px)"
        emptyState={
          <>
            <Users aria-hidden className="size-7 text-mist" />
            <p className="mt-3 text-sm font-medium">No team members yet</p>
            <p className="mt-1 text-[13px] text-mist">Add your first manager, accountant or staff member.</p>
          </>
        }
      />

      <MemberDialog state={dialog} currentUserId={me.id} onClose={() => setDialog({ mode: 'closed' })} />
    </div>
  )
}
