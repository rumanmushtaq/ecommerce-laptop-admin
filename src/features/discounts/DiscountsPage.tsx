'use client'

import { can, describeDiscount, DISCOUNT_STATES, formatPKR, type DiscountCodeDto, type DiscountState } from '@/shared'
import { createColumnHelper } from '@tanstack/react-table'
import { clsx } from 'clsx'
import { Pencil, Plus, Power, PowerOff, TicketPercent, Trash2 } from 'lucide-react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useMemo, useRef, useState } from 'react'
import { VirtualTable } from '@/components/table/VirtualTable'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { ForbiddenView } from '@/components/ui/Forbidden'
import { PageHeader } from '@/components/ui/PageHeader'
import { useMe } from '@/features/auth/useMe'
import { flattenPages, pagesTotal } from '@/features/inventory/cache'
import { ListError, SearchInput } from '@/features/inventory/ui'
import { useEndReached } from '@/features/inventory/useEndReached'
import { CopyButton } from '@/features/orders/ui'
import { isApiError } from '@/lib/api'
import { formatKarachiDate, formatKarachiDateTime } from '@/lib/karachi-time'
import { DISCOUNT_STATE_LABELS, DiscountStateBadge } from './badges'
import { DeleteDiscountDialog, DiscountDialog, type DiscountDialogState } from './DiscountDialogs'
import { toDiscountBody, useDiscountList, useUpdateDiscount, type DiscountFilters } from './useDiscounts'

const col = createColumnHelper<DiscountCodeDto>()

const TABS: { value: DiscountState | 'all'; label: string }[] = [
  { value: 'all', label: 'All' },
  ...DISCOUNT_STATES.map((s) => ({ value: s, label: DISCOUNT_STATE_LABELS[s] })),
]

interface Notice {
  tone: 'success' | 'error'
  text: string
}

function Dates({ d }: { d: DiscountCodeDto }) {
  if (!d.startsAt && !d.endsAt) return <span className="text-[13px] text-mist">No end date</span>
  return (
    <span className="block min-w-0 text-[12.5px] leading-snug">
      {d.startsAt ? (
        <span className="block truncate text-ice" title={formatKarachiDateTime(d.startsAt)}>
          <span className="text-mist">From </span>
          {formatKarachiDate(d.startsAt)}
        </span>
      ) : null}
      {d.endsAt ? (
        <span className="block truncate text-ice" title={formatKarachiDateTime(d.endsAt)}>
          <span className="text-mist">Until </span>
          {formatKarachiDate(d.endsAt)}
        </span>
      ) : (
        <span className="block text-mist">No end date</span>
      )}
    </span>
  )
}

