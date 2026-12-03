'use client'

import type {
  ExpenseCategoryDto,
  ExpenseDto,
  ExpenseInput,
  ExpensePage,
  PaymentMethod,
  RecurringExpenseDto,
  RecurringExpenseInput,
  RecurringRunResult,
  ExpenseCategoryInput,
} from '@/shared'
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient, type InfiniteData, type QueryClient } from '@tanstack/react-query'
import { nextPageParam, toQuery } from '@/features/inventory/cache'
import { apiFetch } from '@/lib/api'
import { downloadFile } from '@/lib/download'
import { karachiDay } from '@/lib/karachi'

export interface ExpenseFilters {
  q?: string
  from?: string
  to?: string
  categoryId?: string
  paymentMethod?: PaymentMethod
  sort?: string
}

const normal = (f: ExpenseFilters) => ({
  q: f.q ?? '',
  from: f.from ?? '',
  to: f.to ?? '',
  categoryId: f.categoryId ?? '',
  paymentMethod: f.paymentMethod ?? '',
  sort: f.sort ?? '',
})

export const expenseKeys = {
  all: ['expenses'] as const,
  lists: ['expenses', 'list'] as const,
  list: (f: ExpenseFilters) => ['expenses', 'list', normal(f)] as const,
  categories: ['expense-categories'] as const,
  recurring: ['recurring-expenses'] as const,
}

/** Dashboard and P&L read expenses: their caches go stale after any expense change. */
const REPORTS_KEY = ['reports'] as const

const PAGE_SIZE = 50
export const EXPENSES_STALE_TIME = 30_000

const listQuery = (f: ExpenseFilters) => ({
  q: f.q,
  from: f.from,
  to: f.to,
  categoryId: f.categoryId,
  paymentMethod: f.paymentMethod,
  sort: f.sort,
})

/** GET /expenses — server filtered, next pages appended on scroll; `totalAmount` is the sum of every match. */
export function useExpenseList(filters: ExpenseFilters, enabled = true) {
  return useInfiniteQuery({
    queryKey: expenseKeys.list(filters),
    queryFn: ({ pageParam, signal }) =>
      apiFetch<ExpensePage>(`/expenses${toQuery({ page: pageParam, pageSize: PAGE_SIZE, ...listQuery(filters) })}`, { signal }),
    initialPageParam: 1,
    getNextPageParam: nextPageParam,
    placeholderData: keepPreviousData,
    staleTime: EXPENSES_STALE_TIME,
    enabled,
  })
}

/** Does a row belong in a list with these filters? (Same rules as the API: q matches title, vendor, note.) */
export function matchesFilters(e: ExpenseDto, f: ReturnType<typeof normal>): boolean {
  if (f.categoryId && e.category.id !== f.categoryId) return false
  if (f.paymentMethod && e.paymentMethod !== f.paymentMethod) return false
  const day = e.date.slice(0, 10)
  if (f.from && day < f.from) return false
  if (f.to && day > f.to) return false
  if (f.q) {
    const needle = f.q.toLowerCase()
    if (![e.title, e.vendor, e.note].some((v) => v?.toLowerCase().includes(needle))) return false
  }
  return true
}

type ExpenseLists = InfiniteData<ExpensePage>

/**
 * Writes one changed expense into every cached list (each with its own filters): replaced in place, added at
 * the top, or dropped when it no longer matches; totals and the amount sum follow. Nothing refetches or blanks;
 * lists are only marked stale so the server's order applies the next time they mount.
 */
function writeExpense(qc: QueryClient, next: ExpenseDto | null, id: string) {
  for (const [key, data] of qc.getQueriesData<ExpenseLists>({ queryKey: expenseKeys.lists })) {
    if (!data || !Array.isArray(data.pages) || !data.pages.length) continue
    const filters = (key[2] ?? normal({})) as ReturnType<typeof normal>
    const before = data.pages.flatMap((p) => p.items).find((e) => e.id === id)
    const keep = next ? matchesFilters(next, filters) : false
    const countDelta = (keep ? 1 : 0) - (before ? 1 : 0)
    const amountDelta = (keep && next ? next.amount : 0) - (before?.amount ?? 0)
    const pages = data.pages.map((page) => ({
      ...page,
      items: before
        ? keep
          ? page.items.map((e) => (e.id === id ? next! : e))
          : page.items.filter((e) => e.id !== id)
        : page.items,
      total: Math.max(0, page.total + countDelta),
      totalAmount: page.totalAmount + amountDelta,
    }))
    if (!before && keep && next) pages[0] = { ...pages[0]!, items: [next, ...pages[0]!.items] }
    qc.setQueryData<ExpenseLists>(key, { ...data, pages })
  }
  void qc.invalidateQueries({ queryKey: expenseKeys.lists, refetchType: 'none' })
  void qc.invalidateQueries({ queryKey: REPORTS_KEY, refetchType: 'none' })
}

