import type { FormatSkeleton, FormatColorPalette, FormatZone } from '@/lib/format-types'
import type { BoxShadowToken, TextShadowToken } from '@/lib/format-text-fit'

export interface FormatStylePack {
  id: string
  name: string
  subtitle: string
  displayFont: string
  displayWeight: string
  bodyFont: string
  monoFont: string
  palette: FormatColorPalette
  textSecondary: string
  cardBg: string
  cardOpacity: number
  cardBorder: string
  cardRadius: number
  cardPadding: number
  cardShadow: BoxShadowToken
  titleTextShadow: TextShadowToken
  photoOverlay: string
  chartBg: string
  logoBadgeBg: string
  logoBadgeOpacity: number
  chartColors: string[]
}

export const FORMAT_STYLE_PACKS: FormatStylePack[] = [
  {
    id: 'midnight-glass',
    name: 'Midnight Slate',
    subtitle: 'Dark modern · high contrast',
    displayFont: "'Space Grotesk', sans-serif",
    displayWeight: '700',
    bodyFont: "'DM Sans', sans-serif",
    monoFont: "'JetBrains Mono', monospace",
    palette: { primary: '#38bdf8', secondary: '#818cf8', accent: '#f59e0b', background: '#0f172a', text: '#f8fafc' },
    textSecondary: '#cbd5e1',
    cardBg: '#0f172a',
    cardOpacity: 82,
    cardBorder: 'rgba(255,255,255,0.16)',
    cardRadius: 14,
    cardPadding: 14,
    cardShadow: 'md',
    titleTextShadow: 'subtle',
    photoOverlay: 'rgba(15, 23, 42, 0.52)',
    chartBg: '#ffffff',
    logoBadgeBg: '#ffffff',
    logoBadgeOpacity: 92,
    chartColors: ['#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ef4444', '#06b6d4'],
  },
  {
    id: 'editorial-slate',
    name: 'Editorial Dark',
    subtitle: 'Serif display · crisp report',
    displayFont: "'Playfair Display', Georgia, serif",
    displayWeight: '700',
    bodyFont: "'Plus Jakarta Sans', sans-serif",
    monoFont: "'IBM Plex Mono', monospace",
    palette: { primary: '#60a5fa', secondary: '#a78bfa', accent: '#fbbf24', background: '#111827', text: '#f9fafb' },
    textSecondary: '#d1d5db',
    cardBg: '#111827',
    cardOpacity: 88,
    cardBorder: 'rgba(255,255,255,0.14)',
    cardRadius: 12,
    cardPadding: 14,
    cardShadow: 'md',
    titleTextShadow: 'subtle',
    photoOverlay: 'rgba(17, 24, 39, 0.58)',
    chartBg: '#ffffff',
    logoBadgeBg: '#ffffff',
    logoBadgeOpacity: 92,
    chartColors: ['#2563eb', '#d97706', '#059669', '#7c3aed', '#dc2626', '#0891b2'],
  },
  {
    id: 'swiss-clean',
    name: 'Swiss Clean',
    subtitle: 'Crisp light · white cards',
    displayFont: "'Plus Jakarta Sans', sans-serif",
    displayWeight: '800',
    bodyFont: "'Inter', sans-serif",
    monoFont: "'JetBrains Mono', monospace",
    palette: { primary: '#2563eb', secondary: '#0d9488', accent: '#ea580c', background: '#f8fafc', text: '#0f172a' },
    textSecondary: '#475569',
    cardBg: '#ffffff',
    cardOpacity: 95,
    cardBorder: '#e2e8f0',
    cardRadius: 12,
    cardPadding: 14,
    cardShadow: 'sm',
    titleTextShadow: 'none',
    photoOverlay: 'rgba(248, 250, 252, 0.76)',
    chartBg: '#ffffff',
    logoBadgeBg: '#ffffff',
    logoBadgeOpacity: 96,
    chartColors: ['#2563eb', '#0d9488', '#ea580c', '#6366f1', '#e11d48', '#0284c7'],
  },
  {
    id: 'bloomberg-dark',
    name: 'Terminal Dark',
    subtitle: 'Obsidian · amber & cyan',
    displayFont: "'DM Sans', sans-serif",
    displayWeight: '800',
    bodyFont: "'Inter', sans-serif",
    monoFont: "'IBM Plex Mono', monospace",
    palette: { primary: '#38bdf8', secondary: '#22c55e', accent: '#f59e0b', background: '#090d16', text: '#f1f5f9' },
    textSecondary: '#94a3b8',
    cardBg: '#0f172a',
    cardOpacity: 90,
    cardBorder: 'rgba(56,189,248,0.22)',
    cardRadius: 10,
    cardPadding: 14,
    cardShadow: 'md',
    titleTextShadow: 'subtle',
    photoOverlay: 'rgba(9, 13, 22, 0.62)',
    chartBg: '#ffffff',
    logoBadgeBg: '#ffffff',
    logoBadgeOpacity: 94,
    chartColors: ['#f59e0b', '#38bdf8', '#22c55e', '#a78bfa', '#fb7185', '#14b8a6'],
  },
  {
    id: 'bold-social',
    name: 'Bold Social',
    subtitle: 'Display caps · high impact',
    displayFont: "'Bebas Neue', sans-serif",
    displayWeight: '400',
    bodyFont: "'Space Grotesk', sans-serif",
    monoFont: "'DM Sans', sans-serif",
    palette: { primary: '#f97316', secondary: '#3b82f6', accent: '#fb923c', background: '#18181b', text: '#fafafa' },
    textSecondary: '#d4d4d8',
    cardBg: '#18181b',
    cardOpacity: 86,
    cardBorder: 'rgba(255,255,255,0.18)',
    cardRadius: 16,
    cardPadding: 14,
    cardShadow: 'lg',
    titleTextShadow: 'strong',
    photoOverlay: 'rgba(9, 9, 11, 0.54)',
    chartBg: '#ffffff',
    logoBadgeBg: '#ffffff',
    logoBadgeOpacity: 94,
    chartColors: ['#f97316', '#3b82f6', '#22c55e', '#ec4899', '#eab308', '#8b5cf6'],
  },
  {
    id: 'warm-magazine',
    name: 'Warm Paper',
    subtitle: 'Soft serif · warm cream',
    displayFont: "'Lora', Georgia, serif",
    displayWeight: '700',
    bodyFont: "'Plus Jakarta Sans', sans-serif",
    monoFont: "'IBM Plex Mono', monospace",
    palette: { primary: '#c2410c', secondary: '#1d4ed8', accent: '#c2410c', background: '#f5f0e8', text: '#1c1917' },
    textSecondary: '#57534e',
    cardBg: '#faf7f2',
    cardOpacity: 94,
    cardBorder: '#e7dfd3',
    cardRadius: 12,
    cardPadding: 14,
    cardShadow: 'sm',
    titleTextShadow: 'none',
    photoOverlay: 'rgba(250, 247, 242, 0.78)',
    chartBg: '#ffffff',
    logoBadgeBg: '#ffffff',
    logoBadgeOpacity: 96,
    chartColors: ['#c2410c', '#1d4ed8', '#15803d', '#b45309', '#7e22ce', '#0f766e'],
  },
]

