"use client"

import React, { useMemo, useRef, useState, useEffect } from "react"
import type { ChartStylePreset } from "@/lib/chart-style-types"
import type { ExtendedChartData, ExtendedChartOptions } from "@/lib/chart-defaults"
import { Check, BarChart3, TrendingUp, PieChart, CircleDot, Radar, Target, BarChartHorizontal, Box, AreaChart, ScatterChart, Circle, Eye, Palette, Loader2 } from "lucide-react"
import { PresetPreviewChart } from "./preset-preview-chart"

// Helper to calculate clean aspect ratio from dimension strings (e.g. '800px')
function calculateAspectRatio(widthStr: string, heightStr: string): string {
  const w = parseInt(widthStr)
  const h = parseInt(heightStr)
  if (isNaN(w) || isNaN(h) || w <= 0 || h <= 0) return ""

  const gcd = (a: number, b: number): number => {
    return b === 0 ? a : gcd(b, a % b);
  }
  const divisor = gcd(w, h)
  return `${w / divisor}:${h / divisor}`
}

// Chart type → Lucide icon component
const CHART_TYPE_ICONS: Record<string, React.ReactNode> = {
  bar: <BarChart3 className="w-3.5 h-3.5" />,
  line: <TrendingUp className="w-3.5 h-3.5" />,
  pie: <PieChart className="w-3.5 h-3.5" />,
  doughnut: <CircleDot className="w-3.5 h-3.5" />,
  radar: <Radar className="w-3.5 h-3.5" />,
  polarArea: <Target className="w-3.5 h-3.5" />,
  horizontalBar: <BarChartHorizontal className="w-3.5 h-3.5" />,
  bar3d: <Box className="w-3.5 h-3.5" />,
  pie3d: <Box className="w-3.5 h-3.5" />,
  doughnut3d: <Box className="w-3.5 h-3.5" />,
  horizontalBar3d: <Box className="w-3.5 h-3.5" />,
  stackedBar: <BarChart3 className="w-3.5 h-3.5" />,
  area: <AreaChart className="w-3.5 h-3.5" />,
  scatter: <ScatterChart className="w-3.5 h-3.5" />,
  bubble: <Circle className="w-3.5 h-3.5" />,
}

// Chart type → human-readable display name
const CHART_TYPE_NAMES: Record<string, string> = {
  bar: 'Bar', line: 'Line', pie: 'Pie', doughnut: 'Doughnut',
  radar: 'Radar', polarArea: 'Polar Area', horizontalBar: 'H-Bar',
  bar3d: '3D Bar', pie3d: '3D Pie', doughnut3d: '3D Doughnut',
  horizontalBar3d: '3D H-Bar', stackedBar: 'Stacked Bar',
  area: 'Area', scatter: 'Scatter', bubble: 'Bubble',
}

// Category → badge color
const CATEGORY_COLORS: Record<string, string> = {
  minimal: 'bg-gray-100 text-gray-600',
  bold: 'bg-orange-100 text-orange-700',
  pastel: 'bg-pink-100 text-pink-600',
  dark: 'bg-gray-800 text-gray-100',
  professional: 'bg-blue-100 text-blue-700',
  '3d': 'bg-purple-100 text-purple-700',
  gradient: 'bg-indigo-100 text-indigo-700',
  earthy: 'bg-amber-100 text-amber-700',
}

interface PresetCardProps {
  preset: ChartStylePreset
  isSelected: boolean
  hasChartData: boolean
  onApply: () => void
  onPreview?: () => void
  /** Real chart data to render in preview */
  chartData?: ExtendedChartData
  /** Real chart config */
  chartConfig?: ExtendedChartOptions
  /** Current chart type */
  chartType?: string
  /** Chart aspect ratio (width/height). Default 4/3 */
  chartAspectRatio?: number
}

