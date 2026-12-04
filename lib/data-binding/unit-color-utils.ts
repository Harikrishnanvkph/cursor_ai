/**
 * Shared deterministic unit parsing, scale promotion, and WCAG color utilities
 * for the Dynamic Data Binding Engine (`data-normalizer` & `binding-resolver`).
 */

import type { NormalizedUnitMeta } from './binding-types'

const TIGHT_SUFFIXES = new Set(['K', 'M', 'B', 'T', '%', 's', 'ms', '°', '°C', '°F'])

const SCALE_DEFS = [
  { threshold: 1e12, short: 'T', long: 'Trillion' },
  { threshold: 1e9, short: 'B', long: 'Billion' },
  { threshold: 1e6, short: 'M', long: 'Million' },
  { threshold: 1e3, short: 'K', long: 'Thousand' },
] as const

/** Join prefix, formatted numeric string, and unit suffix with clean natural spacing */
export function joinUnitParts(prefix: string, numStr: string, suffix: string): string {
  const p = prefix || ''
  const s = (suffix || '').trim()
  if (!s) return `${p}${numStr}`
  if (TIGHT_SUFFIXES.has(s) || /^[^a-zA-Z]/.test(s)) {
    return `${p}${numStr}${s}`
  }
  return `${p}${numStr} ${s}`
}

/**
 * Deterministically derive `NormalizedUnitMeta` from explicit AI hints (`unitMeta`),
 * dataset unit strings (`"USD Billions"`, `"$B"`, `"%"`), and axis titles.
 */
export function inferUnitMeta(
  rawUnitStr: string,
  explicitMeta?: Partial<NormalizedUnitMeta> | null,
  chartTitleHint = ''
): NormalizedUnitMeta {
  const combinedHint = `${rawUnitStr || ''} ${chartTitleHint || ''}`.trim()
  const lowerUnit = String(rawUnitStr || '').toLowerCase()

  let prefix = ''
  let suffix = ''
  let isAdditive = true
  let collectiveNoun = ''

  if (lowerUnit.includes('usd') || lowerUnit.includes('dollar') || rawUnitStr.includes('$')) {
    prefix = '$'
  } else if (lowerUnit.includes('eur') || rawUnitStr.includes('€')) {
    prefix = '€'
  } else if (lowerUnit.includes('gbp') || lowerUnit.includes('pound') || rawUnitStr.includes('£')) {
    prefix = '£'
  } else if (lowerUnit.includes('inr') || lowerUnit.includes('rupee') || rawUnitStr.includes('₹')) {
    prefix = '₹'
  } else if (lowerUnit.includes('jpy') || lowerUnit.includes('yen') || rawUnitStr.includes('¥')) {
    prefix = '¥'
  }

  if (/\btrillion(s)?\b/i.test(rawUnitStr) || /\b[T]\b/.test(rawUnitStr) || /\$\s*T\b/i.test(rawUnitStr)) {
    suffix = 'T'
  } else if (/\bbillion(s)?\b/i.test(rawUnitStr) || /\b[B]\b/.test(rawUnitStr) || /\$\s*B\b/i.test(rawUnitStr)) {
    suffix = 'B'
  } else if (/\bmillion(s)?\b/i.test(rawUnitStr) || /\b[M]\b/.test(rawUnitStr) || /\$\s*M\b/i.test(rawUnitStr)) {
    suffix = 'M'
  } else if (/\bthousand(s)?\b/i.test(rawUnitStr) || /\b[K]\b/.test(rawUnitStr)) {
    suffix = 'K'
  } else if (/\bcrore(s)?\b|\bcr\b/i.test(rawUnitStr)) {
    suffix = 'Cr'
  } else if (rawUnitStr.includes('%') || /\bpercent(age)?\b/i.test(rawUnitStr)) {
    suffix = '%'
  } else if (/°\s*[CF]/i.test(rawUnitStr)) {
    const m = rawUnitStr.match(/°\s*[CF]/i)
    suffix = m ? m[0].replace(/\s+/g, '').toUpperCase() : '°'
  } else if (/\b(km\/h|mph|m\/s|ms|kg|lb|lbs|ly|pts)\b/i.test(rawUnitStr)) {
    const m = rawUnitStr.match(/\b(km\/h|mph|m\/s|ms|kg|lb|lbs|ly|pts)\b/i)
    suffix = m ? m[0] : ''
  } else if (/\bsec(ond)?s?\b|^s$/i.test(rawUnitStr.trim())) {
    suffix = 's'
  } else if (rawUnitStr && !prefix && rawUnitStr.trim().length <= 16) {
    suffix = rawUnitStr.trim()
  }

  // Non-additive domains (never sum percentages, rates, speeds, temperatures, scores, rankings)
  if (
    suffix === '%' ||
    /%|\b(percent|percentage|rate|ratio|score|index|rank|mph|km\/h|m\/s|sec|seconds|ms|avg|average|mean|median|temperature|celsius|fahrenheit|density|margin)\b|°/i.test(
      combinedHint
    )
  ) {
    isAdditive = false
  }

  if (explicitMeta && typeof explicitMeta === 'object') {
    if (typeof explicitMeta.prefix === 'string') prefix = explicitMeta.prefix.slice(0, 12)
    if (typeof explicitMeta.suffix === 'string') suffix = explicitMeta.suffix.slice(0, 24)
    if (typeof explicitMeta.isAdditive === 'boolean') isAdditive = explicitMeta.isAdditive
    if (typeof explicitMeta.collectiveNoun === 'string') collectiveNoun = explicitMeta.collectiveNoun.slice(0, 60)
  }

  return { prefix, suffix, isAdditive, collectiveNoun }
}

