'use client'

import { clsx } from 'clsx'
import { useId } from 'react'
import { Controller, type Control, type FieldPath, type FieldValues } from 'react-hook-form'

interface SwitchFieldProps<T extends FieldValues, TOut> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- matches react-hook-form's own Control default
  control: Control<T, any, TOut>
  name: FieldPath<T>
  label: string
  description?: string
  disabled?: boolean
}

/** On/off switch (role="switch") bound to react-hook-form through Controller. */
export function SwitchField<T extends FieldValues, TOut = T>({
  control,
  name,
  label,
  description,
  disabled,
}: SwitchFieldProps<T, TOut>) {
  const id = useId()
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => {
        const on = Boolean(field.value)
        const error = fieldState.error?.message
        const isDisabled = disabled || field.disabled
        return (
          <div className="flex items-start justify-between gap-4 rounded-xl border border-white/[0.08] bg-coal px-4 py-3">
            <div className="min-w-0">
              <label htmlFor={id} className="text-sm font-medium text-bone">
                {label}
              </label>
              {description ? (
                <p id={`${id}-desc`} className="mt-0.5 text-[13px] text-mist">
                  {description}
                </p>
              ) : null}
              {error ? (
                <p role="alert" className="mt-1 text-[13px] text-plasma">
                  {error}
                </p>
              ) : null}
            </div>
            <button
              id={id}
              ref={field.ref}
              type="button"
              role="switch"
              aria-checked={on}
              aria-describedby={description ? `${id}-desc` : undefined}
              disabled={isDisabled}
              onClick={() => field.onChange(!on)}
              onBlur={field.onBlur}
              className={clsx(
                'relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50',
                on ? 'border-ember/60 bg-ember' : 'border-white/15 bg-steel',
              )}
            >
              <span
                aria-hidden
                className={clsx(
                  'inline-block size-[18px] rounded-full bg-bone shadow transition-transform duration-150',
                  on ? 'translate-x-[21px]' : 'translate-x-[2px]',
                )}
              />
            </button>
          </div>
        )
      }}
    />
  )
}
