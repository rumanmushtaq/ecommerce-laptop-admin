'use client'

import type { AttributeDto } from '@/shared'
import { clsx } from 'clsx'
import { ChevronDown, LoaderCircle } from 'lucide-react'
import Link from 'next/link'
import { useId } from 'react'
import { Controller, type Control } from 'react-hook-form'
import { describedBy, FieldShell, inputClass } from '@/components/form/Field'
import { Section } from '@/features/catalog/ui'
import type { ProductFormValues } from '../productForm'

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the form's transformed output type
type FormControl = Control<ProductFormValues, unknown, any>

/** One spec input, chosen by the attribute's type. Values are kept as text (the API stores text). */
function SpecInput({ control, index, attribute }: { control: FormControl; index: number; attribute: AttributeDto }) {
  const id = useId()
  const label = attribute.unit ? `${attribute.name} (${attribute.unit})` : attribute.name
  return (
    <Controller
      control={control}
      name={`attributes.${index}.value`}
      render={({ field, fieldState }) => {
        const error = fieldState.error?.message
        const value = (field.value as string | undefined) ?? ''
        const common = {
          id,
          ref: field.ref,
          name: field.name,
          onBlur: field.onBlur,
          'aria-invalid': error ? true : undefined,
          'aria-describedby': describedBy(id, error),
        }

        if (attribute.type === 'BOOLEAN') {
          const on = value === 'true'
          return (
            <div className="flex flex-col gap-1.5">
              <div className="flex h-11 items-center justify-between gap-3 rounded-lg border border-white/10 bg-coal px-3.5">
                <label htmlFor={id} className="truncate text-[13px] font-medium text-ice">
                  {label}
                </label>
                <button
                  {...common}
                  type="button"
                  role="switch"
                  aria-checked={on}
                  onClick={() => field.onChange(on ? 'false' : 'true')}
                  className={clsx(
                    'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors',
                    on ? 'border-ember/60 bg-ember' : 'border-white/15 bg-steel',
                  )}
                >
                  <span
                    aria-hidden
                    className={clsx('inline-block size-[18px] rounded-full bg-bone shadow transition-transform', on ? 'translate-x-[21px]' : 'translate-x-[2px]')}
                  />
                </button>
              </div>
              {error ? (
                <p id={`${id}-error`} role="alert" className="text-[13px] text-plasma">
                  {error}
                </p>
              ) : null}
            </div>
          )
        }

        return (
          <FieldShell id={id} label={label} error={error}>
            {attribute.type === 'SELECT' ? (
              <div className="relative">
                <select
                  {...common}
                  value={value}
                  onChange={(e) => field.onChange(e.target.value)}
                  className={`${inputClass(Boolean(error))} appearance-none pr-10`}
                >
                  <option value="" className="bg-graphite">
                    Not set
                  </option>
                  {attribute.options.map((o) => (
                    <option key={o} value={o} className="bg-graphite">
                      {o}
                    </option>
                  ))}
                  {value && !attribute.options.includes(value) ? (
                    <option value={value} className="bg-graphite">
                      {value} (no longer an option)
                    </option>
                  ) : null}
                </select>
                <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-mist" />
              </div>
            ) : (
              <input
                {...common}
                value={value}
                inputMode={attribute.type === 'NUMBER' ? 'decimal' : undefined}
                onChange={(e) =>
                  field.onChange(attribute.type === 'NUMBER' ? e.target.value.replace(/[^\d.-]/g, '') : e.target.value)
                }
                maxLength={120}
                placeholder={attribute.type === 'NUMBER' ? '0' : undefined}
                className={clsx(inputClass(Boolean(error)), attribute.type === 'NUMBER' && 'tabular-nums')}
              />
            )}
          </FieldShell>
        )
      }}
    />
  )
}

interface SpecsSectionProps {
  control: FormControl
  categoryId: string
  categoryName?: string
  /** The editor's useFieldArray rows for `attributes` (it also replaces them when the category changes) */
  fields: { id: string; attributeId: string }[]
  attributes: AttributeDto[] | undefined
  loading: boolean
}

/** Spec fields generated from the chosen category's attributes (rows kept in a useFieldArray). */
export function SpecsSection({ control, categoryId, categoryName, fields, attributes, loading }: SpecsSectionProps) {
  const byId = new Map((attributes ?? []).map((a) => [a.id, a]))

  return (
    <Section
      id="specs"
      title="Specs"
      description={categoryName ? `The specs every ${categoryName} product can fill in. Leave any empty.` : 'Pick a category to see its specs.'}
      actions={
        categoryId ? (
          <Link href="/categories" className="text-[13px] text-mist underline-offset-4 hover:text-ember hover:underline">
            Manage specs
          </Link>
        ) : null
      }
    >
      {!categoryId ? (
        <p className="text-sm text-mist">Choose a category in Basics first.</p>
      ) : loading && !fields.length ? (
        <p className="flex items-center gap-2 text-sm text-mist" role="status">
          <LoaderCircle aria-hidden className="size-4 animate-spin" /> Loading specs…
        </p>
      ) : !fields.length ? (
        <p className="text-sm text-mist">{categoryName ?? 'This category'} has no specs yet.</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {fields.map((field, index) => {
            const attribute = byId.get(field.attributeId)
            return attribute ? <SpecInput key={field.id} control={control} index={index} attribute={attribute} /> : null
          })}
        </div>
      )}
    </Section>
  )
}
