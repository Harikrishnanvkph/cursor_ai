"use client"

import { sanitizeHTML, sanitizeSVG } from "@/lib/utils/sanitize"
import { generateLayeredDecorationsSVG } from "@/lib/template-export/decoration-html-export"

/**
 * FormatRenderer
 * 
 * Takes a RenderedFormat (skeleton + resolved content) and renders it as
 * a positioned DOM element. Each zone is absolutely positioned within the
 * canvas based on its defined position in the skeleton.
 * 
 * Interactive mode adds:
 *   - Hover highlights on zones
 *   - Click-to-select with selection border
 *   - Double-click inline editing for text/stat zones
 *   - Floating rich text toolbar for selected text/stat zones
 */

import React, { useMemo, useRef, useCallback, useEffect, useState } from "react"
import { createPortal } from "react-dom"
import { useShallow } from "zustand/react/shallow"
import { useCanvasOverlay } from "@/components/shared/canvas-overlay-context"
import { ensureZoneFontsLoaded } from "@/lib/typography-registry"

import {
  getZoneZIndex,
  type RenderedFormat,
  type RenderedZone,
  type TextZone,
  type ChartZone,
  type StatZone,
  type BackgroundZone,
  type DecorationZone,
  type ImageZone,
  type FormatColorPalette,
} from "@/lib/format-types"
import { useFormatGalleryStore } from "@/lib/stores/format-gallery-store"
import { useFormatHoverStore } from "@/lib/stores/format-hover-store"
import { useDecorationStore, getShapeLayer } from "@/lib/stores/decoration-store"
import {
  BindingContextProvider,
  buildBindingContext,
  expressionToConfig,
  hasBindingTokens,
  resolveBindingConfig,
  resolveRecordMonogram,
  resolveTemplateString,
  useBindingContext,
  type NormalizedBindingContext,
} from "@/lib/data-binding"
import { FormatZoneToolbar } from "@/components/format/FormatZoneToolbar"
import { ChartGenerator } from "@/lib/chart_generator"
import { getPatternCSS } from "@/lib/utils"
import { getProxiedImageUrl, quantizeImageWidth } from "@/lib/utils/image-proxy-utils"
import { trackUnsplashDownload } from "@/lib/utils/unsplash-utils"
import {
  BOX_SHADOW_CSS,
  buildZoneBgLayerCSS,
  buildZoneSurfaceCSS,
  computeAutoFitFontSize,
  computeAutoFitSingleLineWidth,
  resolveBgColorWithOpacity,
  type BoxShadowToken,
} from "@/lib/format-text-fit"
import {
  getImageShapeCSS,
  getImageShapeGeometry,
  getImageShapeShadowCSS,
  hasExceededDragThreshold,
  isAspectLockedImageShape,
  resizeRectWithAspect,
} from "@/lib/format-image-shapes"
import { PolygonOutlineSvg } from "@/components/format-builder/image-shape-icon"
import { Maximize2, X, Move } from "lucide-react"
import { toast } from "sonner"

// ========================================
// COLLISION-AWARE RESIZE HELPERS
// ========================================

interface Rect {
  x: number
  y: number
  width: number
  height: number
}

interface Obstacle {
  id: string
  x: number
  y: number
  width: number
  height: number
}

/** Checks if two rectangles overlap with strict positive intersection area */
function checkRectOverlap(r1: Rect, r2: Rect): boolean {
  return (
    r1.x < r2.x + r2.width &&
    r1.x + r1.width > r2.x &&
    r1.y < r2.y + r2.height &&
    r1.y + r1.height > r2.y
  )
}

/**
 * Clamps a proposed zone resize against canvas bounds and all obstacle zones.
 * Guarantees that zones never overlay / penetrate one another.
 */
function clampResizeWithCollisions(
  proposed: Rect,
  handle: string,
  startRect: Rect,
  canvasWidth: number,
  canvasHeight: number,
  obstacles: Obstacle[],
  minWidth = 40,
  minHeight = 30
): Rect {
  let { x, y, width, height } = proposed

  // Clamp right edge if 'e' is active
  if (handle.includes('e')) {
    let maxRight = canvasWidth
    for (const b of obstacles) {
      const yOverlap = Math.max(y, b.y) < Math.min(y + height, b.y + b.height)
      if (yOverlap && b.x >= startRect.x) {
        maxRight = Math.min(maxRight, b.x)
      }
    }
    const right = Math.min(x + width, maxRight)
    width = Math.max(minWidth, right - x)
  }

  // Clamp bottom edge if 's' is active
  if (handle.includes('s')) {
    let maxBottom = canvasHeight
    for (const b of obstacles) {
      const xOverlap = Math.max(x, b.x) < Math.min(x + width, b.x + b.width)
      if (xOverlap && b.y >= startRect.y) {
        maxBottom = Math.min(maxBottom, b.y)
      }
    }
    const bottom = Math.min(y + height, maxBottom)
    height = Math.max(minHeight, bottom - y)
  }

  // Clamp left edge if 'w' is active
  if (handle.includes('w')) {
    const fixedRight = startRect.x + startRect.width
    let minLeft = 0
    for (const b of obstacles) {
      const yOverlap = Math.max(y, b.y) < Math.min(y + height, b.y + b.height)
      if (yOverlap && b.x + b.width <= fixedRight) {
        minLeft = Math.max(minLeft, b.x + b.width)
      }
    }
    x = Math.max(minLeft, Math.min(x, fixedRight - minWidth))
    width = fixedRight - x
  }

  // Clamp top edge if 'n' is active
  if (handle.includes('n')) {
    const fixedBottom = startRect.y + startRect.height
    let minTop = 0
    for (const b of obstacles) {
      const xOverlap = Math.max(x, b.x) < Math.min(x + width, b.x + b.width)
      if (xOverlap && b.y + b.height <= fixedBottom) {
        minTop = Math.max(minTop, b.y + b.height)
      }
    }
    y = Math.max(minTop, Math.min(y, fixedBottom - minHeight))
    height = fixedBottom - y
  }

  const result: Rect = {
    x: Math.round(x),
    y: Math.round(y),
    width: Math.round(width),
    height: Math.round(height)
  }

  // Safety pass: if clamped result overlaps an obstacle, binary-search along startRect -> result for the farthest collision-free stop
  const hasOverlap = (r: Rect) => obstacles.some(b => checkRectOverlap(r, b))
  if (hasOverlap(result)) {
    let lo = 0, hi = 1, best = startRect
    for (let i = 0; i < 10; i++) {
      const mid = (lo + hi) / 2
      const cand: Rect = {
        x: Math.round(startRect.x + (result.x - startRect.x) * mid),
        y: Math.round(startRect.y + (result.y - startRect.y) * mid),
        width: Math.round(startRect.width + (result.width - startRect.width) * mid),
        height: Math.round(startRect.height + (result.height - startRect.height) * mid),
      }
      if (!hasOverlap(cand)) { best = cand; lo = mid } else { hi = mid }
    }
    return best
  }

  return result
}

/**
 * Clamps a proposed zone move (x, y) against canvas bounds and all obstacle zones.
 * Guarantees that zones never overlay / overlap one another.
 * Allows smooth sliding along obstacle edges within available free spaces.
 */
function clampMoveWithCollisions(
  proposedX: number,
  proposedY: number,
  width: number,
  height: number,
  startRect: Rect,
  canvasWidth: number,
  canvasHeight: number,
  obstacles: Obstacle[]
): Rect {
  const maxX = Math.max(0, canvasWidth - width)
  const maxY = Math.max(0, canvasHeight - height)

  const targetX = Math.max(0, Math.min(maxX, proposedX))
  const targetY = Math.max(0, Math.min(maxY, proposedY))

  const totalDx = targetX - startRect.x
  const totalDy = targetY - startRect.y

  if (totalDx === 0 && totalDy === 0) {
    return startRect
  }

  // Pre-calculate any obstacles that were already intersecting at startRect
  // to allow moving apart if a template had existing overlap
  const initialOverlaps = new Set(
    obstacles.filter(b => checkRectOverlap(startRect, b)).map(b => b.id)
  )

  const isCollisionFree = (candidate: Rect) => {
    for (const b of obstacles) {
      if (checkRectOverlap(candidate, b)) {
        if (!initialOverlaps.has(b.id)) {
          return false
        }
      }
    }
    return true
  }

  // Continuous collision detection via distance-based sub-steps (max 2px per step)
  const dist = Math.max(Math.abs(totalDx), Math.abs(totalDy))
  const steps = Math.min(200, Math.max(1, Math.ceil(dist / 2)))

  let currentX = startRect.x
  let currentY = startRect.y

  for (let i = 1; i <= steps; i++) {
    const fraction = i / steps
    const stepTargetX = Math.max(0, Math.min(maxX, startRect.x + totalDx * fraction))
    const stepTargetY = Math.max(0, Math.min(maxY, startRect.y + totalDy * fraction))

    // 1. Try moving along X
    if (stepTargetX !== currentX) {
      const candidateX: Rect = { x: stepTargetX, y: currentY, width, height }
      if (isCollisionFree(candidateX)) {
        currentX = stepTargetX
      } else {
        // Find the closest obstacle boundary that blocks X and snap flush
        let flushX = totalDx > 0 ? -Infinity : Infinity
        for (const b of obstacles) {
          if (initialOverlaps.has(b.id)) continue
          if (checkRectOverlap(candidateX, b)) {
            if (totalDx > 0) {
              const snap = b.x - width
              if (snap >= currentX) {
                flushX = Math.max(flushX, snap)
              }
            } else if (totalDx < 0) {
              const snap = b.x + b.width
              if (snap <= currentX) {
                flushX = Math.min(flushX, snap)
              }
            }
          }
        }
        if (Number.isFinite(flushX) && flushX !== currentX) {
          const testFlush: Rect = { x: flushX, y: currentY, width, height }
          if (isCollisionFree(testFlush)) {
            currentX = flushX
          }
        }
      }
    }

    // 2. Try moving along Y (independent axis sliding)
    if (stepTargetY !== currentY) {
      const candidateY: Rect = { x: currentX, y: stepTargetY, width, height }
      if (isCollisionFree(candidateY)) {
        currentY = stepTargetY
      } else {
        // Find the closest obstacle boundary that blocks Y and snap flush
        let flushY = totalDy > 0 ? -Infinity : Infinity
        for (const b of obstacles) {
          if (initialOverlaps.has(b.id)) continue
          if (checkRectOverlap(candidateY, b)) {
            if (totalDy > 0) {
              const snap = b.y - height
              if (snap >= currentY) {
                flushY = Math.max(flushY, snap)
              }
            } else if (totalDy < 0) {
              const snap = b.y + b.height
              if (snap <= currentY) {
                flushY = Math.min(flushY, snap)
              }
            }
          }
        }
        if (Number.isFinite(flushY) && flushY !== currentY) {
          const testFlush: Rect = { x: currentX, y: flushY, width, height }
          if (isCollisionFree(testFlush)) {
            currentY = flushY
          }
        }
      }
    }
  }

  const result: Rect = {
    x: Math.round(currentX),
    y: Math.round(currentY),
    width: Math.round(width),
    height: Math.round(height),
  }

  if (isCollisionFree(result)) {
    return result
  }

  const floorResult: Rect = {
    x: Math.floor(currentX),
    y: Math.floor(currentY),
    width: Math.round(width),
    height: Math.round(height),
  }
  if (isCollisionFree(floorResult)) {
    return floorResult
  }

  return startRect
}

// ========================================
// MAIN RENDERER
// ========================================

