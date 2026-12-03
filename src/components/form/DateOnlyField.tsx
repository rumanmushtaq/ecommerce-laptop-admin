'use client'

import { useId } from 'react'
import { Controller, type Control, type FieldPath, type FieldValues } from 'react-hook-form'
import { describedBy, FieldShell, inputClass } from './Field'

interface DateOnlyFieldProps<T extends FieldValues, TOut> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- matches react-hook-form's own Control default
  control: Control<T, any, TOut>
  name: FieldPath<T>
  label: string
  hint?: string
  /** "YYYY-MM-DD" bounds for the browser's picker (the schema still validates) */
  min?: string
  max?: string
  disabled?: boolean
}

/** Calendar day ("2026-12-03") through the native date picker, bound with Controller. */
export function DateOnlyField<T extends FieldValues, TOut = T>({ control, name, label, hint, min, max, disabled }: DateOnlyFieldProps<T, TOut>) {
  const id = useId()
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => {
        const error = fieldState.error?.message
        return (
          <FieldShell id={id} label={label} hint={hint} error={error}>
            <input
              id={id}
              ref={field.ref}
              name={field.name}
              type="date"
              value={(field.value as string | undefined) ?? ''}
              onChange={(e) => field.onChange(e.target.value)}
              onBlur={field.onBlur}
              min={min}
              max={max}
              disabled={disabled || field.disabled}
              aria-invalid={error ? true : undefined}
              aria-describedby={describedBy(id, error, hint)}
              className={`${inputClass(Boolean(error))} [color-scheme:dark] tabular-nums`}
            />
          </FieldShell>
        )
      }}
    />
  )
}
