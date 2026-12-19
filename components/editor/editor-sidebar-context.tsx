"use client"

import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from "react"

export type SidebarView = 'tools' | 'recents'
export type TemplateSidebarView = 'template' | 'chart'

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
  templateSidebarView: TemplateSidebarView
  setTemplateSidebarView: React.Dispatch<React.SetStateAction<TemplateSidebarView>>
  openTemplateChartInspector: (initialTab?: string) => void
  exitTemplateChartInspector: (returnTab?: string) => void
  pendingSubTab: PendingSubTab | null
  requestSubTab: (tab: string, subTab: string) => void
  clearPendingSubTab: () => void
}

const EditorSidebarContext = createContext<EditorSidebarContextType | undefined>(undefined)

export function EditorSidebarProvider({ children }: { children: React.ReactNode }) {
  const [activeTab, setActiveTab] = useState("types_toggles")
  const [leftSidebarCollapsed, setLeftSidebarCollapsed] = useState(false)
  const [sidebarView, setSidebarView] = useState<SidebarView>("tools")
  const [templateSidebarView, setTemplateSidebarView] = useState<TemplateSidebarView>("template")
  const [pendingSubTab, setPendingSubTab] = useState<PendingSubTab | null>(null)
  const subTabNonceRef = useRef(0)

  const openTemplateChartInspector = useCallback((initialTab = "tpl_chart_data") => {
    setTemplateSidebarView("chart")
    setSidebarView("tools")
    setActiveTab(initialTab)
    setLeftSidebarCollapsed(false)
  }, [])

  const exitTemplateChartInspector = useCallback((returnTab = "tpl_templates") => {
    setTemplateSidebarView("template")
    setSidebarView("tools")
    setActiveTab(returnTab)
    setLeftSidebarCollapsed(false)
  }, [])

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
      templateSidebarView,
      setTemplateSidebarView,
      openTemplateChartInspector,
      exitTemplateChartInspector,
      pendingSubTab,
      requestSubTab,
      clearPendingSubTab,
    }),
    [
      activeTab,
      leftSidebarCollapsed,
      sidebarView,
      templateSidebarView,
      openTemplateChartInspector,
      exitTemplateChartInspector,
      pendingSubTab,
      requestSubTab,
      clearPendingSubTab,
    ]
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
      templateSidebarView: "template" as TemplateSidebarView,
      setTemplateSidebarView: () => {},
      openTemplateChartInspector: () => {},
      exitTemplateChartInspector: () => {},
      pendingSubTab: null,
      requestSubTab: () => {},
      clearPendingSubTab: () => {},
    }
  }
  return context
}
