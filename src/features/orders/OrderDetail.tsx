'use client'

import { can, formatPKR, type OrderDetail as Order } from '@/shared'
import { clsx } from 'clsx'
import {
  ArrowLeft,
  Eye,
  EyeOff,
  ImageOff,
  Lock,
  Mail,
  MessageCircle,
  Phone,
  Printer,
  RefreshCw,
  Truck,
  UserRound,
} from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { ForbiddenView } from '@/components/ui/Forbidden'
import { useMe } from '@/features/auth/useMe'
import { isApiError } from '@/lib/api'
import { formatDateTime, timeAgo } from '@/lib/format'
import { canReceivePayment, nextActions, NoteForm, PaymentButton, StatusActionButton, type Notice } from './OrderActions'
import { CopyButton, displayPhone, OrderStatusBadge, Panel, PaymentBadge, STATUS_LABELS, whatsappLink } from './ui'
import { useOrder } from './useOrders'

function BackLink() {
  return (
    <Link href="/orders" className="inline-flex items-center gap-1.5 self-start text-[13px] text-mist transition-colors hover:text-bone">
      <ArrowLeft aria-hidden className="size-3.5" />
      Orders
    </Link>
  )
}

const RETURN_LABELS: Record<Order['returns'][number]['status'], string> = {
  REQUESTED: 'Requested',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  RECEIVED: 'Received',
  REFUNDED: 'Refunded',
}

function Thumb({ src, alt }: { src: string | null; alt: string }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element -- Cloudinary / API URLs, sized by CSS
    <img src={src} alt={alt} loading="lazy" className="size-12 shrink-0 rounded-lg border border-white/[0.08] bg-coal object-cover" />
  ) : (
    <span className="grid size-12 shrink-0 place-items-center rounded-lg border border-white/[0.08] bg-coal text-mist">
      <ImageOff aria-hidden className="size-4" />
    </span>
  )
}

function Items({ order, showCosts }: { order: Order; showCosts: boolean }) {
  const units = order.items.reduce((s, i) => s + i.quantity, 0)
  return (
    <Panel
      title="Items"
      id="order-items"
      flush
      actions={
        <span className="text-[12px] text-mist">
          {order.items.length} {order.items.length === 1 ? 'line' : 'lines'} · {units} {units === 1 ? 'unit' : 'units'}
        </span>
      }
    >
      <ul aria-label="Order items" className="divide-y divide-white/[0.06]">
        {order.items.map((item) => {
          const cost = showCosts && item.unitCost !== undefined ? item.unitCost : undefined
          return (
            <li key={item.id} data-testid="order-item" className="flex gap-3.5 px-5 py-4">
              <Thumb src={item.image} alt={`${item.productName} ${item.variantName}`} />
              <div className="flex min-w-0 flex-1 flex-col gap-1.5 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-bone">{item.productName}</p>
                  <p className="truncate text-[13px] text-ice">{item.variantName}</p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-[11.5px] text-mist">
                    {item.sku}
                    {item.returnedQuantity > 0 ? (
                      <span
                        data-testid="returned-qty"
                        className="rounded-full border border-peach/30 bg-peach/10 px-1.5 py-px font-sans text-[11px] font-medium text-peach"
                      >
                        {item.returnedQuantity} returned
                      </span>
                    ) : null}
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 text-sm sm:flex-col sm:items-end">
                  <span className="text-[13px] text-mist tabular-nums">
                    {formatPKR(item.unitPrice)} × {item.quantity}
                  </span>
                  <span className="font-medium text-bone tabular-nums" data-testid="line-total">
                    {formatPKR(item.lineTotal)}
                  </span>
                  {cost !== undefined ? (
                    <span data-testid="item-cost" className="w-full text-[12px] text-mist tabular-nums sm:w-auto">
                      Cost {formatPKR(cost)} · profit{' '}
                      <span className={(item.unitPrice - cost) * item.quantity >= 0 ? 'text-emerald-300' : 'text-plasma'}>
                        {formatPKR((item.unitPrice - cost) * item.quantity)}
                      </span>
                    </span>
                  ) : null}
                </div>
              </div>
            </li>
          )
        })}
      </ul>
      <dl aria-label="Totals" className="flex flex-col gap-2 border-t border-white/[0.08] bg-coal/60 px-5 py-4 text-sm">
        <div className="flex justify-between gap-3">
          <dt className="text-mist">Subtotal</dt>
          <dd className="text-ice tabular-nums">{formatPKR(order.subtotal)}</dd>
        </div>
        {order.discount > 0 || order.discountCode ? (
          <div className="flex justify-between gap-3">
            <dt className="text-mist">
              Discount
              {order.discountCode ? (
                <span className="ml-2 rounded border border-white/10 bg-white/[0.04] px-1.5 py-px font-mono text-[11.5px] text-ice">{order.discountCode}</span>
              ) : null}
            </dt>
            <dd className="text-emerald-300 tabular-nums">−{formatPKR(order.discount)}</dd>
          </div>
        ) : null}
        <div className="flex justify-between gap-3">
          <dt className="text-mist">Shipping</dt>
          <dd className="text-ice tabular-nums">{order.shippingFee ? formatPKR(order.shippingFee) : 'Free'}</dd>
        </div>
        <div className="mt-1 flex items-baseline justify-between gap-3 border-t border-white/[0.06] pt-3">
          <dt className="text-[12px] font-medium tracking-wide text-mist uppercase">Total</dt>
          <dd>
            <output aria-label="Order total" className="text-xl font-semibold tabular-nums">
              {formatPKR(order.total)}
            </output>
          </dd>
        </div>
        {showCosts && order.profit !== undefined ? (
          <div className="flex justify-between gap-3" data-testid="order-profit">
            <dt className="text-mist">Profit</dt>
            <dd className={clsx('font-medium tabular-nums', order.profit >= 0 ? 'text-emerald-300' : 'text-plasma')}>{formatPKR(order.profit)}</dd>
          </div>
        ) : null}
      </dl>
    </Panel>
  )
}

