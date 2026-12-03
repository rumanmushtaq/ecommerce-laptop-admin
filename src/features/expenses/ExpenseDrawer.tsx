'use client'

import { expenseSchema, PAYMENT_METHOD_LABELS, PAYMENT_METHODS, type ExpenseDto, type ExpenseInput } from '@/shared'
import { useIsMutating } from '@tanstack/react-query'
import { Repeat, Trash2 } from 'lucide-react'
import { Controller, useForm } from 'react-hook-form'
import type { z } from 'zod'
import { applyServerErrors } from '@/components/form/applyServerErrors'
import { DateOnlyField } from '@/components/form/DateOnlyField'
import { MoneyField } from '@/components/form/MoneyField'
import { SelectField } from '@/components/form/SelectField'
import { TextAreaField } from '@/components/form/TextAreaField'
import { TextField } from '@/components/form/TextField'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { ImageUpload } from '@/components/upload/ImageUpload'
import { Drawer } from '@/features/inventory/Drawer'
import { formatDateTime } from '@/lib/format'
import { addDays, karachiDay } from '@/lib/karachi'
import { emptyNumbersResolver } from './ui'
import { SAVE_EXPENSE_KEY, useExpenseCategories, useSaveExpense } from './useExpenses'

type ExpenseParsed = z.output<typeof expenseSchema>
const FIELDS = ['categoryId', 'title', 'amount', 'date', 'paymentMethod', 'vendor', 'note', 'receipt'] as const
const resolver = emptyNumbersResolver<ExpenseInput, ExpenseParsed>(expenseSchema, ['amount'])
const PAYMENT_OPTIONS = PAYMENT_METHODS.map((m) => ({ value: m, label: PAYMENT_METHOD_LABELS[m] }))

export type ExpenseDrawerState = { mode: 'closed' } | { mode: 'create' } | { mode: 'edit'; expense: ExpenseDto }

const toValues = (e?: ExpenseDto, defaults?: { categoryId?: string }): ExpenseInput => ({
  categoryId: e?.category.id ?? defaults?.categoryId ?? '',
  title: e?.title ?? '',
  amount: e?.amount ?? (undefined as unknown as number),
  date: e?.date.slice(0, 10) ?? karachiDay(),
  paymentMethod: e?.paymentMethod ?? 'CASH',
  vendor: e?.vendor ?? '',
  note: e?.note ?? '',
  receipt: e?.receipt ? { url: e.receipt.url, ...(e.receipt.publicId ? { publicId: e.receipt.publicId } : {}) } : null,
})

const FORM_ID = 'expense-form'

function ExpenseForm({ expense, defaultCategoryId, onDone }: { expense?: ExpenseDto; defaultCategoryId?: string; onDone(): void }) {
  const save = useSaveExpense()
  const categories = useExpenseCategories()
  const { control, handleSubmit, setError, formState } = useForm<ExpenseInput, unknown, ExpenseParsed>({
    resolver,
    defaultValues: toValues(expense, { categoryId: defaultCategoryId }),
  })

  const options = [
    { value: '', label: categories.isPending ? 'Loading categories…' : 'Choose a category' },
    ...(categories.data?.items ?? []).map((c) => ({ value: c.id, label: c.name })),
  ]

  const onSubmit = handleSubmit((values) => {
    // Full replace: an emptied vendor or note goes as '' and a removed photo as null
    const input: ExpenseInput = { ...values, vendor: values.vendor ?? '', note: values.note ?? '', receipt: values.receipt ?? null }
    return save
      .mutateAsync({ id: expense?.id, input })
      .then(onDone, (error: unknown) => applyServerErrors(error, setError, FIELDS))
  })

  return (
    <form id={FORM_ID} onSubmit={onSubmit} noValidate className="flex flex-col gap-4 pb-2">
      <TextField control={control} name="title" label="What was it for" placeholder="e.g. Shop rent for December" autoComplete="off" autoFocus />
      <div className="grid gap-4 sm:grid-cols-2">
        <MoneyField control={control} name="amount" label="Amount" />
        <DateOnlyField control={control} name="date" label="Date" max={addDays(karachiDay(), 1)} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField control={control} name="categoryId" label="Category" options={options} />
        <SelectField control={control} name="paymentMethod" label="Paid by" options={PAYMENT_OPTIONS} />
      </div>
      <TextField control={control} name="vendor" label="Paid to (optional)" placeholder="Landlord, K-Electric, TCS…" autoComplete="off" />
      <TextAreaField control={control} name="note" label="Note (optional)" rows={3} maxLength={1000} />
      <Controller
        control={control}
        name="receipt"
        render={({ field, fieldState }) => (
          <ImageUpload folder="receipts" label="Receipt photo" value={field.value} onChange={field.onChange} error={fieldState.error?.message} />
        )}
      />
      {formState.errors.root?.server?.message ? <Alert>{formState.errors.root.server.message}</Alert> : null}
      {expense ? (
        <p className="text-[12px] text-mist">
          {expense.recurringId ? (
            <span className="mr-1 inline-flex items-center gap-1 text-ice">
              <Repeat aria-hidden className="size-3" /> Added by a recurring expense.
            </span>
          ) : null}
          {expense.createdBy ? `Added by ${expense.createdBy.name}` : 'Added automatically'} · {formatDateTime(expense.createdAt)}
        </p>
      ) : null}
    </form>
  )
}

export function ExpenseDrawer({
  state,
  defaultCategoryId,
  onClose,
  onDelete,
}: {
  state: ExpenseDrawerState
  defaultCategoryId?: string
  onClose(): void
  onDelete(expense: ExpenseDto): void
}) {
  const edit = state.mode === 'edit' ? state.expense : undefined
  const saving = useIsMutating({ mutationKey: SAVE_EXPENSE_KEY }) > 0
  return (
    <Drawer
      open={state.mode !== 'closed'}
      onClose={onClose}
      title={edit ? 'Edit expense' : 'Add expense'}
      description={edit ? edit.title : 'Rent, salaries, bills, courier charges — anything the business paid for.'}
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
          {edit ? (
            <Button
              variant="ghost"
              className="hover:text-plasma sm:mr-auto"
              icon={<Trash2 aria-hidden className="size-4" />}
              onClick={() => onDelete(edit)}
            >
              Delete
            </Button>
          ) : (
            <span className="sm:mr-auto" />
          )}
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={FORM_ID} loading={saving}>
            {edit ? 'Save changes' : 'Add expense'}
          </Button>
        </div>
      }
    >
      {state.mode !== 'closed' ? (
        <ExpenseForm key={edit?.id ?? 'new'} expense={edit} defaultCategoryId={defaultCategoryId} onDone={onClose} />
      ) : null}
    </Drawer>
  )
}
