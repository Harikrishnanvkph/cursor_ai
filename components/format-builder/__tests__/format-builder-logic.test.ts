import test from 'node:test'
import assert from 'node:assert/strict'
import {
  getSelectionGroupMeta,
  getZoneZIndex,
  reorderZoneZIndex,
  reconcileGroups,
  duplicateZonesInList,
  normalizeMarqueeDrag,
  collectMarqueeMatches,
  computeUnifiedAlignment,
} from '../format-builder-utils'
import { computeMenuPosition, computeSubmenuPosition } from '../../../lib/utils/context-menu-position'
import { useDecorationStore, type DecorationShape } from '../../../lib/stores/decoration-store'
import type { FormatGroup, FormatZone, TextZone, ChartZone, ImageZone, BackgroundZone } from '../../../lib/format-types'

function makeZone(id: string, type: 'text' | 'chart' | 'image' | 'background', extra: Partial<FormatZone> = {}): FormatZone {
  const base =
    type === 'background'
      ? ({ id, type: 'background', style: { type: 'solid', color: '#0f172a' } } as BackgroundZone)
      : type === 'chart'
        ? ({ id, type: 'chart', position: { x: 40, y: 80, width: 400, height: 300 }, chartConfig: {} } as ChartZone)
        : type === 'image'
          ? ({ id, type: 'image', position: { x: 20, y: 20, width: 100, height: 100 }, style: { imageFit: 'cover' } } as ImageZone)
          : ({ id, type: 'text', role: 'title', content: id, position: { x: 10, y: 10, width: 200, height: 50 }, style: {} } as TextZone)
  return { ...base, ...extra } as FormatZone
}

function makeShape(id: string, overrides: Partial<DecorationShape> = {}): DecorationShape {
  return {
    id,
    type: 'rectangle',
    x: 10,
    y: 20,
    width: 100,
    height: 60,
    rotation: 0,
    fillColor: '#3b82f6',
    fillOpacity: 1,
    strokeColor: '#1d4ed8',
    strokeWidth: 2,
    strokeStyle: 'solid',
    visible: true,
    locked: false,
    zIndex: 1,
    layer: 'front',
    ...overrides,
  }
}

test('getZoneZIndex honors explicit override and falls back to type defaults', () => {
  assert.equal(getZoneZIndex({ type: 'background' }), 0)
  assert.equal(getZoneZIndex({ type: 'decoration' }), 2)
  assert.equal(getZoneZIndex({ type: 'chart' }), 4)
  assert.equal(getZoneZIndex({ type: 'image' }), 5)
  assert.equal(getZoneZIndex({ type: 'text' }), 15)
  assert.equal(getZoneZIndex({ type: 'stat' }), 15)
  assert.equal(getZoneZIndex({ type: 'chart', zIndex: 17 }), 17)
})

test('reorderZoneZIndex orders zones strictly within [2..19] and keeps background stationary', () => {
  const bg = makeZone('bg', 'background')
  const chart = makeZone('c1', 'chart') // default 4
  const img = makeZone('i1', 'image')   // default 5
  const text = makeZone('t1', 'text')   // default 15

  const frontChart = reorderZoneZIndex([bg, chart, img, text], 'c1', 'front')
  const ordered = frontChart.filter(z => z.type !== 'background').sort((a, b) => getZoneZIndex(a) - getZoneZIndex(b))
  assert.deepEqual(ordered.map(z => z.id), ['i1', 't1', 'c1'])
  for (const z of ordered) {
    assert.ok((z.zIndex ?? 0) >= 2 && (z.zIndex ?? 0) <= 19)
  }
  assert.equal(frontChart.find(z => z.id === 'bg')?.zIndex, undefined)

  const stepBack = reorderZoneZIndex(frontChart, 'c1', 'backward')
  const afterBack = stepBack.filter(z => z.type !== 'background').sort((a, b) => getZoneZIndex(a) - getZoneZIndex(b))
  assert.deepEqual(afterBack.map(z => z.id), ['i1', 'c1', 't1'])

  const toBack = reorderZoneZIndex(afterBack, ['c1', 't1'], 'back')
  const afterMultiBack = toBack.filter(z => z.type !== 'background').sort((a, b) => getZoneZIndex(a) - getZoneZIndex(b))
  assert.deepEqual(afterMultiBack.map(z => z.id), ['c1', 't1', 'i1'])
})

