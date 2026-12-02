import { clsx } from 'clsx'
import { CircleAlert, CircleCheck, Clock } from 'lucide-react'
import type { ReactNode } from 'react'

type Tone = 'error' | 'success' | 'info'

const tones: Record<Tone, { box: string; icon: ReactNode }> = {
  error: {
    box: 'border-plasma/30 bg-plasma/[0.08] text-ember-soft',
    icon: <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-plasma" />,
  },
  success: {
    box: 'border-emerald-400/25 bg-emerald-400/[0.07] text-ice',
    icon: <CircleCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-emerald-400" />,
  },
  info: {
    box: 'border-white/10 bg-white/[0.03] text-ice',
    icon: <Clock aria-hidden className="mt-0.5 size-4 shrink-0 text-mist" />,
  },
}

/** Inline message box. Errors are announced at once (role="alert"), the others politely (role="status"). */
export function Alert({ tone = 'error', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <p
      role={tone === 'error' ? 'alert' : 'status'}
      className={clsx('flex items-start gap-2.5 rounded-lg border px-3.5 py-3 text-sm', tones[tone].box, className)}
    >
      {tones[tone].icon}
      <span>{children}</span>
    </p>
  )
}
