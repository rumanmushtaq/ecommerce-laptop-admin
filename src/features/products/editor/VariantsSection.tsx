'use client'

import { clsx } from 'clsx'
import { ArrowUpRight, Boxes, Plus, Trash2 } from 'lucide-react'
import Link from 'next/link'
import { useFieldArray, useFormState, useWatch, type Control } from 'react-hook-form'
import { MoneyField } from '@/components/form/MoneyField'
import { NumberField } from '@/components/form/NumberField'
import { SwitchField } from '@/components/form/SwitchField'
import { TextField } from '@/components/form/TextField'
import { Button } from '@/components/ui/Button'
import { Section } from '@/features/catalog/ui'
import { emptyVariant, type ProductFormValues } from '../productForm'

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the form's transformed output type
type FormControl = Control<ProductFormValues, unknown, any>

interface VariantsSectionProps {
  control: FormControl
  /** Current stock per saved variant id (read-only here; it changes through inventory) */
  stock: Map<string, { stock: number; lowStockAt: number }>
  canSeeCosts: boolean
}

/** Variant rows (useFieldArray). At least one row; stock is shown, never edited here. */
export function VariantsSection({ control, stock, canSeeCosts }: VariantsSectionProps) {
  const { fields, append, remove } = useFieldArray({ control, name: 'variants' })
  const values = useWatch({ control, name: 'variants' })
  const { errors } = useFormState({ control, name: 'variants' })
  const listError = errors.variants?.message ?? errors.variants?.root?.message

  return (
    <Section
      id="variants"
      title="Variants"
      description="Each sellable configuration with its own SKU and price."
      actions={
        <Button
          size="sm"
          variant="secondary"
          icon={<Plus aria-hidden className="size-3.5" />}
          onClick={() => append(emptyVariant(), { shouldFocus: true })}
          disabled={fields.length >= 50}
        >
          Add variant
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        {listError ? (
          <p role="alert" className="text-[13px] text-plasma">
            {listError}
          </p>
        ) : null}
        {fields.map((field, index) => {
          const value = values?.[index]
          const saved = value?.id ? stock.get(value.id) : undefined
          const low = saved ? saved.stock <= saved.lowStockAt : false
          return (
            <fieldset
              key={field.id}
              aria-label={`Variant ${index + 1}`}
              className="rounded-xl border border-white/[0.08] bg-coal/60 p-4 sm:p-5"
            >
              <legend className="sr-only">Variant {index + 1}</legend>
              <div className="mb-4 flex items-center justify-between gap-3">
                <p className="flex min-w-0 items-center gap-2 text-sm">
                  <span className="grid size-6 shrink-0 place-items-center rounded-md bg-ember/12 text-[12px] font-semibold text-ember">
                    {index + 1}
                  </span>
                  <span className="truncate font-medium text-bone">{value?.name?.trim() || 'New variant'}</span>
                  {value?.sku ? <span className="truncate font-mono text-[12px] text-mist">{value.sku.toUpperCase()}</span> : null}
                </p>
                <button
                  type="button"
                  onClick={() => remove(index)}
                  disabled={fields.length === 1}
                  title={fields.length === 1 ? 'A product needs at least one variant' : undefined}
                  aria-label={`Remove variant ${index + 1}`}
                  className="grid size-8 shrink-0 place-items-center rounded-lg text-mist transition-colors hover:bg-plasma/10 hover:text-plasma disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-mist"
                >
                  <Trash2 aria-hidden className="size-4" />
                </button>
              </div>

              <div className="grid gap-4">
                <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
                  <TextField control={control} name={`variants.${index}.sku`} label="SKU" placeholder="ROG-G14-16-1T" autoComplete="off" />
                  <TextField control={control} name={`variants.${index}.name`} label="Variant name" placeholder="16 GB · 1 TB · Eclipse Grey" />
                </div>
                <div className="grid gap-4 sm:grid-cols-3">
                  <TextField control={control} name={`variants.${index}.options.color`} label="Color" />
                  <TextField control={control} name={`variants.${index}.options.memory`} label="Memory" />
                  <TextField control={control} name={`variants.${index}.options.storage`} label="Storage" />
                </div>
                <div className={clsx('grid gap-4 sm:grid-cols-2', canSeeCosts ? 'lg:grid-cols-4' : 'lg:grid-cols-3')}>
                  <MoneyField control={control} name={`variants.${index}.price`} label="Price" />
                  <MoneyField control={control} name={`variants.${index}.compareAtPrice`} label="Compare-at price" emptyAs={null} />
                  {canSeeCosts ? <MoneyField control={control} name={`variants.${index}.costPrice`} label="Cost price" /> : null}
                  <NumberField control={control} name={`variants.${index}.lowStockAt`} label="Low-stock alert at" min={0} max={10000} />
                </div>
                <div className="grid gap-4 sm:grid-cols-2 sm:items-stretch">
                  <SwitchField control={control} name={`variants.${index}.active`} label="Active" description="Inactive variants can’t be bought." />
                  <div
                    className={clsx(
                      'flex items-center justify-between gap-3 rounded-xl border px-4 py-3',
                      low ? 'border-volt/30 bg-volt/[0.06]' : 'border-white/[0.08] bg-coal',
                    )}
                  >
                    <div>
                      <p className="flex items-center gap-1.5 text-[13px] text-mist">
                        <Boxes aria-hidden className="size-3.5" /> In stock
                      </p>
                      <p className={clsx('mt-0.5 text-lg font-semibold tabular-nums', low ? 'text-volt' : 'text-bone')} aria-label={`Stock ${saved?.stock ?? 0}`}>
                        {saved ? saved.stock : 0}
                        {low ? <span className="ml-2 align-middle text-[12px] font-medium">Low</span> : null}
                      </p>
                    </div>
                    {saved && value?.sku ? (
                      <Link
                        href={`/inventory?q=${encodeURIComponent(value.sku.toUpperCase())}`}
                        className="inline-flex items-center gap-1 text-[13px] text-ice underline-offset-4 hover:text-ember hover:underline"
                      >
                        Inventory <ArrowUpRight aria-hidden className="size-3.5" />
                      </Link>
                    ) : (
                      <span className="max-w-[12rem] text-right text-[12px] text-mist">Starts at 0. Add stock in inventory after saving.</span>
                    )}
                  </div>
                </div>
              </div>
            </fieldset>
          )
        })}
      </div>
    </Section>
  )
}
