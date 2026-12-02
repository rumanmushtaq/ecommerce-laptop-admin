'use client'

import { ORDER_STATUS_LABELS, type OrderStatus, type PaymentStatus } from '@/shared'
import { clsx } from 'clsx'
import { Check, Copy } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'

/** Admin wording for statuses (the shared label for PENDING is the shopper's "Order placed"). */
export const STATUS_LABELS: Record<OrderStatus, string> = { ...ORDER_STATUS_LABELS, PENDING: 'Pending' }

export const PAYMENT_LABELS: Record<PaymentStatus, string> = { UNPAID: 'Unpaid', PAID: 'Paid', REFUNDED: 'Refunded' }

const STATUS_TONES: Record<OrderStatus, { box: string; dot: string }> = {
  PENDING: { box: 'border-volt/30 bg-volt/10 text-volt', dot: 'bg-volt' },
  CONFIRMED: { box: 'border-sky-400/25 bg-sky-400/10 text-sky-300', dot: 'bg-sky-400' },
  PACKED: { box: 'border-violet-400/25 bg-violet-400/10 text-violet-300', dot: 'bg-violet-400' },
  SHIPPED: { box: 'border-ember/30 bg-ember/10 text-ember', dot: 'bg-ember' },
  OUT_FOR_DELIVERY: { box: 'border-peach/30 bg-peach/10 text-peach', dot: 'bg-peach' },
  DELIVERED: { box: 'border-emerald-400/25 bg-emerald-400/10 text-emerald-300', dot: 'bg-emerald-400' },
  CANCELLED: { box: 'border-plasma/25 bg-plasma/[0.08] text-plasma/90', dot: 'bg-plasma' },
  RETURNED: { box: 'border-white/15 bg-white/[0.05] text-ice', dot: 'bg-mist' },
}

export function OrderStatusBadge({ status, className }: { status: OrderStatus; className?: string }) {
  const t = STATUS_TONES[status]
  return (
    <span
      data-status={status}
      className={clsx(
        'inline-flex h-6 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium tracking-wide whitespace-nowrap',
        t.box,
        className,
      )}
    >
      <span aria-hidden className={clsx('size-1.5 rounded-full', t.dot)} />
      {STATUS_LABELS[status]}
    </span>
  )
}

const PAYMENT_TONES: Record<PaymentStatus, string> = {
  UNPAID: 'border-white/15 bg-white/[0.04] text-ice',
  PAID: 'border-emerald-400/25 bg-emerald-400/10 text-emerald-300',
  REFUNDED: 'border-peach/25 bg-peach/10 text-peach',
}

export function PaymentBadge({ status, className }: { status: PaymentStatus; className?: string }) {
  return (
    <span
      data-payment={status}
      className={clsx(
        'inline-flex h-6 items-center rounded-full border px-2.5 text-xs font-medium whitespace-nowrap',
        PAYMENT_TONES[status],
        className,
      )}
    >
      {status === 'UNPAID' ? 'COD · Unpaid' : PAYMENT_LABELS[status]}
    </span>
  )
}

/** Copies `text` and shows a tick for a moment. */
export function CopyButton({ text, label, className }: { text: string; label: string; className?: string }) {
  const [done, setDone] = useState(false)
  useEffect(() => {
    if (!done) return
    const t = window.setTimeout(() => setDone(false), 1500)
    return () => window.clearTimeout(t)
  }, [done])
  return (
    <button
      type="button"
      aria-label={done ? 'Copied' : label}
      title={label}
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(
          () => setDone(true),
          () => undefined,
        )
      }}
      className={clsx(
        'grid size-8 shrink-0 place-items-center rounded-lg text-mist transition-colors hover:bg-white/[0.06] hover:text-bone',
        className,
      )}
    >
      {done ? <Check aria-hidden className="size-4 text-emerald-400" /> : <Copy aria-hidden className="size-4" />}
    </button>
  )
}

/** Titled card used by the order detail panels. */
export function Panel({
  title,
  id,
  actions,
  children,
  className,
  flush,
}: {
  title: string
  id: string
  actions?: ReactNode
  children: ReactNode
  className?: string
  /** No inner padding (lists that draw their own rows) */
  flush?: boolean
}) {
  return (
    <section aria-labelledby={id} className={clsx('min-w-0 overflow-hidden rounded-2xl border border-white/[0.08] bg-graphite', className)}>
      <div className="flex min-h-14 items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-3">
        <h2 id={id} className="text-base font-semibold">
          {title}
        </h2>
        {actions}
      </div>
      <div className={flush ? undefined : 'px-5 py-4'}>{children}</div>
    </section>
  )
}

/** "+923001234567" → "0300 1234567" for display. */
export function displayPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '')
  const local = digits.startsWith('92') && digits.length === 12 ? `0${digits.slice(2)}` : digits
  return local.length === 11 ? `${local.slice(0, 4)} ${local.slice(4)}` : phone
}

/** wa.me wants the number with country code and no "+". */
export function whatsappLink(phone: string): string {
  const digits = phone.replace(/\D/g, '')
  const intl = digits.startsWith('0') ? `92${digits.slice(1)}` : digits
  return `https://wa.me/${intl}`
}
