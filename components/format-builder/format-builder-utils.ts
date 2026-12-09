import {
  getZoneZIndex,
  type FormatSkeleton, type FormatZone, type ZoneType, type TextZoneRole,
  type StatZoneRole, type DecorationSubtype, type FormatCategory, type FormatGroup,
  type FormatColorPalette, type FormatDimensions, type ZonePosition,
  type ImageZoneStyle, type ImagePlaceholderShape, type ZoneLayerAction,
} from '@/lib/format-types'
export { getZoneZIndex, type ZoneLayerAction }
import { getImageShapeDefaultRect, normalizeImageShape } from '@/lib/format-image-shapes'
import {
  BarChart3, Type, Hash, Image, Shapes, ImageIcon
} from 'lucide-react'
import React from 'react'

// ==========================================
// ZONE VISUAL CONSTANTS
// ==========================================

export const ZONE_COLORS: Record<string, { bg: string; border: string; accent: string; label: string }> = {
  chart:      { bg: 'rgba(59, 130, 246, 0.08)',  border: '#3b82f6', accent: '#3b82f6', label: 'Chart' },
  text:       { bg: 'rgba(16, 185, 129, 0.08)',  border: '#10b981', accent: '#10b981', label: 'Text' },
  stat:       { bg: 'rgba(245, 158, 11, 0.08)',  border: '#f59e0b', accent: '#f59e0b', label: 'Stat' },
  background: { bg: 'rgba(139, 92, 246, 0.08)',  border: '#8b5cf6', accent: '#8b5cf6', label: 'BG' },
  decoration: { bg: 'rgba(236, 72, 153, 0.08)',  border: '#ec4899', accent: '#ec4899', label: 'Deco' },
  image:      { bg: 'rgba(6, 182, 212, 0.08)',   border: '#06b6d4', accent: '#06b6d4', label: 'Image' },
}

export const ZONE_ICONS: Record<string, React.ReactNode> = {
  chart: React.createElement(BarChart3, { className: 'w-3.5 h-3.5' }),
  text: React.createElement(Type, { className: 'w-3.5 h-3.5' }),
  stat: React.createElement(Hash, { className: 'w-3.5 h-3.5' }),
  background: React.createElement(Image, { className: 'w-3.5 h-3.5' }),
  decoration: React.createElement(Shapes, { className: 'w-3.5 h-3.5' }),
  image: React.createElement(ImageIcon, { className: 'w-3.5 h-3.5' }),
}

// ==========================================
// DIMENSION PRESETS
// ==========================================

export const DIMENSION_PRESETS = [
  { label: 'Instagram Post',      width: 1080, height: 1080, aspect: '1:1',     tag: 'IG Post' },
  { label: 'Instagram Portrait',   width: 1080, height: 1350, aspect: '4:5',     tag: '4:5' },
  { label: 'Story / Reels',        width: 1080, height: 1920, aspect: '9:16',    tag: 'Story' },
  { label: 'HD Report (Landscape)',width: 1920, height: 1080, aspect: '16:9',    tag: '16:9' },
  { label: 'Twitter / X Post',     width: 1200, height: 675,  aspect: '16:9',    tag: 'Twitter' },
  { label: 'LinkedIn Post',        width: 1200, height: 627,  aspect: '1.91:1',  tag: 'LinkedIn' },
  { label: 'A4 Portrait',          width: 794,  height: 1123, aspect: '1:√2',    tag: 'A4' },
] as const

// ==========================================
// CATEGORY OPTIONS
// ==========================================

export const CATEGORY_OPTIONS: { label: string; value: FormatCategory }[] = [
  { label: 'Infographic',  value: 'infographic' },
  { label: 'Social Media', value: 'social' },
  { label: 'Report',       value: 'report' },
  { label: 'Presentation', value: 'presentation' },
  { label: 'Template',     value: 'template' },
]

// ==========================================
// TEXT ROLES & STAT ROLES
// ==========================================

