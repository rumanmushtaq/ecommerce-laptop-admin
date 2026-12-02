import { ORDER_STATUS_LABELS, type OrderStatus, type ReturnStatus } from '@/shared'
import { clsx } from 'clsx'

export const RETURN_STATUS_LABELS: Record<ReturnStatus, string> = {
  REQUESTED: 'Requested',
  APPROVED: 'Approved',
  RECEIVED: 'Received',
  REFUNDED: 'Refunded',
  REJECTED: 'Rejected',
}

const tones = {
  amber: { box: 'border-volt/30 bg-volt/10 text-volt', dot: 'bg-volt' },
  ember: { box: 'border-ember/30 bg-ember/10 text-ember', dot: 'bg-ember' },
  peach: { box: 'border-peach/25 bg-peach/10 text-peach', dot: 'bg-peach' },
  green: { box: 'border-emerald-400/25 bg-emerald-400/10 text-emerald-300', dot: 'bg-emerald-400' },
  red: { box: 'border-plasma/25 bg-plasma/[0.08] text-plasma/90', dot: 'bg-plasma' },
  grey: { box: 'border-white/15 bg-white/[0.05] text-ice', dot: 'bg-mist' },
} as const

const RETURN_TONES: Record<ReturnStatus, keyof typeof tones> = {
  REQUESTED: 'amber',
  APPROVED: 'ember',
  RECEIVED: 'peach',
  REFUNDED: 'green',
  REJECTED: 'red',
}

const ORDER_TONES: Record<OrderStatus, keyof typeof tones> = {
  PENDING: 'amber',
  CONFIRMED: 'ember',
  PACKED: 'ember',
  SHIPPED: 'peach',
  OUT_FOR_DELIVERY: 'peach',
  DELIVERED: 'green',
  CANCELLED: 'red',
  RETURNED: 'grey',
}

function Badge({ tone, status, label, className }: { tone: keyof typeof tones; status: string; label: string; className?: string }) {
  const t = tones[tone]
  return (
    <span
      data-status={status}
      className={clsx('inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium tracking-wide', t.box, className)}
    >
      <span aria-hidden className={clsx('size-1.5 rounded-full', t.dot)} />
      {label}
    </span>
  )
}

export function ReturnStatusBadge({ status, className }: { status: ReturnStatus; className?: string }) {
  return <Badge tone={RETURN_TONES[status]} status={status} label={RETURN_STATUS_LABELS[status]} className={className} />
}

/** Small local order status badge (the orders module has its own; this keeps returns independent of it). */
export function OrderStatusPill({ status, className }: { status: OrderStatus; className?: string }) {
  return <Badge tone={ORDER_TONES[status]} status={status} label={ORDER_STATUS_LABELS[status]} className={className} />
}