/** Keeps the "N expenses" count on the categories tab in step. */
function bumpCategory(qc: QueryClient, categoryId: string | undefined, delta: number) {
  if (!categoryId || !delta) return
  qc.setQueryData<{ items: ExpenseCategoryDto[] }>(expenseKeys.categories, (old) =>
    old ? { items: old.items.map((c) => (c.id === categoryId ? { ...c, expenseCount: Math.max(0, c.expenseCount + delta) } : c)) } : old,
  )
}

const findCached = (qc: QueryClient, id: string) =>
  qc
    .getQueriesData<ExpenseLists>({ queryKey: expenseKeys.lists })
    .flatMap(([, d]) => d?.pages?.flatMap((p) => p.items) ?? [])
    .find((e) => e.id === id)

/** Body for POST and PATCH /expenses (full replace; `receipt: null` removes the photo). */
export type ExpenseBody = ExpenseInput

export const SAVE_EXPENSE_KEY = ['expenses', 'save'] as const

export function useSaveExpense() {
  const qc = useQueryClient()
  return useMutation({
    mutationKey: SAVE_EXPENSE_KEY,
    mutationFn: ({ id, input }: { id?: string; input: ExpenseBody }) =>
      id
        ? apiFetch<ExpenseDto>(`/expenses/${encodeURIComponent(id)}`, { method: 'PATCH', json: input })
        : apiFetch<ExpenseDto>('/expenses', { method: 'POST', json: input }),
    onSuccess: (expense, { id }) => {
      const before = id ? findCached(qc, id) : undefined
      writeExpense(qc, expense, expense.id)
      if (!id) bumpCategory(qc, expense.category.id, 1)
      else if (before && before.category.id !== expense.category.id) {
        bumpCategory(qc, before.category.id, -1)
        bumpCategory(qc, expense.category.id, 1)
      }
    },
  })
}

export function useDeleteExpense() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (expense: ExpenseDto) => apiFetch<void>(`/expenses/${encodeURIComponent(expense.id)}`, { method: 'DELETE' }),
    onSuccess: (_void, expense) => {
      writeExpense(qc, null, expense.id)
      bumpCategory(qc, expense.category.id, -1)
    },
  })
}

/** GET /expenses/export.csv with the list's filters (no paging). */
export function useExportExpenses() {
  return useMutation({
    mutationFn: (filters: ExpenseFilters) =>
      downloadFile(`/expenses/export.csv${toQuery(listQuery(filters))}`, `expenses-${karachiDay()}.csv`),
  })
}

// ---------- Categories ----------

type CategoryList = { items: ExpenseCategoryDto[] }
const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name)

export function useExpenseCategories(enabled = true) {
  return useQuery({
    queryKey: expenseKeys.categories,
    queryFn: ({ signal }) => apiFetch<CategoryList>('/expense-categories', { signal }),
    staleTime: 60_000,
    placeholderData: keepPreviousData,
    enabled,
  })
}

/** A category was renamed or recoloured: expense and recurring rows on screen show the new look. */
function writeCategoryIntoRows(qc: QueryClient, c: ExpenseCategoryDto) {
  const look = { id: c.id, name: c.name, color: c.color }
  qc.setQueriesData<ExpenseLists>({ queryKey: expenseKeys.lists }, (old) =>
    old && Array.isArray(old.pages)
      ? { ...old, pages: old.pages.map((p) => ({ ...p, items: p.items.map((e) => (e.category.id === c.id ? { ...e, category: look } : e)) })) }
      : old,
  )
  qc.setQueryData<{ items: RecurringExpenseDto[] }>(expenseKeys.recurring, (old) =>
    old ? { items: old.items.map((r) => (r.category.id === c.id ? { ...r, category: look } : r)) } : old,
  )
}

export function useSaveExpenseCategory() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: Partial<ExpenseCategoryInput> }) =>
      id
        ? apiFetch<ExpenseCategoryDto>(`/expense-categories/${encodeURIComponent(id)}`, { method: 'PATCH', json: input })
        : apiFetch<ExpenseCategoryDto>('/expense-categories', { method: 'POST', json: input }),
    onSuccess: (category) => {
      qc.setQueryData<CategoryList>(expenseKeys.categories, (old) => ({
        items: [...(old?.items ?? []).filter((c) => c.id !== category.id), category].sort(byName),
      }))
      writeCategoryIntoRows(qc, category)
      void qc.invalidateQueries({ queryKey: REPORTS_KEY, refetchType: 'none' })
    },
  })
}

