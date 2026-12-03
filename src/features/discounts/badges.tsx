import type { DiscountState } from '@/shared'
import { clsx } from 'clsx'

export const DISCOUNT_STATE_LABELS: Record<DiscountState, string> = {
  active: 'Active',
  scheduled: 'Scheduled',
  expired: 'Expired',
  used_up: 'Used up',
  inactive: 'Inactive',
}

const TONES: Record<DiscountState, { box: string; dot: string }> = {
  active: { box: 'border-emerald-400/25 bg-emerald-400/10 text-emerald-300', dot: 'bg-emerald-400' },
  scheduled: { box: 'border-ember/30 bg-ember/10 text-ember', dot: 'bg-ember' },
  expired: { box: 'border-white/15 bg-white/[0.05] text-ice', dot: 'bg-mist' },
  used_up: { box: 'border-volt/30 bg-volt/10 text-volt', dot: 'bg-volt' },
  inactive: { box: 'border-plasma/25 bg-plasma/[0.08] text-plasma/90', dot: 'bg-plasma' },
}

export function DiscountStateBadge({ state, className }: { state: DiscountState; className?: string }) {
  const t = TONES[state]
  return (
    <span
      data-state={state}
      className={clsx('inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium tracking-wide', t.box, className)}
    >
      <span aria-hidden className={clsx('size-1.5 rounded-full', t.dot)} />
      {DISCOUNT_STATE_LABELS[state]}
    </span>
  )
}
