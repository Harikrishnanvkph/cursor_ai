"use client"

import React from "react"
import { Button } from "@/components/ui/button"
import type { SupportedChartType } from "@/lib/chart-defaults"
import { CATEGORIZED_CHART_TYPES } from "@/lib/chart-types"
import {
  convertFromPixels,
  getStandardAspectRatio,
  type DimensionUnit,
} from "@/lib/utils/dimension-utils"
import { cn } from "@/lib/utils"
import {
  Activity,
  ArrowRightLeft,
  BarChart2,
  BarChart3,
  ChartArea,
  ChartBarDecreasing,
  ChartColumnStacked,
  Check,
  CircleDot,
  Filter,
  Gauge,
  Layers,
  LifeBuoy,
  LineChart,
  Maximize2,
  PieChart,
  Radar,
  ScatterChart,
  TrendingUp,
} from "lucide-react"

export interface QuickDimensionOption {
  name: string
  width: number
  height: number
  tag: string
}

export const QUICK_DIMENSION_PRESETS: QuickDimensionOption[] = [
  { name: "Standard", width: 800, height: 600, tag: "4:3" },
  { name: "Square", width: 600, height: 600, tag: "1:1" },
  { name: "Wide HD", width: 1280, height: 720, tag: "16:9" },
  { name: "Full HD", width: 1920, height: 1080, tag: "16:9" },
  { name: "Social Post", width: 1080, height: 1080, tag: "1:1" },
  { name: "Story", width: 1080, height: 1920, tag: "9:16" },
  { name: "Compact", width: 400, height: 300, tag: "4:3" },
  { name: "A4 Print", width: 2480, height: 3508, tag: "Print" },
]

export function ChartTypeIcon({
  type,
  className = "w-4 h-4",
}: {
  type: string
  className?: string
}) {
  switch (type) {
    case "horizontalBar":
    case "horizontalBar3d":
      return <ChartBarDecreasing className={className} />
    case "stackedBar":
      return <ChartColumnStacked className={className} />
    case "bar":
    case "bar3d":
      return <BarChart3 className={className} />
    case "pie":
    case "pie3d":
      return <PieChart className={className} />
    case "doughnut":
    case "doughnut3d":
      return <LifeBuoy className={className} />
    case "area":
      return <ChartArea className={className} />
    case "line":
      return <LineChart className={className} />
    case "timeline":
      return <TrendingUp className={className} />
    case "scatter":
    case "bubble":
      return <ScatterChart className={className} />
    case "radar":
      return <Radar className={className} />
    case "polarArea":
      return <CircleDot className={className} />
    case "gauge":
      return <Gauge className={className} />
    case "funnel":
      return <Filter className={className} />
    default:
      return <Activity className={className} />
  }
}

export function getCategoryIdForChartType(chartType: string): string {
  for (const cat of CATEGORIZED_CHART_TYPES) {
    if (cat.charts.some((c) => c.value === chartType)) {
      return cat.id
    }
  }
  return "categorical"
}

interface ChartModeToggleProps {
  value: "single" | "grouped"
  onChange: (mode: "single" | "grouped") => void
  className?: string
}

export function ChartModeToggle({ value, onChange, className }: ChartModeToggleProps) {
  return (
    <div
      className={cn(
        "inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg border border-slate-200/80",
        className
      )}
    >
      <button
        type="button"
        onClick={() => onChange("single")}
        className={cn(
          "inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded-md transition-all cursor-pointer whitespace-nowrap",
          value === "single"
            ? "bg-white text-blue-700 shadow-2xs ring-1 ring-slate-200/70"
            : "text-slate-500 hover:text-slate-800"
        )}
      >
        <BarChart2 className="w-3.5 h-3.5 shrink-0" />
        Single
      </button>
      <button
        type="button"
        onClick={() => onChange("grouped")}
        className={cn(
          "inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded-md transition-all cursor-pointer whitespace-nowrap",
          value === "grouped"
            ? "bg-white text-indigo-700 shadow-2xs ring-1 ring-slate-200/70"
            : "text-slate-500 hover:text-slate-800"
        )}
      >
        <Layers className="w-3.5 h-3.5 shrink-0" />
        Grouped
      </button>
    </div>
  )
}

