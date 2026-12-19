import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type EditorInterface = 'default' | 'modern'
export type MobileSheetSnap = 'peek' | 'full'

interface SettingsState {
  showModeChangeNotification: boolean
  setShowModeChangeNotification: (val: boolean) => void
  editorInterface: EditorInterface
  setEditorInterface: (val: EditorInterface) => void
  mobileSheetDefaultSnap: MobileSheetSnap
  setMobileSheetDefaultSnap: (val: MobileSheetSnap) => void
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      showModeChangeNotification: true,
      setShowModeChangeNotification: (val) => set({ showModeChangeNotification: val }),
      editorInterface: 'default',
      setEditorInterface: (val) => set({ editorInterface: val }),
      mobileSheetDefaultSnap: 'peek',
      setMobileSheetDefaultSnap: (val) => set({ mobileSheetDefaultSnap: val }),
    }),
    {
      name: 'chartography-settings',
    }
  )
)
