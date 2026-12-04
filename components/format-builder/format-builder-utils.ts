import type {
  FormatSkeleton, FormatZone, ZoneType, TextZoneRole,
  StatZoneRole, DecorationSubtype, FormatCategory,
  FormatColorPalette, FormatDimensions, ZonePosition,
  ImageZoneStyle, ImagePlaceholderShape,
} from '@/lib/format-types'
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
    name: 'New Format',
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
 * Duplicates a batch of selected zones (excluding singleton background zones) while
 * preserving relative layout offsets and keeping copied zones inside canvas bounds.
 */
export function duplicateZonesInList(
  zones: FormatZone[],
  selectedIds: string[],
  dimensions: FormatDimensions,
  seed = Date.now()
): { zones: FormatZone[]; copiedIds: string[] } {
  const idSet = new Set(selectedIds)
  const targets = zones.filter(z => idSet.has(z.id) && z.type !== 'background')
  if (targets.length === 0) return { zones, copiedIds: [] }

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

  const copiedIds: string[] = []
  const copies: FormatZone[] = targets.map((zone, idx) => {
    const copy: FormatZone = JSON.parse(JSON.stringify(zone))
    copy.id = `${zone.type}-${seed}-${idx}-dup`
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

  return { zones: [...zones, ...copies], copiedIds }
}