test('reconcileGroups retains >= 2 mixed/homogeneous members and dissolves < 2 orphan groups', () => {
  const z1 = makeZone('z1', 'text', { groupId: 'g-mixed' })
  const z2 = makeZone('z2', 'text', { groupId: 'g-orphan' })
  const s1 = makeShape('s1', { groupId: 'g-mixed' })
  const groups: FormatGroup[] = [
    { id: 'g-mixed', name: 'Group Mixed' },
    { id: 'g-orphan', name: 'Orphan' },
    { id: 'g-empty', name: 'Empty' },
  ]

  const rec = reconcileGroups([z1, z2], [s1], groups)
  assert.equal(rec.changed, true)
  assert.deepEqual(rec.groups.map(g => g.id), ['g-mixed'])
  assert.equal(rec.zones.find(z => z.id === 'z1')?.groupId, 'g-mixed')
  assert.equal(rec.zones.find(z => z.id === 'z2')?.groupId, undefined)
  assert.equal(rec.shapes.find(s => s.id === 's1')?.groupId, 'g-mixed')

  // Removing s1 drops g-mixed to 1 member, dissolving it and cleaning z1
  const recAfterDelete = reconcileGroups(rec.zones, [], rec.groups)
  assert.equal(recAfterDelete.changed, true)
  assert.equal(recAfterDelete.groups.length, 0)
  assert.equal(recAfterDelete.zones[0].groupId, undefined)

  // Stable inputs report changed: false
  const stable = reconcileGroups([makeZone('z3', 'text')], [makeShape('s3')], [])
  assert.equal(stable.changed, false)
})

test('duplicateZonesInList strips groupId by default and applies preserveGroupId on group duplicate', () => {
  const dims = { width: 800, height: 600, aspect: '4:3', label: 'Standard' }
  const bg = makeZone('bg', 'background')
  const z1 = makeZone('z1', 'text', { groupId: 'g1' })

  const singleDup = duplicateZonesInList([bg, z1], ['bg', 'z1'], dims, 1000)
  assert.equal(singleDup.copiedIds.length, 1)
  const copy1 = singleDup.zones.find(z => z.id === singleDup.copiedIds[0])!
  assert.equal(copy1.groupId, undefined)
  assert.equal(copy1.position?.x, 30)

  const groupDup = duplicateZonesInList([z1], ['z1'], dims, 2000, { preserveGroupId: 'g-copy' })
  const copy2 = groupDup.zones.find(z => z.id === groupDup.copiedIds[0])!
  assert.equal(copy2.groupId, 'g-copy')
})

