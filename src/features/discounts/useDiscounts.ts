'use client'

import type { DiscountCodeDto, DiscountCodeInput, DiscountState, Page } from '@/shared'
import { keepPreviousData, useInfiniteQuery, useMutation, useQueryClient, type InfiniteData, type QueryClient } from '@tanstack/react-query'
import { nextPageParam, toQuery } from '@/features/inventory/cache'
import { apiFetch } from '@/lib/api'

/** GET /discounts answers a page plus how many codes sit in each state (for the tabs). */
export type DiscountPage = Page<DiscountCodeDto> & { counts?: Partial<Record<DiscountState, number>> }

/** `''` = every state (the "All" tab) */
export interface DiscountFilters {
  q: string
  state: DiscountState | ''
}

export const discountKeys = {
  all: ['discounts'] as const,
  lists: ['discounts', 'list'] as const,
  list: (f: DiscountFilters) => ['discounts', 'list', { q: f.q, state: f.state }] as const,
}

const PAGE_SIZE = 50

export function useDiscountList(filters: DiscountFilters, enabled = true) {
  return useInfiniteQuery({
    queryKey: discountKeys.list(filters),
    queryFn: ({ pageParam, signal }) =>
      apiFetch<DiscountPage>(
        `/discounts${toQuery({ page: pageParam, pageSize: PAGE_SIZE, q: filters.q.toUpperCase(), state: filters.state })}`,
        { signal },
      ),
    initialPageParam: 1,
    getNextPageParam: nextPageParam,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    enabled,
  })
}

type Lists = InfiniteData<DiscountPage>

const matchesQuery = (d: DiscountCodeDto, q: string | undefined) => !q || d.code.includes(q.toUpperCase())

/**
 * Writes a created, changed or removed code into every cached list so the table never blanks or jumps:
 * lists whose tab (state) and search match keep or gain the row, the others drop it, and the tab counts
 * move with it. The lists are marked stale so the server's order and numbers apply on the next fetch.
 */
export function putDiscount(qc: QueryClient, next: DiscountCodeDto | null, previous: DiscountCodeDto | null) {
  for (const [key, data] of qc.getQueriesData<Lists>({ queryKey: discountKeys.lists })) {
    if (!data || !Array.isArray(data.pages) || !data.pages.length) continue
    const filter = (key[2] ?? {}) as Partial<DiscountFilters>
    const inSearch = (d: DiscountCodeDto | null): d is DiscountCodeDto => Boolean(d) && matchesQuery(d!, filter.q)
    const shows = (d: DiscountCodeDto | null): d is DiscountCodeDto => inSearch(d) && (!filter.state || d.state === filter.state)
    const id = (next ?? previous)!.id
    const had = data.pages.some((p) => p.items.some((r) => r.id === id))
    const keep = shows(next)
    const pages = data.pages.map((page, i) => {
      let counts = page.counts
      if (counts && i === 0) {
        counts = { ...counts }
        if (inSearch(previous)) counts[previous.state] = Math.max(0, (counts[previous.state] ?? 0) - 1)
        if (inSearch(next)) counts[next.state] = (counts[next.state] ?? 0) + 1
      }
      const items = keep ? page.items.map((r) => (r.id === id ? next! : r)) : page.items.filter((r) => r.id !== id)
      const total = !keep && had ? Math.max(0, page.total - 1) : keep && !had ? page.total + 1 : page.total
      return { ...page, counts, items, total }
    })
    // A new (or newly matching) row goes on top of the first page
    if (keep && !had) pages[0] = { ...pages[0]!, items: [next!, ...pages[0]!.items] }
    qc.setQueryData<Lists>(key, { ...data, pages })
  }
  void qc.invalidateQueries({ queryKey: discountKeys.lists, refetchType: 'none' })
}

/** The PATCH body for a code as it stands (the API takes the whole schema on PATCH). */
export const toDiscountBody = (d: DiscountCodeDto): DiscountCodeInput => ({
  code: d.code,
  type: d.type,
  value: d.value,
  minSubtotal: d.minSubtotal,
  maxUses: d.maxUses,
  startsAt: d.startsAt,
  endsAt: d.endsAt,
  active: d.active,
})

export function useCreateDiscount() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: DiscountCodeInput) => apiFetch<DiscountCodeDto>('/discounts', { method: 'POST', json: input }),
    onSuccess: (created) => putDiscount(qc, created, null),
  })
}

export function useUpdateDiscount() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: DiscountCodeInput; previous: DiscountCodeDto }) =>
      apiFetch<DiscountCodeDto>(`/discounts/${encodeURIComponent(id)}`, { method: 'PATCH', json: input }),
    onSuccess: (updated, { previous }) => putDiscount(qc, updated, previous),
  })
}

export function useDeleteDiscount() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (d: DiscountCodeDto) => apiFetch<void>(`/discounts/${encodeURIComponent(d.id)}`, { method: 'DELETE' }),
    onSuccess: (_void, d) => putDiscount(qc, null, d),
  })
}