export function DiscountsPage() {
  const { data: me } = useMe()
  const allowed = me ? can(me.role, 'discounts.edit') : false
  const params = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()
  const rawState = params.get('state') ?? ''
  const tab: DiscountState | 'all' = (DISCOUNT_STATES as readonly string[]).includes(rawState) ? (rawState as DiscountState) : 'all'
  const filters: DiscountFilters = { q: params.get('q')?.trim() ?? '', state: tab === 'all' ? '' : tab }
  const list = useDiscountList(filters, allowed)
  const rows = useMemo(() => flattenPages(list.data), [list.data])
  const total = pagesTotal(list.data)
  const counts = list.data?.pages[0]?.counts
  const wrapperRef = useRef<HTMLDivElement>(null)
  const [dialog, setDialog] = useState<DiscountDialogState>({ mode: 'closed' })
  const [deleting, setDeleting] = useState<DiscountCodeDto | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const toggle = useUpdateDiscount()

  useEndReached(wrapperRef, () => void list.fetchNextPage(), Boolean(list.hasNextPage) && !list.isFetchingNextPage && !list.isError, rows.length)

  const set = useCallback(
    (patch: Partial<Record<'q' | 'state', string>>) => {
      const next = new URLSearchParams(params.toString())
      for (const [k, v] of Object.entries(patch)) {
        if (v && !(k === 'state' && v === 'all')) next.set(k, v)
        else next.delete(k)
      }
      const text = next.toString()
      router.replace(text ? `${pathname}?${text}` : pathname, { scroll: false })
    },
    [params, router, pathname],
  )

  const togglingId = toggle.isPending ? toggle.variables?.id : undefined
  const setActive = useCallback(
    (d: DiscountCodeDto, active: boolean) => {
      setNotice(null)
      toggle.mutate(
        { id: d.id, input: { ...toDiscountBody(d), active }, previous: d },
        {
          onSuccess: (next) =>
            setNotice({ tone: 'success', text: active ? `${next.code} is on again (${DISCOUNT_STATE_LABELS[next.state].toLowerCase()}).` : `${next.code} deactivated. Shoppers can no longer use it.` }),
          onError: (e) => setNotice({ tone: 'error', text: `${d.code}: ${e.message}` }),
        },
      )
    },
    [toggle],
  )

  const columns = useMemo(
    () => [
      col.accessor('code', {
        header: 'Code',
        enableSorting: false,
        meta: { width: 'minmax(170px, 1.1fr)' },
        cell: (info) => (
          <span className="flex min-w-0 items-center gap-1">
            <span className="truncate font-mono text-[13.5px] font-semibold tracking-wide text-bone">{info.getValue()}</span>
            <CopyButton text={info.getValue()} label={`Copy code ${info.getValue()}`} className="size-7" />
          </span>
        ),
      }),
      col.accessor('state', {
        header: 'State',
        enableSorting: false,
        meta: { width: '132px' },
        cell: (info) => <DiscountStateBadge state={info.getValue()} />,
      }),
      col.accessor((d) => describeDiscount(d), {
        id: 'description',
        header: 'Discount',
        enableSorting: false,
        meta: { width: 'minmax(190px, 1.4fr)' },
        cell: (info) => (
          <span title={info.getValue()} className="block truncate text-[13px] text-ice">
            {info.getValue()}
          </span>
        ),
      }),
      col.accessor('usedCount', {
        header: 'Uses',
        enableSorting: false,
        meta: { width: '96px', align: 'right' },
        cell: (info) => {
          const d = info.row.original
          return (
            <span className="tabular-nums" data-testid="uses">
              <span className="text-bone">{d.usedCount}</span>
              <span className="text-mist"> / {d.maxUses ?? '∞'}</span>
            </span>
          )
        },
      }),
      col.display({
        id: 'dates',
        header: 'Dates',
        meta: { width: 'minmax(140px, 1fr)' },
        cell: (info) => <Dates d={info.row.original} />,
      }),
      col.accessor('totalDiscounted', {
        header: 'Discounted',
        enableSorting: false,
        meta: { width: '124px', align: 'right' },
        cell: (info) => <span className="font-medium text-bone tabular-nums">{formatPKR(info.getValue())}</span>,
      }),
      col.accessor('orderCount', {
        header: 'Orders',
        enableSorting: false,
        meta: { width: '80px', align: 'right' },
        cell: (info) => <span className="text-ice tabular-nums">{info.getValue()}</span>,
      }),
      col.display({
        id: 'actions',
        header: 'Actions',
        meta: { width: '124px', align: 'right', label: 'Actions' },
        cell: (info) => {
          const d = info.row.original
          const busy = togglingId === d.id
          return (
            <span className="flex justify-end gap-1">
              <button
                type="button"
                aria-label={`Edit ${d.code}`}
                onClick={() => setDialog({ mode: 'edit', discount: d })}
                className="grid size-8 place-items-center rounded-lg text-mist transition-colors hover:bg-white/[0.06] hover:text-bone"
              >
                <Pencil aria-hidden className="size-4" />
              </button>
              <button
                type="button"
                aria-label={d.active ? `Deactivate ${d.code}` : `Activate ${d.code}`}
                title={d.active ? 'Deactivate' : 'Activate'}
                disabled={busy}
                aria-busy={busy || undefined}
                onClick={() => setActive(d, !d.active)}
                className={clsx(
                  'grid size-8 place-items-center rounded-lg transition-colors disabled:opacity-50',
                  d.active ? 'text-mist hover:bg-volt/10 hover:text-volt' : 'text-mist hover:bg-emerald-400/10 hover:text-emerald-300',
                )}
              >
                {d.active ? <PowerOff aria-hidden className="size-4" /> : <Power aria-hidden className="size-4" />}
              </button>
              <button
                type="button"
                aria-label={`Delete ${d.code}`}
                onClick={() => setDeleting(d)}
                className="grid size-8 place-items-center rounded-lg text-mist transition-colors hover:bg-plasma/10 hover:text-plasma"
              >
                <Trash2 aria-hidden className="size-4" />
              </button>
            </span>
          )
        },
      }),
    ],
    [togglingId, setActive],
  )

  if (!me) return null
  if (!allowed || (isApiError(list.error) && list.error.status === 403)) return <ForbiddenView />

  const countOf = (value: DiscountState | 'all') =>
    counts ? (value === 'all' ? DISCOUNT_STATES.reduce((s, st) => s + (counts[st] ?? 0), 0) : (counts[value] ?? 0)) : undefined

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <PageHeader
        eyebrow="Store"
        title="Discount codes"
        description="Codes shoppers type at checkout. Codes that were used stay on record; deactivate them to stop them working."
        actions={
          <Button
            icon={<Plus aria-hidden className="size-4" />}
            onClick={() => {
              setNotice(null)
              setDialog({ mode: 'create' })
            }}
          >
            New code
          </Button>
        }
      />

      <div role="tablist" aria-label="Discount state" className="nx-scroll -mx-4 flex gap-1 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        {TABS.map((t) => {
          const selected = t.value === tab
          const count = countOf(t.value)
          return (
            <button
              key={t.value}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls="discounts-panel"
              data-count={count}
              onClick={() => set({ state: t.value })}
              className={clsx(
                'inline-flex h-9 shrink-0 items-center gap-2 rounded-lg border px-3 text-sm transition-colors',
                selected ? 'border-ember/50 bg-ember/10 text-bone' : 'border-white/[0.08] bg-graphite text-mist hover:border-white/20 hover:text-bone',
              )}
            >
              {t.label}
              <span
                className={clsx(
                  'min-w-6 rounded-full px-1.5 py-px text-center text-[11.5px] font-semibold tabular-nums',
                  selected ? 'bg-ember text-ink' : 'bg-white/[0.06] text-ice',
                )}
              >
                {count ?? '·'}
              </span>
            </button>
          )
        })}
      </div>

      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <SearchInput
          id="discount-search"
          label="Search codes"
          value={filters.q}
          onChange={(q) => set({ q })}
          placeholder="Search by code"
          className="md:max-w-sm"
        />
        <p className="text-[13px] text-mist md:ml-auto" aria-live="polite">
          {total !== undefined ? `${total} ${total === 1 ? 'code' : 'codes'}${filters.q ? ` match “${filters.q}”` : ''}` : null}
        </p>
        {list.isError && !rows.length ? <ListError message={list.error.message} onRetry={() => void list.refetch()} /> : null}
      </div>

      {notice ? (
        <div className="flex items-start gap-2">
          <Alert tone={notice.tone} className="flex-1">
            {notice.text}
          </Alert>
          <Button variant="ghost" size="sm" onClick={() => setNotice(null)} className="mt-1.5">
            Dismiss
          </Button>
        </div>
      ) : null}

      <div ref={wrapperRef} id="discounts-panel" role="tabpanel" aria-label={`${TABS.find((t) => t.value === tab)?.label} discount codes`}>
        <VirtualTable
          caption="Discount codes"
          columns={columns}
          data={rows}
          loading={list.isPending}
          fetching={list.isFetching}
          getRowId={(d) => d.id}
          rowHeight={60}
          minWidth={1080}
          height="calc(100dvh - 330px)"
          emptyState={
            <>
              <TicketPercent aria-hidden className="size-7 text-mist" />
              <p className="mt-3 text-sm font-medium">
                {filters.q ? 'No codes match' : tab === 'all' ? 'No discount codes yet' : `No ${DISCOUNT_STATE_LABELS[tab].toLowerCase()} codes`}
              </p>
              <p className="mt-1 text-[13px] text-mist">
                {filters.q ? 'Try part of the code, like NIGHT.' : 'Create a code for a sale, an influencer or a returning customer.'}
              </p>
            </>
          }
        />
      </div>

      <DiscountDialog
        state={dialog}
        onClose={() => setDialog({ mode: 'closed' })}
        onSaved={(d, created) => setNotice({ tone: 'success', text: created ? `${d.code} created — ${describeDiscount(d)}.` : `${d.code} saved.` })}
      />
      <DeleteDiscountDialog discount={deleting} onClose={() => setDeleting(null)} onDone={(text) => setNotice({ tone: 'success', text })} />
    </div>
  )
}
