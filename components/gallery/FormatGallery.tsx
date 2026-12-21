"use client"

import React, { useEffect, useState, useMemo, useRef } from "react"
import { useFormatGalleryStore } from "@/lib/stores/format-gallery-store"
import { useChartStore } from "@/lib/chart-store"
import { useTemplateStore } from "@/lib/template-store"
import { dataService } from "@/lib/data-service"
import { VariantCard } from "@/components/gallery/VariantCard"
import { extractContentFromChartData, renderFormat, generateGalleryVariants } from "@/lib/variant-engine"
import type { FormatCategory, LLMContentPackage, RenderedFormat } from "@/lib/format-types"
import { X, Layers, SlidersHorizontal, LayoutGrid, BarChart3, ChevronLeft, Check, StickyNote, Code2, Trash2, Plus, Info, Eye, RefreshCw, Search, ChevronDown } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { HistoryDropdown } from "@/components/history-dropdown"
import { SimpleProfileDropdown } from "@/components/ui/simple-profile-dropdown"
import { getStandardAspectRatio } from "@/lib/utils/dimension-utils"
import { FormatRichEditorDialog } from "@/components/format/FormatRichEditorDialog"
import { trackUnsplashDownload } from "@/lib/utils/unsplash-utils"
import { cn } from "@/lib/utils"
import { getImageShapeGeometry } from "@/lib/format-image-shapes"
import { useShallow } from "zustand/react/shallow"

const FORMAT_PAGE_SIZE = 9

// Available dimension filters
const DIMENSION_OPTIONS = [
  { label: 'All Sizes', value: '' },
  { label: '1:1 Square', value: '1:1' },
  { label: '4:5 Portrait', value: '4:5' },
  { label: '9:16 Story', value: '9:16' },
  { label: '16:9 Wide', value: '16:9' },
  { label: '3:2 Standard', value: '3:2' },
  { label: '1.91:1 Banner', value: '1.91:1' },
]

// Category filter options
const CATEGORY_OPTIONS: { label: string; value: string }[] = [
  { label: 'All', value: '' },
  { label: 'Infographic', value: 'infographic' },
  { label: 'Social', value: 'social' },
  { label: 'Report', value: 'report' },
  { label: 'Presentation', value: 'presentation' },
  { label: 'Template', value: 'template' },
]

// Ghost icon button style: borderless at rest, bordered only on hover/focus
const HEADER_ICON_BTN_BASE =
  "h-7 w-7 rounded-lg border border-transparent text-slate-500 hover:border-slate-200/90 hover:bg-white hover:shadow-sm focus:border-slate-200/90 focus:bg-white focus-visible:border-indigo-300 focus-visible:ring-2 focus-visible:ring-indigo-500/15 transition-colors flex items-center justify-center cursor-pointer shrink-0 outline-none focus:outline-none"

interface FormatGalleryProps {
  leftSidebarOpen?: boolean;
  setLeftSidebarOpen?: (open: boolean) => void;
}