export const PresetCard = React.memo(function PresetCard({
  preset,
  isSelected,
  hasChartData,
  onApply,
  onPreview,
  chartData,
  chartConfig,
  chartType,
  chartAspectRatio,
}: PresetCardProps) {
  const chartIcon = CHART_TYPE_ICONS[preset.chartType] || <BarChart3 className="w-3.5 h-3.5" />
  const categoryColor = CATEGORY_COLORS[preset.category] || 'bg-slate-100 text-slate-600'

  const handleCardClick = () => {
    if (onPreview) {
      onPreview()
    } else {
      onApply()
    }
  }

  return (
    <div
      onClick={handleCardClick}
      className={`
        group relative flex flex-col rounded-2xl border overflow-hidden transition-all duration-200 bg-white cursor-pointer
        ${isSelected
          ? 'border-[#7B4CE8] ring-2 ring-violet-200/80 shadow-sm'
          : 'border-slate-200/85 hover:border-violet-300 shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:shadow-md'
        }
      `}
    >
      {/* Real-data Chart Preview — rendered at full size and scaled down like board tiles */}
      <div
        className="relative w-full overflow-hidden bg-slate-50/70"
        style={{ aspectRatio: '16/10' }}
      >
        <PresetPreviewChart
          preset={preset}
          chartData={chartData}
          chartConfig={chartConfig}
          chartType={chartType}
        />

        {/* Selected check */}
        {isSelected && (
          <div className="absolute top-2.5 right-2.5 w-6 h-6 bg-[#7B4CE8] rounded-full flex items-center justify-center shadow-md ring-2 ring-white z-15">
            <Check className="w-3.5 h-3.5 text-white" strokeWidth={2.75} />
          </div>
        )}

        {/* 3D badge */}
        {preset.chartType?.includes?.('3d') && (
          <div className="absolute top-2.5 left-2.5 px-2 py-0.5 bg-slate-900/70 backdrop-blur-sm rounded-full text-[10px] text-white font-semibold tracking-wide z-10">
            3D
          </div>
        )}

        {/* Hover Action Overlay */}
        <div className="absolute inset-0 bg-slate-950/40 backdrop-blur-[1px] opacity-0 group-hover:opacity-100 transition-opacity duration-200 z-10 flex items-center justify-center gap-2 p-4">
          {onPreview && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onPreview()
              }}
              className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-[11px] font-semibold bg-white text-slate-900 hover:bg-slate-50 transition-colors shadow-lg cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5 text-slate-700" />
              Preview
            </button>
          )}
          
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onApply()
            }}
            disabled={!hasChartData}
            className={`
              flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-[11px] font-semibold shadow-lg transition-colors cursor-pointer
              ${!hasChartData
                ? 'bg-slate-800 text-slate-400 cursor-not-allowed'
                : 'bg-[#7B4CE8] text-white hover:bg-[#6A3CD8]'
              }
            `}
          >
            <Palette className="w-3.5 h-3.5" />
            Apply Style
          </button>
        </div>
      </div>

      {/* Info section */}
      <div className="px-3.5 py-2.5 bg-white border-t border-slate-100 z-[5]">
        <div className="flex items-center justify-between gap-2 mb-1.5 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            <span className="text-[#7B4CE8]/80 flex-shrink-0">{chartIcon}</span>
            <h4 className="text-[13px] font-semibold text-slate-900 truncate leading-tight">
              {preset.name}
            </h4>
          </div>
          {preset.dimensions && (() => {
            const aspect = calculateAspectRatio(preset.dimensions.width, preset.dimensions.height)
            return aspect ? (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-violet-50 text-[#5E35B8] border border-violet-200/70 font-semibold tabular-nums flex-shrink-0">
                {aspect}
              </span>
            ) : null
          })()}
        </div>

        {/* Chart type + Category badge + dimensions */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[10px] text-slate-500 font-medium">
            {CHART_TYPE_NAMES[preset.chartType] || preset.chartType}
          </span>
          <span className="text-slate-300 text-[10px]">·</span>
          <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold capitalize leading-none ${categoryColor}`}>
            {preset.category}
          </span>
          {preset.dimensions && (
            <>
              <span className="text-slate-300 text-[10px]">·</span>
              <span className="text-[10px] text-slate-400 font-medium tabular-nums">
                {preset.dimensions.width}×{preset.dimensions.height}
              </span>
            </>
          )}
        </div>
      </div>
    </div>
  )
})
