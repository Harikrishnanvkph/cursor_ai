"use client"

import React, { useState, useMemo } from "react"
import { useStore } from "zustand"
import { useShallow } from "zustand/react/shallow"
import {
  Undo2,
  Redo2,
  Download,
  Ellipsis,
  ChevronDown,
  ArrowLeft,
  Clock,
  Check,
  Loader2,
  BarChart2,
  Layers,
  SquarePen,
  LayoutTemplate,
  Camera,
  RotateCcw,
  ScanSearch,
  Trash2,
  Upload,
  X,
  Palette,
  Database,
  ChevronRight,
  Copy,
  ExternalLink,
  Share2,
  Info,
} from "lucide-react"
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { WorkspaceAppSwitcher } from "@/components/shared/workspace-app-switcher"
import { ChartPreview } from "@/components/chart-preview"
import { ConfigPanel } from "@/components/config-panel"
import { HistoryDropdown } from "@/components/history-dropdown"
import { PanelErrorBoundary } from "@/components/ui/panel-error-boundary"
import { EditorWelcomeScreen } from "@/components/editor-welcome-screen"
import { TemplateWelcomeScreen } from "@/components/template-welcome-screen"
import { ChartBgColorPicker } from "@/components/chart-preview/chart-bg-color-picker"
import { ConvertToTemplateModal } from "@/components/dialogs/convert-to-template-modal"
import { NewTemplateChartModal } from "@/components/dialogs/new-template-chart-modal"
import { MobileStudioSheet } from "@/components/mobile/mobile-studio-sheet"
import { MobileExportSheet } from "@/components/mobile/mobile-export-sheet"
import { MobileChartTypeSheet } from "@/components/mobile/mobile-chart-type-sheet"
import { MobileCanvasMicroHud } from "@/components/mobile/mobile-canvas-micro-hud"
import { useChartStore } from "@/lib/chart-store"
import { useTemplateStore } from "@/lib/template-store"
import { useTemplateWorkspaceStore } from "@/lib/stores/template-workspace-store"
import { useFormatGalleryStore } from "@/lib/stores/format-gallery-store"
import { useChartStyleStore } from "@/lib/stores/chart-style-store"
import { useSnapStateStore } from "@/lib/stores/snap-state-store"
import { useLoupeStore } from "@/lib/stores/loupe-store"
import { useUIStore } from "@/lib/stores/ui-store"
import { useAuth } from "@/components/auth/AuthProvider"
import { cn } from "@/lib/utils"
import { toast } from "sonner"
import type { useZoomPan } from "@/lib/hooks/use-zoom-pan"
import type { useChartRename } from "@/lib/hooks/use-chart-rename"
import type { useChartExport } from "@/lib/hooks/use-chart-export"

const RAIL_SHORT_LABELS: Record<string, string> = {
  tpl_templates: "Templates",
  tpl_format_zones: "Zones",
  tpl_theme: "Theme",
  tpl_chart_zone: "Chart",
  tpl_decorations: "Graphics",
  tpl_background: "Bg",
  tpl_chart_general: "General",
  tpl_chart_data: "Data",
  tpl_chart_points: "Points",
  tpl_chart_styling: "Style",
  tpl_chart_axes: "Axes",
  tpl_chart_advanced: "More",
}

export interface MobileModernEditorProps {
  TABS: Array<{ id: string; label: string; icon: React.ComponentType<{ className?: string }> }>
  activeTab: string
  setActiveTab: (tab: string) => void
  mobilePanel: string | null
  setMobilePanel: (tab: string | null) => void
  templateSidebarView: "template" | "chart"
  openTemplateChartInspector: (tab?: string) => void
  exitTemplateChartInspector: (tab?: string) => void
  storeHydrated: boolean
  hasWorkspaceContent: boolean
  hasJSON: boolean
  hasData: boolean
  editorMode: "chart" | "template" | string
  chartType: string
  setChartType: (type: any) => void
  activeConfig: any
  renderedFormat: any
  currentTemplate: any
  originalCloudDimensions: any
  currentSnapshotId: string | null
  isSaving: boolean
  isSharingLink: boolean
  rename: ReturnType<typeof useChartRename>
  zoomPan: ReturnType<typeof useZoomPan>
  exports: ReturnType<typeof useChartExport>
  chartContainerRef: React.RefObject<HTMLDivElement | null>
  editPresetId: string | null
  isBuiltInPreset: boolean
  presetMetadata: any
  onOpenUpdatePresetDialog: () => void
  onExitPresetEditMode: () => void
  onSaveClick: () => void
  onClearClick: () => void
  onNewChart: () => void
  onCopyShareLink: () => void
  onOpenShareLink: () => void
  renderCenterAreaLoader: () => React.ReactNode
}

