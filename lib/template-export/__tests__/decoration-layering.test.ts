import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DECORATION_LAYER_ORDER,
  DECORATION_LAYER_Z_INDEX,
  getShapeLayer,
  useDecorationStore,
  type DecorationShape,
} from '@/lib/stores/decoration-store'
import { generateLayeredDecorationsSVG } from '../decoration-html-export'
import { ChartStateService } from '@/lib/services/chart-state-service'
import { DEFAULT_GROUP, getDefaultConfigForType } from '@/lib/chart-defaults'

function makeRect(id: string, overrides: Partial<DecorationShape> = {}): DecorationShape {
  return {
    id,
    type: 'rectangle',
    x: 10,
    y: 20,
    width: 100,
    height: 40,
    rotation: 0,
    fillColor: '#facc15',
    fillOpacity: 100,
    strokeColor: '#ca8a04',
    strokeWidth: 0,
    strokeStyle: 'solid',
    visible: true,
    locked: false,
    zIndex: 1,
    ...overrides,
  }
}

test('getShapeLayer defaults to front and DECORATION_LAYER_Z_INDEX maintains strict ordering', () => {
  const legacyShape = makeRect('legacy-1')
  assert.equal(getShapeLayer(legacyShape), 'front')

  assert.deepEqual(DECORATION_LAYER_ORDER, [
    'behind-chart',
    'behind-labels',
    'behind-title',
    'front',
  ])

  assert.ok(DECORATION_LAYER_Z_INDEX['behind-chart'] < DECORATION_LAYER_Z_INDEX['behind-labels'])
  assert.ok(DECORATION_LAYER_Z_INDEX['behind-labels'] < DECORATION_LAYER_Z_INDEX['behind-title'])
  assert.ok(DECORATION_LAYER_Z_INDEX['behind-title'] < DECORATION_LAYER_Z_INDEX['front'])
  assert.ok(DECORATION_LAYER_Z_INDEX['behind-chart'] > 0)
})

test('generateLayeredDecorationsSVG partitions shapes into 4 SVGs with matching z-index and omits empty layers', () => {
  const shapes: DecorationShape[] = [
    makeRect('back-1', { layer: 'behind-chart', fillColor: '#111111' }),
    makeRect('labels-1', { layer: 'behind-labels', fillColor: '#222222' }),
    makeRect('title-1', { layer: 'behind-title', fillColor: '#333333' }),
    makeRect('front-legacy', { fillColor: '#444444' }),
    makeRect('hidden-back', { layer: 'behind-chart', visible: false, fillColor: '#999999' }),
  ]

  const layered = generateLayeredDecorationsSVG(shapes, 800, 600)

  assert.equal(layered.hasBehindLabels, true)
  assert.equal(layered.hasBehindTitle, true)

  assert.ok(layered.behindChart.includes('data-deco-layer="behind-chart"'))
  assert.ok(layered.behindChart.includes('z-index:1;'))
  assert.ok(layered.behindChart.includes('#111111'))
  assert.ok(!layered.behindChart.includes('#999999'))

  assert.ok(layered.behindLabels.includes('data-deco-layer="behind-labels"'))
  assert.ok(layered.behindLabels.includes('z-index:8;'))
  assert.ok(layered.behindLabels.includes('#222222'))

  assert.ok(layered.behindTitle.includes('data-deco-layer="behind-title"'))
  assert.ok(layered.behindTitle.includes('z-index:12;'))
  assert.ok(layered.behindTitle.includes('#333333'))

  assert.ok(layered.front.includes('data-deco-layer="front"'))
  assert.ok(layered.front.includes('z-index:20;'))
  assert.ok(layered.front.includes('#444444'))
})

test('generateLayeredDecorationsSVG returns empty strings for unused layers', () => {
  const shapes: DecorationShape[] = [makeRect('only-front', { fillColor: '#abcdef' })]
  const layered = generateLayeredDecorationsSVG(shapes, 800, 600)

  assert.equal(layered.behindChart, '')
  assert.equal(layered.behindLabels, '')
  assert.equal(layered.behindTitle, '')
  assert.equal(layered.hasBehindLabels, false)
  assert.equal(layered.hasBehindTitle, false)
  assert.ok(layered.front.includes('#abcdef'))
})

