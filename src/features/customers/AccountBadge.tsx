import { clsx } from 'clsx'
import { BadgeCheck, UserRound, UserRoundX } from 'lucide-react'

export function AccountBadge({ hasAccount, className }: { hasAccount: boolean; className?: string }) {
  return (
    <span
      data-account={hasAccount ? 'yes' : 'no'}
      className={clsx(
        'inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium tracking-wide',
        hasAccount ? 'border-ember/30 bg-ember/10 text-ember' : 'border-white/12 bg-white/[0.04] text-mist',
        className,
      )}
    >
      {hasAccount ? <UserRound aria-hidden className="size-3.5" /> : <UserRoundX aria-hidden className="size-3.5" />}
      {hasAccount ? 'Account' : 'Guest'}
    </span>
  )
}

export function VerifiedBadge({ verified }: { verified: boolean }) {
  return (
    <span
      data-verified={verified ? 'yes' : 'no'}
      className={clsx(
        'inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium tracking-wide',
        verified ? 'border-emerald-400/25 bg-emerald-400/10 text-emerald-300' : 'border-volt/30 bg-volt/10 text-volt',
      )}
    >
      <BadgeCheck aria-hidden className="size-3.5" />
      {verified ? 'Email verified' : 'Email not verified'}
    </span>
  )
}
