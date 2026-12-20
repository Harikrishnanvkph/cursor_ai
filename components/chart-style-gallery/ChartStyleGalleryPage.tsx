"use client"

import React, { useEffect, useMemo, useCallback, useState, useRef } from "react"
import { ChevronDown } from "lucide-react"
import { useChartStyleStore } from "@/lib/stores/chart-style-store"
import { useChartStore } from "@/lib/chart-store"
import { useChatStore } from "@/lib/chat-store"
import { X, Palette, SlidersHorizontal, BarChart3, Search, TrendingUp, PieChart, CircleDot, Radar, Target, BarChartHorizontal, Box, Layers, RefreshCw, Check, Layout, Loader2 } from "lucide-react"
import dynamic from "next/dynamic"

const ChartGenerator = dynamic(
  () => import("@/lib/chart_generator").then(mod => mod.ChartGenerator),
  { ssr: false, loading: () => <div className="w-full h-full flex items-center justify-center"><Loader2 className="w-5 h-5 text-violet-500 animate-spin" /></div> }
)

interface CurrentChartTileProps {
  chartData: any
  chartConfig: any
  chartType: string
}

function CurrentChartTile({ chartData, chartConfig, chartType }: CurrentChartTileProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [tileScale, setTileScale] = useState(0.3)

  // Parse width/height from config
  const { chartW, chartH, isResponsive } = useMemo(() => {
    const parseDim = (val: any, fallback: number): number => {
      if (typeof val === 'number') return val
      if (typeof val === 'string') {
        const parsed = parseInt(val, 10)
        return isNaN(parsed) ? fallback : parsed
      }
      return fallback
    }

    const cfg = chartConfig as any
    if (!cfg) return { chartW: 800, chartH: 600, isResponsive: true }

    const resp = cfg.responsive !== false && !cfg.manualDimensions
    if (resp) return { chartW: 800, chartH: 600, isResponsive: true }

    return {
      chartW: parseDim(cfg.width, 800),
      chartH: parseDim(cfg.height, 600),
      isResponsive: false,
    }
  }, [chartConfig])

  useEffect(() => {
    if (!containerRef.current) return

    const updateScale = () => {
      if (!containerRef.current) return
      const containerWidth = containerRef.current.clientWidth
      const containerHeight = containerRef.current.clientHeight

      const scaleX = containerWidth / chartW
      const scaleY = containerHeight / chartH
      setTileScale(Math.min(scaleX, scaleY))
    }

    updateScale()

    const resizeObserver = new ResizeObserver(() => updateScale())
    resizeObserver.observe(containerRef.current)

    return () => resizeObserver.disconnect()
  }, [chartW, chartH])

  const safeScale = (!tileScale || isNaN(tileScale) || tileScale <= 0) ? 0.3 : tileScale

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full bg-zinc-50 bg-[radial-gradient(#e4e4e7_1.2px,transparent_1.2px)] [background-size:12px_12px] border border-zinc-200 rounded-xl overflow-hidden"
    >
      <div
        className="relative shadow-[0_4px_20px_rgba(0,0,0,0.08)] border border-zinc-200 rounded-lg overflow-hidden bg-white"
        style={{
          width: chartW,
          height: chartH,
          transform: `scale(${safeScale})`,
          transformOrigin: 'top left',
          position: 'absolute',
          top: '50%',
          left: '50%',
          marginTop: -(chartH * safeScale) / 2,
          marginLeft: -(chartW * safeScale) / 2,
        }}
      >
        <ChartGenerator
          readOnly
          dataOverride={chartData}
          configOverride={chartConfig}
          typeOverride={chartType}
          isTemplateOrFormat={isResponsive}
          responsiveWidth={chartW}
          responsiveHeight={chartH}
        />
      </div>
    </div>
  )
}

/** Number of presets to show initially and per "Load More" click */
const PAGE_SIZE = 12
import { toast } from "sonner"
import { PresetCard } from "./preset-card"
import type { ChartStylePreset, PresetCategory, PresetDimensions } from "@/lib/chart-style-types"
import { checkPresetCompatibility } from "@/lib/chart-style-engine"
import {
  translatePresetsBatch,
  STANDARD_ASPECT_RATIO_TARGETS,
  type StandardAspectRatioKey,
} from "@/lib/preset-scaling-engine"
import type { SupportedChartType } from "@/lib/chart-defaults"
import { parseDimension } from "@/lib/utils/dimension-utils"
import { PresetPreviewDialog } from "./preset-preview-dialog"
import { useShallow } from "zustand/react/shallow"

// Category filter options matching the preset categories
const CATEGORY_OPTIONS: { label: string; value: string; color: string }[] = [
  { label: 'All', value: '', color: 'bg-gray-100 text-gray-600 border-gray-200' },
  { label: 'Minimal', value: 'minimal', color: 'bg-gray-100 text-gray-700 border-gray-300' },
  { label: 'Bold', value: 'bold', color: 'bg-orange-50 text-orange-600 border-orange-200' },
  { label: 'Pastel', value: 'pastel', color: 'bg-pink-50 text-pink-600 border-pink-200' },
  { label: 'Dark', value: 'dark', color: 'bg-gray-800 text-gray-100 border-gray-700' },
  { label: 'Professional', value: 'professional', color: 'bg-blue-50 text-blue-600 border-blue-200' },
  { label: '3D', value: '3d', color: 'bg-purple-50 text-purple-600 border-purple-200' },
  { label: 'Gradient', value: 'gradient', color: 'bg-indigo-50 text-indigo-600 border-indigo-200' },
  { label: 'Earthy', value: 'earthy', color: 'bg-amber-50 text-amber-600 border-amber-200' },
]

// Chart type filter options with Lucide icons
const CHART_TYPE_OPTIONS: { label: string; value: string; icon: React.ReactNode }[] = [
  { label: 'All Types', value: 'all', icon: <Layers className="w-3.5 h-3.5" /> },
  { label: 'Bar', value: 'bar', icon: <BarChart3 className="w-3.5 h-3.5" /> },
  { label: 'Line', value: 'line', icon: <TrendingUp className="w-3.5 h-3.5" /> },
  { label: 'Pie', value: 'pie', icon: <PieChart className="w-3.5 h-3.5" /> },
  { label: 'Doughnut', value: 'doughnut', icon: <CircleDot className="w-3.5 h-3.5" /> },
  { label: 'Radar', value: 'radar', icon: <Radar className="w-3.5 h-3.5" /> },
  { label: 'Polar', value: 'polarArea', icon: <Target className="w-3.5 h-3.5" /> },
  { label: 'H-Bar', value: 'horizontalBar', icon: <BarChartHorizontal className="w-3.5 h-3.5" /> },
  { label: '3D Bar', value: 'bar3d', icon: <Box className="w-3.5 h-3.5" /> },
  { label: '3D Pie', value: 'pie3d', icon: <Box className="w-3.5 h-3.5" /> },
]

// Aspect ratio filter options
const ASPECT_RATIO_OPTIONS: { label: string; value: string; icon: React.ReactNode }[] = [
  { label: 'All Aspect Ratios', value: 'all', icon: <Layers className="w-3.5 h-3.5" /> },
  { label: '16:9 Landscape', value: '16:9', icon: <Layout className="w-3.5 h-3.5" style={{ transform: 'rotate(90deg) scaleY(1.5)' }} /> },
  { label: '9:16 Portrait', value: '9:16', icon: <Layout className="w-3.5 h-3.5" style={{ transform: 'scaleY(1.5)' }} /> },
  { label: '1:1 Square', value: '1:1', icon: <Box className="w-3.5 h-3.5" /> },
  { label: '4:5 Classic', value: '4:5', icon: <Layout className="w-3.5 h-3.5" style={{ transform: 'scaleY(1.25)' }} /> },
  { label: '4:3 Traditional', value: '4:3', icon: <Layout className="w-3.5 h-3.5" style={{ transform: 'rotate(90deg) scaleY(1.33)' }} /> },
  { label: '3:2 Photographic', value: '3:2', icon: <Layout className="w-3.5 h-3.5" style={{ transform: 'rotate(90deg) scaleY(1.5)' }} /> },
]

export function ChartStyleGalleryPage() {
  const {
    isGalleryOpen,
    closeGallery,
    isLoading,
    loadPresets,
    officialPresets,
    userPresets,
    filters,
    setFilters,
    resetFilters,
    getFilteredPresets,
    selectedPresetId,
    applyPreset,
  } = useChartStyleStore(useShallow((s) => ({ isGalleryOpen: s.isGalleryOpen, closeGallery: s.closeGallery, isLoading: s.isLoading, loadPresets: s.loadPresets, officialPresets: s.officialPresets, userPresets: s.userPresets, filters: s.filters, setFilters: s.setFilters, resetFilters: s.resetFilters, getFilteredPresets: s.getFilteredPresets, selectedPresetId: s.selectedPresetId, applyPreset: s.applyPreset })))

  const { chartData, chartType, chartConfig, hasJSON } = useChartStore(useShallow((s) => ({ chartData: s.chartData, chartType: s.chartType, chartConfig: s.chartConfig, hasJSON: s.hasJSON })))
  const hasChartData = hasJSON && chartData?.datasets?.length > 0

  // Compute chart aspect ratio from dimensions for preview cards
  const chartAspectRatio = useMemo(() => {
    const cfg = chartConfig as any
    const w = cfg?.dimensions?.width ?? parseDimension(cfg?.width, 0)
    const h = cfg?.dimensions?.height ?? parseDimension(cfg?.height, 0)
    if (w && h && h > 0) return w / h
    return 4 / 3 // Default fallback
  }, [chartConfig])
  const [showFilters, setShowFilters] = useState(false)
  const [searchInput, setSearchInput] = useState('')
  const [syncCooldown, setSyncCooldown] = useState(0)
  const [previewPreset, setPreviewPreset] = useState<ChartStylePreset | null>(null)
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)
  const [adaptToAspectRatio, setAdaptToAspectRatio] = useState(true)

  // Countdown timer for sync cooldown
  useEffect(() => {
    if (syncCooldown > 0) {
      const timer = setTimeout(() => setSyncCooldown(syncCooldown - 1), 1000)
      return () => clearTimeout(timer)
    }
  }, [syncCooldown])

  // Load presets on mount
  useEffect(() => {
    if (officialPresets.length === 0) {
      loadPresets()
    }
  }, [])

  // Sync search input to filters (debounced)
  useEffect(() => {
    const timer = setTimeout(() => {
      setFilters({ searchQuery: searchInput })
    }, 200)
    return () => clearTimeout(timer)
  }, [searchInput])

  // Close on Escape key
  useEffect(() => {
    if (!isGalleryOpen) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        closeGallery()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isGalleryOpen, closeGallery])

  const filteredPresets = useMemo(() => {
    let rawFiltered: ChartStylePreset[]
    if (filters.aspectRatio !== 'all' && adaptToAspectRatio) {
      const q = (filters.searchQuery || '').toLowerCase()
      const candidates = [...officialPresets, ...userPresets].filter(p => {
        if (filters.chartType !== 'all' && p.chartType !== filters.chartType) return false
        if (filters.category !== 'all' && filters.category && p.category !== filters.category) return false
        if (q) {
          const matchesText =
            p.name.toLowerCase().includes(q) ||
            (p.description || '').toLowerCase().includes(q) ||
            (p.tags || []).some(t => t.toLowerCase().includes(q))
          if (!matchesText) return false
        }
        return true
      })
      rawFiltered = translatePresetsBatch(candidates, filters.aspectRatio, {
        dataCount: chartData?.labels?.length || 8,
        fontScaleMode: 'normalized',
      }).map(r => r.preset)
    } else {
      rawFiltered = getFilteredPresets()
    }

    // ── 1. Create a virtual preset for the simple AI generated style ──
    const simplePreset: ChartStylePreset = {
      id: 'preset-simple',
      name: 'Simple AI Generated',
      description: 'The original chart layout and styling as generated directly by the AI.',
      chartType: chartType as any,
      colorStrategy: {
        mode: 'single',
        singleColor: '#6366f1',
        baseColors: ['#6366f1'],
        baseBorderColors: ['#4f46e5']
      },
      configSnapshot: {},
      datasetStyle: {} as any,
      dimensions: null,
      category: 'minimal' as any,
      tags: ['original', 'default', 'ai'],
      isOfficial: true,
      sortOrder: -100
    }

    // Filter validation for the simple preset
    const matchesChartType = filters.chartType === 'all' || filters.chartType === chartType
    const matchesCategory = filters.category === 'all' || filters.category === 'minimal' || !filters.category
    const matchesSearch = !filters.searchQuery ||
      simplePreset.name.toLowerCase().includes(filters.searchQuery.toLowerCase()) ||
      simplePreset.description.toLowerCase().includes(filters.searchQuery.toLowerCase())

    // Check aspect ratio match for the simple preset
    let matchesAspectRatio = filters.aspectRatio === 'all'
    if (!matchesAspectRatio && chartConfig) {
      const parseDimValue = (val: string | null | undefined): number => {
        if (!val) return 0
        return parseInt(val.replace('px', '')) || 0
      }
      const cfg = chartConfig as any
      if (cfg && !cfg.responsive && cfg.width && cfg.height) {
        const w = parseDimValue(cfg.width as string)
        const h = parseDimValue(cfg.height as string)
        if (w > 0 && h > 0) {
          const ratio = w / h
          const candidates = [
            { value: '16:9', ratio: 16 / 9 },
            { value: '9:16', ratio: 9 / 16 },
            { value: '1:1', ratio: 1 },
            { value: '4:5', ratio: 4 / 5 },
            { value: '4:3', ratio: 4 / 3 },
            { value: '3:2', ratio: 3 / 2 }
          ]
          let closestValue = candidates[0].value
          let minDiff = Math.abs(ratio - candidates[0].ratio)
          for (let i = 1; i < candidates.length; i++) {
            const diff = Math.abs(ratio - candidates[i].ratio)
            if (diff < minDiff) {
              minDiff = diff
              closestValue = candidates[i].value
            }
          }
          if (minDiff < 0.25) {
            matchesAspectRatio = closestValue === filters.aspectRatio
          }
        }
      }
    }

    if (matchesChartType && matchesCategory && matchesSearch && matchesAspectRatio) {
      return [simplePreset, ...rawFiltered]
    }
    return rawFiltered
  }, [
    getFilteredPresets,
    officialPresets,
    userPresets,
    adaptToAspectRatio,
    chartData?.labels?.length,
    chartType,
    chartConfig,
    filters.chartType,
    filters.category,
    filters.aspectRatio,
    filters.searchQuery,
  ])

  // Reset visible count when filters change
  useEffect(() => {
    setVisibleCount(PAGE_SIZE)
  }, [filters.chartType, filters.category, filters.aspectRatio, filters.searchQuery, adaptToAspectRatio])

  // Paginated subset
  const visiblePresets = useMemo(
    () => filteredPresets.slice(0, visibleCount),
    [filteredPresets, visibleCount]
  )
  const hasMore = visibleCount < filteredPresets.length
  const remainingCount = filteredPresets.length - visibleCount
  const hasActualPresets = filteredPresets.some(p => p.id !== 'preset-simple')

  const handleApplyPreset = useCallback(
    (preset: ChartStylePreset, explicitTargetDimensions?: PresetDimensions | null) => {
      if (!hasChartData) {
        toast.error("Generate a chart first, then apply a style.")
        return
      }

      if (preset.id === 'preset-simple') {
        try {
          const messages = useChatStore.getState().messages
          const lastAssistantMsg = [...messages]
            .reverse()
            .find((msg: any) => msg.role === 'assistant' && msg.chartSnapshot)
          const originalSnapshot = lastAssistantMsg?.chartSnapshot

          if (originalSnapshot) {
            useChartStore.getState().setFullChart({
              ...originalSnapshot,
              replaceMode: true,
              preserveHistory: true
            })
            useChartStyleStore.getState().setSelectedPresetId('preset-simple')
            closeGallery()
          } else {
            useChartStyleStore.getState().setSelectedPresetId(null)
            closeGallery()
          }
        } catch (e) {
          useChartStyleStore.getState().setSelectedPresetId(null)
          closeGallery()
        }
        return
      }

      // Determine explicit target dimensions if supplied or if filtering with Auto-Adapt enabled
      let resolvedTargetDimensions: PresetDimensions | null = explicitTargetDimensions ?? null
      if (!resolvedTargetDimensions && filters.aspectRatio !== 'all' && adaptToAspectRatio) {
        const stdTarget = STANDARD_ASPECT_RATIO_TARGETS[filters.aspectRatio as StandardAspectRatioKey]
        if (stdTarget) {
          resolvedTargetDimensions = {
            width: `${stdTarget.width}px`,
            height: `${stdTarget.height}px`,
          }
        }
      }

      const { warnings } = checkPresetCompatibility(preset, chartData)
      const shouldApplyDims = resolvedTargetDimensions ? true : !!preset.dimensions
      const success = applyPreset(preset.id, shouldApplyDims, resolvedTargetDimensions)

      if (success) {
        closeGallery()
        if (warnings.length > 0) {
          warnings.forEach(w => toast.info(w, { duration: 5000 }))
        }
      } else {
        toast.error("Failed to apply style preset.")
      }
    },
    [hasChartData, chartData, applyPreset, closeGallery, filters.aspectRatio, adaptToAspectRatio]
  )

  const activeFilterCount =
    (filters.category !== 'all' && filters.category ? 1 : 0) +
    (filters.chartType !== 'all' ? 1 : 0) +
    (filters.aspectRatio !== 'all' ? 1 : 0) +
    (filters.searchQuery ? 1 : 0)

  return (
    <div
      data-style-gallery-page
      className="flex flex-col flex-1 h-full bg-slate-50/40 w-full overflow-hidden antialiased"
    >
      {/* Unified Modern Studio Header (wraps gracefully on <= 767px) */}
      <div className="flex flex-shrink-0 items-center justify-between max-md:flex-wrap px-4 max-md:px-3 py-2.5 max-md:gap-2 border-b border-slate-200/70 bg-white/95 backdrop-blur-md z-10">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-violet-50 border border-violet-200/80 flex items-center justify-center shrink-0">
            <Palette className="w-4 h-4 text-[#7B4CE8]" />
          </div>
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="text-[14px] font-semibold tracking-tight text-slate-900 leading-none truncate">
              Chart Gallery
            </h2>
            <span className="inline-flex items-center h-5 px-1.5 rounded-md bg-slate-100 border border-slate-200/80 text-[11px] font-semibold text-slate-600 tabular-nums leading-none shrink-0">
              {filteredPresets.length}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 max-md:order-3 max-md:w-full max-md:justify-between">
          {/* Search */}
          <div className="relative max-md:flex-1">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
            <input
              type="text"
              placeholder="Search styles..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="mobile-input-no-zoom h-8 pl-8 pr-7 text-xs font-medium text-slate-800 placeholder:text-slate-400 placeholder:font-normal border border-slate-200/90 rounded-lg bg-slate-50/70 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#7B4CE8]/20 focus:border-[#7B4CE8] w-44 max-md:w-full transition-colors"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Filter toggle */}
          <button
            type="button"
            onClick={() => setShowFilters(!showFilters)}
            className={`h-8 flex items-center gap-1.5 px-2.5 rounded-lg text-xs font-semibold transition-colors border cursor-pointer shrink-0 ${
              showFilters || activeFilterCount > 0
                ? 'bg-violet-50 text-[#5E35B8] border-violet-200/90'
                : 'bg-white text-slate-600 border-slate-200/90 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Filters</span>
            {activeFilterCount > 0 && (
              <span className="w-4 h-4 rounded-full bg-[#7B4CE8] text-white text-[9px] flex items-center justify-center font-bold tabular-nums">
                {activeFilterCount}
              </span>
            )}
          </button>

          {/* Sync button (desktop inline) */}
          <button
            type="button"
            onClick={async () => {
              if (isLoading || syncCooldown > 0) return;
              await loadPresets(true)
              setSyncCooldown(10)
            }}
            disabled={isLoading || syncCooldown > 0}
            title={syncCooldown > 0 ? 'Synced' : 'Sync latest presets'}
            aria-label="Sync presets"
            className="hidden md:flex h-8 w-8 items-center justify-center rounded-lg border border-transparent text-slate-500 hover:text-[#7B4CE8] hover:bg-violet-50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shrink-0"
          >
            {isLoading ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#7B4CE8]" />
            ) : syncCooldown > 0 ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
          </button>

          {/* Close button (desktop inline) */}
          <button
            type="button"
            onClick={closeGallery}
            className="hidden md:flex h-8 w-8 items-center justify-center rounded-lg bg-white border border-slate-200/90 text-slate-500 hover:text-slate-900 hover:bg-slate-50 transition-colors cursor-pointer shrink-0"
            title="Close Gallery"
            aria-label="Close Gallery"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mobile Sync + Close pinned top-right */}
        <div className="flex md:hidden items-center gap-1 shrink-0 max-md:order-2">
          <button
            type="button"
            onClick={async () => {
              if (isLoading || syncCooldown > 0) return;
              await loadPresets(true)
              setSyncCooldown(10)
            }}
            disabled={isLoading || syncCooldown > 0}
            title={syncCooldown > 0 ? 'Synced' : 'Sync latest presets'}
            aria-label="Sync presets"
            className="h-8 w-8 flex items-center justify-center rounded-lg text-slate-500 hover:text-[#7B4CE8] hover:bg-violet-50 transition-colors disabled:opacity-50 cursor-pointer"
          >
            {isLoading ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#7B4CE8]" />
            ) : syncCooldown > 0 ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={closeGallery}
            className="h-8 w-8 flex items-center justify-center rounded-lg bg-slate-100 hover:bg-slate-200/70 text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
            title="Close Gallery"
            aria-label="Close Gallery"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Filters Bar */}
      {showFilters && (
        <div className="px-4 max-md:px-3 py-3 border-b border-slate-200/70 bg-slate-50/80 flex flex-col gap-3 flex-shrink-0">
          {/* Chart Type */}
          <div className="flex flex-col gap-1.5">
            <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Chart Type</span>
            <div className="flex gap-1.5 flex-wrap">
              {CHART_TYPE_OPTIONS.map(opt => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setFilters({ chartType: (opt.value || 'all') as any })}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
                    (filters.chartType || 'all') === opt.value
                      ? 'bg-violet-50 text-[#5E35B8] border-violet-200/90'
                      : 'bg-white text-slate-600 border-slate-200/80 hover:border-slate-300 hover:text-slate-900'
                  }`}
                >
                  {opt.icon}
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Aspect Ratio */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Aspect Ratio</span>
              {filters.aspectRatio !== 'all' && (
                <button
                  type="button"
                  onClick={() => setAdaptToAspectRatio(prev => !prev)}
                  className={`text-[10px] px-2.5 py-0.5 rounded-full border font-semibold transition-colors cursor-pointer ${
                    adaptToAspectRatio
                      ? 'bg-[#7B4CE8] text-white border-[#7B4CE8]'
                      : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  {adaptToAspectRatio ? `Auto-Adapt: ${filters.aspectRatio}` : `Native ${filters.aspectRatio}`}
                </button>
              )}
            </div>
            <div className="flex gap-1.5 flex-wrap">
              {ASPECT_RATIO_OPTIONS.map(opt => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setFilters({ aspectRatio: opt.value })}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
                    (filters.aspectRatio || 'all') === opt.value
                      ? 'bg-violet-50 text-[#5E35B8] border-violet-200/90'
                      : 'bg-white text-slate-600 border-slate-200/80 hover:border-slate-300 hover:text-slate-900'
                  }`}
                >
                  {opt.icon}
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Category */}
          <div className="flex flex-col gap-1.5">
            <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Category</span>
            <div className="flex gap-1.5 flex-wrap">
              {CATEGORY_OPTIONS.map(opt => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setFilters({ category: (opt.value || 'all') as PresetCategory | 'all' })}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
                    (filters.category || 'all') === (opt.value || 'all')
                      ? opt.color
                      : 'bg-white text-slate-600 border-slate-200/80 hover:border-slate-300 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={() => {
                resetFilters()
                setSearchInput('')
              }}
              className="self-start text-[11px] font-semibold text-[#7B4CE8] hover:text-[#5E35B8] underline underline-offset-2 cursor-pointer"
            >
              Clear all filters
            </button>
          )}
        </div>
      )}

      {/* Gallery Grid */}
      <div className="flex-1 overflow-y-auto px-4 max-md:px-3 py-4 pb-8 bg-slate-50/40">
        {isLoading ? (
          <div className="flex items-center justify-center h-full min-h-[200px]">
            <div className="flex flex-col items-center gap-3">
              <div className="animate-spin rounded-full h-8 w-8 border-2 border-[#7B4CE8] border-t-transparent" />
              <span className="text-xs font-medium text-slate-500">Loading styles...</span>
            </div>
          </div>
        ) : hasActualPresets ? (
          <>
            <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
              {visiblePresets.map(preset => (
                <PresetCard
                  key={preset.id}
                  preset={preset}
                  isSelected={preset.id === 'preset-simple' ? (selectedPresetId === 'preset-simple' || selectedPresetId === null) : selectedPresetId === preset.id}
                  hasChartData={hasChartData}
                  onApply={() => handleApplyPreset(preset)}
                  onPreview={() => {
                    const sourcePreset = [...officialPresets, ...userPresets].find(p => p.id === preset.id) || preset
                    setPreviewPreset(sourcePreset)
                  }}
                  chartData={hasChartData ? chartData : undefined}
                  chartConfig={hasChartData ? chartConfig : undefined}
                  chartType={chartType}
                  chartAspectRatio={chartAspectRatio}
                />
              ))}
            </div>

            {/* Load More */}
            {hasMore && (
              <div className="mt-5 pb-2 flex flex-col items-center gap-2">
                <button
                  type="button"
                  onClick={() => setVisibleCount(prev => prev + PAGE_SIZE)}
                  className="w-full max-w-md flex items-center justify-center gap-2 h-11 px-4 rounded-xl
                    border border-slate-200/90 bg-white hover:bg-violet-50 hover:border-violet-200
                    text-xs font-semibold text-slate-700 hover:text-[#5E35B8]
                    shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-colors cursor-pointer group"
                >
                  <ChevronDown className="w-4 h-4 text-slate-400 group-hover:text-[#7B4CE8] transition-colors" />
                  <span>Load More Styles</span>
                  <span className="px-2 py-0.5 rounded-full bg-slate-100 group-hover:bg-violet-100 text-[10px] font-semibold text-slate-500 group-hover:text-[#5E35B8] tabular-nums transition-colors">
                    {remainingCount} left
                  </span>
                </button>
                <p className="text-[11px] text-slate-400 font-medium tabular-nums">
                  Showing {Math.min(visibleCount, filteredPresets.length)} of {filteredPresets.length}
                </p>
              </div>
            )}

            {/* Showing count when all loaded */}
            {!hasMore && filteredPresets.length > PAGE_SIZE && (
              <p className="text-center text-[11px] text-slate-400 mt-4 font-medium tabular-nums">
                Showing all {filteredPresets.length} styles
              </p>
            )}
          </>
        ) : filters.aspectRatio !== 'all' ? (
          <div className="flex flex-col md:flex-row items-center justify-center h-full min-h-[350px] gap-8 md:gap-12 max-w-4xl mx-auto px-4">
            {/* Left Side: No Styles Found Info */}
            <div className="flex-1 flex flex-col items-center md:items-start text-center md:text-left">
              <h3 className="text-xl font-bold text-gray-900 mb-2">No Styles Found</h3>
              <p className="text-sm text-gray-500 max-w-sm mb-6 leading-relaxed">
                There are no presets specifically designed for the <strong className="text-violet-600 font-semibold">{filters.aspectRatio}</strong> aspect ratio.
              </p>
              
              <div className="flex flex-col sm:flex-row gap-3 w-full sm:w-auto">
                <button
                  onClick={() => setAdaptToAspectRatio(true)}
                  className="text-xs px-4 py-2.5 font-bold rounded-lg bg-violet-600 text-white hover:bg-violet-700 transition-colors shadow-sm cursor-pointer"
                >
                  Adapt All Styles to {filters.aspectRatio}
                </button>
                <button
                  onClick={() => setFilters({ aspectRatio: 'all' })}
                  className="text-xs px-4 py-2.5 font-bold rounded-lg bg-gray-100 text-gray-700 hover:bg-gray-200 transition-colors shadow-sm cursor-pointer"
                >
                  Reset Aspect Ratio to All
                </button>
                {activeFilterCount > 1 && (
                  <button
                    onClick={() => {
                      resetFilters()
                      setSearchInput('')
                    }}
                    className="text-xs px-4 py-2.5 font-medium rounded-lg bg-gray-100 text-gray-600 hover:bg-gray-200 transition-colors cursor-pointer"
                  >
                    Clear All Filters
                  </button>
                )}
              </div>
            </div>

            {/* Right Side: The Simple AI-Generated Chart preview */}
            <div className="flex-1 w-full max-w-sm flex flex-col items-center">
              <div className="w-full flex justify-between items-center mb-2 px-1">
                <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Your Chart (AI Generated - Simple)</span>
                <span className="text-[9px] px-2 py-0.5 rounded bg-gray-100 text-gray-600 font-bold uppercase">{filters.aspectRatio}</span>
              </div>
              <div 
                onClick={closeGallery}
                className="w-full h-[240px] shadow-md rounded-xl border border-gray-100 overflow-hidden bg-white hover:border-violet-400 hover:shadow-lg transition-all duration-200 cursor-pointer group relative"
                title="Click to edit or export this chart"
              >
                <CurrentChartTile
                  chartData={chartData}
                  chartConfig={chartConfig}
                  chartType={chartType}
                />
                {/* Hover overlay explaining action */}
                <div className="absolute inset-0 bg-slate-950/40 opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex items-center justify-center pointer-events-none">
                  <span className="bg-white text-gray-950 text-[11px] font-bold px-3 py-1.5 rounded-lg shadow-md">
                    Click to Edit or Export
                  </span>
                </div>
              </div>
              <p className="text-[10px] text-gray-400 mt-2 text-center">
                Close this gallery (click <strong>X</strong> or <strong>the chart</strong>) to edit or export your chart.
              </p>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center h-full min-h-[300px] text-center">
            <div className="w-20 h-20 bg-gray-100 rounded-3xl flex items-center justify-center mb-4">
              <Palette className="w-10 h-10 text-gray-300" />
            </div>
            <h3 className="text-lg font-bold text-gray-900 mb-1">No Styles Found</h3>
            <p className="text-sm text-gray-500 max-w-sm mb-4">
              {officialPresets.length === 0
                ? "No styles are currently available."
                : "We couldn't find any styles matching your current filters."}
            </p>
            {activeFilterCount > 0 && (
              <button
                onClick={() => {
                  resetFilters()
                  setSearchInput('')
                }}
                className="text-sm px-4 py-2 font-medium rounded-lg bg-gray-100 text-gray-600 hover:bg-gray-200 transition-colors cursor-pointer"
              >
                Clear All Filters
              </button>
            )}
          </div>
        )}
      </div>

      {/* Preset Preview Dialog — shared component */}
      <PresetPreviewDialog
        preset={previewPreset}
        onClose={() => setPreviewPreset(null)}
        onApply={handleApplyPreset}
        hasChartData={hasChartData}
        chartData={hasChartData ? chartData : undefined}
        chartConfig={hasChartData ? chartConfig : undefined}
        chartType={chartType}
        initialTargetRatio={
          filters.aspectRatio !== 'all' && adaptToAspectRatio
            ? (filters.aspectRatio as StandardAspectRatioKey)
            : 'native'
        }
      />
    </div>
  )
}
