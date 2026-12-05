"use client"

import React from 'react'
import { useShallow } from 'zustand/react/shallow'
import DraggableResizable from '@/components/reusable/DraggableResizable'
import { AlignHorizontalJustifyStart, Copy, CopyPlus, Database, EyeOff, ImageIcon, Layers, Lock, MessageSquare, Sparkles, Trash2, Unlink, Unlock } from 'lucide-react'
import { toast } from 'sonner'
import { useFormatBuilder } from './format-builder-context'
import { ZONE_COLORS, getSelectionGroupMeta, getZoneLabel, getZoneZIndex, computeFormulaLayout, normalizeMarqueeDrag, collectMarqueeMatches, type ZoneLayerAction } from './format-builder-utils'
import { ZoneFloatingToolbar } from './zone-floating-toolbar'
import type { FormatZone, BaseZone } from '@/lib/format-types'
import { useDecorationStore, applyShapeLayerOrder, type DecorationShape, type EditorMode } from '@/lib/stores/decoration-store'
import { DecorationShapeRenderer } from '@/components/decorations/DecorationShapeRenderer'
import { sanitizeSVG } from '@/lib/utils/sanitize'
import { configToExpression, expressionToConfig, hasBindingTokens } from '@/lib/data-binding'
import { DataBindingPopover } from '@/components/data-binding'
import { CanvasOverlayProvider } from '@/components/shared/canvas-overlay-context'
import { MultiSelectContextMenu } from '@/components/shared/multi-select-context-menu'
import {
  CanvasContextMenu,
  buildAlignSubmenuItems,
  buildArrangeSubmenuItems,
  type CanvasContextMenuItem,
  type ContextAlignAction,
} from '@/components/shared/canvas-context-menu'
import { ensureZoneFontsLoaded } from '@/lib/typography-registry'
import { buildZoneSurfaceCSS } from '@/lib/format-text-fit'
import {
  getImageShapeCSS,
  getImageShapeDefinition,
  getImageShapeGeometry,
  getImageShapeShadowCSS,
  hasExceededDragThreshold,
  isAspectLockedImageShape,
} from '@/lib/format-image-shapes'
import {
  buildSnapIndex,
  computeAdaptiveSnapThreshold,
  createSmartGuideChannel,
  getShapeVisualSnapRect,
  snapMoveRect,
  snapResizeRect,
  type SmartGuideRenderState,
  type SnapIndex,
  type SnapSourceItem,
} from '@/lib/canvas-smart-guides'
import { CanvasRulerShell, CustomGuideLinesLayer, SmartGuidesOverlay } from './canvas-rulers'
import { PolygonOutlineSvg } from './image-shape-icon'

function DecorationStoreSync({
  skeleton,
  setSkeleton,
  markDirty,
  initialShapeHistory,
  onReconcileShapes,
}: {
  skeleton: any
  setSkeleton: any
  markDirty: () => void
  initialShapeHistory: { past: any[][]; future: any[][] } | null
  onReconcileShapes?: (shapes: DecorationShape[]) => void
}) {
  const shapes = useDecorationStore(s => s.shapes)
  const isInitialized = React.useRef(false)
  const seededShapesRef = React.useRef<any[] | null>(null)
  const prevModeRef = React.useRef<EditorMode>('template')

  // On mount: isolate FormatBuilder inside activeMode='custom-format' so edits
  // never overwrite the main editor's persisted chartShapes or templateShapes.
  React.useEffect(() => {
    if (!isInitialized.current && skeleton) {
      prevModeRef.current = useDecorationStore.getState().activeMode || 'template'
      const cloneList = (items?: unknown[]) =>
        items && items.length > 0 ? JSON.parse(JSON.stringify(items)) : []
      const formatDecorations = cloneList(skeleton.decorations)
      seededShapesRef.current = formatDecorations

      useDecorationStore.setState({
        activeMode: 'custom-format',
        formatShapes: formatDecorations,
        shapes: formatDecorations,
        selectedShapeId: null,
        selectedShapeIds: [],
        drawingMode: null,
        pastShapes: cloneList(initialShapeHistory?.past),
        futureShapes: cloneList(initialShapeHistory?.future)
      })
      isInitialized.current = true
    }
  }, [skeleton, initialShapeHistory])

  React.useEffect(() => {
    // When leaving Format Builder, restore the previous activeMode and its persisted shapes.
    return () => {
      isInitialized.current = false
      seededShapesRef.current = null
      const restoreMode = prevModeRef.current === 'custom-format' ? 'template' : prevModeRef.current
      useDecorationStore.setState((state) => ({
        activeMode: restoreMode,
        formatShapes: [],
        shapes: restoreMode === 'template' ? state.templateShapes : state.chartShapes,
        selectedShapeId: null,
        selectedShapeIds: [],
        drawingMode: null,
        pastShapes: [],
        futureShapes: []
      }))
    }
  }, [])

  React.useEffect(() => {
    if (!isInitialized.current) return
    if (seededShapesRef.current !== null) {
      if (shapes !== seededShapesRef.current) return
      seededShapesRef.current = null
      return
    }
    markDirty()
    setSkeleton((prev: any) => ({ ...prev, decorations: shapes }))
    onReconcileShapes?.(shapes)
  }, [shapes, setSkeleton, markDirty, onReconcileShapes])

  return null
}