export function getStylePackById(packId?: string): FormatStylePack | undefined {
  return packId ? FORMAT_STYLE_PACKS.find((p) => p.id === packId) : undefined
}

function themeZoneWithPack(zone: FormatZone, pack: FormatStylePack): FormatZone {
  const z = zone as any
  const h = z.position?.height ?? 100
  const s = { ...(z.style || {}) }
  const cardSurface = {
    backgroundColor: pack.cardBg,
    backgroundOpacity: pack.cardOpacity,
    borderColor: pack.cardBorder,
    borderWidth: 1,
    boxShadow: pack.cardShadow,
    autoFit: true,
  }

  if (zone.type === 'background') {
    if (s.type === 'image' && s.imageUrl) {
      return { ...z, style: { ...s, baseColor: pack.palette.background, overlay: pack.photoOverlay } }
    }
    return { ...z, style: { ...s, type: 'solid', color: pack.palette.background, backgroundColor: pack.palette.background, baseColor: pack.palette.background } }
  }

  if (zone.type === 'text') {
    const role = z.role || 'body'
    if (role === 'title') {
      return { ...z, style: { ...s, fontFamily: pack.displayFont, fontWeight: pack.displayWeight, color: pack.palette.text, textShadow: pack.titleTextShadow, autoFit: true, padding: 4 } }
    }
    if (role === 'subtitle' || role === 'source') {
      return { ...z, style: { ...s, fontFamily: role === 'source' ? pack.monoFont : pack.bodyFont, fontWeight: role === 'source' ? '400' : '500', color: pack.textSecondary, textShadow: pack.titleTextShadow, autoFit: true, padding: 4 } }
    }
    if (role === 'callout') {
      return { ...z, style: { ...s, ...cardSurface, fontFamily: pack.displayFont, fontWeight: '700', color: pack.palette.accent, borderRadius: Math.min(12, pack.cardRadius), padding: h <= 44 ? 4 : 10 } }
    }
    return { ...z, style: { ...s, ...cardSurface, fontFamily: pack.bodyFont, fontWeight: '400', color: pack.palette.text, borderRadius: pack.cardRadius, padding: h <= 44 ? 4 : pack.cardPadding } }
  }

  if (zone.type === 'stat') {
    return {
      ...z,
      style: { ...s, ...cardSurface, valueFontFamily: pack.monoFont, labelFontFamily: pack.bodyFont, valueColor: pack.palette.primary, labelColor: pack.textSecondary, borderRadius: pack.cardRadius, padding: h <= 50 ? 6 : pack.cardPadding, tabularNums: true },
    }
  }

  if (zone.type === 'chart') {
    return {
      ...z,
      chartConfig: { ...(z.chartConfig || {}), backgroundColor: pack.chartBg, borderColor: pack.cardBorder, borderWidth: 1, borderRadius: pack.cardRadius, boxShadow: pack.cardShadow },
    }
  }

  if (zone.type === 'image') {
    const shape = s.shape
    const preserveShapeRadius = Boolean(shape && shape !== 'rectangle')
    if (s.imageFit === 'contain') {
      return {
        ...z,
        style: {
          ...s,
          padding: 6,
          ...(preserveShapeRadius ? {} : { borderRadius: Math.min(12, pack.cardRadius) }),
          backgroundColor: pack.logoBadgeBg,
          backgroundOpacity: pack.logoBadgeOpacity,
        },
      }
    }
    return {
      ...z,
      style: {
        ...s,
        ...(preserveShapeRadius ? {} : { borderRadius: pack.cardRadius }),
        boxShadow: pack.cardShadow,
      },
    }
  }

  return zone
}

