/**
 * Dynamic Data Binding Engine — Safe Evaluator & Formatter
 *
 * Evaluates parsed AST nodes and structured `DataBindingConfig` objects against
 * an immutable `NormalizedBindingContext`. Zero eval, null-safe, XSS-safe.
 */

import type {
  BindingFilter,
  BindingResolutionResult,
  DataBindingConfig,
  DatasetScope,
  NormalizedBindingContext,
  NormalizedDataset,
  NormalizedRecord,
  ParsedBindingExpression,
  TemplateStringResolutionResult,
} from './binding-types'
import {
  BINDING_TOKEN_REGEX,
  computeCustomAiSlotKey,
  formatOptionsToFilters,
  hasBindingTokens,
  parseBindingExpression,
} from './expression-parser'
import {
  applyColorAlpha,
  computeContrastTextColor,
  formatAutoUnitValue,
  formatSignedValue,
  formatSmartScaleValue,
  inferUnitMeta,
} from './unit-color-utils'

// ============================================================================
// HTML ESCAPING (XSS PROTECTION FOR DYNAMIC VALUES)
// ============================================================================

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

// ============================================================================
// DATASET & RECORD LOOKUP
// ============================================================================

function resolveDataset(
  scope: DatasetScope | undefined,
  context: NormalizedBindingContext
): NormalizedDataset | undefined {
  if (!context.datasets || context.datasets.length === 0) return undefined

  if (!scope || scope.type === 'active') {
    return context.datasets[context.activeDatasetIndex] ?? context.datasets[0]
  }

  if (scope.type === 'number') {
    return context.datasets[scope.value - 1]
  }

  if (scope.type === 'name') {
    const target = scope.value.trim().toLowerCase()
    return context.datasets.find((d) => d.label.trim().toLowerCase() === target)
  }

  return undefined
}

function resolveRecord(
  selector: Extract<ParsedBindingExpression['selector'], { domain: 'record' }>,
  dataset: NormalizedDataset | undefined,
  context: NormalizedBindingContext
): NormalizedRecord | undefined {
  if (selector.mode === 'item') {
    return context.item
  }
  if (!dataset) return undefined

  switch (selector.mode) {
    case 'rank':
      return dataset.rankedRecords[selector.position - 1]
    case 'rankAsc':
      return dataset.rankedAscRecords[selector.position - 1]
    case 'display':
      return dataset.displayRecords[selector.position - 1]
    case 'point':
      return dataset.records[selector.position - 1]
    case 'index':
      return dataset.records[selector.position]
    case 'id':
      return dataset.recordsById.get(selector.id)
    case 'entity':
      return dataset.recordsByName.get(selector.name.trim().toLowerCase())
    default:
      return undefined
  }
}

// ============================================================================
// SAFE PROPERTY EXTRACTION (NO PROTOTYPE TRAVERSAL)
// ============================================================================

const FORBIDDEN_KEYS = new Set(['__proto__', 'prototype', 'constructor'])

function readRecordProperty(
  record: NormalizedRecord,
  property: string
): string | number | boolean | null | undefined {
  const parts = property.split('.')
  if (parts.some((p) => FORBIDDEN_KEYS.has(p))) return undefined

  const head = parts[0]

  // Nested meta.* lookup
  if (head === 'meta' && parts.length === 2) {
    const key = parts[1]
    if (Object.prototype.hasOwnProperty.call(record.meta, key)) {
      return record.meta[key]
    }
    return undefined
  }

  // Direct record properties + ergonomic aliases
  switch (head) {
    case 'id':
      return record.id
    case 'name':
    case 'label':
      return record.name
    case 'customLabel':
      return record.customLabel
    case 'value':
      return record.value
    case 'x':
      return record.x
    case 'y':
      return record.y
    case 'r':
      return record.r
    case 'rank':
      return record.rank
    case 'rankAsc':
      return record.rankAsc
    case 'displayOrder':
      return record.displayOrder
    case 'rowNumber':
    case 'index':
      return head === 'index' ? record.originalIndex : record.rowNumber
    case 'visible':
      return record.visible
    case 'percentage':
    case 'percent':
    case 'share':
      return record.percentage
    case 'ratioToMax':
      return record.ratioToMax
    case 'percentOfMax':
      return record.percentOfMax
    case 'polarity':
      return record.polarity
    case 'isLeader':
      return record.isLeader
    case 'seriesDelta':
      return record.seriesDelta
    case 'seriesChangePct':
      return record.seriesChangePct
    case 'initials':
      return record.initials
    case 'deltaFromMax':
      return record.deltaFromMax
    case 'deltaFromAvg':
      return record.deltaFromAvg
    case 'deltaFromPrev':
      return record.deltaFromPrev
    case 'color':
      return record.color
    case 'borderColor':
      return record.borderColor
    case 'image':
      return record.image
    case 'logo':
      return record.logo
    case 'flag':
      return record.flag
    case 'icon':
      return record.icon
    case 'url':
      return record.url
    case 'unit':
      return record.unit
    case 'subtitle':
      return record.meta.subtitle
    case 'organization':
      return record.meta.organization
    default:
      // Fallback: check flat custom metadata bag if user wrote `rank(1).sector`
      if (parts.length === 1 && Object.prototype.hasOwnProperty.call(record.meta, head)) {
        return record.meta[head]
      }
      return undefined
  }
}

