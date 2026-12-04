import test from 'node:test'
import assert from 'node:assert/strict'
import { createDefaultSkeleton, createZone, computeFormulaLayout, duplicateZonesInList } from '../format-builder-utils'
import {
  IMAGE_SHAPE_DEFINITIONS,
  computeAspectLockedRect,
  getImageShapeGeometry,
  hasExceededDragThreshold,
  isAspectLockedImageShape,
  magneticSnap,
  POINTER_DRAG_THRESHOLD_PX,
  resizeRectWithAspect,
} from '@/lib/format-image-shapes'
import {
  createHistoryStack,
  pushSnapshot,
  pushCoalescedSnapshot,
  undoStack,
  redoStack,
  clampZonesToDimensions,
  clampShapesToDimensions,
  collectZoneBlobUrls,
} from '../format-builder-history'
import type { FormatColorPalette, FormatDimensions, FormatZone, RenderedFormat } from '@/lib/format-types'
import { useDecorationStore, type DecorationShape } from '@/lib/stores/decoration-store'
import {
  getFormatDraftKey,
  inlineBlobUrlsInDraft,
  inlineBlobUrlsInSkeleton,
  parseFormatDraft,
  type FormatBuilderDraft,
} from '../format-builder-draft'
import { PRESET_DEFINITIONS } from '../format-builder-presets'
import {
  buildBindingContext,
  configToExpression,
  expressionToConfig,
  extractBindingTokens,
  hasBindingTokens,
  resolveBindingConfig,
  resolveTemplateString,
  validateBindingExpression,
  type DataBindingConfig,
} from '@/lib/data-binding'
import { extractFormatStructure } from '@/lib/format-utils'
import { renderFormat } from '@/lib/variant-engine'
import { findFontByInput } from '@/lib/typography-registry'
import { exportFormatAsHTML } from '@/lib/template-export/format-html-export'
import {
  computeAutoFitFontSize,
  computeAutoFitSingleLineWidth,
  resolveBgColorWithOpacity,
} from '@/lib/format-text-fit'
import { FORMAT_STYLE_PACKS, applyStylePackToSkeleton, restoreOriginalThemeOnSkeleton } from '@/lib/format-style-packs'

test('createDefaultSkeleton initializes safe non-official/non-public defaults', () => {
  const skel = createDefaultSkeleton()
  assert.equal(skel.isOfficial, false)
  assert.equal(skel.isPublic, false)
  assert.equal(skel.zones.length, 1)
  assert.equal(skel.zones[0].type, 'background')
})

test('HistoryStack supports push, 30-step cap, undo, and redo deterministically', () => {
  let stack = createHistoryStack<number>()
  for (let i = 1; i <= 35; i++) {
    stack = pushSnapshot(stack, i, 30)
  }
  assert.equal(stack.past.length, 30)
  assert.equal(stack.past[0], 6)
  assert.equal(stack.past[29], 35)

  const u1 = undoStack(stack, 36)
  assert.equal(u1.snapshot, 35)
  assert.equal(u1.stack.future[0], 36)

  const r1 = redoStack(u1.stack, 35)
  assert.equal(r1.snapshot, 36)
  assert.equal(r1.stack.future.length, 0)
})

test('pushCoalescedSnapshot groups rapid edits within 400ms and separates distinct keys or delays', () => {
  let stack = createHistoryStack<string>()
  stack = pushCoalescedSnapshot(stack, 'state-0', 'style:z1', 1000, 400, 30)
  stack = pushCoalescedSnapshot(stack, 'state-1', 'style:z1', 1150, 400, 30)
  assert.equal(stack.past.length, 1)
  assert.equal(stack.past[0], 'state-0')

  // Same key after 500ms creates a new checkpoint
  stack = pushCoalescedSnapshot(stack, 'state-2', 'style:z1', 1700, 400, 30)
  assert.equal(stack.past.length, 2)

  // Different key immediately creates a new checkpoint
  stack = pushCoalescedSnapshot(stack, 'state-3', 'style:z2', 1750, 400, 30)
  assert.equal(stack.past.length, 3)
})

test('clampZonesToDimensions and clampShapesToDimensions keep zones/shapes/points inside resized canvas', () => {
  const zones: FormatZone[] = [
    {
      id: 'txt-1',
      type: 'text',
      role: 'title',
      position: { x: 900, y: 950, width: 500, height: 300 },
      style: { fontSize: 24, fontFamily: 'Inter', fontWeight: '700', color: '#fff', textAlign: 'left', lineHeight: 1.2 },
    } as any,
    { id: 'bg-1', type: 'background', style: { type: 'solid', color: '#000' } } as any,
  ]

  const clampedZ = clampZonesToDimensions(zones, 600, 400)
  assert.deepEqual(clampedZ[0].position, { x: 100, y: 100, width: 500, height: 300 })
  assert.equal(clampedZ[1].type, 'background')

  const shapes: DecorationShape[] = [
    {
      id: 'ln-1',
      type: 'line',
      x: 700,
      y: 700,
      width: 200,
      height: 100,
      rotation: 0,
      fillColor: 'transparent',
      fillOpacity: 100,
      strokeColor: '#fff',
      strokeWidth: 2,
      strokeStyle: 'solid',
      visible: true,
      locked: false,
      zIndex: 1,
      points: [{ x: 750, y: 500 }, { x: 900, y: 450 }],
    },
  ]

  const clampedS = clampShapesToDimensions(shapes, 600, 400)
  assert.ok(clampedS[0].x + clampedS[0].width <= 600)
  assert.ok(clampedS[0].y + clampedS[0].height <= 400)
  assert.deepEqual(clampedS[0].points, [{ x: 600, y: 400 }, { x: 600, y: 400 }])
})

