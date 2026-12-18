"use client"

import { useState, useEffect, useMemo } from "react"
import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Button } from "@/components/ui/button"
import { toast } from "sonner"
import { useShallow } from "zustand/react/shallow"
import { useChartStore, type ExtendedChartDataset, type PointImageConfig, type SupportedChartType } from "@/lib/chart-store"
import { useChartActions } from "@/lib/hooks/use-chart-actions"
import { useIsModernPanel, MODERN_PANEL_UI } from "@/components/editor/modern-panel-context"
import {
  getDefaultImageSize,
  getImageOptionsForChartType,
  getDefaultImageConfig,
  type ImageOptions,
} from "@/lib/plugins/universal-image-plugin"
import { getProxiedImageUrl } from "@/lib/utils/image-proxy-utils"
import { getHexFromColor } from "@/lib/utils/color-utils"
import { AddImageButton, type AddImageResult } from "@/components/shared/add-image-modal"
import { cn } from "@/lib/utils"
import {
  ImageIcon,
  Trash2,
  Target,
  ArrowUpRight,
  Square,
  Circle,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  RotateCcw,
  Maximize2,
  Grid,
  Crop,
  X,
  ChevronLeft,
  ChevronRight,
} from "lucide-react"

const SLICE_FILL_TYPES = ["pie", "doughnut", "polarArea", "pie3d", "doughnut3d"]
const VALID_IMAGE_TYPES = ["regular", "circle", "square", "rounded"]
const INITIAL_GROUPED_POINTS_LIMIT = 40

function isDatasetInActiveGroup(ds: ExtendedChartDataset, activeGroupId?: string | null): boolean {
  return (
    ds?.mode === "grouped" &&
    (ds.groupId === activeGroupId || (!ds.groupId && activeGroupId === "default"))
  )
}

function getPositionIcon(position: string) {
  switch (position) {
    case "above":
      return ArrowUp
    case "below":
      return ArrowDown
    case "left":
      return ArrowLeft
    case "right":
      return ArrowRight
    case "callout":
      return ArrowUpRight
    case "center":
    default:
      return Target
  }
}

function normalizeImageConfig(config: Partial<PointImageConfig> | undefined, chartType: SupportedChartType): PointImageConfig {
  const base = { ...getDefaultImageConfig(chartType), ...(config || {}) }
  if (!base.type || !VALID_IMAGE_TYPES.includes(base.type)) {
    base.type = "regular"
  }
  return base
}

function ensurePointImageArrays(dataset: ExtendedChartDataset, chartType: SupportedChartType) {
  const length = dataset.data?.length || 0
  const images: (string | null)[] = Array.from({ length }, (_, idx) => {
    const existing = dataset.pointImages?.[idx]
    return typeof existing === "string" && existing.trim().length > 0 ? existing : null
  })
  const configs: PointImageConfig[] = Array.from({ length }, (_, idx) =>
    normalizeImageConfig(dataset.pointImageConfig?.[idx], chartType)
  )
  return { images, configs }
}

function hasDatasetAnyImage(dataset: ExtendedChartDataset | null | undefined): boolean {
  if (!dataset?.pointImages) return false
  return dataset.pointImages.some((img) => typeof img === "string" && img.trim().length > 0)
}

interface AllPointsImageSummary {
  uniformUrl: string | null
  pointsWithImage: number
  totalPoints: number
  hasAnyImage: boolean
  isMixedOrPartial: boolean
}

function summarizeAllPointsImages(targetDatasets: ExtendedChartDataset[]): AllPointsImageSummary {
  let totalPoints = 0
  let pointsWithImage = 0
  let firstUrl: string | null = null
  let allSameUrl = true

  for (const ds of targetDatasets) {
    const len = ds.data?.length ?? 0
    for (let i = 0; i < len; i++) {
      totalPoints += 1
      const raw = ds.pointImages?.[i]
      const url = typeof raw === "string" && raw.trim().length > 0 ? raw.trim() : null
      if (url) {
        pointsWithImage += 1
        if (firstUrl === null) {
          firstUrl = url
        } else if (firstUrl !== url) {
          allSameUrl = false
        }
      } else {
        allSameUrl = false
      }
    }
  }

  const uniformUrl =
    totalPoints > 0 && pointsWithImage === totalPoints && allSameUrl ? firstUrl : null
  const hasAnyImage = pointsWithImage > 0
  const isMixedOrPartial = hasAnyImage && !uniformUrl
  return { uniformUrl, pointsWithImage, totalPoints, hasAnyImage, isMixedOrPartial }
}

async function resolveAddImageResult(result: AddImageResult): Promise<string | null> {
  if (result.source === "file" && result.file) {
    const file = result.file
    URL.revokeObjectURL(result.url)

    const { compressImage, validateImageFile } = await import("@/lib/image-utils")
    if (!validateImageFile(file, 10)) {
      toast.error("Invalid image file. Please select an image file under 10MB.")
      return null
    }

    try {
      return await compressImage(file, 600, 600, 0.75, false, true)
    } catch (error: any) {
      console.error("Error compressing image:", error)
      if (error?.message?.includes("quota") || error?.name === "QuotaExceededError") {
        toast.error("Storage quota exceeded. Please remove some images.")
      } else {
        toast.error("Failed to process image. Please try a smaller file.")
      }
      return null
    }
  }

  const trimmed = result.url.trim()
  return trimmed || null
}

