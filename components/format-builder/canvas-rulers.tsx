"use client"

import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import {
  EMPTY_SMART_GUIDES,
  type AlignmentSource,
  type CustomGuideLine,
  type SmartGuideChannel,
} from '@/lib/canvas-smart-guides'
import { magneticSnap } from '@/lib/format-image-shapes'

const RULER_THICKNESS = 20
const RULER_STEPS = [10, 20, 25, 50, 100, 200, 250, 500, 1000] as const

function pickRulerStep(zoom: number): number {
  const safeZoom = Math.max(0.1, zoom)
  for (const step of RULER_STEPS) {
    if (step * safeZoom >= 48) return step
  }
  return 1000
}

function getGuideStrokeColor(source: AlignmentSource): string {
  if (source === 'canvas') return '#22d3ee'
  if (source === 'guide') return '#38bdf8'
  if (source === 'spacing') return '#f97316'
  return '#ec4899'
}

function MeasurementBadge({
  axis,
  start,
  end,
  crossPos,
  label,
  stroke,
  pillFill,
  dashed,
  invScale,
  showPill,
}: {
  axis: 'x' | 'y'
  start: number
  end: number
  crossPos: number
  label: string
  stroke: string
  pillFill: string
  dashed?: string
  invScale: number
  showPill: boolean
}) {
  const strokeW = Math.max(0.75, invScale)
  const tickLen = 3.5 * invScale
  const pillFontSize = 10 * invScale
  const pillH = 14 * invScale
  const pillW = Math.max(18 * invScale, label.length * 6.2 * invScale + 8 * invScale)
  const mid = (start + end) / 2
  const isX = axis === 'x'

  return (
    <g>
      <line
        x1={isX ? start : crossPos}
        y1={isX ? crossPos : start}
        x2={isX ? end : crossPos}
        y2={isX ? crossPos : end}
        stroke={stroke}
        strokeWidth={strokeW}
        strokeDasharray={dashed}
      />
      <line
        x1={isX ? start : crossPos - tickLen}
        y1={isX ? crossPos - tickLen : start}
        x2={isX ? start : crossPos + tickLen}
        y2={isX ? crossPos + tickLen : start}
        stroke={stroke}
        strokeWidth={strokeW}
      />
      <line
        x1={isX ? end : crossPos - tickLen}
        y1={isX ? crossPos - tickLen : end}
        x2={isX ? end : crossPos + tickLen}
        y2={isX ? crossPos + tickLen : end}
        stroke={stroke}
        strokeWidth={strokeW}
      />
      {showPill && (
        <>
          <rect
            x={(isX ? mid : crossPos) - pillW / 2}
            y={(isX ? crossPos : mid) - pillH / 2}
            width={pillW}
            height={pillH}
            rx={3 * invScale}
            fill={pillFill}
          />
          <text
            x={isX ? mid : crossPos}
            y={isX ? crossPos : mid}
            fill="#ffffff"
            fontSize={pillFontSize}
            fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
            fontWeight={600}
            textAnchor="middle"
            dominantBaseline="central"
          >
            {label}
          </text>
        </>
      )}
    </g>
  )
}

/**
 * Isolated smart guide overlay subscribing strictly to `SmartGuideChannel`.
 * Zero CSS transitions/animations/blur so snap guides track the pointer instantaneously.
 */
