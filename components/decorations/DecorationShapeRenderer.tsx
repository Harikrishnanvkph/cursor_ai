"use client"

import { sanitizeHTML, sanitizeSVG } from "@/lib/utils/sanitize"
import { isMulticolorSvg } from "@/lib/elements/elements-registry"

import React, { useRef, useCallback, useEffect, useState } from "react"
import { useShallow } from "zustand/react/shallow"
import {
  useDecorationStore,
  applyShapeLayerOrder,
  getShapeLayer,
  DECORATION_LAYER_Z_INDEX,
  type DecorationShape,
  type DrawingState,
  type GlobalShapeSettings,
} from "@/lib/stores/decoration-store"
import { DecorationToolbar } from "./DecorationToolbar"
import { MultiSelectContextMenu } from "@/components/shared/multi-select-context-menu"
import { hasExceededDragThreshold, resizeRectFree, resizeRectWithAspect } from "@/lib/format-image-shapes"
import {
  buildSnapIndex,
  computeAdaptiveSnapThreshold,
  getShapeVisualSnapRect,
  snapMoveRect,
  snapResizeRect,
  type CustomGuideLine,
  type SmartGuideRenderState,
  type SnapIndex,
  type SnapSourceItem,
} from "@/lib/canvas-smart-guides"
import { getProxiedImageUrl, quantizeImageWidth } from "@/lib/utils/image-proxy-utils"
import {
  BindingContextProvider,
  configToExpression,
  expressionToConfig,
  hasBindingTokens,
  resolveBindingConfig,
  resolveRecordMonogram,
  resolveTemplateString,
  useBindingContext,
  type NormalizedBindingContext,
} from "@/lib/data-binding"
import { resolveSemanticIconSvg } from "@/lib/elements/semantic-icons"
import { toast } from "sonner"
import {
  ContextMenu,
  ContextMenuTrigger,
  ContextMenuContent,
  ContextMenuItem,
} from '@/components/ui/context-menu'

// ═══════════════════════════════════════════════════════
// SVG Path Generators
// ═══════════════════════════════════════════════════════

function getPointerClientPos(e: React.MouseEvent | React.TouchEvent | MouseEvent | TouchEvent): { x: number; y: number } | null {
  if ('touches' in e) {
    const t = e.touches[0] ?? e.changedTouches[0]
    return t ? { x: t.clientX, y: t.clientY } : null
  }
  return typeof e.clientX === 'number' && typeof e.clientY === 'number' ? { x: e.clientX, y: e.clientY } : null
}

/**
 * React registers touch listeners as passive, so preventDefault() on a synthetic touch event is a
 * no-op that only spams console warnings. Scroll suppression for touch is handled by a native
 * non-passive listener (see the touch-guard effect in DecorationShapeRenderer), so only mouse
 * events need preventDefault here.
 */
function preventMouseDefault(e: { preventDefault: () => void }) {
  if (!('touches' in (e as object))) e.preventDefault()
}

/** Device pixel ratio used for raster image requests (capped at 2 to bound memory/bandwidth). */
function getRenderDpr(): number {
  if (typeof window === 'undefined') return 1
  return Math.min(2, Math.max(1, window.devicePixelRatio || 1))
}

interface ParsedNativeSvg {
  viewBox: string
  innerHtml: string
  attrs: Record<string, string>
}

const NATIVE_SVG_ATTRS = [
  'viewBox',
  'width',
  'height',
  'fill',
  'stroke',
  'stroke-width',
  'stroke-linecap',
  'stroke-linejoin',
  'fill-rule',
  'clip-rule',
] as const

function parseNativeSvg(rawSvg: string): ParsedNativeSvg {
  const sanitized = sanitizeSVG(rawSvg).trim()
  const match = sanitized.match(/^<svg\b([^>]*)>([\s\S]*)<\/svg>$/i)
  if (!match) {
    return { viewBox: '0 0 24 24', innerHtml: sanitized, attrs: {} }
  }
  const openAttrs = match[1]
  const innerHtml = match[2]
  const attrs: Record<string, string> = {}
  for (const name of NATIVE_SVG_ATTRS) {
    const attrRx = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i')
    const m = openAttrs.match(attrRx)
    if (m) attrs[name] = m[1] ?? m[2] ?? ''
  }
  let viewBox = attrs.viewBox
  if (!viewBox) {
    const wVal = parseFloat(attrs.width || '') || 100
    const hVal = parseFloat(attrs.height || '') || 100
    viewBox = `0 0 ${wVal} ${hVal}`
  }
  return { viewBox, innerHtml, attrs }
}

const NativeSvgGraphic = React.memo(function NativeSvgGraphic({
  svg,
  x,
  y,
  w,
  h,
  activeColor,
}: {
  svg: string
  x: number
  y: number
  w: number
  h: number
  activeColor: string | null
}) {
  const parsed = React.useMemo(() => parseNativeSvg(svg), [svg])
  return (
    <svg
      x={x}
      y={y}
      width={w}
      height={h}
      viewBox={parsed.viewBox}
      preserveAspectRatio="xMidYMid meet"
      overflow="visible"
      fill={parsed.attrs.fill}
      stroke={parsed.attrs.stroke}
      strokeWidth={parsed.attrs['stroke-width']}
      strokeLinecap={parsed.attrs['stroke-linecap'] as any}
      strokeLinejoin={parsed.attrs['stroke-linejoin'] as any}
      fillRule={parsed.attrs['fill-rule'] as any}
      clipRule={parsed.attrs['clip-rule'] as any}
      style={{
        pointerEvents: 'none',
        ...(activeColor ? { color: activeColor } : {}),
      }}
      dangerouslySetInnerHTML={{ __html: parsed.innerHtml }}
    />
  )
})

const TextboxContentDiv = React.memo(function TextboxContentDiv({
  contentRef,
  displayText,
  hasHtml,
  style,
}: {
  contentRef: React.RefObject<HTMLDivElement | null>
  displayText: string
  hasHtml: boolean
  style: React.CSSProperties
}) {
  const sanitizedHtml = React.useMemo(() => (hasHtml ? sanitizeHTML(displayText) : ''), [hasHtml, displayText])
  return (
    <div
      ref={contentRef}
      className="deco-textbox-content"
      style={style}
      {...(hasHtml ? { dangerouslySetInnerHTML: { __html: sanitizedHtml } } : {})}
    >
      {hasHtml ? undefined : displayText}
    </div>
  )
})

const ROTATE_CURSOR = `url('data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyMCIgaGVpZ2h0PSIyMCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9ImJsYWNrIiBzdHJva2Utd2lkdGg9IjIiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCI+PHBhdGggZD0iTTIxLjUgMnY2aC02TTIxLjM0IDE1LjU3YTEwIDEwIDAgMSAxLS45Mi0xMC4yNGwzLjA4IDIuNjciLz48L3N2Zz4=') 10 10, crosshair`

function cloudPath(x: number, y: number, w: number, h: number): string {
  // Generate a cloud shape with scalloped edges
  const cx = x + w / 2, cy = y + h / 2
  const rx = w / 2, ry = h / 2
  const bumps = 12
  const points: string[] = []
  for (let i = 0; i < bumps; i++) {
    const angle = (i / bumps) * Math.PI * 2
    const nextAngle = ((i + 1) / bumps) * Math.PI * 2
    const midAngle = (angle + nextAngle) / 2
    const pseudoRandom = Math.abs(Math.sin(i * 12.9898 + x * 0.01 + y * 0.01)) % 1
    const bumpDepth = 0.15 + pseudoRandom * 0.08 // deterministic organic feel

    const px = cx + rx * Math.cos(angle)
    const py = cy + ry * Math.sin(angle)
    const cpx = cx + rx * (1 + bumpDepth) * Math.cos(midAngle)
    const cpy = cy + ry * (1 + bumpDepth) * Math.sin(midAngle)
    const ex = cx + rx * Math.cos(nextAngle)
    const ey = cy + ry * Math.sin(nextAngle)

    if (i === 0) points.push(`M ${px} ${py}`)
    points.push(`Q ${cpx} ${cpy} ${ex} ${ey}`)
  }
  points.push('Z')
  return points.join(' ')
}

function cloudLinePath(points: { x: number; y: number }[]): string {
  if (points.length < 2) return ''
  let d = `M ${points[0].x} ${points[0].y}`
  for (let i = 1; i < points.length; i++) {
    const p1 = points[i - 1], p2 = points[i]
    const dx = p2.x - p1.x, dy = p2.y - p1.y
    const dist = Math.sqrt(dx * dx + dy * dy)
    const bumpSize = 25
    const bumps = Math.max(1, Math.round(dist / bumpSize))

    for (let j = 0; j < bumps; j++) {
      const t1 = j / bumps
      const t2 = (j + 1) / bumps
      const startX = p1.x + dx * t1
      const startY = p1.y + dy * t1
      const endX = p1.x + dx * t2
      const endY = p1.y + dy * t2

      const segmentDist = dist / bumps;
      const radius = segmentDist / 2;
      d += ` A ${radius} ${radius} 0 0 1 ${endX} ${endY}`
    }
  }
  return d
}

function polygonPath(points: { x: number; y: number }[]): string {
  if (points.length < 2) return ''
  return points.map((p, i) => (i === 0 ? `M ${p.x} ${p.y}` : `L ${p.x} ${p.y}`)).join(' ') + ' Z'
}

function connectedLinesPath(points: { x: number; y: number }[]): string {
  if (points.length < 2) return ''
  return points.map((p, i) => (i === 0 ? `M ${p.x} ${p.y}` : `L ${p.x} ${p.y}`)).join(' ')
}

function bezierPath(points: { x: number; y: number }[]): string {
  if (points.length === 0) return ''
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`
  if (points.length === 2) return `M ${points[0].x} ${points[0].y} L ${points[1].x} ${points[1].y}`

  // Catmull-Rom Spline implementation.
  // This curve is an "interpolating" spline, which means it guarantees
  // passing through EVERY single point provided by the user.
  let d = `M ${points[0].x} ${points[0].y}`

  for (let i = 0; i < points.length - 1; i++) {
    // Collect the 4 points needed for the current segment (p0, p1, p2, p3).
    // If we're at the boundaries, simply double-up on the end points.
    const p0 = i === 0 ? points[0] : points[i - 1]
    const p1 = points[i]
    const p2 = points[i + 1]
    const p3 = i + 2 < points.length ? points[i + 2] : points[i + 1]

    // Calculate Cubic Bézier control points based on Catmull-Rom tangents
    // Default tension of 0 mathematically simplifies to dividing by 6.
    const cp1x = p1.x + (p2.x - p0.x) / 6
    const cp1y = p1.y + (p2.y - p0.y) / 6

    const cp2x = p2.x - (p3.x - p1.x) / 6
    const cp2y = p2.y - (p3.y - p1.y) / 6

    d += ` C ${cp1x} ${cp1y} ${cp2x} ${cp2y} ${p2.x} ${p2.y}`
  }

  return d
}

/**
 * Cubic B-Spline path generator – DaVinci Resolve / Fusion style.
 *
 * Uses a piecewise uniform cubic B-spline with clamped (tripled) endpoints:
 *  • The curve passes exactly through the FIRST and LAST control points.
 *  • Intermediate points act as smooth attractors – the curve flows
 *    towards them without necessarily intersecting them.
 *  • Produces C² continuous curves (curvature-continuous).
 *
 * Each B-spline segment is analytically converted to an exact cubic Bézier
 * `C` command. This guarantees **local stability**: adding a new control
 * point at the end only changes the last ~2 segments; all prior segments
 * produce identical SVG path commands.
 */
function bsplinePath(points: { x: number; y: number }[]): string {
  if (points.length === 0) return ''
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`
  if (points.length === 2) return `M ${points[0].x} ${points[0].y} L ${points[1].x} ${points[1].y}`
  if (points.length === 3) {
    // With only 3 points, use a quadratic Bézier through the control point
    return `M ${points[0].x} ${points[0].y} Q ${points[1].x} ${points[1].y} ${points[2].x} ${points[2].y}`
  }

  // Build extended control point array with clamped (tripled) endpoints.
  // This pins the curve to pass exactly through the first and last points.
  //   Original:  [P0, P1, P2, ..., Pn]
  //   Extended:  [P0, P0, P0, P1, P2, ..., Pn, Pn, Pn]
  const first = points[0]
  const last = points[points.length - 1]
  const ext = [first, first, ...points, last, last]

  // Each group of 4 consecutive extended points defines one cubic B-spline
  // segment. Convert each analytically to an SVG cubic Bézier `C` command.
  //
  // For uniform cubic B-spline segment with control points [Q0, Q1, Q2, Q3]:
  //   Bézier start = (Q0 + 4·Q1 + Q2) / 6
  //   Bézier CP1   = (2·Q1 + Q2) / 3
  //   Bézier CP2   = (Q1 + 2·Q2) / 3
  //   Bézier end   = (Q1 + 4·Q2 + Q3) / 6
  //
  // Note: end of segment i == start of segment i+1 (C² continuity).

  const numSegs = ext.length - 3

  // Start point (= first point due to clamping)
  const q0 = ext[0], q1 = ext[1], q2 = ext[2]
  const sx = (q0.x + 4 * q1.x + q2.x) / 6
  const sy = (q0.y + 4 * q1.y + q2.y) / 6
  let d = `M ${sx} ${sy}`

  for (let i = 0; i < numSegs; i++) {
    const p0 = ext[i], p1 = ext[i + 1], p2 = ext[i + 2], p3 = ext[i + 3]

    const cp1x = (2 * p1.x + p2.x) / 3
    const cp1y = (2 * p1.y + p2.y) / 3
    const cp2x = (p1.x + 2 * p2.x) / 3
    const cp2y = (p1.y + 2 * p2.y) / 3
    const endX = (p1.x + 4 * p2.x + p3.x) / 6
    const endY = (p1.y + 4 * p2.y + p3.y) / 6

    d += ` C ${cp1x} ${cp1y} ${cp2x} ${cp2y} ${endX} ${endY}`
  }

  return d
}

function freehandPath(points: { x: number; y: number }[]): string {
  if (points.length < 2) return ''
  let d = `M ${points[0].x} ${points[0].y}`

  if (points.length === 2) {
    return d + ` L ${points[1].x} ${points[1].y}`
  }

  // Use midpoints as destinations and original points as control points
  // for perfectly smooth continuous curves
  for (let i = 1; i < points.length - 1; i++) {
    const cpX = points[i].x
    const cpY = points[i].y
    const nextX = points[i + 1].x
    const nextY = points[i + 1].y
    const midX = (cpX + nextX) / 2
    const midY = (cpY + nextY) / 2

    d += ` Q ${cpX} ${cpY} ${midX} ${midY}`
  }

  // Connect the very last point
  d += ` L ${points[points.length - 1].x} ${points[points.length - 1].y}`
  return d
}

function getStrokeDasharray(style: string, customPattern?: string): string {
  if (customPattern) return customPattern
  switch (style) {
    case 'dashed': return '8,6'
    case 'dotted': return '0,8'
    default: return 'none'
  }
}

function snapAngle(startX: number, startY: number, endX: number, endY: number): { x: number; y: number } {
  const dx = endX - startX
  const dy = endY - startY
  const dist = Math.sqrt(dx * dx + dy * dy)
  const angle = Math.atan2(dy, dx)
  // Snap to nearest 45°
  const snapped = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4)
  return {
    x: startX + dist * Math.cos(snapped),
    y: startY + dist * Math.sin(snapped)
  }
}

