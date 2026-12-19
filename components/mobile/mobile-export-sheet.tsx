"use client"

import React, { useState } from "react"
import {
  Cloud,
  Loader2,
  Share2,
  Copy,
  ExternalLink,
  FileImage,
  ImageIcon,
  FileCode,
  FileText,
  Download,
} from "lucide-react"
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet"
import { cn } from "@/lib/utils"
import type { useChartExport } from "@/lib/hooks/use-chart-export"

export interface MobileExportSheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  hasData: boolean
  editorMode: "chart" | "template" | string
  isSaving: boolean
  isSharingLink: boolean
  currentSnapshotId: string | null
  onSaveClick: () => void
  onCopyShareLink: () => void
  onOpenShareLink: () => void
  exports: ReturnType<typeof useChartExport>
}

const QUALITY_OPTIONS = [
  { scale: 1, label: "1x", hint: "Standard" },
  { scale: 2, label: "2x", hint: "2K QHD" },
  { scale: 3, label: "3x", hint: "3K HD" },
  { scale: 4, label: "4x", hint: "UHD" },
] as const

export function MobileExportSheet({
  open,
  onOpenChange,
  hasData,
  editorMode,
  isSaving,
  isSharingLink,
  currentSnapshotId,
  onSaveClick,
  onCopyShareLink,
  onOpenShareLink,
  exports,
}: MobileExportSheetProps) {
  const [quality, setQuality] = useState<number>(4)
  const isTemplate = editorMode === "template"

  const runPng = () => {
    if (isTemplate) {
      window.dispatchEvent(new CustomEvent("triggerTemplateExport", { detail: { format: "png", scale: quality } }))
    } else {
      exports.handleExport(quality)
    }
    onOpenChange(false)
  }

  const runJpeg = () => {
    if (isTemplate) {
      window.dispatchEvent(new CustomEvent("triggerTemplateExport", { detail: { format: "jpeg", scale: quality } }))
    } else {
      exports.handleExportJPEG(quality)
    }
    onOpenChange(false)
  }

  const runHtml = () => {
    if (isTemplate) {
      window.dispatchEvent(new CustomEvent("triggerTemplateExport", { detail: { format: "html" } }))
    } else {
      exports.handleExportHTML()
    }
    onOpenChange(false)
  }

  const runCsv = () => {
    if (isTemplate) {
      window.dispatchEvent(new CustomEvent("triggerTemplateExportCSV"))
    } else {
      exports.handleExportCSV()
    }
    onOpenChange(false)
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className="rounded-t-2xl max-h-[88dvh] overflow-y-auto p-4 pb-safe bg-white border-t border-slate-200 z-[110] font-sans w-full max-w-2xl mx-auto"
      >
        <SheetHeader className="text-left pb-3 border-b border-slate-100">
          <SheetTitle className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <Download className="w-4 h-4 text-[#7B4CE8]" />
            <span>Save, Share &amp; Export</span>
          </SheetTitle>
          <SheetDescription className="sr-only">
            Save to cloud, share a link, or download your chart
          </SheetDescription>
        </SheetHeader>

        <div className="pt-4 space-y-4">
          {/* Row 1: Cloud Save & Share Link */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={!hasData || isSaving}
              onClick={() => {
                onOpenChange(false)
                onSaveClick()
              }}
              className="flex flex-col items-start gap-1.5 p-3 rounded-xl bg-violet-50/80 hover:bg-violet-100/70 border border-violet-200/80 text-left transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            >
              <div className="w-8 h-8 rounded-lg bg-[#7B4CE8] text-white flex items-center justify-center shadow-2xs">
                {isSaving ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Cloud className="w-4 h-4" />
                )}
              </div>
              <div>
                <div className="text-xs font-semibold text-slate-900">
                  {currentSnapshotId ? "Update Cloud" : "Save to Cloud"}
                </div>
                <div className="text-[11px] text-slate-500">
                  {currentSnapshotId ? "Sync latest changes" : "Store in Dashboard"}
                </div>
              </div>
            </button>

            <div
              className={cn(
                "flex flex-col justify-between gap-2 p-3 rounded-xl border",
                currentSnapshotId
                  ? "bg-slate-50/80 border-slate-200/80"
                  : "bg-slate-50/50 border-slate-200/60 opacity-65"
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="w-8 h-8 rounded-lg bg-white border border-slate-200 text-slate-700 flex items-center justify-center shadow-2xs">
                  {isSharingLink ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[#7B4CE8]" />
                  ) : (
                    <Share2 className="w-4 h-4" />
                  )}
                </div>
                <button
                  type="button"
                  disabled={!currentSnapshotId || isSharingLink}
                  onClick={() => {
                    onOpenChange(false)
                    onOpenShareLink()
                  }}
                  className="h-7 w-7 rounded-lg bg-white border border-slate-200 text-slate-600 hover:text-[#7B4CE8] hover:border-violet-200 flex items-center justify-center disabled:opacity-40 cursor-pointer"
                  title="Open share link"
                  aria-label="Open share link"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              </div>
              <button
                type="button"
                disabled={!currentSnapshotId || isSharingLink}
                onClick={() => {
                  onOpenChange(false)
                  onCopyShareLink()
                }}
                className="text-left disabled:cursor-not-allowed cursor-pointer"
              >
                <div className="text-xs font-semibold text-slate-900 flex items-center gap-1">
                  <Copy className="w-3 h-3 text-slate-500" />
                  <span>Copy Share Link</span>
                </div>
                <div className="text-[11px] text-slate-500">
                  {currentSnapshotId ? "Interactive public URL" : "Save first to share"}
                </div>
              </button>
            </div>
          </div>

          {/* Row 2: Image Export with Quality Segmented Pills */}
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Image Resolution
              </span>
              <span className="text-[11px] font-medium text-[#7B4CE8]">
                {QUALITY_OPTIONS.find((q) => q.scale === quality)?.hint}
              </span>
            </div>

            <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-slate-200/60">
              {QUALITY_OPTIONS.map((opt) => {
                const active = quality === opt.scale
                return (
                  <button
                    key={opt.scale}
                    type="button"
                    onClick={() => setQuality(opt.scale)}
                    className={cn(
                      "h-8 rounded-md text-xs font-semibold transition-colors cursor-pointer",
                      active
                        ? "bg-white text-[#7B4CE8] shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    )}
                  >
                    {opt.label}
                  </button>
                )
              })}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={!hasData}
                onClick={runPng}
                className="h-10 rounded-xl bg-[#7B4CE8] hover:bg-[#6A3CD8] text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm transition-colors disabled:opacity-40 cursor-pointer"
              >
                <FileImage className="w-4 h-4 shrink-0" />
                <span>PNG ({quality}x)</span>
              </button>
              <button
                type="button"
                disabled={!hasData}
                onClick={runJpeg}
                className="h-10 rounded-xl bg-white hover:bg-slate-100 text-slate-800 border border-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 shadow-2xs transition-colors disabled:opacity-40 cursor-pointer"
              >
                <ImageIcon className="w-4 h-4 text-amber-600 shrink-0" />
                <span>JPEG ({quality}x)</span>
              </button>
            </div>
          </div>

          {/* Row 3: Interactive & Raw Data */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={!hasData}
              onClick={runHtml}
              className="flex items-center gap-2.5 p-3 rounded-xl border border-slate-200/80 bg-white hover:bg-slate-50 text-left transition-colors disabled:opacity-40 cursor-pointer"
            >
              <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                <FileCode className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-800 truncate">Interactive HTML</div>
                <div className="text-[11px] text-slate-500 truncate">Standalone file</div>
              </div>
            </button>

            <button
              type="button"
              disabled={!hasData}
              onClick={runCsv}
              className="flex items-center gap-2.5 p-3 rounded-xl border border-slate-200/80 bg-white hover:bg-slate-50 text-left transition-colors disabled:opacity-40 cursor-pointer"
            >
              <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                <FileText className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-800 truncate">CSV Data</div>
                <div className="text-[11px] text-slate-500 truncate">Spreadsheet</div>
              </div>
            </button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  )
}