interface FormatRendererProps {
  rendered: RenderedFormat
  /** Scale factor (0-1) for preview mode. Default 1 = full size */
  scale?: number
  /** Optional className for the outer wrapper */
  className?: string
  /** Whether to show interactivity hints */
  interactive?: boolean
  /** Whether pan mode is active (disables interaction) */
  panMode?: boolean
  /** Force real ChartJS rendering even when not interactive (used in share page) */
  forceRealChart?: boolean
  /** The actual optical zoom level (used for Chart devicePixelRatio) */
  zoomLevel?: number
  /** Force rendering the actual ChartJS canvas locally instead of using ChartGenerator */
  renderLocalCanvas?: boolean
  /** Isolate ChartGenerator from global Zustand stores while preserving tooltips & animations */
  isolatedChart?: boolean
  /** Optional explicit BindingContext (isolates Gallery, Board, and Share previews from global store) */
  bindingContext?: NormalizedBindingContext | null
  /** Force-enable chart label overlay canvas (used when decorations are rendered externally) */
  enableLabelOverlay?: boolean
  /** Force-enable chart title overlay canvas (used when decorations are rendered externally) */
  enableTitleOverlay?: boolean
}

export const FormatRenderer = React.memo(function FormatRenderer({
  rendered,
  scale = 1,
  className = "",
  interactive = false,
  panMode = false,
  forceRealChart = false,
  zoomLevel = 1,
  renderLocalCanvas = false,
  isolatedChart = false,
  bindingContext: propBindingContext,
  enableLabelOverlay,
  enableTitleOverlay,
}: FormatRendererProps) {
  const { skeleton, renderedZones, colorPalette } = rendered
  const { width, height } = skeleton.dimensions
  const parentBindingContext = useBindingContext()
  const overlay = useCanvasOverlay()

  // Derive fallback isolated binding context from this format's own chart zone when no parent/prop context is provided
  const fallbackBindingContext = useMemo<NormalizedBindingContext | null>(() => {
    if (propBindingContext || parentBindingContext) return null
    const chartZone = renderedZones.find((rz) => rz.zone.type === 'chart')
    const chartData = chartZone?.resolvedChartData
    if (!chartData || !Array.isArray(chartData.datasets)) return null
    return buildBindingContext({
      chartType: chartZone?.resolvedChartType || rendered.chartType || 'bar',
      chartData,
      chartConfig: chartZone?.resolvedChartConfig || {},
      chartMode: chartData.datasets.length > 1 ? 'grouped' : 'single',
      activeDatasetIndex: 0,
    })
  }, [propBindingContext, parentBindingContext, renderedZones, rendered.chartType])

  const effectiveBindingContext = propBindingContext ?? parentBindingContext ?? fallbackBindingContext

  useEffect(() => {
    ensureZoneFontsLoaded(renderedZones.map(rz => rz.zone))
  }, [renderedZones])
  const {
    selectedZoneId,
    setSelectedZoneId,
    setEditingZoneId,
    isResizeMode,
    setResizeMode
  } = useFormatGalleryStore(useShallow(s => ({
    selectedZoneId: s.selectedZoneId,
    setSelectedZoneId: s.setSelectedZoneId,
    setEditingZoneId: s.setEditingZoneId,
    isResizeMode: s.isResizeMode,
    setResizeMode: s.setResizeMode,
  })))
  const { selectedShapeId, selectedShapeIds, setSelectedShapeId, drawingMode } = useDecorationStore(useShallow(s => ({
    selectedShapeId: s.selectedShapeId,
    selectedShapeIds: s.selectedShapeIds,
    setSelectedShapeId: s.setSelectedShapeId,
    drawingMode: s.drawingMode,
  })))

  // Selecting a decoration clears any active format zone selection (and hides FormatZoneToolbar)
  useEffect(() => {
    if (!interactive) return
    if (selectedShapeId || selectedShapeIds.length > 0) {
      setSelectedZoneId(null)
      setEditingZoneId(null)
    }
  }, [interactive, selectedShapeId, selectedShapeIds.length, setSelectedZoneId, setEditingZoneId])

  // Escape key dismisses active zone selection & floating toolbar
  useEffect(() => {
    if (!interactive || !selectedZoneId) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedZoneId(null)
        setEditingZoneId(null)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [interactive, selectedZoneId, setSelectedZoneId, setEditingZoneId])

  const scaledW = width * scale
  const scaledH = height * scale

  // Positioned obstacles for collision detection (all visible non-background zones with positions)
  const allObstacles = useMemo(() => {
    return renderedZones
      .filter(rz => rz.zone.position && rz.zone.type !== 'background' && (rz.zone as any).visible !== false)
      .map(rz => ({
        id: rz.zone.id,
        x: rz.zone.position!.x,
        y: rz.zone.position!.y,
        width: rz.zone.position!.width,
        height: rz.zone.position!.height,
      }))
  }, [renderedZones])

  // Click on background to deselect
  const handleBgClick = useCallback((e: React.MouseEvent) => {
    if (interactive && !panMode) {
      setSelectedZoneId(null)
      setSelectedShapeId(null)
      setEditingZoneId(null)
    }
  }, [interactive, panMode, setSelectedZoneId, setSelectedShapeId, setEditingZoneId])

  return (
    <BindingContextProvider value={effectiveBindingContext}>
    <div
      className={`relative overflow-hidden ${className}`}
      style={{
        width: scaledW,
        height: scaledH,
        fontSize: `${Math.max(scale * 100, 30)}%`,
        pointerEvents: (panMode || (drawingMode as any) === 'marquee-select') ? 'none' : 'auto',
      }}
      onClick={handleBgClick}
    >
      {/* Clean Minimized Resize & Move Mode Canvas Indicator */}
      {interactive && isResizeMode && (() => {
        const isPortaled = Boolean(overlay?.container)
        const banner = (
          <div
            data-export-ignore="true"
            className="absolute z-50 flex items-center gap-1.5 px-3 py-1.5 bg-gray-900/95 text-white text-xs rounded-full shadow-lg pointer-events-auto select-none border border-white/15 whitespace-nowrap"
            style={
              isPortaled
                ? {
                    top: 12,
                    left: '50%',
                    transform: 'translateX(-50%)',
                  }
                : {
                    top: 12 / (zoomLevel || scale || 1),
                    left: '50%',
                    transform: `translateX(-50%) scale(${1 / (zoomLevel || scale || 1)})`,
                    transformOrigin: 'top center',
                  }
            }
          >
            <Maximize2 className="h-3.5 w-3.5 text-blue-400" strokeWidth={1.8} />
            <span className="font-medium">Resize &amp; Move</span>
            <span className="text-gray-400 text-[11px] hidden sm:inline">• Drag zone to move, edges to resize</span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                setResizeMode(false)
              }}
              className="ml-1 p-0.5 rounded-full hover:bg-white/20 text-gray-300 hover:text-white transition-colors"
              title="Exit Resize Mode"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.8} />
            </button>
          </div>
        )
        return isPortaled && overlay?.container
          ? createPortal(banner, overlay.container)
          : banner
      })()}

      {/* Render zones in order (background first, then content, then decorations) */}
      {(() => {
        const skDecos = Array.isArray((skeleton as any)?.decorations) ? (skeleton as any).decorations : []
        const skHasBehindLabels = skDecos.some((s: any) => s?.visible && getShapeLayer(s) === 'behind-labels')
        const skHasBehindTitle = skDecos.some((s: any) => s?.visible && getShapeLayer(s) === 'behind-title')
        const zoneLabelOverlay = enableLabelOverlay ?? (renderLocalCanvas ? skHasBehindLabels : undefined)
        const zoneTitleOverlay = enableTitleOverlay ?? (renderLocalCanvas ? (skHasBehindTitle || skHasBehindLabels) : undefined)
        return renderedZones
          .filter(rz => (rz.zone as any).visible !== false)
          .sort((a, b) => getZoneZIndex(a.zone) - getZoneZIndex(b.zone))
          .map((rz, idx) => (
            <ZoneView
              key={rz.zone.id || idx}
              renderedZone={rz}
              scale={scale}
              palette={colorPalette}
              canvasWidth={width}
              canvasHeight={height}
              interactive={interactive}
              forceRealChart={forceRealChart}
              zoomLevel={zoomLevel}
              renderLocalCanvas={renderLocalCanvas}
              isolatedChart={isolatedChart}
              allObstacles={allObstacles}
              enableLabelOverlay={zoneLabelOverlay}
              enableTitleOverlay={zoneTitleOverlay}
            />
          ))
      })()}

      {/* Non-interactive static decorations preview for card/board renderers where DecorationShapeRenderer is not mounted */}
      {renderLocalCanvas && Array.isArray((skeleton as any)?.decorations) && (skeleton as any).decorations.length > 0 && (() => {
        const layered = generateLayeredDecorationsSVG((skeleton as any).decorations, width, height, effectiveBindingContext)
        return (
          <>
            {layered.behindChart && (
              <div className="pointer-events-none absolute inset-0 z-[1]" dangerouslySetInnerHTML={{ __html: layered.behindChart }} />
            )}
            {layered.behindLabels && (
              <div className="pointer-events-none absolute inset-0 z-[8]" dangerouslySetInnerHTML={{ __html: layered.behindLabels }} />
            )}
            {layered.behindTitle && (
              <div className="pointer-events-none absolute inset-0 z-[12]" dangerouslySetInnerHTML={{ __html: layered.behindTitle }} />
            )}
            {layered.front && (
              <div className="pointer-events-none absolute inset-0 z-[20]" dangerouslySetInnerHTML={{ __html: layered.front }} />
            )}
          </>
        )
      })()}

      {/* Floating toolbar for selected text/stat zone (hidden in resize mode) */}
      {interactive && !isResizeMode && selectedZoneId && (() => {
        const selZone = renderedZones.find(rz => rz.zone.id === selectedZoneId)
        if (!selZone) return null
        const { zone } = selZone
        if (zone.type !== 'text' && zone.type !== 'stat') return null
        if (!zone.position) return null
        return (
          <FormatZoneToolbar
            zoneId={zone.id}
            zoneType={zone.type as 'text' | 'stat'}
            x={zone.position.x}
            y={zone.position.y}
            zoneWidth={zone.position.width}
            zoneHeight={zone.position.height}
            scale={scale}
            zoomLevel={zoomLevel}
            canvasWidth={width}
            canvasHeight={height}
          />
        )
      })()}
    </div>
    </BindingContextProvider>
  )
})

// ========================================
// ZONE DISPATCHER
// ========================================

interface ZoneViewProps {
  renderedZone: RenderedZone
  scale: number
  palette: FormatColorPalette
  canvasWidth: number
  canvasHeight: number
  interactive?: boolean
  forceRealChart?: boolean
  zoomLevel?: number
  renderLocalCanvas?: boolean
  isolatedChart?: boolean
  allObstacles?: Obstacle[]
  enableLabelOverlay?: boolean
  enableTitleOverlay?: boolean
}

