/**
 * Format Gallery Store (Zustand)
 * 
 * Manages the gallery state: whether gallery mode is active, which formats
 * are available, which variant was selected, and filter state.
 * 
 * Persistence strategy:
 *   - selectedFormatId, contentPackage, contextualImageUrl → persisted for refresh
 *   - selectedFormatSnapshot → persisted copy of the MODIFIED format skeleton
 *     so that user edits (zone style changes, background updates) survive refresh
 *   - formats[], userFormats[] → NOT persisted (loaded from database on demand)
 *   - UI state (gallery open, filters, hover) → NOT persisted (resets on refresh)
 */

import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { createExpiringStorage } from '@/lib/storage-utils'
import { useFormatHoverStore } from '@/lib/stores/format-hover-store'
import type { FormatCategory, FormatBlueprintRow, GalleryFilters, ZoneType } from '@/lib/format-types'
import { dataService } from '@/lib/data-service'
import { createZone } from '@/components/format-builder/format-builder-utils'
import { defaultFormats } from '@/lib/format-defaults'
import { hasBindingTokens } from '@/lib/data-binding/expression-parser'
import { applyStylePackToSkeleton, getStylePackById, restoreOriginalThemeOnSkeleton } from '@/lib/format-style-packs'
import { ensureZoneFontsLoaded } from '@/lib/typography-registry'
import { useChartStore } from '@/lib/chart-store'
import { applyChartContrastToConfig, isColorDark } from '@/lib/utils/template-chart-builder'

const fallbackOfficialFormats: FormatBlueprintRow[] = defaultFormats.map((f, idx) => ({
  id: f.id,
  name: f.name,
  description: f.description || null,
  category: f.category,
  skeleton: f,
  dimensions: f.dimensions,
  tags: f.tags || [],
  thumbnail_url: f.thumbnailUrl || null,
  user_id: null,
  is_official: true,
  is_public: true,
  sort_order: f.sortOrder ?? idx,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
}))

export interface ContextualUnsplashMeta {
  url: string
  photoId?: string | null
  downloadLocation?: string | null
  authorName?: string | null
  authorLink?: string | null
  tracked?: boolean
}

export const UNSAVED_FORMAT_PREFIX = 'unsaved-'

export function isUnsavedFormatId(id: string | null | undefined): boolean {
  return Boolean(id && id.startsWith(UNSAVED_FORMAT_PREFIX))
}

export function stripUnsavedFormatPrefix(id: string | null | undefined): string {
  if (!id) return ''
  let current = id
  while (current.startsWith(UNSAVED_FORMAT_PREFIX)) {
    current = current.slice(UNSAVED_FORMAT_PREFIX.length)
  }
  return current
}

export function findFormatInCatalog(
  formatId: string | null | undefined,
  formats: FormatBlueprintRow[] = [],
  userFormats: FormatBlueprintRow[] = [],
  unsavedTemplates: UnsavedTemplate[] = []
): FormatBlueprintRow | null {
  if (!formatId) return null
  const unsavedMatch = unsavedTemplates.find(t => t.id === formatId)
  if (unsavedMatch?.snapshot) return unsavedMatch.snapshot
  const baseId = stripUnsavedFormatPrefix(formatId)
  const catalog = [...formats, ...userFormats, ...fallbackOfficialFormats]
  return catalog.find(f => f.id === formatId || f.id === baseId) || null
}

export interface UnsavedTemplate {
  id: string
  baseFormatId: string
  baseFormatName: string
  name: string
  snapshot: FormatBlueprintRow
  decorations: any[]
  updatedAt: number
}

interface FormatGalleryStore {
  // Gallery Mode
  isGalleryOpen: boolean
  openGallery: () => void
  closeGallery: () => void

  // Available format blueprints (from database)
  formats: FormatBlueprintRow[]       // official/global formats
  setFormats: (formats: FormatBlueprintRow[]) => void
  isLoadingFormats: boolean
  setLoadingFormats: (loading: boolean) => void

  // User's own custom formats (separate from official)
  userFormats: FormatBlueprintRow[]
  setUserFormats: (formats: FormatBlueprintRow[]) => void
  isLoadingUserFormats: boolean
  setLoadingUserFormats: (loading: boolean) => void

  // LLM content package (from AI response — shared Content Bank across all templates)
  contentPackage: any | null
  /** Original unmodified contentPackage snapshot used by Content Bank "Reset Data" */
  originalContentPackage: any | null
  /** Whether the user has edited any Content Bank text fields */
  contentEdited: boolean
  setContentPackage: (content: any) => void
  /** Reset Content Bank back to original AI / chart-extracted data */
  resetContentBank: (fallbackPackage?: any) => void

  // Shared contextual image from Unsplash
  contextualImageUrl: string | null
  contextualImageMeta: ContextualUnsplashMeta | null
  setContextualImageUrl: (
    url: string | null,
    meta?: Omit<ContextualUnsplashMeta, 'url'> | null
  ) => void
  markContextualImageTracked: () => void

  // Selected variant
  selectedFormatId: string | null
  selectedChartType: string | null
  /** Snapshot of the selected format with user modifications applied.
   *  This is the version that gets persisted and used for rendering,
   *  ensuring edits survive page refresh. */
  selectedFormatSnapshot: FormatBlueprintRow | null
  /** Separate working copies of modified templates that haven't been saved to My Templates yet */
  unsavedTemplates: UnsavedTemplate[]
  /** Promote the currently active pristine template into Unsaved Templates (e.g. after decoration edits) */
  promoteActiveToUnsaved: () => string | null
  /** Save an Unsaved Template permanently to My Templates (Supabase) */
  saveUnsavedTemplate: (
    unsavedId: string,
    customName?: string
  ) => Promise<{ success: boolean; format?: FormatBlueprintRow; error?: string }>
  /** Discard an Unsaved Template cleanly */
  discardUnsavedTemplate: (unsavedId: string) => void
  setSelectedFormat: (formatId: string | null, chartType: string) => void
  clearSelection: () => void

  // Filters
  filters: GalleryFilters
  setFilters: (filters: Partial<GalleryFilters>) => void
  clearFilters: () => void