export function FormatBuilderCanvas() {
  const {
    skeleton, selectedZone, selectedZoneId, setSelectedZoneId,
    selectedZoneIds, setSelectedZoneIds, toggleZoneSelection, clearZoneMultiSelect,
    activeGroupId, suppressNextZoneClearRef,
    zoom, showGuides, showRulers, setShowRulers, smartGuidesEnabled, customGuides,
    addCustomGuide, updateCustomGuide, removeCustomGuide, clearCustomGuides, gridSize,
    updateZone, updateZonePosition, moveSelectedZones, duplicateZone, duplicateSelectedZones, duplicateZoneIncrementRank, setSkeleton, deleteZone, deleteSelectedZones,
    toggleZoneLock, toggleZoneVisibility, reorderZoneLayer, reorderGroupLayer, alignZone, distributeZones,
    createGroupFromSelection, ungroupSelection, selectGroup, duplicateGroup, reconcileAfterShapeChange,
    commitZoneHistory, undoZones, redoZones, markDirty, initialShapeHistory,
    panMode, marqueeMode, setMarqueeMode, panOffset, setPanOffset
  } = useFormatBuilder()

  const {
    selectedShapeId,
    selectedShapeIds,
    shapes: decoShapes,
    setSelectedShapeId,
    duplicateShape,
    duplicateShapes,
    duplicateShapeIncrementRank,
    removeShape,
    removeShapes,
    setShapesLocked,
    setShapesVisible,
  } = useDecorationStore(
    useShallow(s => ({
      selectedShapeId: s.selectedShapeId,
      selectedShapeIds: s.selectedShapeIds,
      shapes: s.shapes,
      setSelectedShapeId: s.setSelectedShapeId,
      duplicateShape: s.duplicateShape,
      duplicateShapes: s.duplicateShapes,
      duplicateShapeIncrementRank: s.duplicateShapeIncrementRank,
      removeShape: s.removeShape,
      removeShapes: s.removeShapes,
      setShapesLocked: s.setShapesLocked,
      setShapesVisible: s.setShapesVisible,
    }))
  )

  React.useEffect(() => {
    ensureZoneFontsLoaded(skeleton.zones)
  }, [skeleton.zones])
  const skipNextZoneClearRef = suppressNextZoneClearRef
  const [isZoneInteracting, setIsZoneInteracting] = React.useState(false)
  const [zoneContextMenu, setZoneContextMenu] = React.useState<{
    zoneId: string
    x: number
    y: number
  } | null>(null)
  const [shapeContextMenu, setShapeContextMenu] = React.useState<{
    shapeId: string
    x: number
    y: number
  } | null>(null)
  const [multiContextMenu, setMultiContextMenu] = React.useState<{
    x: number
    y: number
  } | null>(null)

  const clearContextMenus = React.useCallback(() => {
    setZoneContextMenu(null)
    setShapeContextMenu(null)
    setMultiContextMenu(null)
  }, [])

  // Keep single-click zone selection and decoration selection mutually exclusive
  // while preserving mixed marquee selections across zones + graphic shapes.
  React.useEffect(() => {
    if (selectedShapeId || selectedShapeIds.length > 0) {
      if (skipNextZoneClearRef.current) {
        skipNextZoneClearRef.current = false
        return
      }
      setSelectedZoneId(null)
      clearContextMenus()
    }
  }, [selectedShapeId, selectedShapeIds.length, setSelectedZoneId, clearContextMenus])

  const handleBeforeShapeSelect = React.useCallback((isShift: boolean, keepZones: boolean) => {
    if (isShift) {
      skipNextZoneClearRef.current = keepZones
    } else {
      skipNextZoneClearRef.current = false
      if (selectedZoneIds.length > 0) clearZoneMultiSelect()
    }
    clearContextMenus()
  }, [selectedZoneIds.length, clearZoneMultiSelect, skipNextZoneClearRef, clearContextMenus])

  const handleGroupClick = React.useCallback((groupId: string): 'mixed' | 'shapes' | false => {
    const hasZones = skeletonRef.current.zones.some(z => z.groupId === groupId && z.type !== 'background')
    selectGroup(groupId)
    clearContextMenus()
    return hasZones ? 'mixed' : 'shapes'
  }, [selectGroup, clearContextMenus])

  const handleShapeDoubleClick = React.useCallback((shapeId: string) => {
    clearZoneMultiSelect()
    setSelectedShapeId(shapeId)
    clearContextMenus()
  }, [clearZoneMultiSelect, setSelectedShapeId, clearContextMenus])

  const openMultiContextMenu = React.useCallback((e: React.MouseEvent) => {
    if (panMode || marqueeMode) return
    e.preventDefault()
    e.stopPropagation()
    setZoneContextMenu(null)
    setShapeContextMenu(null)
    setMultiContextMenu({ x: e.clientX, y: e.clientY })
  }, [panMode, marqueeMode])

  const openZoneContextMenu = React.useCallback((zone: FormatZone, e: React.MouseEvent) => {
    if (panMode || marqueeMode || zone.type === 'background') return
    const isMultiSelectedZone =
      selectedZoneIds.includes(zone.id) &&
      (selectedZoneIds.length > 1 || selectedShapeIds.length > 0)
    if (isMultiSelectedZone) {
      openMultiContextMenu(e)
      return
    }
    if (zone.groupId) {
      const isIndividuallyDrilledIn =
        !activeGroupId &&
        selectedZoneId === zone.id &&
        selectedZoneIds.length === 1 &&
        selectedShapeIds.length === 0
      if (!isIndividuallyDrilledIn) {
        selectGroup(zone.groupId)
        openMultiContextMenu(e)
        return
      }
    }
    e.preventDefault()
    e.stopPropagation()
    setSelectedZoneId(zone.id)
    setSelectedShapeId(null)
    setMultiContextMenu(null)
    setShapeContextMenu(null)
    setZoneContextMenu({
      zoneId: zone.id,
      x: e.clientX,
      y: e.clientY,
    })
  }, [panMode, marqueeMode, activeGroupId, selectedZoneId, selectedZoneIds, selectedShapeIds.length, openMultiContextMenu, selectGroup, setSelectedZoneId, setSelectedShapeId])

  const openShapeContextMenu = React.useCallback((shape: DecorationShape, e: React.MouseEvent) => {
    if (panMode || marqueeMode) return
    e.preventDefault()
    e.stopPropagation()
    const isMultiSelectedShape =
      selectedShapeIds.includes(shape.id) &&
      (selectedShapeIds.length > 1 || selectedZoneIds.length > 0)
    if (isMultiSelectedShape) {
      openMultiContextMenu(e)
      return
    }
    if (shape.groupId) {
      const isIndividuallyDrilledIn =
        !activeGroupId &&
        selectedShapeIds.length === 1 &&
        selectedShapeIds[0] === shape.id &&
        selectedZoneIds.length === 0
      if (!isIndividuallyDrilledIn) {
        selectGroup(shape.groupId)
        openMultiContextMenu(e)
        return
      }
    }
    if (selectedZoneIds.length > 0 || selectedZoneId) {
      clearZoneMultiSelect()
    }
    setSelectedShapeId(shape.id)
    setZoneContextMenu(null)
    setMultiContextMenu(null)
    setShapeContextMenu({
      shapeId: shape.id,
      x: e.clientX,
      y: e.clientY,
    })
  }, [panMode, marqueeMode, activeGroupId, selectedZoneId, selectedZoneIds.length, selectedShapeIds, openMultiContextMenu, selectGroup, clearZoneMultiSelect, setSelectedShapeId])

  const [isDragging, setIsDragging] = React.useState(false)
  const [dragStart, setDragStart] = React.useState({ x: 0, y: 0 })
  const scrollContainerRef = React.useRef<HTMLDivElement>(null)
  const scaledSurfaceRef = React.useRef<HTMLDivElement>(null)
  const [overlayEl, setOverlayEl] = React.useState<HTMLDivElement | null>(null)
  const smartGuideChannel = React.useMemo(() => createSmartGuideChannel(), [])
  const zoneSnapIndexRef = React.useRef<SnapIndex | null>(null)
  const skeletonRef = React.useRef(skeleton)
  skeletonRef.current = skeleton
  const selectionStateRef = React.useRef({
    selectedZoneId,
    selectedZoneIds,
    selectedShapeId,
    selectedShapeIds,
  })
  selectionStateRef.current = {
    selectedZoneId,
    selectedZoneIds,
    selectedShapeId,
    selectedShapeIds,
  }
  const snapMetaRef = React.useRef({ zoom, gridSize, smartGuidesEnabled, customGuides })
  snapMetaRef.current = { zoom, gridSize, smartGuidesEnabled, customGuides }

  const collectZoneSnapItems = React.useCallback((): SnapSourceItem[] => {
    const items: SnapSourceItem[] = []
    for (const z of skeletonRef.current.zones) {
      if (z.type === 'background' || z.visible === false || !z.position) continue
      items.push({
        id: z.id,
        x: z.position.x,
        y: z.position.y,
        width: z.position.width,
        height: z.position.height,
        kind: 'zone',
      })
    }
    return items
  }, [])

  const buildUnifiedSnapIndex = React.useCallback((activeIds: ReadonlySet<string>): SnapIndex => {
    const items = collectZoneSnapItems()
    for (const s of useDecorationStore.getState().shapes) {
      if (s.visible === false) continue
      items.push(getShapeVisualSnapRect(s))
    }
    return buildSnapIndex({
      items,
      activeIds,
      bounds: skeletonRef.current.dimensions,
      customGuides: snapMetaRef.current.customGuides,
    })
  }, [collectZoneSnapItems])

  const endSmartGuideGesture = React.useCallback(() => {
    zoneSnapIndexRef.current = null
    smartGuideChannel.publish(null)
  }, [smartGuideChannel])

  const publishSmartGuides = React.useCallback((state: SmartGuideRenderState | null) => {
    smartGuideChannel.publish(state)
  }, [smartGuideChannel])
  const marqueeStartRef = React.useRef<{
    x: number
    y: number
    additive: boolean
    startedInMarqueeMode: boolean
    startedOnFrameBorder: boolean
  } | null>(null)
  const marqueeOverlayRef = React.useRef<HTMLDivElement>(null)
  const justFinishedMarqueeRef = React.useRef(false)
  const justFinishedGroupActionRef = React.useRef(false)
  const [isMarqueeDragging, setIsMarqueeDragging] = React.useState(false)

  // Rigid multi-zone group drag state (clamps delta once to the group bounding box so internal spacing never shifts)
  const groupDragRef = React.useRef<{
    startClientX: number
    startClientY: number
    hasMoved: boolean
    startCanvasX: number
    startCanvasY: number
    groupMinX: number
    groupMinY: number
    groupMaxX: number
    groupMaxY: number
    initialPositions: Map<string, { x: number; y: number; width: number; height: number }>
    initialShapes: Map<string, DecorationShape>
  } | null>(null)
  const [isGroupDragging, setIsGroupDragging] = React.useState(false)

  // Uniform proportional group resize state
  const groupResizeRef = React.useRef<{
    corner: 'nw' | 'ne' | 'sw' | 'se'
    startClientX: number
    startClientY: number
    hasMoved: boolean
    startCanvasX: number
    startCanvasY: number
    edgeAnchorX: number
    edgeAnchorY: number
    edgeMaxScale: number
    centerX: number
    centerY: number
    centerMaxScale: number
    origW: number
    origH: number
    minScale: number
    initialZones: Map<string, {
      position: { x: number; y: number; width: number; height: number }
      fontSize?: number
      valueSize?: number
      labelSize?: number
      borderRadius?: number
    }>
  } | null>(null)
  const [isGroupResizing, setIsGroupResizing] = React.useState(false)
  const [groupResizePct, setGroupResizePct] = React.useState<number | null>(null)

  const toCanvasCoords = React.useCallback((clientX: number, clientY: number) => {
    const el = scaledSurfaceRef.current
    if (!el) return { x: 0, y: 0 }
    const rect = el.getBoundingClientRect()
    return {
      x: (clientX - rect.left) / zoom,
      y: (clientY - rect.top) / zoom,
    }
  }, [zoom])

  const isOverNativeScrollbar = (el: HTMLElement | null, clientX: number, clientY: number): boolean => {
    const scroller = scrollContainerRef.current
    if (!scroller || el !== scroller) return false
    const r = scroller.getBoundingClientRect()
    return clientX - r.left >= scroller.clientWidth || clientY - r.top >= scroller.clientHeight
  }

  const isEmptyMarqueeStartTarget = React.useCallback((
    target: EventTarget | null,
    clientX: number,
    clientY: number
  ): boolean => {
    const el = target as HTMLElement | null
    if (!el || isOverNativeScrollbar(el, clientX, clientY)) return false
    if (overlayEl && overlayEl.contains(el)) return false
    if (el.closest('[data-zone-id], [data-shape-id], button, input, select, textarea, [role="menuitem"]')) {
      return false
    }
    return (
      el === scrollContainerRef.current ||
      el === scaledSurfaceRef.current ||
      el.classList.contains('canvas-bg-container') ||
      el.classList.contains('canvas-container') ||
      el.classList.contains('canvas-bg-surface') ||
      el.hasAttribute('data-canvas-frame-border')
    )
  }, [overlayEl])

  const handleMouseDown = React.useCallback((e: React.MouseEvent) => {
    if (e.button !== 0) return
    if (panMode) {
      setIsDragging(true)
      setDragStart({
        x: e.clientX - panOffset.x,
        y: e.clientY - panOffset.y
      })
      e.preventDefault()
      e.stopPropagation()
      return
    }

    const startMarquee = (startedInMarqueeMode: boolean, startedOnFrameBorder: boolean) => {
      if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) {
        document.activeElement.blur()
      }
      const pt = toCanvasCoords(e.clientX, e.clientY)
      clearContextMenus()
      marqueeStartRef.current = {
        x: pt.x,
        y: pt.y,
        additive: e.shiftKey,
        startedInMarqueeMode,
        startedOnFrameBorder,
      }
      setIsMarqueeDragging(true)
      e.preventDefault()
      e.stopPropagation()
    }

    if (marqueeMode) {
      if (isOverNativeScrollbar(e.target as HTMLElement | null, e.clientX, e.clientY)) return
      startMarquee(true, false)
      return
    }

    // Normal cursor: clicking & dragging on empty workspace starts a marquee selection box
    if (useDecorationStore.getState().drawingMode) return
    if (!isEmptyMarqueeStartTarget(e.target, e.clientX, e.clientY)) return
    const targetEl = e.target as HTMLElement | null
    startMarquee(false, Boolean(targetEl?.hasAttribute('data-canvas-frame-border')))
  }, [panMode, panOffset, marqueeMode, toCanvasCoords, isEmptyMarqueeStartTarget])

  // Marquee drag tracking (rAF DOM-ref overlay avoids React re-renders during drag)
  React.useEffect(() => {
    if (!isMarqueeDragging) return

    let rafId: number | null = null
    let lastClientX = 0
    let lastClientY = 0

    const hideOverlay = () => {
      const boxEl = marqueeOverlayRef.current
      if (boxEl) boxEl.style.display = 'none'
    }

    const syncOverlay = () => {
      rafId = null
      const start = marqueeStartRef.current
      const boxEl = marqueeOverlayRef.current
      if (!start || !boxEl) return
      const pt = toCanvasCoords(lastClientX, lastClientY)
      const { rect, isDrag } = normalizeMarqueeDrag(start, pt)
      if (!isDrag && !start.startedInMarqueeMode) {
        boxEl.style.display = 'none'
        return
      }
      boxEl.style.display = 'block'
      boxEl.style.left = `${rect.left}px`
      boxEl.style.top = `${rect.top}px`
      boxEl.style.width = `${rect.right - rect.left}px`
      boxEl.style.height = `${rect.bottom - rect.top}px`
    }

    const handleMove = (e: MouseEvent) => {
      lastClientX = e.clientX
      lastClientY = e.clientY
      if (rafId === null) {
        rafId = requestAnimationFrame(syncOverlay)
      }
    }

    const handleUp = (e: MouseEvent) => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId)
        rafId = null
      }
      hideOverlay()

      const start = marqueeStartRef.current
      marqueeStartRef.current = null
      setIsMarqueeDragging(false)

      if (!start) return
      const pt = toCanvasCoords(e.clientX, e.clientY)
      const { rect, isDrag } = normalizeMarqueeDrag(start, pt)

      if (isDrag) {
        // Suppress the synthetic click event fired immediately after mouseup
        justFinishedMarqueeRef.current = true
        setTimeout(() => {
          justFinishedMarqueeRef.current = false
        }, 0)

        const decoState = useDecorationStore.getState()
        const { zoneIds: matchedZones, shapeIds: matchedShapes } = collectMarqueeMatches(
          rect,
          skeletonRef.current.zones,
          decoState.shapes
        )

        const cur = selectionStateRef.current
        const nextZones = start.additive
          ? Array.from(new Set([...cur.selectedZoneIds, ...matchedZones]))
          : matchedZones
        const nextShapes = start.additive
          ? Array.from(new Set([...cur.selectedShapeIds, ...matchedShapes]))
          : matchedShapes

        const sameIds = (a: readonly string[], b: readonly string[]) =>
          a.length === b.length && a.every((id, idx) => id === b[idx])
        const nextSingleShapeId = nextShapes.length === 1 ? nextShapes[0] : null
        const shapeEffectWillRun =
          nextShapes.length > 0 &&
          (nextSingleShapeId !== cur.selectedShapeId || nextShapes.length !== cur.selectedShapeIds.length)

        if (nextZones.length > 0 && shapeEffectWillRun) {
          skipNextZoneClearRef.current = true
        }
        if (nextZones.length > 0) {
          if (!sameIds(cur.selectedZoneIds, nextZones)) setSelectedZoneIds(nextZones)
        } else if (cur.selectedZoneIds.length > 0 || cur.selectedZoneId) {
          clearZoneMultiSelect()
        }
        if (nextShapes.length > 0) {
          if (!sameIds(cur.selectedShapeIds, nextShapes)) decoState.setSelectedShapeIds(nextShapes)
        } else if (cur.selectedShapeIds.length > 0 || cur.selectedShapeId) {
          decoState.clearMultiSelect()
        }
        if (start.startedInMarqueeMode && (nextZones.length > 0 || nextShapes.length > 0)) {
          // Return to select/move mode so user can immediately drag or align the selection
          setMarqueeMode(false)
        }
      } else if (!start.additive && !start.startedOnFrameBorder) {
        const cur = selectionStateRef.current
        const decoState = useDecorationStore.getState()
        if (cur.selectedZoneIds.length > 0 || cur.selectedZoneId) {
          clearZoneMultiSelect()
        }
        if (decoState.selectedShapeIds.length > 0 || decoState.selectedShapeId) {
          decoState.clearMultiSelect()
        }
      }
    }

    const cancelMarquee = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId)
        rafId = null
      }
      hideOverlay()
      marqueeStartRef.current = null
      setIsMarqueeDragging(false)
    }

    const handleBlurKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cancelMarquee()
    }

    window.addEventListener('mousemove', handleMove)
    window.addEventListener('mouseup', handleUp)
    window.addEventListener('blur', cancelMarquee)
    window.addEventListener('keydown', handleBlurKey)
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId)
      hideOverlay()
      window.removeEventListener('mousemove', handleMove)
      window.removeEventListener('mouseup', handleUp)
      window.removeEventListener('blur', cancelMarquee)
      window.removeEventListener('keydown', handleBlurKey)
    }
  }, [isMarqueeDragging, toCanvasCoords, setSelectedZoneIds, setMarqueeMode, clearZoneMultiSelect])

  // Rigid multi-zone group drag effect (rAF-throttled + smart alignment / magnetic grid snap)
  React.useEffect(() => {
    if (!isGroupDragging) return
    let rafId: number | null = null
    let lastEv: { x: number; y: number; altKey: boolean } | null = null
    let lastApplied: { dx: number; dy: number } | null = null
    let groupSnapIndex: SnapIndex | null = null

    const applyMove = (clientX: number, clientY: number, altKey: boolean) => {
      const g = groupDragRef.current
      if (!g) return
      if (!g.hasMoved) {
        if (!hasExceededDragThreshold(g.startClientX, g.startClientY, clientX, clientY)) return
        g.hasMoved = true
        if (g.initialPositions.size > 0) commitZoneHistory()
        if (g.initialShapes.size > 0) useDecorationStore.getState().commitHistory()
        groupSnapIndex = buildUnifiedSnapIndex(new Set([...g.initialPositions.keys(), ...g.initialShapes.keys()]))
        document.body.style.cursor = 'grabbing'
      }
      const pt = toCanvasCoords(clientX, clientY)
      const meta = snapMetaRef.current
      const rawGroupRect = {
        x: g.groupMinX + (pt.x - g.startCanvasX),
        y: g.groupMinY + (pt.y - g.startCanvasY),
        width: Math.max(1, g.groupMaxX - g.groupMinX),
        height: Math.max(1, g.groupMaxY - g.groupMinY),
      }
      let clampedDx = Math.round(rawGroupRect.x - g.groupMinX)
      let clampedDy = Math.round(rawGroupRect.y - g.groupMinY)
      if (groupSnapIndex) {
        const { rect: snapped, guides } = snapMoveRect(rawGroupRect, groupSnapIndex, {
          threshold: computeAdaptiveSnapThreshold(meta.zoom),
          gridSize: meta.gridSize,
          altKey,
          smartEnabled: meta.smartGuidesEnabled,
        })
        clampedDx = Math.round(snapped.x - g.groupMinX)
        clampedDy = Math.round(snapped.y - g.groupMinY)
        smartGuideChannel.publish(guides)
      }
      clampedDx = Math.max(-g.groupMinX, Math.min(skeleton.dimensions.width - g.groupMaxX, clampedDx))
      clampedDy = Math.max(-g.groupMinY, Math.min(skeleton.dimensions.height - g.groupMaxY, clampedDy))
      if (lastApplied && lastApplied.dx === clampedDx && lastApplied.dy === clampedDy) return
      lastApplied = { dx: clampedDx, dy: clampedDy }

      if (g.initialPositions.size > 0) {
        setSkeleton(prev => ({
          ...prev,
          zones: prev.zones.map(z => {
            const orig = g.initialPositions.get(z.id)
            if (!orig) return z
            return { ...z, position: { ...orig, x: orig.x + clampedDx, y: orig.y + clampedDy } } as FormatZone
          }),
        }))
      }
      if (g.initialShapes.size > 0) {
        const shapeUpdates = Array.from(g.initialShapes.values()).map(s => ({
          id: s.id,
          updates: {
            x: s.x + clampedDx,
            y: s.y + clampedDy,
            ...(s.points ? { points: s.points.map(p => ({ x: p.x + clampedDx, y: p.y + clampedDy })) } : {}),
          },
        }))
        useDecorationStore.getState().updateShapes(shapeUpdates, true)
      }
    }

    const handleMove = (e: MouseEvent) => {
      lastEv = { x: e.clientX, y: e.clientY, altKey: e.altKey }
      if (rafId === null) {
        rafId = requestAnimationFrame(() => {
          rafId = null
          if (lastEv) applyMove(lastEv.x, lastEv.y, lastEv.altKey)
        })
      }
    }

    const handleAltToggle = (e: KeyboardEvent) => {
      if (!e.repeat && e.key === 'Alt' && lastEv) {
        applyMove(lastEv.x, lastEv.y, e.altKey)
      }
    }

    const handleUp = (e: MouseEvent) => {
      if (rafId !== null) { cancelAnimationFrame(rafId); rafId = null }
      const g = groupDragRef.current
      if (g && (g.hasMoved || hasExceededDragThreshold(g.startClientX, g.startClientY, e.clientX, e.clientY))) {
        applyMove(e.clientX, e.clientY, e.altKey)
      }
      groupSnapIndex = null
      smartGuideChannel.publish(null)
      groupDragRef.current = null
      setIsGroupDragging(false)
      document.body.style.cursor = ''
      justFinishedGroupActionRef.current = true
      setTimeout(() => { justFinishedGroupActionRef.current = false }, 0)
    }

    window.addEventListener('mousemove', handleMove)
    window.addEventListener('mouseup', handleUp)
    window.addEventListener('keydown', handleAltToggle)
    window.addEventListener('keyup', handleAltToggle)
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId)
      groupSnapIndex = null
      smartGuideChannel.publish(null)
      document.body.style.cursor = ''
      window.removeEventListener('mousemove', handleMove)
      window.removeEventListener('mouseup', handleUp)
      window.removeEventListener('keydown', handleAltToggle)
      window.removeEventListener('keyup', handleAltToggle)
    }
  }, [isGroupDragging, toCanvasCoords, skeleton.dimensions.width, skeleton.dimensions.height, setSkeleton, commitZoneHistory, buildUnifiedSnapIndex, smartGuideChannel])

  // Uniform proportional group resize effect (rAF-throttled + continuous normalized scale)
  React.useEffect(() => {
    if (!isGroupResizing) return
    let rafId: number | null = null
    let lastEv: { x: number; y: number; altKey: boolean } | null = null
    let lastScale: number | null = null
    let lastAlt: boolean | null = null

    const applyResize = (clientX: number, clientY: number, altKey: boolean) => {
      const r = groupResizeRef.current
      if (!r) return
      if (!r.hasMoved) {
        if (!hasExceededDragThreshold(r.startClientX, r.startClientY, clientX, clientY)) return
        r.hasMoved = true
        commitZoneHistory()
        document.body.style.cursor = (r.corner === 'nw' || r.corner === 'se') ? 'nwse-resize' : 'nesw-resize'
      }
      const pt = toCanvasCoords(clientX, clientY)
      const dx = pt.x - r.startCanvasX
      const dy = pt.y - r.startCanvasY
      const dirX = r.corner === 'se' || r.corner === 'ne' ? 1 : -1
      const dirY = r.corner === 'se' || r.corner === 'sw' ? 1 : -1
      const factor = altKey ? 2 : 1
      const anchorX = altKey ? r.centerX : r.edgeAnchorX
      const anchorY = altKey ? r.centerY : r.edgeAnchorY
      const maxScale = altKey ? r.centerMaxScale : r.edgeMaxScale
      const rawScale = ((1 + (factor * dirX * dx) / Math.max(1, r.origW)) + (1 + (factor * dirY * dy) / Math.max(1, r.origH))) / 2
      const uniformScale = Math.max(r.minScale, Math.min(maxScale, rawScale))
      if (lastScale !== null && lastAlt === altKey && Math.abs(uniformScale - lastScale) < 1e-4) return
      lastScale = uniformScale
      lastAlt = altKey

      setGroupResizePct(Math.round(uniformScale * 100))

      setSkeleton(prev => ({
        ...prev,
        zones: prev.zones.map(z => {
          const orig = r.initialZones.get(z.id)
          if (!orig) return z
          const p = orig.position
          const locked1to1 = z.type === 'image' && isAspectLockedImageShape((z as any).style?.shape)
          const scaledW = Math.max(12, Math.round(p.width * uniformScale))
          const scaledH = locked1to1 ? scaledW : Math.max(12, Math.round(p.height * uniformScale))
          const nextPosition = {
            x: Math.round(anchorX + (p.x - anchorX) * uniformScale),
            y: Math.round(anchorY + (p.y - anchorY) * uniformScale),
            width: scaledW,
            height: scaledH,
          }
          const nextStyle: Record<string, any> = { ...((z as any).style || {}) }
          if (typeof orig.fontSize === 'number') nextStyle.fontSize = Math.max(8, Math.round(orig.fontSize * uniformScale))
          if (typeof orig.valueSize === 'number') nextStyle.valueSize = Math.max(10, Math.round(orig.valueSize * uniformScale))
          if (typeof orig.labelSize === 'number') nextStyle.labelSize = Math.max(8, Math.round(orig.labelSize * uniformScale))
          if (typeof orig.borderRadius === 'number' && orig.borderRadius > 0 && orig.borderRadius < 500) {
            nextStyle.borderRadius = Math.max(0, Math.round(orig.borderRadius * uniformScale))
          }
          return { ...z, position: nextPosition, style: nextStyle } as FormatZone
        }),
      }))
    }

    const schedule = (ev: { x: number; y: number; altKey: boolean }) => {
      lastEv = ev
      if (rafId === null) {
        rafId = requestAnimationFrame(() => {
          rafId = null
          if (lastEv) applyResize(lastEv.x, lastEv.y, lastEv.altKey)
        })
      }
    }

    const handleMove = (e: MouseEvent) => schedule({ x: e.clientX, y: e.clientY, altKey: e.altKey })
    const handleAltToggle = (e: KeyboardEvent) => {
      if (e.key !== 'Alt') return
      e.preventDefault()
      if (e.repeat || !lastEv) return
      schedule({ x: lastEv.x, y: lastEv.y, altKey: e.altKey })
    }

    const handleUp = (e: MouseEvent) => {
      if (rafId !== null) { cancelAnimationFrame(rafId); rafId = null }
      const r = groupResizeRef.current
      if (r && (r.hasMoved || hasExceededDragThreshold(r.startClientX, r.startClientY, e.clientX, e.clientY))) {
        applyResize(e.clientX, e.clientY, e.altKey)
      }
      groupResizeRef.current = null
      setIsGroupResizing(false)
      setGroupResizePct(null)
      document.body.style.cursor = ''
      justFinishedGroupActionRef.current = true
      setTimeout(() => { justFinishedGroupActionRef.current = false }, 0)
    }

    window.addEventListener('mousemove', handleMove)
    window.addEventListener('mouseup', handleUp)
    window.addEventListener('keydown', handleAltToggle)
    window.addEventListener('keyup', handleAltToggle)
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId)
      document.body.style.cursor = ''
      window.removeEventListener('mousemove', handleMove)
      window.removeEventListener('mouseup', handleUp)
      window.removeEventListener('keydown', handleAltToggle)
      window.removeEventListener('keyup', handleAltToggle)
    }
  }, [isGroupResizing, toCanvasCoords, setSkeleton, commitZoneHistory])

  React.useEffect(() => {
    if (!isDragging) return

    const handleMouseMove = (e: MouseEvent) => {
      setPanOffset({
        x: e.clientX - dragStart.x,
        y: e.clientY - dragStart.y
      })
    }

    const handleMouseUp = () => {
      setIsDragging(false)
    }

    window.addEventListener('mousemove', handleMouseMove)
    window.addEventListener('mouseup', handleMouseUp)

    return () => {
      window.removeEventListener('mousemove', handleMouseMove)
      window.removeEventListener('mouseup', handleMouseUp)
    }
  }, [isDragging, dragStart, setPanOffset])

  const dims = skeleton.dimensions
  const palette = skeleton.colorPalette
  const scale = zoom
  const bounds = React.useMemo(() => ({ width: dims.width, height: dims.height }), [dims.width, dims.height])

  // ── Keyboard handlers (Undo/Redo, Ctrl+R Rulers, Delete/Backspace, Escape to clear) ──
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement).isContentEditable) return

      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'r') {
        e.preventDefault()
        setShowRulers(prev => !prev)
        return
      }

      const decoState = useDecorationStore.getState()
      const hasShapeSelection = Boolean(decoState.selectedShapeId || decoState.selectedShapeIds.length > 0)

      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
        if (!hasShapeSelection) {
          if (undoZones()) {
            e.preventDefault()
          } else if (decoState.canUndo()) {
            e.preventDefault()
            decoState.undoShapeAction()
          }
        } else if (selectedZoneIds.length > 0) {
          undoZones()
        }
        return
      }

      if ((e.metaKey || e.ctrlKey) && ((e.shiftKey && e.key.toLowerCase() === 'z') || e.key.toLowerCase() === 'y')) {
        if (!hasShapeSelection) {
          if (redoZones()) {
            e.preventDefault()
          } else if (decoState.canRedo()) {
            e.preventDefault()
            decoState.redoShapeAction()
          }
        } else if (selectedZoneIds.length > 0) {
          redoZones()
        }
        return
      }

      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'g') {
        e.preventDefault()
        if (e.shiftKey) {
          ungroupSelection()
        } else {
          const created = createGroupFromSelection()
          if (created) toast.success('Grouped selected items')
        }
        return
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedZoneIds.length > 0 || selectedZoneId) {
          e.preventDefault()
          const targetIds = selectedZoneIds.length > 0 ? selectedZoneIds : (selectedZoneId ? [selectedZoneId] : [])
          const anyLocked = skeletonRef.current.zones.some(z => targetIds.includes(z.id) && z.locked)
          if (anyLocked) {
            toast.info('Object is locked — unlock before deleting')
          }
          deleteSelectedZones()
        }
      } else if (e.key === 'Escape') {
        if (marqueeMode) setMarqueeMode(false)
        if (selectedZoneIds.length > 0 || selectedZoneId) clearZoneMultiSelect()
        if (selectedShapeIds.length > 0 || selectedShapeId) decoState.clearMultiSelect()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [selectedZoneId, selectedZoneIds.length, selectedShapeId, selectedShapeIds.length, deleteSelectedZones, createGroupFromSelection, ungroupSelection, marqueeMode, setMarqueeMode, clearZoneMultiSelect, undoZones, redoZones, setShowRulers])

  return (
    <>
      <DecorationStoreSync
        skeleton={skeleton}
        setSkeleton={setSkeleton}
        markDirty={markDirty}
        initialShapeHistory={initialShapeHistory}
        onReconcileShapes={reconcileAfterShapeChange}
      />
      <CanvasRulerShell
        showRulers={showRulers}
        zoom={zoom}
        dims={dims}
        panOffset={panOffset}
        gridSize={gridSize}
        customGuidesCount={customGuides.length}
        scaledSurfaceRef={scaledSurfaceRef}
        scrollContainerRef={scrollContainerRef}
        onAddGuide={addCustomGuide}
        onClearGuides={clearCustomGuides}
      >
      <div
        ref={scrollContainerRef}
        className={`flex-1 overflow-auto flex canvas-wrapper ${
          panMode
            ? (isDragging ? 'cursor-grabbing select-none' : 'cursor-grab')
            : marqueeMode
              ? 'cursor-crosshair select-none'
              : ''
        }`}
        onMouseDown={handleMouseDown}
        onClick={(e) => { 
          if (e.shiftKey || panMode || marqueeMode || justFinishedMarqueeRef.current || justFinishedGroupActionRef.current) return
          const target = e.target as HTMLElement
          if (
            target.classList.contains('canvas-wrapper') || 
            target.classList.contains('canvas-bg-container') ||
            target.classList.contains('canvas-container') ||
            target.classList.contains('canvas-bg-surface')
          ) {
            const cur = selectionStateRef.current
            if (cur.selectedZoneIds.length > 0 || cur.selectedZoneId) clearZoneMultiSelect()
            if (cur.selectedShapeIds.length > 0 || cur.selectedShapeId) setSelectedShapeId(null)
          }
        }}
      >
        <div 
          className="m-auto p-3 flex items-center justify-center canvas-bg-container"
          style={{
            transform: `translate(${panOffset.x}px, ${panOffset.y}px)`,
          }}
        >
          <div
            className="relative canvas-container"
            style={{ width: dims.width * scale, height: dims.height * scale }}
          >
          {/* Scaled surface */}
          <div
            ref={scaledSurfaceRef}
            className="absolute inset-0 origin-top-left rounded-lg shadow-2xl overflow-hidden"
            style={{
              width: dims.width,
              height: dims.height,
              transform: `scale(${scale})`,
              transformOrigin: 'top left',
            }}
            onContextMenu={(e) => {
              if (selectedShapeIds.length >= 1 && (selectedZoneIds.length >= 1 || selectedShapeIds.length > 1)) {
                const target = e.target as Element | null
                const pt = toCanvasCoords(e.clientX, e.clientY)
                let inMultiShapeRect = false
                if (selectedShapeIds.length > 1) {
                  let minX = Infinity, minY = Infinity, maxR = -Infinity, maxB = -Infinity
                  const sSet = new Set(selectedShapeIds)
                  for (const s of decoShapes) {
                    if (!sSet.has(s.id) || !s.visible) continue
                    const b = getShapeVisualSnapRect(s)
                    if (b.x < minX) minX = b.x
                    if (b.y < minY) minY = b.y
                    if (b.x + b.width > maxR) maxR = b.x + b.width
                    if (b.y + b.height > maxB) maxB = b.y + b.height
                  }
                  inMultiShapeRect = Number.isFinite(minX) &&
                    pt.x >= minX - 4 && pt.x <= maxR + 4 &&
                    pt.y >= minY - 4 && pt.y <= maxB + 4
                }
                if (inMultiShapeRect || (target?.closest?.('[data-deco-layer]') && target.tagName !== 'svg')) {
                  openMultiContextMenu(e)
                }
              }
            }}
          >

          {/* Background fill */}
          <div
            className="absolute inset-0 rounded-lg canvas-bg-surface"
            style={{ backgroundColor: palette.background || '#0f172a' }}
          />

          {/* Render zones — non-positioned zones (like background) render as full canvas */}
          {skeleton.zones
            .filter(z => !z.position && z.type === 'background' && z.visible !== false)
            .map(zone => {
              const s = (zone as any).style || {}
              const isImg = s.type === 'image' && s.imageUrl
              const isBaseTrans = s.baseColorType === 'transparent' || s.baseColor === 'transparent' || s.backgroundColor === 'transparent'
              const baseColor = isBaseTrans ? 'transparent' : (s.baseColor || s.backgroundColor || '#0f172a')
              return (
                <div
                  key={zone.id}
                  className="absolute inset-0 pointer-events-none rounded-lg overflow-hidden"
                  style={isImg ? { backgroundColor: baseColor } : getBackgroundCSS(s)}
                >
                  {isImg && (
                    <>
                      <div className="absolute inset-0" style={getBackgroundCSS(s)} />
                      {s.overlay && (
                        <div className="absolute inset-0" style={{ backgroundColor: s.overlay }} />
                      )}
                    </>
                  )}
                </div>
              )
            })
          }

          {/* Non-positioned full-canvas decorations (e.g. frame border) */}
          {skeleton.zones
            .filter(z => !z.position && z.type === 'decoration' && z.visible !== false)
            .map(zone => {
              const s = (zone as any).style || {}
              const isSelected = selectedZoneId === zone.id
              return (
                <div
                  key={zone.id}
                  data-canvas-frame-border="true"
                  onClick={(e) => {
                    e.stopPropagation()
                    if (justFinishedMarqueeRef.current) return
                    setSelectedZoneId(zone.id)
                    setSelectedShapeId(null)
                  }}
                  className={`absolute inset-0 rounded-lg pointer-events-auto cursor-pointer transition-all ${
                    isSelected ? 'ring-2 ring-pink-500 ring-offset-2' : ''
                  }`}
                  style={{
                    border: `${s.borderWidth || 2}px ${s.borderStyle || 'solid'} ${s.borderColor || '#38BDF8'}`,
                    borderRadius: s.borderRadius ? `${s.borderRadius}px` : undefined,
                    zIndex: 2,
                  }}
                />
              )
            })
          }

          {/* Grid overlay — rendered AFTER background so it's visible on top */}
          {showGuides && gridSize > 0 && (
            <div
              className="absolute inset-0 pointer-events-none rounded-lg z-[1]"
              style={{
                backgroundImage: `linear-gradient(rgba(255,255,255,0.12) ${1/scale}px, transparent ${1/scale}px), linear-gradient(90deg, rgba(255,255,255,0.12) ${1/scale}px, transparent ${1/scale}px)`,
                backgroundSize: `${gridSize}px ${gridSize}px`,
              }}
            />
          )}

          {/* Center crosshair guides */}
          {showGuides && (
            <>
              <div className="absolute left-1/2 top-0 bottom-0 pointer-events-none z-[1]" style={{ width: `${1/scale}px`, background: 'rgba(255,255,255,0.2)' }} />
              <div className="absolute top-1/2 left-0 right-0 pointer-events-none z-[1]" style={{ height: `${1/scale}px`, background: 'rgba(255,255,255,0.2)' }} />
            </>
          )}

          {/* Render positioned content zones with DraggableResizable (zIndex-ordered to match FormatRenderer & HTML export) */}
          {skeleton.zones
            .filter(z => z.position && z.type !== 'background' && z.visible !== false)
            .sort((a, b) => getZoneZIndex(a) - getZoneZIndex(b))
            .map(zone => {
              const colors = ZONE_COLORS[zone.type] || ZONE_COLORS.decoration
              const totalSelectedCount = selectedZoneIds.length + selectedShapeIds.length
              const isMultiSelected = totalSelectedCount > 1 && selectedZoneIds.includes(zone.id)
              const isSelected = selectedZoneId === zone.id || isMultiSelected
              const zOrder = getZoneZIndex(zone)
              const isLocked = Boolean(zone.locked)

              return (
                <DraggableResizable
                  key={zone.id}
                  x={zone.position!.x}
                  y={zone.position!.y}
                  width={zone.position!.width}
                  height={zone.position!.height}
                  minWidth={zone.type === 'decoration' ? 1 : 20}
                  minHeight={zone.type === 'decoration' ? 1 : 20}
                  aspectRatio={zone.type === 'image' && isAspectLockedImageShape((zone as any).style?.shape) ? 1 : undefined}
                  bounds={bounds}
                  grid={gridSize}
                  scale={scale}
                  selected={isSelected && !isMultiSelected}
                  disabled={panMode || marqueeMode || isMultiSelected}
                  locked={isLocked}
                  style={{ zIndex: zOrder }}
                  onSelect={(e) => {
                    if (e.shiftKey) {
                      toggleZoneSelection(zone.id)
                      clearContextMenus()
                      return false
                    }
                    if (zone.groupId) {
                      const isIndividuallyDrilledIn =
                        !activeGroupId &&
                        selectedZoneId === zone.id &&
                        selectedZoneIds.length === 1 &&
                        selectedShapeIds.length === 0
                      if (!isIndividuallyDrilledIn) {
                        selectGroup(zone.groupId)
                        clearContextMenus()
                        return false
                      }
                    }
                    if (!isMultiSelected) {
                      setSelectedZoneId(zone.id)
                    }
                    setSelectedShapeId(null)
                    clearContextMenus()
                  }}
                  onInteractionStart={() => {
                    setIsZoneInteracting(true)
                    commitZoneHistory()
                    zoneSnapIndexRef.current = buildUnifiedSnapIndex(new Set([zone.id]))
                  }}
                  onInteractionEnd={() => {
                    setIsZoneInteracting(false)
                    endSmartGuideGesture()
                  }}
                  snapRect={(rawRect, mode, modifiers) => {
                    const idx = zoneSnapIndexRef.current
                    if (!idx) return rawRect
                    const meta = snapMetaRef.current
                    const threshold = computeAdaptiveSnapThreshold(meta.zoom)
                    const result = mode === 'move'
                      ? snapMoveRect(rawRect, idx, {
                          threshold,
                          gridSize: meta.gridSize,
                          altKey: modifiers.altKey,
                          smartEnabled: meta.smartGuidesEnabled,
                        })
                      : snapResizeRect(rawRect, mode, idx, {
                          threshold,
                          gridSize: meta.gridSize,
                          smartEnabled: meta.smartGuidesEnabled,
                          minWidth: zone.type === 'decoration' ? 1 : 20,
                          minHeight: zone.type === 'decoration' ? 1 : 20,
                          aspectRatio: modifiers.aspectRatio,
                          centerExpand: modifiers.altKey,
                        })
                    smartGuideChannel.publish(result.guides)
                    return result.rect
                  }}
                  onContextMenu={(e) => openZoneContextMenu(zone, e)}
                  onChange={(rect) => {
                    updateZonePosition(zone.id, rect)
                  }}
                  label={getZoneLabel(zone)}
                  accentColor={isLocked ? '#f59e0b' : (isMultiSelected ? '#f97316' : colors.accent)}
                >
                  <div
                    data-zone-id={zone.id}
                    className={`w-full h-full ${isMultiSelected ? 'ring-2 ring-orange-400/90 ring-offset-1 ring-offset-transparent' : ''}`}
                    onClick={(e) => e.stopPropagation()}
                    onDoubleClick={(e) => {
                      if (zone.groupId) {
                        e.stopPropagation()
                        setSelectedShapeId(null)
                        setSelectedZoneId(zone.id)
                      }
                    }}
                  >
                    <ZoneVisualContent
                      zone={zone}
                      isSelected={isSelected}
                      onClick={() => {}}
                    />
                  </div>
                </DraggableResizable>
              )
            })}

          {/* Rigid multi-select group drag overlay & badge (zone groups + mixed zone/shape groups) */}
          {selectedZoneIds.length >= 1 && (selectedZoneIds.length + selectedShapeIds.length) > 1 && !panMode && !marqueeMode && (() => {
            const targets = skeleton.zones.filter(z => selectedZoneIds.includes(z.id) && z.position && z.visible !== false)
            const shapeTargets = selectedShapeIds.length > 0
              ? decoShapes.filter(s => selectedShapeIds.includes(s.id) && s.visible !== false)
              : []
            if (targets.length === 0 || (targets.length + shapeTargets.length) < 2) return null
            const activeGroup = activeGroupId ? skeleton.groups?.find(g => g.id === activeGroupId) : null
            const anyLocked = Boolean(activeGroup?.locked) || targets.some(z => z.locked) || shapeTargets.some(s => s.locked)
            const groupLocked = Boolean(activeGroup && anyLocked) || (targets.every(z => z.locked) && shapeTargets.every(s => s.locked))
            const shapeRects = shapeTargets.map(s => getShapeVisualSnapRect(s))
            const minX = Math.min(...targets.map(z => z.position!.x), ...shapeRects.map(b => b.x))
            const minY = Math.min(...targets.map(z => z.position!.y), ...shapeRects.map(b => b.y))
            const maxX = Math.max(...targets.map(z => z.position!.x + z.position!.width), ...shapeRects.map(b => b.x + b.width))
            const maxY = Math.max(...targets.map(z => z.position!.y + z.position!.height), ...shapeRects.map(b => b.y + b.height))
            const boxLeft = Math.max(0, minX - 4)
            const boxTop = Math.max(0, minY - 4)
            const boxRight = Math.min(dims.width, maxX + 4)
            const boxBottom = Math.min(dims.height, maxY + 4)
            const totalItems = targets.length + shapeTargets.length
            return (
              <div
                className={`absolute border-2 border-dashed ${
                  groupLocked
                    ? 'border-amber-400/90 bg-amber-500/[0.04] cursor-default'
                    : `border-orange-400/90 bg-orange-500/[0.04] ${isGroupDragging ? 'cursor-grabbing' : 'cursor-move'}`
                } rounded`}
                style={{
                  left: boxLeft,
                  top: boxTop,
                  width: boxRight - boxLeft,
                  height: boxBottom - boxTop,
                  zIndex: 45,
                }}
                onDoubleClick={(e) => {
                  const overlayDiv = e.currentTarget
                  const hitEls = document.elementsFromPoint(e.clientX, e.clientY)
                  for (const el of hitEls) {
                    if (el === overlayDiv || overlayDiv.contains(el)) continue
                    const hit = (el as Element).closest?.('[data-shape-id], [data-zone-id]')
                    if (!hit) continue
                    const shapeId = hit.getAttribute('data-shape-id')
                    if (shapeId) {
                      e.stopPropagation()
                      clearZoneMultiSelect()
                      setSelectedShapeId(shapeId)
                      return
                    }
                    const zoneId = hit.getAttribute('data-zone-id')
                    if (zoneId) {
                      e.stopPropagation()
                      setSelectedShapeId(null)
                      setSelectedZoneId(zoneId)
                      return
                    }
                  }
                }}
                onMouseDown={(e) => {
                  if (e.button !== 0) return
                  e.preventDefault()
                  e.stopPropagation()
                  clearContextMenus()
                  if (e.shiftKey) {
                    const overlayEl = e.currentTarget
                    const hitEls = document.elementsFromPoint(e.clientX, e.clientY)
                    for (const el of hitEls) {
                      if (el === overlayEl || overlayEl.contains(el)) continue
                      const hit = (el as Element).closest?.('[data-shape-id], [data-zone-id]')
                      if (!hit) continue
                      const shapeId = hit.getAttribute('data-shape-id')
                      if (shapeId) {
                        const nextCount = selectedShapeIds.includes(shapeId) ? selectedShapeIds.length - 1 : selectedShapeIds.length + 1
                        skipNextZoneClearRef.current = nextCount > 0
                        useDecorationStore.getState().toggleShapeSelection(shapeId)
                        clearContextMenus()
                        return
                      }
                      const zoneId = hit.getAttribute('data-zone-id')
                      if (zoneId) {
                        toggleZoneSelection(zoneId)
                        clearContextMenus()
                        return
                      }
                    }
                    return
                  }
                  if (groupLocked) {
                    toast.info('Group is locked — unlock before moving')
                    return
                  }
                  const pt = toCanvasCoords(e.clientX, e.clientY)
                  const initialPositions = new Map<string, { x: number; y: number; width: number; height: number }>()
                  targets.forEach(z => {
                    if (!z.locked) initialPositions.set(z.id, { ...z.position! })
                  })
                  const initialShapes = new Map<string, DecorationShape>()
                  shapeTargets.forEach(s => {
                    if (!s.locked) initialShapes.set(s.id, { ...s, ...(s.points ? { points: s.points.map(p => ({ ...p })) } : {}) })
                  })
                  if (initialPositions.size === 0 && initialShapes.size === 0) return
                  groupDragRef.current = {
                    startClientX: e.clientX,
                    startClientY: e.clientY,
                    hasMoved: false,
                    startCanvasX: pt.x,
                    startCanvasY: pt.y,
                    groupMinX: minX,
                    groupMinY: minY,
                    groupMaxX: maxX,
                    groupMaxY: maxY,
                    initialPositions,
                    initialShapes,
                  }
                  setIsGroupDragging(true)
                }}
                onContextMenu={openMultiContextMenu}
                onClick={(e) => e.stopPropagation()}
              >
                <span
                  className={`pointer-events-none select-none absolute -top-6 left-0 px-1.5 py-0.5 rounded ${
                    groupLocked ? 'bg-amber-500' : 'bg-orange-500'
                  } text-white font-semibold shadow whitespace-nowrap`}
                  style={{
                    fontSize: `${Math.max(10, 11 / Math.max(0.25, scale))}px`,
                  }}
                >
                  {isGroupResizing && groupResizePct !== null
                    ? `${targets.length} zones · Uniform scale ${groupResizePct}%`
                    : activeGroup
                      ? `${activeGroup.name} (${totalItems})${anyLocked ? ' · Locked' : ''}`
                      : shapeTargets.length > 0
                        ? `${totalItems} items selected · Drag to move`
                        : `${targets.length} zones selected · Drag to move, corner handles to scale`}
                </span>

                {/* Uniform Corner Resize Handles (zones-only unlocked group) */}
                {shapeTargets.length === 0 && !groupLocked && (['nw', 'ne', 'sw', 'se'] as const).map((corner) => {
                  const invScale = 1 / Math.max(0.25, scale)
                  const handleSize = Math.round(10 * invScale)
                  const offset = -Math.round(handleSize / 2)
                  const posStyle: React.CSSProperties = {
                    width: handleSize,
                    height: handleSize,
                    ...(corner.includes('n')
                      ? { top: Math.max(-boxTop, offset) }
                      : { bottom: Math.max(-(dims.height - boxBottom), offset) }),
                    ...(corner.includes('w')
                      ? { left: Math.max(-boxLeft, offset) }
                      : { right: Math.max(-(dims.width - boxRight), offset) }),
                    cursor: corner === 'nw' || corner === 'se' ? 'nwse-resize' : 'nesw-resize',
                    borderWidth: Math.max(1.5, 2 * invScale),
                  }
                  return (
                    <div
                      key={corner}
                      title="Drag corner to resize group uniformly (hold Alt to resize from center)"
                      className="absolute rounded-sm bg-white border-orange-500 shadow hover:bg-orange-100 transition-colors"
                      style={posStyle}
                      onMouseDown={(e) => {
                        if (e.button !== 0) return
                        e.preventDefault()
                        e.stopPropagation()
                        const pt = toCanvasCoords(e.clientX, e.clientY)
                        const origW = Math.max(1, maxX - minX)
                        const origH = Math.max(1, maxY - minY)
                        const edgeAnchorX = corner === 'se' || corner === 'ne' ? minX : maxX
                        const edgeAnchorY = corner === 'se' || corner === 'sw' ? minY : maxY

                        const maxScaleX = (corner === 'se' || corner === 'ne')
                          ? (dims.width - edgeAnchorX) / origW
                          : edgeAnchorX / origW
                        const maxScaleY = (corner === 'se' || corner === 'sw')
                          ? (dims.height - edgeAnchorY) / origH
                          : edgeAnchorY / origH
                        const edgeMaxScale = Math.max(1, Math.min(maxScaleX, maxScaleY))

                        const centerX = (minX + maxX) / 2
                        const centerY = (minY + maxY) / 2
                        const halfW = origW / 2
                        const halfH = origH / 2
                        const centerMaxScale = Math.max(1, Math.min(
                          centerX / halfW,
                          (dims.width - centerX) / halfW,
                          centerY / halfH,
                          (dims.height - centerY) / halfH
                        ))

                        const initialZones = new Map<string, {
                          position: { x: number; y: number; width: number; height: number }
                          fontSize?: number
                          valueSize?: number
                          labelSize?: number
                          borderRadius?: number
                        }>()
                        let minScale = 0.15
                        targets.forEach(z => {
                          if (z.locked) return
                          const p = { ...z.position! }
                          const s = (z as any).style || {}
                          const minDim = Math.max(1, Math.min(p.width, p.height))
                          minScale = Math.max(minScale, Math.min(0.85, 10 / minDim))
                          initialZones.set(z.id, {
                            position: p,
                            fontSize: typeof s.fontSize === 'number' ? s.fontSize : undefined,
                            valueSize: typeof s.valueSize === 'number' ? s.valueSize : undefined,
                            labelSize: typeof s.labelSize === 'number' ? s.labelSize : undefined,
                            borderRadius: typeof s.borderRadius === 'number' ? s.borderRadius : undefined,
                          })
                        })

                        groupResizeRef.current = {
                          corner,
                          startClientX: e.clientX,
                          startClientY: e.clientY,
                          hasMoved: false,
                          startCanvasX: pt.x,
                          startCanvasY: pt.y,
                          edgeAnchorX,
                          edgeAnchorY,
                          edgeMaxScale,
                          centerX,
                          centerY,
                          centerMaxScale,
                          origW,
                          origH,
                          minScale: Math.min(minScale, 1, edgeMaxScale),
                          initialZones,
                        }
                        setGroupResizePct(100)
                        setIsGroupResizing(true)
                      }}
                    />
                  )
                })}
              </div>
            )
          })()}

          {/* Live Marquee Drag Selection Box (DOM-ref driven — 0 React re-renders during drag) */}
          <div
            ref={marqueeOverlayRef}
            className="pointer-events-none hidden absolute border-2 border-dashed border-orange-400 bg-orange-500/15 rounded-sm"
            style={{ zIndex: 60 }}
          />

          {/* ═══ DECORATION LAYER (Blueprint Mode: shows raw {{...}} tokens, never stale editor data) ═══ */}
          <CanvasOverlayProvider container={overlayEl} scale={scale}>
            <DecorationShapeRenderer
              containerWidth={dims.width}
              containerHeight={dims.height}
              panMode={panMode || marqueeMode}
              gridSize={gridSize}
              zoom={zoom}
              blueprintMode={true}
              getExternalSnapItems={collectZoneSnapItems}
              customGuides={customGuides}
              smartSnapEnabled={smartGuidesEnabled}
              onSmartGuidesChange={publishSmartGuides}
              externalMultiSelected={selectedZoneIds.length > 0 && selectedShapeIds.length > 0}
              onBeforeShapeSelect={handleBeforeShapeSelect}
              onGroupClick={handleGroupClick}
              onShapeDoubleClick={handleShapeDoubleClick}
              onShapeContextMenu={openShapeContextMenu}
            />
          </CanvasOverlayProvider>

          {selectedZone &&
            selectedZone.type !== 'background' &&
            selectedZone.visible !== false &&
            selectedZoneIds.length <= 1 &&
            selectedShapeIds.length === 0 &&
            !activeGroupId &&
            !panMode &&
            !marqueeMode && (
              <ZoneFloatingToolbar
                zone={selectedZone}
                zoom={scale}
                canvasWidth={dims.width}
                overlayContainer={overlayEl}
                isInteracting={isZoneInteracting}
                onToggleLock={toggleZoneLock}
                onToggleVisibility={toggleZoneVisibility}
                onDuplicate={duplicateZone}
                onDuplicateIncrementRank={duplicateZoneIncrementRank}
                onReorderLayer={reorderZoneLayer}
                onDelete={deleteZone}
              />
            )}

          </div>
          {/* Isolated smart alignment & distance guide overlay (never clipped by canvas overflow-hidden) */}
          <SmartGuidesOverlay
            channel={smartGuideChannel}
            width={dims.width}
            height={dims.height}
            scale={scale}
          />
          {/* Draggable cyan ruler guide lines in CSS px */}
          <CustomGuideLinesLayer
            guides={customGuides}
            dims={dims}
            scale={scale}
            gridSize={gridSize}
            interactive={!panMode && !marqueeMode}
            onUpdateGuide={updateCustomGuide}
            onRemoveGuide={removeCustomGuide}
          />
          {/* Unscaled 1:1 screen-space portal target so floating decoration toolbars never force SVG <foreignObject> layer blur */}
          <div
            ref={setOverlayEl}
            data-export-ignore="true"
            className="absolute inset-0 pointer-events-none z-[60]"
          />
        </div>
      </div>
      </div>
      </CanvasRulerShell>

    {/* ═══ RIGHT-CLICK SINGLE ZONE CONTEXT MENU (Unified Affinity-style vertical menu) ═══ */}
    {zoneContextMenu && (() => {
      const targetZone = skeleton.zones.find(z => z.id === zoneContextMenu.zoneId)
      if (!targetZone || targetZone.type === 'background') return null
      return (
        <FormatBuilderZoneContextMenu
          key={`ctx-menu-${targetZone.id}`}
          zone={targetZone}
          x={zoneContextMenu.x}
          y={zoneContextMenu.y}
          onClose={() => setZoneContextMenu(null)}
          onUpdateZone={(updates) => updateZone(targetZone.id, updates)}
          onDuplicate={() => duplicateZone(targetZone.id)}
          onDuplicateIncrement={() => {
            duplicateZoneIncrementRank(targetZone.id)
            setZoneContextMenu(null)
          }}
          onToggleLock={() => toggleZoneLock(targetZone.id)}
          onHide={() => {
            toggleZoneVisibility(targetZone.id, false)
            if (selectedZoneId === targetZone.id) clearZoneMultiSelect()
          }}
          onReorderLayer={(action) => reorderZoneLayer(targetZone.id, action)}
          onAlign={(alignment) => alignZone(alignment)}
          onDelete={() => deleteZone(targetZone.id)}
        />
      )
    })()}

    {/* ═══ RIGHT-CLICK SINGLE DECORATION GRAPHIC MENU (Unified Affinity-style vertical menu) ═══ */}
    {shapeContextMenu && (() => {
      const targetShape = decoShapes.find(s => s.id === shapeContextMenu.shapeId)
      if (!targetShape) return null
      return (
        <FormatBuilderShapeContextMenu
          key={`ctx-shape-${targetShape.id}`}
          shape={targetShape}
          x={shapeContextMenu.x}
          y={shapeContextMenu.y}
          onClose={() => setShapeContextMenu(null)}
          onDuplicate={() => duplicateShape(targetShape.id)}
          onDuplicateIncrement={() => duplicateShapeIncrementRank(targetShape.id)}
          onToggleLock={() => setShapesLocked([targetShape.id], !targetShape.locked)}
          onHide={() => {
            setShapesVisible([targetShape.id], false)
            if (selectedShapeId === targetShape.id) setSelectedShapeId(null)
          }}
          onReorderLayer={(action) => applyShapeLayerOrder(useDecorationStore.getState(), [targetShape.id], action)}
          onAlign={(alignment) => alignZone(alignment)}
          onDelete={() => {
            removeShape(targetShape.id)
            if (selectedShapeId === targetShape.id) setSelectedShapeId(null)
          }}
        />
      )
    })()}

    {/* ═══ RIGHT-CLICK MULTI-SELECT & GROUP VERTICAL MENU ═══ */}
    {multiContextMenu && (selectedZoneIds.length + selectedShapeIds.length > 1) && (() => {
      const selZones = skeleton.zones.filter(z => selectedZoneIds.includes(z.id) && z.type !== 'background')
      const selShapes = decoShapes.filter(s => selectedShapeIds.includes(s.id))
      const totalItems = selZones.length + selShapes.length
      if (totalItems < 2) return null
      const activeGroup = activeGroupId ? skeleton.groups?.find(g => g.id === activeGroupId) : null
      const allLocked = selZones.every(z => z.locked) && selShapes.every(s => s.locked)
      const { canGroup, isGrouped } = getSelectionGroupMeta({
        zones: skeleton.zones,
        shapes: decoShapes,
        selectedZoneIds,
        selectedShapeIds,
        activeGroupId,
      })
      return (
        <MultiSelectContextMenu
          x={multiContextMenu.x}
          y={multiContextMenu.y}
          headerLabel={activeGroup ? `${activeGroup.name} · ${totalItems} items` : `${totalItems} items selected`}
          canGroup={canGroup}
          isGrouped={isGrouped}
          isLocked={allLocked}
          deleteDisabled={allLocked}
          alignDisabled={allLocked}
          canDistribute={selectedZoneIds.length >= 3 && selectedShapeIds.length === 0}
          onGroup={() => {
            const id = createGroupFromSelection()
            if (id) toast.success('Grouped selected items')
          }}
          onUngroup={() => ungroupSelection()}
          onToggleLock={() => {
            const nextLocked = !allLocked
            if (selectedZoneIds.length > 0) toggleZoneLock(selectedZoneIds, nextLocked)
            if (selectedShapeIds.length > 0) setShapesLocked(selectedShapeIds, nextLocked)
          }}
          onHide={() => {
            if (selectedZoneIds.length > 0) {
              toggleZoneVisibility(selectedZoneIds, false)
              clearZoneMultiSelect()
            }
            if (selectedShapeIds.length > 0) {
              setShapesVisible(selectedShapeIds, false)
              setSelectedShapeId(null)
            }
          }}
          onReorderLayer={(action) => {
            if (activeGroupId) {
              reorderGroupLayer(activeGroupId, action)
              return
            }
            if (selectedZoneIds.length > 0) reorderZoneLayer(selectedZoneIds, action)
            if (selectedShapeIds.length > 0) applyShapeLayerOrder(useDecorationStore.getState(), selectedShapeIds, action)
          }}
          onAlign={(alignment) => alignZone(alignment)}
          onDistribute={(axis) => distributeZones(axis)}
          onCopy={() => {
            if (activeGroupId) {
              duplicateGroup(activeGroupId)
              return
            }
            if (selectedZoneIds.length > 0 && selectedShapeIds.length > 0) {
              skipNextZoneClearRef.current = true
            }
            if (selectedZoneIds.length > 0) duplicateSelectedZones()
            if (selectedShapeIds.length > 0) duplicateShapes(selectedShapeIds)
          }}
          onDelete={() => {
            const anyLocked = selZones.some(z => z.locked) || selShapes.some(s => s.locked)
            if (anyLocked) {
              toast.info('Locked items were kept — unlock before deleting')
            }
            if (selectedZoneIds.length > 0) deleteSelectedZones()
            const unlockedShapeIds = selShapes.filter(s => !s.locked).map(s => s.id)
            if (unlockedShapeIds.length > 0) removeShapes(unlockedShapeIds)
          }}
          onClose={() => setMultiContextMenu(null)}
        />
      )
    })()}
    </>
  )
}