function ZoneView({
  renderedZone,
  scale,
  palette,
  canvasWidth,
  canvasHeight,
  interactive,
  forceRealChart,
  zoomLevel,
  renderLocalCanvas,
  isolatedChart,
  allObstacles = [],
  enableLabelOverlay,
  enableTitleOverlay,
}: ZoneViewProps) {
  const { zone } = renderedZone

  // Background zones don't need position — they fill the canvas
  if (zone.type === 'background') {
    return <BackgroundZoneView renderedZone={renderedZone} scale={scale} canvasWidth={canvasWidth} />
  }

  // Skip zones without position
  const pos = zone.position
  if (!pos) return null

  // Gradient / image zone backgrounds render cleanly without double-painting solid backgroundColor
  const zStyle: any = (zone as any).style || {}
  const zBgLayer = buildZoneBgLayerCSS(zStyle, getProxiedImageUrl)
  const zRadius = zStyle.borderRadius ?? (zone as any).chartConfig?.borderRadius
  const zShadowToken = (zStyle.boxShadow ?? (zone as any).chartConfig?.boxShadow) as BoxShadowToken | undefined
  const imgShapeGeom = zone.type === 'image' ? getImageShapeGeometry(zStyle.shape, zRadius, scale) : null
  const imgShadow = zone.type === 'image' ? getImageShapeShadowCSS(zStyle.shape, zShadowToken) : null
  const zBoxShadow = zone.type === 'image'
    ? imgShadow?.boxShadow
    : (zShadowToken && zShadowToken !== 'none' ? BOX_SHADOW_CSS[zShadowToken] : undefined)
  const borderRadiusCss = zone.type === 'image'
    ? (imgShapeGeom?.kind === 'radius' ? imgShapeGeom.borderRadiusCss : undefined)
    : (typeof zRadius === 'number' && zRadius > 0 ? `${zRadius * scale}px` : undefined)

  const explicitZIndex = (zone as any).zIndex
  // Positioned zone wrapper: keeps overflow:visible when boxShadow is set so shadows match HTML export unclipped
  const style: React.CSSProperties = {
    position: 'absolute',
    left: pos.x * scale,
    top: pos.y * scale,
    width: pos.width * scale,
    height: pos.height * scale,
    overflow: (zBoxShadow || imgShadow?.filter) ? 'visible' : 'hidden',
    ...(borderRadiusCss ? { borderRadius: borderRadiusCss } : {}),
    ...(zBoxShadow ? { boxShadow: zBoxShadow } : {}),
    ...(imgShadow?.filter ? { filter: imgShadow.filter } : {}),
    ...(zone.type === 'image' ? {} : zBgLayer),
    ...(zone.type === 'chart' && typeof explicitZIndex !== 'number' ? {} : { zIndex: getZoneZIndex(zone) }),
  }

  // Determine the inner content
  let content: React.ReactNode = null
  switch (zone.type) {
    case 'text':
      content = <TextZoneContent renderedZone={renderedZone} scale={scale} interactive={!!interactive} />
      break
    case 'chart':
      content = (
        <ChartZoneView
          renderedZone={renderedZone}
          scale={scale}
          style={{}}
          palette={palette}
          interactive={interactive}
          forceRealChart={forceRealChart}
          zoomLevel={zoomLevel}
          renderLocalCanvas={renderLocalCanvas}
          isolatedChart={isolatedChart}
          enableLabelOverlay={enableLabelOverlay}
          enableTitleOverlay={enableTitleOverlay}
        />
      )
      break
    case 'stat':
      content = <StatZoneContent renderedZone={renderedZone} scale={scale} interactive={!!interactive} />
      break
    case 'decoration':
      content = <DecorationZoneView renderedZone={renderedZone} scale={scale} style={{}} />
      break
    case 'image':
      content = <ImageZoneContent renderedZone={renderedZone} scale={scale} zoneWidth={pos.width} interactive={!!interactive} />
      break
    default:
      return null
  }

  // Determine if a text zone is currently bound (inline editing locked until unbound)
  const isTextZoneBound =
    zone.type === 'text' &&
    (hasBindingTokens(renderedZone.resolvedContent || '') ||
      hasBindingTokens((zone as any).content || ''))

  // Interactive wrapper
  if (interactive && zone.id) {
    return (
      <InteractiveZoneWrapper
        zoneId={zone.id}
        zoneType={zone.type}
        zoneRole={(zone as any).role}
        zoneZIndex={(zone as any).zIndex}
        zonePosition={pos}
        isBoundText={isTextZoneBound}
        imageShape={zone.type === 'image' ? (zStyle.shape as string | undefined) : undefined}
        style={style}
        scale={scale}
        zoomLevel={zoomLevel || scale || 1}
        canvasWidth={canvasWidth}
        canvasHeight={canvasHeight}
        allObstacles={allObstacles}
      >
        {content}
      </InteractiveZoneWrapper>
    )
  }

  return (
    <div style={style}>
      <div style={{ width: '100%', height: '100%', overflow: 'hidden', position: 'relative', ...(borderRadiusCss ? { borderRadius: borderRadiusCss } : {}) }}>
        {content}
      </div>
    </div>
  )
}

// ========================================
// INTERACTIVE ZONE WRAPPER
// ========================================

