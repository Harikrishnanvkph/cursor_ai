import type { FormatDimensions, ImagePlaceholderShape } from './format-types'
import { BOX_SHADOW_CSS, type BoxShadowToken } from './format-text-fit'

export interface ImageShapeDefinition {
  id: ImagePlaceholderShape
  label: string
  shortLabel: string
  description: string
  aspectLocked: boolean
  usesCornerRadius: boolean
  kind: 'radius' | 'clip'
  clipPath?: string
  svgPoints?: string
  fixedBorderRadius?: string
  inlinePrimary?: boolean
}

export const IMAGE_SHAPE_DEFINITIONS: ImageShapeDefinition[] = [
  { id: 'rectangle', label: 'Rectangle', shortLabel: 'Rect', description: 'Free-size resizable rectangle', aspectLocked: false, usesCornerRadius: true, kind: 'radius', inlinePrimary: true },
  { id: 'square', label: 'Square', shortLabel: 'Square', description: 'Equal-sided 1:1 square', aspectLocked: true, usesCornerRadius: true, kind: 'radius', inlinePrimary: true },
  { id: 'circle', label: 'Circle', shortLabel: 'Circle', description: '1:1 circular frame', aspectLocked: true, usesCornerRadius: false, kind: 'radius', fixedBorderRadius: '50%', inlinePrimary: true },
  { id: 'ellipse', label: 'Oval', shortLabel: 'Oval', description: 'Free-size resizable oval', aspectLocked: false, usesCornerRadius: false, kind: 'radius', fixedBorderRadius: '50%', inlinePrimary: true },
  { id: 'arch', label: 'Arch', shortLabel: 'Arch', description: 'Dome-top editorial arch', aspectLocked: false, usesCornerRadius: false, kind: 'radius', fixedBorderRadius: '9999px 9999px 0 0' },
  { id: 'diamond', label: 'Diamond', shortLabel: 'Diamond', description: '4-point rotated diamond', aspectLocked: false, usesCornerRadius: false, kind: 'clip', clipPath: 'polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%)', svgPoints: '50,0 100,50 50,100 0,50' },
  { id: 'triangle', label: 'Triangle', shortLabel: 'Triangle', description: 'Adaptable triangle frame', aspectLocked: false, usesCornerRadius: false, kind: 'clip', clipPath: 'polygon(50% 0%, 100% 100%, 0% 100%)', svgPoints: '50,0 100,100 0,100' },
  { id: 'hexagon', label: 'Hexagon', shortLabel: 'Hex', description: '6-sided badge frame', aspectLocked: false, usesCornerRadius: false, kind: 'clip', clipPath: 'polygon(50% 0%, 100% 25%, 100% 75%, 50% 100%, 0% 75%, 0% 25%)', svgPoints: '50,0 100,25 100,75 50,100 0,75 0,25', inlinePrimary: true },
  { id: 'octagon', label: 'Octagon', shortLabel: 'Octagon', description: 'Chamfered 8-sided frame', aspectLocked: false, usesCornerRadius: false, kind: 'clip', clipPath: 'polygon(29% 0%, 71% 0%, 100% 29%, 100% 71%, 71% 100%, 29% 100%, 0% 71%, 0% 29%)', svgPoints: '29,0 71,0 100,29 100,71 71,100 29,100 0,71 0,29' },
  { id: 'star', label: 'Star', shortLabel: 'Star', description: '5-point star frame', aspectLocked: false, usesCornerRadius: false, kind: 'clip', clipPath: 'polygon(50% 0%, 62.4% 37.4%, 100% 38.2%, 70% 62.1%, 80.9% 100%, 50% 77.4%, 19.1% 100%, 30% 62.1%, 0% 38.2%, 37.6% 37.4%)', svgPoints: '50,0 62.4,37.4 100,38.2 70,62.1 80.9,100 50,77.4 19.1,100 30,62.1 0,38.2 37.6,37.4' },
]

const SHAPE_MAP = new Map<ImagePlaceholderShape, ImageShapeDefinition>(IMAGE_SHAPE_DEFINITIONS.map((d) => [d.id, d]))
const DROP_SHADOW_FILTER: Record<BoxShadowToken, string | undefined> = {
  none: undefined,
  sm: 'drop-shadow(0 2px 5px rgba(15, 23, 42, 0.24))',
  md: 'drop-shadow(0 6px 14px rgba(15, 23, 42, 0.34))',
  lg: 'drop-shadow(0 12px 24px rgba(15, 23, 42, 0.44))',
}