// ═══════════════════════════════════════════════════════
// Shared Right-Click Object Menu Builder & Single-Item Context Menus
// ═══════════════════════════════════════════════════════

function buildSingleObjectMenuItems({
  headerText,
  isBound,
  isLocked,
  prefixItems = [],
  onDuplicate,
  onDuplicateIncrement,
  onToggleLock,
  onHide,
  onReorderLayer,
  onAlign,
  onDelete,
}: {
  headerText: string
  isBound: boolean
  isLocked: boolean
  prefixItems?: CanvasContextMenuItem[]
  onDuplicate: () => void
  onDuplicateIncrement?: () => void
  onToggleLock: () => void
  onHide: () => void
  onReorderLayer: (action: ZoneLayerAction) => void
  onAlign: (alignment: ContextAlignAction) => void
  onDelete: () => void
}): CanvasContextMenuItem[] {
  const items: CanvasContextMenuItem[] = [
    { kind: 'label', key: 'obj-header', text: headerText, badge: isBound ? 'Bound' : undefined },
    { kind: 'separator', key: 'obj-sep-top' },
    ...prefixItems,
    {
      kind: 'action',
      key: 'obj-duplicate',
      label: 'Duplicate',
      icon: <Copy className="w-3.5 h-3.5" />,
      onSelect: onDuplicate,
    },
  ]

  if (isBound && onDuplicateIncrement) {
    items.push({
      kind: 'action',
      key: 'obj-dup-rank',
      label: 'Duplicate & Next Rank (+1)',
      accent: 'sky',
      icon: <CopyPlus className="w-3.5 h-3.5" />,
      onSelect: onDuplicateIncrement,
    })
  }

  items.push(
    { kind: 'separator', key: 'obj-sep-state' },
    {
      kind: 'action',
      key: 'obj-lock',
      label: isLocked ? 'Unlock' : 'Lock',
      accent: isLocked ? 'amber' : undefined,
      icon: isLocked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />,
      onSelect: onToggleLock,
    },
    {
      kind: 'action',
      key: 'obj-hide',
      label: 'Hide',
      icon: <EyeOff className="w-3.5 h-3.5" />,
      onSelect: onHide,
    },
    { kind: 'separator', key: 'obj-sep-arrange' },
    {
      kind: 'submenu',
      key: 'obj-arrange',
      label: 'Arrange',
      icon: <Layers className="w-3.5 h-3.5" />,
      items: buildArrangeSubmenuItems(onReorderLayer),
    },
    {
      kind: 'submenu',
      key: 'obj-align',
      label: 'Align to Canvas',
      disabled: isLocked,
      title: isLocked ? 'Unlock item to align' : undefined,
      icon: <AlignHorizontalJustifyStart className="w-3.5 h-3.5" />,
      items: buildAlignSubmenuItems(onAlign),
    },
    { kind: 'separator', key: 'obj-sep-del' },
    {
      kind: 'action',
      key: 'obj-delete',
      label: 'Delete',
      shortcut: 'Del',
      danger: true,
      disabled: isLocked,
      title: isLocked ? 'Unlock before deleting' : undefined,
      icon: <Trash2 className="w-3.5 h-3.5" />,
      onSelect: onDelete,
    }
  )

  return items
}