function InteractiveZoneWrapper({
  zoneId,
  zoneType,
  zoneRole,
  zoneZIndex,
  zonePosition,
  isBoundText = false,
  imageShape,
  style,
  scale,
  zoomLevel,
  canvasWidth,
  canvasHeight,
  allObstacles,
  children
}: {
  zoneId: string
  zoneType: string
  zoneRole?: string
  zoneZIndex?: number
  zonePosition?: { x: number; y: number; width: number; height: number }
  isBoundText?: boolean
  imageShape?: string
  style: React.CSSProperties
  scale: number
  zoomLevel: number
  canvasWidth: number
  canvasHeight: number
  allObstacles: Obstacle[]
  children: React.ReactNode
}) {
  const {
    selectedZoneId, setSelectedZoneId,
    editingZoneId, setEditingZoneId,
    isResizeMode, updateZonePosition,
    setZoneContentOverride, updateZoneContent
  } = useFormatGalleryStore(useShallow(s => ({
    selectedZoneId: s.selectedZoneId,
    setSelectedZoneId: s.setSelectedZoneId,
    editingZoneId: s.editingZoneId,
    setEditingZoneId: s.setEditingZoneId,
    isResizeMode: s.isResizeMode,
    updateZonePosition: s.updateZonePosition,
    setZoneContentOverride: s.setZoneContentOverride,
    updateZoneContent: s.updateZoneContent,
  })))

  const [isDragOver, setIsDragOver] = useState(false)

  // Atomic boolean selector: only the zone losing or gaining hover re-renders
  const isHovered = useFormatHoverStore(s => s.hoveredZoneId === zoneId)
  const setHoveredZoneId = useFormatHoverStore(s => s.setHoveredZoneId)
  const isSelected = selectedZoneId === zoneId
  const isEditing = editingZoneId === zoneId
  const isEditable = zoneType === 'text' || zoneType === 'stat'

  // Resizing state
  const wrapperRef = useRef<HTMLDivElement>(null)
  const [activeHandle, setActiveHandle] = useState<string | null>(null)
  const [currentRect, setCurrentRect] = useState<{ x: number; y: number; width: number; height: number } | null>(null)
  const dragRef = useRef<{
    startClientX: number
    startClientY: number
    startRect: { x: number; y: number; width: number; height: number }
    handle: string
    pointerId: number
    hasMoved?: boolean
  } | null>(null)
  const latestRectRef = useRef<{ x: number; y: number; width: number; height: number } | null>(null)
  const latestMousePosRef = useRef<{ clientX: number; clientY: number; ctrlKey?: boolean } | null>(null)
  const pendingTransformClearRef = useRef(false)
  const rafIdRef = useRef<number | null>(null)

  const clearMoveTransform = useCallback(() => {
    const el = wrapperRef.current
    if (!el) return
    el.style.transform = ''
    el.style.willChange = ''
  }, [])

  // Remove imperative move transform in the same frame React paints the committed left/top.
  React.useLayoutEffect(() => {
    if (!pendingTransformClearRef.current) return
    pendingTransformClearRef.current = false
    clearMoveTransform()
  })

  // Keep currentRect in sync with incoming zonePosition when not actively dragging
  useEffect(() => {
    if (!dragRef.current && zonePosition) {
      setCurrentRect(zonePosition)
      latestRectRef.current = zonePosition
    }
  }, [zonePosition])

  const handleClick = useCallback((e: React.MouseEvent) => {
    e.stopPropagation()
    if (isEditing) return
    useDecorationStore.getState().setSelectedShapeId(null)
    setSelectedZoneId(zoneId)
  }, [zoneId, isEditing, setSelectedZoneId])

  const handleDoubleClick = useCallback((e: React.MouseEvent) => {
    e.stopPropagation()
    if (isEditing || isResizeMode) return
    if (zoneType === 'chart') {
      window.dispatchEvent(new CustomEvent('changeActiveTab', { detail: { tab: 'tpl_chart_general' } }))
      return
    }
    if (isBoundText) {
      toast.info("This text is bound to dynamic data. Click Unbind to edit freely.")
      return
    }
    if (isEditable) {
      setEditingZoneId(zoneId)
    }
  }, [zoneId, zoneType, isEditing, isResizeMode, isBoundText, isEditable, setEditingZoneId])

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    e.dataTransfer.dropEffect = 'copy'
    setIsDragOver(true)
  }, [])

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragOver(false)
  }, [])

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragOver(false)

    try {
      const rawData = e.dataTransfer.getData('application/json')
      let content = ''
      let parsed: any = null
      if (rawData) {
        parsed = JSON.parse(rawData)
        content = parsed?.content || ''
      } else {
        content = e.dataTransfer.getData('text/plain') || ''
      }

      if (content) {
        setZoneContentOverride(zoneId, content)
        updateZoneContent(zoneId, content)
        setSelectedZoneId(zoneId)
        if (parsed && (parsed.source === 'unsplash' || parsed.downloadLocation)) {
          trackUnsplashDownload({
            downloadLocation: parsed.downloadLocation,
            photoId: parsed.photoId,
          })
        }
      }
    } catch (err) {
      console.error('Drop error:', err)
      const plainText = e.dataTransfer.getData('text/plain')
      if (plainText) {
        setZoneContentOverride(zoneId, plainText)
        updateZoneContent(zoneId, plainText)
        setSelectedZoneId(zoneId)
      }
    }
  }, [zoneId, zoneRole, zoneType, setZoneContentOverride, updateZoneContent, setSelectedZoneId])

  const startZoneInteraction = useCallback((e: React.PointerEvent, handle: string) => {
    if (!zonePosition || !e.isPrimary) return
    if (e.pointerType === 'mouse' && e.button !== 0) return
    e.stopPropagation()
    if (e.pointerType === 'mouse') e.preventDefault()

    setSelectedZoneId(zoneId)
    setActiveHandle(handle)
    const baseRect = currentRect || zonePosition
    latestRectRef.current = { ...baseRect }
    dragRef.current = {
      startClientX: e.clientX,
      startClientY: e.clientY,
      startRect: { ...baseRect },
      handle,
      pointerId: e.pointerId,
      hasMoved: false,
    }
    document.body.style.userSelect = 'none'
  }, [zoneId, zonePosition, currentRect, setSelectedZoneId])

  const handleStartMove = useCallback((e: React.PointerEvent) => {
    if (!isResizeMode || isEditing || (e.pointerType === 'mouse' && e.button !== 0)) return
    startZoneInteraction(e, 'move')
  }, [isResizeMode, isEditing, startZoneInteraction])

  const handleStartResize = useCallback((e: React.PointerEvent, handle: string) => {
    startZoneInteraction(e, handle)
  }, [startZoneInteraction])

  // Mouse move and mouse up listeners while actively resizing or moving
  useEffect(() => {
    if (!activeHandle) return
    const otherObstacles = allObstacles.filter(o => o.id !== zoneId)
    const isResizingHandle = activeHandle !== 'move'

    const computeDraggedRect = (clientX: number, clientY: number, ctrlKey: boolean) => {
      const drag = dragRef.current
      if (!drag) return null
      const effectiveZoom = zoomLevel || scale || 1
      const dx = (clientX - drag.startClientX) / effectiveZoom
      const dy = (clientY - drag.startClientY) / effectiveZoom

      if (drag.handle === 'move') {
        return clampMoveWithCollisions(
          drag.startRect.x + dx, drag.startRect.y + dy,
          drag.startRect.width, drag.startRect.height,
          drag.startRect, canvasWidth, canvasHeight, otherObstacles
        )
      }
      const minW = zoneType === 'chart' ? 120 : 40
      const minH = zoneType === 'chart' ? 80 : 30
      const lockRatio =
        zoneType === 'image' && isAspectLockedImageShape(imageShape)
          ? 1
          : ctrlKey && drag.startRect.height > 0
            ? drag.startRect.width / drag.startRect.height
            : undefined
      const proposed = lockRatio
        ? resizeRectWithAspect({
            handle: drag.handle, start: drag.startRect,
            dx, dy,
            bounds: { width: canvasWidth, height: canvasHeight }, minW, minH, aspectRatio: lockRatio,
          })
        : {
            x: drag.handle.includes('w') ? drag.startRect.x + dx : drag.startRect.x,
            y: drag.handle.includes('n') ? drag.startRect.y + dy : drag.startRect.y,
            width: drag.handle.includes('e') ? drag.startRect.width + dx : drag.handle.includes('w') ? drag.startRect.width - dx : drag.startRect.width,
            height: drag.handle.includes('s') ? drag.startRect.height + dy : drag.handle.includes('n') ? drag.startRect.height - dy : drag.startRect.height,
          }
      let clamped = clampResizeWithCollisions(proposed, drag.handle, drag.startRect, canvasWidth, canvasHeight, otherObstacles, minW, minH)
      if (lockRatio && Math.abs(clamped.width / Math.max(1, clamped.height) - lockRatio) > 0.01) {
        const w = Math.max(minW, Math.min(clamped.width, Math.round(clamped.height * lockRatio)))
        const h = lockRatio === 1 ? w : Math.max(minH, Math.round(w / lockRatio))
        clamped = {
          x: drag.handle.includes('w') ? clamped.x + (clamped.width - w) : clamped.x,
          y: drag.handle.includes('n') ? clamped.y + (clamped.height - h) : clamped.y,
          width: w, height: h,
        }
      }
      return clamped
    }

    const getHandleCursor = (handle: string) =>
      handle === 'move' ? 'grabbing' :
      (handle === 'n' || handle === 's') ? 'ns-resize' :
      (handle === 'e' || handle === 'w') ? 'ew-resize' :
      (handle === 'nw' || handle === 'se') ? 'nwse-resize' : 'nesw-resize'

    const schedulePointerFrame = (clientX: number, clientY: number, ctrlKey: boolean) => {
      const drag = dragRef.current
      if (!drag) return
      if (!drag.hasMoved) {
        if (!hasExceededDragThreshold(drag.startClientX, drag.startClientY, clientX, clientY)) return
        drag.hasMoved = true
        document.body.style.cursor = getHandleCursor(drag.handle)
      }
      latestMousePosRef.current = { clientX, clientY, ctrlKey }
      if (rafIdRef.current === null) {
        rafIdRef.current = requestAnimationFrame(() => {
          rafIdRef.current = null
          const mouse = latestMousePosRef.current
          if (!mouse) return
          const next = computeDraggedRect(mouse.clientX, mouse.clientY, Boolean(mouse.ctrlKey))
          if (next) {
            const prev = latestRectRef.current
            if (!prev || prev.x !== next.x || prev.y !== next.y || prev.width !== next.width || prev.height !== next.height) {
              latestRectRef.current = next
              if (drag.handle === 'move') {
                const el = wrapperRef.current
                if (el) {
                  el.style.willChange = 'transform'
                  el.style.transform = `translate3d(${(next.x - drag.startRect.x) * scale}px, ${(next.y - drag.startRect.y) * scale}px, 0)`
                }
              } else {
                setCurrentRect(next)
              }
            }
          }
        })
      }
    }

    const handlePointerMove = (e: PointerEvent) => {
      if (dragRef.current && e.pointerId !== dragRef.current.pointerId) return
      schedulePointerFrame(e.clientX, e.clientY, e.ctrlKey)
    }
    const handleKeyToggle = (e: KeyboardEvent) => {
      if (!e.repeat && e.key === 'Control' && dragRef.current?.hasMoved && latestMousePosRef.current) {
        schedulePointerFrame(latestMousePosRef.current.clientX, latestMousePosRef.current.clientY, e.ctrlKey)
      }
    }

    const handlePointerUp = (e: PointerEvent) => {
      if (dragRef.current && e.pointerId !== dragRef.current.pointerId) return
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current)
        rafIdRef.current = null
      }
      const drag = dragRef.current
      if (drag && (drag.hasMoved || hasExceededDragThreshold(drag.startClientX, drag.startClientY, e.clientX, e.clientY))) {
        const finalRect = computeDraggedRect(e.clientX, e.clientY, e.ctrlKey) || latestRectRef.current
        if (finalRect) {
          if (drag.handle === 'move') pendingTransformClearRef.current = true
          setCurrentRect(finalRect)
          updateZonePosition(zoneId, finalRect)
        } else if (drag.handle === 'move') {
          clearMoveTransform()
        }
      } else if (drag?.handle === 'move') {
        clearMoveTransform()
      }

      dragRef.current = null
      latestMousePosRef.current = null
      setActiveHandle(null)
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
    }

    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', handlePointerUp)
    window.addEventListener('pointercancel', handlePointerUp)
    if (isResizingHandle) {
      window.addEventListener('keydown', handleKeyToggle)
      window.addEventListener('keyup', handleKeyToggle)
    }
    return () => {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', handlePointerUp)
      window.removeEventListener('pointercancel', handlePointerUp)
      if (isResizingHandle) {
        window.removeEventListener('keydown', handleKeyToggle)
        window.removeEventListener('keyup', handleKeyToggle)
      }
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current)
        rafIdRef.current = null
      }
      if (!pendingTransformClearRef.current) clearMoveTransform()
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
    }
  }, [activeHandle, zoomLevel, scale, allObstacles, zoneId, zoneType, imageShape, canvasWidth, canvasHeight, updateZonePosition, clearMoveTransform])

  // Compute active position if dragging or rect is updated
  const displayRect = currentRect || zonePosition
  const activeStyle: React.CSSProperties = displayRect ? {
    ...style,
    left: displayRect.x * scale,
    top: displayRect.y * scale,
    width: displayRect.width * scale,
    height: displayRect.height * scale,
  } : style

  // Border and overlay
  let borderOverlay: React.CSSProperties | null = null
  if (isResizeMode) {
    if (isSelected) {
      borderOverlay = {
        border: '2px solid #2563eb',
        boxShadow: '0 0 0 2px rgba(37, 99, 235, 0.25)',
      }
    } else if (isHovered) {
      borderOverlay = {
        border: '2px dashed #60a5fa',
        backgroundColor: 'rgba(59, 130, 246, 0.04)',
      }
    }
  } else {
    if (isSelected) {
      borderOverlay = {
        border: '2px solid #3b82f6',
        boxShadow: '0 0 0 1px rgba(59, 130, 246, 0.3)',
      }
    } else if (isHovered) {
      borderOverlay = {
        border: '2px dashed #f59e0b',
        opacity: 0.85,
      }
    }
  }

  const zoneDisplayName = zoneRole || zoneType
  const baseZIndex = getZoneZIndex({ type: zoneType as any, zIndex: zoneZIndex })
  // Keep zones in their natural layer order on hover and normal selection so fixed
  // image/chart zones never jump above text zones or the freeform decorations overlay (zIndex: 20).
  // Only elevate above sibling zones (still strictly below zIndex: 20) while inline-editing or resizing.
  const wrapperZIndex = isEditing
    ? 19
    : (isResizeMode && isSelected)
    ? 18
    : (zoneType === 'chart' && typeof zoneZIndex !== 'number')
    ? undefined
    : baseZIndex

  return (
    <div
      ref={wrapperRef}
      data-zone-wrapper={zoneId}
      style={{
        ...activeStyle,
        overflow: 'visible',
        cursor: isEditing
          ? 'text'
          : isResizeMode
          ? (activeHandle === 'move' ? 'grabbing' : isSelected ? 'grab' : 'pointer')
          : 'pointer',
        touchAction: (isResizeMode && !isEditing) ? 'none' : undefined,
        zIndex: wrapperZIndex,
      }}
      onMouseEnter={() => setHoveredZoneId(zoneId)}
      onMouseLeave={() => setHoveredZoneId(null)}
      onPointerDown={isResizeMode && !isEditing ? handleStartMove : undefined}
      onClick={handleClick}
      onDoubleClick={handleDoubleClick}
      onDragOver={handleDragOver}
      onDragEnter={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Content */}
      <div
        style={{
          width: '100%',
          height: '100%',
          overflow: 'hidden',
          position: 'relative',
          ...(style.borderRadius ? { borderRadius: style.borderRadius } : {}),
          pointerEvents: isResizeMode ? 'none' : undefined,
        }}
      >
        {children}
      </div>

      {/* Drag & Drop Target Active Overlay */}
      {isDragOver && (
        <div
          data-export-ignore="true"
          style={{
            position: 'absolute',
            inset: -4,
            border: '2px dashed #10b981',
            backgroundColor: 'rgba(16, 185, 129, 0.12)',
            borderRadius: 6,
            zIndex: 60,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
            boxShadow: '0 0 16px rgba(16, 185, 129, 0.35)',
          }}
        >
          <span style={{
            fontSize: 10,
            fontWeight: 700,
            color: '#065f46',
            backgroundColor: '#d1fae5',
            padding: '2px 8px',
            borderRadius: 4,
            boxShadow: '0 1px 3px rgba(0,0,0,0.1)',
            whiteSpace: 'nowrap'
          }}>
            Drop to replace {zoneDisplayName}
          </span>
        </div>
      )}

      {/* Hover/Select overlay border */}
      {borderOverlay && !isDragOver && (
        <div
          className="format-zone-selection-border"
          data-export-ignore="true"
          style={{
            position: 'absolute',
            inset: -2,
            ...borderOverlay,
            borderRadius: 4,
            pointerEvents: 'none',
          }}
        />
      )}

      {/* Standard Zone type label badge (when NOT in resize mode) */}
      {!isResizeMode && (isHovered || isSelected) && !isEditing && (
        <div
          className="format-zone-type-badge"
          data-export-ignore="true"
          style={{
            position: 'absolute',
            top: -18,
            left: 0,
            fontSize: 9,
            fontWeight: 600,
            color: isSelected ? '#3b82f6' : '#f59e0b',
            backgroundColor: isSelected ? '#eff6ff' : '#fffbeb',
            border: `1px solid ${isSelected ? '#bfdbfe' : '#fde68a'}`,
            borderRadius: 3,
            padding: '1px 5px',
            pointerEvents: 'none',
            whiteSpace: 'nowrap',
            lineHeight: '14px',
            letterSpacing: '0.5px',
            textTransform: 'uppercase',
          }}
        >
          {zoneDisplayName}
        </div>
      )}

      {/* Subtle Edit Chart pill when the Chart Zone is selected */}
      {!isResizeMode && isSelected && zoneType === 'chart' && (
        <button
          type="button"
          data-export-ignore="true"
          onClick={(e) => {
            e.stopPropagation()
            window.dispatchEvent(new CustomEvent('changeActiveTab', { detail: { tab: 'tpl_chart_general' } }))
          }}
          style={{
            position: 'absolute',
            top: -22,
            right: 0,
            fontSize: 10,
            fontWeight: 600,
            color: '#ffffff',
            backgroundColor: '#d97706',
            borderRadius: 9999,
            padding: '2px 8px',
            boxShadow: '0 2px 6px rgba(0,0,0,0.18)',
            cursor: 'pointer',
            whiteSpace: 'nowrap',
            zIndex: 55,
          }}
        >
          Edit Chart
        </button>
      )}

      {/* ═══ RESIZE MODE CONTROLS & SIDE HANDLES ═══ */}
      {isResizeMode && isSelected && displayRect && (
        <div data-export-ignore="true" className="select-none">
          {/* Live Dimension & Move Handle */}
          <div
            className="absolute left-0 bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-bold px-2 py-0.5 rounded shadow-md flex items-center gap-1.5 whitespace-nowrap z-50 uppercase tracking-wide border border-blue-400 cursor-grab active:cursor-grabbing transition-colors pointer-events-auto select-none"
            style={{
              // If zone is near top canvas edge, flip badge inside
              top: displayRect.y < 26 ? 2 : -26,
              left: displayRect.y < 26 ? 2 : 0,
              touchAction: 'none',
            }}
            onPointerDown={handleStartMove}
            title="Click and drag to move zone within free space"
          >
            <Move className="h-2.5 w-2.5 text-blue-200" />
            <span>{zoneDisplayName}</span>
            <span className="text-blue-300">•</span>
            <span>{Math.round(displayRect.width)} × {Math.round(displayRect.height)} px</span>
          </div>

          {/* Side Grab Strips (full edge proximity) */}
          <div
            className="absolute -top-1.5 left-2 right-2 h-3 cursor-ns-resize z-30"
            style={{ touchAction: 'none' }}
            onPointerDown={(e) => handleStartResize(e, 'n')}
          />
          <div
            className="absolute -bottom-1.5 left-2 right-2 h-3 cursor-ns-resize z-30"
            style={{ touchAction: 'none' }}
            onPointerDown={(e) => handleStartResize(e, 's')}
          />
          <div
            className="absolute -left-1.5 top-2 bottom-2 w-3 cursor-ew-resize z-30"
            style={{ touchAction: 'none' }}
            onPointerDown={(e) => handleStartResize(e, 'w')}
          />
          <div
            className="absolute -right-1.5 top-2 bottom-2 w-3 cursor-ew-resize z-30"
            style={{ touchAction: 'none' }}
            onPointerDown={(e) => handleStartResize(e, 'e')}
          />

          {/* 1. TOP SIDE PILL HANDLE */}
          <div
            className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-9 h-2.5 bg-white border-2 border-blue-600 rounded-full shadow-md flex items-center justify-center cursor-ns-resize z-40 hover:bg-blue-50 hover:scale-110 active:bg-blue-600 transition-all"
            style={{ touchAction: 'none' }}
            onPointerDown={(e) => handleStartResize(e, 'n')}
            title="Drag side to resize height"
          >
            <div className="w-3.5 h-0.5 bg-blue-500 rounded-full" />
          </div>

          {/* 2. BOTTOM SIDE PILL HANDLE */}
          <div
            className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-9 h-2.5 bg-white border-2 border-blue-600 rounded-full shadow-md flex items-center justify-center cursor-ns-resize z-40 hover:bg-blue-50 hover:scale-110 active:bg-blue-600 transition-all"
            style={{ touchAction: 'none' }}
            onPointerDown={(e) => handleStartResize(e, 's')}
            title="Drag side to resize height"
          >
            <div className="w-3.5 h-0.5 bg-blue-500 rounded-full" />
          </div>

          {/* 3. LEFT SIDE PILL HANDLE */}
          <div
            className="absolute -left-1.5 top-1/2 -translate-y-1/2 h-9 w-2.5 bg-white border-2 border-blue-600 rounded-full shadow-md flex items-center justify-center cursor-ew-resize z-40 hover:bg-blue-50 hover:scale-110 active:bg-blue-600 transition-all"
            style={{ touchAction: 'none' }}
            onPointerDown={(e) => handleStartResize(e, 'w')}
            title="Drag side to resize width"
          >
            <div className="h-3.5 w-0.5 bg-blue-500 rounded-full" />
          </div>

          {/* 4. RIGHT SIDE PILL HANDLE */}
          <div
            className="absolute -right-1.5 top-1/2 -translate-y-1/2 h-9 w-2.5 bg-white border-2 border-blue-600 rounded-full shadow-md flex items-center justify-center cursor-ew-resize z-40 hover:bg-blue-50 hover:scale-110 active:bg-blue-600 transition-all"
            style={{ touchAction: 'none' }}
            onPointerDown={(e) => handleStartResize(e, 'e')}
            title="Drag side to resize width"
          >
            <div className="h-3.5 w-0.5 bg-blue-500 rounded-full" />
          </div>

          {/* CORNER HANDLES */}
          <div
            className="absolute -top-1.5 -left-1.5 w-3 h-3 bg-white border-2 border-blue-600 rounded-xs shadow cursor-nwse-resize z-40 hover:bg-blue-100 after:content-[''] after:absolute after:-inset-2"
            style={{ touchAction: 'none' }}
            onPointerDown={(e) => handleStartResize(e, 'nw')}
          />
          <div
            className="absolute -top-1.5 -right-1.5 w-3 h-3 bg-white border-2 border-blue-600 rounded-xs shadow cursor-nesw-resize z-40 hover:bg-blue-100 after:content-[''] after:absolute after:-inset-2"
            style={{ touchAction: 'none' }}
            onPointerDown={(e) => handleStartResize(e, 'ne')}
          />
          <div
            className="absolute -bottom-1.5 -left-1.5 w-3 h-3 bg-white border-2 border-blue-600 rounded-xs shadow cursor-nesw-resize z-40 hover:bg-blue-100 after:content-[''] after:absolute after:-inset-2"
            style={{ touchAction: 'none' }}
            onPointerDown={(e) => handleStartResize(e, 'sw')}
          />
          <div
            className="absolute -bottom-1.5 -right-1.5 w-3 h-3 bg-white border-2 border-blue-600 rounded-xs shadow cursor-nwse-resize z-40 hover:bg-blue-100 after:content-[''] after:absolute after:-inset-2"
            style={{ touchAction: 'none' }}
            onPointerDown={(e) => handleStartResize(e, 'se')}
          />
        </div>
      )}
    </div>
  )
}