function getAspectLabel(width: number, height: number): string {
  const ratio = width / height
  if (Math.abs(ratio - 1) < 0.02) return "1:1"
  if (Math.abs(ratio - 16 / 9) < 0.02) return "16:9"
  if (Math.abs(ratio - 4 / 3) < 0.02) return "4:3"
  if (Math.abs(ratio - 3 / 2) < 0.02) return "3:2"
  if (Math.abs(ratio - 4 / 5) < 0.02) return "4:5"
  if (Math.abs(ratio - 9 / 16) < 0.02) return "9:16"
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b))
  const d = gcd(Math.round(width), Math.round(height)) || 1
  return `${Math.round(width / d)}:${Math.round(height / d)}`
}

function parseDimNum(val: any): number | null {
  if (typeof val === "number") return val
  if (typeof val === "string") {
    const parsed = parseInt(val, 10)
    if (!isNaN(parsed)) return parsed
  }
  return null
}

function formatShortChartType(type: string): string {
  switch (type) {
    case "bar": return "Bar"
    case "bar3d": return "3D Bar"
    case "horizontalBar": return "H-Bar"
    case "stackedBar": return "Stacked"
    case "line": return "Line"
    case "area": return "Area"
    case "pie": return "Pie"
    case "pie3d": return "3D Pie"
    case "doughnut": return "Doughnut"
    case "doughnut3d": return "3D Donut"
    case "polarArea": return "Polar"
    case "radar": return "Radar"
    case "scatter": return "Scatter"
    case "bubble": return "Bubble"
    case "waterfall": return "Waterfall"
    case "gauge": return "Gauge"
    default: return type ? type.charAt(0).toUpperCase() + type.slice(1) : "Chart"
  }
}

