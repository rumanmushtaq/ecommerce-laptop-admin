'use client'

import { can, formatPKR, type ReturnDto, type ReturnStatus } from '@/shared'
import { clsx } from 'clsx'
import { ArrowLeft, ArrowUpRight, Ban, Check, CircleDot, Eye, PackageOpen, Phone, RefreshCw, User, Wallet } from 'lucide-react'
import Link from 'next/link'
import { useState, type ReactNode } from 'react'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { ForbiddenView } from '@/components/ui/Forbidden'
import { useMe } from '@/features/auth/useMe'
import { formatPhone } from '@/features/customers/contact'
import { isApiError } from '@/lib/api'
import { formatDate, formatDateTime } from '@/lib/format'
import { OrderStatusPill, ReturnStatusBadge } from './badges'
import { actionsFor, ReturnActionButton, type Notice } from './ReturnActions'
import { useReturn, useReturnOrderEvents, type ReturnEvent } from './useReturns'

function BackLink() {
  return (
    <Link href="/returns" className="inline-flex items-center gap-1.5 text-[13px] text-mist transition-colors hover:text-bone">
      <ArrowLeft aria-hidden className="size-3.5" />
      Returns
    </Link>
  )
}

function Card({ title, id, children, className, aside }: { title: string; id: string; children: ReactNode; className?: string; aside?: ReactNode }) {
  return (
    <section aria-labelledby={id} className={clsx('min-w-0 overflow-hidden rounded-2xl border border-white/[0.08] bg-graphite', className)}>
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

// ---------- Timeline ----------

interface Step {
  key: string
  label: string
  icon: ReactNode
  state: 'done' | 'current' | 'todo' | 'stopped'
  at: string | null
  note?: string | null
  by?: string | null
}

const STEP_MATCH: Record<string, RegExp> = {
  approved: /approv/i,
  received: /receiv/i,
  refunded: /refund/i,
  rejected: /reject/i,
}

const ORDER: ReturnStatus[] = ['REQUESTED', 'APPROVED', 'RECEIVED', 'REFUNDED']

function buildSteps(ret: ReturnDto, events: ReturnEvent[]): Step[] {
  const after = events.filter((e) => new Date(e.at).getTime() >= new Date(ret.createdAt).getTime() - 60_000)
  const find = (key: string) => after.find((e) => STEP_MATCH[key]!.test(e.note ?? ''))
  const reached = ORDER.indexOf(ret.status)
  const rejected = ret.status === 'REJECTED'
  const rejectEvent = rejected ? find('rejected') : undefined
  // Rejected after approval: the approval step is done too
  const rejectedAfterApproval = rejected && Boolean(find('approved'))

  const steps: Step[] = [
    { key: 'requested', label: 'Requested by the customer', icon: <CircleDot aria-hidden className="size-4" />, state: 'done', at: ret.createdAt, note: ret.reason },
  ]
  const later: [string, string, ReactNode][] = [
    ['approved', 'Approved', <Check key="a" aria-hidden className="size-4" />],
    ['received', 'Items received', <PackageOpen key="r" aria-hidden className="size-4" />],
    ['refunded', 'Refunded', <Wallet key="f" aria-hidden className="size-4" />],
  ]
  later.forEach(([key, label, icon], i) => {
    const index = i + 1
    const event = find(key)
    if (rejected) {
      if (key === 'approved' && rejectedAfterApproval) {
        steps.push({ key, label, icon, state: 'done', at: event?.at ?? null, note: event?.note, by: event?.by?.name })
      }
      return
    }
    const state: Step['state'] = index <= reached ? 'done' : index === reached + 1 ? 'current' : 'todo'
    const at = state === 'done' ? (event?.at ?? (key === 'refunded' ? ret.resolvedAt : null)) : null
    steps.push({ key, label, icon, state, at, note: state === 'done' ? event?.note : null, by: state === 'done' ? event?.by?.name : null })
  })
  if (rejected) {
    steps.push({
      key: 'rejected',
      label: 'Rejected',
      icon: <Ban aria-hidden className="size-4" />,
      state: 'stopped',
      at: rejectEvent?.at ?? ret.resolvedAt,
      note: rejectEvent?.note,
      by: rejectEvent?.by?.name,
    })
  }
  return steps
}

function Timeline({ ret }: { ret: ReturnDto }) {
  const events = useReturnOrderEvents(ret.order.id)
  const steps = buildSteps(ret, events.data ?? [])
  return (
    <Card title="Timeline" id="return-timeline">
      <ol aria-label="Return timeline" className="flex flex-col px-5 py-4">
        {steps.map((s, i) => (
          <li key={s.key} data-testid="timeline-step" data-state={s.state} className="relative flex gap-3 pb-4 last:pb-0">
            {i < steps.length - 1 ? (
              <span aria-hidden className={clsx('absolute top-8 bottom-0 left-[15px] w-px', s.state === 'done' ? 'bg-ember/40' : 'bg-white/[0.08]')} />
            ) : null}
            <span
              className={clsx(
                'relative grid size-8 shrink-0 place-items-center rounded-full border',
                s.state === 'done' && 'border-ember/40 bg-ember/10 text-ember',
                s.state === 'current' && 'border-volt/40 bg-volt/10 text-volt',
                s.state === 'todo' && 'border-white/10 bg-coal text-mist/60',
                s.state === 'stopped' && 'border-plasma/40 bg-plasma/10 text-plasma',
              )}
            >
              {s.icon}
            </span>
            <span className="min-w-0 pt-1">
              <span className={clsx('block text-sm font-medium', s.state === 'todo' ? 'text-mist' : 'text-bone')}>
                {s.label}
                {s.state === 'current' ? <span className="ml-2 text-[12px] font-normal text-volt">next step</span> : null}
              </span>
              {s.at ? (
                <time dateTime={s.at} className="block text-[12.5px] text-mist">
                  {formatDateTime(s.at)}
                  {s.by ? ` · ${s.by}` : ''}
                </time>
              ) : s.state === 'done' ? (
                <span className="block text-[12.5px] text-mist">Done</span>
              ) : null}
              {s.note && s.key !== 'requested' ? <span className="mt-1 block text-[13px] break-words text-ice">{s.note}</span> : null}
            </span>
          </li>
        ))}
      </ol>
    </Card>
  )
}

// ---------- Page ----------

function Items({ ret }: { ret: ReturnDto }) {
  const units = ret.items.reduce((s, i) => s + i.quantity, 0)
  const showRestock = ret.status === 'RECEIVED' || ret.status === 'REFUNDED'
  return (
    <Card title="Items" id="return-items" aside={<span className="text-[12px] text-mist tabular-nums">{units} {units === 1 ? 'unit' : 'units'}</span>}>
      <ul aria-label="Returned items" className="divide-y divide-white/[0.06]">
        {ret.items.map((item) => (
          <li
            key={item.id}
            data-testid="return-item"
            className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 px-5 py-3.5 sm:grid-cols-[minmax(0,1fr)_70px_130px_130px] sm:items-center"
          >
            <span className="min-w-0">
              <span className="block truncate text-sm text-bone">{item.productName}</span>
              <span className="block truncate text-[12.5px] text-ice">{item.variantName}</span>
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[11.5px] text-mist">{item.sku}</span>
                {showRestock ? (
                  <span
                    className={clsx(
                      'rounded-full border px-1.5 py-px text-[10.5px] font-medium',
                      item.restock ? 'border-emerald-400/25 text-emerald-300' : 'border-volt/30 text-volt',
                    )}
                  >
                    {item.restock ? 'Back in stock' : 'Kept out (damaged)'}
                  </span>
                ) : null}
              </span>
            </span>
            <span className="text-right text-sm text-ice tabular-nums sm:text-left">
              <span className="text-mist">× </span>
              {item.quantity}
            </span>
            <span className="text-[13px] text-mist tabular-nums sm:text-right">{formatPKR(item.unitPrice)} each</span>
            <span className="text-right text-sm font-medium text-bone tabular-nums">{formatPKR(item.unitPrice * item.quantity)}</span>
          </li>
        ))}
      </ul>
      <div className="flex items-baseline justify-between gap-3 border-t border-white/[0.08] bg-coal/60 px-5 py-3.5">
        <span className="text-[12px] font-medium tracking-wide text-mist uppercase">
          {ret.status === 'REFUNDED' ? 'Refunded' : 'Suggested refund'}
        </span>
        <output aria-label={ret.status === 'REFUNDED' ? 'Refunded amount' : 'Suggested refund'} className="text-lg font-semibold tabular-nums">
          {formatPKR(ret.status === 'REFUNDED' ? ret.refundAmount : ret.suggestedRefund)}
        </output>
      </div>
    </Card>
  )
}

function Detail({ ret, canAct, notice, setNotice, refetch, refetching }: {
  ret: ReturnDto
  canAct: boolean
  notice: Notice | null
  setNotice(n: Notice | null): void
  refetch(): void
  refetching: boolean
}) {
  const steps = canAct ? actionsFor(ret.status) : []
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <div className="flex flex-col gap-4">
        <BackLink />
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <p className="text-[11px] font-medium tracking-[0.2em] text-ember uppercase">Return</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-3">
              <h1 className="text-[26px] leading-tight font-semibold tracking-tight">
                Return for <span className="font-mono">{ret.order.number}</span>
              </h1>
              <ReturnStatusBadge status={ret.status} />
            </div>
            <p className="mt-1.5 text-sm text-mist">
              Requested {formatDate(ret.createdAt)} by {ret.customer.name}
              {ret.resolvedAt ? ` · closed ${formatDate(ret.resolvedAt)}` : ''}
            </p>
          </div>
          {steps.length ? (
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Return actions">
              {steps.map((a) => (
                <ReturnActionButton key={a} ret={ret} action={a} onNotice={setNotice} />
              ))}
            </div>
          ) : null}
        </div>
      </div>

      {notice ? (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
          <Alert tone={notice.tone} className="flex-1">
            {notice.text}
          </Alert>
          {notice.stale ? (
            <Button variant="secondary" loading={refetching} icon={<RefreshCw aria-hidden className="size-4" />} onClick={refetch}>
              Refresh
            </Button>
          ) : null}
        </div>
      ) : null}
      {!canAct ? (
        <p className="flex items-center gap-2 text-[13px] text-mist" data-testid="read-only">
          <Eye aria-hidden className="size-4" />
          View only: your role can see returns but not change them.
        </p>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-6">
          <Card title="Reason" id="return-reason">
            <p className="px-5 py-4 text-sm leading-relaxed break-words whitespace-pre-line text-bone">{ret.reason}</p>
          </Card>
          <Items ret={ret} />
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          <Card title="Order" id="return-order">
            <div className="flex flex-col gap-3 px-5 py-4">
              <div className="flex items-center justify-between gap-3">
                <Link
                  href={`/orders/${encodeURIComponent(ret.order.id)}`}
                  className="inline-flex items-center gap-1 font-mono text-[15px] font-semibold text-bone hover:text-ember"
                >
                  {ret.order.number}
                  <ArrowUpRight aria-hidden className="size-4" />
                </Link>
                <OrderStatusPill status={ret.order.status} />
              </div>
              <p className="flex items-baseline justify-between text-sm">
                <span className="text-mist">Order total</span>
                <span className="font-medium text-bone tabular-nums">{formatPKR(ret.order.total)}</span>
              </p>
            </div>
          </Card>
          <Card title="Customer" id="return-customer">
            <div className="flex flex-col gap-2 px-5 py-4 text-sm">
              <Link
                href={`/customers/${encodeURIComponent(ret.customer.id)}`}
                className="inline-flex items-center gap-2 font-medium text-bone hover:text-ember"
              >
                <User aria-hidden className="size-4 text-mist" />
                {ret.customer.name}
              </Link>
              <a href={`tel:${ret.customer.phone}`} className="inline-flex items-center gap-2 font-mono text-[13px] text-ice hover:text-bone">
                <Phone aria-hidden className="size-4 text-mist" />
                {formatPhone(ret.customer.phone)}
              </a>
            </div>
          </Card>
          <Timeline ret={ret} />
        </div>
      </div>
    </div>
  )
}

export function ReturnDetail({ id }: { id: string }) {
  const { data: me } = useMe()
  const allowed = me ? can(me.role, 'orders.view') : false
  const q = useReturn(id, allowed)
  const [notice, setNotice] = useState<Notice | null>(null)

  if (!me) return null
  if (!allowed || (isApiError(q.error) && q.error.status === 403)) return <ForbiddenView />

  if (q.isPending) {
    return (
      <div className="mx-auto flex max-w-6xl flex-col gap-6" aria-busy>
        <BackLink />
        <span className="h-8 w-64 animate-shimmer rounded-lg bg-white/[0.07]" />
        <span className="h-56 animate-shimmer rounded-2xl bg-white/[0.04]" />
      </div>
    )
  }

  if (q.isError) {
    const missing = isApiError(q.error) && q.error.status === 404
    return (
      <div className="mx-auto flex max-w-6xl flex-col gap-6">
        <BackLink />
        <Alert>{missing ? 'This return doesn’t exist (it may have been removed).' : q.error.message}</Alert>
        {!missing ? (
          <Button variant="secondary" className="self-start" icon={<RefreshCw aria-hidden className="size-4" />} onClick={() => void q.refetch()}>
            Try again
          </Button>
        ) : null}
      </div>
    )
  }

  return (
    <Detail
      ret={q.data}
      canAct={can(me.role, 'orders.edit')}
      notice={notice}
      setNotice={setNotice}
      refetch={() => void q.refetch().then(() => setNotice(null))}
      refetching={q.isFetching}
    />
  )
}
