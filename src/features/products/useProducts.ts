'use client'

import type { Page, ProductDetail, ProductListItem, ProductParsed } from '@/shared'
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from '@tanstack/react-query'
import { catalogKeys } from '@/features/catalog/keys'
import { apiFetch } from '@/lib/api'

export const PAGE_SIZE = 50

export interface ProductListParams {
  q?: string
  status?: ProductListItem['status']
  categoryId?: string
  subcategoryId?: string
  brandId?: string
  lowStock?: boolean
  sort?: string
}

export const productKeys = {
  all: ['products'] as const,
  lists: ['products', 'list'] as const,
  list: (params: ProductListParams) => ['products', 'list', params] as const,
  detail: (id: string) => ['products', 'detail', id] as const,
}

type ListData = InfiniteData<Page<ProductListItem>, number>

export function listQueryString(params: ProductListParams, page: number) {
  const qs = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) })
  if (params.q) qs.set('q', params.q)
  if (params.status) qs.set('status', params.status)
  if (params.categoryId) qs.set('categoryId', params.categoryId)
  if (params.subcategoryId) qs.set('subcategoryId', params.subcategoryId)
  if (params.brandId) qs.set('brandId', params.brandId)
  if (params.lowStock) qs.set('lowStock', 'true')
  if (params.sort) qs.set('sort', params.sort)
  return qs.toString()
}

/** GET /products, page by page ("Load more" appends). The previous rows stay visible while filters change. */
export function useProductList(params: ProductListParams, enabled = true) {
  return useInfiniteQuery({
    queryKey: productKeys.list(params),
    queryFn: ({ pageParam }) => apiFetch<Page<ProductListItem>>(`/products?${listQueryString(params, pageParam)}`),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page * last.pageSize < last.total ? last.page + 1 : undefined),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    enabled,
  })
}

/** GET /products/:id */
export function useProduct(id: string | undefined) {
  return useQuery({
    queryKey: productKeys.detail(id ?? ''),
    queryFn: () => apiFetch<ProductDetail>(`/products/${encodeURIComponent(id!)}`),
    staleTime: 30_000,
    enabled: Boolean(id),
  })
}

/** The list row the API would return for this product (used to patch cached lists right away). */
export function toListItem(p: ProductDetail): ProductListItem {
  const active = p.variants.filter((v) => v.active)
  const priced = active.length ? active : p.variants
  return {
    id: p.id,
    name: p.name,
    slug: p.slug,
    status: p.status,
    featured: p.featured,
    brand: p.brand,
    category: p.category,
    subcategory: p.subcategory,
    image: [...p.images].sort((a, b) => a.sortOrder - b.sortOrder)[0]?.url ?? null,
    priceFrom: priced.length ? Math.min(...priced.map((v) => v.price)) : 0,
    stock: p.variants.reduce((n, v) => n + v.stock, 0),
    lowStock: active.some((v) => v.stock <= v.lowStockAt),
    variantCount: p.variants.length,
    updatedAt: p.updatedAt,
  }
}

/** Replaces the product's row in every cached list page, then lets lists refetch in the background (rows stay). */
function writeIntoLists(queryClient: QueryClient, product: ProductDetail) {
  const row = toListItem(product)
  queryClient.setQueriesData<ListData>({ queryKey: productKeys.lists }, (old) =>
    old
      ? { ...old, pages: old.pages.map((page) => ({ ...page, items: page.items.map((item) => (item.id === row.id ? row : item)) })) }
      : old,
  )
  void queryClient.invalidateQueries({ queryKey: productKeys.lists })
  // product counts on categories and brands changed
  void queryClient.invalidateQueries({ queryKey: catalogKeys.categories })
  void queryClient.invalidateQueries({ queryKey: catalogKeys.brands })
}

/** POST /products or PATCH /products/:id (full replace of specs, photos and variants). */
export function useSaveProduct() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: ProductParsed }) =>
      id
        ? apiFetch<ProductDetail>(`/products/${encodeURIComponent(id)}`, { method: 'PATCH', json: input })
        : apiFetch<ProductDetail>('/products', { method: 'POST', json: input }),
    onSuccess: (product) => {
      queryClient.setQueryData(productKeys.detail(product.id), product)
      writeIntoLists(queryClient, product)
    },
  })
}

/** DELETE /products/:id — the API archives (never hard-deletes). */
export function useArchiveProduct() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => apiFetch<void>(`/products/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    onSuccess: (_void, id) => {
      const current = queryClient.getQueryData<ProductDetail>(productKeys.detail(id))
      if (current) {
        const archived = { ...current, status: 'ARCHIVED' as const, updatedAt: new Date().toISOString() }
        queryClient.setQueryData(productKeys.detail(id), archived)
        writeIntoLists(queryClient, archived)
      } else {
        void queryClient.invalidateQueries({ queryKey: productKeys.all })
      }
    },
  })
}