test('collectZoneBlobUrls extracts blob URLs from top-level imageUrl and nested style.imageUrl', () => {
  const z = {
    id: 'img-1',
    type: 'image',
    imageUrl: 'blob:http://localhost:3000/abc',
    style: { imageUrl: 'https://cdn.example.com/a.png' },
  } as any
  assert.deepEqual(collectZoneBlobUrls(z), ['blob:http://localhost:3000/abc'])
})

test('getFormatDraftKey isolates scopes and parseFormatDraft rejects invalid payloads', () => {
  assert.notEqual(getFormatDraftKey(null, false), getFormatDraftKey(null, true))
  assert.notEqual(getFormatDraftKey(null, false), getFormatDraftKey('fmt-1', false))
  assert.ok(getFormatDraftKey('fmt-1', false).includes('edit-fmt-1'))

  const valid: FormatBuilderDraft = {
    formatName: 'Saved Draft',
    formatDesc: 'Desc',
    category: 'infographic',
    tagsInput: 'a, b',
    sortOrder: 0,
    skeleton: createDefaultSkeleton(),
  }
  assert.equal(parseFormatDraft(JSON.stringify(valid))?.formatName, 'Saved Draft')
  assert.equal(parseFormatDraft('{broken'), null)
  assert.equal(parseFormatDraft(JSON.stringify({ formatName: 'no skeleton' })), null)
})

test('inlineBlobUrlsInSkeleton replaces zone and decoration blobs without mutating source', () => {
  const skel = {
    ...createDefaultSkeleton(),
    zones: [
      { id: 'bg-1', type: 'background', style: { type: 'image', imageUrl: 'blob:http://localhost/bg' } } as any,
      { id: 'img-1', type: 'image', imageUrl: 'blob:http://localhost/img', style: {} } as any,
    ],
    decorations: [
      { id: 'd1', type: 'deco-image', imageUrl: 'blob:http://localhost/deco' } as any,
    ],
  }
  const cache = new Map([
    ['blob:http://localhost/bg', 'data:image/png;base64,BG'],
    ['blob:http://localhost/img', 'data:image/png;base64,IMG'],
    ['blob:http://localhost/deco', 'data:image/png;base64,DECO'],
  ])
  const replaced = inlineBlobUrlsInSkeleton(skel, cache)
  assert.equal((replaced.zones[0] as any).style.imageUrl, 'data:image/png;base64,BG')
  assert.equal((replaced.zones[1] as any).imageUrl, 'data:image/png;base64,IMG')
  assert.equal((replaced.decorations![0] as any).imageUrl, 'data:image/png;base64,DECO')
  assert.equal((skel.zones[0] as any).style.imageUrl, 'blob:http://localhost/bg')
})

test('inlineBlobUrlsInDraft replaces blobs in history and parseFormatDraft preserves history', () => {
  const draft: FormatBuilderDraft = {
    formatName: 'Draft With History',
    formatDesc: '',
    category: 'infographic' as any,
    tagsInput: '',
    sortOrder: 0,
    skeleton: createDefaultSkeleton(),
    zoneHistory: {
      past: [{ zones: [{ id: 'z1', type: 'image', imageUrl: 'blob:http://localhost/z1', style: {} }] } as any],
      future: [{ zones: [{ id: 'z2', type: 'background', style: { type: 'image', imageUrl: 'blob:http://localhost/z2' } }] } as any],
    },
    shapeHistory: {
      past: [[{ id: 's1', type: 'deco-image', imageUrl: 'blob:http://localhost/s1' } as any]],
      future: [[{ id: 's2', type: 'deco-image', imageUrl: 'blob:http://localhost/s2' } as any]],
    },
  }
  const cache = new Map([
    ['blob:http://localhost/z1', 'data:image/png;base64,Z1'],
    ['blob:http://localhost/z2', 'data:image/png;base64,Z2'],
    ['blob:http://localhost/s1', 'data:image/png;base64,S1'],
    ['blob:http://localhost/s2', 'data:image/png;base64,S2'],
  ])
  const inlined = inlineBlobUrlsInDraft(draft, cache)
  assert.equal((inlined.zoneHistory!.past[0].zones[0] as any).imageUrl, 'data:image/png;base64,Z1')
  assert.equal((inlined.zoneHistory!.future[0].zones[0] as any).style.imageUrl, 'data:image/png;base64,Z2')
  assert.equal((inlined.shapeHistory!.past[0][0] as any).imageUrl, 'data:image/png;base64,S1')
  assert.equal((inlined.shapeHistory!.future[0][0] as any).imageUrl, 'data:image/png;base64,S2')
  // Original snapshots stay untouched
  assert.equal((draft.zoneHistory!.past[0].zones[0] as any).imageUrl, 'blob:http://localhost/z1')
  assert.equal((draft.shapeHistory!.past[0][0] as any).imageUrl, 'blob:http://localhost/s1')

  const roundTripped = parseFormatDraft(JSON.stringify(inlined))
  assert.ok(roundTripped)
  assert.equal(roundTripped.zoneHistory?.past.length, 1)
  assert.equal(roundTripped.zoneHistory?.future.length, 1)
  assert.equal(roundTripped.shapeHistory?.past.length, 1)
  assert.equal(roundTripped.shapeHistory?.future.length, 1)
  assert.equal((roundTripped.shapeHistory!.future[0][0] as any).imageUrl, 'data:image/png;base64,S2')
})

