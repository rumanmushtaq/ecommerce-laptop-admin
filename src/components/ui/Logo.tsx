import { clsx } from 'clsx'

/** The Noctis mark (same N as the storefront favicon) with the wordmark. */
export function Logo({ compact = false, className }: { compact?: boolean; className?: string }) {
  return (
    <span className={clsx('inline-flex items-center gap-2.5', className)}>
      <svg viewBox="0 0 32 32" aria-hidden className="size-8 shrink-0">
        <rect width="32" height="32" rx="8" className="fill-coal" />
        <rect x="0.5" y="0.5" width="31" height="31" rx="7.5" fill="none" stroke="rgba(255,255,255,0.1)" />
        <path
          d="M10 22.5V9.5l12 13v-13"
          fill="none"
          stroke="#ff7a1a"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {compact ? (
        <span className="sr-only">Noctis Admin</span>
      ) : (
        <span className="flex items-baseline gap-1.5">
          <span className="font-serif text-[22px] leading-none italic">Noctis</span>
          <span className="text-[11px] font-medium tracking-[0.18em] text-mist uppercase">Admin</span>
        </span>
      )}
    </span>
  )
}
