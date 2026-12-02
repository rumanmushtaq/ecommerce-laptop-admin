'use client'

import { can, formatPKR, type CustomerDetail as CustomerDetailDto, type OrderListItem } from '@/shared'
import { createColumnHelper } from '@tanstack/react-table'
import { ArrowLeft, CalendarDays, Mail, MapPin, MessageCircle, Phone, Receipt, RefreshCw, ShoppingBag, Wallet } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import type { ReactNode } from 'react'
import { VirtualTable } from '@/components/table/VirtualTable'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { ForbiddenView } from '@/components/ui/Forbidden'
import { useMe } from '@/features/auth/useMe'
import { SummaryCard } from '@/features/inventory/ui'
import { OrderStatusPill } from '@/features/returns/badges'
import { isApiError } from '@/lib/api'
import { formatDate, formatDateTime, timeAgo } from '@/lib/format'
import { AccountBadge, VerifiedBadge } from './AccountBadge'
import { formatPhone, whatsappUrl } from './contact'
import { useCustomer } from './useCustomers'

function BackLink() {
  return (
    <Link href="/customers" className="inline-flex items-center gap-1.5 text-[13px] text-mist transition-colors hover:text-bone">
      <ArrowLeft aria-hidden className="size-3.5" />
      Customers
    </Link>
  )
}

function Section({ title, id, children, aside }: { title: string; id: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section aria-labelledby={id} className="min-w-0 overflow-hidden rounded-2xl border border-white/[0.08] bg-graphite">
      <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-3.5">
        <h2 id={id} className="text-[13px] font-semibold tracking-wide text-ice uppercase">
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  )
}

const quickAction =
  'inline-flex h-10 min-w-0 items-center justify-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] px-3 text-sm font-medium text-bone transition-colors hover:border-white/20 hover:bg-white/[0.08]'

const col = createColumnHelper<OrderListItem>()
const orderColumns = [
  col.accessor('number', {
    header: 'Order',
    enableSorting: false,
    meta: { width: '120px' },
    cell: (info) => (
      <Link
        href={`/orders/${encodeURIComponent(info.row.original.id)}`}
        onClick={(e) => e.stopPropagation()}
        className="font-mono text-[13px] font-medium text-bone hover:text-ember"
      >
        {info.getValue()}
      </Link>
    ),
  }),
  col.accessor('createdAt', {
    header: 'Placed',
    enableSorting: false,
    meta: { width: '120px' },
    cell: (info) => (
      <time dateTime={info.getValue()} title={formatDateTime(info.getValue())} className="text-[13px] text-ice">
        {formatDate(info.getValue())}
      </time>
    ),
  }),
  col.accessor('status', {
    header: 'Status',
    enableSorting: false,
    meta: { width: '150px' },
    cell: (info) => <OrderStatusPill status={info.getValue()} />,
  }),
  col.accessor('itemCount', {
    header: 'Items',
    enableSorting: false,
    meta: { width: 'minmax(90px, 1fr)' },
    cell: (info) => (
      <span className="text-[13px] text-ice tabular-nums">
        {info.getValue()} {info.getValue() === 1 ? 'item' : 'items'}
        {info.row.original.hasOpenReturn ? <span className="ml-2 text-[11.5px] text-volt">return open</span> : null}
      </span>
    ),
  }),
  col.accessor('total', {
    header: 'Total',
    enableSorting: false,
    meta: { width: '130px', align: 'right' },
    cell: (info) => <span className="font-medium text-bone tabular-nums">{formatPKR(info.getValue())}</span>,
  }),
]

function Profile({ c }: { c: CustomerDetailDto }) {
  return (
    <section aria-label="Profile" className="rounded-2xl border border-white/[0.08] bg-graphite p-5">
      <div className="flex items-start gap-4">
        <span aria-hidden className="grid size-12 shrink-0 place-items-center rounded-xl border border-ember/30 bg-ember/10 text-lg font-semibold text-ember">
          {c.name
            .split(/\s+/)
            .slice(0, 2)
            .map((w) => w[0]?.toUpperCase())
            .join('')}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap gap-2">
            <AccountBadge hasAccount={c.hasAccount} />
            {c.hasAccount && c.email ? <VerifiedBadge verified={c.emailVerified} /> : null}
          </div>
          <dl className="mt-3 grid gap-2 text-sm">
            <div className="flex items-center gap-2">
              <dt className="sr-only">Phone</dt>
              <Phone aria-hidden className="size-4 shrink-0 text-mist" />
              <dd className="font-mono text-[13px] text-ice">{formatPhone(c.phone)}</dd>
            </div>
            <div className="flex min-w-0 items-center gap-2">
              <dt className="sr-only">Email</dt>
              <Mail aria-hidden className="size-4 shrink-0 text-mist" />
              <dd className="min-w-0 truncate text-ice">{c.email ?? <span className="text-mist">No email</span>}</dd>
            </div>
            <div className="flex items-center gap-2">
              <dt className="sr-only">Joined</dt>
              <CalendarDays aria-hidden className="size-4 shrink-0 text-mist" />
              <dd className="text-ice">
                Customer since <time dateTime={c.createdAt}>{formatDate(c.createdAt)}</time>
              </dd>
            </div>
          </dl>
        </div>
      </div>
      <div className="mt-5 grid grid-cols-3 gap-2" role="group" aria-label="Contact">
        <a href={`tel:${c.phone}`} className={quickAction}>
          <Phone aria-hidden className="size-4 shrink-0 text-ember" />
          Call
        </a>
        <a href={whatsappUrl(c.phone)} target="_blank" rel="noopener noreferrer" className={quickAction}>
          <MessageCircle aria-hidden className="size-4 shrink-0 text-emerald-400" />
          WhatsApp
        </a>
        {c.email ? (
          <a href={`mailto:${c.email}`} className={quickAction}>
            <Mail aria-hidden className="size-4 shrink-0 text-ice" />
            Email
          </a>
        ) : (
          <span aria-disabled className={`${quickAction} cursor-not-allowed opacity-40`} title="No email on file">
            <Mail aria-hidden className="size-4 shrink-0" />
            Email
          </span>
        )}
      </div>
    </section>
  )
}