export const TEXT_ROLES: { label: string; value: TextZoneRole }[] = [
  { label: 'Title',    value: 'title' },
  { label: 'Subtitle', value: 'subtitle' },
  { label: 'Body',     value: 'body' },
  { label: 'Source',   value: 'source' },
  { label: 'Callout',  value: 'callout' },
]

export const STAT_ROLES: { label: string; value: StatZoneRole }[] = [
  { label: 'Primary',   value: 'highlight' },
  { label: 'Secondary', value: 'secondary' },
  { label: 'Tertiary',  value: 'tertiary' },
]

// ==========================================
// DEFAULT PALETTE
// ==========================================

export const DEFAULT_PALETTE: FormatColorPalette = {
  primary: '#3b82f6',
  secondary: '#8b5cf6',
  text: '#ffffff',
  background: '#0f172a',
  accent: '#f59e0b',
  chartColors: ['#3b82f6', '#8b5cf6', '#f59e0b', '#10b981', '#ef4444', '#ec4899'],
}

// ==========================================
// FACTORY FUNCTIONS
// ==========================================

export function createDefaultSkeleton(): FormatSkeleton {
  return {
    id: `fmt-${Date.now()}`,
    name: 'New Template',
    description: '',
    category: 'infographic',
    dimensions: { width: 1080, height: 1080, aspect: '1:1', label: 'Instagram Post' },
    zones: [
      {
        id: `bg-${Date.now()}`,
        type: 'background' as const,
        style: {
          type: 'gradient',
          gradientType: 'linear',
          gradientDirection: '135deg',
          gradientColor1: '#0f172a',
          gradientColor2: '#1e293b',
        },
      },
    ],
    colorPalette: { ...DEFAULT_PALETTE },
    tags: [],
    hasPrefilledBackground: true,
    isOfficial: false,
    isPublic: false,
  }
}

