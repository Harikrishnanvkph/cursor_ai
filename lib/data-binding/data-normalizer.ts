/**
 * Dynamic Data Binding Engine — Data Normalizer & Discovery Engine
 *
 * Pure, deterministic transformation from live ChartStore state + optional
 * AI contentPackage into a Chart.js-independent NormalizedBindingContext.
 */

import type {
  BindableDatasetCatalog,
  BindablePropertyOption,
  BindableRecordOption,
  BindableSchemaCatalog,
  ChartBindingInput,
  NormalizedAIMeta,
  NormalizedBindingContext,
  NormalizedChartMeta,
  NormalizedDataset,
  NormalizedDatasetStats,
  NormalizedPointMeta,
  NormalizedRecord,
  NormalizedThemeMeta,
  NormalizedUnitMeta,
} from './binding-types'
import {
  deriveInitials,
  formatAutoUnitValue,
  formatSignedValue,
  formatSmartScaleValue,
  inferUnitMeta,
} from './unit-color-utils'

// ============================================================================
// STABLE POINT IDENTITY HELPERS
// ============================================================================

let pointIdCounter = 0

/** Generates a compact, collision-resistant stable data point ID */
export function generatePointId(prefix = 'pt'): string {
  pointIdCounter = (pointIdCounter + 1) % 1_000_000
  const timePart = Date.now().toString(36)
  const randPart = Math.random().toString(36).slice(2, 6)
  const seqPart = pointIdCounter.toString(36)
  return `${prefix}_${timePart}_${seqPart}${randPart}`
}

/** Deterministic fallback ID for legacy charts that have not been migrated with pointIds yet */
export function deterministicFallbackPointId(datasetKey: string, index: number): string {
  const cleanKey = String(datasetKey || 'ds0')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 12) || 'ds0'
  return `pt_${cleanKey}_${index}`
}

/**
 * Ensures a dataset's `pointIds` array exists and matches `length`.
 * Never mutates the input array.
 */
export function ensurePointIds(
  existingIds: string[] | undefined,
  length: number,
  datasetKey = 'ds0',
  useRandomForMissing = true
): string[] {
  const result: string[] = new Array(length)
  const seen = new Set<string>()

  for (let i = 0; i < length; i++) {
    const candidate = existingIds?.[i]
    if (typeof candidate === 'string' && candidate.trim().length > 0 && !seen.has(candidate)) {
      result[i] = candidate
      seen.add(candidate)
    } else {
      let nextId = useRandomForMissing
        ? generatePointId()
        : deterministicFallbackPointId(datasetKey, i)
      while (seen.has(nextId)) {
        nextId = generatePointId()
      }
      result[i] = nextId
      seen.add(nextId)
    }
  }

  return result
}

/**
 * Keeps `pointMetadata` lean and localStorage-safe (caps string lengths, strips base64 data URIs
 * and nested objects so 10x SnapState snapshots never blow browser storage quota).
 */
export function sanitizePointMetadataEntry(
  raw: Record<string, any> | null | undefined
): NormalizedPointMeta {
  if (!raw || typeof raw !== 'object') return {}

  const clean: NormalizedPointMeta = {}
  const keys = Object.keys(raw)
  const MAX_CUSTOM_KEYS = 16
  let count = 0

  for (const key of keys) {
    if (count >= MAX_CUSTOM_KEYS) break
    const val = raw[key]
    if (val === null || val === undefined || val === '') continue

    if (typeof val === 'string') {
      const trimmed = val.trim()
      if (!trimmed) continue
      // Never duplicate raw base64 data URIs into pointMetadata
      if (trimmed.startsWith('data:')) continue
      // Cap string length (URLs up to 512 chars, text fields up to 160 chars)
      const isUrlLike = key === 'url' || key === 'logo' || key === 'flag' || key === 'icon'
      clean[key] = trimmed.slice(0, isUrlLike ? 512 : 160)
      count++
    } else if (typeof val === 'number' && Number.isFinite(val)) {
      clean[key] = val
      count++
    } else if (typeof val === 'boolean') {
      clean[key] = val
      count++
    }
  }

  return clean
}

/**
 * Reconciles incoming labels/data against an outgoing dataset so existing `pointIds`
 * and `pointMetadata` survive AI modifications, spreadsheet re-imports, or bulk edits.
 * Matches by case-insensitive trimmed label first (handling duplicates in FIFO order),
 * then falls back to index when labels are generic or empty.
 */
