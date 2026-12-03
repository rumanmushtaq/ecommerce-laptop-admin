'use client'

import { clsx } from 'clsx'
import { ArrowDown, ArrowUp, Star, Trash2 } from 'lucide-react'
import { Controller, type Control, type FieldPath, type FieldValues } from 'react-hook-form'

const iconButton =
  'grid size-8 place-items-center rounded-lg text-mist transition-colors hover:bg-white/[0.06] hover:text-bone disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-mist'

/** Up / down / remove buttons for one row of a useFieldArray list. */
export function RowControls({
  what,
  index,
  count,
  min = 1,
  onMove,
  onRemove,
}: {
  /** "message", "testimonial" — used in the accessible names */
  what: string
  index: number
  count: number
  min?: number
  onMove(from: number, to: number): void
  onRemove(index: number): void
}) {
  const n = index + 1
  return (
    <div className="flex items-center gap-0.5">
      <button type="button" aria-label={`Move ${what} ${n} up`} disabled={index === 0} onClick={() => onMove(index, index - 1)} className={iconButton}>
        <ArrowUp aria-hidden className="size-4" />
      </button>
      <button
        type="button"
        aria-label={`Move ${what} ${n} down`}
        disabled={index === count - 1}
        onClick={() => onMove(index, index + 1)}
        className={iconButton}
      >
        <ArrowDown aria-hidden className="size-4" />
      </button>
      <button
        type="button"
        aria-label={`Remove ${what} ${n}`}
        disabled={count <= min}
        title={count <= min ? `Keep at least ${min}` : undefined}
        onClick={() => onRemove(index)}
        className={clsx(iconButton, 'hover:bg-plasma/10 hover:text-plasma')}
      >
        <Trash2 aria-hidden className="size-4" />
      </button>
    </div>
  )
}

/** 1–5 stars as a radio group, bound through Controller. */
export function RatingField<T extends FieldValues, TOut = T>({
  control,
  name,
  label,
}: {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- matches react-hook-form's own Control default
  control: Control<T, any, TOut>
  name: FieldPath<T>
  label: string
}) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => {
        const value = Number(field.value) || 0
        return (
          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] font-medium text-ice" aria-hidden>
              Rating
            </span>
            <div role="radiogroup" aria-label={label} className="flex h-11 items-center gap-0.5">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={value === n}
                  aria-label={`${n} ${n === 1 ? 'star' : 'stars'}`}
                  ref={n === 1 ? field.ref : undefined}
                  onClick={() => field.onChange(n)}
                  onBlur={field.onBlur}
                  className="grid size-8 place-items-center rounded-lg transition-colors hover:bg-white/[0.06]"
                >
                  <Star aria-hidden className={clsx('size-5', n <= value ? 'fill-volt text-volt' : 'text-steel')} />
                </button>
              ))}
            </div>
            {fieldState.error?.message ? (
              <p role="alert" className="text-[13px] text-plasma">
                {fieldState.error.message}
              </p>
            ) : null}
          </div>
        )
      }}
    />
  )
}
