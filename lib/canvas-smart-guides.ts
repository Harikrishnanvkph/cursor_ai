import { magneticSnap } from './format-image-shapes'

export interface SnapRect {
  x: number
  y: number
  width: number
  height: number
}

export interface SnapSourceItem extends SnapRect {
  id: string
  kind?: 'zone' | 'shape'
}

export interface CustomGuideLine {
  id: string
  axis: 'x' | 'y'
  pos: number
}

export type AlignmentSource = 'item' | 'canvas' | 'guide' | 'spacing'

export interface GuideLineSegment {
  axis: 'x' | 'y'
  pos: number
  start: number
  end: number
  source: AlignmentSource
}

export interface SpacingGuideSegment {
  axis: 'x' | 'y'
  crossPos: number
  intervals: Array<{ start: number; end: number }>
  gap: number
}

export interface DistanceGuideSegment {
  axis: 'x' | 'y'
  crossPos: number
  start: number
  end: number
  distance: number
}

export interface SmartGuideRenderState {
  lines: GuideLineSegment[]
  spacingGuides: SpacingGuideSegment[]
  distanceGuides: DistanceGuideSegment[]
}

export const EMPTY_SMART_GUIDES: SmartGuideRenderState = {
  lines: [],
  spacingGuides: [],
  distanceGuides: [],
}

interface SnapStop {
  value: number
  spanMin: number
  spanMax: number
  source: AlignmentSource
}

export interface SnapIndex {
  xStops: SnapStop[]
  yStops: SnapStop[]
  xRects: SnapSourceItem[]
  yRects: SnapSourceItem[]
  bounds: { width: number; height: number }
}

const SOURCE_PRIORITY: Record<AlignmentSource, number> = { guide: 0, canvas: 1, item: 2, spacing: 3 }

/** Screen-consistent snap threshold (~6 CSS px converted to canvas px, clamped to [3, 10]). */
export function computeAdaptiveSnapThreshold(scale: number): number {
  return Math.min(10, Math.max(3, 6 / Math.max(0.25, scale || 1)))
}

function lowerBound(stops: readonly SnapStop[], target: number): number {
  let lo = 0
  let hi = stops.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (stops[mid].value < target) lo = mid + 1
    else hi = mid
  }
  return lo
}

function clampRectToBounds(r: SnapRect, bounds: { width: number; height: number }, minW = 1, minH = 1): SnapRect {
  const width = Math.max(minW, Math.round(r.width))
  const height = Math.max(minH, Math.round(r.height))
  return {
    x: Math.max(0, Math.min(bounds.width - Math.min(width, bounds.width), Math.round(r.x))),
    y: Math.max(0, Math.min(bounds.height - Math.min(height, bounds.height), Math.round(r.y))),
    width,
    height,
  }
}

/**
 * Builds a per-gesture sorted 1D spatial index across sibling zones, decoration shapes,
 * canvas center/bounds, and user ruler guides (with zero combinatorial spacing pre-expansion).
 */
