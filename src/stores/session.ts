import type { SessionUser } from '@/shared'
import { create } from 'zustand'

interface SessionState {
  user: SessionUser | null
  setUser(user: SessionUser): void
  clear(): void
}

/** The signed-in admin user. Filled by useMe() and the login mutation; never persisted (cookies are the source of truth). */
export const useSession = create<SessionState>()((set) => ({
  user: null,
  setUser: (user) => set({ user }),
  clear: () => set({ user: null }),
}))
