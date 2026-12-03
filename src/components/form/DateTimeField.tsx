'use client'

import { X } from 'lucide-react'
import { useId } from 'react'
import { Controller, type Control, type FieldPath, type FieldValues } from 'react-hook-form'
import { isoToKarachiInput, karachiInputToIso } from '@/lib/karachi-time'
import { describedBy, FieldShell, inputClass } from './Field'

interface DateTimeFieldProps<T extends FieldValues, TOut> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- matches react-hook-form's own Control default
  control: Control<T, any, TOut>
  name: FieldPath<T>
  label: string
  hint?: string
  disabled?: boolean
}

/**
 * Date and time picker in Pakistan time, bound through Controller. Stores an ISO string with the +05:00
 * offset ("2026-12-10T23:59:00+05:00") or null when empty; the clear button empties it.
 */
export function DateTimeField<T extends FieldValues, TOut = T>({ control, name, label, hint, disabled }: DateTimeFieldProps<T, TOut>) {
  const id = useId()
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => {
        const error = fieldState.error?.message
        const value = isoToKarachiInput(field.value as string | null | undefined)
        const isDisabled = disabled || field.disabled
        return (
          <FieldShell id={id} label={label} hint={hint} error={error}>
            <div className="relative">
              <input
                id={id}
                ref={field.ref}
                name={field.name}
                type="datetime-local"
                value={value}
                onChange={(e) => field.onChange(karachiInputToIso(e.target.value))}
                onBlur={field.onBlur}
                disabled={isDisabled}
                aria-invalid={error ? true : undefined}
                aria-describedby={describedBy(id, error, hint)}
                className={`${inputClass(Boolean(error))} pr-11 tabular-nums [color-scheme:dark]`}
              />
              {value && !isDisabled ? (
                <button
                  type="button"
                  onClick={() => field.onChange(null)}
                  aria-label={`Clear ${label.toLowerCase()}`}
                  className="absolute inset-y-0 right-0 grid w-10 place-items-center rounded-r-lg text-mist transition-colors hover:text-bone"
                >
                  <X aria-hidden className="size-4" />
                </button>
              ) : null}
            </div>
          </FieldShell>
        )
      }}
    />
  )
}
