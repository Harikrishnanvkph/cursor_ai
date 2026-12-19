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
import { TemplatePickerGrid } from "@/components/dialogs/template-picker-grid"
import { useChartStore } from "@/lib/chart-store"
import {
  MAX_LOCAL_TEMPLATE_DRAFTS,
  useTemplateWorkspaceStore,
} from "@/lib/stores/template-workspace-store"
import { getChartLabel } from "@/lib/chart-types"
import { toast } from "sonner"
import { BarChart3, Check, Layers, Sparkles, X } from "lucide-react"

interface ConvertToTemplateModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function ConvertToTemplateModal({
  open,
  onOpenChange,
}: ConvertToTemplateModalProps) {
  const [selectedFormatId, setSelectedFormatId] = useState<string | null>(null)
  const [replaceDraftId, setReplaceDraftId] = useState<string | null>(null)
  const draftsCount = useTemplateWorkspaceStore((s) => s.drafts.length)

  const chartSummary = useMemo(() => {
    const cs = useChartStore.getState()
    const standalone =
      cs.activeWorkspace === "template" && cs.parkedStandaloneWorkspace
        ? cs.parkedStandaloneWorkspace
        : cs

    const kind: "single" | "grouped" = standalone.chartMode === "grouped" ? "grouped" : "single"
    const activeDs =
      standalone.chartData?.datasets?.[standalone.activeDatasetIndex] ||
      standalone.chartData?.datasets?.[0]
    const chartType =
      (kind === "single" ? activeDs?.chartType : standalone.chartType) ||
      standalone.chartType ||
      "bar"

    const title =
      standalone.chartTitle ||
      activeDs?.sourceTitle ||
      (standalone.chartConfig?.plugins as any)?.title?.text ||
      activeDs?.label ||
      "Untitled Chart"

    const pointCount =
      kind === "single"
        ? activeDs?.data?.length || 0
        : standalone.chartData?.labels?.length || activeDs?.data?.length || 0
    const seriesCount =
      kind === "single"
        ? 1
        : (standalone.chartData?.datasets || []).filter(
            (d: any) =>
              d.groupId === standalone.activeGroupId ||
              (!d.groupId && standalone.activeGroupId === "default")
          ).length || 1

    return { kind, chartType, title, pointCount, seriesCount }
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (open) {
      setSelectedFormatId(null)
      setReplaceDraftId(null)
    }
  }, [open])

  const handleConvert = () => {
    if (!selectedFormatId) {
      toast.error("Please select a template layout")
      return
    }
    const ws = useTemplateWorkspaceStore.getState()
    const isReplacing = Boolean(ws.drafts.length >= MAX_LOCAL_TEMPLATE_DRAFTS && replaceDraftId)
    const result = ws.createDraftFromStandaloneChart(
      selectedFormatId,
      isReplacing ? replaceDraftId : null
    )

    if (!result.ok) {
      toast.error(
        result.reason === "LIMIT_REACHED"
          ? `Maximum of ${MAX_LOCAL_TEMPLATE_DRAFTS} drafts reached. Pick a draft to replace.`
          : "Selected template layout not found."
      )
      return
    }

    toast.success(
      `Converted "${result.draft.title}" into Template Mode (your Chart Mode original stays untouched)`
    )
    onOpenChange(false)
  }

  const needsReplaceChoice =
    draftsCount >= MAX_LOCAL_TEMPLATE_DRAFTS && !replaceDraftId

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        disableAnimation={true}
        hideCloseButton={true}
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="w-[96vw] sm:w-full max-w-[880px] max-h-[90dvh] h-[min(720px,90dvh)] flex flex-col overflow-hidden p-0 gap-0 border border-slate-200 shadow-2xl rounded-xl bg-white"
      >
        <DialogHeader className="px-4 sm:px-5 py-3.5 border-b border-slate-100 bg-white flex-shrink-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="p-1.5 rounded-lg bg-amber-50 text-amber-600 border border-amber-200/70 shrink-0">
                <Sparkles className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <DialogTitle className="text-sm sm:text-base font-bold text-slate-900 truncate">
                  Convert Chart to Template
                </DialogTitle>
                <DialogDescription className="text-[11px] text-slate-500 truncate">
                  Creates an independent copy in Template Mode — your original Chart Mode chart stays untouched.
                </DialogDescription>
              </div>
            </div>

            <Button
              variant="ghost"
              size="icon"
              onClick={() => onOpenChange(false)}
              className="h-7 w-7 rounded-full text-slate-500 hover:text-slate-900 bg-slate-100/70 shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </Button>
          </div>
        </DialogHeader>

        <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-5 py-3 space-y-3 bg-slate-50/50">
          {/* Source Chart Summary */}
          <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-white border border-slate-200/80 shadow-2xs">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                {chartSummary.kind === "grouped" ? (
                  <Layers className="w-4 h-4" />
                ) : (
                  <BarChart3 className="w-4 h-4" />
                )}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 truncate">
                  {chartSummary.title}
                </div>
                <div className="text-[11px] text-slate-500">
                  {chartSummary.kind === "grouped"
                    ? `Grouped · ${chartSummary.seriesCount} series`
                    : "Single chart"}{" "}
                  · {getChartLabel(chartSummary.chartType)} · {chartSummary.pointCount} points
                </div>
              </div>
            </div>

            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
              One-way clone
            </span>
          </div>

          <TemplatePickerGrid
            chartType={chartSummary.chartType}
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
            onClick={() => onOpenChange(false)}
            className="h-8 px-4 text-xs font-semibold"
          >
            Cancel
          </Button>

          <Button
            size="sm"
            disabled={!selectedFormatId || needsReplaceChoice}
            onClick={handleConvert}
            className="h-8 px-5 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 gap-1.5 cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
            Convert & Open in Template Mode
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
