"use client"

import React, { createContext, useContext, useState, useMemo, useCallback, useEffect, useRef } from 'react'
import type {
  FormatSkeleton, FormatZone, ZoneType, FormatColorPalette,
  FormatDimensions, ZonePosition, BaseZone, FormatCategory,
} from '@/lib/format-types'
import { createDefaultSkeleton, createZone, duplicateZonesInList } from './format-builder-utils'
import type { EditFormatData } from './format-builder-types'
import { incrementBindingConfigPosition, incrementBindingPositionInText } from '@/lib/data-binding'
import { useDecorationStore, type DecorationShape } from '@/lib/stores/decoration-store'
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
  inlineBlobUrlsInDraft,
  loadFormatDraft,
  saveFormatDraft,
  type FormatBuilderDraft,
} from './format-builder-draft'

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

  // ─── Canvas UI ─────────────────────────────
  zoom: number
  setZoom: (v: number | ((prev: number) => number)) => void
  showGuides: boolean
  setShowGuides: (v: boolean | ((prev: boolean) => boolean)) => void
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
  moveZoneOrder: (id: string, direction: 'up' | 'down') => void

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
    }))
    markDirty()
    return true
  }, [syncHistoryCounts, markDirty])

  // ─── Metadata & UI state ────────────────────

  const [formatName, setFormatNameState] = useState(
    initialDraft?.formatName ?? editFormat?.name ?? 'New Format'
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
  const [showGuides, setShowGuides] = useState(true)
  const [gridSize, setGridSize] = useState(10)
  const [selectedZoneId, setSelectedZoneIdState] = useState<string | null>(null)
  const [selectedZoneIds, setSelectedZoneIdsState] = useState<string[]>([])
  const [panMode, setPanMode] = useState(false)
  const [marqueeMode, setMarqueeMode] = useState(false)
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 })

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
  }, [])

  const setSelectedZoneIds = useCallback((ids: string[]) => {
    const unique = Array.from(new Set(ids))
    setSelectedZoneIdsState(unique)
    setSelectedZoneIdState(unique.length === 1 ? unique[0] : (unique[0] || null))
  }, [])

  const toggleZoneSelection = useCallback((id: string) => {
    const exists = selectedZoneIds.includes(id)
    const next = exists ? selectedZoneIds.filter(x => x !== id) : [...selectedZoneIds, id]
    setSelectedZoneIdsState(next)
    setSelectedZoneIdState(next.length > 0 ? next[next.length - 1] : null)
  }, [selectedZoneIds])

  const clearZoneMultiSelect = useCallback(() => {
    setSelectedZoneIdState(null)
    setSelectedZoneIdsState([])
  }, [])

  // ─── Derived ───────────────────────────────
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

  const deleteZone = useCallback((id: string) => {
    const target = skeletonRef.current.zones.find(z => z.id === id)
    if (target) {
      for (const url of collectZoneBlobUrls(target)) revokeBlob(url)
    }
    commitZoneHistory()
    setSkeleton(prev => ({ ...prev, zones: prev.zones.filter(z => z.id !== id) }))
    const next = selectedZoneIds.filter(x => x !== id)
    setSelectedZoneIdsState(next)
    setSelectedZoneIdState(cur => cur === id ? (next[0] || null) : cur)
  }, [selectedZoneIds, commitZoneHistory, revokeBlob])

  const deleteSelectedZones = useCallback(() => {
    const ids = selectedZoneIds.length > 0 ? selectedZoneIds : (selectedZoneId ? [selectedZoneId] : [])
    if (ids.length === 0) return
    const idSet = new Set(ids)
    const curZones = skeletonRef.current.zones
    const candidateUrls = new Set<string>()
    for (const z of curZones) {
      if (idSet.has(z.id)) {
        for (const url of collectZoneBlobUrls(z)) candidateUrls.add(url)
      }
    }
    if (candidateUrls.size > 0) {
      const stillReferenced = new Set<string>()
      for (const z of curZones) {
        if (!idSet.has(z.id)) {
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
    }
    commitZoneHistory()
    setSkeleton(prev => ({ ...prev, zones: prev.zones.filter(z => !idSet.has(z.id)) }))
    setSelectedZoneIdState(null)
    setSelectedZoneIdsState([])
  }, [selectedZoneIds, selectedZoneId, commitZoneHistory, revokeBlob])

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
    }))
    setSelectedZoneIdState(null)
    setSelectedZoneIdsState([])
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
      const targets = prev.zones.filter(z => idSet.has(z.id) && z.position)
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
          if (!idSet.has(z.id) || !z.position) return z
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

  const moveZoneOrder = useCallback((id: string, direction: 'up' | 'down') => {
    const idx = skeletonRef.current.zones.findIndex(z => z.id === id)
    if (idx < 0) return
    const target = direction === 'up' ? idx - 1 : idx + 1
    if (target < 0 || target >= skeletonRef.current.zones.length) return
    commitZoneHistory()
    setSkeleton(prev => {
      const i = prev.zones.findIndex(z => z.id === id)
      if (i < 0) return prev
      const newZones = [...prev.zones]
      const t = direction === 'up' ? i - 1 : i + 1
      if (t < 0 || t >= newZones.length) return prev
      ;[newZones[i], newZones[t]] = [newZones[t], newZones[i]]
      return { ...prev, zones: newZones }
    })
  }, [commitZoneHistory])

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
  const alignZone = useCallback((alignment: 'left' | 'center-h' | 'right' | 'top' | 'center-v' | 'bottom') => {
    const ids = selectedZoneIds.length > 0 ? selectedZoneIds : (selectedZoneId ? [selectedZoneId] : [])
    if (ids.length === 0) return
    const idSet = new Set(ids)
    commitZoneHistory()
    setSkeleton(prev => {
      const targets = prev.zones.filter(z => idSet.has(z.id) && z.position)
      if (targets.length === 0) return prev
      const d = prev.dimensions

      // Single zone -> align to canvas; Multi-selected zones -> align to group bounding box
      let refLeft = 0
      let refTop = 0
      let refRight = d.width
      let refBottom = d.height

      if (targets.length > 1) {
        refLeft = Math.min(...targets.map(z => z.position!.x))
        refTop = Math.min(...targets.map(z => z.position!.y))
        refRight = Math.max(...targets.map(z => z.position!.x + z.position!.width))
        refBottom = Math.max(...targets.map(z => z.position!.y + z.position!.height))
      }

      const refCenterX = (refLeft + refRight) / 2
      const refCenterY = (refTop + refBottom) / 2

      return {
        ...prev,
        zones: prev.zones.map(z => {
          if (!idSet.has(z.id) || !z.position) return z
          const pos = { ...z.position }
          switch (alignment) {
            case 'left':     pos.x = Math.round(refLeft); break
            case 'center-h': pos.x = Math.round(refCenterX - pos.width / 2); break
            case 'right':    pos.x = Math.round(refRight - pos.width); break
            case 'top':      pos.y = Math.round(refTop); break
            case 'center-v': pos.y = Math.round(refCenterY - pos.height / 2); break
            case 'bottom':   pos.y = Math.round(refBottom - pos.height); break
          }
          return { ...z, position: pos } as FormatZone
        }),
      }
    })
  }, [selectedZoneIds, selectedZoneId])

  const distributeZones = useCallback((axis: 'horizontal' | 'vertical') => {
    if (selectedZoneIds.length < 3) return
    const idSet = new Set(selectedZoneIds)
    commitZoneHistory()
    setSkeleton(prev => {
      const targets = prev.zones.filter(z => idSet.has(z.id) && z.position)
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
    zoom, setZoom,
    showGuides, setShowGuides,
    gridSize, setGridSize,
    panMode, setPanMode,
    marqueeMode, setMarqueeMode,
    panOffset, setPanOffset,
    addZone: addZoneHandler,
    deleteZone, deleteSelectedZones, clearAll, duplicateZone, duplicateSelectedZones, duplicateZoneIncrementRank,
    updateZone, updateZoneStyle, updateZonePosition, moveSelectedZones,
    moveZoneOrder,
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
    selectedZone, zoom, showGuides, gridSize,
    panMode, setPanMode, marqueeMode, setMarqueeMode, panOffset, setPanOffset,
    addZoneHandler, deleteZone, deleteSelectedZones, clearAll, duplicateZone, duplicateSelectedZones, duplicateZoneIncrementRank, updateZone, updateZoneStyle,
    updateZonePosition, moveSelectedZones, moveZoneOrder, setDimensions, setPalette, applyStylePack, alignZone, distributeZones,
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
