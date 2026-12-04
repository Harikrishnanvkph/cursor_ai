"use client"

import React, { useEffect } from "react"
import { GeistSans } from "geist/font/sans"
import {
  BarChart2,
  BarChart3,
  Clock,
  LayoutDashboard,
  Sparkles,
  TrendingUp,
  X,
} from "lucide-react"
import { MODERN_PANEL_UI } from "@/components/editor/modern-panel-context"
import { cn } from "@/lib/utils"

export interface TypeDistributionItem {
  type: string
  displayName: string
  count: number
  percentage: number
  color: string
}

interface BoardAnalyticsContentProps {
  totalCharts: number
  activeTab: "single" | "group" | "templates"
  quickStats: {
    total: number
    thisWeek: number
    avgPerWeek: number
  }
  typeDistribution: TypeDistributionItem[]
  filterType: string
  onSelectFilterType: (type: string) => void
  onAfterSelectFilter?: () => void
  interactive?: boolean
}

/**
 * Reusable Slate + Indigo analytics summary used inside both the collapsible
 * Inspector left sidebar and mobile overlay Sheet.
 */
export function BoardAnalyticsContent({
  totalCharts,
  activeTab,
  quickStats,
  typeDistribution,
  filterType,
  onSelectFilterType,
  onAfterSelectFilter,
  interactive = true,
}: BoardAnalyticsContentProps) {
  const activeCategoryLabel =
    activeTab === "templates"
      ? "Templates"
      : activeTab === "group"
      ? "Grouped Charts"
      : "Single Charts"

  const itemNoun = activeTab === "templates" ? "templates" : "charts"

  return (
    <div className="space-y-3">
      {/* Total Workspace Count Banner */}
      <div className={MODERN_PANEL_UI.sectionBanner}>
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-indigo-50 border border-indigo-200/70 flex items-center justify-center text-indigo-600 shrink-0">
            <BarChart2 className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 block">
              Total Saved
            </span>
            <div className="flex items-baseline gap-1.5 mt-0.5">
              <span className="text-xl font-bold text-slate-900 leading-none tabular-nums">
                {totalCharts}
              </span>
              <span className="text-[11px] font-medium text-slate-500 truncate">
                in workspace
              </span>
            </div>
          </div>
        </div>
        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-white text-slate-600 border border-slate-200 shrink-0">
          All Modes
        </span>
      </div>

      {/* Category Velocity Stats */}
      <div className={MODERN_PANEL_UI.card}>
        <div className={MODERN_PANEL_UI.sectionHeaderRow}>
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
            <LayoutDashboard className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
            {activeCategoryLabel}
          </span>
        </div>
        <div className="p-2.5 grid grid-cols-3 gap-1.5 bg-white">
          <div className="p-2 rounded-lg bg-slate-50/80 border border-slate-200/70">
            <div className="flex items-center gap-1 text-[10px] font-medium text-slate-500 mb-1">
              <BarChart2 className="h-3 w-3 text-indigo-600 shrink-0" />
              <span className="truncate">Total</span>
            </div>
            <div className="text-sm font-bold text-slate-900 leading-none tabular-nums">
              {quickStats.total}
            </div>
            <div className="text-[10px] text-slate-400 mt-1 truncate">
              {itemNoun}
            </div>
          </div>

          <div className="p-2 rounded-lg bg-slate-50/80 border border-slate-200/70">
            <div className="flex items-center gap-1 text-[10px] font-medium text-slate-500 mb-1">
              <TrendingUp className="h-3 w-3 text-emerald-600 shrink-0" />
              <span className="truncate">7 Days</span>
            </div>
            <div className="text-sm font-bold text-slate-900 leading-none tabular-nums">
              {quickStats.thisWeek}
            </div>
            <div className="text-[10px] text-slate-400 mt-1 truncate">
              recent
            </div>
          </div>

          <div className="p-2 rounded-lg bg-slate-50/80 border border-slate-200/70">
            <div className="flex items-center gap-1 text-[10px] font-medium text-slate-500 mb-1">
              <Clock className="h-3 w-3 text-indigo-600 shrink-0" />
              <span className="truncate">Wk Avg</span>
            </div>
            <div className="text-sm font-bold text-slate-900 leading-none tabular-nums">
              {quickStats.avgPerWeek}
            </div>
            <div className="text-[10px] text-slate-400 mt-1 truncate">
              / week
            </div>
          </div>
        </div>
      </div>

      {/* Interactive Chart Types Distribution */}
      {typeDistribution.length > 0 && (
        <div className={MODERN_PANEL_UI.card}>
          <div className={MODERN_PANEL_UI.sectionHeaderRow}>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 truncate">
              {activeTab === "templates" ? "Template Chart Types" : "Chart Types"}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              {filterType !== "all" && (
                <button
                  type="button"
                  tabIndex={interactive ? 0 : -1}
                  onClick={() => onSelectFilterType("all")}
                  className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-700 hover:underline cursor-pointer"
                >
                  Clear
                </button>
              )}
              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-white text-slate-500 border border-slate-200 tabular-nums">
                {typeDistribution.length}
              </span>
            </div>
          </div>
          <div className="p-3 bg-white space-y-3">
            {/* Multi-color proportion strip */}
            <div className="h-2 w-full rounded-full overflow-hidden flex bg-slate-100 border border-slate-200/70">
              {typeDistribution.map((item) => (
                <div
                  key={item.type}
                  className={item.color}
                  style={{ width: `${Math.max(item.percentage, 3)}%` }}
                  title={`${item.displayName}: ${item.count} (${item.percentage}%)`}
                />
              ))}
            </div>

            {/* Interactive Chart Type Filter Grid */}
            <div className="grid grid-cols-1 gap-1">
              {typeDistribution.map((item) => {
                const isSelected = filterType === item.type
                return (
                  <button
                    key={item.type}
                    type="button"
                    tabIndex={interactive ? 0 : -1}
                    onClick={() => {
                      onSelectFilterType(isSelected ? "all" : item.type)
                      onAfterSelectFilter?.()
                    }}
                    className={cn(
                      "flex items-center gap-2 text-xs py-1.5 px-2.5 rounded-lg transition-colors text-left cursor-pointer border min-w-0",
                      isSelected
                        ? "bg-indigo-50 border-indigo-200 text-indigo-700 font-semibold"
                        : "bg-slate-50/60 border-transparent text-slate-700 hover:bg-slate-100/80 hover:border-slate-200"
                    )}
                    title={`Click to filter by ${item.displayName}`}
                  >
                    <span className={`w-2 h-2 rounded-full ${item.color} shrink-0`} />
                    <span className="truncate flex-1 text-xs">{item.displayName}</span>
                    <span className="text-[11px] text-slate-500 shrink-0 tabular-nums font-medium">
                      {item.count} · {item.percentage}%
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      )}

      {/* Quick Studio Tips */}
      <div className={MODERN_PANEL_UI.card}>
        <div className={MODERN_PANEL_UI.sectionHeaderRow}>
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
            Workspace Tips
          </span>
        </div>
        <div className="p-3 bg-white">
          <ul className="text-xs text-slate-600 space-y-1.5 list-disc pl-4 leading-relaxed">
            <li>
              Use <strong className="text-indigo-700 font-semibold">Edit with AI</strong> on any card to iterate via chat prompts.
            </li>
            <li>
              Open <strong className="text-indigo-700 font-semibold">Advanced Editor</strong> for grid alignment, formatting, and HD export.
            </li>
            <li>
              Click any chart type above to filter your workspace view instantly.
            </li>
          </ul>
        </div>
      </div>
    </div>
  )
}

interface AnalyticsSidebarProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  totalCharts: number
  activeTab: "single" | "group" | "templates"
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
 * Mobile (<640px) slide-over Analytics drawer retained for compact viewports
 * while tablet & desktop render BoardAnalyticsContent inside ModernBoardLeftSidebar.
 */
export const AnalyticsSidebar = React.memo(function AnalyticsSidebar({
  open,
  onOpenChange,
  totalCharts,
  activeTab,
  quickStats,
  typeDistribution,
  filterType,
  onSelectFilterType,
}: AnalyticsSidebarProps) {
  useEffect(() => {
    if (!open) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onOpenChange(false)
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => {
      window.removeEventListener("keydown", handleKeyDown)
    }
  }, [open, onOpenChange])

  return (
    <div
      aria-hidden={!open}
      className={`fixed inset-0 z-[60] ${
        open ? "pointer-events-auto" : "pointer-events-none"
      }`}
    >
      <div
        onClick={() => onOpenChange(false)}
        className={`absolute inset-0 bg-slate-950/30 transition-opacity duration-150 ${
          open ? "opacity-100" : "opacity-0"
        }`}
        aria-hidden="true"
      />

      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Workspace Insights"
        style={{ contain: "layout paint" }}
        className={`fixed inset-y-0 right-0 h-[100dvh] w-[92vw] max-w-[380px] sm:inset-y-3 sm:right-3 sm:h-[calc(100dvh-1.5rem)] sm:w-[360px] sm:rounded-xl bg-white border-l sm:border border-slate-200 shadow-2xl flex flex-col overflow-hidden transform-gpu transition-transform duration-150 ease-out ${GeistSans.variable} ${GeistSans.className} font-sans ${
          open ? "translate-x-0" : "translate-x-[calc(100%+1.5rem)]"
        }`}
      >
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3 bg-white shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-indigo-50 border border-indigo-200/80 flex items-center justify-center text-indigo-600 shrink-0">
              <BarChart3 className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-slate-900 leading-tight truncate">
                Workspace Insights
              </h2>
              <p className="text-[11px] text-slate-500 truncate mt-0.5">
                Library stats &amp; distribution
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            tabIndex={open ? 0 : -1}
            className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            aria-label="Close Insights"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="modern-tools-scope flex-1 overflow-y-auto overscroll-contain p-4 bg-slate-50/40">
          <BoardAnalyticsContent
            totalCharts={totalCharts}
            activeTab={activeTab}
            quickStats={quickStats}
            typeDistribution={typeDistribution}
            filterType={filterType}
            onSelectFilterType={onSelectFilterType}
            onAfterSelectFilter={() => {
              if (typeof window !== "undefined" && window.innerWidth < 640) {
                onOpenChange(false)
              }
            }}
            interactive={open}
          />
        </div>
      </aside>
    </div>
  )
})