// ========================================
// TEXT ZONE (with inline editing support)
// ========================================

function TextZoneContent({ renderedZone, scale, interactive }: {
  renderedZone: RenderedZone
  scale: number
  interactive: boolean
}) {
  const zone = renderedZone.zone as TextZone
  const textRef = useRef<HTMLDivElement>(null)
  const wasEditingRef = useRef(false)
  const bindingContext = useBindingContext()

  const {
    editingZoneId, setEditingZoneId,
    contentPackage, setContentPackage,
    updateZoneContent
  } = useFormatGalleryStore(useShallow(s => ({
    editingZoneId: s.editingZoneId,
    setEditingZoneId: s.setEditingZoneId,
    contentPackage: s.contentPackage,
    setContentPackage: s.setContentPackage,
    updateZoneContent: s.updateZoneContent,
  })))

  const isEditing = interactive && editingZoneId === zone.id

  // Read raw template content (may contain inline {{...}} binding tokens).
  // Non-interactive previews/shares read resolvedContent produced by renderFormat()
  // so another chart's persisted localStorage state never leaks in.
  const rawText = useMemo(() => {
    if (interactive) {
      if (contentPackage?.zoneOverrides && contentPackage.zoneOverrides[zone.id] !== undefined) {
        return String(contentPackage.zoneOverrides[zone.id])
      }
      if (contentPackage && zone.id && (contentPackage as any)[zone.id] !== undefined) {
        return String((contentPackage as any)[zone.id])
      }
    }
    if (renderedZone.resolvedContent) {
      return renderedZone.resolvedContent
    }
    if ((zone as any).content !== undefined) {
      return String((zone as any).content)
    }
    if (interactive && contentPackage && zone.role && (contentPackage as any)[zone.role] !== undefined) {
      return String((contentPackage as any)[zone.role])
    }
    return ''
  }, [interactive, contentPackage, zone.id, zone.role, renderedZone.resolvedContent, (zone as any).content])

  const rawHasHtml = /<[a-z][\s\S]*>/i.test(rawText)

  // Resolve dynamic {{...}} binding tokens at display time (never mutating stored rawText)
  const bindingResolution = useMemo(() => {
    if (!bindingContext || !hasBindingTokens(rawText)) return null
    return resolveTemplateString(rawText, bindingContext, { escapeHtmlValues: rawHasHtml })
  }, [bindingContext, rawText, rawHasHtml])

  const displayText = bindingResolution ? bindingResolution.text : rawText
  const isHiddenByMissingRecord = Boolean(
    !isEditing &&
    bindingResolution?.allRecordsMissing &&
    zone.missingBehavior === 'hide'
  )

  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null)
  const formatIdAtEditStartRef = useRef<string | null>(null)

  // Clean up debounce timer on unmount
  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current)
        debounceTimerRef.current = null
      }
    }
  }, [])

  // Flush latest inline text to store without exiting edit mode (safe for toolbar clicks,
  // and guarantees keystrokes are saved synchronously on blur before a sidebar template switch runs)
  const flushPendingEdit = useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current)
      debounceTimerRef.current = null
    }
    if (!textRef.current) return
    const activeFormatId = useFormatGalleryStore.getState().selectedFormatId
    if (formatIdAtEditStartRef.current && activeFormatId !== formatIdAtEditStartRef.current) {
      return
    }
    const currentHtml = sanitizeHTML(textRef.current.innerHTML || '')
    const currentOverride = useFormatGalleryStore.getState().zoneContentOverrides[zone.id]
    if (currentHtml !== currentOverride && currentHtml !== rawText) {
      updateZoneContent(zone.id, currentHtml)
    }
  }, [zone.id, rawText, updateZoneContent])

  // Save content when editing stops (isEditing transitions true → false)
  // This replaces onBlur-exit entirely — no more toolbar focus bugs
  useEffect(() => {
    if (wasEditingRef.current && !isEditing) {
      flushPendingEdit()
    }
    wasEditingRef.current = isEditing
  }, [isEditing, flushPendingEdit])

  // Focus when entering edit mode — populate RAW template text (with {{...}} tokens intact)
  useEffect(() => {
    if (isEditing && textRef.current) {
      formatIdAtEditStartRef.current = useFormatGalleryStore.getState().selectedFormatId
      textRef.current.innerHTML = sanitizeHTML(rawText)
      textRef.current.focus()
      // Place cursor at the end
      const range = document.createRange()
      range.selectNodeContents(textRef.current)
      range.collapse(false)
      const sel = window.getSelection()
      sel?.removeAllRanges()
      sel?.addRange(range)
    }
  }, [isEditing]) // intentionally only depend on isEditing

  // Sync content while typing/formatting (debounced by 200ms to eliminate keystroke lag)
  const handleInput = useCallback(() => {
    if (!textRef.current) return
    const currentHtml = sanitizeHTML(textRef.current.innerHTML || '')
    const expectedFormatId = formatIdAtEditStartRef.current

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current)
    }
    debounceTimerRef.current = setTimeout(() => {
      debounceTimerRef.current = null
      const activeFormatId = useFormatGalleryStore.getState().selectedFormatId
      if (expectedFormatId && activeFormatId !== expectedFormatId) return
      updateZoneContent(zone.id, currentHtml)
    }, 200)
  }, [updateZoneContent, zone.id])

  // Explicit save + exit function (for Escape key and toolbar actions)
  const saveAndExit = useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current)
      debounceTimerRef.current = null
    }
    if (textRef.current) {
      const activeFormatId = useFormatGalleryStore.getState().selectedFormatId
      if (!formatIdAtEditStartRef.current || activeFormatId === formatIdAtEditStartRef.current) {
        const newHtml = sanitizeHTML(textRef.current.innerHTML || '')
        updateZoneContent(zone.id, newHtml)
      }
    }
    setEditingZoneId(null)
  }, [updateZoneContent, zone.id, setEditingZoneId])

  // Resolve dynamic color bindings for TextZone (hooks must run before early returns)
  const resolvedTextColor = useMemo(() => {
    if (zone.colorBinding && bindingContext) {
      const res = resolveBindingConfig(zone.colorBinding, bindingContext)
      if (res.found && res.formatted) return res.formatted
    }
    return zone.style.color || '#1a1a2e'
  }, [zone.colorBinding, bindingContext, zone.style.color])

  const resolvedBgColor = useMemo(() => {
    if (zone.backgroundColorBinding && bindingContext) {
      const res = resolveBindingConfig(zone.backgroundColorBinding, bindingContext)
      if (res.found && res.formatted) return res.formatted
    }
    return zone.style.backgroundColor
  }, [zone.backgroundColorBinding, bindingContext, zone.style.backgroundColor])

  const hasAiPromptToken = hasBindingTokens(rawText) && /\{\{\s*ai\.prompt\s*\(/i.test(rawText)

  if (isHiddenByMissingRecord) {
    if (!interactive) return null
    return (
      <div
        data-export-ignore="true"
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          border: `${Math.max(1, scale)}px dashed rgba(148, 163, 184, 0.6)`,
          borderRadius: `${4 * scale}px`,
          opacity: 0.45,
          fontSize: `${Math.max(10, 11 * scale)}px`,
          color: '#64748b',
        }}
      >
        No matching record
      </div>
    )
  }

  if (!displayText && !isEditing) {
    if (!interactive || !hasAiPromptToken) return null
    const parsedCfg = expressionToConfig(rawText)
    const promptPreview =
      (parsedCfg?.selector.domain === 'ai' ? parsedCfg.selector.promptText : undefined) || 'Custom AI text'
    return (
      <div
        data-export-ignore="true"
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          textAlign: 'center',
          padding: `${8 * scale}px`,
          boxSizing: 'border-box',
          border: `${Math.max(1, scale)}px dashed rgba(168, 85, 247, 0.45)`,
          borderRadius: `${Math.max(4, (zone.style.borderRadius || 6) * scale)}px`,
          backgroundColor: 'rgba(168, 85, 247, 0.06)',
          color: resolvedTextColor,
          opacity: 0.72,
          fontSize: `${Math.max(10, Math.min(14, zone.style.fontSize * 0.75) * scale)}px`,
          lineHeight: 1.35,
          overflow: 'hidden',
        }}
      >
        <span style={{ fontWeight: 600, maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          AI Prompt: &ldquo;{promptPreview}&rdquo;
        </span>
        <span style={{ fontSize: `${Math.max(9, 11 * scale)}px`, opacity: 0.75, marginTop: `${2 * scale}px` }}>
          Regenerate or update chart to populate
        </span>
      </div>
    )
  }

  // Check if content has HTML tags (lists, etc.)
  const hasHtml = /<[a-z][\s\S]*>/i.test(displayText)
  const surface = buildZoneSurfaceCSS(zone.style, scale, {
    defaultPadding: 4,
    resolvedBgOverride: resolvedBgColor,
  })
  const baseFontSize = zone.style.fontSize || 16
  const effectiveFontSize =
    !isEditing && zone.style.autoFit !== false && zone.position && displayText
      ? computeAutoFitFontSize({
          text: displayText,
          baseFontSize,
          width: zone.position.width,
          height: zone.position.height,
          lineHeight: zone.style.lineHeight || 1.6,
          padding: surface.paddingPx,
          fontFamily: zone.style.fontFamily,
          fontWeight: zone.style.fontWeight,
          textTransform: zone.style.textTransform,
          letterSpacing: zone.style.letterSpacing,
        })
      : baseFontSize

  const textStyle: React.CSSProperties = {
    width: '100%',
    height: '100%',
    display: 'block',
    padding: surface.paddingCss,
    boxSizing: 'border-box', // Crucial for html2canvas to not overflow with padding
    fontFamily: zone.style.fontFamily || 'Inter, sans-serif',
    fontSize: `${effectiveFontSize * scale}px`,
    fontWeight: zone.style.fontWeight || '400',
    color: resolvedTextColor,
    ...(surface.backgroundColor ? { backgroundColor: surface.backgroundColor } : {}),
    ...(surface.border ? { border: surface.border } : {}),
    ...(surface.borderRadius ? { borderRadius: surface.borderRadius } : {}),
    ...(surface.textShadow ? { textShadow: surface.textShadow } : {}),
    textAlign: zone.style.textAlign || 'left',
    lineHeight: zone.style.lineHeight || 1.6,
    letterSpacing: zone.style.letterSpacing ? `${zone.style.letterSpacing * scale}px` : undefined,
    fontStyle: zone.style.fontStyle || 'normal',
    textTransform: zone.style.textTransform || 'none',
    textDecoration: zone.style.textDecoration || 'none',
    wordBreak: 'break-word',
    whiteSpace: hasHtml ? 'normal' : 'pre-wrap',
    outline: 'none',
    cursor: isEditing ? 'text' : 'inherit',
    overflow: 'hidden',
  }

  return (
    <div
      ref={textRef}
      className="format-text-zone html-content-area"
      style={textStyle}
      contentEditable={isEditing}
      suppressContentEditableWarning
      onInput={isEditing ? handleInput : undefined}
      onBlur={isEditing ? flushPendingEdit : undefined}
      onKeyDown={isEditing ? (e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          saveAndExit()
        }
      } : undefined}
      {...(!isEditing && hasHtml ? { dangerouslySetInnerHTML: { __html: sanitizeHTML(displayText) } } : {})}
    >
      {isEditing ? undefined : (!hasHtml ? displayText : undefined)}
    </div>
  )
}