/** Rotate a point (x,y) around a center (cx,cy) by a given angle in degrees */
function rotatePoint(x: number, y: number, cx: number, cy: number, angleDegrees: number): { x: number; y: number } {
  const rad = (angleDegrees * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  const dx = x - cx
  const dy = y - cy
  return {
    x: cx + dx * cos - dy * sin,
    y: cy + dx * sin + dy * cos
  }
}

// ═══════════════════════════════════════════════════════
// Shape Helpers
// ═══════════════════════════════════════════════════════

const LINE_LIKE_TYPES = ['line', 'arrow', 'double-arrow', 'connected-lines', 'bezier-line', 'bspline-curve', 'freehand']
const POINTS_BASED_TYPES = [...LINE_LIKE_TYPES, 'polygon', 'cloud-line']
const EDITABLE_POINTS_TYPES = ['line', 'arrow', 'double-arrow', 'connected-lines', 'bezier-line', 'bspline-curve', 'cloud-line', 'polygon']

function isLineLike(type: string) { return LINE_LIKE_TYPES.includes(type) }
function isPointsBased(type: string) { return POINTS_BASED_TYPES.includes(type) }
function hasEditablePoints(type: string) { return EDITABLE_POINTS_TYPES.includes(type) }

/** Compute the bounding box for any shape (points-based or rect-based) */
function getShapeBounds(shape: DecorationShape): { x: number; y: number; width: number; height: number } {
  if (shape.points && shape.points.length >= 2 && isPointsBased(shape.type)) {
    const xs = shape.points.map(p => p.x)
    const ys = shape.points.map(p => p.y)
    const minX = Math.min(...xs)
    const minY = Math.min(...ys)
    const maxX = Math.max(...xs)
    const maxY = Math.max(...ys)
    // Ensure minimum bounding box size for lines
    const PAD = 12
    const w = Math.max(maxX - minX, PAD * 2)
    const h = Math.max(maxY - minY, PAD * 2)
    return {
      x: minX - (w === PAD * 2 ? PAD - (maxX - minX) / 2 : 0),
      y: minY - (h === PAD * 2 ? PAD - (maxY - minY) / 2 : 0),
      width: w,
      height: h
    }
  }
  return { x: shape.x, y: shape.y, width: shape.width, height: shape.height }
}

/** Snap a coordinate to the nearest grid increment */
function snapToGrid(val: number, grid: number): number {
  if (grid <= 0) return val
  return Math.round(val / grid) * grid
}

/** Compute snapping nodes for shape endpoints */
function getSnapNodes(shapes: DecorationShape[], excludeId?: string): { x: number, y: number }[] {
  const nodes: { x: number, y: number }[] = []
  shapes.forEach(s => {
    if (s.id === excludeId || !s.visible) return
    const b = getShapeBounds(s)
    const cx = b.x + b.width / 2
    const cy = b.y + b.height / 2

    // Always include the center point
    const baseNodes = [{ x: cx, y: cy }]

    // Path/line endpoint nodes
    if (s.points && s.points.length >= 2 && isPointsBased(s.type)) {
      baseNodes.push(s.points[0])
      baseNodes.push(s.points[s.points.length - 1])
    } else {
      switch (s.type) {
        case 'triangle':
          baseNodes.push({ x: b.x + b.width / 2, y: b.y }) // top
          baseNodes.push({ x: b.x + b.width, y: b.y + b.height }) // right bottom
          baseNodes.push({ x: b.x, y: b.y + b.height }) // left bottom
          break
        case 'diamond-shape':
          baseNodes.push({ x: b.x + b.width / 2, y: b.y })
          baseNodes.push({ x: b.x + b.width, y: b.y + b.height / 2 })
          baseNodes.push({ x: b.x + b.width / 2, y: b.y + b.height })
          baseNodes.push({ x: b.x, y: b.y + b.height / 2 })
          break
        case 'hexagon':
        case 'pentagon':
          baseNodes.push(...regularPolygon(b.x, b.y, b.width, b.height, s.type === 'hexagon' ? 6 : 5))
          break
        case 'star': {
          const outerR = Math.min(b.width, b.height) / 2
          const innerR = outerR * 0.382
          for (let i = 0; i < 10; i++) {
            const r = i % 2 === 0 ? outerR : innerR
            const angle = (Math.PI / 5) * i - Math.PI / 2
            baseNodes.push({ x: cx + Math.cos(angle) * r, y: cy + Math.sin(angle) * r })
          }
          break
        }
        case 'circle':
        case 'dot':
          // Center is already added, just add the compass points (N, S, E, W)
          baseNodes.push({ x: cx, y: b.y }) // N
          baseNodes.push({ x: cx, y: b.y + b.height }) // S
          baseNodes.push({ x: b.x, y: cy }) // W
          baseNodes.push({ x: b.x + b.width, y: cy }) // E
          break
        default:
          // Rectangles, images, and other shapes: bounding box corners and edge centers
          baseNodes.push(
            { x: b.x, y: b.y }, { x: b.x + b.width, y: b.y }, { x: b.x, y: b.y + b.height }, { x: b.x + b.width, y: b.y + b.height },
            { x: cx, y: b.y }, { x: cx, y: b.y + b.height }, { x: b.x, y: cy }, { x: b.x + b.width, y: cy }
          )
          break
      }
    }

    const rotation = s.rotation || 0
    if (Math.abs(rotation) > 0.01) {
      for (const n of baseNodes) {
        nodes.push(rotatePoint(n.x, n.y, cx, cy, rotation))
      }
    } else {
      nodes.push(...baseNodes)
    }
  })
  return nodes
}

// ═══════════════════════════════════════════════════════
// Resize Handle Positions
// ═══════════════════════════════════════════════════════

type HandlePosition = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w'
const HANDLE_SIZE = 8
const ROTATION_HANDLE_DISTANCE = 50

function getHandlePositions(shape: DecorationShape): { pos: HandlePosition; x: number; y: number; cursor: string }[] {
  const bounds = getShapeBounds(shape)
  const { x, y, width: w, height: h } = bounds
  return [
    { pos: 'nw', x: x, y: y, cursor: 'nw-resize' },
    { pos: 'n', x: x + w / 2, y: y, cursor: 'n-resize' },
    { pos: 'ne', x: x + w, y: y, cursor: 'ne-resize' },
    { pos: 'e', x: x + w, y: y + h / 2, cursor: 'e-resize' },
    { pos: 'se', x: x + w, y: y + h, cursor: 'se-resize' },
    { pos: 's', x: x + w / 2, y: y + h, cursor: 's-resize' },
    { pos: 'sw', x: x, y: y + h, cursor: 'sw-resize' },
    { pos: 'w', x: x, y: y + h / 2, cursor: 'w-resize' },
  ]
}

// ═══════════════════════════════════════════════════════
// Single Shape SVG Element
// ═══════════════════════════════════════════════════════

function getStampContent(type: string): string | null {
  if (type.startsWith('num-')) return type.replace('num-', '')
  switch (type) {
    case 'emoji-star': return '⭐';
    case 'emoji-warning': return '⚠️';
    case 'emoji-heart': return '❤️';
    case 'emoji-thumb': return '👍';
    case 'emoji-fire': return '🔥';
    case 'emoji-idea': return '💡';
    case 'emoji-check': return '✅';
    case 'emoji-cross': return '❌';
    case 'emoji-smile': return '😊';
    case 'emoji-sad': return '😢';
    case 'emoji-rocket': return '🚀';
    case 'emoji-target': return '🎯';
    case 'emoji-laugh': return '😂';
    case 'emoji-clap': return '👏';
    case 'emoji-eyes': return '👀';
    case 'emoji-sparkles': return '✨';
    case 'emoji-party': return '🎉';
    case 'emoji-brain': return '🧠';
    case 'emoji-muscle': return '💪';
    case 'emoji-crown': return '👑';
    case 'emoji-diamond': return '💎';
    case 'emoji-medal': return '🏅';
    case 'emoji-clock': return '⏰';
    case 'emoji-lock': return '🔒';
    case 'emoji-umbrella': return '☂️';
    case 'exclamation': return '❗';
    case 'question': return '❓';
    case 'pushpin': return '📌';
    case 'bullseye': return '◎';
  }
  return null;
}

function formatBlueprintTokenPreview(rawText: string): string {
  if (!rawText || !hasBindingTokens(rawText)) return rawText
  const cfg = expressionToConfig(rawText)
  if (cfg?.selector.domain === 'ai' && cfg.selector.promptText) {
    return `✨ AI: "${cfg.selector.promptText}"`
  }
  return rawText.replace(/\{\{([\s\S]+?)\}\}/g, (full) => {
    const innerCfg = expressionToConfig(full)
    if (innerCfg?.selector.domain === 'ai' && innerCfg.selector.promptText) {
      return `✨ AI: "${innerCfg.selector.promptText}"`
    }
    return full
  })
}

const ShapeSVG = React.memo(function ShapeSVGComponent({
  shape,
  readOnly = false,
  blueprintMode = false,
}: {
  shape: DecorationShape
  readOnly?: boolean
  blueprintMode?: boolean
}) {
  const { x, y, width: w, height: h, fillColor: rawFillColor, fillOpacity, strokeColor: rawStrokeColor, strokeWidth, strokeStyle, rotation, type } = shape
  const ctxFromProvider = useBindingContext()
  const bindingContext = blueprintMode ? null : ctxFromProvider

  // Resolve dynamic color bindings (disabled in blueprintMode so templates show clean authoring styles)
  let fillColor = rawFillColor
  let strokeColor = rawStrokeColor
  let resolvedTextColor = shape.textColor
  let isColorHiddenByMissing = false
  if (bindingContext) {
    if (shape.fillColorBinding) {
      const res = resolveBindingConfig(shape.fillColorBinding, bindingContext)
      if (res.found && res.formatted) fillColor = res.formatted
      else if (res.missingRecord && shape.missingBehavior === 'hide') isColorHiddenByMissing = true
    }
    if (shape.strokeColorBinding) {
      const res = resolveBindingConfig(shape.strokeColorBinding, bindingContext)
      if (res.found && res.formatted) strokeColor = res.formatted
      else if (res.missingRecord && shape.missingBehavior === 'hide') isColorHiddenByMissing = true
    }
    if (shape.textColorBinding) {
      const res = resolveBindingConfig(shape.textColorBinding, bindingContext)
      if (res.found && res.formatted) resolvedTextColor = res.formatted
      else if (res.missingRecord && shape.missingBehavior === 'hide') isColorHiddenByMissing = true
    }
  }
  const fill = isLineLike(type) ? 'none' : fillColor
  const opacity = fillOpacity / 100
  const dash = getStrokeDasharray(strokeStyle, shape.strokeDashPattern)
  const bounds = getShapeBounds(shape)
  const transform = rotation ? `rotate(${rotation} ${bounds.x + bounds.width / 2} ${bounds.y + bounds.height / 2})` : undefined
  const contentRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (type === 'textbox-auto' && shape.autoSize && contentRef.current) {
      const observer = new ResizeObserver((entries) => {
        for (let entry of entries) {
          const el = entry.target as HTMLDivElement
          const newW = el.offsetWidth + 8
          const newH = el.offsetHeight + 8
          const currentShape = useDecorationStore.getState().shapes.find(s => s.id === shape.id)
          if (currentShape && (Math.abs(currentShape.width - newW) > 1 || Math.abs(currentShape.height - newH) > 1)) {
            useDecorationStore.getState().updateShape(shape.id, { width: newW, height: newH }, true)
          }
        }
      })
      observer.observe(contentRef.current)
      return () => observer.disconnect()
    }
  }, [shape.id, type, shape.autoSize])

  if (isColorHiddenByMissing && readOnly) return null

  const commonProps = {
    stroke: strokeColor,
    strokeWidth,
    strokeDasharray: dash === 'none' ? undefined : dash,
    transform,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  }

  const stampText = getStampContent(type)
  if (stampText) {
    const isNum = type.startsWith('num-')
    return (
      <g transform={transform}>
        <rect x={x} y={y} width={w} height={h} fill="transparent" />
        <text
          x={x + w / 2}
          y={y + h / 2 + Math.min(w, h) * 0.05}
          fontSize={Math.min(w, h) * 0.8}
          fontFamily="sans-serif"
          fontWeight={isNum ? "bold" : "normal"}
          textAnchor="middle"
          dominantBaseline="middle"
          fill={isNum ? (fillColor !== 'transparent' ? fillColor : '#3b82f6') : undefined}
          fillOpacity={isNum ? opacity : undefined}
          stroke={isNum ? strokeColor : undefined}
          strokeWidth={isNum ? strokeWidth : undefined}
          paintOrder={isNum && strokeWidth > 0 ? "stroke" : undefined}
          style={{ userSelect: 'none', pointerEvents: 'none' }}
        >
          {stampText}
        </text>
      </g>
    )
  }

  switch (type) {
    case 'rectangle': {
      const rx = shape.borderRadius ?? 2
      if (shape.progressBinding) {
        let pct = 68
        let isProgressHidden = false
        if (!blueprintMode && bindingContext) {
          const res = resolveBindingConfig(shape.progressBinding, bindingContext)
          const effectiveMissing = shape.missingBehavior || shape.progressBinding.missingBehavior
          if (res.missingRecord && effectiveMissing === 'hide') {
            isProgressHidden = true
          } else if (res.found) {
            const numericVal = typeof res.raw === 'number' ? res.raw : parseFloat(String(res.formatted || '0'))
            pct = Number.isFinite(numericVal) ? Math.max(0, Math.min(100, numericVal)) : 0
          } else {
            pct = 0
          }
        }
        if (isProgressHidden && readOnly) return null
        const progressClipId = `clip-progress-${shape.id}`
        const fillWidth = Math.max(0, (w * pct) / 100)
        const trackFill = shape.trackColor || 'rgba(148, 163, 184, 0.22)'
        const activeBarFill = fill === 'transparent' ? '#3b82f6' : fill
        return (
          <g
            transform={transform}
            opacity={isProgressHidden ? 0.35 : undefined}
            data-export-ignore={isProgressHidden ? 'true' : undefined}
          >
            <defs>
              <clipPath id={progressClipId}>
                <rect x={x} y={y} width={w} height={h} rx={rx} />
              </clipPath>
            </defs>
            <rect x={x} y={y} width={w} height={h} rx={rx} fill={trackFill} stroke="none" />
            {fillWidth > 0 && (
              <rect
                x={x}
                y={y}
                width={fillWidth}
                height={h}
                rx={rx}
                fill={activeBarFill}
                fillOpacity={opacity}
                clipPath={`url(#${progressClipId})`}
                stroke="none"
              />
            )}
            <rect
              x={x}
              y={y}
              width={w}
              height={h}
              rx={rx}
              fill="none"
              stroke={strokeColor}
              strokeWidth={strokeWidth}
              strokeDasharray={dash === 'none' ? undefined : dash}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        )
      }
      return <rect x={x} y={y} width={w} height={h} fill={fill} fillOpacity={opacity} rx={rx} {...commonProps} />
    }

    case 'circle':
      return <ellipse cx={x + w / 2} cy={y + h / 2} rx={w / 2} ry={h / 2} fill={fill} fillOpacity={opacity} {...commonProps} />

    case 'triangle':
      return <polygon points={`${x + w / 2},${y} ${x + w},${y + h} ${x},${y + h}`} fill={fill} fillOpacity={opacity} {...commonProps} />

    case 'star': {
      const cx = x + w / 2; const cy = y + h / 2;
      const outerR = Math.min(w, h) / 2; const innerR = outerR * (0.382);
      const pts = [];
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? outerR : innerR;
        const angle = (Math.PI / 5) * i - Math.PI / 2;
        pts.push(`${cx + Math.cos(angle) * r},${cy + Math.sin(angle) * r}`);
      }
      return <polygon points={pts.join(' ')} fill={fill} fillOpacity={opacity} {...commonProps} />
    }

    case 'info':
      return (
        <g {...commonProps}>
          <circle cx={x + w / 2} cy={y + h / 2} r={Math.min(w, h) / 2 * 0.9} fill={fill} fillOpacity={opacity} />
          <line x1={x + w / 2} y1={y + h * 0.45} x2={x + w / 2} y2={y + h * 0.75} strokeLinecap="round" />
          <line x1={x + w / 2} y1={y + h * 0.25} x2={x + w / 2} y2={y + h * 0.25} strokeLinecap="round" strokeWidth={Math.max(2, strokeWidth * 1.5)} />
        </g>
      )

    case 'checkmark':
      return <path d={`M ${x + w * 0.2} ${y + h * 0.5} L ${x + w * 0.4} ${y + h * 0.75} L ${x + w * 0.8} ${y + h * 0.25}`} fill="none" {...commonProps} />

    case 'crossmark':
      return (
        <g>
          <line x1={x + w * 0.2} y1={y + h * 0.2} x2={x + w * 0.8} y2={y + h * 0.8} {...commonProps} />
          <line x1={x + w * 0.8} y1={y + h * 0.2} x2={x + w * 0.2} y2={y + h * 0.8} {...commonProps} />
        </g>
      )

    case 'dot':
      return <circle cx={x + w / 2} cy={y + h / 2} r={Math.min(w, h) / 2 * 0.8} fill={strokeColor} />

    case 'line': {
      const pts = shape.points
      if (pts && pts.length >= 2) {
        const [p1, p2] = pts
        return (
          <g transform={transform}>
            <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke="transparent" strokeWidth={Math.max(strokeWidth, 16)} />
            <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} {...commonProps} transform={undefined} />
          </g>
        )
      }
      return <line x1={x} y1={y} x2={x + w} y2={y + h} {...commonProps} />
    }

    case 'arrow':
    case 'double-arrow': {
      const pts = shape.points
      if (pts && pts.length >= 2) {
        const [p1, p2] = pts
        const dx = p2.x - p1.x
        const dy = p2.y - p1.y
        const angle = Math.atan2(dy, dx)
        const arrowSize = Math.max(10, Math.min(Math.sqrt(dx * dx + dy * dy) * 0.12, 18))
        return (
          <g transform={transform}>
            <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke="transparent" strokeWidth={Math.max(strokeWidth, 16)} />
            <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} {...commonProps} transform={undefined} />
            <line x1={p2.x - arrowSize * Math.cos(angle - 0.4)} y1={p2.y - arrowSize * Math.sin(angle - 0.4)} x2={p2.x} y2={p2.y} {...commonProps} transform={undefined} strokeDasharray="none" />
            <line x1={p2.x - arrowSize * Math.cos(angle + 0.4)} y1={p2.y - arrowSize * Math.sin(angle + 0.4)} x2={p2.x} y2={p2.y} {...commonProps} transform={undefined} strokeDasharray="none" />
            {type === 'double-arrow' && (
              <>
                <line x1={p1.x + arrowSize * Math.cos(angle - 0.4)} y1={p1.y + arrowSize * Math.sin(angle - 0.4)} x2={p1.x} y2={p1.y} {...commonProps} transform={undefined} strokeDasharray="none" />
                <line x1={p1.x + arrowSize * Math.cos(angle + 0.4)} y1={p1.y + arrowSize * Math.sin(angle + 0.4)} x2={p1.x} y2={p1.y} {...commonProps} transform={undefined} strokeDasharray="none" />
              </>
            )}
          </g>
        )
      }
      return <line x1={x} y1={y} x2={x + w} y2={y + h} {...commonProps} />
    }

    case 'cloud':
      return <path d={cloudPath(x, y, w, h)} fill={fill} fillOpacity={opacity} {...commonProps} />

    case 'polygon':
      if (shape.points && shape.points.length >= 3) {
        return <path d={polygonPath(shape.points)} fill={fill} fillOpacity={opacity} {...commonProps} />
      }
      return <path d={polygonPath(regularPolygon(x, y, w, h, 6))} fill={fill} fillOpacity={opacity} {...commonProps} />

    case 'connected-lines':
      if (shape.points && shape.points.length >= 2) {
        return <path d={connectedLinesPath(shape.points)} fill="none" {...commonProps} />
      }
      return <line x1={x} y1={y + h / 2} x2={x + w} y2={y + h / 2} {...commonProps} />

    case 'bezier-line':
      if (shape.points && shape.points.length >= 2) {
        return <path d={bezierPath(shape.points)} fill="none" {...commonProps} />
      }
      return <line x1={x} y1={y + h / 2} x2={x + w} y2={y + h / 2} {...commonProps} />

    case 'bspline-curve':
      if (shape.points && shape.points.length >= 2) {
        return <path d={bsplinePath(shape.points)} fill="none" {...commonProps} />
      }
      return <line x1={x} y1={y + h / 2} x2={x + w} y2={y + h / 2} {...commonProps} />

    case 'cloud-line':
      if (shape.points && shape.points.length >= 2) {
        return <path d={cloudLinePath(shape.points)} fill={fill} fillOpacity={opacity} {...commonProps} />
      }
      return <line x1={x} y1={y + h / 2} x2={x + w} y2={y + h / 2} {...commonProps} />

    case 'freehand':
      if (shape.points && shape.points.length >= 2) {
        return <path d={freehandPath(shape.points)} fill="none" {...commonProps} />
      }
      return null

    case 'text-callout': {
      const tailH = Math.min(20, h * 0.3)
      const boxH = h - tailH
      const rawText = shape.text || ''
      const bindingRes = bindingContext && hasBindingTokens(rawText)
        ? resolveTemplateString(rawText, bindingContext)
        : null
      const displayText = bindingRes
        ? bindingRes.text
        : (blueprintMode ? formatBlueprintTokenPreview(rawText) : rawText)
      const isHiddenByMissing = Boolean(bindingRes?.allRecordsMissing && shape.missingBehavior === 'hide')
      if (isHiddenByMissing && readOnly) return null

      return (
        <g
          transform={transform}
          opacity={isHiddenByMissing ? 0.35 : undefined}
          data-export-ignore={isHiddenByMissing ? 'true' : undefined}
        >
          <rect x={x} y={y} width={w} height={boxH} fill={fill} fillOpacity={opacity} rx={6} stroke={strokeColor} strokeWidth={strokeWidth} strokeDasharray={dash === 'none' ? undefined : dash} />
          {/* Tail */}
          <polygon
            points={`${x + w * 0.3},${y + boxH} ${x + w * 0.5},${y + h} ${x + w * 0.5},${y + boxH}`}
            fill={fill}
            fillOpacity={opacity}
            stroke={strokeColor}
            strokeWidth={strokeWidth}
          />
          {/* Text */}
          {displayText && (
            <foreignObject x={x + 6} y={y + 4} width={w - 12} height={boxH - 8}>
              <div style={{ fontSize: '12px', color: resolvedTextColor || strokeColor, wordBreak: 'break-word', lineHeight: 1.3 }}>
                {displayText}
              </div>
            </foreignObject>
          )}
        </g>
      )
    }

    case 'textbox':
    case 'textbox-auto': {
      const isAutoSized = shape.autoSize && type === 'textbox-auto'
      const fSize = type === 'textbox-auto' && !shape.autoSize
        ? Math.max(6, Math.min(w, h) * 0.18)
        : (shape.fontSize || 14)
      const rawText = shape.text || ''
      const rawHasHtml = rawText ? /<[a-z][\s\S]*>/i.test(rawText) : false
      const bindingRes = bindingContext && hasBindingTokens(rawText)
        ? resolveTemplateString(rawText, bindingContext, { escapeHtmlValues: rawHasHtml })
        : null
      const displayText = bindingRes
        ? bindingRes.text
        : (blueprintMode ? formatBlueprintTokenPreview(rawText) : rawText)
      const isHiddenByMissing = Boolean(bindingRes?.allRecordsMissing && shape.missingBehavior === 'hide')
      if (isHiddenByMissing && readOnly) return null

      const hasHtml = displayText ? /<[a-z][\s\S]*>/i.test(displayText) : false
      const tbRx = shape.borderRadius ?? 4
      return (
        <g
          transform={transform}
          opacity={isHiddenByMissing ? 0.35 : undefined}
          data-export-ignore={isHiddenByMissing ? 'true' : undefined}
        >
          <rect x={x} y={y} width={w} height={h} fill={fill} fillOpacity={opacity} rx={tbRx} {...commonProps} transform={undefined} />
          {displayText && (
            <foreignObject
              x={x + 4}
              y={y + 4}
              width={isAutoSized ? Math.max(2000, w) : Math.max(0, w - 8)}
              height={isAutoSized ? Math.max(2000, h) : Math.max(0, h - 8)}
              style={{ overflow: isAutoSized ? 'visible' : 'hidden', pointerEvents: 'none' }}
            >
              <TextboxContentDiv
                contentRef={contentRef}
                displayText={displayText}
                hasHtml={hasHtml}
                style={{
                  width: isAutoSized ? 'max-content' : '100%',
                  height: isAutoSized ? 'auto' : (type === 'textbox' ? '100%' : 'auto'),
                  display: isAutoSized ? 'inline-block' : 'block',
                  fontSize: `${fSize}px`,
                  fontFamily: shape.fontFamily || 'Arial',
                  fontWeight: shape.fontWeight || 'normal',
                  fontStyle: shape.fontStyle || 'normal',
                  textDecoration: shape.textDecoration || 'none',
                  textTransform: (shape.textTransform || 'none') as any,
                  letterSpacing: typeof shape.letterSpacing === 'number' && shape.letterSpacing !== 0 ? `${shape.letterSpacing}px` : undefined,
                  textAlign: (shape.textAlign || 'left') as any,
                  color: resolvedTextColor || strokeColor,
                  lineHeight: shape.lineHeight ? `${shape.lineHeight}` : '1.4',
                  wordBreak: 'break-word' as const,
                  whiteSpace: 'pre-wrap',
                  userSelect: 'none' as const,
                  pointerEvents: 'none' as const,
                }}
              />
            </foreignObject>
          )}
        </g>
      )
    }

    case 'deco-image': {
      const pmap: Record<string, string> = { fill: 'none', cover: 'xMidYMid slice', contain: 'xMidYMid meet' }
      const par = shape.imageFit ? pmap[shape.imageFit] : 'xMidYMid slice'
      const clipId = `clip-image-${shape.id}`
      const rx = shape.borderRadius || 0

      let rawUrl = shape.imageUrl || ''
      let isHiddenByMissing = false
      let missingRecord = false
      if (shape.imageBinding) {
        const res = bindingContext ? resolveBindingConfig(shape.imageBinding, bindingContext) : null
        missingRecord = Boolean(res?.missingRecord)
        if (res?.found && res.formatted) {
          rawUrl = res.formatted
        } else if (shape.imageBinding.fallbackImageUrl) {
          rawUrl = shape.imageBinding.fallbackImageUrl
        } else {
          rawUrl = ''
        }
        const effectiveMissing = shape.missingBehavior || shape.imageBinding.missingBehavior
        if (res?.missingRecord && !rawUrl && effectiveMissing === 'hide') {
          isHiddenByMissing = true
        }
        if (!res?.missingRecord && !rawUrl && !blueprintMode && shape.emptyImageBehavior === 'hide') {
          isHiddenByMissing = true
        }
      }

      if (isHiddenByMissing && readOnly) return null

      // Request DPR-aware resolution so images stay crisp on 2x/3x phone screens (capped at 2x for RAM).
      const reqWidth = quantizeImageWidth(Math.max(16, Math.round(w * getRenderDpr())))
      const resolvedHref = rawUrl ? getProxiedImageUrl(rawUrl, { width: reqWidth, format: 'webp' }) : ''
      const monogram =
        !resolvedHref &&
        !blueprintMode &&
        !missingRecord &&
        shape.imageBinding &&
        shape.emptyImageBehavior === 'monogram' &&
        bindingContext
          ? resolveRecordMonogram(shape.imageBinding, bindingContext)
          : null

      return (
        <g
          transform={transform}
          opacity={isHiddenByMissing ? 0.35 : undefined}
          data-export-ignore={isHiddenByMissing ? 'true' : undefined}
        >
          <rect x={x} y={y} width={w} height={h} fill={fill} fillOpacity={opacity} rx={rx} {...commonProps} transform={undefined} />
          {resolvedHref ? (
            <>
              {rx > 0 && (
                <defs>
                  <clipPath id={clipId}>
                    <rect x={x} y={y} width={w} height={h} rx={rx} />
                  </clipPath>
                </defs>
              )}
              <image
                x={x} y={y} width={w} height={h}
                href={resolvedHref}
                crossOrigin="anonymous"
                preserveAspectRatio={par}
                clipPath={rx > 0 ? `url(#${clipId})` : undefined}
                style={{ pointerEvents: 'none' }}
              />
            </>
          ) : monogram ? (
            <>
              <rect
                x={x}
                y={y}
                width={w}
                height={h}
                rx={rx}
                fill={monogram.bgTint}
                stroke={monogram.borderTint}
                strokeWidth={Math.max(1.5, strokeWidth)}
              />
              <text
                x={x + w / 2}
                y={y + h / 2}
                fontSize={Math.max(10, Math.round(Math.min(w, h) * 0.38))}
                fontFamily="Inter, Arial, sans-serif"
                fontWeight="700"
                fill={monogram.color}
                textAnchor="middle"
                dominantBaseline="central"
                style={{ userSelect: 'none', pointerEvents: 'none' }}
              >
                {monogram.initials}
              </text>
            </>
          ) : (blueprintMode && shape.imageBinding) ? (
            <foreignObject x={x} y={y} width={Math.max(0, w)} height={Math.max(0, h)} style={{ pointerEvents: 'none' }}>
              <div
                style={{
                  width: '100%',
                  height: '100%',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: 'rgba(15, 23, 42, 0.72)',
                  border: '1.5px dashed rgba(56, 189, 248, 0.8)',
                  borderRadius: `${rx}px`,
                  padding: '4px',
                  boxSizing: 'border-box',
                  textAlign: 'center',
                }}
              >
                <span
                  style={{
                    fontSize: '10px',
                    fontFamily: 'monospace',
                    fontWeight: 600,
                    color: '#7dd3fc',
                    wordBreak: 'break-all',
                    lineHeight: 1.2,
                  }}
                >
                  {configToExpression(shape.imageBinding)}
                </span>
              </div>
            </foreignObject>
          ) : null}
        </g>
      )
    }

    case 'deco-svg': {
      const activeColor = (fillColor && fillColor !== 'original' && fillColor !== 'transparent' && fillColor !== 'none')
        ? fillColor
        : (strokeColor && strokeColor !== 'original' && strokeColor !== 'transparent' && strokeColor !== 'none'
            ? strokeColor
            : null)
      const svgOpacity = (shape.fillOpacity !== undefined ? shape.fillOpacity : 100) / 100

      let resolvedSvg = shape.svgContent || ''
      let isIconHidden = false
      if (shape.iconBinding) {
        if (blueprintMode) {
          resolvedSvg = resolvedSvg || resolveSemanticIconSvg(shape.iconName || 'sparkles') || ''
        } else if (bindingContext) {
          const iconRes = resolveBindingConfig(shape.iconBinding, bindingContext)
          const effectiveMissing = shape.missingBehavior || shape.iconBinding.missingBehavior
          if (iconRes.missingRecord && effectiveMissing === 'hide') {
            isIconHidden = true
          } else if (iconRes.found && iconRes.formatted) {
            resolvedSvg = resolveSemanticIconSvg(iconRes.formatted) || resolvedSvg
          } else {
            resolvedSvg = resolvedSvg || resolveSemanticIconSvg(shape.iconName || 'sparkles') || ''
          }
        }
      } else if (!resolvedSvg && shape.iconName) {
        resolvedSvg = resolveSemanticIconSvg(shape.iconName) || ''
      }

      if (isIconHidden && readOnly) return null

      return (
        <g
          transform={transform}
          opacity={isIconHidden ? Math.min(svgOpacity, 0.35) : svgOpacity}
          data-export-ignore={isIconHidden ? 'true' : undefined}
        >
          <rect x={x} y={y} width={w} height={h} fill="transparent" stroke="none" />
          {resolvedSvg && (
            <NativeSvgGraphic
              svg={resolvedSvg}
              x={x}
              y={y}
              w={w}
              h={h}
              activeColor={activeColor}
            />
          )}
        </g>
      )
    }

    case 'hexagon':
      return <path d={polygonPath(regularPolygon(x, y, w, h, 6))} fill={fill} fillOpacity={opacity} {...commonProps} />

    case 'pentagon':
      return <path d={polygonPath(regularPolygon(x, y, w, h, 5))} fill={fill} fillOpacity={opacity} {...commonProps} />

    case 'diamond-shape':
      return <polygon points={`${x + w / 2},${y} ${x + w},${y + h / 2} ${x + w / 2},${y + h} ${x},${y + h / 2}`} fill={fill} fillOpacity={opacity} {...commonProps} />

    case 'heart': {
      const hcx = x + w / 2; const hcy = y + h / 2;
      const hpath = `M ${hcx},${y + h * 0.85} ` +
        `C ${x},${y + h * 0.55} ${x},${y + h * 0.1} ${hcx},${y + h * 0.3} ` +
        `C ${x + w},${y + h * 0.1} ${x + w},${y + h * 0.55} ${hcx},${y + h * 0.85} Z`;
      return <path d={hpath} fill={fill} fillOpacity={opacity} {...commonProps} />
    }

    default:
      return <rect x={x} y={y} width={w} height={h} fill={fill} fillOpacity={opacity} {...commonProps} />
  }
})