  // ── Interactive Zone State ──────────────────────────
  /** Currently hovered zone (highlight on hover) */
  hoveredZoneId: string | null
  setHoveredZoneId: (id: string | null) => void
  /** Currently selected zone (click-to-select) */
  selectedZoneId: string | null
  setSelectedZoneId: (id: string | null) => void
  /** Zone being inline-edited (double-click to edit) */
  editingZoneId: string | null
  setEditingZoneId: (id: string | null) => void
  /** Rich Text Editor Dialog state for deep content editing */
  richEditorOpen: boolean
  richEditorZoneId: string | null
  openRichEditor: (zoneId: string) => void
  closeRichEditor: () => void
  /** Update a specific zone's style in the selected format skeleton.
   *  Updates BOTH the in-memory formats[] AND the persisted snapshot. */
  updateZoneStyle: (zoneId: string, styleUpdates: Record<string, any>) => void
  /** Update top-level zone properties (e.g. valueBinding, labelBinding, imageBinding, missingBehavior) */
  updateZoneProps: (zoneId: string, propsPatch: Record<string, any>) => void
  /** Apply a curated 1-click Style Pack to the active template and optionally sync chart dataset colors */
  applyStylePack: (packId: string, syncChartColors?: boolean) => void
  /** Restore template visual theme & synced chart dataset colors back to original baseline (preserves layout/content) */
  resetToOriginalTheme: () => boolean
  /** Whether direct canvas zone resize mode is enabled */
  isResizeMode: boolean
  setResizeMode: (enabled: boolean) => void
  /** Update a specific zone's position (x, y, width, height) in the selected format skeleton.
   *  Updates BOTH the in-memory formats[] AND the persisted snapshot. */
  updateZonePosition: (zoneId: string, position: { x: number; y: number; width: number; height: number }) => void
  /** Reset all zone positions for the selected format back to original defaults */
  resetFormatPositions: () => void
  /** Toggle visibility of a specific zone in the selected format working copy */
  toggleZoneVisibility: (zoneId: string) => void
  /** Delete a specific zone from the selected format working copy (chart zone is protected) */
  deleteZone: (zoneId: string) => void
  /** Add a new zone to the selected format working copy */
  addZone: (type: ZoneType, subConfig?: Record<string, any>) => void

  // AI Generation Notes
  /** Format-specific notes provided by the user for generation. formatId -> zoneId -> noteText */
  formatZoneNotes: Record<string, Record<string, string>>
  setFormatZoneNote: (formatId: string, zoneId: string, note: string) => void
  clearFormatZoneNote: (formatId: string, zoneId: string) => void

  // Caching metadata & actions
  lastFetchedAt: string | null
  loadFormats: (force?: boolean) => Promise<void>
  deleteFormat: (id: string) => Promise<{ success: boolean; error?: string }>

  // AI Content Bank Drawer
  isContentBankOpen: boolean
  openContentBank: () => void
  closeContentBank: () => void
  toggleContentBank: () => void

  // Zone Content Overrides
  zoneContentOverrides: Record<string, string>
  setZoneContentOverride: (zoneId: string, content: string) => void
  clearZoneContentOverride: (zoneId: string) => void
  clearAllZoneContentOverrides: () => void
  updateZoneContent: (zoneId: string, content: string) => void

  // Reset all gallery state
  resetGallery: () => void
}

/** Apply zone style updates to a format blueprint, returning a new copy */
function applyZoneStyleToFormat(
  format: FormatBlueprintRow,
  zoneId: string,
  styleUpdates: Record<string, any>
): FormatBlueprintRow {
  const skeleton = { ...(format.skeleton as any) }
  const zones = (skeleton.zones || []).map((z: any) => {
    if (z.id !== zoneId) return z
    return { ...z, style: { ...z.style, ...styleUpdates } }
  })
  return { ...format, skeleton: { ...skeleton, zones } }
}

/** Apply top-level zone property updates (bindings, missingBehavior, etc.) to a format blueprint */
function applyZonePropsToFormat(
  format: FormatBlueprintRow,
  zoneId: string,
  propsPatch: Record<string, any>
): FormatBlueprintRow {
  const skeleton = { ...(format.skeleton as any) }
  const zones = (skeleton.zones || []).map((z: any) => {
    if (z.id !== zoneId) return z
    const next = { ...z, ...propsPatch }
    for (const k of Object.keys(propsPatch)) {
      if (propsPatch[k] === undefined) {
        delete next[k]
      }
    }
    return next
  })
  return { ...format, skeleton: { ...skeleton, zones } }
}

/** Apply zone content update to a format blueprint, returning a new copy */
function applyZoneContentToFormat(
  format: FormatBlueprintRow,
  zoneId: string,
  content: string
): FormatBlueprintRow {
  const skeleton = { ...(format.skeleton as any) }
  const zones = (skeleton.zones || []).map((z: any) => {
    if (z.id !== zoneId) return z
    return { ...z, content }
  })
  return { ...format, skeleton: { ...skeleton, zones } }
}

/** Apply zone position updates to a format blueprint, returning a new copy */
function applyZonePositionToFormat(
  format: FormatBlueprintRow,
  zoneId: string,
  positionUpdates: { x: number; y: number; width: number; height: number }
): FormatBlueprintRow {
  const skeleton = { ...(format.skeleton as any) }
  const zones = (skeleton.zones || []).map((z: any) => {
    if (z.id !== zoneId) return z
    return { ...z, position: { ...z.position, ...positionUpdates } }
  })
  return { ...format, skeleton: { ...skeleton, zones } }
}

const STANDARD_CONTENT_ROLES = new Set(['title', 'subtitle', 'body', 'source', 'callout'])

/** Apply a user text edit for a standard content role directly onto the shared Content Bank (contentPackage) */
function applyRoleEditToContentPackage(
  pkg: any | null,
  role: string,
  content: string
): any {
  const base = pkg ? { ...pkg } : { title: '', subtitle: '', body: '', stats: [], keywords: [], chartData: { labels: [], datasets: [] } }
  const nextEditedRoles = { ...(base.editedRoles || {}), [role]: true }

  switch (role) {
    case 'title':
      return {
        ...base,
        title: content,
        titles: { punchy: content, standard: content, detailed: content },
        editedRoles: nextEditedRoles,
      }
    case 'subtitle':
      return {
        ...base,
        subtitle: content,
        subtitles: { short: content, detailed: content },
        editedRoles: nextEditedRoles,
      }
    case 'body':
      return {
        ...base,
        body: content,
        narratives: {
          ...(base.narratives || {}),
          summary: content,
          editorial: content,
        },
        editedRoles: nextEditedRoles,
      }
    case 'source':
      return {
        ...base,
        source: content,
        editedRoles: nextEditedRoles,
      }
    case 'callout':
      return {
        ...base,
        callout: content,
        callouts: {
          ...(base.callouts || {}),
          keyInsight: content,
          takeaway: content,
        },
        editedRoles: nextEditedRoles,
      }
    default:
      return base
  }
}

