import { clsx } from 'clsx'
import type { PoStatus } from './usePurchaseOrders'

export const PO_STATUS_LABELS: Record<PoStatus, string> = {
  DRAFT: 'Draft',
  ORDERED: 'Ordered',
  RECEIVED: 'Received',
  CANCELLED: 'Cancelled',
}

const tones: Record<PoStatus, { box: string; dot: string }> = {
  DRAFT: { box: 'border-white/15 bg-white/[0.05] text-ice', dot: 'bg-mist' },
  ORDERED: { box: 'border-volt/30 bg-volt/10 text-volt', dot: 'bg-volt' },
  RECEIVED: { box: 'border-emerald-400/25 bg-emerald-400/10 text-emerald-300', dot: 'bg-emerald-400' },
  CANCELLED: { box: 'border-plasma/25 bg-plasma/[0.08] text-plasma/90', dot: 'bg-plasma' },
}

export function PoStatusBadge({ status, className }: { status: PoStatus; className?: string }) {
  const t = tones[status]
  return (
    <span
      data-status={status}
      className={clsx('inline-flex h-6 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium tracking-wide', t.box, className)}
    >
      <span aria-hidden className={clsx('size-1.5 rounded-full', t.dot)} />
      {PO_STATUS_LABELS[status]}
    </span>
  )
}
