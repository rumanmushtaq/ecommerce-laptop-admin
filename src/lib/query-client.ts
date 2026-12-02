import { QueryClient } from '@tanstack/react-query'
import { isApiError } from './api-error'

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: false,
        // Auth answers are final: retrying a 401/403 only delays the redirect or Forbidden view
        retry: (failureCount, error) =>
          !(isApiError(error) && (error.status === 401 || error.status === 403)) && failureCount < 1,
      },
      mutations: { retry: false },
    },
  })
}

let browserClient: QueryClient | undefined

/**
 * One QueryClient per browser tab (shared with apiFetch, which clears it when the session ends);
 * a fresh one per server render so no data leaks between requests.
 */
export function getQueryClient(): QueryClient {
  if (typeof window === 'undefined') return makeQueryClient()
  browserClient ??= makeQueryClient()
  return browserClient
}

/** The tab's client if one was created; apiFetch uses it without creating one. */
export const peekQueryClient = () => browserClient