export const SmartGuidesOverlay = React.memo(function SmartGuidesOverlay({
  channel,
  width,
  height,
  scale,
}: {
  channel: SmartGuideChannel
  width: number
  height: number
  scale: number
}) {
  const emptySnapshot = useCallback(() => EMPTY_SMART_GUIDES, [])
  const state = useSyncExternalStore(channel.subscribe, channel.getSnapshot, emptySnapshot)

  if (!state.lines.length && !state.spacingGuides.length && !state.distanceGuides.length) {
    return null
  }

  const invScale = 1 / Math.max(0.25, scale)
  const strokeW = Math.max(0.75, invScale)
  const tickLen = 3.5 * invScale
  const dashPattern = `${4 * invScale},${3 * invScale}`

  return (
    <svg
      data-export-ignore="true"
      className="pointer-events-none absolute inset-0 z-[55] overflow-visible"
      width="100%"
      height="100%"
      viewBox={`0 0 ${width} ${height}`}
    >
      {state.lines.map((line, idx) => {
        const isX = line.axis === 'x'
        const color = getGuideStrokeColor(line.source)
        const dashed = line.source === 'canvas' ? dashPattern : undefined
        return (
          <g key={`l-${line.axis}-${idx}-${line.pos}`}>
            <line
              x1={isX ? line.pos : line.start}
              y1={isX ? line.start : line.pos}
              x2={isX ? line.pos : line.end}
              y2={isX ? line.end : line.pos}
              stroke={color}
              strokeWidth={strokeW}
              strokeDasharray={dashed}
            />
            {line.source === 'item' && (
              <>
                <line
                  x1={isX ? line.pos - tickLen : line.start}
                  y1={isX ? line.start : line.pos - tickLen}
                  x2={isX ? line.pos + tickLen : line.start}
                  y2={isX ? line.start : line.pos + tickLen}
                  stroke={color}
                  strokeWidth={strokeW}
                />
                <line
                  x1={isX ? line.pos - tickLen : line.end}
                  y1={isX ? line.end : line.pos - tickLen}
                  x2={isX ? line.pos + tickLen : line.end}
                  y2={isX ? line.end : line.pos + tickLen}
                  stroke={color}
                  strokeWidth={strokeW}
                />
              </>
            )}
          </g>
        )
      })}

      {state.spacingGuides.map((sp, spIdx) =>
        sp.intervals.map((iv, ivIdx) => (
          <MeasurementBadge
            key={`sp-${spIdx}-${ivIdx}-${sp.axis}`}
            axis={sp.axis}
            start={iv.start}
            end={iv.end}
            crossPos={sp.crossPos}
            label={`${sp.gap}`}
            stroke="#f97316"
            pillFill="#ea580c"
            invScale={invScale}
            showPill
          />
        ))
      )}

      {state.distanceGuides.map((dg, dIdx) => {
        const len = dg.end - dg.start
        const minLen = dg.axis === 'x' ? 16 * invScale : 11 * invScale
        return (
          <MeasurementBadge
            key={`dg-${dIdx}-${dg.axis}`}
            axis={dg.axis}
            start={dg.start}
            end={dg.end}
            crossPos={dg.crossPos}
            label={`${dg.distance}`}
            stroke="#f472b6"
            pillFill="#be185d"
            dashed={dashPattern}
            invScale={invScale}
            showPill={len >= minLen}
          />
        )
      })}
    </svg>
  )
})