function regularPolygon(x: number, y: number, w: number, h: number, sides: number): { x: number; y: number }[] {
  const cx = x + w / 2, cy = y + h / 2
  const rx = w / 2, ry = h / 2
  const pts: { x: number; y: number }[] = []
  for (let i = 0; i < sides; i++) {
    const angle = (i / sides) * Math.PI * 2 - Math.PI / 2
    pts.push({ x: cx + rx * Math.cos(angle), y: cy + ry * Math.sin(angle) })
  }
  return pts
}

// ═══════════════════════════════════════════════════════
// Drawing Preview
// ═══════════════════════════════════════════════════════

function DrawingPreview({ drawing, settings }: { drawing: DrawingState, settings: GlobalShapeSettings }) {
  const { mode, startX, startY, currentX, currentY, points, shiftKey } = drawing

  let endX = currentX, endY = currentY
  if (shiftKey && (mode === 'line' || mode === 'arrow' || mode === 'double-arrow' || mode === 'connected-lines' || mode === 'bezier-line' || mode === 'bspline-curve' || mode === 'cloud-line')) {
    const snapped = snapAngle(startX, startY, currentX, currentY)
    endX = snapped.x
    endY = snapped.y
  }

  const isLineMode = ['freehand', 'line', 'arrow', 'double-arrow', 'connected-lines', 'bezier-line', 'bspline-curve', 'cloud-line'].includes(mode)

  const previewProps = {
    stroke: settings.strokeColor,
    strokeWidth: settings.strokeWidth,
    strokeDasharray: getStrokeDasharray(settings.strokeStyle, settings.strokeDashPattern) === 'none' ? undefined : getStrokeDasharray(settings.strokeStyle, settings.strokeDashPattern),
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    fill: isLineMode ? 'none' : settings.fillColor,
    fillOpacity: isLineMode ? undefined : settings.fillOpacity / 100,
    pointerEvents: 'none' as const,
  }

  if (shiftKey && (['rectangle', 'circle', 'triangle', 'star', 'checkmark', 'crossmark', 'dot', 'hexagon', 'heart', 'pentagon', 'diamond-shape'].includes(mode) || mode.startsWith('num-') || mode.startsWith('emoji-'))) {
    const dx = endX - startX
    const dy = endY - startY
    const size = Math.max(Math.abs(dx), Math.abs(dy))
    endX = startX + (Math.sign(dx) || 1) * size
    endY = startY + (Math.sign(dy) || 1) * size
  }

  // Compute bounding box for rect-based shapes
  const x = Math.min(startX, endX)
  const y = Math.min(startY, endY)
  const w = Math.abs(endX - startX)
  const h = Math.abs(endY - startY)

  // --- Shape-specific live previews ---
  switch (mode) {
    case 'circle':
      return <ellipse cx={x + w / 2} cy={y + h / 2} rx={w / 2} ry={h / 2} {...previewProps} />

    case 'triangle':
      return <polygon points={`${x + w / 2},${y} ${x + w},${y + h} ${x},${y + h}`} {...previewProps} />

    case 'star': {
      const cx = x + w / 2; const cy = y + h / 2;
      const outerR = Math.min(w, h) / 2; const innerR = outerR * 0.382;
      const pts = [];
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? outerR : innerR;
        const angle = (Math.PI / 5) * i - Math.PI / 2;
        pts.push(`${cx + Math.cos(angle) * r},${cy + Math.sin(angle) * r}`);
      }
      return <polygon points={pts.join(' ')} {...previewProps} />
    }

    case 'cloud':
      return <path d={cloudPath(x, y, w, h)} {...previewProps} />

    case 'info':
      return (
        <g {...previewProps}>
          <circle cx={x + w / 2} cy={y + h / 2} r={Math.min(w, h) / 2 * 0.9} />
          <line x1={x + w / 2} y1={y + h * 0.45} x2={x + w / 2} y2={y + h * 0.75} strokeLinecap="round" />
          <line x1={x + w / 2} y1={y + h * 0.25} x2={x + w / 2} y2={y + h * 0.25} strokeLinecap="round" strokeWidth={Math.max(2, settings.strokeWidth * 1.5)} />
        </g>
      )

    case 'checkmark':
      return <path d={`M ${x + w * 0.2} ${y + h * 0.5} L ${x + w * 0.4} ${y + h * 0.75} L ${x + w * 0.8} ${y + h * 0.25}`} {...previewProps} fill="none" />

    case 'crossmark':
      return (
        <g {...previewProps} fill="none">
          <line x1={x + w * 0.2} y1={y + h * 0.2} x2={x + w * 0.8} y2={y + h * 0.8} />
          <line x1={x + w * 0.8} y1={y + h * 0.2} x2={x + w * 0.2} y2={y + h * 0.8} />
        </g>
      )

    case 'dot':
      return <circle cx={x + w / 2} cy={y + h / 2} r={Math.min(w, h) / 2 * 0.8} {...previewProps} />

    case 'text-callout': {
      const tailH = Math.min(20, h * 0.3)
      const boxH = h - tailH
      return (
        <g {...previewProps}>
          <rect x={x} y={y} width={w} height={boxH} rx={6} />
          <polygon points={`${x + w * 0.3},${y + boxH} ${x + w * 0.5},${y + h} ${x + w * 0.5},${y + boxH}`} />
        </g>
      )
    }

    case 'hexagon':
      return <path d={polygonPath(regularPolygon(x, y, w, h, 6))} {...previewProps} />

    case 'pentagon':
      return <path d={polygonPath(regularPolygon(x, y, w, h, 5))} {...previewProps} />

    case 'diamond-shape':
      return <polygon points={`${x + w / 2},${y} ${x + w},${y + h / 2} ${x + w / 2},${y + h} ${x},${y + h / 2}`} {...previewProps} />

    case 'heart': {
      const hcx = x + w / 2;
      const hpath = `M ${hcx},${y + h * 0.85} C ${x},${y + h * 0.55} ${x},${y + h * 0.1} ${hcx},${y + h * 0.3} C ${x + w},${y + h * 0.1} ${x + w},${y + h * 0.55} ${hcx},${y + h * 0.85} Z`;
      return <path d={hpath} {...previewProps} />
    }

    case 'rectangle':
      return <rect x={x} y={y} width={w} height={h} {...previewProps} />

    case 'textbox':
      return (
        <g pointerEvents="none">
          <rect x={x} y={y} width={w} height={h} stroke="#3b82f6" strokeWidth={1.5} strokeDasharray="4,4" fill="rgba(59, 130, 246, 0.08)" rx={4} />
          <rect x={currentX + 16} y={currentY - 12} width={74} height={24} fill="#1e293b" rx={4} />
          <text x={currentX + 53} y={currentY + 4} fontSize={12} fontFamily="Arial" fill="white" textAnchor="middle" stroke="none">{Math.round(w)} x {Math.round(h)}</text>
        </g>
      )

    case 'textbox-auto': {
      const fontSize = Math.max(14, h)
      return (
        <g pointerEvents="none">
          <text x={startX + 4} y={y + fontSize * 1.05 + 4} fontSize={fontSize} fontFamily="Arial" fill="#1e293b" opacity={0.5} stroke="none">A</text>
          <rect x={currentX + 16} y={currentY - 12} width={54} height={24} fill="#1e293b" rx={4} />
          <text x={currentX + 43} y={currentY + 4} fontSize={12} fontFamily="Arial" fill="white" textAnchor="middle" stroke="none">{Math.round(fontSize)}px</text>
        </g>
      )
    }

    case 'deco-image':
    case 'deco-svg':
      return <rect x={x} y={y} width={w} height={h} {...previewProps} rx={4} />

    case 'line':
      return <line x1={startX} y1={startY} x2={endX} y2={endY} {...previewProps} fill="none" />

    case 'arrow':
    case 'double-arrow': {
      const arrowSize = 10
      const angle = Math.atan2(endY - startY, endX - startX)
      return (
        <g {...previewProps} fill="none">
          <line x1={startX} y1={startY} x2={endX} y2={endY} />
          <line x1={endX - arrowSize * Math.cos(angle - 0.4)} y1={endY - arrowSize * Math.sin(angle - 0.4)} x2={endX} y2={endY} strokeDasharray="none" />
          <line x1={endX - arrowSize * Math.cos(angle + 0.4)} y1={endY - arrowSize * Math.sin(angle + 0.4)} x2={endX} y2={endY} strokeDasharray="none" />
          {mode === 'double-arrow' && (
            <>
              <line x1={startX + arrowSize * Math.cos(angle - 0.4)} y1={startY + arrowSize * Math.sin(angle - 0.4)} x2={startX} y2={startY} strokeDasharray="none" />
              <line x1={startX + arrowSize * Math.cos(angle + 0.4)} y1={startY + arrowSize * Math.sin(angle + 0.4)} x2={startX} y2={startY} strokeDasharray="none" />
            </>
          )}
        </g>
      )
    }

    case 'freehand':
      if (points.length < 2) return null
      return <path d={freehandPath(points)} {...previewProps} fill="none" />

    case 'polygon':
    case 'connected-lines':
    case 'bezier-line':
    case 'bspline-curve':
    case 'cloud-line':
      if (points.length === 0) return null
      // Only append cursor position if it has moved away from the last clicked point.
      // Right after a click the cursor is at the same spot, and appending it would
      // create a duplicate control point that shifts B-spline / bezier curvature.
      const lastPt = points[points.length - 1]
      const cursorIsDuplicate = lastPt && Math.abs(endX - lastPt.x) < 2 && Math.abs(endY - lastPt.y) < 2
      const allPts = cursorIsDuplicate ? points : [...points, { x: endX, y: endY }]
      if (mode === 'cloud-line') return <path d={cloudLinePath(allPts)} {...previewProps} />
      if (mode === 'bezier-line') return <path d={bezierPath(allPts)} {...previewProps} />
      if (mode === 'bspline-curve') return <path d={bsplinePath(allPts)} {...previewProps} />
      return <path d={connectedLinesPath(allPts)} {...previewProps} />

    default: {
      // Numbers and emojis: show the actual stamp text as preview
      const stampText = getStampContent(mode)
      if (stampText) {
        return (
          <g pointerEvents="none">
            <rect x={x} y={y} width={w} height={h} fill="transparent" stroke="none" />
            <text
              x={x + w / 2}
              y={y + h / 2 + Math.min(w, h) * 0.05}
              fontSize={Math.min(w, h) * 0.8}
              fontFamily="sans-serif"
              fontWeight={mode.startsWith('num-') ? 'bold' : 'normal'}
              textAnchor="middle"
              dominantBaseline="middle"
              fill={mode.startsWith('num-') ? '#3b82f6' : undefined}
              fillOpacity={0.6}
              style={{ userSelect: 'none', pointerEvents: 'none' }}
            >
              {stampText}
            </text>
          </g>
        )
      }
      return null
    }
  }
}