test('all PRESET_DEFINITIONS stay in bounds, use valid fonts/hexes, valid bindings, and clean AI slots', () => {
  const uniqueIds = new Set(PRESET_DEFINITIONS.map((p) => p.id))
  assert.equal(uniqueIds.size, PRESET_DEFINITIONS.length)
  assert.ok(PRESET_DEFINITIONS.length >= 14)

  const dimsList: FormatDimensions[] = [
    { width: 1080, height: 1080, aspect: '1:1', label: 'Square' },
    { width: 1200, height: 627, aspect: '1.91:1', label: 'LinkedIn' },
    { width: 794, height: 1123, aspect: '1:√2', label: 'A4' },
    { width: 1080, height: 1920, aspect: '9:16', label: 'Story' },
  ]
  const palettes: FormatColorPalette[] = [
    { primary: '#3b82f6', secondary: '#8b5cf6', text: '#ffffff', background: '#0f172a', accent: '#f59e0b' },
    { primary: '#0f766e', secondary: '#0284c7', text: '#0f172a', background: '#ffffff', accent: '#ea580c' },
  ]
  const hex6 = /^#[0-9a-f]{6}$/i

  for (const preset of PRESET_DEFINITIONS) {
    for (const dims of dimsList) {
      for (const palette of palettes) {
        const defaultY = Math.round(dims.height * (preset.defaultYRatio ?? 0.22))
        const zones = preset.buildZones({ dims, palette, nextRank: 1, anchorY: defaultY, stamp: 100 })
        assert.ok(zones.length >= 3, `${preset.id} should create grouped zones`)

        const zoneIds = new Set<string>()
        for (const z of zones) {
          assert.ok(!zoneIds.has(z.id), `${preset.id} duplicate zone id ${z.id}`)
          zoneIds.add(z.id)
          assert.ok(z.position, `${preset.id}:${z.id} missing position`)
          assert.ok(z.position.x >= 0 && z.position.y >= 0, `${preset.id}:${z.id} negative pos`)
          assert.ok(
            z.position.x + z.position.width <= dims.width,
            `${preset.id}:${z.id} overflows width ${dims.width}`
          )
          assert.ok(
            z.position.y + z.position.height <= dims.height,
            `${preset.id}:${z.id} overflows height ${dims.height}`
          )

          const s = (z as any).style || {}
          if (s.fontFamily) assert.ok(findFontByInput(s.fontFamily), `Unknown font ${s.fontFamily}`)
          if (s.valueFontFamily) assert.ok(findFontByInput(s.valueFontFamily), `Unknown font ${s.valueFontFamily}`)
          if (s.labelFontFamily) assert.ok(findFontByInput(s.labelFontFamily), `Unknown font ${s.labelFontFamily}`)

          for (const key of ['color', 'valueColor', 'labelColor', 'backgroundColor'] as const) {
            if (typeof s[key] === 'string' && s[key] !== 'transparent') {
              assert.match(s[key], hex6, `${preset.id}:${z.id} style.${key} must be #rrggbb`)
            }
          }

          if (z.type === 'text' && typeof (z as any).content === 'string') {
            for (const tok of extractBindingTokens((z as any).content)) {
              const res = validateBindingExpression(tok.inner)
              assert.equal(res.valid, true, `${preset.id}:${z.id} invalid expression ${tok.inner}: ${res.error}`)
            }
          }
        }
      }
    }
  }
})

