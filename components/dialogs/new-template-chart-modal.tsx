"use client"

import React, { useEffect, useMemo, useState } from "react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ChartSetupDialog } from "@/components/dialogs/chart-setup-dialog"
import {
  useSpreadsheetGrid,
  SpreadsheetGridEditor,
  SpreadsheetHeaderActions,
} from "@/components/dialogs/spreadsheet-grid-editor"
import {
  ChartModeToggle,
  ChartTypeSelectorCard,
  getCategoryIdForChartType,
} from "@/components/dialogs/chart-setup-shared"
import { TemplatePickerGrid } from "@/components/dialogs/template-picker-grid"
import {
  buildTemplateChartFromModel,
  mergeRefreshedContentPackage,
  sanitizeConfigForTemplateDraft,
  templateChartDataToGrid,
} from "@/lib/utils/template-chart-builder"
import { parseGridToModel } from "@/lib/utils/spreadsheet-parser"
import { isCoordinateChart } from "@/lib/chart-types"
import type { ExtendedChartDataset, SupportedChartType } from "@/lib/chart-defaults"
import { useChartStore } from "@/lib/chart-store"
import { useTemplateStore } from "@/lib/template-store"
import { useFormatGalleryStore } from "@/lib/stores/format-gallery-store"
import {
  MAX_LOCAL_TEMPLATE_DRAFTS,
  useTemplateWorkspaceStore,
} from "@/lib/stores/template-workspace-store"
import { summarizeImportedTable } from "@/lib/utils/chart-suggestion"
import { extractContentFromChartData } from "@/lib/variant-engine"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import {
  ArrowLeft,
  Check,
  LayoutTemplate,
  Pencil,
  Table,
  X,
} from "lucide-react"

export interface NewTemplateChartModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  initialMode?: "create" | "edit"
  editDraftId?: string | null
  defaultTemplateId?: string | null
}

interface PendingClassicDraft {
  title: string
  kind: "single" | "grouped"
  uniformityMode: "uniform" | "mixed"
  chartType: SupportedChartType
  datasets: ExtendedChartDataset[]
}

