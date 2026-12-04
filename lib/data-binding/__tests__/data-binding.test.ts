import test from 'node:test'
import assert from 'node:assert/strict'

import {
  buildBindingContext,
  discoverBindableData,
  ensurePointIds,
  reconcilePointIdentity,
  sanitizePointMetadataEntry,
} from '../data-normalizer'
import {
  clearBindingParserCache,
  computeCustomAiSlotKey,
  configToExpression,
  expressionToConfig,
  hasBindingTokens,
  incrementBindingConfigPosition,
  incrementBindingPositionInText,
  parseBindingExpression,
  validateBindingExpression,
} from '../expression-parser'
import {
  escapeHtml,
  resolveBindingConfig,
  resolveExpression,
  resolveRecordMonogram,
  resolveTemplateString,
} from '../binding-resolver'
import { resolveSemanticIconSvg, SEMANTIC_ICON_CATALOG } from '../../elements/semantic-icons'
import { useDecorationStore } from '../../stores/decoration-store'
import type { ChartBindingInput, DataBindingConfig } from '../binding-types'
import { DatasetService } from '../../services/dataset-service'
import { ChartTransformService } from '../../services/chart-transform-service'
import { getProxiedImageUrl, requiresProxy } from '../../utils/image-proxy-utils'
import { generateDecorationsSVG } from '../../template-export/decoration-html-export'
import { renderFormat } from '../../variant-engine'
import { extractFormatStructure, isZoneDataBound } from '../../format-utils'

// ============================================================================
// FIXTURES
// ============================================================================

function makeBillionaireInput(overrides?: Partial<ChartBindingInput>): ChartBindingInput {
  return {
    chartType: 'horizontalBar',
    chartMode: 'single',
    activeDatasetIndex: 0,
    activeGroupId: 'default',
    chartTitle: 'Top 5 Richest Billionaires',
    chartData: {
      // Intentionally unsorted to verify rank vs originalIndex vs displayOrder
      labels: ['Bernard Arnault', 'Elon Musk', 'Jeff Bezos', 'Larry Ellison', 'Mark Zuckerberg'],
      datasets: [
        {
          label: 'Net Worth ($B)',
          data: [175, 240, 210, 195, 180],
          sliceLabels: ['Bernard Arnault', 'Elon Musk', 'Jeff Bezos', 'Larry Ellison', 'Mark Zuckerberg'],
          backgroundColor: ['#111111', '#222222', '#333333', '#444444', '#555555'],
          pointImages: [
            'https://cdn.example.com/bernard.jpg',
            'https://cdn.example.com/elon.jpg',
            null,
            'https://cdn.example.com/larry.jpg',
            null,
          ],
          pointIds: ['pt_bernard', 'pt_elon', 'pt_jeff', 'pt_larry', 'pt_mark'],
          pointMetadata: [
            { company: 'LVMH', country: 'France', countryCode: 'FR', wikiTitle: 'Bernard_Arnault' },
            { company: 'Tesla / SpaceX', country: 'USA', countryCode: 'US', logo: 'https://cdn.example.com/tesla.png', wikiTitle: 'Elon_Musk' },
            { company: 'Amazon', country: 'USA', countryCode: 'US', wikiTitle: 'Jeff_Bezos' },
            { company: 'Oracle', country: 'USA', countryCode: 'US' },
            { company: 'Meta', country: 'USA', countryCode: 'US' },
          ],
          sliceLabelOverrides: {
            1: { text: 'Elon (CEO)' },
          },
        },
        // Second unrelated chart in single mode — MUST NOT leak into binding context
        {
          label: 'Unrelated Cars Chart',
          data: [999, 888],
          sliceLabels: ['Toyota', 'Honda'],
          pointIds: ['pt_toyota', 'pt_honda'],
        },
      ],
      grounding: {
        sources: ['Forbes Real-Time Billionaires'],
        timePeriod: '2026-11',
      },
    },
    chartConfig: {
      indexAxis: 'y',
      plugins: {
        title: { text: 'World Billionaires 2026' },
        subtitle: { text: 'Net worth in USD billions' },
      },
      scales: {
        y: { reverse: false },
      },
    },
    legendFilter: {
      datasets: {},
      slices: {},
    },
    contentPackage: {
      title: 'Tech Dominates the Global Wealth Leaderboard',
      subtitle: 'Top 5 fortunes surpass $1 trillion combined',
      titles: {
        punchy: 'Tech Titans Rule 2026',
        standard: 'Tech Dominates the Global Wealth Leaderboard',
      },
      narratives: {
        summary: 'Technology founders hold 4 of the top 5 spots.',
      },
      keyInsight: 'Elon Musk leads by $30B',
      stats: [{ value: '$1.0T', label: 'Combined Top 5 Wealth', trend: 'up' }],
    },
    ...overrides,
  }
}

// ============================================================================
// 1. PARSER & SERIALIZER TESTS
// ============================================================================

test('Parser: parses all selector domains, dataset scopes, and chained filters', () => {
  clearBindingParserCache()

  const exprs = [
    'rank(1).name',
    'rankAsc(2).value',
    'display(3).customLabel',
    'point(1).color',
    'index(0).value',
    'id("pt_elon").meta.company',
    "entity('Jeff Bezos').value",
    'item.name',
    'stats.sum',
    'chart.title',
    'ai.punchyTitle',
    'ai.stat(1).value',
    'dataset(2).rank(1).value',
    'dataset("Revenue").stats.max',
    "rank(1).value | prefix('$') | number(1) | suffix('B')",
    'rank(1).name | upper | truncate(10) | fallback("N/A")',
  ]

  for (const expr of exprs) {
    const res = validateBindingExpression(expr)
    assert.equal(res.valid, true, `Expected valid expression for: ${expr}, got error: ${res.error}`)
    assert.ok(res.ast)
  }
})

test('Parser: decodes safe HTML entities from rich-text editors inside {{...}}', () => {
  const res = parseBindingExpression(
    '{{rank(1).value&nbsp;|&nbsp;prefix(&quot;$&quot;) | suffix(&#39;B &amp; up&#39;)}}'
  )
  assert.equal(res.valid, true)
  assert.ok(res.ast)
  assert.equal(res.ast.filters.length, 2)
  assert.equal(res.ast.filters[0].name, 'prefix')
  assert.equal(res.ast.filters[0].args[0], '$')
  assert.equal(res.ast.filters[1].name, 'suffix')
  assert.equal(res.ast.filters[1].args[0], 'B & up')
})

test('Parser: rejects invalid syntax and zero-based rank/point/display selectors safely', () => {
  const invalid = [
    '',
    'rank(0).name',
    'display(0).name',
    'point(0).value',
    'index(-1).value',
    'rank(1)', // missing property
    'rank(1).name | unknownFilter()',
    'rank(1).name | prefix("unterminated',
    'eval("alert(1)")',
    'dataset(0).rank(1).name',
  ]

  for (const expr of invalid) {
    const res = validateBindingExpression(expr)
    assert.equal(res.valid, false, `Expected invalid expression for: ${expr}`)
    assert.ok(res.error && res.error.length > 0)
  }
})

test('Parser: configToExpression <-> expressionToConfig round-trip', () => {
  const cfg: DataBindingConfig = {
    version: 1,
    dataset: { type: 'name', value: 'Net Worth' },
    selector: { domain: 'record', mode: 'rank', position: 2 },
    property: 'value',
    format: {
      numberFormat: 'currency',
      currency: 'USD',
      decimals: 1,
      prefix: '~',
      suffix: 'B',
      fallback: 'N/A',
    },
  }

  const expr = configToExpression(cfg)
  assert.equal(
    expr,
    '{{dataset("Net Worth").rank(2).value | currency("USD", 1) | prefix("~") | suffix("B") | fallback("N/A")}}'
  )

  const roundTripped = expressionToConfig(expr)
  assert.ok(roundTripped)
  assert.deepEqual(roundTripped.dataset, cfg.dataset)
  assert.deepEqual(roundTripped.selector, cfg.selector)
  assert.equal(roundTripped.property, 'value')
  assert.equal(roundTripped.format?.numberFormat, 'currency')
  assert.equal(roundTripped.format?.currency, 'USD')
  assert.equal(roundTripped.format?.decimals, 1)
  assert.equal(roundTripped.format?.prefix, '~')
  assert.equal(roundTripped.format?.suffix, 'B')
  assert.equal(roundTripped.format?.fallback, 'N/A')
})

test('Parser: Duplicate & Increment Rank helpers increment positional bindings cleanly', () => {
  const text = '#{{rank(1).rank}} {{rank(1).name}} — {{rank(1).value | prefix("$")}}'
  const nextText = incrementBindingPositionInText(text, 1)
  assert.equal(nextText, '#{{rank(2).rank}} {{rank(2).name}} — {{rank(2).value | prefix("$")}}')

  const cfg: DataBindingConfig = {
    version: 1,
    selector: { domain: 'record', mode: 'rank', position: 1 },
    property: 'image',
  }
  const nextCfg = incrementBindingConfigPosition(cfg, 1)
  assert.equal(nextCfg.selector.domain, 'record')
  if (nextCfg.selector.domain === 'record' && nextCfg.selector.mode === 'rank') {
    assert.equal(nextCfg.selector.position, 2)
  }
})

// ============================================================================
// 2. DATA NORMALIZER & ORDERING TESTS
// ============================================================================

test('Normalizer: isolates active dataset in single mode and active group in grouped mode', () => {
  const singleCtx = buildBindingContext(makeBillionaireInput())
  assert.equal(singleCtx.datasets.length, 1, 'Single mode must only expose the active dataset')
  assert.equal(singleCtx.datasets[0].label, 'Net Worth ($B)')

  const groupedCtx = buildBindingContext({
    chartType: 'bar',
    chartMode: 'grouped',
    activeDatasetIndex: 0,
    activeGroupId: 'grp_sales',
    chartData: {
      labels: ['Q1', 'Q2'],
      datasets: [
        { label: 'North', data: [10, 20], groupId: 'grp_sales' },
        { label: 'South', data: [30, 40], groupId: 'grp_sales' },
        { label: 'Other Group', data: [500, 600], groupId: 'grp_other' },
      ],
    },
  })
  assert.equal(groupedCtx.datasets.length, 2, 'Grouped mode must only expose datasets in activeGroupId')
  assert.deepEqual(
    groupedCtx.datasets.map((d) => d.label),
    ['North', 'South']
  )
})

test('Normalizer: distinguishes rank, rankAsc, displayOrder (with legendFilter + axis reverse), originalIndex, and stable id', () => {
  const ctx = buildBindingContext(
    makeBillionaireInput({
      legendFilter: {
        datasets: {},
        slices: { 0: false }, // Hide Bernard Arnault (originalIndex 0)
      },
      chartConfig: {
        indexAxis: 'y',
        scales: {
          y: { reverse: true }, // Reverses visual display order
        },
      },
    })
  )

  const ds = ctx.datasets[0]
  assert.equal(ds.records.length, 5)

  // Original order (index 0 is Bernard)
  assert.equal(ds.records[0].name, 'Bernard Arnault')
  assert.equal(ds.records[0].originalIndex, 0)
  assert.equal(ds.records[0].rowNumber, 1)

  // Rank descending (rank 1 = Elon 240, rank 2 = Jeff 210, rank 5 = Bernard 175)
  assert.equal(ds.rankedRecords[0].name, 'Elon Musk')
  assert.equal(ds.rankedRecords[0].rank, 1)
  assert.equal(ds.rankedRecords[1].name, 'Jeff Bezos')
  assert.equal(ds.rankedRecords[4].name, 'Bernard Arnault')
  assert.equal(ds.rankedRecords[4].rank, 5)

  // Rank ascending (rankAsc 1 = Bernard 175)
  assert.equal(ds.rankedAscRecords[0].name, 'Bernard Arnault')
  assert.equal(ds.rankedAscRecords[0].rankAsc, 1)

  // Display order: Bernard hidden -> [Elon, Jeff, Larry, Mark] -> reversed by y.reverse -> [Mark, Larry, Jeff, Elon]
  assert.equal(ds.displayRecords.length, 4)
  assert.deepEqual(
    ds.displayRecords.map((r) => r.name),
    ['Mark Zuckerberg', 'Larry Ellison', 'Jeff Bezos', 'Elon Musk']
  )
  assert.equal(ds.records[0].visible, false)
  assert.equal(ds.records[0].displayOrder, null)

  // Stable ID lookup
  const elon = ds.recordsById.get('pt_elon')
  assert.ok(elon)
  assert.equal(elon.name, 'Elon Musk')
  assert.equal(elon.customLabel, 'Elon (CEO)')
})