test('useDecorationStore layer actions assign layers and step across bands cleanly', () => {
  const store = useDecorationStore.getState()
  store.setShapes([
    makeRect('a', { layer: 'behind-chart', zIndex: 1 }),
    makeRect('b', { layer: 'behind-labels', zIndex: 2 }),
    makeRect('c', { layer: 'front', zIndex: 5 }),
    makeRect('d', { layer: 'front', zIndex: 10 }),
  ])

  // setShapeLayer places shape on target band
  store.setShapeLayer('c', 'behind-labels')
  let c = useDecorationStore.getState().shapes.find(s => s.id === 'c')!
  assert.equal(getShapeLayer(c), 'behind-labels')
  assert.ok(c.zIndex > 2)

  store.setShapeLayer('c', 'behind-title')
  c = useDecorationStore.getState().shapes.find(s => s.id === 'c')!
  assert.equal(getShapeLayer(c), 'behind-title')

  // sendToBack moves to behind-chart below existing behind-chart shapes
  store.sendToBack('d')
  let d = useDecorationStore.getState().shapes.find(s => s.id === 'd')!
  assert.equal(getShapeLayer(d), 'behind-chart')
  assert.ok(d.zIndex < 1)

  // bringToFront moves to front above existing front shapes
  store.bringToFront('a')
  let a = useDecorationStore.getState().shapes.find(s => s.id === 'a')!
  assert.equal(getShapeLayer(a), 'front')

  // bringForward swaps within band first, then crosses to next band
  store.bringForward('d') // swaps with nothing in behind-chart (only d is there now) -> moves to behind-labels
  d = useDecorationStore.getState().shapes.find(s => s.id === 'd')!
  assert.equal(getShapeLayer(d), 'behind-labels')

  // sendBackward steps back down to behind-chart
  store.sendBackward('d')
  d = useDecorationStore.getState().shapes.find(s => s.id === 'd')!
  assert.equal(getShapeLayer(d), 'behind-chart')

  // Two shapes in same band swap zIndex before crossing bands
  store.setShapeLayer('b', 'front') // now front has 'a' and 'b'
  const beforeA = useDecorationStore.getState().shapes.find(s => s.id === 'a')!.zIndex
  const beforeB = useDecorationStore.getState().shapes.find(s => s.id === 'b')!.zIndex
  assert.ok(beforeB > beforeA)

  store.bringForward('a')
  const afterA = useDecorationStore.getState().shapes.find(s => s.id === 'a')!
  const afterB = useDecorationStore.getState().shapes.find(s => s.id === 'b')!
  assert.equal(getShapeLayer(afterA), 'front')
  assert.ok(afterA.zIndex > afterB.zIndex)
})

test('ChartStateService.setFullChart prioritizes authoritative top-level chartConfig.decorationShapes layers', () => {
  const baseConfig = getDefaultConfigForType('bar')
  const staleDatasetShape = makeRect('shape-1', { layer: 'front', zIndex: 1 })
  const savedLayerShape = makeRect('shape-1', { layer: 'behind-labels', zIndex: 7 })

  const baseState = {
    chartType: 'bar' as const,
    chartData: { labels: ['A'], datasets: [] },
    chartConfig: baseConfig,
    chartMode: 'single' as const,
    activeDatasetIndex: 0,
    singleModeData: { labels: ['A'], datasets: [] },
    groupedModeData: { labels: [], datasets: [] },
    groups: [DEFAULT_GROUP],
    activeGroupId: 'default',
    chartTitle: null,
    currentSnapshotId: null,
    hasJSON: false,
    originalCloudDimensions: null,
    datasetBackups: new Map(),
    legendFilter: { datasets: {}, slices: {} },
  }

  // Case 1: Cloud reload with conversationId and stale dataset.chartConfig
  const reloadedWithConv = ChartStateService.setFullChart(
    {
      chartType: 'bar',
      conversationId: 'conv-123',
      id: 'snap-456',
      chartData: {
        labels: ['Jan', 'Feb'],
        datasets: [
          {
            label: 'Series 1',
            data: [10, 20],
            chartConfig: { ...baseConfig, decorationShapes: [staleDatasetShape] },
          },
        ],
      },
      chartConfig: { ...baseConfig, decorationShapes: [savedLayerShape] },
    },
    baseState
  )

  const dsConfig1 = (reloadedWithConv.chartData?.datasets?.[0] as any)?.chartConfig
  assert.equal(dsConfig1.decorationShapes[0].layer, 'behind-labels')
  assert.equal(dsConfig1.decorationShapes[0].zIndex, 7)

  // Case 2: Single dataset without conversationId (datasetCount === 1)
  const reloadedSingle = ChartStateService.setFullChart(
    {
      chartType: 'bar',
      chartData: {
        labels: ['Jan', 'Feb'],
        datasets: [
          {
            label: 'Series 1',
            data: [10, 20],
            chartConfig: { ...baseConfig, decorationShapes: [staleDatasetShape] },
          },
        ],
      },
      chartConfig: { ...baseConfig, decorationShapes: [savedLayerShape] },
    },
    baseState
  )

  const dsConfig2 = (reloadedSingle.chartData?.datasets?.[0] as any)?.chartConfig
  assert.equal(dsConfig2.decorationShapes[0].layer, 'behind-labels')
  assert.equal(dsConfig2.decorationShapes[0].zIndex, 7)
})

