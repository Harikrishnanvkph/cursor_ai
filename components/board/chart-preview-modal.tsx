"use client"

import React, { useEffect, useState, useRef } from "react"
import dynamic from "next/dynamic"
import { GeistSans } from "geist/font/sans"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogClose } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { type Conversation, useHistoryStore } from "@/lib/history-store"
import { useChartStore } from "@/lib/chart-store"
import { useTemplateStore } from "@/lib/template-store"
import { useFormatGalleryStore, stripUnsavedFormatPrefix, findFormatInCatalog } from "@/lib/stores/format-gallery-store"
import { dataService } from "@/lib/data-service"

const TemplateChartPreview = dynamic(
  () => import("@/components/template-chart-preview").then((m) => m.TemplateChartPreview),
  { ssr: false }
)
import { Chart as ChartJS } from "chart.js"
import "@/lib/chart-registration"
import { parseDimension, getBackgroundConfig } from "@/lib/utils/dimension-utils"
import { copyConversationShareLink, openConversationShareLink } from "@/lib/share-utils"
import { useDecorationStore } from "@/lib/stores/decoration-store"
import { getChartTypeBadgeClass, formatChartTypeName } from "@/lib/chart-type-meta"
import { MODERN_PANEL_UI } from "@/components/editor/modern-panel-context"
import { cn } from "@/lib/utils"
import { toast } from "sonner"
import {
  X,
  Download,
  Share2,
  ExternalLink,
  Copy,
  Image as ImageIcon,
  FileCode,
  PencilRuler,
  LayoutTemplate,
  Loader2,
  AlertCircle,
  Sparkles,
  ZoomIn,
  ZoomOut,
  Hand,
  Ruler,
  RotateCcw,
} from "lucide-react"
import { useZoomPan } from "@/lib/hooks/use-zoom-pan"
import { useUIStore } from "@/lib/stores/ui-store"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu"
import { Slider } from "@/components/ui/slider"
import { ChartPreviewCanvas } from "@/components/chart-preview/chart-preview-canvas"
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover"

const ZOOM_VALUES: number[] = (() => {
  const values: number[] = []
  for (let i = 10; i <= 50; i += 1) values.push(i)
  for (let i = 52; i <= 100; i += 2) values.push(i)
  for (let i = 103; i <= 160; i += 3) values.push(i)
  for (let i = 165; i <= 210; i += 5) values.push(i)
  for (let i = 216; i <= 300; i += 6) values.push(i)
  for (let i = 310; i <= 380; i += 10) values.push(i)
  for (let i = 392; i <= 500; i += 12) values.push(i)
  return values
})()

interface ChartPreviewModalProps {
  conversation: Conversation
  onClose: () => void
  onEdit: (conv: Conversation) => void
  onEditInAdvanced: (conv: Conversation) => void
}

/**
 * Full-screen preview studio modal matching ModernEditorTopBar + ChartPreviewCanvas
 * + anchored studio HUD bar aesthetics.
 */
