/* eslint-disable @next/next/no-img-element */
import clsx from 'clsx'

/** The website's header logo at the same size (dark-theme artwork: the admin is always dark). `compact`: icon only, for the folded sidebar. */
export function Logo({ compact = false, className }: { compact?: boolean; className?: string }) {
  return compact ? (
    <img src="/brand/logo-mark-dark.webp" alt="Elite IT Traders" width={207} height={176} className={clsx('h-9 w-auto shrink-0', className)} />
  ) : (
    <img src="/brand/logo-wide-dark.webp" alt="Elite IT Traders" width={741} height={176} className={clsx('h-[42px] w-auto shrink-0', className)} />
  )
}
