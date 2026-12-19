/**
 * Chart Style Store
 *
 * Zustand store for managing chart style presets.
 * Uses persist middleware to cache presets in localStorage,
 * avoiding unnecessary network/compute on every gallery open.
 *
 * Phase 1: Reads from hardcoded defaults (chart-style-defaults.ts)
 * Phase 2: Will fetch from Supabase (chart_style_presets table)
 */

import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { ChartStylePreset, PresetCategory, PresetDimensions } from '../chart-style-types'
import { getOfficialPresets } from '../chart-style-defaults'
import { applyPresetToChart, checkPresetCompatibility } from '../chart-style-engine'
import type { SupportedChartType } from '../chart-defaults'
import { useChartStore } from '../chart-store'
import { dataService } from '../data-service'
import { createExpiringStorage } from '../storage-utils'

// ========================================
// TYPES
// ========================================

interface ChartStyleFilters {
  chartType: SupportedChartType | 'all'
  category: PresetCategory | 'all'
  aspectRatio: string | 'all'
  searchQuery: string
}

interface ChartStyleStore {
  // ── Gallery State ─────────────────────
  isGalleryOpen: boolean
  openGallery: (chartType?: string, aspectRatio?: string) => void
  closeGallery: () => void
  toggleGallery: () => void

  // ── Presets ───────────────────────────
  officialPresets: ChartStylePreset[]
  userPresets: ChartStylePreset[]       // Phase 2
  isLoading: boolean

  // ── Cache metadata ────────────────────
  /** Timestamp of last successful preset load (ISO string) */
  lastLoadedAt: string | null

  // ── Filters ───────────────────────────
  filters: ChartStyleFilters
  setFilters: (updates: Partial<ChartStyleFilters>) => void
  resetFilters: () => void

  // ── Computed ──────────────────────────
  /** Returns filtered presets based on current filters */
  getFilteredPresets: () => ChartStylePreset[]

  // ── Selection ─────────────────────────
  selectedPresetId: string | null
  setSelectedPresetId: (id: string | null) => void

  // ── Actions ───────────────────────────
  /** Load presets (Phase 1: hardcoded, Phase 2: from API) */
  loadPresets: (force?: boolean) => Promise<void>

  /** Invalidate cache and reload presets */
  invalidateCache: () => Promise<void>

  /**
   * Apply a preset to the current chart.
   * This is the main user action — it reads the current chart state from
   * chart-store, runs applyPresetToChart(), then calls setFullChart().
   *
   * @param presetId - ID of the preset to apply
   * @param applyDimensions - Whether to also adopt the preset's dimensions
   * @returns true if applied successfully, false if preset not found
   */
  applyPreset: (presetId: string, applyDimensions?: boolean, targetDimensions?: PresetDimensions | null) => boolean

  // ── Ephemeral Preset Editor State ─────
  editPresetId: string | null
  setEditPresetId: (id: string | null) => void
  isBuiltInPreset: boolean
  setIsBuiltInPreset: (isBuiltIn: boolean) => void
  presetMetadata: {
    name: string
    description: string
    category: PresetCategory
    tags: string[]
    isOfficial: boolean
  } | null
  setPresetMetadata: (metadata: any) => void
}

// ========================================
// DEFAULT FILTER STATE
// ========================================

const defaultFilters: ChartStyleFilters = {
  chartType: 'all',
  category: 'all',
  aspectRatio: 'all',
  searchQuery: '',
}

// ========================================
// ASPECT RATIO UTILITIES
// ========================================

const parseDimensionValue = (val: string | null | undefined): number => {
  if (!val) return 0
  return parseInt(val.replace('px', '')) || 0
}

const getPresetClosestAspectRatio = (preset: ChartStylePreset): string | null => {
  if (!preset.dimensions || !preset.dimensions.width || !preset.dimensions.height) {
    return null
  }
  const w = parseDimensionValue(preset.dimensions.width)
  const h = parseDimensionValue(preset.dimensions.height)
  if (w === 0 || h === 0) return null

  const presetRatio = w / h
  const candidates = [
    { value: '16:9', ratio: 16 / 9 },
    { value: '9:16', ratio: 9 / 16 },
    { value: '1:1', ratio: 1 },
    { value: '4:5', ratio: 4 / 5 },
    { value: '4:3', ratio: 4 / 3 },
    { value: '3:2', ratio: 3 / 2 }
  ]

  let closestValue = candidates[0].value
  let minDiff = Math.abs(presetRatio - candidates[0].ratio)
  for (let i = 1; i < candidates.length; i++) {
    const diff = Math.abs(presetRatio - candidates[i].ratio)
    if (diff < minDiff) {
      minDiff = diff
      closestValue = candidates[i].value
    }
  }

  // Only match if the difference is within 0.25 threshold
  if (minDiff < 0.25) {
    return closestValue
  }

  return null
}

