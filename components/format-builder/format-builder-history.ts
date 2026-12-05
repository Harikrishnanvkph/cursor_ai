import type { FormatColorPalette, FormatDimensions, FormatGroup, FormatZone } from '@/lib/format-types'
import type { DecorationShape } from '@/lib/stores/decoration-store'
import { isAspectLockedImageShape } from '@/lib/format-image-shapes'

export interface ZoneHistorySnapshot {
  zones: FormatZone[]
  dimensions: FormatDimensions
  colorPalette: FormatColorPalette
  groups?: FormatGroup[]
}

export interface HistoryStack<T> {
  past: T[]
  future: T[]
  lastKey: string | null
  lastAt: number
}

export function createHistoryStack<T>(): HistoryStack<T> {
  return {
    past: [],
    future: [],
    lastKey: null,
    lastAt: 0,
  }
}

export function cloneHistoryValue<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

export function pushSnapshot<T>(
  stack: HistoryStack<T>,
  snapshot: T,
  maxSteps = 30
): HistoryStack<T> {
  const cloned = cloneHistoryValue(snapshot)
  const nextPast = [...stack.past, cloned]
  if (nextPast.length > maxSteps) {
    nextPast.splice(0, nextPast.length - maxSteps)
  }
  return {
    past: nextPast,
    future: [],
    lastKey: null,
    lastAt: 0,
  }
}

export function pushCoalescedSnapshot<T>(
  stack: HistoryStack<T>,
  snapshot: T,
  coalesceKey: string,
  now: number,
  windowMs = 400,
  maxSteps = 30
): HistoryStack<T> {
  if (
    stack.lastKey === coalesceKey &&
    now - stack.lastAt < windowMs &&
    stack.past.length > 0
  ) {
    return {
      ...stack,
      future: [],
      lastAt: now,
    }
  }
  const cloned = cloneHistoryValue(snapshot)
  const nextPast = [...stack.past, cloned]
  if (nextPast.length > maxSteps) {
    nextPast.splice(0, nextPast.length - maxSteps)
  }
  return {
    past: nextPast,
    future: [],
    lastKey: coalesceKey,
    lastAt: now,
  }
}

export function undoStack<T>(
  stack: HistoryStack<T>,
  current: T
): { stack: HistoryStack<T>; snapshot: T | null } {
  if (stack.past.length === 0) {
    return { stack, snapshot: null }
  }
  const nextPast = stack.past.slice(0, -1)
  const restored = stack.past[stack.past.length - 1]
  return {
    stack: {
      past: nextPast,
      future: [cloneHistoryValue(current), ...stack.future],
      lastKey: null,
      lastAt: 0,
    },
    snapshot: cloneHistoryValue(restored),
  }
}

export function redoStack<T>(
  stack: HistoryStack<T>,
  current: T
): { stack: HistoryStack<T>; snapshot: T | null } {
  if (stack.future.length === 0) {
    return { stack, snapshot: null }
  }
  const [restored, ...nextFuture] = stack.future
  return {
    stack: {
      past: [...stack.past, cloneHistoryValue(current)],
      future: nextFuture,
      lastKey: null,
      lastAt: 0,
    },
    snapshot: cloneHistoryValue(restored),
  }
}

export function collectZoneBlobUrls(zone: FormatZone): string[] {
  const urls: string[] = []
  const z = zone as any
  if (typeof z?.imageUrl === 'string' && z.imageUrl.startsWith('blob:')) {
    urls.push(z.imageUrl)
  }
  if (typeof z?.style?.imageUrl === 'string' && z.style.imageUrl.startsWith('blob:')) {
    urls.push(z.style.imageUrl)
  }
  return urls
}

export function clampZonesToDimensions(
  zones: FormatZone[],
  canvasWidth: number,
  canvasHeight: number
): FormatZone[] {
  return zones.map((zone) => {
    if (!zone.position) return zone
    const minW = zone.type === 'decoration' ? 1 : 20
    const minH = zone.type === 'decoration' ? 1 : 20
    let clampedW = Math.min(Math.max(minW, zone.position.width), Math.max(minW, canvasWidth))
    let clampedH = Math.min(Math.max(minH, zone.position.height), Math.max(minH, canvasHeight))
    if (zone.type === 'image' && isAspectLockedImageShape((zone as any).style?.shape)) {
      const side = Math.min(clampedW, clampedH)
      clampedW = side
      clampedH = side
    }
    const clampedX = Math.max(0, Math.min(zone.position.x, Math.max(0, canvasWidth - clampedW)))
    const clampedY = Math.max(0, Math.min(zone.position.y, Math.max(0, canvasHeight - clampedH)))

    if (
      clampedW === zone.position.width &&
      clampedH === zone.position.height &&
      clampedX === zone.position.x &&
      clampedY === zone.position.y
    ) {
      return zone
    }

    return {
      ...zone,
      position: {
        x: Math.round(clampedX),
        y: Math.round(clampedY),
        width: Math.round(clampedW),
        height: Math.round(clampedH),
      },
    }
  })
}

export function clampShapesToDimensions(
  shapes: DecorationShape[],
  canvasWidth: number,
  canvasHeight: number
): DecorationShape[] {
  return shapes.map((shape) => {
    const w = Math.min(Math.max(1, shape.width || 1), Math.max(1, canvasWidth))
    const h = Math.min(Math.max(1, shape.height || 1), Math.max(1, canvasHeight))
    const x = Math.max(0, Math.min(shape.x || 0, Math.max(0, canvasWidth - w)))
    const y = Math.max(0, Math.min(shape.y || 0, Math.max(0, canvasHeight - h)))

    let nextPoints = shape.points
    if (Array.isArray(shape.points) && shape.points.length > 0) {
      nextPoints = shape.points.map((pt) => ({
        x: Math.max(0, Math.min(pt.x, canvasWidth)),
        y: Math.max(0, Math.min(pt.y, canvasHeight)),
      }))
    }

    return {
      ...shape,
      x: Math.round(x),
      y: Math.round(y),
      width: Math.round(w),
      height: Math.round(h),
      ...(nextPoints ? { points: nextPoints } : {}),
    }
  })
}
