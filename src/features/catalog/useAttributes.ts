'use client'

import type { AttributeDto, AttributeUpdateInput, attributeSchema } from '@/shared'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { z } from 'zod'
import { apiFetch } from '@/lib/api'
import { CATALOG_STALE_TIME, catalogKeys } from './keys'

type AttributeList = { items: AttributeDto[] }
export type AttributeOutput = z.output<typeof attributeSchema>

const byOrder = (a: AttributeDto, b: AttributeDto) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)

/** GET /catalog/categories/:id/attributes — the specs a category's products fill in. */
export function useAttributes(categoryId: string | undefined | null) {
  return useQuery({
    queryKey: catalogKeys.attributes(categoryId ?? ''),
    queryFn: () => apiFetch<AttributeList>(`/catalog/categories/${encodeURIComponent(categoryId!)}/attributes`),
    staleTime: CATALOG_STALE_TIME,
    enabled: Boolean(categoryId),
    placeholderData: (previous, previousQuery) =>
      // keep the rows only while refetching the same category, never show another category's specs
      previousQuery?.queryKey[2] === categoryId ? previous : undefined,
  })
}

function write(list: AttributeList | undefined, attribute: AttributeDto): AttributeList {
  const rest = (list?.items ?? []).filter((a) => a.id !== attribute.id)
  return { items: [...rest, attribute].sort(byOrder) }
}

export function useCreateAttribute() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: AttributeOutput) => apiFetch<AttributeDto>('/catalog/attributes', { method: 'POST', json: input }),
    onSuccess: (attribute) =>
      queryClient.setQueryData<AttributeList>(catalogKeys.attributes(attribute.categoryId), (old) => write(old, attribute)),
  })
}

export function useUpdateAttribute() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ attributeId, input }: { attributeId: string; input: AttributeUpdateInput }) =>
      apiFetch<AttributeDto>(`/catalog/attributes/${encodeURIComponent(attributeId)}`, { method: 'PATCH', json: input }),
    onSuccess: (attribute) =>
      queryClient.setQueryData<AttributeList>(catalogKeys.attributes(attribute.categoryId), (old) => write(old, attribute)),
  })
}

export function useDeleteAttribute() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ attribute }: { attribute: AttributeDto }) =>
      apiFetch<void>(`/catalog/attributes/${encodeURIComponent(attribute.id)}`, { method: 'DELETE' }),
    onSuccess: (_void, { attribute }) => {
      queryClient.setQueryData<AttributeList>(catalogKeys.attributes(attribute.categoryId), (old) =>
        old ? { items: old.items.filter((a) => a.id !== attribute.id) } : old,
      )
      // product detail caches still hold the deleted spec value
      void queryClient.invalidateQueries({ queryKey: ['products', 'detail'] })
    },
  })
}