// ========================================
// STORE
// ========================================

// Cache duration: presets are considered fresh for 15 minutes (aligned with formats gallery)
const CACHE_MAX_AGE_MS = 15 * 60 * 1000

export const useChartStyleStore = create<ChartStyleStore>()(
  persist(
    (set, get) => ({
  // ── Gallery State ─────────────────────
  isGalleryOpen: false,
  openGallery: (chartType?: string, aspectRatio?: string) => {
    // Ensure presets are loaded when gallery opens
    const state = get()
    if (state.officialPresets.length === 0) {
      state.loadPresets()
    }

    const newFilters = { ...state.filters }
    if (chartType) {
      newFilters.chartType = chartType as any
    }
    // Always default to 'all' so users can see all presets across all aspect ratios,
    // unless an aspect ratio is explicitly specified.
    newFilters.aspectRatio = aspectRatio || 'all'

    set({
      isGalleryOpen: true,
      filters: newFilters,
    })
  },
  closeGallery: () => set({ isGalleryOpen: false, selectedPresetId: null }),
  toggleGallery: () => {
    const state = get()
    if (state.isGalleryOpen) {
      state.closeGallery()
    } else {
      state.openGallery()
    }
  },

  // ── Presets ───────────────────────────
  officialPresets: [],
  userPresets: [],
  isLoading: false,
  lastLoadedAt: null,

  // ── Ephemeral Preset Editor State ─────
  editPresetId: null,
  setEditPresetId: (id) => set({ editPresetId: id }),
  isBuiltInPreset: false,
  setIsBuiltInPreset: (isBuiltIn) => set({ isBuiltInPreset: isBuiltIn }),
  presetMetadata: null,
  setPresetMetadata: (metadata) => set({ presetMetadata: metadata }),

  // ── Filters ───────────────────────────
  filters: { ...defaultFilters },
  setFilters: (updates) =>
    set((state) => ({
      filters: { ...state.filters, ...updates },
    })),
  resetFilters: () => set({ filters: { ...defaultFilters } }),

  // ── Computed ──────────────────────────
  getFilteredPresets: () => {
    const { officialPresets, userPresets, filters } = get()
    const all = [...officialPresets, ...userPresets]

    return all.filter((preset) => {
      // Filter by chart type
      if (filters.chartType !== 'all' && preset.chartType !== filters.chartType) {
        return false
      }

      // Filter by category
      if (filters.category !== 'all' && preset.category !== filters.category) {
        return false
      }

      // Filter by aspect ratio
      if (filters.aspectRatio !== 'all') {
        const presetRatio = getPresetClosestAspectRatio(preset)
        if (presetRatio !== filters.aspectRatio) {
          return false
        }
      }

      // Filter by search query
      if (filters.searchQuery) {
        const q = filters.searchQuery.toLowerCase()
        const matchesName = preset.name.toLowerCase().includes(q)
        const matchesDesc = preset.description.toLowerCase().includes(q)
        const matchesTags = preset.tags.some((t) => t.toLowerCase().includes(q))
        if (!matchesName && !matchesDesc && !matchesTags) {
          return false
        }
      }

      return true
    })
  },

  // ── Selection ─────────────────────────
  selectedPresetId: null,
  setSelectedPresetId: (id) => set({ selectedPresetId: id }),

  // ── Actions ───────────────────────────
  loadPresets: async (force?: boolean) => {
    const state = get()

    // ── Stale-While-Revalidate: serve cached presets instantly ──
    // If we have cached presets and they're less than 24h old, skip refetch
    const isCacheFresh = state.lastLoadedAt &&
      (Date.now() - new Date(state.lastLoadedAt).getTime()) < CACHE_MAX_AGE_MS &&
      state.officialPresets.length > 0

    if (!force && isCacheFresh) {
      console.info('[ChartStyleStore] Serving presets from cache (fresh for',
        Math.round((CACHE_MAX_AGE_MS - (Date.now() - new Date(state.lastLoadedAt!).getTime())) / 60000),
        'more minutes)')
      return
    }

    const hardcodedPresets = getOfficialPresets()
    const silent = state.officialPresets.length > 0;
    if (!silent) {
      set({ isLoading: true, officialPresets: hardcodedPresets })
    }

    // Phase 2: Also attempt to fetch DB-backed presets from the API
    try {
      const response = await dataService.getOfficialChartStylePresets()

      if (response?.data && Array.isArray(response.data) && response.data.length > 0) {
        // Convert snake_case DB rows to camelCase ChartStylePreset shape
        const dbPresets: ChartStylePreset[] = response.data.map((row: any) => ({
          id: row.id,
          name: row.name,
          description: row.description || '',
          chartType: row.chart_type,
          colorStrategy: row.color_strategy,
          configSnapshot: row.config_snapshot || {},
          datasetStyle: row.dataset_style || {},
          dimensions: row.dimensions || undefined,
          category: row.category || 'minimal',
          tags: row.tags || [],
          isOfficial: row.is_official ?? true,
          sortOrder: row.sort_order ?? 100,
          thumbnailUrl: row.thumbnail_url || undefined,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
        }))

        // Merge: DB presets override hardcoded ones with the same ID, then append remaining hardcoded ones
        const dbIds = new Set(dbPresets.map(p => p.id))
        const remainingHardcoded = hardcodedPresets.filter(p => !dbIds.has(p.id))
        set({ officialPresets: [...dbPresets, ...remainingHardcoded] })
      }
    } catch (error) {
      // API unavailable — hardcoded defaults are already loaded, so this is fine
      console.info('[ChartStyleStore] API presets unavailable, using hardcoded defaults only')
    }

    set({ isLoading: false, lastLoadedAt: new Date().toISOString() })
  },

  invalidateCache: async () => {
    set({ lastLoadedAt: null })
    await get().loadPresets(true)
  },

  applyPreset: (presetId: string, applyDimensions?: boolean, targetDimensions?: PresetDimensions | null) => {
    // Search the store's live state (hardcoded + DB-backed presets)
    const { officialPresets, userPresets } = get()
    const allPresets = [...officialPresets, ...userPresets]
    const preset = allPresets.find(p => p.id === presetId)
    if (!preset) {
      console.warn(`[ChartStyleStore] Preset not found: ${presetId}`)
      return false
    }

    // Dynamic require to avoid circular deps — same pattern as undo-service.ts
    try {
      const chartState = useChartStore.getState()

      // Check compatibility
      const { warnings } = checkPresetCompatibility(preset, chartState.chartData)
      if (warnings.length > 0) {
        console.info(`[ChartStyleStore] Compatibility warnings for "${preset.name}":`, warnings)
      }

      // Check if currently in Template Mode so chart zone dimensions & transparent canvas stay intact
      let inTemplateMode = false
      try {
        const { useTemplateStore } = require('@/lib/template-store')
        inTemplateMode = useTemplateStore.getState().editorMode === 'template'
      } catch {}

      // Get the active config (resolves per-dataset or per-group overrides)
      const activeConfig = chartState.getActiveChartConfig ? chartState.getActiveChartConfig() : chartState.chartConfig

      // If applyDimensions is not explicitly passed as false, and target or preset dimensions exist, apply them! (Skipped in Template Mode)
      const shouldApplyDimensions = inTemplateMode
        ? false
        : targetDimensions
          ? true
          : applyDimensions !== undefined
            ? applyDimensions
            : !!(preset.dimensions?.width && preset.dimensions?.height)

      // Apply the preset (dynamically translated if targetDimensions differs or chart dimensions are kept)
      const result = applyPresetToChart(preset, chartState.chartData, activeConfig, {
        applyDimensions: shouldApplyDimensions,
        targetDimensions: inTemplateMode ? undefined : (targetDimensions ?? undefined),
        translateToTarget: !inTemplateMode,
      })

      if (inTemplateMode && result.chartConfig) {
        const cfg = { ...(result.chartConfig as any) }
        delete cfg.width
        delete cfg.height
        delete cfg.manualDimensions
        delete cfg.dynamicDimension
        delete cfg.templateDimensions
        delete cfg.originalDimensions
        cfg.responsive = true
        cfg.decorationShapes = []
        cfg.background = {
          ...(cfg.background || {}),
          type: 'transparent',
          color: 'transparent',
          opacity: 100,
        }
        result.chartConfig = cfg
      }

      // Undo is handled automatically by zundo when setFullChart updates the store
      // Apply via setFullChart with history preserved so user can undo/redo styles
      chartState.setFullChart({
        chartType: result.chartType,
        chartData: result.chartData,
        chartConfig: result.chartConfig,
        replaceMode: true,
        preserveHistory: true,
      })

      set({ selectedPresetId: presetId })

      return true
    } catch (error) {
      console.error('[ChartStyleStore] Failed to apply preset:', error)
      return false
    }
  },
}),
    // ── Persist Configuration ──────────────────────────
    {
      name: 'chartography-style-presets',
      storage: createExpiringStorage('chartography-style-presets'),
      version: 2, // Bump this to invalidate cache when preset schema changes
      migrate: (persistedState: any, version: number) => {
        // v1 → v2: preset count grew significantly, wipe cache to force fresh load
        if (version < 2) {
          return {
            ...persistedState,
            officialPresets: [],
            userPresets: [],
            lastLoadedAt: null,
          }
        }
        return persistedState as any
      },
      partialize: (state) => ({
        // Only persist preset data + cache timestamp
        // Ephemeral UI state (gallery open, filters, selection) is NOT persisted
        officialPresets: state.officialPresets,
        userPresets: state.userPresets,
        lastLoadedAt: state.lastLoadedAt,
      }),
    }
  )
)
