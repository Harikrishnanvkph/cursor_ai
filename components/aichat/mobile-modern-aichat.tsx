"use client"

import React, { useState, useMemo, useRef, useEffect, useCallback } from "react"
import dynamic from "next/dynamic"
import { useStore } from "zustand"
import { useShallow } from "zustand/react/shallow"
import { useRouter } from "next/navigation"
import {
  SquarePen,
  Ellipsis,
  ArrowLeft,
  Maximize2,
  ArrowUp,
  Square,
  Sparkles,
  BarChart2,
  ChartColumn,
  LayoutGrid,
  LayoutTemplate,
  Ruler,
  Zap,
  Globe,
  Compass,
  Check,
  ImageIcon,
  Palette,
  SlidersHorizontal,
  Download,
  Pencil,
  Loader2,
  Edit3,
  Trash2,
  X,
  ArrowUpRight,
  ChevronRight,
  ChevronDown,
  Copy,
  ExternalLink,
  Share2,
  Undo2,
  Redo2,
  ScanSearch,
} from "lucide-react"
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet"
import { MobileNavDrawer } from "@/components/mobile/mobile-nav-drawer"
import { ConfigSidebar } from "@/components/config-sidebar"
import { ChartPreview } from "@/components/chart-preview"
import { ChatWindow } from "@/components/aichat/chat-window"
import { SaveChartDialog } from "@/components/ui/save-chart-dialog"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { ClearChartDialog } from "@/components/dialogs/clear-chart-dialog"
import { UpgradeProDialog } from "@/components/dialogs/upgrade-pro-dialog"
import { ModeChangeConfirmDialog } from "@/components/dialogs/mode-change-confirm-dialog"
import { MobileStudioSheet } from "@/components/mobile/mobile-studio-sheet"
import { MobileExportSheet } from "@/components/mobile/mobile-export-sheet"
import { MobileChartTypeSheet } from "@/components/mobile/mobile-chart-type-sheet"
import { MobileCanvasMicroHud } from "@/components/mobile/mobile-canvas-micro-hud"
import { useChartStore } from "@/lib/chart-store"
import { useChatStore } from "@/lib/chat-store"
import { useTemplateStore } from "@/lib/template-store"
import { useTemplateWorkspaceStore } from "@/lib/stores/template-workspace-store"
import { useFormatGalleryStore } from "@/lib/stores/format-gallery-store"
import { useChartStyleStore } from "@/lib/stores/chart-style-store"
import { useLoupeStore } from "@/lib/stores/loupe-store"
import { useUIStore } from "@/lib/stores/ui-store"
import { ChartBgColorPicker } from "@/components/chart-preview/chart-bg-color-picker"
import { PanelErrorBoundary } from "@/components/ui/panel-error-boundary"
import { useChartRename } from "@/lib/hooks/use-chart-rename"
import { useChartExport } from "@/lib/hooks/use-chart-export"
import { useZoomPan } from "@/lib/hooks/use-zoom-pan"
import { dataService } from "@/lib/data-service"
import { cn } from "@/lib/utils"
import { toast } from "sonner"
import {
  parseDim,
  getAspectRatio,
  getChartTypeName,
  ChartAreaSkeleton,
  GenerationProgressView,
} from "./aichat-helpers"
import type { MobileAiChatViewProps } from "./mobile-aichat-view"
import type { ChatModelId } from "./modern-chat-header-bar"

const FormatGallery = dynamic(
  () => import("@/components/gallery/FormatGallery").then((m) => m.FormatGallery),
  { ssr: false }
)
const ChartStyleGalleryPage = dynamic(
  () => import("@/components/chart-style-gallery/ChartStyleGalleryPage").then((m) => m.ChartStyleGalleryPage),
  { ssr: false }
)

const ASPECT_RATIO_OPTIONS = [
  { value: "16:9", label: "16:9", sub: "Landscape", width: 1920, height: 1080 },
  { value: "9:16", label: "9:16", sub: "Story / Reels", width: 1080, height: 1920 },
  { value: "1:1", label: "1:1", sub: "Square", width: 1080, height: 1080 },
  { value: "4:5", label: "4:5", sub: "Portrait Feed", width: 1080, height: 1350 },
  { value: "4:3", label: "4:3", sub: "Presentation", width: 1440, height: 1080 },
  { value: "3:2", label: "3:2", sub: "Print / Deck", width: 1620, height: 1080 },
] as const

const MODEL_OPTIONS: Array<{
  id: ChatModelId
  shortLabel: string
  name: string
  description: string
  renderIcon: () => React.ReactNode
}> = [
  {
    id: "gemini-search",
    shortLabel: "Gemini",
    name: "Gemini Realtime",
    description: "Google search + real-time data",
    renderIcon: () => <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />,
  },
  {
    id: "deepseek-search",
    shortLabel: "DeepSeek RT",
    name: "Deepseek Realtime",
    description: "Live web data enrichment",
    renderIcon: () => <Sparkles className="w-4 h-4 text-blue-500 shrink-0" />,
  },
  {
    id: "deepseek-brave",
    shortLabel: "Brave",
    name: "DeepSeek Brave",
    description: "Brave web search engine",
    renderIcon: () => <Compass className="w-4 h-4 text-orange-500 shrink-0" />,
  },
  {
    id: "perplexity",
    shortLabel: "Perplexity",
    name: "Perplexity Realtime",
    description: "Citation-grade live search",
    renderIcon: () => <Globe className="w-4 h-4 text-teal-500 shrink-0" />,
  },
  {
    id: "deepseek",
    shortLabel: "DeepSeek",
    name: "Deepseek Web",
    description: "Fast general chart generation",
    renderIcon: () => <Globe className="w-4 h-4 text-[#7B4CE8] shrink-0" />,
  },
]

