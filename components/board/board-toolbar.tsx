"use client"

import React from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { MODERN_PANEL_UI } from "@/components/editor/modern-panel-context"
import { getChartTypeDotColor, formatChartTypeName } from "@/lib/chart-type-meta"
import { cn } from "@/lib/utils"
import {
  BarChart2,
  BarChart3,
  Calendar,
  Check,
  Clock,
  Filter,
  Folder,
  Grid3x3,
  Image as ImageIcon,
  Layers,
  LayoutTemplate,
  List,
  RefreshCw,
  Search,
  Settings2,
  SlidersHorizontal,
  SortAsc,
  SortDesc,
  X,
} from "lucide-react"

interface BoardToolbarProps {
  viewTab: "charts" | "images"
  onSelectViewTab: (tab: "charts" | "images") => void
  activeTab: "single" | "group" | "templates"
  onSelectChartTab: (tab: "single" | "group" | "templates") => void
  totalInActiveTab: number
  filteredCount: number
  singleCount: number
  groupCount: number
  templateCount: number
  searchQuery: string
  onSearchChange: (q: string) => void
  filterType: string
  onFilterTypeChange: (type: string) => void
  chartTypes: string[]
  sortBy: "newest" | "oldest" | "name"
  onSortChange: (sort: "newest" | "oldest" | "name") => void
  viewMode: "grid" | "list"
  onViewModeChange: (mode: "grid" | "list") => void
  activeFiltersCount: number
  onOpenMobileAnalytics: () => void
  onOpenMobileFilters: () => void
  isSyncing?: boolean
  syncCooldown?: number
  onSync?: () => void
}

/**
 * Clean center-canvas gallery toolbar modeled after FormatGallery's header + filter strip,
 * using MODERN_PANEL_UI segmented controls and Indigo/Slate tokens.
 */