export function reconcilePointIdentity(params: {
  previousLabels?: string[]
  previousPointIds?: string[]
  previousMetadata?: Array<NormalizedPointMeta | null | undefined>
  nextLabels: string[]
  nextMetadata?: Array<NormalizedPointMeta | null | undefined>
  datasetKey?: string
}): {
  pointIds: string[]
  pointMetadata: NormalizedPointMeta[]
} {
  const {
    previousLabels = [],
    previousPointIds = [],
    previousMetadata = [],
    nextLabels,
    nextMetadata = [],
    datasetKey = 'ds0',
  } = params

  const length = nextLabels.length
  const labelBuckets = new Map<string, number[]>()

  for (let i = 0; i < previousLabels.length; i++) {
    const norm = String(previousLabels[i] ?? '').trim().toLowerCase()
    if (!norm) continue
    const list = labelBuckets.get(norm)
    if (list) list.push(i)
    else labelBuckets.set(norm, [i])
  }

  const usedPrevIndices = new Set<number>()
  const nextIds: string[] = new Array(length)
  const mergedMeta: NormalizedPointMeta[] = new Array(length)
  const usedIds = new Set<string>()

  for (let i = 0; i < length; i++) {
    const normLabel = String(nextLabels[i] ?? '').trim().toLowerCase()
    let matchedPrevIdx: number | null = null

    if (normLabel && labelBuckets.has(normLabel)) {
      const bucket = labelBuckets.get(normLabel)!
      while (bucket.length > 0) {
        const candidate = bucket.shift()!
        if (!usedPrevIndices.has(candidate)) {
          matchedPrevIdx = candidate
          usedPrevIndices.add(candidate)
          break
        }
      }
    }

    const prevId = matchedPrevIdx !== null ? previousPointIds[matchedPrevIdx] : undefined
    let id: string
    if (typeof prevId === 'string' && prevId.trim().length > 0 && !usedIds.has(prevId)) {
      id = prevId
    } else {
      id = generatePointId()
    }
    usedIds.add(id)
    nextIds[i] = id

    const prevMeta = matchedPrevIdx !== null ? previousMetadata[matchedPrevIdx] : undefined
    const incomingMeta = nextMetadata[i]
    mergedMeta[i] = sanitizePointMetadataEntry({
      ...(prevMeta || {}),
      ...(incomingMeta || {}),
    })
  }

  // Fallback guarantee for empty labels array
  if (length === 0) {
    return { pointIds: [], pointMetadata: [] }
  }

  // Ensure uniqueness and non-empty strings
  return {
    pointIds: ensurePointIds(nextIds, length, datasetKey, true),
    pointMetadata: mergedMeta,
  }
}

// ============================================================================
// INTERNAL PARSING & STAT UTILITIES
// ============================================================================

function toFiniteNumber(raw: any): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw
  if (typeof raw === 'string' && raw.trim() !== '') {
    const parsed = Number(raw)
    if (Number.isFinite(parsed)) return parsed
  }
  return null
}

function extractPointCoords(
  rawPoint: any,
  rowNumber: number
): { value: number | null; x: number | null; y: number | null; r: number | null } {
  if (rawPoint !== null && typeof rawPoint === 'object') {
    const x = toFiniteNumber(rawPoint.x)
    const y = toFiniteNumber(rawPoint.y)
    const r = toFiniteNumber(rawPoint.r)
    return { value: y, x, y, r }
  }
  const num = toFiniteNumber(rawPoint)
  return {
    value: num,
    x: rowNumber,
    y: num,
    r: null,
  }
}

function resolveColorAt(colorProp: any, index: number, fallback: string): string {
  if (Array.isArray(colorProp)) {
    const c = colorProp[index]
    if (typeof c === 'string' && c.trim()) return c
    if (typeof colorProp[0] === 'string' && colorProp[0].trim()) return colorProp[0]
    return fallback
  }
  if (typeof colorProp === 'string' && colorProp.trim()) return colorProp
  return fallback
}

function inferUnitFromAxisTitle(axisTitle: string): string {
  if (!axisTitle) return ''
  // Extract unit inside parentheses e.g. "Net Worth (USD Billions)" -> "USD Billions"
  const parenMatch = axisTitle.match(/\(([^)]+)\)/)
  if (parenMatch && parenMatch[1]) {
    return parenMatch[1].trim()
  }
  return ''
}

function isValidHttpUrl(url: unknown): url is string {
  if (typeof url !== 'string' || !url.trim()) return false
  const trimmed = url.trim()
  return trimmed.startsWith('https://') || trimmed.startsWith('http://') || trimmed.startsWith('data:image/')
}

function isValidIso2(code: unknown): code is string {
  return typeof code === 'string' && /^[a-z]{2}$/i.test(code.trim())
}

function deriveSafeArticleUrl(meta: NormalizedPointMeta): string | null {
  if (typeof meta.url === 'string' && /^https?:\/\//i.test(meta.url.trim())) {
    return meta.url.trim()
  }
  if (typeof meta.wikiTitle === 'string' && meta.wikiTitle.trim()) {
    const cleanTitle = meta.wikiTitle.trim().replace(/\s+/g, '_')
    return `https://en.wikipedia.org/wiki/${encodeURIComponent(cleanTitle)}`
  }
  if (typeof meta.domain === 'string' && meta.domain.trim()) {
    const cleanDomain = meta.domain
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/\/.*$/, '')
    if (/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(cleanDomain)) {
      return `https://${cleanDomain}`
    }
  }
  return null
}

function deriveSafeFlagUrl(meta: NormalizedPointMeta): string | null {
  if (isValidHttpUrl(meta.flag)) return meta.flag
  if (isValidIso2(meta.countryCode)) {
    return `https://flagcdn.com/w80/${meta.countryCode.trim().toLowerCase()}.png`
  }
  return null
}

