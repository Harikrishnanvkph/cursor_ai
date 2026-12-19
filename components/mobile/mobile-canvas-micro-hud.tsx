"use client"

import React, { useMemo } from "react"
import { useShallow } from "zustand/react/shallow"
import { Palette, Sparkles, Hand, ChevronDown } from "lucide-react"
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
} from "@/components/ui/dropdown-menu"
import {
  ZoomMenuContent,
  ZOOM_VALUES,
  getClosestZoomIndex,
} from "@/components/chart-preview/zoom-menu-content"
import { useChartStyleStore } from "@/lib/stores/chart-style-store"
import { useFormatGalleryStore } from "@/lib/stores/format-gallery-store"
import { useTemplateStore } from "@/lib/template-store"
import { useTemplateWorkspaceStore } from "@/lib/stores/template-workspace-store"
import { useChartStore } from "@/lib/chart-store"
import { parseDimension } from "@/lib/utils/dimension-utils"
import { cn } from "@/lib/utils"
import type { useZoomPan } from "@/lib/hooks/use-zoom-pan"

export interface MobileCanvasMicroHudProps {
  chartContainerRef: React.RefObject<HTMLDivElement | null>
  zoomPan: ReturnType<typeof useZoomPan>
  hidden?: boolean
  hideStyles?: boolean
}

/**
 * Whisper-quiet corner pills floating over the mobile live canvas:
 *  - Bottom-left: Styles (and Content Bank when in template format mode)
 *  - Bottom-right: [ Pan | Zoom % ] micro-capsule
 */
