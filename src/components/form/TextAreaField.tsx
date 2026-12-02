'use client'

import { useId } from 'react'
import { Controller, type Control, type FieldPath, type FieldValues } from 'react-hook-form'
import { describedBy, FieldShell, inputClass } from './Field'

interface TextAreaFieldProps<T extends FieldValues, TOut> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- matches react-hook-form's own Control default
  control: Control<T, any, TOut>
  name: FieldPath<T>
  label: string
  hint?: string
  placeholder?: string
  rows?: number
  maxLength?: number
  disabled?: boolean
}

/** Multi-line text bound through Controller, with a character count when maxLength is set. */
export function TextAreaField<T extends FieldValues, TOut = T>({
  control,
  name,
  label,
  hint,
  placeholder,
  rows = 4,
  maxLength,
  disabled,
}: TextAreaFieldProps<T, TOut>) {
  const id = useId()
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => {
        const error = fieldState.error?.message
        const value = (field.value as string | undefined) ?? ''
        return (
          <FieldShell id={id} label={label} hint={hint} error={error}>
            <textarea
              id={id}
              ref={field.ref}
              name={field.name}
              value={value}
              onChange={(e) => field.onChange(e.target.value)}
              onBlur={field.onBlur}
              rows={rows}
              maxLength={maxLength}
              placeholder={placeholder}
              disabled={disabled || field.disabled}
              aria-invalid={error ? true : undefined}
              aria-describedby={describedBy(id, error, hint)}
              className={`${inputClass(Boolean(error))} h-auto py-2.5 leading-relaxed`}
            />
            {maxLength ? (
              <span className="self-end text-[12px] tabular-nums text-mist">
                {value.length}/{maxLength}
              </span>
            ) : null}
          </FieldShell>
        )
      }}
    />
  )
}