function computeDatasetStats(
  records: NormalizedRecord[],
  visibleCount: number
): NormalizedDatasetStats {
  const validValues: number[] = []
  let sum = 0
  let sumAbs = 0
  let min = Infinity
  let max = -Infinity

  for (const rec of records) {
    if (rec.value !== null && Number.isFinite(rec.value)) {
      validValues.push(rec.value)
      sum += rec.value
      sumAbs += Math.abs(rec.value)
      if (rec.value < min) min = rec.value
      if (rec.value > max) max = rec.value
    }
  }

  const validCount = validValues.length
  if (validCount === 0) {
    return {
      count: records.length,
      visibleCount,
      validNumericCount: 0,
      sum: 0,
      sumAbs: 0,
      avg: null,
      median: null,
      min: null,
      max: null,
      range: null,
      stdDev: null,
    }
  }

  const avg = sum / validCount
  const sorted = [...validValues].sort((a, b) => a - b)
  const mid = Math.floor(validCount / 2)
  const median =
    validCount % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2

  let varianceSum = 0
  for (const v of validValues) {
    const diff = v - avg
    varianceSum += diff * diff
  }
  const stdDev = Math.sqrt(varianceSum / validCount)

  return {
    count: records.length,
    visibleCount,
    validNumericCount: validCount,
    sum,
    sumAbs,
    avg,
    median,
    min,
    max,
    range: max - min,
    stdDev,
  }
}

function isHorizontalChartType(chartType: string): boolean {
  return chartType === 'horizontalBar' || chartType === 'horizontalBar3d'
}

function isCoordinateChartType(chartType: string): boolean {
  return chartType === 'scatter' || chartType === 'bubble'
}

function extractCustomLabel(dataset: any, chartConfig: any, datasetIndex: number, pointIndex: number): string | null {
  const sliceOverride = dataset?.sliceLabelOverrides?.[pointIndex]
  if (sliceOverride && typeof sliceOverride.text === 'string' && sliceOverride.text.trim()) {
    return sliceOverride.text.trim()
  }
  const pluginLabel = chartConfig?.plugins?.customLabelsConfig?.labels?.[datasetIndex]?.[pointIndex]
  if (pluginLabel && typeof pluginLabel.text === 'string' && pluginLabel.text.trim()) {
    return pluginLabel.text.trim()
  }
  return null
}

// ============================================================================
// MAIN NORMALIZER: buildBindingContext
// ============================================================================

/**
 * Pure, deterministic builder for `NormalizedBindingContext`.
 * Scopes strictly to the active chart entity:
 * - Single mode: only `[datasets[activeDatasetIndex]]`
 * - Grouped mode: only datasets matching `activeGroupId` (or `'default'`)
 */
