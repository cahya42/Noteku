import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type NoteLayout = 'tiles' | 'list' | 'compact'

interface UIState {
  dark: boolean
  setDark: (v: boolean) => void
  toggleDark: () => void
  layout: NoteLayout
  setLayout: (v: NoteLayout) => void
}

export const useUIStore = create<UIState>()(
  persist(
    (set) => ({
      dark: false,
      setDark: (v) => set({ dark: v }),
      toggleDark: () => set((s) => ({ dark: !s.dark })),
      layout: 'tiles',
      setLayout: (v) => set({ layout: v }),
    }),
    { name: 'noteku-ui' }
  )
)