test('Normalizer: safe asset derivation (never fabricates Wikimedia image URLs; derives wiki url and flagcdn flag)', () => {
  const ctx = buildBindingContext(makeBillionaireInput())
  const ds = ctx.datasets[0]
  const jeff = ds.recordsById.get('pt_jeff')!
  const elon = ds.recordsById.get('pt_elon')!

  // Jeff has pointImages[2] = null and wikiTitle = 'Jeff_Bezos'
  // MUST NOT synthesize Special:FilePath image URL; MUST derive Wikipedia page URL and flag URL
  assert.equal(jeff.image, null)
  assert.equal(jeff.url, 'https://en.wikipedia.org/wiki/Jeff_Bezos')
  assert.equal(jeff.flag, 'https://flagcdn.com/w80/us.png')

  // Elon has explicit pointImages[1] and meta.logo
  assert.equal(elon.image, 'https://cdn.example.com/elon.jpg')
  assert.equal(elon.logo, 'https://cdn.example.com/tesla.png')
  assert.equal(elon.url, 'https://en.wikipedia.org/wiki/Elon_Musk')
})

test('Normalizer: handles nulls, negative numbers, and coordinate (scatter/bubble) charts safely', () => {
  const negCtx = buildBindingContext({
    chartType: 'bar',
    chartMode: 'single',
    activeDatasetIndex: 0,
    chartData: {
      labels: ['Loss', 'Gain', 'Missing'],
      datasets: [
        {
          label: 'Profit',
          data: [-50, 150, null],
        },
      ],
    },
  })

  const ds = negCtx.datasets[0]
  assert.equal(ds.stats.sum, 100)
  assert.equal(ds.stats.validNumericCount, 2)
  assert.equal(ds.stats.count, 3)
  assert.equal(ds.stats.min, -50)
  assert.equal(ds.stats.max, 150)
  assert.equal(ds.stats.avg, 50)
  // Null value must be ranked last
  assert.equal(ds.rankedRecords[0].name, 'Gain')
  assert.equal(ds.rankedRecords[1].name, 'Loss')
  assert.equal(ds.rankedRecords[2].name, 'Missing')
  // Percentage uses sum of absolute values (|-50| + |150| = 200)
  assert.equal(ds.records[0].percentage, -25)
  assert.equal(ds.records[1].percentage, 75)
  assert.equal(ds.records[2].percentage, null)

  // Bubble chart
  const bubbleCtx = buildBindingContext({
    chartType: 'bubble',
    chartMode: 'single',
    activeDatasetIndex: 0,
    chartData: {
      labels: ['Alpha', 'Beta'],
      datasets: [
        {
          label: 'Clusters',
          data: [
            { x: 10, y: 25, r: 8 },
            { x: 20, y: 90, r: 15 },
          ],
        },
      ],
    },
  })

  assert.equal(resolveExpression('{{rank(1).name}}', bubbleCtx).formatted, 'Beta')
  assert.equal(resolveExpression('{{rank(1).x}}', bubbleCtx).formatted, '20')
  assert.equal(resolveExpression('{{rank(1).y}}', bubbleCtx).formatted, '90')
  assert.equal(resolveExpression('{{rank(1).r}}', bubbleCtx).formatted, '15')
})

test('Normalizer: sanitizePointMetadataEntry caps strings and strips base64 data URIs', () => {
  const sanitized = sanitizePointMetadataEntry({
    company: 'A'.repeat(300),
    logo: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==',
    url: 'https://example.com/profile',
    nested: { forbidden: true },
    count: 42,
  })

  assert.equal(typeof sanitized.company, 'string')
  assert.equal((sanitized.company as string).length, 160)
  assert.equal(sanitized.logo, undefined)
  assert.equal(sanitized.url, 'https://example.com/profile')
  assert.equal(sanitized.nested, undefined)
  assert.equal(sanitized.count, 42)
})

test('Normalizer: discoverBindableData caps dense datasets (>100 rows) and supports searchQuery', () => {
  const labels = Array.from({ length: 250 }, (_, i) => `Company ${i + 1}`)
  const data = Array.from({ length: 250 }, (_, i) => i + 1)

  const ctx = buildBindingContext({
    chartType: 'bar',
    chartMode: 'single',
    activeDatasetIndex: 0,
    chartData: {
      labels,
      datasets: [{ label: 'Revenue', data }],
    },
  })

  const capped = discoverBindableData(ctx)
  assert.equal(capped.datasets[0].isDense, true)
  assert.equal(capped.datasets[0].totalRecords, 250)
  // Top 25 + Bottom 10 = 35
  assert.equal(capped.datasets[0].recordsByRank.length, 35)
  assert.equal(capped.datasets[0].recordsByRank[0].name, 'Company 250')

  const searched = discoverBindableData(ctx, { searchQuery: 'Company 123' })
  assert.equal(searched.datasets[0].recordsByRank.length, 1)
  assert.equal(searched.datasets[0].recordsByRank[0].name, 'Company 123')
})

// ============================================================================
// 3. RESOLVER, FORMATTING & SECURITY TESTS
// ============================================================================

test('Resolver: resolves mixed static/dynamic billionaire template strings & filters accurately', () => {
  const ctx = buildBindingContext(makeBillionaireInput())

  const tmpl =
    '#{{rank(1).rank}} {{rank(1).name}} — {{rank(1).value | currency("USD", 0) | suffix("B")}} ({{rank(1).meta.company}})'
  const res = resolveTemplateString(tmpl, ctx)

  assert.equal(res.hasBindings, true)
  assert.equal(res.tokenCount, 4)
  assert.equal(res.anyRecordMissing, false)
  assert.equal(res.text, '#1 Elon Musk — $240B (Tesla / SpaceX)')

  // Stats, Chart, and AI domains
  assert.equal(resolveExpression('{{stats.sum | compact}}', ctx).formatted, '1,000')
  assert.equal(resolveExpression('{{stats.sum | number(0)}}', ctx).formatted, '1,000')
  const bigCtx = buildBindingContext({
    chartType: 'bar',
    chartMode: 'single',
    activeDatasetIndex: 0,
    chartData: { labels: ['Global'], datasets: [{ label: 'Users', data: [1_500_000] }] },
  })
  assert.equal(resolveExpression('{{rank(1).value | compact(1)}}', bigCtx).formatted, '1.5M')
  assert.equal(resolveExpression('{{chart.source}}', ctx).formatted, 'Forbes Real-Time Billionaires')
  assert.equal(resolveExpression('{{ai.punchyTitle}}', ctx).formatted, 'Tech Titans Rule 2026')
  assert.equal(resolveExpression('{{ai.stat(1).value}}', ctx).formatted, '$1.0T')
  assert.equal(resolveExpression('{{rank(99).name | fallback("Unlisted")}}', ctx).formatted, 'Unlisted')
})

test('Resolver: escapes HTML in dynamic values when escapeHtmlValues is true (XSS protection)', () => {
  const xssCtx = buildBindingContext({
    chartType: 'bar',
    chartMode: 'single',
    activeDatasetIndex: 0,
    chartData: {
      labels: ['<img src=x onerror="alert(1)">'],
      datasets: [{ label: 'Test', data: [100] }],
    },
  })

  const html = '<strong>Top: {{rank(1).name}}</strong>'
  const safeRes = resolveTemplateString(html, xssCtx, { escapeHtmlValues: true })
  assert.equal(
    safeRes.text,
    `<strong>Top: ${escapeHtml('<img src=x onerror="alert(1)">')}</strong>`
  )
  assert.equal(safeRes.text.includes('<img'), false)
})

test('Resolver: blocks prototype pollution property access', () => {
  const ctx = buildBindingContext(makeBillionaireInput())
  for (const dangerous of [
    '{{rank(1).__proto__}}',
    '{{rank(1).constructor}}',
    '{{rank(1).meta.__proto__}}',
    '{{rank(1).meta.constructor}}',
    '{{stats.constructor}}',
    '{{chart.__proto__}}',
  ]) {
    const res = resolveExpression(dangerous, ctx)
    assert.equal(res.found, false, `Expected forbidden property not found: ${dangerous}`)
    assert.equal(res.formatted, '')
  }
})

test('Resolver: resolveBindingConfig resolves structured scalar/asset bindings', () => {
  const ctx = buildBindingContext(makeBillionaireInput())
  const imgConfig: DataBindingConfig = {
    version: 1,
    selector: { domain: 'record', mode: 'rank', position: 1 },
    property: 'image',
  }
  const imgRes = resolveBindingConfig(imgConfig, ctx)
  assert.equal(imgRes.found, true)
  assert.equal(imgRes.formatted, 'https://cdn.example.com/elon.jpg')

  const statConfig: DataBindingConfig = {
    version: 1,
    selector: { domain: 'stats' },
    property: 'max',
    format: { numberFormat: 'currency', currency: 'USD', decimals: 0, suffix: 'B' },
  }
  const statRes = resolveBindingConfig(statConfig, ctx)
  assert.equal(statRes.formatted, '$240B')
  assert.equal(hasBindingTokens('hello {{rank(1).name}}'), true)
  assert.equal(hasBindingTokens('plain static text'), false)
})

// ============================================================================
// 4. IDENTITY INVARIANTS ACROSS TRANSFORMS & SLICE MUTATIONS
// ============================================================================

test('ChartTransformService: sort, reverse, filterTopN, and restore preserve pointIds and pointMetadata', () => {
  const initialState: any = {
    chartType: 'bar',
    chartData: {
      labels: ['Bernard', 'Elon', 'Jeff'],
      datasets: [
        {
          label: 'Net Worth',
          data: [175, 240, 210],
          sliceLabels: ['Bernard', 'Elon', 'Jeff'],
          backgroundColor: ['#111', '#222', '#333'],
          borderColor: ['#000', '#000', '#000'],
          pointImages: ['b.jpg', 'e.jpg', 'j.jpg'],
          pointImageConfig: [{}, {}, {}],
          pointIds: ['pt_b', 'pt_e', 'pt_j'],
          pointMetadata: [{ company: 'LVMH' }, { company: 'Tesla' }, { company: 'Amazon' }],
        },
      ],
    },
    chartMode: 'single',
    singleModeData: { labels: [], datasets: [] },
    groupedModeData: { labels: [], datasets: [] },
    datasetBackups: new Map(),
  }

  // Sort descending -> [Elon (240), Jeff (210), Bernard (175)]
  const sorted = ChartTransformService.sortDataset(initialState, 0, 'desc')
  assert.ok(sorted)
  const sortedDs = sorted.chartData!.datasets[0]
  assert.deepEqual(sortedDs.data, [240, 210, 175])
  assert.deepEqual(sortedDs.pointIds, ['pt_e', 'pt_j', 'pt_b'])
  assert.deepEqual(
    sortedDs.pointMetadata?.map((m: any) => m.company),
    ['Tesla', 'Amazon', 'LVMH']
  )

  // Reverse -> [Bernard, Jeff, Elon]
  const reversed = ChartTransformService.reverseDataset({ ...initialState, ...sorted }, 0)
  assert.ok(reversed)
  const reversedDs = reversed.chartData!.datasets[0]
  assert.deepEqual(reversedDs.pointIds, ['pt_b', 'pt_j', 'pt_e'])

  // Filter top 2 -> [Elon (240), Jeff (210)]
  const top2 = ChartTransformService.filterTopN({ ...initialState, ...reversed }, 0, 2)
  assert.ok(top2)
  assert.deepEqual(top2.chartData!.datasets[0].pointIds, ['pt_e', 'pt_j'])

  // Restore -> back to original [Bernard, Elon, Jeff] with original pointIds & pointMetadata
  const restored = ChartTransformService.restoreDatasetState({ ...initialState, ...top2 }, 0)
  assert.ok(restored)
  const restoredDs = restored.chartData!.datasets[0]
  assert.deepEqual(restoredDs.data, [175, 240, 210])
  assert.deepEqual(restoredDs.pointIds, ['pt_b', 'pt_e', 'pt_j'])
  assert.deepEqual(
    restoredDs.pointMetadata?.map((m: any) => m.company),
    ['LVMH', 'Tesla', 'Amazon']
  )
})

