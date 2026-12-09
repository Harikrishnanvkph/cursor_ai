"use client"

import React, { createContext, useContext, useState, useMemo, useCallback, useEffect, useRef } from 'react'
import type {
  FormatSkeleton, FormatZone, ZoneType, FormatColorPalette,
  FormatDimensions, ZonePosition, BaseZone, FormatCategory, FormatGroup,
} from '@/lib/format-types'
import {
  computeUnifiedAlignment,
  createDefaultSkeleton,
  createZone,
  duplicateZonesInList,
  reconcileGroups,
  reorderZoneZIndex,
  type CanvasAlignment,
  type ZoneLayerAction,
} from './format-builder-utils'
import type { EditFormatData } from './format-builder-types'
import { incrementBindingConfigPosition, incrementBindingPositionInText } from '@/lib/data-binding'
import { useDecorationStore, applyShapeLayerOrder, type DecorationShape } from '@/lib/stores/decoration-store'
import { decorationFileRegistry } from '@/lib/stores/decoration-file-registry'
import { applyStylePackToSkeleton } from '@/lib/format-style-packs'
import { ensureZoneFontsLoaded } from '@/lib/typography-registry'
import {
  createHistoryStack,
  pushSnapshot,
  pushCoalescedSnapshot,
  undoStack,
  redoStack,
  collectZoneBlobUrls,
  clampZonesToDimensions,
  clampShapesToDimensions,
  type HistoryStack,
  type ZoneHistorySnapshot,
} from './format-builder-history'
import {
  clearFormatDraft,
  getFormatDraftKey,
  getFormatGuidesKey,
  inlineBlobUrlsInDraft,
  loadCustomGuides,
  loadFormatDraft,
  saveCustomGuides,
  saveFormatDraft,
  type FormatBuilderDraft,
} from './format-builder-draft'
import type { CustomGuideLine } from '@/lib/canvas-smart-guides'

// ==========================================
// CONTEXT SHAPE
// ==========================================

interface FormatBuilderContextValue {
  // ─── Skeleton state ────────────────────────
  skeleton: FormatSkeleton
  setSkeleton: React.Dispatch<React.SetStateAction<FormatSkeleton>>

  // ─── Metadata ──────────────────────────────
  formatName: string
  setFormatName: (v: string) => void
  formatDesc: string
  setFormatDesc: (v: string) => void
  category: FormatCategory
  setCategory: (v: FormatCategory) => void
  tagsInput: string
  setTagsInput: (v: string) => void
  sortOrder: number
  setSortOrder: (v: number) => void

  // ─── Selection ─────────────────────────────
  selectedZoneId: string | null
  setSelectedZoneId: (id: string | null) => void
  selectedZoneIds: string[]
  setSelectedZoneIds: (ids: string[]) => void
  toggleZoneSelection: (id: string) => void
  clearZoneMultiSelect: () => void
  selectedZone: FormatZone | null
  activeGroupId: string | null
  setActiveGroupId: (id: string | null) => void
  suppressNextZoneClearRef: React.MutableRefObject<boolean>

  // ─── Canvas UI ─────────────────────────────
  zoom: number
  setZoom: (v: number | ((prev: number) => number)) => void
  showGuides: boolean
  setShowGuides: (v: boolean | ((prev: boolean) => boolean)) => void
  showRulers: boolean
  setShowRulers: (v: boolean | ((prev: boolean) => boolean)) => void
  smartGuidesEnabled: boolean
  setSmartGuidesEnabled: (v: boolean | ((prev: boolean) => boolean)) => void
  customGuides: CustomGuideLine[]
  addCustomGuide: (axis: 'x' | 'y', pos: number) => string
  updateCustomGuide: (id: string, pos: number) => void
  removeCustomGuide: (id: string) => void
  clearCustomGuides: () => void
  gridSize: number
  setGridSize: (v: number) => void
  panMode: boolean
  setPanMode: React.Dispatch<React.SetStateAction<boolean>>
  marqueeMode: boolean
  setMarqueeMode: React.Dispatch<React.SetStateAction<boolean>>
  panOffset: { x: number; y: number }
  setPanOffset: React.Dispatch<React.SetStateAction<{ x: number; y: number }>>

  // ─── Zone CRUD ─────────────────────────────
  addZone: (type: ZoneType, subConfig?: Record<string, any>) => void
  deleteZone: (id: string) => void
  deleteSelectedZones: () => void
  clearAll: () => void
  duplicateZone: (id: string) => void
  duplicateSelectedZones: () => string[]
  duplicateZoneIncrementRank: (id: string) => void
  updateZone: (id: string, updates: Partial<FormatZone>) => void
  updateZoneStyle: (id: string, styleUpdates: Record<string, any>) => void
  updateZonePosition: (id: string, position: ZonePosition) => void
  moveSelectedZones: (dx: number, dy: number) => void
  reorderZoneLayer: (ids: string | string[], action: ZoneLayerAction) => void
  toggleZoneLock: (ids: string | string[], forceLocked?: boolean) => void
  toggleZoneVisibility: (ids: string | string[], forceVisible?: boolean) => void

  // ─── Grouping ──────────────────────────────
  createGroupFromSelection: () => string | null
  ungroupById: (groupId: string) => void
  ungroupSelection: () => void
  selectGroup: (groupId: string) => void
  renameGroup: (groupId: string, name: string) => void
  toggleGroupLock: (groupId: string) => void
  toggleGroupVisibility: (groupId: string) => void
  reorderGroupLayer: (groupId: string, action: ZoneLayerAction) => void
  duplicateGroup: (groupId: string) => void
  deleteGroup: (groupId: string) => void
  reconcileAfterShapeChange: (shapes: DecorationShape[]) => void

  // ─── Dimensions / Palette ──────────────────
  setDimensions: (width: number, height: number, aspect: string, label: string) => void
  setPalette: (updates: Partial<FormatColorPalette>) => void
  applyStylePack: (packId: string) => void

  // ─── Canvas tools ──────────────────────────
  alignZone: (alignment: 'left' | 'center-h' | 'right' | 'top' | 'center-v' | 'bottom') => void
  distributeZones: (axis: 'horizontal' | 'vertical') => void

  // ─── Edit mode & Dirty state ───────────────
  isEditing: boolean
  editFormat: EditFormatData | null
  adminMode: boolean
  isDirty: boolean
  markDirty: () => void
  markSaved: () => void
  clearDraft: () => void

  // ─── Zone Undo / Redo ──────────────────────
  canUndoZones: boolean
  canRedoZones: boolean
  commitZoneHistory: (coalesceKey?: string) => void
  undoZones: () => boolean
  redoZones: () => boolean
  initialShapeHistory: { past: DecorationShape[][]; future: DecorationShape[][] } | null