function ImagePreviewBox({ url, sizeClass = "max-w-[104px]" }: { url: string; sizeClass?: string }) {
  const [hasError, setHasError] = useState(false)

  useEffect(() => {
    setHasError(false)
  }, [url])

  return (
    <div className={cn("relative aspect-square w-full mx-auto rounded-lg overflow-hidden border border-slate-200 bg-slate-50 flex items-center justify-center", sizeClass)}>
      {!hasError ? (
        <img
          src={getProxiedImageUrl(url)}
          alt="Point image preview"
          crossOrigin="anonymous"
          className="w-full h-full object-cover"
          onError={() => setHasError(true)}
        />
      ) : (
        <ImageIcon className="h-5 w-5 text-slate-400" />
      )}
    </div>
  )
}

interface ColorPickerSwatchProps {
  value: string
  onChange: (value: string) => void
  ariaLabel: string
}

function ColorPickerSwatch({ value, onChange, ariaLabel }: ColorPickerSwatchProps) {
  return (
    <div
      className="relative w-7 h-7 rounded-md border border-slate-200 shadow-2xs shrink-0 overflow-hidden cursor-pointer"
      style={{ backgroundColor: value }}
    >
      <input
        type="color"
        aria-label={ariaLabel}
        value={getHexFromColor(value)}
        onChange={(e) => onChange(e.target.value)}
        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
      />
    </div>
  )
}

interface PointImageConfigEditorProps {
  chartType: SupportedChartType
  config: PointImageConfig
  imageOptions: ImageOptions
  onChange: (updates: Partial<PointImageConfig>) => void
  isModern: boolean
  disabled?: boolean
}