test('presets extract AI slots, survive sparse 1-item datasets, and export via format-html-export', async () => {
  const dims: FormatDimensions = { width: 1080, height: 1080, aspect: '1:1', label: 'Square' }
  const palette: FormatColorPalette = { primary: '#2563eb', secondary: '#7c3aed', text: '#ffffff', background: '#0f172a', accent: '#f59e0b' }
  const allZones = PRESET_DEFINITIONS.flatMap((p, idx) =>
    p.buildZones({ dims, palette, nextRank: 1, anchorY: 40 + (idx % 4) * 180, stamp: 200 + idx })
  )
  const skeleton = { ...createDefaultSkeleton(), dimensions: dims, colorPalette: palette, zones: allZones }

  // Verify AI slot extraction works for every AI preset
  const structure = extractFormatStructure({
    id: 'test-fmt',
    name: skeleton.name,
    description: '',
    category: 'infographic',
    skeleton: skeleton as any,
    dimensions: dims,
    tags: [],
    thumbnail_url: null,
    user_id: null,
    is_official: false,
    is_public: false,
    sort_order: 0,
    created_at: '',
    updated_at: '',
  })
  assert.ok(structure.customAiSlots && structure.customAiSlots.length >= 5)

  const customZones = Object.fromEntries(structure.customAiSlots!.map((s) => [s.key, `Verified insight for ${s.key}`]))

  // 1) Sparse 1-item percentage dataset (missing metadata/source/images)
  const sparseData = {
    labels: ['Solo Segment'],
    datasets: [{ label: 'Share (%)', data: [64.2], backgroundColor: ['#2563eb'] }],
  }
  const sparsePkg: any = {
    title: 'Single Segment Share',
    subtitle: '',
    stats: [],
    keywords: [],
    chartData: sparseData,
    suggestedChartTypes: ['bar'],
    customZones,
    unitMeta: { prefix: '', suffix: '%', isAdditive: false, collectiveNoun: '' },
  }
  const sparseCtx = buildBindingContext({ chartType: 'bar', chartData: sparseData, contentPackage: sparsePkg })

  for (const preset of PRESET_DEFINITIONS) {
    const zones = preset.buildZones({ dims, palette, nextRank: 1, anchorY: 80, stamp: 500 })
    for (const z of zones) {
      if (z.type === 'text' && typeof (z as any).content === 'string') {
        const res = resolveTemplateString((z as any).content, sparseCtx)
        assert.ok(!res.text.includes('undefined') && !res.text.includes('NaN'), `${preset.id}:${z.id} leaked ${res.text}`)
        if (z.missingBehavior === 'hide' && ((z as any).content.includes('rank(2)') || (z as any).content.includes('rank(3)'))) {
          assert.equal(res.allRecordsMissing, true, `${preset.id}:${z.id} should hide missing rank on 1-item data`)
        }
      }
      if (z.type === 'stat' && (z as any).valueBinding) {
        const valRes = resolveBindingConfig((z as any).valueBinding, sparseCtx)
        const targetPos = (z as any).valueBinding?.selector?.position
        if (targetPos && targetPos > 1) {
          assert.equal(valRes.missingRecord, true)
        } else {
          assert.notEqual(valRes.formatted, 'NaN')
        }
      }
    }
  }

  // 2) Multi-item dataset HTML export verification for new presets
  const fullData = {
    labels: ['Nvidia', 'Microsoft', 'Apple'],
    datasets: [{ label: 'Market Cap ($B)', data: [3400, 3100, 2950], backgroundColor: ['#10b981', '#3b82f6', '#8b5cf6'] }],
  }
  const fullPkg: any = {
    title: 'Tech Leaders',
    subtitle: '2026 Snapshot',
    source: 'Exchange Filings',
    stats: [],
    keywords: [],
    chartData: fullData,
    suggestedChartTypes: ['bar'],
    customZones,
    unitMeta: { prefix: '$', suffix: 'B', isAdditive: true, collectiveNoun: 'total cap' },
  }
  const podiumAndPosterZones = [
    ...PRESET_DEFINITIONS.find((p) => p.id === 'podium-top-3')!.buildZones({ dims, palette, nextRank: 1, anchorY: 120, stamp: 700 }),
    ...PRESET_DEFINITIONS.find((p) => p.id === 'editorial-masthead')!.buildZones({ dims, palette, nextRank: 1, anchorY: 20, stamp: 701 }),
    ...PRESET_DEFINITIONS.find((p) => p.id === 'minimal-report-footer')!.buildZones({ dims, palette, nextRank: 1, anchorY: 980, stamp: 702 }),
  ]
  const rendered: RenderedFormat = renderFormat(
    {
      id: 'fmt-preset-check',
      name: 'Preset Export Check',
      description: '',
      category: 'report',
      skeleton: { ...createDefaultSkeleton(), dimensions: dims, colorPalette: palette, zones: podiumAndPosterZones } as any,
      dimensions: dims,
      tags: [],
      thumbnail_url: null,
      user_id: null,
      is_official: false,
      is_public: false,
      sort_order: 0,
      created_at: '',
      updated_at: '',
    },
    fullPkg,
    'bar'
  )
  const html = await exportFormatAsHTML(rendered, [], {
    htmlOptions: { chartDataOverride: fullData, contentPackageOverride: fullPkg },
  })
  assert.ok(html.includes('Nvidia'))
  assert.ok(html.includes('$3.4T'))
  assert.ok(html.includes('Exchange Filings'))
  assert.ok(!html.includes('{{ai.prompt'))
})

test('every bound zone in PRESET_DEFINITIONS round-trips through DataBindingPicker visual options', () => {
  const dims: FormatDimensions = { width: 1080, height: 1080, aspect: '1:1', label: 'Square' }
  const palette: FormatColorPalette = { primary: '#3b82f6', secondary: '#8b5cf6', text: '#ffffff', background: '#0f172a', accent: '#f59e0b' }

  const supportedDomains = new Set(['record', 'stats', 'chart', 'ai', 'theme'])
  const supportedFormats = new Set([undefined, 'auto', 'autoUnit', 'smartScale', 'number', 'compact', 'currency', 'percent'])
  const pickerProps: Record<string, Set<string>> = {
    'record:text': new Set(['name', 'value', 'percentage', 'percentOfMax', 'deltaFromMax', 'rank', 'initials', 'unit', 'meta.subtitle', 'meta.company', 'meta.category', 'meta.badge', 'url']),
    'record:stat': new Set(['name', 'value', 'percentage', 'percentOfMax', 'deltaFromMax', 'rank', 'initials', 'unit', 'meta.subtitle', 'meta.company', 'meta.category', 'meta.badge', 'url']),
    'record:image': new Set(['image', 'logo', 'flag']),
    'record:color': new Set(['color', 'borderColor']),
    'theme:color': new Set(['primary', 'secondary', 'accent', 'background', 'text']),
    'stats': new Set(['sum', 'avg', 'median', 'min', 'max', 'range', 'count']),
    'chart': new Set(['title', 'subtitle', 'xAxisTitle', 'yAxisTitle', 'unit', 'timePeriod', 'source', 'footnote']),
  }

  const assertPickerCompatible = (cfg: DataBindingConfig, targetKind: 'text' | 'stat' | 'image' | 'color', label: string) => {
    const dom = cfg.selector.domain
    assert.ok(supportedDomains.has(dom), `${label} uses unsupported domain "${dom}"`)
    assert.ok(supportedFormats.has(cfg.format?.numberFormat), `${label} uses unsupported numberFormat "${cfg.format?.numberFormat}"`)
    if (dom === 'ai') return
    const lookupKey = (dom === 'record' || dom === 'theme') ? `${dom}:${targetKind}` : dom
    const allowed = pickerProps[lookupKey]
    assert.ok(allowed && allowed.has(cfg.property), `${label} uses property "${cfg.property}" missing from picker (${lookupKey})`)
  }

  for (const preset of PRESET_DEFINITIONS) {
    const zones = preset.buildZones({ dims, palette, nextRank: 1, anchorY: 120, stamp: 900 })
    for (const z of zones) {
      if (z.type === 'text') {
        const content = (z as any).content
        if (typeof content === 'string' && hasBindingTokens(content)) {
          const parsed = expressionToConfig(content)
          assert.ok(parsed, `${preset.id}:${z.id} content "${content}" must parse cleanly via expressionToConfig`)
          assertPickerCompatible(parsed, 'text', `${preset.id}:${z.id}.content`)
          const serialized = configToExpression(parsed)
          const recheck = validateBindingExpression(serialized)
          assert.equal(recheck.valid, true, `${preset.id}:${z.id} re-serialized expression invalid: ${serialized}`)
        }
        if ((z as any).colorBinding) assertPickerCompatible((z as any).colorBinding, 'color', `${preset.id}:${z.id}.colorBinding`)
        if ((z as any).backgroundColorBinding) assertPickerCompatible((z as any).backgroundColorBinding, 'color', `${preset.id}:${z.id}.backgroundColorBinding`)
      } else if (z.type === 'stat') {
        if ((z as any).valueBinding) assertPickerCompatible((z as any).valueBinding, 'stat', `${preset.id}:${z.id}.valueBinding`)
        if ((z as any).labelBinding) assertPickerCompatible((z as any).labelBinding, 'stat', `${preset.id}:${z.id}.labelBinding`)
        if ((z as any).colorBinding) assertPickerCompatible((z as any).colorBinding, 'color', `${preset.id}:${z.id}.colorBinding`)
        if ((z as any).backgroundColorBinding) assertPickerCompatible((z as any).backgroundColorBinding, 'color', `${preset.id}:${z.id}.backgroundColorBinding`)
      } else if (z.type === 'image') {
        if ((z as any).imageBinding) assertPickerCompatible((z as any).imageBinding, 'image', `${preset.id}:${z.id}.imageBinding`)
      } else {
        assert.notEqual(z.type, 'decoration', `${preset.id}:${z.id} must not use decommissioned decoration zones`)
      }
    }
  }
})