// ========================================
// STAT ZONE (with inline editing support)
// ========================================

function StatZoneContent({ renderedZone, scale, interactive }: {
  renderedZone: RenderedZone
  scale: number
  interactive: boolean
}) {
  const zone = renderedZone.zone as StatZone
  const bindingContext = useBindingContext()
  const rawValue = renderedZone.resolvedValue || '—'
  const rawLabel = renderedZone.resolvedLabel || ''
  const layout = zone.style.layout || 'vertical'

  const {
    editingZoneId, setEditingZoneId,
    contentPackage, setContentPackage
  } = useFormatGalleryStore(useShallow(s => ({
    editingZoneId: s.editingZoneId,
    setEditingZoneId: s.setEditingZoneId,
    contentPackage: s.contentPackage,
    setContentPackage: s.setContentPackage,
  })))

  const isEditing = interactive && editingZoneId === zone.id
  const valueRef = useRef<HTMLSpanElement>(null)
  const labelRef = useRef<HTMLSpanElement>(null)

  const resolvedStat = useMemo(() => {
    if (!bindingContext) {
      return { value: rawValue, label: rawLabel, missingRecord: false }
    }

    let nextValue = rawValue
    let nextLabel = rawLabel
    let valueMissing = false
    let labelMissing = false

    if (zone.valueBinding) {
      const res = resolveBindingConfig(zone.valueBinding, bindingContext)
      nextValue = res.formatted || (res.found ? String(res.raw ?? '') : '—')
      valueMissing = res.missingRecord
    } else if (hasBindingTokens(rawValue)) {
      const res = resolveTemplateString(rawValue, bindingContext)
      nextValue = res.text || '—'
      valueMissing = res.allRecordsMissing
    }

    if (zone.labelBinding) {
      const res = resolveBindingConfig(zone.labelBinding, bindingContext)
      nextLabel = res.formatted
      labelMissing = res.missingRecord
    } else if (hasBindingTokens(rawLabel)) {
      const res = resolveTemplateString(rawLabel, bindingContext)
      nextLabel = res.text
      labelMissing = res.allRecordsMissing
    }

    const hasBoth = Boolean(zone.valueBinding || hasBindingTokens(rawValue)) && Boolean(zone.labelBinding || hasBindingTokens(rawLabel))
    const missingRecord = hasBoth ? (valueMissing && labelMissing) : (valueMissing || labelMissing)
    return { value: nextValue, label: nextLabel, missingRecord }
  }, [bindingContext, zone.valueBinding, zone.labelBinding, rawValue, rawLabel])

  const effectiveMissingBehavior =
    zone.missingBehavior || zone.valueBinding?.missingBehavior || zone.labelBinding?.missingBehavior
  const isHiddenByMissingRecord = Boolean(!isEditing && resolvedStat.missingRecord && effectiveMissingBehavior === 'hide')

  const value = isEditing && !zone.valueBinding ? rawValue : resolvedStat.value
  const label = isEditing && !zone.labelBinding ? rawLabel : resolvedStat.label

  // Get stat index for this zone
  const getStatIndex = (role: string) => {
    switch(role) {
      case 'highlight': return 0
      case 'secondary': return 1
      case 'tertiary': return 2
      default: return 0
    }
  }

  const handleValueBlur = useCallback(() => {
    if (!valueRef.current || !contentPackage) return
    const stats = [...(contentPackage.stats || [])]
    const idx = getStatIndex(zone.role)
    while (stats.length <= idx) stats.push({ value: '', label: '' })
    stats[idx] = { ...stats[idx], value: valueRef.current.textContent || '' }
    setContentPackage({ ...contentPackage, stats })
  }, [contentPackage, setContentPackage, zone.role])

  const handleLabelBlur = useCallback(() => {
    if (!labelRef.current || !contentPackage) return
    const stats = [...(contentPackage.stats || [])]
    const idx = getStatIndex(zone.role)
    while (stats.length <= idx) stats.push({ value: '', label: '' })
    stats[idx] = { ...stats[idx], label: labelRef.current.textContent || '' }
    setContentPackage({ ...contentPackage, stats })
  }, [contentPackage, setContentPackage, zone.role])

  // Focus value when entering edit mode
  useEffect(() => {
    if (isEditing && valueRef.current) {
      valueRef.current.focus()
    }
  }, [isEditing])

  const resolvedStatColor = useMemo(() => {
    if (zone.colorBinding && bindingContext) {
      const res = resolveBindingConfig(zone.colorBinding, bindingContext)
      if (res.found && res.formatted) return res.formatted
    }
    return zone.style.valueColor || '#1a1a2e'
  }, [zone.colorBinding, bindingContext, zone.style.valueColor])

  const resolvedStatBg = useMemo(() => {
    if (zone.backgroundColorBinding && bindingContext) {
      const res = resolveBindingConfig(zone.backgroundColorBinding, bindingContext)
      if (res.found && res.formatted) return res.formatted
    }
    return zone.style.backgroundColor
  }, [zone.backgroundColorBinding, bindingContext, zone.style.backgroundColor])

  const surface = buildZoneSurfaceCSS(zone.style, scale, {
    defaultPadding: 4,
    resolvedBgOverride: resolvedStatBg,
  })

  const containerStyle: React.CSSProperties = {
    width: '100%',
    height: '100%',
    display: 'flex',
    flexDirection: layout === 'vertical' ? 'column' : 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: `${2 * scale}px`,
    padding: surface.paddingCss,
    boxSizing: 'border-box',
    textAlign: zone.style.textAlign || 'center',
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      setEditingZoneId(null)
    }
  }

  if (isHiddenByMissingRecord) {
    if (!interactive) return null
    return (
      <div
        data-export-ignore="true"
        style={{
          ...containerStyle,
          border: `${Math.max(1, scale)}px dashed rgba(148, 163, 184, 0.6)`,
          borderRadius: `${4 * scale}px`,
          opacity: 0.45,
          fontSize: `${Math.max(10, 11 * scale)}px`,
          color: '#64748b',
        }}
      >
        No matching record
      </div>
    )
  }

  const baseValueSize = zone.style.valueSize || 28
  const effectiveValueSize =
    !isEditing && zone.position && value
      ? computeAutoFitSingleLineWidth({
          text: String(value),
          baseFontSize: baseValueSize,
          width: zone.position.width,
          padding: surface.paddingPx,
          fontFamily: zone.style.valueFontFamily,
          fontWeight: zone.style.valueFontWeight || '800',
        })
      : baseValueSize

  return (
    <div
      style={{
        ...containerStyle,
        ...(surface.backgroundColor ? { backgroundColor: surface.backgroundColor } : {}),
        ...(surface.border ? { border: surface.border } : {}),
        ...(surface.borderRadius ? { borderRadius: surface.borderRadius } : {}),
        ...(surface.textShadow ? { textShadow: surface.textShadow } : {}),
      }}
    >
      <span
        ref={valueRef}
        contentEditable={isEditing && !zone.valueBinding}
        suppressContentEditableWarning
        onBlur={isEditing && !zone.valueBinding ? handleValueBlur : undefined}
        onKeyDown={isEditing ? handleKeyDown : undefined}
        style={{
          fontSize: `${effectiveValueSize * scale}px`,
          fontWeight: zone.style.valueFontWeight || '800',
          fontFamily: zone.style.valueFontFamily || 'Inter, sans-serif',
          fontStyle: zone.style.valueFontStyle || 'normal',
          textDecoration: zone.style.valueTextDecoration || 'none',
          fontVariantNumeric: zone.style.tabularNums === false ? undefined : 'tabular-nums',
          color: resolvedStatColor,
          lineHeight: 1.1,
          outline: 'none',
          cursor: isEditing ? 'text' : 'inherit',
          minWidth: isEditing ? '20px' : undefined,
        }}
      >
        {value}
      </span>
      {(label || isEditing) && (
        <span
          ref={labelRef}
          contentEditable={isEditing && !zone.labelBinding}
          suppressContentEditableWarning
          onBlur={isEditing && !zone.labelBinding ? handleLabelBlur : undefined}
          onKeyDown={isEditing ? handleKeyDown : undefined}
          style={{
            fontSize: `${zone.style.labelSize * scale}px`,
            fontFamily: zone.style.labelFontFamily || 'Inter, sans-serif',
            color: zone.style.labelColor || '#6b7280',
            lineHeight: 1.2,
            textAlign: 'center',
            outline: 'none',
            cursor: isEditing ? 'text' : 'inherit',
            minWidth: isEditing ? '20px' : undefined,
          }}
        >
          {label || 'Label'}
        </span>
      )}
    </div>
  )
}