interface ChartTypeSelectorGridProps {
  selectedChartType: SupportedChartType
  activeCategoryId: string
  onCategoryChange: (catId: string) => void
  onSelectChartType: (type: SupportedChartType) => void
  allowedCategoryIds?: string[]
  title?: string
  headerLeftExtra?: React.ReactNode
  footer?: React.ReactNode
}

export function ChartTypeSelectorCard({
  selectedChartType,
  activeCategoryId,
  onCategoryChange,
  onSelectChartType,
  allowedCategoryIds,
  title = "Select Chart Type",
  headerLeftExtra,
  footer,
}: ChartTypeSelectorGridProps) {
  const visibleCategories = allowedCategoryIds
    ? CATEGORIZED_CHART_TYPES.filter((c) => allowedCategoryIds.includes(c.id))
    : CATEGORIZED_CHART_TYPES

  const effectiveCat =
    visibleCategories.find((c) => c.id === activeCategoryId) || visibleCategories[0]

  return (
    <div className="bg-white rounded-xl border border-slate-200/80 p-3 shadow-2xs space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs font-bold text-slate-800 tracking-tight">{title}</span>
          {headerLeftExtra}
        </div>

        <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg border border-slate-200/70 overflow-x-auto max-w-full">
          {visibleCategories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => onCategoryChange(cat.id)}
              className={cn(
                "px-2.5 py-0.5 text-[11px] font-semibold rounded-md transition-all cursor-pointer whitespace-nowrap",
                effectiveCat.id === cat.id
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-500 hover:text-slate-800"
              )}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-1.5">
        {effectiveCat.charts.map((ct) => {
          const isSelected = selectedChartType === ct.value
          return (
            <button
              key={ct.value}
              type="button"
              onClick={() => onSelectChartType(ct.value as SupportedChartType)}
              className={cn(
                "flex items-center gap-2 px-2 py-1.5 rounded-lg border text-left transition-all cursor-pointer",
                isSelected
                  ? "border-blue-500 bg-blue-50/80 text-blue-900 ring-1 ring-blue-500/20 font-semibold"
                  : "border-slate-200/80 bg-white hover:border-slate-300 hover:bg-slate-50 text-slate-700 font-medium"
              )}
            >
              <ChartTypeIcon
                type={ct.value}
                className={cn(
                  "w-3.5 h-3.5 shrink-0",
                  isSelected ? "text-blue-600" : "text-slate-400"
                )}
              />
              <span className="text-[11px] truncate flex-1">{ct.label}</span>
              {isSelected && <Check className="w-3 h-3 text-blue-600 shrink-0" />}
            </button>
          )
        })}
      </div>

      {footer}
    </div>
  )
}

interface CanvasDimensionsPickerProps {
  widthPx: number
  heightPx: number
  unit: DimensionUnit
  widthInput: string
  heightInput: string
  isResponsive: boolean
  onSelectPreset: (preset: QuickDimensionOption) => void
  onToggleResponsive: () => void
  onUnitChange: (unit: DimensionUnit) => void
  onWidthChange: (val: string) => void
  onWidthBlur: () => void
  onHeightChange: (val: string) => void
  onHeightBlur: () => void
  onSwapDimensions: () => void
}

