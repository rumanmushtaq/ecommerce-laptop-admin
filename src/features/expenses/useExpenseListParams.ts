'use client'

import { PAYMENT_METHODS, type PaymentMethod } from '@/shared'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef } from 'react'
import type { ExpenseFilters } from './useExpenses'

export const DEFAULT_SORT = 'date:desc'

export const SORT_OPTIONS = [
  { value: 'date:desc', label: 'Newest first' },
  { value: 'date:asc', label: 'Oldest first' },
  { value: 'amount:desc', label: 'Amount: high to low' },
  { value: 'amount:asc', label: 'Amount: low to high' },
  { value: 'title:asc', label: 'Title: A to Z' },
] as const

const DATE = /^\d{4}-\d{2}-\d{2}$/
const isDate = (v: string | null): v is string => v != null && DATE.test(v) && !Number.isNaN(Date.parse(v))

type Patch = Partial<Record<'q' | 'category' | 'payment' | 'from' | 'to' | 'sort', string | undefined>>

/**
 * Search and filters of the expense list, kept in the URL (?q=&category=&payment=&from=&to=&sort=)
 * so a reload, the back button or a shared link shows the same list. Unknown values are ignored.
 */
export function useExpenseListParams() {
  const search = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()

  const filters = useMemo<ExpenseFilters>(() => {
    const sort = search.get('sort')
    let from = isDate(search.get('from')) ? search.get('from')! : undefined
    let to = isDate(search.get('to')) ? search.get('to')! : undefined
    // A reversed range is read the way it was meant
    if (from && to && from > to) [from, to] = [to, from]
    const payment = search.get('payment')
    const category = search.get('category')?.trim()
    return {
      q: search.get('q')?.trim() || undefined,
      categoryId: category && category.length <= 40 ? category : undefined,
      paymentMethod: payment && (PAYMENT_METHODS as readonly string[]).includes(payment) ? (payment as PaymentMethod) : undefined,
      from,
      to,
      sort: sort && SORT_OPTIONS.some((o) => o.value === sort) ? sort : DEFAULT_SORT,
    }
  }, [search])

  // Two quick changes (From, then To) before the URL catches up: the second builds on the first
  const pending = useRef<string | null>(null)
  useEffect(() => {
    pending.current = null
  }, [search])

  const update = useCallback(
    (patch: Patch) => {
      const next = new URLSearchParams(pending.current ?? search.toString())
      for (const [key, value] of Object.entries(patch)) {
        if (value === undefined || value === '' || (key === 'sort' && value === DEFAULT_SORT)) next.delete(key)
        else next.set(key, value)
      }
      const qs = next.toString()
      pending.current = qs
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
    },
    [search, router, pathname],
  )

  /** Anything that narrows the list (sort doesn't) */
  const filtered = Boolean(filters.q || filters.categoryId || filters.paymentMethod || filters.from || filters.to)
  const clear = useCallback(() => {
    const sort = search.get('sort')
    router.replace(sort ? `${pathname}?sort=${encodeURIComponent(sort)}` : pathname, { scroll: false })
  }, [search, router, pathname])

  return { filters, update, filtered, clear }
}
