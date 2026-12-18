import { computeContrastTextColor, parseColorToRgb } from '@/lib/data-binding/unit-color-utils'
import type { DataBindingConfig } from '@/lib/data-binding/binding-types'
import type {
  FormatColorPalette,
  FormatDimensions,
  FormatZone,
  ImageZone,
  StatZone,
  StatZoneStyle,
  TextZone,
  TextZoneStyle,
  ZonePosition,
} from '@/lib/format-types'

export type PresetCategory = 'all' | 'editorial' | 'corporate' | 'infographic' | 'social' | 'bound'

export interface PresetDefinition {
  id: string
  name: string
  description: string
  category: Exclude<PresetCategory, 'all'>
  isBound?: boolean
  hasAi?: boolean
  autoRank?: boolean
  defaultYRatio?: number
  approxHeight?: number
  buildZones: (ctx: {
    dims: FormatDimensions
    palette: FormatColorPalette
    nextRank: number
    anchorY: number
    stamp: number
  }) => FormatZone[]
}

/** Convert any #rgb/#rrggbb/rgb(...) string to a 6-digit #rrggbb hex for <input type="color"> safety. */
export function toHex6(color: string | undefined, fallback: string): string {
  const rgb = color ? parseColorToRgb(color) : null
  if (!rgb) return fallback
  return `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`
}

export function resolvePresetTokens(palette: FormatColorPalette) {
  const bg = toHex6(palette.background, '#0f172a')
  const isLightBg = computeContrastTextColor(bg) === '#0f172a'
  const text = toHex6(palette.text, isLightBg ? '#0f172a' : '#f8fafc')
  const primary = toHex6(palette.primary, '#3b82f6')
  const secondary = toHex6(palette.secondary, '#8b5cf6')
  const accent = toHex6(palette.accent, '#f59e0b')

  return {
    isLightBg,
    bg,
    text,
    muted: isLightBg ? '#475569' : '#94a3b8',
    subtle: isLightBg ? '#334155' : '#cbd5e1',
    surface: isLightBg ? '#f8fafc' : '#1e293b',
    surfaceAlt: isLightBg ? '#e2e8f0' : '#0f172a',
    primary,
    secondary,
    accent,
    primaryContrast: computeContrastTextColor(primary),
    accentContrast: computeContrastTextColor(accent),
  }
}

export const clampAnchorY = (anchorY: number, blockHeight: number, canvasHeight: number): number =>
  Math.max(16, Math.min(Math.max(16, canvasHeight - blockHeight - 16), Math.round(anchorY)))

const rankBinding = (
  position: number,
  property: string,
  extra?: Partial<DataBindingConfig>
): DataBindingConfig => ({
  version: 1,
  selector: { domain: 'record', mode: 'rank', position },
  property,
  missingBehavior: 'hide',
  ...extra,
})

const txtZone = (
  id: string,
  role: TextZone['role'],
  position: ZonePosition,
  content: string,
  style: Partial<TextZoneStyle>,
  extra?: Partial<TextZone>
): TextZone => ({
  id,
  type: 'text',
  role,
  contentMode: 'static',
  content,
  position,
  style: {
    fontSize: 16,
    fontFamily: "'Inter', sans-serif",
    fontWeight: '400',
    color: '#ffffff',
    textAlign: 'left',
    lineHeight: 1.35,
    ...style,
  },
  ...extra,
})

const statZone = (
  id: string,
  role: StatZone['role'],
  position: ZonePosition,
  valueBinding: DataBindingConfig,
  labelBinding: DataBindingConfig | undefined,
  style: Partial<StatZoneStyle>,
  extra?: Partial<StatZone>
): StatZone => ({
  id,
  type: 'stat',
  role,
  contentMode: 'bound',
  valueBinding,
  ...(labelBinding ? { labelBinding } : {}),
  missingBehavior: 'hide',
  position,
  style: {
    valueSize: 28,
    labelSize: 12,
    valueColor: '#3b82f6',
    labelColor: '#94a3b8',
    valueFontWeight: '800',
    valueFontFamily: "'Inter', sans-serif",
    labelFontFamily: "'Inter', sans-serif",
    textAlign: 'center',
    layout: 'vertical',
    ...style,
  },
  ...extra,
})

/**
 * Scan existing zones for positional rank(N) bindings so repeated clicks
 * on ranked presets auto-advance cleanly (rank(1) -> rank(2) -> rank(3)...).
 */
export function getNextRankFromZones(zones: FormatZone[]): number {
  let maxRank = 0
  const rankRegex = /\brank\(\s*(\d+)\s*\)/gi

  for (const z of zones) {
    const inspectText = (txt?: string) => {
      if (!txt) return
      let m: RegExpExecArray | null
      rankRegex.lastIndex = 0
      while ((m = rankRegex.exec(txt)) !== null) {
        const n = parseInt(m[1], 10)
        if (!isNaN(n) && n > maxRank) maxRank = n
      }
    }

    const inspectBinding = (cfg: any) => {
      if (cfg?.selector?.domain === 'record' && cfg.selector.mode === 'rank') {
        const n = Number(cfg.selector.position)
        if (!isNaN(n) && n > maxRank) maxRank = n
      }
    }

    if (z.type === 'text') inspectText((z as TextZone).content)
    if (z.type === 'stat') {
      const sz = z as StatZone
      inspectBinding(sz.valueBinding)
      inspectBinding(sz.labelBinding)
    }
    if (z.type === 'image') inspectBinding((z as ImageZone).imageBinding)
    if (z.type === 'decoration') inspectBinding(z.colorBinding)
  }

  return maxRank + 1
}

/**
 * Pick a vertical anchor inside the canvas that avoids piling new presets directly
 * on top of existing zones placed near the same Y band.
 */