export function buildBindingContext(input: ChartBindingInput): NormalizedBindingContext {
  const chartType = input.chartType || 'bar'
  const chartMode = input.chartMode || 'single'
  const chartConfig = input.chartConfig || {}
  const chartData = input.chartData || { labels: [], datasets: [] }
  const contentPackage = input.contentPackage || null
  const legendFilter = input.legendFilter || { datasets: {}, slices: {} }
  const grounding = chartData.grounding || (contentPackage as any)?.grounding || null

  const allDatasets: any[] = Array.isArray(chartData.datasets) ? chartData.datasets : []
  const topLabels: string[] = Array.isArray(chartData.labels)
    ? chartData.labels.map((l) => String(l ?? ''))
    : []

  // Extract narrow chart-level metadata
  const rawTitle =
    (typeof chartConfig?.plugins?.title?.text === 'string' && chartConfig.plugins.title.text.trim()) ||
    (Array.isArray(chartConfig?.plugins?.title?.text) ? chartConfig.plugins.title.text.join(' ') : '') ||
    (typeof input.chartTitle === 'string' && input.chartTitle.trim()) ||
    (typeof contentPackage?.title === 'string' && contentPackage.title.trim()) ||
    ''

  const rawSubtitle =
    (typeof chartConfig?.plugins?.subtitle?.text === 'string' && chartConfig.plugins.subtitle.text.trim()) ||
    (Array.isArray(chartConfig?.plugins?.subtitle?.text) ? chartConfig.plugins.subtitle.text.join(' ') : '') ||
    (typeof contentPackage?.subtitle === 'string' && contentPackage.subtitle.trim()) ||
    ''

  const xAxisTitle = String(chartConfig?.scales?.x?.title?.text ?? '').trim()
  const yAxisTitle = String(chartConfig?.scales?.y?.title?.text ?? '').trim()

  const primaryAxisTitle = isHorizontalChartType(chartType) ? xAxisTitle : yAxisTitle
  const groundingUnit = grounding?.verifiedMetrics?.find((m: any) => typeof m?.unit === 'string' && m.unit.trim())?.unit?.trim() || ''
  const inferredChartUnit = groundingUnit || inferUnitFromAxisTitle(primaryAxisTitle)
  const inferredUnitMeta: NormalizedUnitMeta = inferUnitMeta(
    inferredChartUnit || primaryAxisTitle,
    contentPackage?.unitMeta as Partial<NormalizedUnitMeta> | undefined,
    `${rawTitle} ${rawSubtitle}`
  )

  const sourcesList: string[] = Array.isArray(grounding?.sources) && grounding.sources.length > 0
    ? grounding.sources.map((s: any) => String(s)).filter(Boolean)
    : Array.isArray(contentPackage?.contentBank?.sources) && contentPackage.contentBank.sources.length > 0
      ? contentPackage.contentBank.sources.map((s: any) => String(s)).filter(Boolean)
      : contentPackage?.source
        ? [String(contentPackage.source)]
        : []

  const chartAttributions: string[] = Array.isArray((chartData as any)?.imageAttributions)
    ? (chartData as any).imageAttributions.map((a: any) => String(a)).filter(Boolean)
    : []

  const chartFootnote = String(contentPackage?.footnote ?? '').trim()

  const chartMeta: NormalizedChartMeta = {
    title: rawTitle,
    subtitle: rawSubtitle,
    chartType,
    chartMode,
    xAxisTitle,
    yAxisTitle,
    unit: inferredChartUnit,
    unitMeta: inferredUnitMeta,
    timePeriod: String(grounding?.timePeriod ?? '').trim(),
    source: String(contentPackage?.source ?? sourcesList[0] ?? '').trim(),
    sources: sourcesList,
    footnote: chartFootnote,
    attributions: chartAttributions,
  }

  // Scope datasets strictly to active entity
  const scopedEntries: Array<{ ds: any; globalIndex: number }> = []
  if (allDatasets.length > 0) {
    if (chartMode === 'single') {
      const idx =
        typeof input.activeDatasetIndex === 'number' &&
        input.activeDatasetIndex >= 0 &&
        input.activeDatasetIndex < allDatasets.length
          ? input.activeDatasetIndex
          : 0
      scopedEntries.push({ ds: allDatasets[idx], globalIndex: idx })
    } else {
      const targetGroupId = input.activeGroupId || 'default'
      allDatasets.forEach((ds, idx) => {
        const belongs = ds?.groupId === targetGroupId || (!ds?.groupId && targetGroupId === 'default')
        if (belongs) {
          scopedEntries.push({ ds, globalIndex: idx })
        }
      })
      // Fallback if group ID has no match (e.g. shared snapshot missing groupId)
      if (scopedEntries.length === 0) {
        allDatasets.forEach((ds, idx) => scopedEntries.push({ ds, globalIndex: idx }))
      }
    }
  }

  // Determine whether category axis is explicitly reversed in Chart.js config
  const categoryAxisReversed = isHorizontalChartType(chartType)
    ? Boolean(chartConfig?.scales?.y?.reverse)
    : !isCoordinateChartType(chartType) && Boolean(chartConfig?.scales?.x?.reverse)

  // Build lookup of grounding.verifiedMetrics by normalized entity name
  const groundingByEntity = new Map<string, Record<string, any>>()
  if (Array.isArray(grounding?.verifiedMetrics)) {
    for (const metric of grounding.verifiedMetrics) {
      if (metric && typeof metric.entity === 'string' && metric.entity.trim()) {
        const key = metric.entity.trim().toLowerCase()
        if (!groundingByEntity.has(key)) {
          groundingByEntity.set(key, metric)
        }
      }
    }
  }

  const normalizedDatasets: NormalizedDataset[] = scopedEntries.map(({ ds, globalIndex }, scopedIdx) => {
    const rawData: any[] = Array.isArray(ds?.data) ? ds.data : []
    const dsChartType = ds?.chartType || ds?.type || chartType
    const isCoord = isCoordinateChartType(dsChartType)
    const sliceLabels: string[] =
      Array.isArray(ds?.sliceLabels) && ds.sliceLabels.length > 0
        ? ds.sliceLabels.map((l: any) => String(l ?? ''))
        : topLabels

    const count = rawData.length
    const datasetId = String(ds?.id || ds?.sourceId || `ds_${globalIndex}`)
    const pointIds = ensurePointIds(ds?.pointIds, count, datasetId, false)

    // Pass 1: Construct base records
    const records: NormalizedRecord[] = new Array(count)
    let visibleCount = 0

    for (let i = 0; i < count; i++) {
      const rowNumber = i + 1
      const coords = extractPointCoords(rawData[i], rowNumber)
      const fallbackName = isCoord
        ? coords.x !== null && coords.y !== null
          ? `(${coords.x}, ${coords.y})`
          : `Point ${rowNumber}`
        : `Item ${rowNumber}`
      const rawName = sliceLabels[i]
      const name = typeof rawName === 'string' && rawName.trim() !== '' ? rawName.trim() : fallbackName

      const isVisible = legendFilter.slices?.[i] !== false
      if (isVisible) visibleCount++

      // Merge lightweight metadata from dataset.pointMetadata[i], pointImageSearchQueries[i], and grounding
      const storedMeta = ds?.pointMetadata?.[i]
      const queryMeta = ds?.pointImageSearchQueries?.[i]
      const groundMeta = groundingByEntity.get(name.toLowerCase())

      const mergedMeta: NormalizedPointMeta = sanitizePointMetadataEntry({
        ...(groundMeta
          ? {
              unit: groundMeta.unit,
              subtitle: groundMeta.subtitle,
              organization: groundMeta.organization,
              domain: groundMeta.domain,
              countryCode: groundMeta.countryCode,
              wikiTitle: groundMeta.wikiTitle,
              url: groundMeta.url,
              logo: groundMeta.logo,
            }
          : {}),
        ...(queryMeta && typeof queryMeta === 'object'
          ? {
              domain: queryMeta.domain || undefined,
              countryCode: queryMeta.countryCode || undefined,
              wikiTitle: queryMeta.wikiTitle || undefined,
            }
          : {}),
        ...(storedMeta && typeof storedMeta === 'object' ? storedMeta : {}),
      })

      const rawImage = ds?.pointImages?.[i]
      const image = isValidHttpUrl(rawImage) ? rawImage : null
      const logo = isValidHttpUrl(mergedMeta.logo) ? mergedMeta.logo : null
      const flag = deriveSafeFlagUrl(mergedMeta)
      const icon = typeof mergedMeta.icon === 'string' && mergedMeta.icon.trim() ? mergedMeta.icon.trim() : null
      const url = deriveSafeArticleUrl(mergedMeta)
      const unit = String(mergedMeta.unit || inferredChartUnit || '').trim()

      records[i] = {
        id: pointIds[i],
        originalIndex: i,
        rowNumber,
        displayOrder: null,
        visible: isVisible,
        rank: rowNumber,
        rankAsc: rowNumber,
        name,
        customLabel: extractCustomLabel(ds, chartConfig, globalIndex, i),
        value: coords.value,
        x: coords.x,
        y: coords.y,
        r: coords.r,
        percentage: null,
        ratioToMax: null,
        percentOfMax: null,
        deltaFromMax: null,
        deltaFromAvg: null,
        deltaFromPrev: null,
        polarity: coords.value !== null ? (coords.value > 0 ? 'positive' : coords.value < 0 ? 'negative' : 'neutral') : 'neutral',
        isLeader: false,
        seriesDelta: null,
        seriesChangePct: null,
        initials: deriveInitials(name),
        color: resolveColorAt(ds?.backgroundColor, i, '#3b82f6'),
        borderColor: resolveColorAt(ds?.borderColor, i, '#2563eb'),
        image,
        logo,
        flag,
        icon,
        url,
        unit,
        meta: mergedMeta,
      }
    }

    // Pass 2: Compute null-safe dataset statistics
    const stats = computeDatasetStats(records, visibleCount)

    // Pass 3: Compute numerical ranks (null/NaN always ranked at the bottom deterministically)
    const rankedRecords = [...records].sort((a, b) => {
      const aValid = a.value !== null && Number.isFinite(a.value)
      const bValid = b.value !== null && Number.isFinite(b.value)
      if (aValid && !bValid) return -1
      if (!aValid && bValid) return 1
      if (aValid && bValid && b.value! !== a.value!) {
        return b.value! - a.value!
      }
      return a.originalIndex - b.originalIndex
    })
    rankedRecords.forEach((rec, idx) => {
      rec.rank = idx + 1
      rec.isLeader = idx === 0
    })

    const rankedAscRecords = [...records].sort((a, b) => {
      const aValid = a.value !== null && Number.isFinite(a.value)
      const bValid = b.value !== null && Number.isFinite(b.value)
      if (aValid && !bValid) return -1
      if (!aValid && bValid) return 1
      if (aValid && bValid && a.value! !== b.value!) {
        return a.value! - b.value!
      }
      return a.originalIndex - b.originalIndex
    })
    rankedAscRecords.forEach((rec, idx) => {
      rec.rankAsc = idx + 1
    })

    // Pass 4: Compute chart display order (visible records, respecting explicit category reversal)
    const visibleRecords = records.filter((r) => r.visible)
    const displayRecords = categoryAxisReversed ? [...visibleRecords].reverse() : visibleRecords
    displayRecords.forEach((rec, idx) => {
      rec.displayOrder = idx + 1
    })

    // Pass 5: Compute per-record shares, ratios, and deltas (safe for negative/zero sums)
    const hasNegatives = records.some((r) => r.value !== null && r.value < 0)
    const pctDenominator = hasNegatives ? stats.sumAbs : stats.sum

    const recordsById = new Map<string, NormalizedRecord>()
    const recordsByName = new Map<string, NormalizedRecord>()

    for (let i = 0; i < records.length; i++) {
      const rec = records[i]
      if (rec.value !== null && Number.isFinite(rec.value)) {
        if (pctDenominator > 0) {
          rec.percentage = (rec.value / pctDenominator) * 100
        }
        if (stats.max !== null && stats.max !== 0) {
          rec.ratioToMax = rec.value / stats.max
          rec.percentOfMax = rec.ratioToMax * 100
        }
        if (stats.max !== null) {
          rec.deltaFromMax = rec.value - stats.max
        }
        if (stats.avg !== null) {
          rec.deltaFromAvg = rec.value - stats.avg
        }
        if (i > 0 && records[i - 1].value !== null && Number.isFinite(records[i - 1].value!)) {
          rec.deltaFromPrev = rec.value - records[i - 1].value!
        }
      }

      recordsById.set(rec.id, rec)
      const lowerName = rec.name.toLowerCase()
      if (!recordsByName.has(lowerName)) {
        recordsByName.set(lowerName, rec)
      }
    }

    const dsUnit =
      records.find((r) => r.unit)?.unit ||
      inferUnitFromAxisTitle(String(ds?.label ?? '')) ||
      inferredChartUnit

    return {
      index: scopedIdx,
      number: scopedIdx + 1,
      id: datasetId,
      label: String(ds?.label || ds?.sourceTitle || `Dataset ${scopedIdx + 1}`),
      chartType: dsChartType,
      visible: legendFilter.datasets?.[globalIndex] !== false,
      unit: dsUnit,
      records,
      rankedRecords,
      rankedAscRecords,
      displayRecords,
      recordsById,
      recordsByName,
      stats,
    }
  })

  // Multi-series deltas (dataset 2 minus dataset 1 at matching record index)
  if (normalizedDatasets.length >= 2) {
    const ds0 = normalizedDatasets[0]
    const ds1 = normalizedDatasets[1]
    const minLen = Math.min(ds0.records.length, ds1.records.length)
    for (let i = 0; i < minLen; i++) {
      const v0 = ds0.records[i].value
      const v1 = ds1.records[i].value
      if (v0 !== null && v1 !== null && Number.isFinite(v0) && Number.isFinite(v1)) {
        const delta = v1 - v0
        const changePct = v0 !== 0 ? (delta / Math.abs(v0)) * 100 : null
        ds0.records[i].seriesDelta = delta
        ds0.records[i].seriesChangePct = changePct
        ds1.records[i].seriesDelta = delta
        ds1.records[i].seriesChangePct = changePct
      }
    }
  }

  const primaryDs = normalizedDatasets[0]

  // Synthesize deterministic, domain-safe KPI cards when AI stats are absent (CSV/manual data parity)
  const explicitAiStats = Array.isArray(contentPackage?.stats) && contentPackage.stats.length > 0
    ? contentPackage.stats.map((s: any, idx: number) => ({
        value: String(s?.value ?? ''),
        label: String(s?.label ?? `Stat ${idx + 1}`),
        trend: s?.trend,
        priority: typeof s?.priority === 'number' ? s.priority : idx + 1,
        ...(typeof s?.icon === 'string' && s.icon.trim() ? { icon: s.icon.trim() } : {}),
        ...(typeof s?.subtext === 'string' && s.subtext.trim() ? { subtext: s.subtext.trim() } : {}),
      }))
    : null

  let resolvedStats: NormalizedAIMeta['stats'] = explicitAiStats || []
  if (!explicitAiStats && primaryDs && primaryDs.stats.validNumericCount > 0) {
    const leader = primaryDs.rankedRecords[0]
    const runnerUp = primaryDs.rankedRecords[1]
    if (inferredUnitMeta.isAdditive) {
      resolvedStats = [
        {
          label: 'Combined Total',
          value: formatSmartScaleValue(primaryDs.stats.sum, inferredUnitMeta, { long: false }),
          icon: inferredUnitMeta.prefix ? 'coins' : 'layers',
          trend: 'up',
          priority: 1,
        },
        ...(primaryDs.stats.avg !== null
          ? [
              {
                label: 'Average',
                value: formatAutoUnitValue(primaryDs.stats.avg, inferredUnitMeta),
                icon: 'bar-chart',
                trend: 'flat' as const,
                priority: 2,
              },
            ]
          : []),
        ...(leader
          ? [
              {
                label: 'Top Share',
                value: `${leader.name} – ${(leader.percentage ?? 0).toFixed(1)}%`,
                subtext: inferredUnitMeta.collectiveNoun ? `of ${inferredUnitMeta.collectiveNoun}` : 'of total',
                icon: 'crown',
                trend: 'up' as const,
                priority: 3,
              },
            ]
          : []),
      ]
    } else {
      resolvedStats = [
        ...(leader && leader.value !== null
          ? [
              {
                label: 'Top Leader',
                value: `${leader.name} (${formatAutoUnitValue(leader.value, inferredUnitMeta)})`,
                icon: 'crown',
                trend: 'up' as const,
                priority: 1,
              },
            ]
          : []),
        ...(leader?.value !== null && leader?.value !== undefined && runnerUp?.value !== null && runnerUp?.value !== undefined
          ? [
              {
                label: 'Lead vs #2',
                value: formatSignedValue(leader.value - runnerUp.value, inferredUnitMeta),
                icon: 'trending-up',
                trend: 'up' as const,
                priority: 2,
              },
            ]
          : primaryDs.stats.range !== null
            ? [
                {
                  label: 'Spread (Max − Min)',
                  value: formatAutoUnitValue(primaryDs.stats.range, inferredUnitMeta),
                  icon: 'trending-up',
                  trend: 'flat' as const,
                  priority: 2,
                },
              ]
            : []),
        ...(primaryDs.stats.avg !== null
          ? [
              {
                label: 'Average',
                value: formatAutoUnitValue(primaryDs.stats.avg, inferredUnitMeta),
                icon: 'bar-chart',
                trend: 'flat' as const,
                priority: 3,
              },
            ]
          : []),
      ]
    }
  }

  // Extract read-only AI editorial metadata
  const rawCustomZones =
    (contentPackage as any)?.customZones ||
    (contentPackage as any)?.formatContent?.customZones ||
    null
  const cleanCustomZones: Record<string, string> = {}
  if (rawCustomZones && typeof rawCustomZones === 'object' && !Array.isArray(rawCustomZones)) {
    for (const [k, v] of Object.entries(rawCustomZones)) {
      if (typeof k === 'string' && k.trim() && v !== null && v !== undefined) {
        cleanCustomZones[k.trim()] = String(v)
      }
    }
  }

  const aiMeta: NormalizedAIMeta = {
    punchyTitle: String(contentPackage?.titles?.punchy ?? contentPackage?.title ?? rawTitle ?? ''),
    standardTitle: String(contentPackage?.titles?.standard ?? contentPackage?.title ?? rawTitle ?? ''),
    detailedTitle: String(contentPackage?.titles?.detailed ?? contentPackage?.titles?.standard ?? rawTitle ?? ''),
    shortSubtitle: String(contentPackage?.subtitles?.short ?? contentPackage?.subtitle ?? rawSubtitle ?? ''),
    detailedSubtitle: String(contentPackage?.subtitles?.detailed ?? contentPackage?.subtitle ?? rawSubtitle ?? ''),
    summary: String(contentPackage?.narratives?.summary ?? contentPackage?.body ?? ''),
    editorial: String(contentPackage?.narratives?.editorial ?? contentPackage?.body ?? ''),
    bulletPoints: Array.isArray(contentPackage?.narratives?.bulletPoints)
      ? contentPackage.narratives.bulletPoints.map((b: any) => String(b))
      : [],
    keyInsight: String(contentPackage?.callouts?.keyInsight ?? contentPackage?.callout ?? ''),
    takeaway: String(contentPackage?.callouts?.takeaway ?? contentPackage?.callout ?? ''),
    footnote: chartFootnote,
    calloutIcon: String(contentPackage?.callouts?.icon || 'crown').trim(),
    topicIcon: String(resolvedStats[0]?.icon || (inferredUnitMeta.prefix ? 'coins' : 'bar-chart')).trim(),
    customZones: cleanCustomZones,
    stats: resolvedStats,
  }

  const rawTheme = input.theme || contentPackage?.colorPalette || {}
  const themeMeta: NormalizedThemeMeta = {
    primary: String(rawTheme.primary || '#2563eb'),
    secondary: String(rawTheme.secondary || '#10b981'),
    accent: String(rawTheme.accent || '#f59e0b'),
    background: String(rawTheme.background || '#ffffff'),
    text: String(rawTheme.text || '#0f172a'),
  }

  return {
    chart: chartMeta,
    datasets: normalizedDatasets,
    activeDatasetIndex: 0,
    ai: aiMeta,
    theme: themeMeta,
  }
}

