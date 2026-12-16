import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type NoteLayout = 'tiles' | 'list' | 'compact'

interface UIState {
  dark: boolean
  setDark: (v: boolean) => void
  toggleDark: () => void
  layout: NoteLayout
  setLayout: (v: NoteLayout) => void
  summaryEnabled: boolean
  setSummaryEnabled: (v: boolean) => void
  summaryTime: string
  setSummaryTime: (v: string) => void
}

export const useUIStore = create<UIState>()(
  persist(
    (set) => ({
      dark: false,
      setDark: (v) => set({ dark: v }),
      toggleDark: () => set((s) => ({ dark: !s.dark })),
      layout: 'tiles',
      setLayout: (v) => set({ layout: v }),
      summaryEnabled: false,
      setSummaryEnabled: (v) => set({ summaryEnabled: v }),
      summaryTime: '07:00',
      setSummaryTime: (v) => set({ summaryTime: v }),
    }),
    { name: 'noteku-ui' }
  )
)
