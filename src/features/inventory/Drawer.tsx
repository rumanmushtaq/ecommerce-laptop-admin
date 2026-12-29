'use client'

import { X } from 'lucide-react'
import { useEffect, useId, useRef, type ReactNode } from 'react'

/**
 * Side panel on the native <dialog> (focus trapped, Escape closes, focus returns to the opener).
 * Slides in from the right on wide screens; fills the screen on phones.
 */
export function Drawer({
  open,
  onClose,
  title,
  description,
  children,
  footer,
}: {
  open: boolean
  onClose(): void
  title: string
  description?: ReactNode
  children: ReactNode
  footer?: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (open && !el.open) el.showModal()
    if (!open && el.open) el.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClose={(e) => {
        // The close event arrives late: ignore the one from a previous close when the drawer is open again
        if (open && !e.currentTarget.open) onClose()
      }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      className="m-0 ml-auto h-dvh max-h-dvh w-full max-w-[min(100vw,30rem)] bg-transparent p-0 text-bone backdrop:bg-black/60"
    >
      {open ? (
        <div className="flex h-full animate-fade-in flex-col border-l border-white/10 bg-graphite shadow-[-30px_0_80px_-20px_rgba(0,0,0,0.8)]">
          <header className="flex items-start justify-between gap-4 border-b border-white/[0.08] px-5 py-4 sm:px-6">
            <div className="min-w-0">
              <h2 id={titleId} className="text-lg font-semibold tracking-tight">
                {title}
              </h2>
              {description ? <div className="mt-1 text-sm text-mist">{description}</div> : null}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close panel"
              className="-mr-2 grid size-9 shrink-0 place-items-center rounded-lg text-mist transition-colors hover:bg-white/[0.06] hover:text-bone"
            >
              <X aria-hidden className="size-4" />
            </button>
          </header>
          <div className="nx-scroll min-h-0 flex-1 overflow-y-auto px-5 py-4 sm:px-6">{children}</div>
          {footer ? <div className="border-t border-white/[0.08] px-5 py-3 sm:px-6">{footer}</div> : null}
        </div>
      ) : null}
    </dialog>
  )
}