function FormatBuilderZoneContextMenu({
  zone,
  x,
  y,
  onClose,
  onUpdateZone,
  onDuplicate,
  onDuplicateIncrement,
  onToggleLock,
  onHide,
  onReorderLayer,
  onAlign,
  onDelete,
}: {
  zone: FormatZone
  x: number
  y: number
  onClose: () => void
  onUpdateZone: (updates: Partial<FormatZone>) => void
  onDuplicate: () => void
  onDuplicateIncrement: () => void
  onToggleLock: () => void
  onHide: () => void
  onReorderLayer: (action: ZoneLayerAction) => void
  onAlign: (alignment: ContextAlignAction) => void
  onDelete: () => void
}) {
  const [popoverOpen, setPopoverOpen] = React.useState(false)
  const z = zone as any

  const rawContent = typeof z.content === 'string' ? z.content : ''
  const isChart = zone.type === 'chart'
  const isText = zone.type === 'text'
  const isStat = zone.type === 'stat'
  const isImage = zone.type === 'image'
  const isDecoration = zone.type === 'decoration'

  const isBound = Boolean(
    (isText && (hasBindingTokens(rawContent) || z.colorBinding || z.backgroundColorBinding)) ||
    (isStat && (z.valueBinding || z.labelBinding || z.colorBinding || z.backgroundColorBinding)) ||
    (isImage && z.imageBinding) ||
    (isDecoration && z.colorBinding)
  )

  const handleUnbind = () => {
    if (isText) {
      onUpdateZone({
        content: '',
        colorBinding: undefined,
        backgroundColorBinding: undefined,
        contentMode: 'static',
      } as any)
    } else if (isStat) {
      onUpdateZone({
        valueBinding: undefined,
        labelBinding: undefined,
        colorBinding: undefined,
        backgroundColorBinding: undefined,
        contentMode: 'static',
      } as any)
    } else if (isImage) {
      onUpdateZone({ imageBinding: undefined, contentMode: 'static' } as any)
    } else if (isDecoration) {
      onUpdateZone({ colorBinding: undefined, contentMode: 'static' } as any)
    }
    onClose()
  }

  const pickerMode: 'token' | 'config' = isText ? 'token' : 'config'
  const targetKind: 'text' | 'stat' | 'image' | 'color' = isText
    ? 'text'
    : isStat
      ? 'stat'
      : isImage
        ? 'image'
        : 'color'

  const initialConfig = isText
    ? expressionToConfig(rawContent)
    : isStat
      ? z.valueBinding
      : isImage
        ? z.imageBinding
        : z.colorBinding

  const bindLabel = isBound
    ? 'Edit Binding'
    : isImage
      ? 'Bind Chart Image'
      : isDecoration
        ? 'Bind Chart Color'
        : 'Bind Data / AI'

  const prefixItems: CanvasContextMenuItem[] = !isChart
    ? [
        {
          kind: 'custom',
          key: 'zone-bind-trigger',
          render: () => (
            <DataBindingPopover
              theme="dark"
              mode={pickerMode}
              allowAppend={isText}
              targetKind={targetKind}
              blueprintMode={true}
              initialConfig={initialConfig}
              initialMissingBehavior={z.missingBehavior}
              isBound={isBound}
              side="right"
              align="center"
              onOpenChange={(nextOpen) => {
                setPopoverOpen(nextOpen)
                if (!nextOpen) onClose()
              }}
              onApply={({ expression, config, missingBehavior, action }) => {
                if (isText) {
                  const nextContent = action === 'append'
                    ? (rawContent ? `${rawContent} ${expression}` : expression)
                    : expression
                  onUpdateZone({
                    content: nextContent,
                    missingBehavior,
                    contentMode: 'bound',
                    message: '',
                  } as any)
                } else if (isStat) {
                  onUpdateZone({
                    valueBinding: config,
                    missingBehavior,
                    contentMode: 'bound',
                    message: '',
                  } as any)
                } else if (isImage) {
                  onUpdateZone({
                    imageBinding: config,
                    missingBehavior,
                    contentMode: 'bound',
                    message: '',
                  } as any)
                } else if (isDecoration) {
                  onUpdateZone({
                    colorBinding: config,
                    missingBehavior,
                    contentMode: 'bound',
                    message: '',
                  } as any)
                }
                onClose()
              }}
              onClear={handleUnbind}
            >
              <button
                type="button"
                role="menuitem"
                onMouseDown={(e) => e.stopPropagation()}
                className="w-full flex items-center gap-2 h-[26px] px-2.5 text-left text-[11.5px] leading-[1.35] text-orange-300 hover:bg-orange-500/15 hover:text-orange-200 transition-colors"
              >
                <span className="w-3.5 h-3.5 shrink-0 flex items-center justify-center">
                  <Database className="w-3.5 h-3.5" />
                </span>
                <span className="flex-1 truncate py-px">{bindLabel}</span>
                {isBound && <span className="w-1.5 h-1.5 rounded-full bg-orange-400 shrink-0" />}
              </button>
            </DataBindingPopover>
          ),
        },
        ...(isBound
          ? [
              {
                kind: 'action' as const,
                key: 'zone-unbind',
                label: 'Unbind Data',
                danger: true,
                icon: <Unlink className="w-3.5 h-3.5" />,
                onSelect: handleUnbind,
              },
            ]
          : []),
        { kind: 'separator', key: 'zone-sep-after-bind' },
      ]
    : []

  const items = buildSingleObjectMenuItems({
    headerText: getZoneLabel(zone),
    isBound,
    isLocked: Boolean(zone.locked),
    prefixItems,
    onDuplicate,
    onDuplicateIncrement,
    onToggleLock,
    onHide,
    onReorderLayer,
    onAlign,
    onDelete,
  })

  return (
    <CanvasContextMenu
      x={x}
      y={y}
      ariaLabel={`${getZoneLabel(zone)} actions`}
      items={items}
      onClose={onClose}
      hidden={popoverOpen}
    />
  )
}

