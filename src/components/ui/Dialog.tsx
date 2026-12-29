'use client'

import { X } from 'lucide-react'
import { useEffect, useId, useRef, type ReactNode } from 'react'

interface DialogProps {
  open: boolean
  onClose(): void
  title: string
  description?: string
  children: ReactNode
}

/**
 * Modal built on the native <dialog>: focus is trapped, Escape closes it (via the cancel event)
 * and focus returns to the opener. Clicking the backdrop also closes it.
 */
export function Dialog({ open, onClose, title, description, children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const descId = useId()

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (open && !el.open) {
      el.showModal()
      // showModal() focuses the first focusable element (the close button); prefer the field marked data-autofocus
      el.querySelector<HTMLElement>('[data-autofocus]')?.focus()
    }
    if (!open && el.open) el.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClose={(e) => {
        // The close event arrives late: ignore the one from a previous close when the dialog is open again
        if (open && !e.currentTarget.open) onClose()
      }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-lg overflow-visible bg-transparent p-0 text-bone backdrop:bg-black/60 open:animate-fade-in"
    >
      {open ? (
        <div className="rounded-2xl border border-white/10 bg-graphite shadow-[0_30px_80px_-20px_rgba(0,0,0,0.8)]">
          <header className="flex items-start justify-between gap-4 border-b border-white/[0.08] px-6 py-5">
            <div>
              <h2 id={titleId} className="text-lg font-semibold tracking-tight">
                {title}
              </h2>
              {description ? (
                <p id={descId} className="mt-1 text-sm text-mist">
                  {description}
                </p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close dialog"
              className="-mr-2 grid size-9 place-items-center rounded-lg text-mist transition-colors hover:bg-white/[0.06] hover:text-bone"
            >
              <X aria-hidden className="size-4" />
            </button>
          </header>
          <div className="px-6 py-5">{children}</div>
        </div>
      ) : null}
    </dialog>
  )
}