export function CanvasDimensionsPicker({
  widthPx,
  heightPx,
  unit,
  widthInput,
  heightInput,
  isResponsive,
  onSelectPreset,
  onToggleResponsive,
  onUnitChange,
  onWidthChange,
  onWidthBlur,
  onHeightChange,
  onHeightBlur,
  onSwapDimensions,
}: CanvasDimensionsPickerProps) {
  const matchingPreset = QUICK_DIMENSION_PRESETS.find(
    (p) => !isResponsive && p.width === widthPx && p.height === heightPx
  )

  return (
    <div className="bg-white rounded-xl border border-slate-200/80 p-3 shadow-2xs space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-slate-800 tracking-tight">
            Chart Dimensions
          </span>
          <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200/70">
            {isResponsive
              ? "Responsive (Auto)"
              : `${getStandardAspectRatio(widthPx, heightPx)} · ${widthPx} × ${heightPx} px`}
          </span>
        </div>

        <button
          type="button"
          onClick={onToggleResponsive}
          className={cn(
            "inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer",
            isResponsive
              ? "bg-blue-600 text-white border-blue-600 shadow-2xs"
              : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
          )}
        >
          <Maximize2 className="w-3 h-3" />
          Responsive
        </button>
      </div>

      {/* Quick Visual Aspect Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
        {QUICK_DIMENSION_PRESETS.map((preset) => {
          const isSelected = matchingPreset?.name === preset.name
          const maxThumb = 18
          const ratio = preset.width / preset.height
          const thumbW = ratio >= 1 ? maxThumb : Math.max(7, Math.round(maxThumb * ratio))
          const thumbH = ratio >= 1 ? Math.max(7, Math.round(maxThumb / ratio)) : maxThumb

          return (
            <button
              key={preset.name}
              type="button"
              onClick={() => onSelectPreset(preset)}
              className={cn(
                "flex items-center gap-2 p-1.5 rounded-lg border text-left transition-all cursor-pointer",
                isSelected
                  ? "border-blue-500 bg-blue-50/70 ring-1 ring-blue-500/20"
                  : "border-slate-200/80 bg-white hover:border-slate-300 hover:bg-slate-50/70"
              )}
            >
              <div className="w-5 h-5 flex items-center justify-center shrink-0">
                <div
                  className={cn(
                    "rounded-[2px] border-[1.5px]",
                    isSelected
                      ? "border-blue-600 bg-blue-100"
                      : "border-slate-400 bg-slate-100"
                  )}
                  style={{ width: thumbW, height: thumbH }}
                />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1">
                  <span
                    className={cn(
                      "text-[11px] font-semibold truncate",
                      isSelected ? "text-blue-950" : "text-slate-800"
                    )}
                  >
                    {preset.name}
                  </span>
                  <span className="text-[9px] font-mono text-slate-400 shrink-0">
                    {preset.tag}
                  </span>
                </div>
                <div className="text-[10px] font-mono text-slate-400 truncate leading-tight">
                  {unit === "px"
                    ? `${preset.width}×${preset.height}`
                    : `${convertFromPixels(preset.width, unit)}×${convertFromPixels(
                        preset.height,
                        unit
                      )} ${unit}`}
                </div>
              </div>
            </button>
          )
        })}
      </div>

      {/* Manual Dimension Inputs */}
      <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-semibold text-slate-500 mr-0.5">
          Manual Size
        </span>

        <div className="flex items-center gap-1.5 flex-1 min-w-[200px]">
          <div className="flex items-center gap-1.5 flex-1 bg-slate-50/80 border border-slate-200 rounded-lg px-2 h-7 focus-within:border-blue-400 focus-within:bg-white">
            <span className="text-[10px] font-bold text-slate-400">W</span>
            <input
              type="number"
              min={1}
              value={widthInput}
              disabled={isResponsive}
              onChange={(e) => onWidthChange(e.target.value)}
              onBlur={onWidthBlur}
              className="w-full bg-transparent text-xs font-mono font-semibold text-slate-800 focus:outline-none disabled:opacity-40"
            />
          </div>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            disabled={isResponsive}
            onClick={onSwapDimensions}
            className="h-7 w-7 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-500 shrink-0 cursor-pointer"
            title="Swap width and height"
          >
            <ArrowRightLeft className="w-3 h-3" />
          </Button>

          <div className="flex items-center gap-1.5 flex-1 bg-slate-50/80 border border-slate-200 rounded-lg px-2 h-7 focus-within:border-blue-400 focus-within:bg-white">
            <span className="text-[10px] font-bold text-slate-400">H</span>
            <input
              type="number"
              min={1}
              value={heightInput}
              disabled={isResponsive}
              onChange={(e) => onHeightChange(e.target.value)}
              onBlur={onHeightBlur}
              className="w-full bg-transparent text-xs font-mono font-semibold text-slate-800 focus:outline-none disabled:opacity-40"
            />
          </div>
        </div>

        {/* Unit Segmented Switch */}
        <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg border border-slate-200/70">
          {(["px", "mm", "cm"] as DimensionUnit[]).map((u) => (
            <button
              key={u}
              type="button"
              onClick={() => onUnitChange(u)}
              className={cn(
                "px-2.5 py-0.5 text-[11px] font-mono font-semibold rounded-md transition-all cursor-pointer uppercase",
                unit === u
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-500 hover:text-slate-800"
              )}
            >
              {u}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
