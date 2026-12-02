'use client'

import { useId, useState } from 'react'
import { Controller, type Control, type FieldPath, type FieldValues } from 'react-hook-form'
import { describedBy, FieldShell, inputClass } from './Field'

interface MoneyFieldProps<T extends FieldValues, TOut> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- matches react-hook-form's own Control default
  control: Control<T, any, TOut>
  name: FieldPath<T>
  label: string
  hint?: string
  disabled?: boolean
  /** Empty input stores null instead of undefined (compare-at price) */
  emptyAs?: null | undefined
}

const toRupeeText = (paisa: number | null | undefined) =>
  paisa == null ? '' : (paisa / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })

/**
 * Rupee amount typed by the user, stored in the form as whole paisa (the API's money unit).
 * Shows "Rs" in front and groups thousands once the field loses focus.
 */
export function MoneyField<T extends FieldValues, TOut = T>({ control, name, label, hint, disabled, emptyAs }: MoneyFieldProps<T, TOut>) {
  const id = useId()
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => {
        const error = fieldState.error?.message
        const shown = draft ?? toRupeeText(field.value as number | null | undefined)
        return (
          <FieldShell id={id} label={label} hint={hint} error={error}>
            <div className="relative">
              <span aria-hidden className="pointer-events-none absolute inset-y-0 left-3.5 grid place-items-center text-[14px] text-mist">
                Rs
              </span>
              <input
                id={id}
                ref={field.ref}
                name={field.name}
                inputMode="decimal"
                value={shown}
                onFocus={(e) => {
                  setDraft(shown.replace(/,/g, ''))
                  // Swapping "180,000" for "180000" drops the selection; re-select so typing replaces the value
                  const input = e.currentTarget
                  requestAnimationFrame(() => input.select())
                }}
                onChange={(e) => {
                  const raw = e.target.value.replace(/[^\d.]/g, '')
                  setDraft(raw)
                  if (raw === '') return field.onChange(emptyAs)
                  const n = Number.parseFloat(raw)
                  field.onChange(Number.isFinite(n) ? Math.round(n * 100) : emptyAs)
                }}
                onBlur={() => {
                  setDraft(null)
                  field.onBlur()
                }}
                disabled={disabled || field.disabled}
                aria-invalid={error ? true : undefined}
                aria-describedby={describedBy(id, error, hint)}
                className={`${inputClass(Boolean(error))} pl-10 tabular-nums`}
              />
            </div>
          </FieldShell>
        )
      }}
    />
  )
}
