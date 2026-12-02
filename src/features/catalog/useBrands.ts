'use client'

import type { BrandDto, brandSchema } from '@/shared'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { z } from 'zod'
import { apiFetch } from '@/lib/api'
import { CATALOG_STALE_TIME, catalogKeys } from './keys'

type BrandList = { items: BrandDto[] }
export type BrandOutput = z.output<typeof brandSchema>

const byName = (a: BrandDto, b: BrandDto) => a.name.localeCompare(b.name)

/** GET /catalog/brands */
export function useBrands(enabled = true) {
  return useQuery({
    queryKey: catalogKeys.brands,
    queryFn: () => apiFetch<BrandList>('/catalog/brands'),
    staleTime: CATALOG_STALE_TIME,
    placeholderData: keepPreviousData,
    enabled,
  })
}

/** POST or PATCH a brand and write the answer into the cached list (no refetch, no blank table). */
export function useSaveBrand() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ brandId, input }: { brandId?: string; input: Partial<BrandOutput> }) =>
      brandId
        ? apiFetch<BrandDto>(`/catalog/brands/${encodeURIComponent(brandId)}`, { method: 'PATCH', json: input })
        : apiFetch<BrandDto>('/catalog/brands', { method: 'POST', json: input }),
    onSuccess: (brand) =>
      queryClient.setQueryData<BrandList>(catalogKeys.brands, (old) => ({
        items: [...(old?.items ?? []).filter((b) => b.id !== brand.id), brand].sort(byName),
      })),
  })
}

export function useDeleteBrand() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (brandId: string) => apiFetch<void>(`/catalog/brands/${encodeURIComponent(brandId)}`, { method: 'DELETE' }),
    onSuccess: (_void, brandId) =>
      queryClient.setQueryData<BrandList>(catalogKeys.brands, (old) =>
        old ? { items: old.items.filter((b) => b.id !== brandId) } : old,
      ),
  })
}