function PointImageConfigEditor({
  chartType,
  config,
  imageOptions,
  onChange,
  isModern,
  disabled = false,
}: PointImageConfigEditorProps) {
  const isSliceFill = SLICE_FILL_TYPES.includes(chartType)
  const isFillEnabled = imageOptions.supportsFill
    ? isSliceFill
      ? Boolean(config.fillSlice)
      : Boolean(config.fillBar)
    : false
  const isMarkerDisabled = disabled || isFillEnabled
  const isFillFitDisabled = disabled || !isFillEnabled

  const safeSize =
    typeof config.size === "number" && Number.isFinite(config.size)
      ? config.size
      : getDefaultImageSize(chartType)
  const safeBorderWidth =
    typeof config.borderWidth === "number" && Number.isFinite(config.borderWidth)
      ? config.borderWidth
      : 3
  const safeGap =
    typeof config.arrowEndGap === "number" && Number.isFinite(config.arrowEndGap)
      ? config.arrowEndGap
      : 8

  const activeSegClass = isModern
    ? "bg-white text-indigo-700 font-semibold shadow-xs ring-1 ring-slate-200/70"
    : "bg-white text-blue-600 font-semibold shadow-xs ring-1 ring-slate-200/70"

  const activeCardClass = "rounded-xl border border-slate-200/80 bg-white p-2.5 space-y-2.5"
  const inactiveCardClass = "rounded-xl border border-slate-200/60 bg-slate-50/60 p-2.5 space-y-2.5"

  return (
    <div className="space-y-2.5 pt-2.5 border-t border-slate-200/80">
      {/* Mode 1: Marker (Position + Shape + Size + Callout Arrow) */}
      <div className={isFillEnabled ? inactiveCardClass : activeCardClass}>
        <div className="flex items-center justify-between gap-2 min-h-[24px]">
          <div className="flex items-center gap-1.5 whitespace-nowrap">
            <span className="text-[11px] font-semibold text-slate-600 uppercase tracking-wider">
              Marker
            </span>
            {!isFillEnabled && imageOptions.supportsFill && (
              <span
                className={cn(
                  "text-[10px] font-semibold",
                  isModern ? "text-indigo-600" : "text-blue-600"
                )}
              >
                Active
              </span>
            )}
          </div>
          {isFillEnabled && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={disabled}
              className={cn(
                "h-6 px-2 text-[10px] font-semibold rounded-md bg-white border-slate-200 shadow-2xs cursor-pointer shrink-0 whitespace-nowrap",
                isModern
                  ? "text-indigo-600 hover:text-indigo-700 hover:bg-indigo-50/60 hover:border-indigo-200"
                  : "text-blue-600 hover:text-blue-700 hover:bg-blue-50/60 hover:border-blue-200"
              )}
              onClick={() => onChange({ fillSlice: false, fillBar: false })}
            >
              Use Marker
            </Button>
          )}
        </div>

        <div
          className={cn(
            "space-y-2.5 transition-opacity",
            isFillEnabled && "opacity-45 pointer-events-none select-none"
          )}
          aria-disabled={isMarkerDisabled || undefined}
          inert={isMarkerDisabled || undefined}
        >
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label className="text-xs font-medium text-slate-600">Shape</Label>
              <Select
                value={config.type || "regular"}
                onValueChange={(value) => onChange({ type: value })}
                disabled={isMarkerDisabled}
              >
                <SelectTrigger className="h-7 text-xs border-slate-200 bg-white rounded-lg">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {imageOptions.types.map((type) => (
                    <SelectItem key={type.value} value={type.value}>
                      <div className="flex items-center gap-2">
                        {type.value === "circle" && <Circle className="h-3 w-3" />}
                        {type.value === "square" && <Square className="h-3 w-3" />}
                        {(type.value === "regular" || type.value === "rounded") && (
                          <ImageIcon className="h-3 w-3" />
                        )}
                        <span className="text-xs">{type.label}</span>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-medium text-slate-600">Size (px)</Label>
              <Input
                type="number"
                value={safeSize}
                disabled={isMarkerDisabled}
                className="h-7 text-xs border-slate-200 bg-white rounded-lg"
                placeholder="20"
                min={5}
                max={100}
                step={1}
                onChange={(e) => {
                  const parsed = parseInt(e.target.value, 10)
                  onChange({ size: e.target.value === "" || Number.isNaN(parsed) ? 0 : parsed })
                }}
              />
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <Label className="text-xs font-medium text-slate-600">Position</Label>
              {config.position === "callout" && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={isMarkerDisabled}
                  className={cn(
                    "h-5 px-1.5 text-[10px] cursor-pointer",
                    isModern
                      ? "text-indigo-600 hover:text-indigo-700 hover:bg-indigo-50"
                      : "text-blue-600 hover:text-blue-700 hover:bg-blue-50"
                  )}
                  onClick={() => onChange({ calloutX: undefined, calloutY: undefined })}
                  title="Reset Callout Position"
                >
                  <RotateCcw className="h-3 w-3 mr-1" />
                  Reset Callout
                </Button>
              )}
            </div>
            <Select
              value={config.position || "center"}
              onValueChange={(value) => onChange({ position: value })}
              disabled={isMarkerDisabled}
            >
              <SelectTrigger className="h-7 text-xs border-slate-200 bg-white rounded-lg">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {imageOptions.positions.map((position) => {
                  const Icon = getPositionIcon(position.value)
                  return (
                    <SelectItem key={position.value} value={position.value}>
                      <div className="flex items-center gap-2">
                        <Icon className="h-3 w-3" />
                        <span className="text-xs">{position.label}</span>
                      </div>
                    </SelectItem>
                  )
                })}
              </SelectContent>
            </Select>
          </div>

          {/* Arrow / Callout Settings */}
          {imageOptions.supportsArrow && config.position === "callout" && (
            <div className="space-y-2 pt-2.5 border-t border-slate-200/80">
              <Label className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                Arrow Settings
              </Label>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label className="text-xs font-medium text-slate-600">Border Width</Label>
                  <Input
                    type="number"
                    value={safeBorderWidth}
                    disabled={isMarkerDisabled}
                    className="h-7 text-xs border-slate-200 bg-white rounded-lg"
                    placeholder="3"
                    min={0}
                    max={10}
                    step={1}
                    onChange={(e) => {
                      const parsed = parseInt(e.target.value, 10)
                      onChange({
                        borderWidth: e.target.value === "" || Number.isNaN(parsed) ? 0 : parsed,
                      })
                    }}
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-medium text-slate-600">Border Color</Label>
                  <div className="flex items-center gap-1.5">
                    <ColorPickerSwatch
                      value={config.borderColor || "#ffffff"}
                      ariaLabel="Pick callout border color"
                      onChange={(val) => onChange({ borderColor: val })}
                    />
                    <Input
                      value={config.borderColor || "#ffffff"}
                      disabled={isMarkerDisabled}
                      className="h-7 flex-1 border-slate-200 bg-white rounded-lg font-mono text-[10px]"
                      onChange={(e) => onChange({ borderColor: e.target.value })}
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-4 pt-1">
                <div className="flex items-center gap-1.5">
                  <Switch
                    checked={config.arrowLine !== false}
                    disabled={isMarkerDisabled}
                    onCheckedChange={(checked) =>
                      onChange(checked ? { arrowLine: true } : { arrowLine: false, arrowHead: false })
                    }
                    size="sm"
                  />
                  <Label className="text-xs font-medium text-slate-700">Arrow Line</Label>
                </div>
                <div className="flex items-center gap-1.5">
                  <Switch
                    checked={config.arrowHead !== false}
                    onCheckedChange={(checked) => onChange({ arrowHead: checked })}
                    disabled={isMarkerDisabled || config.arrowLine === false}
                    size="sm"
                  />
                  <Label className="text-xs font-medium text-slate-700">Arrow Head</Label>
                </div>
              </div>

              {config.arrowLine !== false && (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div className="space-y-1">
                    <Label className="text-xs font-medium text-slate-600">Arrow Color</Label>
                    <div className="flex items-center gap-1.5">
                      <ColorPickerSwatch
                        value={config.arrowColor || "#666666"}
                        ariaLabel="Pick callout arrow color"
                        onChange={(val) => onChange({ arrowColor: val })}
                      />
                      <Input
                        value={config.arrowColor || "#666666"}
                        disabled={isMarkerDisabled}
                        className="h-7 flex-1 border-slate-200 bg-white rounded-lg font-mono text-[10px]"
                        onChange={(e) => onChange({ arrowColor: e.target.value })}
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs font-medium text-slate-600">Gap (px)</Label>
                    <Input
                      type="number"
                      value={safeGap}
                      disabled={isMarkerDisabled}
                      className="h-7 text-xs border-slate-200 bg-white rounded-lg"
                      placeholder="8"
                      min={0}
                      max={30}
                      step={1}
                      onChange={(e) => {
                        const parsed = parseInt(e.target.value, 10)
                        onChange({
                          arrowEndGap: e.target.value === "" || Number.isNaN(parsed) ? 0 : parsed,
                        })
                      }}
                    />
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Mode 2: Fill Mode (Switch enforcer + Image Fit) */}
      {imageOptions.supportsFill && (
        <div className={isFillEnabled ? activeCardClass : inactiveCardClass}>
          <div className="flex items-center justify-between gap-2 min-h-[24px]">
            <div className="flex items-center gap-1.5 whitespace-nowrap">
              <span className="text-[11px] font-semibold text-slate-600 uppercase tracking-wider">
                {isSliceFill ? "Fill Slice" : "Fill Bar"}
              </span>
              {isFillEnabled && (
                <span
                  className={cn(
                    "text-[10px] font-semibold",
                    isModern ? "text-indigo-600" : "text-blue-600"
                  )}
                >
                  Active
                </span>
              )}
            </div>
            <Switch
              checked={isFillEnabled}
              disabled={disabled}
              onCheckedChange={(checked) => onChange({ fillSlice: checked, fillBar: checked })}
              size="sm"
              className={
                isModern
                  ? "data-[state=checked]:bg-indigo-600"
                  : "data-[state=checked]:bg-blue-600"
              }
            />
          </div>

          <div
            className={cn(
              "space-y-1 transition-opacity",
              !isFillEnabled && "opacity-45 pointer-events-none select-none"
            )}
            aria-disabled={isFillFitDisabled || undefined}
            inert={isFillFitDisabled || undefined}
          >
            <Label className="text-xs font-medium text-slate-600">Image Fit</Label>
            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100/90 border border-slate-200/70 rounded-xl">
              {(
                [
                  { id: "fill", label: "Fill", Icon: Maximize2 },
                  { id: "cover", label: "Cover", Icon: Crop },
                  { id: "contain", label: "Contain", Icon: Grid },
                ] as const
              ).map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  disabled={isFillFitDisabled}
                  onClick={() => onChange({ imageFit: id })}
                  className={cn(
                    "h-7 text-[10px] rounded-lg flex items-center justify-center transition-colors cursor-pointer disabled:cursor-not-allowed",
                    config.imageFit === id
                      ? activeSegClass
                      : "text-slate-500 hover:text-slate-800 font-medium"
                  )}
                >
                  <Icon className="h-2.5 w-2.5 mr-1" />
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export function PointsImagesTab() {
  const isModern = useIsModernPanel()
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

  const [scope, setScope] = useState<"all" | "per-point">("all")
  const [selectedGroupDataset, setSelectedGroupDataset] = useState<string>("all")
  const [perPointGroupDataset, setPerPointGroupDataset] = useState<string>("")
  const [imageSelectedIndex, setImageSelectedIndex] = useState<number>(0)
  const [showAllGroupedPoints, setShowAllGroupedPoints] = useState(false)

  const datasets = chartData?.datasets || []
  const imageOptions = useMemo(() => getImageOptionsForChartType(chartType), [chartType])
  const defaultCfg = useMemo(() => getDefaultImageConfig(chartType), [chartType])

  // Single mode active dataset
  const safeActiveIndex =
    activeDatasetIndex >= 0 && activeDatasetIndex < datasets.length ? activeDatasetIndex : 0
  const singleDataset = chartMode === "single" ? datasets[safeActiveIndex] ?? null : null

  // Grouped mode datasets strictly scoped to activeGroupId
  const groupDatasets = useMemo(
    () =>
      chartMode === "grouped"
        ? datasets
            .map((ds, index) => ({ ds, index }))
            .filter(({ ds }) => isDatasetInActiveGroup(ds, activeGroupId))
        : [],
    [chartMode, datasets, activeGroupId]
  )

  // Reset grouped dataset filter when mode/group changes or selection becomes invalid
  useEffect(() => {
    setSelectedGroupDataset("all")
  }, [chartMode, activeGroupId])

  useEffect(() => {
    if (selectedGroupDataset === "all") return
    const parsed = parseInt(selectedGroupDataset, 10)
    if (Number.isNaN(parsed) || !groupDatasets.some(({ index }) => index === parsed)) {
      setSelectedGroupDataset("all")
    }
  }, [selectedGroupDataset, groupDatasets])

  useEffect(() => {
    if (groupDatasets.length === 0) {
      setPerPointGroupDataset("")
      return
    }
    const parsed = parseInt(perPointGroupDataset, 10)
    if (Number.isNaN(parsed) || !groupDatasets.some(({ index }) => index === parsed)) {
      setPerPointGroupDataset(String(groupDatasets[0].index))
    }
  }, [perPointGroupDataset, groupDatasets])

  // Clamp imageSelectedIndex safely against singleDataset.data.length
  const singleDataLength = singleDataset?.data?.length || 0
  const clampedSelectedIndex =
    singleDataLength > 0 ? Math.min(Math.max(0, imageSelectedIndex), singleDataLength - 1) : 0

  useEffect(() => {
    if (singleDataLength === 0 && imageSelectedIndex !== 0) {
      setImageSelectedIndex(0)
    } else if (singleDataLength > 0 && (imageSelectedIndex < 0 || imageSelectedIndex >= singleDataLength)) {
      setImageSelectedIndex(Math.min(Math.max(0, imageSelectedIndex), singleDataLength - 1))
    }
  }, [singleDataLength, imageSelectedIndex])

  // Resolve target indices & image summary before conditional returns (Rules of Hooks)
  const allPointsTargetIndices: number[] = useMemo(
    () =>
      chartMode === "single"
        ? [safeActiveIndex]
        : selectedGroupDataset !== "all"
        ? [parseInt(selectedGroupDataset, 10)]
        : groupDatasets.map(({ index }) => index),
    [chartMode, safeActiveIndex, selectedGroupDataset, groupDatasets]
  )

  const allPointsTargetDatasets = useMemo(
    () => allPointsTargetIndices.map((idx) => datasets[idx]).filter(Boolean),
    [allPointsTargetIndices, datasets]
  )

  const allPointsImageSummary = useMemo(
    () => summarizeAllPointsImages(allPointsTargetDatasets),
    [allPointsTargetDatasets]
  )

  // Guard: Timeline Series does not support point images
  if (chartType === "timeline") {
    return (
      <div className="flex flex-col items-center justify-center p-6 text-center rounded-xl border border-dashed border-slate-200 bg-slate-50/60">
        <ImageIcon className="w-6 h-6 text-slate-300 mb-2" />
        <p className="text-xs font-semibold text-slate-700">Not Available for Timeline Series</p>
        <p className="text-[11px] text-slate-500 mt-1 max-w-[230px]">
          Point images are not supported on continuous Timeline Series charts.
        </p>
      </div>
    )
  }

  const isNoDataset =
    !datasets.length ||
    (chartMode === "single" && !singleDataset) ||
    (chartMode === "grouped" && groupDatasets.length === 0)

  const effectiveScope: "all" | "per-point" = isNoDataset ? "all" : scope
  const primaryAllDataset = allPointsTargetDatasets[0] || null
  const primaryAllConfig = normalizeImageConfig(primaryAllDataset?.pointImageConfig?.[0], chartType)

  // ──────────────────── Handlers ────────────────────

  const handleGlobalImageSelect = async (result: AddImageResult) => {
    const resolvedUrl = await resolveAddImageResult(result)
    if (!resolvedUrl) return

    allPointsTargetIndices.forEach((dsIdx) => {
      const ds = datasets[dsIdx]
      if (!ds || !ds.data) return
      const len = ds.data.length
      const { configs } = ensurePointImageArrays(ds, chartType)
      updateDataset(dsIdx, {
        pointImages: Array(len).fill(resolvedUrl),
        pointImageConfig: configs,
      })
    })
  }

  const handleGlobalConfigChange = (updates: Partial<PointImageConfig>) => {
    allPointsTargetIndices.forEach((dsIdx) => {
      const ds = datasets[dsIdx]
      if (!ds || !ds.data) return
      const { configs } = ensurePointImageArrays(ds, chartType)
      const nextConfigs = configs.map((cfg) => ({ ...cfg, ...updates }))
      updateDataset(dsIdx, { pointImageConfig: nextConfigs })
    })
  }

  const handleClearDatasets = (targetIndices: number[]) => {
    targetIndices.forEach((dsIdx) => {
      const ds = datasets[dsIdx]
      if (!ds || !ds.data) return
      const len = ds.data.length
      updateDataset(dsIdx, {
        pointImages: Array(len).fill(null),
        pointImageConfig: Array.from({ length: len }, () => ({ ...defaultCfg })),
      })
    })
  }

  const handlePerPointImageSelect = async (
    dsIdx: number,
    pointIndex: number,
    result: AddImageResult
  ) => {
    const resolvedUrl = await resolveAddImageResult(result)
    if (!resolvedUrl) return
    const ds = datasets[dsIdx]
    if (!ds || !ds.data) return

    const { images, configs } = ensurePointImageArrays(ds, chartType)
    images[pointIndex] = resolvedUrl
    updateDataset(dsIdx, { pointImages: images, pointImageConfig: configs })
  }

  const handlePerPointClear = (dsIdx: number, pointIndex: number) => {
    const ds = datasets[dsIdx]
    if (!ds || !ds.data) return
    const { images, configs } = ensurePointImageArrays(ds, chartType)
    images[pointIndex] = null
    configs[pointIndex] = { ...defaultCfg }
    updateDataset(dsIdx, { pointImages: images, pointImageConfig: configs })
  }

  const handlePerPointConfigChange = (
    dsIdx: number,
    pointIndex: number,
    updates: Partial<PointImageConfig>
  ) => {
    const ds = datasets[dsIdx]
    if (!ds || !ds.data) return
    const { configs } = ensurePointImageArrays(ds, chartType)
    configs[pointIndex] = { ...configs[pointIndex], ...updates }
    updateDataset(dsIdx, { pointImageConfig: configs })
  }

  // ──────────────────── Render ────────────────────

  const accentDotClass = isModern ? "bg-indigo-600" : "bg-blue-600"
  const cardClass = isModern
    ? MODERN_PANEL_UI.card
    : "rounded-xl border border-slate-200/80 bg-white shadow-2xs overflow-hidden"
  const cardBodyMutedClass = isModern
    ? MODERN_PANEL_UI.cardBodyMuted
    : "bg-slate-50/40 p-3 space-y-3"

  // Resolved Per-Point dataset for grouped mode
  const groupedPerPointTargetIdx = (() => {
    if (groupDatasets.length === 0) return -1
    const parsedExplicit = parseInt(perPointGroupDataset, 10)
    if (!Number.isNaN(parsedExplicit) && groupDatasets.some(({ index }) => index === parsedExplicit)) {
      return parsedExplicit
    }
    if (selectedGroupDataset !== "all") {
      const parsedSel = parseInt(selectedGroupDataset, 10)
      if (!Number.isNaN(parsedSel) && groupDatasets.some(({ index }) => index === parsedSel)) {
        return parsedSel
      }
    }
    return groupDatasets[0]?.index ?? -1
  })()

  const groupedPerPointDataset =
    groupedPerPointTargetIdx >= 0 ? (datasets[groupedPerPointTargetIdx] || groupDatasets[0]?.ds || null) : null
  const groupedPerPointLabels: string[] =
    (groupedPerPointDataset?.sliceLabels && groupedPerPointDataset.sliceLabels.length > 0
      ? groupedPerPointDataset.sliceLabels
      : chartData.labels?.map(String)) || []

  const singleSliceLabels: string[] =
    (singleDataset?.sliceLabels && singleDataset.sliceLabels.length > 0
      ? singleDataset.sliceLabels
      : chartData.labels?.map(String)) || []

  return (
    <div
      className={cn("space-y-3.5", isNoDataset && "opacity-50 pointer-events-none select-none")}
      aria-disabled={isNoDataset || undefined}
      inert={isNoDataset || undefined}
    >
        {/* Scope Switch: All Points vs Per Point */}
        <div
          className={
            isModern
              ? cn("grid grid-cols-2 gap-1", MODERN_PANEL_UI.subSegTrack)
              : "grid grid-cols-2 gap-1 p-1 bg-slate-100/90 border border-slate-200/70 rounded-xl"
          }
        >
          <button
            type="button"
            disabled={isNoDataset}
            onClick={() => setScope("all")}
            className={
              isModern
                ? cn(
                    MODERN_PANEL_UI.subSegItemBase,
                    effectiveScope === "all" && MODERN_PANEL_UI.subSegItemActive
                  )
                : cn(
                    "h-7 text-xs rounded-lg transition-colors cursor-pointer",
                    effectiveScope === "all"
                      ? "bg-white text-blue-600 font-semibold shadow-xs ring-1 ring-slate-200/70"
                      : "text-slate-500 hover:text-slate-800 font-medium"
                  )
            }
          >
            All Points
          </button>
          <button
            type="button"
            disabled={isNoDataset}
            onClick={() => setScope("per-point")}
            className={
              isModern
                ? cn(
                    MODERN_PANEL_UI.subSegItemBase,
                    effectiveScope === "per-point" && MODERN_PANEL_UI.subSegItemActive
                  )
                : cn(
                    "h-7 text-xs rounded-lg transition-colors cursor-pointer",
                    effectiveScope === "per-point"
                      ? "bg-white text-blue-600 font-semibold shadow-xs ring-1 ring-slate-200/70"
                      : "text-slate-500 hover:text-slate-800 font-medium"
                  )
            }
          >
            Per Point
          </button>
        </div>

        {/* ──────────────────── ALL POINTS SCOPE ──────────────────── */}
        {effectiveScope === "all" && (
          <div className={cardClass}>
            <div className="flex items-center gap-2 px-3 py-2.5 bg-slate-50/80 border-b border-slate-200/70">
              <span className={cn("w-2 h-2 rounded-full shrink-0", accentDotClass)} />
              <ImageIcon className="h-3.5 w-3.5 text-slate-600 shrink-0" />
              <h3 className="text-xs font-semibold text-slate-800 tracking-tight">
                Global Image Settings
              </h3>
            </div>

            <div className={cardBodyMutedClass}>
              {chartMode === "grouped" && (
                <div className="space-y-1.5 pb-2.5 border-b border-slate-200/70">
                  <Label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Apply Images To
                  </Label>
                  <Select
                    value={selectedGroupDataset}
                    onValueChange={setSelectedGroupDataset}
                    disabled={isNoDataset}
                  >
                    <SelectTrigger className="h-8 text-xs border-slate-200 bg-white rounded-lg">
                      <SelectValue placeholder="Select target" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Datasets in Group</SelectItem>
                      {groupDatasets.map(({ ds, index }) => (
                        <SelectItem key={index} value={String(index)}>
                          {ds.label || ds.sourceTitle || `Dataset ${index + 1}`}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              {allPointsImageSummary.uniformUrl ? (
                <div className="bg-white rounded-xl p-2.5 border border-slate-200/80 shadow-2xs">
                  <Label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2 block">
                    Preview
                  </Label>
                  <ImagePreviewBox url={allPointsImageSummary.uniformUrl} sizeClass="max-w-[112px]" />
                </div>
              ) : allPointsImageSummary.isMixedOrPartial ? (
                <div className="bg-white rounded-xl px-2.5 py-2 border border-slate-200/80 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-600">
                    <span className="font-semibold text-slate-800">
                      {allPointsImageSummary.pointsWithImage}
                    </span>{" "}
                    of {allPointsImageSummary.totalPoints} points have custom images
                  </span>
                  <button
                    type="button"
                    disabled={isNoDataset}
                    onClick={() => setScope("per-point")}
                    className={cn(
                      "text-[11px] font-semibold shrink-0 cursor-pointer hover:underline",
                      isModern ? "text-indigo-600" : "text-blue-600"
                    )}
                  >
                    Edit Per Point
                  </button>
                </div>
              ) : null}

              <div className="flex gap-1.5">
                <AddImageButton
                  onSelectImage={handleGlobalImageSelect}
                  className="flex-1 h-8 text-xs border-slate-200 bg-white hover:bg-slate-50 text-slate-700 rounded-lg"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 px-2.5 text-xs border-slate-200 bg-white hover:bg-red-50 hover:text-red-600 hover:border-red-200 rounded-lg cursor-pointer shrink-0"
                  onClick={() => handleClearDatasets(allPointsTargetIndices)}
                  disabled={isNoDataset || !allPointsImageSummary.hasAnyImage}
                  title="Clear All Images"
                >
                  <Trash2 className="h-3 w-3" />
                </Button>
              </div>

              <PointImageConfigEditor
                chartType={chartType}
                config={primaryAllConfig}
                imageOptions={imageOptions}
                onChange={handleGlobalConfigChange}
                isModern={isModern}
                disabled={isNoDataset}
              />

              <div className="pt-2.5 border-t border-slate-200/80">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="w-full h-8 text-xs border-slate-200 bg-white hover:bg-slate-50 text-slate-600 hover:text-slate-900 rounded-lg cursor-pointer"
                  onClick={() => handleClearDatasets(allPointsTargetIndices)}
                  disabled={isNoDataset || !allPointsImageSummary.hasAnyImage}
                >
                  <X className="h-3 w-3 mr-1.5" />
                  Clear All Images
                </Button>
              </div>
            </div>
          </div>
        )}

      {/* ──────────────────── PER POINT SCOPE (SINGLE MODE) ──────────────────── */}
      {scope === "per-point" && chartMode === "single" && singleDataset && (
        <div className={cardClass}>
          <div className={cardBodyMutedClass}>
            {/* < prev / select / next > slice selector */}
            <div className="flex items-center gap-1.5 w-full">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={singleDataLength <= 1}
                className="h-7 w-7 p-0 border-slate-200 bg-white hover:bg-slate-50 text-slate-700 shrink-0 cursor-pointer"
                onClick={() =>
                  setImageSelectedIndex(
                    (clampedSelectedIndex - 1 + singleDataLength) % singleDataLength
                  )
                }
                title="Previous Slice"
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>

              <div className="flex-1 min-w-0">
                <Select
                  value={String(clampedSelectedIndex)}
                  onValueChange={(v) => setImageSelectedIndex(Number(v))}
                >
                  <SelectTrigger className="h-7 text-xs w-full border-slate-200 bg-white">
                    <span className="text-xs truncate">
                      {`#${clampedSelectedIndex + 1} — ${
                        singleSliceLabels[clampedSelectedIndex] ||
                        `Slice ${clampedSelectedIndex + 1}`
                      }`}
                    </span>
                  </SelectTrigger>
                  <SelectContent>
                    {(singleDataset.data || []).map((_: any, i: number) => (
                      <SelectItem key={i} value={String(i)}>
                        <span className="text-xs">
                          #{i + 1} — {String(singleSliceLabels[i] || `Slice ${i + 1}`)}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={singleDataLength <= 1}
                className="h-7 w-7 p-0 border-slate-200 bg-white hover:bg-slate-50 text-slate-700 shrink-0 cursor-pointer"
                onClick={() =>
                  setImageSelectedIndex((clampedSelectedIndex + 1) % singleDataLength)
                }
                title="Next Slice"
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>

            {(() => {
              const rawImg = singleDataset.pointImages?.[clampedSelectedIndex]
              const hasImage = typeof rawImg === "string" && rawImg.trim().length > 0 ? rawImg : null
              const pointCfg = normalizeImageConfig(
                singleDataset.pointImageConfig?.[clampedSelectedIndex],
                chartType
              )

              return (
                <>
                  {hasImage && (
                    <div className="bg-white rounded-xl p-2 border border-slate-200/80 shadow-2xs">
                      <Label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5 block">
                        Preview
                      </Label>
                      <ImagePreviewBox url={hasImage} sizeClass="max-w-[100px]" />
                    </div>
                  )}

                  <div className="flex items-center gap-1.5">
                    <AddImageButton
                      onSelectImage={(res) =>
                        handlePerPointImageSelect(safeActiveIndex, clampedSelectedIndex, res)
                      }
                      className="flex-1 h-7 text-xs border-slate-200 bg-white hover:bg-slate-50"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 w-7 p-0 border-slate-200 bg-white hover:bg-red-50 hover:text-red-600 hover:border-red-200 shrink-0 cursor-pointer"
                      onClick={() => handlePerPointClear(safeActiveIndex, clampedSelectedIndex)}
                      disabled={!hasImage}
                      title="Clear Image"
                    >
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  </div>

                  <PointImageConfigEditor
                    chartType={chartType}
                    config={pointCfg}
                    imageOptions={imageOptions}
                    onChange={(updates) =>
                      handlePerPointConfigChange(safeActiveIndex, clampedSelectedIndex, updates)
                    }
                    isModern={isModern}
                  />
                </>
              )
            })()}
          </div>
        </div>
      )}

      {/* ──────────────────── PER POINT SCOPE (GROUPED MODE) ──────────────────── */}
      {scope === "per-point" && chartMode === "grouped" && groupedPerPointDataset && (
        <div className={cardClass}>
          <div className="flex items-center justify-between gap-2 px-3 py-2.5 bg-slate-50/80 border-b border-slate-200/70">
            <div className="flex items-center gap-2 min-w-0">
              <span className={cn("w-2 h-2 rounded-full shrink-0", accentDotClass)} />
              <ImageIcon className="h-3.5 w-3.5 text-slate-600 shrink-0" />
              <h3 className="text-xs font-semibold text-slate-800 truncate">Point Images</h3>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 px-2 text-xs border-slate-200 bg-white hover:bg-red-50 hover:text-red-600 hover:border-red-200 cursor-pointer shrink-0"
              disabled={!hasDatasetAnyImage(groupedPerPointDataset)}
              onClick={() => handleClearDatasets([groupedPerPointTargetIdx])}
            >
              <Trash2 className="h-3 w-3 mr-1" />
              Clear All
            </Button>
          </div>

          <div className={cardBodyMutedClass}>
            {groupDatasets.length > 1 && (
              <div className="space-y-1">
                <Label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Dataset
                </Label>
                <Select
                  value={String(groupedPerPointTargetIdx)}
                  onValueChange={setPerPointGroupDataset}
                >
                  <SelectTrigger className="h-8 text-xs border-slate-200 bg-white rounded-lg">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {groupDatasets.map(({ ds, index }) => (
                      <SelectItem key={index} value={String(index)}>
                        {ds.label || ds.sourceTitle || `Dataset ${index + 1}`}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="space-y-2.5 max-h-96 overflow-y-auto pr-0.5">
              {(groupedPerPointDataset.data || [])
                .slice(0, showAllGroupedPoints ? undefined : INITIAL_GROUPED_POINTS_LIMIT)
                .map((_: any, pointIndex: number) => {
                const rawImg = groupedPerPointDataset.pointImages?.[pointIndex]
                const hasImage =
                  typeof rawImg === "string" && rawImg.trim().length > 0 ? rawImg : null
                const pointCfg = normalizeImageConfig(
                  groupedPerPointDataset.pointImageConfig?.[pointIndex],
                  chartType
                )
                const labelText = String(
                  groupedPerPointLabels[pointIndex] || `Point ${pointIndex + 1}`
                )

                return (
                  <div
                    key={pointIndex}
                    className="p-2.5 bg-white rounded-xl border border-slate-200/80 shadow-2xs space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-[10px] font-semibold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded shrink-0">
                          #{pointIndex + 1}
                        </span>
                        <span className="text-xs font-medium text-slate-700 truncate">
                          {labelText}
                        </span>
                      </div>
                      {hasImage && (
                        <span
                          className={cn(
                            "text-[10px] font-medium px-2 py-0.5 rounded-full border shrink-0",
                            isModern
                              ? "text-indigo-700 bg-indigo-50 border-indigo-200"
                              : "text-blue-700 bg-blue-50 border-blue-200"
                          )}
                        >
                          Active
                        </span>
                      )}
                    </div>

                    {hasImage && (
                      <div className="bg-slate-50 rounded-lg p-1.5 border border-slate-200/80">
                        <ImagePreviewBox url={hasImage} sizeClass="max-w-[80px]" />
                      </div>
                    )}

                    <div className="flex items-center gap-1.5">
                      <AddImageButton
                        onSelectImage={(res) =>
                          handlePerPointImageSelect(groupedPerPointTargetIdx, pointIndex, res)
                        }
                        className="flex-1 h-7 text-xs border-slate-200 bg-white hover:bg-slate-50"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 w-7 p-0 border-slate-200 bg-white hover:bg-red-50 hover:text-red-600 hover:border-red-200 shrink-0 cursor-pointer"
                        onClick={() => handlePerPointClear(groupedPerPointTargetIdx, pointIndex)}
                        disabled={!hasImage}
                        title="Clear Image"
                      >
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    </div>

                    <PointImageConfigEditor
                      chartType={chartType}
                      config={pointCfg}
                      imageOptions={imageOptions}
                      onChange={(updates) =>
                        handlePerPointConfigChange(groupedPerPointTargetIdx, pointIndex, updates)
                      }
                      isModern={isModern}
                    />
                  </div>
                )
              })}
              {(groupedPerPointDataset.data?.length || 0) > INITIAL_GROUPED_POINTS_LIMIT && (
                <button
                  type="button"
                  onClick={() => setShowAllGroupedPoints((prev) => !prev)}
                  className={cn(
                    "w-full py-1.5 text-[11px] font-medium rounded-lg border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer",
                    isModern ? "text-indigo-600" : "text-blue-600"
                  )}
                >
                  {showAllGroupedPoints
                    ? `Show first ${INITIAL_GROUPED_POINTS_LIMIT} points`
                    : `Show all ${groupedPerPointDataset.data.length} points`}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
