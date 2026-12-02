'use client'

import type {
  OrderDetail,
  OrderListItem,
  OrderStatus,
  OrderStatusUpdateInput,
  Page,
  PaymentStatus,
  orderNoteSchema,
  orderStatusUpdateSchema,
} from '@/shared'
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from '@tanstack/react-query'
import type { z } from 'zod'
import { nextPageParam, toQuery } from '@/features/inventory/cache'
import { invalidateStock } from '@/features/inventory/useInventory'
import { apiFetch, isApiError } from '@/lib/api'

/** GET /orders answer: a page plus per-status counts for the tabs (for the other filters, ignoring status). */
export type OrderPage = Page<OrderListItem> & { counts?: Partial<Record<OrderStatus, number>> }

export interface OrderFilters {
  q?: string
  status?: OrderStatus
  paymentStatus?: PaymentStatus
  from?: string
  to?: string
  hasReturn?: boolean
  sort?: string
}

export const orderKeys = {
  all: ['orders'] as const,
  lists: ['orders', 'list'] as const,
  list: (f: OrderFilters) =>
    [
      'orders',
      'list',
      {
        q: f.q ?? '',
        status: f.status ?? '',
        paymentStatus: f.paymentStatus ?? '',
        from: f.from ?? '',
        to: f.to ?? '',
        hasReturn: Boolean(f.hasReturn),
        sort: f.sort ?? '',
      },
    ] as const,
  detail: (id: string) => ['orders', 'detail', id] as const,
}

const PAGE_SIZE = 50
/** The list polls for new orders every minute; rows stay on screen while it does. */
export const LIST_REFRESH_MS = 60_000

export function useOrderList(filters: OrderFilters, enabled = true) {
  return useInfiniteQuery({
    queryKey: orderKeys.list(filters),
    queryFn: ({ pageParam, signal }) =>
      apiFetch<OrderPage>(
        `/orders${toQuery({
          page: pageParam,
          pageSize: PAGE_SIZE,
          q: filters.q,
          status: filters.status,
          paymentStatus: filters.paymentStatus,
          from: filters.from,
          to: filters.to,
          hasReturn: filters.hasReturn,
          sort: filters.sort,
        })}`,
        { signal },
      ),
    initialPageParam: 1,
    getNextPageParam: nextPageParam,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    refetchInterval: LIST_REFRESH_MS,
    enabled,
  })
}

export function useOrder(id: string | undefined, enabled = true) {
  return useQuery({
    queryKey: orderKeys.detail(id ?? ''),
    queryFn: ({ signal }) => apiFetch<OrderDetail>(`/orders/${encodeURIComponent(id!)}`, { signal }),
    enabled: Boolean(id) && enabled,
    staleTime: 15_000,
  })
}

/** The list row an OrderDetail answer stands for. */
function toListItem(o: OrderDetail, previous: OrderListItem): OrderListItem {
  return {
    ...previous,
    status: o.status,
    paymentStatus: o.paymentStatus,
    total: o.total,
    hasOpenReturn: o.returns.some((r) => r.status === 'REQUESTED' || r.status === 'APPROVED' || r.status === 'RECEIVED'),
  }
}

/**
 * One order changed: write it into its detail cache and every cached list (row + tab counts), so nothing
 * refetches or blanks. Lists are marked stale so their next mount re-reads the filters from the server.
 */
export function putOrder(qc: QueryClient, order: OrderDetail) {
  const before = qc.getQueryData<OrderDetail>(orderKeys.detail(order.id))
  qc.setQueryData(orderKeys.detail(order.id), order)
  qc.setQueriesData<InfiniteData<OrderPage>>({ queryKey: orderKeys.lists }, (old) => {
    if (!old || !Array.isArray(old.pages)) return old
    let fromStatus: OrderStatus | undefined = before?.status
    const pages = old.pages.map((page) => ({
      ...page,
      items: page.items.map((row) => {
        if (row.id !== order.id) return row
        fromStatus ??= row.status
        return toListItem(order, row)
      }),
    }))
    const first = pages[0]
    if (first?.counts && fromStatus && fromStatus !== order.status) {
      const counts = { ...first.counts }
      counts[fromStatus] = Math.max(0, (counts[fromStatus] ?? 0) - 1)
      counts[order.status] = (counts[order.status] ?? 0) + 1
      pages[0] = { ...first, counts }
    }
    return { ...old, pages }
  })
  void qc.invalidateQueries({ queryKey: orderKeys.lists, refetchType: 'none' })
}

/** Someone else changed the order: these answers mean "showing you its current state". */
export const CONFLICT_CODES = ['BAD_TRANSITION', 'BAD_PAYMENT']
export const isConflict = (error: unknown) => isApiError(error) && CONFLICT_CODES.includes(error.code)

export type OrderStatusBody = z.output<typeof orderStatusUpdateSchema>
export type OrderNoteBody = z.output<typeof orderNoteSchema>
export type { OrderStatusUpdateInput }

function useOrderMutation<TBody>(id: string, path: string, after?: (qc: QueryClient, order: OrderDetail, body: TBody) => void) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: TBody) =>
      apiFetch<OrderDetail>(`/orders/${encodeURIComponent(id)}/${path}`, { method: 'POST', json: body }),
    onSuccess: (order, body) => {
      putOrder(qc, order)
      after?.(qc, order, body)
    },
    onError: (error) => {
      // BAD_TRANSITION / BAD_PAYMENT: another admin moved the order on; fetch what it is now
      if (isConflict(error)) {
        void qc.invalidateQueries({ queryKey: orderKeys.detail(id) })
        void qc.invalidateQueries({ queryKey: orderKeys.lists })
      }
    },
  })
}

/** POST /orders/:id/status. Cancelling puts the items back in stock, so inventory caches are refreshed. */
export function useOrderStatus(id: string) {
  return useOrderMutation<OrderStatusBody>(id, 'status', (qc, order, body) => {
    if (body.status === 'CANCELLED') invalidateStock(qc, order.items.map((i) => i.variantId))
    // Customer pages (other module) show order status and totals spent
    void qc.invalidateQueries({ queryKey: ['customers'] })
  })
}

/** POST /orders/:id/notes */
export function useOrderNote(id: string) {
  return useOrderMutation<OrderNoteBody>(id, 'notes')
}

/** POST /orders/:id/payment — cash collected on delivery. */
export function useOrderPayment(id: string) {
  return useOrderMutation<{ status: 'PAID' }>(id, 'payment')
}
