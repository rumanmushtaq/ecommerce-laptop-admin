'use client'

import { useId } from 'react'
import { Controller, type Control, type FieldPath, type FieldValues } from 'react-hook-form'
import { describedBy, FieldShell, inputClass } from './Field'

interface NumberFieldProps<T extends FieldValues, TOut> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- matches react-hook-form's own Control default
  control: Control<T, any, TOut>
  name: FieldPath<T>
  label: string
  hint?: string
  placeholder?: string
  min?: number
  max?: number
  /** Allow a leading minus (stock adjustments) */
  signed?: boolean
  disabled?: boolean
  /** Empty input stores null instead of undefined (for nullable fields) */
  emptyAs?: null | undefined
}

/** Whole-number input bound through Controller. Stores a number (or empty → undefined/null). */
export function NumberField<T extends FieldValues, TOut = T>({
  control,
  name,
  label,
  hint,
  placeholder,
  min,
  max,
  signed,
  disabled,
  emptyAs,
}: NumberFieldProps<T, TOut>) {
  const id = useId()
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => {
        const error = fieldState.error?.message
        const value = field.value as number | null | undefined
        return (
          <FieldShell id={id} label={label} hint={hint} error={error}>
            <input
              id={id}
              ref={field.ref}
              name={field.name}
              inputMode="numeric"
              value={value == null || Number.isNaN(value) ? '' : String(value)}
              onChange={(e) => {
                const raw = e.target.value.replace(signed ? /[^\d-]/g : /\D/g, '')
                if (raw === '' || raw === '-') return field.onChange(raw === '-' ? raw : emptyAs)
                field.onChange(Number.parseInt(raw, 10))
              }}
              onBlur={field.onBlur}
              placeholder={placeholder}
              min={min}
              max={max}
              disabled={disabled || field.disabled}
              aria-invalid={error ? true : undefined}
              aria-describedby={describedBy(id, error, hint)}
              className={`${inputClass(Boolean(error))} tabular-nums`}
            />
          </FieldShell>
        )
      }}
    />
  )
}