// ═══════════════════════════════════════════════════════
// Main Renderer Component
// ═══════════════════════════════════════════════════════

interface DecorationShapeRendererProps {
  containerWidth: number
  containerHeight: number
  panMode?: boolean
  gridSize?: number
  readOnly?: boolean
  shapes?: DecorationShape[]
  zoom?: number
  /** Optional explicit BindingContext (isolates Board, Share, and Gallery views from global store) */
  bindingContext?: NormalizedBindingContext | null
  /** Blueprint authoring mode (FormatBuilder): displays raw {{...}} tokens instead of live chart data */
  blueprintMode?: boolean
  /** Optional external sibling rects (e.g., FormatBuilder zones) evaluated once at drag start */
  getExternalSnapItems?: () => SnapSourceItem[]
  /** Optional canvas custom ruler guide lines for snapping */
  customGuides?: CustomGuideLine[]
  /** Whether smart object alignment snapping is enabled (default true) */
  smartSnapEnabled?: boolean
  /** Optional isolated guide channel publisher (skips internal SVG guide state re-renders when provided) */
  onSmartGuidesChange?: (state: SmartGuideRenderState | null) => void
  /** True when shapes are grouped together with FormatBuilder zones */
  externalMultiSelected?: boolean
  /** Notifies parent before shape selection updates (e.g. preserve FormatBuilder zones on Shift+click) */
  onBeforeShapeSelect?: (isShift: boolean, keepZones: boolean) => void
  /** Called on single click of a grouped shape; return 'mixed' or 'shapes' when handled (or false to skip) */
  onGroupClick?: (groupId: string) => 'mixed' | 'shapes' | false
  /** Called on double-click of a grouped shape to drill into individual member editing */
  onShapeDoubleClick?: (shapeId: string) => void
  /** Optional custom right-click handler (used by FormatBuilderCanvas to open unified zone/shape menus) */
  onShapeContextMenu?: (shape: DecorationShape, e: React.MouseEvent) => void
}