test('DatasetService: slice append, remove, drag-reorder, and spreadsheet paste preserve stable pointIds and metadata', () => {
  const baseDs: any = {
    label: 'Billionaires',
    data: [175, 240, 210],
    sliceLabels: ['Bernard', 'Elon', 'Jeff'],
    backgroundColor: ['#111', '#222', '#333'],
    borderColor: ['#011', '#022', '#033'],
    pointImages: ['b.jpg', 'e.jpg', 'j.jpg'],
    pointImageConfig: [{ size: 10 }, { size: 20 }, { size: 30 }],
    pointIds: ['pt_b', 'pt_e', 'pt_j'],
    pointMetadata: [{ company: 'LVMH' }, { company: 'Tesla' }, { company: 'Amazon' }],
  }

  // 1. Append slice
  const appended = DatasetService.buildAppendSlicePatch(baseDs, {
    value: 195,
    label: 'Larry',
    chartType: 'bar',
    includeSliceLabels: true,
    includeBorderColor: true,
  })
  assert.equal(appended.pointIds?.length, 4)
  assert.deepEqual(appended.pointIds?.slice(0, 3), ['pt_b', 'pt_e', 'pt_j'])
  assert.equal(appended.pointMetadata?.length, 4)

  // 2. Remove middle slice (Elon at index 1)
  const removed = DatasetService.buildRemoveSlicePatch(baseDs, 1, {
    includeSliceLabels: true,
    includeBorderColor: true,
  })
  assert.deepEqual(removed.pointIds, ['pt_b', 'pt_j'])
  assert.deepEqual(
    removed.pointMetadata?.map((m: any) => m.company),
    ['LVMH', 'Amazon']
  )

  // 3. Bulk edit with drag-reorder + inserted row: [Elon(1), New(null), Bernard(0)]
  const reordered = DatasetService.buildBulkEditSlicesPatch(
    baseDs,
    ['Elon', 'Jensen', 'Bernard'],
    [245, 130, 175],
    'bar',
    [1, null, 0]
  )
  assert.equal(reordered.pointIds?.[0], 'pt_e')
  assert.equal(reordered.pointIds?.[2], 'pt_b')
  assert.notEqual(reordered.pointIds?.[1], 'pt_e')
  assert.notEqual(reordered.pointIds?.[1], 'pt_b')
  assert.deepEqual(reordered.pointImages, ['e.jpg', null, 'b.jpg'])
  assert.deepEqual(reordered.backgroundColor, ['#222', '#1E90FF', '#111'])
  assert.equal((reordered.pointMetadata?.[0] as any)?.company, 'Tesla')
  assert.equal((reordered.pointMetadata?.[2] as any)?.company, 'LVMH')

  // 4. Spreadsheet paste (all-null rowSourceIndices) reconciles by case-insensitive label
  const pasted = DatasetService.buildBulkEditSlicesPatch(
    baseDs,
    ['jeff', 'elon', 'Jensen'],
    [215, 250, 130],
    'bar',
    [null, null, null]
  )
  assert.equal(pasted.pointIds?.[0], 'pt_j')
  assert.equal(pasted.pointIds?.[1], 'pt_e')
  assert.equal((pasted.pointMetadata?.[0] as any)?.company, 'Amazon')
  assert.equal((pasted.pointMetadata?.[1] as any)?.company, 'Tesla')
})

test('reconcilePointIdentity & ensurePointIds handle duplicates and missing entries cleanly', () => {
  const ids = ensurePointIds(['pt_a', 'pt_a', ''], 4, 'ds_test', false)
  assert.equal(new Set(ids).size, 4, 'ensurePointIds must guarantee unique IDs')
  assert.equal(ids[0], 'pt_a')

  const rec = reconcilePointIdentity({
    previousLabels: ['Apple', 'Apple', 'Google'],
    previousPointIds: ['id_1', 'id_2', 'id_3'],
    previousMetadata: [{ note: 'first' }, { note: 'second' }, { note: 'search' }],
    nextLabels: ['google', 'APPLE', 'Apple', 'Microsoft'],
  })
  assert.deepEqual(rec.pointIds.slice(0, 3), ['id_3', 'id_1', 'id_2'])
  assert.equal(rec.pointMetadata[0].note, 'search')
  assert.equal(rec.pointMetadata[1].note, 'first')
  assert.equal(rec.pointMetadata[2].note, 'second')
  assert.equal(new Set(rec.pointIds).size, 4)
})

test('image-proxy-utils: flagcdn.com bypasses backend image proxy while third-party hosts remain proxied', () => {
  const flagUrl = 'https://flagcdn.com/w80/us.png'
  assert.equal(requiresProxy(flagUrl), false)
  assert.equal(getProxiedImageUrl(flagUrl, { width: 320 }), flagUrl)

  const wikiUrl = 'https://upload.wikimedia.org/wikipedia/commons/example.jpg'
  assert.equal(requiresProxy(wikiUrl), true)
  assert.ok(getProxiedImageUrl(wikiUrl, { width: 320 }).includes('/api/proxy/image?url='))
})

test('Phase 3 Export: generateDecorationsSVG resolves bound textboxes, callouts, deco-image, and hides missing records', () => {
  const ctx = buildBindingContext(makeBillionaireInput())
  const shapes: any[] = [
    {
      id: 'tb-1',
      type: 'textbox',
      x: 10,
      y: 10,
      width: 240,
      height: 40,
      rotation: 0,
      fillColor: '#ffffff',
      fillOpacity: 100,
      strokeColor: '#111111',
      strokeWidth: 1,
      strokeStyle: 'solid',
      visible: true,
      locked: false,
      zIndex: 1,
      text: '#{{rank(1).rank}} {{rank(1).name}} — {{rank(1).value | currency("USD", 0) | suffix("B")}}',
    },
    {
      id: 'img-1',
      type: 'deco-image',
      x: 260,
      y: 10,
      width: 60,
      height: 60,
      rotation: 0,
      fillColor: 'transparent',
      fillOpacity: 0,
      strokeColor: 'transparent',
      strokeWidth: 0,
      strokeStyle: 'solid',
      visible: true,
      locked: false,
      zIndex: 2,
      imageUrl: 'https://stale.example.com/old-placeholder.jpg',
      imageBinding: {
        version: 1,
        selector: { domain: 'record', mode: 'rank', position: 1 },
        property: 'image',
      },
    },
    {
      id: 'tb-missing',
      type: 'textbox',
      x: 10,
      y: 80,
      width: 200,
      height: 30,
      rotation: 0,
      fillColor: '#ffffff',
      fillOpacity: 100,
      strokeColor: '#111111',
      strokeWidth: 1,
      strokeStyle: 'solid',
      visible: true,
      locked: false,
      zIndex: 3,
      text: '{{rank(99).name}}',
      missingBehavior: 'hide',
    },
  ]

  const svg = generateDecorationsSVG(shapes, 800, 600, ctx)
  assert.ok(svg.includes('#1 Elon Musk — $240B'), 'Expected bound textbox text to resolve in exported SVG')
  assert.ok(svg.includes('https://cdn.example.com/elon.jpg'), 'Expected imageBinding to win over stale placeholder imageUrl')
  assert.equal(svg.includes('old-placeholder.jpg'), false, 'Stale placeholder URL must not appear when imageBinding resolves')
  assert.equal(svg.includes('tb-missing'), false, 'Missing-record shape with missingBehavior=hide must be omitted')
  assert.equal(svg.includes('{{rank('), false, 'Raw binding tokens must not leak into exported SVG')
})

test('Phase 3 VariantEngine: renderFormat preserves long {{...}} binding expressions without truncating them', () => {
  const longToken = '{{rank(1).name}} — {{rank(1).value | currency("USD", 1) | suffix("B")}} ({{rank(1).meta.company}})'
  const blueprint: any = {
    id: 'bp-bound',
    name: 'Bound Card',
    skeleton: {
      id: 'bp-bound',
      name: 'Bound Card',
      description: '',
      category: 'infographic',
      dimensions: { width: 400, height: 300, aspect: '4:3', label: '4:3' },
      colorPalette: { primary: '#2563eb', secondary: '#10b981', text: '#111', background: '#fff', accent: '#f59e0b' },
      tags: [],
      hasPrefilledBackground: false,
      zones: [
        {
          id: 'z-title',
          type: 'text',
          role: 'title',
          maxLength: 20, // Shorter than longToken — MUST NOT truncate binding tokens!
          content: longToken,
          position: { x: 10, y: 10, width: 200, height: 30 },
          style: { fontSize: 18, fontFamily: 'Inter', fontWeight: '700', color: '#111', textAlign: 'left' },
        },
      ],
    },
  }

  const rendered = renderFormat(blueprint, {
    title: 'Fallback Title',
    stats: [],
    keywords: [],
    chartData: { labels: ['Elon Musk'], datasets: [{ label: 'Net Worth', data: [240] }] },
    suggestedChartTypes: ['bar'],
  })

  assert.equal(rendered.renderedZones[0].resolvedContent, longToken)
})

// ============================================================================
// 6. PHASE 4: DUPLICATE & INCREMENT RANK + VISUAL PICKER ROUND-TRIP
// ============================================================================

test('Phase 4: incrementBindingPositionInText increments positional tokens while preserving IDs and stats', () => {
  const mixed =
    '<p>#{{rank(1).rank}} <strong>{{rank(1).name}}</strong> — {{rank(1).value | currency("USD", 0) | suffix("B")}} ({{stats.sum | number(0)}} total, pinned {{id("pt_elon").name}})</p>'
  const incremented = incrementBindingPositionInText(mixed, 1)

  assert.ok(incremented.includes('{{rank(2).rank}}'), `Expected rank(2).rank, got: ${incremented}`)
  assert.ok(incremented.includes('{{rank(2).name}}'), `Expected rank(2).name, got: ${incremented}`)
  assert.ok(incremented.includes('{{rank(2).value | currency("USD", 0) | suffix("B")}}'), `Expected rank(2).value with pipes preserved, got: ${incremented}`)
  assert.ok(incremented.includes('{{stats.sum | number(0)}}'), 'Stats tokens must remain unchanged')
  assert.ok(incremented.includes('{{id("pt_elon").name}}'), 'Pinned ID tokens must remain unchanged')

  // Also test display(k), point(k), and explicit dataset(2).rankAsc(k)
  const multi = '{{display(2).name}} / {{point(3).value}} / {{dataset(2).rankAsc(1).name}}'
  const multiNext = incrementBindingPositionInText(multi, 1)
  assert.equal(multiNext, '{{display(3).name}} / {{point(4).value}} / {{dataset(2).rankAsc(2).name}}')
})

test('Phase 4: incrementBindingConfigPosition increments record positions and preserves non-positional configs', () => {
  const imgRank1: DataBindingConfig = {
    version: 1,
    selector: { domain: 'record', mode: 'rank', position: 1 },
    property: 'image',
  }
  const imgRank2 = incrementBindingConfigPosition(imgRank1, 1)
  assert.equal(imgRank2.selector.domain, 'record')
  if (imgRank2.selector.domain === 'record' && imgRank2.selector.mode === 'rank') {
    assert.equal(imgRank2.selector.position, 2)
  } else {
    assert.fail('Expected rank selector after increment')
  }
  // Original config must not be mutated
  if (imgRank1.selector.domain === 'record' && imgRank1.selector.mode === 'rank') {
    assert.equal(imgRank1.selector.position, 1)
  }

  // Pinned ID and stats configs should stay untouched
  const idCfg: DataBindingConfig = {
    version: 1,
    selector: { domain: 'record', mode: 'id', id: 'pt_elon' },
    property: 'image',
  }
  assert.deepEqual(incrementBindingConfigPosition(idCfg, 1), idCfg)

  const statsCfg: DataBindingConfig = {
    version: 1,
    selector: { domain: 'stats' },
    property: 'sum',
  }
  assert.deepEqual(incrementBindingConfigPosition(statsCfg, 1), statsCfg)
})

test('Phase 4: Picker configToExpression / expressionToConfig round-trip with prefix, suffix, format & fallback', () => {
  const cfg: DataBindingConfig = {
    version: 1,
    selector: { domain: 'record', mode: 'rank', position: 1 },
    property: 'value',
    format: {
      numberFormat: 'currency',
      currency: 'USD',
      decimals: 1,
      prefix: 'Net Worth: ',
      suffix: 'B',
      fallback: 'N/A',
    },
  }

  const expr = configToExpression(cfg)
  assert.equal(validateBindingExpression(expr).valid, true)

  const roundTripped = expressionToConfig(expr)
  assert.ok(roundTripped)
  assert.deepEqual(roundTripped.selector, cfg.selector)
  assert.equal(roundTripped.property, cfg.property)
  assert.equal(roundTripped.format?.numberFormat, 'currency')
  assert.equal(roundTripped.format?.currency, 'USD')
  assert.equal(roundTripped.format?.decimals, 1)
  assert.equal(roundTripped.format?.prefix, 'Net Worth: ')
  assert.equal(roundTripped.format?.suffix, 'B')
  assert.equal(roundTripped.format?.fallback, 'N/A')
})

