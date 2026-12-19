'use client'

import {
  can,
  formatPKR,
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHODS,
  recurringExpenseSchema,
  type RecurringExpenseDto,
  type RecurringExpenseInput,
  type RecurringRunResult,
} from '@/shared'
import { createColumnHelper } from '@tanstack/react-table'
import { clsx } from 'clsx'
import { CalendarClock, Pencil, Play, Plus, Repeat, Trash2 } from 'lucide-react'
import Link from 'next/link'
import { useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import type { z } from 'zod'
import { applyServerErrors } from '@/components/form/applyServerErrors'
import { MoneyField } from '@/components/form/MoneyField'
import { NumberField } from '@/components/form/NumberField'
import { SelectField } from '@/components/form/SelectField'
import { SwitchField } from '@/components/form/SwitchField'
import { TextField } from '@/components/form/TextField'
import { VirtualTable } from '@/components/table/VirtualTable'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { ForbiddenView } from '@/components/ui/Forbidden'
import { PageHeader } from '@/components/ui/PageHeader'
import { useMe } from '@/features/auth/useMe'
import { ConfirmDelete } from '@/features/catalog/ui'
import { ListError } from '@/features/inventory/ui'
import { isApiError } from '@/lib/api'
import { formatDay } from '@/lib/karachi'
import { CategoryChip, emptyNumbersResolver, ExpenseTabs } from './ui'
import { useDeleteRecurring, useExpenseCategories, useRecurringExpenses, useRunRecurring, useSaveRecurring, useToggleRecurring } from './useExpenses'

type RecurringParsed = z.output<typeof recurringExpenseSchema>
type DialogState = { mode: 'closed' } | { mode: 'create' } | { mode: 'edit'; row: RecurringExpenseDto }
const FIELDS = ['categoryId', 'title', 'amount', 'dayOfMonth', 'paymentMethod', 'active'] as const
const resolver = emptyNumbersResolver<RecurringExpenseInput, RecurringParsed>(recurringExpenseSchema, ['amount', 'dayOfMonth'])
const PAYMENT_OPTIONS = PAYMENT_METHODS.map((m) => ({ value: m, label: PAYMENT_METHOD_LABELS[m] }))
const col = createColumnHelper<RecurringExpenseDto>()

/** 1 → "1st", 22 → "22nd" */
export function ordinal(n: number) {
  const s = ['th', 'st', 'nd', 'rd'] as const
  const v = n % 100
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`
}

function RecurringForm({ row, onDone }: { row?: RecurringExpenseDto; onDone(): void }) {
  const save = useSaveRecurring()
  const categories = useExpenseCategories()
  const { control, handleSubmit, setError, formState, watch } = useForm<RecurringExpenseInput, unknown, RecurringParsed>({
    resolver,
    defaultValues: {
      categoryId: row?.category.id ?? '',
      title: row?.title ?? '',
      amount: row?.amount ?? (undefined as unknown as number),
      dayOfMonth: row?.dayOfMonth ?? (undefined as unknown as number),
      paymentMethod: row?.paymentMethod ?? 'BANK_TRANSFER',
      active: row?.active ?? true,
    },
  })
  const day = watch('dayOfMonth')
  const options = [
    { value: '', label: categories.isPending ? 'Loading categories…' : 'Choose a category' },
    ...(categories.data?.items ?? []).map((c) => ({ value: c.id, label: c.name })),
  ]

  const onSubmit = handleSubmit((values) => {
    const input: Partial<RecurringExpenseInput> = row
      ? Object.fromEntries(Object.entries(values).filter(([k]) => formState.dirtyFields[k as keyof RecurringExpenseInput]))
      : values
    if (row && !Object.keys(input).length) return onDone()
    return save.mutateAsync({ id: row?.id, input }).then(onDone, (error: unknown) => applyServerErrors(error, setError, FIELDS))
  })

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <TextField control={control} name="title" label="Title" placeholder="e.g. Shop rent" autoComplete="off" autoFocus />
      <div className="grid gap-4 sm:grid-cols-2">
        <MoneyField control={control} name="amount" label="Amount each month" />
        <NumberField
          control={control}
          name="dayOfMonth"
          label="Day of the month"
          min={1}
          max={31}
          hint={typeof day === 'number' && day >= 29 && day <= 31 ? 'Short months use their last day.' : 'Added on this day every month.'}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField control={control} name="categoryId" label="Category" options={options} />
        <SelectField control={control} name="paymentMethod" label="Paid by" options={PAYMENT_OPTIONS} />
      </div>
      <SwitchField control={control} name="active" label="Active" description="Paused rows add nothing until switched back on." />
      {formState.errors.root?.server?.message ? <Alert>{formState.errors.root.server.message}</Alert> : null}
      <div className="mt-1 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" loading={save.isPending} disabled={Boolean(row) && !formState.isDirty}>
          {row ? 'Save changes' : 'Add recurring expense'}
        </Button>
      </div>
    </form>
  )
}

function ActiveSwitch({ row, disabled }: { row: RecurringExpenseDto; disabled: boolean }) {
  const toggle = useToggleRecurring()
  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        role="switch"
        aria-checked={row.active}
        aria-label={`Active: ${row.title}`}
        disabled={disabled || toggle.isPending}
        onClick={() => toggle.mutate({ id: row.id, active: !row.active })}
        className={clsx(
          'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50',
          row.active ? 'border-ember/60 bg-ember' : 'border-white/15 bg-steel',
        )}
      >
        <span
          aria-hidden
          className={clsx(
            'inline-block size-[18px] rounded-full bg-bone shadow transition-transform duration-150',
            row.active ? 'translate-x-[21px]' : 'translate-x-[2px]',
          )}
        />
      </button>
      {toggle.isError ? (
        <span role="alert" className="text-[12px] text-plasma">
          {toggle.error.message}
        </span>
      ) : null}
    </span>
  )
}

function RunResult({ result, onClose }: { result: RecurringRunResult | null; onClose(): void }) {
  const created = result?.created ?? []
  return (
    <Dialog
      open={Boolean(result)}
      onClose={onClose}
      title={created.length ? `Added ${created.length} ${created.length === 1 ? 'expense' : 'expenses'}` : 'Nothing was due'}
      description={
        created.length
          ? 'These recurring expenses were due this month and are now in the expense list.'
          : 'Every active recurring expense has already been added this month, or its day hasn’t come yet.'
      }
    >
      <div className="flex flex-col gap-4">
        {created.length ? (
          <ul aria-label="Expenses added" className="divide-y divide-white/[0.06] rounded-xl border border-white/[0.08] bg-coal">
            {created.map((c) => (
              <li key={c.expenseId} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                <span className="min-w-0">
                  <span className="block truncate font-medium text-bone">{c.title}</span>
                  <span className="block text-[12px] text-mist">{formatDay(c.date)}</span>
                </span>
                <span className="font-medium text-bone tabular-nums">{formatPKR(c.amount)}</span>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          {created.length ? (
            <Link
              href="/expenses"
              className="inline-flex h-10 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] px-4 text-sm font-medium hover:bg-white/[0.08]"
            >
              View expenses
            </Link>
          ) : null}
          <Button onClick={onClose}>Done</Button>
        </div>
      </div>
    </Dialog>
  )
}

export function RecurringPage() {
  const { data: me } = useMe()
  const allowed = me ? can(me.role, 'expenses.view') : false
  const canEdit = me ? can(me.role, 'expenses.edit') : false
  const list = useRecurringExpenses(allowed)
  const run = useRunRecurring()
  const remove = useDeleteRecurring()
  const [dialog, setDialog] = useState<DialogState>({ mode: 'closed' })
  const [deleting, setDeleting] = useState<RecurringExpenseDto | null>(null)
  const [result, setResult] = useState<RecurringRunResult | null>(null)
  const rows = useMemo(() => list.data?.items ?? [], [list.data])
  const monthly = rows.filter((r) => r.active).reduce((s, r) => s + r.amount, 0)

  const columns = useMemo(
    () => [
      col.accessor('title', {
        header: 'Expense',
        meta: { width: 'minmax(220px, 1.5fr)' },
        cell: (info) => {
          const r = info.row.original
          return (
            <span className="flex min-w-0 flex-col gap-1">
              <span className={clsx('truncate font-medium', r.active ? 'text-bone' : 'text-mist')}>{r.title}</span>
              <CategoryChip name={r.category.name} color={r.category.color} className="self-start" />
            </span>
          )
        },
      }),
      col.accessor('amount', {
        header: 'Amount',
        meta: { width: '130px', align: 'right' },
        cell: (info) => <span className="font-medium text-bone tabular-nums">{formatPKR(info.getValue())}</span>,
      }),
      col.accessor('dayOfMonth', {
        header: 'Every month',
        meta: { width: '120px' },
        cell: (info) => <span className="text-[13px] text-ice">on the {ordinal(info.getValue())}</span>,
      }),
      col.accessor('paymentMethod', {
        header: 'Paid by',
        enableSorting: false,
        meta: { width: '124px' },
        cell: (info) => <span className="text-[13px] text-ice">{PAYMENT_METHOD_LABELS[info.getValue()]}</span>,
      }),
      col.accessor('nextRunOn', {
        header: 'Next run',
        meta: { width: '128px' },
        cell: (info) => {
          const v = info.getValue()
          return v ? (
            <span data-testid="next-run" className="text-[13px] text-bone tabular-nums">
              {formatDay(v)}
            </span>
          ) : (
            <span data-testid="next-run" className="text-[13px] text-mist">
              Paused
            </span>
          )
        },
      }),
      // The last expense really added; a rule made after its day counts as done (lastRunOn) without adding one
      col.accessor('lastAddedOn', {
        header: 'Last added',
        meta: { width: '124px' },
        cell: (info) => {
          const v = info.getValue()
          return <span className="text-[13px] text-mist tabular-nums">{v ? formatDay(v) : 'Not yet'}</span>
        },
      }),
      col.accessor('active', {
        header: 'Active',
        enableSorting: false,
        meta: { width: '90px' },
        cell: (info) => <ActiveSwitch row={info.row.original} disabled={!canEdit} />,
      }),
      ...(canEdit
        ? [
            col.display({
              id: 'actions',
              header: 'Actions',
              meta: { width: '96px', align: 'right', label: 'Actions' },
              cell: (info) => {
                const r = info.row.original
                return (
                  <span className="flex justify-end gap-1">
                    <button
                      type="button"
                      aria-label={`Edit ${r.title}`}
                      onClick={() => setDialog({ mode: 'edit', row: r })}
                      className="grid size-8 place-items-center rounded-lg text-mist transition-colors hover:bg-white/[0.06] hover:text-bone"
                    >
                      <Pencil aria-hidden className="size-4" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${r.title}`}
                      onClick={() => setDeleting(r)}
                      className="grid size-8 place-items-center rounded-lg text-mist transition-colors hover:bg-plasma/10 hover:text-plasma"
                    >
                      <Trash2 aria-hidden className="size-4" />
                    </button>
                  </span>
                )
              },
            }),
          ]
        : []),
    ],
    [canEdit],
  )

  if (!me) return null
  if (!allowed || (isApiError(list.error) && list.error.status === 403)) return <ForbiddenView />

  const edit = dialog.mode === 'edit' ? dialog.row : undefined

  return (
    <div className="flex w-full flex-col gap-5">
      <PageHeader
        eyebrow="Money"
        title="Recurring expenses"
        description={
          list.data
            ? `${rows.filter((r) => r.active).length} active · ${formatPKR(monthly)} a month. Added automatically every morning.`
            : 'Rent, salaries and bills that repeat every month.'
        }
        actions={
          canEdit ? (
            <>
              <Button
                variant="secondary"
                icon={<Play aria-hidden className="size-4" />}
                loading={run.isPending}
                onClick={() => run.mutate(undefined, { onSuccess: setResult })}
              >
                Run now
              </Button>
              <Button icon={<Plus aria-hidden className="size-4" />} onClick={() => setDialog({ mode: 'create' })}>
                Add recurring
              </Button>
            </>
          ) : null
        }
      />
      <ExpenseTabs />
      {run.error ? <Alert>{run.error.message}</Alert> : null}
      {list.isError && !rows.length ? <ListError message={list.error.message} onRetry={() => void list.refetch()} /> : null}
      <VirtualTable
        caption="Recurring expenses"
        columns={columns}
        data={rows}
        loading={list.isPending}
        fetching={list.isFetching}
        getRowId={(r) => r.id}
        rowHeight={68}
        minWidth={1020}
        height="calc(100dvh - 300px)"
        emptyState={
          <>
            <Repeat aria-hidden className="size-7 text-mist" />
            <p className="mt-3 text-sm font-medium">No recurring expenses</p>
            <p className="mt-1 text-[13px] text-mist">Add rent or salaries once and they are added to your expenses every month.</p>
          </>
        }
      />

      <Dialog
        open={dialog.mode !== 'closed'}
        onClose={() => setDialog({ mode: 'closed' })}
        title={edit ? `Edit ${edit.title}` : 'New recurring expense'}
        description={edit ? undefined : 'Added to your expenses on the same day every month.'}
      >
        {dialog.mode !== 'closed' ? <RecurringForm key={edit?.id ?? 'new'} row={edit} onDone={() => setDialog({ mode: 'closed' })} /> : null}
      </Dialog>

      <ConfirmDelete
        open={Boolean(deleting)}
        title="Delete recurring expense?"
        body={
          deleting ? (
            <>
              <span className="font-medium text-bone">{deleting.title}</span> stops being added. Expenses it already added stay in the list.
            </>
          ) : null
        }
        confirmLabel="Delete"
        inUseMessage="This recurring expense can't be deleted."
        onConfirm={() => remove.mutateAsync(deleting!)}
        onClose={() => setDeleting(null)}
      />

      <RunResult result={result} onClose={() => setResult(null)} />
      <p className="flex items-center gap-2 text-[12px] text-mist">
        <CalendarClock aria-hidden className="size-3.5" /> Days and months follow Pakistan time.
      </p>
    </div>
  )
}
