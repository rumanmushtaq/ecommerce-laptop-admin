'use client'

import type { OrderDetail, Page, ReturnDto, ReturnStatus, returnDecisionSchema, returnReceiveSchema, returnRefundSchema } from '@/shared'
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient, type InfiniteData, type QueryClient } from '@tanstack/react-query'
import type { z } from 'zod'
import { nextPageParam, toQuery } from '@/features/inventory/cache'
import { invalidateStock } from '@/features/inventory/useInventory'
import { apiFetch } from '@/lib/api'
import { searchTerm } from '@/features/customers/contact'

/** GET /returns answers a page plus how many returns sit in each status (for the tabs). */
export type ReturnPage = Page<ReturnDto> & { counts?: Partial<Record<ReturnStatus, number>> }

/** `''` = every status (the "All" tab) */
export interface ReturnFilters {
  q: string
  status: ReturnStatus | ''
}

export const returnKeys = {
  all: ['returns'] as const,
  lists: ['returns', 'list'] as const,
  list: (f: ReturnFilters) => ['returns', 'list', { q: f.q, status: f.status }] as const,
  detail: (id: string) => ['returns', 'detail', id] as const,
  /** Order events behind the return timeline (own key: the orders module owns ['orders', …]) */
  orderEvents: (orderId: string) => ['returns', 'order-events', orderId] as const,
}

const PAGE_SIZE = 50

export function useReturnList(filters: ReturnFilters, enabled = true) {
  return useInfiniteQuery({
    queryKey: returnKeys.list(filters),
    queryFn: ({ pageParam, signal }) =>
      apiFetch<ReturnPage>(
        `/returns${toQuery({ page: pageParam, pageSize: PAGE_SIZE, q: searchTerm(filters.q), status: filters.status })}`,
        { signal },
      ),
    initialPageParam: 1,
    getNextPageParam: nextPageParam,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    enabled,
  })
}

export function useReturn(id: string, enabled = true) {
  return useQuery({
    queryKey: returnKeys.detail(id),
    queryFn: ({ signal }) => apiFetch<ReturnDto>(`/returns/${encodeURIComponent(id)}`, { signal }),
    enabled: Boolean(id) && enabled,
    staleTime: 15_000,
  })
}

export type ReturnEvent = OrderDetail['events'][number]

/** The order's events that belong to the returns flow ("Return approved", …), for the timeline. */
export function useReturnOrderEvents(orderId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: returnKeys.orderEvents(orderId ?? ''),
    queryFn: ({ signal }) => apiFetch<OrderDetail>(`/orders/${encodeURIComponent(orderId!)}`, { signal }),
    select: (order): ReturnEvent[] => (order.events ?? []).filter((e) => e.note && /\breturn/i.test(e.note)),
    enabled: Boolean(orderId) && enabled,
    staleTime: 15_000,
    retry: false,
  })
}

/**
 * One return changed status: write it into its detail cache and every cached list. Lists filtered to
 * another status drop the row, lists that show the new status keep (or gain nothing until refetch) it,
 * and the tab counts move by one, so the table never blanks or jumps.
 */
export function putReturn(qc: QueryClient, next: ReturnDto, previous?: ReturnStatus) {
  qc.setQueryData(returnKeys.detail(next.id), next)
  const from = previous ?? qc.getQueryData<ReturnDto>(returnKeys.detail(next.id))?.status
  for (const [key, data] of qc.getQueriesData<InfiniteData<ReturnPage>>({ queryKey: returnKeys.lists })) {
    if (!data || !Array.isArray(data.pages)) continue
    const filter = (key[2] ?? {}) as Partial<ReturnFilters>
    const keep = !filter.status || filter.status === next.status
    const had = data.pages.some((p) => p.items.some((r) => r.id === next.id))
    const moved = from && from !== next.status
    qc.setQueryData<InfiniteData<ReturnPage>>(key, {
      ...data,
      pages: data.pages.map((page) => {
        const counts = page.counts && moved ? { ...page.counts } : page.counts
        if (counts && moved) {
          counts[from] = Math.max(0, (counts[from] ?? 0) - 1)
          counts[next.status] = (counts[next.status] ?? 0) + 1
        }
        return {
          ...page,
          counts,
          items: keep ? page.items.map((r) => (r.id === next.id ? next : r)) : page.items.filter((r) => r.id !== next.id),
          total: !keep && had ? Math.max(0, page.total - 1) : page.total,
        }
      }),
    })
  }
  // Lists for the new status may be missing this row: refetch them the next time they are shown
  void qc.invalidateQueries({ queryKey: returnKeys.lists, refetchType: 'none' })
}

export type ReturnAction = 'approve' | 'reject' | 'receive' | 'refund'
type Decision = z.output<typeof returnDecisionSchema>
type Receive = z.output<typeof returnReceiveSchema>
type Refund = z.output<typeof returnRefundSchema>
export type ReturnActionInput =
  | { action: 'approve' | 'reject'; body: Decision }
  | { action: 'receive'; body: Receive }
  | { action: 'refund'; body: Refund }

/**
 * POST /returns/:id/{approve|reject|receive|refund}. Receiving puts restocked units back (inventory caches
 * refetch); refunding may turn the order RETURNED / REFUNDED (order and customer caches refetch).
 */
export function useReturnAction(ret: ReturnDto) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ action, body }: ReturnActionInput) =>
      apiFetch<ReturnDto | undefined>(`/returns/${encodeURIComponent(ret.id)}/${action}`, { method: 'POST', json: body }),
    onSuccess: (next, { action }) => {
      if (next?.id) putReturn(qc, next, ret.status)
      else {
        void qc.invalidateQueries({ queryKey: returnKeys.detail(ret.id) })
        void qc.invalidateQueries({ queryKey: returnKeys.lists })
      }
      if (action === 'receive') invalidateStock(qc, [])
      // Each step adds an event on the order; a refund can change the order and the customer's total spent
      void qc.invalidateQueries({ queryKey: returnKeys.orderEvents(ret.order.id) })
      void qc.invalidateQueries({ queryKey: ['orders'] })
      if (action === 'refund') void qc.invalidateQueries({ queryKey: ['customers'] })
    },
    onError: () => {
      // BAD_STATUS: someone else moved this return on; fetch its real state
      void qc.invalidateQueries({ queryKey: returnKeys.detail(ret.id) })
    },
  })
}