/** Return the numeric base multiplier implied by a suffix (`B` → `1e9`, `M` → `1e6`, etc.) */
export function getSuffixMultiplier(suffix: string): number {
  const s = (suffix || '').trim().toLowerCase()
  if (s === 't' || s === 'trillion') return 1e12
  if (s === 'b' || s === 'billion') return 1e9
  if (s === 'm' || s === 'million') return 1e6
  if (s === 'k' || s === 'thousand') return 1e3
  return 1
}

/** Format a number with the chart's unit prefix and suffix (`823.5` + `{ prefix: '$', suffix: 'B' }` → `"$823.5B"`) */
export function formatAutoUnitValue(
  num: number,
  unitMeta: NormalizedUnitMeta,
  decimals?: number
): string {
  const d =
    typeof decimals === 'number' && Number.isInteger(decimals)
      ? Math.max(0, Math.min(6, decimals))
      : undefined
  const numStr =
    d !== undefined
      ? num.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d })
      : num.toLocaleString(undefined, { maximumFractionDigits: 4 })
  return joinUnitParts(unitMeta.prefix, numStr, unitMeta.suffix)
}

/**
 * Promote numbers across K / M / B / T magnitude tiers while preserving currency prefix.
 * E.g. `1834.5` with `{ prefix: '$', suffix: 'B' }` → `"$1.83T"` (or `"$1.8345 Trillion"` when `long=true, decimals=4`).
 */
export function formatSmartScaleValue(
  num: number,
  unitMeta: NormalizedUnitMeta,
  options?: { long?: boolean; decimals?: number }
): string {
  const long = Boolean(options?.long)
  const explicitDecimals =
    typeof options?.decimals === 'number' && Number.isInteger(options.decimals)
      ? Math.max(0, Math.min(6, options.decimals))
      : undefined

  // Non-scalable suffixes (%, temperatures, speeds, units) keep original scale via autoUnit
  const baseMult = getSuffixMultiplier(unitMeta.suffix)
  if (unitMeta.suffix && baseMult === 1 && !/^\s*$/.test(unitMeta.suffix)) {
    return formatAutoUnitValue(num, unitMeta, explicitDecimals)
  }

  const sign = num < 0 ? '-' : ''
  const absTotal = Math.abs(num) * baseMult

  for (const tier of SCALE_DEFS) {
    if (absTotal >= tier.threshold) {
      const scaled = absTotal / tier.threshold
      const formattedNum =
        explicitDecimals !== undefined
          ? scaled.toLocaleString(undefined, {
              minimumFractionDigits: explicitDecimals,
              maximumFractionDigits: explicitDecimals,
            })
          : scaled.toLocaleString(undefined, {
              maximumFractionDigits: 2,
            })
      return joinUnitParts(
        `${sign}${unitMeta.prefix || ''}`,
        formattedNum,
        long ? tier.long : tier.short
      )
    }
  }

  return formatAutoUnitValue(num, unitMeta, explicitDecimals)
}

