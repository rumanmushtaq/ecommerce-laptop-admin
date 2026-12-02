import type { Page } from '@/shared'
import type { InfiniteData, QueryClient, QueryKey } from '@tanstack/react-query'

/** Query string from a params object; skips empty values and `false` (the API coerces any string to true). */
export function toQuery(params: Record<string, string | number | boolean | undefined | null>): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '' || value === false) continue
    search.set(key, String(value))
  }
  const text = search.toString()
  return text ? `?${text}` : ''
}

/** Next page number for useInfiniteQuery over a `Page<T>` answer. */
export const nextPageParam = <T>(last: Page<T>) => (last.page * last.pageSize < last.total ? last.page + 1 : undefined)

/** Every row across the loaded pages. */
export const flattenPages = <T>(data: InfiniteData<Page<T>> | undefined): T[] =>
  data ? data.pages.flatMap((p) => p.items) : []

/** Total from the first loaded page (the server's count for the current filters). */
export const pagesTotal = <T>(data: InfiniteData<Page<T>> | undefined): number | undefined => data?.pages[0]?.total

type Updater<T> = (items: T[]) => T[]

/**
 * Rewrites the rows of every cached infinite list under `prefix` (all filter combinations),
 * keeping page boundaries, so tables update in place instead of refetching or blanking.
 * `totalDelta` adjusts the server total shown in headers (e.g. -1 after a delete).
 */
export function updateInfiniteLists<T>(qc: QueryClient, prefix: QueryKey, update: Updater<T>, totalDelta = 0) {
  qc.setQueriesData<InfiniteData<Page<T>>>({ queryKey: prefix }, (old) => {
    if (!old || !Array.isArray(old.pages)) return old
    return {
      ...old,
      pages: old.pages.map((page) => ({
        ...page,
        items: update(page.items),
        total: Math.max(0, page.total + totalDelta),
      })),
    }
  })
}

/** Replaces one row (matched by `match`) wherever it appears in cached lists under `prefix`. */
export function replaceInLists<T>(qc: QueryClient, prefix: QueryKey, match: (row: T) => boolean, next: (row: T) => T) {
  updateInfiniteLists<T>(qc, prefix, (items) => items.map((row) => (match(row) ? next(row) : row)))
}

/** Adds a new row at the top of every cached list under `prefix` (and bumps the totals). */
export function prependToLists<T>(qc: QueryClient, prefix: QueryKey, row: T, sameRow: (a: T) => boolean) {
  qc.setQueriesData<InfiniteData<Page<T>>>({ queryKey: prefix }, (old) => {
    if (!old || !Array.isArray(old.pages) || !old.pages.length) return old
    const pages = old.pages.map((p) => ({ ...p, items: p.items.filter((r) => !sameRow(r)), total: p.total + 1 }))
    pages[0] = { ...pages[0]!, items: [row, ...pages[0]!.items] }
    return { ...old, pages }
  })
}