test('computeFormulaLayout scales bound formula badges to available space and clamps small zones', () => {
  const sampleFormula = '{{rank(1).value | smartScale | fallback("-")}}' // 46 chars

  // Wide/tall stat zone (952x136 inner -> plenty of room): scales up cleanly as a single line
  const spacious = computeFormulaLayout(sampleFormula, 952, 136, 11, 38)
  assert.equal(spacious.multiline, false)
  assert.ok(spacious.fontSize >= 28 && spacious.fontSize <= 38, `Expected 28..38px, got ${spacious.fontSize}`)

  // Medium KPI card (282x61 inner): single-line would be cramped (~9px), wraps onto 2 readable lines
  const mediumCard = computeFormulaLayout(sampleFormula, 282, 61, 11, 38)
  assert.equal(mediumCard.multiline, true)
  assert.ok(mediumCard.fontSize >= 14 && mediumCard.fontSize <= 21, `Expected 14..21px wrapped, got ${mediumCard.fontSize}`)

  // Tiny zone (120x24 inner): stays clamped at minPx without vertical overflow
  const tiny = computeFormulaLayout(sampleFormula, 120, 24, 11, 38)
  assert.equal(tiny.multiline, false)
  assert.equal(tiny.fontSize, 11)
})

test('Slice 1: computeAutoFitFontSize shrinks overflowing text safely while leaving fitting templates untouched', () => {
  // Fits within tolerance -> untouched baseFontSize
  const shortTitle = computeAutoFitFontSize({
    text: 'Market Cap Leaders',
    baseFontSize: 28,
    width: 800,
    height: 60,
    lineHeight: 1.3,
    padding: 4,
  })
  assert.equal(shortTitle, 28)

  // Long 95-word narrative inside medium box -> shrinks smoothly cleanly above minPx
  const longBody = 'Apple leads global valuations at $5.14 trillion backed by iPhone, Services, Mac, iPad, and wearables ecosystems across global enterprise and consumer markets. '.repeat(4)
  const fittedBody = computeAutoFitFontSize({
    text: `<p>${longBody}</p>`,
    baseFontSize: 24,
    width: 480,
    height: 220,
    lineHeight: 1.5,
    padding: 12,
  })
  assert.ok(fittedBody < 24 && fittedBody >= 13, `Expected fitted font size in 13..23px, got ${fittedBody}`)

  // Wide stat figure shrinks horizontally on narrow stat zone
  const fittedStat = computeAutoFitSingleLineWidth({
    text: '$18,830,000,000,000',
    baseFontSize: 42,
    width: 180,
    padding: 8,
  })
  assert.ok(fittedStat < 42 && fittedStat >= 23, `Expected narrow stat to shrink cleanly, got ${fittedStat}`)

  // Hex + opacity resolves cleanly for html2canvas safety
  assert.equal(resolveBgColorWithOpacity('#0f172a', 80), 'rgba(15, 23, 42, 0.8)')
  assert.equal(resolveBgColorWithOpacity('transparent', 50), undefined)
})

