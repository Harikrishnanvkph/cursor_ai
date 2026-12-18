"use client"

import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from "react"

export type SidebarView = 'tools' | 'recents'

export interface PendingSubTab {
  tab: string
  subTab: string
  nonce: number
}

interface EditorSidebarContextType {
  activeTab: string
  setActiveTab: (tab: string) => void
  leftSidebarCollapsed: boolean
  setLeftSidebarCollapsed: React.Dispatch<React.SetStateAction<boolean>>
  sidebarView: SidebarView
  setSidebarView: React.Dispatch<React.SetStateAction<SidebarView>>
  pendingSubTab: PendingSubTab | null
  requestSubTab: (tab: string, subTab: string) => void
  clearPendingSubTab: () => void
}

const EditorSidebarContext = createContext<EditorSidebarContextType | undefined>(undefined)

export function EditorSidebarProvider({ children }: { children: React.ReactNode }) {
  const [activeTab, setActiveTab] = useState("types_toggles")
  const [leftSidebarCollapsed, setLeftSidebarCollapsed] = useState(false)
  const [sidebarView, setSidebarView] = useState<SidebarView>("tools")
  const [pendingSubTab, setPendingSubTab] = useState<PendingSubTab | null>(null)
  const subTabNonceRef = useRef(0)

  const requestSubTab = useCallback((tab: string, subTab: string) => {
    subTabNonceRef.current += 1
    setPendingSubTab({ tab, subTab, nonce: subTabNonceRef.current })
  }, [])

  const clearPendingSubTab = useCallback(() => {
    setPendingSubTab(null)
  }, [])

  const value = useMemo(
    () => ({
      activeTab,
      setActiveTab,
      leftSidebarCollapsed,
      setLeftSidebarCollapsed,
      sidebarView,
      setSidebarView,
      pendingSubTab,
      requestSubTab,
      clearPendingSubTab,
    }),
    [activeTab, leftSidebarCollapsed, sidebarView, pendingSubTab, requestSubTab, clearPendingSubTab]
  )

  return (
    <EditorSidebarContext.Provider value={value}>
      {children}
    </EditorSidebarContext.Provider>
  )
}

export function useEditorSidebarContext(): EditorSidebarContextType {
  const context = useContext(EditorSidebarContext)
  if (context === undefined) {
    return {
      activeTab: "types_toggles",
      setActiveTab: () => {},
      leftSidebarCollapsed: false,
      setLeftSidebarCollapsed: () => {},
      sidebarView: "tools" as SidebarView,
      setSidebarView: () => {},
      pendingSubTab: null,
      requestSubTab: () => {},
      clearPendingSubTab: () => {},
    }
  }
  return context
}