function readStatsProperty(
  dataset: NormalizedDataset,
  property: string
): number | string | null | undefined {
  switch (property) {
    case 'count':
      return dataset.stats.count
    case 'visibleCount':
      return dataset.stats.visibleCount
    case 'validNumericCount':
      return dataset.stats.validNumericCount
    case 'sum':
    case 'total':
      return dataset.stats.sum
    case 'sumAbs':
      return dataset.stats.sumAbs
    case 'avg':
    case 'average':
    case 'mean':
      return dataset.stats.avg
    case 'median':
      return dataset.stats.median
    case 'min':
      return dataset.stats.min
    case 'max':
      return dataset.stats.max
    case 'range':
      return dataset.stats.range
    case 'stdDev':
      return dataset.stats.stdDev
    default:
      return undefined
  }
}

function readDatasetProperty(
  dataset: NormalizedDataset,
  property: string
): string | number | boolean | undefined {
  switch (property) {
    case 'label':
    case 'name':
      return dataset.label
    case 'unit':
      return dataset.unit
    case 'chartType':
      return dataset.chartType
    case 'count':
      return dataset.stats.count
    case 'visible':
      return dataset.visible
    case 'number':
      return dataset.number
    default:
      return undefined
  }
}

function readChartProperty(
  context: NormalizedBindingContext,
  property: string
): string | boolean | undefined {
  switch (property) {
    case 'title':
      return context.chart.title
    case 'subtitle':
      return context.chart.subtitle
    case 'chartType':
    case 'type':
      return context.chart.chartType
    case 'chartMode':
    case 'mode':
      return context.chart.chartMode
    case 'xAxisTitle':
      return context.chart.xAxisTitle
    case 'yAxisTitle':
      return context.chart.yAxisTitle
    case 'unit':
      return context.chart.unit
    case 'unitPrefix':
      return context.chart.unitMeta?.prefix ?? ''
    case 'unitSuffix':
      return context.chart.unitMeta?.suffix ?? ''
    case 'collectiveNoun':
      return context.chart.unitMeta?.collectiveNoun ?? ''
    case 'isAdditive':
      return context.chart.unitMeta?.isAdditive ?? true
    case 'timePeriod':
      return context.chart.timePeriod
    case 'source':
      return context.chart.source
    case 'sources':
      return context.chart.sources.join(', ')
    case 'footnote':
      return context.chart.footnote
    case 'attributions':
      return context.chart.attributions.join(', ')
    default:
      return undefined
  }
}

function readThemeProperty(
  context: NormalizedBindingContext,
  property: string
): string | undefined {
  switch (property) {
    case 'primary':
      return context.theme.primary
    case 'secondary':
      return context.theme.secondary
    case 'accent':
      return context.theme.accent
    case 'background':
      return context.theme.background
    case 'text':
      return context.theme.text
    default:
      return undefined
  }
}

