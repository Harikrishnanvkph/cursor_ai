"use client"

import { useState, useEffect, useMemo } from "react"
import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Slider } from "@/components/ui/slider"
import { Palette, ArrowRight } from "lucide-react"
import { useShallow } from "zustand/react/shallow"
import { useChartStore, type ExtendedChartDataset } from "@/lib/chart-store"
import { useChartActions } from "@/lib/hooks/use-chart-actions"
import { useIsModernPanel, MODERN_PANEL_UI } from "@/components/editor/modern-panel-context"
import { darkenColor, getHexFromColor, applyOpacityToColor } from "@/lib/utils/color-utils"
import { cn } from "@/lib/utils"

interface PointsColorsTabProps {
  onGoToStyling?: () => void
}

const INITIAL_COLOR_ROWS_LIMIT = 50

const COLOR_PALETTES = [
  { name: "Default", colors: ["#3b82f6", "#ef4444", "#10b981", "#f59e0b", "#8b5cf6", "#ec4899"] },
  { name: "Vibrant", colors: ["#ff6b6b", "#4ecdc4", "#45b7d1", "#96ceb4", "#feca57", "#ff9ff3"] },
  { name: "Pastel", colors: ["#fad2d2", "#d4e4ff", "#c7f2d0", "#fff2a8", "#e5d4ff", "#ffd8e5"] },
  { name: "Earth", colors: ["#8d6e63", "#a1887f", "#bcaaa4", "#d7ccc8", "#8bc34a", "#4caf50"] },
  { name: "Ocean", colors: ["#006064", "#0097a7", "#00acc1", "#00bcd4", "#26c6da", "#4dd0e1"] },
]

const QUICK_COLORS = [
  "#3b82f6", "#ef4444", "#10b981", "#f59e0b", "#8b5cf6", "#ec4899",
  "#06b6d4", "#f97316", "#14b8a6", "#eab308", "#a855f7", "#f43f5e",
  "#0ea5e9", "#dc2626", "#059669", "#ca8a04", "#9333ea", "#e11d48",
  "#22c55e", "#f59e0b", "#6366f1", "#d946ef", "#84cc16", "#fb923c",
]

const DEFAULT_PALETTE = COLOR_PALETTES[0].colors

const CHECKERBOARD_STYLE: React.CSSProperties = {
  backgroundImage:
    "linear-gradient(45deg, #d1d5db 25%, transparent 25%), linear-gradient(-45deg, #d1d5db 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #d1d5db 75%), linear-gradient(-45deg, transparent 75%, #d1d5db 75%)",
  backgroundSize: "8px 8px",
  backgroundPosition: "0 0, 0 4px, 4px -4px, -4px 0px",
}

function isDatasetInActiveGroup(ds: ExtendedChartDataset, activeGroupId?: string | null): boolean {
  return (
    ds?.mode === "grouped" &&
    (ds.groupId === activeGroupId || (!ds.groupId && activeGroupId === "default"))
  )
}

function isTransparentColor(color: unknown): boolean {
  if (typeof color !== "string") return false
  const normalized = color.trim().toLowerCase()
  if (normalized === "transparent") return true
  const rgbaMatch = normalized.match(/^rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*([\d.]+)\s*\)$/)
  if (rgbaMatch) {
    const alpha = parseFloat(rgbaMatch[1])
    return !Number.isNaN(alpha) && alpha === 0
  }
  return false
}

function hasAlphaChannel(color: string): boolean {
  const c = color.trim().toLowerCase()
  if (!c) return false
  if (c === "transparent") return true
  if (c.startsWith("#")) return c.length === 5 || c.length === 9
  if (c.startsWith("rgba(") || c.startsWith("hsla(")) {
    const match = c.match(/[\d.]+%?\s*\)$/)
    if (!match) return true
    const raw = match[0].replace(")", "").trim()
    const alpha = raw.endsWith("%") ? parseFloat(raw) / 100 : parseFloat(raw)
    return Number.isFinite(alpha) && alpha < 1
  }
  return false
}

function extractOpacityPercent(dataset?: ExtendedChartDataset | null): number {
  if (!dataset) return 100
  const bg = dataset.backgroundColor
  let sample = ""
  if (Array.isArray(bg)) {
    const found = bg.find((c) => typeof c === "string" && c.trim().toLowerCase() !== "transparent") ?? bg[0]
    sample = typeof found === "string" ? found : ""
  } else if (typeof bg === "string") {
    sample = bg
  }

  if (sample) {
    const match = sample.match(/rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*([\d.]+)\s*\)/i)
    if (match) {
      const alpha = parseFloat(match[1])
      if (Number.isFinite(alpha)) {
        return Math.max(0, Math.min(100, Math.round(alpha * 100)))
      }
    }
  }
  return 100
}