// ========================================
// CHART ZONE (simplified preview — colored placeholder)
// ========================================

// ========================================

function ChartZoneView({
  renderedZone,
  scale,
  style,
  palette,
  interactive,
  forceRealChart,
  zoomLevel = 1,
  renderLocalCanvas = false,
  isolatedChart = false,
  enableLabelOverlay,
  enableTitleOverlay,
}: {
  renderedZone: RenderedZone
  scale: number
  style: React.CSSProperties
  palette: FormatColorPalette
  interactive?: boolean
  forceRealChart?: boolean
  zoomLevel?: number
  renderLocalCanvas?: boolean
  isolatedChart?: boolean
  enableLabelOverlay?: boolean
  enableTitleOverlay?: boolean
}) {
  const chartType = renderedZone.resolvedChartType || 'bar'
  const data = renderedZone.resolvedChartData
  const config = renderedZone.resolvedChartConfig
  const zoneWidth = renderedZone.zone.position?.width || 800
  const zoneHeight = renderedZone.zone.position?.height || 600

  const chartZoneCfg = (renderedZone.zone as ChartZone).chartConfig || {}
  const chartBg = chartZoneCfg.backgroundColor
  const chartSurface = buildZoneSurfaceCSS(chartZoneCfg, scale, {
    defaultPadding: 0,
    resolvedBgOverride: chartBg,
  })

  const containerStyle: React.CSSProperties = {
    width: '100%',
    height: '100%',
    display: 'flex',
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: `${2 * scale}px`,
    padding: chartSurface.paddingCss,
    boxSizing: 'border-box',
    overflow: 'hidden',
    ...(chartSurface.backgroundColor ? { backgroundColor: chartSurface.backgroundColor } : {}),
    ...(chartSurface.border ? { border: chartSurface.border } : {}),
    ...(chartSurface.borderRadius ? { borderRadius: chartSurface.borderRadius } : {}),
  }

  // Render the full ChartGenerator with override props — gives exact fidelity
  if (renderLocalCanvas) {
    return (
      <div style={containerStyle}>
        <div style={{ width: '100%', height: '100%', position: 'relative' }}>
          <ChartGenerator
            readOnly={!isolatedChart}
            isolated={isolatedChart}
            dataOverride={data}
            configOverride={config}
            typeOverride={chartType}
            isTemplateOrFormat={true}
            devicePixelRatioMultiplier={isolatedChart ? Math.max(1, zoomLevel) : 1}
            responsiveWidth={zoneWidth}
            responsiveHeight={zoneHeight}
            enableLabelOverlay={enableLabelOverlay}
            enableTitleOverlay={enableTitleOverlay}
          />
        </div>
      </div>
    )
  }

  // Interactive mode renders the actual Chart.js chart from the global store.
  // Do NOT pass dataOverride/configOverride here — interactive mode must read
  // live data from the global chart store (which holds cloud-loaded data).
  // The format's resolvedChartData can be empty/stale and would override the store.
  if (interactive || forceRealChart) {
    return (
      <div style={containerStyle}>
        {/* We use pointer-events-none on the wrapper to let FormatRenderer handle clicks, 
            or remove it if we want tooltips to work */}
        <div style={{ width: '100%', height: '100%', position: 'relative' }}>
          <ChartGenerator
            isTemplateOrFormat={true}
            devicePixelRatioMultiplier={Math.max(1, zoomLevel)}
            responsiveWidth={zoneWidth}
            responsiveHeight={zoneHeight}
            enableLabelOverlay={enableLabelOverlay}
            enableTitleOverlay={enableTitleOverlay}
          />
        </div>
      </div>
    )
  }

  // Render mini bar chart preview
  if (['bar', 'bar3d', 'horizontalBar'].includes(chartType) && data?.datasets?.[0]?.data) {
    const values = data.datasets[0].data.slice(0, 8) as number[]
    const max = Math.max(...values, 1)

    return (
      <div style={containerStyle}>
        {values.map((v: number, i: number) => (
          <div
            key={i}
            style={{
              flex: 1,
              maxWidth: `${20 * scale}px`,
              height: `${(v / max) * 90}%`,
              minHeight: `${3 * scale}px`,
              backgroundColor: palette.chartColors
                ? palette.chartColors[i % palette.chartColors.length]
                : [palette.primary, palette.secondary, palette.accent][i % 3],
              borderRadius: `${2 * scale}px ${2 * scale}px 0 0`,
              transition: 'height 0.3s ease',
            }}
          />
        ))}
      </div>
    )
  }

  // Render mini pie chart preview
  if (['pie', 'doughnut', 'pie3d', 'doughnut3d'].includes(chartType) && data?.datasets?.[0]?.data) {
    const values = data.datasets[0].data.slice(0, 6) as number[]
    const total = values.reduce((a: number, b: number) => a + b, 0) || 1
    const colors = palette.chartColors || [palette.primary, palette.secondary, palette.accent, '#6366f1', '#ec4899', '#f59e0b']

    // Build conic gradient
    let gradientStops = ''
    let cumulative = 0
    values.forEach((v: number, i: number) => {
      const start = (cumulative / total) * 360
      cumulative += v
      const end = (cumulative / total) * 360
      gradientStops += `${colors[i % colors.length]} ${start}deg ${end}deg, `
    })
    gradientStops = gradientStops.slice(0, -2)

    const w = 200 * scale
    const h = 200 * scale
    const size = Math.min(w, h) * 0.7
    const isDoughnut = chartType.includes('doughnut')

    return (
      <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div
          style={{
            width: size,
            height: size,
            borderRadius: '50%',
            background: `conic-gradient(${gradientStops})`,
            position: 'relative',
          }}
        >
          {isDoughnut && (
            <div
              style={{
                position: 'absolute',
                top: '25%',
                left: '25%',
                width: '50%',
                height: '50%',
                borderRadius: '50%',
                backgroundColor: palette.background || '#fff',
              }}
            />
          )}
        </div>
      </div>
    )
  }

  // Render mini line chart preview
  if (['line', 'area'].includes(chartType) && data?.datasets?.[0]?.data) {
    const values = data.datasets[0].data.slice(0, 10) as number[]
    const max = Math.max(...values, 1)
    const min = Math.min(...values, 0)
    const range = max - min || 1
    const w = 200 * scale
    const h = 200 * scale
    const padding = 6 * scale

    const points = values.map((v: number, i: number) => ({
      x: padding + (i / Math.max(values.length - 1, 1)) * (w - 2 * padding),
      y: padding + (1 - (v - min) / range) * (h - 2 * padding),
    }))

    const pathD = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ')
    const areaD = `${pathD} L ${points[points.length - 1].x} ${h - padding} L ${points[0].x} ${h - padding} Z`

    return (
      <div style={{ width: '100%', height: '100%' }}>
        <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
          {chartType === 'area' && (
            <path d={areaD} fill={palette.primary} opacity="0.15" />
          )}
          <path
            d={pathD}
            stroke={palette.primary}
            strokeWidth={2 * scale}
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {points.map((p, i) => (
            <circle key={i} cx={p.x} cy={p.y} r={2 * scale} fill={palette.primary} />
          ))}
        </svg>
      </div>
    )
  }

  // Fallback: generic chart placeholder
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'rgba(59, 130, 246, 0.08)',
        borderRadius: `${3 * scale}px`,
      }}
    >
      <span style={{ fontSize: `${14 * scale}px`, color: '#93a3b8' }}>📊</span>
    </div>
  )
}

// ========================================
// BACKGROUND ZONE
// ========================================

function BackgroundZoneView({ renderedZone, scale, canvasWidth }: {
  renderedZone: RenderedZone
  scale: number
  canvasWidth?: number
}) {
  const zone = renderedZone.zone as BackgroundZone

  const bgStyle: React.CSSProperties = {
    position: 'absolute',
    inset: 0,
    zIndex: 0,
  }

  // Image background
  const isImageBg = zone.style.type === 'image' || (zone.style as any)?.bgType === 'image'
  const rawBgUrl = renderedZone.resolvedImageUrl || zone.style.imageUrl || (zone.style as any)?.bgImageUrl || (zone as any)?.imageUrl
  if (isImageBg && rawBgUrl) {
    const imageWidth = canvasWidth ? quantizeImageWidth(Math.round(canvasWidth * scale)) : undefined
    const imageUrl = getProxiedImageUrl(rawBgUrl, imageWidth ? { width: imageWidth, format: 'webp' } : undefined)
    
    const isBaseTrans = (zone.style as any)?.baseColorType === 'transparent' ||
      (zone.style as any)?.baseColor === 'transparent' ||
      (zone.style as any)?.backgroundColor === 'transparent'
    
    const baseColor = isBaseTrans
      ? 'transparent'
      : ((zone.style as any)?.baseColor || (zone.style as any)?.backgroundColor || '#ffffff')

    return (
      <div style={{ ...bgStyle, backgroundColor: baseColor }}>
        <img
          src={imageUrl}
          alt=""
          crossOrigin="anonymous"
          loading="lazy"
          style={{
            width: '100%',
            height: '100%',
            objectFit: (zone.style.imageFit as any) || 'cover',
            opacity: (zone.style as any)?.imageOpacity !== undefined ? (zone.style as any).imageOpacity / 100 : ((zone.style as any)?.opacity !== undefined ? (zone.style as any).opacity : 1),
            filter: ((zone.style as any)?.imageBlur || (zone.style as any)?.blur) ? `blur(${(zone.style as any).imageBlur || (zone.style as any).blur}px)` : undefined,
          }}
        />
        {zone.style.overlay && (
          <div style={{ ...bgStyle, backgroundColor: zone.style.overlay }} />
        )}
      </div>
    )
  }

  // Gradient background
  if (zone.style.type === 'gradient' && renderedZone.resolvedGradient) {
    return (
      <div
        style={{
          ...bgStyle,
          background: renderedZone.resolvedGradient,
        }}
      />
    )
  }

  // Fallback from zone style
  if (zone.style.type === 'solid' && zone.style.color) {
    return <div style={{ ...bgStyle, backgroundColor: zone.style.color }} />
  }

  if (zone.style.type === 'gradient' && zone.style.gradientColor1) {
    const dir = zone.style.gradientDirection || '135deg'
    return (
      <div
        style={{
          ...bgStyle,
          background: `linear-gradient(${dir}, ${zone.style.gradientColor1}, ${zone.style.gradientColor2 || zone.style.gradientColor1})`,
        }}
      />
    )
  }

  // Pattern background
  if (zone.style.type === 'pattern') {
    const color = zone.style.patternColor || '#e2e8f0'
    const opacity = zone.style.patternOpacity || 0.3
    const patternType = zone.style.patternType || 'dots'
    const { backgroundImage, backgroundSize, backgroundRepeat } = getPatternCSS(patternType, color, scale)
    return (
      <div
        style={{
          ...bgStyle,
          backgroundColor: zone.style.color || '#ffffff',
          backgroundImage,
          backgroundSize,
          backgroundRepeat,
          opacity,
        }}
      />
    )
  }

  return null
}