/** Interactive cyan ruler guide lines rendered in screen CSS px at `canvas-container` scale. */
export const CustomGuideLinesLayer = React.memo(function CustomGuideLinesLayer({
  guides,
  dims,
  scale,
  gridSize,
  interactive,
  onUpdateGuide,
  onRemoveGuide,
}: {
  guides: readonly CustomGuideLine[]
  dims: { width: number; height: number }
  scale: number
  gridSize: number
  interactive: boolean
  onUpdateGuide: (id: string, pos: number) => void
  onRemoveGuide: (id: string) => void
}) {
  const [draggingGuide, setDraggingGuide] = useState<{ id: string; axis: 'x' | 'y'; pos: number; remove: boolean } | null>(null)
  const draggingGuideRef = useRef(draggingGuide)
  draggingGuideRef.current = draggingGuide
  const surfaceRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!draggingGuide) return
    const isX = draggingGuide.axis === 'x'
    const onMove = (e: MouseEvent) => {
      const box = surfaceRef.current?.getBoundingClientRect()
      if (!box) return
      const raw = isX ? (e.clientX - box.left) / scale : (e.clientY - box.top) / scale
      const maxDim = isX ? dims.width : dims.height
      const pos = Math.round(gridSize > 0 && !e.altKey ? magneticSnap(raw, gridSize, false) : raw)
      const remove = raw < -4 || raw > maxDim + 4
      const next = { id: draggingGuide.id, axis: draggingGuide.axis, pos, remove }
      draggingGuideRef.current = next
      setDraggingGuide(next)
      if (!remove) onUpdateGuide(draggingGuide.id, pos)
    }
    const onUp = () => {
      const curr = draggingGuideRef.current
      draggingGuideRef.current = null
      setDraggingGuide(null)
      if (curr?.remove) onRemoveGuide(curr.id)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
  }, [draggingGuide?.id, draggingGuide?.axis, scale, dims.width, dims.height, gridSize, onUpdateGuide, onRemoveGuide])

  if (guides.length === 0) return null

  return (
    <div ref={surfaceRef} data-export-ignore="true" className="pointer-events-none absolute inset-0 z-[58]">
      {guides.map((g) => {
        const isX = g.axis === 'x'
        const isActive = draggingGuide?.id === g.id
        const displayPos = isActive ? draggingGuide.pos : g.pos
        const isRemoving = isActive && draggingGuide.remove
        const lineColor = isRemoving ? '#ef4444' : '#38bdf8'
        const offsetPx = Math.round(displayPos * scale) - 3

        return (
          <div
            key={g.id}
            onMouseDown={interactive ? (e) => {
              if (e.button !== 0) return
              e.preventDefault()
              e.stopPropagation()
              const initial = { id: g.id, axis: g.axis, pos: g.pos, remove: false }
              draggingGuideRef.current = initial
              setDraggingGuide(initial)
            } : undefined}
            onDoubleClick={interactive ? (e) => {
              e.stopPropagation()
              onRemoveGuide(g.id)
            } : undefined}
            title={interactive ? `Guide ${isX ? 'X' : 'Y'}: ${g.pos}px (drag to move, double-click or drag outside to remove)` : undefined}
            style={
              isX
                ? { left: offsetPx, top: 0, bottom: 0, width: 7, cursor: interactive ? 'ew-resize' : 'default' }
                : { top: offsetPx, left: 0, right: 0, height: 7, cursor: interactive ? 'ns-resize' : 'default' }
            }
            className={`absolute ${interactive ? 'pointer-events-auto' : 'pointer-events-none'}`}
          >
            <div
              className={isX ? 'mx-auto h-full' : 'my-[3px] w-full'}
              style={{ ...(isX ? { width: 1 } : { height: 1 }), backgroundColor: lineColor, opacity: isActive ? 0.95 : 0.72 }}
            />
            {isActive && (
              <div
                className={`pointer-events-none absolute px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold text-white whitespace-nowrap ${
                  isX ? 'top-2 left-3' : 'left-2 top-3'
                }`}
                style={{ backgroundColor: isRemoving ? '#dc2626' : '#0284c7' }}
              >
                {isRemoving ? 'Release to remove' : `${isX ? 'X' : 'Y'}: ${displayPos}px`}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
})

function drawRulerAxis(params: {
  canvas: HTMLCanvasElement
  axis: 'x' | 'y'
  viewportLen: number
  originScreen: number
  zoom: number
  docLen: number
}) {
  const { canvas, axis, viewportLen, originScreen, zoom, docLen } = params
  if (viewportLen <= 0) return
  const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1)
  const isX = axis === 'x'
  const pixelW = Math.round((isX ? viewportLen : RULER_THICKNESS) * dpr)
  const pixelH = Math.round((isX ? RULER_THICKNESS : viewportLen) * dpr)
  if (canvas.width !== pixelW) canvas.width = pixelW
  if (canvas.height !== pixelH) canvas.height = pixelH

  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, isX ? viewportLen : RULER_THICKNESS, isX ? RULER_THICKNESS : viewportLen)

  const docStartPx = Math.max(0, originScreen)
  const docEndPx = Math.min(viewportLen, originScreen + docLen * zoom)
  if (docEndPx > docStartPx) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.04)'
    if (isX) ctx.fillRect(docStartPx, 0, docEndPx - docStartPx, RULER_THICKNESS)
    else ctx.fillRect(0, docStartPx, RULER_THICKNESS, docEndPx - docStartPx)
  }

  const majorStep = pickRulerStep(zoom)
  const subDivisions = majorStep >= 20 ? 5 : 2
  const minorStep = majorStep / subDivisions
  const startCoord = Math.floor(-originScreen / zoom / majorStep) * majorStep
  const endCoord = Math.ceil((viewportLen - originScreen) / zoom / majorStep) * majorStep

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)'
  ctx.fillStyle = '#94a3b8'
  ctx.font = '9px ui-monospace, SFMono-Regular, Menlo, monospace'
  ctx.textBaseline = 'top'
  ctx.lineWidth = 1

  ctx.beginPath()
  for (let val = startCoord; val <= endCoord; val += minorStep) {
    const px = Math.round(originScreen + val * zoom) + 0.5
    if (px < -1 || px > viewportLen + 1) continue
    const isMajor = Math.abs(Math.round(val / majorStep) * majorStep - val) < 1e-4
    const isMid = !isMajor && subDivisions % 2 === 0 && Math.abs(val % majorStep - majorStep / 2) < 1e-4
    const len = isMajor ? 10 : isMid ? 6 : 4
    if (isX) { ctx.moveTo(px, RULER_THICKNESS); ctx.lineTo(px, RULER_THICKNESS - len) }
    else { ctx.moveTo(RULER_THICKNESS, px); ctx.lineTo(RULER_THICKNESS - len, px) }
  }
  ctx.stroke()

  for (let val = startCoord; val <= endCoord; val += majorStep) {
    const px = originScreen + val * zoom
    if (px < -30 || px > viewportLen + 30) continue
    const label = String(Math.round(val))
    if (isX) ctx.fillText(label, px + 3, 2)
    else {
      ctx.save()
      ctx.translate(2, px + 3)
      ctx.rotate(-Math.PI / 2)
      ctx.fillText(label, -ctx.measureText(label).width, 0)
      ctx.restore()
    }
  }
}