export const normalizeImageShape = (shape?: string | null): ImagePlaceholderShape =>
  shape && SHAPE_MAP.has(shape as ImagePlaceholderShape) ? (shape as ImagePlaceholderShape) : 'rectangle'

export const getImageShapeDefinition = (shape?: string | null): ImageShapeDefinition =>
  SHAPE_MAP.get(normalizeImageShape(shape)) || IMAGE_SHAPE_DEFINITIONS[0]

export const isAspectLockedImageShape = (shape?: string | null): boolean => getImageShapeDefinition(shape).aspectLocked
export const shapeUsesCornerRadius = (shape?: string | null): boolean => getImageShapeDefinition(shape).usesCornerRadius

export interface ImageShapeGeometry {
  shape: ImagePlaceholderShape
  def: ImageShapeDefinition
  kind: 'radius' | 'clip'
  borderRadiusCss?: string
  clipPathCss?: string
  svgPoints?: string
}

export function getImageShapeGeometry(shape?: string | null, borderRadiusPx?: number, scale = 1): ImageShapeGeometry {
  const def = getImageShapeDefinition(shape)
  if (def.kind === 'clip') return { shape: def.id, def, kind: 'clip', clipPathCss: def.clipPath, svgPoints: def.svgPoints }
  if (def.fixedBorderRadius) return { shape: def.id, def, kind: 'radius', borderRadiusCss: def.fixedBorderRadius }
  const r = typeof borderRadiusPx === 'number' && Number.isFinite(borderRadiusPx) && borderRadiusPx > 0 ? borderRadiusPx : 0
  return { shape: def.id, def, kind: 'radius', borderRadiusCss: r > 0 ? `${r * scale}px` : undefined }
}

export function getImageShapeCSS(geom: ImageShapeGeometry): { borderRadius?: string; clipPath?: string } {
  return geom.kind === 'clip'
    ? (geom.clipPathCss ? { clipPath: geom.clipPathCss } : {})
    : (geom.borderRadiusCss ? { borderRadius: geom.borderRadiusCss } : {})
}

export function getImageShapeShadowCSS(shape?: string | null, boxShadow?: BoxShadowToken): { boxShadow?: string; filter?: string } {
  if (!boxShadow || boxShadow === 'none') return {}
  return getImageShapeDefinition(shape).kind === 'clip'
    ? (DROP_SHADOW_FILTER[boxShadow] ? { filter: DROP_SHADOW_FILTER[boxShadow] } : {})
    : (BOX_SHADOW_CSS[boxShadow] ? { boxShadow: BOX_SHADOW_CSS[boxShadow] } : {})
}

export function getImageShapeDefaultRect(shape: ImagePlaceholderShape | undefined, dims: FormatDimensions) {
  const norm = normalizeImageShape(shape)
  const cw = Math.max(40, dims.width), ch = Math.max(40, dims.height), minDim = Math.min(cw, ch)
  if (norm === 'rectangle') {
    const xMargin = cw >= 240 ? 60 : Math.round(cw * 0.1)
    const h = Math.max(24, Math.round(ch * 0.35))
    return { x: xMargin, y: Math.max(0, Math.min(ch - h, Math.round(ch * 0.3))), width: Math.max(24, cw - xMargin * 2), height: h }
  }
  let w: number, h: number
  if (norm === 'arch') {
    w = Math.max(24, Math.min(300, Math.round(cw * 0.3), cw - 24))
    h = Math.max(24, Math.min(Math.round(w * 1.35), Math.round(ch * 0.5), ch - 24))
  } else if (norm === 'ellipse') {
    w = Math.max(24, Math.min(360, Math.round(cw * 0.42), cw - 24))
    h = Math.max(24, Math.min(240, Math.round(w * 0.65), ch - 24))
  } else {
    w = h = Math.max(24, Math.min(Math.max(Math.min(80, minDim - 16), Math.min(340, Math.round(minDim * 0.34), cw - 24, ch - 24)), cw, ch))
  }
  return { x: Math.max(0, Math.round((cw - w) / 2)), y: Math.max(0, Math.round((ch - h) / 2)), width: w, height: h }
}