function Timeline({ order, canEdit }: { order: Order; canEdit: boolean }) {
  const events = [...order.events].sort((a, b) => b.at.localeCompare(a.at))
  const firstId = order.events.reduce<Order['events'][number] | undefined>((min, e) => (!min || e.at < min.at ? e : min), undefined)?.id
  return (
    <Panel title="Timeline" id="order-timeline">
      <div className="flex flex-col gap-5">
        {canEdit ? <NoteForm order={order} /> : null}
        <ol aria-label="Order events" className="relative flex flex-col gap-4 border-l border-white/[0.08] pl-5">
          {events.map((e) => (
            <li key={e.id} data-testid="event" className="relative">
              <span aria-hidden className="absolute top-1.5 -left-[25px] size-2.5 rounded-full border-2 border-graphite bg-ember" />
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium text-bone">{STATUS_LABELS[e.status]}</span>
                {e.visibleToCustomer ? (
                  <span data-visibility="customer" className="inline-flex items-center gap-1 rounded-full border border-sky-400/25 bg-sky-400/10 px-2 py-px text-[11px] font-medium text-sky-300">
                    <Eye aria-hidden className="size-3" />
                    Customer can see
                  </span>
                ) : (
                  <span data-visibility="internal" className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-2 py-px text-[11px] font-medium text-mist">
                    <EyeOff aria-hidden className="size-3" />
                    Internal
                  </span>
                )}
              </div>
              {e.note ? <p className="mt-1 text-sm whitespace-pre-line text-ice">{e.note}</p> : null}
              <p className="mt-1 text-[12px] text-mist">
                {e.by ? e.by.name : e.id === firstId ? 'Customer' : 'System'} ·{' '}
                <time dateTime={e.at} title={formatDateTime(e.at)}>
                  {formatDateTime(e.at)}
                </time>
              </p>
            </li>
          ))}
        </ol>
      </div>
    </Panel>
  )
}

