/**
 * Dynamic Data Binding Engine — Core Type Definitions
 *
 * Independent, Chart.js-agnostic types for normalized chart data,
 * structured binding configurations, safe AST expressions, and UI discovery.
 */

// ============================================================================
// NORMALIZED DATA MODEL
// ============================================================================

/** Lightweight, storage-safe per-data-point metadata (AI-generated or user/CSV-provided) */
export interface NormalizedPointMeta {
  /** Secondary descriptor (e.g., "Tesla, SpaceX", role, sector) */
  subtitle?: string
  /** Primary company / organization name */
  organization?: string
  /** Official website domain (e.g., "tesla.com") */
  domain?: string
  /** 2-letter ISO 3166-1 alpha-2 country code (e.g., "us", "fr") */
  countryCode?: string
  /** Canonical Wikipedia page title (e.g., "Elon_Musk") — derives article URL only */
  wikiTitle?: string
  /** Explicit external / profile URL */
  url?: string
  /** Validated brand/company logo URL */
  logo?: string
  /** Explicit flag image URL */
  flag?: string
  /** Optional icon identifier or URL */
  icon?: string
  /** Metric unit (e.g., "USD Billion", "%", "M") */
  unit?: string
  /** Arbitrary custom columns from CSV/spreadsheet imports or future AI metadata */
  [key: string]: string | number | boolean | null | undefined
}

/** A single normalized data point within a dataset */
export interface NormalizedRecord {
  /** Stable data point identity (persists across sort, reverse, filter, and edits) */
  id: string
  /** 0-based position in the dataset array (0..N-1) */
  originalIndex: number
  /** 1-based positional row number (1..N) */
  rowNumber: number
  /** 1-based visual display position in the chart (1..V), null if hidden by legendFilter */
  displayOrder: number | null
  /** Whether this slice/point is currently visible (not hidden via legendFilter) */
  visible: boolean
  /** 1-based numerical rank descending (1 = highest finite value; null/NaN ranked last) */
  rank: number
  /** 1-based numerical rank ascending (1 = lowest finite value; null/NaN ranked last) */
  rankAsc: number

  /** Category label / entity name (e.g., "Elon Musk") */
  name: string
  /** Custom label text if configured via sliceLabelOverrides / customLabelsConfig */
  customLabel: string | null
  /** Primary numeric value (for categorical: data[i]; for coordinate: data[i].y); null if missing */
  value: number | null
  /** Coordinate components (always populated; x defaults to rowNumber, y to value) */
  x: number | null
  y: number | null
  r: number | null

  /** Calculated per-point metrics (null when not mathematically meaningful) */
  percentage: number | null
  ratioToMax: number | null
  percentOfMax: number | null
  deltaFromMax: number | null
  deltaFromAvg: number | null
  deltaFromPrev: number | null
  /** Semantic direction relative to zero */
  polarity: 'positive' | 'negative' | 'neutral'
  /** True when rank === 1 */
  isLeader: boolean
  /** Multi-series comparison deltas (series 2 vs series 1 at matching point index) */
  seriesDelta: number | null
  seriesChangePct: number | null
  /** 1-2 uppercase monogram initials derived from entity name */
  initials: string

  /** Visual & Media assets associated with this data point */
  color: string
  borderColor: string
  /** Primary point image (from dataset.pointImages[i]) */
  image: string | null
  /** Associated brand/company logo URL (from pointMetadata[i].logo) */
  logo: string | null
  /** Associated country flag URL (from pointMetadata[i].flag or flagcdn via countryCode) */
  flag: string | null
  /** Associated icon identifier/URL */
  icon: string | null
  /** Associated external or Wikipedia article URL */
  url: string | null
  /** Resolved unit string */
  unit: string

  /** Extensible structured metadata bag */
  meta: NormalizedPointMeta
}

/** Precomputed dataset-level summary statistics (null-safe) */
export interface NormalizedDatasetStats {
  count: number
  visibleCount: number
  validNumericCount: number
  sum: number
  sumAbs: number
  avg: number | null
  median: number | null
  min: number | null
  max: number | null
  range: number | null
  stdDev: number | null
}

/** A single normalized dataset belonging to the active chart entity */
export interface NormalizedDataset {
  /** 0-based index within the active scoped datasets array */
  index: number
  /** 1-based dataset number (used by dataset(1), dataset(2), ...) */
  number: number
  /** Stable dataset identifier */
  id: string
  /** Series name (e.g., "Net Worth ($B)") */
  label: string
  /** Chart type for this dataset */
  chartType: string
  /** Whether this dataset is currently visible via legendFilter */
  visible: boolean
  /** Dataset-level unit inferred from metadata or axis title */
  unit: string
  /** All normalized records in original array order */
  records: NormalizedRecord[]
  /** Records sorted by numerical rank descending (1..N) */
  rankedRecords: NormalizedRecord[]
  /** Records sorted by numerical rank ascending (1..N) */
  rankedAscRecords: NormalizedRecord[]
  /** Visible records in chart presentation/display order (1..V) */
  displayRecords: NormalizedRecord[]
  /** Fast O(1) lookup by stable record ID */
  recordsById: ReadonlyMap<string, NormalizedRecord>
  /** Fast O(1) lookup by normalized lowercase entity name */
  recordsByName: ReadonlyMap<string, NormalizedRecord>
  /** Precomputed summary statistics */
  stats: NormalizedDatasetStats
}