test('Chart title consistency: renderFormat preserves chart plugins.title.display 1:1 with Chart Mode config', () => {
  const dims: FormatDimensions = { width: 1200, height: 800, aspect: '3:2', label: 'Slide' }
  const palette: FormatColorPalette = { primary: '#3b82f6', secondary: '#8b5cf6', text: '#fff', background: '#0f172a', accent: '#f59e0b' }
  const contentPkg: any = {
    title: 'Top 5 Tech Companies',
    chartData: { labels: ['Apple', 'NVIDIA'], datasets: [{ label: 'Market Cap', data: [5.14, 3.68] }] },
    chartConfig: {
      plugins: {
        title: { display: true, text: 'Top 5 Tech Companies' },
        subtitle: { display: true, text: 'As of Market Close' },
      },
    },
    suggestedChartTypes: ['bar'],
  }

  const rendered = renderFormat({
    id: 'fmt-title-sync',
    name: 'Title Sync',
    description: '',
    category: 'presentation',
    dimensions: dims,
    tags: [],
    thumbnail_url: null,
    user_id: null,
    is_official: false,
    is_public: false,
    sort_order: 0,
    created_at: '',
    updated_at: '',
    skeleton: {
      ...createDefaultSkeleton(),
      dimensions: dims,
      colorPalette: palette,
      zones: [
        { id: 't1', type: 'text', role: 'title', position: { x: 40, y: 20, width: 1120, height: 60 }, style: { fontSize: 32, fontFamily: 'Inter', fontWeight: '700', color: '#fff', textAlign: 'left' } },
        { id: 'c1', type: 'chart', position: { x: 40, y: 100, width: 600, height: 500 }, chartConfig: {} },
      ],
    } as any,
  }, contentPkg)

  const chartZone = rendered.renderedZones.find(rz => rz.zone.type === 'chart')
  assert.equal(chartZone?.resolvedChartConfig?.plugins?.title?.display, true)
  assert.equal(chartZone?.resolvedChartConfig?.plugins?.subtitle?.display, true)
})

test('Slice 2: FORMAT_STYLE_PACKS and applyStylePackToSkeleton validate fonts/hexes, preserve photo & layout, and guard pill padding', () => {
  assert.equal(FORMAT_STYLE_PACKS.length, 6)
  const hex6 = /^#[0-9a-f]{6}$/i
  for (const pack of FORMAT_STYLE_PACKS) {
    assert.ok(findFontByInput(pack.displayFont), `Unknown displayFont ${pack.displayFont}`)
    assert.ok(findFontByInput(pack.bodyFont), `Unknown bodyFont ${pack.bodyFont}`)
    assert.ok(findFontByInput(pack.monoFont), `Unknown monoFont ${pack.monoFont}`)
    assert.match(pack.cardBg, hex6)
    assert.match(pack.chartBg, hex6)
    assert.match(pack.textSecondary, hex6)
    assert.ok(pack.photoOverlay.startsWith('rgba('), `${pack.id} photoOverlay must be html2canvas-safe rgba()`)
    for (const c of Object.values(pack.palette)) assert.match(c, hex6)
  }

  const baseSkel = {
    ...createDefaultSkeleton(),
    zones: [
      { id: 'bg', type: 'background', style: { type: 'image', imageUrl: 'https://example.com/photo.jpg' } } as any,
      { id: 'pill', type: 'text', role: 'body', content: '{{rank(1).name}}', position: { x: 40, y: 40, width: 180, height: 34 }, style: { fontSize: 16, fontFamily: 'Inter', fontWeight: '400', color: '#fff', textAlign: 'center' } } as any,
      { id: 'body1', type: 'text', role: 'body', content: 'Longer narrative text', position: { x: 40, y: 100, width: 400, height: 180 }, style: { fontSize: 16, fontFamily: 'Inter', fontWeight: '400', color: '#fff', textAlign: 'left' } } as any,
      { id: 'logo', type: 'image', imageUrl: 'https://example.com/logo.png', position: { x: 40, y: 300, width: 64, height: 64 }, style: { imageFit: 'contain' } } as any,
    ],
  }

  const themed = applyStylePackToSkeleton(baseSkel, 'bold-social')
  assert.equal(themed.stylePackId, 'bold-social')
  const bg = themed.zones[0] as any
  const pill = themed.zones[1] as any
  const body = themed.zones[2] as any
  const logo = themed.zones[3] as any
  assert.equal(bg.style.type, 'image')
  assert.equal(bg.style.imageUrl, 'https://example.com/photo.jpg')
  assert.ok(bg.style.overlay.startsWith('rgba('))
  assert.deepEqual(pill.position, { x: 40, y: 40, width: 180, height: 34 })
  assert.equal(pill.content, '{{rank(1).name}}')
  assert.ok(pill.style.padding <= 6, `Compact pill height 34 must keep small padding, got ${pill.style.padding}`)
  assert.equal(body.style.fontWeight, '400')
  assert.equal(body.style.padding, 14)
  assert.equal(logo.style.backgroundColor, '#ffffff')

  // Simulate user moving & editing body zone after theming, then Reset to Original Theme
  const movedAndThemed = {
    ...applyStylePackToSkeleton(themed, 'warm-magazine'),
    zones: applyStylePackToSkeleton(themed, 'warm-magazine').zones.map((z: any) =>
      z.id === 'body1' ? { ...z, content: 'Edited copy', position: { x: 80, y: 120, width: 380, height: 180 } } : z
    ),
  }
  const restored = restoreOriginalThemeOnSkeleton(movedAndThemed as any, baseSkel as any)
  assert.equal(restored.stylePackId, undefined)
  assert.deepEqual(restored.colorPalette, baseSkel.colorPalette)
  const restoredBody = restored.zones.find((z) => z.id === 'body1') as any
  assert.equal(restoredBody.style.fontFamily, 'Inter')
  assert.equal(restoredBody.style.color, '#fff')
  assert.equal(restoredBody.content, 'Edited copy')
  assert.deepEqual(restoredBody.position, { x: 80, y: 120, width: 380, height: 180 })
})