function resolveBaseDatasetColor(dataset?: ExtendedChartDataset | null): string {
  if (!dataset) return "#3b82f6"
  const bg = dataset.backgroundColor
  if (dataset.datasetColorMode === "single" || dataset.datasetColorMode === "dataset") {
    if (typeof dataset.color === "string" && dataset.color) return dataset.color
  }
  if (Array.isArray(bg) && typeof bg[0] === "string" && bg[0]) return bg[0]
  if (typeof bg === "string" && bg) return bg
  return typeof dataset.color === "string" && dataset.color ? dataset.color : "#3b82f6"
}

function buildPaddedColorArray(source: unknown, length: number, fallback: string): string[] {
  const arr = Array.isArray(source) ? [...source] : Array(length).fill(typeof source === "string" ? source : fallback)
  while (arr.length < length) {
    arr.push(fallback)
  }
  return arr.slice(0, length).map((c) => (typeof c === "string" ? c : fallback))
}

function cyclePalette(colors: string[], length: number): string[] {
  if (length <= 0) return []
  return Array.from({ length }, (_, i) => colors[i % colors.length])
}

interface ColorSwatchInputProps {
  color: string
  onChange: (hex: string) => void
  sizeClass?: string
  ariaLabel?: string
}

function ColorSwatchInput({
  color,
  onChange,
  sizeClass = "w-6 h-6 rounded-md",
  ariaLabel = "Pick color",
}: ColorSwatchInputProps) {
  const transparent = isTransparentColor(color)
  const displayColor = typeof color === "string" && color ? color : "#3b82f6"
  const showCheckerboard = transparent || hasAlphaChannel(displayColor)

  return (
    <div
      className={cn(
        "relative shrink-0 overflow-hidden border border-slate-200 shadow-2xs hover:scale-105 transition-transform duration-100 cursor-pointer",
        sizeClass
      )}
      style={!showCheckerboard ? { backgroundColor: displayColor } : undefined}
    >
      {showCheckerboard && <div className="absolute inset-0" style={CHECKERBOARD_STYLE} />}
      {showCheckerboard && <div className="absolute inset-0" style={{ backgroundColor: displayColor }} />}
      {transparent && (
        <>
          <div
            className="absolute inset-0"
            style={{
              backgroundImage:
                "repeating-linear-gradient(45deg, #cbd5e1 0px, #cbd5e1 2px, transparent 2px, transparent 4px)",
            }}
          />
          <span className="absolute inset-0 flex items-center justify-center text-[8px] font-bold text-red-600 pointer-events-none">
            T
          </span>
        </>
      )}
      <input
        type="color"
        aria-label={ariaLabel}
        value={getHexFromColor(displayColor)}
        onChange={(e) => onChange(e.target.value)}
        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
      />
    </div>
  )
}

function isCommitableColor(val: string): boolean {
  const t = val.trim()
  if (!t) return false
  if (t.toLowerCase() === "transparent") return true
  if (/^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(t)) return true
  if (/^rgba?\(\s*\d+\s*,\s*\d+\s*,\s*\d+(?:\s*[,/]\s*[\d.]+%?)?\s*\)$/i.test(t)) return true
  if (/^hsla?\(\s*[\d.+-]+\s*,\s*[\d.]+%\s*,\s*[\d.]+%(?:\s*[,/]\s*[\d.]+%?)?\s*\)$/i.test(t)) return true
  return false
}

function formatDisplayHex(color: string): string {
  if (!color || isTransparentColor(color)) return "TRANSPARENT"
  return getHexFromColor(color).toUpperCase()
}

interface HexColorTextInputProps {
  value: string
  onCommit: (color: string) => void
  disabled?: boolean
  className?: string
  placeholder?: string
}

function HexColorTextInput({
  value,
  onCommit,
  disabled = false,
  className,
  placeholder = "#3B82F6",
}: HexColorTextInputProps) {
  const formatted = formatDisplayHex(value)
  const [draft, setDraft] = useState(formatted)
  const [focused, setFocused] = useState(false)

  useEffect(() => {
    if (!focused) {
      setDraft(formatted)
    }
  }, [formatted, focused])

  return (
    <Input
      disabled={disabled}
      value={draft}
      onFocus={() => setFocused(true)}
      onChange={(e) => {
        const next = e.target.value
        setDraft(next)
        if (isCommitableColor(next)) {
          onCommit(next.trim())
        }
      }}
      onBlur={() => {
        setFocused(false)
        setDraft(formatted)
      }}
      className={className}
      placeholder={placeholder}
    />
  )
}

interface OpacityControlProps {
  opacity: number
  onChange: (opacity: number) => void
  onReset: () => void
  helperText: string
  isModern: boolean
}