// ============================================================================
// 7. PHASE 5: END-TO-END SCENARIO & REUSABILITY VERIFICATION
// ============================================================================

test('Phase 5 E2E: Billionaire horizontal bar infographic (last index = Rank 1 & Display 1) + Duplicate+1 x5', () => {
  // Richest billionaire (Elon Musk, 240) sits at the LAST underlying array index (index 4 / point 5),
  // while y-axis reverse puts index 4 at display(1) as well as rank(1).
  const ctx = buildBindingContext({
    chartType: 'horizontalBar',
    chartMode: 'single',
    activeDatasetIndex: 0,
    chartData: {
      labels: ['Mark Zuckerberg', 'Bernard Arnault', 'Larry Ellison', 'Jeff Bezos', 'Elon Musk'],
      datasets: [
        {
          label: 'Net Worth ($B)',
          data: [170, 175, 195, 210, 240],
          backgroundColor: ['#10b981', '#8b5cf6', '#f59e0b', '#3b82f6', '#ef4444'],
          pointIds: ['pt_mark', 'pt_bernard', 'pt_larry', 'pt_jeff', 'pt_elon'],
          pointImages: [
            'https://cdn.example.com/mark.jpg',
            'https://cdn.example.com/bernard.jpg',
            'https://cdn.example.com/larry.jpg',
            'https://cdn.example.com/jeff.jpg',
            'https://cdn.example.com/elon.jpg',
          ],
          pointMetadata: [
            { company: 'Meta', countryCode: 'US' },
            { company: 'LVMH', countryCode: 'FR' },
            { company: 'Oracle', countryCode: 'US' },
            { company: 'Amazon', countryCode: 'US' },
            { company: 'Tesla / SpaceX', countryCode: 'US' },
          ],
        } as any,
      ],
    },
    chartConfig: {
      scales: { y: { reverse: true } },
      plugins: { title: { text: 'Top 5 Richest Billionaires' } },
    } as any,
  })

  // Distinguish originalIndex (point 5 / index 4) vs rank(1) vs display(1)
  assert.equal(resolveExpression('point(5).name', ctx).formatted, 'Elon Musk')
  assert.equal(resolveExpression('index(4).name', ctx).formatted, 'Elon Musk')
  assert.equal(resolveExpression('rank(1).name', ctx).formatted, 'Elon Musk')
  assert.equal(resolveExpression('display(1).name', ctx).formatted, 'Elon Musk')

  // Build Row 1 template shapes and duplicate 4 times using Duplicate & Increment Rank (+1)
  const baseText: any = {
    id: 'row-1-text',
    type: 'textbox',
    x: 20,
    y: 20,
    width: 260,
    height: 36,
    rotation: 0,
    fillColor: '#ffffff',
    fillOpacity: 100,
    strokeColor: '#e2e8f0',
    strokeWidth: 1,
    strokeStyle: 'solid',
    visible: true,
    locked: false,
    zIndex: 1,
    missingBehavior: 'hide',
    text: '#{{rank(1).rank}} {{rank(1).name}} ({{rank(1).meta.company}}) — {{rank(1).value | currency("USD", 0) | suffix("B")}}',
  }
  const baseAvatar: any = {
    id: 'row-1-img',
    type: 'deco-image',
    x: 300,
    y: 20,
    width: 36,
    height: 36,
    rotation: 0,
    fillColor: 'transparent',
    fillOpacity: 0,
    strokeColor: 'transparent',
    strokeWidth: 0,
    strokeStyle: 'solid',
    visible: true,
    locked: false,
    zIndex: 2,
    missingBehavior: 'hide',
    imageBinding: {
      version: 1,
      selector: { domain: 'record', mode: 'rank', position: 1 },
      property: 'image',
    } as DataBindingConfig,
  }

  const allShapes: any[] = []
  let currText = baseText
  let currImg = baseAvatar
  for (let row = 1; row <= 5; row++) {
    allShapes.push(currText, currImg)
    currText = {
      ...currText,
      id: `row-${row + 1}-text`,
      y: currText.y + 48,
      text: incrementBindingPositionInText(currText.text, 1),
    }
    currImg = {
      ...currImg,
      id: `row-${row + 1}-img`,
      y: currImg.y + 48,
      imageBinding: incrementBindingConfigPosition(currImg.imageBinding, 1),
    }
  }

  const svg = generateDecorationsSVG(allShapes, 800, 400, ctx)
  assert.ok(svg.includes('#1 Elon Musk (Tesla / SpaceX) — $240B'))
  assert.ok(svg.includes('#2 Jeff Bezos (Amazon) — $210B'))
  assert.ok(svg.includes('#3 Larry Ellison (Oracle) — $195B'))
  assert.ok(svg.includes('#4 Bernard Arnault (LVMH) — $175B'))
  assert.ok(svg.includes('#5 Mark Zuckerberg (Meta) — $170B'))
  assert.ok(svg.includes('https://cdn.example.com/elon.jpg'))
  assert.ok(svg.includes('https://cdn.example.com/mark.jpg'))
  assert.equal(svg.includes('{{'), false, 'No unresolved binding tokens may remain in SVG')

  // REUSABILITY: Apply the EXACT SAME 5-row template to a completely different 3-item dataset ("Top 3 Companies")
  const companiesCtx = buildBindingContext({
    chartType: 'bar',
    chartMode: 'single',
    activeDatasetIndex: 0,
    chartData: {
      labels: ['Nvidia', 'Apple', 'Microsoft'],
      datasets: [
        {
          label: 'Market Cap ($B)',
          data: [2800, 3200, 3000],
          pointIds: ['co_nvda', 'co_aapl', 'co_msft'],
          pointImages: [
            'https://cdn.example.com/nvda.png',
            'https://cdn.example.com/aapl.png',
            'https://cdn.example.com/msft.png',
          ],
          pointMetadata: [
            { company: 'Semiconductors' },
            { company: 'Consumer Tech' },
            { company: 'Cloud & AI' },
          ],
        } as any,
      ],
    },
    chartConfig: {} as any,
  })

  const reusedSvg = generateDecorationsSVG(allShapes, 800, 400, companiesCtx)
  assert.ok(reusedSvg.includes('#1 Apple (Consumer Tech) — $3,200B'))
  assert.ok(reusedSvg.includes('#2 Microsoft (Cloud &amp; AI) — $3,000B'))
  assert.ok(reusedSvg.includes('#3 Nvidia (Semiconductors) — $2,800B'))
  assert.ok(reusedSvg.includes('https://cdn.example.com/aapl.png'))
  // Rows 4 and 5 must be hidden gracefully (missingBehavior: 'hide') and ZERO billionaire data may leak
  assert.equal(reusedSvg.includes('row-4-text'), false)
  assert.equal(reusedSvg.includes('row-5-img'), false)
  assert.equal(reusedSvg.includes('Elon Musk'), false)
  assert.equal(reusedSvg.includes('{{'), false)
})

test('Phase 5 E2E: Live data mutation flips rank(1) while pinned id() follows entity & degrades gracefully on delete', () => {
  const baseInput = makeBillionaireInput()
  const initialCtx = buildBindingContext(baseInput)
  assert.equal(resolveExpression('rank(1).name', initialCtx).formatted, 'Elon Musk')
  assert.equal(resolveExpression('id("pt_elon").name', initialCtx).formatted, 'Elon Musk')

  // Mutate Mark Zuckerberg (index 4) from 170 -> 310 so Mark overtakes Elon
  const mutatedInput = JSON.parse(JSON.stringify(baseInput))
  mutatedInput.chartData.datasets[0].data[4] = 310
  const mutatedCtx = buildBindingContext(mutatedInput)

  assert.equal(resolveExpression('rank(1).name', mutatedCtx).formatted, 'Mark Zuckerberg')
  assert.equal(resolveExpression('rank(2).name', mutatedCtx).formatted, 'Elon Musk')
  // Pinned ID stays locked onto Elon Musk despite rank change
  assert.equal(resolveExpression('id("pt_elon").name', mutatedCtx).formatted, 'Elon Musk')
  assert.equal(resolveExpression('id("pt_elon").rank', mutatedCtx).formatted, '2')

  // Delete Elon Musk (index 1) via DatasetService.buildRemoveSlicePatch
  const dsAfterDelete = {
    ...mutatedInput.chartData.datasets[0],
    ...DatasetService.buildRemoveSlicePatch(mutatedInput.chartData.datasets[0], 1, {
      includeSliceLabels: true,
      includeBorderColor: true,
    }),
  }
  mutatedInput.chartData.labels.splice(1, 1)
  mutatedInput.chartData.datasets[0] = dsAfterDelete
  const deletedCtx = buildBindingContext(mutatedInput)

  // Pinned ID for deleted record degrades gracefully to fallback
  const deletedRes = resolveTemplateString('Leader: {{id("pt_elon").name | fallback("Removed")}}', deletedCtx)
  assert.equal(deletedRes.text, 'Leader: Removed')
  assert.equal(deletedRes.allRecordsMissing, true)
  // Rank 2 now smoothly promotes Jeff Bezos
  assert.equal(resolveExpression('rank(2).name', deletedCtx).formatted, 'Jeff Bezos')
})

test('Phase 5 E2E: Non-axis doughnut chart + purely manual non-AI data resolves all stats, shares & images', () => {
  const manualCtx = buildBindingContext({
    chartType: 'doughnut',
    chartMode: 'single',
    activeDatasetIndex: 0,
    chartData: {
      labels: ['Product A', 'Product B', 'Product C'],
      datasets: [
        {
          label: 'Q4 Revenue',
          data: [500, 300, 200],
          pointImages: ['https://cdn.example.com/prod-a.png', null, null],
        } as any,
      ],
    },
    chartConfig: {
      plugins: { title: { text: 'Q4 Revenue Mix' } },
    } as any,
    // Explicitly no contentPackage and no grounding (pure manual creation)
  })

  assert.equal(resolveExpression('chart.type', manualCtx).formatted, 'doughnut')
  assert.equal(resolveExpression('chart.title', manualCtx).formatted, 'Q4 Revenue Mix')
  assert.equal(resolveExpression('rank(1).name', manualCtx).formatted, 'Product A')
  assert.equal(resolveExpression('rank(1).percent | number(1) | suffix("%")', manualCtx).formatted, '50.0%')
  assert.equal(resolveExpression('rank(1).image', manualCtx).formatted, 'https://cdn.example.com/prod-a.png')
  assert.equal(resolveExpression('stats.sum | currency("USD", 0)', manualCtx).formatted, '$1,000')
  assert.equal(resolveExpression('stats.count', manualCtx).formatted, '3')
})

test('Phase 5 E2E: Full JSON cloud snapshot save/reload round-trip preserves all binding fields and resolves identically', () => {
  const originalSnapshot = {
    chartType: 'horizontalBar' as const,
    chartMode: 'single' as const,
    activeDatasetIndex: 0,
    chartData: makeBillionaireInput().chartData,
    chartConfig: makeBillionaireInput().chartConfig,
    contentPackage: makeBillionaireInput().contentPackage,
    zones: [
      {
        id: 'z-title',
        type: 'text',
        role: 'title',
        content: 'Top Leader: {{rank(1).name}}',
        missingBehavior: 'fallback',
      },
      {
        id: 'z-stat',
        type: 'stat',
        role: 'highlight',
        valueBinding: {
          version: 1,
          selector: { domain: 'stats' },
          property: 'sum',
          format: { numberFormat: 'currency', currency: 'USD', decimals: 0, suffix: 'B' },
        } as DataBindingConfig,
        labelBinding: {
          version: 1,
          selector: { domain: 'chart' },
          property: 'title',
        } as DataBindingConfig,
      },
      {
        id: 'z-img',
        type: 'image',
        imageBinding: {
          version: 1,
          selector: { domain: 'record', mode: 'rank', position: 1 },
          property: 'image',
        } as DataBindingConfig,
        missingBehavior: 'hide',
      },
    ],
  }

  // Simulate cloud JSONB persistence round-trip
  const reloaded = JSON.parse(JSON.stringify(originalSnapshot))
  const beforeCtx = buildBindingContext(originalSnapshot)
  const afterCtx = buildBindingContext(reloaded)

  assert.equal(
    resolveTemplateString(reloaded.zones[0].content, afterCtx).text,
    resolveTemplateString(originalSnapshot.zones[0].content, beforeCtx).text
  )
  assert.equal(
    resolveBindingConfig(reloaded.zones[1].valueBinding, afterCtx).formatted,
    resolveBindingConfig(originalSnapshot.zones[1].valueBinding!, beforeCtx).formatted
  )
  assert.equal(
    resolveBindingConfig(reloaded.zones[1].labelBinding, afterCtx).formatted,
    resolveBindingConfig(originalSnapshot.zones[1].labelBinding!, beforeCtx).formatted
  )
  assert.equal(
    resolveBindingConfig(reloaded.zones[2].imageBinding, afterCtx).formatted,
    'https://cdn.example.com/elon.jpg'
  )
})