export function computeAspectLockedRect(pos: { x: number; y: number; width: number; height: number }, dims: { width: number; height: number }) {
  const side = Math.max(20, Math.min(Math.max(20, Math.min(dims.width, dims.height)), Math.round(Math.min(pos.width, pos.height))))
  return {
    x: Math.max(0, Math.min(dims.width - side, Math.round(pos.x + pos.width / 2 - side / 2))),
    y: Math.max(0, Math.min(dims.height - side, Math.round(pos.y + pos.height / 2 - side / 2))),
    width: side,
    height: side,
  }
}

/** Magnetic grid snap: moves 1px smoothly between grid lines and gently snaps within a small threshold. */
export function magneticSnap(value: number, grid?: number, bypass = false): number {
  if (bypass || !grid || grid <= 0) return Math.round(value)
  const nearest = Math.round(value / grid) * grid
  const threshold = Math.min(3, Math.max(1, grid * 0.25))
  return Math.abs(value - nearest) <= threshold ? nearest : Math.round(value)
}

/** Minimum screen-pixel pointer movement before treating a press as a drag or resize instead of a click. */
export const POINTER_DRAG_THRESHOLD_PX = 5

export function hasExceededDragThreshold(
  startX: number,
  startY: number,
  currentX: number,
  currentY: number,
  thresholdPx = POINTER_DRAG_THRESHOLD_PX
): boolean {
  const dx = currentX - startX
  const dy = currentY - startY
  return dx * dx + dy * dy >= thresholdPx * thresholdPx
}

/** Smoothly resize a rect proportionally from any handle using pointer delta (dx, dy) without click-offset or axis-flip jumps. */
export function resizeRectWithAspect({
  handle, start, dx, dy, bounds, minW, minH, grid = 0, aspectRatio, bypassSnap = false,
  centerExpand = false,
}: {
  handle: string
  start: { x: number; y: number; width: number; height: number }
  dx: number; dy: number
  bounds?: { width: number; height: number }
  minW: number; minH: number; grid?: number; aspectRatio: number; bypassSnap?: boolean
  centerExpand?: boolean
}) {
  const ratio = aspectRatio > 0 ? aspectRatio : 1
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
  const right = start.x + start.width, bottom = start.y + start.height
  const cx = start.x + start.width / 2, cy = start.y + start.height / 2
  const effMinW = Math.max(minW, minH * ratio)
  const effMinH = effMinW / ratio
  const hasW = handle.includes('w'), hasE = handle.includes('e')
  const hasN = handle.includes('n'), hasS = handle.includes('s')
  const factor = centerExpand ? 2 : 1

  const boundMaxW = (edgeX: number, edgeY: number) => {
    if (!bounds) return Infinity
    const limX = centerExpand ? Math.min(2 * cx, 2 * (bounds.width - cx)) : edgeX
    const limY = centerExpand ? Math.min(2 * cy, 2 * (bounds.height - cy)) : edgeY
    return Math.max(effMinW, Math.min(Math.max(0, limX), Math.max(0, limY) * ratio))
  }

  const finishSize = (w: number, h: number, cornerLike = false) => {
    const rw = bounds ? Math.round(w) : w
    const rh = ratio === 1 ? rw : (bounds ? Math.round(h) : h)
    const rawX = centerExpand || (!cornerLike && !hasW && !hasE) ? cx - rw / 2 : (hasW ? right - rw : start.x)
    const rawY = centerExpand || (!cornerLike && !hasN && !hasS) ? cy - rh / 2 : (hasN ? bottom - rh : start.y)
    return {
      x: bounds ? clamp(Math.round(rawX), 0, Math.max(0, bounds.width - rw)) : rawX,
      y: bounds ? clamp(Math.round(rawY), 0, Math.max(0, bounds.height - rh)) : rawY,
      width: rw,
      height: rh,
    }
  }

  if ((hasE || hasW) && (hasN || hasS)) {
    const rawW = hasW ? start.width - factor * dx : start.width + factor * dx
    const rawH = hasN ? start.height - factor * dy : start.height + factor * dy
    // Continuous normalized average scale prevents sudden jumps when horizontal/vertical motion crosses
    const scaledW = start.width * (((rawW / Math.max(1, start.width)) + (rawH / Math.max(1, start.height))) / 2)
    const targetW = grid > 0 && !bypassSnap && ratio === 1 ? magneticSnap(scaledW, grid, bypassSnap) : scaledW
    const w = clamp(targetW, effMinW, boundMaxW(hasW ? right : bounds ? bounds.width - start.x : Infinity, hasN ? bottom : bounds ? bounds.height - start.y : Infinity))
    return finishSize(w, w / ratio, true)
  }
  if (hasE || hasW) {
    const rawW = hasW ? start.width - factor * dx : start.width + factor * dx
    const targetW = grid > 0 && !bypassSnap && ratio === 1 ? magneticSnap(rawW, grid, bypassSnap) : rawW
    const w = clamp(targetW, effMinW, boundMaxW(hasW ? right : bounds ? bounds.width - start.x : Infinity, bounds ? bounds.height : Infinity))
    return finishSize(w, w / ratio)
  }
  const rawH = hasN ? start.height - factor * dy : start.height + factor * dy
  const targetH = grid > 0 && !bypassSnap && ratio === 1 ? magneticSnap(rawH, grid, bypassSnap) : rawH
  const maxH = Math.max(effMinH, boundMaxW(bounds ? bounds.width : Infinity, hasN ? bottom : bounds ? bounds.height - start.y : Infinity) / ratio)
  const h = clamp(targetH, effMinH, maxH)
  return finishSize(h * ratio, h)
}