export function buildSnapIndex(params: {
  items: readonly SnapSourceItem[]
  activeIds?: ReadonlySet<string>
  bounds: { width: number; height: number }
  customGuides?: readonly CustomGuideLine[]
}): SnapIndex {
  const { items, activeIds, bounds, customGuides } = params
  const filtered: SnapSourceItem[] = []
  for (let i = 0; i < items.length; i++) {
    const it = items[i]
    if (it && it.width > 0 && it.height > 0 && !activeIds?.has(it.id)) filtered.push(it)
  }

  const xStops: SnapStop[] = [
    { value: 0, spanMin: 0, spanMax: bounds.height, source: 'canvas' },
    { value: bounds.width / 2, spanMin: 0, spanMax: bounds.height, source: 'canvas' },
    { value: bounds.width, spanMin: 0, spanMax: bounds.height, source: 'canvas' },
  ]
  const yStops: SnapStop[] = [
    { value: 0, spanMin: 0, spanMax: bounds.width, source: 'canvas' },
    { value: bounds.height / 2, spanMin: 0, spanMax: bounds.width, source: 'canvas' },
    { value: bounds.height, spanMin: 0, spanMax: bounds.width, source: 'canvas' },
  ]

  if (customGuides) {
    for (const g of customGuides) {
      if (g.axis === 'x') xStops.push({ value: g.pos, spanMin: 0, spanMax: bounds.height, source: 'guide' })
      else yStops.push({ value: g.pos, spanMin: 0, spanMax: bounds.width, source: 'guide' })
    }
  }

  for (const it of filtered) {
    const x2 = it.x + it.width
    const y2 = it.y + it.height
    xStops.push(
      { value: it.x, spanMin: it.y, spanMax: y2, source: 'item' },
      { value: it.x + it.width / 2, spanMin: it.y, spanMax: y2, source: 'item' },
      { value: x2, spanMin: it.y, spanMax: y2, source: 'item' }
    )
    yStops.push(
      { value: it.y, spanMin: it.x, spanMax: x2, source: 'item' },
      { value: it.y + it.height / 2, spanMin: it.x, spanMax: x2, source: 'item' },
      { value: y2, spanMin: it.x, spanMax: x2, source: 'item' }
    )
  }

  xStops.sort((a, b) => a.value - b.value)
  yStops.sort((a, b) => a.value - b.value)

  return {
    xStops,
    yStops,
    xRects: [...filtered].sort((a, b) => a.x - b.x),
    yRects: [...filtered].sort((a, b) => a.y - b.y),
    bounds,
  }
}

function findBestStop(
  candidates: readonly number[],
  stops: readonly SnapStop[],
  threshold: number
): { value: number; delta: number; dist: number; source: AlignmentSource } | null {
  let best: { value: number; delta: number; dist: number; source: AlignmentSource } | null = null
  for (let c = 0; c < candidates.length; c++) {
    const pos = candidates[c]
    for (let i = lowerBound(stops, pos - threshold); i < stops.length; i++) {
      const stop = stops[i]
      if (stop.value > pos + threshold) break
      const dist = Math.abs(stop.value - pos)
      if (!best || dist < best.dist - 0.15 || (Math.abs(dist - best.dist) <= 0.15 && SOURCE_PRIORITY[stop.source] < SOURCE_PRIORITY[best.source])) {
        best = { value: stop.value, delta: stop.value - pos, dist, source: stop.source }
      }
    }
  }
  return best
}

function axisSpan(r: SnapSourceItem, axis: 'x' | 'y') {
  return axis === 'x'
    ? { s: r.x, e: r.x + r.width, cs: r.y, ce: r.y + r.height }
    : { s: r.y, e: r.y + r.height, cs: r.x, ce: r.x + r.width }
}

/**
 * Finds immediate orthogonally-overlapping neighbors on `axis` to detect equal spacing
 * ([prev2]--[prev1]--[Active], [Active]--[next1]--[next2], [prev1]--[Active]--[next1])
 * and nearest-sibling distance readouts in one O(N) scan with zero precomputed metadata bloat.
 */
