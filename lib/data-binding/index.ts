/**
 * Dynamic Data Binding Engine — Public Module API
 */

export type {
  NormalizedPointMeta,
  NormalizedRecord,
  NormalizedDatasetStats,
  NormalizedDataset,
  NormalizedUnitMeta,
  NormalizedThemeMeta,
  NormalizedChartMeta,
  NormalizedAIMeta,
  NormalizedBindingContext,
  BindingDomain,
  RecordAddressingMode,
  DatasetScope,
  BindingSelector,
  BindingFilterName,
  BindingFilter,
  CustomAiOutputType,
  NumberFormatKind,
  MissingRecordBehavior,
  BindingFormatOptions,
  DataBindingConfig,
  ParsedBindingExpression,
  BindingValidationResult,
  BindingResolutionResult,
  TemplateStringResolutionResult,
  BindablePropertyCategory,
  BindablePropertyOption,
  BindableRecordOption,
  BindableDatasetCatalog,
  BindableSchemaCatalog,
  ChartBindingInput,
} from './binding-types'

export {
  generatePointId,
  deterministicFallbackPointId,
  ensurePointIds,
  sanitizePointMetadataEntry,
  reconcilePointIdentity,
  buildBindingContext,
  discoverBindableData,
} from './data-normalizer'

export {
  BINDING_TOKEN_REGEX,
  computeCustomAiSlotKey,
  hasBindingTokens,
  extractBindingTokens,
  parseBindingExpression,
  validateBindingExpression,
  clearBindingParserCache,
  formatOptionsToFilters,
  astToExpression,
  configToExpression,
  expressionToConfig,
  incrementBindingPositionInText,
  incrementBindingConfigPosition,
} from './expression-parser'

export {
  inferUnitMeta,
  formatAutoUnitValue,
  formatSmartScaleValue,
  formatSignedValue,
  applyColorAlpha,
  computeContrastTextColor,
  deriveInitials,
} from './unit-color-utils'

export type { RecordMonogramResult } from './binding-resolver'
export {
  escapeHtml,
  resolveParsedExpression,
  resolveExpression,
  resolveBindingConfig,
  resolveRecordMonogram,
  resolveTemplateString,
} from './binding-resolver'

export {
  BindingContextProvider,
  useBindingContext,
  useLiveChartBindingContext,
} from './binding-context'

export type {
  ResolvableAssetType,
  ResolveAssetsOptions,
  ResolveAssetsResult,
} from './asset-resolver-client'

export { resolveAndHydrateEntityAssets } from './asset-resolver-client'