export function createZone(
  type: ZoneType,
  dims: FormatDimensions,
  palette: FormatColorPalette,
  subConfig?: Record<string, any>
): FormatZone {
  const id = `${type}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`

  switch (type) {
    case 'text': {
      const role: TextZoneRole = subConfig?.role || 'title'
      const isTitle = role === 'title'
      return {
        id, type: 'text', role, contentMode: 'ai',
        position: { x: 60, y: isTitle ? 40 : 140, width: dims.width - 120, height: isTitle ? 80 : 60 },
        style: {
          fontSize: isTitle ? 36 : role === 'subtitle' ? 20 : role === 'source' ? 11 : 16,
          fontFamily: 'Inter, sans-serif',
          fontWeight: isTitle ? '800' : role === 'subtitle' ? '500' : '400',
          color: palette.text || '#ffffff',
          textAlign: 'center',
          lineHeight: isTitle ? 1.15 : 1.4,
        },
      } as any
    }
    case 'chart': {
      return {
        id, type: 'chart', contentMode: 'ai',
        position: { x: 60, y: 200, width: dims.width - 120, height: Math.min(500, dims.height * 0.45) },
        chartConfig: {
          preferredChartTypes: ['bar', 'pie', 'line'],
          backgroundColor: 'transparent',
          legendPosition: 'bottom',
        },
      } as any
    }
    case 'stat': {
      const role: StatZoneRole = subConfig?.role || 'highlight'
      return {
        id, type: 'stat', role, contentMode: 'ai',
        position: { x: 60, y: dims.height - 220, width: (dims.width - 140) / 3, height: 120 },
        style: {
          valueSize: role === 'highlight' ? 52 : 36,
          labelSize: role === 'highlight' ? 14 : 12,
          valueColor: palette.primary,
          labelColor: (palette.text || '#ffffff') + '99',
          valueFontWeight: '800',
          valueFontFamily: 'Inter, sans-serif',
          labelFontFamily: 'Inter, sans-serif',
          layout: 'vertical',
        },
      } as any
    }
    case 'decoration': {
      const subtype: DecorationSubtype = subConfig?.subtype || 'divider'
      const defaultPos = { x: Math.round(dims.width * 0.1), y: Math.round(dims.height * 0.4), width: 150, height: 150 }
      const linePos = { x: Math.round(dims.width * 0.15), y: Math.round(dims.height * 0.5), width: Math.round(dims.width * 0.7), height: 4 }
      const dividerPos = { x: Math.round(dims.width * 0.05), y: Math.round(dims.height * 0.18), width: Math.round(dims.width * 0.9), height: 2 }
      const borderPos = { x: 24, y: 24, width: dims.width - 48, height: dims.height - 48 }

      const styleMap: Record<string, any> = {
        'divider':    { dividerColor: palette.primary || '#38BDF8', dividerThickness: 2, dividerStyle: 'solid' },
        'border':     { borderColor: palette.primary || '#38BDF8', borderWidth: 2, borderStyle: 'solid', borderRadius: 8 },
        'shape':      { shapeType: 'rectangle', shapeColor: palette.accent || '#F472B6', shapeOpacity: 0.3, strokeColor: palette.primary || '#38BDF8', strokeWidth: 0 },
        'line':       { lineType: 'line', lineColor: palette.primary || '#38BDF8', lineThickness: 2, lineStyle: 'solid' },
        'connector':  { lineType: 'connected-lines', lineColor: palette.primary || '#38BDF8', lineThickness: 2, lineStyle: 'solid' },
        'icon':       { iconType: 'emoji-star', iconColor: palette.accent || '#F59E0B', iconSize: 48 },
        'svg-icon':   { svgColor: palette.primary || '#38BDF8', svgOpacity: 0.8 },
        'image':      { imageUrl: '', imageFit: 'cover', imageBorderRadius: 8 },
        'svg-upload': { svgContent: '', svgColor: palette.primary || '#38BDF8', svgOpacity: 1 },
      }

      let position = defaultPos
      if (subtype === 'divider') position = dividerPos
      else if (subtype === 'border') position = borderPos
      else if (subtype === 'line' || subtype === 'connector') position = linePos

      return {
        id, type: 'decoration', subtype,
        position,
        style: styleMap[subtype] || styleMap['divider'],
      }
    }
    case 'background': {
      return {
        id, type: 'background', contentMode: 'ai',
        style: {
          type: 'gradient',
          gradientType: 'linear',
          gradientDirection: '135deg',
          gradientColor1: palette.background || '#0f172a',
          gradientColor2: '#1e293b',
        },
      } as any
    }
    case 'image': {
      const shape: ImagePlaceholderShape = normalizeImageShape(subConfig?.shape)
      const position = getImageShapeDefaultRect(shape, dims)
      return {
        id, type: 'image', contentMode: 'ai',
        position,
        style: {
          imageFit: 'cover',
          shape,
          borderRadius: shape === 'square' ? 0 : 8,
          bgType: 'transparent',
          backgroundColor: 'transparent',
        } as ImageZoneStyle,
        placeholder: subConfig?.placeholder || 'contextual',
      } as any
    }
    default:
      throw new Error(`Unknown zone type: ${type}`)
  }
}

/** Get the display label for a zone */
export function getZoneLabel(zone: FormatZone): string {
  switch (zone.type) {
    case 'text': return zone.role
    case 'stat': return `stat:${zone.role}`
    case 'decoration': return zone.subtype
    case 'chart': return 'chart'
    case 'background': return 'background'
    case 'image': return 'image'
  }
}

/** Get the message preset key for a zone */
export function getPresetKey(zone: FormatZone): string {
  if (zone.type === 'text') return `text:${zone.role}`
  return zone.type
}

export interface FormulaLayout {
  fontSize: number
  multiline: boolean
}

/**
 * Pure O(1) layout sizing for monospace binding formula badges inside canvas zones.
 * Estimates monospace glyph width (~0.64em conservative advance) from known zone dimensions
 * and character count — zero DOM reads, zero observers, zero allocations beyond the 2-field result.
 */