function findAxisSpacingAndDistance(
  activeStart: number,
  activeSize: number,
  crossMin: number,
  crossMax: number,
  sortedRects: readonly SnapSourceItem[],
  axis: 'x' | 'y',
  threshold: number
): {
  spacingSnap: { targetStart: number; dist: number; buildGuide: (snappedStart: number) => SpacingGuideSegment | null } | null
  distanceFn: (snappedStart: number) => DistanceGuideSegment | null
} {
  let prev1: SnapSourceItem | null = null
  let prev2: SnapSourceItem | null = null
  let next1: SnapSourceItem | null = null
  let next2: SnapSourceItem | null = null
  const activeEnd = activeStart + activeSize

  for (let i = 0; i < sortedRects.length; i++) {
    const it = sortedRects[i]
    const sp = axisSpan(it, axis)
    if (Math.min(crossMax, sp.ce) + 12 <= Math.max(crossMin, sp.cs)) continue
    if (sp.e <= activeStart + threshold) {
      prev2 = prev1
      prev1 = it
    } else if (sp.s >= activeEnd - threshold) {
      if (!next1) next1 = it
      else { next2 = it; break }
    }
  }

  let spacingSnap: { targetStart: number; dist: number; buildGuide: (snappedStart: number) => SpacingGuideSegment | null } | null = null
  const consider = (targetStart: number, buildGuide: (s: number) => SpacingGuideSegment | null) => {
    const dist = Math.abs(targetStart - activeStart)
    if (dist <= threshold && (!spacingSnap || dist < spacingSnap.dist)) {
      spacingSnap = { targetStart, dist, buildGuide }
    }
  }

  const bandMid = (items: SnapSourceItem[]) => {
    let min = crossMin, max = crossMax
    for (const it of items) {
      const sp = axisSpan(it, axis)
      min = Math.max(min, sp.cs)
      max = Math.min(max, sp.ce)
    }
    return Math.round((Math.min(min, max) + Math.max(min, max)) / 2)
  }

  if (prev1 && prev2) {
    const p1 = axisSpan(prev1, axis), p2 = axisSpan(prev2, axis)
    const gap = Math.round(p1.s - p2.e)
    if (gap >= 2) {
      consider(p1.e + gap, (s) => {
        const g = Math.round(s - p1.e)
        return g >= 2 ? { axis, crossPos: bandMid([prev1, prev2]), gap: g, intervals: [{ start: p2.e, end: p1.s }, { start: p1.e, end: s }] } : null
      })
    }
  }
  if (next1 && next2) {
    const n1 = axisSpan(next1, axis), n2 = axisSpan(next2, axis)
    const gap = Math.round(n2.s - n1.e)
    if (gap >= 2) {
      consider(n1.s - gap - activeSize, (s) => {
        const end = s + activeSize
        const g = Math.round(n1.s - end)
        return g >= 2 ? { axis, crossPos: bandMid([next1, next2]), gap: g, intervals: [{ start: end, end: n1.s }, { start: n1.e, end: n2.s }] } : null
      })
    }
  }
  if (prev1 && next1) {
    const p1 = axisSpan(prev1, axis), n1 = axisSpan(next1, axis)
    const freeSpace = n1.s - p1.e - activeSize
    if (freeSpace >= 4) {
      const midTarget = p1.e + freeSpace / 2
      consider(midTarget, (s) => {
        const gL = Math.round(s - p1.e), gR = Math.round(n1.s - (s + activeSize))
        return gL >= 2 && Math.abs(gL - gR) <= 1
          ? { axis, crossPos: bandMid([prev1, next1]), gap: gL, intervals: [{ start: p1.e, end: s }, { start: s + activeSize, end: n1.s }] }
          : null
      })
    }
  }

  const distanceFn = (snappedStart: number): DistanceGuideSegment | null => {
    const snappedEnd = snappedStart + activeSize
    let best: DistanceGuideSegment | null = null
    for (const neighbor of [prev1, next1]) {
      if (!neighbor) continue
      const sp = axisSpan(neighbor, axis)
      const oy1 = Math.max(crossMin, sp.cs), oy2 = Math.min(crossMax, sp.ce)
      if (oy2 <= oy1) continue
      const start = sp.e <= snappedStart ? sp.e : snappedEnd
      const end = sp.e <= snappedStart ? snappedStart : sp.s
      const dist = Math.round(end - start)
      if (dist >= 4 && (!best || dist < best.distance)) {
        best = { axis, crossPos: Math.round((oy1 + oy2) / 2), start, end, distance: dist }
      }
    }
    return best
  }

  return { spacingSnap, distanceFn }
}