function FormatBuilderShapeContextMenu({
  shape,
  x,
  y,
  onClose,
  onDuplicate,
  onDuplicateIncrement,
  onToggleLock,
  onHide,
  onReorderLayer,
  onAlign,
  onDelete,
}: {
  shape: DecorationShape
  x: number
  y: number
  onClose: () => void
  onDuplicate: () => void
  onDuplicateIncrement: () => void
  onToggleLock: () => void
  onHide: () => void
  onReorderLayer: (action: ZoneLayerAction) => void
  onAlign: (alignment: ContextAlignAction) => void
  onDelete: () => void
}) {
  const isBound = Boolean(
    hasBindingTokens(shape.text || '') ||
    shape.imageBinding ||
    shape.fillColorBinding ||
    shape.strokeColorBinding ||
    shape.textColorBinding ||
    shape.progressBinding ||
    shape.iconBinding
  )

  const items = buildSingleObjectMenuItems({
    headerText: shape.type.replace(/-/g, ' '),
    isBound,
    isLocked: Boolean(shape.locked),
    onDuplicate,
    onDuplicateIncrement,
    onToggleLock,
    onHide,
    onReorderLayer,
    onAlign,
    onDelete,
  })

  return (
    <CanvasContextMenu
      x={x}
      y={y}
      ariaLabel={`${shape.type} actions`}
      items={items}
      onClose={onClose}
    />
  )
}

