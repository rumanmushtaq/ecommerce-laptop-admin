'use client'

import type { CategoryNode, InventoryRow, Page, StockAdjustmentInput, StockMovementDto } from '@/shared'
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiFetch } from '@/lib/api'
import { nextPageParam, replaceInLists, toQuery } from './cache'

export interface InventoryFilters {
  q?: string
  lowStock?: boolean
  categoryId?: string
}

export const inventoryKeys = {
  all: ['inventory'] as const,
  lists: ['inventory', 'list'] as const,
  list: (f: InventoryFilters) => ['inventory', 'list', { q: f.q ?? '', lowStock: Boolean(f.lowStock), categoryId: f.categoryId ?? '' }] as const,
  summary: ['inventory', 'summary'] as const,
  movements: (variantId: string) => ['inventory', 'movements', variantId] as const,
  search: (q: string) => ['inventory', 'search', q] as const,
}

export const INVENTORY_PAGE_SIZE = 50
const MOVEMENTS_PAGE_SIZE = 20

/** GET /inventory — one row per variant, next pages appended as the table scrolls. */
export function useInventoryList(filters: InventoryFilters) {
  return useInfiniteQuery({
    queryKey: inventoryKeys.list(filters),
    queryFn: ({ pageParam, signal }) =>
      apiFetch<Page<InventoryRow>>(
        `/inventory${toQuery({ page: pageParam, pageSize: INVENTORY_PAGE_SIZE, q: filters.q, lowStock: filters.lowStock, categoryId: filters.categoryId })}`,
        { signal },
      ),
    initialPageParam: 1,
    getNextPageParam: nextPageParam,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  })
}

export interface InventorySummary {
  variants: number
  units: number
  low: number
  out: number
  /** True when the store has more variants than the summary scans */
  partial: boolean
}

const SUMMARY_MAX_PAGES = 30

/**
 * Totals for the cards. The API has no summary endpoint yet, so this walks GET /inventory in pages of 100
 * (a store this size has a few hundred variants at most).
 */
export function useInventorySummary() {
  return useQuery({
    queryKey: inventoryKeys.summary,
    queryFn: async ({ signal }) => {
      const sum: InventorySummary = { variants: 0, units: 0, low: 0, out: 0, partial: false }
      for (let page = 1; page <= SUMMARY_MAX_PAGES; page += 1) {
        const res = await apiFetch<Page<InventoryRow>>(`/inventory${toQuery({ page, pageSize: 100 })}`, { signal })
        sum.variants = res.total
        for (const row of res.items) {
          sum.units += Math.max(0, row.stock)
          if (row.stock <= 0) sum.out += 1
          else if (row.lowStock) sum.low += 1
        }
        if (page * res.pageSize >= res.total) return sum
      }
      sum.partial = true
      return sum
    },
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  })
}

/** Category options for the filter (GET /catalog/categories). */
export function useCategoryOptions() {
  return useQuery({
    queryKey: ['inventory-filters', 'categories'],
    queryFn: ({ signal }) => apiFetch<{ items: CategoryNode[] }>('/catalog/categories', { signal }),
    select: (data) => data.items.map((c) => ({ value: c.id, label: c.name })),
    staleTime: 5 * 60_000,
  })
}

/** GET /inventory/:variantId/movements — newest first, "Load more" appends older ones. */
export function useMovements(variantId: string | null) {
  return useInfiniteQuery({
    queryKey: inventoryKeys.movements(variantId ?? ''),
    queryFn: ({ pageParam, signal }) =>
      apiFetch<Page<StockMovementDto>>(
        `/inventory/${encodeURIComponent(variantId!)}/movements${toQuery({ page: pageParam, pageSize: MOVEMENTS_PAGE_SIZE })}`,
        { signal },
      ),
    initialPageParam: 1,
    getNextPageParam: nextPageParam,
    enabled: Boolean(variantId),
    staleTime: 30_000,
  })
}

/** Writes a fresh InventoryRow into every cached inventory list (all filters) without refetching. */
export function putInventoryRow(qc: ReturnType<typeof useQueryClient>, row: InventoryRow) {
  replaceInLists<InventoryRow>(
    qc,
    inventoryKeys.lists,
    (r) => r.variantId === row.variantId,
    (r) => ({ ...r, ...row }),
  )
}

/** Refetches everything that shows stock for these variants (lists stay on screen while refetching). */
export function invalidateStock(qc: ReturnType<typeof useQueryClient>, variantIds: string[]) {
  void qc.invalidateQueries({ queryKey: inventoryKeys.lists })
  void qc.invalidateQueries({ queryKey: inventoryKeys.summary })
  void qc.invalidateQueries({ queryKey: ['inventory', 'search'] })
  for (const id of variantIds) void qc.invalidateQueries({ queryKey: inventoryKeys.movements(id) })
  // Product pages (other module) show stock too
  void qc.invalidateQueries({ queryKey: ['products'] })
}

/** POST /inventory/adjust — updates the row in place, then refreshes its history and the summary cards. */
export function useAdjustStock() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: StockAdjustmentInput) => apiFetch<InventoryRow>('/inventory/adjust', { method: 'POST', json: input }),
    onSuccess: (row) => {
      putInventoryRow(qc, row)
      void qc.invalidateQueries({ queryKey: inventoryKeys.movements(row.variantId) })
      void qc.invalidateQueries({ queryKey: inventoryKeys.summary })
      void qc.invalidateQueries({ queryKey: ['inventory', 'search'] })
      void qc.invalidateQueries({ queryKey: ['products'] })
    },
  })
}
