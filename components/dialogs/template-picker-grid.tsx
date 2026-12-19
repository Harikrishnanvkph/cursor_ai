"use client"

import React, { useEffect, useMemo, useState } from "react"
import { Input } from "@/components/ui/input"
import { useFormatGalleryStore } from "@/lib/stores/format-gallery-store"
import {
  MAX_LOCAL_TEMPLATE_DRAFTS,
  useTemplateWorkspaceStore,
} from "@/lib/stores/template-workspace-store"
import { TemplateSkeletonPreview } from "@/components/panels/template-settings/template-skeleton-preview"
import type { FormatBlueprintRow } from "@/lib/format-types"
import type { SupportedChartType } from "@/lib/chart-defaults"
import { cn } from "@/lib/utils"
import { useShallow } from "zustand/react/shallow"
import { AlertTriangle, Check, Globe, Search, Star, User } from "lucide-react"

type AspectFilter = "all" | "1:1" | "4:5" | "16:9" | "9:16"
type SourceFilter = "all" | "global" | "mine"

function resolveAspectTag(dims?: { width?: number; height?: number; aspect?: string }): string {
  if (dims?.aspect) return dims.aspect
  const w = dims?.width || 1080
  const h = dims?.height || 1080
  const ratio = w / Math.max(1, h)
  if (Math.abs(ratio - 1) < 0.08) return "1:1"
  if (Math.abs(ratio - 0.8) < 0.08) return "4:5"
  if (Math.abs(ratio - 16 / 9) < 0.12) return "16:9"
  if (Math.abs(ratio - 9 / 16) < 0.08) return "9:16"
  return `${w}×${h}`
}

export function isBestFitTemplateForChart(
  format: FormatBlueprintRow,
  chartType: SupportedChartType
): boolean {
  const zones = (format.skeleton as any)?.zones || []
  const chartZone = zones.find(
    (z: any) => z.type === "chart" || z.role === "chart" || String(z.id || "").startsWith("chart")
  )
  const preferred: string[] = chartZone?.chartConfig?.preferredChartTypes || []
  if (preferred.length === 0) return false
  return preferred.includes(chartType)
}

interface TemplatePickerGridProps {
  chartType: SupportedChartType
  selectedFormatId: string | null
  onSelectFormat: (formatId: string) => void
  replaceDraftId: string | null
  onSelectReplaceDraft: (draftId: string | null) => void
}

