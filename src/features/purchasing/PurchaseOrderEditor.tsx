'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { formatPKR, purchaseOrderSchema, type InventoryRow, type PurchaseOrderDto } from '@/shared'
import { clsx } from 'clsx'
import { Plus, Save, Trash2 } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useId, useMemo, type ReactNode } from 'react'
import {
  Controller,
  useFieldArray,
  useForm,
  useWatch,
  type Control,
  type FieldErrors,
  type FieldPath,
  type Resolver,
  type UseFormSetValue,
} from 'react-hook-form'
import { applyServerErrors } from '@/components/form/applyServerErrors'
import { describedBy, FieldShell } from '@/components/form/Field'
import { MoneyField } from '@/components/form/MoneyField'
import { NumberField } from '@/components/form/NumberField'
import { SelectField } from '@/components/form/SelectField'
import { TextAreaField } from '@/components/form/TextAreaField'
import { VariantPicker, type VariantSummary } from '@/components/pickers/VariantPicker'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { isApiError } from '@/lib/api'
import { useCreatePurchaseOrder, useUpdatePurchaseOrder, type PurchaseOrderBody } from './usePurchaseOrders'
import { useSupplierOptions } from './useSuppliers'

interface ItemValues {
  variantId: string
  quantity: number | undefined
  unitCost: number | undefined
  /** Display only (SKU, names, stock); not sent — the schema strips it */
  meta: VariantSummary | null
}

export interface PoFormValues {
  supplierId: string
  notes: string
  items: ItemValues[]
}

const MAX_ITEMS = 200
const emptyItem = (): ItemValues => ({ variantId: '', quantity: 1, unitCost: undefined, meta: null })

const toValues = (po?: PurchaseOrderDto): PoFormValues => ({
  supplierId: po?.supplier.id ?? '',
  notes: po?.notes ?? '',
  items: po?.items.length
    ? po.items.map((i) => ({
        variantId: i.variantId,
        quantity: i.quantity,
        unitCost: i.unitCost,
        meta: { variantId: i.variantId, sku: i.sku, productName: i.productName, variantName: i.variantName },
      }))
    : [emptyItem()],
})

/**
 * zodResolver(purchaseOrderSchema) with friendlier messages for empty inputs
 * (zod's own text would be "expected number, received undefined").
 */