// ========================================
// DECORATION ZONE
// ========================================

function DecorationZoneView({ renderedZone, scale, style }: {
  renderedZone: RenderedZone
  scale: number
  style: React.CSSProperties
}) {
  const zone = renderedZone.zone as DecorationZone
  const bindingContext = useBindingContext()

  const colorRes = useMemo(() => {
    if (!zone.colorBinding || !bindingContext) return null
    return resolveBindingConfig(zone.colorBinding, bindingContext)
  }, [zone.colorBinding, bindingContext])

  if (
    colorRes?.missingRecord &&
    (zone.missingBehavior || zone.colorBinding?.missingBehavior) === 'hide'
  ) {
    return null
  }

  const boundColor = colorRes?.found && colorRes.formatted ? colorRes.formatted : null

  const baseStyle: React.CSSProperties = {
    width: '100%',
    height: '100%',
    ...style,
  }

  // SVG decoration
  if (zone.subtype === 'svg-icon' && renderedZone.resolvedSvg) {
    return (
      <div
        style={{
          ...baseStyle,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          opacity: zone.style.svgOpacity || 0.6,
          color: boundColor || zone.style.svgColor || '#6b7280',
        }}
        dangerouslySetInnerHTML={{ __html: sanitizeSVG(renderedZone.resolvedSvg) }}
      />
    )
  }

  // Border decoration
  if (zone.subtype === 'border') {
    return (
      <div
        style={{
          ...baseStyle,
          border: `${(zone.style.borderWidth || 1) * scale}px ${zone.style.borderStyle || 'solid'} ${boundColor || zone.style.borderColor || '#e5e7eb'}`,
          borderRadius: zone.style.borderRadius ? `${zone.style.borderRadius * scale}px` : undefined,
          pointerEvents: 'none',
        }}
      />
    )
  }

  // Divider decoration
  if (zone.subtype === 'divider') {
    const isHorizontal = (zone.position?.width || 100) >= (zone.position?.height || 10)
    const thickness = Math.max(1, (zone.style.dividerThickness || 2) * scale)
    const lineColor = boundColor || zone.style.dividerColor || '#e5e7eb'
    const lineStyle = zone.style.dividerStyle || 'solid'
    return (
      <div
        style={{
          ...baseStyle,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <div
          style={{
            width: isHorizontal ? '100%' : `${thickness}px`,
            height: isHorizontal ? `${thickness}px` : '100%',
            backgroundColor: lineStyle === 'solid' ? lineColor : 'transparent',
            borderTop: lineStyle !== 'solid' && isHorizontal ? `${thickness}px ${lineStyle} ${lineColor}` : undefined,
            borderLeft: lineStyle !== 'solid' && !isHorizontal ? `${thickness}px ${lineStyle} ${lineColor}` : undefined,
            borderRadius: isHorizontal ? `${scale}px` : undefined,
          }}
        />
      </div>
    )
  }

  // Shape decoration (circle, rectangle, etc.)
  if (zone.subtype === 'shape') {
    const strokeW = zone.style.strokeWidth ? zone.style.strokeWidth * scale : 0
    return (
      <div
        style={{
          ...baseStyle,
          boxSizing: 'border-box',
          backgroundColor: boundColor || zone.style.shapeColor || '#e5e7eb',
          opacity: zone.style.shapeOpacity ?? 0.3,
          borderRadius: zone.style.shapeType === 'circle' ? '50%' : zone.style.borderRadius ? `${zone.style.borderRadius * scale}px` : undefined,
          border: strokeW > 0 ? `${strokeW}px ${zone.style.strokeStyle || 'solid'} ${zone.style.strokeColor || boundColor || '#e5e7eb'}` : undefined,
        }}
      />
    )
  }

  return null
}

// ========================================
// IMAGE ZONE
// ========================================

function ImageZoneContent({ renderedZone, scale, zoneWidth, interactive = false }: {
  renderedZone: RenderedZone
  scale: number
  zoneWidth: number
  interactive?: boolean
}) {
  const zone = renderedZone.zone as ImageZone
  const bindingContext = useBindingContext()

  const bindingResolution = useMemo(() => {
    if (!zone.imageBinding || !bindingContext) return null
    return resolveBindingConfig(zone.imageBinding, bindingContext)
  }, [zone.imageBinding, bindingContext])

  // Precedence: explicit dynamic imageBinding ALWAYS wins over stale static placeholder URLs
  let rawUrl = ''
  if (zone.imageBinding) {
    if (bindingResolution?.found && bindingResolution.formatted) {
      rawUrl = bindingResolution.formatted
    } else if (zone.imageBinding.fallbackImageUrl) {
      rawUrl = zone.imageBinding.fallbackImageUrl
    } else {
      rawUrl = ''
    }
  } else {
    rawUrl = (zone.style as any)?.imageUrl || (zone.style as any)?.bgImageUrl || renderedZone.resolvedImageUrl || zone.imageUrl || (zone as any)?.url || ''
  }

  const effectiveMissingBehavior = zone.missingBehavior || zone.imageBinding?.missingBehavior
  const isHiddenByMissingRecord = Boolean(
    zone.imageBinding &&
    bindingResolution?.missingRecord &&
    !rawUrl &&
    effectiveMissingBehavior === 'hide'
  )

  const shapeGeom = getImageShapeGeometry((zone.style as any)?.shape, zone.style?.borderRadius, scale)
  const shapeClipCss = getImageShapeCSS(shapeGeom)
  const wrapShaped = (inner: React.ReactNode, outline?: { color: string; width: number; dashed?: boolean }, exportIgnore = false) => (
    <div data-export-ignore={exportIgnore ? 'true' : undefined} style={{ width: '100%', height: '100%', position: 'relative' }}>
      {inner}
      {outline && <PolygonOutlineSvg geom={shapeGeom} strokeColor={outline.color} strokeWidth={outline.width} dashed={outline.dashed} />}
    </div>
  )

  if (isHiddenByMissingRecord) {
    if (!interactive) return null
    return wrapShaped(
      <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', ...(shapeGeom.kind === 'radius' ? { border: `${Math.max(1, scale)}px dashed rgba(148, 163, 184, 0.6)` } : {}), ...shapeClipCss, opacity: 0.45, fontSize: `${Math.max(10, 11 * scale)}px`, color: '#64748b' }}>
        No image
      </div>,
      { color: 'rgba(148, 163, 184, 0.6)', width: Math.max(1, scale), dashed: true },
      true
    )
  }

  const reqWidth = quantizeImageWidth(Math.round(zoneWidth * scale))
  const imageUrl = rawUrl ? getProxiedImageUrl(rawUrl, { width: reqWidth, format: 'webp' }) : ''
  const isTransparent = (zone.style as any)?.bgType === 'transparent' || zone.style?.backgroundColor === 'transparent' || (zone.style as any)?.bgColor === 'transparent'
  const bgColor = isTransparent ? 'transparent' : (zone.style?.backgroundColor || (zone.style as any)?.bgColor || 'transparent')

  if (!imageUrl) {
    if (zone.imageBinding && !bindingResolution?.missingRecord) {
      if (zone.emptyImageBehavior === 'hide') {
        if (!interactive) return null
        return wrapShaped(
          <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', ...(shapeGeom.kind === 'radius' ? { border: `${Math.max(1, scale)}px dashed rgba(148, 163, 184, 0.5)` } : {}), ...shapeClipCss, opacity: 0.4, fontSize: `${Math.max(9, 10 * scale)}px`, color: '#64748b' }}>
            Hidden
          </div>,
          { color: 'rgba(148, 163, 184, 0.5)', width: Math.max(1, scale), dashed: true },
          true
        )
      }
      if (zone.emptyImageBehavior === 'monogram' && bindingContext) {
        const mono = resolveRecordMonogram(zone.imageBinding, bindingContext)
        if (mono) {
          const minSide = Math.max(24, (zone.position?.width || zoneWidth || 64) * scale)
          return wrapShaped(
            <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: mono.bgTint, ...(shapeGeom.kind === 'radius' ? { border: `${Math.max(1, 1.5 * scale)}px solid ${mono.borderTint}` } : {}), ...shapeClipCss, color: mono.color, fontWeight: 700, fontSize: `${Math.max(10, Math.round(minSide * 0.36))}px`, fontFamily: 'Inter, Arial, sans-serif', userSelect: 'none' }}>
              {mono.initials}
            </div>,
            { color: mono.borderTint, width: Math.max(1, 1.5 * scale) }
          )
        }
      }
    }
    return wrapShaped(
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', backgroundColor: isTransparent ? 'transparent' : (zone.style?.backgroundColor || '#1e293b'), ...shapeClipCss, ...(shapeGeom.kind === 'radius' ? { border: `${1 * scale}px dashed rgba(255, 255, 255, 0.2)` } : {}) }}>
        <span style={{ fontSize: `${14 * scale}px`, opacity: 0.4 }}>🖼️</span>
      </div>,
      { color: 'rgba(255, 255, 255, 0.2)', width: Math.max(1, scale), dashed: true }
    )
  }

  const opacity = (zone.style as any)?.imageOpacity !== undefined ? (zone.style as any).imageOpacity / 100 : (zone.style as any)?.opacity !== undefined ? ((zone.style as any).opacity > 1 ? (zone.style as any).opacity / 100 : (zone.style as any).opacity) : 1
  const blurVal = (zone.style as any)?.imageBlur || (zone.style as any)?.blur || 0
  const imgSurface = buildZoneSurfaceCSS(zone.style, scale, { defaultPadding: 0, resolvedBgOverride: bgColor })
  const hasBorder = Boolean(imgSurface.border)

  return wrapShaped(
    <div style={{ width: '100%', height: '100%', overflow: 'hidden', boxSizing: 'border-box', ...(imgSurface.paddingPx > 0 ? { padding: imgSurface.paddingCss } : {}), ...(imgSurface.backgroundColor ? { backgroundColor: imgSurface.backgroundColor } : {}), ...shapeClipCss, ...(shapeGeom.kind === 'radius' && hasBorder ? { border: imgSurface.border } : {}) }}>
      <div style={{ width: '100%', height: '100%', overflow: 'hidden', position: 'relative', ...shapeClipCss }}>
        <img
          src={imageUrl}
          alt=""
          crossOrigin="anonymous"
          loading="lazy"
          style={{ width: '100%', height: '100%', objectFit: (zone.style?.imageFit as any) || 'cover', objectPosition: zone.style?.objectPosition || 'center', opacity, filter: blurVal ? `blur(${blurVal}px)` : undefined, transition: 'all 0.15s ease-out' }}
        />
        {zone.style?.overlay && <div style={{ position: 'absolute', inset: 0, backgroundColor: zone.style.overlay }} />}
      </div>
    </div>,
    hasBorder ? { color: (zone.style as any)?.borderColor || 'rgba(255, 255, 255, 0.16)', width: Math.max(0.5, (Number((zone.style as any)?.borderWidth) || 1) * scale) } : undefined
  )
}
