'use client'

import { ChevronDown } from 'lucide-react'
import { useId } from 'react'
import { Controller, type Control, type FieldPath, type FieldValues } from 'react-hook-form'
import { describedBy, FieldShell, inputClass } from './Field'

export interface SelectOption {
  value: string
  label: string
}

interface SelectFieldProps<T extends FieldValues, TOut> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- matches react-hook-form's own Control default
  control: Control<T, any, TOut>
  name: FieldPath<T>
  label: string
  options: readonly SelectOption[]
  hint?: string
  disabled?: boolean
}

/** Native select bound to react-hook-form through Controller. */
export function SelectField<T extends FieldValues, TOut = T>({
  control,
  name,
  label,
  options,
  hint,
  disabled,
}: SelectFieldProps<T, TOut>) {
  const id = useId()
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => {
        const error = fieldState.error?.message
        return (
          <FieldShell id={id} label={label} hint={hint} error={error}>
            <div className="relative">
              <select
                id={id}
                ref={field.ref}
                name={field.name}
                value={(field.value as string | undefined) ?? ''}
                onChange={(e) => field.onChange(e.target.value)}
                onBlur={field.onBlur}
                disabled={disabled || field.disabled}
                aria-invalid={error ? true : undefined}
                aria-describedby={describedBy(id, error, hint)}
                className={`${inputClass(Boolean(error))} appearance-none pr-10`}
              >
                {options.map((o) => (
                  <option key={o.value} value={o.value} className="bg-graphite">
                    {o.label}
                  </option>
                ))}
              </select>
              <ChevronDown
                aria-hidden
                className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-mist"
              />
            </div>
          </FieldShell>
        )
      }}
    />
  )
}