const baseResolver = zodResolver(purchaseOrderSchema)
const resolver: Resolver<PoFormValues, unknown, PurchaseOrderBody> = async (values, context, options) => {
  const prepared = {
    ...values,
    items: values.items.map((i) => ({ ...i, quantity: typeof i.quantity === 'number' && Number.isFinite(i.quantity) ? i.quantity : 0 })),
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- same values, plus the display-only `meta`
  const result = await baseResolver(prepared as any, context, options as any)
  const items = (result.errors as FieldErrors<PoFormValues>).items
  if (Array.isArray(items)) {
    values.items.forEach((item, i) => {
      const err = items[i] as FieldErrors<ItemValues> | undefined
      if (err?.unitCost && item.unitCost == null) err.unitCost.message = 'Enter the cost per unit'
    })
  }
  return result as unknown as Awaited<ReturnType<Resolver<PoFormValues, unknown, PurchaseOrderBody>>>
}

function ItemRow({
  index,
  control,
  setValue,
  canRemove,
  onRemove,
  duplicateOf,
  takenIds,
}: {
  index: number
  control: Control<PoFormValues, unknown, PurchaseOrderBody>
  setValue: UseFormSetValue<PoFormValues>
  canRemove: boolean
  onRemove(): void
  duplicateOf: number | null
  takenIds: string[]
}) {
  const pickerId = useId()
  const item = useWatch({ control, name: `items.${index}` })
  const line = (item?.quantity ?? 0) * (item?.unitCost ?? 0)

  return (
    <fieldset
      data-testid="po-item"
      className={clsx(
        'rounded-xl border bg-coal/60 p-4',
        duplicateOf !== null ? 'border-plasma/40' : 'border-white/[0.08]',
      )}
    >
      <legend className="sr-only">Item {index + 1}</legend>
      <div className="mb-3 flex min-h-8 items-center justify-between gap-3">
        <span aria-hidden className="text-[12px] font-medium tracking-wide text-mist uppercase">
          Item {index + 1}
        </span>
        {canRemove ? (
          <button
            type="button"
            onClick={onRemove}
            aria-label={`Remove item ${index + 1}`}
            className="grid size-8 place-items-center rounded-lg text-mist transition-colors hover:bg-plasma/10 hover:text-plasma"
          >
            <Trash2 aria-hidden className="size-4" />
          </button>
        ) : null}
      </div>
      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_110px_160px_130px] md:items-start">
        <Controller
          control={control}
          name={`items.${index}.variantId`}
          render={({ field, fieldState }) => {
            const error =
              fieldState.error?.message ??
              (duplicateOf !== null ? `Already in item ${duplicateOf + 1}. Change the quantity there instead.` : undefined)
            return (
              <FieldShell id={pickerId} label="Product" error={error}>
                <VariantPicker
                  id={pickerId}
                  name={field.name}
                  inputRef={field.ref}
                  value={field.value}
                  selected={item?.meta ?? null}
                  takenIds={takenIds}
                  invalid={Boolean(error)}
                  describedBy={describedBy(pickerId, error)}
                  onBlur={field.onBlur}
                  onChange={(row: InventoryRow | null) => {
                    setValue(
                      `items.${index}.meta`,
                      row
                        ? { variantId: row.variantId, sku: row.sku, productName: row.productName, variantName: row.variantName, stock: row.stock, lowStockAt: row.lowStockAt }
                        : null,
                    )
                    // Suggest the current average cost when the user can see it and hasn't typed one
                    if (row?.costPrice != null && item?.unitCost == null) {
                      setValue(`items.${index}.unitCost`, row.costPrice, { shouldDirty: true })
                    }
                    field.onChange(row?.variantId ?? '')
                  }}
                />
              </FieldShell>
            )
          }}
        />
        <NumberField control={control} name={`items.${index}.quantity`} label="Quantity" min={1} />
        <MoneyField control={control} name={`items.${index}.unitCost`} label="Unit cost" />
        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] font-medium text-ice">Line total</span>
          <output
            aria-label={`Line total for item ${index + 1}`}
            className="flex h-11 items-center justify-end rounded-lg border border-white/[0.06] bg-white/[0.02] px-3.5 text-[15px] font-medium text-bone tabular-nums"
          >
            {formatPKR(line)}
          </output>
        </div>
      </div>
      {item?.meta?.stock !== undefined ? (
        <p className="mt-2 text-[12px] text-mist">
          {item.meta.stock} in stock now
          {item.quantity ? (
            <>
              {' '}
              → <span className="text-ice">{item.meta.stock + item.quantity}</span> after receiving
            </>
          ) : null}
        </p>
      ) : null}
    </fieldset>
  )
}

/**
 * Create a draft (no `po`) or edit one (status DRAFT). `actions` renders next to Save (mark as ordered,
 * cancel) and gets whether the form has unsaved changes.
 */