export interface NormalizedUnitMeta {
  prefix: string
  suffix: string
  isAdditive: boolean
  collectiveNoun: string
}

export interface NormalizedThemeMeta {
  primary: string
  secondary: string
  accent: string
  background: string
  text: string
}

/** Chart-level normalized metadata */
export interface NormalizedChartMeta {
  title: string
  subtitle: string
  chartType: string
  chartMode: 'single' | 'grouped'
  xAxisTitle: string
  yAxisTitle: string
  unit: string
  unitMeta: NormalizedUnitMeta
  timePeriod: string
  source: string
  sources: string[]
  footnote: string
  attributions: string[]
}

/** AI editorial/content metadata (read-only projection of contentPackage) */
export interface NormalizedAIMeta {
  punchyTitle: string
  standardTitle: string
  detailedTitle: string
  shortSubtitle: string
  detailedSubtitle: string
  summary: string
  editorial: string
  bulletPoints: string[]
  keyInsight: string
  takeaway: string
  footnote: string
  calloutIcon: string
  topicIcon: string
  /** Custom AI-generated slot outputs keyed by deterministic prompt hash */
  customZones: Record<string, string>
  stats: Array<{
    value: string
    label: string
    trend?: 'up' | 'down' | 'flat'
    priority?: number
    icon?: string
    subtext?: string
  }>
}

/** Complete immutable binding context passed to renderers and exporters */
export interface NormalizedBindingContext {
  chart: NormalizedChartMeta
  /** Scoped strictly to the active chart entity (single active dataset or active group datasets) */
  datasets: NormalizedDataset[]
  /** Default active dataset index within `datasets` (always 0 in single mode) */
  activeDatasetIndex: number
  ai: NormalizedAIMeta
  theme: NormalizedThemeMeta
  /** Optional relative item record when resolving inside a group/repeater context */
  item?: NormalizedRecord
  /** Optional dataset override when resolving inside a group/repeater context */
  itemDataset?: NormalizedDataset
}

// ============================================================================
// BINDING CONFIGURATION & AST DEFINITIONS
// ============================================================================

export type BindingDomain = 'record' | 'stats' | 'dataset' | 'chart' | 'ai' | 'theme'

export type RecordAddressingMode =
  | 'rank'
  | 'rankAsc'
  | 'display'
  | 'point'
  | 'index'
  | 'id'
  | 'entity'
  | 'item'

export type DatasetScope =
  | { type: 'active' }
  | { type: 'number'; value: number } // 1-based dataset(1)
  | { type: 'name'; value: string }   // dataset("Net Worth")

export type CustomAiOutputType = 'auto' | 'text' | 'html' | 'data'

export type BindingSelector =
  | { domain: 'record'; mode: 'rank' | 'rankAsc' | 'display' | 'point'; position: number } // 1-based
  | { domain: 'record'; mode: 'index'; position: number }                                  // 0-based
  | { domain: 'record'; mode: 'id'; id: string }
  | { domain: 'record'; mode: 'entity'; name: string }
  | { domain: 'record'; mode: 'item' }
  | { domain: 'stats' }
  | { domain: 'dataset' }
  | { domain: 'chart' }
  | { domain: 'theme' }
  | { domain: 'ai'; statPosition?: number; promptText?: string; outputType?: CustomAiOutputType } // optional ai.stat(k) or ai.prompt("...")

export type BindingFilterName =
  | 'prefix'
  | 'suffix'
  | 'number'
  | 'compact'
  | 'currency'
  | 'percent'
  | 'round'
  | 'abs'
  | 'upper'
  | 'lower'
  | 'title'
  | 'truncate'
  | 'fallback'
  | 'autoUnit'
  | 'smartScale'
  | 'smartScaleLong'
  | 'alpha'
  | 'contrastText'
  | 'signed'
  | 'clamp'

export interface BindingFilter {
  name: BindingFilterName
  args: Array<string | number>
}

export type NumberFormatKind =
  | 'auto'
  | 'raw'
  | 'number'
  | 'compact'
  | 'currency'
  | 'percent'
  | 'autoUnit'
  | 'smartScale'
  | 'smartScaleLong'
  | 'signed'