  // ─── Blob registry (Object URL image handling) ──
  registerBlob: (file: File) => string
  revokeBlob: (blobUrl: string) => void
  blobRegistry: React.RefObject<Map<string, File>>
}

const FormatBuilderContext = createContext<FormatBuilderContextValue | null>(null)

export function useFormatBuilder() {
  const ctx = useContext(FormatBuilderContext)
  if (!ctx) throw new Error('useFormatBuilder must be within <FormatBuilderProvider>')
  return ctx
}

// ==========================================
// PROVIDER
// ==========================================

export function FormatBuilderProvider({
  children,
  editFormat = null,
  adminMode = false,
}: {
  children: React.ReactNode
  editFormat?: EditFormatData | null
  adminMode?: boolean
}) {
  const isEditing = !!editFormat?.id
  const draftKey = useMemo(() => getFormatDraftKey(editFormat?.id, adminMode), [editFormat?.id, adminMode])
  const initialDraft = useMemo(() => loadFormatDraft(draftKey), [draftKey])

  // ─── Core state ────────────────────────────
  const [skeleton, setSkeleton] = useState<FormatSkeleton>(
    () => initialDraft?.skeleton ?? editFormat?.skeleton ?? createDefaultSkeleton()
  )

  // ─── Blob registry + data-URI cache for refresh survival ──
  const blobRegistryRef = useRef<Map<string, File>>(new Map())
  const blobDataUrlCacheRef = useRef<Map<string, string>>(new Map())
  const skipPersistRef = useRef(false)
  const [isDirty, setIsDirty] = useState(() => Boolean(initialDraft))
  const isDirtyRef = useRef(isDirty)
  isDirtyRef.current = isDirty
  const flushDraftRef = useRef<() => void>(() => {})

  const cacheBlobDataUrl = useCallback((blobUrl: string, file: File) => {
    if (!blobUrl.startsWith('blob:') || blobDataUrlCacheRef.current.has(blobUrl)) return
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string' && (blobRegistryRef.current.has(blobUrl) || decorationFileRegistry.has(blobUrl))) {
        blobDataUrlCacheRef.current.set(blobUrl, reader.result)
        flushDraftRef.current()
      }
    }
    reader.readAsDataURL(file)
  }, [])

  const registerBlob = useCallback((file: File): string => {
    const blobUrl = URL.createObjectURL(file)
    blobRegistryRef.current.set(blobUrl, file)
    cacheBlobDataUrl(blobUrl, file)
    return blobUrl
  }, [cacheBlobDataUrl])

  const revokeBlob = useCallback((blobUrl: string) => {
    if (blobUrl && blobUrl.startsWith('blob:')) {
      URL.revokeObjectURL(blobUrl)
      blobRegistryRef.current.delete(blobUrl)
      blobDataUrlCacheRef.current.delete(blobUrl)
    }
  }, [])

  const clearDraft = useCallback(() => {
    skipPersistRef.current = true
    clearFormatDraft(draftKey)
  }, [draftKey])

  const markDirty = useCallback(() => {
    skipPersistRef.current = false
    setIsDirty(true)
  }, [])

  const markSaved = useCallback(() => {
    setIsDirty(false)
    clearDraft()
  }, [clearDraft])

  const skeletonRef = useRef(skeleton)
  skeletonRef.current = skeleton
  const historyRef = useRef<HistoryStack<ZoneHistorySnapshot>>(
    initialDraft?.zoneHistory &&
    Array.isArray(initialDraft.zoneHistory.past) &&
    Array.isArray(initialDraft.zoneHistory.future)
      ? {
          past: initialDraft.zoneHistory.past,
          future: initialDraft.zoneHistory.future,
          lastKey: null,
          lastAt: 0,
        }
      : createHistoryStack()
  )
  const [historyCounts, setHistoryCounts] = useState(() => ({
    past: historyRef.current.past.length,
    future: historyRef.current.future.length,
  }))
  const initialShapeHistory = useMemo(
    () =>
      initialDraft?.shapeHistory &&
      Array.isArray(initialDraft.shapeHistory.past) &&
      Array.isArray(initialDraft.shapeHistory.future)
        ? initialDraft.shapeHistory
        : null,
    [initialDraft]
  )

  const syncHistoryCounts = useCallback((stack: HistoryStack<ZoneHistorySnapshot>) => {
    setHistoryCounts({ past: stack.past.length, future: stack.future.length })
  }, [])

  const commitZoneHistory = useCallback((coalesceKey?: string) => {
    const cur = skeletonRef.current
    const snap: ZoneHistorySnapshot = {
      zones: cur.zones,
      dimensions: cur.dimensions,
      colorPalette: cur.colorPalette,
      groups: cur.groups,
    }
    historyRef.current = coalesceKey
      ? pushCoalescedSnapshot(historyRef.current, snap, coalesceKey, Date.now(), 400, 30)
      : pushSnapshot(historyRef.current, snap, 30)
    syncHistoryCounts(historyRef.current)
    markDirty()
  }, [syncHistoryCounts, markDirty])

  const undoZones = useCallback((): boolean => {
    const cur = skeletonRef.current
    const currentSnap: ZoneHistorySnapshot = {
      zones: cur.zones,
      dimensions: cur.dimensions,
      colorPalette: cur.colorPalette,
      groups: cur.groups,
    }
    const { stack, snapshot } = undoStack(historyRef.current, currentSnap)
    if (!snapshot) return false
    historyRef.current = stack
    syncHistoryCounts(stack)
    setSkeleton(prev => ({
      ...prev,
      zones: snapshot.zones,
      dimensions: snapshot.dimensions,
      colorPalette: snapshot.colorPalette,
      groups: snapshot.groups !== undefined ? snapshot.groups : prev.groups,
    }))
    markDirty()
    return true
  }, [syncHistoryCounts, markDirty])

  const redoZones = useCallback((): boolean => {
    const cur = skeletonRef.current
    const currentSnap: ZoneHistorySnapshot = {
      zones: cur.zones,
      dimensions: cur.dimensions,
      colorPalette: cur.colorPalette,
      groups: cur.groups,
    }
    const { stack, snapshot } = redoStack(historyRef.current, currentSnap)
    if (!snapshot) return false
    historyRef.current = stack
    syncHistoryCounts(stack)
    setSkeleton(prev => ({
      ...prev,
      zones: snapshot.zones,
      dimensions: snapshot.dimensions,
      colorPalette: snapshot.colorPalette,
      groups: snapshot.groups !== undefined ? snapshot.groups : prev.groups,
    }))
    markDirty()
    return true
  }, [syncHistoryCounts, markDirty])

  // ─── Metadata & UI state ────────────────────

  const [formatName, setFormatNameState] = useState(
    initialDraft?.formatName ?? editFormat?.name ?? 'New Template'
  )
  const [formatDesc, setFormatDescState] = useState(
    initialDraft?.formatDesc ?? editFormat?.description ?? ''
  )
  const [category, setCategoryState] = useState<FormatCategory>(
    initialDraft?.category ?? editFormat?.category ?? 'infographic'
  )
  const [tagsInput, setTagsInputState] = useState(
    initialDraft?.tagsInput ?? editFormat?.tags?.join(', ') ?? ''
  )
  const [sortOrder, setSortOrderState] = useState(
    initialDraft?.sortOrder ?? editFormat?.sort_order ?? 0
  )

  const setFormatName = useCallback((v: string) => { setFormatNameState(v); markDirty() }, [markDirty])
  const setFormatDesc = useCallback((v: string) => { setFormatDescState(v); markDirty() }, [markDirty])
  const setCategory = useCallback((v: FormatCategory) => { setCategoryState(v); markDirty() }, [markDirty])
  const setTagsInput = useCallback((v: string) => { setTagsInputState(v); markDirty() }, [markDirty])
  const setSortOrder = useCallback((v: number) => { setSortOrderState(v); markDirty() }, [markDirty])

  // ─── UI state ──────────────────────────────
  const [zoom, setZoom] = useState(0.5)
  const [showGuides, setShowGuides] = useState(false)
  const [showRulers, setShowRulers] = useState(true)
  const [smartGuidesEnabled, setSmartGuidesEnabled] = useState(true)
  const guidesStorageKey = useMemo(() => getFormatGuidesKey(editFormat?.id, adminMode), [editFormat?.id, adminMode])
  const [customGuides, setCustomGuides] = useState<CustomGuideLine[]>(() => loadCustomGuides(guidesStorageKey))
  const [gridSize, setGridSize] = useState(0)
  const [selectedZoneId, setSelectedZoneIdState] = useState<string | null>(null)
  const [selectedZoneIds, setSelectedZoneIdsState] = useState<string[]>([])
  const selectedZoneIdsRef = useRef(selectedZoneIds)
  selectedZoneIdsRef.current = selectedZoneIds
  const [activeGroupIdState, setActiveGroupIdState] = useState<string | null>(null)
  const suppressNextZoneClearRef = useRef(false)
  const [panMode, setPanMode] = useState(false)
  const [marqueeMode, setMarqueeMode] = useState(false)
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 })

  useEffect(() => {
    saveCustomGuides(guidesStorageKey, customGuides)
  }, [guidesStorageKey, customGuides])

  const addCustomGuide = useCallback((axis: 'x' | 'y', pos: number): string => {
    const id = `guide-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const rounded = Math.round(pos)
    setCustomGuides(prev => [...prev, { id, axis, pos: rounded }])
    return id
  }, [])

  const updateCustomGuide = useCallback((id: string, pos: number) => {
    const rounded = Math.round(pos)
    setCustomGuides(prev => prev.map(g => (g.id === id && g.pos !== rounded ? { ...g, pos: rounded } : g)))
  }, [])

  const removeCustomGuide = useCallback((id: string) => {
    setCustomGuides(prev => prev.filter(g => g.id !== id))
  }, [])

  const clearCustomGuides = useCallback(() => {
    setCustomGuides([])
  }, [])

  // ─── Auto-save draft across page refreshes ──
  const draftStateRef = useRef<FormatBuilderDraft>({
    formatName, formatDesc, category, tagsInput, sortOrder, skeleton,
  })
  draftStateRef.current = { formatName, formatDesc, category, tagsInput, sortOrder, skeleton }

  const flushDraft = useCallback(() => {
    if (!isDirtyRef.current || skipPersistRef.current) return
    const cur = draftStateRef.current
    const deco = useDecorationStore.getState()
    const shapes = deco.activeMode === 'custom-format' ? deco.shapes : (cur.skeleton.decorations || [])
    const merged: FormatSkeleton = { ...cur.skeleton, decorations: shapes as any }
    for (const d of shapes as any[]) {
      const file = typeof d?.imageUrl === 'string' ? decorationFileRegistry.get(d.imageUrl) : undefined
      if (file) cacheBlobDataUrl(d.imageUrl, file)
    }
    saveFormatDraft(
      draftKey,
      inlineBlobUrlsInDraft(
        {
          ...cur,
          skeleton: merged,
          zoneHistory: { past: historyRef.current.past, future: historyRef.current.future },
          shapeHistory: { past: deco.pastShapes, future: deco.futureShapes },
        },
        blobDataUrlCacheRef.current
      )
    )
  }, [draftKey, cacheBlobDataUrl])
  flushDraftRef.current = flushDraft

  useEffect(() => {
    if (!isDirty || skipPersistRef.current) return
    const timer = setTimeout(flushDraft, 450)
    return () => clearTimeout(timer)
  }, [isDirty, skeleton, historyCounts, formatName, formatDesc, category, tagsInput, sortOrder, flushDraft])

  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') flushDraft() }
    window.addEventListener('pagehide', flushDraft)
    window.addEventListener('beforeunload', flushDraft)
    document.addEventListener('visibilitychange', onHide)
    return () => {
      flushDraft()
      blobRegistryRef.current.forEach((_, url) => URL.revokeObjectURL(url))
      blobRegistryRef.current.clear()
      blobDataUrlCacheRef.current.clear()
      window.removeEventListener('pagehide', flushDraft)
      window.removeEventListener('beforeunload', flushDraft)
      document.removeEventListener('visibilitychange', onHide)
    }
  }, [flushDraft])

  const setSelectedZoneId = useCallback((id: string | null) => {
    setSelectedZoneIdState(id)
    setSelectedZoneIdsState(id ? [id] : [])
    setActiveGroupIdState(null)
  }, [])

  const setSelectedZoneIds = useCallback((ids: string[]) => {
    const unique = Array.from(new Set(ids))
    setSelectedZoneIdsState(unique)
    setSelectedZoneIdState(unique.length === 1 ? unique[0] : (unique[0] || null))
    setActiveGroupIdState(null)
  }, [])

  const toggleZoneSelection = useCallback((id: string) => {
    const cur = selectedZoneIdsRef.current
    const next = cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id]
    selectedZoneIdsRef.current = next
    setSelectedZoneIdsState(next)
    setSelectedZoneIdState(next.length > 0 ? next[next.length - 1] : null)
    setActiveGroupIdState(null)
  }, [])

  const clearZoneMultiSelect = useCallback(() => {
    setSelectedZoneIdState(null)
    setSelectedZoneIdsState([])
    setActiveGroupIdState(null)
  }, [])

  // ─── Derived ───────────────────────────────
  const activeGroupId = useMemo(
    () => (activeGroupIdState && skeleton.groups?.some(g => g.id === activeGroupIdState) ? activeGroupIdState : null),
    [activeGroupIdState, skeleton.groups]
  )

  const selectedZone = useMemo(() =>
    skeleton.zones.find(z => z.id === selectedZoneId) || null,
    [skeleton.zones, selectedZoneId]
  )

  // ─── Zone CRUD ─────────────────────────────
  const addZoneHandler = useCallback((type: ZoneType, subConfig?: Record<string, any>) => {
    const cur = skeletonRef.current
    if (type === 'background') {
      const existingBg = cur.zones.find(z => z.type === 'background')
      if (existingBg) {
        setSelectedZoneId(existingBg.id)
        setPanMode(false)
        setMarqueeMode(false)
        return
      }
    }
    commitZoneHistory()
    const newZone = createZone(type, cur.dimensions, cur.colorPalette, subConfig)
    setSkeleton(prev => ({ ...prev, zones: [...prev.zones, newZone] }))
    setSelectedZoneId(newZone.id)
    setPanMode(false)
    setMarqueeMode(false)
  }, [setSelectedZoneId, commitZoneHistory])

  const cleanupRemovedZoneBlobs = useCallback((curZones: FormatZone[], removedIdSet: Set<string>) => {
    const candidateUrls = new Set<string>()
    for (const z of curZones) {
      if (removedIdSet.has(z.id)) {
        for (const url of collectZoneBlobUrls(z)) candidateUrls.add(url)
      }
    }
    if (candidateUrls.size === 0) return
    const stillReferenced = new Set<string>()
    for (const z of curZones) {
      if (!removedIdSet.has(z.id)) {
        for (const url of collectZoneBlobUrls(z)) stillReferenced.add(url)
      }
    }
    for (const snap of [...historyRef.current.past, ...historyRef.current.future]) {
      for (const z of snap.zones) {
        for (const url of collectZoneBlobUrls(z)) stillReferenced.add(url)
      }
    }
    for (const url of candidateUrls) {
      if (!stillReferenced.has(url)) revokeBlob(url)
    }
  }, [revokeBlob])

  const clearOrphanShapeGroups = useCallback((
    deco: ReturnType<typeof useDecorationStore.getState>,
    validGroups: FormatGroup[],
    excludeIds?: ReadonlySet<string>
  ) => {
    const validIds = new Set(validGroups.map(g => g.id))
    const orphanShapeIds = deco.shapes
      .filter(s => (!excludeIds || !excludeIds.has(s.id)) && s.groupId && !validIds.has(s.groupId))
      .map(s => s.id)
    if (orphanShapeIds.length > 0) {
      deco.setShapesGroup(orphanShapeIds, undefined)
    }
  }, [])

  const commitReconciledZones = useCallback((nextZones: FormatZone[], nextGroups?: FormatGroup[]) => {
    const deco = useDecorationStore.getState()
    const rec = reconcileGroups(nextZones, deco.shapes, nextGroups ?? skeletonRef.current.groups)
    setSkeleton(prev => ({
      ...prev,
      zones: rec.zones,
      groups: rec.groups,
    }))
    if (rec.changed) {
      clearOrphanShapeGroups(deco, rec.groups)
    }
  }, [clearOrphanShapeGroups])

  const deleteZone = useCallback((id: string) => {
    const cur = skeletonRef.current
    const target = cur.zones.find(z => z.id === id)
    if (!target || target.locked) return
    cleanupRemovedZoneBlobs(cur.zones, new Set([id]))
    commitZoneHistory()
    commitReconciledZones(cur.zones.filter(z => z.id !== id))
    const next = selectedZoneIds.filter(x => x !== id)
    setSelectedZoneIdsState(next)
    setSelectedZoneIdState(curSel => curSel === id ? (next[0] || null) : curSel)
  }, [selectedZoneIds, commitZoneHistory, cleanupRemovedZoneBlobs, commitReconciledZones])

  const deleteSelectedZones = useCallback(() => {
    const rawIds = selectedZoneIds.length > 0 ? selectedZoneIds : (selectedZoneId ? [selectedZoneId] : [])
    if (rawIds.length === 0) return
    const cur = skeletonRef.current
    const unlockedIds = rawIds.filter(id => {
      const z = cur.zones.find(item => item.id === id)
      return z && !z.locked
    })
    if (unlockedIds.length === 0) return
    const idSet = new Set(unlockedIds)
    cleanupRemovedZoneBlobs(cur.zones, idSet)
    commitZoneHistory()
    commitReconciledZones(cur.zones.filter(z => !idSet.has(z.id)))
    const remaining = rawIds.filter(id => !idSet.has(id))
    setSelectedZoneIdsState(remaining)
    setSelectedZoneIdState(remaining[0] || null)
    if (remaining.length === 0) setActiveGroupIdState(null)
  }, [selectedZoneIds, selectedZoneId, commitZoneHistory, cleanupRemovedZoneBlobs, commitReconciledZones])

  const clearAll = useCallback(() => {
    const cur = skeletonRef.current
    const decoState = useDecorationStore.getState()
    const hasZones = cur.zones.length > 0
    const hasLegacyDecos = Boolean(cur.decorations && cur.decorations.length > 0)
    const hasShapes = decoState.shapes.length > 0
    const hasZoneHistory = historyRef.current.past.length > 0 || historyRef.current.future.length > 0
    const hasShapeHistory = decoState.pastShapes.length > 0 || decoState.futureShapes.length > 0
    if (!hasZones && !hasLegacyDecos && !hasShapes && !hasZoneHistory && !hasShapeHistory) return

    for (const z of cur.zones) {
      for (const url of collectZoneBlobUrls(z)) revokeBlob(url)
    }
    for (const snap of [...historyRef.current.past, ...historyRef.current.future]) {
      for (const z of snap.zones) {
        for (const url of collectZoneBlobUrls(z)) revokeBlob(url)
      }
    }

    historyRef.current = createHistoryStack()
    syncHistoryCounts(historyRef.current)
    markDirty()

    setSkeleton(prev => ({
      ...prev,
      zones: [],
      decorations: [],
      groups: [],
    }))
    setSelectedZoneIdState(null)
    setSelectedZoneIdsState([])
    setActiveGroupIdState(null)
    setPanMode(false)
    setMarqueeMode(false)

    if (hasShapes) {
      decoState.clearShapes()
    } else {
      decoState.setSelectedShapeId(null)
      decoState.clearMultiSelect()
      decoState.setDrawingMode(null)
    }
    if (hasShapes || hasShapeHistory) {
      decoState.clearShapeHistory()
    }
  }, [syncHistoryCounts, markDirty, revokeBlob])

  const duplicateZone = useCallback((id: string) => {
    const zone = skeletonRef.current.zones.find(z => z.id === id)
    if (!zone) return
    commitZoneHistory()
    const copy: FormatZone = JSON.parse(JSON.stringify(zone))
    copy.id = `${zone.type}-${Date.now()}-dup`
    delete (copy as any).groupId
    if (copy.position) {
      copy.position = { ...copy.position, x: copy.position.x + 20, y: copy.position.y + 20 }
    }
    setSkeleton(prev => ({ ...prev, zones: [...prev.zones, copy] }))
    setSelectedZoneId(copy.id)
  }, [commitZoneHistory, setSelectedZoneId])

  const duplicateSelectedZones = useCallback((): string[] => {
    const ids = selectedZoneIds.length > 0 ? selectedZoneIds : (selectedZoneId ? [selectedZoneId] : [])
    if (ids.length === 0) return []
    const cur = skeletonRef.current
    const { zones: nextZones, copiedIds } = duplicateZonesInList(cur.zones, ids, cur.dimensions)
    if (copiedIds.length === 0) return []
    commitZoneHistory()
    setSkeleton(prev => ({ ...prev, zones: nextZones }))
    setSelectedZoneIds(copiedIds)
    return copiedIds
  }, [selectedZoneIds, selectedZoneId, commitZoneHistory, setSelectedZoneIds])

  const duplicateZoneIncrementRank = useCallback((id: string) => {
    const cur = skeletonRef.current
    const zone = cur.zones.find(z => z.id === id)
    if (!zone) return
    commitZoneHistory()
    const copy: any = JSON.parse(JSON.stringify(zone))
    copy.id = `${zone.type}-${Date.now()}-rnext`
    delete copy.groupId
    if (copy.position) {
      const dy = Math.max(24, Math.round((copy.position.height || 40) + 12))
      copy.position = {
        ...copy.position,
        y: Math.min(cur.dimensions.height - Math.min(copy.position.height || 20, cur.dimensions.height), copy.position.y + dy),
      }
    }
    if (typeof copy.content === 'string') {
      copy.content = incrementBindingPositionInText(copy.content, 1)
    }
    if (copy.valueBinding) copy.valueBinding = incrementBindingConfigPosition(copy.valueBinding, 1)
    if (copy.labelBinding) copy.labelBinding = incrementBindingConfigPosition(copy.labelBinding, 1)
    if (copy.imageBinding) copy.imageBinding = incrementBindingConfigPosition(copy.imageBinding, 1)
    if (copy.colorBinding) copy.colorBinding = incrementBindingConfigPosition(copy.colorBinding, 1)
    if (copy.backgroundColorBinding) copy.backgroundColorBinding = incrementBindingConfigPosition(copy.backgroundColorBinding, 1)
    setSkeleton(prev => ({ ...prev, zones: [...prev.zones, copy as FormatZone] }))
    setSelectedZoneId(copy.id)
  }, [commitZoneHistory, setSelectedZoneId])

  const updateZone = useCallback((id: string, updates: Partial<FormatZone>) => {
    commitZoneHistory(`zone:${id}`)
    setSkeleton(prev => ({
      ...prev,
      zones: prev.zones.map(z => z.id === id ? { ...z, ...updates } as FormatZone : z),
    }))
  }, [commitZoneHistory])

  const updateZoneStyle = useCallback((id: string, styleUpdates: Record<string, any>) => {
    commitZoneHistory(`style:${id}`)
    setSkeleton(prev => ({
      ...prev,
      zones: prev.zones.map(z =>
        z.id === id ? { ...z, style: { ...(z as any).style, ...styleUpdates } } as FormatZone : z
      ),
    }))
  }, [commitZoneHistory])

  const updateZonePosition = useCallback((id: string, position: ZonePosition) => {
    markDirty()
    setSkeleton(prev => ({
      ...prev,
      zones: prev.zones.map(z => z.id === id ? { ...z, position } as FormatZone : z),
    }))
  }, [markDirty])

  const moveSelectedZones = useCallback((dx: number, dy: number) => {
    const ids = selectedZoneIds.length > 0 ? selectedZoneIds : (selectedZoneId ? [selectedZoneId] : [])
    if (ids.length === 0) return
    const idSet = new Set(ids)
    markDirty()
    setSkeleton(prev => {
      const targets = prev.zones.filter(z => idSet.has(z.id) && z.position && !z.locked)
      if (targets.length === 0) return prev
      const d = prev.dimensions
      const minX = Math.min(...targets.map(z => z.position!.x))
      const minY = Math.min(...targets.map(z => z.position!.y))
      const maxX = Math.max(...targets.map(z => z.position!.x + z.position!.width))
      const maxY = Math.max(...targets.map(z => z.position!.y + z.position!.height))
      const clampedDx = Math.max(-minX, Math.min(d.width - maxX, dx))
      const clampedDy = Math.max(-minY, Math.min(d.height - maxY, dy))
      return {
        ...prev,
        zones: prev.zones.map(z => {
          if (!idSet.has(z.id) || !z.position || z.locked) return z
          return {
            ...z,
            position: {
              ...z.position,
              x: Math.round(z.position.x + clampedDx),
              y: Math.round(z.position.y + clampedDy),
            },
          } as FormatZone
        }),
      }
    })
  }, [selectedZoneIds, selectedZoneId])

  const reorderZoneLayer = useCallback((ids: string | string[], action: ZoneLayerAction) => {
    const list = typeof ids === 'string' ? [ids] : ids
    if (list.length === 0) return
    commitZoneHistory()
    setSkeleton(prev => {
      const nextZones = reorderZoneZIndex(prev.zones, list, action)
      return nextZones === prev.zones ? prev : { ...prev, zones: nextZones }
    })
  }, [commitZoneHistory])

  const toggleZoneLock = useCallback((ids: string | string[], forceLocked?: boolean) => {
    const idSet = new Set(Array.isArray(ids) ? ids : [ids])
    if (idSet.size === 0) return
    commitZoneHistory()
    setSkeleton(prev => ({
      ...prev,
      zones: prev.zones.map(z => {
        if (!idSet.has(z.id)) return z
        const locked = forceLocked !== undefined ? forceLocked : !z.locked
        return { ...z, locked } as FormatZone
      }),
    }))
  }, [commitZoneHistory])

  const toggleZoneVisibility = useCallback((ids: string | string[], forceVisible?: boolean) => {
    const idSet = new Set(Array.isArray(ids) ? ids : [ids])
    if (idSet.size === 0) return
    commitZoneHistory()
    setSkeleton(prev => ({
      ...prev,
      zones: prev.zones.map(z => {
        if (!idSet.has(z.id)) return z
        const currentVisible = z.visible !== false
        const visible = forceVisible !== undefined ? forceVisible : !currentVisible
        return { ...z, visible } as FormatZone
      }),
    }))
  }, [commitZoneHistory])

  // ─── Grouping CRUD ─────────────────────────
  const selectGroup = useCallback((groupId: string) => {
    const cur = skeletonRef.current
    const deco = useDecorationStore.getState()
    const zoneIds = cur.zones.filter(z => z.groupId === groupId).map(z => z.id)
    const shapeIds = deco.shapes.filter(s => s.groupId === groupId).map(s => s.id)
    suppressNextZoneClearRef.current = true
    if (shapeIds.length > 0) {
      deco.setSelectedShapeIds(shapeIds)
    } else {
      deco.setSelectedShapeId(null)
      deco.clearMultiSelect()
    }
    setSelectedZoneIdsState(zoneIds)
    setSelectedZoneIdState(zoneIds[0] || null)
    setActiveGroupIdState(groupId)
  }, [])

  const createGroupFromSelection = useCallback((): string | null => {
    const cur = skeletonRef.current
    const deco = useDecorationStore.getState()
    const selZones = (selectedZoneIdsRef.current.length > 0 ? selectedZoneIdsRef.current : (selectedZoneId ? [selectedZoneId] : []))
      .filter(id => cur.zones.some(z => z.id === id && z.type !== 'background'))
    const selShapes = deco.selectedShapeIds.length > 0
      ? deco.selectedShapeIds
      : (deco.selectedShapeId ? [deco.selectedShapeId] : [])
    if (selZones.length + selShapes.length < 2) return null

    const existingNames = new Set((cur.groups || []).map(g => g.name.toLowerCase()))
    let n = (cur.groups?.length || 0) + 1
    while (existingNames.has(`group ${n}`)) n++
    const groupId = `grp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const newGroup: FormatGroup = { id: groupId, name: `Group ${n}`, locked: false, visible: true }

    const zoneSet = new Set(selZones)
    const shapeSet = new Set(selShapes)
    const updatedZones = cur.zones.map(z => zoneSet.has(z.id) ? ({ ...z, groupId } as FormatZone) : z)
    const updatedShapes = deco.shapes.map(s => shapeSet.has(s.id) ? { ...s, groupId } : s)
    const rec = reconcileGroups(updatedZones, updatedShapes, [...(cur.groups || []), newGroup])

    commitZoneHistory()
    suppressNextZoneClearRef.current = true
    if (selShapes.length > 0) {
      deco.commitHistory()
      deco.setShapesGroup(selShapes, groupId)
      clearOrphanShapeGroups(deco, rec.groups, shapeSet)
      deco.setSelectedShapeIds(selShapes)
    }
    setSkeleton(prev => ({ ...prev, zones: rec.zones, groups: rec.groups }))
    setSelectedZoneIdsState(selZones)
    setSelectedZoneIdState(selZones[0] || null)
    setActiveGroupIdState(groupId)
    return groupId
  }, [selectedZoneId, commitZoneHistory, clearOrphanShapeGroups])

  const ungroupById = useCallback((groupId: string) => {
    const cur = skeletonRef.current
    const deco = useDecorationStore.getState()
    const memberZones = cur.zones.filter(z => z.groupId === groupId).map(z => z.id)
    const memberShapes = deco.shapes.filter(s => s.groupId === groupId).map(s => s.id)
    commitZoneHistory()
    suppressNextZoneClearRef.current = true
    if (memberShapes.length > 0) {
      deco.commitHistory()
      deco.setShapesGroup(memberShapes, undefined)
      deco.setSelectedShapeIds(memberShapes)
    }
    setSkeleton(prev => ({
      ...prev,
      groups: (prev.groups || []).filter(g => g.id !== groupId),
      zones: prev.zones.map(z => {
        if (z.groupId !== groupId) return z
        const copy = { ...z }
        delete copy.groupId
        return copy as FormatZone
      }),
    }))
    setSelectedZoneIdsState(memberZones)
    setSelectedZoneIdState(memberZones[0] || null)
    setActiveGroupIdState(curId => curId === groupId ? null : curId)
  }, [commitZoneHistory])

  const ungroupSelection = useCallback(() => {
    const cur = skeletonRef.current
    const deco = useDecorationStore.getState()
    const selZones = selectedZoneIdsRef.current.length > 0 ? selectedZoneIdsRef.current : (selectedZoneId ? [selectedZoneId] : [])
    const selShapes = deco.selectedShapeIds.length > 0 ? deco.selectedShapeIds : (deco.selectedShapeId ? [deco.selectedShapeId] : [])
    const groupIds = new Set<string>()
    if (activeGroupIdState) groupIds.add(activeGroupIdState)
    for (const zid of selZones) {
      const z = cur.zones.find(item => item.id === zid)
      if (z?.groupId) groupIds.add(z.groupId)
    }
    for (const sid of selShapes) {
      const s = deco.shapes.find(item => item.id === sid)
      if (s?.groupId) groupIds.add(s.groupId)
    }
    groupIds.forEach(gid => ungroupById(gid))
  }, [selectedZoneId, activeGroupIdState, ungroupById])

  const renameGroup = useCallback((groupId: string, name: string) => {
    const trimmed = name.trim()
    if (!trimmed) return
    commitZoneHistory(`rename-group:${groupId}`)
    setSkeleton(prev => ({
      ...prev,
      groups: (prev.groups || []).map(g => g.id === groupId ? { ...g, name: trimmed } : g),
    }))
  }, [commitZoneHistory])

  const toggleGroupFlag = useCallback((groupId: string, field: 'locked' | 'visible') => {
    const cur = skeletonRef.current
    const group = cur.groups?.find(g => g.id === groupId)
    const deco = useDecorationStore.getState()
    const zoneIds = new Set(cur.zones.filter(z => z.groupId === groupId).map(z => z.id))
    const shapeIds = deco.shapes.filter(s => s.groupId === groupId).map(s => s.id)
    const nextVal = field === 'locked'
      ? (group?.locked !== undefined ? !group.locked : !(
          cur.zones.some(z => zoneIds.has(z.id) && z.locked) ||
          deco.shapes.some(s => s.groupId === groupId && s.locked)
        ))
      : !(group?.visible !== false)
    commitZoneHistory()
    setSkeleton(prev => ({
      ...prev,
      groups: (prev.groups || []).map(g => g.id === groupId ? { ...g, [field]: nextVal } : g),
      zones: prev.zones.map(z => zoneIds.has(z.id) ? ({ ...z, [field]: nextVal } as FormatZone) : z),
    }))
    if (shapeIds.length > 0) {
      if (field === 'locked') deco.setShapesLocked(shapeIds, nextVal)
      else deco.setShapesVisible(shapeIds, nextVal)
    }
  }, [commitZoneHistory])

  const toggleGroupLock = useCallback((groupId: string) => toggleGroupFlag(groupId, 'locked'), [toggleGroupFlag])
  const toggleGroupVisibility = useCallback((groupId: string) => toggleGroupFlag(groupId, 'visible'), [toggleGroupFlag])

  const reorderGroupLayer = useCallback((groupId: string, action: ZoneLayerAction) => {
    const cur = skeletonRef.current
    const deco = useDecorationStore.getState()
    const zoneIds = cur.zones.filter(z => z.groupId === groupId).map(z => z.id)
    const shapeIds = deco.shapes.filter(s => s.groupId === groupId).map(s => s.id)
    if (zoneIds.length > 0) reorderZoneLayer(zoneIds, action)
    if (shapeIds.length > 0) applyShapeLayerOrder(deco, shapeIds, action)
  }, [reorderZoneLayer])

  const duplicateGroup = useCallback((groupId: string) => {
    const cur = skeletonRef.current
    const deco = useDecorationStore.getState()
    const origGroup = cur.groups?.find(g => g.id === groupId)
    const groupZoneIds = cur.zones.filter(z => z.groupId === groupId && z.type !== 'background').map(z => z.id)
    const groupShapeIds = deco.shapes.filter(s => s.groupId === groupId).map(s => s.id)
    if (groupZoneIds.length + groupShapeIds.length === 0) return

    const newGroupId = `grp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const dupZones = duplicateZonesInList(cur.zones, groupZoneIds, cur.dimensions, Date.now(), { preserveGroupId: newGroupId })
    const offset = groupZoneIds.length > 0 ? { dx: dupZones.dx, dy: dupZones.dy } : { dx: 20, dy: 20 }
    let copiedShapeIds: string[] = []
    suppressNextZoneClearRef.current = true
    if (groupShapeIds.length > 0) {
      copiedShapeIds = deco.duplicateShapes(groupShapeIds, { groupId: newGroupId, dx: offset.dx, dy: offset.dy })
    }
    const newGroup: FormatGroup = {
      id: newGroupId,
      name: `${origGroup?.name || 'Group'} (Copy)`,
      locked: false,
      visible: true,
    }
    commitZoneHistory()
    setSkeleton(prev => ({
      ...prev,
      zones: dupZones.zones,
      groups: [...(prev.groups || []), newGroup],
    }))
    if (copiedShapeIds.length > 0) {
      deco.setSelectedShapeIds(copiedShapeIds)
    } else {
      deco.setSelectedShapeId(null)
      deco.clearMultiSelect()
    }
    setSelectedZoneIdsState(dupZones.copiedIds)
    setSelectedZoneIdState(dupZones.copiedIds[0] || null)
    setActiveGroupIdState(newGroupId)
  }, [commitZoneHistory])

  const deleteGroup = useCallback((groupId: string) => {
    const cur = skeletonRef.current
    const deco = useDecorationStore.getState()
    const group = cur.groups?.find(g => g.id === groupId)
    const groupZones = cur.zones.filter(z => z.groupId === groupId)
    const groupShapes = deco.shapes.filter(s => s.groupId === groupId)
    if (group?.locked || groupZones.some(z => z.locked) || groupShapes.some(s => s.locked)) return

    const removeZoneIds = new Set(groupZones.filter(z => z.type !== 'background').map(z => z.id))
    cleanupRemovedZoneBlobs(cur.zones, removeZoneIds)
    commitZoneHistory()
    if (groupShapes.length > 0) {
      deco.removeShapes(groupShapes.map(s => s.id))
    }
    setSkeleton(prev => ({
      ...prev,
      zones: prev.zones.filter(z => !removeZoneIds.has(z.id)),
      groups: (prev.groups || []).filter(g => g.id !== groupId),
    }))
    setSelectedZoneIdsState(prev => prev.filter(id => !removeZoneIds.has(id)))
    setSelectedZoneIdState(prev => prev && removeZoneIds.has(prev) ? null : prev)
    setActiveGroupIdState(curId => curId === groupId ? null : curId)
  }, [commitZoneHistory, cleanupRemovedZoneBlobs])

  const reconcileAfterShapeChange = useCallback((shapes: DecorationShape[]) => {
    const cur = skeletonRef.current
    if (!cur.groups?.length && !cur.zones.some(z => z.groupId) && !shapes.some(s => s.groupId)) {
      return
    }
    const rec = reconcileGroups(cur.zones, shapes, cur.groups)
    if (!rec.changed) return
    setSkeleton(prev => ({ ...prev, zones: rec.zones, groups: rec.groups }))
    clearOrphanShapeGroups(useDecorationStore.getState(), rec.groups)
  }, [clearOrphanShapeGroups])

  // ─── Dimensions / Palette ──────────────────
  const setDimensions = useCallback((width: number, height: number, aspect: string, label: string) => {
    commitZoneHistory()
    setSkeleton(prev => ({
      ...prev,
      dimensions: { width, height, aspect, label },
      zones: clampZonesToDimensions(prev.zones, width, height),
    }))
    const decoState = useDecorationStore.getState()
    if (decoState.activeMode === 'custom-format' && decoState.shapes.length > 0) {
      const clampedShapes = clampShapesToDimensions(decoState.shapes, width, height)
      decoState.setShapes(clampedShapes, 'custom-format')
    }
  }, [commitZoneHistory])

  const setPalette = useCallback((updates: Partial<FormatColorPalette>) => {
    commitZoneHistory('palette')
    setSkeleton(prev => ({
      ...prev,
      colorPalette: { ...prev.colorPalette, ...updates },
    }))
  }, [commitZoneHistory])

  const applyStylePack = useCallback((packId: string) => {
    commitZoneHistory()
    setSkeleton(prev => {
      const next = applyStylePackToSkeleton(prev, packId)
      ensureZoneFontsLoaded(next.zones as any)
      return next
    })
  }, [commitZoneHistory])

  // ─── Canvas tools ──────────────────────────
  const alignZone = useCallback((alignment: CanvasAlignment) => {
    const cur = skeletonRef.current
    const deco = useDecorationStore.getState()
    const zoneIds = selectedZoneIdsRef.current.length > 0
      ? selectedZoneIdsRef.current
      : (selectedZoneId ? [selectedZoneId] : [])
    const shapeIds = deco.selectedShapeIds.length > 0
      ? deco.selectedShapeIds
      : (deco.selectedShapeId ? [deco.selectedShapeId] : [])

    const { zonePositions, shapeUpdates } = computeUnifiedAlignment({
      zones: cur.zones,
      zoneIds,
      shapes: deco.shapes,
      shapeIds,
      alignment,
      dims: cur.dimensions,
    })

    if (zonePositions.size > 0) {
      commitZoneHistory()
      setSkeleton(prev => ({
        ...prev,
        zones: prev.zones.map(z => (
          zonePositions.has(z.id)
            ? ({ ...z, position: zonePositions.get(z.id)! } as FormatZone)
            : z
        )),
      }))
    }
    if (shapeUpdates.length > 0) {
      deco.updateShapes(shapeUpdates)
    }
  }, [selectedZoneId, commitZoneHistory])

  const distributeZones = useCallback((axis: 'horizontal' | 'vertical') => {
    if (selectedZoneIds.length < 3) return
    const idSet = new Set(selectedZoneIds)
    commitZoneHistory()
    setSkeleton(prev => {
      const targets = prev.zones.filter(z => idSet.has(z.id) && z.position && !z.locked)
      if (targets.length < 3) return prev

      const sorted = [...targets].sort((a, b) =>
        axis === 'horizontal' ? a.position!.x - b.position!.x : a.position!.y - b.position!.y
      )

      const first = sorted[0].position!
      const last = sorted[sorted.length - 1].position!
      const totalSpan = axis === 'horizontal'
        ? (last.x + last.width) - first.x
        : (last.y + last.height) - first.y
      const sumSizes = sorted.reduce(
        (acc, z) => acc + (axis === 'horizontal' ? z.position!.width : z.position!.height),
        0
      )
      const gap = (totalSpan - sumSizes) / (sorted.length - 1)

      const posMap = new Map<string, ZonePosition>()
      let cursor = axis === 'horizontal' ? first.x : first.y
      for (const z of sorted) {
        const p = { ...z.position! }
        if (axis === 'horizontal') {
          p.x = Math.round(cursor)
          cursor += p.width + gap
        } else {
          p.y = Math.round(cursor)
          cursor += p.height + gap
        }
        posMap.set(z.id, p)
      }

      return {
        ...prev,
        zones: prev.zones.map(z => posMap.has(z.id) ? { ...z, position: posMap.get(z.id)! } as FormatZone : z),
      }
    })
  }, [selectedZoneIds])

  const value = useMemo<FormatBuilderContextValue>(() => ({
    skeleton, setSkeleton,
    formatName, setFormatName,
    formatDesc, setFormatDesc,
    category, setCategory,
    tagsInput, setTagsInput,
    sortOrder, setSortOrder,
    selectedZoneId, setSelectedZoneId,
    selectedZoneIds, setSelectedZoneIds, toggleZoneSelection, clearZoneMultiSelect,
    selectedZone,
    activeGroupId,
    setActiveGroupId: setActiveGroupIdState,
    suppressNextZoneClearRef,
    zoom, setZoom,
    showGuides, setShowGuides,
    showRulers, setShowRulers,
    smartGuidesEnabled, setSmartGuidesEnabled,
    customGuides, addCustomGuide, updateCustomGuide, removeCustomGuide, clearCustomGuides,
    gridSize, setGridSize,
    panMode, setPanMode,
    marqueeMode, setMarqueeMode,
    panOffset, setPanOffset,
    addZone: addZoneHandler,
    deleteZone, deleteSelectedZones, clearAll, duplicateZone, duplicateSelectedZones, duplicateZoneIncrementRank,
    updateZone, updateZoneStyle, updateZonePosition, moveSelectedZones,
    reorderZoneLayer, toggleZoneLock, toggleZoneVisibility,
    createGroupFromSelection, ungroupById, ungroupSelection, selectGroup,
    renameGroup, toggleGroupLock, toggleGroupVisibility, reorderGroupLayer, duplicateGroup, deleteGroup,
    reconcileAfterShapeChange,
    setDimensions, setPalette, applyStylePack,
    alignZone, distributeZones,
    isEditing, editFormat, adminMode,
    isDirty, markDirty, markSaved, clearDraft,
    canUndoZones: historyCounts.past > 0,
    canRedoZones: historyCounts.future > 0,
    commitZoneHistory, undoZones, redoZones, initialShapeHistory,
    registerBlob, revokeBlob, blobRegistry: blobRegistryRef,
  }), [
    skeleton, formatName, formatDesc, category, tagsInput, sortOrder,
    selectedZoneId, setSelectedZoneId, selectedZoneIds, setSelectedZoneIds, toggleZoneSelection, clearZoneMultiSelect,
    selectedZone, activeGroupId, zoom, showGuides, showRulers, smartGuidesEnabled, customGuides, addCustomGuide, updateCustomGuide, removeCustomGuide, clearCustomGuides, gridSize,
    panMode, setPanMode, marqueeMode, setMarqueeMode, panOffset, setPanOffset,
    addZoneHandler, deleteZone, deleteSelectedZones, clearAll, duplicateZone, duplicateSelectedZones, duplicateZoneIncrementRank, updateZone, updateZoneStyle,
    updateZonePosition, moveSelectedZones, reorderZoneLayer, toggleZoneLock, toggleZoneVisibility,
    createGroupFromSelection, ungroupById, ungroupSelection, selectGroup,
    renameGroup, toggleGroupLock, toggleGroupVisibility, reorderGroupLayer, duplicateGroup, deleteGroup,
    reconcileAfterShapeChange,
    setDimensions, setPalette, applyStylePack, alignZone, distributeZones,
    isEditing, editFormat, adminMode,
    isDirty, markDirty, markSaved, clearDraft, historyCounts, commitZoneHistory, undoZones, redoZones, initialShapeHistory,
    registerBlob, revokeBlob,
  ])

  return (
    <FormatBuilderContext.Provider value={value}>
      {children}
    </FormatBuilderContext.Provider>
  )
}