// ============================================================================
// 8. STAGE A–C: COLOR BINDINGS, BLUEPRINT MODE, & TOP 3 STARS E2E WORKFLOW
// ============================================================================

test('Stage A: Color bindings resolve fill, stroke, and text color in SVG export and respect missingBehavior hide', () => {
  const input = makeBillionaireInput()
  ;(input.chartData!.datasets![0] as any).borderColor = ['#a11111', '#a22222', '#a33333', '#a44444', '#a55555']
  const ctx = buildBindingContext(input)
  const shapes: any[] = [
    {
      id: 'badge-rank-1',
      type: 'rectangle',
      x: 10,
      y: 10,
      width: 120,
      height: 40,
      rotation: 0,
      fillColor: '#000000',
      fillOpacity: 100,
      strokeColor: '#000000',
      strokeWidth: 2,
      strokeStyle: 'solid',
      zIndex: 1,
      visible: true,
      locked: false,
      fillColorBinding: {
        version: 1,
        selector: { domain: 'record', mode: 'rank', position: 1 },
        property: 'color',
      },
      strokeColorBinding: {
        version: 1,
        selector: { domain: 'record', mode: 'rank', position: 1 },
        property: 'borderColor',
      },
    },
    {
      id: 'label-rank-1',
      type: 'textbox',
      x: 10,
      y: 60,
      width: 200,
      height: 40,
      rotation: 0,
      fillColor: 'transparent',
      fillOpacity: 100,
      strokeColor: 'transparent',
      strokeWidth: 0,
      strokeStyle: 'solid',
      text: '{{rank(1).name}}',
      fontSize: 18,
      fontFamily: 'Inter, sans-serif',
      textColor: '#111111',
      zIndex: 2,
      visible: true,
      locked: false,
      textColorBinding: {
        version: 1,
        selector: { domain: 'record', mode: 'rank', position: 1 },
        property: 'color',
      },
    },
    {
      id: 'badge-rank-99-hidden',
      type: 'circle',
      x: 10,
      y: 120,
      width: 40,
      height: 40,
      rotation: 0,
      fillColor: '#ff00ff',
      fillOpacity: 100,
      strokeColor: '#00ffff',
      strokeWidth: 2,
      strokeStyle: 'solid',
      zIndex: 3,
      visible: true,
      locked: false,
      missingBehavior: 'hide',
      fillColorBinding: {
        version: 1,
        selector: { domain: 'record', mode: 'rank', position: 99 },
        property: 'color',
      },
    },
  ]

  const svg = generateDecorationsSVG(shapes, 800, 600, ctx)
  // Rank 1 (Elon Musk, index 1) has backgroundColor #222222 and borderColor #a22222
  assert.equal(svg.includes('#222222'), true, 'Expected resolved fill/text color #222222 in SVG')
  assert.equal(svg.includes('#a22222'), true, 'Expected resolved stroke color #a22222 in SVG')
  assert.equal(svg.includes('Elon Musk'), true, 'Expected resolved textbox name in SVG')
  // Rank 99 shape with missingBehavior: 'hide' must be omitted from export
  assert.equal(svg.includes('#ff00ff'), false, 'Missing rank 99 color-bound shape should be hidden')
})

test('Stage A: incrementBindingConfigPosition increments color, image, and text bindings cleanly', () => {
  const fillCfg: DataBindingConfig = {
    version: 1,
    selector: { domain: 'record', mode: 'rank', position: 1 },
    property: 'color',
  }
  const strokeCfg: DataBindingConfig = {
    version: 1,
    selector: { domain: 'record', mode: 'rank', position: 1 },
    property: 'borderColor',
  }
  const nextFill = incrementBindingConfigPosition(fillCfg, 1)
  const nextStroke = incrementBindingConfigPosition(strokeCfg, 1)
  assert.equal(configToExpression(nextFill), '{{rank(2).color}}')
  assert.equal(configToExpression(nextStroke), '{{rank(2).borderColor}}')
  assert.equal(incrementBindingPositionInText('{{rank(1).name}} — {{rank(1).value}}', 1), '{{rank(2).name}} — {{rank(2).value}}')
})

test('Stage B/C: extractFormatStructure skips data-bound zones and sets needsPointImages when image bindings exist', () => {
  const customBlueprint: any = {
    id: 'fmt-stars-blueprint',
    name: 'Top 3 Stars Blueprint',
    skeleton: {
      name: 'Top 3 Stars Blueprint',
      description: 'Custom blueprint with bound rank slots',
      category: 'infographic',
      dimensions: { width: 1080, height: 1080, aspect: '1:1', label: 'Square' },
      colorPalette: {
        primary: '#38bdf8',
        secondary: '#818cf8',
        accent: '#f59e0b',
        background: '#0f172a',
        surface: '#1e293b',
        text: '#f8fafc',
        textMuted: '#94a3b8',
      },
      zones: [
        {
          id: 'ai-headline',
          type: 'text',
          role: 'title',
          contentMode: 'ai',
          position: { x: 40, y: 30, width: 900, height: 80 },
          style: { fontSize: 36, fontFamily: 'Inter', fontWeight: '700', color: '#fff', textAlign: 'left' },
        },
        {
          id: 'bound-star-1',
          type: 'text',
          role: 'callout',
          contentMode: 'bound',
          content: '{{rank(1).name}}',
          position: { x: 40, y: 150, width: 300, height: 50 },
          style: { fontSize: 24, fontFamily: 'Inter', fontWeight: '600', color: '#fff', textAlign: 'left' },
        },
        {
          id: 'bound-stat-1',
          type: 'stat',
          role: 'highlight',
          contentMode: 'bound',
          valueBinding: {
            version: 1,
            selector: { domain: 'record', mode: 'rank', position: 1 },
            property: 'value',
          },
          position: { x: 40, y: 210, width: 300, height: 70 },
          style: { valueFontSize: 28, valueColor: '#38bdf8', labelFontSize: 12, labelColor: '#94a3b8', layout: 'stacked' },
        },
        {
          id: 'bound-img-1',
          type: 'image',
          contentMode: 'bound',
          imageBinding: {
            version: 1,
            selector: { domain: 'record', mode: 'rank', position: 1 },
            property: 'image',
          },
          position: { x: 40, y: 290, width: 120, height: 120 },
          style: { imageFit: 'cover', borderRadius: 12 },
        },
        {
          id: 'main-chart',
          type: 'chart',
          position: { x: 400, y: 150, width: 620, height: 600 },
          style: {},
        },
      ],
      decorations: [
        {
          id: 'deco-star-badge',
          type: 'deco-image',
          imageBinding: {
            version: 1,
            selector: { domain: 'record', mode: 'rank', position: 2 },
            property: 'image',
          },
        },
      ],
    },
  }

  assert.equal(isZoneDataBound(customBlueprint.skeleton.zones[0]), false)
  assert.equal(isZoneDataBound(customBlueprint.skeleton.zones[1]), true)
  assert.equal(isZoneDataBound(customBlueprint.skeleton.zones[2]), true)
  assert.equal(isZoneDataBound(customBlueprint.skeleton.zones[3]), true)

  const extracted = extractFormatStructure(customBlueprint)
  // Only ai-headline and main-chart should be sent to AI; bound-star-1 and bound-stat-1 must be excluded
  assert.deepEqual(
    extracted.zones.map(z => z.id),
    ['ai-headline', 'main-chart']
  )
  assert.equal(extracted.needsPointImages, true)
})

test('Stage C E2E: Top 3 Nearest Stars to Earth blueprint adapts to prompt data and hides Rank 3 on a 2-item dataset', () => {
  // 1. Author abstract blueprint in /editor/custom-format (no dataset at design time)
  const starsBlueprint: any = {
    id: 'custom-top-3-stars',
    name: 'Top 3 Cards Layout',
    description: 'Reusable top-3 rank card blueprint',
    category: 'infographic',
    dimensions: { width: 1080, height: 1080, aspect: '1:1', label: 'Square' },
    colorPalette: {
      primary: '#38bdf8',
      secondary: '#818cf8',
      accent: '#f59e0b',
      background: '#0f172a',
      surface: '#1e293b',
      text: '#f8fafc',
      textMuted: '#94a3b8',
    },
    zones: [
      {
        id: 'title', // Deliberately collides with content.title to verify bound-zone precedence!
        type: 'text',
        role: 'title',
        contentMode: 'bound',
        content: '#1: {{rank(1).name}}',
        position: { x: 40, y: 40, width: 400, height: 60 },
        style: { fontSize: 28, fontFamily: 'Inter', fontWeight: '700', color: '#ffffff', textAlign: 'left' },
      },
      {
        id: 'stat-1',
        type: 'stat',
        role: 'highlight',
        contentMode: 'bound',
        valueBinding: {
          version: 1,
          selector: { domain: 'record', mode: 'rank', position: 1 },
          property: 'value',
          format: { suffix: ' ly' },
        },
        colorBinding: {
          version: 1,
          selector: { domain: 'record', mode: 'rank', position: 1 },
          property: 'color',
        },
        position: { x: 40, y: 110, width: 240, height: 70 },
        style: { valueFontSize: 24, valueColor: '#ffffff', labelFontSize: 12, labelColor: '#94a3b8', layout: 'stacked' },
      },
      {
        id: 'img-1',
        type: 'image',
        contentMode: 'bound',
        contextual: true,
        imageBinding: {
          version: 1,
          selector: { domain: 'record', mode: 'rank', position: 1 },
          property: 'image',
        },
        position: { x: 40, y: 190, width: 120, height: 120 },
        style: { imageFit: 'cover', borderRadius: 12 },
      },
      {
        id: 'chart',
        type: 'chart',
        position: { x: 460, y: 120, width: 580, height: 500 },
        style: {},
      },
    ],
    decorations: [
      {
        id: 'rank-1-pill',
        type: 'textbox',
        x: 40,
        y: 340,
        width: 240,
        height: 40,
        rotation: 0,
        fillColor: '#1e293b',
        fillOpacity: 100,
        strokeColor: '#334155',
        strokeWidth: 1,
        strokeStyle: 'solid',
        text: '{{rank(1).name}} ({{rank(1).value}} ly)',
        fontSize: 16,
        fontFamily: 'Inter',
        textColor: '#ffffff',
        zIndex: 10,
        visible: true,
        locked: false,
        missingBehavior: 'hide',
        fillColorBinding: {
          version: 1,
          selector: { domain: 'record', mode: 'rank', position: 1 },
          property: 'color',
        },
      },
      {
        id: 'rank-3-pill',
        type: 'textbox',
        x: 40,
        y: 440,
        width: 240,
        height: 40,
        rotation: 0,
        fillColor: '#1e293b',
        fillOpacity: 100,
        strokeColor: '#334155',
        strokeWidth: 1,
        strokeStyle: 'solid',
        text: '{{rank(3).name}} ({{rank(3).value}} ly)',
        fontSize: 16,
        fontFamily: 'Inter',
        textColor: '#ffffff',
        zIndex: 12,
        visible: true,
        locked: false,
        missingBehavior: 'hide',
        fillColorBinding: {
          version: 1,
          selector: { domain: 'record', mode: 'rank', position: 3 },
          property: 'color',
        },
      },
    ],
  }

  // 2. Prompt generates "Top 3 Nearest Stars to Earth"
  const starsPromptInput: ChartBindingInput = {
    chartType: 'horizontalBar',
    chartMode: 'single',
    activeDatasetIndex: 0,
    chartTitle: 'Nearest Stars to Earth',
    chartData: {
      labels: ['Proxima Centauri', 'Alpha Centauri A', 'Alpha Centauri B'],
      datasets: [
        {
          label: 'Distance (light-years)',
          data: [4.24, 4.37, 4.37],
          backgroundColor: ['#ef4444', '#f59e0b', '#38bdf8'],
          borderColor: ['#b91c1c', '#b45309', '#0284c7'],
          pointImages: [
            'https://cdn.example.com/proxima.jpg',
            'https://cdn.example.com/alpha-a.jpg',
            'https://cdn.example.com/alpha-b.jpg',
          ],
        } as any,
      ],
    },
    chartConfig: { plugins: { title: { text: 'Nearest Stars to Earth' } } } as any,
  }

  const aiContentPackage: any = {
    title: 'AI Generic Title That Must Not Clobber Bound Zone',
    subtitle: 'Nearest stellar neighbors',
    body: 'Proxima Centauri is the closest known star to the Sun.',
    stats: [{ value: '999', label: 'AI Fallback Stat' }],
    keywords: ['stars', 'space'],
    chartData: starsPromptInput.chartData,
    chartType: 'horizontalBar',
  }

  // 3. Verify renderFormat preserves bound zones over AI contentPackage and contextual image
  const blueprintRow: any = {
    id: starsBlueprint.id,
    name: starsBlueprint.name,
    category: starsBlueprint.category,
    skeleton: starsBlueprint,
  }
  const rendered = renderFormat(blueprintRow, aiContentPackage, 'horizontalBar', 'https://unsplash.example.com/generic-space.jpg')
  const titleRendered = rendered.renderedZones.find(z => z.zone.id === 'title')!
  const statRendered = rendered.renderedZones.find(z => z.zone.id === 'stat-1')!
  const imgRendered = rendered.renderedZones.find(z => z.zone.id === 'img-1')!

  assert.equal(titleRendered.resolvedContent, '#1: {{rank(1).name}}')
  assert.equal(statRendered.resolvedValue, '')
  assert.equal(imgRendered.resolvedImageUrl, undefined)

  // 4. Resolve against live chart data (note: rank(1) is highest value -> Alpha Centauri A = 4.37; rank(3) -> Proxima Centauri = 4.24)
  const starsCtx = buildBindingContext(starsPromptInput)
  assert.equal(resolveTemplateString(titleRendered.resolvedContent!, starsCtx).text, '#1: Alpha Centauri A')
  assert.equal(resolveBindingConfig((statRendered.zone as any).valueBinding, starsCtx).formatted, '4.37 ly')
  assert.equal(resolveBindingConfig((statRendered.zone as any).colorBinding, starsCtx).formatted, '#f59e0b')
  assert.equal(resolveBindingConfig((imgRendered.zone as any).imageBinding, starsCtx).formatted, 'https://cdn.example.com/alpha-a.jpg')

  const svg3 = generateDecorationsSVG(starsBlueprint.decorations, 1080, 1080, starsCtx)
  assert.equal(svg3.includes('Alpha Centauri A (4.37 ly)'), true)
  assert.equal(svg3.includes('Proxima Centauri (4.24 ly)'), true)
  assert.equal(svg3.includes('#f59e0b'), true)
  assert.equal(svg3.includes('#ef4444'), true)

  // 5. Apply same blueprint to a 2-item dataset -> Rank 3 decoration hides cleanly
  const twoStarCtx = buildBindingContext({
    ...starsPromptInput,
    chartData: {
      labels: ['Proxima Centauri', 'Alpha Centauri A'],
      datasets: [
        {
          label: 'Distance (light-years)',
          data: [4.24, 4.37],
          backgroundColor: ['#ef4444', '#f59e0b'],
        } as any,
      ],
    },
  })
  const svg2 = generateDecorationsSVG(starsBlueprint.decorations, 1080, 1080, twoStarCtx)
  assert.equal(svg2.includes('Alpha Centauri A (4.37 ly)'), true)
  assert.equal(svg2.includes('rank(3)'), false)
  assert.equal(svg2.includes('Proxima Centauri (4.24 ly)'), false)
})