export function MobileModernAiChat({
  storeHydrated,
  contentReady,
  hasJSON,
  chartData,
  chartType,
  setChartType,
  isProcessing,
  messages,
  input,
  setInput,
  handleSend,
  handleInputChange,
  handlePaste,
  textareaRef,
  messagesEndRef,
  isChatDisabled,
  hasActiveChart,
  showActiveBanner,
  setShowActiveBanner,
  selectedModel,
  setSelectedModel,
  includeImages,
  setIncludeImages,
  aiCreditsRemaining,
  aiCreditsLimit,
  freeAiCreditsRemaining,
  purchasedAiCredits,
  isUpgradeOpen,
  setIsUpgradeOpen,
  currentChartState,
  handleNewConversation,
  handleResetChart,
  activeConfig,
  originalCloudDimensions,
  currentSnapshotId,
  renderedFormat,
  showSaveChartDialog,
  setShowSaveChartDialog,
  saveChartDialogName,
  isUpdate,
  isSaving,
  handleSaveChart,
  handleSaveToCloudClick,
  onRetry,
  hasConversationMessages: hasConversationMessagesProp,
}: MobileAiChatViewProps) {
  const router = useRouter()
  const rename = useChartRename()
  const exports = useChartExport()
  const zoomPan = useZoomPan()
  const chartContainerRef = useRef<HTMLDivElement | null>(null)
  const chartCardRef = useRef<HTMLDivElement | null>(null)
  const scrollAreaRef = useRef<HTMLDivElement | null>(null)
  const refineInputRef = useRef<HTMLTextAreaElement | null>(null)

  const [studioExpanded, setStudioExpanded] = useState(false)
  const [tuneSheetOpen, setTuneSheetOpen] = useState(false)
  const [docSheetOpen, setDocSheetOpen] = useState(false)
  const [actionsSheetOpen, setActionsSheetOpen] = useState(false)
  const [optionsSheetOpen, setOptionsSheetOpen] = useState(false)
  const [exportSheetOpen, setExportSheetOpen] = useState(false)
  const [engineSheetOpen, setEngineSheetOpen] = useState(false)
  const [ratioSheetOpen, setRatioSheetOpen] = useState(false)
  const [chartTypeSheetOpen, setChartTypeSheetOpen] = useState(false)
  const [clearDialogOpen, setClearDialogOpen] = useState(false)
  const [newChatConfirmOpen, setNewChatConfirmOpen] = useState(false)
  const [isSharingLink, setIsSharingLink] = useState(false)
  const [isRefineFocused, setIsRefineFocused] = useState(false)
  const [selectedRatio, setSelectedRatio] = useState<string | null>(null)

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

  const {
    editorMode,
    generateMode,
    setGenerateMode,
    currentTemplate,
    templateInBackground,
    showModeChangeConfirm,
    setModeChangeConfirm,
    confirmModeChange,
    cancelModeChange,
  } = useTemplateStore(
    useShallow((s) => ({
      editorMode: s.editorMode,
      generateMode: s.generateMode,
      setGenerateMode: s.setGenerateMode,
      currentTemplate: s.currentTemplate,
      templateInBackground: s.templateInBackground,
      showModeChangeConfirm: s.showModeChangeConfirm,
      setModeChangeConfirm: s.setModeChangeConfirm,
      confirmModeChange: s.confirmModeChange,
      cancelModeChange: s.cancelModeChange,
    }))
  )

  const activeDraft = useTemplateWorkspaceStore((s) =>
    s.activeDraftId ? s.drafts.find((d) => d.id === s.activeDraftId) || null : null
  )
  const isStyleGalleryOpen = useChartStyleStore((s) => s.isGalleryOpen)

  const {
    isGalleryOpen,
    formats,
    userFormats,
    selectedFormatId,
    selectedFormatSnapshot,
    filters,
    setFilters,
    openGallery,
    clearSelection: clearFormatSelection,
    loadFormats,
  } = useFormatGalleryStore(
    useShallow((s) => ({
      isGalleryOpen: s.isGalleryOpen,
      formats: s.formats,
      userFormats: s.userFormats,
      selectedFormatId: s.selectedFormatId,
      selectedFormatSnapshot: s.selectedFormatSnapshot,
      filters: s.filters,
      setFilters: s.setFilters,
      openGallery: s.openGallery,
      clearSelection: s.clearSelection,
      loadFormats: s.loadFormats,
    }))
  )

  const hasVisualContent = Boolean(
    (chartData?.datasets?.length > 0 && hasJSON) ||
      (editorMode === "chart" && (currentChartState?.chartData?.datasets?.length ?? 0) > 0) ||
      (editorMode === "template" && (Boolean(activeDraft) || currentTemplate || templateInBackground))
  )

  // Keep selected aspect ratio synced with stores
  useEffect(() => {
    if (generateMode === "format") {
      setSelectedRatio(filters.dimension || null)
    } else {
      const cfg = useChartStore.getState().chartConfig
      if (cfg.responsive && !cfg.manualDimensions) {
        setSelectedRatio(null)
      } else {
        const w = parseDim(cfg.width)
        const h = parseDim(cfg.height)
        const match = ASPECT_RATIO_OPTIONS.find((r) => r.width === w && r.height === h)
        setSelectedRatio(match ? match.value : null)
      }
    }
  }, [generateMode, filters.dimension])

  useEffect(() => {
    if (generateMode === "format") {
      loadFormats()
    }
  }, [generateMode, loadFormats])

  // If workspace becomes empty while in full studio, collapse smoothly back to the unified chat stream
  useEffect(() => {
    if (!hasVisualContent && !isProcessing && studioExpanded) {
      setStudioExpanded(false)
      setTuneSheetOpen(false)
    }
  }, [hasVisualContent, isProcessing, studioExpanded])

  // Auto-scroll the inline live chart card into view when AI finishes generating/updating a chart
  const prevProcessingRef = useRef(isProcessing)
  useEffect(() => {
    if (prevProcessingRef.current && !isProcessing && hasVisualContent && !studioExpanded) {
      requestAnimationFrame(() => {
        chartCardRef.current?.scrollIntoView({ behavior: "smooth", block: "end" })
      })
    }
    prevProcessingRef.current = isProcessing
  }, [isProcessing, hasVisualContent, studioExpanded])

  // Auto-resize mobile textareas smoothly for typing, pasting, and programmatic sample prompts
  const resizeMobileTextarea = useCallback((el: HTMLTextAreaElement | null, minH: number, maxH: number) => {
    if (!el) return
    if (!el.value) {
      el.style.height = `${minH}px`
      el.style.overflowY = "hidden"
      return
    }
    el.style.height = "auto"
    const nextH = Math.min(Math.max(el.scrollHeight, minH), maxH)
    el.style.height = `${nextH}px`
    el.style.overflowY = el.scrollHeight > maxH ? "auto" : "hidden"
  }, [])

  useEffect(() => {
    resizeMobileTextarea(textareaRef.current, 34, 120)
    resizeMobileTextarea(refineInputRef.current, 24, 72)
  }, [input, studioExpanded, resizeMobileTextarea, textareaRef])

  const onMobileInputChange = useCallback(
    (e: React.ChangeEvent<HTMLTextAreaElement>, minH: number, maxH: number) => {
      setInput(e.target.value)
      resizeMobileTextarea(e.target, minH, maxH)
    },
    [setInput, resizeMobileTextarea]
  )

  const onMobilePaste = useCallback(() => {
    requestAnimationFrame(() => {
      resizeMobileTextarea(textareaRef.current, 34, 120)
    })
  }, [resizeMobileTextarea, textareaRef])

  const handleRatioSelect = useCallback(
    (opt: (typeof ASPECT_RATIO_OPTIONS)[number] | null) => {
      if (opt === null) {
        setSelectedRatio(null)
        setFilters({ dimension: undefined })
        if (generateMode === "chart") {
          useChartStore.getState().initializeChartDimensions(1080, 1080, true)
        }
      } else {
        setSelectedRatio(opt.value)
        setFilters({ dimension: opt.value })
        if (generateMode === "chart") {
          useChartStore.getState().initializeChartDimensions(opt.width, opt.height, false)
        }
      }
      setRatioSheetOpen(false)
    },
    [generateMode, setFilters]
  )

  const selectedFormat = useMemo(() => {
    if (!selectedFormatId) return null
    return (
      (selectedFormatSnapshot?.id === selectedFormatId
        ? selectedFormatSnapshot
        : [...formats, ...userFormats].find((f) => f.id === selectedFormatId)) || null
    )
  }, [selectedFormatId, selectedFormatSnapshot, formats, userFormats])

  const currentModel =
    MODEL_OPTIONS.find((m) => m.id === selectedModel) || MODEL_OPTIONS[MODEL_OPTIONS.length - 1]

  const chartSummary = useMemo(() => {
    const cfgW = parseDim(activeConfig?.width)
    const cfgH = parseDim(activeConfig?.height)
    let w = 800
    let h = 600
    if (editorMode === "template") {
      if (renderedFormat?.skeleton?.dimensions) {
        w = renderedFormat.skeleton.dimensions.width || 800
        h = renderedFormat.skeleton.dimensions.height || 600
      } else {
        const tpl = currentTemplate || templateInBackground
        if (tpl) {
          w = tpl.width
          h = tpl.height
        }
      }
    } else {
      w = cfgW || (originalCloudDimensions ? parseDim(originalCloudDimensions.width) : null) || 800
      h = cfgH || (originalCloudDimensions ? parseDim(originalCloudDimensions.height) : null) || 600
    }
    return {
      title: rename.chartTitle || "Generated Chart",
      typeLabel: editorMode === "template" ? "Template" : getChartTypeName(chartType),
      aspectLabel: getAspectRatio(w, h),
      dimsText: `${w} × ${h} px`,
    }
  }, [activeConfig, editorMode, renderedFormat, currentTemplate, templateInBackground, originalCloudDimensions, rename.chartTitle, chartType])

  const handleCopyShareLink = async () => {
    if (!currentSnapshotId) {
      toast.error("Please save your chart to the cloud first to share.")
      return
    }
    try {
      setIsSharingLink(true)
      toast.loading("Generating share link...", { id: "share-link" })
      const response = await dataService.generateShareLink(currentSnapshotId)
      if (response.error || !response.data) {
        throw new Error(response.error || "Failed to generate link")
      }
      const shareUrl = `${window.location.origin}/share/${response.data.share_id}`
      await navigator.clipboard.writeText(shareUrl)
      toast.success("Share link copied to clipboard!", { id: "share-link" })
    } catch (err: any) {
      toast.error(err.message || "Failed to generate share link.", { id: "share-link" })
    } finally {
      setIsSharingLink(false)
    }
  }

  const handleOpenShareLink = async () => {
    if (!currentSnapshotId) {
      toast.error("Please save your chart to the cloud first to share.")
      return
    }
    const newWindow = window.open("about:blank", "_blank")
    if (!newWindow) {
      toast.error("Pop-up blocked! Please allow popups for this site.")
      return
    }
    try {
      setIsSharingLink(true)
      toast.loading("Generating share link...", { id: "share-link" })
      const response = await dataService.generateShareLink(currentSnapshotId)
      if (response.error || !response.data) {
        throw new Error(response.error || "Failed to generate link")
      }
      const shareUrl = `${window.location.origin}/share/${response.data.share_id}`
      newWindow.location.href = shareUrl
      toast.dismiss("share-link")
    } catch (err: any) {
      newWindow.close()
      toast.error(err.message || "Failed to generate share link.", { id: "share-link" })
    } finally {
      setIsSharingLink(false)
    }
  }

  const handleSelectGenerateMode = (mode: "chart" | "format") => {
    if (mode === "chart") {
      setGenerateMode("chart")
      useTemplateStore.getState().setEditorMode("chart")
    } else {
      setGenerateMode("format")
      loadFormats()
    }
  }

  const handleSwitchWorkspaceMode = (mode: "chart" | "template") => {
    if (mode === "chart") {
      const templateStore = useTemplateStore.getState()
      templateStore.setGenerateMode("chart")
      templateStore.setEditorMode("chart")
    } else {
      useTemplateStore.getState().requestTemplateTransition(() => {
        const templateStore = useTemplateStore.getState()
        templateStore.setGenerateMode("format")
        templateStore.performEditorModeChange("template")
        if (!selectedFormatId) {
          openGallery()
        }
      })
    }
  }

  const creditPercent =
    aiCreditsLimit > 0
      ? Math.max(0, Math.min(100, Math.round((aiCreditsRemaining / aiCreditsLimit) * 100)))
      : 0

  const isOutOfCredits = aiCreditsRemaining <= 0
  const isLowCredits = !isOutOfCredits && aiCreditsRemaining <= 2

  const hasConversationMessages =
    hasConversationMessagesProp ??
    messages.some(
      (m) =>
        m.role === "user" ||
        (m.role === "assistant" &&
          !(
            m.content.includes("Hi! Describe the chart") ||
            m.content.includes("Please attach a template") ||
            m.content.includes("Select a template from the options") ||
            m.content.includes("Describe your chart content") ||
            m.content.includes("Please select a format")
          ))
    )

  const hasActivity = hasConversationMessages || hasVisualContent || isProcessing
  const showEmptyComposer = !hasConversationMessages && !hasVisualContent

  const handleClearOrNewChat = useCallback(() => {
    handleNewConversation()
    setStudioExpanded(false)
    setTuneSheetOpen(false)
    setDocSheetOpen(false)
    setActionsSheetOpen(false)
  }, [handleNewConversation])

  // Protect unsaved chart work before starting a fresh chat
  const handleNewChatTap = useCallback(() => {
    if (hasVisualContent && !currentSnapshotId) {
      setNewChatConfirmOpen(true)
      return
    }
    handleClearOrNewChat()
  }, [hasVisualContent, currentSnapshotId, handleClearOrNewChat])

  return (
    <div className="fixed inset-0 h-dvh-screen w-full bg-white text-slate-900 flex flex-col overflow-hidden font-sans antialiased">
      {/* ── Ultra-Minimal 48px Light Header (Seamless, no divider border) ── */}
      <header className="h-12 min-h-[48px] px-3 bg-white flex items-center justify-between gap-2 shrink-0 z-30 pt-safe">
        {/* Left: Navigation Drawer Trigger */}
        <div className="flex items-center min-w-0 shrink-0">
          <MobileNavDrawer
            activeApp="aichat"
            variant="light"
            onConversationRestored={() => setStudioExpanded(false)}
          />
        </div>

        {/* Center: Subtle tappable title pill ONLY when a chart exists */}
        {hasVisualContent && (
          <button
            type="button"
            onClick={() => setDocSheetOpen(true)}
            className="h-8 px-2.5 max-w-[46vw] rounded-full bg-slate-100/80 hover:bg-slate-200/70 text-xs font-semibold text-slate-800 flex items-center gap-1 min-w-0 transition-colors cursor-pointer"
            title="Document settings"
          >
            <span className="truncate min-w-0">{chartSummary.title}</span>
            <ChevronDown className="w-3 h-3 text-slate-500 shrink-0" />
          </button>
        )}

        {/* Right: Always-reachable New Chat / Clear escape hatch */}
        <div className="flex items-center gap-1 shrink-0">
          {hasActivity && (
            <>
              <button
                type="button"
                onClick={handleNewChatTap}
                className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"
                title="New Chat"
                aria-label="New Chat"
              >
                <SquarePen className="w-4 h-4" strokeWidth={1.9} />
              </button>
              <button
                type="button"
                onClick={() => setActionsSheetOpen(true)}
                className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"
                title="More Actions"
                aria-label="More Actions"
              >
                <Ellipsis className="w-4 h-4" strokeWidth={1.9} />
              </button>
            </>
          )}
        </div>
      </header>

      {/* ── Unified ChatGPT-Style Scroll Stream (Zero transform/filter so fixed Studio expands cleanly) ── */}
      <div
        ref={scrollAreaRef}
        className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden bg-white flex flex-col"
      >
        {/* Conversation Messages / Hero Greeting */}
        <ChatWindow
          embedded
          hideEmptyState={hasVisualContent}
          hideProcessingCard={hasVisualContent}
          messages={messages}
          input={input}
          setInput={setInput}
          onSend={handleSend}
          onRetry={onRetry}
          onClearChat={handleNewChatTap}
          isProcessing={isProcessing}
          hasActiveChart={hasActiveChart}
          showActiveBanner={false}
          setShowActiveBanner={setShowActiveBanner}
          isChatDisabled={isChatDisabled}
          disabledMessage="Select a template or switch to Standard Chart to start."
          messagesEndRef={messagesEndRef}
          textareaRef={textareaRef}
          currentChartState={currentChartState}
          bottomPaddingClass={hasVisualContent ? "pb-3" : "pb-6"}
        />

        {/* Single Persistent Live Chart Canvas (Rendered ONLY once chart data exists — zero double loader) */}
        {storeHydrated && hasVisualContent && (
          <div
            ref={chartCardRef}
            className={cn(
              studioExpanded
                ? "fixed inset-0 z-40 h-dvh-screen w-full bg-white flex flex-col overflow-hidden"
                : cn(
                    "mx-3.5 mb-4 rounded-2xl border border-slate-200/85 bg-white shadow-sm overflow-hidden flex flex-col shrink-0",
                    !hasConversationMessages && "mt-3.5"
                  )
            )}
          >
            {/* Card / Full Studio Top Bar */}
            {studioExpanded ? (
              <div className="h-12 min-h-[48px] px-2.5 border-b border-slate-200/70 bg-white flex items-center justify-between gap-2 shrink-0 z-20 pt-safe">
                <button
                  type="button"
                  onClick={() => {
                    setStudioExpanded(false)
                    setTuneSheetOpen(false)
                  }}
                  className="h-8 px-2.5 rounded-lg bg-slate-100/90 hover:bg-slate-200/70 text-slate-800 text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Chat</span>
                </button>

                {hasVisualContent && (
                  <button
                    type="button"
                    onClick={() => setDocSheetOpen(true)}
                    className="h-8 px-2.5 max-w-[44vw] rounded-full bg-slate-100/70 hover:bg-slate-200/60 text-xs font-semibold text-slate-800 flex items-center gap-1 min-w-0 cursor-pointer transition-colors"
                    title="Document settings"
                  >
                    <span className="truncate min-w-0">{chartSummary.title}</span>
                    <ChevronDown className="w-3 h-3 text-slate-500 shrink-0" />
                  </button>
                )}

                <div className="flex items-center gap-1 shrink-0">
                  {hasVisualContent && (
                    <button
                      type="button"
                      onClick={() => setExportSheetOpen(true)}
                      className="h-8 px-2.5 rounded-lg bg-[#7B4CE8] hover:bg-[#6A3CD8] text-white text-xs font-semibold flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span className="hidden xs:inline">Export</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setActionsSheetOpen(true)}
                    className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-600 hover:bg-slate-100 shrink-0 cursor-pointer"
                    aria-label="More Actions"
                  >
                    <Ellipsis className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ) : (
              hasVisualContent && (
                <div className="h-10 px-3 border-b border-slate-100 bg-slate-50/70 flex items-center justify-between gap-2 shrink-0">
                  <span className="text-xs font-semibold text-slate-900 truncate min-w-0 flex-1">
                    {chartSummary.title}
                  </span>
                  <span className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-white border border-slate-200/70 text-slate-500 shrink-0 whitespace-nowrap">
                    {chartSummary.typeLabel} · {chartSummary.aspectLabel}
                  </span>
                </div>
              )
            )}

            {/* Live Canvas Stage (Single Mounted ChartPreview) */}
            <div
              className={cn(
                "relative flex flex-col overflow-hidden",
                studioExpanded ? "flex-1 min-h-0" : "h-[280px] sm:h-[320px]"
              )}
              style={{
                backgroundColor: canvasBgType === "transparent" ? "transparent" : canvasBgColor,
                backgroundImage:
                  canvasBgType === "transparent"
                    ? "linear-gradient(45deg, #f1f5f9 25%, transparent 25%), linear-gradient(-45deg, #f1f5f9 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #f1f5f9 75%), linear-gradient(-45deg, transparent 75%, #f1f5f9 75%)"
                    : undefined,
                backgroundSize: canvasBgType === "transparent" ? "20px 20px" : undefined,
                backgroundPosition:
                  canvasBgType === "transparent" ? "0 0, 0 10px, 10px -10px, -10px 0px" : undefined,
              }}
            >
              {!contentReady && hasJSON && (
                <div className="absolute inset-0 z-20 bg-white">
                  <ChartAreaSkeleton />
                </div>
              )}

              {hasVisualContent ? (
                <>
                  {isProcessing && (
                    <div className="absolute top-2.5 left-1/2 -translate-x-1/2 z-30 bg-white/95 backdrop-blur-md px-3 py-1.5 rounded-full border border-violet-200 shadow-md flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-[#7B4CE8] animate-ping" />
                      <span className="text-[11px] font-semibold text-slate-800 whitespace-nowrap">
                        Updating...
                      </span>
                      <button
                        type="button"
                        onClick={() => useChatStore.getState().stopGeneration()}
                        className="text-[11px] px-2 py-0.5 rounded-full bg-slate-100 hover:bg-rose-50 hover:text-rose-600 text-slate-600 font-medium flex items-center gap-1 cursor-pointer"
                      >
                        <Square className="w-2 h-2 fill-current text-rose-500" />
                        <span>Cancel</span>
                      </button>
                    </div>
                  )}

                  <ChartPreview
                    variant="aichat"
                    hideToolbar={true}
                    externalZoomPan={zoomPan}
                    externalContainerRef={chartContainerRef}
                  />

                  {studioExpanded && (
                    <MobileCanvasMicroHud
                      chartContainerRef={chartContainerRef}
                      zoomPan={zoomPan}
                      hidden={isRefineFocused || tuneSheetOpen}
                      hideStyles={true}
                    />
                  )}
                </>
              ) : isProcessing ? (
                <GenerationProgressView />
              ) : null}
            </div>

            {/* Inline Artifact Card Quick-Action Bar (progressive icon collapse) */}
            {!studioExpanded && hasVisualContent && (
              <div className="px-2 py-1.5 border-t border-slate-100 bg-white flex items-center justify-between gap-1 shrink-0 min-w-0">
                <div className="flex items-center gap-1 min-w-0">
                  <button
                    type="button"
                    data-styles-toggle
                    title={editorMode === "template" ? "Templates" : "Styles"}
                    aria-label={editorMode === "template" ? "Templates" : "Styles"}
                    onClick={() => {
                      if (editorMode === "template") {
                        openGallery()
                      } else {
                        useChartStyleStore.getState().toggleGallery()
                      }
                    }}
                    className="h-8 w-8 min-[305px]:w-auto min-[305px]:px-2.5 rounded-lg text-[11px] font-semibold text-slate-700 hover:bg-slate-100 flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0"
                  >
                    {editorMode === "template" ? (
                      <LayoutGrid className="w-3.5 h-3.5 text-[#7B4CE8] shrink-0" />
                    ) : (
                      <Palette className="w-3.5 h-3.5 text-[#7B4CE8] shrink-0" />
                    )}
                    <span className="hidden min-[305px]:inline whitespace-nowrap">
                      {editorMode === "template" ? "Templates" : "Styles"}
                    </span>
                  </button>
                  <button
                    type="button"
                    title="View"
                    aria-label="View full chart"
                    onClick={() => {
                      setStudioExpanded(true)
                      setTuneSheetOpen(false)
                      setShowActiveBanner(false)
                    }}
                    className="h-8 w-8 min-[400px]:w-auto min-[400px]:px-2.5 rounded-lg text-[11px] font-semibold text-slate-700 hover:bg-slate-100 flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0"
                  >
                    <Maximize2 className="w-3.5 h-3.5 text-[#7B4CE8] shrink-0" />
                    <span className="hidden min-[400px]:inline whitespace-nowrap">View</span>
                  </button>
                  <button
                    type="button"
                    title="Export"
                    aria-label="Export chart"
                    onClick={() => setExportSheetOpen(true)}
                    className="h-8 w-8 min-[400px]:w-auto min-[400px]:px-2.5 rounded-lg text-[11px] font-semibold text-slate-700 hover:bg-slate-100 flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0"
                  >
                    <Download className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                    <span className="hidden min-[400px]:inline whitespace-nowrap">Export</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => router.push("/editor")}
                  className="h-8 w-8 min-[305px]:w-auto min-[305px]:px-2.5 rounded-lg bg-violet-50 hover:bg-violet-100 text-[11px] font-semibold text-[#5E35B8] flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0"
                  title="Open in Advanced Editor"
                  aria-label="Open in Advanced Editor"
                >
                  <Edit3 className="w-3.5 h-3.5 text-[#7B4CE8] shrink-0" />
                  <span className="hidden min-[305px]:inline whitespace-nowrap">Editor</span>
                </button>
              </div>
            )}

            {/* Full Studio Split/Peek Customize Sheet */}
            <MobileStudioSheet
              open={studioExpanded && tuneSheetOpen}
              onClose={() => setTuneSheetOpen(false)}
              title="Customize Chart"
              icon={SlidersHorizontal}
            >
              <ConfigSidebar variant="modern" />
            </MobileStudioSheet>

            {/* Full Studio Docked Refine Bar */}
            {studioExpanded && !tuneSheetOpen && (
              <div className="px-2.5 py-2 pb-safe bg-white border-t border-slate-200/80 flex items-center gap-1.5 shrink-0 z-20">
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    if (!input.trim() || isProcessing || isChatDisabled) return
                    handleSend(e)
                    refineInputRef.current?.blur()
                  }}
                  className="flex-1 min-w-0 flex items-center gap-1.5 bg-slate-100/90 focus-within:bg-white border border-slate-200/80 focus-within:border-[#7B4CE8] focus-within:ring-2 focus-within:ring-[#7B4CE8]/15 rounded-full pl-3 pr-1 py-1 transition-colors"
                >
                  <textarea
                    ref={refineInputRef}
                    value={input}
                    onChange={(e) => onMobileInputChange(e, 24, 72)}
                    onFocus={() => setIsRefineFocused(true)}
                    onBlur={() => setIsRefineFocused(false)}
                    rows={1}
                    placeholder="Ask AI to modify..."
                    disabled={isProcessing || isChatDisabled}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                        e.preventDefault()
                        if (!isChatDisabled && input.trim()) {
                          handleSend(e)
                          refineInputRef.current?.blur()
                        }
                      }
                    }}
                    className="mobile-input-no-zoom flex-1 min-w-0 bg-transparent text-slate-800 placeholder-slate-400 resize-none max-h-[64px] leading-snug py-0.5 focus:outline-none disabled:opacity-50"
                    style={{ height: "24px" }}
                  />
                  {isProcessing ? (
                    <button
                      type="button"
                      onClick={() => useChatStore.getState().stopGeneration()}
                      className="w-7 h-7 rounded-full bg-rose-500 text-white flex items-center justify-center shrink-0 cursor-pointer"
                      aria-label="Stop generation"
                    >
                      <Square className="w-3 h-3 fill-current" />
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={!input.trim() || isChatDisabled}
                      className={cn(
                        "w-7 h-7 rounded-full flex items-center justify-center shrink-0 transition-colors",
                        input.trim() && !isChatDisabled
                          ? "bg-[#7B4CE8] text-white cursor-pointer"
                          : "bg-slate-200/80 text-slate-400 cursor-not-allowed"
                      )}
                      aria-label="Send refinement"
                    >
                      <ArrowUp className="w-3.5 h-3.5" strokeWidth={2.5} />
                    </button>
                  )}
                </form>

                {!isRefineFocused && (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      data-styles-toggle
                      onClick={() => {
                        if (editorMode === "template") {
                          openGallery()
                        } else {
                          useChartStyleStore.getState().toggleGallery()
                        }
                      }}
                      className="h-9 w-9 rounded-full bg-slate-100 hover:bg-violet-50 text-slate-700 hover:text-[#7B4CE8] flex items-center justify-center transition-colors cursor-pointer"
                      title={editorMode === "template" ? "Templates" : "Chart Styles"}
                      aria-label={editorMode === "template" ? "Templates" : "Chart Styles"}
                    >
                      {editorMode === "template" ? (
                        <LayoutGrid className="w-4 h-4" />
                      ) : (
                        <Palette className="w-4 h-4" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setTuneSheetOpen(true)}
                      className="h-9 w-9 rounded-full bg-violet-50 hover:bg-violet-100 text-[#7B4CE8] flex items-center justify-center transition-colors cursor-pointer"
                      title="Tune chart settings"
                      aria-label="Tune chart settings"
                    >
                      <SlidersHorizontal className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── Minimal ChatGPT-Style Bottom Composer (Hidden only when Full Studio overlay is open) ── */}
      {!studioExpanded && (
        <div
          className={cn(
            "px-3 pb-safe bg-white shrink-0 z-20",
            showEmptyComposer ? "pt-1.5 space-y-2" : "pt-2 border-t border-slate-100"
          )}
        >
          {showEmptyComposer && (
            <>
              {/* Row 1: Explicit 2-Option Segmented Switcher (Chart vs Template always visible) */}
              <div
                role="tablist"
                aria-label="Creation mode"
                className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100/90 border border-slate-200/70"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={generateMode !== "format"}
                  onClick={() => handleSelectGenerateMode("chart")}
                  className={cn(
                    "h-8 px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap",
                    generateMode !== "format"
                      ? "bg-white text-[#5E35B8] shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  )}
                >
                  <ChartColumn
                    className={cn(
                      "w-3.5 h-3.5 shrink-0",
                      generateMode !== "format" ? "text-[#7B4CE8]" : "text-slate-400"
                    )}
                  />
                  <span>Chart</span>
                  <span
                    className={cn(
                      "text-[10px] font-semibold px-1.5 py-0.5 rounded leading-none tabular-nums",
                      generateMode !== "format"
                        ? "bg-violet-50 text-[#7B4CE8]"
                        : "bg-slate-200/70 text-slate-500"
                    )}
                  >
                    1cr
                  </span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={generateMode === "format"}
                  onClick={() => handleSelectGenerateMode("format")}
                  className={cn(
                    "h-8 px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap",
                    generateMode === "format"
                      ? "bg-white text-[#5E35B8] shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  )}
                >
                  <LayoutTemplate
                    className={cn(
                      "w-3.5 h-3.5 shrink-0",
                      generateMode === "format" ? "text-[#7B4CE8]" : "text-slate-400"
                    )}
                  />
                  <span>Template</span>
                  <span
                    className={cn(
                      "text-[10px] font-semibold px-1.5 py-0.5 rounded leading-none tabular-nums",
                      generateMode === "format"
                        ? "bg-violet-50 text-[#7B4CE8]"
                        : "bg-slate-200/70 text-slate-500"
                    )}
                  >
                    2cr
                  </span>
                </button>
              </div>

              {/* Contextual Template Picker Row (only when Template mode is active) */}
              {generateMode === "format" &&
                (selectedFormat ? (
                  <div className="h-9 pl-2.5 pr-1.5 rounded-xl bg-violet-50/80 border border-violet-200/90 text-[#5E35B8] text-xs font-semibold flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => openGallery()}
                      className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <LayoutGrid className="w-3.5 h-3.5 text-[#7B4CE8] shrink-0" />
                      <span className="truncate">{selectedFormat.name}</span>
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openGallery()}
                        className="h-6 px-2 rounded-md bg-white border border-violet-200/80 text-[11px] font-semibold text-[#5E35B8] cursor-pointer"
                      >
                        Change
                      </button>
                      <button
                        type="button"
                        onClick={() => clearFormatSelection()}
                        className="h-6 w-6 rounded-md hover:bg-violet-200/60 flex items-center justify-center cursor-pointer"
                        aria-label="Clear template"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => openGallery()}
                    className="w-full h-9 px-3 rounded-xl border border-dashed border-violet-300 bg-violet-50/40 hover:bg-violet-50 text-[#5E35B8] text-xs font-semibold flex items-center justify-between gap-2 transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <LayoutGrid className="w-3.5 h-3.5 text-[#7B4CE8] shrink-0" />
                      <span className="truncate">Browse templates (optional)</span>
                    </span>
                    <ChevronRight className="w-3.5 h-3.5 text-[#7B4CE8]/70 shrink-0" />
                  </button>
                ))}
            </>
          )}

          {showEmptyComposer ? (
            /* Unified ChatGPT-Style Empty Composer Card (no horizontal clipping, auto-growing input) */
            <form
              onSubmit={handleSend}
              className="rounded-[22px] border border-slate-200/90 focus-within:border-[#7B4CE8] focus-within:ring-2 focus-within:ring-[#7B4CE8]/15 bg-slate-50/70 focus-within:bg-white px-3 pt-2.5 pb-2 shadow-2xs transition-colors flex flex-col gap-1.5"
            >
              <textarea
                ref={textareaRef}
                value={input}
                onChange={(e) => onMobileInputChange(e, 34, 120)}
                onPaste={onMobilePaste}
                rows={1}
                placeholder={
                  generateMode === "format"
                    ? "Describe your template infographic..."
                    : "Message AI to create a chart..."
                }
                disabled={isProcessing || isChatDisabled}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault()
                    if (!isChatDisabled && input.trim()) {
                      handleSend(e)
                    }
                  }
                }}
                className="mobile-input-no-zoom w-full bg-transparent px-0.5 py-0.5 text-slate-800 placeholder-slate-400 resize-none min-h-[34px] max-h-[120px] leading-snug focus:outline-none disabled:opacity-50"
              />

              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => setRatioSheetOpen(true)}
                    className={cn(
                      "h-7 px-2 rounded-full border text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer",
                      selectedRatio
                        ? "bg-violet-50 border-violet-200 text-[#5E35B8]"
                        : "bg-white border-slate-200/80 text-slate-700 hover:bg-slate-100"
                    )}
                    title="Aspect ratio"
                  >
                    <Ruler className="w-3 h-3 text-slate-500 shrink-0" />
                    <span>{selectedRatio || "Auto"}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setEngineSheetOpen(true)}
                    className="h-7 px-2 rounded-full border border-slate-200/80 bg-white hover:bg-slate-100 text-slate-700 text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap min-w-0 transition-colors cursor-pointer"
                    title="AI engine & web images"
                  >
                    {currentModel.renderIcon()}
                    <span className="truncate max-w-[82px]">{currentModel.shortLabel}</span>
                  </button>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setEngineSheetOpen(true)}
                    className={cn(
                      "h-7 px-2 rounded-full border text-[11px] font-semibold inline-flex items-center gap-0.5 tabular-nums whitespace-nowrap shrink-0 transition-colors cursor-pointer",
                      isOutOfCredits
                        ? "bg-rose-50 border-rose-200 text-rose-600"
                        : isLowCredits
                          ? "bg-amber-50 border-amber-200 text-amber-700"
                          : "bg-white border-slate-200/80 text-slate-700 hover:bg-slate-100"
                    )}
                    title="AI credits remaining"
                    aria-label={`${aiCreditsRemaining} AI credits remaining`}
                  >
                    <Zap className="w-3 h-3 fill-current shrink-0" />
                    <span>{aiCreditsRemaining}</span>
                  </button>

                  {isProcessing ? (
                    <button
                      type="button"
                      onClick={() => useChatStore.getState().stopGeneration()}
                      className="w-8 h-8 rounded-full bg-rose-500 hover:bg-rose-600 text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                      aria-label="Stop generation"
                    >
                      <Square className="w-3 h-3 fill-current" />
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={!input.trim() || isChatDisabled}
                      className={cn(
                        "w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-colors",
                        input.trim() && !isChatDisabled
                          ? "bg-[#7B4CE8] hover:bg-[#6A3CD8] text-white shadow-sm cursor-pointer"
                          : "bg-slate-200/80 text-slate-400 cursor-not-allowed"
                      )}
                      aria-label="Send message"
                    >
                      <ArrowUp className="w-4 h-4" strokeWidth={2.5} />
                    </button>
                  )}
                </div>
              </div>
            </form>
          ) : (
            <form
              onSubmit={handleSend}
              className="flex items-end gap-1.5 rounded-[22px] border border-slate-200/90 focus-within:border-[#7B4CE8] focus-within:ring-2 focus-within:ring-[#7B4CE8]/15 bg-slate-50/80 focus-within:bg-white pl-2 pr-1.5 py-1.5 shadow-2xs transition-colors"
            >
              <button
                type="button"
                onClick={() => setOptionsSheetOpen(true)}
                className="w-8 h-8 rounded-full bg-white hover:bg-slate-100 border border-slate-200/70 text-slate-600 flex items-center justify-center shrink-0 mb-0.5 cursor-pointer transition-colors"
                title="AI & Generation Options"
                aria-label="AI & Generation Options"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
              </button>

              <textarea
                ref={textareaRef}
                value={input}
                onChange={(e) => onMobileInputChange(e, 34, 120)}
                onPaste={onMobilePaste}
                rows={1}
                placeholder={
                  hasVisualContent
                    ? "Ask AI to modify..."
                    : generateMode === "format"
                      ? "Describe your template infographic..."
                      : "Message AI to create a chart..."
                }
                disabled={isProcessing || isChatDisabled}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault()
                    if (!isChatDisabled && input.trim()) {
                      handleSend(e)
                    }
                  }
                }}
                className="mobile-input-no-zoom flex-1 min-w-0 bg-transparent py-1.5 text-slate-800 placeholder-slate-400 resize-none max-h-[120px] min-h-[34px] leading-snug focus:outline-none disabled:opacity-50"
              />

              {isProcessing ? (
                <button
                  type="button"
                  onClick={() => useChatStore.getState().stopGeneration()}
                  className="w-8 h-8 rounded-full bg-rose-500 hover:bg-rose-600 text-white flex items-center justify-center shrink-0 mb-0.5 cursor-pointer transition-colors"
                  aria-label="Stop generation"
                >
                  <Square className="w-3 h-3 fill-current" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!input.trim() || isChatDisabled}
                  className={cn(
                    "w-8 h-8 rounded-full flex items-center justify-center shrink-0 mb-0.5 transition-colors",
                    input.trim() && !isChatDisabled
                      ? "bg-[#7B4CE8] hover:bg-[#6A3CD8] text-white shadow-sm cursor-pointer"
                      : "bg-slate-200/80 text-slate-400 cursor-not-allowed"
                  )}
                  aria-label="Send message"
                >
                  <ArrowUp className="w-4 h-4" strokeWidth={2.5} />
                </button>
              )}
            </form>
          )}
        </div>
      )}

      {/* ── Bottom Sheets ── */}

      {/* 1. AI Engine, Web Images & Credits Sheet */}
      <Sheet open={engineSheetOpen} onOpenChange={setEngineSheetOpen}>
        <SheetContent
          side="bottom"
          className="rounded-t-2xl max-h-[85dvh] overflow-y-auto p-4 pb-safe bg-white border-t border-slate-200 z-[110] font-sans w-full max-w-2xl mx-auto"
        >
          <SheetHeader className="text-left pb-3 border-b border-slate-100">
            <SheetTitle className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#7B4CE8]" />
              <span>AI Engine &amp; Credits</span>
            </SheetTitle>
            <SheetDescription className="sr-only">
              Choose AI engine, toggle web image enrichment, and inspect AI credits
            </SheetDescription>
          </SheetHeader>

          <div className="pt-4 space-y-4">
            {/* Credits Card */}
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-violet-100 text-[#7B4CE8] flex items-center justify-center">
                    <Zap className="w-3.5 h-3.5 fill-current" />
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-slate-900">Credits Remaining</div>
                    <div className="text-[11px] text-slate-500">
                      {purchasedAiCredits && purchasedAiCredits > 0
                        ? `${freeAiCreditsRemaining ?? 0} free + ${purchasedAiCredits} paid`
                        : "1 cr / chart · 2 cr / template"}
                    </div>
                  </div>
                </div>
                <span className="text-sm font-bold text-[#7B4CE8] tabular-nums">
                  {aiCreditsRemaining}/{aiCreditsLimit}
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-slate-200/70 overflow-hidden">
                <div
                  className={cn(
                    "h-full rounded-full transition-all",
                    isOutOfCredits ? "bg-rose-500" : isLowCredits ? "bg-amber-500" : "bg-[#7B4CE8]"
                  )}
                  style={{ width: `${creditPercent}%` }}
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  setEngineSheetOpen(false)
                  setIsUpgradeOpen(true)
                }}
                className="w-full h-9 rounded-xl bg-[#7B4CE8] hover:bg-[#6A3CD8] text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <span>{isOutOfCredits ? "Get More Credits" : "View Plans & Top Ups"}</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Web Images Toggle */}
            <button
              type="button"
              onClick={() => setIncludeImages(!includeImages)}
              className="w-full flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200/80 bg-white hover:bg-slate-50 text-left cursor-pointer"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-violet-50 text-[#7B4CE8] flex items-center justify-center shrink-0">
                  <ImageIcon className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900">Include Web Images</div>
                  <div className="text-[11px] text-slate-500 truncate">
                    Auto-enrich charts with logos &amp; photos
                  </div>
                </div>
              </div>
              <span
                className={cn(
                  "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors",
                  includeImages ? "bg-[#7B4CE8]" : "bg-slate-300"
                )}
              >
                <span
                  className={cn(
                    "inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform",
                    includeImages ? "translate-x-4" : "translate-x-0.5"
                  )}
                />
              </span>
            </button>

            {/* Model Selection List */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 px-0.5">
                AI Model Engine
              </div>
              <div className="space-y-1">
                {MODEL_OPTIONS.map((model) => {
                  const active = selectedModel === model.id
                  return (
                    <button
                      key={model.id}
                      type="button"
                      onClick={() => {
                        setSelectedModel(model.id)
                        setEngineSheetOpen(false)
                      }}
                      className={cn(
                        "w-full flex items-center justify-between gap-2.5 p-2.5 rounded-xl border text-left transition-colors cursor-pointer",
                        active
                          ? "bg-violet-50 border-violet-300"
                          : "bg-white border-slate-200/70 hover:bg-slate-50"
                      )}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-slate-50 border border-slate-200/60 flex items-center justify-center shrink-0">
                          {model.renderIcon()}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 truncate">
                            {model.name}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {model.description}
                          </div>
                        </div>
                      </div>
                      {active && <Check className="w-4 h-4 text-[#7B4CE8] shrink-0" />}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
        </SheetContent>
      </Sheet>

      {/* 3. Aspect Ratio Sheet */}
      <Sheet open={ratioSheetOpen} onOpenChange={setRatioSheetOpen}>
        <SheetContent
          side="bottom"
          className="rounded-t-2xl max-h-[75dvh] overflow-y-auto p-4 pb-safe bg-white border-t border-slate-200 z-[110] font-sans w-full max-w-2xl mx-auto"
        >
          <SheetHeader className="text-left pb-3 border-b border-slate-100">
            <SheetTitle className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Ruler className="w-4 h-4 text-[#7B4CE8]" />
              <span>Canvas Aspect Ratio</span>
            </SheetTitle>
            <SheetDescription className="sr-only">
              Select a target canvas aspect ratio for chart generation
            </SheetDescription>
          </SheetHeader>
          <div className="pt-4 space-y-2.5">
            <button
              type="button"
              onClick={() => handleRatioSelect(null)}
              className={cn(
                "w-full min-h-[44px] px-3 py-2 rounded-xl border flex items-center justify-between text-xs font-semibold transition-colors cursor-pointer",
                selectedRatio === null
                  ? "bg-violet-50 border-violet-300 text-[#5E35B8]"
                  : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
              )}
            >
              <span>All Ratios (Auto-fit)</span>
              {selectedRatio === null && <Check className="w-4 h-4 text-[#7B4CE8]" />}
            </button>
            <div className="grid grid-cols-2 gap-2">
              {ASPECT_RATIO_OPTIONS.map((opt) => {
                const active = selectedRatio === opt.value
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => handleRatioSelect(active ? null : opt)}
                    className={cn(
                      "min-h-[48px] px-3 py-2 rounded-xl border flex items-center justify-between text-left transition-colors cursor-pointer",
                      active
                        ? "bg-violet-50 border-violet-300 text-[#5E35B8]"
                        : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                    )}
                  >
                    <div>
                      <div className="text-xs font-bold">{opt.label}</div>
                      <div className="text-[10px] text-slate-500">
                        {opt.sub} · {opt.width}×{opt.height}
                      </div>
                    </div>
                    {active && <Check className="w-4 h-4 text-[#7B4CE8] shrink-0" />}
                  </button>
                )
              })}
            </div>
          </div>
        </SheetContent>
      </Sheet>

      {/* 4a. Document Settings Sheet (Center Title Pill) */}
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
                  {chartSummary.aspectLabel} · {chartSummary.dimsText}
                </span>
              </div>
            </SheetDescription>
          </SheetHeader>

          {hasVisualContent && (
            <div className="pt-4 space-y-4">
              {/* Inline Title Rename */}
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
                      className="mobile-input-no-zoom flex-1 min-w-0 w-full bg-transparent text-slate-900 font-medium placeholder:text-slate-400 focus:outline-none truncate"
                      placeholder="Chart title..."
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

              {/* Editor Mode Segmented Toggle */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Editor Mode
                </label>
                <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100/90 border border-slate-200/60">
                  <button
                    type="button"
                    onClick={() => handleSwitchWorkspaceMode("chart")}
                    className={cn(
                      "h-9 rounded-lg text-xs font-semibold transition-all cursor-pointer",
                      editorMode === "chart"
                        ? "bg-white text-[#7B4CE8] shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    )}
                  >
                    Chart
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchWorkspaceMode("template")}
                    className={cn(
                      "h-9 rounded-lg text-xs font-semibold transition-all cursor-pointer",
                      editorMode === "template"
                        ? "bg-white text-[#7B4CE8] shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    )}
                  >
                    Template
                  </button>
                </div>
              </div>

              {/* Chart Type Picker Row */}
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setDocSheetOpen(false)
                    setChartTypeSheetOpen(true)
                  }}
                  className="w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg border border-slate-200/60 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span className="w-7 h-7 rounded-lg bg-violet-50 text-[#7B4CE8] flex items-center justify-center shrink-0">
                      <BarChart2 className="w-3.5 h-3.5" />
                    </span>
                    <span className="truncate">Chart Type</span>
                  </span>
                  <span className="flex items-center gap-1.5 shrink-0">
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 text-[11px] font-medium text-slate-600">
                      {getChartTypeName(chartType)}
                    </span>
                    <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                  </span>
                </button>
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>

      {/* 4b. Chart / Chat Actions Sheet (···) */}
      <Sheet open={actionsSheetOpen} onOpenChange={setActionsSheetOpen}>
        <SheetContent
          side="bottom"
          onOpenAutoFocus={(e) => e.preventDefault()}
          className="rounded-t-2xl max-h-[85dvh] overflow-y-auto overflow-x-hidden p-4 pb-safe bg-white border-t border-slate-200 z-[110] font-sans w-full max-w-2xl mx-auto"
        >
          <SheetHeader className="text-left pr-8 pb-3 border-b border-slate-100">
            <SheetTitle className="text-sm font-semibold text-slate-900">
              {hasVisualContent ? "Chart Actions" : "Chat Actions"}
            </SheetTitle>
            <SheetDescription className="sr-only">
              {hasVisualContent
                ? "Undo, redo, canvas controls, share link, and clear workspace"
                : "Generation options and clear chat"}
            </SheetDescription>
          </SheetHeader>

          {hasVisualContent ? (
            <div className="pt-3.5 space-y-4">
              {/* 1. Undo / Redo */}
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100/90 border border-slate-200/60">
                <button
                  type="button"
                  disabled={!canUndo}
                  onClick={() => temporalUndo()}
                  className={cn(
                    "h-9 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all",
                    canUndo
                      ? "bg-white text-slate-800 shadow-2xs hover:bg-slate-50 cursor-pointer"
                      : "text-slate-400 cursor-not-allowed"
                  )}
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  <span>Undo</span>
                </button>
                <button
                  type="button"
                  disabled={!canRedo}
                  onClick={() => temporalRedo()}
                  className={cn(
                    "h-9 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all",
                    canRedo
                      ? "bg-white text-slate-800 shadow-2xs hover:bg-slate-50 cursor-pointer"
                      : "text-slate-400 cursor-not-allowed"
                  )}
                >
                  <Redo2 className="w-3.5 h-3.5" />
                  <span>Redo</span>
                </button>
              </div>

              {/* 2. Workspace & Canvas */}
              <div className="space-y-1.5">
                <div className="px-0.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Workspace &amp; Canvas
                  </span>
                </div>
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-2">
                  <div className="rounded-lg border border-slate-200/70 bg-white overflow-hidden divide-y divide-slate-100">
                    <div className="p-0.5">
                      <ChartBgColorPicker variant="dropdown-item" />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        toggleLoupe()
                        setActionsSheetOpen(false)
                      }}
                      className="w-full flex items-center justify-between px-3 py-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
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
                      setActionsSheetOpen(false)
                      handleCopyShareLink()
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
                      setActionsSheetOpen(false)
                      handleOpenShareLink()
                    }}
                    className="h-10 rounded-lg border border-slate-200/70 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center justify-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-slate-500" />
                    <span>Open Share</span>
                  </button>
                </div>
              </div>

              {/* 4. Clear Workspace */}
              <div className="border-t border-slate-100 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setActionsSheetOpen(false)
                    setClearDialogOpen(true)
                  }}
                  className="w-full h-10 rounded-xl text-rose-600 hover:bg-rose-50 text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Clear Workspace</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="pt-3.5 space-y-2">
              <button
                type="button"
                onClick={() => {
                  setActionsSheetOpen(false)
                  setOptionsSheetOpen(true)
                }}
                className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl border border-slate-200/80 bg-slate-50/50 hover:bg-slate-100/70 text-xs font-semibold text-slate-800 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2.5">
                  <SlidersHorizontal className="w-4 h-4 text-[#7B4CE8]" />
                  <span>AI &amp; Generation Options</span>
                </span>
                <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
              </button>

              <div className="border-t border-slate-100 pt-2">
                <button
                  type="button"
                  onClick={handleClearOrNewChat}
                  className="w-full h-10 rounded-xl text-rose-600 hover:bg-rose-50 text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Clear Chat</span>
                </button>
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>

      {/* 5. Export & Share Sheet */}
      <MobileExportSheet
        open={exportSheetOpen}
        onOpenChange={setExportSheetOpen}
        hasData={hasVisualContent}
        editorMode={editorMode}
        isSaving={isSaving}
        isSharingLink={isSharingLink}
        currentSnapshotId={currentSnapshotId}
        onSaveClick={handleSaveToCloudClick}
        onCopyShareLink={handleCopyShareLink}
        onOpenShareLink={handleOpenShareLink}
        exports={exports}
      />

      {/* 6. Touch Chart Type Picker Sheet */}
      <MobileChartTypeSheet
        open={chartTypeSheetOpen}
        onOpenChange={setChartTypeSheetOpen}
        value={chartType}
        onChange={(val) => setChartType(val as any)}
      />

      {/* 7. Active-Chat Options Sheet (minimal bottom bar trigger) */}
      <Sheet open={optionsSheetOpen} onOpenChange={setOptionsSheetOpen}>
        <SheetContent
          side="bottom"
          className="rounded-t-2xl max-h-[82dvh] overflow-y-auto p-4 pb-safe bg-white border-t border-slate-200 z-[110] font-sans w-full max-w-2xl mx-auto"
        >
          <SheetHeader className="text-left pr-8 pb-3 border-b border-slate-100">
            <SheetTitle className="text-sm font-semibold text-slate-900">
              AI &amp; Generation Options
            </SheetTitle>
            <SheetDescription className="text-xs text-slate-500">
              Choose mode, size, engine, and web image settings
            </SheetDescription>
          </SheetHeader>

          <div className="pt-4 space-y-3">
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100/90 border border-slate-200/60">
              <button
                type="button"
                onClick={() => handleSelectGenerateMode("chart")}
                className={cn(
                  "h-9 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-all",
                  generateMode !== "format"
                    ? "bg-white text-[#7B4CE8] shadow-2xs"
                    : "text-slate-600"
                )}
              >
                <ChartColumn className="w-3.5 h-3.5" />
                <span>Chart · 1cr</span>
              </button>
              <button
                type="button"
                onClick={() => handleSelectGenerateMode("format")}
                className={cn(
                  "h-9 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-all",
                  generateMode === "format"
                    ? "bg-white text-[#7B4CE8] shadow-2xs"
                    : "text-slate-600"
                )}
              >
                <LayoutTemplate className="w-3.5 h-3.5" />
                <span>Template · 2cr</span>
              </button>
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-1.5 space-y-1">
              <button
                type="button"
                onClick={() => {
                  setOptionsSheetOpen(false)
                  setEngineSheetOpen(true)
                }}
                className="w-full flex items-center justify-between px-3 py-2.5 rounded-lg bg-white border border-slate-200/60 text-xs font-semibold text-slate-800 cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  {currentModel.renderIcon()}
                  <span>AI Engine</span>
                </span>
                <span className="text-[11px] font-medium text-slate-500 flex items-center gap-1">
                  {currentModel.shortLabel} · {aiCreditsRemaining} cr
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setOptionsSheetOpen(false)
                  setRatioSheetOpen(true)
                }}
                className="w-full flex items-center justify-between px-3 py-2.5 rounded-lg bg-white border border-slate-200/60 text-xs font-semibold text-slate-800 cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Ruler className="w-4 h-4 text-slate-500" />
                  <span>Aspect Ratio</span>
                </span>
                <span className="text-[11px] font-medium text-slate-500 flex items-center gap-1">
                  {selectedRatio || "Auto"}
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                </span>
              </button>

              {generateMode === "format" && (
                <button
                  type="button"
                  onClick={() => {
                    setOptionsSheetOpen(false)
                    openGallery()
                  }}
                  className="w-full flex items-center justify-between px-3 py-2.5 rounded-lg bg-white border border-slate-200/60 text-xs font-semibold text-slate-800 cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <LayoutGrid className="w-4 h-4 text-[#7B4CE8]" />
                    <span>Template Blueprint</span>
                  </span>
                  <span className="text-[11px] font-medium text-slate-500 flex items-center gap-1 max-w-[140px]">
                    <span className="truncate">{selectedFormat?.name || "Choose"}</span>
                    <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  </span>
                </button>
              )}
            </div>
          </div>
        </SheetContent>
      </Sheet>

      {/* Dialogs */}
      <ConfirmDialog
        open={newChatConfirmOpen}
        onCancel={() => setNewChatConfirmOpen(false)}
        title="Unsaved Chart"
        description="Your current chart isn't saved to the cloud yet. Save it before starting a new chat?"
        confirmText="Save First"
        cancelText="Cancel"
        onConfirm={() => {
          setNewChatConfirmOpen(false)
          handleSaveToCloudClick()
        }}
        alternateText="Discard & New"
        onAlternate={() => {
          setNewChatConfirmOpen(false)
          handleClearOrNewChat()
        }}
      />

      <ClearChartDialog
        open={clearDialogOpen}
        onOpenChange={setClearDialogOpen}
        onSuccess={() => {
          handleResetChart()
          setStudioExpanded(false)
          setTuneSheetOpen(false)
        }}
      />

      <SaveChartDialog
        open={showSaveChartDialog}
        defaultName={saveChartDialogName}
        isUpdate={isUpdate}
        isSaving={isSaving}
        onSave={handleSaveChart}
        onCancel={() => setShowSaveChartDialog(false)}
      />

      <ModeChangeConfirmDialog
        open={showModeChangeConfirm}
        onOpenChange={setModeChangeConfirm}
        onConfirm={confirmModeChange}
        onCancel={cancelModeChange}
      />

      <UpgradeProDialog
        open={isUpgradeOpen}
        onOpenChange={setIsUpgradeOpen}
        featureHighlight="ai"
        title="Need More AI Credits?"
        description={`You have ${aiCreditsRemaining} AI credits remaining of your monthly ${aiCreditsLimit} limit. Choose a top-up pack to keep generating charts.`}
      />

      {isGalleryOpen && (
        <div className="fixed inset-0 z-[105] bg-white flex flex-col overflow-hidden pb-safe">
          <FormatGallery />
        </div>
      )}
      {isStyleGalleryOpen && (
        <div className="fixed inset-0 z-[105] bg-white flex flex-col overflow-hidden pb-safe">
          <PanelErrorBoundary panelName="Chart Style Gallery">
            <ChartStyleGalleryPage />
          </PanelErrorBoundary>
        </div>
      )}
    </div>
  )
}
