'use client'

import { can, formatPKR, type PurchaseOrderDto } from '@/shared'
import { ArrowLeft, CalendarCheck, CalendarClock, CalendarPlus, Lock, RefreshCw } from 'lucide-react'
import Link from 'next/link'
import { useState, type ReactNode } from 'react'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { ForbiddenView } from '@/components/ui/Forbidden'
import { useMe } from '@/features/auth/useMe'
import { isApiError } from '@/lib/api'
import { formatDateTime } from '@/lib/format'
import { PoActionButton, type Notice } from './PoActions'
import { PoStatusBadge } from './PoStatusBadge'
import { PurchaseOrderEditor } from './PurchaseOrderEditor'
import { usePurchaseOrder } from './usePurchaseOrders'

function BackLink() {
  return (
    <Link href="/purchase-orders" className="inline-flex items-center gap-1.5 text-[13px] text-mist transition-colors hover:text-bone">
      <ArrowLeft aria-hidden className="size-3.5" />
      Purchase orders
    </Link>
  )
}

function Header({
  title,
  mono,
  badge,
  sub,
  actions,
}: {
  title: string
  mono?: boolean
  badge?: ReactNode
  sub?: ReactNode
  actions?: ReactNode
}) {
  return (
    <div className="flex flex-col gap-4">
      <BackLink />
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <p className="text-[11px] font-medium tracking-[0.2em] text-ember uppercase">Purchasing</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-3">
            <h1 className={mono ? 'font-mono text-[26px] leading-tight font-semibold tracking-tight' : 'text-[28px] leading-tight font-semibold tracking-tight'}>
              {title}
            </h1>
            {badge}
          </div>
          {sub ? <div className="mt-1.5 text-sm text-mist">{sub}</div> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
    </div>
  )
}

function Timeline({ po }: { po: PurchaseOrderDto }) {
  const steps = [
    { label: 'Created', at: po.createdAt, icon: CalendarPlus },
    { label: 'Ordered', at: po.orderedAt, icon: CalendarClock },
    {
      label: po.status === 'CANCELLED' ? 'Cancelled' : 'Received',
      at: po.status === 'CANCELLED' ? null : po.receivedAt,
      icon: CalendarCheck,
    },
  ]
  return (
    <ol className="grid gap-3 sm:grid-cols-3">
      {steps.map(({ label, at, icon: Icon }) => (
        <li key={label} className="flex items-center gap-3 rounded-xl border border-white/[0.08] bg-graphite px-4 py-3">
          <span className={at ? 'text-ember' : 'text-mist/60'}>
            <Icon aria-hidden className="size-4" />
          </span>
          <span className="min-w-0">
            <span className="block text-[12px] font-medium tracking-wide text-mist uppercase">{label}</span>
            <span className="block truncate text-sm text-ice">{at ? formatDateTime(at) : '—'}</span>
          </span>
        </li>
      ))}
    </ol>
  )
}

/** Read-only order (ORDERED, RECEIVED, CANCELLED). */
function ReadOnlyItems({ po }: { po: PurchaseOrderDto }) {
  const total = po.total ?? po.items.reduce((s, i) => s + i.quantity * (i.unitCost ?? 0), 0)
  return (
    <section aria-labelledby="po-lines" className="overflow-hidden rounded-2xl border border-white/[0.08] bg-graphite">
      <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-4">
        <h2 id="po-lines" className="text-base font-semibold">
          Items
        </h2>
        <span className="inline-flex items-center gap-1.5 text-[12px] text-mist">
          <Lock aria-hidden className="size-3.5" />
          {po.status === 'ORDERED' ? 'Locked after ordering' : 'Read only'}
        </span>
      </div>
      <ul aria-label="Order items" className="divide-y divide-white/[0.06]">
        {po.items.map((item) => (
          <li
            key={item.id}
            data-testid="po-line"
            className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 px-5 py-3.5 sm:grid-cols-[minmax(0,1fr)_90px_140px_140px] sm:items-center"
          >
            <span className="min-w-0">
              <span className="block font-mono text-[12px] text-mist">{item.sku}</span>
              <span className="block truncate text-sm text-bone">
                {item.productName} <span className="text-mist">›</span> {item.variantName}
              </span>
            </span>
            <span className="text-right text-sm text-ice tabular-nums sm:text-left">
              <span className="text-mist sm:hidden">Qty </span>
              {item.quantity}
            </span>
            <span className="text-[13px] text-mist tabular-nums sm:text-right">
              {item.unitCost != null ? `${formatPKR(item.unitCost)} each` : '—'}
            </span>
            <span className="text-right text-sm font-medium text-bone tabular-nums">
              {item.unitCost != null ? formatPKR(item.unitCost * item.quantity) : '—'}
            </span>
          </li>
        ))}
      </ul>
      <div className="flex items-baseline justify-between gap-3 border-t border-white/[0.08] bg-coal/60 px-5 py-4">
        <span className="text-[12px] font-medium tracking-wide text-mist uppercase">
          {po.itemCount} {po.itemCount === 1 ? 'item' : 'items'} · {po.unitCount} units
        </span>
        <span className="flex items-baseline gap-2">
          <span className="text-[12px] font-medium tracking-wide text-mist uppercase">Total</span>
          <output aria-label="Order total" className="text-xl font-semibold tabular-nums">
            {formatPKR(total)}
          </output>
        </span>
      </div>
      {po.notes ? (
        <div className="border-t border-white/[0.08] px-5 py-4">
          <h3 className="text-[12px] font-medium tracking-wide text-mist uppercase">Notes</h3>
          <p className="mt-1 text-sm whitespace-pre-line text-ice">{po.notes}</p>
        </div>
      ) : null}
    </section>
  )
}

export function PurchaseOrderDetail({ id }: { id: string }) {
  const { data: me } = useMe()
  const allowed = me ? can(me.role, 'purchasing.manage') : false
  const q = usePurchaseOrder(id, allowed)
  const [notice, setNotice] = useState<Notice | null>(null)

  if (!me) return null
  if (!allowed || (isApiError(q.error) && q.error.status === 403)) return <ForbiddenView />

  if (q.isPending) {
    return (
      <div className="mx-auto flex max-w-5xl flex-col gap-6" aria-busy>
        <BackLink />
        <span className="h-8 w-48 animate-shimmer rounded-lg bg-white/[0.07]" />
        <span className="h-48 animate-shimmer rounded-2xl bg-white/[0.04]" />
      </div>
    )
  }

  if (q.isError) {
    const missing = isApiError(q.error) && q.error.status === 404
    return (
      <div className="mx-auto flex max-w-5xl flex-col gap-6">
        <BackLink />
        <Alert>{missing ? 'This purchase order doesn’t exist (it may have been removed).' : q.error.message}</Alert>
        {!missing ? (
          <Button variant="secondary" className="self-start" icon={<RefreshCw aria-hidden className="size-4" />} onClick={() => void q.refetch()}>
            Try again
          </Button>
        ) : null}
      </div>
    )
  }

  const po = q.data
  const sub = (
    <>
      {po.supplier.name}
      <span aria-hidden> · </span>
      {po.itemCount} {po.itemCount === 1 ? 'item' : 'items'}, {po.unitCount} units
    </>
  )

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <Header
        title={po.number}
        mono
        badge={<PoStatusBadge status={po.status} />}
        sub={sub}
        actions={
          po.status === 'ORDERED' ? (
            <>
              <PoActionButton po={po} action="cancel" onNotice={setNotice} />
              <PoActionButton po={po} action="receive" onNotice={setNotice} />
            </>
          ) : null
        }
      />
      {notice ? <Alert tone={notice.tone}>{notice.text}</Alert> : null}
      <Timeline po={po} />
      {po.status === 'DRAFT' ? (
        <PurchaseOrderEditor
          key={`${po.id}-${po.status}`}
          po={po}
          onNotice={(text) => {
            setNotice({ tone: 'error', text })
            void q.refetch()
          }}
          actions={(dirty) => (
            <>
              <PoActionButton po={po} action="cancel" onNotice={setNotice} />
              <PoActionButton
                po={po}
                action="order"
                onNotice={setNotice}
                disabled={dirty}
                title={dirty ? 'Save your changes first' : undefined}
              />
            </>
          )}
        />
      ) : (
        <ReadOnlyItems po={po} />
      )}
    </div>
  )
}

export function NewPurchaseOrder() {
  const { data: me } = useMe()
  if (!me) return null
  if (!can(me.role, 'purchasing.manage')) return <ForbiddenView />
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <Header title="New purchase order" sub="Saved as a draft. Mark it as ordered when you send it to the supplier." />
      <PurchaseOrderEditor />
    </div>
  )
}