// ============================================================================
// 5. STEP 1 DYNAMIC DATA BINDING V2 CORE TESTS (33..40)
// ============================================================================

test('v2 Filters: autoUnit, smartScale, and smartScaleLong promote magnitude tiers cleanly', () => {
  const ctx = buildBindingContext({
    chartType: 'horizontalBar',
    chartMode: 'single',
    chartData: {
      labels: ['Elon Musk', 'Jeff Bezos', 'Larry Page', 'Mark Zuckerberg', 'Sergey Brin'],
      datasets: [
        {
          label: 'Net Worth',
          data: [823.5, 364.7, 227.3, 209.7, 209.3],
        },
      ],
    },
    chartConfig: {
      scales: {
        x: { title: { text: 'Net Worth (USD Billions)' } },
      },
    } as any,
    contentPackage: {
      unitMeta: { prefix: '$', suffix: 'B', isAdditive: true, collectiveNoun: 'combined wealth' },
    },
  })

  assert.equal(resolveExpression('{{rank(1).value | autoUnit}}', ctx).formatted, '$823.5B')
  assert.equal(resolveExpression('{{stats.sum | smartScale}}', ctx).formatted, '$1.83T')
  assert.equal(resolveExpression('{{stats.sum | smartScaleLong(4)}}', ctx).formatted, '$1.8345 Trillion')

  // Non-scalable unit (%) stays on % scale under smartScale
  const pctCtx = buildBindingContext({
    chartType: 'bar',
    chartData: {
      labels: ['Alpha', 'Beta'],
      datasets: [{ label: 'Operating Margin (%)', data: [42.5, 28.0] }],
    },
    chartConfig: {
      scales: { y: { title: { text: 'Operating Margin (%)' } } },
    } as any,
  })
  assert.equal(resolveExpression('{{rank(1).value | smartScale}}', pctCtx).formatted, '42.5%')
})

test('v2 Filters: alpha, contrastText, signed, and clamp evaluate deterministically', () => {
  const ctx = buildBindingContext({
    chartType: 'bar',
    chartMode: 'grouped',
    activeGroupId: 'default',
    chartData: {
      labels: ['Alpha', 'Beta', 'Gamma'],
      datasets: [
        {
          label: '2025',
          groupId: 'default',
          data: [100, 145, -15],
          backgroundColor: ['#ef4444', '#fef08a', '#1e293b'],
          borderColor: ['#f59e0b', '#fef08a', '#1e293b'],
        },
        {
          label: '2026',
          groupId: 'default',
          data: [125, 130, -5],
          backgroundColor: ['#ef4444', '#fef08a', '#1e293b'],
        },
      ],
    },
  })

  // alpha(0.12)
  assert.equal(resolveExpression('{{point(1).color | alpha(0.12)}}', ctx).formatted, 'rgba(239, 68, 68, 0.12)')

  // contrastText (WCAG luminance threshold)
  assert.equal(resolveExpression('{{point(2).color | contrastText}}', ctx).formatted, '#0f172a') // #fef08a light yellow
  assert.equal(resolveExpression('{{point(3).color | contrastText}}', ctx).formatted, '#ffffff') // #1e293b dark slate
  assert.equal(resolveExpression('{{point(1).borderColor | contrastText}}', ctx).formatted, '#ffffff') // #f59e0b amber

  // clamp(0, 100)
  assert.equal(resolveExpression('{{point(2).value | clamp(0, 100)}}', ctx).formatted, '100')
  assert.equal(resolveExpression('{{point(3).value | clamp(0, 100)}}', ctx).formatted, '0')

  // signed (+ / - / 0)
  assert.equal(resolveExpression('{{point(1).seriesDelta | signed}}', ctx).formatted, '+25')
  assert.equal(resolveExpression('{{point(2).seriesDelta | signed}}', ctx).formatted, '-15')
})

test('v2 Position Increment: preserves chained filters (alpha, autoUnit) losslessly', () => {
  const shiftedColor = incrementBindingPositionInText('{{rank(1).color | alpha(0.12) | contrastText}}', 1)
  assert.equal(shiftedColor, '{{rank(2).color | alpha(0.12) | contrastText}}')

  const shiftedUnit = incrementBindingPositionInText('{{rank(1).value | autoUnit(1) | prefix("#1: ")}}', 2)
  assert.equal(shiftedUnit, '{{rank(3).value | autoUnit(1) | prefix("#1: ")}}')
})

test('v2 Deterministic KPI Synthesis: respects additive wealth vs non-additive percentages', () => {
  // 1. Additive dataset (no contentPackage stats) -> Combined Total, Average, Top Share
  const wealthCtx = buildBindingContext({
    chartType: 'horizontalBar',
    chartData: {
      labels: ['Elon Musk', 'Jeff Bezos', 'Larry Page'],
      datasets: [{ label: 'Net Worth (USD Billions)', data: [800, 400, 200] }],
    },
    chartConfig: {
      scales: { x: { title: { text: 'Net Worth (USD Billions)' } } },
    } as any,
  })
  assert.equal(wealthCtx.chart.unitMeta.isAdditive, true)
  assert.equal(resolveExpression('{{ai.stat(1).label}}', wealthCtx).formatted, 'Combined Total')
  assert.equal(resolveExpression('{{ai.stat(1).value}}', wealthCtx).formatted, '$1.4T')
  assert.equal(resolveExpression('{{ai.stat(1).icon}}', wealthCtx).formatted, 'coins')
  assert.equal(resolveExpression('{{ai.stat(2).label}}', wealthCtx).formatted, 'Average')
  assert.equal(resolveExpression('{{ai.stat(3).label}}', wealthCtx).formatted, 'Top Share')

  // 2. Non-additive percentage dataset -> Top Leader, Lead vs #2, Average (never sums percentages!)
  const marginCtx = buildBindingContext({
    chartType: 'bar',
    chartData: {
      labels: ['Nvidia', 'Microsoft', 'Apple'],
      datasets: [{ label: 'Operating Margin (%)', data: [62.4, 44.6, 31.5] }],
    },
    chartConfig: {
      scales: { y: { title: { text: 'Operating Margin (%)' } } },
    } as any,
  })
  assert.equal(marginCtx.chart.unitMeta.isAdditive, false)
  assert.equal(resolveExpression('{{ai.stat(1).label}}', marginCtx).formatted, 'Top Leader')
  assert.equal(resolveExpression('{{ai.stat(2).label}}', marginCtx).formatted, 'Lead vs #2')
  assert.equal(resolveExpression('{{ai.stat(2).value}}', marginCtx).formatted, '+17.8%')
  assert.equal(resolveExpression('{{ai.stat(3).label}}', marginCtx).formatted, 'Average')
  assert.notEqual(resolveExpression('{{ai.stat(1).label}}', marginCtx).formatted, 'Combined Total')
})

test('v2 Context Fields: seriesDelta, percentOfMax, initials, theme, calloutIcon, footnote, and attributions', () => {
  const ctx = buildBindingContext({
    chartType: 'bar',
    chartMode: 'grouped',
    activeGroupId: 'default',
    theme: {
      primary: '#0f172a',
      secondary: '#334155',
      accent: '#e11d48',
      background: '#f8fafc',
      text: '#020617',
    },
    chartData: {
      labels: ['Elon Musk', 'Jeff Bezos', 'Apple'],
      imageAttributions: ['Wikimedia Commons', 'Brand Logo'],
      datasets: [
        { label: '2024', groupId: 'default', data: [400, 200, -50], pointMetadata: [{ icon: 'crown' }, {}, {}] },
        { label: '2025', groupId: 'default', data: [800, 250, -25] },
      ],
    } as any,
    contentPackage: {
      footnote: 'Note: Figures reflect November estimates.',
      callouts: {
        keyInsight: 'Elon accounts for major share.',
        icon: 'sparkles',
      },
    },
  })

  // Computed record fields
  assert.equal(resolveExpression('{{rank(1).isLeader}}', ctx).formatted, 'true')
  assert.equal(resolveExpression('{{rank(2).isLeader}}', ctx).formatted, 'false')
  assert.equal(resolveExpression('{{rank(1).polarity}}', ctx).formatted, 'positive')
  assert.equal(resolveExpression('{{rank(3).polarity}}', ctx).formatted, 'negative')
  assert.equal(resolveExpression('{{rank(2).percentOfMax | number(0)}}', ctx).formatted, '50')
  assert.equal(resolveExpression('{{rank(1).initials}}', ctx).formatted, 'EM')
  assert.equal(resolveExpression('{{rank(3).initials}}', ctx).formatted, 'AP')
  assert.equal(resolveExpression('{{rank(1).seriesDelta | signed}}', ctx).formatted, '+400')
  assert.equal(resolveExpression('{{rank(1).seriesChangePct | signed(0)}}', ctx).formatted, '+100')
  assert.equal(resolveExpression('{{rank(1).icon}}', ctx).formatted, 'crown')

  // Theme tokens, chart.footnote, attributions, and calloutIcon
  assert.equal(resolveExpression('{{theme.accent}}', ctx).formatted, '#e11d48')
  assert.equal(resolveExpression('{{theme.text}}', ctx).formatted, '#020617')
  assert.equal(resolveExpression('{{ai.calloutIcon}}', ctx).formatted, 'sparkles')
  assert.equal(resolveExpression('{{chart.footnote}}', ctx).formatted, 'Note: Figures reflect November estimates.')
  assert.equal(resolveExpression('{{chart.attributions}}', ctx).formatted, 'Wikimedia Commons, Brand Logo')
})