function CustomerCard({ order }: { order: Order }) {
  const c = order.customer
  return (
    <Panel
      title="Customer"
      id="order-customer"
      actions={
        <span
          className={clsx(
            'rounded-full border px-2 py-px text-[11px] font-medium',
            c.hasAccount ? 'border-emerald-400/25 bg-emerald-400/10 text-emerald-300' : 'border-white/10 bg-white/[0.04] text-mist',
          )}
        >
          {c.hasAccount ? 'Has account' : 'Guest'}
        </span>
      }
    >
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full border border-white/10 bg-coal text-mist">
          <UserRound aria-hidden className="size-4" />
        </span>
        <div className="min-w-0">
          <Link href={`/customers/${encodeURIComponent(c.id)}`} className="block truncate text-sm font-medium text-bone underline-offset-4 hover:text-ember hover:underline">
            {c.name}
          </Link>
          <p className="text-[13px] text-mist tabular-nums">{displayPhone(c.phone)}</p>
          {c.email ? <p className="truncate text-[13px] text-mist">{c.email}</p> : null}
          <p className="mt-1 text-[12px] text-ice" data-testid="customer-orders">
            {c.orderCount} {c.orderCount === 1 ? 'order' : 'orders'} in total
          </p>
        </div>
      </div>
    </Panel>
  )
}

function ShippingCard({ order }: { order: Order }) {
  const s = order.shipping
  const lines = [s.name, s.address, `${s.city}, ${s.province}${s.postalCode ? ` ${s.postalCode}` : ''}`, s.phone]
  const link = 'inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 text-[12.5px] font-medium text-ice transition-colors hover:bg-white/[0.08] hover:text-bone'
  return (
    <Panel title="Ship to" id="order-shipping" actions={<CopyButton text={lines.join('\n')} label="Copy address" />}>
      <address className="text-sm leading-relaxed text-ice not-italic">
        <span className="block font-medium text-bone">{s.name}</span>
        <span className="block break-words">{s.address}</span>
        <span className="block">
          {s.city}, {s.province}
          {s.postalCode ? ` ${s.postalCode}` : ''}
        </span>
        <span className="block tabular-nums">{displayPhone(s.phone)}</span>
        {s.email ? <span className="block truncate">{s.email}</span> : null}
      </address>
      <div className="mt-3 flex flex-wrap gap-2">
        <a href={`tel:${s.phone}`} className={link}>
          <Phone aria-hidden className="size-3.5" />
          Call
        </a>
        <a href={whatsappLink(s.phone)} target="_blank" rel="noreferrer" className={link}>
          <MessageCircle aria-hidden className="size-3.5" />
          WhatsApp
        </a>
        {s.email ? (
          <a href={`mailto:${s.email}`} className={link}>
            <Mail aria-hidden className="size-3.5" />
            Email
          </a>
        ) : null}
      </div>
      {order.customerNote ? (
        <div className="mt-4 rounded-lg border border-volt/25 bg-volt/[0.06] px-3 py-2.5">
          <p className="text-[11px] font-medium tracking-wide text-volt uppercase">Customer note</p>
          <p className="mt-0.5 text-sm whitespace-pre-line text-ice">{order.customerNote}</p>
        </div>
      ) : null}
    </Panel>
  )
}

function DeliveryCard({ order }: { order: Order }) {
  return (
    <Panel title="Delivery" id="order-delivery">
      {order.courier || order.trackingNumber ? (
        <dl className="flex flex-col gap-2 text-sm">
          <div className="flex justify-between gap-3">
            <dt className="text-mist">Courier</dt>
            <dd className="text-bone" data-testid="courier">
              {order.courier ?? '—'}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-mist">Tracking number</dt>
            <dd className="flex min-w-0 items-center gap-1">
              <span className="truncate font-mono text-[13px] text-bone" data-testid="tracking-number">
                {order.trackingNumber ?? '—'}
              </span>
              {order.trackingNumber ? <CopyButton text={order.trackingNumber} label="Copy tracking number" className="size-7" /> : null}
            </dd>
          </div>
        </dl>
      ) : (
        <p className="flex items-center gap-2 text-sm text-mist">
          <Truck aria-hidden className="size-4" />
          Not shipped yet.
        </p>
      )}
    </Panel>
  )
}