function OpacityControl({ opacity, onChange, onReset, helperText, isModern }: OpacityControlProps) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between px-0.5">
        <Label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          Opacity
        </Label>
        <div className="flex items-center gap-1.5">
          <span className="text-xs font-medium text-slate-700 tabular-nums">{opacity}%</span>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-6 px-2 text-[11px] text-slate-500 hover:text-slate-900 cursor-pointer"
            onClick={onReset}
            title="Reset to fully opaque"
          >
            Reset
          </Button>
        </div>
      </div>
      <div className="p-3 bg-slate-50/60 rounded-xl border border-slate-200/80">
        <Slider
          value={[opacity]}
          onValueChange={(val) => onChange(val[0])}
          min={0}
          max={100}
          step={1}
          className="w-full"
        />
        <div className="flex justify-between mt-2 text-[10px] text-slate-400">
          <span>Transparent</span>
          <span>Opaque</span>
        </div>
      </div>
      <p className="text-[11px] text-slate-400 px-0.5">{helperText}</p>
    </div>
  )
}

export function PointsColorsTab({ onGoToStyling }: PointsColorsTabProps) {
  const isModern = useIsModernPanel()
  const [showAllColorRows, setShowAllColorRows] = useState(false)
  const {
    chartMode,
    chartType,
    chartData,
    activeDatasetIndex,
    activeGroupId,
  } = useChartStore(
    useShallow((s) => ({
      chartMode: s.chartMode,
      chartType: s.chartType,
      chartData: s.chartData,
      activeDatasetIndex: s.activeDatasetIndex,
      activeGroupId: s.activeGroupId,
    }))
  )
  const { updateDataset } = useChartActions()

  const datasets = chartData?.datasets || []

  // Safe active dataset index in single mode
  const safeDatasetIndex =
    activeDatasetIndex >= 0 && activeDatasetIndex < datasets.length ? activeDatasetIndex : 0
  const activeDataset = chartMode === "single" ? datasets[safeDatasetIndex] ?? null : null

  // Strictly scoped datasets in grouped mode
  const groupDatasets = useMemo(
    () =>
      chartMode === "grouped"
        ? datasets
            .map((ds, index) => ({ ds, index }))
            .filter(({ ds }) => isDatasetInActiveGroup(ds, activeGroupId))
        : [],
    [chartMode, datasets, activeGroupId]
  )

  // Derive colorMode ('slice' | 'dataset') in grouped mode from persisted state
  const colorMode: "slice" | "dataset" = useMemo(() => {
    if (chartMode !== "grouped" || groupDatasets.length === 0) return "dataset"
    const primary = groupDatasets[0].ds
    if (primary.datasetColorMode === "slice") return "slice"
    if (primary.datasetColorMode === "single" || primary.datasetColorMode === "dataset") return "dataset"
    if (Array.isArray(primary.backgroundColor) && primary.backgroundColor.length > 1) {
      const first = primary.backgroundColor[0]
      if (primary.backgroundColor.some((c) => c !== first)) return "slice"
    }
    return "dataset"
  }, [chartMode, groupDatasets])

  const primaryOpacityDataset = chartMode === "single" ? activeDataset : groupDatasets[0]?.ds ?? null
  const [colorOpacity, setColorOpacity] = useState<number>(() => extractOpacityPercent(primaryOpacityDataset))
  const [globalColor, setGlobalColor] = useState<string>(() =>
    getHexFromColor(resolveBaseDatasetColor(activeDataset)).toUpperCase()
  )

  useEffect(() => {
    setColorOpacity(extractOpacityPercent(primaryOpacityDataset))
  }, [primaryOpacityDataset, chartMode, activeGroupId, colorMode])

  useEffect(() => {
    if (chartMode === "single" && activeDataset) {
      setGlobalColor(getHexFromColor(resolveBaseDatasetColor(activeDataset)).toUpperCase())
    }
  }, [chartMode, safeDatasetIndex, activeDataset])

  // Guard: Waterfall colors are managed together in Styling tab
  if (chartType === "waterfall") {
    return (
      <div
        className={cn(
          "flex flex-col items-center justify-center text-center p-6 rounded-xl border border-dashed my-1",
          isModern
            ? "bg-slate-50/60 border-slate-200/80"
            : "bg-slate-50/50 dark:bg-slate-900/30 border-slate-200 dark:border-slate-800"
        )}
      >
        <div
          className={cn(
            "p-3 rounded-full mb-3 border",
            isModern
              ? "bg-indigo-50 text-indigo-600 border-indigo-100"
              : "bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 border-blue-100/50 dark:border-blue-900/30"
          )}
        >
          <Palette className="w-5 h-5" />
        </div>
        <h3 className="font-semibold text-slate-900 dark:text-slate-100 text-sm mb-1.5">
          Waterfall Chart Colors
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 max-w-[240px] leading-relaxed mb-4">
          Color schemes for Increase, Decrease, and Total steps are customized together in the{" "}
          <span className="font-semibold text-slate-700 dark:text-slate-300">Styling tab</span> to keep
          them consistent.
        </p>
        {onGoToStyling && (
          <Button
            type="button"
            size="sm"
            onClick={onGoToStyling}
            className={cn(
              "h-8 px-3.5 text-xs font-semibold text-white rounded-lg shadow-xs cursor-pointer flex items-center gap-1.5",
              isModern ? "bg-indigo-600 hover:bg-indigo-700" : "bg-blue-600 hover:bg-blue-700"
            )}
          >
            <span>Go to Styling</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Button>
        )}
      </div>
    )
  }

  const isNoDataset =
    !datasets.length ||
    (chartMode === "single" && !activeDataset) ||
    (chartMode === "grouped" && groupDatasets.length === 0)

  // ──────────────────── Handlers ────────────────────

  const handleToggleGroupedColorMode = (newMode: "slice" | "dataset") => {
    if (chartMode !== "grouped" || newMode === colorMode) return

    groupDatasets.forEach(({ ds: dataset, index: datasetIndex }, groupPos) => {
      const len = dataset.data?.length || 0
      const updates: Partial<ExtendedChartDataset> = {}
      const isManualBorder = dataset.borderColorMode === "manual"

      if (newMode === "dataset") {
        if (Array.isArray(dataset.backgroundColor) && dataset.backgroundColor.length > 0) {
          const bg = dataset.backgroundColor as string[]
          if (bg.some((c) => c !== bg[0])) {
            updates.lastSliceColors = [...bg]
          }
        }

        const baseColor =
          dataset.lastDatasetColor ||
          dataset.color ||
          (Array.isArray(dataset.backgroundColor)
            ? dataset.backgroundColor[0] || DEFAULT_PALETTE[groupPos % DEFAULT_PALETTE.length]
            : (typeof dataset.backgroundColor === "string" && dataset.backgroundColor) ||
              DEFAULT_PALETTE[groupPos % DEFAULT_PALETTE.length])

        updates.backgroundColor = Array(len).fill(baseColor)
        if (!isManualBorder) {
          updates.borderColor = Array(len).fill(darkenColor(baseColor, 20))
        }
        updates.datasetColorMode = "single"
        updates.color = baseColor
      } else {
        const currentUniformColor = Array.isArray(dataset.backgroundColor)
          ? dataset.backgroundColor[0] || DEFAULT_PALETTE[groupPos % DEFAULT_PALETTE.length]
          : (typeof dataset.backgroundColor === "string" && dataset.backgroundColor) ||
            DEFAULT_PALETTE[groupPos % DEFAULT_PALETTE.length]
        updates.lastDatasetColor = String(currentUniformColor)

        const saved = dataset.lastSliceColors
        const sliceColors =
          Array.isArray(saved) && saved.length === len
            ? [...saved]
            : cyclePalette(DEFAULT_PALETTE, len)

        updates.backgroundColor = sliceColors
        if (!isManualBorder) {
          updates.borderColor = sliceColors.map((c) => darkenColor(c, 20))
        }
        updates.datasetColorMode = "slice"
      }

      updateDataset(datasetIndex, updates)
    })
  }

  const handleApplyOpacity = (opacity: number) => {
    setColorOpacity(opacity)

    const updateOneDatasetOpacity = (dataset: ExtendedChartDataset, datasetIndex: number, modeOverride?: "single" | "slice") => {
      let newBgColors: any
      if (Array.isArray(dataset.backgroundColor)) {
        newBgColors = dataset.backgroundColor.map((c) =>
          typeof c === "string" ? applyOpacityToColor(c, opacity) : c
        )
      } else if (typeof dataset.backgroundColor === "string") {
        newBgColors = applyOpacityToColor(dataset.backgroundColor, opacity)
      } else {
        newBgColors = dataset.backgroundColor
      }

      const preservedBorderColor = Array.isArray(dataset.borderColor)
        ? [...dataset.borderColor]
        : dataset.borderColor

      const updates: Partial<ExtendedChartDataset> = {
        backgroundColor: newBgColors,
        borderColor: preservedBorderColor as any,
      }
      if (modeOverride) {
        updates.datasetColorMode = modeOverride
      }
      updateDataset(datasetIndex, updates)
    }

    if (chartMode === "single" && activeDataset) {
      const modeOverride =
        activeDataset.datasetColorMode === "single"
          ? "single"
          : activeDataset.datasetColorMode === "slice"
          ? "slice"
          : undefined
      updateOneDatasetOpacity(activeDataset, safeDatasetIndex, modeOverride)
    } else if (chartMode === "grouped") {
      const mappedMode: "single" | "slice" = colorMode === "dataset" ? "single" : "slice"
      groupDatasets.forEach(({ ds, index }) => {
        updateOneDatasetOpacity(ds, index, mappedMode)
      })
    }
  }

  const applyColorPalette = (colors: string[]) => {
    setColorOpacity(100)

    if (chartMode === "single" && activeDataset) {
      const len = activeDataset.data?.length || 0
      const sliceColors = cyclePalette(colors, len)
      const updates: Partial<ExtendedChartDataset> = {
        backgroundColor: sliceColors,
        datasetColorMode: "slice",
        lastSliceColors: sliceColors,
      }
      if (activeDataset.borderColorMode !== "manual") {
        updates.borderColor = sliceColors.map((c) => darkenColor(c, 20))
      }
      updateDataset(safeDatasetIndex, updates)
      return
    }

    groupDatasets.forEach(({ ds, index }, groupPos) => {
      const len = ds.data?.length || 0
      const isManualBorder = ds.borderColorMode === "manual"

      if (colorMode === "dataset") {
        const datasetColor = colors[groupPos % colors.length]
        const updates: Partial<ExtendedChartDataset> = {
          backgroundColor: Array(len).fill(datasetColor),
          datasetColorMode: "single",
          lastDatasetColor: datasetColor,
          color: datasetColor,
        }
        if (!isManualBorder) {
          updates.borderColor = Array(len).fill(darkenColor(datasetColor, 20))
        }
        updateDataset(index, updates)
      } else {
        const sliceColors = cyclePalette(colors, len)
        const updates: Partial<ExtendedChartDataset> = {
          backgroundColor: sliceColors,
          datasetColorMode: "slice",
          lastSliceColors: sliceColors,
        }
        if (!isManualBorder) {
          updates.borderColor = sliceColors.map((c) => darkenColor(c, 20))
        }
        updateDataset(index, updates)
      }
    })
  }

  const handleSingleModeApplyToAll = (colorToApply: string) => {
    if (!activeDataset) return
    setGlobalColor(colorToApply)
    setColorOpacity(100)
    updateDataset(safeDatasetIndex, {
      datasetColorMode: "single",
      color: colorToApply,
    })
  }

  const handleSinglePointColorChange = (pointIndex: number, nextColor: string, fromPicker: boolean) => {
    if (!activeDataset) return
    const len = activeDataset.data?.length || 0
    const resolvedColor =
      fromPicker && colorOpacity < 100 ? applyOpacityToColor(nextColor, colorOpacity) : nextColor

    const newBgColors = buildPaddedColorArray(activeDataset.backgroundColor, len, "#3b82f6")
    newBgColors[pointIndex] = resolvedColor

    const updates: Partial<ExtendedChartDataset> = {
      backgroundColor: newBgColors,
    }

    if (activeDataset.borderColorMode !== "manual") {
      const newBorderColors = buildPaddedColorArray(
        activeDataset.borderColor,
        len,
        darkenColor(resolvedColor, 20)
      )
      newBorderColors[pointIndex] = darkenColor(resolvedColor, 20)
      updates.borderColor = newBorderColors
    }

    updateDataset(safeDatasetIndex, updates)
  }

  const handleGroupedSliceColorChange = (sliceIndex: number, nextColor: string, fromPicker: boolean) => {
    const resolvedColor =
      fromPicker && colorOpacity < 100 ? applyOpacityToColor(nextColor, colorOpacity) : nextColor

    groupDatasets.forEach(({ ds, index: datasetIndex }) => {
      const len = ds.data?.length || 0
      if (sliceIndex >= len) return

      const newBgColors = buildPaddedColorArray(ds.backgroundColor, len, "#3b82f6")
      newBgColors[sliceIndex] = resolvedColor

      const updates: Partial<ExtendedChartDataset> = {
        backgroundColor: newBgColors,
        datasetColorMode: "slice",
        lastSliceColors: newBgColors,
      }

      if (ds.borderColorMode !== "manual") {
        const newBorderColors = buildPaddedColorArray(
          ds.borderColor,
          len,
          darkenColor(resolvedColor, 20)
        )
        newBorderColors[sliceIndex] = darkenColor(resolvedColor, 20)
        updates.borderColor = newBorderColors
      }

      updateDataset(datasetIndex, updates)
    })
  }

  const handleGroupedDatasetColorChange = (
    dataset: ExtendedChartDataset,
    datasetIndex: number,
    nextColor: string,
    fromPicker: boolean
  ) => {
    const len = dataset.data?.length || 0
    const resolvedColor =
      fromPicker && colorOpacity < 100 ? applyOpacityToColor(nextColor, colorOpacity) : nextColor

    const updates: Partial<ExtendedChartDataset> = {
      backgroundColor: Array(len).fill(resolvedColor),
      datasetColorMode: "single",
      lastDatasetColor: resolvedColor,
      color: resolvedColor,
    }

    if (dataset.borderColorMode !== "manual") {
      updates.borderColor = Array(len).fill(darkenColor(resolvedColor, 20))
    }

    updateDataset(datasetIndex, updates)
  }

  // ──────────────────── Render Helpers ────────────────────

  const accentDotClass = isModern ? "bg-indigo-600" : "bg-blue-600"
  const cardWrapperClass = "p-2.5 bg-slate-50/60 rounded-xl border border-slate-200/80"

  const singleSliceLabels: string[] =
    (activeDataset?.sliceLabels && activeDataset.sliceLabels.length > 0
      ? activeDataset.sliceLabels
      : chartData.labels?.map(String)) || []

  const groupedPrimaryDataset = groupDatasets[0]?.ds
  const groupedSliceLabels: string[] =
    (groupedPrimaryDataset?.sliceLabels && groupedPrimaryDataset.sliceLabels.length > 0
      ? groupedPrimaryDataset.sliceLabels
      : chartData.labels?.map(String)) || []
  const groupedSliceCount = Math.max(
    groupedPrimaryDataset?.data?.length || 0,
    groupedSliceLabels.length
  )

  return (
    <div
      className={cn(
        "space-y-4",
        isNoDataset && "opacity-50 pointer-events-none select-none"
      )}
      aria-disabled={isNoDataset || undefined}
      inert={isNoDataset || undefined}
    >
        {!isNoDataset && chartMode === "grouped" ? (
          <>
            {/* Color Mode Selection (Grouped Mode) */}
            <div className="space-y-1.5">
              <Label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 px-0.5">
                Color Mode
              </Label>
              <div
                className={
                  isModern
                    ? cn("grid grid-cols-2 gap-1", MODERN_PANEL_UI.subSegTrack)
                    : "grid grid-cols-2 gap-1 p-1 bg-slate-100/90 border border-slate-200/70 rounded-xl"
                }
              >
                <button
                  type="button"
                  className={
                    isModern
                      ? cn(
                          MODERN_PANEL_UI.subSegItemBase,
                          colorMode === "slice" && MODERN_PANEL_UI.subSegItemActive
                        )
                      : cn(
                          "h-7 text-xs rounded-lg transition-colors cursor-pointer",
                          colorMode === "slice"
                            ? "bg-white text-blue-600 font-semibold shadow-xs ring-1 ring-slate-200/70"
                            : "text-slate-500 hover:text-slate-800 font-medium"
                        )
                  }
                  onClick={() => handleToggleGroupedColorMode("slice")}
                >
                  Slice Colors
                </button>
                <button
                  type="button"
                  className={
                    isModern
                      ? cn(
                          MODERN_PANEL_UI.subSegItemBase,
                          colorMode === "dataset" && MODERN_PANEL_UI.subSegItemActive
                        )
                      : cn(
                          "h-7 text-xs rounded-lg transition-colors cursor-pointer",
                          colorMode === "dataset"
                            ? "bg-white text-blue-600 font-semibold shadow-xs ring-1 ring-slate-200/70"
                            : "text-slate-500 hover:text-slate-800 font-medium"
                        )
                  }
                  onClick={() => handleToggleGroupedColorMode("dataset")}
                >
                  Dataset Colors
                </button>
              </div>
            </div>

            {/* Individual Colors List (Grouped Mode) */}
            <div className="space-y-1.5">
              <Label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 px-0.5">
                {colorMode === "slice" ? "Slice Colors" : "Dataset Colors"}
              </Label>
              <div className={cn("space-y-1.5 max-h-60 overflow-y-auto", cardWrapperClass)}>
                {colorMode === "slice"
                  ? Array.from(
                      {
                        length: showAllColorRows
                          ? groupedSliceCount
                          : Math.min(groupedSliceCount, INITIAL_COLOR_ROWS_LIMIT),
                      },
                      (_, sliceIndex) => {
                      const currentColor = Array.isArray(groupedPrimaryDataset?.backgroundColor)
                        ? (groupedPrimaryDataset.backgroundColor[sliceIndex] as string) || "#3b82f6"
                        : (typeof groupedPrimaryDataset?.backgroundColor === "string" &&
                            groupedPrimaryDataset.backgroundColor) ||
                          "#3b82f6"
                      const labelText = String(groupedSliceLabels[sliceIndex] || `Slice ${sliceIndex + 1}`)

                      return (
                        <div
                          key={sliceIndex}
                          className="flex items-center justify-between gap-2 p-2 bg-white rounded-lg border border-slate-200/75 min-w-0"
                        >
                          <div className="flex items-center gap-1.5 min-w-0 flex-1">
                            <span className="text-[10px] font-semibold text-slate-400 shrink-0">
                              #{sliceIndex + 1}
                            </span>
                            <span className="text-xs font-medium text-slate-700 truncate">{labelText}</span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <ColorSwatchInput
                              color={currentColor}
                              ariaLabel={`Pick color for ${labelText}`}
                              onChange={(val) => handleGroupedSliceColorChange(sliceIndex, val, true)}
                            />
                            <HexColorTextInput
                              value={currentColor}
                              onCommit={(val) => handleGroupedSliceColorChange(sliceIndex, val, false)}
                              className="w-[74px] h-7 text-[11px] font-mono uppercase bg-white border-slate-200 px-2"
                            />
                          </div>
                        </div>
                      )
                    })
                  : groupDatasets.map(({ ds: dataset, index: datasetIndex }) => {
                      const currentColor = Array.isArray(dataset.backgroundColor)
                        ? (dataset.backgroundColor[0] as string) || "#3b82f6"
                        : (typeof dataset.backgroundColor === "string" && dataset.backgroundColor) || "#3b82f6"
                      const dsLabel = dataset.label || dataset.sourceTitle || `Dataset ${datasetIndex + 1}`

                      return (
                        <div
                          key={datasetIndex}
                          className="flex items-center justify-between gap-2 p-2 bg-white rounded-lg border border-slate-200/75 min-w-0"
                        >
                          <span className="text-xs font-medium text-slate-700 truncate flex-1 min-w-0">
                            {dsLabel}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <ColorSwatchInput
                              color={currentColor}
                              ariaLabel={`Pick color for ${dsLabel}`}
                              onChange={(val) =>
                                handleGroupedDatasetColorChange(dataset, datasetIndex, val, true)
                              }
                            />
                            <HexColorTextInput
                              value={currentColor}
                              onCommit={(val) =>
                                handleGroupedDatasetColorChange(dataset, datasetIndex, val, false)
                              }
                              className="w-[74px] h-7 text-[11px] font-mono uppercase bg-white border-slate-200 px-2"
                            />
                          </div>
                        </div>
                      )
                    })}
                {colorMode === "slice" && groupedSliceCount > INITIAL_COLOR_ROWS_LIMIT && (
                  <button
                    type="button"
                    onClick={() => setShowAllColorRows((prev) => !prev)}
                    className={cn(
                      "w-full py-1.5 text-[11px] font-medium rounded-lg border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer",
                      isModern ? "text-indigo-600" : "text-blue-600"
                    )}
                  >
                    {showAllColorRows
                      ? `Show first ${INITIAL_COLOR_ROWS_LIMIT} slices`
                      : `Show all ${groupedSliceCount} slices`}
                  </button>
                )}
              </div>
            </div>

            {/* Opacity Control (Grouped Mode) */}
            <OpacityControl
              opacity={colorOpacity}
              onChange={handleApplyOpacity}
              onReset={() => handleApplyOpacity(100)}
              helperText="Adjusts opacity for background colors (borders unchanged)"
              isModern={isModern}
            />
          </>
        ) : (
          /* ──────────────────── Single Mode (or Empty Preview) ──────────────────── */
          <div className="space-y-4">
            {/* Global / Dataset Color Picker + Apply to All */}
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 px-0.5">
                <span className={cn("w-2 h-2 rounded-full shrink-0", accentDotClass)} />
                <Label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Global Color
                </Label>
              </div>
              <div className={cn("flex items-center gap-2", cardWrapperClass)}>
                <ColorSwatchInput
                  color={globalColor}
                  sizeClass="w-8 h-8 rounded-lg border-2 border-white shadow-xs"
                  ariaLabel="Pick global dataset color"
                  onChange={(val) => setGlobalColor(val.toUpperCase())}
                />
                <HexColorTextInput
                  disabled={isNoDataset}
                  value={globalColor}
                  onCommit={(val) => setGlobalColor(getHexFromColor(val).toUpperCase())}
                  className="flex-1 min-w-0 h-8 text-xs font-mono uppercase bg-white border-slate-200 px-2.5"
                />
                <Button
                  type="button"
                  size="sm"
                  disabled={isNoDataset}
                  className={cn(
                    "h-8 px-3 text-xs text-white shrink-0 cursor-pointer",
                    isModern ? "bg-indigo-600 hover:bg-indigo-700" : "bg-blue-600 hover:bg-blue-700"
                  )}
                  onClick={() => handleSingleModeApplyToAll(globalColor)}
                >
                  Apply to All
                </Button>
              </div>
            </div>

            {/* Quick Colors (24 Swatches) */}
            <div className="space-y-1.5">
              <Label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 px-0.5">
                Quick Colors
              </Label>
              <div className={cn("grid grid-cols-8 gap-1.5 place-items-center", cardWrapperClass)}>
                {QUICK_COLORS.map((color, index) => (
                  <button
                    key={index}
                    type="button"
                    disabled={isNoDataset}
                    className="w-full aspect-square max-w-[28px] rounded-lg border-2 border-white shadow-2xs hover:scale-105 transition-transform duration-100 cursor-pointer"
                    style={{ backgroundColor: color }}
                    onClick={() => handleSingleModeApplyToAll(color)}
                    title={color}
                    aria-label={`Apply quick color ${color}`}
                  />
                ))}
              </div>
            </div>

            {/* Opacity Control (Single Mode) */}
            <OpacityControl
              opacity={colorOpacity}
              onChange={handleApplyOpacity}
              onReset={() => handleApplyOpacity(100)}
              helperText="Adjusts opacity of background colors (borders unchanged)"
              isModern={isModern}
            />

            {/* Individual Slice / Point Colors */}
            {!isNoDataset && activeDataset && (
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 px-0.5">
                  <span className={cn("w-2 h-2 rounded-full shrink-0", accentDotClass)} />
                  <Label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Individual Colors
                  </Label>
                </div>
                <div className={cn("space-y-1.5 max-h-72 overflow-y-auto", cardWrapperClass)}>
                  {(activeDataset.data || [])
                    .slice(0, showAllColorRows ? undefined : INITIAL_COLOR_ROWS_LIMIT)
                    .map((_: any, pointIndex: number) => {
                    const currentColor = Array.isArray(activeDataset.backgroundColor)
                      ? (activeDataset.backgroundColor[pointIndex] as string) || "#3b82f6"
                      : (typeof activeDataset.backgroundColor === "string" &&
                          activeDataset.backgroundColor) ||
                        "#3b82f6"
                    const labelText = String(singleSliceLabels[pointIndex] || `Point ${pointIndex + 1}`)

                    return (
                      <div
                        key={pointIndex}
                        className="flex items-center justify-between gap-2 p-2 bg-white rounded-lg border border-slate-200/75 min-w-0"
                      >
                        <div className="flex items-center gap-1.5 min-w-0 flex-1">
                          <span className="text-[10px] font-semibold text-slate-400 shrink-0">
                            #{pointIndex + 1}
                          </span>
                          <span className="text-xs font-medium text-slate-700 truncate">{labelText}</span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <ColorSwatchInput
                            color={currentColor}
                            ariaLabel={`Pick color for ${labelText}`}
                            onChange={(val) => handleSinglePointColorChange(pointIndex, val, true)}
                          />
                          <HexColorTextInput
                            value={currentColor}
                            onCommit={(val) => handleSinglePointColorChange(pointIndex, val, false)}
                            className="w-[74px] h-7 text-[11px] font-mono uppercase bg-white border-slate-200 px-2"
                          />
                        </div>
                      </div>
                    )
                  })}
                  {(activeDataset.data?.length || 0) > INITIAL_COLOR_ROWS_LIMIT && (
                    <button
                      type="button"
                      onClick={() => setShowAllColorRows((prev) => !prev)}
                      className={cn(
                        "w-full py-1.5 text-[11px] font-medium rounded-lg border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer",
                        isModern ? "text-indigo-600" : "text-blue-600"
                      )}
                    >
                      {showAllColorRows
                        ? `Show first ${INITIAL_COLOR_ROWS_LIMIT} points`
                        : `Show all ${activeDataset.data.length} points`}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Preset Palettes (Both Modes) */}
        <div className="space-y-2">
          <div className="flex items-center gap-2 px-0.5">
            <span className={cn("w-2 h-2 rounded-full shrink-0", accentDotClass)} />
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Preset Palettes
            </h3>
          </div>

          <div className="space-y-2">
            <div className={cn("grid gap-1.5", cardWrapperClass)}>
              {COLOR_PALETTES.map((palette, index) => (
                <button
                  key={index}
                  type="button"
                  disabled={isNoDataset}
                  className={cn(
                    "flex items-center justify-between p-2 bg-white rounded-lg border border-slate-200/75 transition-colors cursor-pointer",
                    isModern ? "hover:border-indigo-300" : "hover:border-blue-300"
                  )}
                  onClick={() => applyColorPalette(palette.colors)}
                  title={`Apply ${palette.name} palette`}
                >
                  <span className="text-xs font-medium text-slate-700">{palette.name}</span>
                  <div className="flex gap-1">
                    {palette.colors.map((color, colorIndex) => (
                      <div
                        key={colorIndex}
                        className="w-4 h-4 rounded border border-white shadow-2xs"
                        style={{ backgroundColor: color }}
                      />
                    ))}
                  </div>
                </button>
              ))}
            </div>

            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isNoDataset}
              className="h-8 text-xs w-full rounded-xl border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50 cursor-pointer"
              onClick={() => applyColorPalette(DEFAULT_PALETTE)}
            >
              <Palette className="h-3.5 w-3.5 mr-1.5" />
              Reset to Default Palette
            </Button>
          </div>
      </div>
    </div>
  )
}
