'use client'

import { Eye, EyeOff } from 'lucide-react'
import { useId, useState, type HTMLInputAutoCompleteAttribute } from 'react'
import { Controller, type Control, type FieldPath, type FieldValues } from 'react-hook-form'
import { describedBy, FieldShell, inputClass } from './Field'

interface TextFieldProps<T extends FieldValues, TOut> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- matches react-hook-form's own Control default
  control: Control<T, any, TOut>
  name: FieldPath<T>
  label: string
  type?: 'text' | 'email' | 'password' | 'search' | 'tel' | 'url'
  autoComplete?: HTMLInputAutoCompleteAttribute
  placeholder?: string
  hint?: string
  disabled?: boolean
  autoFocus?: boolean
  /** id of a <datalist> with suggestions */
  list?: string
}

/** Text input bound to react-hook-form through Controller. Password fields get a show/hide toggle. */
export function TextField<T extends FieldValues, TOut = T>({
  control,
  name,
  label,
  type = 'text',
  autoComplete,
  placeholder,
  hint,
  disabled,
  autoFocus,
  list,
}: TextFieldProps<T, TOut>) {
  const id = useId()
  const [reveal, setReveal] = useState(false)
  const isPassword = type === 'password'

  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => {
        const error = fieldState.error?.message
        return (
          <FieldShell id={id} label={label} hint={hint} error={error}>
            <div className="relative">
              <input
                id={id}
                ref={field.ref}
                name={field.name}
                value={(field.value as string | undefined) ?? ''}
                onChange={(e) => field.onChange(e.target.value)}
                onBlur={field.onBlur}
                type={isPassword && reveal ? 'text' : type}
                autoComplete={autoComplete}
                placeholder={placeholder}
                disabled={disabled || field.disabled}
                autoFocus={autoFocus}
                list={list}
                data-autofocus={autoFocus || undefined}
                spellCheck={type === 'text' ? undefined : false}
                aria-invalid={error ? true : undefined}
                aria-describedby={describedBy(id, error, hint)}
                className={`${inputClass(Boolean(error))} ${isPassword ? 'pr-11' : ''}`}
              />
              {isPassword ? (
                <button
                  type="button"
                  onClick={() => setReveal((r) => !r)}
                  aria-label={reveal ? 'Hide password' : 'Show password'}
                  aria-pressed={reveal}
                  className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-lg text-mist transition-colors hover:text-bone"
                >
                  {reveal ? <EyeOff aria-hidden className="size-4" /> : <Eye aria-hidden className="size-4" />}
                </button>
              ) : null}
            </div>
          </FieldShell>
        )
      }}
    />
  )
}
