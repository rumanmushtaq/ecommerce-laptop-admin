import { clsx } from 'clsx'
import type { ReactNode } from 'react'

/** Label + control + hint/error wrapper shared by every form field. */
export function FieldShell({
  id,
  label,
  hint,
  error,
  children,
  className,
}: {
  id: string
  label: string
  hint?: string
  error?: string
  children: ReactNode
  className?: string
}) {
  return (
    <div className={clsx('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-[13px] font-medium text-ice">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-[13px] text-plasma">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-[13px] text-mist">
          {hint}
        </p>
      ) : null}
    </div>
  )
}

export const describedBy = (id: string, error?: string, hint?: string) =>
  error ? `${id}-error` : hint ? `${id}-hint` : undefined

export const inputClass = (invalid: boolean) =>
  clsx(
    'h-11 w-full rounded-lg border bg-coal px-3.5 text-[15px] text-bone placeholder:text-mist/60 transition-[border-color,box-shadow] duration-150 outline-none',
    'focus-visible:border-ember/70 focus-visible:shadow-[0_0_0_3px_rgba(255,122,26,0.18)] focus-visible:outline-none',
    'disabled:cursor-not-allowed disabled:opacity-60',
    invalid ? 'border-plasma/60' : 'border-white/10 hover:border-white/20',
  )