// ============================================================================
// 6. STEP 2 COMPOSABLE VISUAL PRIMITIVES & ROUND-TRIP TESTS (38..42)
// ============================================================================

test('Step 2: resolveSemanticIconSvg, deco-svg iconBinding & fillColorBinding in SVG export, and duplicateShapeIncrementRank', () => {
  assert.ok(SEMANTIC_ICON_CATALOG.length >= 30)
  const coinsSvg = resolveSemanticIconSvg('coins')
  const wealthSvg = resolveSemanticIconSvg('wealth')
  const prefixedTrendSvg = resolveSemanticIconSvg('lucide:trending-up')
  const unknownFallbackSvg = resolveSemanticIconSvg('unrecognized-custom-keyword')
  assert.ok(coinsSvg && coinsSvg.includes('<svg'))
  assert.equal(wealthSvg, coinsSvg)
  assert.ok(prefixedTrendSvg && prefixedTrendSvg.includes('<svg'))
  assert.equal(unknownFallbackSvg, resolveSemanticIconSvg('sparkles'))
  assert.equal(resolveSemanticIconSvg(''), null)
  assert.equal(resolveSemanticIconSvg(null), null)

  const ctx = buildBindingContext({
    chartType: 'horizontalBar',
    theme: { accent: '#f59e0b' },
    chartData: {
      labels: ['Elon Musk', 'Jeff Bezos'],
      datasets: [{ label: 'Net Worth ($B)', data: [823.5, 364.7], backgroundColor: ['#ef4444', '#f97316'] }],
    },
    contentPackage: {
      stats: [{ value: '$1.19T', label: 'Combined Total', icon: 'coins', trend: 'up' }],
    },
  })

  const svg = generateDecorationsSVG(
    [
      {
        id: 'icon-1',
        type: 'deco-svg',
        x: 20,
        y: 20,
        width: 40,
        height: 40,
        rotation: 0,
        fillColor: '#111111',
        fillOpacity: 100,
        strokeColor: '#111111',
        strokeWidth: 2,
        strokeStyle: 'solid',
        visible: true,
        locked: false,
        zIndex: 1,
        iconBinding: { version: 1, selector: { domain: 'ai', statPosition: 1 }, property: 'icon' },
        fillColorBinding: { version: 1, selector: { domain: 'theme' }, property: 'accent' },
      },
      {
        id: 'icon-missing',
        type: 'deco-svg',
        x: 80,
        y: 20,
        width: 40,
        height: 40,
        rotation: 0,
        fillColor: '#111111',
        fillOpacity: 100,
        strokeColor: '#111111',
        strokeWidth: 2,
        strokeStyle: 'solid',
        visible: true,
        locked: false,
        zIndex: 2,
        iconBinding: { version: 1, selector: { domain: 'record', mode: 'rank', position: 9 }, property: 'icon' },
        missingBehavior: 'hide',
      },
    ],
    600,
    400,
    ctx
  )

  // Should contain coins SVG geometry and resolved theme.accent (#f59e0b), while hiding missing record icon
  assert.ok(svg.includes('<circle cx="8" cy="8" r="6"'), 'Expected coins icon paths in exported SVG')
  assert.ok(svg.includes('#f59e0b'), 'Expected fillColorBinding (#f59e0b) applied to deco-svg')
  assert.equal(svg.includes('currentColor'), false, 'currentColor should be replaced cleanly by activeColor in SVG export')
  assert.equal(svg.includes('icon-missing'), false, 'Missing record icon with missingBehavior=hide must be omitted')

  // duplicateShapeIncrementRank increments both progressBinding and iconBinding cleanly
  const store = useDecorationStore.getState()
  store.setShapes(
    [
      {
        id: 'prog-1',
        type: 'rectangle',
        x: 10,
        y: 10,
        width: 200,
        height: 16,
        rotation: 0,
        fillColor: '#3b82f6',
        fillOpacity: 100,
        strokeColor: 'transparent',
        strokeWidth: 0,
        strokeStyle: 'solid',
        borderRadius: 8,
        visible: true,
        locked: false,
        zIndex: 1,
        progressBinding: { version: 1, selector: { domain: 'record', mode: 'rank', position: 1 }, property: 'percentOfMax' },
        iconBinding: { version: 1, selector: { domain: 'record', mode: 'rank', position: 1 }, property: 'icon' },
      },
    ],
    'custom-format'
  )
  store.setActiveMode('custom-format')
  store.duplicateShapeIncrementRank('prog-1')
  const updatedShapes = useDecorationStore.getState().shapes
  assert.equal(updatedShapes.length, 2)
  assert.equal((updatedShapes[1].progressBinding?.selector as any).position, 2)
  assert.equal((updatedShapes[1].iconBinding?.selector as any).position, 2)
  assert.equal(updatedShapes[1].borderRadius, 8)
  store.setShapes([], 'custom-format')
})

test('Step 2: rectangle progressBinding renders proportional width and hides missing ranks in generateDecorationsSVG', () => {
  const ctx = buildBindingContext(makeBillionaireInput())
  // makeBillionaireInput has Elon=240 (100%), Jeff=210 (87.5% -> 87.5 of width 200 = 175)
  const svg = generateDecorationsSVG(
    [
      {
        id: 'bar-2',
        type: 'rectangle',
        x: 10,
        y: 10,
        width: 200,
        height: 16,
        rotation: 0,
        borderRadius: 8,
        fillColor: '#f97316',
        fillOpacity: 100,
        trackColor: '#e2e8f0',
        strokeColor: 'transparent',
        strokeWidth: 0,
        strokeStyle: 'solid',
        visible: true,
        locked: false,
        zIndex: 1,
        progressBinding: { version: 1, selector: { domain: 'record', mode: 'rank', position: 2 }, property: 'percentOfMax' },
      },
      {
        id: 'bar-99',
        type: 'rectangle',
        x: 10,
        y: 40,
        width: 200,
        height: 16,
        rotation: 0,
        borderRadius: 8,
        fillColor: '#ef4444',
        fillOpacity: 100,
        strokeColor: 'transparent',
        strokeWidth: 0,
        strokeStyle: 'solid',
        visible: true,
        locked: false,
        zIndex: 2,
        missingBehavior: 'hide',
        progressBinding: { version: 1, selector: { domain: 'record', mode: 'rank', position: 99 }, property: 'percentOfMax' },
      },
    ],
    400,
    200,
    ctx
  )

  assert.ok(svg.includes('fill="#e2e8f0"'), 'Expected trackColor background rect')
  assert.ok(svg.includes('width="175"'), 'Expected 87.5% of 200px width (=175) for Jeff Bezos (#2)')
  assert.ok(svg.includes('rx="8"'), 'Expected custom borderRadius rx="8"')
  assert.equal(svg.includes('#ef4444'), false, 'Expected missing rank(99) progress bar with hide behavior to omit')
})

test('Step 2: deco-image emptyImageBehavior handles monogram, hide, and legacy placeholder cleanly', () => {
  const ctx = buildBindingContext(makeBillionaireInput())
  // In makeBillionaireInput: Elon (#1) has image URL; Jeff Bezos (#2, color #333333) has image=null!
  const imgCfgRank2: DataBindingConfig = {
    version: 1,
    selector: { domain: 'record', mode: 'rank', position: 2 },
    property: 'image',
  }

  const mono = resolveRecordMonogram(imgCfgRank2, ctx)
  assert.ok(mono)
  assert.equal(mono.initials, 'JB')
  assert.equal(mono.color, '#333333')
  assert.equal(mono.bgTint, 'rgba(51, 51, 51, 0.16)')

  const svgMonoAndHide = generateDecorationsSVG(
    [
      {
        id: 'avatar-mono',
        type: 'deco-image',
        x: 10,
        y: 10,
        width: 48,
        height: 48,
        rotation: 0,
        fillColor: 'transparent',
        fillOpacity: 100,
        strokeColor: 'transparent',
        strokeWidth: 0,
        strokeStyle: 'solid',
        borderRadius: 24,
        visible: true,
        locked: false,
        zIndex: 1,
        imageBinding: imgCfgRank2,
        emptyImageBehavior: 'monogram',
      },
      {
        id: 'avatar-hide',
        type: 'deco-image',
        x: 70,
        y: 10,
        width: 48,
        height: 48,
        rotation: 0,
        fillColor: '#abcdef',
        fillOpacity: 100,
        strokeColor: '#fedcba',
        strokeWidth: 2,
        strokeStyle: 'solid',
        borderRadius: 8,
        visible: true,
        locked: false,
        zIndex: 2,
        imageBinding: imgCfgRank2,
        emptyImageBehavior: 'hide',
      },
      {
        id: 'avatar-placeholder',
        type: 'deco-image',
        x: 130,
        y: 10,
        width: 48,
        height: 48,
        rotation: 0,
        fillColor: '#123456',
        fillOpacity: 100,
        strokeColor: 'transparent',
        strokeWidth: 0,
        strokeStyle: 'solid',
        borderRadius: 8,
        visible: true,
        locked: false,
        zIndex: 3,
        imageBinding: imgCfgRank2,
      },
    ],
    300,
    120,
    ctx
  )

  assert.ok(svgMonoAndHide.includes('>JB</text>'), 'Expected Jeff Bezos monogram initials JB')
  assert.ok(svgMonoAndHide.includes('rgba(51, 51, 51, 0.16)'), 'Expected monogram soft tint matching slice color')
  assert.equal(svgMonoAndHide.includes('#abcdef'), false, 'Expected emptyImageBehavior=hide frame to be omitted')
  assert.ok(svgMonoAndHide.includes('#123456'), 'Expected default placeholder frame to remain rendered cleanly')
})

test('Step 2: configToExpression <-> expressionToConfig round-trips theme.*, contrastText, alpha, and ai.stat(k).icon', () => {
  const cases = [
    '{{theme.primary | alpha(0.12)}}',
    '{{rank(1).color | contrastText}}',
    '{{ai.stat(1).icon}}',
    '{{rank(2).percentOfMax | autoUnit}}',
  ]
  for (const expr of cases) {
    const cfg = expressionToConfig(expr)
    assert.ok(cfg, `Failed to parse ${expr}`)
    assert.equal(configToExpression(cfg), expr)
  }
})

test('Unified AI Binding Phase 1: ai.prompt(...) parses, round-trips, escapes newlines, and validates safely', () => {
  const simple = '{{ai.prompt("Write a 1-sentence hook")}}'
  const parsedSimple = parseBindingExpression(simple)
  assert.equal(parsedSimple.valid, true)
  assert.equal(parsedSimple.ast?.selector.domain, 'ai')
  assert.equal(parsedSimple.ast?.selector.domain === 'ai' ? parsedSimple.ast.selector.promptText : '', 'Write a 1-sentence hook')

  const cfgSimple = expressionToConfig(simple)
  assert.ok(cfgSimple)
  assert.equal(configToExpression(cfgSimple), simple)

  const withTypeAndFilters = '{{ai.prompt("Line 1\\nLine 2", "html") | truncate(120) | fallback("Insight unavailable")}}'
  const cfgComplex = expressionToConfig(withTypeAndFilters)
  assert.ok(cfgComplex)
  assert.equal(cfgComplex.selector.domain, 'ai')
  if (cfgComplex.selector.domain === 'ai') {
    assert.equal(cfgComplex.selector.promptText, 'Line 1\nLine 2')
    assert.equal(cfgComplex.selector.outputType, 'html')
  }
  assert.equal(configToExpression(cfgComplex), withTypeAndFilters)

  assert.equal(parseBindingExpression('{{ai.prompt("")}}').valid, false)
  assert.equal(parseBindingExpression('{{ai.prompt("Test", "invalid_type")}}').valid, false)
})