export function computeFormulaLayout(
  text: string,
  availWidth: number,
  availHeight: number,
  minPx: number,
  maxPx: number,
  allowWrap = true
): FormulaLayout {
  const safeW = Math.max(24, availWidth)
  const safeH = Math.max(12, availHeight)
  const chars = Math.max(6, text.length)

  const singleLineFit = Math.min(maxPx, safeW / ((chars + 1.5) * 0.64), safeH / 1.45)

  // Prefer crisp single-line rendering whenever it is already comfortably readable
  if (!allowWrap || singleLineFit >= 15 || chars < 18) {
    return {
      fontSize: Math.round(Math.max(minPx, Math.min(maxPx, singleLineFit))),
      multiline: false,
    }
  }

  // If single-line would be cramped (<15px) and the zone has vertical room, allow a 2-line wrap
  const twoLineFit = Math.min(
    maxPx,
    safeW / ((Math.ceil(chars / 2) + 4) * 0.64),
    safeH / 2.85
  )

  if (twoLineFit > Math.max(minPx, singleLineFit) + 1.5) {
    return {
      fontSize: Math.round(Math.max(minPx, Math.min(maxPx, twoLineFit))),
      multiline: true,
    }
  }

  return {
    fontSize: Math.round(Math.max(minPx, Math.min(maxPx, singleLineFit))),
    multiline: false,
  }
}

/**
 * Reorders one or more positioned zones vertically (`front` / `back` / `forward` / `backward`)
 * and normalizes zone z-indices within integer `[2..19]` (strictly above behind-graphics `1` and below front-graphics `20`).
 */
export function reorderZoneZIndex(
  zones: FormatZone[],
  targetIds: string | readonly string[],
  action: ZoneLayerAction
): FormatZone[] {
  const idSet = new Set(typeof targetIds === 'string' ? [targetIds] : targetIds)
  if (idSet.size === 0) return zones

  const indexed = zones.map((z, idx) => ({ z, idx }))
  const positioned = indexed
    .filter(({ z }) => z.type !== 'background' && Boolean(z.position))
    .sort((a, b) => getZoneZIndex(a.z) - getZoneZIndex(b.z) || a.idx - b.idx)

  if (positioned.length <= 1) return zones

  const moving = positioned.filter(item => idSet.has(item.z.id))
  if (moving.length === 0 || moving.length === positioned.length) return zones
  const rest = positioned.filter(item => !idSet.has(item.z.id))

  let nextOrder: typeof positioned
  if (action === 'front') {
    nextOrder = [...rest, ...moving]
  } else if (action === 'back') {
    nextOrder = [...moving, ...rest]
  } else if (action === 'forward') {
    const arr = [...positioned]
    for (let i = arr.length - 2; i >= 0; i--) {
      if (idSet.has(arr[i].z.id) && !idSet.has(arr[i + 1].z.id)) {
        ;[arr[i], arr[i + 1]] = [arr[i + 1], arr[i]]
      }
    }
    nextOrder = arr
  } else {
    const arr = [...positioned]
    for (let i = 1; i < arr.length; i++) {
      if (idSet.has(arr[i].z.id) && !idSet.has(arr[i - 1].z.id)) {
        ;[arr[i], arr[i - 1]] = [arr[i - 1], arr[i]]
      }
    }
    nextOrder = arr
  }

  const total = nextOrder.length
  const updatedById = new Map<string, FormatZone>()
  nextOrder.forEach(({ z }, i) => {
    const zIndex = total <= 18 ? 2 + i : 2 + Math.floor((i * 17) / Math.max(1, total - 1))
    updatedById.set(z.id, { ...z, zIndex })
  })

  const nonPositioned = zones.filter(z => z.type === 'background' || !z.position)
  return [...nonPositioned, ...nextOrder.map(({ z }) => updatedById.get(z.id)!)]
}

/**
 * Keeps groups consistent after deletions or imports: retains groups with >= 2 combined members
 * across zones and decoration shapes, and auto-dissolves empty/single-item orphan groups.
 */
