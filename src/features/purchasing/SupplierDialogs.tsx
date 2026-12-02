'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { supplierSchema, type SupplierDto, type SupplierInput } from '@/shared'
import { useForm } from 'react-hook-form'
import type { z } from 'zod'
import { applyServerErrors } from '@/components/form/applyServerErrors'
import { TextAreaField } from '@/components/form/TextAreaField'
import { TextField } from '@/components/form/TextField'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { isApiError } from '@/lib/api'
import { useCreateSupplier, useDeleteSupplier, useUpdateSupplier, type SupplierBody } from './useSuppliers'

type SupplierParsed = z.output<typeof supplierSchema>
const FIELDS = ['name', 'contactName', 'phone', 'email', 'address', 'notes'] as const

export type SupplierDialogState = { mode: 'closed' } | { mode: 'create' } | { mode: 'edit'; supplier: SupplierDto }

const toValues = (s?: SupplierDto): SupplierInput => ({
  name: s?.name ?? '',
  contactName: s?.contactName ?? '',
  phone: s?.phone ?? '',
  email: s?.email ?? '',
  address: s?.address ?? '',
  notes: s?.notes ?? '',
})

function SupplierForm({ supplier, onDone }: { supplier?: SupplierDto; onDone(): void }) {
  const create = useCreateSupplier()
  const update = useUpdateSupplier()
  const { control, handleSubmit, setError, formState } = useForm<SupplierInput, unknown, SupplierParsed>({
    resolver: zodResolver(supplierSchema),
    defaultValues: toValues(supplier),
  })

  const onSubmit = handleSubmit((values) => {
    const fail = (error: unknown) => applyServerErrors(error, setError, FIELDS, { NAME_TAKEN: 'name' })
    if (!supplier) return create.mutateAsync(values).then(onDone, fail)
    // Only what changed; a cleared field goes as '' so the API knows it was emptied
    const input: Partial<SupplierBody> = {}
    for (const key of FIELDS) {
      if (formState.dirtyFields[key]) input[key] = values[key] ?? ''
    }
    if (!Object.keys(input).length) return onDone()
    return update.mutateAsync({ id: supplier.id, input }).then(onDone, fail)
  })

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <TextField control={control} name="name" label="Supplier name" autoComplete="off" autoFocus />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField control={control} name="contactName" label="Contact person" autoComplete="off" />
        <TextField control={control} name="phone" label="Phone" type="tel" autoComplete="off" />
      </div>
      <TextField control={control} name="email" label="Email" type="email" autoComplete="off" />
      <TextAreaField control={control} name="address" label="Address" rows={2} maxLength={300} />
      <TextAreaField control={control} name="notes" label="Notes" rows={3} maxLength={1000} hint="Payment terms, lead times, anything useful." />
      {formState.errors.root?.server?.message ? <Alert>{formState.errors.root.server.message}</Alert> : null}
      <div className="mt-1 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button
          type="submit"
          loading={create.isPending || update.isPending}
          disabled={Boolean(supplier) && !formState.isDirty}
        >
          {supplier ? 'Save changes' : 'Add supplier'}
        </Button>
      </div>
    </form>
  )
}

export function SupplierDialog({ state, onClose }: { state: SupplierDialogState; onClose(): void }) {
  const edit = state.mode === 'edit' ? state.supplier : undefined
  return (
    <Dialog
      open={state.mode !== 'closed'}
      onClose={onClose}
      title={edit ? `Edit ${edit.name}` : 'Add supplier'}
      description={edit ? 'Update their contact details.' : 'Someone you buy stock from.'}
    >
      {state.mode !== 'closed' ? <SupplierForm key={edit?.id ?? 'new'} supplier={edit} onDone={onClose} /> : null}
    </Dialog>
  )
}

export function DeleteSupplierDialog({ supplier, onClose }: { supplier: SupplierDto | null; onClose(): void }) {
  const remove = useDeleteSupplier()
  const inUse = isApiError(remove.error) && remove.error.code === 'IN_USE'
  const close = () => {
    remove.reset()
    onClose()
  }
  return (
    <Dialog open={Boolean(supplier)} onClose={close} title="Delete supplier?" description={supplier?.name}>
      {supplier ? (
        <div className="flex flex-col gap-4">
          {inUse ? (
            <Alert>
              {supplier.name} has purchase orders, so it can&apos;t be deleted. Their orders keep the supplier on record.
            </Alert>
          ) : remove.error ? (
            <Alert>{remove.error.message}</Alert>
          ) : (
            <p className="text-sm leading-relaxed text-ice">
              {supplier.purchaseCount > 0
                ? `${supplier.name} has ${supplier.purchaseCount} purchase ${supplier.purchaseCount === 1 ? 'order' : 'orders'}; suppliers with orders can't be deleted.`
                : `This removes ${supplier.name} for good. It has no purchase orders.`}
            </p>
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={close}>
              {inUse ? 'Close' : 'Cancel'}
            </Button>
            {!inUse ? (
              <Button variant="danger" loading={remove.isPending} onClick={() => remove.mutate(supplier.id, { onSuccess: close })}>
                Delete supplier
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
    </Dialog>
  )
}