function Detail({ c }: { c: CustomerDetailDto }) {
  const router = useRouter()
  const tableHeight = `${Math.min(Math.max(c.orders.length, 3), 8) * 56 + 46}px`
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <div className="flex flex-col gap-4">
        <BackLink />
        <div className="min-w-0">
          <p className="text-[11px] font-medium tracking-[0.2em] text-ember uppercase">Customer</p>
          <h1 className="mt-1.5 truncate text-[28px] leading-tight font-semibold tracking-tight">{c.name}</h1>
          <p className="mt-1.5 text-sm text-mist">
            {c.lastOrderAt ? (
              <>
                Last order <time dateTime={c.lastOrderAt}>{timeAgo(c.lastOrderAt)}</time>
              </>
            ) : (
              'No orders yet'
            )}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3 sm:gap-4" aria-label="Stats" role="group">
        <SummaryCard label="Orders" value={<span data-testid="stat-orders">{c.orderCount}</span>} icon={<ShoppingBag className="size-4" />} />
        <SummaryCard
          label="Total spent"
          value={<span data-testid="stat-spent">{formatPKR(c.totalSpent)}</span>}
          hint="Excludes cancelled orders and refunds"
          icon={<Wallet className="size-4" />}
        />
        <SummaryCard
          label="Average order"
          value={<span data-testid="stat-average">{formatPKR(c.averageOrder)}</span>}
          icon={<Receipt className="size-4" />}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-[340px_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-6">
          <Profile c={c} />
          <Section title="Addresses used" id="customer-addresses" aside={<span className="text-[12px] text-mist">{c.addresses.length}</span>}>
            {c.addresses.length ? (
              <ul className="divide-y divide-white/[0.06]">
                {c.addresses.map((a, i) => (
                  <li key={`${a.address}-${a.city}-${i}`} data-testid="customer-address" className="flex gap-3 px-5 py-3.5">
                    <MapPin aria-hidden className="mt-0.5 size-4 shrink-0 text-mist" />
                    <span className="min-w-0 text-sm">
                      <span className="block break-words text-bone">{a.address}</span>
                      <span className="block text-ice">
                        {a.city}, {a.province}
                        {a.postalCode ? ` ${a.postalCode}` : ''}
                      </span>
                      <span className="block text-[12px] text-mist">Last used {formatDate(a.lastUsedAt)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-5 py-4 text-sm text-mist">No addresses yet.</p>
            )}
          </Section>
        </div>

        <section aria-labelledby="customer-orders" className="flex min-w-0 flex-col gap-3">
          <h2 id="customer-orders" className="text-[13px] font-semibold tracking-wide text-ice uppercase">
            Orders
          </h2>
          <VirtualTable
            caption="Customer orders"
            columns={orderColumns}
            data={c.orders}
            getRowId={(o) => o.id}
            onRowClick={(o) => router.push(`/orders/${encodeURIComponent(o.id)}`)}
            rowLabel={(o) => `Open order ${o.number}`}
            rowHeight={56}
            minWidth={620}
            height={tableHeight}
            emptyState={
              <>
                <ShoppingBag aria-hidden className="size-7 text-mist" />
                <p className="mt-3 text-sm font-medium">No orders yet</p>
              </>
            }
          />
        </section>
      </div>
    </div>
  )
}

export function CustomerDetail({ id }: { id: string }) {
  const { data: me } = useMe()
  const allowed = me ? can(me.role, 'customers.view') : false
  const q = useCustomer(id, allowed)

  if (!me) return null
  if (!allowed || (isApiError(q.error) && q.error.status === 403)) return <ForbiddenView />

  if (q.isPending) {
    return (
      <div className="mx-auto flex max-w-6xl flex-col gap-6" aria-busy>
        <BackLink />
        <span className="h-8 w-56 animate-shimmer rounded-lg bg-white/[0.07]" />
        <span className="h-24 animate-shimmer rounded-2xl bg-white/[0.04]" />
        <span className="h-64 animate-shimmer rounded-2xl bg-white/[0.04]" />
      </div>
    )
  }

  if (q.isError) {
    const missing = isApiError(q.error) && q.error.status === 404
    return (
      <div className="mx-auto flex max-w-6xl flex-col gap-6">
        <BackLink />
        <Alert>{missing ? 'This customer doesn’t exist.' : q.error.message}</Alert>
        {!missing ? (
          <Button variant="secondary" className="self-start" icon={<RefreshCw aria-hidden className="size-4" />} onClick={() => void q.refetch()}>
            Try again
          </Button>
        ) : null}
      </div>
    )
  }

  return <Detail c={q.data} />
}