export function BoardToolbar({
  viewTab,
  onSelectViewTab,
  activeTab,
  onSelectChartTab,
  totalInActiveTab,
  filteredCount,
  singleCount,
  groupCount,
  templateCount,
  searchQuery,
  onSearchChange,
  filterType,
  onFilterTypeChange,
  chartTypes,
  sortBy,
  onSortChange,
  viewMode,
  onViewModeChange,
  activeFiltersCount,
  onOpenMobileAnalytics,
  onOpenMobileFilters,
  isSyncing = false,
  syncCooldown = 0,
  onSync,
}: BoardToolbarProps) {
  const sectionTitle =
    viewTab === "images"
      ? "My Uploaded Images"
      : activeTab === "templates"
      ? "Templates"
      : activeTab === "group"
      ? "Group Charts"
      : "Single Charts"

  return (
    <div className="bg-white border-b border-slate-200/60 px-3 sm:px-5 lg:px-6 py-2.5 flex flex-col gap-2 shrink-0 antialiased z-10">
      {/* Main Toolbar Row */}
      <div className="flex items-center justify-between gap-2 min-w-0">
        {/* Left: Active View Heading & Count */}
        <div className="flex items-center gap-2 min-w-0">
          <h1 className="text-sm font-semibold text-slate-900 truncate tracking-tight">
            {sectionTitle}
          </h1>
          {viewTab === "charts" && (
            <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[11px] font-semibold tabular-nums shrink-0">
              {filteredCount !== totalInActiveTab
                ? `${filteredCount} of ${totalInActiveTab}`
                : totalInActiveTab}
            </span>
          )}
        </div>

        {/* Right: Controls (Charts View) */}
        {viewTab === "charts" && (
          <div className="modern-tools-scope flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Chart Type Filter (Icon-only, desktop/tablet md+) */}
            <div className="hidden md:flex items-center gap-1">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label={
                      filterType === "all"
                        ? "Filter by chart type"
                        : `Filtered by ${formatChartTypeName(filterType)}`
                    }
                    title={
                      filterType === "all"
                        ? "Filter by Type"
                        : `Type: ${formatChartTypeName(filterType)}`
                    }
                    className={cn(
                      "relative h-8 w-8 p-0 rounded-lg border border-transparent transition-colors flex items-center justify-center shrink-0 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-indigo-500",
                      filterType !== "all"
                        ? "bg-indigo-50 text-indigo-700 hover:border-indigo-200 hover:bg-indigo-100/70"
                        : "bg-transparent text-slate-600 hover:bg-slate-50 hover:border-slate-200 hover:text-slate-900"
                    )}
                  >
                    <Filter className="h-4 w-4 shrink-0" strokeWidth={1.8} />
                    {filterType !== "all" && (
                      <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-indigo-600" />
                    )}
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  className="w-52 max-h-[280px] overflow-y-auto font-sans rounded-xl border-slate-200 shadow-lg p-1"
                >
                  <DropdownMenuItem
                    onClick={() => onFilterTypeChange("all")}
                    className="focus:bg-indigo-50 focus:text-indigo-700 text-xs py-2 rounded-lg cursor-pointer"
                  >
                    <Folder className="h-3.5 w-3.5 mr-2 text-slate-400" />
                    All Types
                  </DropdownMenuItem>
                  <DropdownMenuSeparator className="my-1 bg-slate-100" />
                  {chartTypes.map((type) => {
                    const isSelected = filterType === type
                    return (
                      <DropdownMenuItem
                        key={type}
                        onClick={() => onFilterTypeChange(type)}
                        className="focus:bg-indigo-50 focus:text-indigo-700 text-xs py-2 rounded-lg cursor-pointer justify-between"
                      >
                        <div className="flex items-center gap-2 truncate">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${getChartTypeDotColor(
                              type
                            )}`}
                          />
                          <span className="truncate">{formatChartTypeName(type)}</span>
                        </div>
                        {isSelected && (
                          <Check className="h-3.5 w-3.5 text-indigo-600 shrink-0 ml-1" />
                        )}
                      </DropdownMenuItem>
                    )
                  })}
                </DropdownMenuContent>
              </DropdownMenu>

              {/* Sort Dropdown (only real supported sort keys: newest | oldest | name) */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label={`Sort: ${
                      sortBy === "newest"
                        ? "Newest First"
                        : sortBy === "oldest"
                        ? "Oldest First"
                        : "Alphabetical"
                    }`}
                    title={`Sort: ${
                      sortBy === "newest"
                        ? "Newest First"
                        : sortBy === "oldest"
                        ? "Oldest First"
                        : "Alphabetical"
                    }`}
                    className={cn(
                      "h-8 w-8 p-0 rounded-lg border border-transparent transition-colors flex items-center justify-center shrink-0 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-indigo-500",
                      sortBy !== "newest"
                        ? "bg-indigo-50 text-indigo-700 hover:border-indigo-200 hover:bg-indigo-100/70"
                        : "bg-transparent text-slate-600 hover:bg-slate-50 hover:border-slate-200 hover:text-slate-900"
                    )}
                  >
                    {sortBy === "oldest" ? (
                      <SortAsc className="h-4 w-4 shrink-0" strokeWidth={1.8} />
                    ) : (
                      <SortDesc className="h-4 w-4 shrink-0" strokeWidth={1.8} />
                    )}
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  className="w-44 font-sans rounded-xl border-slate-200 shadow-lg p-1"
                >
                  <DropdownMenuItem
                    onClick={() => onSortChange("newest")}
                    className="focus:bg-indigo-50 focus:text-indigo-700 text-xs py-2 rounded-lg cursor-pointer justify-between"
                  >
                    <span className="flex items-center">
                      <Clock className="h-3.5 w-3.5 mr-2 text-slate-400" />
                      Newest First
                    </span>
                    {sortBy === "newest" && (
                      <Check className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
                    )}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => onSortChange("oldest")}
                    className="focus:bg-indigo-50 focus:text-indigo-700 text-xs py-2 rounded-lg cursor-pointer justify-between"
                  >
                    <span className="flex items-center">
                      <Calendar className="h-3.5 w-3.5 mr-2 text-slate-400" />
                      Oldest First
                    </span>
                    {sortBy === "oldest" && (
                      <Check className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
                    )}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => onSortChange("name")}
                    className="focus:bg-indigo-50 focus:text-indigo-700 text-xs py-2 rounded-lg cursor-pointer justify-between"
                  >
                    <span className="flex items-center">
                      <Settings2 className="h-3.5 w-3.5 mr-2 text-slate-400" />
                      Alphabetical
                    </span>
                    {sortBy === "name" && (
                      <Check className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
                    )}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

              {/* View Mode Segmented Control (exact MODERN_PANEL_UI.segTrack) */}
              <div
                role="tablist"
                aria-label="View layout"
                className={cn(
                  MODERN_PANEL_UI.segTrack,
                  "h-8 flex items-center gap-0.5 shrink-0"
                )}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === "grid"}
                  onClick={() => onViewModeChange("grid")}
                  className={cn(
                    "h-full px-2 rounded-[6px] transition-colors flex items-center justify-center cursor-pointer",
                    viewMode === "grid"
                      ? "bg-white text-indigo-700 font-semibold shadow-2xs"
                      : "text-slate-500 hover:text-slate-900"
                  )}
                  title="Grid View"
                >
                  <Grid3x3 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === "list"}
                  onClick={() => onViewModeChange("list")}
                  className={cn(
                    "h-full px-2 rounded-[6px] transition-colors flex items-center justify-center cursor-pointer",
                    viewMode === "list"
                      ? "bg-white text-indigo-700 font-semibold shadow-2xs"
                      : "text-slate-500 hover:text-slate-900"
                  )}
                  title="List View"
                >
                  <List className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Mobile (< 768px) Filter Sheet + Insights Buttons */}
            <div className="flex md:hidden items-center gap-1.5">
              <button
                type="button"
                onClick={onOpenMobileFilters}
                className={cn(
                  "relative h-8 px-2.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer",
                  activeFiltersCount > 0
                    ? "bg-indigo-50 border-indigo-200 text-indigo-700"
                    : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                )}
                aria-label="Filter and sort options"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
                <span>Filter</span>
                {activeFiltersCount > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-indigo-600 text-white text-[10px] font-bold">
                    {activeFiltersCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={onOpenMobileAnalytics}
                className="flex md:hidden h-8 w-8 rounded-lg border border-slate-200 bg-white text-indigo-600 hover:bg-indigo-50 items-center justify-center cursor-pointer"
                aria-label="Open Workspace Insights"
                title="Insights"
              >
                <BarChart3 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Mobile & Compact Tablet Search Row (< 768px) */}
      <div className="md:hidden flex items-center gap-1.5 w-full">
        <div className="relative flex-1 min-w-0">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={
              viewTab === "images"
                ? "Search uploaded images..."
                : "Search saved charts & templates..."
            }
            className="mobile-input-no-zoom h-9 w-full pl-8 pr-7 text-xs text-slate-800 placeholder-slate-400 bg-slate-50/80 border border-slate-200/80 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400 transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded text-slate-400 hover:text-slate-700 cursor-pointer"
              aria-label="Clear search"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
        {onSync && (
          <button
            type="button"
            onClick={onSync}
            disabled={isSyncing || syncCooldown > 0}
            className="h-9 w-9 rounded-lg border border-slate-200/80 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-50 flex items-center justify-center shrink-0 cursor-pointer"
            title={syncCooldown > 0 ? "Synced" : "Sync library"}
            aria-label="Sync library"
          >
            {isSyncing ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#7B4CE8]" />
            ) : syncCooldown > 0 ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
          </button>
        )}
      </div>

      {/* Mobile (< 768px) Quick Category Tabs Strip (replaces hidden 78px rail) */}
      <div
        role="tablist"
        aria-label="Mobile dashboard sections"
        className={cn(
          MODERN_PANEL_UI.segTrack,
          "flex md:hidden items-center gap-0.5 overflow-x-auto no-scrollbar"
        )}
      >
        {(
          [
            { key: "single", label: "Single", count: singleCount, icon: BarChart2 },
            { key: "group", label: "Group", count: groupCount, icon: Layers },
            { key: "templates", label: "Templates", count: templateCount, icon: LayoutTemplate },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon
          const active = viewTab === "charts" && activeTab === tab.key
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                onSelectViewTab("charts")
                onSelectChartTab(tab.key)
              }}
              className={cn(
                MODERN_PANEL_UI.segItemBase,
                "flex-1 py-1 px-2 flex items-center justify-center gap-1 whitespace-nowrap",
                active && "bg-white text-indigo-700 font-semibold shadow-2xs"
              )}
            >
              <Icon className="w-3 h-3 shrink-0" />
              <span>{tab.label}</span>
              <span className="text-[10px] opacity-70 tabular-nums">({tab.count})</span>
            </button>
          )
        })}
        <button
          type="button"
          role="tab"
          aria-selected={viewTab === "images"}
          onClick={() => onSelectViewTab("images")}
          className={cn(
            MODERN_PANEL_UI.segItemBase,
            "flex-1 py-1 px-2 flex items-center justify-center gap-1 whitespace-nowrap",
            viewTab === "images" && "bg-white text-indigo-700 font-semibold shadow-2xs"
          )}
        >
          <ImageIcon className="w-3 h-3 shrink-0" />
          <span>Images</span>
        </button>
      </div>

      {/* Active Filter Chips Row */}
      {viewTab === "charts" && (searchQuery || filterType !== "all") && (
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          <span className="text-[11px] text-slate-500">Filters:</span>
          {searchQuery && (
            <Badge
              variant="secondary"
              className="gap-1 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200/80 shadow-none text-[11px] font-medium py-0.5 px-2"
            >
              Search: &ldquo;{searchQuery}&rdquo;
              <button
                type="button"
                onClick={() => onSearchChange("")}
                className="ml-0.5 hover:bg-indigo-100 rounded p-0.5 transition-colors cursor-pointer"
                aria-label="Clear search filter"
              >
                <X className="h-3 w-3 text-indigo-500" />
              </button>
            </Badge>
          )}
          {filterType !== "all" && (
            <Badge
              variant="secondary"
              className="gap-1 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200/80 shadow-none text-[11px] font-medium py-0.5 px-2"
            >
              Type: {formatChartTypeName(filterType)}
              <button
                type="button"
                onClick={() => onFilterTypeChange("all")}
                className="ml-0.5 hover:bg-indigo-100 rounded p-0.5 transition-colors cursor-pointer"
                aria-label="Clear type filter"
              >
                <X className="h-3 w-3 text-indigo-500" />
              </button>
            </Badge>
          )}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              onSearchChange("")
              onFilterTypeChange("all")
            }}
            className="text-[11px] h-6 px-2 text-indigo-600 hover:text-indigo-700 hover:bg-indigo-50 font-semibold cursor-pointer"
          >
            Clear all
          </Button>
        </div>
      )}
    </div>
  )
}
