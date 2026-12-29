/* eslint-disable @next/next/no-img-element */
import clsx from 'clsx'

/** The Elite IT Traders logo (dark-theme artwork: the admin is always dark). `compact`: icon only; `full`: stacked, with the tagline. */
export function Logo({ compact = false, full = false, className }: { compact?: boolean; full?: boolean; className?: string }) {
  if (compact) return <img src="/brand/logo-mark-dark.webp" alt="Elite IT Traders Admin" width={207} height={176} className={clsx('h-9 w-auto shrink-0', className)} />
  if (full) return <img src="/brand/logo-full-dark.webp" alt="Elite IT Traders" width={640} height={506} className={clsx('h-auto w-56 shrink-0', className)} />
  return (
    <span className={clsx('inline-flex items-center gap-2', className)}>
      <img src="/brand/logo-wide-dark.webp" alt="Elite IT Traders" width={741} height={176} className="h-9 w-auto shrink-0" />
      <span className="text-[10px] font-medium tracking-[0.12em] text-mist uppercase">Admin</span>
    </span>
  )
}