// ═══════════════════════════════════════════════════════
// Zone Visual Content — renders actual visual previews
// ═══════════════════════════════════════════════════════

function ZoneVisualContent({ zone, isSelected, onClick }: {
  zone: FormatZone; isSelected: boolean; onClick: () => void
}) {
  const s = (zone as any).style || {}
  const colors = ZONE_COLORS[zone.type] || ZONE_COLORS.text

  // ─── BACKGROUND: render gradient/solid/pattern preview ───
  if (zone.type === 'background') {
    return (
      <div
        className="w-full h-full relative overflow-hidden rounded"
        onClick={e => { e.stopPropagation(); onClick() }}
        style={{
          ...getBackgroundCSS(s),
          border: isSelected
            ? `2px solid ${colors.accent}`
            : `1px dashed ${colors.border}30`,
        }}
      >
        <ZoneLabel label="background" color={colors.accent} message={(zone as BaseZone).message} />
      </div>
    )
  }

  // ─── TEXT: show binding token (if bound), static content, or role placeholder ───
  if (zone.type === 'text') {
    const role = (zone as any).role || 'body'
    const roleLabel = role === 'title' ? 'Title' :
                      role === 'subtitle' ? 'Subtitle' :
                      role === 'source' ? 'Source' :
                      role === 'callout' ? 'Callout' : 'Body'
    const pos = zone.position || { width: 200, height: 60 }
    const rawContent = typeof (zone as any).content === 'string' ? (zone as any).content.trim() : ''
    const isBound = hasBindingTokens(rawContent)
    const parsedBoundCfg = isBound ? expressionToConfig(rawContent) : null
    const aiPromptText =
      parsedBoundCfg?.selector.domain === 'ai' ? parsedBoundCfg.selector.promptText : undefined
    const isAiBound = Boolean(
      isBound && (parsedBoundCfg?.selector.domain === 'ai' || /\{\{\s*ai\./i.test(rawContent))
    )
    const colorBindingExpr = (zone as any).colorBinding ? configToExpression((zone as any).colorBinding) : null
    // Size the placeholder label to fill ~65% of height, clamped by width
    const placeholderFontSize = Math.min(pos.height * 0.65, pos.width * 0.35, 120)
    const previewFontSize = s.fontSize || 18

    const textDisplay = aiPromptText ? `AI: "${aiPromptText}"` : rawContent
    const innerW = Math.max(24, pos.width - 28)
    const innerH = Math.max(16, pos.height - 16)
    const textLayout = isBound
      ? computeFormulaLayout(textDisplay, innerW, colorBindingExpr ? innerH * 0.65 : innerH, 11, 38)
      : null
    const colorLayout = isBound && colorBindingExpr
      ? computeFormulaLayout(`color: ${colorBindingExpr}`, innerW, innerH * 0.28, 9, 20, false)
      : null

    const hasCustomBg = Boolean(s.backgroundColor && s.backgroundColor !== 'transparent')
    const textSurface = buildZoneSurfaceCSS(s, 1, { defaultPadding: 6 })
    const boxBg = hasCustomBg
      ? (textSurface.backgroundColor || s.backgroundColor)
      : (isSelected ? colors.bg : (isBound ? 'rgba(249, 115, 22, 0.08)' : 'transparent'))

    return (
      <div
        className="w-full h-full relative flex items-center justify-center overflow-hidden"
        onClick={e => { e.stopPropagation(); onClick() }}
        style={{
          backgroundColor: boxBg,
          padding: textSurface.paddingCss,
          boxShadow: textSurface.boxShadow,
          borderRadius: typeof s.borderRadius === 'number' && s.borderRadius > 0 ? `${s.borderRadius}px` : undefined,
          border: isSelected
            ? `2px solid ${colors.accent}`
            : isBound
              ? '2px dashed #f97316'
              : `2px dashed ${colors.border}`,
        }}
      >
        {isBound ? (
          <div className="pointer-events-none select-none flex flex-col items-center justify-center gap-1 max-w-full min-w-0 px-1">
            <span
              className={`font-mono font-semibold bg-gray-950/85 border rounded max-w-full ${
                textLayout!.multiline ? 'whitespace-normal break-words line-clamp-2 text-center' : 'truncate'
              } ${
                isAiBound
                  ? 'text-purple-200 border-purple-500/40'
                  : 'text-orange-300 border-orange-500/40'
              }`}
              style={{
                fontSize: `${textLayout!.fontSize}px`,
                lineHeight: 1.25,
                padding: '0.15em 0.45em',
              }}
              title={rawContent}
            >
              {textDisplay}
            </span>
            {colorBindingExpr && (
              <span
                className="font-mono text-sky-300 bg-gray-950/80 border border-sky-500/30 rounded max-w-full truncate"
                style={{
                  fontSize: `${colorLayout!.fontSize}px`,
                  lineHeight: 1.25,
                  padding: '0.12em 0.4em',
                }}
              >
                color: {colorBindingExpr}
              </span>
            )}
          </div>
        ) : rawContent ? (
          <span
            className="pointer-events-none select-none w-full overflow-hidden text-ellipsis"
            style={{
              fontSize: `${previewFontSize}px`,
              fontFamily: s.fontFamily || 'Inter, sans-serif',
              fontWeight: s.fontWeight || '400',
              fontStyle: s.fontStyle || 'normal',
              textDecoration: s.textDecoration || 'none',
              textTransform: (s.textTransform as any) || 'none',
              letterSpacing: typeof s.letterSpacing === 'number' && s.letterSpacing !== 0 ? `${s.letterSpacing}px` : undefined,
              color: s.color || '#ffffff',
              textAlign: (s.textAlign as any) || 'left',
              lineHeight: s.lineHeight || 1.3,
              textShadow: textSurface.textShadow,
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
            }}
          >
            {rawContent}
          </span>
        ) : (
          <span
            className="pointer-events-none select-none font-bold uppercase tracking-wider"
            style={{
              fontSize: `${placeholderFontSize}px`,
              color: s.color || colors.accent,
              opacity: 0.35,
              lineHeight: 1,
              textAlign: 'center',
            }}
          >
            {roleLabel}
          </span>
        )}
        {isBound && (
          <span className={`absolute top-1 right-1 inline-flex items-center gap-0.5 text-[8px] font-bold uppercase tracking-wider text-white px-1.5 py-0.5 rounded pointer-events-none select-none ${
            isAiBound ? 'bg-purple-600/90' : 'bg-orange-500/90'
          }`}>
            {isAiBound ? <Sparkles className="w-2.5 h-2.5" /> : <Database className="w-2.5 h-2.5" />}
            {isAiBound ? 'AI Bound' : 'Bound'}
          </span>
        )}
      </div>
    )
  }

  // ─── STAT: show binding expressions (if bound) or default preview ───
  if (zone.type === 'stat') {
    const valBinding = (zone as any).valueBinding
    const lblBinding = (zone as any).labelBinding
    const valExpr = valBinding ? configToExpression(valBinding) : null
    const lblExpr = lblBinding ? configToExpression(lblBinding) : null
    const valPromptText = valBinding?.selector?.domain === 'ai' ? valBinding.selector.promptText : undefined
    const lblPromptText = lblBinding?.selector?.domain === 'ai' ? lblBinding.selector.promptText : undefined
    const isAiBound = Boolean(valBinding?.selector?.domain === 'ai' || lblBinding?.selector?.domain === 'ai')
    const isBound = Boolean(valExpr || lblExpr || (zone as any).colorBinding)
    const statHasCustomBg = Boolean(s.backgroundColor && s.backgroundColor !== 'transparent')
    const statSurface = buildZoneSurfaceCSS(s, 1, { defaultPadding: 6 })
    const statBoxBg = statHasCustomBg
      ? (statSurface.backgroundColor || s.backgroundColor)
      : (isSelected ? colors.bg : (isAiBound ? 'rgba(147, 51, 234, 0.08)' : (isBound ? 'rgba(249, 115, 22, 0.08)' : 'transparent')))

    const pos = zone.position || { width: 200, height: 100 }
    const innerW = Math.max(24, pos.width - 28)
    const innerH = Math.max(20, pos.height - 16)
    const valDisplay = valPromptText ? `AI: "${valPromptText}"` : valExpr
    const lblDisplay = lblPromptText ? `AI: "${lblPromptText}"` : lblExpr
    const valLayout = valDisplay
      ? computeFormulaLayout(
          valDisplay,
          innerW,
          lblDisplay ? innerH * 0.56 : Math.max(16, innerH - (s.labelSize || 14) * 1.4),
          11,
          38
        )
      : null
    const lblLayout = lblDisplay
      ? computeFormulaLayout(
          lblDisplay,
          innerW,
          valDisplay ? innerH * 0.36 : Math.max(14, innerH - (s.valueSize || 48) * 1.1),
          10,
          valLayout ? Math.min(28, Math.max(10, Math.round(valLayout.fontSize * 0.85))) : 28
        )
      : null

    return (
      <div
        className="w-full h-full relative flex items-center justify-center overflow-hidden"
        onClick={e => { e.stopPropagation(); onClick() }}
        style={{
          backgroundColor: statBoxBg,
          padding: statSurface.paddingCss,
          boxShadow: statSurface.boxShadow,
          borderRadius: typeof s.borderRadius === 'number' && s.borderRadius > 0 ? `${s.borderRadius}px` : undefined,
          border: isSelected
            ? `2px solid ${colors.accent}`
            : isAiBound
              ? '2px dashed #9333ea'
              : isBound
                ? '2px dashed #f97316'
                : `2px dashed ${colors.border}`,
          flexDirection: s.layout === 'horizontal' ? 'row' : 'column',
          gap: '4px',
        }}
      >
        <div className="pointer-events-none select-none flex flex-col items-center justify-center text-center max-w-full min-w-0" style={{ opacity: isBound ? 0.95 : 0.7 }}>
          {valExpr ? (
            <div
              className={`font-mono font-bold border rounded max-w-full ${
                valLayout!.multiline ? 'whitespace-normal break-words line-clamp-2' : 'truncate'
              } ${
                valPromptText
                  ? 'text-purple-200 bg-purple-950/90 border-purple-500/40'
                  : 'text-orange-300 bg-gray-950/85 border-orange-500/40'
              }`}
              style={{
                fontSize: `${valLayout!.fontSize}px`,
                lineHeight: 1.25,
                padding: '0.15em 0.45em',
              }}
              title={valExpr}
            >
              {valDisplay}
            </div>
          ) : (
            <div style={{
              fontSize: `${s.valueSize || 48}px`,
              fontWeight: s.valueFontWeight || '800',
              color: s.valueColor || colors.accent,
              fontFamily: s.valueFontFamily || 'Inter, sans-serif',
              lineHeight: 1,
            }}>
              42%
            </div>
          )}
          {lblExpr ? (
            <div
              className={`font-mono max-w-full ${
                lblLayout!.multiline ? 'whitespace-normal break-words line-clamp-2' : 'truncate'
              } ${
                lblPromptText ? 'text-purple-300/90' : 'text-amber-300/90'
              }`}
              style={{
                fontSize: `${lblLayout!.fontSize}px`,
                lineHeight: 1.25,
                marginTop: '0.3em',
              }}
              title={lblExpr}
            >
              {lblDisplay}
            </div>
          ) : (
            <div style={{
              fontSize: `${s.labelSize || 14}px`,
              color: s.labelColor || '#999',
              fontFamily: s.labelFontFamily || 'Inter, sans-serif',
            }}>
              Metric Label
            </div>
          )}
        </div>
        {isBound && (
          <span className={`absolute top-1 right-1 inline-flex items-center gap-0.5 text-[8px] font-bold uppercase tracking-wider text-white px-1.5 py-0.5 rounded pointer-events-none select-none ${
            isAiBound ? 'bg-purple-600/90' : 'bg-orange-500/90'
          }`}>
            {isAiBound ? <Sparkles className="w-2.5 h-2.5" /> : <Database className="w-2.5 h-2.5" />}
            {isAiBound ? 'AI Bound' : 'Bound'}
          </span>
        )}
      </div>
    )
  }

  // ─── CHART: show placeholder with chart icon ───
  if (zone.type === 'chart') {
    const cfg = (zone as any).chartConfig || {}
    const types = (cfg.preferredChartTypes || []).join(', ') || 'chart'
    return (
      <div
        className="w-full h-full flex flex-col items-center justify-center overflow-hidden rounded"
        onClick={e => { e.stopPropagation(); onClick() }}
        style={{
          backgroundColor: isSelected ? colors.bg : colors.bg,
          border: isSelected
            ? `2px solid ${colors.accent}`
            : `2px dashed ${colors.border}`,
        }}
      >
        {/* Mini chart bars for visual effect */}
        <div className="flex items-end gap-1 mb-1 pointer-events-none select-none" style={{ height: '40%' }}>
          {[0.6, 0.9, 0.4, 0.75, 0.55].map((h, i) => (
            <div
              key={i}
              className="rounded-sm"
              style={{
                width: Math.max(6, Math.min(16, (zone.position?.width || 100) * 0.06)),
                height: `${h * 100}%`,
                background: `${colors.accent}${i === 1 ? '' : '80'}`,
              }}
            />
          ))}
        </div>
        <span className="text-[9px] uppercase tracking-wider text-gray-500 pointer-events-none select-none">
          {types}
        </span>
      </div>
    )
  }

  // ─── IMAGE: show binding token (if bound), static image, or placeholder in configured shape ───
  if (zone.type === 'image') {
    const pos = zone.position || { width: 200, height: 200 }
    const iconSize = Math.min(pos.width * 0.3, pos.height * 0.3, 64)
    const imageUrl = (zone as any).imageUrl
    const imgBindingExpr = (zone as any).imageBinding ? configToExpression((zone as any).imageBinding) : null
    const imgFormulaLayout = imgBindingExpr
      ? computeFormulaLayout(imgBindingExpr, Math.max(24, pos.width - 24), Math.max(14, pos.height * 0.28), 10, 24, false)
      : null
    const imgSurface = buildZoneSurfaceCSS(s, 1, { defaultPadding: 0 })
    const shapeGeom = getImageShapeGeometry(s.shape, s.borderRadius, 1)
    const shapeDef = getImageShapeDefinition(s.shape)
    const shapeShadow = getImageShapeShadowCSS(s.shape, s.boxShadow)
    const shapeBoxStyle = getImageShapeCSS(shapeGeom)
    const hasCustomBorder = Boolean(imgSurface.border)
    const borderColor = isSelected ? colors.accent : imgBindingExpr ? '#f97316' : colors.border
    const hasExplicitBg = Boolean(s.backgroundColor && s.backgroundColor !== 'transparent')
    const boxBg = isSelected ? colors.bg : (imgSurface.backgroundColor || (hasExplicitBg ? s.backgroundColor : '#1e293b'))

    return (
      <div
        className="w-full h-full relative"
        onClick={e => { e.stopPropagation(); onClick() }}
        style={shapeShadow}
      >
        <div
          className="w-full h-full relative flex flex-col items-center justify-center overflow-hidden"
          style={{
            backgroundColor: boxBg,
            padding: imgSurface.paddingPx > 0 ? imgSurface.paddingCss : undefined,
            ...shapeBoxStyle,
            ...(shapeGeom.kind === 'radius'
              ? {
                  border: hasCustomBorder
                    ? imgSurface.border
                    : `2px dashed ${borderColor}`,
                }
              : {}),
          }}
        >
          {imgBindingExpr ? (
            <div className="pointer-events-none select-none flex flex-col items-center justify-center max-w-full px-2">
              <ImageIcon
                className="mb-1"
                style={{ width: Math.max(18, iconSize * 0.65), height: Math.max(18, iconSize * 0.65), color: '#38bdf8', opacity: 0.75 }}
              />
              <span
                className="font-mono font-semibold text-sky-200 bg-gray-950/85 border border-sky-400/40 rounded max-w-full truncate"
                style={{
                  fontSize: `${imgFormulaLayout!.fontSize}px`,
                  lineHeight: 1.25,
                  padding: '0.15em 0.45em',
                }}
              >
                {imgBindingExpr}
              </span>
            </div>
          ) : imageUrl ? (
            <div
              className="w-full h-full overflow-hidden relative"
              style={shapeBoxStyle}
            >
              <img
                src={imageUrl}
                alt=""
                draggable={false}
                className="w-full h-full pointer-events-none select-none block"
                style={{
                  objectFit: (s.imageFit as any) || 'cover',
                  objectPosition: s.objectPosition || 'center',
                  opacity: s.imageOpacity !== undefined ? s.imageOpacity / 100 : (s.opacity !== undefined ? (s.opacity > 1 ? s.opacity / 100 : s.opacity) : 1),
                  filter: (s.imageBlur || s.blur) ? `blur(${s.imageBlur || s.blur}px)` : undefined,
                }}
              />
            </div>
          ) : (
            <div className="pointer-events-none select-none flex flex-col items-center justify-center px-2">
              <ImageIcon
                style={{ width: iconSize, height: iconSize, color: colors.accent, opacity: 0.45 }}
              />
              {iconSize > 22 && (
                <span className="text-[10px] uppercase tracking-wider mt-1 font-medium" style={{ color: colors.accent, opacity: 0.6 }}>
                  {shapeGeom.shape === 'rectangle' ? 'Image' : shapeDef.shortLabel}
                </span>
              )}
            </div>
          )}
        </div>

        <PolygonOutlineSvg
          geom={shapeGeom}
          strokeColor={hasCustomBorder ? (s.borderColor || '#ffffff') : borderColor}
          strokeWidth={hasCustomBorder ? Math.max(1, Number(s.borderWidth) || 1) : 2}
          dashed={!hasCustomBorder}
        />

        {imgBindingExpr && (
          <span className="absolute top-1 right-1 inline-flex items-center gap-0.5 text-[8px] font-bold uppercase tracking-wider bg-orange-500/90 text-white px-1.5 py-0.5 rounded pointer-events-none select-none z-10">
            <Database className="w-2.5 h-2.5" />
            Bound
          </span>
        )}
      </div>
    )
  }

  // ─── DECORATION: render dividers, borders, shapes, icons, SVGs ───
  if (zone.type === 'decoration') {
    const subtype = (zone as any).subtype || 'divider'
    const isSelectedBorder = isSelected ? `2px solid ${colors.accent}` : `1px dashed ${colors.border}50`

    // 1. Divider / Separator line
    if (subtype === 'divider' || subtype === 'line') {
      const isHorizontal = (zone.position?.width || 100) >= (zone.position?.height || 10)
      const thickness = s.dividerThickness || s.lineThickness || (isHorizontal ? zone.position?.height : zone.position?.width) || 2
      const lineColor = s.dividerColor || s.lineColor || colors.accent
      const lineStyle = s.dividerStyle || s.lineStyle || 'solid'

      return (
        <div
          className="w-full h-full flex items-center justify-center relative overflow-visible"
          onClick={e => { e.stopPropagation(); onClick() }}
          style={{
            minHeight: '6px',
            minWidth: '6px',
          }}
        >
          <div
            style={{
              width: isHorizontal ? '100%' : `${Math.max(thickness, 1)}px`,
              height: isHorizontal ? `${Math.max(thickness, 1)}px` : '100%',
              backgroundColor: lineStyle === 'dashed' || lineStyle === 'dotted' ? 'transparent' : lineColor,
              borderTop: lineStyle !== 'solid' && isHorizontal ? `${Math.max(thickness, 1)}px ${lineStyle} ${lineColor}` : undefined,
              borderLeft: lineStyle !== 'solid' && !isHorizontal ? `${Math.max(thickness, 1)}px ${lineStyle} ${lineColor}` : undefined,
              borderRadius: isHorizontal ? '1px' : '0px',
              boxShadow: isSelected ? `0 0 0 1px ${colors.accent}` : undefined,
            }}
          />
        </div>
      )
    }

    // 2. Border
    if (subtype === 'border') {
      return (
        <div
          className="w-full h-full"
          onClick={e => { e.stopPropagation(); onClick() }}
          style={{
            border: `${s.borderWidth || 2}px ${s.borderStyle || 'solid'} ${s.borderColor || colors.accent}`,
            borderRadius: s.borderRadius ? `${s.borderRadius}px` : undefined,
            backgroundColor: isSelected ? `${colors.accent}15` : 'transparent',
          }}
        />
      )
    }

    // 3. Shape (rectangle, circle, dots, etc.)
    if (subtype === 'shape') {
      const isCircle = s.shapeType === 'circle'
      const isDots = s.shapeType === 'dots'
      const colorBindingExpr = (zone as any).colorBinding ? configToExpression((zone as any).colorBinding) : null
      const pos = zone.position || { width: 100, height: 100 }
      const colorLayout = colorBindingExpr
        ? computeFormulaLayout(colorBindingExpr, Math.max(24, pos.width * 0.92 - 12), Math.max(12, pos.height - 12), 9, 22, false)
        : null
      return (
        <div
          className="w-full h-full relative overflow-hidden flex items-center justify-center"
          onClick={e => { e.stopPropagation(); onClick() }}
          style={{
            backgroundColor: isDots ? 'transparent' : (s.shapeColor || colors.accent),
            opacity: s.shapeOpacity ?? 0.6,
            borderRadius: isCircle ? '50%' : s.borderRadius ? `${s.borderRadius}px` : 0,
            border: s.strokeWidth ? `${s.strokeWidth}px ${s.strokeStyle || 'solid'} ${s.strokeColor || colors.accent}` : isSelectedBorder,
          }}
        >
          {isDots && (
            <div className="w-full h-full flex flex-wrap gap-2 p-2 opacity-60">
              {Array.from({ length: 16 }).map((_, i) => (
                <div key={i} className="w-2 h-2 rounded-full" style={{ backgroundColor: s.shapeColor || colors.accent }} />
              ))}
            </div>
          )}
          {colorBindingExpr && (
            <span
              className="pointer-events-none select-none font-mono font-semibold text-orange-200 bg-gray-950/90 border border-orange-400/50 rounded truncate max-w-[92%]"
              style={{
                fontSize: `${colorLayout!.fontSize}px`,
                lineHeight: 1.25,
                padding: '0.12em 0.4em',
              }}
            >
              {colorBindingExpr}
            </span>
          )}
        </div>
      )
    }

    // 4. SVG Icon / Vector
    if (subtype === 'svg-icon' || subtype === 'icon') {
      const iconSize = Math.min(zone.position?.width || 48, zone.position?.height || 48, 64)
      return (
        <div
          className="w-full h-full flex items-center justify-center overflow-hidden"
          onClick={e => { e.stopPropagation(); onClick() }}
          style={{
            border: isSelectedBorder,
            backgroundColor: isSelected ? colors.bg : 'transparent',
          }}
        >
          {s.svgContent ? (
            <div
              className="w-full h-full flex items-center justify-center"
              style={{ color: s.svgColor || colors.accent, opacity: s.svgOpacity || 0.8 }}
              dangerouslySetInnerHTML={{ __html: sanitizeSVG(s.svgContent) }}
            />
          ) : (
            <div className="flex flex-col items-center justify-center text-center opacity-70">
              <span style={{ fontSize: `${iconSize * 0.5}px` }}>
                {s.iconType?.startsWith('emoji-') ? s.iconType.replace('emoji-', '') : '✨'}
              </span>
            </div>
          )}
        </div>
      )
    }

    // 5. Fallback for any other decoration subtype
    return (
      <div
        className="w-full h-full flex items-center justify-center overflow-hidden rounded"
        onClick={e => { e.stopPropagation(); onClick() }}
        style={{
          border: isSelectedBorder,
          backgroundColor: isSelected ? colors.bg : `${colors.accent}10`,
        }}
      >
        <span className="text-[10px] uppercase font-bold tracking-wider text-pink-400 opacity-60">
          {subtype}
        </span>
      </div>
    )
  }

  // ─── Fallback ───
  return (
    <div
      className="w-full h-full flex items-center justify-center"
      onClick={e => { e.stopPropagation(); onClick() }}
      style={{
        backgroundColor: colors.bg,
        border: isSelected ? `2px solid ${colors.accent}` : `2px dashed ${colors.border}`,
      }}
    >
      <ZoneLabel label={getZoneLabel(zone)} color={colors.accent} message={(zone as BaseZone).message} />
    </div>
  )
}


// ═══════════════════════════════════════════════════════
// Background CSS
// ═══════════════════════════════════════════════════════

function getBackgroundCSS(s: any): React.CSSProperties {
  if (s.type === 'solid') return { backgroundColor: s.color || '#0f172a' }
  if (s.type === 'gradient') {
    return {
      background: `linear-gradient(${s.gradientDirection || '135deg'}, ${s.gradientColor1 || '#0f172a'}, ${s.gradientColor2 || '#1e293b'})`,
    }
  }
  if (s.type === 'image' && s.imageUrl) {
    const opacity = s.imageOpacity !== undefined ? s.imageOpacity / 100 : (s.opacity !== undefined ? s.opacity : 1)
    const blur = s.imageBlur !== undefined ? s.imageBlur : (s.blur !== undefined ? s.blur : 0)
    return {
      backgroundImage: `url(${s.imageUrl})`,
      backgroundSize: s.imageFit || 'cover',
      backgroundPosition: 'center',
      opacity,
      filter: blur > 0 ? `blur(${blur}px)` : undefined,
    }
  }
  if (s.type === 'pattern') {
    const patternBg: Record<string, string> = {
      dots: `radial-gradient(circle, ${s.patternColor || '#fff'}20 1px, transparent 1px)`,
      lines: `repeating-linear-gradient(0deg, ${s.patternColor || '#fff'}10, ${s.patternColor || '#fff'}10 1px, transparent 1px, transparent 20px)`,
      grid: `linear-gradient(${s.patternColor || '#fff'}10 1px, transparent 1px), linear-gradient(90deg, ${s.patternColor || '#fff'}10 1px, transparent 1px)`,
      diagonal: `repeating-linear-gradient(45deg, ${s.patternColor || '#fff'}10, ${s.patternColor || '#fff'}10 1px, transparent 1px, transparent 20px)`,
    }
    return {
      backgroundColor: s.color || '#0f172a',
      backgroundImage: patternBg[s.patternType || 'dots'] || patternBg.dots,
      backgroundSize: '20px 20px',
      opacity: s.patternOpacity !== undefined ? s.patternOpacity : 1,
    }
  }
  return { backgroundColor: '#0f172a' }
}

// ═══════════════════════════════════════════════════════
// Zone Label (small overlay)
// ═══════════════════════════════════════════════════════

function ZoneLabel({ label, color, message }: { label: string; color: string; message?: string }) {
  return (
    <div className="absolute bottom-1 left-1 flex flex-col items-start gap-0.5 pointer-events-none select-none">
      <span
        className="text-[8px] uppercase tracking-wider font-medium px-1.5 py-0.5 rounded-sm"
        style={{ color, background: 'rgba(0,0,0,0.5)' }}
      >
        {label}
      </span>
      {message && (
        <div className="flex items-center gap-0.5 text-[7px] text-gray-400 px-1">
          <MessageSquare className="w-2 h-2 shrink-0" />
          <span className="truncate max-w-[100px]">{message}</span>
        </div>
      )}
    </div>
  )
}



