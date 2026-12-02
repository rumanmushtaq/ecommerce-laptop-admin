'use client'

import { clsx } from 'clsx'
import { CircleAlert, ImageOff, TriangleAlert } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { isApiError } from '@/lib/api'

export function FormError({ message }: { message?: string }) {
  if (!message) return null
  return (
    <p
      role="alert"
      className="flex items-start gap-2.5 rounded-lg border border-plasma/30 bg-plasma/[0.08] px-3.5 py-3 text-sm text-ember-soft"
    >
      <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-plasma" />
      {message}
    </p>
  )
}

/** Image thumbnail with a neutral placeholder when there is no image. */
export function Thumb({ url, alt, size = 40, className }: { url?: string | null; alt: string; size?: number; className?: string }) {
  return (
    <span
      className={clsx('grid shrink-0 place-items-center overflow-hidden rounded-lg border border-white/[0.08] bg-coal', className)}
      style={{ width: size, height: size }}
    >
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- Cloudinary or the API's local store
        <img src={url} alt={alt} loading="lazy" className="size-full object-cover" />
      ) : (
        <ImageOff aria-hidden className="size-4 text-mist/50" />
      )}
    </span>
  )
}

const pillTones = {
  green: 'border-emerald-400/25 bg-emerald-400/[0.08] text-emerald-300',
  ember: 'border-ember/30 bg-ember/10 text-ember',
  amber: 'border-volt/30 bg-volt/10 text-volt',
  grey: 'border-white/12 bg-white/[0.04] text-mist',
} as const

export function Pill({ tone, children, className }: { tone: keyof typeof pillTones; children: ReactNode; className?: string }) {
  return (
    <span
      className={clsx(
        'inline-flex h-6 shrink-0 items-center gap-1 rounded-full border px-2.5 text-xs font-medium tracking-wide',
        pillTones[tone],
        className,
      )}
    >
      {children}
    </span>
  )
}

export const ActiveBadge = ({ active }: { active: boolean }) =>
  active ? <Pill tone="green">Active</Pill> : <Pill tone="grey">Hidden</Pill>

/** Messages for errors whose code says more than the API's text. */
export function friendlyDeleteError(error: unknown, inUse: string): string {
  if (!isApiError(error)) return 'Something went wrong. Try again.'
  if (error.code === 'IN_USE') return inUse
  return error.message
}

interface ConfirmDeleteProps {
  open: boolean
  title: string
  body: ReactNode
  confirmLabel?: string
  /** Message shown when the API answers 409 IN_USE */
  inUseMessage: string
  onConfirm(): Promise<unknown>
  onClose(): void
}

/** "Delete X?" dialog that stays open and explains an IN_USE answer instead of failing silently. */
export function ConfirmDelete({ open, title, body, confirmLabel = 'Delete', inUseMessage, onConfirm, onClose }: ConfirmDeleteProps) {
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const close = () => {
    setError(null)
    onClose()
  }
  return (
    <Dialog open={open} onClose={close} title={title}>
      <div className="flex flex-col gap-4">
        <div className="text-sm leading-relaxed text-ice">{body}</div>
        {error ? (
          <p
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-volt/30 bg-volt/[0.08] px-3.5 py-3 text-sm text-peach"
          >
            <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-volt" />
            {error}
          </p>
        ) : null}
        <div className="mt-1 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={close}>
            {error ? 'Close' : 'Cancel'}
          </Button>
          {!error ? (
            <Button
              variant="danger"
              loading={busy}
              onClick={() => {
                setBusy(true)
                onConfirm()
                  .then(close, (e: unknown) => setError(friendlyDeleteError(e, inUseMessage)))
                  .finally(() => setBusy(false))
              }}
            >
              {confirmLabel}
            </Button>
          ) : null}
        </div>
      </div>
    </Dialog>
  )
}

/** Card section used on the catalog pages and the product editor. */
export function Section({
  id,
  title,
  description,
  actions,
  children,
  className,
}: {
  id?: string
  title: string
  description?: ReactNode
  actions?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section
      id={id}
      aria-labelledby={id ? `${id}-title` : undefined}
      className={clsx('rounded-2xl border border-white/[0.08] bg-graphite', className)}
    >
      <header className="flex flex-col gap-3 border-b border-white/[0.06] px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="min-w-0">
          <h2 id={id ? `${id}-title` : undefined} className="text-[15px] font-semibold tracking-tight">
            {title}
          </h2>
          {description ? <p className="mt-0.5 text-[13px] text-mist">{description}</p> : null}
        </div>
        {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
      </header>
      <div className="px-5 py-5 sm:px-6">{children}</div>
    </section>
  )
}
