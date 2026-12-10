"use client"

import React, { useState, useEffect, useLayoutEffect, useRef, useMemo } from "react"
import { GeistSans } from "geist/font/sans"
import { Chart as ChartJS } from "chart.js"
import "@/lib/chart-registration"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { type Conversation, useHistoryStore } from "@/lib/history-store"
import { dataService } from "@/lib/data-service"
import { toast } from "sonner"
import { getChartTypeBadgeClass, formatChartTypeName } from "@/lib/chart-type-meta"
import { getBackgroundConfig, parseDimension } from "@/lib/utils/dimension-utils"
import { copyConversationShareLink, openConversationShareLink } from "@/lib/share-utils"
import { exportChartDataAsCSV } from "@/lib/utils/csv-export"
import { sanitizeHTML } from "@/lib/utils/sanitize"
import {
  Eye,
  Download,
  Share2,
  Trash2,
  MoreVertical,
  Copy,
  ExternalLink,
  PencilRuler,
  Calendar,
  BarChart3,
  LayoutTemplate,
  Activity,
  Pencil,
  Loader2,
  MessageSquare,
  PieChart,
  LineChart,
  Sparkles,
  FileImage,
  Image as ImageIcon,
  FileCode,
  FileText,
} from "lucide-react"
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
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"

import { DecorationShapeRenderer } from "@/components/decorations/DecorationShapeRenderer"
import { getShapeLayer } from "@/lib/stores/decoration-store"
import { useFormatGalleryStore, stripUnsavedFormatPrefix, findFormatInCatalog } from "@/lib/stores/format-gallery-store"
import { renderFormat } from "@/lib/variant-engine"
import { FormatRenderer } from "@/components/gallery/FormatRenderer"
import { ChartGenerator } from "@/lib/chart_generator"
import {
  buildBindingContext,
  hasBindingTokens,
  resolveTemplateString,
} from "@/lib/data-binding"

const EXPORT_QUALITY_TIERS = [
  { scale: 4, title: "Crystal Clear (4x)", subtitle: "Maximum clarity · Print-ready", badge: "UHD" },
  { scale: 3, title: "High Quality (3x)", subtitle: "Very sharp · Presentations & 4K", badge: "3K" },
  { scale: 2, title: "Enhanced (2x)", subtitle: "Crisp · Web & social", badge: "2K" },
  { scale: 1, title: "Normal (1x)", subtitle: "Standard resolution · Light size", badge: "1x" },
] as const

interface ChartCardProps {
  conversation: Conversation
  viewMode: "grid" | "list"
  deferSnapshotFetch?: boolean
  onPreview: (conv: Conversation) => void
  onEdit: (conv: Conversation) => void
  onEditInAdvanced: (conv: Conversation) => void
}

/** Shared canvas background layer for scaled chart/template thumbnails */
function CardCanvasBackground({ bg }: { bg: any }) {
  if (!bg || bg.type === "color" || bg.type === undefined) {
    return (
      <div
        className="absolute inset-0"
        style={{
          backgroundColor: bg?.color || "#ffffff",
          opacity: (bg?.opacity ?? 100) / 100,
        }}
      />
    )
  }
  if (bg.type === "gradient") {
    const color1 = bg.gradientColor1 || bg.gradientStart || "#ffffff"
    const color2 = bg.gradientColor2 || bg.gradientEnd || "#000000"
    const direction = bg.gradientDirection || "to right"
    const gradient =
      bg.gradientType === "radial"
        ? `radial-gradient(circle, ${color1}, ${color2})`
        : `linear-gradient(${direction}, ${color1}, ${color2})`
    return (
      <div
        className="absolute inset-0"
        style={{ backgroundImage: gradient, opacity: (bg.opacity ?? 100) / 100 }}
      />
    )
  }
  if (bg.type === "image" && bg.imageUrl) {
    const size =
      bg.imageFit === "fill"
        ? "100% 100%"
        : bg.imageFit === "contain"
        ? "contain"
        : "cover"
    return (
      <div
        className="absolute inset-0 overflow-hidden"
        style={{
          backgroundColor:
            bg.imageWhiteBase !== false ? bg.imageBaseColor || "#ffffff" : "transparent",
        }}
      >
        <div
          className="absolute inset-0"
          style={{
            backgroundImage: `url(${bg.imageUrl})`,
            backgroundSize: size,
            backgroundPosition: "center",
            backgroundRepeat: "no-repeat",
            opacity: (bg.opacity ?? 100) / 100,
            filter: bg.blur ? `blur(${bg.blur}px)` : "none",
          }}
        />
      </div>
    )
  }
  return null
}

/**
 * ChartCard renders saved charts/templates in Grid (VariantCard-inspired)
 * and List rows with Slate + Indigo tokens and full AI/Editor action parity.
 */