export function TemplatePickerGrid({
  chartType,
  selectedFormatId,
  onSelectFormat,
  replaceDraftId,
  onSelectReplaceDraft,
}: TemplatePickerGridProps) {
  const { formats, userFormats, isLoadingFormats, loadFormats } = useFormatGalleryStore(
    useShallow((s) => ({
      formats: s.formats,
      userFormats: s.userFormats,
      isLoadingFormats: s.isLoadingFormats,
      loadFormats: s.loadFormats,
    }))
  )
  const { drafts } = useTemplateWorkspaceStore(
    useShallow((s) => ({ drafts: s.drafts }))
  )

  const [sourceFilter, setSourceFilter] = useState<SourceFilter>("all")
  const [aspectFilter, setAspectFilter] = useState<AspectFilter>("all")
  const [search, setSearch] = useState("")

  useEffect(() => {
    loadFormats()
  }, [loadFormats])

  const allItems = useMemo(() => {
    const taggedGlobal = (formats || []).map((f) => ({ format: f, source: "global" as const }))
    const taggedMine = (userFormats || []).map((f) => ({ format: f, source: "mine" as const }))
    const combined =
      sourceFilter === "global"
        ? taggedGlobal
        : sourceFilter === "mine"
        ? taggedMine
        : [...taggedMine, ...taggedGlobal]

    const q = search.trim().toLowerCase()
    const filtered = combined.filter(({ format }) => {
      if (aspectFilter !== "all") {
        const tag = resolveAspectTag(format.dimensions)
        if (tag !== aspectFilter) return false
      }
      if (q) {
        const matchesName = format.name?.toLowerCase().includes(q)
        const matchesTags = (format.tags || []).some((t) => t.toLowerCase().includes(q))
        if (!matchesName && !matchesTags) return false
      }
      return true
    })

    // Rank Best Fit formats matching chartType first, preserving catalog order inside tiers
    return filtered.sort((a, b) => {
      const aFit = isBestFitTemplateForChart(a.format, chartType) ? 1 : 0
      const bFit = isBestFitTemplateForChart(b.format, chartType) ? 1 : 0
      return bFit - aFit
    })
  }, [formats, userFormats, sourceFilter, aspectFilter, search, chartType])

  // Auto-select top template if nothing selected yet
  useEffect(() => {
    if (!selectedFormatId && allItems.length > 0) {
      onSelectFormat(allItems[0].format.id)
    }
  }, [selectedFormatId, allItems, onSelectFormat])

  const isAtDraftLimit = drafts.length >= MAX_LOCAL_TEMPLATE_DRAFTS

  // Auto-select oldest draft when replacing at 8/8 limit
  useEffect(() => {
    if (isAtDraftLimit && !replaceDraftId && drafts.length > 0) {
      onSelectReplaceDraft(drafts[drafts.length - 1].id)
    }
  }, [isAtDraftLimit, replaceDraftId, drafts, onSelectReplaceDraft])

  return (
    <div className="space-y-3">
      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white p-2.5 rounded-xl border border-slate-200/80">
        <div className="flex flex-wrap items-center gap-1.5">
          {/* Source Toggle */}
          <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg border border-slate-200/70">
            {(
              [
                ["all", "All"],
                ["global", "Global"],
                ["mine", "Mine"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setSourceFilter(key)}
                className={cn(
                  "px-2.5 py-1 text-[11px] font-semibold rounded-md transition-all cursor-pointer inline-flex items-center gap-1",
                  sourceFilter === key
                    ? "bg-white text-slate-900 shadow-2xs"
                    : "text-slate-500 hover:text-slate-800"
                )}
              >
                {key === "global" && <Globe className="w-3 h-3" />}
                {key === "mine" && <User className="w-3 h-3" />}
                {label}
              </button>
            ))}
          </div>

          {/* Aspect Filter */}
          <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg border border-slate-200/70">
            {(["all", "1:1", "4:5", "16:9", "9:16"] as const).map((aspect) => (
              <button
                key={aspect}
                type="button"
                onClick={() => setAspectFilter(aspect)}
                className={cn(
                  "px-2 py-1 text-[11px] font-medium rounded-md transition-all cursor-pointer",
                  aspectFilter === aspect
                    ? "bg-white text-indigo-700 font-semibold shadow-2xs"
                    : "text-slate-500 hover:text-slate-800"
                )}
              >
                {aspect === "all" ? "All Ratios" : aspect}
              </button>
            ))}
          </div>
        </div>

        {/* Search */}
        <div className="relative min-w-[160px] flex-1 sm:max-w-[210px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter templates..."
            className="h-7 pl-7 pr-2.5 text-xs bg-slate-50 border-slate-200"
          />
        </div>
      </div>

      {/* 8/8 Replace Warning */}
      {isAtDraftLimit && (
        <div className="p-2.5 rounded-xl bg-amber-50/90 border border-amber-300/80 space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-900">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              Drafts full ({drafts.length}/{MAX_LOCAL_TEMPLATE_DRAFTS}) — choose an older draft to replace:
            </span>
          </div>
          <select
            value={replaceDraftId || ""}
            onChange={(e) => onSelectReplaceDraft(e.target.value || null)}
            className="w-full h-8 px-2.5 text-xs font-medium bg-white border border-amber-300 rounded-lg text-slate-800 focus:outline-none cursor-pointer"
          >
            {drafts.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title} ({d.template.baseFormatName})
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Visual Template Grid */}
      {isLoadingFormats && allItems.length === 0 ? (
        <div className="py-12 text-center text-xs text-slate-400">Loading templates...</div>
      ) : allItems.length === 0 ? (
        <div className="py-10 text-center text-xs text-slate-500 bg-white rounded-xl border border-dashed border-slate-200">
          No matching templates found. Try clearing filters.
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {allItems.map(({ format, source }) => {
            const isSelected = selectedFormatId === format.id
            const bestFit = isBestFitTemplateForChart(format, chartType)
            const aspect = resolveAspectTag(format.dimensions)

            return (
              <button
                key={`${source}-${format.id}`}
                type="button"
                onClick={() => onSelectFormat(format.id)}
                className={cn(
                  "group relative text-left p-2 rounded-xl border transition-all cursor-pointer flex flex-col bg-white",
                  isSelected
                    ? "border-indigo-500 bg-indigo-50/40 ring-2 ring-indigo-500/20 shadow-sm"
                    : "border-slate-200/80 hover:border-indigo-300 hover:shadow-xs"
                )}
              >
                {/* Badges */}
                <div className="flex items-center justify-between gap-1 mb-1">
                  {bestFit ? (
                    <span className="inline-flex items-center gap-0.5 text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                      <Star className="w-2.5 h-2.5 fill-amber-500 text-amber-600" />
                      Best Fit
                    </span>
                  ) : (
                    <span className="text-[9px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-500">
                      {source === "mine" ? "Mine" : aspect}
                    </span>
                  )}

                  {isSelected && (
                    <span className="w-4 h-4 rounded-full bg-indigo-600 text-white flex items-center justify-center shrink-0">
                      <Check className="w-2.5 h-2.5" />
                    </span>
                  )}
                </div>

                <TemplateSkeletonPreview
                  skeleton={format.skeleton}
                  dims={format.dimensions || { width: 1080, height: 1080 }}
                  height={104}
                  previewWidth={160}
                />

                <div className="mt-auto pt-1 flex items-center justify-between gap-1.5">
                  <span className="text-[11px] font-semibold text-slate-800 truncate">
                    {format.name}
                  </span>
                  <span className="text-[9px] font-mono text-slate-400 shrink-0">
                    {format.dimensions?.width}×{format.dimensions?.height}
                  </span>
                </div>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
