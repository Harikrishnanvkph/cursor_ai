"use client"

import React, { useState, useEffect, useMemo, memo } from "react"
import { useStore } from "zustand"
import { useShallow } from "zustand/react/shallow"
import {
  Check,
  Undo2,
  Redo2,
  Pencil,
  Loader2,
  Download,
  Ellipsis,
  Upload,
  Sparkles,
  FileImage,
  ImageIcon,
  FileCode,
  FileText,
  Camera,
  RotateCcw,
  CloudCheck,
  Trash2,
  Share2,
  Copy,
  ExternalLink,
  SquarePen,
  LayoutTemplate,
  Info,
} from "lucide-react"
import { cn } from "@/lib/utils"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { SimpleProfileDropdown } from "@/components/ui/simple-profile-dropdown"
import { WorkspaceAppSwitcher } from "@/components/shared/workspace-app-switcher"
import { ChartTypeSelector } from "@/components/chart-preview/chart-type-selector"
import { PublishStyleDialog } from "@/components/chart-style-gallery/publish-dialog"
import { UpdatePresetDialog } from "@/components/chart-style-gallery/update-preset-dialog"
import { useAuth } from "@/components/auth/AuthProvider"
import { useChartStore } from "@/lib/chart-store"
import { useTemplateStore } from "@/lib/template-store"
import { useFormatGalleryStore } from "@/lib/stores/format-gallery-store"
import { useTemplateWorkspaceStore } from "@/lib/stores/template-workspace-store"
import { useChartStyleStore } from "@/lib/stores/chart-style-store"
import { useSnapStateStore } from "@/lib/stores/snap-state-store"
import { ConvertToTemplateModal } from "@/components/dialogs/convert-to-template-modal"
import { NewTemplateChartModal } from "@/components/dialogs/new-template-chart-modal"
import { dataService } from "@/lib/data-service"
import { toast } from "sonner"
import type { useZoomPan } from "@/lib/hooks/use-zoom-pan"
import type { useChartRename } from "@/lib/hooks/use-chart-rename"
import type { useChartExport } from "@/lib/hooks/use-chart-export"

interface ModernEditorTopBarProps {
  activeApp?: "editor" | "aichat"
  chartType: string
  onChartTypeChange: (type: string) => void
  chartContainerRef: React.RefObject<HTMLDivElement | null>
  rename: ReturnType<typeof useChartRename>
  zoomPan: ReturnType<typeof useZoomPan>
  exports: ReturnType<typeof useChartExport>
  hasJSON: boolean
  hasData: boolean
  hasChatMessages?: boolean
  isSaving: boolean
  isSharingLink: boolean
  currentSnapshotId: string | null
  onSaveClick: () => void
  onClearClick: () => void
  onCopyShareLink: () => void
  onOpenShareLink: () => void
  onNewChatClick?: () => void
}

