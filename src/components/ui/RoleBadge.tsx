import { ROLE_LABELS, type Role } from '@/shared'
import { clsx } from 'clsx'

const tones: Record<Role, string> = {
  OWNER: 'bg-ember/12 text-ember border-ember/30',
  MANAGER: 'bg-peach/10 text-peach border-peach/25',
  ACCOUNTANT: 'bg-volt/10 text-volt border-volt/25',
  STAFF: 'bg-white/[0.05] text-ice border-white/15',
}

export function RoleBadge({ role, className }: { role: Role; className?: string }) {
  return (
    <span
      className={clsx(
        'inline-flex h-6 items-center rounded-full border px-2.5 text-xs font-medium tracking-wide',
        tones[role],
        className,
      )}
    >
      {ROLE_LABELS[role]}
    </span>
  )
}