export const ChartCard = React.memo(function ChartCard({
  conversation,
  viewMode,
  deferSnapshotFetch = false,
  onPreview,
  onEdit,
  onEditInAdvanced,
}: ChartCardProps) {
  const deleteConversation = useHistoryStore((s) => s.deleteConversation)
  const updateConversation = useHistoryStore((s) => s.updateConversation)
  const cachedSnapshot = useHistoryStore((s) => s.snapshotCache[conversation.id])
  const [showDeleteDialog, setShowDeleteDialog] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [showRenameDialog, setShowRenameDialog] = useState(false)
  const [newName, setNewName] = useState(conversation.title)
  const [isRenaming, setIsRenaming] = useState(false)
  const renameInputRef = useRef<HTMLInputElement>(null)

  // Viewport-aware live preview states
  const [isVisible, setIsVisible] = useState(false)
  const [snapshotData, setSnapshotData] = useState<{
    chartType: string
    chartData: any
    chartConfig: any
    is_template_mode?: boolean
    template_structure?: any
    template_content?: any
  } | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [fetchError, setFetchError] = useState<string | null>(null)

  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (viewMode !== "grid") {
      setIsVisible(false)
      return
    }
    const el = containerRef.current
    if (!el) return

    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsVisible(entry.isIntersecting)
      },
      { rootMargin: "200px" }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [viewMode])

  const sourceSnapshot =
    cachedSnapshot || (conversation.snapshot?.chartData ? conversation.snapshot : null)

  // Hydrate card preview from batch-cached snapshot (or single-card fetch fallback)
  useEffect(() => {
    if (viewMode !== "grid") return
    if (snapshotData) return

    if (sourceSnapshot && sourceSnapshot.chartData) {
      let cancelled = false
      const runImmediateLoad = async () => {
        let templateStructure = sourceSnapshot.template_structure
        const immediateFormatData = (sourceSnapshot.chartConfig as any)?.formatData
        if (immediateFormatData?.formatSnapshot?.skeleton) {
          templateStructure = immediateFormatData.formatSnapshot.skeleton
        } else if (
          immediateFormatData?.formatId &&
          (!templateStructure || templateStructure.isFormatReference || !templateStructure.zones)
        ) {
          const fmtStore = useFormatGalleryStore.getState()
          const catalogMatch = findFormatInCatalog(
            immediateFormatData.formatId,
            fmtStore.formats,
            fmtStore.userFormats,
            fmtStore.unsavedTemplates
          )
          if (catalogMatch?.skeleton) {
            templateStructure = catalogMatch.skeleton
          } else {
            setIsLoading(true)
            try {
              const formatRes = await dataService.getFormat(
                stripUnsavedFormatPrefix(immediateFormatData.formatId) || immediateFormatData.formatId
              )
              if (!cancelled && formatRes.data && formatRes.data.skeleton) {
                templateStructure = formatRes.data.skeleton
              }
            } catch (e) {
              console.error("Failed to fetch format skeleton on immediate load", e)
            } finally {
              if (!cancelled) setIsLoading(false)
            }
          }
        }
        if (!cancelled) {
          const savedDecos =
            (sourceSnapshot.chartConfig as any)?.decorationShapes ||
            sourceSnapshot.template_structure?.decorations
          if (templateStructure && Array.isArray(savedDecos)) {
            templateStructure = { ...templateStructure, decorations: savedDecos }
          }
          setSnapshotData({
            chartType: sourceSnapshot.chartType,
            chartData: sourceSnapshot.chartData,
            chartConfig: sourceSnapshot.chartConfig,
            is_template_mode: sourceSnapshot.is_template_mode || false,
            template_structure: templateStructure,
            template_content: sourceSnapshot.template_content,
          })
        }
      }
      runImmediateLoad()
      return () => {
        cancelled = true
      }
    }

    if (deferSnapshotFetch || !isVisible) return

    let cancelled = false
    const loadSnapshot = async () => {
      setIsLoading(true)
      setFetchError(null)
      try {
        const response = await dataService.getCurrentChartSnapshot(conversation.id)
        if (response.error) {
          throw new Error(response.error)
        }
        if (!cancelled && response.data) {
          let templateStructure = response.data.template_structure
          const loadedFormatData = response.data.chart_config?.formatData
          if (loadedFormatData?.formatSnapshot?.skeleton) {
            templateStructure = loadedFormatData.formatSnapshot.skeleton
          } else if (
            loadedFormatData?.formatId &&
            (!templateStructure || templateStructure.isFormatReference || !templateStructure.zones)
          ) {
            const fmtStore = useFormatGalleryStore.getState()
            const catalogMatch = findFormatInCatalog(
              loadedFormatData.formatId,
              fmtStore.formats,
              fmtStore.userFormats,
              fmtStore.unsavedTemplates
            )
            if (catalogMatch?.skeleton) {
              templateStructure = catalogMatch.skeleton
            } else {
              try {
                const formatRes = await dataService.getFormat(
                  stripUnsavedFormatPrefix(loadedFormatData.formatId) || loadedFormatData.formatId
                )
                if (formatRes.data && formatRes.data.skeleton) {
                  templateStructure = formatRes.data.skeleton
                }
              } catch (e) {
                console.error("Failed to fetch format skeleton in card", e)
              }
            }
          }

          if (!cancelled) {
            const savedDecos =
              response.data.chart_config?.decorationShapes ||
              response.data.template_structure?.decorations
            if (templateStructure && Array.isArray(savedDecos)) {
              templateStructure = { ...templateStructure, decorations: savedDecos }
            }
            setSnapshotData({
              chartType: response.data.chart_type,
              chartData: response.data.chart_data,
              chartConfig: response.data.chart_config,
              is_template_mode: response.data.is_template_mode || false,
              template_structure: templateStructure,
              template_content: response.data.template_content,
            })
          }
        }
      } catch (err: any) {
        if (!cancelled) {
          console.warn(`Failed to lazy-load preview snapshot for card ${conversation.id}:`, err)
          setFetchError("Preview unavailable")
        }
      } finally {
        if (!cancelled) setIsLoading(false)
      }
    }
    loadSnapshot()
    return () => {
      cancelled = true
    }
  }, [isVisible, conversation.id, sourceSnapshot, deferSnapshotFetch, snapshotData, viewMode])

  const [templateScale, setTemplateScale] = useState<number | null>(null)
  const [isChartReady, setIsChartReady] = useState(false)

  useLayoutEffect(() => {
    if (!containerRef.current || !snapshotData || viewMode !== "grid" || !isVisible) {
      setTemplateScale(null)
      setIsChartReady(false)
      return
    }

    const updateScale = () => {
      if (!containerRef.current || !snapshotData) return
      const containerWidth = containerRef.current.clientWidth
      const containerHeight = containerRef.current.clientHeight
      if (containerWidth <= 0 || containerHeight <= 0) return

      let contentW: number, contentH: number
      if (snapshotData.template_structure) {
        const isFormat = !!snapshotData.template_structure.zones
        contentW = isFormat
          ? snapshotData.template_structure.dimensions?.width || 800
          : snapshotData.template_structure.width || 800
        contentH = isFormat
          ? snapshotData.template_structure.dimensions?.height || 600
          : snapshotData.template_structure.height || 600
      } else {
        const parseDim = (val: any, fallback: number): number => {
          if (typeof val === "number") return val
          if (typeof val === "string") {
            const parsed = parseInt(val, 10)
            return isNaN(parsed) ? fallback : parsed
          }
          return fallback
        }
        contentW = parseDim(snapshotData.chartConfig?.width, 800)
        contentH = parseDim(snapshotData.chartConfig?.height, 600)
      }

      const nextScale = Math.min(containerWidth / contentW, containerHeight / contentH)
      if (nextScale > 0 && Number.isFinite(nextScale)) {
        setTemplateScale(nextScale)
      }
    }

    updateScale()
    const resizeObserver = new ResizeObserver(updateScale)
    resizeObserver.observe(containerRef.current)
    return () => resizeObserver.disconnect()
  }, [snapshotData, viewMode, isVisible])

  useEffect(() => {
    if (
      !isVisible ||
      !snapshotData ||
      templateScale === null ||
      isLoading ||
      fetchError ||
      viewMode !== "grid"
    ) {
      setIsChartReady(false)
      return
    }

    let raf1 = 0
    let raf2 = 0
    raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        setIsChartReady(true)
      })
    })
    return () => {
      cancelAnimationFrame(raf1)
      cancelAnimationFrame(raf2)
    }
  }, [isVisible, snapshotData, templateScale, isLoading, fetchError, viewMode])

  useEffect(() => {
    if (showRenameDialog && renameInputRef.current) {
      setTimeout(() => {
        renameInputRef.current?.focus()
        renameInputRef.current?.select()
      }, 100)
    }
  }, [showRenameDialog])

  const handleRename = async () => {
    if (!newName.trim() || newName === conversation.title) {
      setShowRenameDialog(false)
      return
    }
    setIsRenaming(true)
    try {
      const result = await dataService.updateConversation(conversation.id, {
        title: newName.trim(),
      })
      if (result.error) {
        throw new Error(result.error)
      }
      updateConversation(conversation.id, { title: newName.trim() })
      toast.success("Chart renamed successfully")
      setShowRenameDialog(false)
    } catch (error) {
      console.error("Rename error:", error)
      toast.error("Failed to rename chart")
    } finally {
      setIsRenaming(false)
    }
  }

  const handleConfirmDelete = async () => {
    setIsDeleting(true)
    try {
      await deleteConversation(conversation.id)
      toast.success("Chart deleted successfully")
      setShowDeleteDialog(false)
    } catch {
      toast.error("Failed to delete chart")
    } finally {
      setIsDeleting(false)
    }
  }

  const ensureExportSnapshot = async () => {
    let activeSnapshot = snapshotData || sourceSnapshot || conversation.snapshot
    if (!activeSnapshot?.chartData) {
      try {
        const response = await dataService.getCurrentChartSnapshot(conversation.id)
        if (response.data) {
          let templateStructure = response.data.template_structure
          const fmtData = response.data.chart_config?.formatData
          if (fmtData?.formatSnapshot?.skeleton) {
            templateStructure = fmtData.formatSnapshot.skeleton
          } else if (
            fmtData?.formatId &&
            (!templateStructure || templateStructure.isFormatReference || !templateStructure.zones)
          ) {
            const fmtStore = useFormatGalleryStore.getState()
            const catalogMatch = findFormatInCatalog(
              fmtData.formatId,
              fmtStore.formats,
              fmtStore.userFormats,
              fmtStore.unsavedTemplates
            )
            if (catalogMatch?.skeleton) {
              templateStructure = catalogMatch.skeleton
            } else {
              const fmtRes = await dataService.getFormat(
                stripUnsavedFormatPrefix(fmtData.formatId) || fmtData.formatId
              )
              if (fmtRes.data?.skeleton) templateStructure = fmtRes.data.skeleton
            }
          }
          activeSnapshot = {
            chartType: response.data.chart_type,
            chartData: response.data.chart_data,
            chartConfig: response.data.chart_config,
            is_template_mode: response.data.is_template_mode || false,
            template_structure: templateStructure,
            template_content: response.data.template_content,
          } as any
        }
      } catch (e) {
        console.error("Failed to load snapshot for export", e)
      }
    }
    return activeSnapshot
  }

  const triggerBlobDownload = (href: string, downloadName: string) => {
    const link = document.createElement("a")
    link.href = href
    link.download = downloadName
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  const handleExportImage = async (format: "png" | "jpeg", scale: number) => {
    const activeSnapshot = await ensureExportSnapshot()
    if (!activeSnapshot?.chartData) {
      toast.error("Chart data unavailable; opening preview...")
      onPreview(conversation)
      return
    }

    const cleanTitle = (conversation.title || "chart").replace(/[^a-z0-9]/gi, "_")
    const snapshotIsTemplate = Boolean(
      conversation.is_template_mode ||
        activeSnapshot.is_template_mode ||
        isTemplateMode
    )
    const snapshotIsFormat = Boolean(
      activeSnapshot.template_structure?.zones || isFormat
    )
    const label = `${scale}x ${format.toUpperCase()}`

    try {
      // 1. Format blueprint export (captures scaled card DOM via captureElementToDataUrl)
      if (snapshotIsFormat && activeSnapshot.template_structure) {
        const target = containerRef.current?.querySelector(".origin-top-left") as HTMLElement | null
        if (!target || !containerRef.current?.contains(target)) {
          toast.info("Opening preview to export high-res image...")
          onPreview(conversation)
          return
        }
        toast.loading(`Exporting ${label}...`, { id: "card-export" })
        const { captureElementToDataUrl } = await import("@/lib/template-export")
        const dims = activeSnapshot.template_structure.dimensions || { width: 800, height: 600 }
        const dataUrl = await captureElementToDataUrl(target, {
          width: dims.width || 800,
          height: dims.height || 600,
          scale,
          format,
          quality: format === "jpeg" ? 0.95 : 1,
        })
        triggerBlobDownload(dataUrl, `${cleanTitle}-${scale}x.${format}`)
        toast.success(`Exported ${label}!`, { id: "card-export" })
        return
      }

      const canvas = containerRef.current?.querySelector("canvas")
      const chart = canvas ? ChartJS.getChart(canvas) : null

      // 2. Classic template export
      if (snapshotIsTemplate && activeSnapshot.template_structure) {
        if (!canvas) {
          toast.info("Opening preview to export template image...")
          onPreview(conversation)
          return
        }
        toast.loading(`Exporting ${label}...`, { id: "card-export" })
        const { downloadTemplateExport } = await import("@/lib/template-export")
        const tpl = { ...activeSnapshot.template_structure }
        if (activeSnapshot.template_content && tpl.textAreas) {
          tpl.textAreas = tpl.textAreas.map((area: any) => ({
            ...area,
            content:
              activeSnapshot.template_content[area.type] !== undefined
                ? activeSnapshot.template_content[area.type]
                : area.content,
          }))
        }
        await downloadTemplateExport(tpl, canvas, activeSnapshot.chartData, activeSnapshot.chartConfig, {
          format,
          fileName: `${cleanTitle}-${scale}x`,
          quality: format === "jpeg" ? 0.95 : 1,
          scale,
        })
        toast.success(`Exported ${label}!`, { id: "card-export" })
        return
      }

      // 3. Standard / Grouped Chart export via ChartJS exportToImage
      if (chart && (chart as any).exportToImage) {
        const cfg = activeSnapshot.chartConfig as any
        const exportWidth = cfg?.width ? parseDimension(cfg.width, 0) || undefined : undefined
        const exportHeight = cfg?.height ? parseDimension(cfg.height, 0) || undefined : undefined
        const rawBg = getBackgroundConfig(cfg)
        const bgConfig =
          format === "jpeg" && rawBg.type === "transparent"
            ? { type: "color", color: "#ffffff" }
            : rawBg

        await (chart as any).exportToImage({
          format,
          background: bgConfig,
          fileName: `${cleanTitle}-${scale}x.${format}`,
          fileNamePrefix: cleanTitle,
          quality: format === "jpeg" ? 0.95 : 1.0,
          exportScale: scale,
          width: exportWidth,
          height: exportHeight,
        })
        toast.success(`Exported ${label}!`)
        return
      }

      // 4. List-view or unmounted fallback
      toast.info("Opening preview to export image...")
      onPreview(conversation)
    } catch (error) {
      console.error("Image export error:", error)
      toast.error(`Failed to export ${format.toUpperCase()}`, { id: "card-export" })
    }
  }

  const handleExportHTML = async () => {
    const activeSnapshot = await ensureExportSnapshot()
    if (!activeSnapshot?.chartData) {
      toast.error("Chart data unavailable for HTML export")
      return
    }

    const cleanTitle = (conversation.title || "chart").replace(/[^a-z0-9]/gi, "_")
    const snapshotIsTemplate = Boolean(
      conversation.is_template_mode ||
        activeSnapshot.is_template_mode ||
        isTemplateMode
    )
    const snapshotIsFormat = Boolean(
      activeSnapshot.template_structure?.zones || isFormat
    )
    const chartMode: "single" | "grouped" =
      conversation.chart_mode === "grouped" ? "grouped" : "single"
    const cfg = (activeSnapshot.chartConfig || {}) as any
    const decShapes =
      cfg?.decorationShapes ||
      cfg?.decorations ||
      activeSnapshot.template_structure?.decorations ||
      []

    try {
      toast.loading("Preparing Interactive HTML...", { id: "card-html-export" })

      if (snapshotIsFormat && activeSnapshot.template_structure) {
        const { downloadFormatExport } = await import("@/lib/template-export")
        const blueprint = {
          id: "board-format",
          name: conversation.title || "Format",
          skeleton: activeSnapshot.template_structure,
        }
        const contentPkg = {
          ...(cfg?.formatData?.contentPackage || activeSnapshot.template_content || {}),
          chartData: activeSnapshot.chartData,
          chartConfig: (() => {
            const { formatData, ...clean } = cfg
            return clean
          })(),
        }
        const ctxImage = cfg?.formatData?.contextualImageUrl || undefined
        const rendered = renderFormat(blueprint as any, contentPkg, activeSnapshot.chartType, ctxImage)
        await downloadFormatExport(rendered, decShapes, {
          fileName: cleanTitle,
          htmlOptions: {
            chartTypeOverride: activeSnapshot.chartType,
            chartDataOverride: activeSnapshot.chartData,
            chartConfigOverride: cfg,
            chartModeOverride: chartMode,
            decorationShapesOverride: decShapes,
            contentPackageOverride: contentPkg,
          },
        })
        toast.success("Interactive HTML downloaded!", { id: "card-html-export" })
        return
      }

      if (snapshotIsTemplate && activeSnapshot.template_structure) {
        const { downloadTemplateExport } = await import("@/lib/template-export")
        const tpl = { ...activeSnapshot.template_structure }
        if (activeSnapshot.template_content && tpl.textAreas) {
          tpl.textAreas = tpl.textAreas.map((area: any) => ({
            ...area,
            content:
              activeSnapshot.template_content[area.type] !== undefined
                ? activeSnapshot.template_content[area.type]
                : area.content,
          }))
        }
        await downloadTemplateExport(tpl, null, activeSnapshot.chartData, cfg, {
          format: "html",
          fileName: cleanTitle,
          htmlOptions: {
            chartTypeOverride: activeSnapshot.chartType,
            chartDataOverride: activeSnapshot.chartData,
            chartConfigOverride: cfg,
            chartModeOverride: chartMode,
            decorationShapesOverride: decShapes,
          },
        })
        toast.success("HTML template downloaded!", { id: "card-html-export" })
        return
      }

      const { downloadChartAsHTML } = await import("@/lib/html-exporter")
      const bgConfig = getBackgroundConfig(cfg)
      const chartWidth = parseDimension(cfg?.width, 800)
      const chartHeight = parseDimension(cfg?.height, 600)

      await downloadChartAsHTML({
        title: conversation.title || "Chart Export",
        width: chartWidth,
        height: chartHeight,
        backgroundColor: bgConfig.color || "#ffffff",
        includeResponsive: true,
        includeAnimations: true,
        includeTooltips: true,
        includeLegend: cfg?.plugins?.legend?.display ?? true,
        fileName: `${cleanTitle}.html`,
        chartTypeOverride: activeSnapshot.chartType,
        chartDataOverride: activeSnapshot.chartData,
        chartConfigOverride: cfg,
        chartModeOverride: chartMode,
        decorationShapesOverride: decShapes,
      })
      toast.success("Interactive HTML downloaded!", { id: "card-html-export" })
    } catch (error) {
      console.error("HTML export error:", error)
      toast.error("Failed to generate HTML", { id: "card-html-export" })
    }
  }

  const handleExportCSV = async () => {
    const activeSnapshot = await ensureExportSnapshot()
    if (!activeSnapshot?.chartData) {
      toast.error("Chart data unavailable for CSV export")
      return
    }
    const cleanTitle = (conversation.title || "chart").replace(/[^a-z0-9]/gi, "_")
    const chartMode: "single" | "grouped" =
      conversation.chart_mode === "grouped" ? "grouped" : "single"
    const firstGroupId =
      activeSnapshot.chartData?.datasets?.find((d: any) => typeof d.groupId === "string")?.groupId ||
      "default"

    exportChartDataAsCSV({
      chartData: activeSnapshot.chartData,
      chartConfig: activeSnapshot.chartConfig || {},
      chartType: activeSnapshot.chartType || "bar",
      chartMode,
      activeDatasetIndex: 0,
      activeGroupId: firstGroupId,
      fileName: `${cleanTitle}.csv`,
    })
    toast.success("CSV data downloaded!")
  }

  const resolvedSnapshotId =
    cachedSnapshot?.id || conversation.snapshot?.id || undefined

  const formatDate = (timestamp: number) =>
    new Date(timestamp).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    })

  const getDimensionText = () => {
    const config = snapshotData?.chartConfig ?? conversation.snapshot?.chartConfig
    if (!config) return ""
    const isResp = config.responsive !== false && !config.manualDimensions
    if (isResp) return "Responsive"
    const w = String(config.width || "800").replace("px", "")
    const h = String(config.height || "600").replace("px", "")
    return `${w}×${h}`
  }

  const isTemplateMode = !!(
    conversation.is_template_mode ||
    conversation.snapshot?.is_template_mode ||
    snapshotData?.is_template_mode
  )

  const isFormat = !!(
    snapshotData?.template_structure?.zones ||
    conversation.snapshot?.template_structure?.zones
  )

  const renderedFormat = useMemo(() => {
    if (!isFormat || !snapshotData?.template_structure) return null
    try {
      const blueprint = {
        id: "card-format",
        name: "Card Format",
        skeleton: snapshotData.template_structure,
      }
      const contentPkg =
        snapshotData.chartConfig?.formatData?.contentPackage ||
        snapshotData.template_content ||
        {}
      const ctxImage =
        snapshotData.chartConfig?.formatData?.contextualImageUrl || undefined

      if (snapshotData.chartData) {
        contentPkg.chartData = snapshotData.chartData
      }
      if (snapshotData.chartConfig) {
        const { formatData, ...cleanConfig } = snapshotData.chartConfig
        contentPkg.chartConfig = cleanConfig
      }

      return renderFormat(blueprint as any, contentPkg, snapshotData.chartType, ctxImage)
    } catch (err) {
      console.error("Failed to render format in card", err)
      return null
    }
  }, [isFormat, snapshotData])

  const cardBindingContext = useMemo(() => {
    if (!snapshotData?.chartData) return null
    const contentPkg =
      snapshotData.chartConfig?.formatData?.contentPackage ||
      snapshotData.template_content ||
      null
    return buildBindingContext({
      chartType: snapshotData.chartType || "bar",
      chartData: snapshotData.chartData,
      chartConfig: snapshotData.chartConfig || {},
      chartMode: conversation.chart_mode === "grouped" ? "grouped" : "single",
      activeDatasetIndex: 0,
      chartTitle: conversation.title || null,
      contentPackage: contentPkg,
    })
  }, [snapshotData, conversation.chart_mode, conversation.title])

  const getChartIcon = (sizeClass = "w-6 h-6") => {
    if (isTemplateMode) return <LayoutTemplate className={`${sizeClass} text-amber-600`} />
    const type = conversation.snapshot?.chartType
    switch (type) {
      case "pie":
      case "doughnut":
      case "polarArea":
        return <PieChart className={`${sizeClass} text-indigo-600`} />
      case "line":
      case "radar":
        return <LineChart className={`${sizeClass} text-emerald-600`} />
      case "scatter":
      case "bubble":
        return <Activity className={`${sizeClass} text-amber-600`} />
      default:
        return <BarChart3 className={`${sizeClass} text-indigo-600`} />
    }
  }

  const actionMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-7 w-7 sm:h-8 sm:w-8 p-0 border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-indigo-700 hover:border-indigo-200 transition-colors shadow-none rounded-lg cursor-pointer"
          title="Actions"
          aria-label="Actions"
        >
          <MoreVertical className="h-3.5 w-3.5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-52 z-50 font-sans rounded-xl border-slate-200 shadow-lg p-1.5"
      >
        {/* 1. Rename */}
        <DropdownMenuItem
          onSelect={() => {
            setNewName(conversation.title)
            setShowRenameDialog(true)
          }}
          className="focus:bg-indigo-50 focus:text-indigo-700 text-xs py-1.5 rounded-lg cursor-pointer"
        >
          <Pencil className="h-3.5 w-3.5 mr-2 text-slate-500" />
          Rename
        </DropdownMenuItem>

        {/* 2. Edit with AI */}
        <DropdownMenuItem
          onClick={() => onEdit(conversation)}
          className="focus:bg-indigo-50 focus:text-indigo-700 text-xs py-1.5 rounded-lg cursor-pointer"
        >
          <Sparkles className="h-3.5 w-3.5 mr-2 text-indigo-600" />
          Edit with AI
        </DropdownMenuItem>

        {/* 3. Advanced Editor */}
        <DropdownMenuItem
          onClick={() => onEditInAdvanced(conversation)}
          className="focus:bg-indigo-50 focus:text-indigo-700 text-xs py-1.5 rounded-lg cursor-pointer"
        >
          <PencilRuler className="h-3.5 w-3.5 mr-2 text-slate-500" />
          Advanced Editor
        </DropdownMenuItem>

        {/* 4. Share Submenu (Copy or Open Share / Embed Links) */}
        <DropdownMenuSub>
          <DropdownMenuSubTrigger className="focus:bg-indigo-50 focus:text-indigo-700 text-xs py-1.5 rounded-lg cursor-pointer">
            <Share2 className="h-3.5 w-3.5 mr-2 text-slate-500" />
            <span>Share</span>
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="w-48 p-1.5 rounded-xl border-slate-200 shadow-lg font-sans z-[60]">
            <div className="px-2 py-1 text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
              Public Link
            </div>
            <DropdownMenuItem
              onClick={() =>
                void copyConversationShareLink({
                  conversationId: conversation.id,
                  snapshotId: resolvedSnapshotId,
                  embed: false,
                })
              }
              className="focus:bg-indigo-50 focus:text-indigo-700 text-xs py-1.5 rounded-lg cursor-pointer"
            >
              <Copy className="h-3.5 w-3.5 mr-2 text-slate-500" />
              Copy Link
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() =>
                void openConversationShareLink({
                  conversationId: conversation.id,
                  snapshotId: resolvedSnapshotId,
                  embed: false,
                })
              }
              className="focus:bg-indigo-50 focus:text-indigo-700 text-xs py-1.5 rounded-lg cursor-pointer"
            >
              <ExternalLink className="h-3.5 w-3.5 mr-2 text-slate-500" />
              Share / Open Link
            </DropdownMenuItem>
            <DropdownMenuSeparator className="my-1 bg-slate-100" />
            <div className="px-2 py-1 text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
              Embed
            </div>
            <DropdownMenuItem
              onClick={() =>
                void copyConversationShareLink({
                  conversationId: conversation.id,
                  snapshotId: resolvedSnapshotId,
                  embed: true,
                })
              }
              className="focus:bg-indigo-50 focus:text-indigo-700 text-xs py-1.5 rounded-lg cursor-pointer"
            >
              <Copy className="h-3.5 w-3.5 mr-2 text-slate-500" />
              Copy Embed Link
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() =>
                void openConversationShareLink({
                  conversationId: conversation.id,
                  snapshotId: resolvedSnapshotId,
                  embed: true,
                })
              }
              className="focus:bg-indigo-50 focus:text-indigo-700 text-xs py-1.5 rounded-lg cursor-pointer"
            >
              <ExternalLink className="h-3.5 w-3.5 mr-2 text-slate-500" />
              Open Embed View
            </DropdownMenuItem>
          </DropdownMenuSubContent>
        </DropdownMenuSub>

        {/* 5. Download Submenu (Full export suite matching ModernEditorTopBar) */}
        <DropdownMenuSub>
          <DropdownMenuSubTrigger className="focus:bg-indigo-50 focus:text-indigo-700 text-xs py-1.5 rounded-lg cursor-pointer">
            <Download className="h-3.5 w-3.5 mr-2 text-slate-500" />
            <span>Download</span>
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="w-52 p-1.5 rounded-xl border-slate-200 shadow-lg font-sans z-[60]">
            <div className="px-2 py-1 text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
              {isTemplateMode ? "Export Template" : "Export Chart"}
            </div>

            <DropdownMenuSub>
              <DropdownMenuSubTrigger className="flex items-center gap-2 px-2 py-1.5 text-xs font-medium cursor-pointer rounded-lg hover:bg-slate-100">
                <FileImage className="h-3.5 w-3.5 text-indigo-600" />
                <span>PNG Image</span>
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="w-60 p-1.5 rounded-xl border-slate-200 shadow-lg z-[70]">
                <div className="px-2 py-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                  PNG Quality
                </div>
                {EXPORT_QUALITY_TIERS.map((tier) => (
                  <DropdownMenuItem
                    key={`png-${tier.scale}`}
                    onClick={() => void handleExportImage("png", tier.scale)}
                    className="flex items-center justify-between py-2 rounded-lg cursor-pointer focus:bg-indigo-50"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {tier.scale === 4 ? (
                        <Sparkles className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
                      ) : (
                        <FileImage
                          className={`h-3.5 w-3.5 shrink-0 ${
                            tier.scale === 3
                              ? "text-blue-600"
                              : tier.scale === 2
                              ? "text-slate-600"
                              : "text-slate-400"
                          }`}
                        />
                      )}
                      <div className="flex flex-col min-w-0">
                        <span className="font-semibold text-xs text-slate-900 truncate">
                          {tier.title}
                        </span>
                        <span className="text-[10px] text-slate-500 truncate">
                          {tier.subtitle}
                        </span>
                      </div>
                    </div>
                    <span
                      className={`text-[9px] font-bold px-1.5 py-0.5 rounded shrink-0 ml-1 ${
                        tier.scale === 4
                          ? "bg-indigo-100 text-indigo-700"
                          : tier.scale === 3
                          ? "bg-blue-100 text-blue-700"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {tier.badge}
                    </span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>

            <DropdownMenuSub>
              <DropdownMenuSubTrigger className="flex items-center gap-2 px-2 py-1.5 text-xs font-medium cursor-pointer rounded-lg hover:bg-slate-100">
                <ImageIcon className="h-3.5 w-3.5 text-amber-600" />
                <span>JPEG Image</span>
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="w-60 p-1.5 rounded-xl border-slate-200 shadow-lg z-[70]">
                <div className="px-2 py-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                  JPEG Quality
                </div>
                {EXPORT_QUALITY_TIERS.map((tier) => (
                  <DropdownMenuItem
                    key={`jpeg-${tier.scale}`}
                    onClick={() => void handleExportImage("jpeg", tier.scale)}
                    className="flex items-center justify-between py-2 rounded-lg cursor-pointer focus:bg-amber-50"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {tier.scale === 4 ? (
                        <Sparkles className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                      ) : (
                        <ImageIcon
                          className={`h-3.5 w-3.5 shrink-0 ${
                            tier.scale === 3
                              ? "text-blue-600"
                              : tier.scale === 2
                              ? "text-slate-600"
                              : "text-slate-400"
                          }`}
                        />
                      )}
                      <div className="flex flex-col min-w-0">
                        <span className="font-semibold text-xs text-slate-900 truncate">
                          {tier.title}
                        </span>
                        <span className="text-[10px] text-slate-500 truncate">
                          {tier.subtitle}
                        </span>
                      </div>
                    </div>
                    <span
                      className={`text-[9px] font-bold px-1.5 py-0.5 rounded shrink-0 ml-1 ${
                        tier.scale === 4
                          ? "bg-amber-100 text-amber-700"
                          : tier.scale === 3
                          ? "bg-blue-100 text-blue-700"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {tier.badge}
                    </span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>

            <DropdownMenuSeparator className="my-1 bg-slate-100" />

            <DropdownMenuItem
              onClick={() => void handleExportHTML()}
              className="flex items-center gap-2 px-2 py-1.5 text-xs font-medium cursor-pointer rounded-lg focus:bg-emerald-50"
            >
              <FileCode className="h-3.5 w-3.5 text-emerald-600" />
              <span>Interactive HTML</span>
            </DropdownMenuItem>

            <DropdownMenuItem
              onClick={() => void handleExportCSV()}
              className="flex items-center gap-2 px-2 py-1.5 text-xs font-medium cursor-pointer rounded-lg focus:bg-slate-100"
            >
              <FileText className="h-3.5 w-3.5 text-slate-500" />
              <span>CSV Data</span>
            </DropdownMenuItem>
          </DropdownMenuSubContent>
        </DropdownMenuSub>

        <DropdownMenuSeparator className="my-1 bg-slate-100" />

        {/* 6. Delete */}
        <DropdownMenuItem
          onSelect={() => setShowDeleteDialog(true)}
          className="text-red-600 focus:text-red-600 focus:bg-red-50 text-xs py-1.5 rounded-lg cursor-pointer"
        >
          <Trash2 className="h-3.5 w-3.5 mr-2" />
          Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )

  const sharedDialogs = (
    <>
      {/* Rename Dialog */}
      <Dialog
        open={showRenameDialog}
        onOpenChange={(open) => {
          if (!isRenaming) setShowRenameDialog(open)
        }}
      >
        <DialogContent
          className={`max-w-md p-5 bg-white border border-slate-200 rounded-xl shadow-xl ${GeistSans.variable} ${GeistSans.className} font-sans`}
          hideCloseButton={isRenaming}
        >
          <DialogHeader className="mb-3">
            <DialogTitle className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <Pencil className="h-4 w-4 text-indigo-600" />
              Rename Chart
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Enter a new name for this saved visualization.
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={(e) => {
              e.preventDefault()
              handleRename()
            }}
          >
            <div className="mb-4 space-y-1.5">
              <Label
                htmlFor={`rename-input-${conversation.id}`}
                className="text-xs font-semibold text-slate-700"
              >
                Chart Name
              </Label>
              <Input
                ref={renameInputRef}
                id={`rename-input-${conversation.id}`}
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="My Awesome Chart"
                className="h-9 text-sm border-slate-200 focus-visible:border-indigo-500 focus-visible:ring-indigo-500/20"
                disabled={isRenaming}
                maxLength={100}
              />
              <p className="text-[11px] text-slate-400 tabular-nums">
                {newName.length}/100 characters
              </p>
            </div>

            <div className="flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowRenameDialog(false)}
                disabled={isRenaming}
                className="h-8 px-3.5 text-xs font-medium border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg shadow-none cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isRenaming}
                className="h-8 px-4 bg-indigo-600 hover:bg-indigo-700 text-xs font-semibold text-white rounded-lg shadow-none cursor-pointer"
              >
                {isRenaming ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                    Saving...
                  </>
                ) : (
                  "Save Name"
                )}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation AlertDialog (replaces window.confirm) */}
      <AlertDialog
        open={showDeleteDialog}
        onOpenChange={(open) => {
          if (!isDeleting) setShowDeleteDialog(open)
        }}
      >
        <AlertDialogContent
          className={`w-[92vw] sm:max-w-[420px] p-5 bg-white border border-slate-200 rounded-xl shadow-xl ${GeistSans.variable} ${GeistSans.className} font-sans`}
        >
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base font-semibold text-slate-900">
              Delete Chart?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-slate-500 leading-relaxed">
              Are you sure you want to delete{" "}
              <strong className="text-slate-800 font-semibold">
                {conversation.title}
              </strong>
              ? This will permanently remove the saved chart and any linked share snapshot.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="mt-2 gap-2">
            <AlertDialogCancel
              disabled={isDeleting}
              className="h-8 px-3.5 text-xs font-medium border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg shadow-none cursor-pointer mt-0"
            >
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={isDeleting}
              onClick={(e) => {
                e.preventDefault()
                void handleConfirmDelete()
              }}
              className="h-8 px-3.5 text-xs font-semibold bg-red-600 hover:bg-red-700 text-white rounded-lg shadow-none cursor-pointer"
            >
              {isDeleting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                  Deleting...
                </>
              ) : (
                "Delete Chart"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )

  const badgeEl = isTemplateMode ? (
    <Badge className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-semibold bg-amber-50 text-amber-700 border-amber-200/80 shadow-none shrink-0">
      <LayoutTemplate className="w-3 h-3 shrink-0" />
      Template
    </Badge>
  ) : (
    <Badge
      className={`${getChartTypeBadgeClass(
        conversation.snapshot?.chartType || ""
      )} border text-[10px] px-2 py-0.5 font-semibold rounded-md shadow-none shrink-0`}
    >
      {formatChartTypeName(conversation.snapshot?.chartType || "Unknown")}
    </Badge>
  )

  if (viewMode === "list") {
    return (
      <>
        <Card className="group border shadow-none border-slate-200/80 bg-white hover:border-indigo-300 hover:shadow-xs transition-[border-color,box-shadow] duration-150 rounded-xl overflow-hidden">
          <div className="p-3 sm:px-4 flex flex-col sm:flex-row sm:items-center sm:justify-between w-full gap-3">
            {/* Left: Icon Tile + Meta */}
            <div className="flex items-center gap-3.5 min-w-0 flex-1">
              <div
                className="flex-shrink-0 w-12 h-12 bg-slate-50/90 [background-image:radial-gradient(#cbd5e1_1px,transparent_1px)] [background-size:10px_10px] rounded-lg border border-slate-200/80 flex items-center justify-center cursor-pointer hover:border-indigo-300 transition-colors relative group/icon overflow-hidden"
                onClick={() => onPreview(conversation)}
                title="Preview Chart"
              >
                <div className="relative z-10">{getChartIcon("w-5 h-5")}</div>
                <div className="absolute inset-0 bg-indigo-500/10 opacity-0 group-hover/icon:opacity-100 transition-opacity flex items-center justify-center">
                  <Eye className="w-4 h-4 text-indigo-700" />
                </div>
              </div>

              <div className="min-w-0 flex-1 flex flex-col justify-center">
                <div className="flex items-center gap-2 min-w-0">
                  <h3
                    className="text-sm font-semibold text-slate-900 truncate hover:text-indigo-700 cursor-pointer transition-colors leading-tight"
                    onClick={() => onPreview(conversation)}
                    title={conversation.title}
                  >
                    {conversation.title}
                  </h3>
                </div>
                <div className="flex flex-wrap items-center gap-2.5 text-[11px] text-slate-500 mt-1">
                  <span className="inline-flex items-center gap-1 shrink-0">
                    <Calendar className="h-3 w-3 text-slate-400 shrink-0" />
                    <span>{formatDate(conversation.timestamp)}</span>
                  </span>
                  {(snapshotData?.chartConfig || conversation.snapshot?.chartConfig) && (
                    <span className="tabular-nums text-slate-400 shrink-0">
                      · {getDimensionText()}
                    </span>
                  )}
                  {conversation.messages.length > 0 && (
                    <span className="inline-flex items-center gap-1 border-l border-slate-200 pl-2.5 shrink-0">
                      <MessageSquare className="h-3 w-3 text-slate-400 shrink-0" />
                      <span className="tabular-nums">
                        {conversation.messages.length} msgs
                      </span>
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Right: Badge + Unified Actions */}
            <div className="flex items-center justify-between sm:justify-end gap-3 flex-shrink-0">
              {badgeEl}
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  onClick={() => onPreview(conversation)}
                  variant="outline"
                  size="sm"
                  className="gap-1.5 h-8 text-xs font-medium border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-indigo-700 hover:border-indigo-200 transition-colors rounded-lg px-2.5 shadow-none cursor-pointer"
                >
                  <Eye className="h-3.5 w-3.5 text-slate-400" />
                  <span className="hidden md:inline">Preview</span>
                </Button>
                <Button
                  type="button"
                  onClick={() => onEdit(conversation)}
                  variant="outline"
                  size="sm"
                  className="gap-1.5 h-8 text-xs font-medium border-slate-200 bg-white text-slate-700 hover:bg-indigo-50/70 hover:text-indigo-700 hover:border-indigo-200 transition-colors rounded-lg px-2.5 shadow-none cursor-pointer"
                  title="Edit with AI Chat"
                >
                  <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
                  <span>AI</span>
                </Button>
                <Button
                  type="button"
                  onClick={() => onEditInAdvanced(conversation)}
                  variant="outline"
                  size="sm"
                  className="gap-1.5 h-8 text-xs font-medium border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-indigo-700 hover:border-indigo-200 transition-colors rounded-lg px-2.5 shadow-none cursor-pointer"
                  title="Open in Advanced Editor"
                >
                  <PencilRuler className="h-3.5 w-3.5 text-slate-500" />
                  <span className="hidden lg:inline">Editor</span>
                </Button>
                {actionMenu}
              </div>
            </div>
          </div>
        </Card>
        {sharedDialogs}
      </>
    )
  }

  // Grid View (VariantCard-aligned Slate + Indigo card surface)
  return (
    <>
      <Card className="group relative flex flex-col overflow-hidden border border-slate-200/80 bg-white shadow-none hover:border-indigo-300 hover:shadow-md rounded-xl transition-[border-color,box-shadow] duration-150">
        {/* Live Preview Stage */}
        <div
          ref={containerRef}
          className="aspect-video w-full bg-slate-50/90 [background-image:radial-gradient(#cbd5e1_1px,transparent_1px)] [background-size:14px_14px] border-b border-slate-100 overflow-hidden cursor-pointer flex items-center justify-center relative"
          onClick={() => onPreview(conversation)}
        >
          {(isLoading ||
            (deferSnapshotFetch && !snapshotData) ||
            (isVisible && !!snapshotData && !fetchError && !isChartReady)) && (
            <div className="absolute inset-0 z-10 flex flex-col justify-end p-5 gap-2.5 bg-slate-50/95 animate-pulse">
              <div className="flex items-end gap-2.5 h-3/5 w-full px-3">
                <div className="flex-1 h-[45%] rounded-t-md bg-slate-200/80" />
                <div className="flex-1 h-[80%] rounded-t-md bg-slate-200/90" />
                <div className="flex-1 h-[60%] rounded-t-md bg-slate-200/80" />
                <div className="flex-1 h-[92%] rounded-t-md bg-slate-200/90" />
                <div className="flex-1 h-[55%] rounded-t-md bg-slate-200/80" />
              </div>
              <div className="h-2 w-2/3 mx-auto rounded-full bg-slate-200/70" />
            </div>
          )}

          {isVisible && snapshotData && templateScale !== null && !isLoading && !fetchError ? (
            <div
              className={`absolute inset-0 transition-opacity duration-150 ${
                isChartReady ? "opacity-100" : "opacity-0 pointer-events-none"
              }`}
            >
              {isTemplateMode && snapshotData.template_structure ? (
                isFormat && renderedFormat ? (
                  <div className="absolute inset-0 overflow-hidden flex items-center justify-center p-3">
                    <div
                      className="relative origin-top-left shadow-sm ring-1 ring-slate-900/10 rounded-md overflow-hidden"
                      style={{
                        width: snapshotData.template_structure.dimensions?.width || 800,
                        height: snapshotData.template_structure.dimensions?.height || 600,
                        transform: `scale(${templateScale ?? 0.3})`,
                        transformOrigin: "top left",
                        position: "absolute",
                        top: "50%",
                        left: "50%",
                        marginTop:
                          -((snapshotData.template_structure.dimensions?.height || 600) *
                            (templateScale ?? 0.3)) /
                          2,
                        marginLeft:
                          -((snapshotData.template_structure.dimensions?.width || 800) *
                            (templateScale ?? 0.3)) /
                          2,
                      }}
                    >
                      <FormatRenderer
                        rendered={renderedFormat}
                        scale={1}
                        className="w-full h-full"
                        renderLocalCanvas={true}
                        bindingContext={cardBindingContext}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="absolute inset-0 overflow-hidden flex items-center justify-center p-3">
                    <div
                      className="relative origin-top-left shadow-sm ring-1 ring-slate-900/10 rounded-md overflow-hidden"
                      style={{
                        width: snapshotData.template_structure.width || 800,
                        height: snapshotData.template_structure.height || 600,
                        transform: `scale(${templateScale ?? 0.3})`,
                        transformOrigin: "top left",
                        position: "absolute",
                        top: "50%",
                        left: "50%",
                        marginTop:
                          -((snapshotData.template_structure.height || 600) *
                            (templateScale ?? 0.3)) /
                          2,
                        marginLeft:
                          -((snapshotData.template_structure.width || 800) *
                            (templateScale ?? 0.3)) /
                          2,
                      }}
                    >
                      <CardCanvasBackground bg={snapshotData.template_structure.background} />

                      {(snapshotData.template_structure.textAreas || [])
                        .filter((ta: any) => ta.visible)
                        .map((ta: any) => {
                          const areaContent = snapshotData.template_content?.[ta.type]
                          let contentText = ta.content || ""
                          if (areaContent !== undefined) {
                            if (Array.isArray(areaContent)) {
                              const sameTypeAreas =
                                snapshotData.template_structure.textAreas.filter(
                                  (item: any) => item.type === ta.type
                                )
                              const index = sameTypeAreas.indexOf(ta)
                              contentText = areaContent[index] || areaContent[0] || ta.content
                            } else {
                              contentText = areaContent
                            }
                          }

                          let resolvedText =
                            typeof contentText === "string" ? contentText : ""
                          if (cardBindingContext && hasBindingTokens(resolvedText)) {
                            const res = resolveTemplateString(resolvedText, cardBindingContext, {
                              escapeHtmlValues: true,
                            })
                            if (res.allRecordsMissing && ta.missingBehavior === "hide") {
                              return null
                            }
                            resolvedText = res.text
                          }

                          return (
                            <div
                              key={ta.id}
                              className="absolute overflow-hidden"
                              style={{
                                left: ta.position.x,
                                top: ta.position.y,
                                width: ta.position.width,
                                height: ta.position.height,
                                fontSize: `${ta.style?.fontSize || 16}px`,
                                fontFamily: ta.style?.fontFamily,
                                fontWeight: ta.style?.fontWeight,
                                color: ta.style?.color,
                                textAlign: ta.style?.textAlign,
                                lineHeight: ta.style?.lineHeight || 1.2,
                                padding: "4px",
                                wordBreak: "break-word",
                                zIndex: 15,
                              }}
                              dangerouslySetInnerHTML={{
                                __html: sanitizeHTML(resolvedText || ""),
                              }}
                            />
                          )
                        })}

                      {snapshotData.template_structure.chartArea && (() => {
                        const tplDecos =
                          snapshotData.chartConfig?.decorationShapes ||
                          snapshotData.template_structure?.decorations ||
                          []
                        const hasBehindLabels = tplDecos.some((s: any) => s?.visible !== false && getShapeLayer(s) === 'behind-labels')
                        const hasBehindTitle = tplDecos.some((s: any) => s?.visible !== false && getShapeLayer(s) === 'behind-title')
                        return (
                          <div
                            className="absolute"
                            style={{
                              left: snapshotData.template_structure.chartArea.x,
                              top: snapshotData.template_structure.chartArea.y,
                              width: snapshotData.template_structure.chartArea.width,
                              height: snapshotData.template_structure.chartArea.height,
                            }}
                          >
                            <ChartGenerator
                              readOnly
                              dataOverride={snapshotData.chartData}
                              configOverride={snapshotData.chartConfig}
                              typeOverride={snapshotData.chartType}
                              chartModeOverride={conversation.chart_mode}
                              isTemplateOrFormat={true}
                              responsiveWidth={snapshotData.template_structure.chartArea.width}
                              responsiveHeight={snapshotData.template_structure.chartArea.height}
                              enableLabelOverlay={hasBehindLabels}
                              enableTitleOverlay={hasBehindTitle || hasBehindLabels}
                            />
                          </div>
                        )
                      })()}

                      <DecorationShapeRenderer
                        containerWidth={snapshotData.template_structure.width || 800}
                        containerHeight={snapshotData.template_structure.height || 600}
                        readOnly={true}
                        shapes={
                          snapshotData.chartConfig?.decorationShapes ||
                          snapshotData.template_structure?.decorations ||
                          []
                        }
                        bindingContext={cardBindingContext}
                      />
                    </div>
                  </div>
                )
              ) : (
                <div className="absolute inset-0 overflow-hidden flex items-center justify-center p-3">
                  {(() => {
                    const parseDim = (val: any, fallback: number): number => {
                      if (typeof val === "number") return val
                      if (typeof val === "string") {
                        const parsed = parseInt(val, 10)
                        return isNaN(parsed) ? fallback : parsed
                      }
                      return fallback
                    }
                    const isResponsive = false
                    const chartW = isResponsive ? 800 : parseDim(snapshotData.chartConfig?.width, 800)
                    const chartH = isResponsive ? 600 : parseDim(snapshotData.chartConfig?.height, 600)
                    const safeScale =
                      !templateScale || isNaN(templateScale) || templateScale <= 0
                        ? 0.3
                        : templateScale
                    const cfg = snapshotData.chartConfig as any
                    const convCfg = conversation.snapshot?.chartConfig as any
                    const decShapes =
                      cfg?.decorationShapes ||
                      cfg?.decorations ||
                      convCfg?.decorationShapes ||
                      convCfg?.decorations ||
                      snapshotData.template_structure?.decorations ||
                      conversation.snapshot?.template_structure?.decorations ||
                      []

                    return (
                      <div
                        className="relative origin-top-left shadow-sm ring-1 ring-slate-900/10 rounded-md overflow-hidden"
                        style={{
                          width: chartW,
                          height: chartH,
                          transform: `scale(${safeScale})`,
                          transformOrigin: "top left",
                          position: "absolute",
                          top: "50%",
                          left: "50%",
                          marginTop: -(chartH * safeScale) / 2,
                          marginLeft: -(chartW * safeScale) / 2,
                        }}
                      >
                        <CardCanvasBackground bg={getBackgroundConfig(snapshotData.chartConfig)} />
                        <ChartGenerator
                          readOnly
                          dataOverride={snapshotData.chartData}
                          configOverride={snapshotData.chartConfig}
                          typeOverride={snapshotData.chartType}
                          chartModeOverride={conversation.chart_mode}
                          isTemplateOrFormat={isResponsive}
                          responsiveWidth={chartW}
                          responsiveHeight={chartH}
                          enableLabelOverlay={Array.isArray(decShapes) && decShapes.some((s: any) => s?.visible !== false && getShapeLayer(s) === 'behind-labels')}
                          enableTitleOverlay={Array.isArray(decShapes) && decShapes.some((s: any) => s?.visible !== false && (getShapeLayer(s) === 'behind-title' || getShapeLayer(s) === 'behind-labels'))}
                        />
                        {decShapes && decShapes.length > 0 && (
                          <DecorationShapeRenderer
                            containerWidth={chartW}
                            containerHeight={chartH}
                            readOnly={true}
                            shapes={decShapes}
                            bindingContext={cardBindingContext}
                          />
                        )}
                      </div>
                    )
                  })()}
                </div>
              )}
            </div>
          ) : (
            !(
              isLoading ||
              (deferSnapshotFetch && !snapshotData) ||
              (isVisible && !!snapshotData && !fetchError && !isChartReady)
            ) && (
              <div className="relative z-10 p-3.5 bg-white rounded-xl shadow-2xs border border-slate-200/80">
                {getChartIcon("w-7 h-7")}
              </div>
            )
          )}

          {/* Crisp Hover Preview Overlay matching VariantCard */}
          <div className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-slate-950/30 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-150 flex items-end justify-center pb-2.5 pointer-events-none">
            <span className="inline-flex items-center gap-1.5 text-white text-xs font-semibold px-3 py-1 rounded-lg bg-indigo-600 shadow-sm whitespace-nowrap">
              <Eye className="w-3.5 h-3.5" />
              Preview
            </span>
          </div>
        </div>

        {/* Metadata & Touch-Accessible Action Footer */}
        <CardContent className="px-3.5 py-2.5 flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <h3
              onClick={() => onPreview(conversation)}
              className="text-xs sm:text-sm font-semibold text-slate-800 truncate leading-tight group-hover:text-indigo-700 transition-colors cursor-pointer flex-1"
              title={conversation.title}
            >
              {conversation.title}
            </h3>
            {badgeEl}
          </div>

          <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-100">
            <div className="flex items-center gap-1 text-[11px] text-slate-500 min-w-0 truncate">
              <Calendar className="h-3 w-3 text-slate-400 shrink-0" />
              <span className="truncate">{formatDate(conversation.timestamp)}</span>
              {(snapshotData?.chartConfig || conversation.snapshot?.chartConfig) && (
                <span
                  className="truncate hidden xs:inline text-slate-400 tabular-nums"
                  title={getDimensionText()}
                >
                  · {getDimensionText()}
                </span>
              )}
            </div>

            {/* Actions Menu (Ellipsis only for cleaner Grid footer) */}
            <div className="flex items-center shrink-0">
              {actionMenu}
            </div>
          </div>
        </CardContent>
      </Card>
      {sharedDialogs}
    </>
  )
})