export function MobileModernEditor({
  TABS,
  activeTab,
  setActiveTab,
  mobilePanel,
  setMobilePanel,
  templateSidebarView,
  openTemplateChartInspector,
  exitTemplateChartInspector,
  storeHydrated,
  hasWorkspaceContent,
  hasJSON,
  hasData,
  editorMode,
  chartType,
  setChartType,
  activeConfig,
  renderedFormat,
  currentTemplate,
  originalCloudDimensions,
  currentSnapshotId,
  isSaving,
  isSharingLink,
  rename,
  zoomPan,
  exports,
  chartContainerRef,
  editPresetId,
  isBuiltInPreset,
  presetMetadata,
  onOpenUpdatePresetDialog,
  onExitPresetEditMode,
  onSaveClick,
  onClearClick,
  onNewChart,
  onCopyShareLink,
  onOpenShareLink,
  renderCenterAreaLoader,
}: MobileModernEditorProps) {
  const { user } = useAuth()
  const canvasBgType = useUIStore((s) => s.canvasBgType)
  const canvasBgColor = useUIStore((s) => s.canvasBgColor)

  const { undo: temporalUndo, redo: temporalRedo, pastStates, futureStates } = useStore(useChartStore.temporal)
  const canUndo = pastStates.length > 0
  const canRedo = futureStates.length > 0

  const { isLoupeActive, toggleLoupe } = useLoupeStore(
    useShallow((s) => ({
      isLoupeActive: s.isLoupeActive,
      toggleLoupe: s.toggleLoupe,
    }))
  )

  const { snapState, chartSnapState, templateDraftSnaps, captureCurrentState, restoreSnapState } =
    useSnapStateStore(
      useShallow((s) => ({
        snapState: s.snapState,
        chartSnapState: s.chartSnapState,
        templateDraftSnaps: s.templateDraftSnaps,
        captureCurrentState: s.captureCurrentState,
        restoreSnapState: s.restoreSnapState,
      }))
    )

  const {
    chartMode,
    chartData,
    activeDatasetIndex,
    setActiveDatasetIndex,
    groups,
    activeGroupId,
    setActiveGroupId,
  } = useChartStore(
    useShallow((s) => ({
      chartMode: s.chartMode,
      chartData: s.chartData,
      activeDatasetIndex: s.activeDatasetIndex,
      setActiveDatasetIndex: s.setActiveDatasetIndex,
      groups: s.groups,
      activeGroupId: s.activeGroupId,
      setActiveGroupId: s.setActiveGroupId,
    }))
  )

  const { drafts: templateDrafts, activeDraftId: activeTemplateDraftId, setActiveDraft: setActiveTemplateDraft } =
    useTemplateWorkspaceStore(
      useShallow((s) => ({
        drafts: s.drafts,
        activeDraftId: s.activeDraftId,
        setActiveDraft: s.setActiveDraft,
      }))
    )

  const [docSheetOpen, setDocSheetOpen] = useState(false)
  const [exportSheetOpen, setExportSheetOpen] = useState(false)
  const [moreSheetOpen, setMoreSheetOpen] = useState(false)
  const [recentsSheetOpen, setRecentsSheetOpen] = useState(false)
  const [chartTypeSheetOpen, setChartTypeSheetOpen] = useState(false)
  const [convertModalOpen, setConvertModalOpen] = useState(false)
  const [newTemplateChartOpen, setNewTemplateChartOpen] = useState(false)
  const [showStateInfo, setShowStateInfo] = useState(false)

  const isTemplateMode = editorMode === "template"
  const hasSnap = isTemplateMode
    ? Boolean(activeTemplateDraftId && templateDraftSnaps[activeTemplateDraftId])
    : Boolean(chartSnapState || snapState)

  const dimsMeta = useMemo(() => {
    let w = 800
    let h = 600
    if (isTemplateMode) {
      if (renderedFormat?.skeleton?.dimensions) {
        w = renderedFormat.skeleton.dimensions.width || 800
        h = renderedFormat.skeleton.dimensions.height || 600
      } else {
        const tpl = currentTemplate || useTemplateStore.getState().templateInBackground
        if (tpl) {
          w = tpl.width
          h = tpl.height
        }
      }
    } else {
      w = parseDimNum(activeConfig?.width) || (originalCloudDimensions ? parseDimNum(originalCloudDimensions.width) : null) || 800
      h = parseDimNum(activeConfig?.height) || (originalCloudDimensions ? parseDimNum(originalCloudDimensions.height) : null) || 600
    }
    return { w, h, aspect: getAspectLabel(w, h) }
  }, [isTemplateMode, renderedFormat, currentTemplate, activeConfig, originalCloudDimensions])

  const openPanel = (tabId: string) => {
    setMobilePanel(tabId)
    setActiveTab(tabId)
  }

  const handleDockTabClick = (tabId: string) => {
    if (tabId === "templates") {
      const templateStore = useTemplateStore.getState()
      templateStore.setGenerateMode("format")
      templateStore.performEditorModeChange("template")
      exitTemplateChartInspector("tpl_templates")
      openPanel("tpl_templates")
      return
    }
    if (tabId === "tpl_chart_zone") {
      openTemplateChartInspector("tpl_chart_data")
      openPanel("tpl_chart_data")
      return
    }
    // 1-tap toggle off if already open
    if (mobilePanel === tabId) {
      setMobilePanel(null)
      return
    }
    openPanel(tabId)
  }

  const handleModeSwitch = (target: "chart" | "template") => {
    const templateStore = useTemplateStore.getState()
    if (target === "chart") {
      templateStore.setGenerateMode("chart")
      templateStore.setEditorMode("chart")
      setMobilePanel(null)
    } else {
      templateStore.setGenerateMode("format")
      templateStore.performEditorModeChange("template")
      setMobilePanel(null)
    }
  }

  // Contextual Dataset / Group / Template Draft switcher rendered inside MobileStudioSheet headerExtra
  const renderContextualSwitcher = () => {
    const datasets = chartData?.datasets || []

    if (isTemplateMode) {
      if (templateSidebarView !== "chart" || mobilePanel === "tpl_chart_data" || templateDrafts.length <= 1) {
        return null
      }
      const activeDraft = templateDrafts.find((d) => d.id === activeTemplateDraftId) || null
      if (!activeDraft) return null
      return (
        <div className="px-3.5 py-2 bg-violet-50/50 border-b border-violet-200/60 flex items-center gap-2">
          <span className="text-[11px] font-semibold text-[#7B4CE8] shrink-0">Draft</span>
          <Select value={activeDraft.id} onValueChange={(val) => setActiveTemplateDraft(val)}>
            <SelectTrigger className="h-8 text-xs font-medium text-slate-800 bg-white border-violet-200/80 rounded-lg flex-1 min-w-0">
              <SelectValue placeholder="Select draft" />
            </SelectTrigger>
            <SelectContent className="z-[130]">
              {templateDrafts.map((d) => (
                <SelectItem key={d.id} value={d.id} className="text-xs">
                  {d.title} · {d.template.baseFormatName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )
    }

    if (mobilePanel === "datasets_slices") return null

    if (chartMode === "single" && datasets.length > 1) {
      return (
        <div className="px-3.5 py-2 bg-slate-50/70 border-b border-slate-100 flex items-center gap-2">
          <Database className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <span className="text-xs font-semibold text-slate-600 shrink-0">Dataset</span>
          <Select
            value={activeDatasetIndex.toString()}
            onValueChange={(val) => setActiveDatasetIndex(parseInt(val, 10))}
          >
            <SelectTrigger className="h-8 text-xs font-medium text-slate-800 bg-white border-slate-200/80 rounded-lg flex-1 min-w-0">
              <SelectValue placeholder="Select dataset" />
            </SelectTrigger>
            <SelectContent className="z-[130]">
              {datasets.map((ds: any, i: number) => (
                <SelectItem key={i} value={i.toString()} className="text-xs">
                  {ds.sourceTitle || ds.label || `Dataset ${i + 1}`}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )
    }

    if (chartMode === "grouped" && groups.length > 1) {
      return (
        <div className="px-3.5 py-2 bg-slate-50/70 border-b border-slate-100 flex items-center gap-2">
          <Layers className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <span className="text-xs font-semibold text-slate-600 shrink-0">Group</span>
          <Select value={activeGroupId} onValueChange={setActiveGroupId}>
            <SelectTrigger className="h-8 text-xs font-medium text-slate-800 bg-white border-slate-200/80 rounded-lg flex-1 min-w-0">
              <SelectValue placeholder="Select group" />
            </SelectTrigger>
            <SelectContent className="z-[130]">
              {groups.map((group) => (
                <SelectItem key={group.id} value={group.id} className="text-xs">
                  {group.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )
    }

    return null
  }

  const activeTabMeta = TABS.find((t) => t.id === mobilePanel)

  return (
    <div className="fixed inset-0 h-dvh-screen w-full bg-white text-slate-900 flex flex-col overflow-hidden font-sans antialiased">
      {/* ── Minimal 48px Light Studio Header ── */}
      <header className="h-12 min-h-[48px] px-2.5 border-b border-slate-200/70 bg-white flex items-center justify-between gap-1.5 shrink-0 z-30 pt-safe">
        {/* Left: Workspace App Switcher */}
        <WorkspaceAppSwitcher
          activeApp="editor"
          variant="light"
          onOpenRecents={() => setRecentsSheetOpen(true)}
          showProfile
        />

        {/* Center: Tappable Document Pill (or Chart/Template mode toggle when empty) */}
        {hasWorkspaceContent ? (
          <button
            type="button"
            onClick={() => setDocSheetOpen(true)}
            className="h-8 px-2.5 max-w-[44vw] rounded-lg bg-slate-100/80 hover:bg-slate-200/60 flex items-center gap-1.5 min-w-0 transition-colors cursor-pointer"
            title="Document title, mode & chart type"
          >
            <span className="text-xs font-semibold text-slate-800 truncate min-w-0">
              {rename.chartTitle || "Untitled"}
            </span>
            <span className="hidden xs:inline text-[10px] font-medium px-1.5 py-0.5 rounded bg-white text-[#7B4CE8] border border-violet-200/70 shrink-0 leading-none">
              {isTemplateMode ? "Template" : formatShortChartType(chartType)}
            </span>
            <ChevronDown className="w-3 h-3 text-slate-500 shrink-0" />
          </button>
        ) : (
          <div className="flex items-center p-[3px] rounded-full bg-slate-100 border border-slate-200/70 shrink-0">
            <button
              type="button"
              onClick={() => handleModeSwitch("chart")}
              className={cn(
                "h-7 px-3 rounded-full text-xs font-semibold transition-colors cursor-pointer",
                editorMode === "chart"
                  ? "bg-white text-[#7B4CE8] shadow-2xs"
                  : "text-slate-600"
              )}
            >
              Chart
            </button>
            <button
              type="button"
              onClick={() => handleModeSwitch("template")}
              className={cn(
                "h-7 px-3 rounded-full text-xs font-semibold transition-colors cursor-pointer",
                editorMode === "template"
                  ? "bg-white text-[#7B4CE8] shadow-2xs"
                  : "text-slate-600"
              )}
            >
              Template
            </button>
          </div>
        )}

        {/* Right: Export & More (···) */}
        <div className="flex items-center gap-1 shrink-0">
          {hasWorkspaceContent && (
            <>
              <button
                type="button"
                onClick={() => setExportSheetOpen(true)}
                className="h-8 px-2.5 rounded-lg bg-[#7B4CE8] hover:bg-[#6A3CD8] text-white text-xs font-semibold flex items-center gap-1 shadow-2xs transition-colors cursor-pointer"
                title="Save, Share & Export"
                aria-label="Save, Share & Export"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden xs:inline">Export</span>
              </button>
              <button
                type="button"
                onClick={() => setMoreSheetOpen(true)}
                className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                title="More Actions"
                aria-label="More Actions"
              >
                <Ellipsis className="w-4 h-4" strokeWidth={1.9} />
              </button>
            </>
          )}
        </div>
      </header>

      {/* Compact Preset Editing Banner (when editPresetId is active) */}
      {editPresetId && (
        <div className="px-3 py-1.5 bg-violet-950 text-white flex items-center justify-between gap-2 shrink-0 z-20">
          <div className="flex items-center gap-1.5 min-w-0">
            <Palette className="w-3.5 h-3.5 text-violet-300 shrink-0" />
            <span className="text-[11px] font-medium truncate">
              Preset: <strong>{presetMetadata?.name || editPresetId}</strong>
              {isBuiltInPreset ? " (Clone)" : ""}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onOpenUpdatePresetDialog}
              className="h-6 px-2 rounded-md bg-violet-600 hover:bg-violet-500 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
            >
              <Upload className="w-3 h-3" />
              <span>Save</span>
            </button>
            <button
              type="button"
              onClick={onExitPresetEditMode}
              className="h-6 w-6 rounded-md hover:bg-violet-800/60 flex items-center justify-center cursor-pointer"
              title="Exit Preset Mode"
              aria-label="Exit Preset Mode"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* ── Main Workspace: Live Canvas + In-Flow Split Studio Sheet ── */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-[#F8FAFC]">
        {/* Upper Slot: Live Canvas / Welcome Screen */}
        <div
          className="flex-1 min-h-0 relative flex flex-col overflow-hidden"
          style={
            hasWorkspaceContent
              ? {
                  backgroundColor: canvasBgType === "transparent" ? "transparent" : canvasBgColor,
                  backgroundImage:
                    canvasBgType === "transparent"
                      ? "linear-gradient(45deg, #f1f5f9 25%, transparent 25%), linear-gradient(-45deg, #f1f5f9 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #f1f5f9 75%), linear-gradient(-45deg, transparent 75%, #f1f5f9 75%)"
                      : undefined,
                  backgroundSize: canvasBgType === "transparent" ? "20px 20px" : undefined,
                  backgroundPosition:
                    canvasBgType === "transparent" ? "0 0, 0 10px, 10px -10px, -10px 0px" : undefined,
                }
              : undefined
          }
        >
          {!storeHydrated ? (
            renderCenterAreaLoader()
          ) : hasWorkspaceContent ? (
            <>
              <PanelErrorBoundary panelName="Chart Preview">
                <ChartPreview
                  hideToolbar={true}
                  externalZoomPan={zoomPan}
                  externalContainerRef={chartContainerRef}
                  activeTab={mobilePanel || activeTab}
                  onTabChange={(tab) => openPanel(tab)}
                  onNewChart={onNewChart}
                />
              </PanelErrorBoundary>
              <MobileCanvasMicroHud
                chartContainerRef={chartContainerRef}
                zoomPan={zoomPan}
                hidden={Boolean(mobilePanel)}
                hideStyles={true}
              />
            </>
          ) : isTemplateMode ? (
            <TemplateWelcomeScreen />
          ) : (
            <EditorWelcomeScreen
              onDatasetClick={() => openPanel("datasets_slices")}
              size="compact"
            />
          )}
        </div>

        {/* Lower Slot: Non-Modal Split/Peek Settings Sheet */}
        <MobileStudioSheet
          open={Boolean(mobilePanel)}
          onClose={() => setMobilePanel(null)}
          title={activeTabMeta?.label || "Settings"}
          icon={activeTabMeta?.icon}
          headerExtra={renderContextualSwitcher()}
        >
          <PanelErrorBoundary panelName="Configuration Panel">
            <ConfigPanel
              hideHeader
              className="border-l-0 shadow-none"
              activeTab={mobilePanel || activeTab}
              onTabChange={(tab) => openPanel(tab)}
              onNewChart={onNewChart}
              onSaveClick={onSaveClick}
            />
          </PanelErrorBoundary>
        </MobileStudioSheet>
      </div>

      {/* ── Refined Bottom Category Dock ── */}
      <nav
        aria-label="Editor tools"
        className="h-14 min-h-[56px] pb-safe bg-white border-t border-slate-200/80 flex items-center overflow-x-auto no-scrollbar shrink-0 z-30 px-1.5 gap-1"
      >
        {isTemplateMode && templateSidebarView === "chart" && (
          <button
            type="button"
            onClick={() => {
              exitTemplateChartInspector("tpl_templates")
              openPanel("tpl_templates")
            }}
            className="shrink-0 flex flex-col items-center justify-center px-2.5 py-1.5 min-w-[60px] rounded-xl text-[#7B4CE8] bg-violet-50 font-semibold cursor-pointer"
            title="Back to Template Tools"
          >
            <ArrowLeft className="w-[18px] h-[18px] mb-0.5" strokeWidth={2} />
            <span className="text-[11px] leading-tight whitespace-nowrap">Template</span>
          </button>
        )}

        {TABS.map((tab) => {
          const Icon = tab.icon
          const active = mobilePanel === tab.id
          const shortLabel = RAIL_SHORT_LABELS[tab.id] || tab.label
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleDockTabClick(tab.id)}
              className={cn(
                "grow shrink-0 flex flex-col items-center justify-center px-2 py-1.5 min-w-[54px] rounded-xl transition-colors cursor-pointer",
                active
                  ? "bg-violet-50 text-[#7B4CE8] font-semibold"
                  : "text-slate-500 hover:bg-slate-50 hover:text-slate-800 font-medium"
              )}
            >
              <Icon className="w-[18px] h-[18px] mb-0.5 shrink-0" />
              <span className="text-[11px] leading-tight whitespace-nowrap">{shortLabel}</span>
            </button>
          )
        })}
      </nav>

      {/* ── Sheets ── */}

      {/* 1. Document Title, Mode & Type Sheet */}
      <Sheet open={docSheetOpen} onOpenChange={setDocSheetOpen}>
        <SheetContent
          side="bottom"
          onOpenAutoFocus={(e) => e.preventDefault()}
          className="rounded-t-2xl max-h-[82dvh] overflow-y-auto overflow-x-hidden p-4 pb-safe bg-white border-t border-slate-200 z-[110] font-sans w-full max-w-2xl mx-auto"
        >
          <SheetHeader className="text-left pr-8 pb-3 border-b border-slate-100 space-y-1">
            <SheetTitle className="text-sm font-semibold text-slate-900">
              Document Settings
            </SheetTitle>
            <SheetDescription asChild>
              <div>
                <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-[11px] font-medium text-slate-600 tabular-nums">
                  {dimsMeta.aspect} · {dimsMeta.w} × {dimsMeta.h} px
                </span>
              </div>
            </SheetDescription>
          </SheetHeader>

          <div className="pt-4 space-y-4">
            {/* Inline Title Rename (unified container prevents mobile overflow) */}
            {rename.canEditTitle && (
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Title
                </label>
                <div className="flex items-center gap-1.5 h-10 w-full rounded-xl border border-slate-200/90 bg-slate-50/70 focus-within:bg-white focus-within:border-[#7B4CE8] focus-within:ring-2 focus-within:ring-[#7B4CE8]/15 px-3 pr-1.5 transition-colors overflow-hidden">
                  <input
                    type="text"
                    value={rename.isRenaming ? rename.renameValue : rename.chartTitle}
                    onFocus={() => {
                      if (!rename.isRenaming) rename.handleStartRename()
                    }}
                    onChange={(e) => rename.setRenameValue(e.target.value)}
                    onKeyDown={rename.handleRenameKeyDown}
                    placeholder="Untitled Chart"
                    className="mobile-input-no-zoom flex-1 min-w-0 w-full bg-transparent text-slate-900 font-medium placeholder:text-slate-400 focus:outline-none truncate"
                    disabled={rename.isSavingRename}
                  />
                  {rename.isRenaming && (
                    <button
                      type="button"
                      onClick={rename.handleSaveRename}
                      disabled={rename.isSavingRename}
                      className="shrink-0 h-7 px-2.5 rounded-lg bg-[#7B4CE8] hover:bg-[#6A3CD8] text-white text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-60"
                    >
                      {rename.isSavingRename ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Check className="w-3 h-3" strokeWidth={2.4} />
                      )}
                      <span>Save</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Mode Segmented Toggle */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Editor Mode
              </label>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100/90 border border-slate-200/60">
                <button
                  type="button"
                  disabled={!hasData}
                  onClick={() => handleModeSwitch("chart")}
                  className={cn(
                    "h-9 rounded-lg text-xs font-semibold transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed",
                    editorMode === "chart"
                      ? "bg-white text-[#7B4CE8] shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  )}
                >
                  Chart
                </button>
                <button
                  type="button"
                  disabled={!hasData}
                  onClick={() => handleModeSwitch("template")}
                  className={cn(
                    "h-9 rounded-lg text-xs font-semibold transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed",
                    editorMode === "template"
                      ? "bg-white text-[#7B4CE8] shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  )}
                >
                  Template
                </button>
              </div>
            </div>

            {/* Grouped Document Actions */}
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-1.5 space-y-1">
              <button
                type="button"
                disabled={!hasData}
                onClick={() => {
                  setDocSheetOpen(false)
                  setChartTypeSheetOpen(true)
                }}
                className="w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg border border-slate-200/60 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <span className="w-7 h-7 rounded-lg bg-violet-50 text-[#7B4CE8] flex items-center justify-center shrink-0">
                    <BarChart2 className="w-3.5 h-3.5" />
                  </span>
                  <span className="truncate">Chart Type</span>
                </span>
                <span className="flex items-center gap-1.5 shrink-0">
                  <span className="px-2 py-0.5 rounded-md bg-slate-100 text-[11px] font-medium text-slate-600">
                    {formatShortChartType(chartType)}
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                </span>
              </button>

              {editorMode === "chart" && hasData && (
                <button
                  type="button"
                  onClick={() => {
                    setDocSheetOpen(false)
                    setConvertModalOpen(true)
                  }}
                  className="w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg border border-slate-200/60 bg-white hover:bg-violet-50/50 text-left transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span className="w-7 h-7 rounded-lg bg-violet-50 text-[#7B4CE8] flex items-center justify-center shrink-0">
                      <LayoutTemplate className="w-3.5 h-3.5" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-xs font-semibold text-slate-800 leading-tight truncate">
                        Convert to Template
                      </span>
                      <span className="block text-[11px] font-normal text-slate-500 leading-tight mt-0.5 truncate">
                        Place chart in a layout
                      </span>
                    </span>
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </button>
              )}
            </div>
          </div>
        </SheetContent>
      </Sheet>

      {/* 2. More Studio Actions Sheet (···) */}
      <Sheet open={moreSheetOpen} onOpenChange={setMoreSheetOpen}>
        <SheetContent
          side="bottom"
          className="rounded-t-2xl max-h-[85dvh] overflow-y-auto p-4 pb-safe bg-white border-t border-slate-200 z-[110] font-sans w-full max-w-2xl mx-auto"
        >
          <SheetHeader className="text-left pb-3 border-b border-slate-100">
            <SheetTitle className="text-sm font-semibold text-slate-900">
              Studio Actions
            </SheetTitle>
            <SheetDescription className="sr-only">
              Additional canvas and document controls
            </SheetDescription>
          </SheetHeader>

          <div className="pt-3.5 space-y-4">
            {/* 1. History & Chart Styles */}
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100/90 border border-slate-200/60">
                <button
                  type="button"
                  disabled={!hasData || !canUndo}
                  onClick={() => temporalUndo()}
                  className={cn(
                    "h-9 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all",
                    hasData && canUndo
                      ? "bg-white text-slate-800 shadow-2xs hover:bg-slate-50 cursor-pointer"
                      : "text-slate-400 cursor-not-allowed"
                  )}
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  <span>Undo</span>
                </button>
                <button
                  type="button"
                  disabled={!hasData || !canRedo}
                  onClick={() => temporalRedo()}
                  className={cn(
                    "h-9 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all",
                    hasData && canRedo
                      ? "bg-white text-slate-800 shadow-2xs hover:bg-slate-50 cursor-pointer"
                      : "text-slate-400 cursor-not-allowed"
                  )}
                >
                  <Redo2 className="w-3.5 h-3.5" />
                  <span>Redo</span>
                </button>
              </div>

              {(!isTemplateMode || Boolean(activeTemplateDraftId)) && (
                <button
                  type="button"
                  onClick={() => {
                    setMoreSheetOpen(false)
                    useChartStyleStore.getState().toggleGallery()
                  }}
                  className="w-full px-3 py-2.5 rounded-xl border border-violet-200/80 bg-violet-50/70 hover:bg-violet-100/70 flex items-center gap-3 cursor-pointer transition-colors text-left"
                >
                  <span className="w-8 h-8 rounded-lg bg-[#7B4CE8] text-white flex items-center justify-center shrink-0 shadow-2xs">
                    <Palette className="w-4 h-4" />
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-xs font-semibold text-slate-900 leading-tight">
                      Chart Styles Gallery
                    </span>
                    <span className="block text-[11px] text-slate-500 leading-tight mt-0.5">
                      Browse curated visual presets
                    </span>
                  </span>
                  <ChevronRight className="w-4 h-4 text-[#7B4CE8]/70 shrink-0" />
                </button>
              )}
            </div>

            {/* 2. Workspace & Canvas */}
            <div className="space-y-1.5">
              <div className="px-0.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Workspace &amp; Canvas
                </span>
              </div>
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-2 space-y-2">
                {isTemplateMode ? (
                  <button
                    type="button"
                    onClick={() => {
                      setMoreSheetOpen(false)
                      setNewTemplateChartOpen(true)
                    }}
                    className="w-full h-10 px-3 rounded-lg border border-slate-200/70 bg-white hover:bg-violet-50/60 text-xs font-semibold text-slate-800 flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <SquarePen className="w-4 h-4 text-[#7B4CE8]" />
                    <span>New Template Draft</span>
                  </button>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setMoreSheetOpen(false)
                        window.dispatchEvent(new CustomEvent("openAddDatasetModal"))
                      }}
                      className="h-10 rounded-lg border border-slate-200/70 bg-white hover:bg-violet-50/60 text-xs font-semibold text-slate-800 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <BarChart2 className="w-3.5 h-3.5 text-[#7B4CE8]" />
                      <span>Add Dataset</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMoreSheetOpen(false)
                        window.dispatchEvent(new CustomEvent("openNewGroupModal"))
                      }}
                      className="h-10 rounded-lg border border-slate-200/70 bg-white hover:bg-violet-50/60 text-xs font-semibold text-slate-800 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Layers className="w-3.5 h-3.5 text-[#7B4CE8]" />
                      <span>New Group</span>
                    </button>
                  </div>
                )}

                <div className="rounded-lg border border-slate-200/70 bg-white overflow-hidden divide-y divide-slate-100">
                  <div className="p-0.5">
                    <ChartBgColorPicker variant="dropdown-item" />
                  </div>
                  <button
                    type="button"
                    disabled={!hasData}
                    onClick={() => {
                      toggleLoupe()
                      setMoreSheetOpen(false)
                    }}
                    className="w-full flex items-center justify-between px-3 py-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <ScanSearch className="w-4 h-4 text-[#7B4CE8] shrink-0" />
                      <span>Loupe View</span>
                    </span>
                    <span
                      className={cn(
                        "text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase tracking-wide",
                        isLoupeActive
                          ? "bg-violet-100 text-[#5E35B8]"
                          : "bg-slate-100 text-slate-500"
                      )}
                    >
                      {isLoupeActive ? "ON" : "OFF"}
                    </span>
                  </button>
                </div>
              </div>
            </div>

            {/* 3. Share Link */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between px-0.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <Share2 className="w-3 h-3" />
                  <span>Share Link</span>
                </span>
                {!currentSnapshotId && (
                  <span className="text-[11px] text-slate-400">Save to cloud first</span>
                )}
              </div>
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-2 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={!currentSnapshotId || isSharingLink}
                  onClick={() => {
                    setMoreSheetOpen(false)
                    onCopyShareLink()
                  }}
                  className="h-10 rounded-lg border border-slate-200/70 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center justify-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  {isSharingLink ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-slate-500" />
                  )}
                  <span>Copy Link</span>
                </button>
                <button
                  type="button"
                  disabled={!currentSnapshotId || isSharingLink}
                  onClick={() => {
                    setMoreSheetOpen(false)
                    onOpenShareLink()
                  }}
                  className="h-10 rounded-lg border border-slate-200/70 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center justify-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-slate-500" />
                  <span>Open Share</span>
                </button>
              </div>
            </div>

            {/* 4. State Management */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between px-0.5">
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    State Management
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowStateInfo((v) => !v)}
                    aria-label="About State Management"
                    aria-expanded={showStateInfo}
                    className={cn(
                      "w-5 h-5 rounded-full flex items-center justify-center transition-colors cursor-pointer",
                      showStateInfo
                        ? "bg-violet-100 text-[#7B4CE8]"
                        : "text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                    )}
                  >
                    <Info className="w-3.5 h-3.5" />
                  </button>
                </div>
                {hasSnap && (
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/70">
                    Saved
                  </span>
                )}
              </div>

              {showStateInfo && (
                <div className="rounded-lg bg-violet-50/70 border border-violet-200/70 px-3 py-2 text-[11px] leading-relaxed text-slate-600">
                  <strong className="font-semibold text-slate-800">Snap State</strong> saves a local checkpoint of your current chart so you can experiment freely and restore it anytime with <strong className="font-semibold text-slate-800">Reset State</strong>.
                </div>
              )}

              <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-2 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={!hasData}
                  onClick={() => {
                    captureCurrentState("manual", null, "Manual Snapshot")
                    setMoreSheetOpen(false)
                  }}
                  className="h-10 rounded-lg border border-slate-200/70 bg-white hover:bg-violet-50/60 text-xs font-semibold text-slate-700 flex items-center justify-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5 text-[#7B4CE8]" />
                  <span>Snap State</span>
                </button>
                <button
                  type="button"
                  disabled={!hasData || !hasSnap}
                  onClick={() => {
                    const ok = restoreSnapState()
                    if (!ok) toast.error("Failed to restore snap state.")
                    setMoreSheetOpen(false)
                  }}
                  className="h-10 rounded-lg border border-slate-200/70 bg-white hover:bg-amber-50/70 text-xs font-semibold text-slate-700 flex items-center justify-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-amber-600" />
                  <span>Reset State</span>
                </button>
              </div>
            </div>

            {/* 5. Admin Preset Save */}
            {!isTemplateMode && user?.is_admin && hasJSON && (
              <button
                type="button"
                onClick={() => {
                  setMoreSheetOpen(false)
                  onOpenUpdatePresetDialog()
                }}
                className="w-full h-10 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100/70 text-emerald-700 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{editPresetId ? "Update Style Preset" : "Publish Style Preset"}</span>
              </button>
            )}

            {/* 6. Danger Action */}
            <div className="border-t border-slate-100 pt-2">
              <button
                type="button"
                onClick={() => {
                  setMoreSheetOpen(false)
                  onClearClick()
                }}
                className="w-full h-10 rounded-xl text-rose-600 hover:bg-rose-50 text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>Clear Workspace</span>
              </button>
            </div>
          </div>
        </SheetContent>
      </Sheet>

      {/* 3. Recents Sheet */}
      <Sheet open={recentsSheetOpen} onOpenChange={setRecentsSheetOpen}>
        <SheetContent
          side="bottom"
          className="rounded-t-2xl h-[80dvh] flex flex-col p-0 pb-safe bg-white border-t border-slate-200 z-[110] font-sans w-full max-w-2xl mx-auto"
        >
          <SheetHeader className="text-left px-4 pt-4 pb-2 border-b border-slate-100 shrink-0">
            <SheetTitle className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#7B4CE8]" />
              <span>Recent Charts &amp; History</span>
            </SheetTitle>
            <SheetDescription className="sr-only">
              Restore a saved chart or conversation
            </SheetDescription>
          </SheetHeader>
          <div className="flex-1 min-h-0 overflow-hidden">
            <HistoryDropdown
              variant="sidebar"
              onConversationRestored={() => setRecentsSheetOpen(false)}
            />
          </div>
        </SheetContent>
      </Sheet>

      {/* 4. Unified Save, Share & Export Sheet */}
      <MobileExportSheet
        open={exportSheetOpen}
        onOpenChange={setExportSheetOpen}
        hasData={hasWorkspaceContent}
        editorMode={editorMode}
        isSaving={isSaving}
        isSharingLink={isSharingLink}
        currentSnapshotId={currentSnapshotId}
        onSaveClick={onSaveClick}
        onCopyShareLink={onCopyShareLink}
        onOpenShareLink={onOpenShareLink}
        exports={exports}
      />

      {/* 5. Touch Chart Type Sheet */}
      <MobileChartTypeSheet
        open={chartTypeSheetOpen}
        onOpenChange={setChartTypeSheetOpen}
        value={chartType}
        onChange={(val) => setChartType(val as any)}
      />

      <ConvertToTemplateModal open={convertModalOpen} onOpenChange={setConvertModalOpen} />
      <NewTemplateChartModal
        open={newTemplateChartOpen}
        onOpenChange={setNewTemplateChartOpen}
        initialMode="create"
      />
    </div>
  )
}