export function MobileCanvasMicroHud({
  chartContainerRef,
  zoomPan,
  hidden = false,
  hideStyles = false,
}: MobileCanvasMicroHudProps) {
  const { isGalleryOpen, toggleGallery } = useChartStyleStore(
    useShallow((s) => ({
      isGalleryOpen: s.isGalleryOpen,
      toggleGallery: s.toggleGallery,
    }))
  )

  const { editorMode, currentTemplate, templateInBackground, shouldShowTemplate } = useTemplateStore(
    useShallow((s) => ({
      editorMode: s.editorMode,
      currentTemplate: s.currentTemplate,
      templateInBackground: s.templateInBackground,
      shouldShowTemplate: s.shouldShowTemplate,
    }))
  )

  const {
    selectedFormatId,
    selectedFormatSnapshot,
    formats,
    userFormats,
    isContentBankOpen,
    toggleContentBank,
  } = useFormatGalleryStore(
    useShallow((s) => ({
      selectedFormatId: s.selectedFormatId,
      selectedFormatSnapshot: s.selectedFormatSnapshot,
      formats: s.formats,
      userFormats: s.userFormats,
      isContentBankOpen: s.isContentBankOpen,
      toggleContentBank: s.toggleContentBank,
    }))
  )

  const hasActiveDraft = useTemplateWorkspaceStore((s) => Boolean(s.activeDraftId))
  const chartConfig = useChartStore((s) => {
    if (s.chartMode === "single") {
      const ds = s.chartData.datasets[s.activeDatasetIndex]
      return ds?.chartConfig ?? s.chartConfig
    }
    const group = s.groups?.find((g) => g.id === s.activeGroupId)
    return group?.chartConfig ?? s.chartConfig
  })

  const isTemplateView = editorMode === "template" || shouldShowTemplate()

  const activeDims = useMemo(() => {
    if (isTemplateView) {
      const fmt =
        selectedFormatSnapshot ||
        (selectedFormatId
          ? [...formats, ...userFormats].find((f) => f.id === selectedFormatId)
          : null)
      if (fmt?.dimensions?.width && fmt?.dimensions?.height) {
        return { width: fmt.dimensions.width, height: fmt.dimensions.height }
      }
      const tpl = currentTemplate || templateInBackground
      if (tpl?.width && tpl?.height) {
        return { width: tpl.width, height: tpl.height }
      }
      return { width: undefined, height: undefined }
    }
    return {
      width: parseDimension((chartConfig as any)?.width, 0) || undefined,
      height: parseDimension((chartConfig as any)?.height, 0) || undefined,
    }
  }, [isTemplateView, selectedFormatId, selectedFormatSnapshot, formats, userFormats, currentTemplate, templateInBackground, chartConfig])

  if (hidden) return null

  const currentZoomPct = Math.round(zoomPan.zoom * 100)
  const closestIndex = getClosestZoomIndex(currentZoomPct)

  const handleResetZoom = () => {
    zoomPan.setZoom(1)
    zoomPan.setPanOffset({ x: 0, y: 0 })
  }

  const applyFullDimension = () => {
    let baseScale = 1.0
    if (chartContainerRef?.current && activeDims.width && activeDims.height) {
      const cWidth = chartContainerRef.current.clientWidth || 800
      const cHeight = chartContainerRef.current.clientHeight || 600
      const padding = 40
      const scaleX = Math.max(10, cWidth - padding) / activeDims.width
      const scaleY = Math.max(10, cHeight - padding) / activeDims.height
      baseScale = Math.min(scaleX, scaleY, 1.0)
    }
    zoomPan.setZoom(1.0 / baseScale)
    zoomPan.setPanOffset({ x: 0, y: 0 })
  }

  const handleSliderChange = (value: number[]) => {
    zoomPan.setZoom(ZOOM_VALUES[value[0]] / 100)
  }

  return (
    <div className="pointer-events-none absolute inset-x-2.5 bottom-2.5 z-20 flex items-center justify-between gap-2">
      {/* Bottom-Left: Styles / Content Bank pills */}
      <div className="flex items-center gap-1.5 pointer-events-auto">
        {!hideStyles && (!isTemplateView || hasActiveDraft) && (
          <button
            type="button"
            data-styles-toggle
            onClick={() => toggleGallery()}
            className={cn(
              "h-8 px-2.5 rounded-full border backdrop-blur-md shadow-sm flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer",
              isGalleryOpen
                ? "bg-[#7B4CE8] border-[#7B4CE8] text-white"
                : "bg-white/90 border-slate-200/80 text-slate-700 hover:bg-white"
            )}
            title="Styles Gallery"
          >
            <Palette className={cn("w-3.5 h-3.5 shrink-0", isGalleryOpen ? "text-white" : "text-[#7B4CE8]")} />
            <span>Styles</span>
          </button>
        )}

        {isTemplateView && selectedFormatId && (
          <button
            type="button"
            onClick={() => toggleContentBank()}
            className={cn(
              "h-8 px-2.5 rounded-full border backdrop-blur-md shadow-sm flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer",
              isContentBankOpen
                ? "bg-[#7B4CE8] border-[#7B4CE8] text-white"
                : "bg-white/90 border-slate-200/80 text-slate-700 hover:bg-white"
            )}
            title="AI Content Bank"
          >
            <Sparkles className={cn("w-3.5 h-3.5 shrink-0", isContentBankOpen ? "text-white" : "text-[#7B4CE8]")} />
            <span>Content</span>
          </button>
        )}
      </div>

      {/* Bottom-Right: [ Pan | Zoom % ] Micro-Capsule */}
      <div className="flex items-center gap-0.5 p-0.5 rounded-full bg-white/90 backdrop-blur-md border border-slate-200/80 shadow-sm pointer-events-auto">
        <button
          type="button"
          onClick={() => zoomPan.setPanMode(!zoomPan.panMode)}
          className={cn(
            "h-7 w-7 rounded-full flex items-center justify-center transition-colors cursor-pointer",
            zoomPan.panMode
              ? "bg-violet-100 text-[#7B4CE8]"
              : "text-slate-600 hover:bg-slate-100"
          )}
          title={zoomPan.panMode ? "Disable Pan Mode" : "Enable Pan Mode"}
          aria-label={zoomPan.panMode ? "Disable Pan Mode" : "Enable Pan Mode"}
        >
          <Hand className="w-3.5 h-3.5" strokeWidth={1.9} />
        </button>

        <div className="w-px h-3.5 bg-slate-200" />

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="h-7 px-2 rounded-full text-xs font-semibold tabular-nums text-slate-700 hover:bg-slate-100 flex items-center gap-0.5 cursor-pointer"
              title="Zoom controls"
              aria-label={`Zoom ${currentZoomPct}%`}
            >
              <span>{currentZoomPct}%</span>
              <ChevronDown className="w-3 h-3 text-slate-400" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            side="top"
            sideOffset={8}
            className="w-64 p-2.5 z-[110] rounded-xl border border-slate-200 bg-white shadow-xl"
          >
            <ZoomMenuContent
              currentZoomPct={currentZoomPct}
              closestIndex={closestIndex}
              onSliderChange={handleSliderChange}
              onResetZoom={handleResetZoom}
              onFullDimension={applyFullDimension}
              hasFullDimension={Boolean(activeDims.width && activeDims.height)}
              onZoomIn={zoomPan.handleZoomIn}
              onZoomOut={zoomPan.handleZoomOut}
            />
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  )
}