function collectAlignedLines(
  positions: readonly number[],
  stops: readonly SnapStop[],
  axis: 'x' | 'y',
  activeMin: number,
  activeMax: number,
  out: GuideLineSegment[]
): void {
  const seen = new Set<number>()
  for (const pos of positions) {
    const key = Math.round(pos * 10)
    if (seen.has(key)) continue

    let source: AlignmentSource | null = null
    let start = activeMin
    let end = activeMax
    let canonical = pos
    for (let i = lowerBound(stops, pos - 0.6); i < stops.length; i++) {
      const stop = stops[i]
      if (stop.value > pos + 0.6) break
      if (source === null || SOURCE_PRIORITY[stop.source] < SOURCE_PRIORITY[source]) {
        source = stop.source
        canonical = stop.value
      }
      start = Math.min(start, stop.spanMin)
      end = Math.max(end, stop.spanMax)
    }
    if (source !== null) {
      seen.add(key)
      out.push({ axis, pos: canonical, start: Math.max(0, start), end, source })
    }
  }
}

export interface SnapOptions {
  threshold: number
  gridSize: number
  altKey?: boolean
  smartEnabled?: boolean
  showDistance?: boolean
}

/** Snaps a moving rectangle against sibling items, canvas center/bounds, ruler guides, and equal gaps. */
export function snapMoveRect(
  proposed: SnapRect,
  index: SnapIndex,
  options: SnapOptions
): { rect: SnapRect; guides: SmartGuideRenderState } {
  const { bounds } = index
  const w = Math.max(1, Math.round(proposed.width))
  const h = Math.max(1, Math.round(proposed.height))

  if (options.altKey || options.smartEnabled === false) {
    const bypass = Boolean(options.altKey) || options.gridSize <= 0
    return {
      rect: clampRectToBounds({
        x: bypass ? proposed.x : magneticSnap(proposed.x, options.gridSize, false),
        y: bypass ? proposed.y : magneticSnap(proposed.y, options.gridSize, false),
        width: w,
        height: h,
      }, bounds),
      guides: EMPTY_SMART_GUIDES,
    }
  }

  const xStop = findBestStop([proposed.x, proposed.x + w / 2, proposed.x + w], index.xStops, options.threshold)
  const yStop = findBestStop([proposed.y, proposed.y + h / 2, proposed.y + h], index.yStops, options.threshold)
  const xNeighbors = findAxisSpacingAndDistance(proposed.x, w, proposed.y, proposed.y + h, index.xRects, 'x', options.threshold)
  const yNeighbors = findAxisSpacingAndDistance(proposed.y, h, proposed.x, proposed.x + w, index.yRects, 'y', options.threshold)

  const useXSpacing = Boolean(xNeighbors.spacingSnap && (!xStop || xNeighbors.spacingSnap.dist < xStop.dist - 0.15))
  const useYSpacing = Boolean(yNeighbors.spacingSnap && (!yStop || yNeighbors.spacingSnap.dist < yStop.dist - 0.15))

  const rawX = useXSpacing
    ? xNeighbors.spacingSnap!.targetStart
    : xStop
      ? proposed.x + xStop.delta
      : (options.gridSize > 0 ? magneticSnap(proposed.x, options.gridSize, false) : proposed.x)
  const rawY = useYSpacing
    ? yNeighbors.spacingSnap!.targetStart
    : yStop
      ? proposed.y + yStop.delta
      : (options.gridSize > 0 ? magneticSnap(proposed.y, options.gridSize, false) : proposed.y)

  const finalRect = clampRectToBounds({ x: rawX, y: rawY, width: w, height: h }, bounds)
  const lines: GuideLineSegment[] = []
  const spacingGuides: SpacingGuideSegment[] = []
  const distanceGuides: DistanceGuideSegment[] = []

  collectAlignedLines([finalRect.x, finalRect.x + w / 2, finalRect.x + w], index.xStops, 'x', finalRect.y, finalRect.y + h, lines)
  collectAlignedLines([finalRect.y, finalRect.y + h / 2, finalRect.y + h], index.yStops, 'y', finalRect.x, finalRect.x + w, lines)

  const xSp = useXSpacing && Math.abs(finalRect.x - rawX) <= 1 ? xNeighbors.spacingSnap!.buildGuide(finalRect.x) : null
  const ySp = useYSpacing && Math.abs(finalRect.y - rawY) <= 1 ? yNeighbors.spacingSnap!.buildGuide(finalRect.y) : null
  if (xSp) spacingGuides.push(xSp)
  if (ySp) spacingGuides.push(ySp)

  if (options.showDistance !== false) {
    if (!xSp) {
      const dx = xNeighbors.distanceFn(finalRect.x)
      if (dx) distanceGuides.push(dx)
    }
    if (!ySp) {
      const dy = yNeighbors.distanceFn(finalRect.y)
      if (dy) distanceGuides.push(dy)
    }
  }

  return { rect: finalRect, guides: { lines, spacingGuides, distanceGuides } }
}

