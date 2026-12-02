import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

interface UiState {
  /** Desktop: expanded sidebar (true) or icon rail (false). Persisted. */
  sidebarOpen: boolean
  toggleSidebar(): void
  /** Phone/tablet: navigation drawer. Not persisted. */
  drawerOpen: boolean
  setDrawerOpen(open: boolean): void
}

export const useUi = create<UiState>()(
  persist(
    (set) => ({
      sidebarOpen: true,
      toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),
      drawerOpen: false,
      setDrawerOpen: (drawerOpen) => set({ drawerOpen }),
    }),
    {
      name: 'noctis-admin-ui',
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ sidebarOpen: s.sidebarOpen }),
      // Rehydrated from Providers after mount, so server and first client render match
      skipHydration: true,
    },
  ),
)
