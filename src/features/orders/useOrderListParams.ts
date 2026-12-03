'use client'

import { ORDER_STATUSES, PAYMENT_STATUSES, type OrderStatus, type PaymentStatus } from '@/shared'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef } from 'react'
import type { OrderFilters } from './useOrders'

export const DEFAULT_SORT = 'createdAt:desc'

export const SORT_OPTIONS = [
  { value: 'createdAt:desc', label: 'Newest first' },
  { value: 'createdAt:asc', label: 'Oldest first' },
  { value: 'total:desc', label: 'Total: high to low' },
  { value: 'total:asc', label: 'Total: low to high' },
  { value: 'number:desc', label: 'Number: high to low' },
] as const

const DATE = /^\d{4}-\d{2}-\d{2}$/
const isDate = (v: string | null): v is string => v != null && DATE.test(v) && !Number.isNaN(Date.parse(v))
const oneOf = <T extends string>(list: readonly T[], v: string | null): T | undefined =>
  v != null && (list as readonly string[]).includes(v) ? (v as T) : undefined

type Patch = Partial<Record<'q' | 'status' | 'payment' | 'from' | 'to' | 'hasReturn' | 'sort', string | boolean | undefined>>

/**
 * Search, tab and filters of the order list, kept in the URL (?status=&q=&payment=&from=&to=&hasReturn=1&sort=)
 * so a reload, the back button or a shared link shows the same list. Unknown values are ignored.
 */
export function useOrderListParams() {
  const search = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()

  const filters = useMemo<OrderFilters>(() => {
    const sort = search.get('sort')
    let from = isDate(search.get('from')) ? search.get('from')! : undefined
    let to = isDate(search.get('to')) ? search.get('to')! : undefined
    // A reversed range is read the way it was meant
    if (from && to && from > to) [from, to] = [to, from]
    return {
      q: search.get('q')?.trim() || undefined,
      status: oneOf<OrderStatus>(ORDER_STATUSES, search.get('status')),
      paymentStatus: oneOf<PaymentStatus>(PAYMENT_STATUSES, search.get('payment')),
      from,
      to,
      hasReturn: search.get('hasReturn') === '1' || search.get('hasReturn') === 'true' || undefined,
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
        if (value === undefined || value === '' || value === false || (key === 'sort' && value === DEFAULT_SORT)) next.delete(key)
        else next.set(key, value === true ? '1' : String(value))
      }
      const qs = next.toString()
      pending.current = qs
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
    },
    [search, router, pathname],
  )

  /** Filters other than the status tab and sort ("Clear filters" keeps those two) */
  const filtered = Boolean(filters.q || filters.paymentStatus || filters.from || filters.to || filters.hasReturn)
  const clear = useCallback(() => {
    const next = new URLSearchParams()
    for (const key of ['status', 'sort']) {
      const value = search.get(key)
      if (value) next.set(key, value)
    }
    const qs = next.toString()
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
  }, [search, router, pathname])

  return { filters, update, filtered, clear }
}