export function reconcileGroups<TShape extends { id: string; groupId?: string }>(
  zones: FormatZone[],
  shapes: TShape[],
  groups?: FormatGroup[]
): { zones: FormatZone[]; shapes: TShape[]; groups: FormatGroup[]; changed: boolean } {
  const existingGroups = Array.isArray(groups) ? groups : []
  if (existingGroups.length === 0 && !zones.some(z => z.groupId) && !shapes.some(s => s.groupId)) {
    return { zones, shapes, groups: existingGroups, changed: false }
  }

  const groupById = new Map<string, FormatGroup>()
  for (const g of existingGroups) {
    if (g?.id && !groupById.has(g.id)) groupById.set(g.id, g)
  }

  const counts = new Map<string, number>()
  for (const z of zones) {
    if (z.groupId && groupById.has(z.groupId)) {
      counts.set(z.groupId, (counts.get(z.groupId) || 0) + 1)
    }
  }
  for (const s of shapes) {
    if (s.groupId && groupById.has(s.groupId)) {
      counts.set(s.groupId, (counts.get(s.groupId) || 0) + 1)
    }
  }

  const validGroups = Array.from(groupById.values()).filter(g => (counts.get(g.id) || 0) >= 2)
  const validIds = new Set(validGroups.map(g => g.id))

  let changed = validGroups.length !== existingGroups.length
  const nextZones = zones.map(z => {
    if (z.groupId && !validIds.has(z.groupId)) {
      changed = true
      const copy = { ...z }
      delete copy.groupId
      return copy
    }
    return z
  })
  const nextShapes = shapes.map(s => {
    if (s.groupId && !validIds.has(s.groupId)) {
      changed = true
      const copy = { ...s }
      delete copy.groupId
      return copy
    }
    return s
  })

  return {
    zones: changed ? nextZones : zones,
    shapes: changed ? nextShapes : shapes,
    groups: changed ? validGroups : existingGroups,
    changed,
  }
}

/**
 * Computes multi-selection grouping eligibility (`canGroup` / `isGrouped`) across
 * selected non-background Content Zones and Decoration Shapes.
 */
export function getSelectionGroupMeta(params: {
  zones: Pick<FormatZone, 'id' | 'type' | 'groupId'>[]
  shapes: { id: string; groupId?: string }[]
  selectedZoneIds: readonly string[] | ReadonlySet<string>
  selectedShapeIds: readonly string[] | ReadonlySet<string>
  activeGroupId?: string | null
}): { totalCount: number; canGroup: boolean; isGrouped: boolean } {
  const zoneIdSet = params.selectedZoneIds instanceof Set ? params.selectedZoneIds : new Set(params.selectedZoneIds)
  const shapeIdSet = params.selectedShapeIds instanceof Set ? params.selectedShapeIds : new Set(params.selectedShapeIds)
  const selZones = params.zones.filter(z => zoneIdSet.has(z.id) && z.type !== 'background')
  const selShapes = params.shapes.filter(s => shapeIdSet.has(s.id))
  const totalCount = selZones.length + selShapes.length
  const groupIds = new Set<string>()
  if (params.activeGroupId) groupIds.add(params.activeGroupId)
  for (const z of selZones) if (z.groupId) groupIds.add(z.groupId)
  for (const s of selShapes) if (s.groupId) groupIds.add(s.groupId)
  const allSameGroup =
    Boolean(params.activeGroupId) ||
    (groupIds.size === 1 && selZones.every(z => z.groupId) && selShapes.every(s => s.groupId))
  return {
    totalCount,
    canGroup: !allSameGroup && totalCount >= 2,
    isGrouped: groupIds.size > 0,
  }
}

/**
 * Duplicates a batch of selected zones (excluding singleton background zones) while
 * preserving relative layout offsets and keeping copied zones inside canvas bounds.
 */
