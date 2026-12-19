"use client"

import React, { useMemo, useState } from "react"
import { useChartStore } from "@/lib/chart-store"
import { useChartActions } from "@/lib/hooks/use-chart-actions"
import { useFormatGalleryStore } from "@/lib/stores/format-gallery-store"
import {
  MAX_LOCAL_TEMPLATE_DRAFTS,
  useTemplateWorkspaceStore,
} from "@/lib/stores/template-workspace-store"
import { useEditorSidebarContext } from "@/components/editor/editor-sidebar-context"
import { useIsModernPanel, MODERN_PANEL_UI } from "@/components/editor/modern-panel-context"
import { TemplateSkeletonPreview } from "@/components/panels/template-settings/template-skeleton-preview"
import { NewTemplateChartModal } from "@/components/dialogs/new-template-chart-modal"
import { ChartSetupDialog } from "@/components/dialogs/chart-setup-dialog"
import { DataImportModal } from "@/components/dialogs/data-import-modal"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { Button } from "@/components/ui/button"
import { ChartTypeIcon } from "@/components/dialogs/chart-setup-shared"
import {
  mergeRefreshedContentPackage,
  sanitizeConfigForTemplateDraft,
} from "@/lib/utils/template-chart-builder"
import { extractContentFromChartData } from "@/lib/variant-engine"
import { generateColorPalette, darkenColor } from "@/lib/utils/color-utils"
import { getDefaultImageConfig } from "@/lib/plugins/universal-image-plugin"
import { ensurePointIds } from "@/lib/data-binding/data-normalizer"
import type { ExtendedChartDataset, SupportedChartType } from "@/lib/chart-defaults"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { useShallow } from "zustand/react/shallow"
import {
  ArrowLeftRight,
  Cloud,
  Copy,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Layers,
  Plus,
  RefreshCw,
  Table,
  Trash2,
  Zap,
} from "lucide-react"