export interface ResizeSnapOptions extends SnapOptions {
  minWidth: number
  minHeight: number
  aspectRatio?: number
  centerExpand?: boolean
}

const symBound = (center: number, maxBound: number) =>
  Math.min(maxBound, 2 * Math.max(0, center), 2 * Math.max(0, maxBound - center))

function snapResizeAxis(
  start: number,
  size: number,
  hasMinHandle: boolean,
  hasMaxHandle: boolean,
  minSize: number,
  maxBound: number,
  stops: readonly SnapStop[],
  options: SnapOptions,
  centerExpand: boolean,
  skipSnap: boolean
): { start: number; size: number } {
  if (!hasMinHandle && !hasMaxHandle) {
    const s = Math.max(minSize, Math.min(maxBound, Math.round(size)))
    return { start: Math.max(0, Math.min(maxBound - s, Math.round(start))), size: s }
  }
  const fixedEnd = start + size
  if (centerExpand) {
    const center = start + size / 2
    let targetSize = size
    if (!skipSnap) {
      const match = findBestStop([start, fixedEnd], stops, options.threshold)
      if (match) {
        targetSize = 2 * Math.abs(match.value - center)
      } else if (options.gridSize > 0) {
        const snapped = magneticSnap(hasMinHandle ? start : fixedEnd, options.gridSize, false)
        targetSize = 2 * Math.abs(snapped - center)
      }
    }
    const finalSize = Math.max(minSize, Math.min(Math.max(minSize, symBound(center, maxBound)), Math.round(targetSize)))
    const finalStart = Math.max(0, Math.min(maxBound - finalSize, Math.round(center - finalSize / 2)))
    return { start: finalStart, size: finalSize }
  }
  if (hasMaxHandle) {
    const match = !skipSnap ? findBestStop([fixedEnd], stops, options.threshold) : null
    const rawEnd = match ? fixedEnd + match.delta : (!skipSnap && options.gridSize > 0 ? magneticSnap(fixedEnd, options.gridSize, false) : fixedEnd)
    const r = Math.max(0, Math.min(maxBound - minSize, Math.round(start)))
    return { start: r, size: Math.max(minSize, Math.min(maxBound - r, Math.round(rawEnd) - r)) }
  }
  const match = !skipSnap ? findBestStop([start], stops, options.threshold) : null
  const rawStart = match ? start + match.delta : (!skipSnap && options.gridSize > 0 ? magneticSnap(start, options.gridSize, false) : start)
  const fixed = Math.min(maxBound, Math.max(minSize, Math.round(fixedEnd)))
  const s = Math.max(0, Math.min(fixed - minSize, Math.round(rawStart)))
  return { start: s, size: fixed - s }
}