export const DecorationShapeRenderer = React.memo(function DecorationShapeRenderer({
  containerWidth,
  containerHeight,
  panMode,
  gridSize = 0,
  readOnly = false,
  shapes: propsShapes,
  zoom = 1.0,
  bindingContext: propBindingContext,
  blueprintMode = false,
  getExternalSnapItems,
  customGuides,
  smartSnapEnabled = true,
  onSmartGuidesChange,
  externalMultiSelected = false,
  onBeforeShapeSelect,
  onGroupClick,
  onShapeDoubleClick,
  onShapeContextMenu,
}: DecorationShapeRendererProps) {
  const storeState = useDecorationStore(useShallow(s => ({
    shapes: s.shapes,
    selectedShapeId: s.selectedShapeId,
    selectedShapeIds: s.selectedShapeIds,
    drawingMode: s.drawingMode,
    globalShapeSettings: s.globalShapeSettings,
    setSelectedShapeId: s.setSelectedShapeId,
    setSelectedShapeIds: s.setSelectedShapeIds,
    toggleShapeSelection: s.toggleShapeSelection,
    clearMultiSelect: s.clearMultiSelect,
    setDrawingMode: s.setDrawingMode,
    addShape: s.addShape,
    updateShape: s.updateShape,
  })))
  const shapes = propsShapes || storeState.shapes
  const {
    selectedShapeId, selectedShapeIds, drawingMode, globalShapeSettings,
    setSelectedShapeId, setSelectedShapeIds, toggleShapeSelection, clearMultiSelect,
    setDrawingMode, addShape, updateShape
  } = storeState

  const [hoveredShapeId, setHoveredShapeId] = useState<string | null>(null)
  const [drawingInProgress, setDrawingInProgress] = useState<DrawingState | null>(null)
  const drawingInProgressRef = useRef<DrawingState | null>(null)
  drawingInProgressRef.current = drawingInProgress
  const [marqueeState, setMarqueeState] = useState<{ startX: number; startY: number; currentX: number; currentY: number } | null>(null)

  const svgRef = useRef<SVGSVGElement>(null)
  const [editingShapeId, setEditingShapeId] = useState<string | null>(null)
  const [cursorPos, setCursorPos] = useState<{ x: number; y: number } | null>(null)
  const [multiContextMenu, setMultiContextMenu] = useState<{ x: number; y: number } | null>(null)
  const snapLineXRef = useRef<SVGLineElement>(null)
  const snapLineYRef = useRef<SVGLineElement>(null)
  const [nodeSnapGuide, setNodeSnapGuide] = useState<{ x: number, y: number } | null>(null)
  const freehandPointsRef = useRef<{ x: number; y: number }[] | null>(null)
  const freehandRafRef = useRef<number | null>(null)
  const freehandStartRef = useRef<{ x: number; y: number; shiftKey: boolean } | null>(null)
  const editRef = useRef<HTMLDivElement>(null)
  const lastMouseDownTargetRef = useRef<EventTarget | null>(null)
  const ignoreNextClickRef = useRef<boolean>(false)
  const [dragState, setDragState] = useState<{
    type: 'move' | 'resize' | 'rotate' | 'endpoint'
    shapeId: string
    startX: number
    startY: number
    origShape: DecorationShape
    origShapes?: DecorationShape[]
    currentShape?: DecorationShape
    currentShapes?: Record<string, DecorationShape>
    moveDx?: number
    moveDy?: number
    movingIds?: Set<string>
    handle?: HandlePosition
    endpointIndex?: number  // 0 = start, 1 = end (for line/arrow endpoint drag)
  } | null>(null)

  // Per-gesture cache: avoids layout thrashing (getScreenCTM), snap recomputation, and >1 update per frame
  const latestSmartRef = useRef({
    getExternalSnapItems,
    customGuides,
    smartSnapEnabled,
    onSmartGuidesChange,
    onBeforeShapeSelect,
    onGroupClick,
    onShapeDoubleClick,
    onShapeContextMenu,
    externalMultiSelected,
    zoom,
  })
  latestSmartRef.current = {
    getExternalSnapItems,
    customGuides,
    smartSnapEnabled,
    onSmartGuidesChange,
    onBeforeShapeSelect,
    onGroupClick,
    onShapeDoubleClick,
    onShapeContextMenu,
    externalMultiSelected,
    zoom,
  }

  const gestureRef = useRef<{
    invCTM: DOMMatrix | null
    smartIndex: SnapIndex | null
    snapNodes: { x: number; y: number }[] | null
    rafId: number | null
    pendingEvent: { clientX: number; clientY: number; altKey: boolean; shiftKey: boolean; ctrlKey?: boolean; preventDefault: () => void; stopPropagation: () => void } | null
    lastPointer: { clientX: number; clientY: number } | null
    drag: typeof dragState
    dragOrigin: { x: number; y: number } | null
    hasMoved: boolean
    /** DOM nodes translated imperatively during a move drag (shape groups + following selection UI) */
    moveEls: Element[] | null
    /** Union visual rect of the dragged shapes at gesture start (computed once, not per frame) */
    moveGroupRect: { x: number; y: number; width: number; height: number } | null
  }>({ invCTM: null, smartIndex: null, snapNodes: null, rafId: null, pendingEvent: null, lastPointer: null, drag: null, dragOrigin: null, hasMoved: false, moveEls: null, moveGroupRect: null })

  /** Nodes whose imperative drag transform must be removed once React has rendered the committed positions */
  const pendingTransformClearRef = useRef<Element[] | null>(null)

  const updateSnapGuideLines = useCallback((x: number | null, y: number | null) => {
    const lx = snapLineXRef.current
    if (lx) {
      if (x !== null) {
        lx.setAttribute('x1', String(x))
        lx.setAttribute('x2', String(x))
        lx.style.display = ''
      } else {
        lx.style.display = 'none'
      }
    }
    const ly = snapLineYRef.current
    if (ly) {
      if (y !== null) {
        ly.setAttribute('y1', String(y))
        ly.setAttribute('y2', String(y))
        ly.style.display = ''
      } else {
        ly.style.display = 'none'
      }
    }
  }, [])

  const clearGestureCache = useCallback(() => {
    const g = gestureRef.current
    if (g.moveEls && pendingTransformClearRef.current !== g.moveEls) {
      for (const el of g.moveEls) el.removeAttribute('transform')
    }
    g.invCTM = null
    g.smartIndex = null
    g.snapNodes = null
    g.moveEls = null
    g.moveGroupRect = null
    g.dragOrigin = null
    g.lastPointer = null
    g.hasMoved = false
    if (g.rafId !== null) {
      cancelAnimationFrame(g.rafId)
      g.rafId = null
    }
    if (freehandRafRef.current !== null) {
      cancelAnimationFrame(freehandRafRef.current)
      freehandRafRef.current = null
    }
    g.pendingEvent = null
    updateSnapGuideLines(null, null)
    latestSmartRef.current.onSmartGuidesChange?.(null)
  }, [updateSnapGuideLines])

  useEffect(() => clearGestureCache, [clearGestureCache])

  const createShapeSnapIndex = useCallback((shapeId: string, movingIds?: Set<string>): SnapIndex => {
    const smartCfg = latestSmartRef.current
    const activeIds = movingIds ? new Set(movingIds) : new Set([shapeId])
    const items: SnapSourceItem[] = []
    shapes.forEach(s => {
      if (!activeIds.has(s.id) && s.visible) items.push(getShapeVisualSnapRect(s))
    })
    const externalItems = smartCfg.getExternalSnapItems?.() || []
    return buildSnapIndex({
      items: externalItems.length > 0 ? [...items, ...externalItems] : items,
      activeIds,
      bounds: { width: containerWidth, height: containerHeight },
      customGuides: smartCfg.customGuides,
    })
  }, [shapes, containerWidth, containerHeight])

  const buildSnapCache = useCallback((next: NonNullable<typeof dragState>) => {
    const g = gestureRef.current
    const ctm = svgRef.current?.getScreenCTM()
    g.invCTM = ctm ? ctm.inverse() : null
    const smartCfg = latestSmartRef.current
    if (next.type === 'move' || ((smartCfg.onSmartGuidesChange || smartCfg.getExternalSnapItems) && next.type === 'resize')) {
      g.smartIndex = createShapeSnapIndex(next.shapeId, next.movingIds)
    }
    if (next.type === 'resize' || next.type === 'endpoint') {
      g.snapNodes = getSnapNodes(shapes, next.shapeId)
    }
  }, [createShapeSnapIndex, shapes])

  const startDrag = useCallback((next: NonNullable<typeof dragState>, sourceEvent?: React.MouseEvent | React.TouchEvent) => {
    const g = gestureRef.current
    g.drag = next
    const origin = sourceEvent ? getPointerClientPos(sourceEvent) : null
    g.dragOrigin = origin
    g.lastPointer = origin ? { clientX: origin.x, clientY: origin.y } : null
    g.hasMoved = !origin
    if (!origin) buildSnapCache(next)
    setDragState(next)
  }, [buildSnapCache])

  /**
   * Move drags bypass React entirely: the SVG transform attribute is written straight to the DOM
   * each frame (no re-render, no per-frame shape/points allocation). Positions are committed to the
   * store once on pointer-up.
   */
  const applyMoveTransform = useCallback((ids: Set<string>, dx: number, dy: number) => {
    const g = gestureRef.current
    if (!g.moveEls || g.moveEls.length === 0) {
      const els: Element[] = []
      const root = svgRef.current?.parentElement
      if (root) {
        root.querySelectorAll('svg[data-deco-layer] [data-shape-id], svg[data-deco-layer] [data-move-follow]').forEach(el => {
          const id = el.getAttribute('data-shape-id') ?? el.getAttribute('data-move-follow')
          if (id && ids.has(id)) els.push(el)
        })
      }
      g.moveEls = els
    }
    const t = `translate(${dx} ${dy})`
    for (const el of g.moveEls) el.setAttribute('transform', t)
  }, [])

  // Remove imperative drag transforms in the same frame React paints the committed positions (no flicker).
  React.useLayoutEffect(() => {
    const els = pendingTransformClearRef.current
    if (!els) return
    pendingTransformClearRef.current = null
    for (const el of els) el.removeAttribute('transform')
  })

  const patchDrag = useCallback((patch: Partial<NonNullable<typeof dragState>>) => {
    const cur = gestureRef.current.drag
    if (!cur) return
    const next = { ...cur, ...patch }
    gestureRef.current.drag = next
    setDragState(next)
  }, [])

  // ── Coordinate helpers ─────────────────────────────

  const getSVGPoint = useCallback((e: React.MouseEvent | React.TouchEvent | MouseEvent | TouchEvent): { x: number; y: number } | null => {
    const clientX = 'touches' in e ? (e as TouchEvent).touches[0]?.clientX ?? (e as TouchEvent).changedTouches[0]?.clientX : (e as MouseEvent).clientX
    const clientY = 'touches' in e ? (e as TouchEvent).touches[0]?.clientY ?? (e as TouchEvent).changedTouches[0]?.clientY : (e as MouseEvent).clientY
    if (clientX === undefined || clientY === undefined) return null

    const inv = gestureRef.current.invCTM
    if (inv) {
      return {
        x: inv.a * clientX + inv.c * clientY + inv.e,
        y: inv.b * clientX + inv.d * clientY + inv.f
      }
    }

    const svg = svgRef.current
    if (!svg) return null

    // Use SVG's screen coordinate transform matrix to properly convert
    // screen coords → SVG-local coords. This automatically handles any
    // CSS transforms (scale, translate) applied by parent containers.
    const ctm = svg.getScreenCTM()
    if (ctm) {
      const inverseCTM = ctm.inverse()
      return {
        x: inverseCTM.a * clientX + inverseCTM.c * clientY + inverseCTM.e,
        y: inverseCTM.b * clientX + inverseCTM.d * clientY + inverseCTM.f
      }
    }

    // Fallback: manual calculation using bounding rect
    const rect = svg.getBoundingClientRect()
    const scaleX = rect.width > 0 ? containerWidth / rect.width : 1
    const scaleY = rect.height > 0 ? containerHeight / rect.height : 1
    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY
    }
  }, [containerWidth, containerHeight])

  // ── Drawing handlers ──────────────────────────────

  const handleCanvasPointerDown = useCallback((e: React.MouseEvent | React.TouchEvent) => {
    if (panMode || !drawingMode) return
    if ('touches' in e && e.touches.length > 1) return
    const pt = getSVGPoint(e as any)
    if (!pt) return

    // ── Marquee select mode: start selection rectangle ──
    if (drawingMode === 'marquee-select') {
      preventMouseDefault(e)
      e.stopPropagation()
      setMarqueeState({ startX: pt.x, startY: pt.y, currentX: pt.x, currentY: pt.y })
      return
    }

    preventMouseDefault(e)
    e.stopPropagation()

    let startX = pt.x
    let startY = pt.y
    let didNodeSnap = false

    if (!e.altKey && drawingMode !== 'freehand') {
      const snapNodes = getSnapNodes(shapes)
      let bestDist = 8
      for (const node of snapNodes) {
        if (Math.sqrt(Math.pow(startX - node.x, 2) + Math.pow(startY - node.y, 2)) < bestDist) {
          bestDist = Math.sqrt(Math.pow(startX - node.x, 2) + Math.pow(startY - node.y, 2))
          startX = node.x
          startY = node.y
          didNodeSnap = true
        }
      }
    }

    // Grid snap (if no node snap happened)
    if (!didNodeSnap && gridSize > 0) {
      startX = snapToGrid(startX, gridSize)
      startY = snapToGrid(startY, gridSize)
    }

    const shiftKey = 'shiftKey' in e ? (e as React.MouseEvent).shiftKey : false

    if (drawingMode === 'polygon' || drawingMode === 'connected-lines' || drawingMode === 'bezier-line' || drawingMode === 'bspline-curve' || drawingMode === 'cloud-line') {
      // Multi-point mode: add point on each click
      const current = drawingInProgress
      if (current && current.mode === drawingMode) {
        setDrawingInProgress({
          ...current,
          points: [...current.points, { x: startX, y: startY }],
          currentX: startX,
          currentY: startY,
          shiftKey
        })
      } else {
        setDrawingInProgress({
          mode: drawingMode,
          startX: startX, startY: startY,
          currentX: startX, currentY: startY,
          points: [{ x: startX, y: startY }],
          shiftKey
        })
      }
      return
    }

    // Single-gesture shapes
    if (drawingMode === 'freehand') {
      freehandPointsRef.current = [{ x: startX, y: startY }]
      freehandStartRef.current = { x: startX, y: startY, shiftKey }
    } else {
      freehandPointsRef.current = null
      freehandStartRef.current = null
    }
    setDrawingInProgress({
      mode: drawingMode,
      startX: startX, startY: startY,
      currentX: startX, currentY: startY,
      points: [{ x: startX, y: startY }],
      shiftKey
    })
  }, [drawingMode, panMode, getSVGPoint, drawingInProgress, setDrawingInProgress, shapes, gridSize])

  const handleCanvasPointerMove = useCallback((e: React.MouseEvent | React.TouchEvent) => {
    // ── Marquee drag update ──
    if (marqueeState) {
      const pt = getSVGPoint(e as any)
      if (pt) {
        setMarqueeState(prev => prev ? { ...prev, currentX: pt.x, currentY: pt.y } : null)
      }
      return
    }

    const isSnappableMode = (mode: string | null) => mode && mode !== 'freehand' && mode !== 'marquee-select'
    const hasSnappableMode = isSnappableMode(drawingMode)

    if (!drawingInProgress && !dragState && !hasSnappableMode) return
    const pt = getSVGPoint(e as any)
    if (!pt) return

    // Node Snapping for endpoints or drawing lines — also fires when
    // a snappable drawing tool is selected but drawing hasn't started yet,
    // so the user sees snap indicators before their first click.
    let snappedNode = false
    if (!e.altKey && (
      (drawingInProgress && isSnappableMode(drawingInProgress.mode)) ||
      (dragState && (dragState.type === 'endpoint' || dragState.type === 'resize')) ||
      (!drawingInProgress && hasSnappableMode)
    )) {
      const excludeId = dragState ? dragState.shapeId : undefined
      const snapNodes = gestureRef.current.snapNodes ?? getSnapNodes(shapes, excludeId)
      let bestDist = 8 // Snap threshold
      let targetX = pt.x
      let targetY = pt.y

      for (const node of snapNodes) {
        const dist = Math.sqrt(Math.pow(pt.x - node.x, 2) + Math.pow(pt.y - node.y, 2))
        if (dist < bestDist) {
          bestDist = dist
          targetX = node.x
          targetY = node.y
          snappedNode = true
        }
      }

      if (snappedNode) {
        pt.x = targetX
        pt.y = targetY
        setNodeSnapGuide(prev => (prev && prev.x === targetX && prev.y === targetY) ? prev : { x: targetX, y: targetY })
      } else {
        setNodeSnapGuide(prev => prev === null ? prev : null)
        // Grid snap fallback for line drawing
        if (gridSize > 0 && drawingInProgress) {
          pt.x = snapToGrid(pt.x, gridSize)
          pt.y = snapToGrid(pt.y, gridSize)
        }
      }
    } else {
      setNodeSnapGuide(prev => prev === null ? prev : null)
      // Grid snap for non-line drawing modes
      if (gridSize > 0 && drawingInProgress) {
        pt.x = snapToGrid(pt.x, gridSize)
        pt.y = snapToGrid(pt.y, gridSize)
      }
    }

    const shiftKey = 'shiftKey' in e ? (e as React.MouseEvent).shiftKey : false

    // Handle drag/resize/rotate/endpoint
    if (dragState) {
      preventMouseDefault(e)
      e.stopPropagation()
      const dx = pt.x - dragState.startX
      const dy = pt.y - dragState.startY
      const orig = dragState.origShape

      const rotation = orig.rotation || 0
      let localDx = dx
      let localDy = dy

      // If shape is rotated, transform mouse delta into shape's local coordinate space
      if (Math.abs(rotation) > 0.01 && (dragState.type === 'resize' || dragState.type === 'endpoint')) {
        const oBounds = getShapeBounds(orig)
        const cx = oBounds.x + oBounds.width / 2
        const cy = oBounds.y + oBounds.height / 2
        // Rotate current point AND start point BACKWARDS around center to get local coordinates
        const localPt = rotatePoint(pt.x, pt.y, cx, cy, -rotation)
        const localStart = rotatePoint(dragState.startX, dragState.startY, cx, cy, -rotation)
        localDx = localPt.x - localStart.x
        localDy = localPt.y - localStart.y
      }

      if (dragState.type === 'move') {
        const smartCfg = latestSmartRef.current
        const sharedIndex = gestureRef.current.smartIndex ?? (gestureRef.current.smartIndex = createShapeSnapIndex(dragState.shapeId, dragState.movingIds))
        const draggingShapes = dragState.origShapes || [orig]
        let groupRect = gestureRef.current.moveGroupRect
        if (!groupRect) {
          let minX = Infinity, minY = Infinity, maxR = -Infinity, maxB = -Infinity
          for (const s of draggingShapes) {
            const b = getShapeVisualSnapRect(s)
            if (b.x < minX) minX = b.x
            if (b.y < minY) minY = b.y
            if (b.x + b.width > maxR) maxR = b.x + b.width
            if (b.y + b.height > maxB) maxB = b.y + b.height
          }
          groupRect = { x: minX, y: minY, width: Math.max(1, maxR - minX), height: Math.max(1, maxB - minY) }
          gestureRef.current.moveGroupRect = groupRect
        }
        const { rect: snappedRect, guides } = snapMoveRect(
          { x: groupRect.x + dx, y: groupRect.y + dy, width: groupRect.width, height: groupRect.height },
          sharedIndex,
          {
            threshold: smartCfg.onSmartGuidesChange ? computeAdaptiveSnapThreshold(smartCfg.zoom) : 5,
            gridSize,
            altKey: e.altKey,
            smartEnabled: smartCfg.smartSnapEnabled !== false,
            showDistance: Boolean(smartCfg.onSmartGuidesChange),
          }
        )
        const finalClampedDx = snappedRect.x - groupRect.x
        const finalClampedDy = snappedRect.y - groupRect.y

        if (smartCfg.onSmartGuidesChange) {
          smartCfg.onSmartGuidesChange(guides)
        } else {
          const snapX = guides.lines.find(l => l.axis === 'x')?.pos ?? null
          const snapY = guides.lines.find(l => l.axis === 'y')?.pos ?? null
          updateSnapGuideLines(snapX, snapY)
        }

        // Apply: record the delta in the gesture ref (no React state) and translate the DOM directly.
        const gr = gestureRef.current
        if (gr.drag) gr.drag = { ...gr.drag, moveDx: finalClampedDx, moveDy: finalClampedDy }
        applyMoveTransform(dragState.movingIds ?? new Set([dragState.shapeId]), finalClampedDx, finalClampedDy)
      } else if (dragState.type === 'endpoint' && dragState.endpointIndex !== undefined) {
        // Drag individual endpoint of line/arrow
        const newPoints = [...(orig.points || [])]
        const idx = dragState.endpointIndex
        if (newPoints[idx]) {
          const rotation = orig.rotation || 0
          let localPt = { x: pt.x, y: pt.y }
          if (Math.abs(rotation) > 0.01) {
            const oBounds = getShapeBounds(orig)
            const cx = oBounds.x + oBounds.width / 2
            const cy = oBounds.y + oBounds.height / 2
            localPt = rotatePoint(pt.x, pt.y, cx, cy, -rotation)
          }

          let finalX = localPt.x
          let finalY = localPt.y

          // Handle shift-key constraint if needed (straight horizontal/vertical)
          const shiftKey = 'shiftKey' in e ? (e as React.MouseEvent).shiftKey : false
          if (shiftKey && orig.points && orig.points.length >= 2) {
            const otherIdx = idx === 0 ? orig.points.length - 1 : (idx === orig.points.length - 1 ? 0 : idx - 1)
            const otherPt = orig.points[otherIdx]
            const snapped = snapAngle(otherPt.x, otherPt.y, finalX, finalY)
            finalX = snapped.x
            finalY = snapped.y
          }

          newPoints[idx] = { x: finalX, y: finalY }

          // Recompute bounding box from points
          const xs = newPoints.map(p => p.x)
          const ys = newPoints.map(p => p.y)
          patchDrag({
            currentShape: {
              ...orig,
              points: newPoints,
              x: Math.min(...xs), y: Math.min(...ys),
              width: Math.max(Math.abs(Math.max(...xs) - Math.min(...xs)), 1),
              height: Math.max(Math.abs(Math.max(...ys) - Math.min(...ys)), 1)
            }
          })
        }
      } else if (dragState.type === 'rotate') {
        // Rotation: compute angle from center of shape to current mouse
        const bounds = getShapeBounds(orig)
        const cx = bounds.x + bounds.width / 2
        const cy = bounds.y + bounds.height / 2
        const startAngle = Math.atan2(dragState.startY - cy, dragState.startX - cx)
        const currentAngle = Math.atan2(pt.y - cy, pt.x - cx)
        const deltaAngle = (currentAngle - startAngle) * (180 / Math.PI)
        let newRotation = (orig.rotation || 0) + deltaAngle
        // Snap to 15° increments when holding shift
        const shiftKey = 'shiftKey' in e ? (e as React.MouseEvent).shiftKey : false
        if (shiftKey) {
          newRotation = Math.round(newRotation / 15) * 15
        }
        patchDrag({ currentShape: { ...orig, rotation: newRotation } })
      } else if (dragState.type === 'resize' && dragState.handle) {
        const h = dragState.handle
        const oBounds = getShapeBounds(orig)
        const centerExpand = 'altKey' in e && Boolean((e as React.MouseEvent).altKey)
        const isPointText = orig.autoSize && orig.type === 'textbox-auto'
        const hasRatioModifier = ('shiftKey' in e && Boolean((e as React.MouseEvent).shiftKey)) || ('ctrlKey' in e && Boolean((e as React.MouseEvent).ctrlKey))
        const forceAspect = isPointText || hasRatioModifier
        const ratio = forceAspect && oBounds.width > 0 && oBounds.height > 0 ? oBounds.width / oBounds.height : undefined

        const resized = ratio
          ? resizeRectWithAspect({
              handle: h,
              start: oBounds,
              dx: localDx,
              dy: localDy,
              minW: 10,
              minH: 10,
              aspectRatio: ratio,
              bypassSnap: true,
              centerExpand,
            })
          : resizeRectFree({
              handle: h,
              start: oBounds,
              dx: localDx,
              dy: localDy,
              minW: 10,
              minH: 10,
              bypassSnap: true,
              centerExpand,
            })
        let { x: newX, y: newY, width: newW, height: newH } = resized

        const sharedIndex = gestureRef.current.smartIndex
        if (sharedIndex && Math.abs(rotation) <= 0.01) {
          const smartCfg = latestSmartRef.current
          const { rect: snappedRect, guides } = snapResizeRect(
            { x: newX, y: newY, width: newW, height: newH },
            h,
            sharedIndex,
            {
              threshold: computeAdaptiveSnapThreshold(smartCfg.zoom),
              gridSize,
              centerExpand,
              smartEnabled: smartCfg.smartSnapEnabled !== false,
              minWidth: 10,
              minHeight: 10,
              aspectRatio: ratio,
            }
          )
          newX = snappedRect.x
          newY = snappedRect.y
          newW = snappedRect.width
          newH = snappedRect.height
          smartCfg.onSmartGuidesChange?.(guides)
        }

        if (isPointText) {
          // Proportionally scale the fontSize when resizing point text based on height scale
          const scaleRatio = newH / oBounds.height
          const newFontSize = Math.max(6, Math.min(240, (orig.fontSize || 14) * scaleRatio))
          patchDrag({ currentShape: { ...orig, x: newX, y: newY, width: newW, height: newH, fontSize: newFontSize } })
        } else if (orig.points && orig.points.length > 0) {
          const prevW = oBounds.width
          const prevH = oBounds.height
          const scaleX = prevW > 0 ? newW / prevW : 1
          const scaleY = prevH > 0 ? newH / prevH : 1
          const newPoints = orig.points.map(p => ({
            x: newX + (p.x - oBounds.x) * scaleX,
            y: newY + (p.y - oBounds.y) * scaleY
          }))
          patchDrag({ currentShape: { ...orig, x: newX, y: newY, width: newW, height: newH, points: newPoints } })
        } else {
          patchDrag({ currentShape: { ...orig, x: newX, y: newY, width: newW, height: newH } })
        }
      }
      return
    }

    // Handle drawing
    if (drawingInProgress) {
      preventMouseDefault(e)

      if (drawingInProgress.mode === 'freehand') {
        let pts = freehandPointsRef.current
        if (!pts) {
          pts = [...drawingInProgress.points]
          freehandPointsRef.current = pts
        }
        const last = pts[pts.length - 1]
        if (!last || (pt.x - last.x) ** 2 + (pt.y - last.y) ** 2 >= 4) {
          pts.push({ x: pt.x, y: pt.y })
        }
        freehandStartRef.current = { x: drawingInProgress.startX, y: drawingInProgress.startY, shiftKey }
        if (freehandRafRef.current === null) {
          freehandRafRef.current = requestAnimationFrame(() => {
            freehandRafRef.current = null
            const livePts = freehandPointsRef.current
            const meta = freehandStartRef.current
            if (!livePts || !meta || livePts.length === 0) return
            const tip = livePts[livePts.length - 1]
            setDrawingInProgress({
              mode: 'freehand',
              startX: meta.x,
              startY: meta.y,
              currentX: tip.x,
              currentY: tip.y,
              points: livePts.slice(),
              shiftKey: meta.shiftKey,
            })
          })
        }
      } else if (drawingInProgress.mode === 'polygon' || drawingInProgress.mode === 'connected-lines' || drawingInProgress.mode === 'bezier-line' || drawingInProgress.mode === 'bspline-curve' || drawingInProgress.mode === 'cloud-line') {
        setDrawingInProgress({
          ...drawingInProgress,
          currentX: pt.x, currentY: pt.y,
          shiftKey
        })
      } else {
        setDrawingInProgress({
          ...drawingInProgress,
          currentX: pt.x, currentY: pt.y,
          shiftKey
        })
      }
    }
  }, [drawingMode, drawingInProgress, dragState, marqueeState, getSVGPoint, setDrawingInProgress, patchDrag, shapes, gridSize, containerWidth, containerHeight, createShapeSnapIndex, applyMoveTransform, updateSnapGuideLines])

  const moveHandlerRef = useRef(handleCanvasPointerMove)
  moveHandlerRef.current = handleCanvasPointerMove

  const flushPendingMove = useCallback(() => {
    const g = gestureRef.current
    if (g.rafId !== null) {
      cancelAnimationFrame(g.rafId)
      g.rafId = null
    }
    if (g.pendingEvent) {
      const ev = g.pendingEvent
      g.pendingEvent = null
      moveHandlerRef.current(ev as any)
    }
  }, [])

  const schedulePointerEvent = useCallback((clientX: number, clientY: number, altKey: boolean, shiftKey: boolean, ctrlKey: boolean) => {
    const g = gestureRef.current
    g.pendingEvent = { clientX, clientY, altKey, shiftKey, ctrlKey, preventDefault: () => {}, stopPropagation: () => {} }
    if (g.rafId === null) {
      g.rafId = requestAnimationFrame(() => {
        g.rafId = null
        const ev = g.pendingEvent
        if (ev) { g.pendingEvent = null; moveHandlerRef.current(ev as any) }
      })
    }
  }, [])

  const handlePointerMoveThrottled = useCallback((e: React.MouseEvent | React.TouchEvent) => {
    if (!dragState && !marqueeState && !drawingInProgress && (!drawingMode || drawingMode === 'freehand' || drawingMode === 'marquee-select')) return
    if (dragState) { preventMouseDefault(e); e.stopPropagation() }
    else if (drawingInProgress) { preventMouseDefault(e) }
    if (drawingInProgress?.mode === 'freehand') { handleCanvasPointerMove(e); return }

    const pos = getPointerClientPos(e)
    if (!pos) return

    const g = gestureRef.current
    g.lastPointer = { clientX: pos.x, clientY: pos.y }
    if (g.drag && !g.hasMoved && g.dragOrigin) {
      if (!hasExceededDragThreshold(g.dragOrigin.x, g.dragOrigin.y, pos.x, pos.y)) return
      g.hasMoved = true
      buildSnapCache(g.drag)
    }
    schedulePointerEvent(
      pos.x,
      pos.y,
      'altKey' in e ? Boolean((e as React.MouseEvent).altKey) : false,
      'shiftKey' in e ? Boolean((e as React.MouseEvent).shiftKey) : false,
      'ctrlKey' in e ? Boolean((e as React.MouseEvent).ctrlKey) : false
    )
  }, [handleCanvasPointerMove, dragState, marqueeState, drawingInProgress, drawingMode, buildSnapCache, schedulePointerEvent])

  const throttledMoveRef = useRef(handlePointerMoveThrottled)
  throttledMoveRef.current = handlePointerMoveThrottled

  const commitActiveDrag = useCallback(() => {
    flushPendingMove()
    const activeDrag = gestureRef.current.drag
    if (!activeDrag) return false
    gestureRef.current.drag = null
    if (activeDrag.type === 'move' && activeDrag.origShapes) {
      const dx = activeDrag.moveDx || 0
      const dy = activeDrag.moveDy || 0
      pendingTransformClearRef.current = gestureRef.current.moveEls
      if (dx !== 0 || dy !== 0) {
        useDecorationStore.getState().updateShapes(
          activeDrag.origShapes.map(os => ({
            id: os.id,
            updates: {
              x: os.x + dx,
              y: os.y + dy,
              ...(os.points && os.points.length > 0 ? { points: os.points.map(p => ({ x: p.x + dx, y: p.y + dy })) } : {}),
            },
          }))
        )
      }
    } else if (activeDrag.currentShapes) {
      useDecorationStore.getState().updateShapes(
        Object.values(activeDrag.currentShapes).map(cs => ({ id: cs.id, updates: cs }))
      )
    } else if (activeDrag.currentShape) {
      updateShape(activeDrag.shapeId, activeDrag.currentShape)
    }
    setDragState(null)
    updateSnapGuideLines(null, null)
    setNodeSnapGuide(prev => prev === null ? prev : null)
    clearGestureCache()
    return true
  }, [flushPendingMove, updateShape, clearGestureCache, updateSnapGuideLines])

  const finalizeMarqueeSelection = useCallback(() => {
    if (!marqueeState) return
    const mx = Math.min(marqueeState.startX, marqueeState.currentX)
    const my = Math.min(marqueeState.startY, marqueeState.currentY)
    const mw = Math.abs(marqueeState.currentX - marqueeState.startX)
    const mh = Math.abs(marqueeState.currentY - marqueeState.startY)

    if (mw > 3 && mh > 3) {
      const hitIds: string[] = []
      shapes.forEach(shape => {
        if (!shape.visible) return
        const sb = getShapeBounds(shape)
        const intersects = !(
          sb.x + sb.width < mx ||
          sb.x > mx + mw ||
          sb.y + sb.height < my ||
          sb.y > my + mh
        )
        if (intersects) hitIds.push(shape.id)
      })
      if (hitIds.length > 0) {
        setSelectedShapeIds(hitIds)
      } else {
        clearMultiSelect()
      }
    }
    setMarqueeState(null)
    clearGestureCache()
  }, [marqueeState, shapes, setSelectedShapeIds, clearMultiSelect, clearGestureCache])

  const handleCanvasPointerUp = useCallback((e: React.MouseEvent | React.TouchEvent) => {
    // ── Finish marquee selection ──
    if (marqueeState) {
      flushPendingMove()
      finalizeMarqueeSelection()
      return
    }

    // Finish drag
    if (commitActiveDrag()) return

    const curDrawing = drawingInProgressRef.current
    if (!curDrawing) return
    flushPendingMove()
    const pt = getSVGPoint(e as any)

    // For multi-point modes, don't finalize on mouse up
    if (curDrawing.mode === 'polygon' || curDrawing.mode === 'connected-lines' || curDrawing.mode === 'bezier-line' || curDrawing.mode === 'bspline-curve' || curDrawing.mode === 'cloud-line') {
      return
    }

    // Clear ref synchronously so bubbling window mouseup/touchend never commits the same shape twice
    drawingInProgressRef.current = null

    // Finalize single-gesture shapes
    const { mode, startX, startY, points, shiftKey } = curDrawing
    let endX = pt?.x ?? curDrawing.currentX
    let endY = pt?.y ?? curDrawing.currentY

    let didNodeSnapEnd = false
    if (!e.altKey && ['line', 'arrow', 'double-arrow', 'connected-lines', 'bezier-line', 'bspline-curve', 'cloud-line', 'polygon'].includes(mode)) {
      const snapNodes = getSnapNodes(shapes)
      let bestDist = 8
      for (const node of snapNodes) {
        if (Math.sqrt(Math.pow(endX - node.x, 2) + Math.pow(endY - node.y, 2)) < bestDist) {
          bestDist = Math.sqrt(Math.pow(endX - node.x, 2) + Math.pow(endY - node.y, 2))
          endX = node.x
          endY = node.y
          didNodeSnapEnd = true
        }
      }
    }

    // Grid snap fallback for end point
    if (!didNodeSnapEnd && gridSize > 0) {
      endX = snapToGrid(endX, gridSize)
      endY = snapToGrid(endY, gridSize)
    }

    if (shiftKey && (mode === 'line' || mode === 'arrow' || mode === 'double-arrow')) {
      const snapped = snapAngle(startX, startY, endX, endY)
      endX = snapped.x
      endY = snapped.y
    } else if (shiftKey && (['rectangle', 'circle', 'triangle', 'star', 'checkmark', 'crossmark', 'dot'].includes(mode) || mode.startsWith('num-') || mode.startsWith('emoji-'))) {
      const dx = endX - startX
      const dy = endY - startY
      const size = Math.max(Math.abs(dx), Math.abs(dy))
      endX = startX + (Math.sign(dx) || 1) * size
      endY = startY + (Math.sign(dy) || 1) * size
    }

    const x = Math.min(startX, endX)
    const y = Math.min(startY, endY)
    const w = Math.abs(endX - startX)
    const h = Math.abs(endY - startY)

    const isStampIconMode =
      ['checkmark', 'crossmark', 'dot', 'pushpin', 'bullseye', 'exclamation', 'question', 'info'].includes(mode) ||
      mode.startsWith('num-') ||
      mode.startsWith('emoji-')

    // Must have minimum size (click-to-place supported for point text and stamp icons/markers)
    if (mode === 'freehand') {
      if (freehandRafRef.current !== null) {
        cancelAnimationFrame(freehandRafRef.current)
        freehandRafRef.current = null
      }
      const finalPoints = freehandPointsRef.current && freehandPointsRef.current.length >= points.length
        ? freehandPointsRef.current
        : points
      freehandPointsRef.current = null
      freehandStartRef.current = null
      if (finalPoints.length >= 3) {
        addShape({
          type: 'freehand', x: 0, y: 0, width: 0, height: 0,
          rotation: 0, points: finalPoints, fillColor: 'transparent', fillOpacity: 100,
          strokeColor: globalShapeSettings.strokeColor, strokeWidth: globalShapeSettings.strokeWidth, strokeStyle: globalShapeSettings.strokeStyle, strokeDashPattern: globalShapeSettings.strokeDashPattern,
          visible: true, locked: false, zIndex: shapes.length + 1
        })
      }
    } else if (w > 5 || h > 5 || mode === 'textbox-auto' || isStampIconMode) {
      const isLine = mode === 'line' || mode === 'arrow' || mode === 'double-arrow'
      const isTextbox = mode === 'textbox'
      const isAutoTextbox = mode === 'textbox-auto'
      const isDecoImage = mode === 'deco-image'
      const isDecoSvg = mode === 'deco-svg'
      const isClickStamp = isStampIconMode && w <= 5 && h <= 5
      const finalX = isClickStamp ? Math.max(0, startX - 24) : x
      const finalY = isClickStamp ? Math.max(0, startY - 24) : y
      const finalW = isClickStamp ? 48 : w
      const finalH = isClickStamp ? 48 : h

      const dragFontSize = (w > 5 || h > 5) ? Math.max(6, h) : 14

      const shapeData: any = {
        type: mode as any,
        x: finalX, y: finalY,
        width: isAutoTextbox ? 8 : finalW,
        height: isAutoTextbox ? dragFontSize * 1.4 + 8 : finalH,
        rotation: 0,
        points: isLine ? [{ x: startX, y: startY }, { x: endX, y: endY }] : undefined,
        fillColor: isLine ? 'transparent'
          : (isTextbox || isAutoTextbox) ? 'transparent'
            : isDecoImage ? 'transparent'
              : isDecoSvg ? 'transparent'
                : (['checkmark', 'crossmark', 'dot'].includes(mode) ? 'none' : globalShapeSettings.fillColor),
        fillOpacity: (isTextbox || isAutoTextbox) ? 100 : globalShapeSettings.fillOpacity,
        strokeColor: (isTextbox || isAutoTextbox) ? 'transparent' : isDecoImage ? '#cbd5e1' : isDecoSvg ? '#a5b4fc' : (['dot'].includes(mode) ? 'rgba(59, 130, 246, 0.3)' : globalShapeSettings.strokeColor),
        strokeWidth: (isTextbox || isAutoTextbox || isDecoImage) ? 0 : isDecoSvg ? 1 : globalShapeSettings.strokeWidth,
        strokeStyle: (isTextbox || isAutoTextbox) ? 'solid' : isDecoImage || isDecoSvg ? 'solid' : globalShapeSettings.strokeStyle,
        strokeDashPattern: (isTextbox || isAutoTextbox) || isDecoImage || isDecoSvg ? undefined : globalShapeSettings.strokeDashPattern,
        visible: true, locked: false, zIndex: shapes.length + 1,
        text: mode === 'text-callout' ? 'Text' : isTextbox ? 'Type here...' : (isAutoTextbox ? '' : undefined),
        autoSize: isAutoTextbox ? true : undefined,
      }

      // Textbox-specific defaults
      if (isTextbox || isAutoTextbox) {
        shapeData.fontFamily = 'Arial'
        shapeData.fontSize = isAutoTextbox ? dragFontSize : 14
        shapeData.fontWeight = 'normal'
        shapeData.fontStyle = 'normal'
        shapeData.textDecoration = 'none'
        shapeData.textAlign = 'left'
        shapeData.textColor = blueprintMode ? '#f8fafc' : '#1e293b'
        shapeData.lineHeight = 1.4
      }

      // Image-specific defaults
      if (isDecoImage) {
        shapeData.imageFit = 'cover'
        shapeData.borderRadius = 0
      }

      // SVG-specific defaults
      if (isDecoSvg) {
        shapeData.svgContent = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#e0e7ff" rx="8"/><text x="50" y="55" text-anchor="middle" font-size="12" fill="#4338ca">SVG</text></svg>'
      }

      const newId = addShape(shapeData)

      if (isTextbox || isAutoTextbox) {
        setDrawingMode(null)
        setSelectedShapeId(newId)
        requestAnimationFrame(() => setEditingShapeId(newId))
      }
    }

    setDrawingInProgress(null)
    setNodeSnapGuide(null)
    clearGestureCache()
  }, [drawingInProgress, marqueeState, flushPendingMove, finalizeMarqueeSelection, commitActiveDrag, getSVGPoint, addShape, shapes, gridSize, globalShapeSettings, setDrawingInProgress, setDrawingMode, setSelectedShapeId, setEditingShapeId, clearGestureCache])

  // Double-click to finalize polygon / connected-lines, or reset drawing mode
  const handleCanvasDoubleClick = useCallback((e: React.MouseEvent) => {
    if (!drawingInProgress) {
      if (drawingMode) {
        e.preventDefault();
        e.stopPropagation();
        setDrawingMode(null);
      }
      return
    }

    const { mode, points: rawPoints } = drawingInProgress

    // Double-click fires TWO mousedown events before dblclick, adding
    // the same point twice. Strip trailing duplicates so the final
    // curve matches the preview (which only showed N+1 points).
    const points = [...rawPoints]
    while (points.length > 1) {
      const last = points[points.length - 1]
      const prev = points[points.length - 2]
      if (Math.abs(last.x - prev.x) < 2 && Math.abs(last.y - prev.y) < 2) {
        points.pop()
      } else {
        break
      }
    }

    if (mode === 'polygon' && points.length >= 3) {
      addShape({
        type: 'polygon',
        x: 0, y: 0, width: 0, height: 0,
        rotation: 0, points,
        fillColor: globalShapeSettings.fillColor, fillOpacity: globalShapeSettings.fillOpacity,
        strokeColor: globalShapeSettings.strokeColor, strokeWidth: globalShapeSettings.strokeWidth, strokeStyle: globalShapeSettings.strokeStyle, strokeDashPattern: globalShapeSettings.strokeDashPattern,
        visible: true, locked: false, zIndex: shapes.length + 1
      })
      setDrawingInProgress(null)
      setNodeSnapGuide(null)
    } else if ((mode === 'connected-lines' || mode === 'bezier-line' || mode === 'bspline-curve' || mode === 'cloud-line') && points.length >= 2) {
      const finalPoints = mode === 'cloud-line' && points.length >= 3
        ? [...points, { ...points[0] }]
        : points;

      addShape({
        type: mode,
        x: 0, y: 0, width: 0, height: 0,
        rotation: 0, points: finalPoints,
        fillColor: mode === 'cloud-line' ? globalShapeSettings.fillColor : 'transparent', fillOpacity: globalShapeSettings.fillOpacity,
        strokeColor: globalShapeSettings.strokeColor, strokeWidth: globalShapeSettings.strokeWidth, strokeStyle: globalShapeSettings.strokeStyle, strokeDashPattern: globalShapeSettings.strokeDashPattern,
        visible: true, locked: false, zIndex: shapes.length + 1
      })
      setDrawingInProgress(null)
      setNodeSnapGuide(null)
    } else if (drawingMode) {
      // Exit drawing mode if double clicked while using a normal tool
      e.preventDefault();
      e.stopPropagation();
      setDrawingMode(null);
      setDrawingInProgress(null);
    }
  }, [marqueeState, finalizeMarqueeSelection, shapes, setSelectedShapeIds, clearMultiSelect, drawingInProgress, dragState, addShape, updateShape, setDragState, setNodeSnapGuide, setDrawingInProgress, globalShapeSettings, drawingMode, setDrawingMode])

  // ── Shape interaction handlers ─────────────────────

  const handleShapePointerDown = useCallback((e: React.MouseEvent | React.TouchEvent, shape: DecorationShape) => {
    if (panMode || drawingMode) return
    if ('touches' in e && e.touches.length > 1) return
    if ('button' in e && e.button !== 0) return
    setMultiContextMenu(null)
    preventMouseDefault(e)
    e.stopPropagation()

    const isShift = 'shiftKey' in e ? (e as React.MouseEvent).shiftKey : false

    if (isShift) {
      const nextCount = selectedShapeIds.includes(shape.id) ? selectedShapeIds.length - 1 : selectedShapeIds.length + 1
      latestSmartRef.current.onBeforeShapeSelect?.(true, nextCount > 0)
      toggleShapeSelection(shape.id)
      return
    }

    const isAlreadySelected = selectedShapeIds.includes(shape.id) || selectedShapeId === shape.id

    if (shape.groupId) {
      const isIndividuallyDrilledIn =
        selectedShapeIds.length === 1 &&
        selectedShapeIds[0] === shape.id &&
        !latestSmartRef.current.externalMultiSelected
      const groupResult = !isIndividuallyDrilledIn ? latestSmartRef.current.onGroupClick?.(shape.groupId) : false
      if (groupResult) {
        if (groupResult === 'shapes' && !shape.locked && isAlreadySelected) {
          const pt = getSVGPoint(e as any)
          const groupShapes = shapes.filter(s => s.groupId === shape.groupId)
          if (pt && groupShapes.length > 1 && groupShapes.every(s => !s.locked)) {
            startDrag({
              type: 'move',
              shapeId: shape.id,
              startX: pt.x,
              startY: pt.y,
              origShape: { ...shape },
              origShapes: groupShapes.map(s => ({ ...s })),
              moveDx: 0,
              moveDy: 0,
              movingIds: new Set(groupShapes.map(s => s.id))
            }, e)
          }
        }
        return
      }
    }

    latestSmartRef.current.onBeforeShapeSelect?.(false, true)
    // Select-first: unselected or locked shapes select on click without initiating move drag
    if (shape.locked || !isAlreadySelected) {
      setSelectedShapeId(shape.id)
      return
    }

    const pt = getSVGPoint(e as any)
    if (!pt) return

    let draggingShapes = [shape]
    // Note: use local 'isShift' state since updated selectedShapeIds won't reflect synchronously for shift clicks
    if (!isShift && selectedShapeIds.includes(shape.id) && selectedShapeIds.length > 1) {
      draggingShapes = shapes.filter(s => selectedShapeIds.includes(s.id))
    }

    startDrag({
      type: 'move',
      shapeId: shape.id,
      startX: pt.x,
      startY: pt.y,
      origShape: { ...shape },
      origShapes: draggingShapes.map(s => ({ ...s })),
      moveDx: 0,
      moveDy: 0,
      movingIds: new Set(draggingShapes.map(s => s.id))
    }, e)
  }, [panMode, drawingMode, getSVGPoint, setSelectedShapeId, toggleShapeSelection, selectedShapeId, selectedShapeIds, shapes, startDrag])

  const handleResizePointerDown = useCallback((e: React.MouseEvent | React.TouchEvent, shape: DecorationShape, handle: HandlePosition) => {
    if ('touches' in e && e.touches.length > 1) return
    preventMouseDefault(e)
    e.stopPropagation()
    const pt = getSVGPoint(e as any)
    if (!pt || shape.locked) return

    startDrag({
      type: 'resize',
      shapeId: shape.id,
      startX: pt.x,
      startY: pt.y,
      origShape: { ...shape },
      handle
    }, e)
  }, [getSVGPoint, startDrag])

  // ── Click on background to deselect ────────────────

  const handleBackgroundClick = useCallback((e: React.MouseEvent) => {
    if (ignoreNextClickRef.current) {
      ignoreNextClickRef.current = false
      return
    }
    // Only deselect if both mousedown and click happened directly on the SVG background.
    // This prevents deselecting when clicking a shape's thin stroke (mousedown), which renders the thick invisible
    // hit area under the mouse, causing the browser's synthesized click event to target the common parent (SVG).
    if (e.target === svgRef.current && lastMouseDownTargetRef.current === svgRef.current && !drawingInProgress) {
      if (drawingMode === 'marquee-select') {
        // Don't deselect on background click in marquee mode — only the drag gesture matters
        return
      }
      if (!drawingMode) {
        setSelectedShapeId(null)
        clearMultiSelect()
        setEditingShapeId(null)
      }
    }
  }, [drawingMode, drawingInProgress, setSelectedShapeId, clearMultiSelect])

  // ── Double-click on textbox to enter editing ──────

  const handleTextboxDoubleClick = useCallback((e: React.MouseEvent, shape: DecorationShape) => {
    if (panMode || drawingMode) return
    if (shape.type !== 'textbox' && shape.type !== 'textbox-auto') return
    e.preventDefault()
    e.stopPropagation()
    if (hasBindingTokens(shape.text)) {
      toast.info("This text is bound to dynamic data. Click Unbind to edit freely.")
      return
    }
    setEditingShapeId(shape.id)
  }, [panMode, drawingMode])

  // ── Save editing content back to shape ────────────

  const handleEditingSave = useCallback(() => {
    if (!editingShapeId || !editRef.current) return
    let html = editRef.current.innerHTML || ''

    // Clean up trailing browser-inserted break tags safely without breaking intended blank lines
    // We only remove a trailing <br> if it's the very last thing, as browsers inject them for caret positioning
    if (html.endsWith('<br>')) { html = html.slice(0, -4) }

    // Also remove empty <p></p> or <div></div> that might have sneaked in
    html = html.replace(/<p>(\s|&nbsp;|<br>)*<\/p>$/, '')
    html = html.replace(/<div>(\s|&nbsp;|<br>)*<\/div>$/, '')

    // Delete the shape entirely if completely empty instead of leaving an invisible box
    if (!html.trim() && !html.includes('<img')) {
      useDecorationStore.getState().removeShape(editingShapeId)
    } else {
      updateShape(editingShapeId, { text: sanitizeHTML(html) })
    }
    setEditingShapeId(null)
  }, [editingShapeId, updateShape])

  // Focus the contentEditable and attach resize measurement
  useEffect(() => {
    if (editingShapeId && editRef.current) {
      const storeState = useDecorationStore.getState()
      const shape = storeState.shapes.find(s => s.id === editingShapeId)

      if (shape) {
        editRef.current.innerHTML = sanitizeHTML(shape.text || '')
      }

      editRef.current.focus()
      // Place cursor at end
      const range = document.createRange()
      range.selectNodeContents(editRef.current)
      range.collapse(false)
      const sel = window.getSelection()
      sel?.removeAllRanges()
      sel?.addRange(range)

      // Observe the editing div to update the shape's bounds automatically
      // We do this so the selection bounding box matches the typed text dynamically.
      let observer: ResizeObserver | null = null;
      if (shape && shape.autoSize) {
        observer = new ResizeObserver((entries) => {
          for (let entry of entries) {
            const el = entry.target as HTMLDivElement
            // offsetWidth/Height reflect the layout size accurately.
            // deco-edit-zone has 4px padding (8px total) and 2px border (4px total) = 12px total extra size
            // We want the saved shape to INCLUDE 8px padding so the visual text is padded inside the rect!
            // Therefore, we only subtract the 4px border.
            const newW = Math.max(0, el.offsetWidth - 4)
            const newH = Math.max(0, el.offsetHeight - 4)

            const currentShape = useDecorationStore.getState().shapes.find(s => s.id === editingShapeId)
            if (currentShape && (Math.abs(currentShape.width - newW) > 1 || Math.abs(currentShape.height - newH) > 1)) {
              useDecorationStore.getState().updateShape(editingShapeId, { width: newW, height: newH }, true)
            }
          }
        })
        observer.observe(editRef.current)
      }

      return () => {
        if (observer) observer.disconnect()
      }
    }
  }, [editingShapeId]) // Removed 'shapes' from deps to prevent cursor resetting on every keystroke!

  // ── Track cursor position for "A" preview ─────────

  const handleCursorTrack = useCallback((e: React.MouseEvent) => {
    if (drawingMode === 'textbox-auto' && !drawingInProgress) {
      const pt = getSVGPoint(e as any)
      if (pt) setCursorPos(pt)
    } else {
      if (cursorPos) setCursorPos(null)
    }
  }, [drawingMode, drawingInProgress, getSVGPoint, cursorPos])

  // ── Global pointer up (catch releases outside SVG) ──
  const handlePointerUpRef = useRef(handleCanvasPointerUp)
  handlePointerUpRef.current = handleCanvasPointerUp

  const globalUpRef = useRef<(e?: MouseEvent | TouchEvent) => void>(() => {})
  globalUpRef.current = (e?: MouseEvent | TouchEvent) => {
    if (gestureRef.current.drag) commitActiveDrag()
    if (marqueeState) {
      flushPendingMove()
      finalizeMarqueeSelection()
    }
    const activeDraw = drawingInProgressRef.current
    if (
      activeDraw &&
      activeDraw.mode !== 'polygon' &&
      activeDraw.mode !== 'connected-lines' &&
      activeDraw.mode !== 'bezier-line' &&
      activeDraw.mode !== 'bspline-curve' &&
      activeDraw.mode !== 'cloud-line'
    ) {
      handlePointerUpRef.current((e || { altKey: false }) as any)
    }
  }

  useEffect(() => {
    const handleGlobalUp = (e: MouseEvent | TouchEvent) => globalUpRef.current(e)
    window.addEventListener('mouseup', handleGlobalUp)
    window.addEventListener('touchend', handleGlobalUp)
    window.addEventListener('touchcancel', handleGlobalUp)
    return () => {
      window.removeEventListener('mouseup', handleGlobalUp)
      window.removeEventListener('touchend', handleGlobalUp)
      window.removeEventListener('touchcancel', handleGlobalUp)
    }
  }, [])

  // Active-gesture global listeners: uses non-passive touchmove so mobile browsers never
  // scroll/pull-to-refresh mid-drag, supports dragging behind-layer shapes & past SVG edges,
  // and cleanly hands off when a second finger touches down for pinch-to-zoom.
  const isActiveGesture = Boolean(dragState || marqueeState || drawingInProgress)
  useEffect(() => {
    if (!isActiveGesture) return
    const onWinMouseMove = (e: MouseEvent) => {
      throttledMoveRef.current(e as any)
    }
    const onWinTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== 1) {
        globalUpRef.current(e)
        return
      }
      e.preventDefault()
      throttledMoveRef.current(e as any)
    }
    window.addEventListener('mousemove', onWinMouseMove)
    window.addEventListener('touchmove', onWinTouchMove, { passive: false })
    return () => {
      window.removeEventListener('mousemove', onWinMouseMove)
      window.removeEventListener('touchmove', onWinTouchMove)
    }
  }, [isActiveGesture])

  const isResizingShape = dragState?.type === 'resize'
  useEffect(() => {
    if (!isResizingShape) return
    const onResizeKeyToggle = (e: KeyboardEvent) => {
      if (e.key === 'Alt') e.preventDefault()
      if (e.repeat) return
      if (e.key === 'Alt' || e.key === 'Shift' || e.key === 'Control') {
        const g = gestureRef.current
        if (g.hasMoved && g.lastPointer) {
          schedulePointerEvent(g.lastPointer.clientX, g.lastPointer.clientY, e.altKey, e.shiftKey, e.ctrlKey)
        }
      }
    }
    window.addEventListener('keydown', onResizeKeyToggle)
    window.addEventListener('keyup', onResizeKeyToggle)
    return () => {
      window.removeEventListener('keydown', onResizeKeyToggle)
      window.removeEventListener('keyup', onResizeKeyToggle)
    }
  }, [isResizingShape, schedulePointerEvent])

  // ── Escape key to cancel drawing ──────────────────

  useEffect(() => {
    if (readOnly) return

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      // Do not intercept keystrokes if the user is typing in an input, textarea, or contentEditable element.
      // E.g., when they are renaming a chart, or editing text within a template zone.
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target.isContentEditable) {
        return;
      }

      const state = useDecorationStore.getState()
      const hasShapeSelection = Boolean(state.selectedShapeId || state.selectedShapeIds.length > 0)

      // ── Undo / Redo ───────────────────────────────────
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
        if (state.activeMode === 'custom-format' && !hasShapeSelection) {
          return
        }
        if (state.canUndo()) {
          e.preventDefault()
          state.undoShapeAction()
        }
        return
      }

      if ((e.metaKey || e.ctrlKey) && ((e.shiftKey && e.key.toLowerCase() === 'z') || e.key.toLowerCase() === 'y')) {
        if (state.activeMode === 'custom-format' && !hasShapeSelection) {
          return
        }
        if (state.canRedo()) {
          e.preventDefault()
          state.redoShapeAction()
        }
        return
      }

      // ── Escape ────────────────────────────────────────
      if (e.key === 'Escape') {
        setDrawingInProgress(null)
        setMarqueeState(null)
        state.setDrawingMode(null)
        setNodeSnapGuide(null)
        clearGestureCache()
      }

      // ── Delete ────────────────────────────────────────
      if (e.key === 'Delete' || e.key === 'Backspace') {
        // Delete multi-selected shapes (guard locked shapes)
        if (state.selectedShapeIds.length > 0) {
          const unlockedIds = state.selectedShapeIds.filter(
            id => !state.shapes.find(s => s.id === id)?.locked
          )
          if (unlockedIds.length < state.selectedShapeIds.length) {
            toast.info('Object is locked — unlock before deleting')
          }
          if (unlockedIds.length > 0) {
            state.removeShapes(unlockedIds)
            if (unlockedIds.length === state.selectedShapeIds.length) {
              state.clearMultiSelect()
            } else {
              state.setSelectedShapeIds(state.selectedShapeIds.filter(id => !unlockedIds.includes(id)))
            }
          }
          return
        }
        // Delete single-selected shape (guard locked)
        if (state.selectedShapeId) {
          const targetShape = state.shapes.find(s => s.id === state.selectedShapeId)
          if (targetShape?.locked) {
            toast.info('Object is locked — unlock before deleting')
            return
          }
          state.removeShape(state.selectedShapeId)
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [readOnly, setDrawingInProgress, clearGestureCache])

  // Sync drawingMode -> clear drawingInProgress if cancelled externally
  useEffect(() => {
    if (!drawingMode) {
      setDrawingInProgress(null)
    }
  }, [drawingMode, setDrawingInProgress])

  useEffect(() => {
    if (selectedShapeIds.length <= 1) {
      setMultiContextMenu(null)
    }
  }, [selectedShapeIds.length])

  // ── Determine cursor ──────────────────────────────

  const getCursor = (): string => {
    if (panMode) return 'grab'
    if (marqueeState) return 'crosshair'
    if (drawingMode === 'marquee-select') return 'crosshair'
    if (drawingMode) return 'crosshair'
    if (dragState?.type === 'move') return 'move'
    if (dragState?.type === 'rotate') return ROTATE_CURSOR
    return 'default'
  }

  // ── Sort shapes by zIndex ─────────────────────────

  // Base sorted shapes: stays referentially stable during move drags so React.memo(ShapeSVG)
  // doesn't re-render or mutate <clipPath>/<image> attributes while translating via SVG transform.
  const baseSortedShapes = React.useMemo(() => {
    return [...shapes].filter(s => s.visible !== false).sort((a, b) => a.zIndex - b.zIndex)
  }, [shapes])

  const { behindChartShapes, behindLabelsShapes, behindTitleShapes, frontShapes } = React.useMemo(() => {
    const behindChart: DecorationShape[] = []
    const behindLabels: DecorationShape[] = []
    const behindTitle: DecorationShape[] = []
    const front: DecorationShape[] = []
    for (const s of baseSortedShapes) {
      const layer = getShapeLayer(s)
      if (layer === 'behind-chart') behindChart.push(s)
      else if (layer === 'behind-labels') behindLabels.push(s)
      else if (layer === 'behind-title') behindTitle.push(s)
      else front.push(s)
    }
    return {
      behindChartShapes: behindChart,
      behindLabelsShapes: behindLabels,
      behindTitleShapes: behindTitle,
      frontShapes: front,
    }
  }, [baseSortedShapes])

  // Merge drag state overrides for selection frame, handles, and non-move gestures
  const activeShapes = React.useMemo(() => {
    if (!dragState) return shapes
    if (dragState.type === 'move' && dragState.currentShapes) {
      return shapes.map(s => dragState.currentShapes![s.id] || s)
    }
    if (dragState.currentShape) {
      return shapes.map(s => s.id === dragState.shapeId ? dragState.currentShape! : s)
    }
    return shapes
  }, [shapes, dragState])

  const selectedShape = React.useMemo(() => {
    return activeShapes.find(s => s.id === selectedShapeId)
  }, [activeShapes, selectedShapeId])

  const renderShapeGroup = (baseShape: DecorationShape) => {
    const isMoving = dragState?.type === 'move' && (dragState.movingIds ? dragState.movingIds.has(baseShape.id) : dragState.shapeId === baseShape.id)
    const shape = (!isMoving && dragState && dragState.type !== 'move' && dragState.shapeId === baseShape.id && dragState.currentShape)
      ? dragState.currentShape
      : baseShape
    const isShapeSelected = selectedShapeId === shape.id || selectedShapeIds.includes(shape.id)

    return (
      <g
        key={shape.id}
        data-shape-id={shape.id}
        style={{
          opacity: shape.locked ? 0.8 : 1,
          pointerEvents: readOnly ? 'none' : 'auto', // Important: shapes catch clicks even if SVG doesn't
          touchAction: (!readOnly && !panMode && !drawingMode && !shape.locked && isShapeSelected) ? 'none' : undefined,
          cursor: readOnly ? 'default' : (panMode ? undefined : (drawingMode ? 'crosshair' : (shape.locked ? 'default' : (isShapeSelected && !externalMultiSelected ? 'move' : 'default'))))
        }}
        onMouseDown={!readOnly ? ((e) => handleShapePointerDown(e, shape)) : undefined}
        onTouchStart={!readOnly ? ((e) => handleShapePointerDown(e, shape)) : undefined}
        onMouseEnter={!readOnly ? (() => { if (!dragState && !panMode && !drawingMode && !isShapeSelected) setHoveredShapeId(shape.id) }) : undefined}
        onMouseLeave={!readOnly ? (() => { if (!dragState) setHoveredShapeId(prev => prev === null ? prev : null) }) : undefined}
        onClick={!readOnly ? ((e) => e.stopPropagation()) : undefined}
        onDoubleClick={!readOnly ? ((e) => {
          if (shape.groupId) {
            e.stopPropagation()
            latestSmartRef.current.onShapeDoubleClick?.(shape.id)
          }
          handleTextboxDoubleClick(e, shape)
        }) : undefined}
        onContextMenu={!readOnly ? ((e) => {
          const customHandler = latestSmartRef.current.onShapeContextMenu
          if (customHandler) {
            customHandler(shape, e)
            return
          }
          if (selectedShapeIds.length > 1 && selectedShapeIds.includes(shape.id)) {
            e.preventDefault()
            e.stopPropagation()
            setMultiContextMenu({ x: e.clientX, y: e.clientY })
          }
        }) : undefined}
      >
        <ShapeSVG shape={shape} readOnly={readOnly} blueprintMode={blueprintMode} />

        {/* Hover highlight — uses computed bounds */}
        {!readOnly && !panMode && !drawingMode && !dragState && hoveredShapeId === shape.id && !isShapeSelected && (() => {
          const hb = getShapeBounds(shape)
          const effectiveZoom = zoom < 1.0 ? Math.max(0.01, Math.sqrt(zoom)) : zoom
          return (
            <rect
              data-export-ignore="true"
              x={hb.x - 3 / effectiveZoom} y={hb.y - 3 / effectiveZoom}
              width={hb.width + 6 / effectiveZoom} height={hb.height + 6 / effectiveZoom}
              fill="none" stroke="#f59e0b" strokeWidth={2 / effectiveZoom} strokeDasharray={`${4 / effectiveZoom},${3 / effectiveZoom}`}
              rx={3 / effectiveZoom} pointerEvents="none" opacity={0.7}
            />
          )
        })()}
      </g>
    )
  }

  const frontSvgElement = (
    <svg
      ref={svgRef}
      data-deco-layer="front"
      className={`absolute inset-0 w-full h-full ${(!readOnly && drawingMode) ? 'outline-none focus:outline-none' : ''}`}
      viewBox={`0 0 ${containerWidth} ${containerHeight}`}
      style={{
        cursor: readOnly ? 'default' : getCursor(),
        // Exclusive Focus Mode: If a shape is selected, or we are drawing/dragging, 
        // the SVG catches ALL clicks and blocks the underlying format zones.
        pointerEvents: (!readOnly && !panMode && (drawingMode || dragState || marqueeState || editingShapeId || (!blueprintMode && (selectedShapeId || selectedShapeIds.length > 0)))) ? 'auto' : 'none',
        touchAction: (!readOnly && !panMode && (drawingMode || dragState || marqueeState)) ? 'none' : undefined,
        zIndex: DECORATION_LAYER_Z_INDEX['front']
      }}
      // These events will only fire on the SVG itself when drawingMode is true OR during drag
      onMouseDown={(!readOnly && (drawingMode || dragState || marqueeState)) ? (handleCanvasPointerDown as any) : undefined}
      onMouseDownCapture={!readOnly ? ((e) => { lastMouseDownTargetRef.current = e.target }) : undefined}
      onMouseMove={(!readOnly && !isActiveGesture && (drawingMode || cursorPos !== null)) ? ((e: any) => { if (drawingMode === 'textbox-auto' || cursorPos !== null) handleCursorTrack(e); handlePointerMoveThrottled(e) }) : undefined}
      onMouseUp={!readOnly ? (handleCanvasPointerUp as any) : undefined}
      onMouseLeave={!readOnly ? (() => { if (cursorPos !== null) setCursorPos(null) }) : undefined}
      onDoubleClick={(!readOnly && drawingMode) ? handleCanvasDoubleClick : undefined}
      onTouchStart={(!readOnly && (drawingMode || dragState || marqueeState)) ? (handleCanvasPointerDown as any) : undefined}
      onTouchEnd={!readOnly ? (handleCanvasPointerUp as any) : undefined}
      onClick={!readOnly ? handleBackgroundClick : undefined}
    >
      {/* Invisible background to catch deselection clicks when not drawing,
          placed behind shapes so it doesn't block them, but only active when NOT drawing
          so it doesn't intercept drawing clicks. 
          WAIT — we want Format Zones to be clickable when not drawing. 
          If we have this rect, it blocks Format Zones! 
          Instead, we rely on the FormatRenderer's background click handler to clear BOTH format selection AND decoration selection.
      */}

      {/* Anti-pixelation: Chrome bitmap-caches SVGs with only geometric shapes
          under CSS transform:scale(), but must render <text> at display resolution.
          This tiny invisible text forces Chrome to keep full-res rendering. */}
      <text x="0" y="0" fontSize="1" fill="rgba(0,0,0,0.01)" style={{ pointerEvents: 'none' }} aria-hidden="true">.</text>

      {/* Shapes (Front layer) */}
      {!readOnly && !dragState && selectedShapeIds.length > 1 && (() => {
        const selectedIdSet = new Set(selectedShapeIds)
        let gMinX = Infinity, gMinY = Infinity, gMaxX = -Infinity, gMaxY = -Infinity, count = 0
        for (const s of activeShapes) {
          if (!s.visible || !selectedIdSet.has(s.id)) continue
          const b = getShapeBounds(s)
          if (b.x < gMinX) gMinX = b.x
          if (b.y < gMinY) gMinY = b.y
          if (b.x + b.width > gMaxX) gMaxX = b.x + b.width
          if (b.y + b.height > gMaxY) gMaxY = b.y + b.height
          count++
        }
        if (count < 2) return null
        return (
          <rect
            data-export-ignore="true"
            x={gMinX - 4}
            y={gMinY - 4}
            width={Math.max(1, gMaxX - gMinX + 8)}
            height={Math.max(1, gMaxY - gMinY + 8)}
            fill="transparent"
            pointerEvents={blueprintMode ? 'none' : 'auto'}
            onContextMenu={(e) => {
              e.preventDefault()
              e.stopPropagation()
              setMultiContextMenu({ x: e.clientX, y: e.clientY })
            }}
          />
        )
      })()}
      {frontShapes.map(renderShapeGroup)}

      {/* Multi-select highlights */}
      {!readOnly && (selectedShapeIds.length > 1 || (externalMultiSelected && selectedShapeIds.length >= 1)) && selectedShapeIds.map(sid => {
        const ms = activeShapes.find(s => s.id === sid)
        if (!ms || !ms.visible) return null
        const msb = getShapeBounds(ms)
        const msCx = msb.x + msb.width / 2
        const msCy = msb.y + msb.height / 2
        const effectiveZoom = zoom < 1.0 ? Math.max(0.01, Math.sqrt(zoom)) : zoom
        return (
          <g key={`multisel-${sid}`} data-move-follow={sid} data-export-ignore="true">
            <rect
              x={msb.x - 3 / effectiveZoom} y={msb.y - 3 / effectiveZoom}
              width={msb.width + 6 / effectiveZoom} height={msb.height + 6 / effectiveZoom}
              fill="none" stroke={externalMultiSelected ? '#f97316' : '#8b5cf6'} strokeWidth={1.5 / effectiveZoom} strokeDasharray={`${5 / effectiveZoom},${3 / effectiveZoom}`}
              rx={3 / effectiveZoom} pointerEvents="none"
              transform={ms.rotation ? `rotate(${ms.rotation} ${msCx} ${msCy})` : undefined}
            />
          </g>
        )
      })}

      {/* Selection UI */}
      {!readOnly && selectedShape && !externalMultiSelected && (() => {
        const sb = getShapeBounds(selectedShape)
        const isPointsShape = isPointsBased(selectedShape.type)
        const hasPointsUI = hasEditablePoints(selectedShape.type)
        const rotCx = sb.x + sb.width / 2
        const rotCy = sb.y - ROTATION_HANDLE_DISTANCE

        const cx = sb.x + sb.width / 2
        const cy = sb.y + sb.height / 2
        const rotation = selectedShape.rotation || 0

        // Global bounds of the shape including rotation
        const corners = [
          { x: sb.x, y: sb.y },
          { x: sb.x + sb.width, y: sb.y },
          { x: sb.x + sb.width, y: sb.y + sb.height },
          { x: sb.x, y: sb.y + sb.height }
        ]
        const rotatedCorners = corners.map(pt => rotatePoint(pt.x, pt.y, cx, cy, rotation))
        const globalMinY = Math.min(...rotatedCorners.map(pt => pt.y))
        const globalMaxY = Math.max(...rotatedCorners.map(pt => pt.y))

        // Include rotation handle in top/bottom extent
        const rotHandleRotated = rotatePoint(rotCx, rotCy, cx, cy, rotation)
        const topObjectY = Math.min(globalMinY, rotHandleRotated.y)
        const bottomObjectY = Math.max(globalMaxY, rotHandleRotated.y)

        const isTextbox = selectedShape.type === 'textbox' || selectedShape.type === 'textbox-auto'
        const isImage = selectedShape.type === 'deco-image'
        
        const effectiveZoom = Math.max(0.15, Math.min(3.0, zoom))
        
        // Define fixed screen sizes for the toolbars (these match the values inside DecorationToolbar.tsx)
        const screenToolbarWidth = isTextbox ? (editingShapeId === selectedShape.id ? 350 : 290) : (isImage ? 140 : 180)
        const screenToolbarHeight = isTextbox ? 80 : 38
        const screenGap = 10

        // Calculate positions in screen coordinates, then map back to SVG coordinates considering zoom scale
        const isBelow = (topObjectY * zoom - screenGap - screenToolbarHeight) < 10
        let yScreen = isBelow
          ? (bottomObjectY * zoom + screenGap)
          : (topObjectY * zoom - screenGap - screenToolbarHeight)
        const toolbarYPosition = yScreen / zoom

        let xScreen = cx * zoom - screenToolbarWidth / 2
        // Constrain to container boundaries in screen coordinates so toolbar never clips/overflows
        if (xScreen < 10) {
          xScreen = 10
        }
        if (xScreen + screenToolbarWidth > containerWidth * zoom - 10) {
          xScreen = Math.max(10, containerWidth * zoom - screenToolbarWidth - 10)
        }
        const toolbarXPosition = xScreen / zoom

        return (
          <g style={{ pointerEvents: 'auto' }} data-export-ignore="true">
            {/* ── Elements outside rotation ────────────────── */}
            {/* Toolbar — in blueprintMode (Custom Format), only shown while inline-editing text; Chart Editor keeps full bar. */}
            {!dragState && (!blueprintMode || editingShapeId === selectedShape.id) && (
              <DecorationToolbar
                shapeId={selectedShape.id}
                x={toolbarXPosition}
                y={toolbarYPosition}
                editingShapeId={editingShapeId}
                onStartEditing={(id) => {
                  const target = shapes.find(s => s.id === id)
                  if (target && hasBindingTokens(target.text)) {
                    toast.info("This text is bound to dynamic data. Click Unbind to edit freely.")
                    return
                  }
                  setEditingShapeId(id)
                }}
                zoom={effectiveZoom}
                containerWidth={containerWidth}
                placement={isBelow ? 'below' : 'above'}
                blueprintMode={blueprintMode}
              />
            )}

            {/* ── Transformed Selection Frame (outer group translates imperatively on move without clobbering rotation) ── */}
            <g data-move-follow={selectedShape.id}>
            <g transform={`rotate(${selectedShape.rotation || 0} ${sb.x + sb.width / 2} ${sb.y + sb.height / 2})`}>
              {/* Invisible drag-hit area over the entire shape bounds */}
              {!selectedShape.locked && (
                <rect
                  x={sb.x} y={sb.y}
                  width={sb.width} height={sb.height}
                  fill="transparent"
                  style={{ cursor: 'move', pointerEvents: 'auto', touchAction: 'none' }}
                  onMouseDown={(e) => handleShapePointerDown(e, selectedShape)}
                  onTouchStart={(e) => handleShapePointerDown(e, selectedShape)}
                  onDoubleClick={(e) => handleTextboxDoubleClick(e, selectedShape)}
                />
              )}

              {/* Selection border */}
              <rect
                x={sb.x - 3 / effectiveZoom} y={sb.y - 3 / effectiveZoom}
                width={sb.width + 6 / effectiveZoom} height={sb.height + 6 / effectiveZoom}
                fill="none" stroke={selectedShape.locked ? "#f59e0b" : "#3b82f6"} strokeWidth={1.5 / effectiveZoom} strokeDasharray={`${5 / effectiveZoom},${3 / effectiveZoom}`}
                rx={3 / effectiveZoom} pointerEvents="none"
              />

              {/* Rotation handle — visual circle + larger transparent touch hit target */}
              {!selectedShape.locked && (
                <>
                  <line
                    x1={rotCx} y1={sb.y}
                    x2={rotCx} y2={rotCy + 5 / effectiveZoom}
                    stroke="#3b82f6" strokeWidth={1 / effectiveZoom}
                    pointerEvents="none"
                  />
                  <circle
                    cx={rotCx} cy={rotCy} r={5 / effectiveZoom}
                    fill="white"
                    stroke="#3b82f6" strokeWidth={1.5 / effectiveZoom}
                    pointerEvents="none"
                  />
                  <circle
                    cx={rotCx} cy={rotCy} r={14 / effectiveZoom}
                    fill="transparent"
                    style={{ cursor: ROTATE_CURSOR, touchAction: 'none' }}
                    onMouseDown={(e) => {
                      preventMouseDefault(e)
                      e.stopPropagation()
                      const rPt = getSVGPoint(e as any)
                      if (!rPt) return
                      startDrag({
                        type: 'rotate',
                        shapeId: selectedShape.id,
                        startX: rPt.x, startY: rPt.y,
                        origShape: { ...selectedShape }
                      })
                    }}
                    onTouchStart={(e) => {
                      if (e.touches.length > 1) return
                      e.stopPropagation()
                      const rPt = getSVGPoint(e as any)
                      if (!rPt) return
                      startDrag({
                        type: 'rotate',
                        shapeId: selectedShape.id,
                        startX: rPt.x, startY: rPt.y,
                        origShape: { ...selectedShape }
                      })
                    }}
                    onClick={(e) => e.stopPropagation()}
                  />
                </>
              )}

              {/* Resize handles — visual square + larger transparent touch hit target */}
              {!hasPointsUI && !selectedShape.locked && getHandlePositions(selectedShape).map(({ pos, x, y, cursor }) => {
                const handleSize = HANDLE_SIZE / effectiveZoom
                const hitSize = 20 / effectiveZoom
                return (
                  <g key={pos}>
                    <rect
                      x={x - handleSize / 2} y={y - handleSize / 2}
                      width={handleSize} height={handleSize}
                      fill="white" stroke="#3b82f6" strokeWidth={1.5 / effectiveZoom}
                      rx={2 / effectiveZoom}
                      pointerEvents="none"
                    />
                    <rect
                      x={x - hitSize / 2} y={y - hitSize / 2}
                      width={hitSize} height={hitSize}
                      fill="transparent"
                      style={{ cursor, touchAction: 'none' }}
                      onMouseDown={(e) => handleResizePointerDown(e, selectedShape, pos)}
                      onTouchStart={(e) => handleResizePointerDown(e, selectedShape, pos)}
                      onClick={(e) => e.stopPropagation()}
                    />
                  </g>
                )
              })}

              {/* Line/arrow/polygon: endpoint circle handles at each point */}
              {hasPointsUI && selectedShape.points && selectedShape.points.length >= 2 && !selectedShape.locked && (
                <>
                  {selectedShape.points.map((pt, idx) => (
                    <g key={`ep-${idx}`}>
                      <circle
                        cx={pt.x} cy={pt.y} r={6 / effectiveZoom}
                        fill="white" stroke="#3b82f6" strokeWidth={2 / effectiveZoom}
                        pointerEvents="none"
                      />
                      <circle
                        cx={pt.x} cy={pt.y} r={14 / effectiveZoom}
                        fill="transparent"
                        style={{ cursor: 'crosshair', touchAction: 'none' }}
                        onMouseDown={(e) => {
                          preventMouseDefault(e)
                          e.stopPropagation()
                          const ePt = getSVGPoint(e as any)
                          if (!ePt) return
                          startDrag({
                            type: 'endpoint',
                            shapeId: selectedShape.id,
                            startX: ePt.x, startY: ePt.y,
                            origShape: { ...selectedShape, points: [...selectedShape.points!] },
                            endpointIndex: idx
                          })
                        }}
                        onTouchStart={(e) => {
                          if (e.touches.length > 1) return
                          e.stopPropagation()
                          const ePt = getSVGPoint(e as any)
                          if (!ePt) return
                          startDrag({
                            type: 'endpoint',
                            shapeId: selectedShape.id,
                            startX: ePt.x, startY: ePt.y,
                            origShape: { ...selectedShape, points: [...selectedShape.points!] },
                            endpointIndex: idx
                          })
                        }}
                        onClick={(e) => e.stopPropagation()}
                      />
                    </g>
                  ))}
                </>
              )}
            </g>
            </g>
          </g>
        )
      })()}

      {/* Drawing preview */}
      {drawingInProgress && <DrawingPreview drawing={drawingInProgress} settings={globalShapeSettings} />}

      {/* Marquee selection rectangle */}
      {marqueeState && (() => {
        const mx = Math.min(marqueeState.startX, marqueeState.currentX)
        const my = Math.min(marqueeState.startY, marqueeState.currentY)
        const mw = Math.abs(marqueeState.currentX - marqueeState.startX)
        const mh = Math.abs(marqueeState.currentY - marqueeState.startY)
        return (
          <g pointerEvents="none" data-export-ignore="true">
            {/* Fill */}
            <rect
              x={mx} y={my} width={mw} height={mh}
              fill="rgba(139, 92, 246, 0.08)"
              stroke="#8b5cf6"
              strokeWidth={1.5}
              strokeDasharray="6,3"
              rx={2}
            />
            {/* Corner dots */}
            <circle cx={mx} cy={my} r={3} fill="#8b5cf6" />
            <circle cx={mx + mw} cy={my} r={3} fill="#8b5cf6" />
            <circle cx={mx} cy={my + mh} r={3} fill="#8b5cf6" />
            <circle cx={mx + mw} cy={my + mh} r={3} fill="#8b5cf6" />
          </g>
        )
      })()}

      {/* Snap Guides (imperatively updated via refs — zero React re-renders during drag) */}
      {!readOnly && (
        <>
          <line ref={snapLineXRef} data-export-ignore="true" x1={0} y1={0} x2={0} y2={containerHeight} stroke="#ec4899" strokeWidth={1} strokeDasharray="4,4" pointerEvents="none" opacity={0.6} style={{ display: 'none' }} />
          <line ref={snapLineYRef} data-export-ignore="true" x1={0} y1={0} x2={containerWidth} y2={0} stroke="#ec4899" strokeWidth={1} strokeDasharray="4,4" pointerEvents="none" opacity={0.6} style={{ display: 'none' }} />
        </>
      )}

      {/* Node Snap Guide Indicator */}
      {!readOnly && nodeSnapGuide && (
        <circle data-export-ignore="true" cx={nodeSnapGuide.x} cy={nodeSnapGuide.y} r={5} fill="#ec4899" opacity={0.6} pointerEvents="none" stroke="#fff" strokeWidth={1.5} />
      )}

      {/* "A" cursor preview for textbox-auto tool */}
      {!readOnly && drawingMode === 'textbox-auto' && !drawingInProgress && cursorPos && (
        <g style={{ pointerEvents: 'none' }} data-export-ignore="true">
          {/* Cursor line */}
          <line
            x1={cursorPos.x} y1={cursorPos.y - 18}
            x2={cursorPos.x} y2={cursorPos.y + 2}
            stroke="#ec4899" strokeWidth={1.5}
            opacity={0.9}
          />
          {/* "A" character showing text height */}
          <text
            x={cursorPos.x + 4}
            y={cursorPos.y}
            fontSize="18"
            fontFamily="Arial"
            fontWeight="bold"
            fill="#3b82f6"
            opacity={0.5}
          >A</text>
          {/* Height indicator */}
          <text
            x={cursorPos.x + 24}
            y={cursorPos.y}
            fontSize="9"
            fontFamily="Arial"
            fill="#64748b"
            opacity={0.6}
          >H: 14 pt</text>
        </g>
      )}

      {/* Inline contentEditable editing overlay for textboxes */}
      {!readOnly && editingShapeId && (() => {
        const editShape = shapes.find(s => s.id === editingShapeId)
        if (!editShape) return null
        if (editShape.type !== 'textbox' && editShape.type !== 'textbox-auto') return null
        const isAutoSized = editShape.autoSize && editShape.type === 'textbox-auto'
        const ex = editShape.x
        const ey = editShape.y
        const fSize = editShape.fontSize || 14
        return (
          <foreignObject
            x={ex - 2}
            y={ey - 2}
            width={isAutoSized ? 2000 : Math.max(0, editShape.width + 4)}
            height={isAutoSized ? 2000 : Math.max(0, editShape.height + 4)}
            style={{ overflow: 'visible', zIndex: 50 }}
          >
            <div
              ref={editRef}
              className="deco-edit-zone"
              contentEditable
              suppressContentEditableWarning
              style={{
                width: isAutoSized ? 'max-content' : '100%',
                minWidth: isAutoSized ? '6px' : undefined,
                height: isAutoSized ? 'auto' : '100%',
                display: isAutoSized ? 'inline-block' : 'block',
                fontSize: `${fSize}px`,
                fontFamily: editShape.fontFamily || 'Arial',
                fontWeight: editShape.fontWeight || 'normal',
                fontStyle: editShape.fontStyle || 'normal',
                textDecoration: editShape.textDecoration || 'none',
                textTransform: (editShape.textTransform || 'none') as any,
                letterSpacing: typeof editShape.letterSpacing === 'number' && editShape.letterSpacing !== 0 ? `${editShape.letterSpacing}px` : undefined,
                textAlign: (editShape.textAlign || 'left') as any,
                color: editShape.textColor || '#1e293b',
                lineHeight: editShape.lineHeight ? `${editShape.lineHeight}` : '1.4',
                wordBreak: 'break-word' as const,
                whiteSpace: 'pre-wrap',
                outline: 'none',
                cursor: 'text',
                background: 'rgba(255,255,255,0.95)',
                border: '2px solid #3b82f6',
                borderRadius: '4px',
                padding: '4px',
                boxShadow: '0 0 0 2px rgba(59,130,246,0.15)',
              }}
              onInput={() => {
                if (!editRef.current) return
                updateShape(editingShapeId!, { text: editRef.current.innerHTML || '' })
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault()
                  handleEditingSave()
                }
                // Prevent deletion/backspace from removing the shape
                e.stopPropagation()
              }}
              onBlur={() => {
                handleEditingSave()
                useDecorationStore.getState().setSelectedShapeId(null)
              }}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
            />
          </foreignObject>
        )
      })()}
    </svg>
  )

  const renderLayerSvg = (layerShapes: DecorationShape[], layerName: 'behind-chart' | 'behind-labels' | 'behind-title') => {
    if (layerShapes.length === 0) return null
    return (
      <svg
        data-deco-layer={layerName}
        className="absolute inset-0 w-full h-full"
        viewBox={`0 0 ${containerWidth} ${containerHeight}`}
        style={{
          pointerEvents: 'none',
          zIndex: DECORATION_LAYER_Z_INDEX[layerName],
        }}
      >
        <text x="0" y="0" fontSize="1" fill="rgba(0,0,0,0.01)" style={{ pointerEvents: 'none' }} aria-hidden="true">.</text>
        {layerShapes.map(renderShapeGroup)}
      </svg>
    )
  }

  const wrappedFrontSvg = (!readOnly && drawingMode) ? (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        {frontSvgElement}
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem
          onClick={() => {
            setDrawingMode(null)
            setDrawingInProgress(null)
          }}
        >
          Unselect Tool
        </ContextMenuItem>
        <ContextMenuItem>
          Cancel
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  ) : frontSvgElement

  const layeredElements = (
    <>
      {renderLayerSvg(behindChartShapes, 'behind-chart')}
      {renderLayerSvg(behindLabelsShapes, 'behind-labels')}
      {renderLayerSvg(behindTitleShapes, 'behind-title')}
      {wrappedFrontSvg}
      {!readOnly && multiContextMenu && selectedShapeIds.length > 1 && (() => {
        const selectedShapesList = activeShapes.filter(s => selectedShapeIds.includes(s.id))
        const allLocked = selectedShapesList.length > 0 && selectedShapesList.every(s => s.locked)
        return (
          <MultiSelectContextMenu
            x={multiContextMenu.x}
            y={multiContextMenu.y}
            headerLabel={`${selectedShapeIds.length} shapes`}
            isLocked={allLocked}
            deleteDisabled={allLocked}
            onToggleLock={() => useDecorationStore.getState().setShapesLocked(selectedShapeIds, !allLocked)}
            onHide={() => {
              const store = useDecorationStore.getState()
              store.setShapesVisible(selectedShapeIds, false)
              store.clearMultiSelect()
            }}
            onReorderLayer={(action) => applyShapeLayerOrder(useDecorationStore.getState(), selectedShapeIds, action)}
            onCopy={() => useDecorationStore.getState().duplicateShapes(selectedShapeIds)}
            onDelete={() => {
              const store = useDecorationStore.getState()
              const unlockedIds = selectedShapesList.filter(s => !s.locked).map(s => s.id)
              if (unlockedIds.length < selectedShapeIds.length) {
                toast.info('Locked items were kept — unlock before deleting')
              }
              if (unlockedIds.length > 0) {
                store.removeShapes(unlockedIds)
                if (unlockedIds.length === selectedShapeIds.length) {
                  store.clearMultiSelect()
                } else {
                  store.setSelectedShapeIds(selectedShapeIds.filter(id => !unlockedIds.includes(id)))
                }
              }
            }}
            onClose={() => setMultiContextMenu(null)}
          />
        )
      })()}
    </>
  )

  if (propBindingContext !== undefined) {
    return (
      <BindingContextProvider value={propBindingContext}>
        {layeredElements}
      </BindingContextProvider>
    )
  }

  return layeredElements
})
