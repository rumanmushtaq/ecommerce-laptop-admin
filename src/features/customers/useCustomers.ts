'use client'

import type { CustomerDetail, CustomerListItem, Page } from '@/shared'
import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { nextPageParam, toQuery } from '@/features/inventory/cache'
import { apiFetch } from '@/lib/api'
import { searchTerm } from './contact'

export interface CustomerFilters {
  q: string
  /** '' = everyone, 'true' = has an account, 'false' = guests only */
  hasAccount: '' | 'true' | 'false'
  sort: string
}

export const customerKeys = {
  all: ['customers'] as const,
  lists: ['customers', 'list'] as const,
  list: (f: CustomerFilters) => ['customers', 'list', { q: f.q, hasAccount: f.hasAccount, sort: f.sort }] as const,
  detail: (id: string) => ['customers', 'detail', id] as const,
}

const PAGE_SIZE = 50

export function useCustomerList(filters: CustomerFilters, enabled = true) {
  return useInfiniteQuery({
    queryKey: customerKeys.list(filters),
    queryFn: ({ pageParam, signal }) =>
      apiFetch<Page<CustomerListItem>>(
        `/customers${toQuery({
          page: pageParam,
          pageSize: PAGE_SIZE,
          q: searchTerm(filters.q),
          // toQuery drops `false`: send the guest filter as the string the API's queryBoolean reads
          hasAccount: filters.hasAccount || undefined,
          sort: filters.sort,
        })}`,
        { signal },
      ),
    initialPageParam: 1,
    getNextPageParam: nextPageParam,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
    enabled,
  })
}

export function useCustomer(id: string, enabled = true) {
  return useQuery({
    queryKey: customerKeys.detail(id),
    queryFn: ({ signal }) => apiFetch<CustomerDetail>(`/customers/${encodeURIComponent(id)}`, { signal }),
    enabled: Boolean(id) && enabled,
    staleTime: 30_000,
  })
}