export function duplicateZonesInList(
  zones: FormatZone[],
  selectedIds: string[],
  dimensions: FormatDimensions,
  seed = Date.now(),
  options?: { preserveGroupId?: string | null }
): { zones: FormatZone[]; copiedIds: string[]; dx: number; dy: number } {
  const idSet = new Set(selectedIds)
  const targets = zones.filter(z => idSet.has(z.id) && z.type !== 'background')
  if (targets.length === 0) return { zones, copiedIds: [], dx: 0, dy: 0 }

  const positioned = targets.filter(z => z.position)
  let dx = 20
  let dy = 20
  if (positioned.length > 0) {
    const minX = Math.min(...positioned.map(z => z.position!.x))
    const minY = Math.min(...positioned.map(z => z.position!.y))
    const maxR = Math.max(...positioned.map(z => z.position!.x + z.position!.width))
    const maxB = Math.max(...positioned.map(z => z.position!.y + z.position!.height))
    dx = maxR + 20 <= dimensions.width ? 20 : (minX >= 20 ? -20 : Math.max(0, dimensions.width - maxR))
    dy = maxB + 20 <= dimensions.height ? 20 : (minY >= 20 ? -20 : Math.max(0, dimensions.height - maxB))
  }

  const assignedGroupId = options?.preserveGroupId || undefined
  const copiedIds: string[] = []
  const copies: FormatZone[] = targets.map((zone, idx) => {
    const copy: FormatZone = JSON.parse(JSON.stringify(zone))
    copy.id = `${zone.type}-${seed}-${idx}-dup`
    if (assignedGroupId) copy.groupId = assignedGroupId
    else delete copy.groupId
    copiedIds.push(copy.id)
    if (copy.position) {
      copy.position = {
        ...copy.position,
        x: Math.max(0, Math.min(dimensions.width - copy.position.width, Math.round(copy.position.x + dx))),
        y: Math.max(0, Math.min(dimensions.height - copy.position.height, Math.round(copy.position.y + dy))),
      }
    }
    return copy
  })

  return { zones: [...zones, ...copies], copiedIds, dx, dy }
}

export const MAX_FORMAT_NAME_LENGTH = 160

/**
 * Computes the default name for "Save a Copy" of an already-saved template.
 * Keeps an intentionally renamed header title if unique, otherwise increments
 * `(Copy)` -> `(Copy 2)` cleanly within the 160-character backend limit.
 */
export function buildCopyFormatName(
  currentName: string,
  originalName?: string | null,
  existingNames?: readonly string[]
): string {
  const existingLower = new Set(
    (existingNames || []).map(n => n?.trim().toLowerCase()).filter(Boolean) as string[]
  )
  const trimmedCurrent = currentName.trim()
  const trimmedOriginal = (originalName || '').trim()

  if (trimmedCurrent && trimmedCurrent.toLowerCase() !== trimmedOriginal.toLowerCase()) {
    const direct = trimmedCurrent.slice(0, MAX_FORMAT_NAME_LENGTH).trim()
    if (direct && !existingLower.has(direct.toLowerCase())) return direct
  }

  const rawBase = trimmedCurrent || trimmedOriginal || 'Untitled Template'
  const match = rawBase.match(/^(.*?)\s+\(Copy(?:\s+(\d+))?\)$/i)
  const root = (match ? match[1].trim() : rawBase) || 'Untitled Template'
  let n = match ? (match[2] ? parseInt(match[2], 10) + 1 : 2) : 1

  const formatCandidate = (idx: number) => {
    const suffix = idx <= 1 ? ' (Copy)' : ` (Copy ${idx})`
    const headLen = Math.max(1, MAX_FORMAT_NAME_LENGTH - suffix.length)
    const head = root.slice(0, headLen).trimEnd() || root.slice(0, headLen)
    return `${head}${suffix}`
  }

  while (existingLower.has(formatCandidate(n).toLowerCase())) n++
  return formatCandidate(n)
}

/** Assembles a clean skeleton snapshot for create, update, or copy without mutating editor state. */
export function buildFormatSaveSkeleton(input: {
  skeleton: FormatSkeleton
  decorations: unknown[]
  name: string
  description: string
  category: FormatCategory
  tagsInput: string
  sortOrder: number
  adminMode: boolean
  isCopy?: boolean
}): FormatSkeleton {
  return {
    ...input.skeleton,
    ...(input.isCopy ? { id: `fmt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` } : {}),
    decorations: input.decorations as FormatSkeleton['decorations'],
    name: input.name.trim(),
    description: input.description,
    category: input.category,
    tags: input.tagsInput.split(',').map(t => t.trim()).filter(Boolean),
    sortOrder: input.sortOrder,
    isOfficial: input.adminMode,
    isPublic: input.adminMode,
  }
}