test('createZone(image) supports all placeholder shapes, keeps 1:1 on square/circle, and respects canvas bounds', () => {
  const palette: FormatColorPalette = { primary: '#3b82f6', secondary: '#8b5cf6', text: '#ffffff', background: '#0f172a', accent: '#f59e0b' }
  const dimsList: FormatDimensions[] = [
    { width: 1080, height: 1080, aspect: '1:1', label: 'Square' },
    { width: 200, height: 200, aspect: '1:1', label: 'Min' },
    { width: 1200, height: 627, aspect: '1.91:1', label: 'Wide' },
  ]

  for (const dims of dimsList) {
    for (const def of IMAGE_SHAPE_DEFINITIONS) {
      const z = createZone('image', dims, palette, { shape: def.id }) as any
      assert.equal(z.type, 'image')
      assert.equal(z.style.shape, def.id)
      assert.equal(z.style.imageFit, 'cover')
      assert.ok(z.position.x >= 0 && z.position.y >= 0)
      assert.ok(z.position.x + z.position.width <= dims.width, `${def.id} overflowed width on ${dims.width}`)
      assert.ok(z.position.y + z.position.height <= dims.height, `${def.id} overflowed height on ${dims.height}`)
      if (def.aspectLocked) {
        assert.equal(z.position.width, z.position.height, `${def.id} must initialize 1:1`)
      }
      if (def.id === 'rectangle') {
        assert.notEqual(z.position.width, z.position.height)
      }
    }
  }

  // Circle & square preserve 1:1 under clampZonesToDimensions when canvas shrinks
  const circleZone = createZone('image', { width: 1080, height: 1080, aspect: '1:1', label: 'Sq' }, palette, { shape: 'circle' }) as any
  const rectZone = createZone('image', { width: 1080, height: 1080, aspect: '1:1', label: 'Sq' }, palette, { shape: 'rectangle' }) as any
  const clamped = clampZonesToDimensions([circleZone, rectZone], 300, 220)
  assert.equal(clamped[0].position!.width, clamped[0].position!.height)
  assert.ok(clamped[0].position!.width <= 220)
  assert.ok(clamped[1].position!.width <= 300 && clamped[1].position!.height <= 220)

  // computeAspectLockedRect snaps rectangular zone around center inside bounds
  const locked = computeAspectLockedRect({ x: 850, y: 100, width: 300, height: 180 }, { width: 1000, height: 1000 })
  assert.equal(locked.width, 180)
  assert.equal(locked.height, 180)
  assert.ok(locked.x + locked.width <= 1000)

  // Geometry helper distinguishes radius vs clip-path shapes
  assert.equal(isAspectLockedImageShape('circle'), true)
  assert.equal(isAspectLockedImageShape('square'), true)
  assert.equal(isAspectLockedImageShape('rectangle'), false)
  assert.equal(isAspectLockedImageShape('ellipse'), false)
  assert.equal(getImageShapeGeometry('circle', 8, 1).borderRadiusCss, '50%')
  assert.equal(getImageShapeGeometry('arch', 8, 1).borderRadiusCss, '9999px 9999px 0 0')
  assert.equal(getImageShapeGeometry('hexagon', 8, 1).kind, 'clip')
  assert.ok(getImageShapeGeometry('hexagon', 8, 1).clipPathCss?.includes('polygon('))
})

test('applyStylePackToSkeleton preserves shaped image frames without overwriting circle/hexagon shapes', () => {
  const base = createDefaultSkeleton()
  const circleImg = createZone('image', base.dimensions, base.colorPalette, { shape: 'circle' }) as any
  const hexImg = createZone('image', base.dimensions, base.colorPalette, { shape: 'hexagon' }) as any
  hexImg.style.imageFit = 'contain'
  const skel = { ...base, zones: [base.zones[0], circleImg, hexImg] }

  const themed = applyStylePackToSkeleton(skel, 'bold-social')
  const themedCircle = themed.zones[1] as any
  const themedHex = themed.zones[2] as any
  assert.equal(themedCircle.style.shape, 'circle')
  assert.equal(themedHex.style.shape, 'hexagon')
  assert.equal(themedHex.style.padding, 6)
  assert.equal(themedCircle.style.borderRadius, 8)
})

test('resizeRectWithAspect locks 1:1, preserves Ctrl+resize aspect smoothly without axis jumps, and magneticSnap avoids stair-stepping', () => {
  const bounds = { width: 1000, height: 800 }
  // 1) Square/circle 1:1 from SE and W edge handles
  const sqCorner = resizeRectWithAspect({
    handle: 'se',
    start: { x: 100, y: 100, width: 200, height: 200 },
    dx: 120, dy: 120, bounds, minW: 20, minH: 20, grid: 10, aspectRatio: 1,
  })
  assert.equal(sqCorner.width, sqCorner.height)
  assert.equal(sqCorner.width, 320)

  const sqEdge = resizeRectWithAspect({
    handle: 'w',
    start: { x: 200, y: 200, width: 200, height: 200 },
    dx: -100, dy: 0, bounds, minW: 20, minH: 20, grid: 10, aspectRatio: 1,
  })
  assert.equal(sqEdge.width, sqEdge.height)
  assert.equal(sqEdge.width, 300)
  assert.equal(sqEdge.x + sqEdge.width, 400)

  // 2) Free-size 3:1 rectangle: crossing dx=30 vs dy=31 must vary continuously without jumping
  const start3to1 = { x: 50, y: 50, width: 600, height: 200 }
  const stepA = resizeRectWithAspect({ handle: 'se', start: start3to1, dx: 30, dy: 29, bounds, minW: 20, minH: 20, aspectRatio: 3 })
  const stepB = resizeRectWithAspect({ handle: 'se', start: start3to1, dx: 30, dy: 31, bounds, minW: 20, minH: 20, aspectRatio: 3 })
  assert.ok(Math.abs(stepB.width - stepA.width) <= 4, `Expected continuous resize across diagonal, jumped ${stepA.width} -> ${stepB.width}`)

  const rectCtrlEdge = resizeRectWithAspect({
    handle: 'n',
    start: { x: 200, y: 300, width: 400, height: 200 },
    dx: 0, dy: -100, bounds, minW: 20, minH: 20, aspectRatio: 2,
  })
  assert.equal(rectCtrlEdge.height, 300)
  assert.equal(rectCtrlEdge.width, 600)
  assert.equal(rectCtrlEdge.y + rectCtrlEdge.height, 500)

  // 3) Magnetic grid snap pulls within 2.5px of 10px grid lines while allowing smooth 1px values in between
  assert.equal(magneticSnap(102.2, 10), 100)
  assert.equal(magneticSnap(104.3, 10), 104)
  assert.equal(magneticSnap(107.8, 10), 110)
  assert.equal(magneticSnap(102.2, 10, true), 102)
})

