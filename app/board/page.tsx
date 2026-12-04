"use client"

import React, { useState, useEffect, useMemo, useCallback } from "react"
import { useRouter } from "next/navigation"
import dynamic from "next/dynamic"
import { useAuth } from "@/components/auth/AuthProvider"
import { useHistoryStore, type Conversation } from "@/lib/history-store"
import { Button } from "@/components/ui/button"
import { SimpleProfileDropdown } from "@/components/ui/simple-profile-dropdown"
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet"
import { ChartCard } from "@/components/board/chart-card"
import { ModernBoardTopBar } from "@/components/board/modern-board-topbar"
import { ModernBoardLeftSidebar } from "@/components/board/modern-board-left-sidebar"
import { BoardToolbar } from "@/components/board/board-toolbar"
import { BoardEmptyState } from "@/components/board/board-empty-state"
import { MyImagesManager } from "@/components/board/my-images-manager"
import { getChartTypeDotColor, formatChartTypeName } from "@/lib/chart-type-meta"
import { cn } from "@/lib/utils"
import {
  BarChart3,
  Calendar,
  Check,
  ChevronDown,
  Clock,
  Edit3,
  Folder,
  Grid3x3,
  Image as ImageIcon,
  List,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react"

const ChartPreviewModal = dynamic(
  () => import("@/components/board/chart-preview-modal").then((m) => m.ChartPreviewModal),
  { ssr: false }
)
const AnalyticsSidebar = dynamic(
  () => import("@/components/board/analytics-sidebar").then((m) => m.AnalyticsSidebar),
  { ssr: false }
)

const BOARD_PAGE_SIZE = 12

export default function BoardPage() {
  const { user, sessionReady } = useAuth()
  const router = useRouter()

  const conversations = useHistoryStore((s) => s.conversations)
  const snapshotCache = useHistoryStore((s) => s.snapshotCache)
  const loadConversationsFromBackend = useHistoryStore(
    (s) => s.loadConversationsFromBackend
  )
  const hydrateSnapshots = useHistoryStore((s) => s.hydrateSnapshots)
  const loading = useHistoryStore((s) => s.loading)

  const [selectedChart, setSelectedChart] = useState<Conversation | null>(null)
  const [searchQuery, setSearchQuery] = useState("")
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid")
  const [sortBy, setSortBy] = useState<"newest" | "oldest" | "name">("newest")
  const [filterType, setFilterType] = useState<string>("all")
  const [activeTab, setActiveTab] = useState<"single" | "group" | "templates">("single")
  const [viewTab, setViewTab] = useState<"charts" | "images">("charts")
  const [visibleCount, setVisibleCount] = useState(BOARD_PAGE_SIZE)

  // Responsive sidebar & drawer states
  const [isWideDesktop, setIsWideDesktop] = useState(false)
  const [inspectorOpen, setInspectorOpen] = useState(false)
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false)
  const [isMobileAnalyticsOpen, setIsMobileAnalyticsOpen] = useState(false)
  const [isFilterSheetOpen, setIsFilterSheetOpen] = useState(false)

  // Cloud sync & batch hydration state
  const [isSyncing, setIsSyncing] = useState(false)
  const [syncCooldown, setSyncCooldown] = useState(0)
  const [imagesRefreshSignal, setImagesRefreshSignal] = useState(0)
  const [batchAttemptedIds, setBatchAttemptedIds] = useState<Set<string>>(() => new Set())
  const inFlightBatchIdsRef = React.useRef<Set<string>>(new Set())
  const searchInputRef = React.useRef<HTMLInputElement>(null)

  // Keep contextual panel collapsed initially; inline when opened on >=1280px, overlay drawer below 1280px
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1280px)")
    setIsWideDesktop(mq.matches)
    const onChange = (e: MediaQueryListEvent) => {
      setIsWideDesktop(e.matches)
      if (!e.matches) setInspectorOpen(false)
    }
    mq.addEventListener("change", onChange)
    return () => mq.removeEventListener("change", onChange)
  }, [])

  // Countdown for sync button indicator
  useEffect(() => {
    if (syncCooldown <= 0) return
    const timer = setTimeout(() => setSyncCooldown((c) => c - 1), 1000)
    return () => clearTimeout(timer)
  }, [syncCooldown])

  // Escape handler for mobile navigation drawer
  useEffect(() => {
    if (!isMobileMenuOpen) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsMobileMenuOpen(false)
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [isMobileMenuOpen])

  // Load conversations on mount once auth session is ready
  const userId = user?.id
  useEffect(() => {
    if (userId && sessionReady) {
      inFlightBatchIdsRef.current.clear()
      setBatchAttemptedIds(new Set())
      void loadConversationsFromBackend(false)
    }
  }, [userId, sessionReady, loadConversationsFromBackend])

  // Reset pagination when tab/search/filter changes
  useEffect(() => {
    setVisibleCount(BOARD_PAGE_SIZE)
  }, [activeTab, searchQuery, filterType])

  const handleSync = useCallback(async () => {
    if (isSyncing || syncCooldown > 0) return
    if (viewTab === "images") {
      setImagesRefreshSignal((n) => n + 1)
      setSyncCooldown(5)
      return
    }
    setIsSyncing(true)
    try {
      inFlightBatchIdsRef.current.clear()
      setBatchAttemptedIds(new Set())
      await loadConversationsFromBackend(true)
      setSyncCooldown(8)
    } finally {
      setIsSyncing(false)
    }
  }, [isSyncing, syncCooldown, viewTab, loadConversationsFromBackend])

  const chartTypes = useMemo(() => {
    const types = new Set<string>()
    conversations.forEach((conv) => {
      if (conv.snapshot?.chartType) {
        types.add(conv.snapshot.chartType)
      }
    })
    return Array.from(types).sort((a, b) =>
      formatChartTypeName(a).localeCompare(formatChartTypeName(b))
    )
  }, [conversations])

  const currentConversations = useMemo(() => {
    if (activeTab === "templates") {
      return conversations.filter((c) => c.is_template_mode)
    }
    if (activeTab === "single") {
      return conversations.filter(
        (c) => !c.is_template_mode && c.chart_mode !== "grouped"
      )
    }
    if (activeTab === "group") {
      return conversations.filter(
        (c) => !c.is_template_mode && c.chart_mode === "grouped"
      )
    }
    return conversations.filter((c) => !c.is_template_mode)
  }, [conversations, activeTab])

  const singleCount = useMemo(
    () =>
      conversations.filter(
        (c) => !c.is_template_mode && c.chart_mode !== "grouped"
      ).length,
    [conversations]
  )
  const groupCount = useMemo(
    () =>
      conversations.filter(
        (c) => !c.is_template_mode && c.chart_mode === "grouped"
      ).length,
    [conversations]
  )
  const templateCount = useMemo(
    () => conversations.filter((c) => c.is_template_mode).length,
    [conversations]
  )

  const typeDistribution = useMemo(() => {
    const typeCount: Record<string, number> = {}
    let total = 0
    currentConversations.forEach((conv) => {
      const type = conv.snapshot?.chartType
      if (type) {
        typeCount[type] = (typeCount[type] || 0) + 1
        total++
      }
    })

    return Object.entries(typeCount)
      .map(([type, count]) => ({
        type,
        displayName: formatChartTypeName(type),
        count,
        percentage: total > 0 ? Math.round((count / total) * 100) : 0,
        color: getChartTypeDotColor(type),
      }))
      .sort((a, b) => b.count - a.count)
  }, [currentConversations])

  const activeFiltersCount = useMemo(() => {
    let count = 0
    if (filterType !== "all") count++
    if (sortBy !== "newest") count++
    if (viewMode !== "grid") count++
    return count
  }, [filterType, sortBy, viewMode])

  const filteredConversations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    const filtered = currentConversations.filter((conv) => {
      if (q && !conv.title.toLowerCase().includes(q)) return false
      if (filterType !== "all" && conv.snapshot?.chartType !== filterType) {
        return false
      }
      return true
    })

    filtered.sort((a, b) => {
      switch (sortBy) {
        case "newest":
          return b.timestamp - a.timestamp
        case "oldest":
          return a.timestamp - b.timestamp
        case "name":
          return a.title.localeCompare(b.title)
        default:
          return 0
      }
    })

    return filtered
  }, [currentConversations, searchQuery, filterType, sortBy])

  const handleEdit = useCallback(
    (conv: Conversation) => {
      void useHistoryStore.getState().restoreConversation(conv.id)
      router.push("/aichat")
    },
    [router]
  )

  const handleEditInAdvanced = useCallback(
    (conv: Conversation) => {
      void useHistoryStore.getState().restoreConversation(conv.id)
      router.push("/editor")
    },
    [router]
  )

  const visibleConversations = useMemo(
    () => filteredConversations.slice(0, visibleCount),
    [filteredConversations, visibleCount]
  )

  const pendingBatchIds = useMemo(() => {
    if (viewTab !== "charts" || viewMode !== "grid") return []
    return visibleConversations
      .filter(
        (conv) =>
          conv.snapshot !== null &&
          !conv.snapshot?.chartData &&
          !snapshotCache[conv.id]?.chartData &&
          !batchAttemptedIds.has(conv.id)
      )
      .map((conv) => conv.id)
  }, [visibleConversations, snapshotCache, batchAttemptedIds, viewTab, viewMode])

  const pendingBatchSet = useMemo(() => new Set(pendingBatchIds), [pendingBatchIds])

  useEffect(() => {
    if (pendingBatchIds.length === 0) return
    const toFetch = pendingBatchIds.filter(
      (id) => !inFlightBatchIdsRef.current.has(id)
    )
    if (toFetch.length === 0) return

    toFetch.forEach((id) => inFlightBatchIdsRef.current.add(id))
    void hydrateSnapshots(toFetch).finally(() => {
      toFetch.forEach((id) => inFlightBatchIdsRef.current.delete(id))
      setBatchAttemptedIds((prev) => {
        const next = new Set(prev)
        toFetch.forEach((id) => next.add(id))
        return next
      })
    })
  }, [pendingBatchIds, hydrateSnapshots])

  const chartsGridContent = useMemo(
    () => (
      <div
        className={
          viewMode === "grid"
            ? "grid gap-4 sm:gap-5"
            : "space-y-2.5 max-w-5xl"
        }
        style={
          viewMode === "grid"
            ? { gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))" }
            : undefined
        }
      >
        {visibleConversations.map((conv) => (
          <ChartCard
            key={conv.id}
            conversation={conv}
            viewMode={viewMode}
            deferSnapshotFetch={pendingBatchSet.has(conv.id)}
            onPreview={setSelectedChart}
            onEdit={handleEdit}
            onEditInAdvanced={handleEditInAdvanced}
          />
        ))}
      </div>
    ),
    [visibleConversations, viewMode, pendingBatchSet, handleEdit, handleEditInAdvanced]
  )

  const quickStats = useMemo(() => {
    const total = currentConversations.length
    const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000
    const thisWeek = currentConversations.filter(
      (conv) => conv.timestamp > weekAgo
    ).length
    const fourWeeksAgo = Date.now() - 28 * 24 * 60 * 60 * 1000
    const lastMonth = currentConversations.filter(
      (conv) => conv.timestamp > fourWeeksAgo
    ).length
    return {
      total,
      thisWeek,
      avgPerWeek: Math.round(lastMonth / 4),
    }
  }, [currentConversations])

  const remainingCount = Math.max(0, filteredConversations.length - visibleCount)

  return (
    <div className="flex-1 flex flex-col min-w-0 h-full w-full overflow-hidden bg-white">
      {/* Unified Studio Topbar (h-[52px]) */}
      <ModernBoardTopBar
        viewTab={viewTab}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        searchInputRef={searchInputRef}
        allConversations={conversations}
        isSyncing={isSyncing || (loading && conversations.length > 0)}
        syncCooldown={syncCooldown}
        onSync={() => void handleSync()}
        onOpenMobileMenu={() => setIsMobileMenuOpen(true)}
      />

      {/* Main Workspace Row */}
      <div className="flex-1 flex min-w-0 min-h-0 w-full bg-white overflow-hidden relative">
        <ModernBoardLeftSidebar
          viewTab={viewTab}
          onSelectViewTab={setViewTab}
          activeTab={activeTab}
          onSelectChartTab={setActiveTab}
          singleCount={singleCount}
          groupCount={groupCount}
          templateCount={templateCount}
          inspectorOpen={inspectorOpen}
          onInspectorOpenChange={setInspectorOpen}
          isWideDesktop={isWideDesktop}
          allConversations={conversations}
          quickStats={quickStats}
          typeDistribution={typeDistribution}
          filterType={filterType}
          onSelectFilterType={setFilterType}
        />

        {/* Center Gallery Workspace */}
        <div className="flex-1 min-w-0 h-full flex flex-col overflow-hidden bg-slate-50/40">
          <BoardToolbar
            viewTab={viewTab}
            onSelectViewTab={setViewTab}
            activeTab={activeTab}
            onSelectChartTab={setActiveTab}
            totalInActiveTab={currentConversations.length}
            filteredCount={filteredConversations.length}
            singleCount={singleCount}
            groupCount={groupCount}
            templateCount={templateCount}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            filterType={filterType}
            onFilterTypeChange={setFilterType}
            chartTypes={chartTypes}
            sortBy={sortBy}
            onSortChange={setSortBy}
            viewMode={viewMode}
            onViewModeChange={setViewMode}
            activeFiltersCount={activeFiltersCount}
            onOpenMobileAnalytics={() => setIsMobileAnalyticsOpen(true)}
            onOpenMobileFilters={() => setIsFilterSheetOpen(true)}
          />

          {/* Scrollable Gallery Canvas */}
          <main className="flex-1 min-h-0 overflow-y-auto px-3 sm:px-5 lg:px-6 py-4 sm:py-5">
            {loading && conversations.length === 0 && viewTab === "charts" ? (
              <div className="flex flex-col items-center justify-center h-full min-h-[260px] gap-3">
                <div className="w-9 h-9 rounded-full border-[3px] border-slate-200 border-t-indigo-600 animate-spin" />
                <div className="text-center">
                  <p className="text-sm font-semibold text-slate-800">
                    Loading Dashboard
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Fetching your saved charts...
                  </p>
                </div>
              </div>
            ) : (
              <div className="max-w-7xl mx-auto">
                {viewTab === "charts" ? (
                  filteredConversations.length === 0 ? (
                    <BoardEmptyState
                      activeTab={activeTab}
                      hasActiveFilters={Boolean(searchQuery || filterType !== "all")}
                      onClearFilters={() => {
                        setSearchQuery("")
                        setFilterType("all")
                      }}
                    />
                  ) : (
                    <div className="space-y-5 pb-6">
                      {chartsGridContent}

                      {remainingCount > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setVisibleCount((prev) => prev + BOARD_PAGE_SIZE)
                          }
                          className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-slate-200/80 bg-white hover:bg-slate-50 hover:border-indigo-200 text-xs font-semibold text-slate-700 transition-colors cursor-pointer"
                        >
                          <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
                          <span>Load More Charts</span>
                          <span className="px-1.5 py-0.5 rounded-md bg-slate-100 text-[10px] font-semibold text-slate-600 tabular-nums">
                            {remainingCount} more
                          </span>
                        </button>
                      )}
                    </div>
                  )
                ) : (
                  <div className="pb-6">
                    <MyImagesManager
                      loadConversationsFromBackend={loadConversationsFromBackend}
                      searchQuery={searchQuery}
                      refreshSignal={imagesRefreshSignal}
                    />
                  </div>
                )}
              </div>
            )}
          </main>
        </div>
      </div>

      {/* Mobile Navigation Sandwich Drawer (< 450px, matching MobileAiChatView) */}
      <div
        className={`fixed inset-0 z-[90] phab:hidden transition-opacity duration-150 ${
          isMobileMenuOpen
            ? "opacity-100 pointer-events-auto"
            : "opacity-0 pointer-events-none"
        }`}
      >
        <div
          onClick={() => setIsMobileMenuOpen(false)}
          className="absolute inset-0 bg-slate-900/60"
          aria-hidden="true"
        />

        <aside
          role="dialog"
          aria-modal="true"
          aria-label="Navigation Menu"
          className={`absolute inset-y-0 left-0 w-[85vw] max-w-[340px] bg-white border-r border-slate-200 flex flex-col shadow-2xl transform-gpu transition-transform duration-150 ease-out font-sans ${
            isMobileMenuOpen ? "translate-x-0" : "-translate-x-full"
          }`}
        >
          <div className="p-4 border-b border-slate-100 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2">
              <img
                src="/images/aichartor-icon-logo.png"
                alt="AIChartor"
                className="w-6 h-6 object-contain shrink-0"
              />
              <span className="text-sm font-semibold text-slate-800 tracking-tight">
                AIChartor
              </span>
            </div>
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(false)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
              aria-label="Close Navigation Menu"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-4">
            <div>
              <div className="px-2.5 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Library
              </div>
              <div className="space-y-1">
                <button
                  type="button"
                  onClick={() => {
                    setViewTab("charts")
                    setIsMobileMenuOpen(false)
                  }}
                  className={cn(
                    "w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer",
                    viewTab === "charts"
                      ? "bg-indigo-50 text-indigo-700"
                      : "text-slate-700 hover:bg-slate-50"
                  )}
                >
                  <BarChart3
                    className={cn(
                      "h-4 w-4 shrink-0",
                      viewTab === "charts" ? "text-indigo-600" : "text-slate-400"
                    )}
                  />
                  <span className="flex-1 text-left">My Charts</span>
                  <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded-md bg-slate-100 text-slate-600 tabular-nums">
                    {conversations.length}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setViewTab("images")
                    setIsMobileMenuOpen(false)
                  }}
                  className={cn(
                    "w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer",
                    viewTab === "images"
                      ? "bg-indigo-50 text-indigo-700"
                      : "text-slate-700 hover:bg-slate-50"
                  )}
                >
                  <ImageIcon
                    className={cn(
                      "h-4 w-4 shrink-0",
                      viewTab === "images" ? "text-indigo-600" : "text-slate-400"
                    )}
                  />
                  <span className="flex-1 text-left">My Images</span>
                </button>
              </div>
            </div>

            <div className="border-t border-slate-100" />

            <div>
              <div className="px-2.5 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Workspaces
              </div>
              <div className="space-y-1">
                <button
                  type="button"
                  onClick={() => {
                    router.push("/aichat")
                    setIsMobileMenuOpen(false)
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 transition-colors cursor-pointer"
                >
                  <Sparkles className="h-4 w-4 text-indigo-600 shrink-0" />
                  <span className="flex-1 text-left">AI Chart</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    router.push("/editor")
                    setIsMobileMenuOpen(false)
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  <Edit3 className="h-4 w-4 text-slate-500 shrink-0" />
                  <span className="flex-1 text-left">Advanced Editor</span>
                </button>
              </div>
            </div>
          </div>

          <div className="border-t border-slate-100 p-3.5 bg-slate-50/50 shrink-0">
            <div className="flex items-center gap-2.5">
              <SimpleProfileDropdown size="sm" />
              <span className="text-xs font-medium text-slate-600 truncate">
                {user?.email || "Signed in"}
              </span>
            </div>
          </div>
        </aside>
      </div>

      {/* Mobile (< 450px) Insights Slide-Over Drawer */}
      <AnalyticsSidebar
        open={isMobileAnalyticsOpen}
        onOpenChange={setIsMobileAnalyticsOpen}
        totalCharts={conversations.length}
        activeTab={activeTab}
        quickStats={quickStats}
        typeDistribution={typeDistribution}
        filterType={filterType}
        onSelectFilterType={setFilterType}
      />

      {/* Mobile (< 640px) Bottom Filter & Sort Sheet */}
      <Sheet open={isFilterSheetOpen} onOpenChange={setIsFilterSheetOpen}>
        <SheetContent
          side="bottom"
          className="rounded-t-2xl max-h-[85vh] overflow-y-auto p-4 sm:p-5 bg-white border-t border-slate-200 font-sans"
        >
          <SheetHeader className="text-left pb-3 border-b border-slate-100">
            <div className="flex items-center justify-between">
              <SheetTitle className="text-xs font-semibold uppercase tracking-wider text-slate-800 flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-indigo-600" />
                Filter &amp; Sort
              </SheetTitle>
              {activeFiltersCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setFilterType("all")
                    setSortBy("newest")
                    setViewMode("grid")
                  }}
                  className="text-xs font-semibold text-indigo-600 hover:underline cursor-pointer"
                >
                  Reset All
                </button>
              )}
            </div>
            <SheetDescription className="sr-only">
              Quick filters, sorting, and view layout settings
            </SheetDescription>
          </SheetHeader>

          <div className="py-4 space-y-4">
            {/* View Mode Layout */}
            <div>
              <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 block mb-2">
                View Layout
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setViewMode("grid")}
                  className={cn(
                    "flex items-center justify-center gap-2 py-2 px-3 rounded-lg border text-xs font-semibold transition-colors cursor-pointer",
                    viewMode === "grid"
                      ? "bg-indigo-50 border-indigo-200 text-indigo-700"
                      : "bg-slate-50 border-slate-200 text-slate-600"
                  )}
                >
                  <Grid3x3 className="h-4 w-4" />
                  Grid View
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("list")}
                  className={cn(
                    "flex items-center justify-center gap-2 py-2 px-3 rounded-lg border text-xs font-semibold transition-colors cursor-pointer",
                    viewMode === "list"
                      ? "bg-indigo-50 border-indigo-200 text-indigo-700"
                      : "bg-slate-50 border-slate-200 text-slate-600"
                  )}
                >
                  <List className="h-4 w-4" />
                  List View
                </button>
              </div>
            </div>

            {/* Sort Order (only real sort options) */}
            <div>
              <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 block mb-2">
                Sort By
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: "newest", label: "Newest", icon: Clock },
                    { id: "oldest", label: "Oldest", icon: Calendar },
                    { id: "name", label: "Name", icon: Settings2 },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSortBy(item.id)}
                      className={cn(
                        "flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer",
                        sortBy === item.id
                          ? "bg-indigo-50 border-indigo-200 text-indigo-700"
                          : "bg-slate-50 border-slate-200 text-slate-600"
                      )}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {item.label}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Chart Type Filter */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Chart Type
                </label>
                {filterType !== "all" && (
                  <span className="text-[11px] text-indigo-600 font-medium">
                    {formatChartTypeName(filterType)}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-1.5 max-h-48 overflow-y-auto pr-1">
                <button
                  type="button"
                  onClick={() => setFilterType("all")}
                  className={cn(
                    "flex items-center justify-between py-1.5 px-2.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer",
                    filterType === "all"
                      ? "bg-indigo-50 border-indigo-200 text-indigo-700"
                      : "bg-slate-50 border-slate-200 text-slate-600"
                  )}
                >
                  <span className="flex items-center gap-2">
                    <Folder className="h-3.5 w-3.5 text-slate-400" />
                    All Types
                  </span>
                  {filterType === "all" && (
                    <Check className="h-3.5 w-3.5 text-indigo-600" />
                  )}
                </button>
                {chartTypes.map((type) => {
                  const isSelected = filterType === type
                  return (
                    <button
                      key={type}
                      type="button"
                      onClick={() => setFilterType(isSelected ? "all" : type)}
                      className={cn(
                        "flex items-center justify-between py-1.5 px-2.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer",
                        isSelected
                          ? "bg-indigo-50 border-indigo-200 text-indigo-700"
                          : "bg-slate-50 border-slate-200 text-slate-600"
                      )}
                    >
                      <span className="flex items-center gap-2 truncate">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${getChartTypeDotColor(
                            type
                          )}`}
                        />
                        <span className="truncate">{formatChartTypeName(type)}</span>
                      </span>
                      {isSelected && (
                        <Check className="h-3.5 w-3.5 text-indigo-600 shrink-0 ml-1" />
                      )}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100">
              <Button
                type="button"
                onClick={() => setIsFilterSheetOpen(false)}
                className="w-full h-9 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold shadow-none cursor-pointer"
              >
                Apply &amp; Close
              </Button>
            </div>
          </div>
        </SheetContent>
      </Sheet>

      {/* Chart Preview Studio Modal */}
      {selectedChart && (
        <ChartPreviewModal
          conversation={selectedChart}
          onClose={() => setSelectedChart(null)}
          onEdit={handleEdit}
          onEditInAdvanced={handleEditInAdvanced}
        />
      )}
    </div>
  )
}