/** Read current template-mode decoration shapes safely without circular import issues */
function getTemplateDecorationsSafe(): any[] {
  try {
    const { useDecorationStore } = require('@/lib/stores/decoration-store')
    const shapes = useDecorationStore.getState().templateShapes
    return Array.isArray(shapes) ? shapes : []
  } catch {
    return []
  }
}

/** Hydrate template-mode decoration shapes safely without touching chartShapes */
function setTemplateDecorationsSafe(shapes: any[]) {
  try {
    const { useDecorationStore } = require('@/lib/stores/decoration-store')
    useDecorationStore.getState().setShapes(shapes, 'template')
  } catch (err) {
    console.warn('[FormatGalleryStore] Could not hydrate blueprint decorations:', err)
  }
}

/** Update selectedFormatSnapshot working copy in-place without forking into unsaved-* IDs */
function upsertUnsavedForMutation(
  state: FormatGalleryStore,
  updatedSnapshot: FormatBlueprintRow
): {
  selectedFormatId: string
  selectedFormatSnapshot: FormatBlueprintRow
  unsavedTemplates: UnsavedTemplate[]
} {
  const currentId = stripUnsavedFormatPrefix(state.selectedFormatId) || state.selectedFormatId || updatedSnapshot.id
  const snapshotInPlace: FormatBlueprintRow = {
    ...updatedSnapshot,
    id: currentId,
  }

  return {
    selectedFormatId: currentId,
    selectedFormatSnapshot: snapshotInPlace,
    unsavedTemplates: state.unsavedTemplates || [],
  }
}

// Pre-theme session baselines keyed by base format ID (keeps localStorage lean)
const themeBaselineCache = new Map<string, {
  skeleton: any
  chartColors?: Array<{ backgroundColor: any; borderColor: any }>
  chartConfig?: any
}>()

function resolveBaseFormatId(state: FormatGalleryStore, formatId: string): string {
  const unsaved = state.unsavedTemplates.find(t => t.id === formatId)
  if (unsaved?.baseFormatId) return unsaved.baseFormatId
  return stripUnsavedFormatPrefix(formatId)
}

// Coalesce concurrent mount-time loadFormats() calls across PromptTemplate, TemplateChartPreview, and FormatGallery
let inFlightLoadFormats: Promise<void> | null = null