function ReturnsCard({ order }: { order: Order }) {
  if (!order.returns.length) return null
  return (
    <Panel title="Returns" id="order-returns" flush>
      <ul className="divide-y divide-white/[0.06]">
        {order.returns.map((r) => (
          <li key={r.id}>
            <Link
              href={`/returns/${encodeURIComponent(r.id)}`}
              className="flex items-center justify-between gap-3 px-5 py-3 text-sm transition-colors hover:bg-white/[0.03]"
            >
              <span className="min-w-0">
                <span className="block font-medium text-bone">{RETURN_LABELS[r.status]}</span>
                <span className="block text-[12px] text-mist">{formatDateTime(r.createdAt)}</span>
              </span>
              <span className="shrink-0 text-[13px] text-ice tabular-nums">{r.refundAmount ? `Refunded ${formatPKR(r.refundAmount)}` : 'No refund yet'}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  )
}

export function OrderDetailView({ id }: { id: string }) {
  const { data: me } = useMe()
  const allowed = me ? can(me.role, 'orders.view') : false
  const canEdit = me ? can(me.role, 'orders.edit') : false
  const showCosts = me ? can(me.role, 'costs.view') : false
  const q = useOrder(id, allowed)
  const [notice, setNotice] = useState<Notice | null>(null)

  if (!me) return null
  if (!allowed || (isApiError(q.error) && q.error.status === 403)) return <ForbiddenView />

  if (q.isPending) {
    return (
      <div className="mx-auto flex max-w-6xl flex-col gap-6" aria-busy>
        <BackLink />
        <span className="h-8 w-48 animate-shimmer rounded-lg bg-white/[0.07]" />
        <span className="h-64 animate-shimmer rounded-2xl bg-white/[0.04]" />
      </div>
    )
  }

  if (q.isError && !q.data) {
    const missing = isApiError(q.error) && q.error.status === 404
    return (
      <div className="mx-auto flex max-w-6xl flex-col gap-6">
        <BackLink />
        <Alert>{missing ? 'This order doesn’t exist (check the link).' : q.error.message}</Alert>
        {!missing ? (
          <Button variant="secondary" className="self-start" icon={<RefreshCw aria-hidden className="size-4" />} onClick={() => void q.refetch()}>
            Try again
          </Button>
        ) : null}
      </div>
    )
  }

  const order = q.data
  const actions = canEdit ? nextActions(order) : []
  const progress = actions.filter((s) => s !== 'CANCELLED')
  const payable = canEdit && canReceivePayment(order)

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <div className="flex flex-col gap-4">
        <BackLink />
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <p className="text-[11px] font-medium tracking-[0.2em] text-ember uppercase">Order</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
              <h1 className="font-mono text-[26px] leading-tight font-semibold tracking-tight">{order.number}</h1>
              <CopyButton text={order.number} label="Copy order number" />
              <OrderStatusBadge status={order.status} />
              <PaymentBadge status={order.paymentStatus} />
              {!canEdit ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-white/10 px-2 py-px text-[11px] text-mist">
                  <Lock aria-hidden className="size-3" />
                  View only
                </span>
              ) : null}
            </div>
            <p className="mt-1.5 text-sm text-mist">
              Placed <time dateTime={order.createdAt}>{formatDateTime(order.createdAt)}</time> ({timeAgo(order.createdAt)})
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Order actions">
            <Link
              href={`/orders/${encodeURIComponent(order.id)}/invoice`}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] px-4 text-sm font-medium text-bone transition-colors hover:border-white/20 hover:bg-white/[0.08]"
            >
              <Printer aria-hidden className="size-4" />
              Invoice
            </Link>
            {payable ? <PaymentButton order={order} onNotice={setNotice} /> : null}
            {actions.includes('CANCELLED') ? <StatusActionButton order={order} to="CANCELLED" onNotice={setNotice} /> : null}
            {progress.map((s, i) => (
              <StatusActionButton key={s} order={order} to={s} primary={i === 0} onNotice={setNotice} />
            ))}
          </div>
        </div>
      </div>

      {notice ? (
        <Alert tone={notice.tone}>
          {notice.text}
        </Alert>
      ) : null}
      {q.isError ? <Alert tone="info">Couldn&apos;t refresh this order: {q.error.message}</Alert> : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-6">
          <Items order={order} showCosts={showCosts} />
          <Timeline order={order} canEdit={canEdit} />
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          <CustomerCard order={order} />
          <ShippingCard order={order} />
          <DeliveryCard order={order} />
          <ReturnsCard order={order} />
        </div>
      </div>
    </div>
  )
}