function readAIProperty(
  context: NormalizedBindingContext,
  property: string,
  statPosition?: number,
  promptText?: string
): string | undefined {
  if (typeof promptText === 'string' && promptText.trim()) {
    const customMap = context.ai.customZones
    if (!customMap) return undefined
    const slotKey = computeCustomAiSlotKey(promptText)
    if (Object.prototype.hasOwnProperty.call(customMap, slotKey)) {
      return customMap[slotKey]
    }
    const trimmed = promptText.trim()
    if (Object.prototype.hasOwnProperty.call(customMap, trimmed)) {
      return customMap[trimmed]
    }
    const norm = trimmed.replace(/\s+/g, ' ').toLowerCase()
    for (const [k, v] of Object.entries(customMap)) {
      const kNorm = k.trim().replace(/\s+/g, ' ').toLowerCase()
      if (kNorm === slotKey.toLowerCase() || kNorm === norm) {
        return v
      }
    }
    return undefined
  }

  if (typeof statPosition === 'number') {
    const stat = context.ai.stats[statPosition - 1]
    if (!stat) return undefined
    if (property === 'value') return stat.value
    if (property === 'label') return stat.label
    if (property === 'trend') return stat.trend
    if (property === 'icon') return stat.icon
    if (property === 'subtext') return stat.subtext
    return undefined
  }

  switch (property) {
    case 'punchyTitle':
      return context.ai.punchyTitle
    case 'standardTitle':
    case 'title':
      return context.ai.standardTitle
    case 'detailedTitle':
      return context.ai.detailedTitle
    case 'shortSubtitle':
    case 'subtitle':
      return context.ai.shortSubtitle
    case 'detailedSubtitle':
      return context.ai.detailedSubtitle
    case 'summary':
      return context.ai.summary
    case 'editorial':
    case 'body':
      return context.ai.editorial
    case 'keyInsight':
    case 'callout':
      return context.ai.keyInsight
    case 'takeaway':
      return context.ai.takeaway
    case 'footnote':
      return context.ai.footnote
    case 'calloutIcon':
      return context.ai.calloutIcon
    case 'topicIcon':
      return context.ai.topicIcon
    case 'bulletPoints':
      return context.ai.bulletPoints.join('\n')
    default:
      return undefined
  }
}

// ============================================================================
// SAFE FILTER PIPELINE
// ============================================================================

