"use client"

import React, { useState } from "react"
import { useChartStore, type SupportedChartType } from "@/lib/chart-store"
import { useChartActions } from "@/lib/hooks/use-chart-actions"
import { useTemplateStore } from "@/lib/template-store"
import { useFormatGalleryStore } from "@/lib/stores/format-gallery-store"
import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import { Slider } from "@/components/ui/slider"
import { ChartTypeSelector } from "@/components/chart-preview/chart-type-selector"
import { Switch } from "@/components/ui/switch"
import { ResponsiveAnimationsPanel } from "@/components/panels/responsive-animations-panel"
import { Sparkles } from "lucide-react"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useIsModernPanel, MODERN_PANEL_UI } from "@/components/editor/modern-panel-context"
import { cn } from "@/lib/utils"
import { useShallow } from "zustand/react/shallow"

export function TypesTogglesPanel({ isTemplateInspector = false }: { isTemplateInspector?: boolean } = {}) {
  const isModern = useIsModernPanel()
  const {
    chartType,
    chartData,
    chartConfig,
    hasJSON,
    getActiveChartConfig,
  } = useChartStore(useShallow((s) => ({ chartType: s.chartType, chartData: s.chartData, chartConfig: s.chartConfig, hasJSON: s.hasJSON, getActiveChartConfig: s.getActiveChartConfig })))
  const { selectedFormatId, selectedFormatSnapshot, formats, userFormats } = useFormatGalleryStore(
    useShallow((s) => ({
      selectedFormatId: s.selectedFormatId,
      selectedFormatSnapshot: s.selectedFormatSnapshot,
      formats: s.formats,
      userFormats: s.userFormats,
    }))
  )

  // Read from the RESOLVED active config (per-dataset in single mode, per-group in grouped mode)
  // This ensures toggles always reflect what the chart actually renders, even after undo/redo.
  const activeConfig = getActiveChartConfig();
  const visualSettings = activeConfig?.visualSettings || { fillArea: true, showBorder: true, showImages: true, showLabels: false, uniformityMode: 'uniform' as const };
  const fillArea = visualSettings.fillArea;
  const showBorder = visualSettings.showBorder;
  const showImages = visualSettings.showImages;

  const {
    setChartType,
    toggleFillArea,
    toggleShowBorder,
    toggleShowImages,
    toggleShowLabels,
    toggleShowLegend,
    updateDataset,
    updateChartConfig,
  } = useChartActions()
  const { editorMode, setEditorMode } = useTemplateStore(useShallow((s) => ({ editorMode: s.editorMode, setEditorMode: s.setEditorMode })))
  const inTemplateView = isTemplateInspector || editorMode === 'template'
  const [perSidePadding, setPerSidePadding] = useState(false)

  const currentFormat = selectedFormatSnapshot
    || (selectedFormatId ? [...formats, ...userFormats].find((f) => f.id === selectedFormatId) : null)
  const chartZone = (currentFormat?.skeleton as any)?.zones?.find(
    (z: any) => z.type === 'chart' || z.role === 'chart' || (z.id && String(z.id).startsWith('chart'))
  )
  const zoneWidth = chartZone?.position?.width
  const zoneHeight = chartZone?.position?.height

  const rawPadding = activeConfig?.layout?.padding as any
  const padTop = typeof rawPadding === 'number' ? rawPadding : (rawPadding?.top ?? 10)
  const padRight = typeof rawPadding === 'number' ? rawPadding : (rawPadding?.right ?? 10)
  const padBottom = typeof rawPadding === 'number' ? rawPadding : (rawPadding?.bottom ?? 10)
  const padLeft = typeof rawPadding === 'number' ? rawPadding : (rawPadding?.left ?? 10)
  const uniformPad = Math.round((padTop + padRight + padBottom + padLeft) / 4)

  const applyZonePadding = (nextPadding: { top: number; right: number; bottom: number; left: number }) => {
    updateChartConfig({
      ...activeConfig,
      layout: {
        ...(activeConfig?.layout || {}),
        padding: nextPadding,
      },
    } as any)
  }

  const handleChartTypeChange = (type: string) => {
    // Use centralized chart type change handler from hook
    // This handles transition detection, type change, and legendType update
    setChartType(type as SupportedChartType);
  }

  // Derive label checked state from the active config (not the global mirror)
  const labelChecked = !!visualSettings.showLabels;

  // Derive legend checked state from the active config
  const legendChecked = (activeConfig.plugins as any)?.legend?.display !== false;

  const isAreaOrLine = chartType === 'area' || chartType === 'line'
  const isGradientActive = (chartData.datasets || []).some(ds => ds.gradientFill)
  const currentGradientPreset = (chartData.datasets || [])[0]?.gradientPreset || 'subtle'

  const handleGradientModeToggle = (enableGradient: boolean) => {
    (chartData.datasets || []).forEach((_, idx) => {
      updateDataset(idx, {
        fill: 'origin',
        gradientFill: enableGradient,
        gradientPreset: enableGradient ? 'subtle' : undefined,
        gradientTopOpacity: enableGradient ? 0.45 : undefined,
        gradientBottomOpacity: enableGradient ? 0.0 : undefined,
      })
    })
  }

  const handleGradientPresetChange = (preset: string) => {
    let top = 0.45
    let bottom = 0.0
    if (preset === 'vibrant') { top = 0.75; bottom = 0.05; }
    else if (preset === 'soft') { top = 0.25; bottom = 0.0; }
    (chartData.datasets || []).forEach((_, idx) => {
      updateDataset(idx, {
        gradientPreset: preset as 'subtle' | 'vibrant' | 'soft' | 'custom',
        gradientTopOpacity: top,
        gradientBottomOpacity: bottom,
      })
    })
  }


  return (
    <div className={isModern ? "space-y-0" : "space-y-3"}>
      {/* Mode Toggle & Chart Type — standalone Chart Mode puts Mode+Type in TopBar once active; Template Inspector shows Chart Type without Mode switch */}
      {inTemplateView ? (
        <div className={isModern ? "space-y-3 pb-3 mb-2" : "space-y-3"}>
          <div className="space-y-1.5">
            <Label className={isModern ? "text-xs font-semibold text-slate-700" : undefined}>Chart Type</Label>
            <ChartTypeSelector
              value={chartType}
              onChange={handleChartTypeChange}
              variant="sidebar"
            />
          </div>
        </div>
      ) : !(isModern && hasJSON) && (
        <div className={isModern ? "space-y-3 pb-3 mb-2" : "space-y-3"}>
          {/* Mode Toggle - Chart/Template */}
          <div className="flex items-center justify-between gap-3">
            <span className={isModern ? "text-xs font-semibold text-slate-700" : "text-xs font-medium text-gray-700"}>
              Mode
            </span>
            <div
              className={
                isModern
                  ? cn("flex items-center gap-0.5 h-8", MODERN_PANEL_UI.segTrack)
                  : "flex items-center gap-1 bg-gray-100 rounded-full p-0.5 border border-gray-200"
              }
            >
              <button
                type="button"
                onClick={() => setEditorMode('chart')}
                className={
                  isModern
                    ? cn(
                        "h-full px-3 text-xs leading-none rounded-[6px] flex items-center justify-center transition-colors cursor-pointer min-w-[64px]",
                        editorMode === 'chart'
                          ? MODERN_PANEL_UI.segItemActive
                          : "text-slate-600 hover:text-slate-900 font-medium"
                      )
                    : `px-3 py-1 text-xs font-medium rounded-full transition-all min-w-[60px] ${editorMode === 'chart'
                      ? 'bg-blue-500 text-white shadow-sm'
                      : 'bg-transparent text-gray-500 hover:text-gray-700'
                      }`
                }
              >
                Chart
              </button>
              <button
                type="button"
                onClick={() => setEditorMode('template')}
                className={
                  isModern
                    ? cn(
                        "h-full px-3 text-xs leading-none rounded-[6px] flex items-center justify-center transition-colors cursor-pointer min-w-[64px]",
                        (editorMode as string) === 'template'
                          ? MODERN_PANEL_UI.segItemActive
                          : "text-slate-600 hover:text-slate-900 font-medium"
                      )
                    : `px-3 py-1 text-xs font-medium rounded-full transition-all min-w-[60px] ${(editorMode as string) === 'template'
                      ? 'bg-blue-500 text-white shadow-sm'
                      : 'bg-transparent text-gray-500 hover:text-gray-700'
                      }`
                }
              >
                Template
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className={isModern ? "text-xs font-semibold text-slate-700" : undefined}>Chart Type</Label>
            <ChartTypeSelector
              value={chartType}
              onChange={handleChartTypeChange}
              variant="sidebar"
            />
          </div>
        </div>
      )}

      <div
        className={
          isModern
            ? "pb-2.5 space-y-2"
            : "flex items-center justify-between gap-1 px-1 mb-2"
        }
      >
        {isModern && (
          <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Display
          </span>
        )}
        <div className={isModern ? "grid grid-cols-5 gap-1 p-2.5 rounded-xl bg-slate-50/70 border border-slate-200/60" : "contents"}>
          <div className="flex flex-col items-center gap-1.5">
            <Switch
              id="fill-toggle"
              size="sm"
              checked={fillArea}
              onCheckedChange={toggleFillArea}
              className={isModern ? undefined : "data-[state=unchecked]:bg-input/50"}
            />
            <Label htmlFor="fill-toggle" className={isModern ? "text-[11px] font-medium text-slate-700 cursor-pointer" : "text-xs text-gray-600"}>Fill</Label>
          </div>
          <div className="flex flex-col items-center gap-1.5">
            <Switch
              id="border-toggle"
              size="sm"
              checked={showBorder}
              onCheckedChange={toggleShowBorder}
              disabled={!fillArea}
              className={isModern ? "disabled:opacity-50" : "data-[state=unchecked]:bg-input/50"}
            />
            <Label htmlFor="border-toggle" className={isModern ? `text-[11px] font-medium cursor-pointer ${!fillArea ? 'text-slate-400' : 'text-slate-700'}` : "text-xs text-gray-600"}>Border</Label>
          </div>
          <div className="flex flex-col items-center gap-1.5">
            <Switch
              id="show-images-toggle"
              size="sm"
              checked={chartType === 'timeline' ? false : showImages}
              onCheckedChange={toggleShowImages}
              disabled={chartType === 'timeline'}
              className={isModern ? "disabled:opacity-50" : "data-[state=unchecked]:bg-input/50 disabled:opacity-50"}
            />
            <Label htmlFor="show-images-toggle" className={isModern ? `text-[11px] font-medium cursor-pointer ${chartType === 'timeline' ? 'text-slate-400' : 'text-slate-700'}` : `text-xs ${chartType === 'timeline' ? 'text-gray-400' : 'text-gray-600'}`}>Image</Label>
          </div>
          <div className="flex flex-col items-center gap-1.5">
            <Switch
              id="show-labels-toggle"
              size="sm"
              checked={chartType === 'timeline' ? false : labelChecked}
              onCheckedChange={toggleShowLabels}
              disabled={chartType === 'timeline'}
              className={isModern ? "disabled:opacity-50" : "data-[state=unchecked]:bg-input/50 disabled:opacity-50"}
            />
            <Label htmlFor="show-labels-toggle" className={isModern ? `text-[11px] font-medium cursor-pointer ${chartType === 'timeline' ? 'text-slate-400' : 'text-slate-700'}` : `text-xs ${chartType === 'timeline' ? 'text-gray-400' : 'text-gray-600'}`}>Label</Label>
          </div>
          <div className="flex flex-col items-center gap-1.5">
            <Switch
              id="show-legend-toggle"
              size="sm"
              checked={legendChecked}
              onCheckedChange={toggleShowLegend}
              className={isModern ? undefined : "data-[state=unchecked]:bg-input/50"}
            />
            <Label htmlFor="show-legend-toggle" className={isModern ? "text-[11px] font-medium text-slate-700 cursor-pointer" : "text-xs text-gray-600"}>Legend</Label>
          </div>
        </div>
      </div>

      {/* Modern Gradient Area Fill Toggle (for Area & Line charts) */}
      {isAreaOrLine && fillArea && (
        <div
          className={
            isModern
              ? "p-3 mb-2 rounded-xl bg-slate-50/70 border border-slate-200/60 space-y-2"
              : "p-2.5 bg-gradient-to-r from-blue-50/80 to-indigo-50/50 rounded-xl border border-blue-100 space-y-2"
          }
        >
          <div className="flex items-center justify-between">
            <div className={cn("flex items-center gap-1.5 text-xs font-semibold", isModern ? "text-slate-800" : "text-blue-950")}>
              <Sparkles className={cn("w-3.5 h-3.5", isModern ? "text-[#7B4CE8]" : "text-blue-600")} />
              <span>Area Fill Style</span>
            </div>
            <div
              className={
                isModern
                  ? cn("flex items-center gap-0.5", MODERN_PANEL_UI.subSegTrack)
                  : "flex items-center gap-1 bg-white p-0.5 rounded-lg border border-gray-200 shadow-2xs"
              }
            >
              <button
                type="button"
                onClick={() => handleGradientModeToggle(false)}
                className={
                  isModern
                    ? cn(
                        "px-2.5 py-0.5 text-[11px] rounded-[5px] transition-colors cursor-pointer",
                        !isGradientActive ? MODERN_PANEL_UI.subSegItemActive : "text-slate-500 hover:text-slate-800 font-medium"
                      )
                    : `px-2 py-0.5 text-[10px] font-medium rounded-md transition-all ${
                        !isGradientActive ? 'bg-blue-600 text-white shadow-xs font-semibold' : 'text-gray-500 hover:text-gray-800'
                      }`
                }
              >
                Solid
              </button>
              <button
                type="button"
                onClick={() => handleGradientModeToggle(true)}
                className={
                  isModern
                    ? cn(
                        "px-2.5 py-0.5 text-[11px] rounded-[5px] transition-colors cursor-pointer",
                        isGradientActive ? MODERN_PANEL_UI.subSegItemActive : "text-slate-500 hover:text-slate-800 font-medium"
                      )
                    : `px-2 py-0.5 text-[10px] font-medium rounded-md transition-all ${
                        isGradientActive ? 'bg-blue-600 text-white shadow-xs font-semibold' : 'text-gray-500 hover:text-gray-800'
                      }`
                }
              >
                Gradient
              </button>
            </div>
          </div>

          {isGradientActive && (
            <div className={cn("flex items-center gap-2 pt-2 border-t", isModern ? "border-slate-200/70" : "border-blue-100/70")}>
              <span className="text-[11px] text-slate-500 shrink-0 font-medium">Glow Preset</span>
              <Select value={currentGradientPreset} onValueChange={handleGradientPresetChange}>
                <SelectTrigger className={cn("h-7 text-xs bg-white flex-1", isModern ? "border-slate-200/80" : "border-blue-200 text-[11px]")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="subtle">Subtle Glow (45% → 0%)</SelectItem>
                  <SelectItem value="vibrant">Vibrant Glow (75% → 5%)</SelectItem>
                  <SelectItem value="soft">Soft Tint (25% → 0%)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}
        </div>
      )}

      {/* Template Chart Zone Padding (in Template Mode, replaces standalone canvas WxH dimensions) */}
      {inTemplateView && (
        <div className={isModern ? "p-3 mb-2 rounded-xl bg-slate-50/70 border border-slate-200/60 space-y-2.5" : "p-2.5 rounded-lg bg-slate-50 border border-slate-200/80 space-y-2.5"}>
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="text-xs font-semibold text-slate-800 block">Chart Zone Padding</span>
              {zoneWidth && zoneHeight && (
                <span className="text-[10px] text-slate-500">
                  Template zone: {Math.round(zoneWidth)} × {Math.round(zoneHeight)} px
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setPerSidePadding((v) => !v)}
              className="text-[10px] font-medium text-[#7B4CE8] hover:text-[#5E35B8] px-2 py-0.5 rounded bg-violet-50 border border-violet-200/70"
            >
              {perSidePadding ? 'Uniform' : 'Per-Side'}
            </button>
          </div>

          {!perSidePadding ? (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-slate-600">
                <span>All sides</span>
                <span className="font-mono font-medium">{uniformPad}px</span>
              </div>
              <Slider
                value={[uniformPad]}
                min={0}
                max={64}
                step={2}
                onValueChange={([v]) =>
                  applyZonePadding({ top: v, right: v, bottom: v, left: v })
                }
              />
            </div>
          ) : (
            <div className="grid grid-cols-4 gap-1.5">
              {([
                ['Top', 'top', padTop],
                ['Right', 'right', padRight],
                ['Bottom', 'bottom', padBottom],
                ['Left', 'left', padLeft],
              ] as const).map(([label, key, val]) => (
                <div key={key}>
                  <span className="text-[10px] text-slate-500 block text-center mb-0.5 font-medium">{label}</span>
                  <Input
                    type="number"
                    min={0}
                    max={120}
                    value={val}
                    onChange={(e) => {
                      const num = Math.max(0, Math.min(120, Number(e.target.value) || 0))
                      applyZonePadding({
                        top: key === 'top' ? num : padTop,
                        right: key === 'right' ? num : padRight,
                        bottom: key === 'bottom' ? num : padBottom,
                        left: key === 'left' ? num : padLeft,
                      })
                    }}
                    className="h-7 text-xs text-center px-1 bg-white border-slate-200"
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Responsive Animations */}
      <ResponsiveAnimationsPanel hideDimensions={inTemplateView} />
    </div>
  )
}            