test('decoration-store custom-format stepping skips chart-only layers and supports batch group/lock/visibility/dup', () => {
  const s1 = makeShape('s1', { zIndex: 1, layer: 'front', x: 50, y: 60 })
  const s2 = makeShape('s2', { zIndex: 2, layer: 'front', x: 100, y: 80 })
  useDecorationStore.setState({
    activeMode: 'custom-format',
    shapes: [s1, s2],
    formatShapes: [s1, s2],
    selectedShapeId: null,
    selectedShapeIds: [],
    pastShapes: [],
    futureShapes: [],
  })

  const store = useDecorationStore.getState()
  // Stepping s1 backward from lowest in 'front' jumps straight to 'behind-chart' (skips behind-title/behind-labels)
  store.sendBackward('s1')
  assert.equal(useDecorationStore.getState().shapes.find(s => s.id === 's1')?.layer, 'behind-chart')

  // Stepping s1 forward from highest in 'behind-chart' jumps straight back to 'front'
  useDecorationStore.getState().bringForward('s1')
  assert.equal(useDecorationStore.getState().shapes.find(s => s.id === 's1')?.layer, 'front')

  useDecorationStore.getState().setShapesGroup(['s1', 's2'], 'grp-1')
  useDecorationStore.getState().setShapesLocked(['s1'], true)
  useDecorationStore.getState().setShapesVisible(['s2'], false)
  const afterBatch = useDecorationStore.getState().shapes
  assert.equal(afterBatch.find(s => s.id === 's1')?.groupId, 'grp-1')
  assert.equal(afterBatch.find(s => s.id === 's1')?.locked, true)
  assert.equal(afterBatch.find(s => s.id === 's2')?.visible, false)

  // Single duplicate clears groupId; batch duplicateShapes with groupId assigns new group and offset
  useDecorationStore.getState().duplicateShape('s1')
  const afterSingleDup = useDecorationStore.getState().shapes
  assert.equal(afterSingleDup.length, 3)
  assert.equal(afterSingleDup[2].groupId, undefined)

  const copiedIds = useDecorationStore.getState().duplicateShapes(['s1', 's2'], { groupId: 'grp-2', dx: 15, dy: 25 })
  assert.equal(copiedIds.length, 2)
  const copy1 = useDecorationStore.getState().shapes.find(s => s.id === copiedIds[0])!
  assert.equal(copy1.groupId, 'grp-2')
  assert.equal(copy1.x, 65)
  assert.equal(copy1.y, 85)
})

test('getSelectionGroupMeta excludes background zones and identifies regroup vs single-group state', () => {
  const bg = makeZone('bg', 'background')
  const z1 = makeZone('z1', 'text', { groupId: 'g1' })
  const z2 = makeZone('z2', 'text')
  const s1 = makeShape('s1', { groupId: 'g1' })

  // Background + 1 zone -> only 1 non-bg item, cannot group
  assert.deepEqual(
    getSelectionGroupMeta({
      zones: [bg, z2],
      shapes: [],
      selectedZoneIds: ['bg', 'z2'],
      selectedShapeIds: [],
    }),
    { totalCount: 1, canGroup: false, isGrouped: false }
  )

  // Already all in group g1 -> cannot regroup, can ungroup
  assert.deepEqual(
    getSelectionGroupMeta({
      zones: [z1],
      shapes: [s1],
      selectedZoneIds: ['z1'],
      selectedShapeIds: ['s1'],
    }),
    { totalCount: 2, canGroup: false, isGrouped: true }
  )

  // Group g1 + extra ungrouped zone -> can group together or ungroup
  assert.deepEqual(
    getSelectionGroupMeta({
      zones: [z1, z2],
      shapes: [s1],
      selectedZoneIds: ['z1', 'z2'],
      selectedShapeIds: ['s1'],
    }),
    { totalCount: 3, canGroup: true, isGrouped: true }
  )
})

test('normalizeMarqueeDrag normalizes reverse drags and detects 4px drag threshold', () => {
  const clickLike = normalizeMarqueeDrag({ x: 100, y: 120 }, { x: 103, y: 118 })
  assert.equal(clickLike.isDrag, false)
  assert.deepEqual(clickLike.rect, { left: 100, top: 118, right: 103, bottom: 120 })

  const reverseDrag = normalizeMarqueeDrag({ x: 200, y: 240 }, { x: 50, y: 80 })
  assert.equal(reverseDrag.isDrag, true)
  assert.deepEqual(reverseDrag.rect, { left: 50, top: 80, right: 200, bottom: 240 })
})

test('collectMarqueeMatches returns intersected visible zones and shapes including point paths', () => {
  const bg = makeZone('bg', 'background')
  const zIn = makeZone('z-in', 'text', { position: { x: 100, y: 100, width: 80, height: 40 } })
  const zHidden = makeZone('z-hidden', 'text', { visible: false, position: { x: 110, y: 110, width: 50, height: 50 } })
  const zOut = makeZone('z-out', 'image', { position: { x: 400, y: 400, width: 60, height: 60 } })

  const sRect = makeShape('s-rect', { x: 140, y: 130, width: 50, height: 50 })
  const sHidden = makeShape('s-hidden', { visible: false, x: 120, y: 120, width: 40, height: 40 })
  const sLine = makeShape('s-line', {
    type: 'line',
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    points: [{ x: 160, y: 95 }, { x: 160, y: 150 }],
  })
  const sFar = makeShape('s-far', { x: 500, y: 500, width: 40, height: 40 })

  const result = collectMarqueeMatches(
    { left: 90, top: 90, right: 170, bottom: 160 },
    [bg, zIn, zHidden, zOut],
    [sRect, sHidden, sLine, sFar]
  )
  assert.deepEqual(result, {
    zoneIds: ['z-in'],
    shapeIds: ['s-rect', 's-line'],
  })
})