export function ChartPreviewModal({
  conversation,
  onClose,
  onEdit,
  onEditInAdvanced,
}: ChartPreviewModalProps) {
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [containerSize, setContainerSize] = useState({ width: 0, height: 0 })
  const [isEditingWithAI, setIsEditingWithAI] = useState(false)
  const [isOpeningAdvanced, setIsOpeningAdvanced] = useState(false)
  const [shareTab, setShareTab] = useState<"share" | "embed">("share")
  const containerRef = useRef<HTMLDivElement>(null)
  const zoomPan = useZoomPan()
  const canvasBgType = useUIStore((s) => s.canvasBgType)
  const canvasBgColor = useUIStore((s) => s.canvasBgColor)

  useEffect(() => {
    const el = containerRef.current
    if (!el) return

    setContainerSize({ width: el.clientWidth, height: el.clientHeight })
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setContainerSize({
          width: entry.contentRect.width,
          height: entry.contentRect.height,
        })
      }
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const setFullChart = useChartStore((s) => s.setFullChart)
  const restoreConversation = useHistoryStore((s) => s.restoreConversation)
  const liveConversation =
    useHistoryStore((s) => s.conversations.find((c) => c.id === conversation.id)) || conversation
  const setCurrentTemplate = useTemplateStore((s) => s.setCurrentTemplate)
  const clearAllTemplateState = useTemplateStore((s) => s.clearAllTemplateState)

  const isTemplateMode =
    liveConversation.snapshot?.is_template_mode &&
    liveConversation.snapshot?.template_structure
  const resolvedSnapshotId = liveConversation.snapshot?.id || undefined

  const { setZoom, attachTouchHandlers } = zoomPan
  useEffect(() => {
    const handleWheel = (e: WheelEvent) => {
      const container = containerRef.current
      if (!container) return

      if (container.contains(e.target as Node) && e.ctrlKey) {
        e.preventDefault()
        e.stopPropagation()
        const zoomFactor = 1.05
        setZoom((prev) => {
          const newZoom = e.deltaY < 0 ? prev * zoomFactor : prev / zoomFactor
          return Math.min(Math.max(newZoom, 0.1), 5)
        })
      }
    }

    window.addEventListener("wheel", handleWheel, { passive: false })
    return () => window.removeEventListener("wheel", handleWheel)
  }, [setZoom])

  useEffect(() => {
    return attachTouchHandlers(containerRef.current)
  }, [attachTouchHandlers])

  useEffect(() => {
    const loadData = async () => {
      if (!liveConversation.snapshot) return

      if (!liveConversation.snapshot.chartData || !liveConversation.messages.length) {
        setIsLoading(true)
        setError(null)
        try {
          await restoreConversation(liveConversation.id, { skipModeConfirm: true })
        } catch (err: any) {
          console.error("Failed to lazy-load chart data:", err)
          setError("Failed to load chart details. Please try again.")
          setIsLoading(false)
          return
        }
        setIsLoading(false)
      }

      const updatedConv =
        useHistoryStore
          .getState()
          .conversations.find((c) => c.id === liveConversation.id) ||
        liveConversation

      if (updatedConv.snapshot?.chartData) {
        setFullChart({
          chartType: updatedConv.snapshot.chartType,
          chartData: updatedConv.snapshot.chartData,
          chartConfig: updatedConv.snapshot.chartConfig,
        })

        const chartConfig = updatedConv.snapshot.chartConfig as any
        const decorationsToLoad =
          chartConfig?.decorationShapes ||
          chartConfig?.decorations ||
          updatedConv.snapshot?.template_structure?.decorations ||
          []
        const isTemplateOrFormat = Boolean(
          chartConfig?.formatData ||
          (updatedConv.snapshot.is_template_mode && updatedConv.snapshot.template_structure)
        )
        const targetDecoMode = isTemplateOrFormat ? "template" : "chart"

        if (chartConfig?.formatData) {
          const { formatId: rawFormatId, contentPackage, contextualImageUrl, formatSnapshot } =
            chartConfig.formatData
          const normalizedFormatId = stripUnsavedFormatPrefix(rawFormatId) || rawFormatId
          const formatStore = useFormatGalleryStore.getState()
          const catalogFallback = findFormatInCatalog(
            rawFormatId,
            formatStore.formats,
            formatStore.userFormats,
            formatStore.unsavedTemplates
          )

          let templateStructure =
            formatSnapshot?.skeleton || catalogFallback?.skeleton || updatedConv.snapshot.template_structure
          if (
            (!templateStructure ||
              templateStructure.isFormatReference ||
              !templateStructure.zones) &&
            !formatSnapshot?.skeleton
          ) {
            setIsLoading(true)
            try {
              const formatRes = await dataService.getFormat(normalizedFormatId)
              if (formatRes.data && formatRes.data.skeleton) {
                templateStructure = formatRes.data.skeleton
              }
            } catch (e) {
              console.error("Failed to fetch format skeleton in preview modal", e)
            } finally {
              setIsLoading(false)
            }
          }

          const baseSnapshot =
            formatSnapshot ||
            catalogFallback ||
            ({
              id: normalizedFormatId,
              name: "Persisted Format",
              skeleton: templateStructure,
              dimensions: templateStructure?.dimensions || {
                width: 800,
                height: 600,
                aspect: "4:3",
                label: "Default",
              },
            } as any)
          const restoredSnapshot = JSON.parse(JSON.stringify(baseSnapshot))
          restoredSnapshot.id = normalizedFormatId
          if (restoredSnapshot?.skeleton && Array.isArray(decorationsToLoad)) {
            restoredSnapshot.skeleton.decorations = JSON.parse(JSON.stringify(decorationsToLoad))
          }

          // Each saved chart owns its content: never inherit the previously open chart's
          // content package / overrides / image (prevents text leaking between templates).
          useFormatGalleryStore.setState({
            selectedFormatId: normalizedFormatId,
            selectedChartType: updatedConv.snapshot.chartType,
            contentPackage: null,
            originalContentPackage: null,
            contentEdited: false,
            zoneContentOverrides: contentPackage?.zoneOverrides
              ? { ...contentPackage.zoneOverrides }
              : {},
            contextualImageUrl: contextualImageUrl || null,
            contextualImageMeta: null,
            selectedZoneId: null,
            editingZoneId: null,
            hoveredZoneId: null,
            selectedFormatSnapshot: restoredSnapshot,
          })
          if (contentPackage) {
            formatStore.setContentPackage(JSON.parse(JSON.stringify(contentPackage)))
          }

          const templateStore = useTemplateStore.getState()
          templateStore.clearAllTemplateState()
          templateStore.performEditorModeChange("template")
          templateStore.setGenerateMode("format")
          templateStore.setTemplateSavedToCloud(true)
        } else if (
          updatedConv.snapshot.is_template_mode &&
          updatedConv.snapshot.template_structure
        ) {
          const template = updatedConv.snapshot.template_structure
          const content = updatedConv.snapshot.template_content
          const templateWithDecos = {
            ...template,
            decorations: JSON.parse(JSON.stringify(decorationsToLoad)),
          }

          if (content && template.textAreas) {
            const updatedTextAreas = template.textAreas.map((area: any) => {
              const areaContent = content[area.type]
              if (areaContent !== undefined) {
                return { ...area, content: areaContent }
              }
              return area
            })
            setCurrentTemplate({ ...templateWithDecos, textAreas: updatedTextAreas })
          } else {
            setCurrentTemplate(templateWithDecos)
          }
          useTemplateStore.getState().performEditorModeChange("template")
        } else {
          useTemplateStore.getState().performEditorModeChange("chart")
        }

        const decoStore = useDecorationStore.getState()
        decoStore.setActiveMode(targetDecoMode)
        decoStore.setShapes(JSON.parse(JSON.stringify(decorationsToLoad)), targetDecoMode)
        decoStore.clearShapeHistory()
      }
    }

    loadData()

    return () => {
      useDecorationStore.getState().clearShapes?.()
      useDecorationStore.getState().setSelectedShapeId(null)
      useDecorationStore.getState().setSelectedShapeIds([])
      if (isTemplateMode) {
        clearAllTemplateState()
        useFormatGalleryStore.getState().clearSelection()
      }
    }
  }, [
    liveConversation.snapshot,
    liveConversation.id,
    liveConversation.messages.length,
    setFullChart,
    setCurrentTemplate,
    clearAllTemplateState,
    restoreConversation,
    isTemplateMode,
  ])

  const handleDownloadPNG = async () => {
    if (!liveConversation.snapshot?.chartData) {
      toast.error("Chart data not yet loaded")
      return
    }
    try {
      if (isTemplateMode) {
        window.dispatchEvent(
          new CustomEvent("triggerTemplateExport", { detail: { format: "png" } })
        )
        return
      }
      useDecorationStore.getState().setSelectedShapeId(null)
      useDecorationStore.getState().setSelectedShapeIds([])

      const cleanTitle =
        liveConversation.title.replace(/[^a-z0-9]/gi, "_") || "chart"
      const canvas = containerRef.current?.querySelector("canvas")
      const chartInstance =
        useChartStore.getState().globalChartRef?.current ||
        (canvas ? ChartJS.getChart(canvas) : null)

      if (chartInstance?.exportToImage) {
        const cfg = (liveConversation.snapshot?.chartConfig || {}) as any
        let exportWidth: number | undefined
        let exportHeight: number | undefined
        if (cfg?.width) {
          const w = parseInt(String(cfg.width), 10)
          if (!isNaN(w) && w > 0) exportWidth = w
        }
        if (cfg?.height) {
          const h = parseInt(String(cfg.height), 10)
          if (!isNaN(h) && h > 0) exportHeight = h
        }
        const bgConfig = cfg?.plugins?.exportPlugin?.background || {
          type: "color",
          color: "#ffffff",
        }
        chartInstance.exportToImage({
          background: bgConfig,
          fileName: `${cleanTitle}.png`,
          fileNamePrefix: cleanTitle,
          quality: 1.0,
          exportScale: 4,
          width: exportWidth,
          height: exportHeight,
        })
        toast.success("Chart downloaded successfully!")
        return
      }

      const target = (containerRef.current?.querySelector(
        ".relative.flex-shrink-0"
      ) || containerRef.current) as HTMLElement
      if (target) {
        const { domToPng } = await import("modern-screenshot")
        const dataUrl = await domToPng(target, { scale: 2 })
        const link = document.createElement("a")
        link.href = dataUrl
        link.download = `${cleanTitle}.png`
        document.body.appendChild(link)
        link.click()
        document.body.removeChild(link)
        toast.success("Chart downloaded successfully!")
        return
      }
      toast.error("Failed to export chart image")
    } catch (err) {
      console.error("Download error:", err)
      toast.error("Failed to download PNG")
    }
  }

  const handleDownloadHTML = async () => {
    if (!liveConversation.snapshot?.chartData) {
      toast.error("Chart data not yet loaded")
      return
    }
    try {
      if (isTemplateMode) {
        window.dispatchEvent(
          new CustomEvent("triggerTemplateExport", { detail: { format: "html" } })
        )
        return
      }
      toast.loading("Preparing HTML export...", { id: "html-export" })
      const { downloadChartAsHTML } = await import("@/lib/html-exporter")
      const chartConfig = liveConversation.snapshot?.chartConfig as any
      const bgConfig = getBackgroundConfig(chartConfig)
      const chartWidth = parseDimension(chartConfig?.width, 800)
      const chartHeight = parseDimension(chartConfig?.height, 600)

      await downloadChartAsHTML({
        title: liveConversation.title,
        width: chartWidth,
        height: chartHeight,
        backgroundColor: bgConfig.color || "#ffffff",
        fileName: `${liveConversation.title.replace(/[^a-z0-9]/gi, "_")}.html`,
      })
      toast.success("HTML downloaded successfully!", { id: "html-export" })
    } catch (err) {
      console.error("HTML export error:", err)
      toast.error("Failed to generate HTML", { id: "html-export" })
    }
  }

  const getBadgeInfo = () => {
    if (isTemplateMode) {
      return {
        label: "Template",
        className: "bg-amber-50 text-amber-700 border-amber-200",
        icon: <LayoutTemplate className="h-3 w-3 mr-1" />,
      }
    }
    const chartType = liveConversation.snapshot?.chartType || ""
    return {
      label: formatChartTypeName(chartType),
      className: getChartTypeBadgeClass(chartType),
      icon: null,
    }
  }

  const badgeInfo = getBadgeInfo()
  const isResponsive = false
  const chartWidth = parseDimension(
    (liveConversation.snapshot?.chartConfig as any)?.width,
    800
  )
  const chartHeight = parseDimension(
    (liveConversation.snapshot?.chartConfig as any)?.height,
    600
  )

  const currentZoomPct = Math.round(zoomPan.zoom * 100)
  let closestIndex = 0
  let minDiff = Infinity
  for (let i = 0; i < ZOOM_VALUES.length; i++) {
    const diff = Math.abs(ZOOM_VALUES[i] - currentZoomPct)
    if (diff < minDiff) {
      minDiff = diff
      closestIndex = i
    }
  }

  const applyFullDimension = () => {
    const run = () => {
      let baseScale = 1.0
      if (containerRef.current) {
        const cWidth = containerRef.current.clientWidth || 800
        const cHeight = containerRef.current.clientHeight || 600
        const padding = 64
        const availableWidth = Math.max(10, cWidth - padding)
        const availableHeight = Math.max(10, cHeight - padding)
        baseScale = Math.min(
          availableWidth / chartWidth,
          availableHeight / chartHeight,
          1.0
        )
      }
      zoomPan.setZoom(1.0 / baseScale)
      zoomPan.setPanOffset({ x: 0, y: 0 })
    }
    run()
    setTimeout(run, 50)
  }

  const hasPreviewContent =
    !isLoading && !error && Boolean(liveConversation.snapshot?.chartData)

  return (
    <Dialog open={true} onOpenChange={onClose}>
      <DialogContent
        className={`w-full h-full sm:w-[95vw] sm:max-w-[95vw] sm:h-[94vh] sm:rounded-xl rounded-none flex flex-col gap-0 p-0 [&>button:last-child]:hidden bg-slate-50 border border-slate-200 overflow-hidden ${GeistSans.variable} ${GeistSans.className} font-sans`}
      >
        {/* Studio Top Header Bar (h-[52px], mirrors ModernEditorTopBar) */}
        <DialogHeader className="h-[52px] min-h-[52px] px-3 sm:px-4 border-b border-slate-200 bg-white flex flex-row items-center justify-between gap-2 sm:gap-4 shrink-0 space-y-0">
          <div className="min-w-0 flex-1 flex items-center gap-2">
            <DialogTitle className="text-sm sm:text-[15px] font-semibold text-slate-900 flex items-center gap-2 min-w-0">
              <span className="truncate max-w-[140px] xs:max-w-[220px] sm:max-w-[420px]">
                {liveConversation.title}
              </span>
              <Badge
                className={`rounded-md shadow-none border ${badgeInfo.className} text-[10px] font-semibold px-2 py-0.5 flex items-center justify-center h-5 gap-0.5 shrink-0`}
              >
                {badgeInfo.icon}
                {badgeInfo.label}
              </Badge>
            </DialogTitle>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Share Popover */}
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-slate-600 hover:text-indigo-700 hover:bg-indigo-50 rounded-lg transition-colors cursor-pointer"
                  title="Share Options"
                >
                  <Share2 className="h-4 w-4" />
                </Button>
              </PopoverTrigger>
              <PopoverContent
                align="end"
                className="w-56 p-3 z-[9999] bg-white border border-slate-200 shadow-lg rounded-xl font-sans"
              >
                <div
                  className={cn(
                    MODERN_PANEL_UI.segTrack,
                    "flex items-center gap-0.5 mb-3 select-none"
                  )}
                >
                  <button
                    type="button"
                    onClick={() => setShareTab("share")}
                    className={cn(
                      MODERN_PANEL_UI.segItemBase,
                      "flex-1 py-1 text-center",
                      shareTab === "share" &&
                        "bg-white text-indigo-700 font-semibold shadow-2xs"
                    )}
                  >
                    Share
                  </button>
                  <button
                    type="button"
                    onClick={() => setShareTab("embed")}
                    className={cn(
                      MODERN_PANEL_UI.segItemBase,
                      "flex-1 py-1 text-center",
                      shareTab === "embed" &&
                        "bg-white text-indigo-700 font-semibold shadow-2xs"
                    )}
                  >
                    Embed
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      void copyConversationShareLink({
                        conversationId: conversation.id,
                        snapshotId: resolvedSnapshotId,
                        embed: shareTab === "embed",
                      })
                    }}
                    className="flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5 text-xs font-semibold text-slate-700 hover:text-indigo-700 hover:bg-indigo-50 rounded-lg border border-slate-200 hover:border-indigo-200 transition-colors cursor-pointer"
                  >
                    <Copy className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    <span>Copy</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void openConversationShareLink({
                        conversationId: conversation.id,
                        snapshotId: resolvedSnapshotId,
                        embed: shareTab === "embed",
                      })
                    }}
                    className="flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5 text-xs font-semibold text-slate-700 hover:text-indigo-700 hover:bg-indigo-50 rounded-lg border border-slate-200 hover:border-indigo-200 transition-colors cursor-pointer"
                  >
                    <ExternalLink className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    <span>Open</span>
                  </button>
                </div>
              </PopoverContent>
            </Popover>

            {/* Export Dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-slate-600 hover:text-indigo-700 hover:bg-indigo-50 rounded-lg transition-colors cursor-pointer"
                  title="Export Options"
                >
                  <Download className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className="w-48 font-sans rounded-xl border-slate-200 shadow-lg p-1 z-[9999]"
              >
                <DropdownMenuItem
                  onClick={handleDownloadPNG}
                  className="focus:bg-indigo-50 focus:text-indigo-700 text-xs py-2 rounded-lg cursor-pointer"
                >
                  <ImageIcon className="h-4 w-4 mr-2 text-slate-400" />
                  Download PNG
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={handleDownloadHTML}
                  className="focus:bg-indigo-50 focus:text-indigo-700 text-xs py-2 rounded-lg cursor-pointer"
                >
                  <FileCode className="h-4 w-4 mr-2 text-slate-400" />
                  Download HTML
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <div className="w-px h-4 bg-slate-200 mx-0.5" />

            {/* Edit with AI */}
            <Button
              type="button"
              onClick={() => {
                setIsEditingWithAI(true)
                onEdit(liveConversation)
              }}
              disabled={isEditingWithAI || isOpeningAdvanced}
              variant="outline"
              size="sm"
              className="h-8 px-2.5 sm:px-3 gap-1.5 text-xs font-medium border-slate-200 text-slate-700 hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700 rounded-lg transition-colors shadow-none cursor-pointer"
            >
              {isEditingWithAI ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600" />
              ) : (
                <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
              )}
              <span className="hidden sm:inline">Edit with AI</span>
              <span className="sm:hidden">AI</span>
            </Button>

            {/* Primary CTA: Open in Advanced Editor */}
            <Button
              type="button"
              onClick={() => {
                setIsOpeningAdvanced(true)
                onEditInAdvanced(liveConversation)
              }}
              disabled={isEditingWithAI || isOpeningAdvanced}
              size="sm"
              className="h-8 px-2.5 sm:px-3 gap-1.5 text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg transition-colors shadow-none cursor-pointer"
            >
              {isOpeningAdvanced ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <PencilRuler className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">Advanced Editor</span>
              <span className="sm:hidden">Editor</span>
            </Button>

            <div className="w-px h-4 bg-slate-200 mx-0.5" />

            <DialogClose asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                aria-label="Close Preview"
              >
                <X className="h-4 w-4" />
              </Button>
            </DialogClose>
          </div>
        </DialogHeader>

        {/* Full-bleed Chart Artboard Viewport */}
        <div className="flex-1 min-h-0 overflow-hidden flex flex-col relative">
          <div
            ref={containerRef}
            className="w-full h-full relative z-10 flex items-center justify-center overflow-hidden"
            style={{
              scrollbarWidth: "thin",
              scrollbarColor: "#cbd5e1 #f1f5f9",
              touchAction: "none",
              backgroundColor:
                canvasBgType === "transparent" ? "#f8fafc" : canvasBgColor,
              backgroundImage:
                canvasBgType === "transparent"
                  ? `linear-gradient(45deg, #f1f5f9 25%, transparent 25%), linear-gradient(-45deg, #f1f5f9 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #f1f5f9 75%), linear-gradient(-45deg, transparent 75%, #f1f5f9 75%)`
                  : undefined,
              backgroundSize:
                canvasBgType === "transparent" ? "20px 20px" : undefined,
              backgroundPosition:
                canvasBgType === "transparent"
                  ? "0 0, 0 10px, 10px -10px, -10px 0px"
                  : undefined,
            }}
          >
            {isLoading ? (
              <div className="flex flex-col items-center justify-center gap-3 text-slate-500">
                <Loader2 className="h-9 w-9 animate-spin text-indigo-600" />
                <p className="text-xs font-medium">Loading chart preview...</p>
              </div>
            ) : error ? (
              <div className="flex flex-col items-center justify-center gap-4 text-red-500 px-6 text-center max-w-sm">
                <AlertCircle className="h-9 w-9 text-red-500" />
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    Preview Error
                  </p>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                    {error}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => window.location.reload()}
                  className="border-red-200 text-red-600 hover:bg-red-50"
                >
                  Retry
                </Button>
              </div>
            ) : liveConversation.snapshot?.chartData ? (
              isTemplateMode ? (
                <TemplateChartPreview readOnly zoomPan={zoomPan} />
              ) : (
                <ChartPreviewCanvas
                  chartContainerRef={containerRef as any}
                  chartConfig={liveConversation.snapshot?.chartConfig}
                  elevatedArtboard
                  zoomPan={zoomPan}
                />
              )
            ) : (
              <div className="flex items-center justify-center text-slate-400 text-sm">
                <p>No preview available</p>
              </div>
            )}
          </div>
        </div>

        {/* Anchored Bottom Studio HUD Bar (h-10, crisp light surface mirroring ModernWorkspaceBottomBar) */}
        {hasPreviewContent && (
          <div className="h-10 min-h-[40px] px-3.5 bg-white border-t border-slate-200 flex items-center justify-between gap-2.5 select-none flex-shrink-0 z-20 antialiased text-slate-700">
            {/* Left: Canvas Dimensions + Pan Toggle */}
            <div className="flex items-center gap-2 min-w-0">
              <span className="hidden xs:inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 tabular-nums">
                <Ruler className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                {chartWidth} × {chartHeight} px
              </span>
              <div className="hidden xs:block w-px h-3.5 bg-slate-200" />
              <button
                type="button"
                onClick={() => zoomPan.setPanMode(!zoomPan.panMode)}
                className={cn(
                  "h-7 px-2 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer outline-none",
                  zoomPan.panMode
                    ? "bg-indigo-50 text-indigo-700 border-indigo-200 font-semibold"
                    : "border-transparent text-slate-600 hover:border-slate-200 hover:bg-slate-50 hover:text-slate-900"
                )}
                title={zoomPan.panMode ? "Disable Pan Mode" : "Enable Pan Mode"}
              >
                <Hand className="w-3.5 h-3.5 shrink-0" strokeWidth={1.8} />
                <span className="hidden sm:inline">Pan</span>
              </button>
            </div>

            {/* Right: Zoom Controls + Reset */}
            <div className="flex items-center gap-1 flex-shrink-0">
              <button
                type="button"
                onClick={zoomPan.handleZoomOut}
                className="h-7 w-7 rounded-lg border border-transparent hover:border-slate-200 hover:bg-slate-50 text-slate-600 hover:text-slate-900 flex items-center justify-center transition-colors cursor-pointer"
                title="Zoom Out"
                aria-label="Zoom Out"
              >
                <ZoomOut className="w-3.5 h-3.5" strokeWidth={1.8} />
              </button>

              <div className="hidden sm:flex items-center w-24 md:w-28 px-1">
                <Slider
                  min={0}
                  max={ZOOM_VALUES.length - 1}
                  step={1}
                  value={[closestIndex]}
                  onValueChange={(value) => {
                    const newZoomPct = ZOOM_VALUES[value[0]]
                    zoomPan.setZoom(newZoomPct / 100)
                  }}
                  className="cursor-pointer [&>span:first-child]:h-1.5 [&>span:first-child]:bg-slate-200 [&>span:first-child>span]:bg-indigo-600 [&_[role=slider]]:h-3.5 [&_[role=slider]]:w-3.5 [&_[role=slider]]:border-indigo-600 [&_[role=slider]]:bg-white"
                  aria-label="Zoom level"
                />
              </div>

              <button
                type="button"
                onClick={zoomPan.handleZoomIn}
                className="h-7 w-7 rounded-lg border border-transparent hover:border-slate-200 hover:bg-slate-50 text-slate-600 hover:text-slate-900 flex items-center justify-center transition-colors cursor-pointer"
                title="Zoom In"
                aria-label="Zoom In"
              >
                <ZoomIn className="w-3.5 h-3.5" strokeWidth={1.8} />
              </button>

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className="h-7 min-w-[48px] px-2 rounded-lg border border-transparent hover:border-slate-200 hover:bg-slate-50 text-xs font-semibold tabular-nums text-slate-700 transition-colors cursor-pointer"
                    title="Zoom presets"
                  >
                    {currentZoomPct}%
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  side="top"
                  className="w-48 p-1.5 z-[9999] rounded-xl border-slate-200 shadow-lg font-sans"
                >
                  <DropdownMenuItem
                    onClick={() => {
                      zoomPan.setZoom(1)
                      zoomPan.setPanOffset({ x: 0, y: 0 })
                    }}
                    className="text-xs py-1.5 rounded-lg cursor-pointer font-medium text-slate-700 focus:bg-indigo-50 focus:text-indigo-700"
                  >
                    100% (Fit to View)
                  </DropdownMenuItem>
                  {!isResponsive && (
                    <DropdownMenuItem
                      onClick={applyFullDimension}
                      className="text-xs py-1.5 rounded-lg cursor-pointer font-medium text-slate-700 focus:bg-indigo-50 focus:text-indigo-700"
                    >
                      Full Dimension ({chartWidth}×{chartHeight})
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuSeparator className="my-1 bg-slate-100" />
                  <DropdownMenuItem
                    onClick={() => {
                      zoomPan.setZoom(1)
                      zoomPan.setPanOffset({ x: 0, y: 0 })
                      zoomPan.setPanMode(false)
                    }}
                    className="text-xs py-1.5 rounded-lg cursor-pointer font-medium text-slate-600 focus:bg-slate-100"
                  >
                    <RotateCcw className="w-3.5 h-3.5 mr-2" />
                    Reset View
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