export function TemplateDataPanel() {
  const isModern = useIsModernPanel()
  const { exitTemplateChartInspector } = useEditorSidebarContext()

  const {
    drafts,
    activeDraftId,
    setActiveDraft,
    duplicateDraft,
    deleteDraft,
    switchActiveDraftChartKind,
    flushLiveCanvasToActiveDraft,
  } = useTemplateWorkspaceStore(
    useShallow((s) => ({
      drafts: s.drafts,
      activeDraftId: s.activeDraftId,
      setActiveDraft: s.setActiveDraft,
      duplicateDraft: s.duplicateDraft,
      deleteDraft: s.deleteDraft,
      switchActiveDraftChartKind: s.switchActiveDraftChartKind,
      flushLiveCanvasToActiveDraft: s.flushLiveCanvasToActiveDraft,
    }))
  )

  const {
    chartType,
    chartData,
    chartConfig,
    chartMode,
    uniformityMode,
    activeDatasetIndex,
    legendFilter,
  } = useChartStore(
    useShallow((s) => ({
      chartType: s.chartType,
      chartData: s.chartData,
      chartConfig: s.chartConfig,
      chartMode: s.chartMode,
      uniformityMode: s.uniformityMode,
      activeDatasetIndex: s.activeDatasetIndex,
      legendFilter: s.legendFilter,
    }))
  )

  const {
    addDataset,
    removeDataset,
    updateDataset,
    toggleDatasetVisibility,
    setActiveDatasetIndex,
  } = useChartActions()

  const {
    selectedFormatId,
    selectedFormatSnapshot,
    formats,
    userFormats,
    contentPackage,
    setContentPackage,
  } = useFormatGalleryStore(
    useShallow((s) => ({
      selectedFormatId: s.selectedFormatId,
      selectedFormatSnapshot: s.selectedFormatSnapshot,
      formats: s.formats,
      userFormats: s.userFormats,
      contentPackage: s.contentPackage,
      setContentPackage: s.setContentPackage,
    }))
  )

  const [modalOpen, setModalOpen] = useState(false)
  const [modalMode, setModalMode] = useState<"create" | "edit">("create")
  const [classicEditOpen, setClassicEditOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)

  const handleClassicEditConfirm = (
    _dims: any,
    builtDatasets?: any[],
    resolvedChartType?: SupportedChartType,
    resolvedUniformity?: "uniform" | "mixed",
    resolvedName?: string,
    resolvedKind?: "single" | "grouped"
  ) => {
    setClassicEditOpen(false)
    if (!builtDatasets || builtDatasets.length === 0) return

    const ws = useTemplateWorkspaceStore.getState()
    const cs = useChartStore.getState()
    const targetKind: "single" | "grouped" =
      resolvedKind || (cs.chartMode === "grouped" ? "grouped" : "single")
    const targetType = (resolvedChartType || builtDatasets[0]?.chartType || cs.chartType || "bar") as SupportedChartType
    const targetUniformity: "uniform" | "mixed" =
      targetKind === "grouped" ? (resolvedUniformity || cs.uniformityMode || "uniform") : "uniform"
    const nextTitle = resolvedName?.trim() || activeDraft?.title || cs.chartTitle || "Template Chart"

    const sanitizedConfig = sanitizeConfigForTemplateDraft(
      cs.getActiveChartConfig ? cs.getActiveChartConfig() : cs.chartConfig,
      targetType,
      {
        title: nextTitle,
        kind: targetKind,
        uniformityMode: targetUniformity,
      }
    )

    const nextDatasets = builtDatasets.map((ds: any) => ({
      ...ds,
      mode: targetKind,
      groupId: targetKind === "grouped" ? "default" : undefined,
      chartType: targetKind === "grouped" && targetUniformity === "uniform" ? targetType : (ds.chartType || targetType),
      chartConfig: JSON.parse(JSON.stringify(sanitizedConfig)),
    }))
    const nextLabels = Array.isArray(nextDatasets[0]?.sliceLabels) && nextDatasets[0].sliceLabels.length > 0
      ? [...nextDatasets[0].sliceLabels]
      : [...(cs.chartData?.labels || [])]
    const nextChartData = { labels: nextLabels, datasets: nextDatasets }

    useChartStore.setState({
      chartType: targetType,
      chartMode: targetKind,
      uniformityMode: targetUniformity,
      chartData: nextChartData,
      singleModeData: targetKind === "single" ? nextChartData : cs.singleModeData,
      groupedModeData: targetKind === "grouped" ? nextChartData : cs.groupedModeData,
      chartConfig: sanitizedConfig,
      activeDatasetIndex: Math.min(cs.activeDatasetIndex, Math.max(0, nextDatasets.length - 1)),
      activeGroupId: targetKind === "grouped" ? "default" : cs.activeGroupId,
      chartTitle: nextTitle,
      hasJSON: true,
    })

    ws.updateActiveDraftTitle(nextTitle)
    ws.flushLiveCanvasToActiveDraft()

    try {
      const fmtStore = useFormatGalleryStore.getState()
      const refreshed = extractContentFromChartData(targetType, nextChartData as any, sanitizedConfig as any)
      const merged = mergeRefreshedContentPackage(fmtStore.contentPackage, refreshed)
      if (merged) fmtStore.setContentPackage(merged)
    } catch (e) {
      console.warn("Content Bank refresh skipped:", e)
    }

    toast.success("Template chart updated")
  }

  const activeDraft = useMemo(
    () => drafts.find((d) => d.id === activeDraftId) || null,
    [drafts, activeDraftId]
  )

  const mappedFormat = useMemo(() => {
    if (selectedFormatSnapshot) return selectedFormatSnapshot
    const targetId = activeDraft?.template.formatId || selectedFormatId
    if (!targetId) return null
    return [...formats, ...userFormats].find((f) => f.id === targetId) || null
  }, [selectedFormatSnapshot, activeDraft, selectedFormatId, formats, userFormats])

  const linkedZoneCount = useMemo(() => {
    const zones = (mappedFormat?.skeleton as any)?.zones || []
    return zones.filter(
      (z: any) => z && z.visible !== false && (z.type === "text" || z.type === "stat")
    ).length
  }, [mappedFormat])

  const handleOpenChangeTemplate = () => {
    exitTemplateChartInspector("tpl_templates")
    window.dispatchEvent(
      new CustomEvent("changeActiveTab", { detail: { tab: "tpl_templates" } })
    )
  }

  const handleRefreshContentText = () => {
    if (!chartData?.datasets?.length) return
    try {
      const refreshed = extractContentFromChartData(
        chartType,
        chartData as any,
        chartConfig as any
      )
      if (!refreshed) return
      const editedRoles = contentPackage?.editedRoles || {}
      const merged = {
        ...refreshed,
        title: editedRoles.title && contentPackage?.title ? contentPackage.title : refreshed.title,
        titles: editedRoles.title && contentPackage?.titles ? contentPackage.titles : refreshed.titles,
        subtitle:
          editedRoles.subtitle && contentPackage?.subtitle
            ? contentPackage.subtitle
            : refreshed.subtitle,
        subtitles:
          editedRoles.subtitle && contentPackage?.subtitles
            ? contentPackage.subtitles
            : refreshed.subtitles,
        body: editedRoles.body && contentPackage?.body ? contentPackage.body : refreshed.body,
        narratives:
          editedRoles.body && contentPackage?.narratives
            ? contentPackage.narratives
            : refreshed.narratives,
        source:
          editedRoles.source && contentPackage?.source ? contentPackage.source : refreshed.source,
        callout:
          editedRoles.callout && contentPackage?.callout ? contentPackage.callout : refreshed.callout,
        editedRoles,
        zoneOverrides: contentPackage?.zoneOverrides || {},
      }
      setContentPackage(merged)
      flushLiveCanvasToActiveDraft()
      toast.success("Synced unedited template text from chart data")
    } catch (e) {
      console.error("Failed to refresh Content Bank:", e)
      toast.error("Failed to refresh template text")
    }
  }

  const handleUniformityChange = (nextMode: "uniform" | "mixed") => {
    useChartStore.getState().setUniformityMode(nextMode)
    flushLiveCanvasToActiveDraft()
  }

  const handleAddSeries = () => {
    const labels = chartData?.labels?.length ? [...chartData.labels] : ["Q1", "Q2", "Q3", "Q4"]
    const nextIdx = (chartData?.datasets?.length || 0) + 1
    const palette = generateColorPalette(nextIdx)
    const color = palette[(nextIdx - 1) % palette.length]
    const values = labels.map(() => Math.floor(20 + Math.random() * 65))

    if (chartMode !== "grouped") {
      switchActiveDraftChartKind("grouped")
    }

    addDataset({
      label: `Series ${nextIdx}`,
      data: values,
      backgroundColor: Array(values.length).fill(color),
      borderColor: Array(values.length).fill(darkenColor(color, 20)),
      borderWidth: 2,
      sliceLabels: labels,
      pointImages: Array(values.length).fill(null),
      pointImageConfig: values.map(() => getDefaultImageConfig(chartType)),
      pointIds: ensurePointIds(undefined, values.length, `tpl_s_${Date.now()}`, false),
      chartType,
      mode: "grouped",
      groupId: "default",
      chartConfig: JSON.parse(JSON.stringify(chartConfig)),
    } as ExtendedChartDataset)

    flushLiveCanvasToActiveDraft()
  }

  const handleDuplicateDraft = (e: React.MouseEvent, draftId: string) => {
    e.stopPropagation()
    const res = duplicateDraft(draftId)
    if (!res.ok) {
      if (res.reason === "LIMIT_REACHED") {
        toast.error(
          `Draft limit reached (${MAX_LOCAL_TEMPLATE_DRAFTS}/${MAX_LOCAL_TEMPLATE_DRAFTS}). Delete an older draft first.`
        )
      }
      return
    }
    toast.success(`Duplicated "${res.draft.title}"`)
  }

  const activeDatasets = chartData?.datasets || []

  return (
    <div className={cn("space-y-3.5", isModern && "text-slate-800")}>
      {/* ── Section A: Mapped Template Bar ── */}
      <div className="p-2.5 rounded-xl bg-violet-50/50 border border-violet-200/70 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#7B4CE8]">
            Mapped Template
          </span>
          <button
            type="button"
            onClick={handleOpenChangeTemplate}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#5E35B8] hover:text-[#7B4CE8] px-2 py-0.5 rounded-md bg-white border border-violet-200/80 hover:bg-violet-50 cursor-pointer transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeftRight className="w-3 h-3" />
            Change Template
          </button>
        </div>

        {mappedFormat ? (
          <div className="flex items-center gap-2.5 bg-white p-2 rounded-lg border border-violet-100">
            <div className="w-11 shrink-0 -mb-2">
              <TemplateSkeletonPreview
                skeleton={mappedFormat.skeleton}
                dims={mappedFormat.dimensions || { width: 1080, height: 1080 }}
                height={42}
                previewWidth={44}
              />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-slate-900 truncate">
                {activeDraft?.template.baseFormatName || mappedFormat.name}
              </div>
              <div className="text-[10px] font-mono text-slate-500">
                {mappedFormat.dimensions?.width || 1080} × {mappedFormat.dimensions?.height || 1080} px
              </div>
            </div>
          </div>
        ) : (
          <div className="text-xs text-slate-500 bg-white p-2 rounded-lg border border-dashed border-violet-200">
            No template mapped yet. Choose or create a draft below.
          </div>
        )}
      </div>

      {/* ── Section B: Active Chart Data ── */}
      <div className="p-2.5 rounded-xl bg-white border border-slate-200/70 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-800 whitespace-nowrap">Active Chart Data</span>
          {activeDraft && (
            <div
              className={cn(
                "inline-flex items-center p-0.5 rounded-lg shrink-0",
                isModern ? MODERN_PANEL_UI.subSegTrack : "bg-slate-100 border border-slate-200/80"
              )}
            >
              {(["single", "grouped"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => switchActiveDraftChartKind(k)}
                  className={cn(
                    "px-2.5 py-0.5 text-[11px] font-semibold rounded-[5px] capitalize cursor-pointer transition-colors",
                    chartMode === k
                      ? isModern
                        ? MODERN_PANEL_UI.subSegItemActive
                        : "bg-white text-[#7B4CE8] shadow-2xs"
                      : "text-slate-500 hover:text-slate-800"
                  )}
                >
                  {k}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Action Buttons */}
        <div className="grid grid-cols-2 gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!activeDraft}
            onClick={() => {
              setModalMode("edit")
              setModalOpen(true)
            }}
            className="h-8 px-2 text-[11px] font-semibold gap-1.5 bg-white hover:bg-slate-50 border-slate-200/80 cursor-pointer min-w-0"
            title="Edit Data Table"
          >
            <Table className="w-3.5 h-3.5 text-[#7B4CE8] shrink-0" />
            <span className="truncate">Edit Table</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setImportOpen(true)}
            className="h-8 px-2 text-[11px] font-semibold gap-1.5 bg-white hover:bg-slate-50 border-slate-200/80 cursor-pointer min-w-0"
            title="Import CSV or Paste Data"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span className="truncate">Import CSV</span>
          </Button>
        </div>

        {/* Single vs Grouped Series List */}
        {activeDraft && chartMode === "grouped" ? (
          <div className="space-y-2 pt-2 border-t border-slate-100">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 whitespace-nowrap shrink-0">
                <Layers className="w-3.5 h-3.5 text-[#7B4CE8] shrink-0" />
                <span>Series ({activeDatasets.length})</span>
              </div>

              <div className="inline-flex items-center p-0.5 bg-slate-100/90 rounded-md shrink-0">
                {(["uniform", "mixed"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => handleUniformityChange(m)}
                    className={cn(
                      "px-2 py-0.5 text-[10px] font-semibold rounded capitalize cursor-pointer transition-colors",
                      uniformityMode === m
                        ? "bg-white text-[#7B4CE8] shadow-2xs"
                        : "text-slate-500 hover:text-slate-800"
                    )}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1 max-h-48 overflow-y-auto pr-0.5">
              {activeDatasets.map((ds: any, idx: number) => {
                const isVisible = legendFilter?.datasets?.[idx] !== false
                const isActiveDs = activeDatasetIndex === idx
                const colorSample = Array.isArray(ds.backgroundColor)
                  ? ds.backgroundColor[0]
                  : ds.backgroundColor || "#3b82f6"

                return (
                  <div
                    key={`${ds.label}-${idx}`}
                    onClick={() => setActiveDatasetIndex(idx)}
                    className={cn(
                      "flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg border text-xs cursor-pointer transition-colors",
                      isActiveDs
                        ? "border-violet-300/90 bg-violet-50/45"
                        : "border-slate-200/70 bg-slate-50/60 hover:bg-white"
                    )}
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/10"
                        style={{ backgroundColor: String(colorSample) }}
                      />
                      <span className="font-medium text-slate-800 truncate">
                        {ds.label || `Series ${idx + 1}`}
                      </span>
                      {uniformityMode === "mixed" && ds.chartType && (
                        <span className="text-[9px] font-semibold px-1.5 py-0.2 rounded bg-white border border-slate-200 text-slate-600 uppercase shrink-0">
                          {ds.chartType}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          toggleDatasetVisibility(idx)
                          flushLiveCanvasToActiveDraft()
                        }}
                        className="p-1 rounded hover:bg-slate-200/60 text-slate-500 cursor-pointer"
                        title={isVisible ? "Hide series" : "Show series"}
                      >
                        {isVisible ? (
                          <Eye className="w-3.5 h-3.5" />
                        ) : (
                          <EyeOff className="w-3.5 h-3.5 text-slate-400" />
                        )}
                      </button>

                      {activeDatasets.length > 1 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            removeDataset(idx)
                            flushLiveCanvasToActiveDraft()
                          }}
                          className="p-1 rounded hover:bg-red-50 text-slate-400 hover:text-red-600 cursor-pointer"
                          title="Delete series"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>

            <div className="flex items-center justify-between gap-2 pt-0.5">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setClassicEditOpen(true)}
                className="h-7 px-2 text-[11px] font-semibold text-[#7B4CE8] hover:bg-violet-50 hover:text-[#5E35B8]"
              >
                Edit values
              </Button>

              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={handleAddSeries}
                className="h-7 px-2 text-[11px] font-semibold text-[#7B4CE8] hover:bg-violet-50 hover:text-[#5E35B8] gap-1"
              >
                <Plus className="w-3 h-3" />
                Add Series
              </Button>
            </div>
          </div>
        ) : activeDraft && activeDatasets[0] ? (
          <div className="p-2 rounded-lg bg-slate-50/80 border border-slate-200/70 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-800 truncate">
                {activeDatasets[0].label || activeDraft.title}
              </div>
              <div className="text-[11px] text-slate-500">
                {(activeDatasets[0].data || []).length} data points · Single series
              </div>
            </div>
            <button
              type="button"
              onClick={() => setClassicEditOpen(true)}
              className="text-[11px] font-semibold text-[#7B4CE8] hover:text-[#5E35B8] px-2 py-1 rounded hover:bg-violet-50 cursor-pointer shrink-0 transition-colors"
            >
              Edit values
            </button>
          </div>
        ) : null}

        {/* Dynamic Binding Status Strip */}
        {activeDraft && (
          <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-violet-50/50 border border-violet-200/70">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-700 min-w-0">
              <Zap className="w-3.5 h-3.5 text-[#7B4CE8] shrink-0" />
              <span className="truncate">
                {linkedZoneCount} zone{linkedZoneCount === 1 ? "" : "s"} linked to chart data
              </span>
            </div>
            <button
              type="button"
              onClick={handleRefreshContentText}
              className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#5E35B8] hover:text-[#7B4CE8] px-2 py-0.5 rounded bg-white border border-violet-200/80 hover:bg-violet-50 shrink-0 cursor-pointer transition-colors"
              title="Refresh unedited template headlines & stats from current chart data"
            >
              <RefreshCw className="w-2.5 h-2.5" />
              Refresh Text
            </button>
          </div>
        )}
      </div>

      {/* ── Section C: Template Drafts (N/8) ── */}
      <div className="p-2.5 rounded-xl bg-white border border-slate-200/70 space-y-2.5">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-xs font-bold text-slate-800 whitespace-nowrap truncate">
              Template Drafts
            </span>
            <span
              className={cn(
                "text-[10px] font-bold px-1.5 py-0.5 rounded-full whitespace-nowrap shrink-0 tabular-nums",
                drafts.length >= MAX_LOCAL_TEMPLATE_DRAFTS
                  ? "bg-rose-50 text-rose-700 border border-rose-200"
                  : "bg-slate-100 text-slate-600"
              )}
            >
              {drafts.length}/{MAX_LOCAL_TEMPLATE_DRAFTS}
            </span>
          </div>

          <Button
            type="button"
            size="sm"
            onClick={() => {
              setModalMode("create")
              setModalOpen(true)
            }}
            className="h-7 px-2.5 text-[11px] font-semibold bg-[#7B4CE8] hover:bg-[#6A3CD8] text-white gap-1 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3 h-3 shrink-0" />
            New Draft
          </Button>
        </div>

        {drafts.length === 0 ? (
          <div className="py-5 px-3 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg bg-slate-50/50">
            No template drafts yet. Click <strong>New Draft</strong> to create one.
          </div>
        ) : (
          <div className="space-y-1.5">
            {drafts.map((draft) => {
              const isSelected = draft.id === activeDraftId
              return (
                <div
                  key={draft.id}
                  onClick={() => setActiveDraft(draft.id)}
                  className={cn(
                    "group p-2 rounded-lg border transition-colors cursor-pointer",
                    isSelected
                      ? "border-[#7B4CE8]/70 bg-violet-50/45"
                      : "border-slate-200/70 bg-white hover:border-slate-300 hover:bg-slate-50/60"
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0 flex-1">
                      <div
                        className={cn(
                          "w-6 h-6 rounded-md flex items-center justify-center shrink-0 mt-0.5",
                          isSelected
                            ? "bg-[#7B4CE8] text-white"
                            : "bg-slate-100 text-slate-500"
                        )}
                      >
                        <ChartTypeIcon type={draft.chart.chartType} className="w-3.5 h-3.5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-semibold text-slate-900 truncate">
                            {draft.title}
                          </span>
                          {draft.cloudConversationId && (
                            <span title="Saved to Cloud">
                              <Cloud className="w-3 h-3 text-sky-500 shrink-0" />
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 mt-0.5 text-[10px] text-slate-500">
                          <span className="px-1.5 py-0.2 rounded bg-slate-100 font-medium capitalize">
                            {draft.chart.kind}
                          </span>
                          <span className="truncate">↳ {draft.template.baseFormatName}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0 opacity-80 group-hover:opacity-100">
                      <button
                        type="button"
                        onClick={(e) => handleDuplicateDraft(e, draft.id)}
                        className="p-1 rounded hover:bg-slate-200/70 text-slate-500 hover:text-slate-800 cursor-pointer"
                        title="Duplicate draft"
                      >
                        <Copy className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          setConfirmDeleteId(draft.id)
                        }}
                        className="p-1 rounded hover:bg-red-50 text-slate-400 hover:text-red-600 cursor-pointer"
                        title="Delete draft"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Modals */}
      <NewTemplateChartModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        initialMode={modalMode}
        editDraftId={modalMode === "edit" ? activeDraftId : null}
        defaultTemplateId={activeDraft?.template.formatId || selectedFormatId || null}
      />

      {/* Classic adaptable dataset editor for "Edit values" (supports scatter, bubble, timeline, waterfall, gauge, grouped) */}
      <ChartSetupDialog
        open={classicEditOpen}
        onClose={() => setClassicEditOpen(false)}
        onConfirm={handleClassicEditConfirm}
        title="Edit Dataset"
        step2Title={chartMode === "grouped" ? "Edit Group Datasets" : "Edit Dataset"}
        datasetType={chartMode === "grouped" ? "grouped" : "single"}
        isCustom={true}
        hideDimensions={true}
        startAtStep={2}
        hideBackButton={true}
        initialExistingDatasets={activeDatasets as ExtendedChartDataset[]}
        initialActiveDatasetIndex={activeDatasetIndex}
        initialGroupName={activeDraft?.title || useChartStore.getState().chartTitle || ""}
        initialUniformityMode={uniformityMode}
        confirmButtonText="Update Chart"
      />

      <DataImportModal
        open={importOpen}
        onOpenChange={setImportOpen}
        hideDimensions={true}
        targetWorkspace="template"
      />

      <ConfirmDialog
        open={Boolean(confirmDeleteId)}
        title="Delete template draft?"
        description="This removes this chart + template draft locally. Any already saved cloud copy remains in your history."
        confirmText="Delete Draft"
        cancelText="Cancel"
        variant="destructive"
        onConfirm={() => {
          if (confirmDeleteId) {
            deleteDraft(confirmDeleteId)
            toast.success("Template draft deleted")
          }
          setConfirmDeleteId(null)
        }}
        onCancel={() => setConfirmDeleteId(null)}
      />
    </div>
  )
}