export interface MarqueeRect {
  left: number
  top: number
  right: number
  bottom: number
}

export interface MarqueeShapeTarget {
  id: string
  x: number
  y: number
  width: number
  height: number
  visible?: boolean
  points?: ReadonlyArray<{ x: number; y: number }>
}

/** Normalizes drag endpoints into a marquee rectangle and tests whether drag distance crosses threshold. */
export function normalizeMarqueeDrag(
  start: { x: number; y: number },
  end: { x: number; y: number },
  minDragPx = 4
): { rect: MarqueeRect; isDrag: boolean } {
  const left = Math.min(start.x, end.x)
  const top = Math.min(start.y, end.y)
  const right = Math.max(start.x, end.x)
  const bottom = Math.max(start.y, end.y)
  return {
    rect: { left, top, right, bottom },
    isDrag: right - left >= minDragPx || bottom - top >= minDragPx,
  }
}

/** Collects visible positioned zones (excluding background) and graphic shapes intersecting a marquee box. */
export function collectMarqueeMatches(
  rect: MarqueeRect,
  zones: readonly FormatZone[],
  shapes: readonly MarqueeShapeTarget[]
): { zoneIds: string[]; shapeIds: string[] } {
  const { left, top, right, bottom } = rect
  const zoneIds: string[] = []
  for (const z of zones) {
    if (!z.position || z.type === 'background' || z.visible === false) continue
    const p = z.position
    if (p.x < right && p.x + p.width > left && p.y < bottom && p.y + p.height > top) {
      zoneIds.push(z.id)
    }
  }

  const shapeIds: string[] = []
  const PAD = 12
  for (const s of shapes) {
    if (s.visible === false) continue
    let sb: { x: number; y: number; width: number; height: number }
    if (s.points && s.points.length >= 2) {
      let minX = Infinity
      let minY = Infinity
      let maxX = -Infinity
      let maxY = -Infinity
      for (const pt of s.points) {
        if (pt.x < minX) minX = pt.x
        if (pt.y < minY) minY = pt.y
        if (pt.x > maxX) maxX = pt.x
        if (pt.y > maxY) maxY = pt.y
      }
      const w = Math.max(maxX - minX, PAD * 2)
      const h = Math.max(maxY - minY, PAD * 2)
      sb = {
        x: minX - (w === PAD * 2 ? PAD - (maxX - minX) / 2 : 0),
        y: minY - (h === PAD * 2 ? PAD - (maxY - minY) / 2 : 0),
        width: w,
        height: h,
      }
    } else {
      sb = { x: s.x, y: s.y, width: s.width, height: s.height }
    }
    if (sb.x < right && sb.x + sb.width > left && sb.y < bottom && sb.y + sb.height > top) {
      shapeIds.push(s.id)
    }
  }

  return { zoneIds, shapeIds }
}

export type CanvasAlignment = 'left' | 'center-h' | 'right' | 'top' | 'center-v' | 'bottom'

export interface AlignableShapeTarget {
  id: string
  x: number
  y: number
  width: number
  height: number
  locked?: boolean
  points?: ReadonlyArray<{ x: number; y: number }>
}

/**
 * Computes aligned positions across both FormatZones and DecorationShapes against ONE shared reference box:
 * - Single selected item total -> aligns to full canvas bounds (`0..dims`).
 * - 2+ selected items total (zones, shapes, or mixed) -> aligns unlocked items to their combined union bounding box.
 */