test('Unified AI Binding Phase 1: resolves customZones by deterministic slot key and degrades cleanly with fallback', () => {
  const promptA = 'Write a 1-sentence comparison of the top 2 leaders'
  const promptB = 'Summarize key risk factor'
  const slotKeyA = computeCustomAiSlotKey(promptA)

  const aiCtx = buildBindingContext(
    makeBillionaireInput({
      contentPackage: {
        customZones: {
          [slotKeyA]: 'Elon Musk leads Jeff Bezos by $30B.',
        },
      },
    })
  )

  const resA = resolveTemplateString(`{{ai.prompt("${promptA}")}}`, aiCtx)
  assert.equal(resA.text, 'Elon Musk leads Jeff Bezos by $30B.')

  const resMissingWithFallback = resolveTemplateString(
    `{{ai.prompt("${promptB}") | fallback("Default Risk Note")}}`,
    aiCtx
  )
  assert.equal(resMissingWithFallback.text, 'Default Risk Note')

  // Manual/CSV chart with no LLM customZones falls back cleanly
  const manualCtx = buildBindingContext(makeBillionaireInput({ contentPackage: null }))
  const resManual = resolveTemplateString(
    `{{ai.prompt("${promptA}") | fallback("Top Performer Summary")}}`,
    manualCtx
  )
  assert.equal(resManual.text, 'Top Performer Summary')
})

test('Unified AI Binding Phase 1: extractFormatStructure extracts customAiSlots from zones & decorations while preserving legacy zones', () => {
  const promptZone = 'Write a punchy takeaway headline'
  const promptDeco = 'Compare #1 vs #2 in 12 words'
  const expectedZoneKey = computeCustomAiSlotKey(promptZone)
  const expectedDecoKey = computeCustomAiSlotKey(promptDeco)

  const blueprint: any = {
    id: 'fmt-unified-test',
    name: 'Unified AI Test',
    description: 'Test format',
    category: 'infographic',
    dimensions: { width: 1080, height: 1080, aspect: '1:1', label: 'Square' },
    tags: [],
    is_official: false,
    is_public: false,
    sort_order: 0,
    created_at: '',
    updated_at: '',
    thumbnail_url: null,
    user_id: null,
    skeleton: {
      id: 'fmt-unified-test',
      name: 'Unified AI Test',
      description: 'Test format',
      category: 'infographic',
      dimensions: { width: 1080, height: 1080, aspect: '1:1', label: 'Square' },
      colorPalette: { primary: '#3b82f6', secondary: '#8b5cf6', text: '#ffffff', background: '#0f172a', accent: '#f59e0b' },
      tags: [],
      hasPrefilledBackground: true,
      zones: [
        {
          id: 'z-bound-data',
          type: 'text',
          role: 'title',
          contentMode: 'bound',
          content: '{{rank(1).name}}',
          position: { x: 40, y: 40, width: 600, height: 60 },
          style: { fontSize: 28, fontFamily: 'Inter', fontWeight: '700', color: '#fff', textAlign: 'left' },
        },
        {
          id: 'z-custom-ai',
          type: 'text',
          role: 'callout',
          contentMode: 'bound',
          content: `{{ai.prompt("${promptZone}", "text")}}`,
          position: { x: 40, y: 120, width: 500, height: 80 },
          style: { fontSize: 18, fontFamily: 'Inter', fontWeight: '500', color: '#fff', textAlign: 'left', lineHeight: 1.4 },
        },
        {
          id: 'z-legacy-ai',
          type: 'text',
          role: 'body',
          contentMode: 'ai',
          message: 'Explain historical context',
          position: { x: 40, y: 220, width: 500, height: 120 },
          style: { fontSize: 14, fontFamily: 'Inter', fontWeight: '400', color: '#fff', textAlign: 'left', lineHeight: 1.4 },
        },
      ],
      decorations: [
        {
          id: 'deco-ai-box',
          type: 'textbox',
          x: 40,
          y: 360,
          width: 400,
          height: 70,
          rotation: 0,
          fillColor: 'transparent',
          fillOpacity: 100,
          strokeColor: 'transparent',
          strokeWidth: 0,
          strokeStyle: 'solid',
          visible: true,
          locked: false,
          zIndex: 1,
          text: `{{ai.prompt("${promptDeco}")}}`,
          fontSize: 16,
        },
      ],
    },
  }

  const structure = extractFormatStructure(blueprint, { 'z-custom-ai': 'Keep it crisp' })
  // Legacy AI zone stays in zones[]; data-bound and ai.prompt zones are excluded from zones[]
  assert.equal(structure.zones.length, 1)
  assert.equal(structure.zones[0].id, 'z-legacy-ai')
  assert.equal(structure.zones[0].adminMessage, 'Explain historical context')

  // Custom AI slots extracted from both TextZone and DecorationShape
  assert.equal(structure.customAiSlots?.length, 2)
  const slot1 = structure.customAiSlots?.find(s => s.key === expectedZoneKey)
  const slot2 = structure.customAiSlots?.find(s => s.key === expectedDecoKey)
  assert.ok(slot1, 'Expected custom AI slot from TextZone')
  assert.equal(slot1.prompt, promptZone)
  assert.equal(slot1.userNote, 'Keep it crisp')
  assert.ok(slot1.maxCharacters >= 16)
  assert.ok(slot2, 'Expected custom AI slot from DecorationShape textbox')
  assert.equal(slot2.prompt, promptDeco)
})

test('renderFormat and generateDecorationsSVG parity for ai.prompt bindings and legacy role zones', () => {
  const zonePrompt = 'Write 1 takeaway'
  const statPrompt = 'Headline delta'
  const decoPrompt = 'Badge copy'
  const zoneKey = computeCustomAiSlotKey(zonePrompt)
  const statKey = computeCustomAiSlotKey(statPrompt)
  const decoKey = computeCustomAiSlotKey(decoPrompt)

  const contentPackage: any = {
    body: 'Legacy body paragraph filled by AI.',
    customZones: {
      [zoneKey]: 'Market share jumped sharply in Q4.',
      [statKey]: '+42%',
      [decoKey]: 'Verified 2026',
    },
  }

  const blueprint: any = {
    id: 'fmt-parity-test',
    name: 'Parity Test',
    description: 'Parity test',
    category: 'infographic',
    skeleton_url: null,
    thumbnail_url: null,
    user_id: null,
    skeleton: {
      id: 'fmt-parity-test',
      name: 'Parity Test',
      description: 'Parity test',
      category: 'infographic',
      dimensions: { width: 1080, height: 1080, aspect: '1:1', label: 'Square' },
      colorPalette: { primary: '#3b82f6', secondary: '#8b5cf6', text: '#ffffff', background: '#0f172a', accent: '#f59e0b' },
      tags: [],
      hasPrefilledBackground: true,
      zones: [
        {
          id: 'z-legacy-body',
          type: 'text',
          role: 'body',
          contentMode: 'ai',
          message: 'Explain historical context',
          position: { x: 40, y: 40, width: 500, height: 80 },
          style: { fontSize: 16, fontFamily: 'Inter', fontWeight: '400', color: '#fff', textAlign: 'left', lineHeight: 1.4 },
        },
        {
          id: 'z-ai-bound-text',
          type: 'text',
          role: 'callout',
          contentMode: 'bound',
          content: `{{ai.prompt("${zonePrompt}", "text")}}`,
          position: { x: 40, y: 140, width: 500, height: 80 },
          style: { fontSize: 18, fontFamily: 'Inter', fontWeight: '600', color: '#fff', textAlign: 'left', lineHeight: 1.4 },
        },
        {
          id: 'z-ai-bound-stat',
          type: 'stat',
          role: 'highlight',
          contentMode: 'bound',
          valueBinding: {
            version: 1,
            selector: { domain: 'ai', promptText: statPrompt, outputType: 'text' },
          },
          position: { x: 40, y: 240, width: 220, height: 120 },
          style: { valueSize: 36, valueColor: '#fff', labelSize: 14, labelColor: '#ccc', layout: 'vertical' },
        },
      ],
    },
  }

  const ctx = buildBindingContext(makeBillionaireInput({ contentPackage }))
  const rendered = renderFormat(blueprint, contentPackage)

  const legacyZone = rendered.renderedZones.find(rz => rz.zone.id === 'z-legacy-body')
  assert.equal(legacyZone?.resolvedContent, 'Legacy body paragraph filled by AI.')

  const customTextZone = rendered.renderedZones.find(rz => rz.zone.id === 'z-ai-bound-text')
  const rawCustomText = customTextZone?.resolvedContent || (customTextZone?.zone as any)?.content || ''
  assert.equal(resolveTemplateString(rawCustomText, ctx).text, 'Market share jumped sharply in Q4.')

  const customStatZone = rendered.renderedZones.find(rz => rz.zone.id === 'z-ai-bound-stat')
  const statVal = resolveBindingConfig((customStatZone?.zone as any).valueBinding, ctx)
  assert.equal(statVal.found, true)
  assert.equal(statVal.formatted, '+42%')

  const svg = generateDecorationsSVG([
    {
      id: 'deco-badge',
      type: 'textbox',
      x: 40,
      y: 400,
      width: 220,
      height: 44,
      rotation: 0,
      fillColor: '#1e293b',
      fillOpacity: 100,
      strokeColor: '#38bdf8',
      strokeWidth: 1,
      strokeStyle: 'solid',
      visible: true,
      locked: false,
      zIndex: 1,
      text: `{{ai.prompt("${decoPrompt}")}}`,
      fontSize: 14,
    },
  ] as any, 1080, 1080, ctx)

  assert.ok(svg.includes('Verified 2026'), 'Expected decoration SVG export to resolve ai.prompt token')
})

test('Unified AI Binding Phase 2: extractFormatStructure handles parenthesized prompts (rank(1)) and case-insensitive customZones lookup', () => {
  const promptWithParens = 'Give me some description about rank(1) in minimum 50 words'
  const promptOverall = 'Give overall about chart data'
  const keyParens = computeCustomAiSlotKey(promptWithParens)
  const keyOverall = computeCustomAiSlotKey(promptOverall)

  const blueprint: any = {
    id: 'fmt-pro-1',
    name: 'Pro-1',
    description: '',
    category: 'infographic',
    dimensions: { width: 1920, height: 1080, aspect: '16:9', label: 'HD' },
    tags: [],
    thumbnail_url: null,
    user_id: 'u1',
    is_official: false,
    is_public: false,
    sort_order: 0,
    created_at: '',
    updated_at: '',
    skeleton: {
      name: 'Pro-1',
      description: '',
      category: 'infographic',
      dimensions: { width: 1920, height: 1080, aspect: '16:9', label: 'HD' },
      colorPalette: { primary: '#3b82f6', secondary: '#8b5cf6', text: '#ffffff', background: '#0f172a', accent: '#f59e0b' },
      zones: [
        {
          id: 'z-rank1-desc',
          type: 'text',
          role: 'body',
          contentMode: 'bound',
          content: `{{ai.prompt("${promptWithParens}", "text")}}`,
          position: { x: 1100, y: 400, width: 760, height: 420 },
          style: { fontSize: 18, fontFamily: 'Inter', fontWeight: '400', color: '#fff', textAlign: 'left', lineHeight: 1.5 },
        },
        {
          id: 'z-overall',
          type: 'text',
          role: 'body',
          contentMode: 'bound',
          content: `{{ai.prompt("${promptOverall}")}}`,
          position: { x: 40, y: 820, width: 1000, height: 220 },
          style: { fontSize: 18, fontFamily: 'Inter', fontWeight: '400', color: '#fff', textAlign: 'left', lineHeight: 1.5 },
        },
      ],
    },
  }

  const structure = extractFormatStructure(blueprint)
  assert.equal(structure.customAiSlots?.length, 2)
  assert.ok(structure.customAiSlots?.some(s => s.key === keyParens && s.prompt === promptWithParens))
  assert.ok(structure.customAiSlots?.some(s => s.key === keyOverall && s.prompt === promptOverall))

  const ctx = buildBindingContext(
    makeBillionaireInput({
      contentPackage: {
        customZones: {
          [keyParens.toUpperCase()]: 'Detailed 50+ word narrative on the #1 ranked leader.',
          '  Give OVERALL   about chart data ': 'Overall market concentration summary.',
        },
      },
    })
  )

  assert.equal(
    resolveTemplateString(`{{ai.prompt("${promptWithParens}", "text")}}`, ctx).text,
    'Detailed 50+ word narrative on the #1 ranked leader.'
  )
  assert.equal(
    resolveTemplateString(`{{ai.prompt("${promptOverall}")}}`, ctx).text,
    'Overall market concentration summary.'
  )
})
