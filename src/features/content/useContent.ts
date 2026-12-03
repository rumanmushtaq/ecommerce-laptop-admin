'use client'

import type { ContentKey, ContentValue, SiteContentEntry } from '@/shared'
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { apiFetch } from '@/lib/api'

export const contentKeys = {
  all: ['content'] as const,
}

interface ContentList {
  items: SiteContentEntry[]
}

/** GET /content — every block, stored value or default, in CONTENT_KEYS order. */
export function useContentEntries(enabled = true) {
  return useQuery({
    queryKey: contentKeys.all,
    queryFn: ({ signal }) => apiFetch<ContentList>('/content', { signal }),
    staleTime: 60_000,
    enabled,
  })
}

/** Swaps one block in the cached list (the other cards keep their data and their unsaved edits). */
function putEntry(qc: QueryClient, entry: SiteContentEntry) {
  qc.setQueryData<ContentList>(contentKeys.all, (old) =>
    old ? { items: old.items.map((e) => (e.key === entry.key ? entry : e)) } : { items: [entry] },
  )
}

/** PUT /content/:key with the block's whole value. */
export function useSaveContent<K extends ContentKey>(key: K) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (value: ContentValue<K>) =>
      apiFetch<SiteContentEntry<K>>(`/content/${encodeURIComponent(key)}`, { method: 'PUT', json: value }),
    onSuccess: (entry) => putEntry(qc, entry),
  })
}

/** DELETE /content/:key — the block goes back to its default; answers the default entry. */
export function useResetContent<K extends ContentKey>(key: K) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => apiFetch<SiteContentEntry<K>>(`/content/${encodeURIComponent(key)}`, { method: 'DELETE' }),
    onSuccess: (entry) => putEntry(qc, entry),
  })
}