export function computeUnifiedAlignment({
  zones,
  zoneIds,
  shapes,
  shapeIds,
  alignment,
  dims,
}: {
  zones: readonly FormatZone[]
  zoneIds: readonly string[]
  shapes: readonly AlignableShapeTarget[]
  shapeIds: readonly string[]
  alignment: CanvasAlignment
  dims: { width: number; height: number }
}): {
  zonePositions: Map<string, ZonePosition>
  shapeUpdates: { id: string; updates: { x?: number; y?: number; points?: { x: number; y: number }[] } }[]
} {
  const zoneIdSet = new Set(zoneIds)
  const shapeIdSet = new Set(shapeIds)
  const selectedZones = zones.filter(z => zoneIdSet.has(z.id) && z.position && z.type !== 'background')
  const selectedShapes = shapes.filter(s => shapeIdSet.has(s.id))
  const totalSelected = selectedZones.length + selectedShapes.length
  const zonePositions = new Map<string, ZonePosition>()
  if (totalSelected === 0) return { zonePositions, shapeUpdates: [] }

  const getShapeBox = (s: AlignableShapeTarget) => {
    if (s.points && s.points.length > 0) {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
      for (const p of s.points) {
        if (p.x < minX) minX = p.x
        if (p.y < minY) minY = p.y
        if (p.x > maxX) maxX = p.x
        if (p.y > maxY) maxY = p.y
      }
      return { x: minX, y: minY, width: maxX - minX, height: maxY - minY }
    }
    return { x: s.x, y: s.y, width: s.width, height: s.height }
  }

  let refLeft = 0
  let refTop = 0
  let refRight = dims.width
  let refBottom = dims.height
  if (totalSelected > 1) {
    refLeft = Infinity
    refTop = Infinity
    refRight = -Infinity
    refBottom = -Infinity
    for (const z of selectedZones) {
      const p = z.position!
      if (p.x < refLeft) refLeft = p.x
      if (p.y < refTop) refTop = p.y
      if (p.x + p.width > refRight) refRight = p.x + p.width
      if (p.y + p.height > refBottom) refBottom = p.y + p.height
    }
    for (const s of selectedShapes) {
      const b = getShapeBox(s)
      if (b.x < refLeft) refLeft = b.x
      if (b.y < refTop) refTop = b.y
      if (b.x + b.width > refRight) refRight = b.x + b.width
      if (b.y + b.height > refBottom) refBottom = b.y + b.height
    }
  }
  const refCenterX = (refLeft + refRight) / 2
  const refCenterY = (refTop + refBottom) / 2

  for (const z of selectedZones) {
    if (z.locked || !z.position) continue
    const pos = { ...z.position }
    switch (alignment) {
      case 'left':     pos.x = Math.round(refLeft); break
      case 'center-h': pos.x = Math.round(refCenterX - pos.width / 2); break
      case 'right':    pos.x = Math.round(refRight - pos.width); break
      case 'top':      pos.y = Math.round(refTop); break
      case 'center-v': pos.y = Math.round(refCenterY - pos.height / 2); break
      case 'bottom':   pos.y = Math.round(refBottom - pos.height); break
    }
    if (pos.x !== z.position.x || pos.y !== z.position.y) {
      zonePositions.set(z.id, pos)
    }
  }

  const shapeUpdates: { id: string; updates: { x?: number; y?: number; points?: { x: number; y: number }[] } }[] = []
  for (const shape of selectedShapes) {
    if (shape.locked) continue
    const b = getShapeBox(shape)
    let targetX = b.x
    let targetY = b.y
    switch (alignment) {
      case 'left':     targetX = refLeft; break
      case 'center-h': targetX = refCenterX - b.width / 2; break
      case 'right':    targetX = refRight - b.width; break
      case 'top':      targetY = refTop; break
      case 'center-v': targetY = refCenterY - b.height / 2; break
      case 'bottom':   targetY = refBottom - b.height; break
    }
    const dx = targetX - b.x
    const dy = targetY - b.y
    const updates: { x?: number; y?: number; points?: { x: number; y: number }[] } = {}
    if (Math.abs(dx) > 0.001) updates.x = shape.x + dx
    if (Math.abs(dy) > 0.001) updates.y = shape.y + dy
    if (shape.points && shape.points.length > 0 && (Math.abs(dx) > 0.001 || Math.abs(dy) > 0.001)) {
      updates.points = shape.points.map(p => ({ x: p.x + dx, y: p.y + dy }))
    }
    if (Object.keys(updates).length > 0) {
      shapeUpdates.push({ id: shape.id, updates })
    }
  }

  return { zonePositions, shapeUpdates }
}