function formatCompactNumber(num: number, decimals?: number): string {
  const abs = Math.abs(num)
  const sign = num < 0 ? '-' : ''
  const d = typeof decimals === 'number' && Number.isInteger(decimals) ? Math.max(0, Math.min(6, decimals)) : 1

  if (abs >= 1_000_000_000_000) return `${sign}${(abs / 1_000_000_000_000).toFixed(d)}T`
  if (abs >= 1_000_000_000) return `${sign}${(abs / 1_000_000_000).toFixed(d)}B`
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(d)}M`
  if (abs >= 10_000) return `${sign}${(abs / 1_000).toFixed(d)}K`
  if (typeof decimals === 'number') {
    return num.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d })
  }
  return num.toLocaleString()
}

function formatCurrencyValue(num: number, currencyCode: string, decimals?: number): string {
  const code = (currencyCode || 'USD').toUpperCase()
  const opts: Intl.NumberFormatOptions = {
    style: 'currency',
    currency: code,
  }
  if (typeof decimals === 'number' && Number.isInteger(decimals)) {
    const d = Math.max(0, Math.min(6, decimals))
    opts.minimumFractionDigits = d
    opts.maximumFractionDigits = d
  }
  try {
    return new Intl.NumberFormat(undefined, opts).format(num)
  } catch {
    // Fallback if user supplied a symbol like "$" or "₹" instead of ISO 4217 code
    const formatted =
      typeof decimals === 'number'
        ? num.toLocaleString(undefined, {
            minimumFractionDigits: Math.max(0, Math.min(6, decimals)),
            maximumFractionDigits: Math.max(0, Math.min(6, decimals)),
          })
        : num.toLocaleString()
    return `${currencyCode}${formatted}`
  }
}

function toTitleCase(str: string): string {
  return str.replace(/\b\w/g, (ch) => ch.toUpperCase())
}

function applyFilters(
  rawValue: string | number | boolean | null | undefined,
  filters: BindingFilter[],
  context?: NormalizedBindingContext | null,
  dataset?: NormalizedDataset
): { formatted: string; usedFallback: boolean } {
  // Check if value is missing/empty
  const isMissing =
    rawValue === null ||
    rawValue === undefined ||
    (typeof rawValue === 'number' && !Number.isFinite(rawValue)) ||
    rawValue === ''

  const fallbackFilter = filters.find((f) => f.name === 'fallback')
  if (isMissing) {
    if (fallbackFilter && fallbackFilter.args[0] !== undefined) {
      return { formatted: String(fallbackFilter.args[0]), usedFallback: true }
    }
    return { formatted: '', usedFallback: false }
  }

  const resolvedUnitMeta =
    dataset && dataset.unit && context?.chart?.unit && dataset.unit !== context.chart.unit
      ? inferUnitMeta(dataset.unit)
      : (context?.chart?.unitMeta ?? inferUnitMeta(dataset?.unit || context?.chart?.unit || ''))

  let currentNum: number | null = typeof rawValue === 'number' ? rawValue : null
  let currentStr: string = typeof rawValue === 'number' ? String(rawValue) : String(rawValue)
  let stringFormatted = false

  for (const filter of filters) {
    if (filter.name === 'fallback') continue

    switch (filter.name) {
      case 'abs': {
        if (currentNum !== null) {
          currentNum = Math.abs(currentNum)
          if (!stringFormatted) currentStr = String(currentNum)
        }
        break
      }
      case 'clamp': {
        if (currentNum !== null && filter.args.length >= 2) {
          const minVal = typeof filter.args[0] === 'number' ? filter.args[0] : -Infinity
          const maxVal = typeof filter.args[1] === 'number' ? filter.args[1] : Infinity
          const lo = Math.min(minVal, maxVal)
          const hi = Math.max(minVal, maxVal)
          currentNum = Math.max(lo, Math.min(hi, currentNum))
          currentStr = String(currentNum)
        }
        break
      }
      case 'round': {
        if (currentNum !== null) {
          const digits = typeof filter.args[0] === 'number' ? Math.max(0, Math.min(8, Math.floor(filter.args[0]))) : 0
          const factor = Math.pow(10, digits)
          currentNum = Math.round(currentNum * factor) / factor
          currentStr = currentNum.toFixed(digits)
          stringFormatted = true
        }
        break
      }
      case 'number': {
        if (currentNum !== null) {
          const digits = typeof filter.args[0] === 'number' ? Math.max(0, Math.min(8, Math.floor(filter.args[0]))) : undefined
          currentStr =
            digits !== undefined
              ? currentNum.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits })
              : currentNum.toLocaleString()
          stringFormatted = true
        }
        break
      }
      case 'compact': {
        if (currentNum !== null) {
          const digits = typeof filter.args[0] === 'number' ? Math.floor(filter.args[0]) : undefined
          currentStr = formatCompactNumber(currentNum, digits)
          stringFormatted = true
        }
        break
      }
      case 'currency': {
        if (currentNum !== null) {
          const code = typeof filter.args[0] === 'string' ? filter.args[0] : 'USD'
          const digits = typeof filter.args[1] === 'number' ? Math.floor(filter.args[1]) : undefined
          currentStr = formatCurrencyValue(currentNum, code, digits)
          stringFormatted = true
        }
        break
      }
      case 'percent': {
        if (currentNum !== null) {
          const digits = typeof filter.args[0] === 'number' ? Math.max(0, Math.min(6, Math.floor(filter.args[0]))) : 1
          currentStr = `${currentNum.toFixed(digits)}%`
          stringFormatted = true
        }
        break
      }
      case 'autoUnit': {
        if (currentNum !== null) {
          const digits = typeof filter.args[0] === 'number' ? Math.floor(filter.args[0]) : undefined
          currentStr = formatAutoUnitValue(currentNum, resolvedUnitMeta, digits)
          stringFormatted = true
        }
        break
      }
      case 'smartScale': {
        if (currentNum !== null) {
          const digits = typeof filter.args[0] === 'number' ? Math.floor(filter.args[0]) : undefined
          currentStr = formatSmartScaleValue(currentNum, resolvedUnitMeta, { long: false, decimals: digits })
          stringFormatted = true
        }
        break
      }
      case 'smartScaleLong': {
        if (currentNum !== null) {
          const digits = typeof filter.args[0] === 'number' ? Math.floor(filter.args[0]) : undefined
          currentStr = formatSmartScaleValue(currentNum, resolvedUnitMeta, { long: true, decimals: digits })
          stringFormatted = true
        }
        break
      }
      case 'signed': {
        if (currentNum !== null) {
          if (stringFormatted) {
            if (currentNum > 0 && !currentStr.startsWith('+')) {
              currentStr = `+${currentStr}`
            }
          } else {
            const digits = typeof filter.args[0] === 'number' ? Math.floor(filter.args[0]) : undefined
            currentStr = formatSignedValue(currentNum, null, digits)
            stringFormatted = true
          }
        }
        break
      }
      case 'alpha': {
        const opacity = typeof filter.args[0] === 'number' ? filter.args[0] : 0.12
        currentStr = applyColorAlpha(currentStr, opacity)
        stringFormatted = true
        break
      }
      case 'contrastText': {
        currentStr = computeContrastTextColor(currentStr)
        stringFormatted = true
        break
      }
      case 'upper': {
        currentStr = currentStr.toUpperCase()
        stringFormatted = true
        break
      }
      case 'lower': {
        currentStr = currentStr.toLowerCase()
        stringFormatted = true
        break
      }
      case 'title': {
        currentStr = toTitleCase(currentStr)
        stringFormatted = true
        break
      }
      case 'truncate': {
        const maxLen = typeof filter.args[0] === 'number' ? Math.max(1, Math.floor(filter.args[0])) : 40
        if (currentStr.length > maxLen) {
          currentStr = `${currentStr.slice(0, Math.max(1, maxLen - 1))}…`
        }
        stringFormatted = true
        break
      }
      case 'prefix': {
        if (filter.args[0] !== undefined) {
          currentStr = `${String(filter.args[0])}${currentStr}`
          stringFormatted = true
        }
        break
      }
      case 'suffix': {
        if (filter.args[0] !== undefined) {
          currentStr = `${currentStr}${String(filter.args[0])}`
          stringFormatted = true
        }
        break
      }
    }
  }

  return { formatted: currentStr, usedFallback: false }
}

// ============================================================================
// PUBLIC RESOLVERS
// ============================================================================

export function resolveParsedExpression(
  ast: ParsedBindingExpression,
  context: NormalizedBindingContext | null | undefined
): BindingResolutionResult {
  if (!context) {
    const { formatted } = applyFilters(undefined, ast.filters, context, undefined)
    return {
      formatted,
      raw: undefined,
      found: false,
      missingRecord: ast.selector.domain === 'record',
      invalid: false,
    }
  }

  const dataset = resolveDataset(ast.dataset, context)
  let raw: string | number | boolean | null | undefined
  let missingRecord = false

  switch (ast.selector.domain) {
    case 'record': {
      const rec = resolveRecord(ast.selector, dataset, context)
      if (!rec) {
        missingRecord = true
        raw = undefined
      } else {
        raw = readRecordProperty(rec, ast.property)
      }
      break
    }
    case 'stats': {
      raw = dataset ? readStatsProperty(dataset, ast.property) : undefined
      break
    }
    case 'dataset': {
      raw = dataset ? readDatasetProperty(dataset, ast.property) : undefined
      break
    }
    case 'chart': {
      raw = readChartProperty(context, ast.property)
      break
    }
    case 'theme': {
      raw = readThemeProperty(context, ast.property)
      break
    }
    case 'ai': {
      raw = readAIProperty(
        context,
        ast.property,
        ast.selector.statPosition,
        ast.selector.promptText
      )
      break
    }
  }

  const found =
    raw !== null &&
    raw !== undefined &&
    raw !== '' &&
    !(typeof raw === 'number' && !Number.isFinite(raw))

  const { formatted } = applyFilters(raw, ast.filters, context, dataset)

  return {
    formatted,
    raw,
    found,
    missingRecord,
    invalid: false,
  }
}

/** Evaluates a single `{{ ... }}` or bare expression string */
export function resolveExpression(
  expr: string,
  context: NormalizedBindingContext | null | undefined
): BindingResolutionResult {
  const parsed = parseBindingExpression(expr)
  if (!parsed.valid || !parsed.ast) {
    return {
      formatted: '',
      raw: undefined,
      found: false,
      missingRecord: false,
      invalid: true,
      error: parsed.error,
    }
  }
  return resolveParsedExpression(parsed.ast, context)
}

/** Evaluates a structured `DataBindingConfig` directly without string parsing */
export function resolveBindingConfig(
  config: DataBindingConfig | null | undefined,
  context: NormalizedBindingContext | null | undefined
): BindingResolutionResult {
  if (!config) {
    return {
      formatted: '',
      raw: undefined,
      found: false,
      missingRecord: false,
      invalid: true,
      error: 'Missing binding config',
    }
  }

  const ast: ParsedBindingExpression = {
    raw: '',
    dataset: config.dataset || { type: 'active' },
    selector: config.selector,
    property: config.property,
    filters: formatOptionsToFilters(config.format),
  }

  const result = resolveParsedExpression(ast, context)
  if (!result.found && config.fallbackImageUrl && (config.property === 'image' || config.property === 'logo' || config.property === 'flag')) {
    return {
      ...result,
      formatted: config.fallbackImageUrl,
      raw: config.fallbackImageUrl,
    }
  }
  return result
}

export interface RecordMonogramResult {
  initials: string
  color: string
  bgTint: string
  borderTint: string
}

/**
 * Resolves monogram initials + matching dataset color tints for a record-targeted image binding.
 * Used when `emptyImageBehavior === 'monogram'` and no external photo is available.
 */
export function resolveRecordMonogram(
  config: DataBindingConfig | null | undefined,
  context: NormalizedBindingContext | null | undefined
): RecordMonogramResult | null {
  if (!config || !context || config.selector.domain !== 'record') return null
  const dataset = resolveDataset(config.dataset, context)
  const rec = resolveRecord(config.selector, dataset, context)
  if (!rec) return null
  const baseColor = rec.color || '#3b82f6'
  return {
    initials: rec.initials || '?',
    color: baseColor,
    bgTint: applyColorAlpha(baseColor, 0.16),
    borderTint: applyColorAlpha(baseColor, 0.38),
  }
}

/**
 * Resolves all `{{ ... }}` tokens inside a mixed static + dynamic template string.
 * When `escapeHtmlValues` is true (default for HTML/DOM/HTML-export rendering),
 * every resolved dynamic value is HTML-escaped to prevent XSS from untrusted labels/CSV cells.
 */
export function resolveTemplateString(
  template: string | null | undefined,
  context: NormalizedBindingContext | null | undefined,
  options?: {
    escapeHtmlValues?: boolean
    fallbackForMissing?: string
    preserveInvalidTokens?: boolean
  }
): TemplateStringResolutionResult {
  const raw = template ?? ''
  if (!hasBindingTokens(raw)) {
    return {
      text: raw,
      hasBindings: false,
      tokenCount: 0,
      allRecordsMissing: false,
      anyRecordMissing: false,
    }
  }

  const shouldEscape = options?.escapeHtmlValues ?? false
  const fallbackForMissing = options?.fallbackForMissing ?? ''
  const preserveInvalid = options?.preserveInvalidTokens ?? false

  let tokenCount = 0
  let recordTokenCount = 0
  let missingRecordCount = 0

  const resolvedText = raw.replace(new RegExp(BINDING_TOKEN_REGEX.source, 'g'), (fullMatch, inner) => {
    tokenCount++
    const parsed = parseBindingExpression(inner)
    if (!parsed.valid || !parsed.ast) {
      return preserveInvalid ? fullMatch : ''
    }

    if (parsed.ast.selector.domain === 'record') {
      recordTokenCount++
    }

    const res = resolveParsedExpression(parsed.ast, context)
    if (res.missingRecord) {
      missingRecordCount++
    }

    const finalStr = res.formatted !== '' ? res.formatted : fallbackForMissing
    return shouldEscape ? escapeHtml(finalStr) : finalStr
  })

  return {
    text: resolvedText,
    hasBindings: tokenCount > 0,
    tokenCount,
    allRecordsMissing: recordTokenCount > 0 && missingRecordCount === recordTokenCount,
    anyRecordMissing: missingRecordCount > 0,
  }
}