export function useDeleteExpenseCategory() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => apiFetch<void>(`/expense-categories/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    onSuccess: (_void, id) =>
      qc.setQueryData<CategoryList>(expenseKeys.categories, (old) => (old ? { items: old.items.filter((c) => c.id !== id) } : old)),
  })
}

// ---------- Recurring ----------

type RecurringList = { items: RecurringExpenseDto[] }

export function useRecurringExpenses(enabled = true) {
  return useQuery({
    queryKey: expenseKeys.recurring,
    queryFn: ({ signal }) => apiFetch<RecurringList>('/recurring-expenses', { signal }),
    staleTime: 60_000,
    placeholderData: keepPreviousData,
    enabled,
  })
}

function writeRecurring(qc: QueryClient, row: RecurringExpenseDto, before?: RecurringExpenseDto) {
  qc.setQueryData<RecurringList>(expenseKeys.recurring, (old) => {
    const items = old?.items ?? []
    return items.some((r) => r.id === row.id) ? { items: items.map((r) => (r.id === row.id ? row : r)) } : { items: [...items, row] }
  })
  const delta = (cat: string | undefined, n: number) =>
    cat &&
    qc.setQueryData<CategoryList>(expenseKeys.categories, (old) =>
      old ? { items: old.items.map((c) => (c.id === cat ? { ...c, recurringCount: Math.max(0, c.recurringCount + n) } : c)) } : old,
    )
  if (!before) delta(row.category.id, 1)
  else if (before.category.id !== row.category.id) {
    delta(before.category.id, -1)
    delta(row.category.id, 1)
  }
}

export function useSaveRecurring() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: Partial<RecurringExpenseInput> }) =>
      id
        ? apiFetch<RecurringExpenseDto>(`/recurring-expenses/${encodeURIComponent(id)}`, { method: 'PATCH', json: input })
        : apiFetch<RecurringExpenseDto>('/recurring-expenses', { method: 'POST', json: input }),
    onSuccess: (row, { id }) => {
      const before = id ? qc.getQueryData<RecurringList>(expenseKeys.recurring)?.items.find((r) => r.id === id) : undefined
      writeRecurring(qc, row, id ? (before ?? row) : undefined)
    },
  })
}

/** Active on/off switch: shown at once, put back if the API refuses. */
export function useToggleRecurring() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) =>
      apiFetch<RecurringExpenseDto>(`/recurring-expenses/${encodeURIComponent(id)}`, { method: 'PATCH', json: { active } }),
    onMutate: async ({ id, active }) => {
      await qc.cancelQueries({ queryKey: expenseKeys.recurring })
      const previous = qc.getQueryData<RecurringList>(expenseKeys.recurring)
      qc.setQueryData<RecurringList>(expenseKeys.recurring, (old) =>
        old ? { items: old.items.map((r) => (r.id === id ? { ...r, active } : r)) } : old,
      )
      return { previous }
    },
    onError: (_e, _v, context) => {
      if (context?.previous) qc.setQueryData(expenseKeys.recurring, context.previous)
    },
    onSuccess: (row) => writeRecurring(qc, row, row),
  })
}

export function useDeleteRecurring() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (row: RecurringExpenseDto) => apiFetch<void>(`/recurring-expenses/${encodeURIComponent(row.id)}`, { method: 'DELETE' }),
    onSuccess: (_void, row) => {
      qc.setQueryData<RecurringList>(expenseKeys.recurring, (old) => (old ? { items: old.items.filter((r) => r.id !== row.id) } : old))
      qc.setQueryData<CategoryList>(expenseKeys.categories, (old) =>
        old ? { items: old.items.map((c) => (c.id === row.category.id ? { ...c, recurringCount: Math.max(0, c.recurringCount - 1) } : c)) } : old,
      )
      // Expenses it already created keep their data but lose the "recurring" link
      void qc.invalidateQueries({ queryKey: expenseKeys.lists, refetchType: 'none' })
    },
  })
}

/** POST /recurring-expenses/run — adds whatever is due; lists refresh in the background (rows stay). */
export function useRunRecurring() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => apiFetch<RecurringRunResult>('/recurring-expenses/run', { method: 'POST' }),
    onSuccess: (result) => {
      void qc.invalidateQueries({ queryKey: expenseKeys.recurring })
      if (result.created.length) {
        void qc.invalidateQueries({ queryKey: expenseKeys.lists })
        void qc.invalidateQueries({ queryKey: expenseKeys.categories })
        void qc.invalidateQueries({ queryKey: REPORTS_KEY, refetchType: 'none' })
      }
    },
  })
}