/** Snaps resized edges cleanly while keeping aspectRatio locked and optional center-anchor symmetric expansion. */
export function snapResizeRect(
  proposed: SnapRect,
  handle: string,
  index: SnapIndex,
  options: ResizeSnapOptions
): { rect: SnapRect; guides: SmartGuideRenderState } {
  const { bounds } = index
  const minW = Math.max(1, options.minWidth)
  const minH = Math.max(1, options.minHeight)
  const ratio = options.aspectRatio && options.aspectRatio > 0 ? options.aspectRatio : undefined
  const centerExpand = Boolean(options.centerExpand)
  const skipSnap = options.smartEnabled === false || (!centerExpand && Boolean(options.altKey))

  if (skipSnap && !centerExpand) {
    return { rect: clampRectToBounds(proposed, bounds, minW, minH), guides: EMPTY_SMART_GUIDES }
  }

  const hasW = handle.includes('w'), hasE = handle.includes('e')
  const hasN = handle.includes('n'), hasS = handle.includes('s')

  let finalRect: SnapRect
  if (ratio) {
    const fixedR = proposed.x + proposed.width
    const fixedB = proposed.y + proposed.height
    const cx = proposed.x + proposed.width / 2
    const cy = proposed.y + proposed.height / 2
    const xCands = centerExpand ? [proposed.x, fixedR] : [...(hasW ? [proposed.x] : []), ...(hasE ? [fixedR] : [])]
    const yCands = centerExpand ? [proposed.y, fixedB] : [...(hasN ? [proposed.y] : []), ...(hasS ? [fixedB] : [])]
    const xMatch = !skipSnap && xCands.length > 0 ? findBestStop(xCands, index.xStops, options.threshold) : null
    const yMatch = !skipSnap && yCands.length > 0 ? findBestStop(yCands, index.yStops, options.threshold) : null

    let nw = proposed.width, nh = proposed.height
    const xWins = xMatch && (!yMatch || (centerExpand
      ? (xMatch.dist < yMatch.dist - 0.15 || (Math.abs(xMatch.dist - yMatch.dist) <= 0.15 && SOURCE_PRIORITY[xMatch.source] <= SOURCE_PRIORITY[yMatch.source]))
      : xMatch.dist <= yMatch.dist))
    if (xWins) {
      nw = centerExpand
        ? 2 * Math.abs(xMatch.value - cx)
        : (hasW ? fixedR - Math.max(0, Math.min(fixedR - minW, xMatch.value)) : Math.max(minW, Math.min(bounds.width - proposed.x, xMatch.value - proposed.x)))
      nh = nw / ratio
    } else if (yMatch) {
      nh = centerExpand
        ? 2 * Math.abs(yMatch.value - cy)
        : (hasN ? fixedB - Math.max(0, Math.min(fixedB - minH, yMatch.value)) : Math.max(minH, Math.min(bounds.height - proposed.y, yMatch.value - proposed.y)))
      nw = nh * ratio
    }

    const maxW = centerExpand ? symBound(cx, bounds.width) : (hasW ? fixedR : bounds.width - proposed.x)
    const maxH = centerExpand ? symBound(cy, bounds.height) : (hasN ? fixedB : bounds.height - proposed.y)
    const minRW = Math.max(minW, minH * ratio)
    const maxRW = Math.max(minRW, Math.min(maxW, maxH * ratio))
    nw = Math.max(minRW, Math.min(maxRW, Math.round(nw)))
    nh = ratio === 1 ? nw : Math.max(minH, Math.round(nw / ratio))
    const rawX = centerExpand ? cx - nw / 2 : (hasW ? fixedR - nw : hasE ? proposed.x : proposed.x + (proposed.width - nw) / 2)
    const rawY = centerExpand ? cy - nh / 2 : (hasN ? fixedB - nh : hasS ? proposed.y : proposed.y + (proposed.height - nh) / 2)
    finalRect = {
      x: Math.max(0, Math.min(bounds.width - nw, Math.round(rawX))),
      y: Math.max(0, Math.min(bounds.height - nh, Math.round(rawY))),
      width: nw,
      height: nh,
    }
  } else {
    const rx = snapResizeAxis(proposed.x, proposed.width, hasW, hasE, minW, bounds.width, index.xStops, options, centerExpand, skipSnap)
    const ry = snapResizeAxis(proposed.y, proposed.height, hasN, hasS, minH, bounds.height, index.yStops, options, centerExpand, skipSnap)
    finalRect = { x: rx.start, y: ry.start, width: rx.size, height: ry.size }
  }

  if (skipSnap) {
    return { rect: finalRect, guides: EMPTY_SMART_GUIDES }
  }

  const lines: GuideLineSegment[] = []
  if (hasW || hasE || ratio) {
    collectAlignedLines(
      [...(hasW || ratio || centerExpand ? [finalRect.x] : []), ...(hasE || ratio || centerExpand ? [finalRect.x + finalRect.width] : [])],
      index.xStops, 'x', finalRect.y, finalRect.y + finalRect.height, lines
    )
  }
  if (hasN || hasS || ratio) {
    collectAlignedLines(
      [...(hasN || ratio || centerExpand ? [finalRect.y] : []), ...(hasS || ratio || centerExpand ? [finalRect.y + finalRect.height] : [])],
      index.yStops, 'y', finalRect.x, finalRect.x + finalRect.width, lines
    )
  }

  return { rect: finalRect, guides: { lines, spacingGuides: [], distanceGuides: [] } }
}