export const ModernEditorTopBar = memo(function ModernEditorTopBar({
  activeApp = "editor",
  chartType,
  onChartTypeChange,
  rename,
  exports,
  hasJSON,
  hasData,
  hasChatMessages = false,
  isSaving,
  isSharingLink,
  currentSnapshotId,
  onSaveClick,
  onClearClick,
  onCopyShareLink,
  onOpenShareLink,
  onNewChatClick,
}: ModernEditorTopBarProps) {
  const { user } = useAuth()

  const { editPresetId, isBuiltInPreset, presetMetadata } = useChartStyleStore(
    useShallow(s => ({
      editPresetId: s.editPresetId,
      isBuiltInPreset: s.isBuiltInPreset,
      presetMetadata: s.presetMetadata,
    }))
  )

  const { editorMode, setEditorMode, shouldShowTemplate, currentTemplate } = useTemplateStore(
    useShallow(s => ({
      editorMode: s.editorMode,
      setEditorMode: s.setEditorMode,
      shouldShowTemplate: s.shouldShowTemplate,
      currentTemplate: s.currentTemplate,
    }))
  )

  const { drafts, activeDraftId } = useTemplateWorkspaceStore(
    useShallow(s => ({
      drafts: s.drafts,
      activeDraftId: s.activeDraftId,
    }))
  )
  const activeDraft = useMemo(
    () => (activeDraftId ? drafts.find(d => d.id === activeDraftId) || null : null),
    [drafts, activeDraftId]
  )

  const { selectedFormatId, selectedFormatSnapshot, formats, userFormats } = useFormatGalleryStore(
    useShallow(s => ({
      selectedFormatId: s.selectedFormatId,
      selectedFormatSnapshot: s.selectedFormatSnapshot,
      formats: s.formats,
      userFormats: s.userFormats,
    }))
  )

  const { undo: temporalUndo, redo: temporalRedo, pastStates, futureStates } = useStore(useChartStore.temporal)
  const canUndo = pastStates.length > 0
  const canRedo = futureStates.length > 0

  const { snapState, chartSnapState, templateDraftSnaps } = useSnapStateStore(
    useShallow(s => ({
      snapState: s.snapState,
      chartSnapState: s.chartSnapState,
      templateDraftSnaps: s.templateDraftSnaps,
    }))
  )
  const hasSnap = editorMode === "template"
    ? Boolean(activeDraftId && templateDraftSnaps[activeDraftId])
    : Boolean(chartSnapState || snapState)
  const captureCurrentState = useSnapStateStore(s => s.captureCurrentState)
  const restoreSnapState = useSnapStateStore(s => s.restoreSnapState)

  const [publishDialogOpen, setPublishDialogOpen] = useState(false)
  const [convertModalOpen, setConvertModalOpen] = useState(false)
  const [newTemplateChartOpen, setNewTemplateChartOpen] = useState(false)
  const [docMenuOpen, setDocMenuOpen] = useState(false)
  const [stateInfoOpen, setStateInfoOpen] = useState(false)

  const isTemplateView = editorMode === "template" || shouldShowTemplate()
  const hasActiveChart = hasJSON && hasData
  const hasActiveWorkspaceData = editorMode === "template"
    ? Boolean(activeDraft || currentTemplate || (selectedFormatId && hasJSON))
    : hasActiveChart

  const activeFormat = useMemo(() => {
    if (!selectedFormatId) return null
    return selectedFormatSnapshot || [...formats, ...userFormats].find(f => f.id === selectedFormatId) || null
  }, [selectedFormatId, selectedFormatSnapshot, formats, userFormats])

  // Keyboard shortcuts for Undo / Redo in Chart mode (TemplateChartPreview registers its own listener in template view)
  useEffect(() => {
    if (isTemplateView || !hasData) return
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) {
        return
      }
      if (e.ctrlKey || e.metaKey) {
        if (e.key === "z") {
          e.preventDefault()
          if (e.shiftKey) {
            temporalRedo()
          } else {
            temporalUndo()
          }
        } else if (e.key === "y") {
          e.preventDefault()
          temporalRedo()
        }
      }
    }

    document.addEventListener("keydown", handleKeyDown)
    return () => document.removeEventListener("keydown", handleKeyDown)
  }, [isTemplateView, hasData, temporalUndo, temporalRedo])

  const triggerPngExport = (scale: number) => {
    if (isTemplateView) {
      window.dispatchEvent(new CustomEvent("triggerTemplateExport", { detail: { format: "png", scale } }))
    } else {
      exports.handleExport(scale)
    }
  }

  const triggerJpegExport = (scale: number) => {
    if (isTemplateView) {
      window.dispatchEvent(new CustomEvent("triggerTemplateExport", { detail: { format: "jpeg", scale } }))
    } else {
      exports.handleExportJPEG(scale)
    }
  }

  const triggerHtmlExport = () => {
    if (isTemplateView) {
      window.dispatchEvent(new CustomEvent("triggerTemplateExport", { detail: { format: "html" } }))
    } else {
      exports.handleExportHTML()
    }
  }

  const controlsDisabled = !hasActiveWorkspaceData

  return (
    <header className="modern-studio-header h-[52px] min-h-[52px] px-3 lg:px-4 flex items-center justify-between gap-2 lg:gap-4 flex-shrink-0 z-30 select-none w-full min-w-0 antialiased text-white">
      {/* ════════════════════════════════════════════════════════════════
          ZONE 1 — LEFT: App Switcher, Mode Toggle & Chart Type Selector
      ════════════════════════════════════════════════════════════════ */}
      <div className="flex items-center gap-2 flex-shrink-0">
        {/* Editor Switcher Dropdown */}
        <WorkspaceAppSwitcher activeApp={activeApp} labelBreakpoint="lg" />

        {/* Always-visible Chart / Template Mode Switcher + Chart Type Dropdown */}
        <div className="flex items-center gap-1.5 flex-shrink-0">
          {/* Chart / Template Segmented Control — borderless frosted glass pill */}
          <div
            role="tablist"
            aria-label="Editor mode"
            className="h-8 p-[3px] flex items-center bg-white/15 rounded-lg"
          >
            <button
              type="button"
              role="tab"
              aria-selected={editorMode === "chart"}
              onClick={() => setEditorMode("chart")}
              className={cn(
                "h-full px-2.5 lg:px-3 text-xs leading-none rounded-[6px] flex items-center transition-colors duration-150 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white/80",
                editorMode === "chart"
                  ? "bg-white text-[#5E35B8] font-semibold shadow-sm"
                  : "bg-transparent text-white/85 hover:text-white hover:bg-white/10 font-medium"
              )}
            >
              Chart
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={editorMode === "template"}
              onClick={() => setEditorMode("template")}
              className={cn(
                "h-full px-2.5 lg:px-3 text-xs leading-none rounded-[6px] flex items-center transition-colors duration-150 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white/80",
                editorMode === "template"
                  ? "bg-white text-[#5E35B8] font-semibold shadow-sm"
                  : "bg-transparent text-white/85 hover:text-white hover:bg-white/10 font-medium"
              )}
            >
              Template
            </button>
          </div>

          {/* Chart Type Selector — gated on active workspace having chart data */}
          {hasActiveWorkspaceData && (
            <ChartTypeSelector
              value={chartType}
              onChange={onChartTypeChange}
              variant="modern"
              disabled={controlsDisabled}
            />
          )}
        </div>
      </div>

      {/* ════════════════════════════════════════════════════════════════
          ZONE 2 — CENTER: Document Title & Inline Rename
      ════════════════════════════════════════════════════════════════ */}
      {hasActiveWorkspaceData && (
        <div className="hidden sm:flex items-center justify-center min-w-0 flex-1 px-1 lg:px-3 overflow-hidden">
          {rename.isRenaming && rename.canEditTitle ? (
            <div className="flex items-center gap-1 w-full max-w-[320px] min-w-0">
              <input
                ref={rename.renameInputRef as any}
                type="text"
                value={rename.renameValue}
                onChange={e => rename.setRenameValue(e.target.value)}
                onKeyDown={rename.handleRenameKeyDown}
                onBlur={() => rename.setIsRenaming(false)}
                className="h-8 flex-1 min-w-0 font-semibold text-slate-900 text-[13px] bg-white border-0 rounded-lg px-2.5 outline-none focus:ring-2 focus:ring-white/80 shadow-sm"
                disabled={rename.isSavingRename}
              />
              <button
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={rename.handleSaveRename}
                disabled={rename.isSavingRename}
                className="h-8 w-8 flex items-center justify-center bg-white/20 hover:bg-white/30 rounded-lg text-white flex-shrink-0 cursor-pointer transition-colors"
                title="Save Title"
              >
                {rename.isSavingRename ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Check className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          ) : rename.canEditTitle ? (
            <button
              type="button"
              onClick={rename.handleStartRename}
              className="group h-8 px-2.5 flex items-center gap-1.5 min-w-0 max-w-full rounded-lg hover:bg-white/15 transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white/75"
              title={`Click to rename (${rename.chartTitle})`}
            >
              <span className="font-semibold text-white text-[13px] truncate">
                {rename.chartTitle}
              </span>
              <Pencil className="h-3 w-3 text-white/70 opacity-0 group-hover:opacity-100 group-hover:text-white transition-opacity flex-shrink-0" />
            </button>
          ) : (
            <span className="font-medium text-white/80 text-[13px] truncate px-2">
              {rename.chartTitle}
            </span>
          )}
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════
          ZONE 3 — RIGHT: Undo/Redo, + Add / New Chat, Save, Share, Export, Overflow & Profile
      ════════════════════════════════════════════════════════════════ */}
      <div className="flex items-center justify-end gap-1.5 flex-shrink-0">
        {hasActiveWorkspaceData && (
          <>
            {/* Undo / Redo */}
            <div className="flex items-center gap-0.5 flex-shrink-0">
              <button
                type="button"
                onClick={() => temporalUndo()}
                disabled={!hasData || !canUndo}
                title="Undo (Ctrl+Z)"
                aria-label="Undo"
                className={cn(
                  "h-8 w-8 flex items-center justify-center rounded-lg text-white/90 transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white/75",
                  !hasData || !canUndo
                    ? "opacity-35 cursor-not-allowed"
                    : "hover:bg-white/15 hover:text-white"
                )}
              >
                <Undo2 className="w-4 h-4" strokeWidth={1.8} />
              </button>
              <button
                type="button"
                onClick={() => temporalRedo()}
                disabled={!hasData || !canRedo}
                title="Redo (Ctrl+Y)"
                aria-label="Redo"
                className={cn(
                  "h-8 w-8 flex items-center justify-center rounded-lg text-white/90 transition-colors duration-150 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white/75",
                  !hasData || !canRedo
                    ? "opacity-35 cursor-not-allowed"
                    : "hover:bg-white/15 hover:text-white"
                )}
              >
                <Redo2 className="w-4 h-4" strokeWidth={1.8} />
              </button>
            </div>
          </>
        )}

        {/* Add Chart / Group (Chart Mode) or New Template Chart (Template Mode) or New Chat (AI Chat) */}
        {activeApp === "aichat" ? (
          <div className="flex items-center gap-1.5 flex-shrink-0">
            {!hasActiveWorkspaceData && hasChatMessages && onNewChatClick && (
              <button
                type="button"
                onClick={onNewChatClick}
                className="h-8 px-2.5 flex-shrink-0 inline-flex items-center justify-center gap-1.5 rounded-lg bg-white/10 hover:bg-rose-500/80 text-white font-medium text-xs transition-colors duration-150 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white/75"
                title="Clear failed or active chat"
              >
                <Trash2 className="w-3.5 h-3.5 text-white/90 shrink-0" strokeWidth={1.8} />
                <span className="hidden sm:inline">Clear Chat</span>
              </button>
            )}
            <button
              type="button"
              onClick={onNewChatClick}
              className={cn(
                hasActiveWorkspaceData ? "hidden lg:inline-flex" : "inline-flex",
                "h-8 px-2.5 flex-shrink-0 items-center justify-center gap-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white font-medium text-xs transition-colors duration-150 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white/75"
              )}
              title="Start a new AI chart conversation"
            >
              <SquarePen className="w-3.5 h-3.5 text-white/90 shrink-0" strokeWidth={1.8} />
              <span>New Chat</span>
            </button>
          </div>
        ) : editorMode === "template" ? (
          <button
            type="button"
            onClick={() => setNewTemplateChartOpen(true)}
            className="hidden lg:inline-flex h-8 px-2.5 flex-shrink-0 items-center justify-center gap-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white font-medium text-xs transition-colors duration-150 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white/75"
            title="Create a new chart mapped to a template draft"
          >
            <SquarePen className="w-3.5 h-3.5 text-white/90 shrink-0" strokeWidth={1.8} />
            <span>New Draft</span>
          </button>
        ) : hasActiveWorkspaceData ? (
          <button
            type="button"
            onClick={() => {
              const mode = useChartStore.getState().chartMode
              window.dispatchEvent(new CustomEvent(mode === "grouped" ? "openNewGroupModal" : "openAddDatasetModal"))
            }}
            disabled={!hasJSON}
            className="hidden lg:inline-flex h-8 px-2.5 flex-shrink-0 items-center justify-center gap-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white font-medium text-xs transition-colors duration-150 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white/75"
            title={!hasJSON ? "Create a chart first to add datasets or groups" : "Add Single or Grouped Chart"}
          >
            <SquarePen className="w-3.5 h-3.5 text-white/90 shrink-0" strokeWidth={1.8} />
            <span>Add</span>
          </button>
        ) : null}

        {hasActiveWorkspaceData && (
          <>
            {/* Save */}
            <button
          type="button"
          onClick={onSaveClick}
          disabled={!hasActiveWorkspaceData || isSaving}
          className="h-8 px-2.5 lg:px-3 flex-shrink-0 flex items-center justify-center gap-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white font-medium text-xs transition-colors duration-150 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white/75"
          title="Save chart to online database"
        >
          {isSaving ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-white shrink-0" />
          ) : (
            <CloudCheck className="w-3.5 h-3.5 text-white/90 shrink-0" strokeWidth={1.8} />
          )}
          <span className="hidden md:inline">Save</span>
        </button>

        {/* Share Quick Icon (xl+; also always in Document Menu below) */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              disabled={isSharingLink || !currentSnapshotId}
              className="hidden xl:flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg text-white/90 hover:bg-white/15 hover:text-white transition-colors duration-150 disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-transparent cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white/75"
              title={!currentSnapshotId ? "Save chart first to share" : "Share chart link"}
              aria-label="Share"
            >
              {isSharingLink ? (
                <Loader2 className="w-4 h-4 animate-spin text-white" />
              ) : (
                <Share2 className="w-4 h-4" strokeWidth={1.8} />
              )}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44 z-50 bg-white border border-slate-200 shadow-lg rounded-xl p-1.5">
            <DropdownMenuItem
              onClick={onCopyShareLink}
              className="flex items-center gap-2 px-2.5 py-2 text-xs cursor-pointer font-medium hover:bg-slate-50 rounded-lg text-slate-700"
            >
              <Copy className="h-3.5 w-3.5 text-slate-500" strokeWidth={1.8} />
              <span>Copy Share Link</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={onOpenShareLink}
              className="flex items-center gap-2 px-2.5 py-2 text-xs cursor-pointer font-medium hover:bg-slate-50 rounded-lg text-slate-700"
            >
              <ExternalLink className="h-3.5 w-3.5 text-slate-500" strokeWidth={1.8} />
              <span>Open Share Link</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Export Primary CTA — single high-contrast solid white pill */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              disabled={controlsDisabled}
              className="h-8 px-3 lg:px-3.5 flex-shrink-0 flex items-center justify-center gap-1.5 rounded-lg bg-white hover:bg-[#F5F2FF] text-[#5E35B8] font-semibold text-xs shadow-sm transition-colors duration-150 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white/80"
              title="Export Image / Data"
            >
              <Download className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
              <span>Export</span>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52 p-1.5 z-[100] rounded-xl shadow-lg border-slate-200">
            <div className="px-2 py-1 text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
              {isTemplateView ? (activeFormat ? "Export Format" : "Export Template") : "Export Chart"}
            </div>

            <DropdownMenuSub>
              <DropdownMenuSubTrigger className="flex items-center gap-2 px-2.5 py-2 text-xs font-medium cursor-pointer rounded-md hover:bg-slate-100">
                <FileImage className="h-4 w-4 text-[#7B4CE8]" />
                <span>PNG Image</span>
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="w-64 p-1.5 z-[110]">
                <div className="px-2 py-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                  PNG Quality
                </div>
                <DropdownMenuItem
                  onClick={() => triggerPngExport(4)}
                  className="flex items-center justify-between py-2 cursor-pointer focus:bg-violet-50"
                >
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-[#7B4CE8] shrink-0" />
                    <div className="flex flex-col">
                      <span className="font-semibold text-xs text-slate-900">Crystal Clear (4x)</span>
                      <span className="text-[10px] text-slate-500">Maximum clarity · Print-ready</span>
                    </div>
                  </div>
                  <span className="text-[9px] font-bold bg-violet-100 text-[#5E35B8] px-1.5 py-0.5 rounded shrink-0">
                    UHD
                  </span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => triggerPngExport(3)}
                  className="flex items-center justify-between py-2 cursor-pointer focus:bg-blue-50"
                >
                  <div className="flex items-center gap-2">
                    <FileImage className="h-4 w-4 text-blue-600 shrink-0" />
                    <div className="flex flex-col">
                      <span className="font-semibold text-xs text-slate-900">High Quality (3x)</span>
                      <span className="text-[10px] text-slate-500">Very sharp · Presentations & 4K</span>
                    </div>
                  </div>
                  <span className="text-[9px] font-bold bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded shrink-0">
                    3K
                  </span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => triggerPngExport(2)}
                  className="flex items-center justify-between py-2 cursor-pointer focus:bg-slate-50"
                >
                  <div className="flex items-center gap-2">
                    <FileImage className="h-4 w-4 text-slate-600 shrink-0" />
                    <div className="flex flex-col">
                      <span className="font-semibold text-xs text-slate-900">Enhanced (2x)</span>
                      <span className="text-[10px] text-slate-500">Crisp · Web & social</span>
                    </div>
                  </div>
                  <span className="text-[9px] font-bold bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded shrink-0">
                    2K
                  </span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => triggerPngExport(1)}
                  className="flex items-center justify-between py-2 cursor-pointer focus:bg-slate-50"
                >
                  <div className="flex items-center gap-2">
                    <FileImage className="h-4 w-4 text-slate-400 shrink-0" />
                    <div className="flex flex-col">
                      <span className="font-semibold text-xs text-slate-900">Normal (1x)</span>
                      <span className="text-[10px] text-slate-500">Standard resolution · Light size</span>
                    </div>
                  </div>
                  <span className="text-[9px] font-bold bg-slate-100 text-slate-500 px-1.5 py-0.5 rounded shrink-0">
                    1x
                  </span>
                </DropdownMenuItem>
              </DropdownMenuSubContent>
            </DropdownMenuSub>

            <DropdownMenuSub>
              <DropdownMenuSubTrigger className="flex items-center gap-2 px-2.5 py-2 text-xs font-medium cursor-pointer rounded-md hover:bg-slate-100">
                <ImageIcon className="h-4 w-4 text-amber-600" />
                <span>JPEG Image</span>
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="w-64 p-1.5 z-[110]">
                <div className="px-2 py-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                  JPEG Quality
                </div>
                <DropdownMenuItem
                  onClick={() => triggerJpegExport(4)}
                  className="flex items-center justify-between py-2 cursor-pointer focus:bg-amber-50"
                >
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-amber-600 shrink-0" />
                    <div className="flex flex-col">
                      <span className="font-semibold text-xs text-slate-900">Crystal Clear (4x)</span>
                      <span className="text-[10px] text-slate-500">Maximum clarity · Print-ready</span>
                    </div>
                  </div>
                  <span className="text-[9px] font-bold bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded shrink-0">
                    UHD
                  </span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => triggerJpegExport(3)}
                  className="flex items-center justify-between py-2 cursor-pointer focus:bg-blue-50"
                >
                  <div className="flex items-center gap-2">
                    <ImageIcon className="h-4 w-4 text-blue-600 shrink-0" />
                    <div className="flex flex-col">
                      <span className="font-semibold text-xs text-slate-900">High Quality (3x)</span>
                      <span className="text-[10px] text-slate-500">Very sharp · Presentations & 4K</span>
                    </div>
                  </div>
                  <span className="text-[9px] font-bold bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded shrink-0">
                    3K
                  </span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => triggerJpegExport(2)}
                  className="flex items-center justify-between py-2 cursor-pointer focus:bg-slate-50"
                >
                  <div className="flex items-center gap-2">
                    <ImageIcon className="h-4 w-4 text-slate-600 shrink-0" />
                    <div className="flex flex-col">
                      <span className="font-semibold text-xs text-slate-900">Enhanced (2x)</span>
                      <span className="text-[10px] text-slate-500">Crisp · Web & email</span>
                    </div>
                  </div>
                  <span className="text-[9px] font-bold bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded shrink-0">
                    2K
                  </span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => triggerJpegExport(1)}
                  className="flex items-center justify-between py-2 cursor-pointer focus:bg-slate-50"
                >
                  <div className="flex items-center gap-2">
                    <ImageIcon className="h-4 w-4 text-slate-400 shrink-0" />
                    <div className="flex flex-col">
                      <span className="font-semibold text-xs text-slate-900">Normal (1x)</span>
                      <span className="text-[10px] text-slate-500">Standard resolution · Small file</span>
                    </div>
                  </div>
                  <span className="text-[9px] font-bold bg-slate-100 text-slate-500 px-1.5 py-0.5 rounded shrink-0">
                    1x
                  </span>
                </DropdownMenuItem>
              </DropdownMenuSubContent>
            </DropdownMenuSub>

            <DropdownMenuSeparator className="my-1" />

            <DropdownMenuItem
              onClick={triggerHtmlExport}
              className="flex items-center gap-2 px-2.5 py-2 text-xs font-medium cursor-pointer rounded-md hover:bg-slate-100"
            >
              <FileCode className="h-4 w-4 text-emerald-600" />
              <span>
                {isTemplateView ? (activeFormat ? "Interactive HTML" : "HTML Template") : "Interactive HTML"}
              </span>
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={exports.handleExportCSV}
              className="flex items-center gap-2 px-2.5 py-2 text-xs font-medium cursor-pointer rounded-md hover:bg-slate-100"
            >
              <FileText className="h-4 w-4 text-slate-500" />
              <span>CSV Data</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Document Menu (Ellipsis) — Clean, non-duplicated document actions ONLY */}
        <DropdownMenu
          open={docMenuOpen}
          onOpenChange={(open) => {
            setDocMenuOpen(open)
            if (!open) setStateInfoOpen(false)
          }}
        >
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              disabled={!hasActiveWorkspaceData && activeApp !== "aichat"}
              className="h-8 w-8 flex-shrink-0 flex items-center justify-center rounded-lg text-white/90 hover:bg-white/15 hover:text-white transition-colors disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white/75"
              title="Document Actions"
              aria-label="Document Actions"
            >
              <Ellipsis className="h-4 w-4" strokeWidth={1.8} />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            className="w-60 p-1.5 z-[100] rounded-xl bg-white border border-slate-200 shadow-lg"
          >
            {/* Compact-screen Add / Convert / New Chat actions */}
            <div className="lg:hidden">
              {activeApp === "aichat" ? (
                <>
                  <DropdownMenuItem
                    onClick={onNewChatClick}
                    className="flex items-center gap-2.5 px-2.5 py-2 text-xs font-medium cursor-pointer rounded-lg text-slate-700 hover:bg-slate-50"
                  >
                    <SquarePen className="h-4 w-4 text-[#7B4CE8] shrink-0" strokeWidth={1.8} />
                    <span>New Chat</span>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator className="my-1 bg-slate-100" />
                </>
              ) : editorMode === "template" ? (
                <>
                  <div className="px-2 py-1 text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                    Workspace
                  </div>
                  <DropdownMenuItem
                    onClick={() => setNewTemplateChartOpen(true)}
                    className="flex items-center gap-2.5 px-2.5 py-2 text-xs font-medium cursor-pointer rounded-lg text-slate-700 hover:bg-slate-50"
                  >
                    <SquarePen className="h-4 w-4 text-[#7B4CE8] shrink-0" strokeWidth={1.8} />
                    <span>New Template Draft</span>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator className="my-1 bg-slate-100" />
                </>
              ) : (
                <>
                  <div className="px-2 py-1 text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                    Workspace
                  </div>
                  <DropdownMenuItem
                    onClick={() => {
                      const mode = useChartStore.getState().chartMode
                      window.dispatchEvent(new CustomEvent(mode === "grouped" ? "openNewGroupModal" : "openAddDatasetModal"))
                    }}
                    className="flex items-center gap-2.5 px-2.5 py-2 text-xs font-medium cursor-pointer rounded-lg text-slate-700 hover:bg-slate-50"
                  >
                    <SquarePen className="h-4 w-4 text-[#7B4CE8] shrink-0" strokeWidth={1.8} />
                    <span>Add Chart / Group</span>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator className="my-1 bg-slate-100" />
                </>
              )}
            </div>

            {/* Convert to Template inside Document Menu (always reachable on lg too) */}
            {editorMode === "chart" && hasActiveChart && (
              <>
                <DropdownMenuItem
                  onClick={() => setConvertModalOpen(true)}
                  className="flex items-center gap-2.5 px-2.5 py-2 text-xs font-medium cursor-pointer rounded-lg text-slate-700 hover:bg-violet-50 hover:text-[#5E35B8]"
                >
                  <LayoutTemplate className="h-4 w-4 text-[#7B4CE8] shrink-0" strokeWidth={1.8} />
                  <span>Convert to Template</span>
                </DropdownMenuItem>
                <DropdownMenuSeparator className="my-1 bg-slate-100" />
              </>
            )}

            {/* Share Link actions (Copy & Open buttons side by side) */}
            <div className="px-2 pt-1 pb-1.5 flex items-center justify-between gap-2">
              <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                Share Link
              </span>
              {!currentSnapshotId && (
                <span className="text-[10px] text-slate-400 font-normal">Save first</span>
              )}
            </div>
            <div className="grid grid-cols-2 gap-1.5 px-1 pb-1">
              <button
                type="button"
                disabled={isSharingLink || !currentSnapshotId}
                onClick={() => {
                  setDocMenuOpen(false)
                  onCopyShareLink()
                }}
                className="h-8 px-2 rounded-lg border border-slate-200/80 bg-slate-50/70 hover:bg-slate-100 hover:border-slate-300/80 text-slate-700 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-slate-50/70 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#7B4CE8]"
                title={!currentSnapshotId ? "Save chart first to share" : "Copy Share Link"}
              >
                <Copy className="h-3.5 w-3.5 text-slate-500 shrink-0" strokeWidth={1.8} />
                <span>Copy</span>
              </button>
              <button
                type="button"
                disabled={isSharingLink || !currentSnapshotId}
                onClick={() => {
                  setDocMenuOpen(false)
                  onOpenShareLink()
                }}
                className="h-8 px-2 rounded-lg border border-slate-200/80 bg-slate-50/70 hover:bg-slate-100 hover:border-slate-300/80 text-slate-700 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-slate-50/70 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#7B4CE8]"
                title={!currentSnapshotId ? "Save chart first to share" : "Open Share Link"}
              >
                <ExternalLink className="h-3.5 w-3.5 text-slate-500 shrink-0" strokeWidth={1.8} />
                <span>Open</span>
              </button>
            </div>

            {/* State Management (Snap & Reset in same row with toggleable Info) */}
            <DropdownMenuSeparator className="my-1.5 bg-slate-100" />
            <div className="px-2 pt-0.5 pb-1.5 flex items-center justify-between gap-2">
              <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                State Management
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  setStateInfoOpen((prev) => !prev)
                }}
                aria-expanded={stateInfoOpen}
                aria-label="What are Snap and Reset?"
                title="What are Snap and Reset?"
                className={cn(
                  "h-5 w-5 rounded-md flex items-center justify-center transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#7B4CE8]",
                  stateInfoOpen
                    ? "bg-violet-50 text-[#7B4CE8]"
                    : "text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                )}
              >
                <Info className="h-3.5 w-3.5" strokeWidth={1.8} />
              </button>
            </div>
            {stateInfoOpen && (
              <div className="mx-1 mb-1.5 p-2 rounded-lg bg-violet-50/60 border border-violet-200/60 text-[11px] leading-snug text-slate-600 space-y-1">
                <p>
                  <strong className="font-semibold text-slate-800">Snap:</strong> Saves the current chart state as a baseline snapshot.
                </p>
                <p>
                  <strong className="font-semibold text-slate-800">Reset:</strong> Restores the chart back to your last saved Snap baseline.
                </p>
              </div>
            )}
            <div className="grid grid-cols-2 gap-1.5 px-1 pb-1">
              <button
                type="button"
                disabled={!hasData}
                onClick={() => {
                  captureCurrentState("manual", null, "Manual Snapshot")
                  setDocMenuOpen(false)
                }}
                className="h-8 px-2 rounded-lg border border-slate-200/80 bg-slate-50/70 hover:bg-violet-50 hover:border-violet-200 hover:text-[#5E35B8] text-slate-700 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-slate-50/70 disabled:hover:border-slate-200/80 disabled:hover:text-slate-700 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#7B4CE8]"
                title="Save current state as baseline snapshot"
              >
                <Camera className="h-3.5 w-3.5 text-[#7B4CE8] shrink-0" strokeWidth={1.8} />
                <span>Snap</span>
              </button>
              <button
                type="button"
                disabled={!hasData || !hasSnap}
                onClick={() => {
                  const success = restoreSnapState()
                  if (!success) {
                    toast.error("Failed to restore snap state.")
                  }
                  setDocMenuOpen(false)
                }}
                className="h-8 px-2 rounded-lg border border-slate-200/80 bg-slate-50/70 hover:bg-amber-50 hover:border-amber-200 hover:text-amber-800 text-slate-700 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-slate-50/70 disabled:hover:border-slate-200/80 disabled:hover:text-slate-700 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#7B4CE8]"
                title={hasSnap ? "Restore saved baseline snapshot" : "No baseline snapshot saved yet"}
              >
                <RotateCcw className="h-3.5 w-3.5 text-amber-500 shrink-0" strokeWidth={1.8} />
                <span>Reset</span>
              </button>
            </div>

            {/* Admin-only Style Preset publishing */}
            {!isTemplateView && user?.is_admin && hasJSON && (
              <>
                <DropdownMenuSeparator className="my-1 bg-slate-100" />
                <DropdownMenuItem
                  onClick={() => setPublishDialogOpen(true)}
                  className="flex items-center gap-2.5 px-2.5 py-2 text-xs font-medium cursor-pointer rounded-lg hover:bg-emerald-50 text-emerald-700 focus:bg-emerald-50 focus:text-emerald-700"
                >
                  <Upload className="h-3.5 w-3.5 text-emerald-600 shrink-0" strokeWidth={1.8} />
                  <span>{editPresetId ? "Update Style Preset" : "Publish Style Preset"}</span>
                </DropdownMenuItem>
              </>
            )}

            <DropdownMenuSeparator className="my-1 bg-slate-100" />

            {/* Destructive Action — safely separated in Document Menu */}
            <DropdownMenuItem
              onClick={onClearClick}
              disabled={!hasActiveWorkspaceData}
              className="flex items-center gap-2.5 px-2.5 py-2 text-xs font-medium cursor-pointer rounded-lg text-red-600 hover:bg-red-50 focus:bg-red-50 focus:text-red-700"
            >
              <Trash2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
              <div className="flex flex-col">
                <span className="font-semibold">Clear Workspace</span>
                <span className="text-[10px] text-red-400 font-normal">Reset canvas and start new</span>
              </div>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
          </>
        )}

        {/* Profile Avatar & Settings */}
        <div className="flex items-center justify-center flex-shrink-0 pl-0.5">
          <SimpleProfileDropdown size="sm" onColorHeader />
        </div>
      </div>

      {/* Convert Chart to Template Modal (Phase 6) */}
      <ConvertToTemplateModal
        open={convertModalOpen}
        onOpenChange={setConvertModalOpen}
      />

      {/* New Template Draft Modal */}
      <NewTemplateChartModal
        open={newTemplateChartOpen}
        onOpenChange={setNewTemplateChartOpen}
        initialMode="create"
      />

      {/* Admin Style Preset Dialogs */}
      {user?.is_admin && hasJSON && (
        editPresetId ? (
          <UpdatePresetDialog
            open={publishDialogOpen}
            onOpenChange={setPublishDialogOpen}
            presetId={editPresetId}
            initialData={presetMetadata}
            isBuiltIn={isBuiltInPreset}
            onSuccess={(newDbId) => {
              const store = useChartStyleStore.getState()
              if (newDbId && isBuiltInPreset) {
                store.setEditPresetId(newDbId)
                store.setIsBuiltInPreset(false)
                window.history.replaceState(null, "", `/editor?editPresetId=${newDbId}`)
              }
              store.invalidateCache().catch(console.error)
              const idToFetch = newDbId || editPresetId
              dataService
                .getChartStylePreset(idToFetch)
                .then(res => {
                  if (res.data) {
                    store.setPresetMetadata({
                      name: res.data.name,
                      description: res.data.description || "",
                      category: res.data.category || "minimal",
                      tags: res.data.tags || [],
                      isOfficial: res.data.is_official || false,
                    })
                  }
                })
                .catch(console.error)
            }}
          />
        ) : (
          <PublishStyleDialog open={publishDialogOpen} onOpenChange={setPublishDialogOpen} />
        )
      )}
    </header>
  )
})
