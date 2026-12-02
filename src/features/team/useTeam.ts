'use client'

import type { CreateUserInput, SessionUser, TeamMember, UpdateUserInput } from '@/shared'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { meKey } from '@/features/auth/useMe'
import { apiFetch } from '@/lib/api'
import { useSession } from '@/stores/session'

export const teamKey = ['team'] as const
type TeamList = { items: TeamMember[] }

/** GET /users — owner only. Keeps the previous list on screen while refetching. */
export function useTeam(enabled = true) {
  return useQuery({
    queryKey: teamKey,
    queryFn: () => apiFetch<TeamList>('/users'),
    placeholderData: keepPreviousData,
    enabled,
  })
}

/** POST /users — writes the new member into the ['team'] cache (no refetch, no blank table). */
export function useCreateMember() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateUserInput) => apiFetch<TeamMember>('/users', { method: 'POST', json: input }),
    onSuccess: (member) => {
      queryClient.setQueryData<TeamList>(teamKey, (old) => ({
        items: [member, ...(old?.items ?? []).filter((m) => m.id !== member.id)],
      }))
    },
  })
}

/** PATCH /users/:id — replaces the member in the ['team'] cache; refreshes the session if you edited yourself. */
export function useUpdateMember() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateUserInput }) =>
      apiFetch<TeamMember>(`/users/${encodeURIComponent(id)}`, { method: 'PATCH', json: input }),
    onSuccess: (member) => {
      queryClient.setQueryData<TeamList>(teamKey, (old) =>
        old ? { items: old.items.map((m) => (m.id === member.id ? member : m)) } : { items: [member] },
      )
      const me = queryClient.getQueryData<SessionUser>(meKey)
      if (me && me.id === member.id) {
        const next: SessionUser = { ...me, name: member.name, email: member.email, role: member.role }
        queryClient.setQueryData(meKey, next)
        useSession.getState().setUser(next)
      }
    },
  })
}