test('computeMenuPosition keeps context menu fully onscreen on edges and short viewports', () => {
  // Bottom-right corner click flips left & up instead of clipping
  assert.deepEqual(
    computeMenuPosition({ x: 1270, y: 710, menuWidth: 200, menuHeight: 240, viewportWidth: 1280, viewportHeight: 720 }),
    { left: 1070, top: 470, maxHeight: 704 }
  )

  // Tight viewport shorter than menu height clamps top to margin and caps maxHeight
  assert.deepEqual(
    computeMenuPosition({ x: 400, y: 120, menuWidth: 200, menuHeight: 500, viewportWidth: 1280, viewportHeight: 300 }),
    { left: 400, top: 8, maxHeight: 284 }
  )
})

test('computeSubmenuPosition flips horizontally left and shifts vertically above bottom edge', () => {
  assert.deepEqual(
    computeSubmenuPosition({
      itemRect: { left: 1070, right: 1265, top: 590, bottom: 615 },
      subWidth: 160,
      subHeight: 190,
      viewportWidth: 1280,
      viewportHeight: 720,
    }),
    { left: 912, top: 429, maxHeight: 704 }
  )
})

test('computeUnifiedAlignment aligns mixed 3 zones + 1 graphic to shared center and skips locked items', () => {
  // 3 stacked image zones at x=100..220 (center=160) + 1 medal graphic slightly left at x=106..154
  const z1 = makeZone('z1', 'image', { position: { x: 100, y: 120, width: 120, height: 120 } })
  const z2 = makeZone('z2', 'image', { position: { x: 100, y: 260, width: 120, height: 120 } })
  const z3 = makeZone('z3', 'image', { position: { x: 100, y: 400, width: 120, height: 120 } })
  const medal = makeShape('medal', { x: 106, y: 50, width: 48, height: 48 })

  const mixed = computeUnifiedAlignment({
    zones: [z1, z2, z3],
    zoneIds: ['z1', 'z2', 'z3'],
    shapes: [medal],
    shapeIds: ['medal'],
    alignment: 'center-h',
    dims: { width: 1920, height: 1080 },
  })
  // Union x=100..220 -> center=160, so medal aligns to 160 - 24 = 136 (NOT canvas center 960)
  assert.equal(mixed.zonePositions.size, 0)
  assert.deepEqual(mixed.shapeUpdates, [{ id: 'medal', updates: { x: 136 } }])

  // Single shape alone aligns to canvas right; locked shapes stay put
  const single = computeUnifiedAlignment({
    zones: [],
    zoneIds: [],
    shapes: [medal],
    shapeIds: ['medal'],
    alignment: 'center-h',
    dims: { width: 1920, height: 1080 },
  })
  assert.deepEqual(single.shapeUpdates, [{ id: 'medal', updates: { x: 936 } }])

  const s1 = makeShape('s1', { x: 100, y: 50, width: 60, height: 40 })
  const s2 = makeShape('s2', { x: 240, y: 90, width: 80, height: 40 })
  const sLocked = makeShape('s3', { x: 50, y: 10, width: 40, height: 40, locked: true })
  const multiShapes = computeUnifiedAlignment({
    zones: [],
    zoneIds: [],
    shapes: [s1, s2, sLocked],
    shapeIds: ['s1', 's2', 's3'],
    alignment: 'right',
    dims: { width: 1080, height: 1080 },
  })
  assert.deepEqual(multiShapes.shapeUpdates, [{ id: 's1', updates: { x: 260 } }])
})