export function computeStaggeredAnchorY(
  zones: FormatZone[],
  dims: FormatDimensions,
  preferredY: number,
  blockHeight: number
): number {
  const positioned = zones.filter((z) => z.position && z.type !== 'background')
  let candidateY = clampAnchorY(preferredY, blockHeight, dims.height)

  for (let step = 0; step < 6; step++) {
    const overlaps = positioned.some((z) => {
      const p = z.position!
      if (p.height > dims.height * 0.65) return false
      return Math.abs(p.y - candidateY) < 42
    })
    if (!overlaps) break
    const next = candidateY + Math.min(blockHeight + 24, 150)
    if (next + blockHeight > dims.height - 20) {
      candidateY = clampAnchorY(preferredY + step * 28, blockHeight, dims.height)
      break
    }
    candidateY = next
  }

  return clampAnchorY(candidateY, blockHeight, dims.height)
}

export const PRESET_DEFINITIONS: PresetDefinition[] = [
  // ─── EXISTING 6 PRESETS ───────────────────────────────────────────────────
  {
    id: 'top-image-hero',
    name: 'Image + Title Hero',
    description: 'Full-width hero photo with bold centered headline & subtitle',
    category: 'editorial',
    buildZones: ({ dims, palette, anchorY, stamp }) => {
      const t = resolvePresetTokens(palette)
      const padX = Math.round(dims.width * 0.08)
      const w = dims.width - padX * 2
      const imgH = Math.round(Math.min(260, dims.height * 0.24))
      const titleH = 54
      const subH = 40
      const y = clampAnchorY(anchorY, imgH + 16 + titleH + 6 + subH, dims.height)

      return [
        {
          id: `preset-hero-img-${stamp}`,
          type: 'image',
          contextual: true,
          contentMode: 'ai',
          placeholder: 'editorial photography',
          position: { x: padX, y, width: w, height: imgH },
          style: { imageFit: 'cover', borderRadius: 14, backgroundColor: 'transparent' },
        },
        txtZone(`preset-hero-title-${stamp}`, 'title', { x: padX, y: y + imgH + 16, width: w, height: titleH }, 'Compelling Headline Goes Here', {
          fontSize: 32,
          fontFamily: "'Inter', sans-serif",
          fontWeight: '800',
          color: t.text,
          textAlign: 'center',
          lineHeight: 1.15,
        }),
        txtZone(`preset-hero-sub-${stamp}`, 'subtitle', { x: padX, y: y + imgH + 16 + titleH + 6, width: w, height: subH }, 'Short supporting subtitle or visual context line', {
          fontSize: 17,
          fontFamily: "'Inter', sans-serif",
          fontWeight: '500',
          color: t.muted,
          textAlign: 'center',
          lineHeight: 1.35,
        }),
      ]
    },
  },
  {
    id: 'left-photo-story',
    name: 'Side Photo + Story',
    description: 'Left photo card paired with headline & concise narrative',
    category: 'editorial',
    buildZones: ({ dims, palette, anchorY, stamp }) => {
      const t = resolvePresetTokens(palette)
      const padX = Math.round(dims.width * 0.07)
      const totalW = dims.width - padX * 2
      const imgW = Math.round(Math.min(260, totalW * 0.34))
      const imgH = Math.round(imgW * 0.95)
      const gap = 24
      const textX = padX + imgW + gap
      const textW = Math.max(160, totalW - imgW - gap)
      const y = clampAnchorY(anchorY, imgH, dims.height)

      return [
        {
          id: `preset-side-img-${stamp}`,
          type: 'image',
          contextual: true,
          contentMode: 'ai',
          placeholder: 'subject photo',
          position: { x: padX, y, width: imgW, height: imgH },
          style: { imageFit: 'cover', borderRadius: 14, backgroundColor: 'transparent' },
        },
        txtZone(`preset-side-title-${stamp}`, 'title', { x: textX, y: y + 8, width: textW, height: 48 }, 'Feature Headline', {
          fontSize: 26,
          fontFamily: "'Inter', sans-serif",
          fontWeight: '800',
          color: t.text,
          lineHeight: 1.2,
        }),
        txtZone(`preset-side-body-${stamp}`, 'body', { x: textX, y: y + 62, width: textW, height: Math.max(84, imgH - 66) }, 'Pair an editorial photo with 2-3 lines of concise narrative or key highlights.', {
          fontSize: 16,
          fontFamily: "'Inter', sans-serif",
          fontWeight: '400',
          color: t.subtle,
          lineHeight: 1.45,
        }),
      ]
    },
  },
  {
    id: 'quote-avatar',
    name: 'Avatar + AI Quote',
    description: 'Circular portrait paired with grounded AI insight & source line',
    category: 'editorial',
    hasAi: true,
    isBound: true,
    approxHeight: 112,
    buildZones: ({ dims, palette, anchorY, stamp }) => {
      const t = resolvePresetTokens(palette)
      const padX = Math.round(dims.width * 0.08)
      const totalW = dims.width - padX * 2
      const avatarSize = 96
      const gap = 20
      const textX = padX + avatarSize + gap
      const textW = Math.max(180, totalW - avatarSize - gap)
      const y = clampAnchorY(anchorY, 112, dims.height)

      return [
        {
          id: `preset-quote-img-${stamp}`,
          type: 'image',
          contextual: true,
          contentMode: 'ai',
          placeholder: 'portrait avatar',
          position: { x: padX, y: y + 8, width: avatarSize, height: avatarSize },
          style: { imageFit: 'cover', borderRadius: 999, backgroundColor: 'transparent' },
        },
        txtZone(
          `preset-quote-txt-${stamp}`,
          'callout',
          { x: textX, y, width: textW, height: 74 },
          '{{ai.prompt("Write 1 punchy editorial pull-quote sentence (<=100 chars) citing the top leader and verified dataset figure only. Never invent quotes or numbers. If insufficient data, summarize key figure concisely.", "text")}}',
          {
            fontSize: 18,
            fontFamily: "'Inter', sans-serif",
            fontWeight: '600',
            fontStyle: 'italic',
            color: t.text,
            lineHeight: 1.35,
          },
          { contentMode: 'bound' }
        ),
        txtZone(`preset-quote-src-${stamp}`, 'source', { x: textX, y: y + 80, width: textW, height: 28 }, '{{chart.source | fallback("Verified Dataset")}}', {
          fontSize: 12,
          fontFamily: "'Inter', sans-serif",
          fontWeight: '500',
          color: t.accent,
          lineHeight: 1.3,
        }, { contentMode: 'bound' }),
      ]
    },
  },
  {
    id: 'ranked-profile-row',
    name: 'Ranked Profile Row',
    description: 'Auto-ranked row with avatar/monogram, title, share & stat',
    category: 'bound',
    isBound: true,
    autoRank: true,
    approxHeight: 88,
    buildZones: ({ dims, palette, nextRank, anchorY, stamp }) => {
      const t = resolvePresetTokens(palette)
      const padX = Math.round(dims.width * 0.06)
      const totalW = dims.width - padX * 2
      const avatarSize = 84
      const statW = Math.round(Math.min(180, totalW * 0.24))
      const textX = padX + avatarSize + 18
      const textW = Math.max(160, totalW - avatarSize - statW - 36)
      const y = clampAnchorY(anchorY, 88, dims.height)

      return [
        {
          id: `preset-row-img-${stamp}`,
          type: 'image',
          contentMode: 'bound',
          imageBinding: rankBinding(nextRank, 'image'),
          emptyImageBehavior: 'monogram',
          missingBehavior: 'hide',
          position: { x: padX, y, width: avatarSize, height: avatarSize },
          style: { imageFit: 'cover', borderRadius: 999, backgroundColor: t.surface },
        },
        txtZone(`preset-row-name-${stamp}`, 'title', { x: textX, y: y + 6, width: textW, height: 38 }, `{{rank(${nextRank}).name | prefix("#${nextRank} ")}}`, {
          fontSize: 22,
          fontFamily: "'Inter', sans-serif",
          fontWeight: '700',
          color: t.text,
          lineHeight: 1.2,
        }, { contentMode: 'bound', missingBehavior: 'hide' }),
        txtZone(`preset-row-sub-${stamp}`, 'subtitle', { x: textX, y: y + 46, width: textW, height: 30 }, `{{rank(${nextRank}).percentage | percent(1) | suffix(" share")}}`, {
          fontSize: 14,
          fontFamily: "'Inter', sans-serif",
          fontWeight: '400',
          color: t.muted,
          lineHeight: 1.3,
        }, { contentMode: 'bound', missingBehavior: 'hide' }),
        statZone(
          `preset-row-stat-${stamp}`,
          nextRank === 1 ? 'highlight' : 'secondary',
          { x: padX + totalW - statW, y: y + 8, width: statW, height: 68 },
          rankBinding(nextRank, 'value', { format: { numberFormat: 'compact' } }),
          undefined,
          {
            valueSize: 28,
            labelSize: 11,
            valueColor: t.primary,
            labelColor: t.muted,
            textAlign: 'right',
          }
        ),
      ]
    },
  },
  {
    id: 'flag-stat-card',
    name: 'Image + Stat Card',
    description: 'Auto-ranked image, entity label, value & share KPI',
    category: 'bound',
    isBound: true,
    autoRank: true,
    approxHeight: 112,
    buildZones: ({ dims, palette, nextRank, anchorY, stamp }) => {
      const t = resolvePresetTokens(palette)
      const cardW = Math.round(Math.min(340, dims.width * 0.42))
      const x = Math.round((dims.width - cardW) / 2)
      const flagW = 54
      const flagH = 38
      const y = clampAnchorY(anchorY, 112, dims.height)

      return [
        {
          id: `preset-flag-img-${stamp}`,
          type: 'image',
          contentMode: 'bound',
          imageBinding: rankBinding(nextRank, 'image'),
          emptyImageBehavior: 'monogram',
          missingBehavior: 'hide',
          position: { x, y, width: flagW, height: flagH },
          style: { imageFit: 'cover', borderRadius: 6, backgroundColor: 'transparent' },
        },
        txtZone(`preset-flag-name-${stamp}`, 'title', { x: x + flagW + 12, y: y + 2, width: cardW - flagW - 12, height: 34 }, `{{rank(${nextRank}).name}}`, {
          fontSize: 20,
          fontFamily: "'Inter', sans-serif",
          fontWeight: '700',
          color: t.text,
          lineHeight: 1.2,
        }, { contentMode: 'bound', missingBehavior: 'hide' }),
        statZone(
          `preset-flag-stat-${stamp}`,
          nextRank === 1 ? 'highlight' : 'secondary',
          { x, y: y + flagH + 10, width: cardW, height: 64 },
          rankBinding(nextRank, 'value', { format: { numberFormat: 'compact' } }),
          rankBinding(nextRank, 'percentage', { format: { numberFormat: 'percent', decimals: 1 } }),
          {
            valueSize: 30,
            labelSize: 14,
            valueColor: t.accent,
            labelColor: t.muted,
            textAlign: 'left',
            layout: 'horizontal',
          }
        ),
      ]
    },
  },
  {
    id: 'spotlight-ai-card',
    name: '#1 Spotlight + AI Note',
    description: 'Bound leader visual with color-matched title & grounded AI summary',
    category: 'bound',
    isBound: true,
    hasAi: true,
    approxHeight: 310,
    buildZones: ({ dims, palette, anchorY, stamp }) => {
      const t = resolvePresetTokens(palette)
      const cardW = Math.round(Math.min(420, dims.width * 0.52))
      const x = Math.round((dims.width - cardW) / 2)
      const imgH = 190
      const y = clampAnchorY(anchorY, 310, dims.height)

      return [
        {
          id: `preset-spot-img-${stamp}`,
          type: 'image',
          contentMode: 'bound',
          imageBinding: rankBinding(1, 'image'),
          emptyImageBehavior: 'monogram',
          missingBehavior: 'hide',
          position: { x, y, width: cardW, height: imgH },
          style: { imageFit: 'cover', borderRadius: 14, backgroundColor: t.surface },
        },
        txtZone(`preset-spot-name-${stamp}`, 'title', { x, y: y + imgH + 12, width: cardW, height: 40 }, '{{rank(1).name}}', {
          fontSize: 24,
          fontFamily: "'Inter', sans-serif",
          fontWeight: '800',
          color: t.primary,
          textAlign: 'center',
          lineHeight: 1.2,
        }, { contentMode: 'bound', colorBinding: rankBinding(1, 'color'), missingBehavior: 'hide' }),
        txtZone(
          `preset-spot-ai-${stamp}`,
          'body',
          { x, y: y + imgH + 56, width: cardW, height: 64 },
          '{{ai.prompt("Write 1 factual sentence (<=110 chars) spotlighting #1 entity, its exact dataset metric, and share/gap vs #2 using verified dataset values only. Never invent numbers. If 1 point, state its value.", "text")}}',
          {
            fontSize: 15,
            fontFamily: "'Inter', sans-serif",
            fontWeight: '400',
            color: t.subtle,
            textAlign: 'center',
            lineHeight: 1.4,
          },
          { contentMode: 'bound' }
        ),
      ]
    },
  },

  // ─── NEW 8 PRODUCTION-GRADE DESIGNS ───────────────────────────────────────
  {
    id: 'editorial-masthead',
    name: 'Editorial Masthead',
    description: 'Serif magazine header, mono kicker & grounded AI deck',
    category: 'editorial',
    isBound: true,
    hasAi: true,
    defaultYRatio: 0.05,
    approxHeight: 168,
    buildZones: ({ dims, palette, anchorY, stamp }) => {
      const t = resolvePresetTokens(palette)
      const padX = Math.round(dims.width * 0.07)
      const w = dims.width - padX * 2
      const y = clampAnchorY(anchorY, 168, dims.height)

      return [
        txtZone(
          `preset-masthead-kicker-${stamp}`,
          'source',
          { x: padX, y, width: w, height: 24 },
          '{{chart.timePeriod | fallback("SPECIAL BRIEFING")}}',
          {
            fontSize: 11,
            fontFamily: "'JetBrains Mono', monospace",
            fontWeight: '700',
            letterSpacing: 2,
            textTransform: 'uppercase',
            color: t.accent,
            lineHeight: 1.2,
          },
          { contentMode: 'bound' }
        ),
        txtZone(
          `preset-masthead-title-${stamp}`,
          'title',
          { x: padX, y: y + 30, width: w, height: 78 },
          '{{chart.title | truncate(82) | fallback("Editorial Market Overview")}}',
          {
            fontSize: 34,
            fontFamily: "'Playfair Display', Georgia, serif",
            fontWeight: '800',
            color: t.text,
            lineHeight: 1.12,
          },
          { contentMode: 'bound' }
        ),
        txtZone(
          `preset-masthead-deck-${stamp}`,
          'subtitle',
          { x: padX, y: y + 114, width: w, height: 54 },
          '{{ai.prompt("ROLE: Editorial deck writer. MAP: Cite chart topic, #1 leader with exact value/units, and contrast vs #2 or dataset average. OUTPUT: 1 sentence <=110 chars. VALIDATION: Use ONLY verified dataset labels and numbers; never fabricate stats. MISSING: If <2 records or numbers missing, summarize scope concisely.", "text")}}',
          {
            fontSize: 15,
            fontFamily: "'Lora', Georgia, serif",
            fontWeight: '400',
            color: t.subtle,
            lineHeight: 1.45,
          },
          { contentMode: 'bound' }
        ),
      ]
    },
  },
  {
    id: 'executive-kpi-strip',
    name: 'Executive 3-KPI Strip',
    description: 'Corporate 3-column benchmark cards: Peak, Mean & Median with spread',
    category: 'corporate',
    isBound: true,
    defaultYRatio: 0.22,
    approxHeight: 128,
    buildZones: ({ dims, palette, anchorY, stamp }) => {
      const t = resolvePresetTokens(palette)
      const padX = Math.round(dims.width * 0.06)
      const w = dims.width - padX * 2
      const gap = 12
      const colW = Math.floor((w - gap * 2) / 3)
      const y = clampAnchorY(anchorY, 128, dims.height)
      const valFontSize = Math.min(30, Math.max(22, Math.round(colW * 0.13)))

      return [
        txtZone(`preset-kpi-lbl1-${stamp}`, 'callout', { x: padX, y, width: colW, height: 24 }, '#1 PEAK LEADER', {
          fontSize: 10,
          fontFamily: "'JetBrains Mono', monospace",
          fontWeight: '700',
          letterSpacing: 1.4,
          textTransform: 'uppercase',
          color: t.muted,
          textAlign: 'center',
          lineHeight: 1.2,
        }),
        statZone(
          `preset-kpi-val1-${stamp}`,
          'highlight',
          { x: padX, y: y + 30, width: colW, height: 94 },
          rankBinding(1, 'value', { format: { numberFormat: 'smartScale', fallback: '—' }, missingBehavior: 'fallback' }),
          rankBinding(1, 'name', { format: { truncate: 18, fallback: 'No record' }, missingBehavior: 'fallback' }),
          {
            valueSize: valFontSize,
            labelSize: 12,
            valueColor: t.primary,
            labelColor: t.muted,
            valueFontFamily: "'Plus Jakarta Sans', sans-serif",
            labelFontFamily: "'Plus Jakarta Sans', sans-serif",
            backgroundColor: t.surface,
            borderRadius: 12,
          },
          { colorBinding: rankBinding(1, 'color', { missingBehavior: 'fallback' }), missingBehavior: 'fallback' }
        ),
        txtZone(`preset-kpi-lbl2-${stamp}`, 'callout', { x: padX + colW + gap, y, width: colW, height: 24 }, 'DATASET MEAN', {
          fontSize: 10,
          fontFamily: "'JetBrains Mono', monospace",
          fontWeight: '700',
          letterSpacing: 1.4,
          textTransform: 'uppercase',
          color: t.muted,
          textAlign: 'center',
          lineHeight: 1.2,
        }),
        statZone(
          `preset-kpi-val2-${stamp}`,
          'secondary',
          { x: padX + colW + gap, y: y + 30, width: colW, height: 94 },
          { version: 1, selector: { domain: 'stats' }, property: 'avg', format: { numberFormat: 'smartScale', fallback: '—' } },
          { version: 1, selector: { domain: 'stats' }, property: 'count', format: { prefix: 'n = ', suffix: ' pts', fallback: 'Valid pts' } },
          {
            valueSize: valFontSize,
            labelSize: 12,
            valueColor: t.text,
            labelColor: t.muted,
            valueFontFamily: "'Plus Jakarta Sans', sans-serif",
            labelFontFamily: "'Plus Jakarta Sans', sans-serif",
            backgroundColor: t.surface,
            borderRadius: 12,
          },
          { missingBehavior: 'fallback' }
        ),
        txtZone(`preset-kpi-lbl3-${stamp}`, 'callout', { x: padX + (colW + gap) * 2, y, width: colW, height: 24 }, 'MIDPOINT MEDIAN', {
          fontSize: 10,
          fontFamily: "'JetBrains Mono', monospace",
          fontWeight: '700',
          letterSpacing: 1.4,
          textTransform: 'uppercase',
          color: t.muted,
          textAlign: 'center',
          lineHeight: 1.2,
        }),
        statZone(
          `preset-kpi-val3-${stamp}`,
          'tertiary',
          { x: padX + (colW + gap) * 2, y: y + 30, width: colW, height: 94 },
          { version: 1, selector: { domain: 'stats' }, property: 'median', format: { numberFormat: 'smartScale', fallback: '—' } },
          { version: 1, selector: { domain: 'stats' }, property: 'range', format: { numberFormat: 'smartScale', prefix: 'Spread ', fallback: 'Full range' } },
          {
            valueSize: valFontSize,
            labelSize: 12,
            valueColor: t.accent,
            labelColor: t.muted,
            valueFontFamily: "'Plus Jakarta Sans', sans-serif",
            labelFontFamily: "'Plus Jakarta Sans', sans-serif",
            backgroundColor: t.surface,
            borderRadius: 12,
          },
          { missingBehavior: 'fallback' }
        ),
      ]
    },
  },
  {
    id: 'financial-head-to-head',
    name: '#1 vs #2 Variance Card',
    description: 'Financial comparison split with tabular mono figures & peak delta',
    category: 'corporate',
    isBound: true,
    defaultYRatio: 0.36,
    approxHeight: 152,
    buildZones: ({ dims, palette, anchorY, stamp }) => {
      const t = resolvePresetTokens(palette)
      const padX = Math.round(dims.width * 0.06)
      const w = dims.width - padX * 2
      const gap = 14
      const colW = Math.floor((w - gap) / 2)
      const y = clampAnchorY(anchorY, 152, dims.height)

      return [
        txtZone(`preset-h2h-n1-${stamp}`, 'title', { x: padX, y, width: colW, height: 30 }, '{{rank(1).name | prefix("#1 · ") | truncate(24)}}', {
          fontSize: 16,
          fontFamily: "'DM Sans', sans-serif",
          fontWeight: '700',
          color: t.primary,
          lineHeight: 1.2,
        }, { contentMode: 'bound', colorBinding: rankBinding(1, 'color'), missingBehavior: 'hide' }),
        statZone(
          `preset-h2h-s1-${stamp}`,
          'highlight',
          { x: padX, y: y + 36, width: colW, height: 76 },
          rankBinding(1, 'value', { format: { numberFormat: 'smartScale', fallback: '—' } }),
          rankBinding(1, 'percentage', { format: { numberFormat: 'percent', decimals: 1, suffix: ' share', fallback: '' } }),
          {
            valueSize: 28,
            labelSize: 11,
            valueColor: t.text,
            labelColor: t.muted,
            valueFontFamily: "'JetBrains Mono', monospace",
            labelFontFamily: "'DM Sans', sans-serif",
            textAlign: 'left',
            backgroundColor: t.surface,
            borderRadius: 12,
          }
        ),
        txtZone(`preset-h2h-n2-${stamp}`, 'title', { x: padX + colW + gap, y, width: colW, height: 30 }, '{{rank(2).name | prefix("#2 · ") | truncate(24)}}', {
          fontSize: 16,
          fontFamily: "'DM Sans', sans-serif",
          fontWeight: '700',
          color: t.text,
          lineHeight: 1.2,
        }, { contentMode: 'bound', missingBehavior: 'hide' }),
        statZone(
          `preset-h2h-s2-${stamp}`,
          'secondary',
          { x: padX + colW + gap, y: y + 36, width: colW, height: 76 },
          rankBinding(2, 'value', { format: { numberFormat: 'smartScale', fallback: '—' } }),
          rankBinding(2, 'deltaFromMax', { format: { numberFormat: 'smartScale', prefix: 'vs #1: ', fallback: '' } }),
          {
            valueSize: 28,
            labelSize: 11,
            valueColor: t.text,
            labelColor: t.muted,
            valueFontFamily: "'JetBrains Mono', monospace",
            labelFontFamily: "'DM Sans', sans-serif",
            textAlign: 'left',
            backgroundColor: t.surface,
            borderRadius: 12,
          }
        ),
        txtZone(
          `preset-h2h-gap-${stamp}`,
          'callout',
          { x: padX, y: y + 122, width: w, height: 30 },
          '{{rank(2).deltaFromMax | smartScale | prefix("VARIANCE VS #1: ")}}',
          {
            fontSize: 11,
            fontFamily: "'JetBrains Mono', monospace",
            fontWeight: '600',
            color: t.subtle,
            backgroundColor: t.surfaceAlt,
            borderRadius: 8,
            textAlign: 'center',
            lineHeight: 2,
          },
          { contentMode: 'bound', missingBehavior: 'hide' }
        ),
      ]
    },
  },
  {
    id: 'verified-ai-takeaway',
    name: 'AI Analytical Callout',
    description: 'Editorial insight badge & card with 2 grounded bullet takeaways',
    category: 'editorial',
    isBound: true,
    hasAi: true,
    defaultYRatio: 0.56,
    approxHeight: 144,
    buildZones: ({ dims, palette, anchorY, stamp }) => {
      const t = resolvePresetTokens(palette)
      const padX = Math.round(dims.width * 0.07)
      const w = dims.width - padX * 2
      const y = clampAnchorY(anchorY, 144, dims.height)

      return [
        txtZone(`preset-callout-pill-${stamp}`, 'callout', { x: padX, y, width: 126, height: 26 }, 'KEY INSIGHT', {
          fontSize: 10,
          fontFamily: "'DM Sans', sans-serif",
          fontWeight: '800',
          letterSpacing: 1.5,
          textTransform: 'uppercase',
          color: t.accentContrast,
          backgroundColor: t.accent,
          borderRadius: 6,
          textAlign: 'center',
          lineHeight: 1.8,
        }),
        txtZone(
          `preset-callout-series-${stamp}`,
          'source',
          { x: padX + 138, y: y + 2, width: Math.max(120, w - 138), height: 24 },
          '{{chart.subtitle | truncate(32) | fallback("VERIFIED DATASET")}}',
          {
            fontSize: 10,
            fontFamily: "'JetBrains Mono', monospace",
            fontWeight: '500',
            color: t.muted,
            lineHeight: 1.3,
          },
          { contentMode: 'bound' }
        ),
        txtZone(
          `preset-callout-body-${stamp}`,
          'body',
          { x: padX, y: y + 36, width: w, height: 104 },
          '{{ai.prompt("STRUCTURE: Strictly 2 short factual bullets starting with • (<=175 chars total). 1) Top record exact label, value, and share if valid. 2) Spread or contrast vs #2 or median. RULE: Match dataset numbers verbatim; never invent statistics or causes. MISSING: If <2 points, output 1 bullet for available data.", "text")}}',
          {
            fontSize: 14,
            fontFamily: "'Plus Jakarta Sans', sans-serif",
            fontWeight: '500',
            color: t.text,
            backgroundColor: t.surface,
            borderRadius: 12,
            lineHeight: 1.48,
          },
          { contentMode: 'bound' }
        ),
      ]
    },
  },
  {
    id: 'podium-top-3',
    name: 'Top 3 Ranked Podium',
    description: 'Stepped 3-column podium with monograms, tinted pills & smartScale KPIs',
    category: 'infographic',
    isBound: true,
    defaultYRatio: 0.34,
    approxHeight: 210,
    buildZones: ({ dims, palette, anchorY, stamp }) => {
      const t = resolvePresetTokens(palette)
      const padX = Math.round(dims.width * 0.05)
      const w = dims.width - padX * 2
      const gap = 14
      const colW = Math.floor((w - gap * 2) / 3)
      const maxH = 210
      const y = clampAnchorY(anchorY, maxH, dims.height)
      const zones: FormatZone[] = []

      for (let i = 0; i < 3; i++) {
        const rank = i + 1
        const colH = rank === 1 ? 210 : rank === 2 ? 194 : 178
        const colX = padX + i * (colW + gap)
        const colY = y + (maxH - colH)
        const optMissing = rank > 1 ? 'hide' : undefined
        const avatarSize = 48
        const avatarX = colX + Math.round((colW - avatarSize) / 2)

        zones.push(
          {
            id: `preset-pod-img-${rank}-${stamp}`,
            type: 'image',
            contentMode: 'bound',
            imageBinding: rankBinding(rank, 'image'),
            emptyImageBehavior: 'monogram',
            missingBehavior: optMissing,
            position: { x: avatarX, y: colY + 6, width: avatarSize, height: avatarSize },
            style: { imageFit: 'cover', borderRadius: 999, backgroundColor: t.surfaceAlt },
          },
          txtZone(
            `preset-pod-name-${rank}-${stamp}`,
            'title',
            { x: colX + 8, y: colY + 60, width: colW - 16, height: 32 },
            `{{rank(${rank}).name | prefix("#${rank} ") | truncate(18)}}`,
            {
              fontSize: 15,
              fontFamily: "'Space Grotesk', sans-serif",
              fontWeight: '700',
              color: t.text,
              backgroundColor: t.surfaceAlt,
              borderRadius: 8,
              textAlign: 'center',
              lineHeight: 1.5,
            },
            {
              contentMode: 'bound',
              backgroundColorBinding: rankBinding(rank, 'color', {
                format: { alpha: 0.18 },
                missingBehavior: optMissing,
              }),
              ...(optMissing ? { missingBehavior: optMissing } : {}),
            }
          ),
          statZone(
            `preset-pod-stat-${rank}-${stamp}`,
            rank === 1 ? 'highlight' : rank === 2 ? 'secondary' : 'tertiary',
            { x: colX + 8, y: colY + 98, width: colW - 16, height: Math.max(58, colH - 98) },
            rankBinding(rank, 'value', { format: { numberFormat: 'smartScale', fallback: '—' } }),
            rankBinding(rank, 'percentage', { format: { numberFormat: 'percent', decimals: 1, suffix: ' share', fallback: '' } }),
            {
              valueSize: Math.min(26, Math.max(20, Math.round(colW * 0.11))),
              labelSize: 11,
              valueColor: t.primary,
              labelColor: t.muted,
              valueFontFamily: "'Space Grotesk', sans-serif",
              labelFontFamily: "'Inter', sans-serif",
              backgroundColor: t.surface,
              borderRadius: 14,
            },
            {
              colorBinding: rankBinding(rank, 'color', { missingBehavior: optMissing }),
              backgroundColorBinding: rankBinding(rank, 'color', {
                format: { alpha: 0.14 },
                missingBehavior: optMissing,
              }),
            }
          )
        )
      }
      return zones
    },
  },
  {
    id: 'swiss-spectrum-extremes',
    name: 'Peak vs. Baseline Split',
    description: 'Swiss spectrum layout comparing highest & lowest record with range',
    category: 'infographic',
    isBound: true,
    defaultYRatio: 0.72,
    approxHeight: 120,
    buildZones: ({ dims, palette, anchorY, stamp }) => {
      const t = resolvePresetTokens(palette)
      const padX = Math.round(dims.width * 0.06)
      const w = dims.width - padX * 2
      const y = clampAnchorY(anchorY, 120, dims.height)
      const gap = 12
      const sideW = Math.round(w * 0.34)
      const midW = w - sideW * 2 - gap * 2
      const midX = padX + sideW + gap
      const rightX = midX + midW + gap

      return [
        txtZone(`preset-spec-top-tag-${stamp}`, 'callout', { x: padX, y, width: sideW, height: 22 }, 'HIGHEST PEAK', {
          fontSize: 10,
          fontFamily: "'JetBrains Mono', monospace",
          fontWeight: '700',
          letterSpacing: 1.4,
          color: t.primary,
          lineHeight: 1.2,
        }),
        statZone(
          `preset-spec-top-stat-${stamp}`,
          'highlight',
          { x: padX, y: y + 26, width: sideW, height: 90 },
          rankBinding(1, 'value', { format: { numberFormat: 'smartScale', fallback: '—' }, missingBehavior: 'fallback' }),
          rankBinding(1, 'name', { format: { truncate: 20, fallback: '—' }, missingBehavior: 'fallback' }),
          {
            valueSize: 26,
            labelSize: 13,
            valueColor: t.primary,
            labelColor: t.subtle,
            valueFontFamily: "'JetBrains Mono', monospace",
            labelFontFamily: "'DM Sans', sans-serif",
            textAlign: 'left',
            backgroundColor: t.surface,
            borderRadius: 12,
          },
          { colorBinding: rankBinding(1, 'color', { missingBehavior: 'fallback' }), missingBehavior: 'fallback' }
        ),
        txtZone(
          `preset-spec-range-${stamp}`,
          'callout',
          { x: midX, y: y + 32, width: midW, height: 30 },
          '{{stats.range | smartScale | prefix("SPREAD ") | fallback("—")}}',
          {
            fontSize: 11,
            fontFamily: "'JetBrains Mono', monospace",
            fontWeight: '700',
            color: t.subtle,
            backgroundColor: t.surfaceAlt,
            borderRadius: 8,
            textAlign: 'center',
            lineHeight: 1.9,
          },
          { contentMode: 'bound' }
        ),
        txtZone(
          `preset-spec-med-${stamp}`,
          'source',
          { x: midX, y: y + 68, width: midW, height: 26 },
          '{{stats.median | smartScale | prefix("Median ") | fallback("—")}}',
          {
            fontSize: 11,
            fontFamily: "'DM Sans', sans-serif",
            fontWeight: '500',
            color: t.muted,
            textAlign: 'center',
            lineHeight: 1.3,
          },
          { contentMode: 'bound' }
        ),
        txtZone(`preset-spec-low-tag-${stamp}`, 'callout', { x: rightX, y, width: sideW, height: 22 }, 'LOWEST BASELINE', {
          fontSize: 10,
          fontFamily: "'JetBrains Mono', monospace",
          fontWeight: '700',
          letterSpacing: 1.4,
          color: t.muted,
          textAlign: 'right',
          lineHeight: 1.2,
        }),
        statZone(
          `preset-spec-low-stat-${stamp}`,
          'tertiary',
          { x: rightX, y: y + 26, width: sideW, height: 90 },
          {
            version: 1,
            selector: { domain: 'record', mode: 'rankAsc', position: 1 },
            property: 'value',
            format: { numberFormat: 'smartScale', fallback: '—' },
            missingBehavior: 'fallback',
          },
          {
            version: 1,
            selector: { domain: 'record', mode: 'rankAsc', position: 1 },
            property: 'name',
            format: { truncate: 20, fallback: '—' },
            missingBehavior: 'fallback',
          },
          {
            valueSize: 26,
            labelSize: 13,
            valueColor: t.subtle,
            labelColor: t.muted,
            valueFontFamily: "'JetBrains Mono', monospace",
            labelFontFamily: "'DM Sans', sans-serif",
            textAlign: 'right',
            backgroundColor: t.surface,
            borderRadius: 12,
          },
          { missingBehavior: 'fallback' }
        ),
      ]
    },
  },
  {
    id: 'minimal-report-footer',
    name: 'Minimalist Source Footer',
    description: 'Swiss monospace footer with source, period & entity ledger',
    category: 'corporate',
    isBound: true,
    defaultYRatio: 0.90,
    approxHeight: 38,
    buildZones: ({ dims, palette, anchorY, stamp }) => {
      const t = resolvePresetTokens(palette)
      const padX = Math.round(dims.width * 0.06)
      const w = dims.width - padX * 2
      const y = clampAnchorY(anchorY, 38, dims.height)
      const leftW = Math.round(w * 0.48)
      const midW = Math.round(w * 0.24)
      const rightW = w - leftW - midW

      return [
        txtZone(`preset-ftr-src-${stamp}`, 'source', { x: padX, y, width: leftW, height: 34 }, '{{chart.source | prefix("SOURCE: ") | truncate(56) | fallback("SOURCE: Verified Dataset")}}', {
          fontSize: 11,
          fontFamily: "'IBM Plex Mono', monospace",
          fontWeight: '500',
          color: t.muted,
          lineHeight: 1.3,
        }, { contentMode: 'bound' }),
        txtZone(`preset-ftr-period-${stamp}`, 'source', { x: padX + leftW, y, width: midW, height: 34 }, '{{chart.timePeriod | truncate(18) | fallback("CURRENT SERIES")}}', {
          fontSize: 11,
          fontFamily: "'IBM Plex Mono', monospace",
          fontWeight: '500',
          textTransform: 'uppercase',
          color: t.muted,
          textAlign: 'center',
          lineHeight: 1.3,
        }, { contentMode: 'bound' }),
        txtZone(`preset-ftr-meta-${stamp}`, 'source', { x: padX + leftW + midW, y, width: rightW, height: 34 }, '{{stats.count | suffix(" ITEMS") | fallback("0 ITEMS")}}', {
          fontSize: 11,
          fontFamily: "'IBM Plex Mono', monospace",
          fontWeight: '600',
          color: t.primary,
          textAlign: 'right',
          lineHeight: 1.3,
        }, { contentMode: 'bound' }),
      ]
    },
  },
  {
    id: 'social-stat-poster',
    name: 'Bold Social Stat Drop',
    description: 'High-impact social card with contrast pill, condensed figure & AI hook',
    category: 'social',
    isBound: true,
    hasAi: true,
    defaultYRatio: 0.25,
    approxHeight: 240,
    buildZones: ({ dims, palette, anchorY, stamp }) => {
      const t = resolvePresetTokens(palette)
      const cardW = Math.round(Math.min(540, dims.width * 0.78))
      const x = Math.round((dims.width - cardW) / 2)
      const y = clampAnchorY(anchorY, 240, dims.height)
      const pillW = 190

      return [
        txtZone(
          `preset-soc-pill-${stamp}`,
          'callout',
          { x: x + Math.round((cardW - pillW) / 2), y, width: pillW, height: 28 },
          '#1 TOP PERFORMER',
          {
            fontSize: 11,
            fontFamily: "'Space Grotesk', sans-serif",
            fontWeight: '800',
            letterSpacing: 1.5,
            textTransform: 'uppercase',
            color: t.primaryContrast,
            backgroundColor: t.primary,
            borderRadius: 999,
            textAlign: 'center',
            lineHeight: 1.82,
          },
          {
            colorBinding: rankBinding(1, 'color', { format: { contrastText: true }, missingBehavior: 'fallback' }),
            backgroundColorBinding: rankBinding(1, 'color', { missingBehavior: 'fallback' }),
          }
        ),
        statZone(
          `preset-soc-hero-${stamp}`,
          'highlight',
          { x, y: y + 36, width: cardW, height: 124 },
          rankBinding(1, 'value', { format: { numberFormat: 'smartScale', fallback: '—' }, missingBehavior: 'fallback' }),
          rankBinding(1, 'name', { format: { truncate: 28, fallback: 'Leading Entity' }, missingBehavior: 'fallback' }),
          {
            valueSize: 58,
            labelSize: 20,
            valueColor: t.text,
            labelColor: t.primary,
            valueFontWeight: '400',
            valueFontFamily: "'Bebas Neue', sans-serif",
            labelFontFamily: "'Space Grotesk', sans-serif",
            backgroundColor: t.surface,
            borderRadius: 18,
          },
          {
            colorBinding: rankBinding(1, 'color', { missingBehavior: 'fallback' }),
            missingBehavior: 'fallback',
          }
        ),
        txtZone(
          `preset-soc-hook-${stamp}`,
          'body',
          { x: x + 16, y: y + 172, width: cardW - 32, height: 60 },
          '{{ai.prompt("Write 1 punchy social-media hook sentence (<=90 chars) explaining why #1 stands out vs #2 or dataset average. Use ONLY exact dataset labels and values; never invent numbers or predictions. MISSING: If <2 points, highlight the verified #1 metric cleanly.", "text")}}',
          {
            fontSize: 14,
            fontFamily: "'DM Sans', sans-serif",
            fontWeight: '500',
            color: t.subtle,
            textAlign: 'center',
            lineHeight: 1.4,
          },
          { contentMode: 'bound' }
        ),
      ]
    },
  },
]