export function PurchaseOrderEditor({
  po,
  actions,
  onNotice,
}: {
  po?: PurchaseOrderDto
  actions?(dirty: boolean): ReactNode
  onNotice?(message: string): void
}) {
  const router = useRouter()
  const create = useCreatePurchaseOrder()
  const update = useUpdatePurchaseOrder(po?.id ?? '')
  const suppliers = useSupplierOptions()
  const { control, handleSubmit, setError, setValue, reset, formState } = useForm<PoFormValues, unknown, PurchaseOrderBody>({
    resolver,
    defaultValues: toValues(po),
  })
  const { fields, append, remove } = useFieldArray({ control, name: 'items' })
  const items = useWatch({ control, name: 'items' })

  const total = (items ?? []).reduce((sum, i) => sum + (i?.quantity ?? 0) * (i?.unitCost ?? 0), 0)
  const units = (items ?? []).reduce((sum, i) => sum + (i?.quantity ?? 0), 0)
  const chosen = (items ?? []).map((i) => i?.variantId).filter(Boolean)
  const duplicates = useMemo(() => {
    const firstAt = new Map<string, number>()
    return (items ?? []).map((i, idx) => {
      if (!i?.variantId) return null
      const first = firstAt.get(i.variantId)
      if (first === undefined) {
        firstAt.set(i.variantId, idx)
        return null
      }
      return first
    })
  }, [items])

  const supplierOptions = useMemo(() => {
    const list = suppliers.data ?? []
    const withCurrent = po && !list.some((s) => s.value === po.supplier.id) ? [{ value: po.supplier.id, label: po.supplier.name }, ...list] : list
    return [{ value: '', label: suppliers.isPending ? 'Loading suppliers…' : 'Choose a supplier…' }, ...withCurrent]
  }, [suppliers.data, suppliers.isPending, po])

  const onSubmit = handleSubmit(async (values) => {
    const known: FieldPath<PoFormValues>[] = ['supplierId', 'notes']
    values.items.forEach((_, i) => known.push(`items.${i}.variantId`, `items.${i}.quantity`, `items.${i}.unitCost`))
    try {
      if (po) {
        const saved = await update.mutateAsync(values)
        reset(toValues(saved))
      } else {
        const saved = await create.mutateAsync(values)
        router.replace(`/purchase-orders/${encodeURIComponent(saved.id)}`)
      }
    } catch (error) {
      if (isApiError(error) && (error.code === 'NOT_DRAFT' || error.code === 'BAD_STATUS') && onNotice) {
        onNotice(error.message || 'This order is no longer a draft, so it can’t be edited.')
        return
      }
      applyServerErrors(error, setError as never, known as never)
    }
  })

  const itemsError = (formState.errors.items as { root?: { message?: string }; message?: string } | undefined)
  const listMessage = itemsError?.root?.message ?? itemsError?.message
  const saving = create.isPending || update.isPending
  const noSuppliers = suppliers.isSuccess && !suppliers.data.length

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-6" aria-label={po ? `Edit ${po.number}` : 'New purchase order'}>
      <section className="grid gap-4 rounded-2xl border border-white/[0.08] bg-graphite p-5 sm:p-6 md:grid-cols-2">
        <div className="flex flex-col gap-2">
          <SelectField control={control} name="supplierId" label="Supplier" options={supplierOptions} />
          {noSuppliers ? (
            <p className="text-[13px] text-mist">
              No suppliers yet.{' '}
              <Link href="/suppliers" className="text-ember hover:underline">
                Add one first
              </Link>
              .
            </p>
          ) : null}
        </div>
        <TextAreaField control={control} name="notes" label="Notes" rows={2} maxLength={1000} placeholder="Delivery date, invoice number…" />
      </section>

      <section aria-labelledby="po-items-title" className="flex flex-col gap-3">
        <div className="flex items-end justify-between gap-3">
          <div>
            <h2 id="po-items-title" className="text-base font-semibold">
              Items
            </h2>
            <p className="mt-0.5 text-[13px] text-mist">
              {fields.length} {fields.length === 1 ? 'line' : 'lines'} · {units} units
            </p>
          </div>
          <Button
            size="sm"
            variant="secondary"
            icon={<Plus aria-hidden className="size-3.5" />}
            disabled={fields.length >= MAX_ITEMS}
            onClick={() => append(emptyItem(), { shouldFocus: false })}
          >
            Add item
          </Button>
        </div>
        {listMessage ? <Alert>{listMessage}</Alert> : null}
        {fields.map((f, index) => (
          <ItemRow
            key={f.id}
            index={index}
            control={control}
            setValue={setValue}
            canRemove={fields.length > 1}
            onRemove={() => remove(index)}
            duplicateOf={duplicates[index] ?? null}
            takenIds={chosen.filter((_, j) => j !== index)}
          />
        ))}
      </section>

      {formState.errors.root?.server?.message ? <Alert>{formState.errors.root.server.message}</Alert> : null}

      <div className="sticky bottom-0 z-20 -mx-4 border-t border-white/[0.08] bg-ink/90 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
        <div className="mx-auto flex max-w-5xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-baseline gap-2">
            <span className="text-[12px] font-medium tracking-wide text-mist uppercase">Total</span>
            <output aria-label="Order total" className="text-xl font-semibold tabular-nums">
              {formatPKR(total)}
            </output>
          </p>
          <div className="flex flex-wrap items-center gap-2 sm:justify-end">
            {actions?.(formState.isDirty)}
            <Button
              type="submit"
              loading={saving}
              disabled={Boolean(po) && !formState.isDirty}
              icon={<Save aria-hidden className="size-4" />}
            >
              {po ? 'Save changes' : 'Create draft'}
            </Button>
          </div>
        </div>
      </div>
    </form>
  )
}