// ============================================================================
// UI DISCOVERY ENGINE: discoverBindableData
// ============================================================================

const DENSE_DATASET_THRESHOLD = 100
const DENSE_TOP_LIMIT = 25
const DENSE_BOTTOM_LIMIT = 10

function toRecordOption(rec: NormalizedRecord): BindableRecordOption {
  return {
    id: rec.id,
    name: rec.name,
    value: rec.value,
    rank: rec.rank,
    rankAsc: rec.rankAsc,
    displayOrder: rec.displayOrder,
    rowNumber: rec.rowNumber,
    hasImage: Boolean(rec.image),
    hasLogo: Boolean(rec.logo),
    hasFlag: Boolean(rec.flag),
    color: rec.color,
  }
}

function sliceForDensePicker(
  list: NormalizedRecord[],
  searchQuery?: string
): BindableRecordOption[] {
  const q = searchQuery?.trim().toLowerCase()
  if (q) {
    return list
      .filter((r) => r.name.toLowerCase().includes(q) || String(r.value ?? '').includes(q))
      .slice(0, 50)
      .map(toRecordOption)
  }

  if (list.length <= DENSE_DATASET_THRESHOLD) {
    return list.map(toRecordOption)
  }

  const head = list.slice(0, DENSE_TOP_LIMIT)
  const tail = list.slice(-DENSE_BOTTOM_LIMIT)
  return [...head, ...tail].map(toRecordOption)
}