export const useFormatGalleryStore = create<FormatGalleryStore>()(
  persist(
  (set, get) => ({
    // Gallery Mode
    isGalleryOpen: false,
    openGallery: () => set({ isGalleryOpen: true }),
    closeGallery: () => set({ isGalleryOpen: false }),

    // Formats (official/global) — initialized with fallback defaults for instant rendering
    formats: fallbackOfficialFormats,
    setFormats: (formats) => set({ formats }),
    isLoadingFormats: false,
    setLoadingFormats: (loading) => set({ isLoadingFormats: loading }),

    // User's own custom formats
    userFormats: [],
    setUserFormats: (formats) => set({ userFormats: formats }),
    isLoadingUserFormats: false,
    setLoadingUserFormats: (loading) => set({ isLoadingUserFormats: loading }),

    // Content Package (shared Content Bank across all templates)
    contentPackage: null,
    originalContentPackage: null,
    contentEdited: false,
    setContentPackage: (content) => set((state) => {
      if (!content) {
        return { contentPackage: null, originalContentPackage: null, contentEdited: false }
      }
      const isFreshPackage = !content.editedRoles || Object.keys(content.editedRoles).length === 0
      const shouldCaptureOriginal = !state.originalContentPackage || isFreshPackage
      return {
        contentPackage: content,
        ...(shouldCaptureOriginal
          ? {
              originalContentPackage: JSON.parse(JSON.stringify({ ...content, zoneOverrides: {}, editedRoles: {} })),
              contentEdited: false,
            }
          : {}),
      }
    }),
    resetContentBank: (fallbackPackage?: any) => set((state) => {
      const source = state.originalContentPackage || fallbackPackage || state.contentPackage
      const restored = source
        ? JSON.parse(JSON.stringify({ ...source, zoneOverrides: {}, editedRoles: {} }))
        : null
      return {
        contentPackage: restored,
        originalContentPackage: restored ? JSON.parse(JSON.stringify(restored)) : null,
        contentEdited: false,
        zoneContentOverrides: {},
      }
    }),

    // Contextual Image
    contextualImageUrl: null,
    contextualImageMeta: null,
    setContextualImageUrl: (url, meta) =>
      set((state) => {
        if (!url) {
          return { contextualImageUrl: null, contextualImageMeta: null }
        }
        if (meta) {
          return {
            contextualImageUrl: url,
            contextualImageMeta: { url, ...meta, tracked: Boolean(meta.tracked) },
          }
        }
        return {
          contextualImageUrl: url,
          contextualImageMeta:
            state.contextualImageMeta?.url === url ? state.contextualImageMeta : null,
        }
      }),
    markContextualImageTracked: () =>
      set((state) => ({
        contextualImageMeta: state.contextualImageMeta
          ? { ...state.contextualImageMeta, tracked: true }
          : null,
      })),

    // Selection & Separate Unsaved Templates
    selectedFormatId: null,
    selectedChartType: null,
    selectedFormatSnapshot: null,
    unsavedTemplates: [],
    promoteActiveToUnsaved: () => {
      const state = get()
      if (!state.selectedFormatId || !state.selectedFormatSnapshot) return null
      if (isUnsavedFormatId(state.selectedFormatId)) {
        // Sync latest decorations onto existing unsaved template
        const currentDecorations = getTemplateDecorationsSafe()
        const existing = state.unsavedTemplates.find(t => t.id === state.selectedFormatId)
        if (existing) {
          const updated: UnsavedTemplate = {
            ...existing,
            snapshot: JSON.parse(JSON.stringify(state.selectedFormatSnapshot)),
            decorations: JSON.parse(JSON.stringify(currentDecorations)),
            updatedAt: Date.now(),
          }
          set({
            unsavedTemplates: [
              updated,
              ...state.unsavedTemplates.filter(t => t.id !== existing.id),
            ],
          })
        }
        return state.selectedFormatId
      }

      const promoted = upsertUnsavedForMutation(state, state.selectedFormatSnapshot)
      set(promoted)
      return promoted.selectedFormatId
    },
    saveUnsavedTemplate: async (unsavedId: string, customName?: string) => {
      const state = get()
      const target = state.unsavedTemplates.find(t => t.id === unsavedId)
      if (!target) {
        return { success: false, error: 'Unsaved template not found' }
      }

      try {
        const isCurrentlyActive = state.selectedFormatId === unsavedId
        const activeSnapshot = isCurrentlyActive && state.selectedFormatSnapshot
          ? state.selectedFormatSnapshot
          : target.snapshot
        const decorations = isCurrentlyActive
          ? getTemplateDecorationsSafe()
          : target.decorations

        const finalName = (customName && customName.trim()) || `${target.baseFormatName} (Custom)`
        const skeletonToSave = {
          ...(activeSnapshot.skeleton as any),
          name: finalName,
          decorations: Array.isArray(decorations) ? JSON.parse(JSON.stringify(decorations)) : [],
        }

        const payload = {
          name: finalName,
          description: activeSnapshot.description || `Customized from ${target.baseFormatName}`,
          category: activeSnapshot.category || 'infographic',
          skeleton: skeletonToSave,
          dimensions: activeSnapshot.dimensions || (activeSnapshot.skeleton as any)?.dimensions,
          tags: activeSnapshot.tags || [],
          isOfficial: false,
          isPublic: false,
          sortOrder: 0,
        }

        const res = await dataService.createFormat(payload)
        if (res.error || !res.data) {
          return { success: false, error: res.error || 'Failed to save template' }
        }

        const savedFormat: FormatBlueprintRow = res.data
        const latestState = get()
        const remainingUnsaved = latestState.unsavedTemplates.filter(t => t.id !== unsavedId)
        const updatedUserFormats = [
          savedFormat,
          ...latestState.userFormats.filter(f => f.id !== savedFormat.id),
        ]

        set({
          unsavedTemplates: remainingUnsaved,
          userFormats: updatedUserFormats,
          ...(isCurrentlyActive
            ? {
                selectedFormatId: savedFormat.id,
                selectedFormatSnapshot: JSON.parse(JSON.stringify(savedFormat)),
              }
            : {}),
        })

        // Refresh catalog cache in background
        get().loadFormats(true).catch(() => {})

        return { success: true, format: savedFormat }
      } catch (err: any) {
        console.error('Failed to save unsaved template:', err)
        return { success: false, error: err.message || 'Failed to save template' }
      }
    },
    discardUnsavedTemplate: (unsavedId: string) => {
      const state = get()
      const target = state.unsavedTemplates.find(t => t.id === unsavedId)
      const remaining = state.unsavedTemplates.filter(t => t.id !== unsavedId)

      if (state.selectedFormatId === unsavedId) {
        const allCatalog = [...state.formats, ...state.userFormats, ...fallbackOfficialFormats]
        const fallbackOriginal =
          (target?.baseFormatId && allCatalog.find(f => f.id === target.baseFormatId)) ||
          allCatalog[0] ||
          null
        const pristineSnapshot = fallbackOriginal ? JSON.parse(JSON.stringify(fallbackOriginal)) : null
        const rawDecos = (pristineSnapshot?.skeleton as any)?.decorations
        const pristineDecorations = Array.isArray(rawDecos) ? JSON.parse(JSON.stringify(rawDecos)) : []

        set({
          unsavedTemplates: remaining,
          selectedFormatId: pristineSnapshot?.id || null,
          selectedFormatSnapshot: pristineSnapshot,
          selectedZoneId: null,
          editingZoneId: null,
          zoneContentOverrides: {},
        })
        setTemplateDecorationsSafe(pristineDecorations)
      } else {
        set({ unsavedTemplates: remaining })
      }
    },
    setSelectedFormat: (formatId, chartType) => {
      const state = get()
      const allCatalog = [...state.formats, ...state.userFormats, ...fallbackOfficialFormats]

      // Resolve target: check unsavedTemplates first, then Global / My Templates catalog
      const targetUnsaved = formatId
        ? state.unsavedTemplates.find(t => t.id === formatId)
        : undefined
      const foundCatalog = !targetUnsaved && formatId
        ? allCatalog.find(f => f.id === formatId || f.name.toLowerCase() === formatId.toLowerCase())
        : null
      const resolvedTargetId = targetUnsaved?.id || foundCatalog?.id || formatId

      // Clicking the already-active template must never wipe active work
      if (resolvedTargetId && resolvedTargetId === state.selectedFormatId && state.selectedFormatSnapshot) {
        if (state.isGalleryOpen || state.selectedChartType !== chartType) {
          set({ isGalleryOpen: false, selectedChartType: chartType })
        }
        return
      }

      // 1. Sync outgoing template's decorations into unsavedTemplates (or fork if user edited Graphics/Textboxes on a pristine template)
      let nextUnsavedTemplates = [...state.unsavedTemplates]
      const prevFormatId = state.selectedFormatId
      if (prevFormatId && prevFormatId !== resolvedTargetId && state.selectedFormatSnapshot) {
        const currentDecorations = getTemplateDecorationsSafe()
        const existingUnsaved = nextUnsavedTemplates.find(t => t.id === prevFormatId)
        if (existingUnsaved) {
          const updatedItem: UnsavedTemplate = {
            ...existingUnsaved,
            snapshot: JSON.parse(JSON.stringify(state.selectedFormatSnapshot)),
            decorations: JSON.parse(JSON.stringify(currentDecorations)),
            updatedAt: Date.now(),
          }
          nextUnsavedTemplates = [
            updatedItem,
            ...nextUnsavedTemplates.filter(t => t.id !== existingUnsaved.id),
          ]
        } else {
          // Check if the user added/edited Graphics/Textboxes on a pristine template without touching zones
          const basePrevId = stripUnsavedFormatPrefix(prevFormatId) || prevFormatId
          const pristinePrev = allCatalog.find(f => f.id === basePrevId)
          const rawPrevDecos = (pristinePrev?.skeleton as any)?.decorations
          const pristinePrevDecos = Array.isArray(rawPrevDecos) ? rawPrevDecos : []
          const hasDecoEdits = JSON.stringify(currentDecorations) !== JSON.stringify(pristinePrevDecos)
          if (hasDecoEdits) {
            const unsavedId = `${UNSAVED_FORMAT_PREFIX}${basePrevId}`
            const baseName = state.selectedFormatSnapshot.name || pristinePrev?.name || 'Template'
            const taggedSnapshot: FormatBlueprintRow = {
              ...JSON.parse(JSON.stringify(state.selectedFormatSnapshot)),
              id: unsavedId,
              name: baseName,
            }
            const forkedItem: UnsavedTemplate = {
              id: unsavedId,
              baseFormatId: basePrevId,
              baseFormatName: baseName,
              name: baseName,
              snapshot: taggedSnapshot,
              decorations: JSON.parse(JSON.stringify(currentDecorations)),
              updatedAt: Date.now(),
            }
            nextUnsavedTemplates = [
              forkedItem,
              ...nextUnsavedTemplates.filter(t => t.id !== unsavedId),
            ]
          }
        }
      }

      // 2. Load incoming template (Unsaved Template OR pristine Global/My Template)
      let snapshot: FormatBlueprintRow | null = null
      let hydratedDecorations: any[] | null = null

      if (resolvedTargetId) {
        const incomingUnsaved = nextUnsavedTemplates.find(t => t.id === resolvedTargetId)
        if (incomingUnsaved) {
          snapshot = JSON.parse(JSON.stringify(incomingUnsaved.snapshot))
          hydratedDecorations = Array.isArray(incomingUnsaved.decorations)
            ? JSON.parse(JSON.stringify(incomingUnsaved.decorations))
            : []
        } else if (foundCatalog) {
          const cloned: FormatBlueprintRow = JSON.parse(JSON.stringify(foundCatalog))
          snapshot = cloned
          const rawDecorations = (cloned.skeleton as any)?.decorations
          hydratedDecorations = Array.isArray(rawDecorations)
            ? JSON.parse(JSON.stringify(rawDecorations))
            : []
        }
      }

      useFormatHoverStore.getState().setHoveredZoneId(null)
      // Preserve shared Content Bank text (editedRoles/title/subtitle/body/source/callout) across all templates!
      // Only clear per-zone ID overrides so unrelated zone IDs don't collide across different blueprints.
      const nextContentPackage = state.contentPackage
        ? { ...state.contentPackage, zoneOverrides: {} }
        : null

      set({
        selectedFormatId: resolvedTargetId,
        selectedChartType: chartType,
        selectedFormatSnapshot: snapshot,
        unsavedTemplates: nextUnsavedTemplates,
        selectedZoneId: null,
        editingZoneId: null,
        hoveredZoneId: null,
        isResizeMode: false,
        isGalleryOpen: false,
        zoneContentOverrides: {},
        ...(state.contentPackage ? { contentPackage: nextContentPackage } : {}),
      })

      if (resolvedTargetId && snapshot && hydratedDecorations !== null) {
        setTemplateDecorationsSafe(hydratedDecorations)
      }
    },
    clearSelection: () => {
      useFormatHoverStore.getState().setHoveredZoneId(null)
      set({
        selectedFormatId: null,
        selectedChartType: null,
        selectedFormatSnapshot: null,
        selectedZoneId: null,
        editingZoneId: null,
        hoveredZoneId: null,
        isResizeMode: false,
        zoneContentOverrides: {}
      })
    },

    // Filters
    filters: {},
    setFilters: (newFilters) => set((state) => ({
      filters: { ...state.filters, ...newFilters }
    })),
    clearFilters: () => set({ filters: {} }),

    // Interactive Zone State
    hoveredZoneId: null,
    setHoveredZoneId: (id) => useFormatHoverStore.getState().setHoveredZoneId(id),
    selectedZoneId: null,
    setSelectedZoneId: (id) => set({ selectedZoneId: id, editingZoneId: null }),
    editingZoneId: null,
    setEditingZoneId: (id) => set({ editingZoneId: id }),
    richEditorOpen: false,
    richEditorZoneId: null,
    openRichEditor: (zoneId) => set({ richEditorOpen: true, richEditorZoneId: zoneId }),
    closeRichEditor: () => set({ richEditorOpen: false, richEditorZoneId: null }),
    updateZoneStyle: (zoneId, styleUpdates) => set((state) => {
      if (!state.selectedFormatId) return state

      const current = state.selectedFormatSnapshot || [...state.formats, ...state.userFormats, ...fallbackOfficialFormats].find(f => f.id === state.selectedFormatId)
      if (!current) return state

      const updatedSnapshot = applyZoneStyleToFormat(current, zoneId, styleUpdates)
      return upsertUnsavedForMutation(state, updatedSnapshot)
    }),
    updateZoneProps: (zoneId, propsPatch) => set((state) => {
      if (!state.selectedFormatId) return state

      const current = state.selectedFormatSnapshot || [...state.formats, ...state.userFormats, ...fallbackOfficialFormats].find(f => f.id === state.selectedFormatId)
      if (!current) return state

      const updatedSnapshot = applyZonePropsToFormat(current, zoneId, propsPatch)
      return upsertUnsavedForMutation(state, updatedSnapshot)
    }),
    applyStylePack: (packId, syncChartColors = true) => {
      const pack = getStylePackById(packId)
      if (!pack) return

      const preState = get()
      const baseId = preState.selectedFormatId ? resolveBaseFormatId(preState, preState.selectedFormatId) : null

      set((state) => {
        if (!state.selectedFormatId) return state
        const current = state.selectedFormatSnapshot || [...state.formats, ...state.userFormats, ...fallbackOfficialFormats].find(f => f.id === state.selectedFormatId)
        if (!current) return state

        const key = resolveBaseFormatId(state, current.id)
        if (!themeBaselineCache.has(key) && !(current.skeleton as any)?.stylePackId) {
          themeBaselineCache.set(key, { skeleton: JSON.parse(JSON.stringify(current.skeleton)) })
        }

        const nextSkeleton = applyStylePackToSkeleton(current.skeleton as any, packId)
        ensureZoneFontsLoaded(nextSkeleton.zones as any)
        return upsertUnsavedForMutation(state, { ...current, skeleton: nextSkeleton as any })
      })

      if (!syncChartColors) return
      try {
        const { useTemplateStore } = require('@/lib/template-store')
        if (useTemplateStore.getState().editorMode !== 'template') return
      } catch {
        return
      }

      const cs = useChartStore.getState() as any
      const colors = pack.chartColors
      const activeCfg = typeof cs.getActiveChartConfig === 'function' ? cs.getActiveChartConfig() : cs.chartConfig

      if (baseId) {
        const entry = themeBaselineCache.get(baseId) || { skeleton: null }
        if (!entry.chartColors && Array.isArray(cs.chartData?.datasets)) {
          entry.chartColors = cs.chartData.datasets.map((ds: any) => ({
            backgroundColor: Array.isArray(ds.backgroundColor) ? [...ds.backgroundColor] : ds.backgroundColor,
            borderColor: Array.isArray(ds.borderColor) ? [...ds.borderColor] : ds.borderColor,
          }))
        }
        if (!entry.chartConfig && activeCfg) {
          entry.chartConfig = JSON.parse(JSON.stringify(activeCfg))
        }
        themeBaselineCache.set(baseId, entry)
      }

      if (colors.length && typeof cs.updateDataset === 'function') {
        if (cs.chartMode === 'single') {
          const idx = cs.activeDatasetIndex
          const ds = cs.chartData?.datasets?.[idx]
          if (ds) {
            if (Array.isArray(ds.backgroundColor)) {
              const nextBg = ds.backgroundColor.map((_: unknown, i: number) => colors[i % colors.length])
              cs.updateDataset(idx, { backgroundColor: nextBg, borderColor: nextBg })
            } else {
              cs.updateDataset(idx, { backgroundColor: colors[0], borderColor: colors[0] })
            }
          }
        } else {
          cs.chartData?.datasets?.forEach((ds: any, idx: number) => {
            if (cs.activeGroupId && ds.groupId && ds.groupId !== cs.activeGroupId) return
            const c = colors[idx % colors.length]
            cs.updateDataset(idx, { backgroundColor: c, borderColor: c })
          })
        }
      }

      if (typeof cs.updateChartConfig === 'function') {
        const latestState = useChartStore.getState() as any
        const latestCfg = typeof latestState.getActiveChartConfig === 'function'
          ? latestState.getActiveChartConfig()
          : latestState.chartConfig
        const packDarkBg = isColorDark(pack.palette?.background || pack.cardBg)
        const contrastText = pack.palette?.text || (packDarkBg ? '#f8fafc' : '#0f172a')
        const gridColor = isColorDark(contrastText) ? 'rgba(15, 23, 42, 0.14)' : 'rgba(255, 255, 255, 0.14)'
        const contrastedCfg = applyChartContrastToConfig(latestCfg, {
          textColor: contrastText,
          gridColor,
          fontFamily: pack.bodyFont,
        })
        cs.updateChartConfig(contrastedCfg)
      }
    },
    resetToOriginalTheme: () => {
      const state = get()
      if (!state.selectedFormatId) return false
      const current = state.selectedFormatSnapshot || [...state.formats, ...state.userFormats, ...fallbackOfficialFormats].find(f => f.id === state.selectedFormatId)
      if (!current) return false

      const baseId = resolveBaseFormatId(state, current.id)
      const cached = themeBaselineCache.get(baseId)
      const catalogOrig = [...state.formats, ...state.userFormats, ...fallbackOfficialFormats].find(f => f.id === baseId)
      const baselineSkeleton = cached?.skeleton || catalogOrig?.skeleton
      if (!baselineSkeleton) return false

      const restoredSkeleton = restoreOriginalThemeOnSkeleton(current.skeleton as any, baselineSkeleton as any)
      ensureZoneFontsLoaded(restoredSkeleton.zones as any)
      set((s) => upsertUnsavedForMutation(s, { ...current, skeleton: restoredSkeleton as any }))

      try {
        const { useTemplateStore } = require('@/lib/template-store')
        if (useTemplateStore.getState().editorMode === 'template') {
          const cs = useChartStore.getState() as any
          if (cached?.chartColors && typeof cs.updateDataset === 'function') {
            cached.chartColors.forEach((origDs, idx) => {
              if (cs.chartData?.datasets?.[idx]) {
                cs.updateDataset(idx, { backgroundColor: origDs.backgroundColor, borderColor: origDs.borderColor })
              }
            })
          }
          if (cached?.chartConfig && typeof cs.updateChartConfig === 'function') {
            cs.updateChartConfig(JSON.parse(JSON.stringify(cached.chartConfig)))
          }
        }
      } catch {}

      themeBaselineCache.delete(baseId)
      return true
    },

    // Direct Canvas Zone Resizing
    isResizeMode: false,
    setResizeMode: (enabled) => set({ isResizeMode: enabled }),
    updateZonePosition: (zoneId, positionUpdates) => set((state) => {
      if (!state.selectedFormatId) return state

      const current = state.selectedFormatSnapshot || [...state.formats, ...state.userFormats, ...fallbackOfficialFormats].find(f => f.id === state.selectedFormatId)
      if (!current) return state

      const updatedSnapshot = applyZonePositionToFormat(current, zoneId, positionUpdates)
      return upsertUnsavedForMutation(state, updatedSnapshot)
    }),
    resetFormatPositions: () => {
      const state = get()
      if (!state.selectedFormatId) return
      if (isUnsavedFormatId(state.selectedFormatId)) {
        get().discardUnsavedTemplate(state.selectedFormatId)
        return
      }
      const original = [...state.formats, ...state.userFormats, ...fallbackOfficialFormats].find(f => f.id === state.selectedFormatId)
      if (!original) return
      set({
        selectedFormatSnapshot: JSON.parse(JSON.stringify(original)),
        selectedZoneId: null,
      })
    },

    // Zone CRUD on Selected Format Working Copy (forks into Unsaved Template)
    toggleZoneVisibility: (zoneId) => set((state) => {
      if (!state.selectedFormatId) return state
      const current = state.selectedFormatSnapshot || [...state.formats, ...state.userFormats, ...fallbackOfficialFormats].find(f => f.id === state.selectedFormatId)
      if (!current) return state

      const skeleton = { ...(current.skeleton as any) }
      const zones = (skeleton.zones || []).map((z: any) => {
        if (z.id !== zoneId) return z
        const currentVis = z.visible !== false
        return { ...z, visible: !currentVis }
      })

      const updatedSnapshot = { ...current, skeleton: { ...skeleton, zones } }
      return upsertUnsavedForMutation(state, updatedSnapshot)
    }),

    deleteZone: (zoneId) => set((state) => {
      if (!state.selectedFormatId) return state
      const current = state.selectedFormatSnapshot || [...state.formats, ...state.userFormats, ...fallbackOfficialFormats].find(f => f.id === state.selectedFormatId)
      if (!current) return state

      const skeleton = { ...(current.skeleton as any) }
      // Protect chart zone from deletion
      const zones = (skeleton.zones || []).filter((z: any) => {
        if (z.id === zoneId && z.type === 'chart') return true
        return z.id !== zoneId
      })

      const updatedSnapshot = { ...current, skeleton: { ...skeleton, zones } }
      return {
        ...upsertUnsavedForMutation(state, updatedSnapshot),
        selectedZoneId: state.selectedZoneId === zoneId ? null : state.selectedZoneId,
      }
    }),

    addZone: (type, subConfig) => set((state) => {
      if (!state.selectedFormatId) return state
      const current = state.selectedFormatSnapshot || [...state.formats, ...state.userFormats, ...fallbackOfficialFormats].find(f => f.id === state.selectedFormatId)
      if (!current) return state

      const dims = current.dimensions || { width: 1200, height: 800 }
      const skeleton = { ...(current.skeleton as any) }
      const palette = skeleton.colorPalette || {
        primary: '#3b82f6',
        secondary: '#10b981',
        accent: '#f59e0b',
        background: '#ffffff',
        text: '#1e293b'
      }

      const newZone = createZone(type, dims as any, palette, subConfig)
      newZone.visible = true

      const zones = [...(skeleton.zones || []), newZone]
      const updatedSnapshot = { ...current, skeleton: { ...skeleton, zones } }
      return {
        ...upsertUnsavedForMutation(state, updatedSnapshot),
        selectedZoneId: newZone.id,
        isResizeMode: true,
      }
    }),

    // AI Generation Notes
    formatZoneNotes: {},
    setFormatZoneNote: (formatId, zoneId, note) => set((state) => ({
      formatZoneNotes: {
        ...state.formatZoneNotes,
        [formatId]: {
          ...(state.formatZoneNotes[formatId] || {}),
          [zoneId]: note
        }
      }
    })),
    clearFormatZoneNote: (formatId, zoneId) => set((state) => {
      const updatedNotes = { ...state.formatZoneNotes };
      if (updatedNotes[formatId]) {
        delete updatedNotes[formatId][zoneId];
      }
      return { formatZoneNotes: updatedNotes };
    }),

    // AI Content Bank Drawer
    isContentBankOpen: false,
    openContentBank: () => set({ isContentBankOpen: true }),
    closeContentBank: () => set({ isContentBankOpen: false }),
    toggleContentBank: () => set((state) => ({ isContentBankOpen: !state.isContentBankOpen })),

    // Zone Content Overrides & Content Bank Sync
    zoneContentOverrides: {},
    setZoneContentOverride: (zoneId, content) => set((state) => {
      const baseSnapshot =
        state.selectedFormatSnapshot ||
        (state.selectedFormatId
          ? [...state.formats, ...state.userFormats, ...fallbackOfficialFormats].find(f => f.id === state.selectedFormatId) || null
          : null)

      const zones = ((baseSnapshot?.skeleton as any)?.zones || []) as any[]
      const targetZone = zones.find((z: any) => z.id === zoneId)
      const isStandardContentTextZone =
        targetZone?.type === 'text' &&
        targetZone?.role &&
        STANDARD_CONTENT_ROLES.has(targetZone.role) &&
        targetZone.contentMode !== 'bound' &&
        !hasBindingTokens(String(targetZone.content || '')) &&
        !hasBindingTokens(content)

      // Standard text zone edits update the shared Content Bank (contentPackage) so they carry across all templates
      if (isStandardContentTextZone) {
        const originalPkg =
          state.originalContentPackage ||
          (state.contentPackage
            ? JSON.parse(JSON.stringify({ ...state.contentPackage, zoneOverrides: {}, editedRoles: {} }))
            : null)

        const updatedPkg = applyRoleEditToContentPackage(state.contentPackage, targetZone.role, content)
        // Clear any stale zoneOverride for this zoneId so role-based Content Bank resolution takes effect cleanly
        const cleanedOverrides = { ...state.zoneContentOverrides }
        delete cleanedOverrides[zoneId]
        if (updatedPkg.zoneOverrides) {
          const pkgOverrides = { ...updatedPkg.zoneOverrides }
          delete pkgOverrides[zoneId]
          updatedPkg.zoneOverrides = pkgOverrides
        }

        return {
          contentPackage: updatedPkg,
          originalContentPackage: originalPkg,
          contentEdited: true,
          zoneContentOverrides: cleanedOverrides,
        }
      }

      // Non-role / bound / image / background overrides remain scoped to this zone & snapshot
      const overrides = { ...state.zoneContentOverrides, [zoneId]: content }
      const newSnapshot = baseSnapshot
        ? applyZoneContentToFormat(
            state.selectedFormatSnapshot ? baseSnapshot : JSON.parse(JSON.stringify(baseSnapshot)),
            zoneId,
            content
          )
        : null
      const updatedPkg = state.contentPackage
        ? { ...state.contentPackage, zoneOverrides: overrides }
        : null

      const unsavedPatch =
        newSnapshot && state.selectedFormatId
          ? upsertUnsavedForMutation(state, newSnapshot)
          : { selectedFormatSnapshot: newSnapshot }

      return {
        zoneContentOverrides: overrides,
        contentPackage: updatedPkg,
        ...unsavedPatch,
      }
    }),
    clearZoneContentOverride: (zoneId) => set((state) => {
      const overrides = { ...state.zoneContentOverrides };
      delete overrides[zoneId];
      return { zoneContentOverrides: overrides };
    }),
    clearAllZoneContentOverrides: () => set({ zoneContentOverrides: {} }),
    updateZoneContent: (zoneId, content) => {
      get().setZoneContentOverride(zoneId, content);
    },

    // Caching metadata & actions
    lastFetchedAt: null,
    loadFormats: async (force = false) => {
      const state = get()
      const COOLDOWN_MS = 1 * 60 * 1000 // 1 minute
      const isWithinCooldown = state.lastFetchedAt &&
        (Date.now() - new Date(state.lastFetchedAt).getTime()) < COOLDOWN_MS

      if (!force && isWithinCooldown && state.formats.length > 0) {
        return
      }

      if (!force && inFlightLoadFormats) {
        return inFlightLoadFormats
      }

      const silent = state.formats.length > 0
      if (!silent) {
        set({ isLoadingFormats: true, isLoadingUserFormats: true })
      }

      const run = (async () => {
        try {
          const hasAuthHint =
            typeof document !== 'undefined' &&
            (document.cookie.includes('is_authenticated=true') || Boolean(localStorage.getItem('cached_auth_user')))

          const [officialRes, userRes] = await Promise.all([
            dataService.getOfficialFormats(),
            hasAuthHint ? dataService.getUserFormats() : Promise.resolve({ data: [] as FormatBlueprintRow[], error: undefined })
          ])

          const updates: Partial<FormatGalleryStore> = {
            lastFetchedAt: new Date().toISOString()
          }

          if (!officialRes.error && officialRes.data && officialRes.data.length > 0) {
            // Merge official formats with any defaults not yet in the DB
            const existingNames = new Set(officialRes.data.map((d: any) => d.name?.toLowerCase().trim()))
            const missingDefaults = fallbackOfficialFormats.filter(
              f => !existingNames.has(f.name.toLowerCase().trim())
            )
            updates.formats = [...officialRes.data, ...missingDefaults]
          } else {
            updates.formats = fallbackOfficialFormats
          }

          if (!userRes.error && userRes.data) {
            updates.userFormats = userRes.data
          }

          // Backfill active snapshot ONLY when missing so background catalog refreshes
          // never clobber user edits (bindings, zone styles, positions, overrides).
          const latestState = get()
          if (latestState.selectedFormatId && !latestState.selectedFormatSnapshot && updates.formats) {
            const baseSelectedId = stripUnsavedFormatPrefix(latestState.selectedFormatId)
            const allLoaded = [...updates.formats, ...(updates.userFormats || latestState.userFormats || [])]
            const freshSelected = allLoaded.find(
              f => f.id === latestState.selectedFormatId || f.id === baseSelectedId
            )
            if (freshSelected) {
              updates.selectedFormatSnapshot = JSON.parse(JSON.stringify(freshSelected))
              updates.selectedFormatId = freshSelected.id
            }
          }

          set(updates)
        } catch (err) {
          console.error('Failed to load formats in background:', err)
        } finally {
          inFlightLoadFormats = null
          if (!silent) {
            set({ isLoadingFormats: false, isLoadingUserFormats: false })
          }
        }
      })()

      inFlightLoadFormats = run
      return run
    },

    deleteFormat: async (id: string) => {
      try {
        const res = await dataService.deleteFormat(id)
        if (res.error) {
          return { success: false, error: res.error }
        }

        const state = get()
        const updatedUserFormats = state.userFormats.filter(f => f.id !== id)
        const updatedFormats = state.formats.filter(f => f.id !== id)
        const isSelected = state.selectedFormatId === id
        const remainingUnsaved = state.unsavedTemplates.filter(t => t.id !== id && t.baseFormatId !== id)

        set({
          userFormats: updatedUserFormats,
          formats: updatedFormats,
          unsavedTemplates: remainingUnsaved,
          ...(isSelected ? {
            selectedFormatId: null,
            selectedChartType: null,
            selectedFormatSnapshot: null,
            selectedZoneId: null,
            editingZoneId: null,
            hoveredZoneId: null,
            isResizeMode: false,
          } : {})
        })

        if (isSelected) {
          try {
            const { useTemplateStore } = await import('@/lib/template-store')
            useTemplateStore.getState().setEditorMode('chart')
            useTemplateStore.getState().setGenerateMode('chart')
          } catch (e) {}
        }

        return { success: true }
      } catch (err: any) {
        console.error('Failed to delete format:', err)
        return { success: false, error: err.message || 'Failed to delete format' }
      }
    },

    // Reset
    resetGallery: () => {
      themeBaselineCache.clear()
      useFormatHoverStore.getState().setHoveredZoneId(null)
      set({
        isGalleryOpen: false,
        contentPackage: null,
        originalContentPackage: null,
        contentEdited: false,
        selectedFormatId: null,
        selectedChartType: null,
        selectedFormatSnapshot: null,
        unsavedTemplates: [],
        filters: {},
        isLoadingFormats: false,
        isLoadingUserFormats: false,
        contextualImageUrl: null,
        contextualImageMeta: null,
        hoveredZoneId: null,
        selectedZoneId: null,
        editingZoneId: null,
        isResizeMode: false,
        formatZoneNotes: {},
        isContentBankOpen: false,
        zoneContentOverrides: {}
      })
    }
  }),
  {
    name: 'format-gallery-store',
    storage: createExpiringStorage('format-gallery-store'),
    // Persist format selection, active working copy, Content Bank state, and separate Unsaved Templates.
    // Formats catalog is intentionally NOT persisted here, ensuring pristine official blueprints are always loaded fresh.
    partialize: (state) => ({
      selectedFormatId: state.selectedFormatId,
      selectedChartType: state.selectedChartType,
      contentPackage: state.contentPackage,
      originalContentPackage: state.originalContentPackage,
      contentEdited: state.contentEdited,
      contextualImageUrl: state.contextualImageUrl,
      contextualImageMeta: state.contextualImageMeta,
      selectedFormatSnapshot: state.selectedFormatSnapshot,
      unsavedTemplates: state.unsavedTemplates,
      formatZoneNotes: state.formatZoneNotes,
      zoneContentOverrides: state.zoneContentOverrides,
      lastFetchedAt: state.lastFetchedAt,
    }),
  }
  )
)

/**
 * Ensures a default Format Blueprint is selected when entering template mode
 * without an active selection, loading formats from the catalog if needed.
 */
export function ensureDefaultFormatSelected(chartType = 'bar') {
  const formatStore = useFormatGalleryStore.getState()
  if (formatStore.selectedFormatId) return

  if (formatStore.formats.length > 0) {
    formatStore.setSelectedFormat(formatStore.formats[0].id, chartType)
    return
  }

  formatStore.loadFormats().then(() => {
    const updated = useFormatGalleryStore.getState()
    if (!updated.selectedFormatId && updated.formats.length > 0) {
      updated.setSelectedFormat(updated.formats[0].id, chartType)
    }
  })
}