/**
 * Viewport-bounded 2D `<canvas>` Rulers (< 1 MB backing store regardless of zoom).
 * Cursor tracking updates purely via direct DOM `translate3d` refs (0 React renders).
 */
export function CanvasRulerShell({
  showRulers,
  zoom,
  dims,
  panOffset,
  gridSize,
  customGuidesCount,
  scaledSurfaceRef,
  scrollContainerRef,
  onAddGuide,
  onClearGuides,
  children,
}: {
  showRulers: boolean
  zoom: number
  dims: { width: number; height: number }
  panOffset: { x: number; y: number }
  gridSize: number
  customGuidesCount: number
  scaledSurfaceRef: React.RefObject<HTMLDivElement | null>
  scrollContainerRef: React.RefObject<HTMLDivElement | null>
  onAddGuide: (axis: 'x' | 'y', pos: number) => void
  onClearGuides: () => void
  children: React.ReactNode
}) {
  const shellRef = useRef<HTMLDivElement>(null)
  const hRulerRef = useRef<HTMLDivElement>(null)
  const vRulerRef = useRef<HTMLDivElement>(null)
  const hCanvasRef = useRef<HTMLCanvasElement>(null)
  const vCanvasRef = useRef<HTMLCanvasElement>(null)
  const hCursorRef = useRef<HTMLDivElement>(null)
  const vCursorRef = useRef<HTMLDivElement>(null)

  const metricsRef = useRef({ hLeft: 0, vTop: 0, originX: 0, originY: 0, surfaceLeft: 0, surfaceTop: 0, hWidth: 0, vHeight: 0 })
  const [rulerDrag, setRulerDrag] = useState<{ axis: 'x' | 'y'; pos: number; out: boolean } | null>(null)
  const rulerDragRef = useRef(rulerDrag)
  rulerDragRef.current = rulerDrag

  const refreshMetrics = useCallback(() => {
    const hBox = hRulerRef.current?.getBoundingClientRect()
    const vBox = vRulerRef.current?.getBoundingClientRect()
    const surfaceBox = scaledSurfaceRef.current?.getBoundingClientRect()
    if (!hBox || !vBox || !surfaceBox) return null
    metricsRef.current = {
      hLeft: hBox.left,
      vTop: vBox.top,
      originX: surfaceBox.left - hBox.left,
      originY: surfaceBox.top - vBox.top,
      surfaceLeft: surfaceBox.left,
      surfaceTop: surfaceBox.top,
      hWidth: hBox.width,
      vHeight: vBox.height,
    }
    return metricsRef.current
  }, [scaledSurfaceRef])

  const redrawRulerCanvases = useCallback(() => {
    if (!showRulers) return
    const m = refreshMetrics()
    if (!m) return
    if (hCanvasRef.current) drawRulerAxis({ canvas: hCanvasRef.current, axis: 'x', viewportLen: m.hWidth, originScreen: m.originX, zoom, docLen: dims.width })
    if (vCanvasRef.current) drawRulerAxis({ canvas: vCanvasRef.current, axis: 'y', viewportLen: m.vHeight, originScreen: m.originY, zoom, docLen: dims.height })
  }, [showRulers, refreshMetrics, zoom, dims.width, dims.height])

  useEffect(() => { redrawRulerCanvases() }, [redrawRulerCanvases, panOffset.x, panOffset.y])

  useEffect(() => {
    if (!showRulers) return
    const scroller = scrollContainerRef.current
    let scrollRaf: number | null = null
    const onScroll = () => {
      if (scrollRaf !== null) return
      scrollRaf = requestAnimationFrame(() => { scrollRaf = null; redrawRulerCanvases() })
    }
    scroller?.addEventListener('scroll', onScroll, { passive: true })
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(redrawRulerCanvases) : null
    if (scroller) ro?.observe(scroller)
    if (hRulerRef.current) ro?.observe(hRulerRef.current)
    return () => {
      if (scrollRaf !== null) cancelAnimationFrame(scrollRaf)
      scroller?.removeEventListener('scroll', onScroll)
      ro?.disconnect()
    }
  }, [showRulers, scrollContainerRef, redrawRulerCanvases])

  useEffect(() => {
    if (!showRulers || !shellRef.current) return
    const shell = shellRef.current
    const hide = () => {
      if (hCursorRef.current) hCursorRef.current.style.display = 'none'
      if (vCursorRef.current) vCursorRef.current.style.display = 'none'
    }
    const onMove = (e: MouseEvent) => {
      const m = metricsRef.current
      const x = Math.round(e.clientX - m.hLeft), y = Math.round(e.clientY - m.vTop)
      if (hCursorRef.current) {
        hCursorRef.current.style.display = x >= 0 ? 'block' : 'none'
        if (x >= 0) hCursorRef.current.style.transform = `translate3d(${x}px, 0, 0)`
      }
      if (vCursorRef.current) {
        vCursorRef.current.style.display = y >= 0 ? 'block' : 'none'
        if (y >= 0) vCursorRef.current.style.transform = `translate3d(0, ${y}px, 0)`
      }
    }
    shell.addEventListener('mouseenter', refreshMetrics)
    shell.addEventListener('mousemove', onMove, { passive: true })
    shell.addEventListener('mouseleave', hide)
    return () => {
      shell.removeEventListener('mouseenter', refreshMetrics)
      shell.removeEventListener('mousemove', onMove)
      shell.removeEventListener('mouseleave', hide)
    }
  }, [showRulers, refreshMetrics])

  useEffect(() => {
    if (!rulerDrag) return
    const isX = rulerDrag.axis === 'x'
    const onMove = (e: MouseEvent) => {
      const m = metricsRef.current
      const raw = isX ? (e.clientX - m.surfaceLeft) / zoom : (e.clientY - m.surfaceTop) / zoom
      const pos = Math.round(gridSize > 0 && !e.altKey ? magneticSnap(raw, gridSize, false) : raw)
      const out = raw < 0 || raw > (isX ? dims.width : dims.height)
      const next = { axis: rulerDrag.axis, pos, out }
      rulerDragRef.current = next
      setRulerDrag(next)
    }
    const onUp = () => {
      const curr = rulerDragRef.current
      rulerDragRef.current = null
      setRulerDrag(null)
      if (curr && !curr.out) onAddGuide(curr.axis, curr.pos)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
  }, [rulerDrag?.axis, zoom, dims.width, dims.height, gridSize, onAddGuide])

  if (!showRulers) return <div className="flex-1 flex overflow-hidden">{children}</div>

  return (
    <div ref={shellRef} className="flex-1 flex flex-col overflow-hidden relative select-none">
      <div className="h-5 shrink-0 flex border-b border-gray-800 bg-gray-950 z-10">
        <button
          type="button"
          onClick={customGuidesCount > 0 ? onClearGuides : undefined}
          title={customGuidesCount > 0 ? `Click to clear ${customGuidesCount} ruler guide line${customGuidesCount === 1 ? '' : 's'}` : 'Canvas units: px (drag from rulers to create guides)'}
          className={`w-5 h-5 shrink-0 border-r border-gray-800 bg-gray-950 flex items-center justify-center text-[8px] font-mono ${
            customGuidesCount > 0 ? 'text-cyan-400 hover:bg-gray-800 hover:text-cyan-300 cursor-pointer' : 'text-gray-500 cursor-default'
          }`}
        >
          {customGuidesCount > 0 ? '×' : 'px'}
        </button>

        <div
          ref={hRulerRef}
          onMouseDown={(e) => {
            if (e.button !== 0) return
            e.preventDefault()
            const m = refreshMetrics() || metricsRef.current
            const initial = { axis: 'y' as const, pos: Math.round((e.clientY - m.surfaceTop) / zoom), out: true }
            rulerDragRef.current = initial
            setRulerDrag(initial)
          }}
          title="Drag downward onto canvas to add horizontal guide"
          className="flex-1 relative overflow-hidden cursor-ns-resize"
        >
          <canvas ref={hCanvasRef} className="block w-full h-full pointer-events-none" />
          <div ref={hCursorRef} className="absolute top-0 bottom-0 w-px bg-cyan-400/90 pointer-events-none hidden" />
        </div>
      </div>

      <div className="flex-1 flex overflow-hidden">
        <div
          ref={vRulerRef}
          onMouseDown={(e) => {
            if (e.button !== 0) return
            e.preventDefault()
            const m = refreshMetrics() || metricsRef.current
            const initial = { axis: 'x' as const, pos: Math.round((e.clientX - m.surfaceLeft) / zoom), out: true }
            rulerDragRef.current = initial
            setRulerDrag(initial)
          }}
          title="Drag rightward onto canvas to add vertical guide"
          className="w-5 shrink-0 border-r border-gray-800 bg-gray-950 relative overflow-hidden cursor-ew-resize z-10"
        >
          <canvas ref={vCanvasRef} className="block w-full h-full pointer-events-none" />
          <div ref={vCursorRef} className="absolute left-0 right-0 h-px bg-cyan-400/90 pointer-events-none hidden" />
        </div>
        {children}
      </div>

      {rulerDrag && !rulerDrag.out && (() => {
        const isX = rulerDrag.axis === 'x'
        const coordPx = Math.round(RULER_THICKNESS + (isX ? metricsRef.current.originX : metricsRef.current.originY) + rulerDrag.pos * zoom)
        return (
          <div
            className={`pointer-events-none absolute z-[70] ${isX ? 'top-5 bottom-0' : 'left-5 right-0'}`}
            style={{ ...(isX ? { left: coordPx, width: 1 } : { top: coordPx, height: 1 }), backgroundColor: '#38bdf8' }}
          >
            <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-sky-600 text-white text-[10px] font-mono font-semibold whitespace-nowrap">
              {isX ? 'X' : 'Y'}: {rulerDrag.pos}px
            </span>
          </div>
        )
      })()}
    </div>
  )
}
