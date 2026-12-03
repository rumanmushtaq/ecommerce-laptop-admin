'use client'

import { clsx } from 'clsx'
import { Check } from 'lucide-react'
import { useId } from 'react'
import { Controller, type Control, type FieldPath, type FieldValues } from 'react-hook-form'
import { describedBy, FieldShell, inputClass } from './Field'

interface ColorFieldProps<T extends FieldValues, TOut> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- matches react-hook-form's own Control default
  control: Control<T, any, TOut>
  name: FieldPath<T>
  label: string
  hint?: string
  /** Quick picks shown as swatches */
  presets?: readonly string[]
}

export const COLOR_PRESETS = ['#ff7a1a', '#f59e0b', '#34d399', '#38bdf8', '#818cf8', '#c084fc', '#f472b6', '#ff4d1f', '#a3a3a8'] as const

/** "#ff7a1a" colour: swatches, the browser's colour picker and a hex text box, all on one Controller value. */
export function ColorField<T extends FieldValues, TOut = T>({ control, name, label, hint, presets = COLOR_PRESETS }: ColorFieldProps<T, TOut>) {
  const id = useId()
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => {
        const error = fieldState.error?.message
        const value = ((field.value as string | undefined) ?? '').trim()
        const valid = /^#[0-9a-fA-F]{6}$/.test(value)
        return (
          <FieldShell id={id} label={label} hint={hint} error={error}>
            <div className="flex items-center gap-2">
              <span className="relative size-11 shrink-0 overflow-hidden rounded-lg border border-white/10">
                <input
                  type="color"
                  aria-label={`${label} picker`}
                  value={valid ? value.toLowerCase() : '#ff7a1a'}
                  onChange={(e) => field.onChange(e.target.value)}
                  className="absolute -inset-2 size-[calc(100%+16px)] cursor-pointer border-0 bg-transparent p-0"
                />
              </span>
              <input
                id={id}
                ref={field.ref}
                name={field.name}
                value={value}
                onChange={(e) => field.onChange(e.target.value)}
                onBlur={field.onBlur}
                maxLength={7}
                spellCheck={false}
                autoComplete="off"
                aria-invalid={error ? true : undefined}
                aria-describedby={describedBy(id, error, hint)}
                className={`${inputClass(Boolean(error))} font-mono uppercase`}
              />
            </div>
            <div role="group" aria-label={`${label} presets`} className="flex flex-wrap gap-1.5 pt-1">
              {presets.map((c) => {
                const on = valid && value.toLowerCase() === c
                return (
                  <button
                    key={c}
                    type="button"
                    aria-label={`Use ${c}`}
                    aria-pressed={on}
                    onClick={() => field.onChange(c)}
                    className={clsx(
                      'grid size-7 place-items-center rounded-full border-2 transition-transform hover:scale-110',
                      on ? 'border-bone' : 'border-transparent',
                    )}
                    style={{ background: c }}
                  >
                    {on ? <Check aria-hidden className="size-3.5 text-ink" /> : null}
                  </button>
                )
              })}
            </div>
          </FieldShell>
        )
      }}
    />
  )
}
