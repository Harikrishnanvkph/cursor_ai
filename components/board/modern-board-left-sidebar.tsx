"use client"

import React, { useState, useRef, useEffect, useCallback } from "react"
import { type Conversation } from "@/lib/history-store"
import { BoardStats } from "@/components/board/board-stats"
import {
  BoardAnalyticsContent,
  type TypeDistributionItem,
} from "@/components/board/analytics-sidebar"
import { cn } from "@/lib/utils"
import {
  BarChart2,
  BarChart3,
  ChevronLeft,
  Image as ImageIcon,
  Layers,
  LayoutTemplate,
} from "lucide-react"

const DEFAULT_PANEL_WIDTH = 300
const MIN_PANEL_WIDTH = 260
const MAX_PANEL_WIDTH = 380

interface ModernBoardLeftSidebarProps {
  viewTab: "charts" | "images"
  onSelectViewTab: (tab: "charts" | "images") => void
  activeTab: "single" | "group" | "templates"
  onSelectChartTab: (tab: "single" | "group" | "templates") => void
  singleCount: number
  groupCount: number
  templateCount: number
  inspectorOpen: boolean
  onInspectorOpenChange: (open: boolean) => void
  isWideDesktop: boolean
  allConversations: Conversation[]
  quickStats: {
    total: number
    thisWeek: number
    avgPerWeek: number
  }
  typeDistribution: TypeDistributionItem[]
  filterType: string
  onSelectFilterType: (type: string) => void
}

/**
 * Matches ModernLeftSidebar / ModernAiChatLeftSidebar 78px vertical rail
 * and collapsible/overlay contextual panel without crushing <1280px grids.
 */
