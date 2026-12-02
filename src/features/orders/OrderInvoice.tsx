'use client'

import { can, formatPKR, type OrderDetail } from '@/shared'
import { ArrowLeft, Printer, RefreshCw } from 'lucide-react'
import Link from 'next/link'
import { createPortal } from 'react-dom'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { ForbiddenView } from '@/components/ui/Forbidden'
import { useMe } from '@/features/auth/useMe'
import { isApiError } from '@/lib/api'
import { formatDate } from '@/lib/format'
import { displayPhone } from './ui'
import { useOrder } from './useOrders'

/**
 * Print rules: only the invoice is printed (the panel's sidebar, top bar and page are hidden), on white A4
 * with the toolbar removed. The invoice itself is portalled to <body> so it can be the only thing shown.
 */
const PRINT_CSS = `
@media print {
  @page { size: A4; margin: 14mm 12mm; }
  html, body { background: #fff !important; color: #111 !important; }
  body > *:not(.nx-invoice) { display: none !important; }
  .nx-invoice { position: static !important; inset: auto !important; overflow: visible !important; background: #fff !important; padding: 0 !important; }
  .nx-invoice-paper { box-shadow: none !important; border: 0 !important; margin: 0 !important; max-width: none !important; padding: 0 !important; border-radius: 0 !important; }
  .nx-invoice * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .nx-invoice tr { break-inside: avoid; }
}
`

function Mark() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className="size-10 shrink-0">
      <rect width="32" height="32" rx="8" fill="#111112" />
      <path d="M10 22.5V9.5l12 13v-13" fill="none" stroke="#ff7a1a" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function Party({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <h3 className="text-[10.5px] font-semibold tracking-[0.16em] text-neutral-500 uppercase">{title}</h3>
      <div className="mt-1.5 text-[13px] leading-relaxed text-neutral-800">{children}</div>
    </div>
  )
}