export function NewTemplateChartModal({
  open,
  onOpenChange,
  initialMode = "create",
  editDraftId = null,
  defaultTemplateId = null,
}: NewTemplateChartModalProps) {
  const isEdit = initialMode === "edit"

  // Create-mode 3-step wizard: Step 1 (Setup) -> Step 2 (Classic Data Editor) -> Step 3 (Choose Template)
  const [createPhase, setCreatePhase] = useState<"classic" | "template">("classic")
  const [classicStartStep, setClassicStartStep] = useState<1 | 2>(1)
  const [pendingClassic, setPendingClassic] = useState<PendingClassicDraft | null>(null)
  const [selectedFormatId, setSelectedFormatId] = useState<string | null>(defaultTemplateId)
  const [replaceDraftId, setReplaceDraftId] = useState<string | null>(null)

  // Edit-mode spreadsheet grid state (for "Edit Data Table" button)
  const [kind, setKind] = useState<"single" | "grouped">("single")
  const [uniformityMode, setUniformityMode] = useState<"uniform" | "mixed">("uniform")
  const [selectedChartType, setSelectedChartType] = useState<SupportedChartType>("bar")
  const [activeCategoryId, setActiveCategoryId] = useState<string>("categorical")
  const [chartTitle, setChartTitle] = useState<string>("")
  const [initialEditGrid, setInitialEditGrid] = useState<string[][] | undefined>(undefined)

  const targetEditDraft = useMemo(() => {
    if (!open || !isEdit) return null
    const ws = useTemplateWorkspaceStore.getState()
    return (editDraftId ? ws.drafts.find((d) => d.id === editDraftId) : ws.getActiveDraft()) || null
  }, [open, isEdit, editDraftId])

  useEffect(() => {
    if (!open) return
    setReplaceDraftId(null)
    setSelectedFormatId(defaultTemplateId)

    if (isEdit && targetEditDraft) {
      const cs = useChartStore.getState()
      const liveIsActive = cs.activeWorkspace === "template" && cs.hasJSON
      const activeKind: "single" | "grouped" = liveIsActive
        ? cs.chartMode === "grouped"
          ? "grouped"
          : "single"
        : targetEditDraft.chart.kind
      const activeType = (liveIsActive ? cs.chartType : targetEditDraft.chart.chartType) || "bar"
      const activeUniformity = liveIsActive
        ? cs.uniformityMode
        : targetEditDraft.chart.uniformityMode
      const activeData = liveIsActive ? cs.chartData : targetEditDraft.chart.chartData
      const activeTitle = liveIsActive
        ? cs.chartTitle || targetEditDraft.title
        : targetEditDraft.title

      setKind(activeKind)
      setUniformityMode(activeUniformity || "uniform")
      setSelectedChartType(activeType)
      setActiveCategoryId(getCategoryIdForChartType(activeType))
      setChartTitle(activeTitle || "")
      setSelectedFormatId(targetEditDraft.template.formatId)
      setInitialEditGrid(templateChartDataToGrid(activeData, activeType, activeKind))
    } else {
      setCreatePhase("classic")
      setClassicStartStep(1)
      setPendingClassic(null)
    }
  }, [open, isEdit, targetEditDraft, defaultTemplateId])

  const isCoord = isCoordinateChart(selectedChartType)

  const controller = useSpreadsheetGrid({
    open: open && isEdit,
    mode: "edit",
    initialGrid: isEdit ? initialEditGrid : undefined,
    isCoordinate: isCoord,
    datasetType: kind,
    chartType: selectedChartType,
    enableGlobalPaste: open && isEdit,
  })

  const tableSummary = useMemo(
    () =>
      summarizeImportedTable(controller.model, {
        fileTitle: controller.fileTitle || undefined,
      }),
    [controller.model, controller.fileTitle]
  )

  const draftsCount = useTemplateWorkspaceStore((s) => s.drafts.length)
  const needsReplaceChoice =
    !isEdit && draftsCount >= MAX_LOCAL_TEMPLATE_DRAFTS && !replaceDraftId

  // ── Create Flow: Classic Step 1 & Step 2 complete -> Step 3 (Choose Template) ──
  const handleClassicConfirmForCreate = (
    _dims: any,
    builtDatasets?: any[],
    resolvedChartType?: SupportedChartType,
    resolvedUniformity?: "uniform" | "mixed",
    resolvedName?: string,
    resolvedKind?: "single" | "grouped"
  ) => {
    if (!builtDatasets || builtDatasets.length === 0) return
    const nextKind: "single" | "grouped" = resolvedKind || "single"
    const nextType = (resolvedChartType || builtDatasets[0]?.chartType || "bar") as SupportedChartType
    const nextUniformity: "uniform" | "mixed" =
      nextKind === "grouped" ? (resolvedUniformity || "uniform") : "uniform"
    const nextTitle = resolvedName?.trim() || "New Template Chart"

    setPendingClassic({
      title: nextTitle,
      kind: nextKind,
      uniformityMode: nextUniformity,
      chartType: nextType,
      datasets: builtDatasets as ExtendedChartDataset[],
    })
    setCreatePhase("template")
  }

  const handleConfirmCreateDraft = () => {
    if (!pendingClassic) return
    if (!selectedFormatId) {
      toast.error("Please select a template layout first")
      return
    }

    const sanitizedConfig = sanitizeConfigForTemplateDraft(undefined, pendingClassic.chartType, {
      title: pendingClassic.title,
      kind: pendingClassic.kind,
      uniformityMode: pendingClassic.uniformityMode,
    })

    const normalizedDatasets = pendingClassic.datasets.map((ds) => ({
      ...ds,
      mode: pendingClassic.kind,
      groupId: pendingClassic.kind === "grouped" ? "default" : undefined,
      chartType:
        pendingClassic.kind === "grouped" && pendingClassic.uniformityMode === "uniform"
          ? pendingClassic.chartType
          : ds.chartType || pendingClassic.chartType,
      chartConfig: JSON.parse(JSON.stringify(sanitizedConfig)),
    }))
    const labels =
      Array.isArray(normalizedDatasets[0]?.sliceLabels) &&
      normalizedDatasets[0].sliceLabels.length > 0
        ? [...normalizedDatasets[0].sliceLabels]
        : (normalizedDatasets[0]?.data || []).map((_: any, i: number) => `Item ${i + 1}`)

    const ws = useTemplateWorkspaceStore.getState()
    const isReplacing = Boolean(ws.drafts.length >= MAX_LOCAL_TEMPLATE_DRAFTS && replaceDraftId)
    const result = ws.createDraft({
      title: pendingClassic.title,
      kind: pendingClassic.kind,
      uniformityMode: pendingClassic.uniformityMode,
      chartType: pendingClassic.chartType,
      chartData: { labels, datasets: normalizedDatasets },
      chartConfig: sanitizedConfig,
      formatId: selectedFormatId,
      replaceDraftId: isReplacing ? replaceDraftId : null,
    })

    if (!result.ok) {
      if (result.reason === "LIMIT_REACHED") {
        toast.error(
          `Maximum of ${MAX_LOCAL_TEMPLATE_DRAFTS} drafts reached. Select a draft to replace.`
        )
      } else {
        toast.error("Selected template layout could not be found")
      }
      return
    }

    const tplStore = useTemplateStore.getState()
    if (tplStore.editorMode !== "template") {
      tplStore.performEditorModeChange("template")
    }

    toast.success(`Created "${result.draft.title}" mapped to ${result.draft.template.baseFormatName}`)
    onOpenChange(false)
  }

  // ── Edit Data Table (Spreadsheet Grid) Confirm ──
  const handleSelectChartType = (nextType: SupportedChartType) => {
    setSelectedChartType(nextType)
    setActiveCategoryId(getCategoryIdForChartType(nextType))
    if (isCoordinateChart(nextType) && kind === "grouped") {
      setKind("single")
    }
  }

  const handleConfirmEdit = () => {
    const finalModel = parseGridToModel(controller.effectiveGrid, {
      hasHeaderRow: controller.hasHeaderRow,
      hasHeaderCol: controller.hasHeaderCol,
      labelColIndex: controller.hasHeaderCol ? controller.labelColIndex : -1,
      includedColIndices: controller.includedColIndices,
      isCoordinate: isCoord,
    })

    const ws = useTemplateWorkspaceStore.getState()
    const cs = useChartStore.getState()
    const activeDraft = targetEditDraft || ws.getActiveDraft()
    const existingDatasets =
      cs.activeWorkspace === "template"
        ? cs.chartData?.datasets || []
        : activeDraft?.chart.chartData.datasets || []
    const nextTitle =
      chartTitle.trim() || tableSummary.suggestedTitle || activeDraft?.title || "Template Chart"

    const built = buildTemplateChartFromModel({
      model: finalModel,
      chartType: selectedChartType,
      kind,
      uniformityMode,
      title: nextTitle,
      existingDatasets,
    })

    if (cs.activeWorkspace === "template") {
      useChartStore.setState({
        chartType: selectedChartType,
        chartMode: built.kind,
        uniformityMode: built.kind === "grouped" ? uniformityMode : "uniform",
        chartData: built.chartData,
        singleModeData: built.kind === "single" ? built.chartData : cs.singleModeData,
        groupedModeData: built.kind === "grouped" ? built.chartData : cs.groupedModeData,
        chartConfig: {
          ...cs.chartConfig,
          ...built.chartConfig,
          background: { type: "transparent", color: "transparent", opacity: 100 },
        } as any,
        activeDatasetIndex: 0,
        activeGroupId: built.kind === "grouped" ? "default" : cs.activeGroupId,
        chartTitle: nextTitle,
        hasJSON: true,
      })
      ws.updateActiveDraftTitle(nextTitle)
      ws.flushLiveCanvasToActiveDraft()
    }

    try {
      const fmtStore = useFormatGalleryStore.getState()
      const refreshed = extractContentFromChartData(
        selectedChartType,
        built.chartData as any,
        built.chartConfig as any
      )
      const merged = mergeRefreshedContentPackage(fmtStore.contentPackage, refreshed)
      if (merged) fmtStore.setContentPackage(merged)
    } catch (e) {
      console.warn("Content Bank refresh skipped:", e)
    }

    toast.success("Template chart data updated")
    onOpenChange(false)
  }

  // ── CREATE MODE: Classic Step 1 -> Step 2 (ChartSetupDialog) -> Step 3 (Choose Template) ──
  if (!isEdit) {
    return (
      <>
        <ChartSetupDialog
          open={open && createPhase === "classic"}
          onClose={() => onOpenChange(false)}
          onConfirm={handleClassicConfirmForCreate}
          title="New Template Chart — Step 1 of 3"
          step2Title="Edit Template Data — Step 2 of 3"
          datasetType={pendingClassic?.kind || "single"}
          isCustom={true}
          hideDimensions={true}
          startAtStep={classicStartStep}
          initialExistingDatasets={pendingClassic?.datasets}
          initialGroupName={pendingClassic?.title}
          initialUniformityMode={pendingClassic?.uniformityMode}
          step1ConfirmText="Next: Edit Data"
          confirmButtonText="Next: Choose Template"
        />

        <Dialog open={open && createPhase === "template"} onOpenChange={onOpenChange}>
          <DialogContent
            disableAnimation={true}
            hideCloseButton={true}
            onOpenAutoFocus={(e) => e.preventDefault()}
            className="w-[96vw] sm:w-full max-w-[920px] max-h-[92dvh] h-[min(760px,92dvh)] flex flex-col overflow-hidden p-0 gap-0 border border-slate-200 shadow-2xl rounded-xl bg-white"
          >
            <DialogHeader className="px-4 sm:px-5 py-3 border-b border-slate-100 bg-white flex-shrink-0">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => {
                      setClassicStartStep(2)
                      setCreatePhase("classic")
                    }}
                    className="h-7 w-7 rounded-full text-slate-600 bg-slate-100 hover:bg-slate-200 shrink-0"
                    title="Back to Edit Data"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                  </Button>
                  <div className="p-1.5 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-200/70 shrink-0">
                    <LayoutTemplate className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <DialogTitle className="text-sm sm:text-base font-bold text-slate-900 truncate">
                      Map Chart to Template — Step 3 of 3
                    </DialogTitle>
                    {pendingClassic && (
                      <DialogDescription className="text-[11px] text-slate-500 truncate">
                        {pendingClassic.title} ·{" "}
                        {pendingClassic.kind === "grouped" ? "Grouped" : "Single"}{" "}
                        {pendingClassic.chartType}
                      </DialogDescription>
                    )}
                  </div>
                </div>

                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => onOpenChange(false)}
                  className="h-7 w-7 rounded-full text-slate-500 hover:text-slate-900 bg-slate-100/70"
                >
                  <X className="w-3.5 h-3.5" />
                </Button>
              </div>
            </DialogHeader>

            <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-5 py-3 bg-slate-50/50">
              <TemplatePickerGrid
                chartType={pendingClassic?.chartType || "bar"}
                selectedFormatId={selectedFormatId}
                onSelectFormat={setSelectedFormatId}
                replaceDraftId={replaceDraftId}
                onSelectReplaceDraft={setReplaceDraftId}
              />
            </div>

            <div className="px-4 sm:px-5 py-3 bg-white border-t border-slate-100 flex items-center justify-between gap-2 flex-shrink-0">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setClassicStartStep(2)
                  setCreatePhase("classic")
                }}
                className="h-8 px-3 text-xs font-semibold gap-1.5"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to Data
              </Button>

              <Button
                size="sm"
                disabled={!selectedFormatId || needsReplaceChoice}
                onClick={handleConfirmCreateDraft}
                className="h-8 px-5 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 gap-1.5 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                Create Template Draft
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </>
    )
  }

  // ── EDIT MODE: Spreadsheet Grid Editor ("Edit Data Table" button) ──
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        disableAnimation={true}
        hideCloseButton={true}
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="w-[96vw] sm:w-full max-w-[920px] max-h-[92dvh] h-[min(760px,92dvh)] flex flex-col overflow-hidden p-0 gap-0 border border-slate-200 shadow-2xl rounded-xl bg-white"
      >
        <DialogHeader className="px-4 sm:px-6 pt-3.5 pb-3 border-b border-slate-100 bg-white flex-shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="p-1.5 rounded-lg bg-amber-50 text-amber-600 border border-amber-200/70 shrink-0">
                <Table className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <DialogTitle className="text-sm sm:text-base font-bold text-slate-900 truncate">
                  Edit Template Chart Data Table
                </DialogTitle>
                <DialogDescription className="text-[11px] text-slate-500 truncate">
                  Update chart values, type, or series mode in spreadsheet view.
                </DialogDescription>
              </div>
            </div>

            <SpreadsheetHeaderActions
              controller={controller}
              excelViewLabel="Edit Table"
              onClose={() => onOpenChange(false)}
            />
          </div>
        </DialogHeader>

        <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-5 py-3 space-y-3 bg-slate-50/50">
          <div className="grid grid-cols-1 md:grid-cols-[1fr_auto] gap-2.5 items-center bg-white p-3 rounded-xl border border-slate-200/80 shadow-2xs">
            <div className="relative">
              <Input
                value={chartTitle}
                onChange={(e) => setChartTitle(e.target.value)}
                placeholder="Chart title (used as default template headline)..."
                className="h-8 pr-7 text-xs font-semibold bg-slate-50/70 border-slate-200"
              />
              <Pencil className="w-3 h-3 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <ChartModeToggle
                value={kind}
                onChange={(next) => {
                  if (next === "grouped" && isCoord) {
                    setSelectedChartType("bar")
                    setActiveCategoryId("categorical")
                  }
                  setKind(next)
                }}
              />
              {kind === "grouped" && (
                <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg border border-slate-200/70">
                  {(["uniform", "mixed"] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setUniformityMode(m)}
                      className={cn(
                        "px-2 py-1 text-[11px] font-semibold rounded-md capitalize cursor-pointer",
                        uniformityMode === m
                          ? "bg-white text-indigo-700 shadow-2xs"
                          : "text-slate-500 hover:text-slate-800"
                      )}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <ChartTypeSelectorCard
            selectedChartType={selectedChartType}
            activeCategoryId={activeCategoryId}
            onCategoryChange={setActiveCategoryId}
            onSelectChartType={handleSelectChartType}
            title="Chart Type"
          />

          <div className="bg-white rounded-xl border border-slate-200/80 p-3 min-h-[260px] flex flex-col">
            <SpreadsheetGridEditor
              controller={controller}
              allowAddColumn={true}
              resetTooltip="Clear table"
            />
          </div>
        </div>

        <div className="px-4 sm:px-5 py-3 bg-white border-t border-slate-100 flex items-center justify-between gap-2 flex-shrink-0">
          <Button
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            className="h-8 px-4 text-xs font-semibold"
          >
            Cancel
          </Button>

          <Button
            size="sm"
            disabled={!controller.canApply}
            onClick={handleConfirmEdit}
            className="h-8 px-5 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 gap-1.5 cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
            Save Data Changes
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