export function ModernBoardLeftSidebar({
  viewTab,
  onSelectViewTab,
  activeTab,
  onSelectChartTab,
  singleCount,
  groupCount,
  templateCount,
  inspectorOpen,
  onInspectorOpenChange,
  isWideDesktop,
  allConversations,
  quickStats,
  typeDistribution,
  filterType,
  onSelectFilterType,
}: ModernBoardLeftSidebarProps) {
  const [panelWidth, setPanelWidth] = useState<number>(DEFAULT_PANEL_WIDTH)
  const [isResizing, setIsResizing] = useState(false)
  const resizeStartXRef = useRef<number>(0)
  const resizeStartWidthRef = useRef<number>(DEFAULT_PANEL_WIDTH)

  const handleResizeMouseDown = useCallback(
    (e: React.MouseEvent) => {
      if (!isWideDesktop) return
      e.preventDefault()
      resizeStartXRef.current = e.clientX
      resizeStartWidthRef.current = panelWidth
      setIsResizing(true)
    },
    [isWideDesktop, panelWidth]
  )

  useEffect(() => {
    if (!isResizing) return
    const handleMouseMove = (e: MouseEvent) => {
      const delta = e.clientX - resizeStartXRef.current
      const nextWidth = Math.min(
        MAX_PANEL_WIDTH,
        Math.max(MIN_PANEL_WIDTH, resizeStartWidthRef.current + delta)
      )
      setPanelWidth(nextWidth)
    }
    const handleMouseUp = () => setIsResizing(false)

    document.body.style.userSelect = "none"
    document.body.style.cursor = "col-resize"
    window.addEventListener("mousemove", handleMouseMove)
    window.addEventListener("mouseup", handleMouseUp)
    return () => {
      document.body.style.userSelect = ""
      document.body.style.cursor = ""
      window.removeEventListener("mousemove", handleMouseMove)
      window.removeEventListener("mouseup", handleMouseUp)
    }
  }, [isResizing])

  const navItems: Array<{
    key: "single" | "group" | "templates"
    label: string
    count: number
    icon: React.ComponentType<{ className?: string; strokeWidth?: number }>
  }> = [
    { key: "single", label: "Single", count: singleCount, icon: BarChart2 },
    { key: "group", label: "Group", count: groupCount, icon: Layers },
    { key: "templates", label: "Templates", count: templateCount, icon: LayoutTemplate },
  ]

  return (
    <>
      {/* 78px Vertical Navigation Rail (shown 450px+ / phab+) */}
      <aside
        aria-label="Dashboard sections"
        className="w-[78px] hidden phab:flex flex-shrink-0 h-full bg-white border-r border-slate-200 flex-col items-center py-2 select-none z-20 antialiased"
      >
        <nav className="flex-1 w-full flex flex-col items-center gap-1 px-1 overflow-y-auto overflow-x-hidden no-scrollbar">
          {navItems.map((item) => {
            const Icon = item.icon
            const isActive = viewTab === "charts" && activeTab === item.key
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  onSelectViewTab("charts")
                  onSelectChartTab(item.key)
                }}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "relative w-full flex flex-col items-center justify-center gap-1.5 py-2 px-1 rounded-xl transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-indigo-500",
                  isActive
                    ? "bg-indigo-50 text-indigo-700 font-semibold shadow-2xs ring-1 ring-inset ring-indigo-200"
                    : "text-slate-700 hover:bg-slate-100 hover:text-slate-950 font-medium"
                )}
                title={`${item.label} (${item.count})`}
              >
                <Icon className="w-[18px] h-[18px] shrink-0" strokeWidth={1.8} />
                <span className="text-xs leading-tight tracking-normal text-center whitespace-nowrap">
                  {item.label}
                </span>
              </button>
            )
          })}

          <div className="w-8 h-px bg-slate-100 my-1.5 flex-shrink-0" />

          {/* Saved Images Section */}
          <button
            type="button"
            onClick={() => onSelectViewTab("images")}
            aria-current={viewTab === "images" ? "page" : undefined}
            className={cn(
              "w-full flex flex-col items-center justify-center gap-1.5 py-2 px-1 rounded-xl transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-indigo-500",
              viewTab === "images"
                ? "bg-indigo-50 text-indigo-700 font-semibold shadow-2xs ring-1 ring-inset ring-indigo-200"
                : "text-slate-700 hover:bg-slate-100 hover:text-slate-950 font-medium"
            )}
            title="My Uploaded Images"
          >
            <ImageIcon className="w-[18px] h-[18px] shrink-0" strokeWidth={1.8} />
            <span className="text-xs leading-tight tracking-normal text-center whitespace-nowrap">
              Images
            </span>
          </button>
        </nav>

        {/* Bottom Utility: Inspector (Insights & Quotas) Toggle */}
        <div className="pt-1.5 border-t border-slate-100 mt-1.5 w-full px-1 flex-shrink-0">
          <button
            type="button"
            onClick={() => onInspectorOpenChange(!inspectorOpen)}
            aria-expanded={inspectorOpen}
            className={cn(
              "w-full flex flex-col items-center justify-center gap-1.5 py-2 px-1 rounded-xl transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-indigo-500",
              inspectorOpen
                ? "bg-indigo-50 text-indigo-700 font-semibold ring-1 ring-inset ring-indigo-200"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 font-medium"
            )}
            title="Toggle Workspace Insights & Quotas"
          >
            <BarChart3 className="w-[18px] h-[18px] shrink-0" strokeWidth={1.8} />
            <span className="text-xs leading-tight tracking-normal text-center whitespace-nowrap">
              Insights
            </span>
          </button>
        </div>
      </aside>

      {/* Overlay Backdrop (< 1280px) so expanding panel never crushes 3-col cards */}
      {!isWideDesktop && inspectorOpen && (
        <div
          className="fixed inset-0 top-[52px] left-[78px] bg-black/20 z-20 transition-opacity hidden phab:block"
          onClick={() => onInspectorOpenChange(false)}
        />
      )}

      {/* Contextual Inspector Sidebar (Quotas + Analytics + Type Distribution) */}
      {inspectorOpen && (
        <aside
          aria-label="Workspace insights and quotas"
          className={cn(
            "h-full bg-white border-r border-slate-200 flex-col min-h-0 relative hidden phab:flex",
            !isWideDesktop
              ? "fixed left-[78px] top-[52px] bottom-0 w-80 max-w-[calc(100vw-78px)] z-30 shadow-xl"
              : "flex-shrink-0 z-10"
          )}
          style={isWideDesktop ? { width: `${panelWidth}px` } : undefined}
        >
          <div className="px-3.5 py-2.5 border-b border-slate-200 bg-white flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <BarChart3 className="w-4 h-4 text-indigo-600 shrink-0" />
              <span className="text-xs font-semibold text-slate-800 truncate">
                Insights &amp; Quotas
              </span>
            </div>
            <button
              type="button"
              onClick={() => onInspectorOpenChange(false)}
              className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
              aria-label="Collapse panel"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="modern-tools-scope flex-1 min-h-0 overflow-y-auto p-3.5 space-y-3 bg-slate-50/40">
            <BoardStats allConversations={allConversations} />
            <BoardAnalyticsContent
              totalCharts={allConversations.length}
              activeTab={activeTab}
              quickStats={quickStats}
              typeDistribution={typeDistribution}
              filterType={filterType}
              onSelectFilterType={onSelectFilterType}
              interactive={inspectorOpen}
            />
          </div>

          {/* Right-edge Resize Handle (Wide Desktop >= 1280px) */}
          {isWideDesktop && (
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize insights panel"
              onMouseDown={handleResizeMouseDown}
              onDoubleClick={() => setPanelWidth(DEFAULT_PANEL_WIDTH)}
              title="Drag to resize · Double-click to reset"
              className={cn(
                "absolute top-0 right-0 bottom-0 w-1 cursor-col-resize z-20 transition-colors",
                isResizing ? "bg-indigo-400" : "hover:bg-indigo-300"
              )}
            />
          )}

          {/* Canva-style Floating Edge Collapse Handle */}
          <button
            type="button"
            onClick={() => onInspectorOpenChange(false)}
            title="Collapse panel"
            aria-label="Collapse panel"
            className="hidden phab:flex absolute top-1/2 -translate-y-1/2 -right-3.5 w-3.5 h-11 bg-white border border-l-0 border-slate-200 rounded-r-md shadow-sm items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer z-30"
          >
            <ChevronLeft className="w-3 h-3" strokeWidth={1.8} />
          </button>
        </aside>
      )}
    </>
  )
}