/** Visual axis-aligned bounds of a decoration shape without interactive hitbox padding. */
export function getShapeVisualSnapRect(shape: {
  id: string; x: number; y: number; width: number; height: number
  points?: ReadonlyArray<{ x: number; y: number }>
}): SnapSourceItem {
  if (shape.points && shape.points.length >= 2) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
    for (const p of shape.points) {
      if (p.x < minX) minX = p.x
      if (p.y < minY) minY = p.y
      if (p.x > maxX) maxX = p.x
      if (p.y > maxY) maxY = p.y
    }
    return { id: shape.id, x: minX, y: minY, width: Math.max(1, maxX - minX), height: Math.max(1, maxY - minY), kind: 'shape' }
  }
  return { id: shape.id, x: shape.x, y: shape.y, width: Math.max(1, shape.width), height: Math.max(1, shape.height), kind: 'shape' }
}

function sameList<T>(a: readonly T[], b: readonly T[], eq: (x: T, y: T) => boolean): boolean {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (!eq(a[i], b[i])) return false
  return true
}

export function areSmartGuidesEqual(a: SmartGuideRenderState, b: SmartGuideRenderState): boolean {
  if (a === b) return true
  return (
    sameList(a.lines, b.lines, (x, y) => x.axis === y.axis && x.pos === y.pos && x.start === y.start && x.end === y.end && x.source === y.source) &&
    sameList(a.distanceGuides, b.distanceGuides, (x, y) => x.axis === y.axis && x.crossPos === y.crossPos && x.start === y.start && x.end === y.end && x.distance === y.distance) &&
    sameList(a.spacingGuides, b.spacingGuides, (x, y) => x.axis === y.axis && x.crossPos === y.crossPos && x.gap === y.gap && sameList(x.intervals, y.intervals, (i1, i2) => i1.start === i2.start && i1.end === i2.end))
  )
}

export interface SmartGuideChannel {
  getSnapshot: () => SmartGuideRenderState
  subscribe: (listener: () => void) => () => void
  publish: (next: SmartGuideRenderState | null) => void
}

/** Isolated pub/sub channel so drag/resize updates only re-render `<SmartGuidesOverlay />`. */
export function createSmartGuideChannel(): SmartGuideChannel {
  let current: SmartGuideRenderState = EMPTY_SMART_GUIDES
  const listeners = new Set<() => void>()
  return {
    getSnapshot: () => current,
    subscribe: (fn) => {
      listeners.add(fn)
      return () => { listeners.delete(fn) }
    },
    publish: (next) => {
      const normalized = next && (next.lines.length || next.spacingGuides.length || next.distanceGuides.length) ? next : EMPTY_SMART_GUIDES
      if (areSmartGuidesEqual(current, normalized)) return
      current = normalized
      listeners.forEach(fn => fn())
    },
  }
}