export type MissingRecordBehavior = 'hide' | 'fallback' | 'placeholder'

export interface BindingFormatOptions {
  prefix?: string
  suffix?: string
  numberFormat?: NumberFormatKind
  decimals?: number | null
  currency?: string
  textTransform?: 'none' | 'upper' | 'lower' | 'title'
  truncate?: number | null
  fallback?: string
  alpha?: number | null
  contrastText?: boolean
  clamp?: [number, number] | null
}

/**
 * Canonical structured binding definition stored on scalar/asset slots
 * (`ImageZone`, `deco-image`, `StatZone.value`, `StatZone.label`).
 */
export interface DataBindingConfig {
  /** Schema version for forward compatibility */
  version?: 1
  dataset?: DatasetScope
  selector: BindingSelector
  /** Property path (e.g., "name", "value", "image", "logo", "meta.subtitle", "sum", "title") */
  property: string
  /** Optional declarative formatting options */
  format?: BindingFormatOptions
  /** Behavior when the targeted record does not exist (e.g., rank(5) on a 3-point chart) */
  missingBehavior?: MissingRecordBehavior
  /** Optional fallback image URL for image bindings */
  fallbackImageUrl?: string
}

/** Parsed AST representation of a single `{{ ... }}` expression */
export interface ParsedBindingExpression {
  raw: string
  dataset: DatasetScope
  selector: BindingSelector
  property: string
  filters: BindingFilter[]
}

export interface BindingValidationResult {
  valid: boolean
  error?: string
  ast?: ParsedBindingExpression
}

export interface BindingResolutionResult {
  /** Formatted string output (empty string when missing and no fallback) */
  formatted: string
  /** Raw resolved primitive before formatting */
  raw: string | number | boolean | null | undefined
  /** True if the selector + property resolved to a defined, non-null value */
  found: boolean
  /** True if a record selector (e.g. rank(5)) pointed to a record that doesn't exist */
  missingRecord: boolean
  /** True if the binding was syntactically invalid */
  invalid: boolean
  error?: string
}

export interface TemplateStringResolutionResult {
  /** Resolved string (HTML-escaped values when escapeHtml=true) */
  text: string
  /** True if the input contained at least one valid or invalid `{{ ... }}` token */
  hasBindings: boolean
  /** Number of binding tokens found */
  tokenCount: number
  /** True if all record-targeted tokens pointed to missing/out-of-range records */
  allRecordsMissing: boolean
  /** True if at least one record-targeted token pointed to a missing record */
  anyRecordMissing: boolean
}

// ============================================================================
// UI DISCOVERY CATALOG
// ============================================================================

export type BindablePropertyCategory = 'text' | 'number' | 'image' | 'color' | 'url' | 'icon' | 'boolean'

export interface BindablePropertyOption {
  key: string
  label: string
  category: BindablePropertyCategory
  sampleValue?: string | number | null
  isPopulated: boolean
}

export interface BindableRecordOption {
  id: string
  name: string
  value: number | null
  rank: number
  rankAsc: number
  displayOrder: number | null
  rowNumber: number
  hasImage: boolean
  hasLogo: boolean
  hasFlag: boolean
  color: string
}

export interface BindableDatasetCatalog {
  index: number
  number: number
  id: string
  label: string
  totalRecords: number
  visibleRecords: number
  isDense: boolean
  /** Top/filtered record options for dropdown pickers */
  recordsByRank: BindableRecordOption[]
  recordsByDisplay: BindableRecordOption[]
  recordsByRow: BindableRecordOption[]
  properties: BindablePropertyOption[]
  stats: Array<{ key: string; label: string; value: number | null }>
}

export interface BindableSchemaCatalog {
  datasets: BindableDatasetCatalog[]
  chartProperties: Array<{ key: string; label: string; value: string }>
  aiProperties: Array<{ key: string; label: string; value: string }>
}

// ============================================================================
// NORMALIZER INPUT CONTRACT
// ============================================================================

export interface ChartBindingInput {
  chartType: string
  chartData: {
    labels?: any[]
    datasets?: any[]
    grounding?: {
      timePeriod?: string
      sources?: string[]
      verifiedMetrics?: Array<{
        entity?: string
        value?: number
        unit?: string
        subtitle?: string
        organization?: string
        domain?: string
        countryCode?: string
        wikiTitle?: string
        url?: string
        logo?: string
        [key: string]: any
      }>
    }
  } | null | undefined
  chartConfig?: Record<string, any> | null
  chartMode?: 'single' | 'grouped'
  activeDatasetIndex?: number
  activeGroupId?: string
  chartTitle?: string | null
  legendFilter?: {
    datasets?: Record<number, boolean>
    slices?: Record<number, boolean>
  }
  contentPackage?: Record<string, any> | null
  theme?: Partial<NormalizedThemeMeta> | null
}