export function applyStylePackToSkeleton(skeleton: FormatSkeleton, packId: string): FormatSkeleton {
  const pack = getStylePackById(packId)
  if (!pack) return skeleton
  return {
    ...skeleton,
    stylePackId: pack.id,
    colorPalette: { ...pack.palette },
    zones: (skeleton.zones || []).map((z) => themeZoneWithPack(z, pack)),
  }
}

const CHART_THEME_KEYS = ['backgroundColor', 'borderColor', 'borderWidth', 'borderRadius', 'boxShadow'] as const

/**
 * Restores palette, stylePackId, and zone visual styles from a baseline skeleton
 * while preserving the user's current zone positions, visibility, content, and bindings.
 */
export function restoreOriginalThemeOnSkeleton(
  current: FormatSkeleton,
  baseline: FormatSkeleton
): FormatSkeleton {
  const baselineById = new Map((baseline.zones || []).map((z) => [z.id, z as any]))
  const nextSkeleton: FormatSkeleton = {
    ...current,
    colorPalette: { ...baseline.colorPalette },
    zones: (current.zones || []).map((zone) => {
      const orig = baselineById.get(zone.id)
      if (!orig) return zone
      const z = zone as any

      if (zone.type === 'chart') {
        const nextCfg: Record<string, any> = { ...(z.chartConfig || {}) }
        const origCfg: Record<string, any> = orig.chartConfig || {}
        for (const k of CHART_THEME_KEYS) {
          if (origCfg[k] !== undefined) nextCfg[k] = origCfg[k]
          else delete nextCfg[k]
        }
        return { ...z, chartConfig: nextCfg }
      }

      if (orig.style) {
        const restoredStyle = JSON.parse(JSON.stringify(orig.style))
        // Keep current imageUrl if the user swapped/preserved a custom photo on a zone/background
        if (z.style?.imageUrl) restoredStyle.imageUrl = z.style.imageUrl
        return { ...z, style: restoredStyle }
      }
      return zone
    }),
  }

  if (baseline.stylePackId) {
    nextSkeleton.stylePackId = baseline.stylePackId
  } else {
    delete nextSkeleton.stylePackId
  }
  return nextSkeleton
}
