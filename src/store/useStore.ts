import { create } from 'zustand'
import { persist } from 'zustand/middleware'

interface UIState {
  dark: boolean
  setDark: (v: boolean) => void
  toggleDark: () => void
}

export const useUIStore = create<UIState>()(
  persist(
    (set) => ({
      dark: false,
      setDark: (v) => set({ dark: v }),
      toggleDark: () => set((s) => ({ dark: !s.dark })),
    }),
    { name: 'noteku-ui' }
  )
)