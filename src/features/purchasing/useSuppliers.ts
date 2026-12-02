'use client'

import type { Page, SupplierDto, SupplierInput } from '@/shared'
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiFetch } from '@/lib/api'
import { nextPageParam, prependToLists, replaceInLists, toQuery, updateInfiniteLists } from '@/features/inventory/cache'

export const supplierKeys = {
  all: ['suppliers'] as const,
  lists: ['suppliers', 'list'] as const,
  list: (q: string) => ['suppliers', 'list', { q }] as const,
  options: ['suppliers', 'options'] as const,
}

const PAGE_SIZE = 50

/** GET /suppliers — searched on the server, more pages appended on scroll. */
export function useSupplierList(q: string, enabled = true) {
  return useInfiniteQuery({
    queryKey: supplierKeys.list(q),
    queryFn: ({ pageParam, signal }) =>
      apiFetch<Page<SupplierDto>>(`/suppliers${toQuery({ page: pageParam, pageSize: PAGE_SIZE, q })}`, { signal }),
    initialPageParam: 1,
    getNextPageParam: nextPageParam,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    enabled,
  })
}

/** Supplier choices for selects (first 100 by the API's order). */
export function useSupplierOptions(enabled = true) {
  return useQuery({
    queryKey: supplierKeys.options,
    queryFn: ({ signal }) => apiFetch<Page<SupplierDto>>(`/suppliers${toQuery({ page: 1, pageSize: 100 })}`, { signal }),
    select: (data) =>
      data.items.map((s) => ({ value: s.id, label: s.name })).sort((a, b) => a.label.localeCompare(b.label)),
    staleTime: 60_000,
    enabled,
  })
}

/** Body for POST/PATCH: the raw form values, so a cleared field is sent as '' (the schema turns it into "no value"). */
export type SupplierBody = SupplierInput

export function useCreateSupplier() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: SupplierBody) => apiFetch<SupplierDto>('/suppliers', { method: 'POST', json: input }),
    onSuccess: (supplier) => {
      // Shown at the top of every cached list; the server's order applies on the next fetch
      prependToLists<SupplierDto>(qc, supplierKeys.lists, supplier, (s) => s.id === supplier.id)
      void qc.invalidateQueries({ queryKey: supplierKeys.options })
    },
  })
}

export function useUpdateSupplier() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: Partial<SupplierBody> }) =>
      apiFetch<SupplierDto>(`/suppliers/${encodeURIComponent(id)}`, { method: 'PATCH', json: input }),
    onSuccess: (supplier) => {
      replaceInLists<SupplierDto>(qc, supplierKeys.lists, (s) => s.id === supplier.id, () => supplier)
      void qc.invalidateQueries({ queryKey: supplierKeys.options })
      // Purchase orders show the supplier's name
      void qc.invalidateQueries({ queryKey: ['purchase-orders'] })
    },
  })
}

export function useDeleteSupplier() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => apiFetch<void>(`/suppliers/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    onSuccess: (_void, id) => {
      updateInfiniteLists<SupplierDto>(qc, supplierKeys.lists, (items) => items.filter((s) => s.id !== id), -1)
      void qc.invalidateQueries({ queryKey: supplierKeys.options })
    },
  })
}