/** Resize an unconstrained rect along active handles, optionally centered around its original midpoint. */
export function resizeRectFree({
  handle, start, dx, dy, bounds, minW, minH, grid = 0, bypassSnap = false,
  centerExpand = false,
}: {
  handle: string
  start: { x: number; y: number; width: number; height: number }
  dx: number; dy: number
  bounds?: { width: number; height: number }
  minW: number; minH: number; grid?: number; bypassSnap?: boolean
  centerExpand?: boolean
}) {
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
  const solveAxis = (
    sStart: number,
    sSize: number,
    delta: number,
    hasMin: boolean,
    hasMax: boolean,
    minSize: number,
    boundMax?: number
  ): { pos: number; size: number } => {
    if (!hasMin && !hasMax) return { pos: sStart, size: sSize }
    const center = sStart + sSize / 2
    if (centerExpand) {
      let rawSize = sSize + 2 * (hasMin ? -delta : delta)
      if (grid > 0 && !bypassSnap) {
        const snapped = magneticSnap(hasMin ? center - rawSize / 2 : center + rawSize / 2, grid, false)
        rawSize = 2 * (hasMin ? center - snapped : snapped - center)
      }
      const symMax = boundMax != null ? Math.max(minSize, Math.min(boundMax, 2 * Math.max(0, center), 2 * Math.max(0, boundMax - center))) : Infinity
      const size = boundMax != null ? Math.round(clamp(rawSize, minSize, symMax)) : Math.max(minSize, rawSize)
      const pos = boundMax != null ? clamp(Math.round(center - size / 2), 0, Math.max(0, boundMax - size)) : center - size / 2
      return { pos, size }
    }
    const fixedEnd = sStart + sSize
    if (hasMax) {
      const snappedEnd = grid > 0 && !bypassSnap ? magneticSnap(fixedEnd + delta, grid, false) : fixedEnd + delta
      const end = boundMax != null ? Math.round(clamp(snappedEnd, sStart + minSize, boundMax)) : Math.max(sStart + minSize, snappedEnd)
      return { pos: sStart, size: end - sStart }
    }
    const snappedStart = grid > 0 && !bypassSnap ? magneticSnap(sStart + delta, grid, false) : sStart + delta
    const pos = boundMax != null ? Math.round(clamp(snappedStart, 0, fixedEnd - minSize)) : Math.min(fixedEnd - minSize, snappedStart)
    return { pos, size: fixedEnd - pos }
  }

  const rx = solveAxis(start.x, start.width, dx, handle.includes('w'), handle.includes('e'), minW, bounds?.width)
  const ry = solveAxis(start.y, start.height, dy, handle.includes('n'), handle.includes('s'), minH, bounds?.height)
  return { x: rx.pos, y: ry.pos, width: rx.size, height: ry.size }
}