function Paper({ order }: { order: OrderDetail }) {
  const s = order.shipping
  const paid = order.paymentStatus === 'PAID'
  return (
    <article
      aria-label={`Invoice ${order.number}`}
      className="nx-invoice-paper mx-auto w-full max-w-[210mm] rounded-sm bg-white px-5 py-8 text-neutral-900 shadow-[0_20px_60px_-20px_rgba(0,0,0,0.45)] sm:px-12 sm:py-12"
    >
      <header className="flex flex-col gap-6 border-b border-neutral-200 pb-6 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-center gap-3">
          <Mark />
          <div>
            <p className="font-serif text-[28px] leading-none italic">Noctis</p>
            <p className="mt-1 text-[12px] text-neutral-500">Laptops, PCs and displays</p>
          </div>
        </div>
        <div className="sm:text-right">
          <h1 className="text-[22px] font-semibold tracking-tight">Invoice</h1>
          <dl className="mt-2 grid grid-cols-[auto_auto] gap-x-4 gap-y-0.5 text-[13px] sm:justify-end">
            <dt className="text-neutral-500">Invoice no.</dt>
            <dd className="font-mono font-medium" data-testid="invoice-number">
              {order.number}
            </dd>
            <dt className="text-neutral-500">Date</dt>
            <dd>{formatDate(order.createdAt)}</dd>
            <dt className="text-neutral-500">Payment</dt>
            <dd>Cash on delivery{paid ? ' · Paid' : ''}</dd>
          </dl>
        </div>
      </header>

      <section className="grid gap-6 border-b border-neutral-200 py-6 sm:grid-cols-2">
        <Party title="Bill to">
          <p className="font-medium text-neutral-900">{order.customer.name}</p>
          <p className="tabular-nums">{displayPhone(order.customer.phone)}</p>
          {order.customer.email ?? s.email ? <p className="break-words">{order.customer.email ?? s.email}</p> : null}
        </Party>
        <Party title="Ship to">
          <p className="font-medium text-neutral-900">{s.name}</p>
          <p className="break-words">{s.address}</p>
          <p>
            {s.city}, {s.province}
            {s.postalCode ? ` ${s.postalCode}` : ''}
          </p>
          <p className="tabular-nums">{displayPhone(s.phone)}</p>
        </Party>
      </section>

      <table className="mt-6 w-full table-fixed border-collapse text-[13px]">
        <caption className="sr-only">Items</caption>
        <thead>
          <tr className="border-b border-neutral-300 text-left text-[10.5px] font-semibold tracking-[0.14em] text-neutral-500 uppercase">
            <th scope="col" className="w-auto py-2 pr-3">
              Item
            </th>
            <th scope="col" className="w-12 py-2 text-right">
              Qty
            </th>
            <th scope="col" className="hidden w-28 py-2 text-right sm:table-cell print:table-cell">
              Unit price
            </th>
            <th scope="col" className="w-28 py-2 pl-3 text-right">
              Amount
            </th>
          </tr>
        </thead>
        <tbody>
          {order.items.map((item) => (
            <tr key={item.id} className="border-b border-neutral-200 align-top" data-testid="invoice-line">
              <td className="py-3 pr-3">
                <p className="font-medium break-words text-neutral-900">{item.productName}</p>
                <p className="break-words text-neutral-600">{item.variantName}</p>
                <p className="font-mono text-[11px] text-neutral-500">{item.sku}</p>
                <p className="text-[12px] text-neutral-500 sm:hidden print:hidden">{formatPKR(item.unitPrice)} each</p>
              </td>
              <td className="py-3 text-right tabular-nums">{item.quantity}</td>
              <td className="hidden py-3 text-right tabular-nums sm:table-cell print:table-cell">{formatPKR(item.unitPrice)}</td>
              <td className="py-3 pl-3 text-right font-medium tabular-nums">{formatPKR(item.lineTotal)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="mt-5 flex justify-end">
        <dl className="w-full max-w-72 text-[13px]">
          <div className="flex justify-between py-1">
            <dt className="text-neutral-500">Subtotal</dt>
            <dd className="tabular-nums">{formatPKR(order.subtotal)}</dd>
          </div>
          {order.discount > 0 ? (
            <div className="flex justify-between py-1">
              <dt className="text-neutral-500">Discount{order.discountCode ? ` (${order.discountCode})` : ''}</dt>
              <dd className="tabular-nums">−{formatPKR(order.discount)}</dd>
            </div>
          ) : null}
          <div className="flex justify-between py-1">
            <dt className="text-neutral-500">Shipping</dt>
            <dd className="tabular-nums">{order.shippingFee ? formatPKR(order.shippingFee) : 'Free'}</dd>
          </div>
          <div className="mt-1 flex items-baseline justify-between border-t border-neutral-300 pt-2.5">
            <dt className="font-semibold">Total</dt>
            <dd className="text-[18px] font-semibold tabular-nums" data-testid="invoice-total">
              {formatPKR(order.total)}
            </dd>
          </div>
          <div className="mt-1 flex justify-between py-1 text-[12px]">
            <dt className="text-neutral-500">{paid ? 'Paid' : 'Due on delivery'}</dt>
            <dd className="tabular-nums">{formatPKR(order.total)}</dd>
          </div>
        </dl>
      </div>

      <footer className="mt-10 border-t border-neutral-200 pt-5 text-[12.5px] leading-relaxed text-neutral-600">
        <p className="font-medium text-neutral-900">Cash on delivery</p>
        <p>Please pay the courier the total above when your order arrives. Keep this invoice for your warranty.</p>
        <p className="mt-4 font-serif text-[18px] text-neutral-900 italic">Thank you for shopping with Noctis.</p>
      </footer>
    </article>
  )
}

function Shell({ id, children }: { id: string; children: React.ReactNode }) {
  const content = (
    <div className="nx-invoice fixed inset-0 z-[60] overflow-auto bg-[#d9d6d1] px-3 py-4 sm:px-6 sm:py-8">
      <style>{PRINT_CSS}</style>
      <div className="mx-auto mb-4 flex w-full max-w-[210mm] items-center justify-between gap-3 print:hidden" role="toolbar" aria-label="Invoice">
        <Link
          href={`/orders/${encodeURIComponent(id)}`}
          className="inline-flex h-10 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-neutral-800 hover:bg-black/5"
        >
          <ArrowLeft aria-hidden className="size-4" />
          Back to order
        </Link>
        <Button icon={<Printer aria-hidden className="size-4" />} onClick={() => window.print()}>
          Print
        </Button>
      </div>
      {children}
    </div>
  )
  return typeof document === 'undefined' ? content : createPortal(content, document.body)
}

export function OrderInvoice({ id }: { id: string }) {
  const { data: me } = useMe()
  const allowed = me ? can(me.role, 'orders.view') : false
  const q = useOrder(id, allowed)

  if (!me) return null
  if (!allowed || (isApiError(q.error) && q.error.status === 403)) return <ForbiddenView />
  if (q.isPending) {
    return (
      <Shell id={id}>
        <div aria-busy className="nx-invoice-paper mx-auto h-[70vh] w-full max-w-[210mm] animate-shimmer rounded-sm bg-white/70" />
      </Shell>
    )
  }
  if (q.isError && !q.data) {
    const missing = isApiError(q.error) && q.error.status === 404
    return (
      <div className="mx-auto flex max-w-xl flex-col gap-4">
        <Alert>{missing ? 'This order doesn’t exist (check the link).' : q.error.message}</Alert>
        {!missing ? (
          <Button variant="secondary" className="self-start" icon={<RefreshCw aria-hidden className="size-4" />} onClick={() => void q.refetch()}>
            Try again
          </Button>
        ) : null}
      </div>
    )
  }
  return (
    <Shell id={id}>
      <Paper order={q.data} />
    </Shell>
  )
}
