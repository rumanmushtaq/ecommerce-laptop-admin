'use client'

import { PRODUCT_STATUSES } from '@/shared'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useMemo } from 'react'
import type { ProductListParams } from './useProducts'

export const DEFAULT_SORT = 'updatedAt:desc'

export const SORT_OPTIONS = [
  { value: 'updatedAt:desc', label: 'Recently updated' },
  { value: 'updatedAt:asc', label: 'Least recently updated' },
  { value: 'name:asc', label: 'Name A–Z' },
  { value: 'name:desc', label: 'Name Z–A' },
  { value: 'priceFrom:asc', label: 'Price: low to high' },
  { value: 'priceFrom:desc', label: 'Price: high to low' },
  { value: 'stock:asc', label: 'Stock: low to high' },
  { value: 'stock:desc', label: 'Stock: high to low' },
] as const

const isStatus = (v: string | null): v is (typeof PRODUCT_STATUSES)[number] =>
  v != null && (PRODUCT_STATUSES as readonly string[]).includes(v)

/**
 * Search, filters and sort for the product list, kept in the URL query string
 * (?q=&status=&categoryId=&subcategoryId=&brandId=&lowStock=1&sort=&page=) so a reload or a shared link shows the same list.
 */
export function useProductListParams() {
  const search = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()

  const params = useMemo<ProductListParams>(() => {
    const sort = search.get('sort')
    return {
      q: search.get('q')?.trim() || undefined,
      status: isStatus(search.get('status')) ? (search.get('status') as ProductListParams['status']) : undefined,
      categoryId: search.get('categoryId') || undefined,
      subcategoryId: search.get('subcategoryId') || undefined,
      brandId: search.get('brandId') || undefined,
      lowStock: search.get('lowStock') === '1' || search.get('lowStock') === 'true' || undefined,
      sort: sort && SORT_OPTIONS.some((o) => o.value === sort) ? sort : DEFAULT_SORT,
      page: Math.max(1, Math.floor(Number(search.get('page'))) || 1),
    }
  }, [search])

  const update = useCallback(
    (patch: Partial<Record<keyof ProductListParams, string | number | boolean | undefined>>) => {
      const next = new URLSearchParams(search.toString())
      for (const [key, value] of Object.entries(patch)) {
        if (
          value === undefined ||
          value === '' ||
          value === false ||
          (key === 'sort' && value === DEFAULT_SORT) ||
          (key === 'page' && Number(value) <= 1)
        )
          next.delete(key)
        else next.set(key, value === true ? '1' : String(value))
      }
      // New search, filters or sort start again on the first page
      if (!('page' in patch)) next.delete('page')
      // A subcategory only makes sense inside its category
      if ('categoryId' in patch && !('subcategoryId' in patch)) next.delete('subcategoryId')
      const qs = next.toString()
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
    },
    [search, router, pathname],
  )

  const active = Boolean(params.q || params.status || params.categoryId || params.brandId || params.lowStock)
  return { params, update, active }
}
