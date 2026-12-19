"use client"

import React, { useState, useEffect, useMemo } from "react"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useChartStore, getDefaultConfigForType } from "@/lib/chart-store"
import type { SupportedChartType, ExtendedChartDataset } from "@/lib/chart-defaults"
import { useChartActions } from "@/lib/hooks/use-chart-actions"
import { useTemplateStore } from "@/lib/template-store"
import { useFormatGalleryStore } from "@/lib/stores/format-gallery-store"
import { useTemplateWorkspaceStore } from "@/lib/stores/template-workspace-store"
import { buildTemplateChartFromModel } from "@/lib/utils/template-chart-builder"
import { extractContentFromChartData } from "@/lib/variant-engine"
import { defaultFormats } from "@/lib/format-defaults"
import {
  getChartLabel,
  isCoordinateChart,
} from "@/lib/chart-types"
import { parseGridToModel } from "@/lib/utils/spreadsheet-parser"
import {
  summarizeImportedTable,
  getImportAdaptationHint,
  supportsGroupedSeries,
} from "@/lib/utils/chart-suggestion"
import {
  convertFromPixels,
  convertToPixels,
  DEFAULT_CHART_HEIGHT,
  DEFAULT_CHART_WIDTH,
  type DimensionUnit,
} from "@/lib/utils/dimension-utils"
import { generateColorPalette, darkenColor, applyOpacityToColor } from "@/lib/utils/color-utils"
import { getDefaultImageConfig } from "@/lib/plugins/universal-image-plugin"
import { ensurePointIds } from "@/lib/data-binding/data-normalizer"
import {
  useSpreadsheetGrid,
  SpreadsheetHeaderActions,
  SpreadsheetGridEditor,
  SpreadsheetInfoPopover,
} from "@/components/dialogs/spreadsheet-grid-editor"
import {
  CanvasDimensionsPicker,
  ChartTypeIcon,
  ChartTypeSelectorCard,
  getCategoryIdForChartType,
  type QuickDimensionOption,
} from "@/components/dialogs/chart-setup-shared"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Check,
  FileSpreadsheet,
  Layers,
  LayoutTemplate,
  Pencil,
  X,
} from "lucide-react"

interface DataImportModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  defaultChartType?: "timeline" | "line" | "area"
  insertMode?: "add" | "replace"
  hideDimensions?: boolean
  targetWorkspace?: "chart" | "template"
}