export function FormatGallery({ leftSidebarOpen, setLeftSidebarOpen }: FormatGalleryProps) {
  const {
    formats,
    userFormats,
    isLoadingFormats,
    isLoadingUserFormats,
    filters,
    setFilters,
    clearFilters,
    selectedFormatId,
    setSelectedFormat,
    closeGallery,
    contextualImageUrl,
    setContextualImageUrl,
    formatZoneNotes,
    setFormatZoneNote,
    clearFormatZoneNote,
    loadFormats,
  } = useFormatGalleryStore(useShallow((s) => ({ formats: s.formats, userFormats: s.userFormats, isLoadingFormats: s.isLoadingFormats, isLoadingUserFormats: s.isLoadingUserFormats, filters: s.filters, setFilters: s.setFilters, clearFilters: s.clearFilters, selectedFormatId: s.selectedFormatId, setSelectedFormat: s.setSelectedFormat, closeGallery: s.closeGallery, contextualImageUrl: s.contextualImageUrl, setContextualImageUrl: s.setContextualImageUrl, formatZoneNotes: s.formatZoneNotes, setFormatZoneNote: s.setFormatZoneNote, clearFormatZoneNote: s.clearFormatZoneNote, loadFormats: s.loadFormats })))

  const [showFilters, setShowFilters] = useState(false)
  const [activeTab, setActiveTab] = useState<'official' | 'mine'>('official')
  const [previewFormatId, setPreviewFormatId] = useState<string | null>(null)
  const [expandedNotes, setExpandedNotes] = useState<Record<string, boolean>>({})
  const [searchQuery, setSearchQuery] = useState('')
  const [syncCooldown, setSyncCooldown] = useState(0)
  const [visibleCount, setVisibleCount] = useState(FORMAT_PAGE_SIZE)
  const gridContainerRef = useRef<HTMLDivElement | null>(null)
  const [cardStageWidth, setCardStageWidth] = useState(340)

  // Single ResizeObserver on grid reads exact computed column count so previews never clip at any sidebar width
  useEffect(() => {
    const el = gridContainerRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    let raf = 0
    const updateWidth = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const w = el.clientWidth
        if (!w) return
        const trackStr = getComputedStyle(el).gridTemplateColumns.trim()
        const cols = trackStr ? Math.max(1, trackStr.split(/\s+/).length) : 1
        const colW = Math.floor((w - (cols - 1) * 16) / cols)
        const safeStageW = Math.max(180, colW - 28)
        setCardStageWidth((prev) => (Math.abs(prev - safeStageW) > 4 ? safeStageW : prev))
      })
    }
    updateWidth()
    const observer = new ResizeObserver(updateWidth)
    observer.observe(el)
    return () => {
      cancelAnimationFrame(raf)
      observer.disconnect()
    }
  }, [previewFormatId, visibleCount, activeTab])

  // Reset visible count when filters or search changes
  useEffect(() => {
    setVisibleCount(FORMAT_PAGE_SIZE)
  }, [filters.category, filters.dimension, searchQuery])

  // Countdown timer for sync cooldown
  useEffect(() => {
    if (syncCooldown > 0) {
      const timer = setTimeout(() => setSyncCooldown(syncCooldown - 1), 1000)
      return () => clearTimeout(timer)
    }
  }, [syncCooldown])

  // Mock template content package to serve high-fidelity real previews when no user chart exists
  const MOCK_CONTENT_PACKAGE = useMemo(() => ({
    title: "Top 6 Countries by Smartphone Users",
    subtitle: "Projected number of smartphone users (in millions)",
    body: "China leads with 950M, followed by India (780M) and the United States (280M). Brazil follow closely at 165M.",
    source: "Source: Statista Global Survey 2025",
    callout: "950M — China Leads",
    stats: [
      { value: "950M", label: "China" },
      { value: "780M", label: "India" },
      { value: "165M", label: "Brazil" },
    ],
    keywords: ["smartphone", "users", "technology", "global"],
    dataStory: "ranking",
    chartData: {
      labels: ["China", "India", "US", "Brazil", "Indonesia", "Japan"],
      datasets: [{
        label: "Users (Millions)",
        data: [950, 780, 280, 165, 120, 85],
        chartType: "bar",
        backgroundColor: ["#3b82f6", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6", "#ec4899"],
      }],
    },
    suggestedChartTypes: ["bar", "horizontalBar", "pie", "doughnut"],
    chartConfig: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        title: { display: false },
      },
    },
  }), [])

  // If left sidebar expands, collapse the format side section
  useEffect(() => {
    if (leftSidebarOpen && previewFormatId) {
      setPreviewFormatId(null)
    }
  }, [leftSidebarOpen])

  // Access chart store for current chart data
  const { chartType, chartData, chartConfig, hasJSON } = useChartStore(useShallow((s) => ({ chartType: s.chartType, chartData: s.chartData, chartConfig: s.chartConfig, hasJSON: s.hasJSON })))
  const hasChartData = hasJSON && chartData?.datasets?.length > 0

  // Format gallery store
  const { setContentPackage, contentPackage: storeContentPackage } = useFormatGalleryStore(useShallow((s) => ({ setContentPackage: s.setContentPackage, contentPackage: s.contentPackage })))

  // Build content package from existing chart data
  const localContentPackage: LLMContentPackage | null = useMemo(() => {
    if (!hasChartData) return null
    return extractContentFromChartData(chartType, chartData as any, chartConfig)
  }, [hasChartData, chartType, chartData, chartConfig])

  // Precedence: 1. Real AI content package from store, 2. Extracted from live chart, 3. Mock preview
  const effectiveContentPackage: LLMContentPackage | null = useMemo(() => {
    return storeContentPackage || localContentPackage || null
  }, [storeContentPackage, localContentPackage])

  // Sync the local content package into the Zustand store if not already set by AI
  useEffect(() => {
    if (!storeContentPackage && localContentPackage) {
      setContentPackage(localContentPackage)
    }
  }, [localContentPackage, storeContentPackage, setContentPackage])

  // Load formats on mount
  useEffect(() => {
    loadFormats()
  }, [])

  const trackContextualPhotoIfUsed = (rendered?: RenderedFormat | null) => {
    const {
      contextualImageUrl: currentUrl,
      contextualImageMeta,
      markContextualImageTracked,
    } = useFormatGalleryStore.getState()
    if (
      !currentUrl ||
      !contextualImageMeta ||
      contextualImageMeta.tracked ||
      contextualImageMeta.url !== currentUrl
    ) {
      return
    }
    const usesContextualImage = rendered
      ? rendered.renderedZones.some((z) => z.resolvedImageUrl === currentUrl)
      : true
    if (!usesContextualImage) return

    markContextualImageTracked()
    trackUnsplashDownload({
      downloadLocation: contextualImageMeta.downloadLocation,
      photoId: contextualImageMeta.photoId,
    })
  }

  // Fetch contextual image when content package is ready
  useEffect(() => {
    const activePkg = effectiveContentPackage || localContentPackage
    const keywords = (activePkg?.visualKeywords && activePkg.visualKeywords.length > 0)
      ? activePkg.visualKeywords
      : activePkg?.keywords

    if (!keywords?.length) {
      setContextualImageUrl(null)
      return
    }

    const fetchContextualImage = async () => {
      try {
        const query = keywords.slice(0, 3).join(' ')
        const res = await fetch(`/api/unsplash?query=${encodeURIComponent(query)}`)
        if (res.ok) {
          const data = await res.json()
          if (data.url) {
            setContextualImageUrl(data.url, {
              photoId: data.photoId,
              downloadLocation: data.downloadLocation,
              authorName: data.authorName,
              authorLink: data.authorLink,
              tracked: false,
            })
          }
        }
      } catch (err) {
        console.error('Failed to fetch contextual image:', err)
      }
    }

    fetchContextualImage()
  }, [effectiveContentPackage?.keywords, effectiveContentPackage?.visualKeywords, localContentPackage?.keywords, localContentPackage?.visualKeywords])

  // loadFormats is now imported directly from the format gallery store to support SWR and IndexedDB.

  const currentFormatsList = activeTab === 'official' ? formats : userFormats
  const isLoadingCurrent = activeTab === 'official' ? isLoadingFormats : isLoadingUserFormats

  // Filter formats
  const filteredFormats = useMemo(() => {
    let result = currentFormatsList
    if (filters.category) {
      result = result.filter(f => f.category === filters.category)
    }
    if (filters.dimension) {
      result = result.filter(f => {
        const stdAspect = getStandardAspectRatio(f.dimensions?.width, f.dimensions?.height, f.dimensions?.aspect)
        return stdAspect === filters.dimension || f.dimensions?.aspect === filters.dimension
      })
    }
    if (searchQuery) {
      const q = searchQuery.toLowerCase()
      result = result.filter(f => 
        f.name.toLowerCase().includes(q) || 
        (f.description && f.description.toLowerCase().includes(q)) ||
        (f.category && f.category.toLowerCase().includes(q))
      )
    }
    return result.sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))
  }, [currentFormatsList, filters, searchQuery])

  const visibleFormats = useMemo(() => {
    return filteredFormats.slice(0, visibleCount)
  }, [filteredFormats, visibleCount])

  const hasMore = visibleCount < filteredFormats.length
  const remainingCount = filteredFormats.length - visibleCount

  // Batch-render only currently visible cards to avoid offscreen rendering overhead
  const renderedVariantsMap = useMemo(() => {
    const map = new Map<string, RenderedFormat>()
    if (visibleFormats.length === 0) return map

    const activeContent = effectiveContentPackage || MOCK_CONTENT_PACKAGE
    const variants = generateGalleryVariants(visibleFormats, activeContent as LLMContentPackage, contextualImageUrl || undefined)
    variants.forEach(v => {
      const blueprintId = v.variantId.replace(/-[^-]+$/, '')
      map.set(blueprintId, v)
    })
    return map
  }, [effectiveContentPackage, MOCK_CONTENT_PACKAGE, visibleFormats, contextualImageUrl])

  const previewFormat = useMemo(() => {
    if (!previewFormatId) return null
    return [...formats, ...userFormats].find(f => f.id === previewFormatId)
  }, [previewFormatId, formats, userFormats])

  const applySelectedFormat = (formatId: string) => {
    const format = [...formats, ...userFormats].find(f => f.id === formatId)
    if (!format) return

    useTemplateStore.getState().requestTemplateTransition(() => {
      const templateStore = useTemplateStore.getState()
      if (templateStore.editorMode !== 'template') {
        templateStore.performEditorModeChange('template')
      }
      templateStore.setGenerateMode('format')

      const { useTemplateWorkspaceStore } = require('@/lib/stores/template-workspace-store')
      const tplWorkspace = useTemplateWorkspaceStore.getState()
      const activeDraft = tplWorkspace.getActiveDraft()

      if (activeDraft) {
        const remapped = tplWorkspace.remapActiveDraftTemplate(format.id)
        if (remapped) {
          try {
            const { useSnapStateStore } = require('@/lib/stores/snap-state-store')
            useSnapStateStore.getState().captureCurrentState('new', format.id, `Template: ${format.name}`)
          } catch {}
        }
      } else {
        const contentToApply = effectiveContentPackage || localContentPackage
        if (contentToApply) {
          try {
            const rendered = renderFormat(format, contentToApply, chartType || undefined, contextualImageUrl || undefined)
            trackContextualPhotoIfUsed(rendered)
            setSelectedFormat(format.id, rendered.chartType)
            try {
              const { useSnapStateStore } = require('@/lib/stores/snap-state-store')
              useSnapStateStore.getState().captureCurrentState('new', format.id, `Template: ${format.name}`)
            } catch {}
          } catch (err) {
            console.error('Failed to render format:', err)
            toast.error('Failed to apply template')
            setSelectedFormat(format.id, chartType || 'bar')
          }
        } else {
          setSelectedFormat(format.id, chartType || 'bar')
        }
      }

      setPreviewFormatId(null)
      closeGallery()
      if (setLeftSidebarOpen) setLeftSidebarOpen(true)
    })
  }

  const handleOpenNotes = (formatId: string) => {
    setPreviewFormatId(prev => (prev === formatId ? null : formatId))
    if (setLeftSidebarOpen) setLeftSidebarOpen(false)
  }

  const toggleNoteExpanded = (zoneId: string) => {
    setExpandedNotes(prev => ({ ...prev, [zoneId]: !prev[zoneId] }))
  }

  return (
    <div className="flex flex-col flex-1 h-full bg-slate-50/40 w-full overflow-hidden antialiased">
      {/* Single-Row Unified Header (wraps gracefully on <= 767px) */}
      <div className="flex flex-shrink-0 items-center justify-between gap-2 max-md:flex-wrap px-3 md:px-4 py-2 bg-slate-50/80 border-b border-slate-200/70 z-10">
        <div className="flex items-center gap-2 shrink-0">
          <div className="w-7 h-7 rounded-lg bg-indigo-50/80 border border-indigo-200/80 shadow-sm flex items-center justify-center shrink-0">
            <LayoutGrid className="w-3.5 h-3.5 text-indigo-600" />
          </div>
          <h2 className="text-[13px] font-semibold tracking-tight text-slate-800 whitespace-nowrap leading-none">
            Choose a Template
          </h2>
          <span className="inline-flex items-center h-5 text-[11px] font-semibold px-1.5 rounded-md bg-white border border-slate-200/90 text-slate-600 shadow-2xs tabular-nums leading-none whitespace-nowrap">
            {filteredFormats.length}
          </span>
        </div>

        <div className="flex items-center gap-1.5 min-w-0">
          <div className="h-7 p-[2px] rounded-lg border border-slate-200/90 bg-white shadow-sm flex items-center gap-0.5 shrink-0">
            {([
              { id: 'official', label: 'Official' },
              { id: 'mine', label: 'Mine' },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => { setActiveTab(tab.id); setPreviewFormatId(null) }}
                className={cn(
                  "h-full px-2.5 rounded-[6px] text-xs flex items-center whitespace-nowrap transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-indigo-500",
                  activeTab === tab.id
                    ? "bg-indigo-50/90 text-indigo-700 font-semibold"
                    : "text-slate-600 hover:text-slate-900 hover:bg-slate-50 font-medium"
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-36 sm:w-44 min-w-[116px] h-7">
            <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
            <input
              type="text"
              placeholder="Search..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-7 w-full pl-7 pr-6 text-xs font-medium text-slate-700 placeholder:text-slate-400 placeholder:font-normal border border-slate-200/90 rounded-lg bg-white shadow-sm hover:border-slate-300 focus:outline-none focus:border-indigo-300 focus:ring-2 focus:ring-indigo-500/15 transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowFilters(!showFilters)}
            title="Filter by category or aspect ratio"
            aria-label="Filters"
            className={cn(
              "relative",
              HEADER_ICON_BTN_BASE,
              showFilters || filters.category || filters.dimension
                ? "bg-indigo-50/80 text-indigo-700 hover:border-indigo-200/90 hover:bg-indigo-100/70 focus:border-indigo-200/90 focus:bg-indigo-50/80"
                : "hover:text-slate-700"
            )}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            {(filters.category || filters.dimension) && (
              <span className="absolute -top-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-indigo-600 text-white text-[9px] flex items-center justify-center font-bold">
                {(filters.category ? 1 : 0) + (filters.dimension ? 1 : 0)}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={async () => {
              if (isLoadingFormats || isLoadingUserFormats || syncCooldown > 0) return
              await loadFormats(true)
              setSyncCooldown(10)
            }}
            disabled={isLoadingFormats || isLoadingUserFormats || syncCooldown > 0}
            className={cn(HEADER_ICON_BTN_BASE, "hover:text-indigo-600 disabled:opacity-50")}
            title={syncCooldown > 0 ? "Synced" : "Sync latest formats"}
            aria-label="Sync"
          >
            {isLoadingCurrent ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-indigo-600" />
            ) : syncCooldown > 0 ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={closeGallery}
            className={cn(HEADER_ICON_BTN_BASE, "hover:text-slate-800")}
            title="Close Gallery"
            aria-label="Close"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Filters Bar */}
      {showFilters && (
        <div className="px-5 py-3 border-b border-slate-200/70 bg-slate-50/80 flex flex-col gap-2.5 flex-shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold text-slate-500 w-20 shrink-0">Category</span>
            <div className="flex gap-1.5 flex-wrap">
              {CATEGORY_OPTIONS.map(opt => {
                const active = (filters.category || '') === opt.value
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setFilters({ category: (opt.value || undefined) as FormatCategory | undefined })}
                    className={cn(
                      "px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer",
                      active
                        ? "bg-indigo-600 text-white border-indigo-600 shadow-2xs"
                        : "bg-white text-slate-600 border-slate-200/80 hover:border-indigo-300 hover:text-indigo-700"
                    )}
                  >
                    {opt.label}
                  </button>
                )
              })}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold text-slate-500 w-20 shrink-0">Aspect Ratio</span>
            <div className="flex gap-1.5 flex-wrap">
              {DIMENSION_OPTIONS.map(opt => {
                const active = (filters.dimension || '') === opt.value
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setFilters({ dimension: opt.value || undefined })}
                    className={cn(
                      "px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer",
                      active
                        ? "bg-indigo-50 text-indigo-700 border-indigo-300 font-semibold"
                        : "bg-white text-slate-600 border-slate-200/80 hover:border-indigo-300 hover:text-indigo-700"
                    )}
                  >
                    {opt.label}
                  </button>
                )
              })}
            </div>
          </div>
          {(filters.category || filters.dimension) && (
            <button
              type="button"
              onClick={clearFilters}
              className="self-start text-[11px] font-medium text-indigo-600 hover:text-indigo-800 underline underline-offset-2 cursor-pointer"
            >
              Clear all filters
            </button>
          )}
        </div>
      )}

      {/* Split Viewer Content */}
      <div className="flex-1 flex overflow-hidden relative">
        
        {/* LEFT PANE: Optional Zone Inspection & AI Generation Notes */}
        <div className={`flex-shrink-0 transition-[width,opacity] duration-200 border-r border-slate-200/80 bg-white overflow-y-auto ${previewFormatId ? 'w-5/12 opacity-100' : 'w-0 opacity-0'}`}>
          {previewFormat && (
            <div className="p-5 h-full flex flex-col">
              <div className="mb-4 flex items-center justify-between gap-2">
                <h2 className="text-base font-bold text-slate-900 truncate">{previewFormat.name}</h2>
                <div className="flex gap-2 shrink-0">
                  <Button
                    onClick={() => applySelectedFormat(previewFormat.id)}
                    className="bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm h-8 px-3.5 text-xs font-semibold cursor-pointer rounded-lg"
                  >
                    <Check className="w-3.5 h-3.5 mr-1.5" />
                    Select Template
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => setPreviewFormatId(null)}
                    className="h-8 w-8 p-0 text-slate-400 hover:text-slate-700 border-slate-200/80 cursor-pointer rounded-lg"
                    title="Close Notes"
                  >
                    <X className="w-4 h-4" />
                  </Button>
                </div>
              </div>

              {/* Scaled Preview */}
              <div className="flex-shrink-0 rounded-xl overflow-hidden bg-slate-50 border border-slate-200/80 p-4 mb-5">
                <div className="flex items-center gap-2 mb-3">
                  <Eye className="w-3.5 h-3.5 text-indigo-600" />
                  <h4 className="text-xs font-semibold text-slate-700">Template Structure</h4>
                </div>
                {(() => {
                  const scaleW = 280 / previewFormat.dimensions.width;
                  const scaleH = 200 / previewFormat.dimensions.height;
                  const scale = Math.min(0.3, Math.min(scaleW, scaleH));
                  return (
                    <div 
                      className="relative mx-auto border border-slate-300 bg-white rounded-sm shadow-sm"
                      style={{
                        width: `${previewFormat.dimensions.width * scale}px`,
                        height: `${previewFormat.dimensions.height * scale}px`,
                        backgroundColor: (previewFormat.skeleton as any)?.colorPalette?.background || '#ffffff',
                      }}
                    >
                      {((previewFormat.skeleton as any)?.zones || []).map((zone: any) => {
                        const pos = zone.position || { x: 0, y: 0, width: previewFormat.dimensions.width, height: previewFormat.dimensions.height }
                        if (zone.type === 'chart') {
                          return (
                            <div key={zone.id} className="absolute border border-dashed border-indigo-400 bg-indigo-50/50 flex items-center justify-center text-[9px] text-indigo-700 font-medium rounded"
                              style={{ left: `${pos.x * scale}px`, top: `${pos.y * scale}px`, width: `${pos.width * scale}px`, height: `${pos.height * scale}px`, zIndex: 10 }}
                            >
                              Chart
                            </div>
                          )
                        } else if (zone.type === 'text' || zone.type === 'stat') {
                          return (
                             <div key={zone.id} className="absolute border border-emerald-400 bg-emerald-50/60 text-emerald-700 flex items-center justify-center text-[9px] font-medium rounded p-1 text-center overflow-hidden leading-tight"
                              style={{ left: `${pos.x * scale}px`, top: `${pos.y * scale}px`, width: `${pos.width * scale}px`, height: `${pos.height * scale}px`, zIndex: 20 }}
                            >
                              {zone.role || zone.type}
                            </div>
                          )
                        } else if (zone.type === 'image') {
                          const imageUrl = zone.imageUrl
                          const imgGeom = getImageShapeGeometry(zone.style?.shape, zone.style?.borderRadius, scale)
                          const fit = zone.style?.imageFit === 'fill' ? '100% 100%' : (zone.style?.imageFit || 'cover')
                          return (
                             <div key={zone.id} className="absolute border border-sky-400 bg-sky-50/40 text-sky-700 flex items-center justify-center text-[9px] font-medium p-1 text-center overflow-hidden leading-tight bg-center bg-no-repeat"
                              style={{
                                left: `${pos.x * scale}px`,
                                top: `${pos.y * scale}px`,
                                width: `${pos.width * scale}px`,
                                height: `${pos.height * scale}px`,
                                backgroundImage: imageUrl ? `url(${imageUrl})` : undefined,
                                backgroundSize: fit,
                                ...(imgGeom.kind === 'radius' && imgGeom.borderRadiusCss ? { borderRadius: imgGeom.borderRadiusCss } : {}),
                                ...(imgGeom.kind === 'clip' && imgGeom.clipPathCss ? { clipPath: imgGeom.clipPathCss } : {}),
                                zIndex: 5
                              }}
                            >
                              {!imageUrl && "Image"}
                            </div>
                          )
                        } else if (zone.type === 'background') {
                          return (
                             <div key={zone.id} className="absolute"
                              style={{ left: `${pos.x * scale}px`, top: `${pos.y * scale}px`, width: `${pos.width * scale}px`, height: `${pos.height * scale}px`, backgroundColor: (zone as any)?.styles?.backgroundColor || '#f1f5f9', zIndex: 1 }}
                            />
                          )
                        }
                        return null
                      })}
                    </div>
                  )
                })()}
              </div>

              {/* AI Generation Notes Area */}
              {((previewFormat.skeleton as any)?.zones || []).filter((z: any) => ['text', 'stat'].includes(z.type)).length > 0 && (
                <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/35 p-4 flex-1">
                  <div className="flex items-start gap-3 mb-4">
                    <div className="p-2 bg-indigo-100 rounded-lg">
                      <StickyNote className="w-4 h-4 text-indigo-600" />
                    </div>
                    <div>
                      <h4 className="font-semibold text-sm text-slate-900 mb-0.5">AI Generation Notes</h4>
                      <p className="text-xs text-slate-600 leading-relaxed max-w-sm">
                        Optional instructions to guide how AI writes content for specific zones.
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    {((previewFormat.skeleton as any)?.zones || []).filter((z: any) => ['text', 'stat'].includes(z.type)).map((zone: any) => {
                      const noteText = formatZoneNotes[previewFormat.id]?.[zone.id] || ''
                      const isExpanded = expandedNotes[zone.id] || noteText.length > 0
                      const label = (zone.role || zone.type).toUpperCase()

                      return (
                        <div key={zone.id} className="bg-white rounded-lg border border-slate-200/80 hover:border-indigo-300 transition-colors overflow-hidden">
                          <div className="flex items-center justify-between p-2.5">
                            <div className="flex items-center gap-2.5">
                              <div className="p-1.5 rounded-md bg-indigo-50 text-indigo-600">
                                <Code2 className="w-3.5 h-3.5" />
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="font-semibold text-xs text-slate-900">{label}</span>
                                {noteText && <span className="px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 bg-amber-100 rounded">Active</span>}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => toggleNoteExpanded(zone.id)}
                              className={`px-2 py-1 rounded-md flex items-center gap-1 text-[11px] font-medium transition-colors cursor-pointer ${isExpanded ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                            >
                              <Plus className={`w-3 h-3 ${isExpanded ? 'rotate-45' : ''}`} />
                              <span>{isExpanded ? 'Hide' : 'Add Note'}</span>
                            </button>
                          </div>

                          {isExpanded && (
                            <div className="px-3 pb-3 border-t border-slate-100 bg-amber-50/30">
                              <div className="pt-2">
                                <div className="flex items-center justify-between mb-1.5">
                                  <label className="text-[11px] font-semibold text-amber-800 flex items-center gap-1">
                                    <StickyNote className="w-3 h-3" />
                                    AI Instructions
                                  </label>
                                  {noteText && (
                                    <button type="button" onClick={() => clearFormatZoneNote(previewFormat.id, zone.id)} className="text-xs font-medium text-red-500 hover:text-red-700 flex items-center gap-1">
                                      <Trash2 className="w-3 h-3" /> Clear
                                    </button>
                                  )}
                                </div>
                                <textarea
                                  value={noteText}
                                  onChange={(e) => setFormatZoneNote(previewFormat.id, zone.id, e.target.value)}
                                  placeholder={`e.g., "Emphasize key findings" or "Keep it under 100 words"`}
                                  className="w-full px-3 py-2 text-xs border border-amber-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-amber-400 focus:border-transparent placeholder:text-slate-400"
                                  rows={2}
                                />
                              </div>
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* RIGHT PANE: Gallery Grid */}
        <div className={`h-full overflow-y-auto px-5 py-4 transition-[width] duration-200 ${previewFormatId ? 'w-7/12 bg-slate-50/50' : 'w-full bg-slate-50/30'}`}>
          {isLoadingCurrent ? (
            <div className="flex items-center justify-center h-full min-h-[200px]">
              <div className="flex flex-col items-center gap-3">
                <div className="animate-spin rounded-full h-7 w-7 border-2 border-indigo-600 border-t-transparent" />
                <span className="text-xs font-medium text-slate-500">Loading templates...</span>
              </div>
            </div>
          ) : filteredFormats.length > 0 ? (
            <div className="flex flex-col gap-5 max-w-6xl mx-auto">
              <div
                ref={gridContainerRef}
                className="grid gap-4"
                style={{
                  gridTemplateColumns: previewFormatId
                    ? 'repeat(auto-fill, minmax(260px, 1fr))'
                    : 'repeat(auto-fill, minmax(310px, 1fr))',
                }}
              >
                {visibleFormats.map(format => {
                  const variant = renderedVariantsMap.get(format.id)
                  const isActiveTemplate = selectedFormatId === format.id || selectedFormatId === `unsaved-${format.id}`
                  const hasNotes = Object.values(formatZoneNotes[format.id] || {}).some((n) => Boolean(n && n.trim()))
                  return (
                    <VariantCard
                      key={format.id}
                      format={format}
                      onSelect={applySelectedFormat}
                      onOpenNotes={handleOpenNotes}
                      hasNotes={hasNotes}
                      maxPreviewWidth={cardStageWidth}
                      isSelected={previewFormatId ? previewFormatId === format.id : isActiveTemplate}
                      renderedVariant={variant}
                    />
                  )
                })}
              </div>

              {hasMore && (
                <button
                  type="button"
                  onClick={() => setVisibleCount(prev => prev + FORMAT_PAGE_SIZE)}
                  className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-slate-200/80 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors cursor-pointer"
                >
                  <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
                  <span>Load More</span>
                  <span className="px-1.5 py-0.5 rounded-md bg-slate-100 text-[10px] font-semibold text-slate-600 tabular-nums">
                    {remainingCount} more
                  </span>
                </button>
              )}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center h-full min-h-[300px] text-center">
              <div className="w-16 h-16 bg-slate-100 rounded-2xl flex items-center justify-center mb-3">
                <Layers className="w-8 h-8 text-slate-400" />
              </div>
              <h3 className="text-base font-semibold text-slate-900 mb-1">No Templates Found</h3>
              <p className="text-xs text-slate-500 max-w-sm mb-4">
                {currentFormatsList.length === 0 
                  ? (activeTab === 'mine' ? "You haven't created any custom templates yet." : "No official templates are currently available.")
                  : filters.dimension
                  ? `No templates are sized for the ${filters.dimension} aspect ratio.`
                  : "No templates match your current filters."}
              </p>
              {filters.dimension && (
                <button
                  type="button"
                  onClick={() => setFilters({ dimension: undefined })}
                  className="text-xs px-3.5 py-2 font-semibold rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 transition-colors border border-indigo-200 mb-2 cursor-pointer"
                >
                  Reset Aspect Ratio to All
                </button>
              )}
              {(filters.category || filters.dimension) && (
                <button type="button" onClick={clearFilters} className="text-xs px-3.5 py-2 font-medium rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200 transition-colors cursor-pointer">
                  Clear All Filters
                </button>
              )}
            </div>
          )}
        </div>
      </div>
      {/* Rich Text Editor Modal for canvas and sidebar zones */}
      <FormatRichEditorDialog />
    </div>
  )
}