/**
 * Inspects a `NormalizedBindingContext` and produces a UI-ready discovery catalog
 * for `<DataBindingPicker />`, gracefully capping dense datasets (>100 rows).
 */
export function discoverBindableData(
  context: NormalizedBindingContext,
  options?: { searchQuery?: string }
): BindableSchemaCatalog {
  const datasets: BindableDatasetCatalog[] = context.datasets.map((ds) => {
    const sampleRec = ds.rankedRecords[0] || ds.records[0]
    const isCoord = isCoordinateChartType(ds.chartType)

    // Discover any custom meta.* keys populated on at least one record
    const metaKeys = new Set<string>()
    for (const rec of ds.records) {
      for (const k of Object.keys(rec.meta)) {
        if (!['logo', 'flag', 'icon', 'url', 'unit', 'wikiTitle', 'domain', 'countryCode'].includes(k)) {
          metaKeys.add(k)
        }
      }
    }

    const properties: BindablePropertyOption[] = [
      { key: 'name', label: 'Name / Label', category: 'text', sampleValue: sampleRec?.name ?? null, isPopulated: Boolean(sampleRec?.name) },
      { key: 'value', label: 'Value', category: 'number', sampleValue: sampleRec?.value ?? null, isPopulated: sampleRec?.value !== null && sampleRec?.value !== undefined },
      { key: 'percentage', label: 'Percentage Share (%)', category: 'number', sampleValue: sampleRec?.percentage ?? null, isPopulated: sampleRec?.percentage !== null && sampleRec?.percentage !== undefined },
      { key: 'percentOfMax', label: 'Ratio to Leader (%)', category: 'number', sampleValue: sampleRec?.percentOfMax ?? null, isPopulated: sampleRec?.percentOfMax !== null && sampleRec?.percentOfMax !== undefined },
      { key: 'deltaFromMax', label: 'Delta vs Leader', category: 'number', sampleValue: sampleRec?.deltaFromMax ?? null, isPopulated: ds.records.some((r) => r.deltaFromMax !== null) },
      { key: 'rank', label: 'Rank (#)', category: 'number', sampleValue: sampleRec?.rank ?? null, isPopulated: ds.records.length > 0 },
      { key: 'initials', label: 'Initials Monogram', category: 'text', sampleValue: sampleRec?.initials ?? null, isPopulated: Boolean(sampleRec?.initials) },
      { key: 'polarity', label: 'Polarity (+ / -)', category: 'text', sampleValue: sampleRec?.polarity ?? null, isPopulated: ds.records.length > 0 },
      { key: 'unit', label: 'Unit', category: 'text', sampleValue: sampleRec?.unit || ds.unit || null, isPopulated: Boolean(sampleRec?.unit || ds.unit) },
      { key: 'image', label: 'Image / Portrait', category: 'image', sampleValue: sampleRec?.image ?? null, isPopulated: ds.records.some((r) => Boolean(r.image)) },
      { key: 'logo', label: 'Company / Brand Logo', category: 'image', sampleValue: sampleRec?.logo ?? null, isPopulated: ds.records.some((r) => Boolean(r.logo)) },
      { key: 'flag', label: 'Country Flag', category: 'image', sampleValue: sampleRec?.flag ?? null, isPopulated: ds.records.some((r) => Boolean(r.flag)) },
      { key: 'icon', label: 'Vector Icon', category: 'icon', sampleValue: sampleRec?.icon ?? null, isPopulated: ds.records.some((r) => Boolean(r.icon)) },
      { key: 'url', label: 'Associated URL', category: 'url', sampleValue: sampleRec?.url ?? null, isPopulated: ds.records.some((r) => Boolean(r.url)) },
      { key: 'color', label: 'Slice / Bar Color', category: 'color', sampleValue: sampleRec?.color ?? null, isPopulated: ds.records.length > 0 },
    ]

    if (context.datasets.length > 1) {
      properties.push(
        { key: 'seriesDelta', label: 'Series Delta (S2 - S1)', category: 'number', sampleValue: sampleRec?.seriesDelta ?? null, isPopulated: ds.records.some((r) => r.seriesDelta !== null) },
        { key: 'seriesChangePct', label: 'Series Change (%)', category: 'number', sampleValue: sampleRec?.seriesChangePct ?? null, isPopulated: ds.records.some((r) => r.seriesChangePct !== null) }
      )
    }

    if (ds.records.some((r) => Boolean(r.customLabel))) {
      properties.splice(1, 0, {
        key: 'customLabel',
        label: 'Custom Label',
        category: 'text',
        sampleValue: sampleRec?.customLabel ?? null,
        isPopulated: true,
      })
    }

    if (isCoord) {
      properties.push(
        { key: 'x', label: 'Coordinate X', category: 'number', sampleValue: sampleRec?.x ?? null, isPopulated: ds.records.some((r) => r.x !== null) },
        { key: 'y', label: 'Coordinate Y', category: 'number', sampleValue: sampleRec?.y ?? null, isPopulated: ds.records.some((r) => r.y !== null) }
      )
      if (ds.chartType === 'bubble') {
        properties.push({ key: 'r', label: 'Bubble Size (R)', category: 'number', sampleValue: sampleRec?.r ?? null, isPopulated: ds.records.some((r) => r.r !== null) })
      }
    }

    for (const metaKey of metaKeys) {
      const sampleMeta = ds.records.find((r) => r.meta[metaKey] !== undefined)?.meta[metaKey] ?? null
      const formattedLabel = metaKey.charAt(0).toUpperCase() + metaKey.slice(1).replace(/([A-Z])/g, ' $1')
      properties.push({
        key: `meta.${metaKey}`,
        label: formattedLabel,
        category: typeof sampleMeta === 'number' ? 'number' : 'text',
        sampleValue: typeof sampleMeta === 'boolean' ? String(sampleMeta) : sampleMeta,
        isPopulated: true,
      })
    }

    return {
      index: ds.index,
      number: ds.number,
      id: ds.id,
      label: ds.label,
      totalRecords: ds.stats.count,
      visibleRecords: ds.stats.visibleCount,
      isDense: ds.stats.count > DENSE_DATASET_THRESHOLD,
      recordsByRank: sliceForDensePicker(ds.rankedRecords, options?.searchQuery),
      recordsByDisplay: sliceForDensePicker(ds.displayRecords, options?.searchQuery),
      recordsByRow: sliceForDensePicker(ds.records, options?.searchQuery),
      properties,
      stats: [
        { key: 'sum', label: 'Total (Sum)', value: ds.stats.sum },
        { key: 'avg', label: 'Average (Mean)', value: ds.stats.avg },
        { key: 'median', label: 'Median', value: ds.stats.median },
        { key: 'min', label: 'Minimum', value: ds.stats.min },
        { key: 'max', label: 'Maximum', value: ds.stats.max },
        { key: 'range', label: 'Range (Max − Min)', value: ds.stats.range },
        { key: 'count', label: 'Record Count', value: ds.stats.count },
      ],
    }
  })

  const chartProperties = [
    { key: 'title', label: 'Chart Title', value: context.chart.title },
    { key: 'subtitle', label: 'Chart Subtitle', value: context.chart.subtitle },
    { key: 'xAxisTitle', label: 'X-Axis Title', value: context.chart.xAxisTitle },
    { key: 'yAxisTitle', label: 'Y-Axis Title', value: context.chart.yAxisTitle },
    { key: 'unit', label: 'Unit', value: context.chart.unit },
    { key: 'timePeriod', label: 'Time Period', value: context.chart.timePeriod },
    { key: 'source', label: 'Data Source', value: context.chart.source },
    { key: 'footnote', label: 'Footnote / Note', value: context.chart.footnote },
  ]

  const aiProperties = [
    { key: 'punchyTitle', label: 'AI Punchy Title', value: context.ai.punchyTitle },
    { key: 'standardTitle', label: 'AI Standard Title', value: context.ai.standardTitle },
    { key: 'summary', label: 'AI Summary', value: context.ai.summary },
    { key: 'editorial', label: 'AI Editorial', value: context.ai.editorial },
    { key: 'keyInsight', label: 'AI Key Insight', value: context.ai.keyInsight },
    { key: 'takeaway', label: 'AI Takeaway', value: context.ai.takeaway },
    { key: 'footnote', label: 'AI Footnote', value: context.ai.footnote },
  ]

  return {
    datasets,
    chartProperties,
    aiProperties,
  }
}