export function DataImportModal({
  open,
  onOpenChange,
  defaultChartType,
  hideDimensions = false,
  targetWorkspace,
}: DataImportModalProps) {
  const { addDataset, addGroup, updateChartConfig } = useChartActions()
  const editorMode = useTemplateStore((s) => s.editorMode)
  const isTemplateImport =
    targetWorkspace === "template" || (!targetWorkspace && editorMode === "template")
  const shouldHideDimensions = Boolean(hideDimensions || isTemplateImport)

  const [step, setStep] = useState<1 | 2>(1)

  // Step 1: Reusable Paste / CSV / Excel Grid controller
  const controller = useSpreadsheetGrid({
    open,
    mode: "import",
    isCoordinate: false,
    datasetType: "single",
    chartType: defaultChartType,
    enableGlobalPaste: open && step === 1,
  })

  // Step 2: Chart selection + Dimensions state
  const [selectedChartType, setSelectedChartType] = useState<SupportedChartType>("bar")
  const [activeCategoryId, setActiveCategoryId] = useState<string>("categorical")
  const [selectedSeriesIndex, setSelectedSeriesIndex] = useState<number>(0)
  const [chartTitle, setChartTitle] = useState<string>("")
  const [hasEditedTitle, setHasEditedTitle] = useState<boolean>(false)

  // Modern Dimension state
  const [widthPx, setWidthPx] = useState<number>(DEFAULT_CHART_WIDTH)
  const [heightPx, setHeightPx] = useState<number>(DEFAULT_CHART_HEIGHT)
  const [unit, setUnit] = useState<DimensionUnit>("px")
  const [widthInput, setWidthInput] = useState<string>(String(DEFAULT_CHART_WIDTH))
  const [heightInput, setHeightInput] = useState<string>(String(DEFAULT_CHART_HEIGHT))
  const [isResponsive, setIsResponsive] = useState<boolean>(false)

  // Reset wizard cleanly when dialog opens
  useEffect(() => {
    if (open) {
      setStep(1)
      setSelectedSeriesIndex(0)
      setHasEditedTitle(false)
      setChartTitle("")
      setWidthPx(DEFAULT_CHART_WIDTH)
      setHeightPx(DEFAULT_CHART_HEIGHT)
      setUnit("px")
      setWidthInput(String(DEFAULT_CHART_WIDTH))
      setHeightInput(String(DEFAULT_CHART_HEIGHT))
      setIsResponsive(false)
    }
  }, [open])

  // Table summary derived from Step 1 model
  const tableSummary = useMemo(() => {
    return summarizeImportedTable(controller.model, {
      fileTitle: controller.fileTitle || undefined,
    })
  }, [controller.model, controller.fileTitle])

  const adaptationHint = useMemo(
    () =>
      getImportAdaptationHint(
        selectedChartType,
        controller.model.datasetNames.length,
        controller.model.datasetNames
      ),
    [selectedChartType, controller.model.datasetNames]
  )

  const handleGoToStep2 = () => {
    if (!controller.canApply) return
    const nextDefault = (defaultChartType || "bar") as SupportedChartType
    setSelectedChartType(nextDefault)
    setActiveCategoryId(getCategoryIdForChartType(nextDefault))
    setSelectedSeriesIndex(0)
    if (!hasEditedTitle || !chartTitle.trim()) {
      setChartTitle(tableSummary.suggestedTitle)
    }
    setStep(2)
  }

  const handleSelectChartType = (nextType: SupportedChartType) => {
    setSelectedChartType(nextType)
    setActiveCategoryId(getCategoryIdForChartType(nextType))
  }

  // ── Modern Dimension Handlers ──
  const handleSelectPreset = (preset: QuickDimensionOption) => {
    setIsResponsive(false)
    setWidthPx(preset.width)
    setHeightPx(preset.height)
    setWidthInput(String(convertFromPixels(preset.width, unit)))
    setHeightInput(String(convertFromPixels(preset.height, unit)))
  }

  const handleUnitChange = (nextUnit: DimensionUnit) => {
    setUnit(nextUnit)
    setWidthInput(String(convertFromPixels(widthPx, nextUnit)))
    setHeightInput(String(convertFromPixels(heightPx, nextUnit)))
  }

  const handleWidthChange = (raw: string) => {
    setIsResponsive(false)
    setWidthInput(raw)
    const n = parseFloat(raw)
    if (!Number.isNaN(n) && n > 0) {
      setWidthPx(convertToPixels(n, unit))
    }
  }

  const handleHeightChange = (raw: string) => {
    setIsResponsive(false)
    setHeightInput(raw)
    const n = parseFloat(raw)
    if (!Number.isNaN(n) && n > 0) {
      setHeightPx(convertToPixels(n, unit))
    }
  }

  const handleWidthBlur = () => {
    const n = parseFloat(widthInput)
    if (Number.isNaN(n) || n <= 0) {
      setWidthInput(String(convertFromPixels(widthPx, unit)))
    }
  }

  const handleHeightBlur = () => {
    const n = parseFloat(heightInput)
    if (Number.isNaN(n) || n <= 0) {
      setHeightInput(String(convertFromPixels(heightPx, unit)))
    }
  }

  const handleSwapDimensions = () => {
    setIsResponsive(false)
    const nextW = heightPx
    const nextH = widthPx
    setWidthPx(nextW)
    setHeightPx(nextH)
    setWidthInput(String(convertFromPixels(nextW, unit)))
    setHeightInput(String(convertFromPixels(nextH, unit)))
  }

  const buildIsolatedChartConfig = (targetType: SupportedChartType, title: string) => {
    const cfg = JSON.parse(JSON.stringify(getDefaultConfigForType(targetType as any)))
    cfg.templateDimensions = false
    cfg.originalDimensions = false
    cfg.decorationShapes = []
    if (isResponsive) {
      cfg.responsive = true
      cfg.manualDimensions = false
      cfg.dynamicDimension = false
      cfg.width = `${widthPx}px`
      cfg.height = `${heightPx}px`
    } else {
      cfg.responsive = false
      cfg.manualDimensions = true
      cfg.dynamicDimension = false
      cfg.width = `${widthPx}px`
      cfg.height = `${heightPx}px`
    }
    if (title.trim()) {
      cfg.plugins = cfg.plugins || {}
      cfg.plugins.title = {
        ...cfg.plugins.title,
        display: true,
        text: title.trim(),
      }
    }
    if (targetType === "timeline") {
      cfg.plugins = cfg.plugins || {}
      cfg.plugins.timelineCrosshair = {
        enabled: true,
        color: "#64748b",
        dash: [3, 3],
        showPulsePoint: true,
      }
    }
    return cfg
  }

  const handleSubmit = () => {
    const isCoord = isCoordinateChart(selectedChartType)
    const finalModel = parseGridToModel(controller.effectiveGrid, {
      hasHeaderRow: controller.hasHeaderRow,
      hasHeaderCol: controller.hasHeaderCol,
      labelColIndex: controller.hasHeaderCol ? controller.labelColIndex : -1,
      includedColIndices: controller.includedColIndices,
      isCoordinate: isCoord,
    })

    const finalTitle = chartTitle.trim() || tableSummary.suggestedTitle || "Imported Chart"
    const store = useChartStore.getState()

    if (isTemplateImport) {
      const wantGrouped =
        !isCoord && finalModel.datasetNames.length > 1 && supportsGroupedSeries(selectedChartType)
      const built = buildTemplateChartFromModel({
        model: finalModel,
        chartType: selectedChartType,
        kind: wantGrouped ? "grouped" : "single",
        uniformityMode: "uniform",
        title: finalTitle,
        selectedSeriesIndex,
      })

      const ws = useTemplateWorkspaceStore.getState()
      if (ws.activeDraftId) {
        useChartStore.setState({
          chartType: selectedChartType,
          chartMode: built.kind,
          uniformityMode: "uniform",
          chartData: built.chartData,
          singleModeData: built.kind === "single" ? built.chartData : store.singleModeData,
          groupedModeData: built.kind === "grouped" ? built.chartData : store.groupedModeData,
          chartConfig: {
            ...store.chartConfig,
            ...built.chartConfig,
            background: { type: "transparent", color: "transparent", opacity: 100 },
          } as any,
          activeDatasetIndex: 0,
          activeGroupId: built.kind === "grouped" ? "default" : store.activeGroupId,
          chartTitle: finalTitle,
          hasJSON: true,
        })
        ws.updateActiveDraftTitle(finalTitle)
        ws.flushLiveCanvasToActiveDraft()

        // Refresh unedited Content Bank fields
        try {
          const fmtStore = useFormatGalleryStore.getState()
          const currentPkg = fmtStore.contentPackage
          const refreshed = extractContentFromChartData(
            selectedChartType,
            built.chartData as any,
            built.chartConfig as any
          )
          if (refreshed) {
            const editedRoles = currentPkg?.editedRoles || {}
            fmtStore.setContentPackage({
              ...refreshed,
              title: editedRoles.title && currentPkg?.title ? currentPkg.title : refreshed.title,
              titles: editedRoles.title && currentPkg?.titles ? currentPkg.titles : refreshed.titles,
              subtitle: editedRoles.subtitle && currentPkg?.subtitle ? currentPkg.subtitle : refreshed.subtitle,
              subtitles: editedRoles.subtitle && currentPkg?.subtitles ? currentPkg.subtitles : refreshed.subtitles,
              body: editedRoles.body && currentPkg?.body ? currentPkg.body : refreshed.body,
              narratives: editedRoles.body && currentPkg?.narratives ? currentPkg.narratives : refreshed.narratives,
              source: editedRoles.source && currentPkg?.source ? currentPkg.source : refreshed.source,
              callout: editedRoles.callout && currentPkg?.callout ? currentPkg.callout : refreshed.callout,
              editedRoles,
              zoneOverrides: currentPkg?.zoneOverrides || {},
            })
          }
        } catch {}
      } else {
        const fmtStore = useFormatGalleryStore.getState()
        const fallbackId =
          fmtStore.selectedFormatId ||
          fmtStore.userFormats[0]?.id ||
          fmtStore.formats[0]?.id ||
          defaultFormats[0].id
        ws.createDraft({
          title: finalTitle,
          kind: built.kind,
          chartType: selectedChartType,
          chartData: built.chartData,
          chartConfig: built.chartConfig,
          formatId: fallbackId,
        })
      }

      toast.success(`Imported data into Template Draft "${finalTitle}"`)
      onOpenChange(false)
      return
    }

    if (isCoord) {
      const hasMultiNumericCols = finalModel.datasetValues.length >= 2
      const rawPoints =
        finalModel.coordinatePoints && finalModel.coordinatePoints.length > 0
          ? finalModel.coordinatePoints.map((pt, idx) =>
              hasMultiNumericCols
                ? pt
                : {
                    name: pt.name,
                    x: (idx + 1) * 10,
                    y: finalModel.datasetValues[0]?.[idx] ?? pt.y,
                    r: pt.r ?? 10,
                  }
            )
          : finalModel.sliceLabels.map((name, idx) => ({
              name,
              x: (idx + 1) * 10,
              y: finalModel.datasetValues[0]?.[idx] ?? 0,
              r: 10,
            }))

      const data =
        selectedChartType === "bubble"
          ? rawPoints.map((p) => ({ x: p.x, y: p.y, r: p.r ?? 10 }))
          : rawPoints.map((p) => ({ x: p.x, y: p.y }))

      const colors = generateColorPalette(data.length)
      const borderColors = colors.map((c) => darkenColor(c, 20))
      const freshConfig = buildIsolatedChartConfig(selectedChartType, finalTitle)

      if (store.chartMode !== "single") {
        store.setChartMode("single")
      }

      addDataset({
        label: finalTitle,
        sourceTitle: finalTitle,
        data,
        backgroundColor: colors,
        borderColor: borderColors,
        borderWidth: 2,
        pointRadius: 6,
        pointImages: Array(data.length).fill(null),
        pointImageConfig: data.map(() => getDefaultImageConfig(selectedChartType)),
        sliceLabels: rawPoints.map((p) => p.name),
        chartType: selectedChartType,
        mode: "single",
        chartConfig: freshConfig,
      } as ExtendedChartDataset)

      useChartStore.getState().setHasJSON(true)
      toast.success(
        `Imported ${data.length} coordinate points as ${getChartLabel(selectedChartType)} chart`
      )
      onOpenChange(false)
      return
    }

    const isMultiGrouped =
      finalModel.datasetNames.length > 1 && supportsGroupedSeries(selectedChartType)

    if (isMultiGrouped) {
      const freshGroupConfig = buildIsolatedChartConfig(selectedChartType, finalTitle)
      freshGroupConfig.visualSettings = {
        ...freshGroupConfig.visualSettings,
        uniformityMode: "uniform",
      }

      const newGroupId = addGroup({
        name: finalTitle,
        category: "categorical",
        uniformityMode: "uniform",
        baseChartType: selectedChartType,
        chartConfig: freshGroupConfig,
      })

      const beforeModeSwitch = useChartStore.getState()
      if (beforeModeSwitch.chartMode !== "grouped") {
        beforeModeSwitch.setChartMode("grouped")
      }

      const latestStore = useChartStore.getState()
      const currentGroupedData = latestStore.groupedModeData || { labels: [], datasets: [] }
      const existingDatasets = currentGroupedData.datasets || []
      const seriesColors = generateColorPalette(finalModel.datasetNames.length)
      const sliceCount = finalModel.sliceLabels.length

      const newDatasets: ExtendedChartDataset[] = finalModel.datasetNames.map((dsName, dsIdx) => {
        const seriesColor = seriesColors[dsIdx % seriesColors.length]
        const values = finalModel.datasetValues[dsIdx] || Array(sliceCount).fill(0)
        const fillColor =
          selectedChartType === "area"
            ? applyOpacityToColor(seriesColor, 50)
            : selectedChartType === "radar"
            ? applyOpacityToColor(seriesColor, 25)
            : seriesColor

        const bgColors = Array(values.length).fill(fillColor)
        const bdColors = Array(values.length).fill(darkenColor(seriesColor, 20))

        return {
          label: dsName,
          data: values,
          backgroundColor:
            selectedChartType === "line" ||
            selectedChartType === "area" ||
            selectedChartType === "radar"
              ? fillColor
              : bgColors,
          borderColor:
            selectedChartType === "line" ||
            selectedChartType === "area" ||
            selectedChartType === "radar"
              ? seriesColor
              : bdColors,
          borderWidth: 2,
          pointRadius: selectedChartType === "line" || selectedChartType === "area" ? 4 : 5,
          fill: selectedChartType === "area" || selectedChartType === "radar",
          sliceLabels: [...finalModel.sliceLabels],
          pointImages: Array(values.length).fill(null),
          pointImageConfig: values.map(() => getDefaultImageConfig(selectedChartType)),
          pointIds: ensurePointIds(undefined, values.length, `${newGroupId}_${dsIdx}`, true),
          chartType: selectedChartType,
          mode: "grouped",
          groupId: newGroupId,
          chartConfig: JSON.parse(JSON.stringify(freshGroupConfig)),
        } as ExtendedChartDataset
      })

      const mergedChartData = {
        ...currentGroupedData,
        labels: [...finalModel.sliceLabels],
        datasets: [...existingDatasets, ...newDatasets],
      }

      useChartStore.setState({
        chartData: mergedChartData,
        groupedModeData: mergedChartData,
        chartType: selectedChartType,
        activeDatasetIndex: existingDatasets.length,
        hasJSON: true,
        chartTitle: finalTitle,
        currentSnapshotId: null,
      })
      useChartStore.getState().setActiveGroupId(newGroupId)
      updateChartConfig(freshGroupConfig)

      toast.success(
        `Imported ${finalModel.datasetNames.length} datasets (${sliceCount} points) as Grouped ${getChartLabel(
          selectedChartType
        )}`
      )
      onOpenChange(false)
      return
    }

    // Single-series chart (or user-selected column when picking a single-only chart on a multi-column table)
    const safeSeriesIdx =
      selectedSeriesIndex >= 0 && selectedSeriesIndex < finalModel.datasetNames.length
        ? selectedSeriesIndex
        : 0
    const rawValues =
      finalModel.datasetValues[safeSeriesIdx] || Array(finalModel.sliceLabels.length).fill(0)
    const seriesLabel = finalModel.datasetNames[safeSeriesIdx] || finalTitle
    const freshConfig = buildIsolatedChartConfig(selectedChartType, finalTitle)

    const isSingleValueGauge = selectedChartType === "gauge" && rawValues.length === 1
    const values = isSingleValueGauge
      ? [Math.abs(rawValues[0]), Math.max(0, 100 - Math.abs(rawValues[0]))]
      : rawValues
    const sliceLabels = isSingleValueGauge
      ? [finalModel.sliceLabels[0] || seriesLabel, "Remaining"]
      : [...finalModel.sliceLabels]

    const isContinuousTrend =
      selectedChartType === "timeline" ||
      selectedChartType === "line" ||
      selectedChartType === "area" ||
      selectedChartType === "radar"

    const baseLineColor = selectedChartType === "timeline" ? "#10b981" : "#2563eb"
    const singleBg = isSingleValueGauge
      ? ["#3b82f6", "#e5e7eb"]
      : isContinuousTrend
      ? applyOpacityToColor(
          baseLineColor,
          selectedChartType === "timeline" ? 12 : selectedChartType === "area" ? 25 : 20
        )
      : generateColorPalette(values.length)
    const singleBorder = isSingleValueGauge
      ? ["transparent", "transparent"]
      : isContinuousTrend
      ? baseLineColor
      : (singleBg as string[]).map((c) => darkenColor(c, 20))

    if (store.chartMode !== "single") {
      store.setChartMode("single")
    }

    addDataset({
      label: seriesLabel,
      sourceTitle: finalTitle,
      data: values,
      backgroundColor: singleBg,
      borderColor: singleBorder,
      borderWidth: selectedChartType === "gauge" ? 0 : 2,
      pointRadius: selectedChartType === "timeline" ? 0 : 4,
      pointHoverRadius: selectedChartType === "timeline" ? 6 : 5,
      tension: selectedChartType === "timeline" ? 0.15 : 0.25,
      fill:
        selectedChartType === "area" ||
        selectedChartType === "timeline" ||
        selectedChartType === "radar",
      sliceLabels,
      pointImages: Array(values.length).fill(null),
      pointImageConfig: values.map(() => getDefaultImageConfig(selectedChartType)),
      chartType: selectedChartType,
      mode: "single",
      chartConfig: freshConfig,
    } as ExtendedChartDataset)

    useChartStore.getState().setHasJSON(true)

    toast.success(
      `Imported ${values.length.toLocaleString()} points as ${getChartLabel(selectedChartType)} chart`
    )
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        disableAnimation={true}
        hideCloseButton={true}
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="w-[96vw] sm:w-full max-w-[880px] max-h-[92dvh] h-[min(740px,92dvh)] flex flex-col overflow-hidden p-0 gap-0 border border-gray-200 shadow-2xl rounded-xl bg-white"
      >
        {step === 1 ? (
          <>
            <DialogHeader className="px-3.5 sm:px-6 pt-3 sm:pt-5 pb-2.5 sm:pb-4 border-b border-gray-100 bg-white flex-shrink-0">
              <div className="flex flex-wrap sm:flex-nowrap items-start sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                  <div className="p-1.5 rounded-lg shadow-sm border bg-emerald-50 text-emerald-600 border-emerald-100/60 shrink-0">
                    <FileSpreadsheet className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <DialogTitle className="text-sm sm:text-base font-bold text-gray-900 tracking-tight truncate">
                      Import Data
                    </DialogTitle>
                    <DialogDescription className="text-[11px] sm:text-xs text-gray-500 mt-0.5 truncate">
                      <span className="hidden sm:inline">
                        Paste cells from Excel, Sheets, or CSV with{" "}
                        <kbd className="px-1.5 py-0.5 bg-gray-100 border border-gray-200 rounded text-[10px] font-mono text-gray-700 font-semibold">
                          Ctrl + V
                        </kbd>
                        .
                      </span>
                      <span className="sm:hidden">Paste, upload CSV, or enter manually.</span>
                    </DialogDescription>
                  </div>
                </div>

                <SpreadsheetHeaderActions
                  controller={controller}
                  excelViewLabel="Add in Excel View"
                  onClose={() => onOpenChange(false)}
                />
              </div>
            </DialogHeader>

            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
              <div className="flex-1 min-h-0 p-2.5 sm:p-4 md:p-5 flex flex-col bg-white overflow-hidden">
                <SpreadsheetGridEditor
                  controller={controller}
                  allowAddColumn={true}
                  resetTooltip="Clear table and start over"
                />
              </div>

              <div className="p-3 sm:p-4 bg-white border-t border-gray-100 flex items-center justify-between gap-2.5 flex-shrink-0">
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => onOpenChange(false)}
                    className="h-9 px-4 text-xs font-semibold text-gray-700 bg-white hover:bg-gray-50 border border-gray-200 rounded-lg shadow-xs transition-all cursor-pointer"
                  >
                    Cancel
                  </Button>
                  <SpreadsheetInfoPopover />
                </div>

                <Button
                  size="sm"
                  onClick={handleGoToStep2}
                  disabled={!controller.canApply}
                  className="h-9 px-5 text-xs font-bold text-white rounded-lg shadow-sm hover:shadow-md transition-all gap-1.5 flex items-center justify-center disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700"
                >
                  Next
                  <ArrowRight className="w-4 h-4" />
                </Button>
              </div>
            </div>
          </>
        ) : (
          <>
            {/* ── Step 2 Compact Header with Inline Title Input ── */}
            <DialogHeader className="px-3.5 sm:px-5 py-2.5 border-b border-gray-100 bg-white flex-shrink-0">
              <div className="flex items-start sm:items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 min-w-0 flex-1">
                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => setStep(1)}
                      className="h-7 w-7 rounded-full text-slate-500 hover:text-slate-900 bg-slate-100/70 hover:bg-slate-200/70 shrink-0 cursor-pointer"
                      title="Back to table"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                    </Button>
                    <div className="p-1 rounded-md bg-blue-50 text-blue-600 border border-blue-100 shrink-0">
                      <LayoutTemplate className="w-4 h-4" />
                    </div>
                    <DialogTitle className="text-sm sm:text-base font-bold text-slate-900 tracking-tight whitespace-nowrap">
                      Choose
                    </DialogTitle>
                  </div>

                  <div className="relative flex-1 min-w-[180px] sm:max-w-[270px]">
                    <Input
                      value={chartTitle}
                      onChange={(e) => {
                        setHasEditedTitle(true)
                        setChartTitle(e.target.value)
                      }}
                      placeholder="Enter chart title..."
                      className="h-8 w-full pl-2.5 pr-7 text-xs font-semibold text-slate-800 bg-slate-50/70 border-slate-200 rounded-lg focus-visible:bg-white focus-visible:ring-2 focus-visible:ring-blue-100 focus-visible:border-blue-400"
                    />
                    <Pencil className="w-3 h-3 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </div>

                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => onOpenChange(false)}
                  className="h-7 w-7 rounded-full text-gray-500 hover:text-gray-900 bg-gray-100/50 hover:bg-gray-100 transition-all cursor-pointer shrink-0"
                  title="Close"
                >
                  <X className="w-3.5 h-3.5" />
                </Button>
              </div>
            </DialogHeader>

            {/* ── Step 2 Body ── */}
            <div className="flex-1 min-h-0 overflow-y-auto px-3.5 sm:px-5 py-3 space-y-2.5 bg-slate-50/40">
              {/* Section 1: Chart Type Selection */}
              <ChartTypeSelectorCard
                selectedChartType={selectedChartType}
                activeCategoryId={activeCategoryId}
                onCategoryChange={setActiveCategoryId}
                onSelectChartType={handleSelectChartType}
                headerLeftExtra={
                  <>
                    {adaptationHint.kind === "grouped" ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200/80 whitespace-nowrap">
                        <Layers className="w-3 h-3 shrink-0" />
                        Grouped Chart · {controller.model.datasetNames.length} Series
                      </span>
                    ) : adaptationHint.kind === "single-subset" ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-300/80 whitespace-nowrap">
                        <AlertTriangle className="w-3 h-3 text-amber-600 shrink-0" />
                        Single Chart · 1 of {controller.model.datasetNames.length} Columns
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80 whitespace-nowrap">
                        <BarChart3 className="w-3 h-3 shrink-0" />
                        Single Chart
                      </span>
                    )}

                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200/70 whitespace-nowrap">
                      {controller.model.sliceLabels.length}{" "}
                      {controller.model.sliceLabels.length === 1 ? "Point" : "Categories"}
                    </span>
                  </>
                }
                footer={
                  adaptationHint.kind === "single-subset" ? (
                    <div className="px-2.5 py-1.5 rounded-lg border border-amber-300/90 bg-amber-50/80 text-amber-900 text-[11px] flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        <span>
                          <strong>Single Chart:</strong> Uses 1 column only (switch to Bar, Line, or Area for a Grouped chart).
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-[10px] font-semibold text-amber-800 uppercase">Column:</span>
                        <select
                          value={
                            selectedSeriesIndex < controller.model.datasetNames.length
                              ? selectedSeriesIndex
                              : 0
                          }
                          onChange={(e) => setSelectedSeriesIndex(Number(e.target.value))}
                          className="h-6 px-2 text-[11px] font-semibold bg-white border border-amber-300 rounded-md text-amber-950 focus:outline-none cursor-pointer"
                        >
                          {controller.model.datasetNames.map((name, idx) => (
                            <option key={idx} value={idx}>
                              {name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  ) : (
                    <div
                      className={cn(
                        "px-2.5 py-1 rounded-lg border text-[11px] flex items-center gap-2",
                        adaptationHint.kind === "grouped"
                          ? "bg-indigo-50/80 border-indigo-200 text-indigo-900"
                          : "bg-slate-50 border-slate-200/70 text-slate-600"
                      )}
                    >
                      {adaptationHint.kind === "grouped" ? (
                        <Layers className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                      ) : (
                        <ChartTypeIcon type={selectedChartType} className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span>
                        {adaptationHint.kind === "grouped" ? (
                          <>
                            <strong>Grouped Chart:</strong> Creates a grouped chart comparing all{" "}
                            {controller.model.datasetNames.length} columns side-by-side.
                          </>
                        ) : (
                          adaptationHint.message
                        )}
                      </span>
                    </div>
                  )
                }
              />

              {/* Section 2: Modern Chart Dimensions + Manual Controls (omitted in Template Mode) */}
              {!shouldHideDimensions && (
                <CanvasDimensionsPicker
                  widthPx={widthPx}
                  heightPx={heightPx}
                  unit={unit}
                  widthInput={widthInput}
                  heightInput={heightInput}
                  isResponsive={isResponsive}
                  onSelectPreset={handleSelectPreset}
                  onToggleResponsive={() => setIsResponsive((prev) => !prev)}
                  onUnitChange={handleUnitChange}
                  onWidthChange={handleWidthChange}
                  onWidthBlur={handleWidthBlur}
                  onHeightChange={handleHeightChange}
                  onHeightBlur={handleHeightBlur}
                  onSwapDimensions={handleSwapDimensions}
                />
              )}
            </div>

            {/* ── Step 2 Footer ── */}
            <div className="px-4 sm:px-5 py-2.5 bg-white border-t border-gray-100 flex items-center justify-between gap-2 flex-shrink-0">
              <Button
                variant="outline"
                size="sm"
                onClick={() => onOpenChange(false)}
                className="h-8 px-4 text-xs font-semibold text-gray-700 bg-white hover:bg-gray-50 border border-gray-200 rounded-lg shadow-xs transition-all cursor-pointer"
              >
                Cancel
              </Button>

              <Button
                size="sm"
                onClick={handleSubmit}
                className="h-8 px-5 text-xs font-bold text-white rounded-lg shadow-sm hover:shadow-md transition-all gap-1.5 flex items-center justify-center cursor-pointer bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700"
              >
                <Check className="w-3.5 h-3.5" />
                Submit
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
