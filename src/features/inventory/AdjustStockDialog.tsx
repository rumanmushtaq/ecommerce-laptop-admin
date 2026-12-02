'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { stockAdjustmentSchema, type InventoryRow, type StockAdjustmentInput } from '@/shared'
import { useQueryClient } from '@tanstack/react-query'
import { clsx } from 'clsx'
import { ArrowRight } from 'lucide-react'
import { useId, useState } from 'react'
import { Controller, useForm, useWatch, type Resolver } from 'react-hook-form'
import { FieldShell, describedBy } from '@/components/form/Field'
import { VariantPicker } from '@/components/pickers/VariantPicker'
import { applyServerErrors } from '@/components/form/applyServerErrors'
import { NumberField } from '@/components/form/NumberField'
import { TextAreaField } from '@/components/form/TextAreaField'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { isApiError } from '@/lib/api'
import { StockLevel } from './ui'
import { inventoryKeys, useAdjustStock } from './useInventory'

const QUICK = [-10, -1, 1, 10] as const

/** An empty or half-typed ("-") quantity counts as 0, so the schema's "other than 0" message shows. */
const baseResolver = zodResolver(stockAdjustmentSchema)
const resolver: Resolver<StockAdjustmentInput> = (values, context, options) =>
  baseResolver(
    { ...values, quantity: typeof values.quantity === 'number' && Number.isFinite(values.quantity) ? values.quantity : 0 },
    context,
    options,
  ) as ReturnType<Resolver<StockAdjustmentInput>>

function AdjustForm({ row: fixedRow, onDone }: { row: InventoryRow | null; onDone(): void }) {
  const adjust = useAdjustStock()
  const qc = useQueryClient()
  const pickerId = useId()
  /** Display data for a variant chosen in the picker (the form only holds its id) */
  const [picked, setPicked] = useState<InventoryRow | null>(null)
  const { control, handleSubmit, setError, setValue, getValues, formState } = useForm<StockAdjustmentInput>({
    resolver,
    defaultValues: { variantId: fixedRow?.variantId ?? '', quantity: undefined, note: '' },
  })
  const row = fixedRow ?? picked
  const raw = useWatch({ control, name: 'quantity' }) as unknown
  const qty = typeof raw === 'number' && Number.isFinite(raw) ? raw : 0
  const after = (row?.stock ?? 0) + qty

  const bump = (delta: number) => {
    const current = getValues('quantity') as unknown
    const base = typeof current === 'number' && Number.isFinite(current) ? current : 0
    setValue('quantity', base + delta, { shouldDirty: true, shouldValidate: formState.isSubmitted })
  }

  const onSubmit = handleSubmit((values) =>
    adjust.mutateAsync(values).then(onDone, (error: unknown) => {
      applyServerErrors(error, setError, ['quantity', 'note'], { NEGATIVE_STOCK: 'quantity' })
      // Someone else changed the stock meanwhile: show the real number in the preview
      if (isApiError(error) && error.code === 'NEGATIVE_STOCK') void qc.invalidateQueries({ queryKey: inventoryKeys.lists })
    }),
  )

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      {fixedRow ? null : (
        <Controller
          control={control}
          name="variantId"
          render={({ field, fieldState }) => (
            <FieldShell id={pickerId} label="Product" error={fieldState.error ? 'Choose a product variant' : undefined}>
              <VariantPicker
                id={pickerId}
                value={field.value}
                selected={picked}
                inputRef={field.ref}
                name={field.name}
                onBlur={field.onBlur}
                invalid={Boolean(fieldState.error)}
                describedBy={describedBy(pickerId, fieldState.error ? 'x' : undefined)}
                autoFocus
                onChange={(next) => {
                  setPicked(next)
                  field.onChange(next?.variantId ?? '')
                }}
              />
            </FieldShell>
          )}
        />
      )}
      {row ? (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-white/[0.08] bg-coal px-3.5 py-2.5 text-sm">
        <span className="font-mono text-[12px] text-ice">{row.sku}</span>
        <span aria-hidden className="text-white/20">
          |
        </span>
        <span className="text-mist">
          Alert at <span className="text-ice tabular-nums">{row.lowStockAt}</span>
        </span>
      </div>
      ) : null}

      <div className="flex flex-col gap-2">
        <NumberField
          control={control}
          name="quantity"
          label="Quantity change"
          signed
          placeholder="e.g. 5 or -2"
          hint="Positive adds units (found, restocked); negative removes them (damaged, lost)."
        />
        <div role="group" aria-label="Quick change" className="grid grid-cols-4 gap-2">
          {QUICK.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => bump(d)}
              aria-label={`${d > 0 ? 'Add' : 'Remove'} ${Math.abs(d)}`}
              className={clsx(
                'h-9 rounded-lg border text-[13px] font-semibold tabular-nums transition-colors',
                d > 0
                  ? 'border-emerald-400/20 bg-emerald-400/[0.06] text-emerald-300 hover:bg-emerald-400/[0.12]'
                  : 'border-plasma/25 bg-plasma/[0.06] text-plasma hover:bg-plasma/[0.12]',
              )}
            >
              {d > 0 ? `+${d}` : `−${Math.abs(d)}`}
            </button>
          ))}
        </div>
      </div>

      <div
        aria-live="polite"
        data-testid="stock-preview"
        className={clsx(
          'flex items-center justify-between gap-3 rounded-xl border px-4 py-3',
          row && after < 0 ? 'border-plasma/40 bg-plasma/[0.07]' : 'border-white/[0.08] bg-coal',
        )}
      >
        <div>
          <p className="text-[11px] font-medium tracking-wide text-mist uppercase">Now</p>
          {row ? (
            <StockLevel stock={row.stock} lowStockAt={row.lowStockAt} className="mt-1 text-lg" />
          ) : (
            <p className="mt-1 text-lg text-mist">—</p>
          )}
        </div>
        <ArrowRight aria-hidden className="size-4 text-mist" />
        <div className="text-right">
          <p className="text-[11px] font-medium tracking-wide text-mist uppercase">After</p>
          {!row ? (
            <p className="mt-1 text-lg text-mist">—</p>
          ) : after < 0 ? (
            <p className="mt-1 text-lg font-semibold text-plasma tabular-nums">
              {after} <span className="text-[12px] font-medium">below zero</span>
            </p>
          ) : (
            <StockLevel stock={after} lowStockAt={row.lowStockAt} className="mt-1 justify-end text-lg" />
          )}
          <span className="sr-only">Resulting stock {after}</span>
        </div>
      </div>

      <TextAreaField
        control={control}
        name="note"
        label="Reason"
        rows={2}
        maxLength={300}
        placeholder="e.g. Found 5 boxes in the back room"
        hint="Saved in the stock history with your name."
      />

      {formState.errors.root?.server?.message ? <Alert>{formState.errors.root.server.message}</Alert> : null}

      <div className="mt-1 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" loading={adjust.isPending}>
          Save adjustment
        </Button>
      </div>
    </form>
  )
}

/**
 * Opened from a table row (`row` set) or from the page header (`open` without a row: pick the variant first).
 */
export function AdjustStockDialog({ open, row, onClose }: { open: boolean; row: InventoryRow | null; onClose(): void }) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Adjust stock"
      description={row ? `${row.productName} › ${row.variantName}` : 'Choose a variant, then add or remove units.'}
    >
      {open ? <AdjustForm key={row?.variantId ?? 'pick'} row={row} onDone={onClose} /> : null}
    </Dialog>
  )
}