test('duplicateZonesInList copies multi-selected zones safely inside bounds and skips background', () => {
  const skel = createDefaultSkeleton()
  const dims: FormatDimensions = { width: 1080, height: 1080, aspect: '1:1', label: 'Square' }
  const z1 = createZone('text', dims, skel.colorPalette, { role: 'title' })
  z1.position = { x: 100, y: 120, width: 300, height: 60 }
  const z2 = createZone('image', dims, skel.colorPalette, { shape: 'circle' })
  z2.position = { x: 140, y: 220, width: 160, height: 160 }
  const zones = [...skel.zones, z1, z2]

  const res = duplicateZonesInList(zones, [skel.zones[0].id, z1.id, z2.id], dims, 1700000000000)
  assert.equal(res.copiedIds.length, 2, 'Background zone must not be duplicated')
  assert.equal(res.zones.length, zones.length + 2)
  const copy1 = res.zones.find(z => z.id === res.copiedIds[0])!
  const copy2 = res.zones.find(z => z.id === res.copiedIds[1])!
  assert.deepEqual(copy1.position, { x: 120, y: 140, width: 300, height: 60 })
  assert.deepEqual(copy2.position, { x: 160, y: 240, width: 160, height: 160 })

  // Near bottom-right corner: shifts -20, -20 as a cohesive group so copies stay inside bounds
  z1.position = { x: 775, y: 1015, width: 300, height: 60 }
  z2.position = { x: 915, y: 915, width: 160, height: 160 }
  const edgeRes = duplicateZonesInList(zones, [z1.id, z2.id], dims, 1700000000001)
  const edgeCopy1 = edgeRes.zones.find(z => z.id === edgeRes.copiedIds[0])!
  const edgeCopy2 = edgeRes.zones.find(z => z.id === edgeRes.copiedIds[1])!
  assert.deepEqual(edgeCopy1.position, { x: 755, y: 995, width: 300, height: 60 })
  assert.deepEqual(edgeCopy2.position, { x: 895, y: 895, width: 160, height: 160 })
})

test('useDecorationStore batch duplicateShapes and removeShapes support multi-select copy and atomic undo', () => {
  const store = useDecorationStore.getState()
  store.setActiveMode('custom-format')
  store.clearShapes()
  store.clearShapeHistory()

  const id1 = store.addShape({
    type: 'rectangle',
    x: 40, y: 50, width: 120, height: 80, rotation: 0,
    fillColor: '#3b82f6', fillOpacity: 100, strokeColor: '#1d4ed8', strokeWidth: 2, strokeStyle: 'solid',
    visible: true, locked: false, zIndex: 1,
  })
  const id2 = store.addShape({
    type: 'line',
    x: 0, y: 0, width: 100, height: 0, rotation: 0,
    points: [{ x: 40, y: 160 }, { x: 140, y: 160 }],
    fillColor: 'transparent', fillOpacity: 100, strokeColor: '#f59e0b', strokeWidth: 2, strokeStyle: 'solid',
    visible: true, locked: false, zIndex: 2,
  })

  const copied = useDecorationStore.getState().duplicateShapes([id1, id2])
  assert.equal(copied.length, 2)
  const afterCopy = useDecorationStore.getState()
  assert.equal(afterCopy.shapes.length, 4)
  assert.deepEqual(afterCopy.selectedShapeIds, copied)
  const cloneRect = afterCopy.shapes.find(s => s.id === copied[0])!
  const cloneLine = afterCopy.shapes.find(s => s.id === copied[1])!
  assert.equal(cloneRect.x, 60)
  assert.equal(cloneRect.y, 70)
  assert.deepEqual(cloneLine.points, [{ x: 60, y: 180 }, { x: 160, y: 180 }])

  // Atomic delete removes both copied shapes and clears selection in one history step
  afterCopy.removeShapes(copied)
  assert.equal(useDecorationStore.getState().shapes.length, 2)
  assert.deepEqual(useDecorationStore.getState().selectedShapeIds, [])

  // Single undo restores both deleted shapes cleanly
  useDecorationStore.getState().undoShapeAction()
  assert.equal(useDecorationStore.getState().shapes.length, 4)

  // Clean up test store state
  useDecorationStore.getState().clearShapes()
  useDecorationStore.getState().clearShapeHistory()
})

test('hasExceededDragThreshold ignores small click tremor and triggers cleanly beyond threshold', () => {
  assert.equal(hasExceededDragThreshold(100, 100, 100, 100), false)
  assert.equal(hasExceededDragThreshold(100, 100, 103, 103), false) // ~4.24px < 5px default
  assert.equal(hasExceededDragThreshold(100, 100, 105, 100), true)  // exactly POINTER_DRAG_THRESHOLD_PX
  assert.equal(hasExceededDragThreshold(100, 100, 100, 100 - POINTER_DRAG_THRESHOLD_PX), true)
})
