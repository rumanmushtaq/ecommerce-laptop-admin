/** TanStack Query keys for the catalog. Lists are cached for a minute: they change only through this admin. */
export const catalogKeys = {
  categories: ['catalog', 'categories'] as const,
  attributes: (categoryId: string) => ['catalog', 'attributes', categoryId] as const,
  brands: ['catalog', 'brands'] as const,
}

export const CATALOG_STALE_TIME = 60_000
