'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { can, expenseCategorySchema, type ExpenseCategoryDto, type ExpenseCategoryInput } from '@/shared'
import { createColumnHelper } from '@tanstack/react-table'
import { FolderTree, Pencil, Plus, Trash2 } from 'lucide-react'
import Link from 'next/link'
import { useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import type { z } from 'zod'
import { applyServerErrors } from '@/components/form/applyServerErrors'
import { ColorField } from '@/components/form/ColorField'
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
import { CategoryChip, ExpenseTabs } from './ui'
import { useDeleteExpenseCategory, useExpenseCategories, useSaveExpenseCategory } from './useExpenses'

type CategoryParsed = z.output<typeof expenseCategorySchema>
type DialogState = { mode: 'closed' } | { mode: 'create' } | { mode: 'edit'; category: ExpenseCategoryDto }
const col = createColumnHelper<ExpenseCategoryDto>()

function CategoryForm({ category, onDone }: { category?: ExpenseCategoryDto; onDone(): void }) {
  const save = useSaveExpenseCategory()
  const { control, handleSubmit, setError, formState } = useForm<ExpenseCategoryInput, unknown, CategoryParsed>({
    resolver: zodResolver(expenseCategorySchema),
    defaultValues: { name: category?.name ?? '', color: category?.color ?? '#ff7a1a' },
  })

  const onSubmit = handleSubmit((values) => {
    // PATCH sends only what changed
    const input: Partial<ExpenseCategoryInput> = category
      ? Object.fromEntries(Object.entries(values).filter(([k]) => formState.dirtyFields[k as keyof ExpenseCategoryInput]))
      : values
    if (category && !Object.keys(input).length) return onDone()
    return save
      .mutateAsync({ id: category?.id, input })
      .then(onDone, (error: unknown) => applyServerErrors(error, setError, ['name', 'color'], { NAME_TAKEN: 'name' }))
  })

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <TextField control={control} name="name" label="Name" placeholder="e.g. Rent" autoComplete="off" autoFocus />
      <ColorField control={control} name="color" label="Colour" hint="Used for the chip and the report breakdown." />
      {formState.errors.root?.server?.message ? <Alert>{formState.errors.root.server.message}</Alert> : null}
      <div className="mt-1 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" loading={save.isPending} disabled={Boolean(category) && !formState.isDirty}>
          {category ? 'Save changes' : 'Add category'}
        </Button>
      </div>
    </form>
  )
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

export function CategoriesPage() {
  const { data: me } = useMe()
  const allowed = me ? can(me.role, 'expenses.view') : false
  const canEdit = me ? can(me.role, 'expenses.edit') : false
  const list = useExpenseCategories(allowed)
  const remove = useDeleteExpenseCategory()
  const [dialog, setDialog] = useState<DialogState>({ mode: 'closed' })
  const [deleting, setDeleting] = useState<ExpenseCategoryDto | null>(null)
  const rows = useMemo(() => list.data?.items ?? [], [list.data])

  const columns = useMemo(
    () => [
      col.accessor('name', {
        header: 'Category',
        meta: { width: 'minmax(200px, 1.4fr)' },
        cell: (info) => <CategoryChip name={info.getValue()} color={info.row.original.color} />,
      }),
      col.accessor('color', {
        header: 'Colour',
        enableSorting: false,
        meta: { width: '120px' },
        cell: (info) => <span className="font-mono text-[12.5px] text-mist uppercase">{info.getValue()}</span>,
      }),
      col.accessor('expenseCount', {
        header: 'Expenses',
        meta: { width: '120px', align: 'right' },
        cell: (info) => {
          const n = info.getValue()
          return n ? (
            <Link
              href={`/expenses?category=${encodeURIComponent(info.row.original.id)}`}
              className="text-ice tabular-nums hover:text-ember"
              aria-label={`${plural(n, 'expense', 'expenses')} in ${info.row.original.name}`}
            >
              {n}
            </Link>
          ) : (
            <span className="text-mist tabular-nums">0</span>
          )
        },
      }),
      col.accessor('recurringCount', {
        header: 'Recurring',
        meta: { width: '110px', align: 'right' },
        cell: (info) => <span className="text-ice tabular-nums">{info.getValue()}</span>,
      }),
      ...(canEdit
        ? [
            col.display({
              id: 'actions',
              header: 'Actions',
              meta: { width: '96px', align: 'right', label: 'Actions' },
              cell: (info) => {
                const c = info.row.original
                return (
                  <span className="flex justify-end gap-1">
                    <button
                      type="button"
                      aria-label={`Edit ${c.name}`}
                      onClick={() => setDialog({ mode: 'edit', category: c })}
                      className="grid size-8 place-items-center rounded-lg text-mist transition-colors hover:bg-white/[0.06] hover:text-bone"
                    >
                      <Pencil aria-hidden className="size-4" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${c.name}`}
                      onClick={() => setDeleting(c)}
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

  const used = deleting ? deleting.expenseCount + deleting.recurringCount : 0
  const edit = dialog.mode === 'edit' ? dialog.category : undefined

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-5">
      <PageHeader
        eyebrow="Money"
        title="Expense categories"
        description={list.data ? plural(rows.length, 'category', 'categories') : 'Group expenses for the profit report.'}
        actions={
          canEdit ? (
            <Button icon={<Plus aria-hidden className="size-4" />} onClick={() => setDialog({ mode: 'create' })}>
              Add category
            </Button>
          ) : null
        }
      />
      <ExpenseTabs />
      {list.isError && !rows.length ? <ListError message={list.error.message} onRetry={() => void list.refetch()} /> : null}
      <VirtualTable
        caption="Expense categories"
        columns={columns}
        data={rows}
        loading={list.isPending}
        fetching={list.isFetching}
        getRowId={(c) => c.id}
        rowHeight={56}
        minWidth={680}
        height="calc(100dvh - 300px)"
        emptyState={
          <>
            <FolderTree aria-hidden className="size-7 text-mist" />
            <p className="mt-3 text-sm font-medium">No categories yet</p>
            <p className="mt-1 text-[13px] text-mist">Add one like Rent, Salaries or Utilities before adding expenses.</p>
          </>
        }
      />

      <Dialog
        open={dialog.mode !== 'closed'}
        onClose={() => setDialog({ mode: 'closed' })}
        title={edit ? `Edit ${edit.name}` : 'New expense category'}
        description={edit ? `${plural(edit.expenseCount, 'expense uses', 'expenses use')} it.` : 'A group like Rent, Salaries or Marketing.'}
      >
        {dialog.mode !== 'closed' ? <CategoryForm key={edit?.id ?? 'new'} category={edit} onDone={() => setDialog({ mode: 'closed' })} /> : null}
      </Dialog>

      <ConfirmDelete
        open={Boolean(deleting)}
        title="Delete category?"
        body={
          deleting ? (
            used ? (
              <>
                <span className="font-medium text-bone">{deleting.name}</span> has {plural(deleting.expenseCount, 'expense', 'expenses')} and{' '}
                {plural(deleting.recurringCount, 'recurring expense', 'recurring expenses')}. Move them to another category first.
              </>
            ) : (
              <>
                This removes <span className="font-medium text-bone">{deleting.name}</span> for good. Nothing uses it.
              </>
            )
          ) : null
        }
        confirmLabel="Delete category"
        inUseMessage={`${deleting?.name ?? 'This category'} still has expenses or recurring expenses, so it can't be deleted. Move them to another category first.`}
        onConfirm={() => remove.mutateAsync(deleting!.id)}
        onClose={() => setDeleting(null)}
      />
    </div>
  )
}