/** Format a signed delta number (`+14.2`, `-3.1`) optionally with chart unitMeta */
export function formatSignedValue(
  num: number,
  unitMeta?: NormalizedUnitMeta | null,
  decimals?: number
): string {
  const absVal = Math.abs(num)
  const sign = num > 0 ? '+' : num < 0 ? '-' : ''
  const d =
    typeof decimals === 'number' && Number.isInteger(decimals)
      ? Math.max(0, Math.min(6, decimals))
      : undefined
  const formattedNum =
    d !== undefined
      ? absVal.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d })
      : absVal.toLocaleString(undefined, { maximumFractionDigits: 4 })
  if (unitMeta) {
    return `${sign}${joinUnitParts(unitMeta.prefix, formattedNum, unitMeta.suffix)}`
  }
  return `${sign}${formattedNum}`
}

/** Parse hex (`#rgb`, `#rrggbb`, `#rrggbbaa`) or `rgb(...)` / `rgba(...)` into `[r, g, b]` (0..255) */
export function parseColorToRgb(colorStr: string): [number, number, number] | null {
  if (!colorStr || typeof colorStr !== 'string') return null
  const trimmed = colorStr.trim()

  if (trimmed.startsWith('#')) {
    const hex = trimmed.slice(1)
    if (hex.length === 3 || hex.length === 4) {
      const r = parseInt(hex[0] + hex[0], 16)
      const g = parseInt(hex[1] + hex[1], 16)
      const b = parseInt(hex[2] + hex[2], 16)
      if ([r, g, b].every(Number.isFinite)) return [r, g, b]
    }
    if (hex.length === 6 || hex.length === 8) {
      const r = parseInt(hex.slice(0, 2), 16)
      const g = parseInt(hex.slice(2, 4), 16)
      const b = parseInt(hex.slice(4, 6), 16)
      if ([r, g, b].every(Number.isFinite)) return [r, g, b]
    }
    return null
  }

  const rgbMatch = trimmed.match(
    /^rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)(?:\s*,\s*[\d.]+)?\s*\)$/i
  )
  if (rgbMatch) {
    const r = Math.max(0, Math.min(255, Math.round(Number(rgbMatch[1]))))
    const g = Math.max(0, Math.min(255, Math.round(Number(rgbMatch[2]))))
    const b = Math.max(0, Math.min(255, Math.round(Number(rgbMatch[3]))))
    if ([r, g, b].every(Number.isFinite)) return [r, g, b]
  }

  return null
}

/** Convert any hex/rgb color into `rgba(r, g, b, alpha)` */
export function applyColorAlpha(colorStr: string, alpha = 0.12): string {
  const rgb = parseColorToRgb(colorStr)
  if (!rgb) return colorStr
  const clamped = Math.max(0, Math.min(1, Number.isFinite(alpha) ? alpha : 0.12))
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${Number(clamped.toFixed(3))})`
}

/** Compute W3C relative luminance and return `'#0f172a'` for light surfaces or `'#ffffff'` for dark surfaces */
export function computeContrastTextColor(colorStr: string): string {
  const rgb = parseColorToRgb(colorStr)
  if (!rgb) return '#0f172a'
  const toLinear = (c: number) => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
  }
  const luminance = 0.2126 * toLinear(rgb[0]) + 0.7152 * toLinear(rgb[1]) + 0.0722 * toLinear(rgb[2])
  return luminance > 0.52 ? '#0f172a' : '#ffffff'
}

/** Derive 1-2 uppercase monogram initials from a label ("Elon Musk" -> "EM", "Apple" -> "AP") */
export function deriveInitials(name: string): string {
  const clean = String(name || '')
    .trim()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!clean) return '?'
  const words = clean.split(' ').filter(Boolean)
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase()
  }
  return words[0].slice(0, 2).toUpperCase()
}
