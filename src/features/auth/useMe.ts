'use client'

import type { LoginInput, SessionUser } from '@/shared'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'next/navigation'
import { apiFetch } from '@/lib/api'
import { useSession } from '@/stores/session'

export const meKey = ['me'] as const

/** GET /auth/me — the signed-in user. Also fills the zustand session store. */
export function useMe() {
  return useQuery({
    queryKey: meKey,
    queryFn: async () => {
      const user = await apiFetch<SessionUser>('/auth/me')
      useSession.getState().setUser(user)
      return user
    },
    staleTime: 5 * 60_000,
  })
}

export function useLogin() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: LoginInput) => apiFetch<SessionUser>('/auth/login', { method: 'POST', json: input }),
    onSuccess: (user) => {
      queryClient.clear()
      queryClient.setQueryData(meKey, user)
      useSession.getState().setUser(user)
    },
  })
}

export function useLogout() {
  const queryClient = useQueryClient()
  const router = useRouter()
  return useMutation({
    mutationFn: () => apiFetch<void>('/auth/logout', { method: 'POST' }),
    onSettled: (_data, error) => {
      queryClient.clear()
      useSession.getState().clear()
      // If the API could not clear the cookie, ?expired stops the proxy bouncing /login back to /
      router.replace(error ? '/login?expired=1' : '/login')
    },
  })
}