test('useDecorationStore JSON round-trip preserves layer and zIndex in chart and template modes', () => {
  const store = useDecorationStore.getState()

  // Chart mode round-trip
  store.setActiveMode('chart')
  store.setShapes([makeRect('c1', { zIndex: 1 }), makeRect('c2', { zIndex: 2 })], 'chart')
  store.setShapeLayer('c1', 'behind-title')
  store.setShapeLayer('c2', 'behind-chart')

  const serializedChart = JSON.stringify(useDecorationStore.getState().chartShapes)
  store.setShapes([], 'chart')
  store.setShapes(JSON.parse(serializedChart), 'chart')

  const restoredChartShapes = useDecorationStore.getState().chartShapes
  assert.equal(getShapeLayer(restoredChartShapes.find(s => s.id === 'c1')!), 'behind-title')
  assert.equal(getShapeLayer(restoredChartShapes.find(s => s.id === 'c2')!), 'behind-chart')
  assert.equal(restoredChartShapes.find(s => s.id === 'c1')!.zIndex, 1)

  // Template mode round-trip
  store.setActiveMode('template')
  store.setShapes([makeRect('t1', { zIndex: 3 })], 'template')
  store.setShapeLayer('t1', 'behind-labels')

  const serializedTpl = JSON.stringify(useDecorationStore.getState().templateShapes)
  store.setShapes([], 'template')
  store.setShapes(JSON.parse(serializedTpl), 'template')

  const restoredTplShapes = useDecorationStore.getState().templateShapes
  assert.equal(getShapeLayer(restoredTplShapes.find(s => s.id === 't1')!), 'behind-labels')
})

test('Format skeleton decoration merging preserves all layer bands cleanly', () => {
  const savedDecos: DecorationShape[] = [
    makeRect('f-chart', { layer: 'behind-chart', zIndex: 1 }),
    makeRect('f-labels', { layer: 'behind-labels', zIndex: 2 }),
    makeRect('f-title', { layer: 'behind-title', zIndex: 3 }),
  ]

  const baseSkeleton = {
    dimensions: { width: 800, height: 600, aspect: '4:3', label: 'Standard' },
    zones: [],
    decorations: [makeRect('f-labels', { layer: 'front', zIndex: 1 })],
  }

  const mergedSkeleton = {
    ...baseSkeleton,
    decorations: JSON.parse(JSON.stringify(savedDecos)),
  }

  const layered = generateLayeredDecorationsSVG(mergedSkeleton.decorations, 800, 600)
  assert.equal(layered.hasBehindLabels, true)
  assert.equal(layered.hasBehindTitle, true)
  assert.ok(layered.behindChart.includes('data-deco-layer="behind-chart"'))
  assert.ok(layered.behindLabels.includes('data-deco-layer="behind-labels"'))
  assert.ok(layered.behindTitle.includes('data-deco-layer="behind-title"'))
})
