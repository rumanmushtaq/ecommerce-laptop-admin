'use client'

import type {
  CategoryNode,
  SubcategoryInput,
  SubcategoryUpdateInput,
} from '@/shared'
import { categorySchema, subcategorySchema } from '@/shared'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { z } from 'zod'
import { apiFetch } from '@/lib/api'
import { CATALOG_STALE_TIME, catalogKeys } from './keys'

type CategoryList = { items: CategoryNode[] }
export type CategoryOutput = z.output<typeof categorySchema>
export type SubcategoryOutput = z.output<typeof subcategorySchema>

const byOrder = <T extends { sortOrder: number; name: string }>(a: T, b: T) =>
  a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)

/** Puts a category (new or changed) into the cached tree, keeping the API's sort order. */
function upsert(old: CategoryList | undefined, node: CategoryNode): CategoryList {
  const rest = (old?.items ?? []).filter((c) => c.id !== node.id)
  const sorted = { ...node, subcategories: [...node.subcategories].sort(byOrder) }
  return { items: [...rest, sorted].sort(byOrder) }
}

/** GET /catalog/categories — the whole tree (inactive included). */
export function useCategories(enabled = true) {
  return useQuery({
    queryKey: catalogKeys.categories,
    queryFn: () => apiFetch<CategoryList>('/catalog/categories'),
    staleTime: CATALOG_STALE_TIME,
    placeholderData: keepPreviousData,
    enabled,
  })
}

const id = (value: string) => encodeURIComponent(value)

export function useSaveCategory() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ categoryId, input }: { categoryId?: string; input: Partial<CategoryOutput> }) =>
      categoryId
        ? apiFetch<CategoryNode>(`/catalog/categories/${id(categoryId)}`, { method: 'PATCH', json: input })
        : apiFetch<CategoryNode>('/catalog/categories', { method: 'POST', json: input }),
    onSuccess: (node) => queryClient.setQueryData<CategoryList>(catalogKeys.categories, (old) => upsert(old, node)),
  })
}

export function useDeleteCategory() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (categoryId: string) => apiFetch<void>(`/catalog/categories/${id(categoryId)}`, { method: 'DELETE' }),
    onSuccess: (_void, categoryId) => {
      queryClient.setQueryData<CategoryList>(catalogKeys.categories, (old) =>
        old ? { items: old.items.filter((c) => c.id !== categoryId) } : old,
      )
      queryClient.removeQueries({ queryKey: catalogKeys.attributes(categoryId) })
    },
  })
}

/** POST/PATCH a subcategory: the API answers with the refreshed parent, which replaces it in the tree. */
export function useSaveSubcategory() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ subcategoryId, input }: { subcategoryId?: string; input: SubcategoryInput | SubcategoryUpdateInput }) =>
      subcategoryId
        ? apiFetch<CategoryNode>(`/catalog/subcategories/${id(subcategoryId)}`, { method: 'PATCH', json: input })
        : apiFetch<CategoryNode>('/catalog/subcategories', { method: 'POST', json: input }),
    onSuccess: (parent) => queryClient.setQueryData<CategoryList>(catalogKeys.categories, (old) => upsert(old, parent)),
  })
}

export function useDeleteSubcategory() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (subcategoryId: string) =>
      apiFetch<void>(`/catalog/subcategories/${id(subcategoryId)}`, { method: 'DELETE' }),
    onSuccess: (_void, subcategoryId) => {
      queryClient.setQueryData<CategoryList>(catalogKeys.categories, (old) =>
        old
          ? {
              items: old.items.map((c) => ({
                ...c,
                subcategories: c.subcategories.filter((s) => s.id !== subcategoryId),
              })),
            }
          : old,
      )
    },
  })
}
