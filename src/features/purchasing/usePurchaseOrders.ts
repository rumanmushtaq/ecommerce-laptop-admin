'use client'

import type { Page, PURCHASE_ORDER_STATUSES, PurchaseOrderDto, purchaseOrderSchema } from '@/shared'
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import type { z } from 'zod'
import { apiFetch } from '@/lib/api'
import { nextPageParam, prependToLists, replaceInLists, toQuery } from '@/features/inventory/cache'
import { invalidateStock } from '@/features/inventory/useInventory'
import { supplierKeys } from './useSuppliers'

export type PoStatus = (typeof PURCHASE_ORDER_STATUSES)[number]
export type PurchaseOrderBody = z.output<typeof purchaseOrderSchema>

export interface PoFilters {
  q?: string
  status?: PoStatus | ''
  supplierId?: string
}

export const poKeys = {
  all: ['purchase-orders'] as const,
  lists: ['purchase-orders', 'list'] as const,
  list: (f: PoFilters) => ['purchase-orders', 'list', { q: f.q ?? '', status: f.status ?? '', supplierId: f.supplierId ?? '' }] as const,
  detail: (id: string) => ['purchase-orders', 'detail', id] as const,
}

const PAGE_SIZE = 50

export function usePurchaseOrderList(filters: PoFilters, enabled = true) {
  return useInfiniteQuery({
    queryKey: poKeys.list(filters),
    queryFn: ({ pageParam, signal }) =>
      apiFetch<Page<PurchaseOrderDto>>(
        `/purchase-orders${toQuery({ page: pageParam, pageSize: PAGE_SIZE, q: filters.q, status: filters.status, supplierId: filters.supplierId })}`,
        { signal },
      ),
    initialPageParam: 1,
    getNextPageParam: nextPageParam,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    enabled,
  })
}

export function usePurchaseOrder(id: string | undefined, enabled = true) {
  return useQuery({
    queryKey: poKeys.detail(id ?? ''),
    queryFn: ({ signal }) => apiFetch<PurchaseOrderDto>(`/purchase-orders/${encodeURIComponent(id!)}`, { signal }),
    enabled: Boolean(id) && enabled,
    staleTime: 15_000,
  })
}

/** One PO changed: write it into its detail cache and every list that shows it (no refetch, no blank table). */
function putPurchaseOrder(qc: QueryClient, po: PurchaseOrderDto) {
  qc.setQueryData(poKeys.detail(po.id), po)
  replaceInLists<PurchaseOrderDto>(qc, poKeys.lists, (p) => p.id === po.id, () => po)
}

export function useCreatePurchaseOrder() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: PurchaseOrderBody) => apiFetch<PurchaseOrderDto>('/purchase-orders', { method: 'POST', json: input }),
    onSuccess: (po) => {
      qc.setQueryData(poKeys.detail(po.id), po)
      prependToLists<PurchaseOrderDto>(qc, poKeys.lists, po, (p) => p.id === po.id)
      // The supplier's order count went up
      void qc.invalidateQueries({ queryKey: supplierKeys.lists })
    },
  })
}

export function useUpdatePurchaseOrder(id: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: PurchaseOrderBody) =>
      apiFetch<PurchaseOrderDto>(`/purchase-orders/${encodeURIComponent(id)}`, { method: 'PATCH', json: input }),
    onSuccess: (po) => putPurchaseOrder(qc, po),
  })
}

export type PoAction = 'order' | 'receive' | 'cancel'

/**
 * POST /purchase-orders/:id/{order|receive|cancel}. Receiving puts stock up, so every inventory query for
 * the order's variants (lists, summary, history, picker search) is refetched.
 */
export function usePurchaseOrderAction(id: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (action: PoAction) =>
      apiFetch<PurchaseOrderDto | undefined>(`/purchase-orders/${encodeURIComponent(id)}/${action}`, { method: 'POST' }),
    onSuccess: (po, action) => {
      const known = po?.id ? po : qc.getQueryData<PurchaseOrderDto>(poKeys.detail(id))
      if (po?.id) putPurchaseOrder(qc, po)
      else {
        // Answer without a body: fetch the new state
        void qc.invalidateQueries({ queryKey: poKeys.detail(id) })
        void qc.invalidateQueries({ queryKey: poKeys.lists })
      }
      if (action === 'receive') invalidateStock(qc, known?.items.map((i) => i.variantId) ?? [])
    },
    onError: () => {
      // BAD_STATUS / NOT_DRAFT: someone else moved this order on; show its real state
      void qc.invalidateQueries({ queryKey: poKeys.detail(id) })
    },
  })
}
