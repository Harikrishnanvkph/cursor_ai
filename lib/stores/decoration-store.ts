"use client"

import { create } from "zustand"
import { persist } from "zustand/middleware"
import { createExpiringStorage } from "@/lib/storage-utils"
import { decorationFileRegistry } from "@/lib/stores/decoration-file-registry"
import type { DataBindingConfig, MissingRecordBehavior } from "@/lib/data-binding/binding-types"
import {
  incrementBindingConfigPosition,
  incrementBindingPositionInText,
} from "@/lib/data-binding/expression-parser"

// ═══════════════════════════════════════════════════════
// Types
// ═══════════════════════════════════════════════════════

export type DecorationShapeType =
  | 'freehand'
  | 'line'
  | 'arrow'
  | 'double-arrow'
  | 'connected-lines'
  | 'bezier-line'
  | 'bspline-curve'
  | 'cloud-line'
  | 'rectangle'
  | 'circle'
  | 'triangle'
  | 'star'
  | 'polygon'
  | 'hexagon'
  | 'pentagon'
  | 'diamond-shape'
  | 'heart'
  | 'cloud'
  | 'text-callout'
  | 'textbox'
  | 'textbox-auto'
  | 'deco-image'
  | 'deco-svg'
  | 'checkmark'
  | 'crossmark'
  | 'dot'
  | 'pushpin'
  | 'bullseye'
  | 'info'
  | 'exclamation'
  | 'question'
  // Or dynamic text types
  | `emoji-${string}`
  | `num-${number}`

export type DecorationLayer = 'front' | 'behind-title' | 'behind-labels' | 'behind-chart'

export const DECORATION_LAYER_ORDER: DecorationLayer[] = [
  'behind-chart',
  'behind-labels',
  'behind-title',
  'front',
]

export const DECORATION_LAYER_Z_INDEX: Record<DecorationLayer, number> = {
  'behind-chart': 1,
  'behind-labels': 8,
  'behind-title': 12,
  'front': 20,
}

export function getShapeLayer(shape: Pick<DecorationShape, 'layer'>): DecorationLayer {
  return shape.layer || 'front'
}

export type DrawingMode = DecorationShapeType | 'marquee-select' | null

export interface Point {
  x: number
  y: number
}

// Minimal shape structure — common to all decoration objects
export interface DecorationShape {
  id: string
  type: DecorationShapeType

  // Bounds
  x: number
  y: number
  width: number
  height: number
  rotation: number

  // Used by paths/lines
  points?: Point[]

  // Styling
  fillColor: string
  fillOpacity: number // 0 to 100
  strokeColor: string
  strokeWidth: number
  strokeStyle: 'solid' | 'dashed' | 'dotted'
  strokeDashPattern?: string

  // Hierarchy / Visibility
  visible: boolean
  locked: boolean
  zIndex: number
  layer?: DecorationLayer
  groupId?: string

  // Specialized attributes (optional)
  text?: string
  fontSize?: number
  fontFamily?: string
  fontWeight?: string
  fontStyle?: string
  textDecoration?: string
  textTransform?: 'none' | 'uppercase' | 'lowercase' | 'capitalize'
  letterSpacing?: number
  textAlign?: 'left' | 'center' | 'right'
  textColor?: string
  lineHeight?: number

  imageUrl?: string
  imageFit?: 'cover' | 'contain' | 'fill'
  borderRadius?: number
  /** Dynamic data binding for deco-image shapes (inline `{{...}}` tokens live in `text` for textbox/callout shapes) */
  imageBinding?: DataBindingConfig
  /** Dynamic color binding for shape fill color (e.g. `{{rank(1).color}}`) */
  fillColorBinding?: DataBindingConfig
  /** Dynamic color binding for shape stroke/border color */
  strokeColorBinding?: DataBindingConfig
  /** Dynamic color binding for textbox/callout text color */
  textColorBinding?: DataBindingConfig
  /** Dynamic proportional fill binding (0..100%) for rectangle progress bars */
  progressBinding?: DataBindingConfig
  /** Track/background color for progress-bar rectangles */
  trackColor?: string
  /** Dynamic semantic icon binding (e.g. `ai.stat(1).icon` or `rank(1).icon`) for deco-svg shapes */
  iconBinding?: DataBindingConfig
  /** Fallback or user-selected semantic icon catalog ID for deco-svg shapes */
  iconName?: string
  /** Behavior when imageBinding points to an existing record with no image URL */
  emptyImageBehavior?: 'placeholder' | 'hide' | 'monogram'
  /** Behavior when targeted binding record is missing */
  missingBehavior?: MissingRecordBehavior

  svgContent?: string
  originalSvg?: string
  autoSize?: boolean
}

export interface DrawingState {
  mode: DecorationShapeType
  startX: number
  startY: number
  currentX: number
  currentY: number
  points: Point[]
  shiftKey?: boolean
}

// ═══════════════════════════════════════════════════════
// Store
// ═══════════════════════════════════════════════════════

export interface GlobalShapeSettings {
  fillColor: string
  fillOpacity: number
  strokeColor: string
  strokeWidth: number
  strokeStyle: 'solid' | 'dashed' | 'dotted'
  strokeDashPattern?: string
}

export type EditorMode = 'chart' | 'template' | 'custom-format'

interface DecorationStore {
  activeMode: EditorMode
  chartShapes: DecorationShape[]
  templateShapes: DecorationShape[]
  formatShapes: DecorationShape[]
  
  shapes: DecorationShape[]
  selectedShapeId: string | null
  /** Multiple selected shape IDs (marquee / shift-click) */
  selectedShapeIds: string[]
  drawingMode: DrawingMode | null
  globalShapeSettings: GlobalShapeSettings

  // Global Settings
  setGlobalShapeSettings: (settings: Partial<GlobalShapeSettings>) => void

  // Shape CRUD
  addShape: (shape: Omit<DecorationShape, 'id'>) => string
  updateShape: (id: string, updates: Partial<DecorationShape>, skipHistory?: boolean) => void
  updateShapes: (updatesList: { id: string, updates: Partial<DecorationShape> }[], skipHistory?: boolean) => void
  removeShape: (id: string) => void
  removeShapes: (ids: string[]) => void
  clearShapes: () => void

  // Selection
  setSelectedShapeId: (id: string | null) => void
  /** Set multiple selected shape IDs (replaces any existing multi-select) */
  setSelectedShapeIds: (ids: string[]) => void
  /** Toggle a single shape id in/out of multi-select */
  toggleShapeSelection: (id: string) => void
  /** Clear multi-select */
  clearMultiSelect: () => void

  // Drawing
  setDrawingMode: (mode: DrawingMode | null) => void

  // Convenience actions
  duplicateShape: (id: string) => void
  duplicateShapes: (ids: string[], options?: { groupId?: string | null; dx?: number; dy?: number; skipHistory?: boolean }) => string[]
  /** Duplicate shape shifted vertically and increment positional bindings (rank(k) -> rank(k+1)) */
  duplicateShapeIncrementRank: (id: string) => void
  toggleLock: (id: string) => void
  setShapesGroup: (ids: string[], groupId: string | undefined) => void
  setShapesLocked: (ids: string[], locked: boolean) => void
  setShapesVisible: (ids: string[], visible: boolean) => void
  bringToFront: (id: string) => void
  sendToBack: (id: string) => void
  bringForward: (id: string) => void
  sendBackward: (id: string) => void
  setShapeLayer: (id: string, layer: DecorationLayer) => void

  // Undo/Redo Engine
  pastShapes: DecorationShape[][]
  futureShapes: DecorationShape[][]
  isUndoing: boolean
  commitHistory: () => void
  undoShapeAction: () => void
  redoShapeAction: () => void
  clearShapeHistory: () => void
  canUndo: () => boolean
  canRedo: () => boolean

  setActiveMode: (mode: EditorMode) => void
  setShapes: (shapes: DecorationShape[], mode?: EditorMode) => void
}

const generateId = () => `deco-${Date.now()}-${Math.random().toString(36).substring(2, 11)}`

export function collectDecorationBlobUrls(state: Pick<DecorationStore, 'shapes' | 'chartShapes' | 'templateShapes' | 'formatShapes' | 'pastShapes' | 'futureShapes'>): Set<string> {
  const urls = new Set<string>();
  const scan = (arr?: DecorationShape[]) => {
    if (!Array.isArray(arr)) return;
    for (const s of arr) {
      if (s?.type === 'deco-image' && typeof s.imageUrl === 'string' && s.imageUrl.startsWith('blob:')) {
        urls.add(s.imageUrl);
      }
    }
  };
  scan(state.shapes);
  scan(state.chartShapes);
  scan(state.templateShapes);
  scan(state.formatShapes);
  for (const hist of state.pastShapes || []) scan(hist);
  for (const hist of state.futureShapes || []) scan(hist);
  return urls;
}

function revokeUnreferencedBlobUrls(candidateUrls: string[], state: DecorationStore) {
  if (!candidateUrls.length || typeof window === 'undefined') return;
  const referenced = collectDecorationBlobUrls(state);
  for (const url of candidateUrls) {
    if (url && url.startsWith('blob:') && !referenced.has(url)) {
      try {
        URL.revokeObjectURL(url);
      } catch (e) {
        console.error('Failed to revoke unreferenced blob URL:', e);
      }
      decorationFileRegistry.delete(url);
    }
  }
}

const syncShapes = (state: any, newShapes: DecorationShape[]) => {
  if (state.activeMode === 'template') return { shapes: newShapes, templateShapes: newShapes };
  if (state.activeMode === 'custom-format') return { shapes: newShapes, formatShapes: newShapes };
  return { shapes: newShapes, chartShapes: newShapes };
};

const CUSTOM_FORMAT_LAYERS: DecorationLayer[] = ['behind-chart', 'front'];

function stepShapeOrder(state: any, id: string, dir: 1 | -1) {
  const shapes = state.shapes as DecorationShape[];
  const target = shapes.find(s => s.id === id);
  if (!target) return {};
  const currLayer = getShapeLayer(target);
  const sameLayer = shapes
    .filter(s => getShapeLayer(s) === currLayer)
    .sort((a, b) => a.zIndex - b.zIndex);
  const idx = sameLayer.findIndex(s => s.id === id);
  if (idx !== -1 && ((dir === 1 && idx < sameLayer.length - 1) || (dir === -1 && idx > 0))) {
    const neighbor = sameLayer[idx + dir];
    const nextTargetZ = neighbor.zIndex === target.zIndex ? neighbor.zIndex + dir : neighbor.zIndex;
    const nextNeighborZ = neighbor.zIndex === target.zIndex ? neighbor.zIndex : target.zIndex;
    const newShapes = shapes.map(s =>
      s.id === id ? { ...s, zIndex: nextTargetZ } : (s.id === neighbor.id ? { ...s, zIndex: nextNeighborZ } : s)
    );
    return syncShapes(state, newShapes);
  }
  const layerOrder = state.activeMode === 'custom-format' ? CUSTOM_FORMAT_LAYERS : DECORATION_LAYER_ORDER;
  const effectiveIdx = layerOrder.indexOf(currLayer);
  const nextLayerIdx = effectiveIdx === -1 ? (dir === 1 ? layerOrder.length - 1 : 0) : effectiveIdx + dir;
  if (nextLayerIdx >= 0 && nextLayerIdx < layerOrder.length && (effectiveIdx === -1 || nextLayerIdx !== effectiveIdx)) {
    const targetLayer = layerOrder[nextLayerIdx];
    const targetBand = shapes.filter(s => getShapeLayer(s) === targetLayer);
    const zIndex = dir === 1
      ? (targetBand.length > 0 ? Math.min(...targetBand.map(s => s.zIndex)) - 1 : 1)
      : (targetBand.length > 0 ? Math.max(...targetBand.map(s => s.zIndex)) + 1 : 0);
    const newShapes = shapes.map(s => s.id === id ? { ...s, layer: targetLayer, zIndex } : s);
    return syncShapes(state, newShapes);
  }
  return {};
}

const syncShapesToActiveStore = (shapes: DecorationShape[]) => {
  const state = useDecorationStore.getState();
  if (state.activeMode === 'chart') {
    try {
      const { useChartStore } = require("@/lib/chart-store");
      const chartStore = useChartStore.getState();
      const { chartMode, activeDatasetIndex, activeGroupId, chartData, groups } = chartStore;

      if (chartMode === 'single') {
        const activeDs = chartData.datasets[activeDatasetIndex];
        if (activeDs) {
          const activeConfig = activeDs.chartConfig || chartStore.chartConfig || {};
          if (JSON.stringify(activeConfig.decorationShapes || []) === JSON.stringify(shapes)) {
            return;
          }
          const newConfig = {
            ...activeConfig,
            decorationShapes: shapes
          };
          const newDatasets = chartData.datasets.map((ds: any, i: number) =>
            i === activeDatasetIndex ? { ...ds, chartConfig: newConfig } : ds
          );
          const newChartData = { ...chartData, datasets: newDatasets };
          
          const temporal = useChartStore.temporal?.getState();
          if (temporal) temporal.pause();
          try {
            useChartStore.setState({
              chartConfig: newConfig,
              chartData: newChartData,
              singleModeData: newChartData
            });
          } finally {
            if (temporal) temporal.resume();
          }
        }
      } else if (chartMode === 'grouped') {
        const activeGroup = groups.find((g: any) => g.id === activeGroupId);
        if (activeGroup) {
          const activeConfig = activeGroup.chartConfig || chartStore.chartConfig || {};
          if (JSON.stringify(activeConfig.decorationShapes || []) === JSON.stringify(shapes)) {
            return;
          }
          const newConfig = {
            ...activeConfig,
            decorationShapes: shapes
          };
          const newGroups = groups.map((g: any) =>
            g.id === activeGroupId ? { ...g, chartConfig: newConfig } : g
          );
          const newDatasets = (chartData.datasets || []).map((ds: any) =>
            (ds.groupId === activeGroupId || (!ds.groupId && activeGroupId === 'default'))
              ? { ...ds, chartConfig: newConfig }
              : ds
          );
          const newChartData = { ...chartData, datasets: newDatasets };
          
          const temporal = useChartStore.temporal?.getState();
          if (temporal) temporal.pause();
          try {
            useChartStore.setState({
              chartConfig: newConfig,
              groups: newGroups,
              chartData: newChartData,
              groupedModeData: newChartData
            });
          } finally {
            if (temporal) temporal.resume();
          }
        }
      }
    } catch (e) {
      console.error("Failed to sync shapes to chart store:", e);
    }
  } else if (state.activeMode === 'template') {
    try {
      const { useTemplateStore } = require("@/lib/template-store/template-store");
      const templateStore = useTemplateStore.getState();
      const { currentTemplate } = templateStore;

      if (currentTemplate) {
        if (JSON.stringify(currentTemplate.decorations || []) === JSON.stringify(shapes)) {
          return;
        }
        const updatedTemplate = {
          ...currentTemplate,
          decorations: shapes
        };
        useTemplateStore.setState({
          currentTemplate: updatedTemplate,
          templateInBackground: updatedTemplate
        });
      } else {
        const { useFormatGalleryStore } = require("@/lib/stores/format-gallery-store");
        const formatStore = useFormatGalleryStore.getState();
        const selectedFormatSnapshot = formatStore.selectedFormatSnapshot;
        if (selectedFormatSnapshot?.skeleton) {
          if (JSON.stringify(selectedFormatSnapshot.skeleton.decorations || []) === JSON.stringify(shapes)) {
            return;
          }
          useFormatGalleryStore.setState({
            selectedFormatSnapshot: {
              ...selectedFormatSnapshot,
              skeleton: {
                ...selectedFormatSnapshot.skeleton,
                decorations: shapes
              }
            }
          });
        }
      }
    } catch (e) {
      console.error("Failed to sync shapes to template store:", e);
    }
  }
};

export const useDecorationStore = create<DecorationStore>()(
  persist(
    (set, get) => ({
      activeMode: 'chart',
      chartShapes: [],
      templateShapes: [],
      formatShapes: [],
      shapes: [],
      selectedShapeId: null,
      selectedShapeIds: [],
      drawingMode: null,
      globalShapeSettings: {
        fillColor: 'transparent',
        fillOpacity: 100,
        strokeColor: '#3b82f6',
        strokeWidth: 2,
        strokeStyle: 'solid',
        strokeDashPattern: ''
      },

      pastShapes: [],
      futureShapes: [],
      isUndoing: false,

      commitHistory: () => {
        let evictedUrls: string[] = [];
        set((state) => {
          if (state.isUndoing) return {}
          const clones = JSON.parse(JSON.stringify(state.shapes))
          const newPast = [...state.pastShapes, clones]
          if (newPast.length > 30) {
            const shifted = newPast.shift() || [];
            evictedUrls.push(...shifted.filter((s: DecorationShape) => s.type === 'deco-image' && s.imageUrl?.startsWith('blob:')).map((s: DecorationShape) => s.imageUrl!));
          }
          for (const redoSnapshot of state.futureShapes) {
            for (const s of redoSnapshot) {
              if (s.type === 'deco-image' && s.imageUrl?.startsWith('blob:')) {
                evictedUrls.push(s.imageUrl);
              }
            }
          }
          return {
            pastShapes: newPast,
            futureShapes: []
          }
        })
        if (evictedUrls.length > 0) {
          revokeUnreferencedBlobUrls(evictedUrls, get());
        }
      },

      undoShapeAction: () => {
        set((state) => {
          if (state.pastShapes.length === 0) return {}
          const newPastShapes = [...state.pastShapes]
          const nextShapes = newPastShapes.pop()!
          const currShapes = JSON.parse(JSON.stringify(state.shapes))
          return {
            isUndoing: true,
            ...syncShapes(state, nextShapes),
            pastShapes: newPastShapes,
            futureShapes: [currShapes, ...state.futureShapes],
            selectedShapeId: null,
            selectedShapeIds: [],
            drawingMode: null
          }
        })
        syncShapesToActiveStore(get().shapes)
        setTimeout(() => set({ isUndoing: false }), 10)
      },

      redoShapeAction: () => {
        set((state) => {
          if (state.futureShapes.length === 0) return {}
          const newFutureShapes = [...state.futureShapes]
          const nextShapes = newFutureShapes.shift()!
          const currShapes = JSON.parse(JSON.stringify(state.shapes))
          return {
            isUndoing: true,
            ...syncShapes(state, nextShapes),
            pastShapes: [...state.pastShapes, currShapes],
            futureShapes: newFutureShapes,
            selectedShapeId: null,
            selectedShapeIds: [],
            drawingMode: null
          }
        })
        syncShapesToActiveStore(get().shapes)
        setTimeout(() => set({ isUndoing: false }), 10)
      },

      clearShapeHistory: () => {
        const prevState = get();
        const candidateUrls: string[] = [];
        for (const snap of [...prevState.pastShapes, ...prevState.futureShapes]) {
          for (const s of snap) {
            if (s.type === 'deco-image' && s.imageUrl?.startsWith('blob:')) {
              candidateUrls.push(s.imageUrl);
            }
          }
        }
        set({ pastShapes: [], futureShapes: [], isUndoing: false });
        if (candidateUrls.length > 0) {
          revokeUnreferencedBlobUrls(candidateUrls, get());
        }
      },
      canUndo: () => get().pastShapes.length > 0,
      canRedo: () => get().futureShapes.length > 0,

      setGlobalShapeSettings: (updates) => set((state) => ({
        globalShapeSettings: { ...state.globalShapeSettings, ...updates }
      })),

      // ── Shape CRUD ──────────────────────────────────────

      addShape: (shape) => {
        get().commitHistory()
        const id = generateId()
        const isDrawing = get().drawingMode !== null
        set((state) => {
          const newShapes = [...state.shapes, { ...shape, id }];
          return {
            ...syncShapes(state, newShapes),
            selectedShapeId: isDrawing ? null : id,
            selectedShapeIds: isDrawing ? [] : [id],
          }
        })
        syncShapesToActiveStore(get().shapes)
        return id
      },

      updateShape: (id, updates, skipHistory = false) => {
        if (!skipHistory) get().commitHistory()

        const shape = get().shapes.find(s => s.id === id)
        const replacedBlobUrl =
          shape?.type === 'deco-image' &&
          updates.imageUrl !== undefined &&
          updates.imageUrl !== shape.imageUrl &&
          shape.imageUrl?.startsWith('blob:')
            ? shape.imageUrl
            : null;

        set((state) => {
          const newShapes = state.shapes.map(s => s.id === id ? { ...s, ...updates } : s);
          return syncShapes(state, newShapes);
        })
        if (replacedBlobUrl) {
          // Only revoke if not referenced by any other shape or undo/redo history snapshot
          revokeUnreferencedBlobUrls([replacedBlobUrl], get())
        }
        if (!skipHistory) {
          syncShapesToActiveStore(get().shapes)
        }
      },

      updateShapes: (updatesList, skipHistory = false) => {
        if (!skipHistory) get().commitHistory()
        set((state) => {
          const updateMap = new Map(updatesList.map(u => [u.id, u.updates]))
          const newShapes = state.shapes.map(s => updateMap.has(s.id) ? { ...s, ...updateMap.get(s.id) } : s);
          return syncShapes(state, newShapes);
        })
        if (!skipHistory) {
          syncShapesToActiveStore(get().shapes)
        }
      },

      removeShape: (id) => {
        get().commitHistory()

        const shape = get().shapes.find(s => s.id === id)
        const candidateUrl = shape?.type === 'deco-image' && shape.imageUrl?.startsWith('blob:')
          ? shape.imageUrl
          : null

        set((state) => {
          const newShapes = state.shapes.filter(s => s.id !== id);
          return {
            ...syncShapes(state, newShapes),
            selectedShapeId: state.selectedShapeId === id ? null : state.selectedShapeId,
            selectedShapeIds: state.selectedShapeIds.filter(sid => sid !== id)
          }
        })
        if (candidateUrl) {
          revokeUnreferencedBlobUrls([candidateUrl], get())
        }
        syncShapesToActiveStore(get().shapes)
      },

      removeShapes: (ids) => {
        if (ids.length === 0) return
        const idSet = new Set(ids)
        get().commitHistory()

        const candidateUrls = get().shapes
          .filter(s => idSet.has(s.id) && s.type === 'deco-image' && s.imageUrl?.startsWith('blob:'))
          .map(s => s.imageUrl!)

        set((state) => {
          const newShapes = state.shapes.filter(s => !idSet.has(s.id))
          const nextSelectedIds = state.selectedShapeIds.filter(sid => !idSet.has(sid))
          return {
            ...syncShapes(state, newShapes),
            selectedShapeIds: nextSelectedIds,
            selectedShapeId: nextSelectedIds.length === 1 ? nextSelectedIds[0] : (state.selectedShapeId && !idSet.has(state.selectedShapeId) ? state.selectedShapeId : null),
          }
        })
        if (candidateUrls.length > 0) {
          revokeUnreferencedBlobUrls(candidateUrls, get())
        }
        syncShapesToActiveStore(get().shapes)
      },

      clearShapes: () => {
        get().commitHistory()

        const candidateUrls = get().shapes
          .filter(s => s.type === 'deco-image' && s.imageUrl?.startsWith('blob:'))
          .map(s => s.imageUrl!)

        set((state) => ({ 
          ...syncShapes(state, []), 
          selectedShapeId: null, 
          selectedShapeIds: [],
          globalShapeSettings: {
            fillColor: 'transparent',
            fillOpacity: 100,
            strokeColor: '#3b82f6',
            strokeWidth: 2,
            strokeStyle: 'solid',
            strokeDashPattern: ''
          }
        }))
        if (candidateUrls.length > 0) {
          revokeUnreferencedBlobUrls(candidateUrls, get())
        }
        syncShapesToActiveStore([])
      },

      setSelectedShapeId: (id) => set((state) => ({
        selectedShapeId: id,
        selectedShapeIds: id ? [id] : [],
        drawingMode: id ? null : state.drawingMode
      })),

      setSelectedShapeIds: (ids) => set((state) => ({
        selectedShapeIds: ids,
        selectedShapeId: ids.length === 1 ? ids[0] : null,
        drawingMode: ids.length > 0 ? null : state.drawingMode
      })),

      toggleShapeSelection: (id) => set((state) => {
        const isSelected = state.selectedShapeIds.includes(id)
        const newIds = isSelected 
          ? state.selectedShapeIds.filter(sid => sid !== id)
          : [...state.selectedShapeIds, id]
        
        return {
          selectedShapeIds: newIds,
          selectedShapeId: newIds.length === 1 ? newIds[0] : null,
          drawingMode: newIds.length > 0 ? null : state.drawingMode
        }
      }),

      clearMultiSelect: () => set({ selectedShapeIds: [], selectedShapeId: null }),

      setDrawingMode: (mode) => set({ drawingMode: mode, selectedShapeId: null, selectedShapeIds: [] }),

      duplicateShape: (id) => {
        get().commitHistory()
        set((state) => {
          const shape = state.shapes.find(s => s.id === id)
          if (!shape) return {}

          const newId = generateId()
          const offset = 20
          const newShape = {
            ...shape,
            id: newId,
            groupId: undefined,
            x: shape.x + offset,
            y: shape.y + offset,
            points: shape.points?.map(p => ({ x: p.x + offset, y: p.y + offset }))
          }

          const newShapes = [...state.shapes, newShape];
          return {
            ...syncShapes(state, newShapes),
            selectedShapeId: newId,
            selectedShapeIds: [newId]
          }
        })
        syncShapesToActiveStore(get().shapes)
      },

      duplicateShapes: (ids, options) => {
        const idSet = new Set(ids)
        const targets = get().shapes.filter(s => idSet.has(s.id))
        if (targets.length === 0) return []
        if (!options?.skipHistory) get().commitHistory()

        const dx = options?.dx ?? 20
        const dy = options?.dy ?? 20
        const assignedGroupId = options?.groupId || undefined
        const seed = Date.now()
        const newIds: string[] = []
        const copies = targets.map((shape, idx) => {
          const newId = `deco-${seed}-${idx}-${Math.random().toString(36).substring(2, 7)}`
          newIds.push(newId)
          return {
            ...shape,
            id: newId,
            groupId: assignedGroupId,
            x: shape.x + dx,
            y: shape.y + dy,
            points: shape.points?.map(p => ({ x: p.x + dx, y: p.y + dy })),
          }
        })

        set((state) => {
          const newShapes = [...state.shapes, ...copies]
          return {
            ...syncShapes(state, newShapes),
            selectedShapeId: newIds.length === 1 ? newIds[0] : null,
            selectedShapeIds: newIds,
          }
        })
        syncShapesToActiveStore(get().shapes)
        return newIds
      },

      duplicateShapeIncrementRank: (id) => {
        get().commitHistory()
        set((state) => {
          const shape = state.shapes.find(s => s.id === id)
          if (!shape) return {}

          const newId = generateId()
          const dy = Math.max(24, Math.round((shape.height || 36) + 12))
          const nextText = typeof shape.text === 'string'
            ? incrementBindingPositionInText(shape.text, 1)
            : shape.text
          const nextImageBinding = shape.imageBinding
            ? incrementBindingConfigPosition(shape.imageBinding, 1)
            : shape.imageBinding
          const nextFillColorBinding = shape.fillColorBinding
            ? incrementBindingConfigPosition(shape.fillColorBinding, 1)
            : shape.fillColorBinding
          const nextStrokeColorBinding = shape.strokeColorBinding
            ? incrementBindingConfigPosition(shape.strokeColorBinding, 1)
            : shape.strokeColorBinding
          const nextTextColorBinding = shape.textColorBinding
            ? incrementBindingConfigPosition(shape.textColorBinding, 1)
            : shape.textColorBinding
          const nextProgressBinding = shape.progressBinding
            ? incrementBindingConfigPosition(shape.progressBinding, 1)
            : shape.progressBinding
          const nextIconBinding = shape.iconBinding
            ? incrementBindingConfigPosition(shape.iconBinding, 1)
            : shape.iconBinding

          const newShape: DecorationShape = {
            ...shape,
            id: newId,
            y: shape.y + dy,
            points: shape.points?.map(p => ({ x: p.x, y: p.y + dy })),
            text: nextText,
            imageBinding: nextImageBinding,
            fillColorBinding: nextFillColorBinding,
            strokeColorBinding: nextStrokeColorBinding,
            textColorBinding: nextTextColorBinding,
            progressBinding: nextProgressBinding,
            iconBinding: nextIconBinding,
          }

          const newShapes = [...state.shapes, newShape]
          return {
            ...syncShapes(state, newShapes),
            selectedShapeId: newId,
            selectedShapeIds: [newId],
          }
        })
        syncShapesToActiveStore(get().shapes)
      },

      toggleLock: (id) => {
        get().commitHistory()
        set((state) => {
          const newShapes = state.shapes.map(s => s.id === id ? { ...s, locked: !s.locked } : s);
          return syncShapes(state, newShapes);
        })
        syncShapesToActiveStore(get().shapes)
      },

      setShapesGroup: (ids, groupId) => {
        if (ids.length === 0) return
        const idSet = new Set(ids)
        set((state) => {
          const newShapes = state.shapes.map(s => idSet.has(s.id) ? { ...s, groupId } : s)
          return syncShapes(state, newShapes)
        })
        syncShapesToActiveStore(get().shapes)
      },

      setShapesLocked: (ids, locked) => {
        if (ids.length === 0) return
        const idSet = new Set(ids)
        get().commitHistory()
        set((state) => {
          const newShapes = state.shapes.map(s => idSet.has(s.id) ? { ...s, locked } : s)
          return syncShapes(state, newShapes)
        })
        syncShapesToActiveStore(get().shapes)
      },

      setShapesVisible: (ids, visible) => {
        if (ids.length === 0) return
        const idSet = new Set(ids)
        get().commitHistory()
        set((state) => {
          const newShapes = state.shapes.map(s => idSet.has(s.id) ? { ...s, visible } : s)
          return syncShapes(state, newShapes)
        })
        syncShapesToActiveStore(get().shapes)
      },

      bringToFront: (id) => {
        get().commitHistory()
        set((state) => {
          const frontShapes = state.shapes.filter(s => getShapeLayer(s) === 'front')
          const maxZ = Math.max(...frontShapes.map(s => s.zIndex), 0)
          const newShapes = state.shapes.map(s => s.id === id ? { ...s, layer: 'front' as DecorationLayer, zIndex: maxZ + 1 } : s);
          return syncShapes(state, newShapes);
        })
        syncShapesToActiveStore(get().shapes)
      },

      sendToBack: (id) => {
        get().commitHistory()
        set((state) => {
          const backShapes = state.shapes.filter(s => getShapeLayer(s) === 'behind-chart')
          const minZ = backShapes.length > 0 ? Math.min(...backShapes.map(s => s.zIndex)) : 1
          const newShapes = state.shapes.map(s => s.id === id ? { ...s, layer: 'behind-chart' as DecorationLayer, zIndex: minZ - 1 } : s);
          return syncShapes(state, newShapes);
        })
        syncShapesToActiveStore(get().shapes)
      },

      setShapeLayer: (id, layer) => {
        get().commitHistory()
        set((state) => {
          const targetShapes = state.shapes.filter(s => s.id !== id && getShapeLayer(s) === layer)
          const maxZ = targetShapes.length > 0 ? Math.max(...targetShapes.map(s => s.zIndex)) : 0
          const newShapes = state.shapes.map(s => s.id === id ? { ...s, layer, zIndex: maxZ + 1 } : s);
          return syncShapes(state, newShapes);
        })
        syncShapesToActiveStore(get().shapes)
      },

      bringForward: (id) => {
        get().commitHistory()
        set((state) => stepShapeOrder(state, id, 1))
        syncShapesToActiveStore(get().shapes)
      },

      sendBackward: (id) => {
        get().commitHistory()
        set((state) => stepShapeOrder(state, id, -1))
        syncShapesToActiveStore(get().shapes)
      },
      setActiveMode: (mode) => set((state) => {
        if (state.activeMode === mode) return {};
        
        let targetShapes = state.chartShapes;
        if (mode === 'template') targetShapes = state.templateShapes;
        else if (mode === 'custom-format') targetShapes = state.formatShapes;
        
        return {
          activeMode: mode,
          shapes: targetShapes,
          selectedShapeId: null,
          selectedShapeIds: [],
          pastShapes: [],
          futureShapes: [],
          isUndoing: false
        };
      }),

      setShapes: (shapes, mode) => {
        set((state) => {
          const targetMode = mode || state.activeMode;
          const modeUpdate: any = {};
          
          if (targetMode === 'template') modeUpdate.templateShapes = shapes;
          else if (targetMode === 'custom-format') modeUpdate.formatShapes = shapes;
          else modeUpdate.chartShapes = shapes;
          
          if (targetMode === state.activeMode) {
             modeUpdate.shapes = shapes;
          }
          
          return modeUpdate;
        });
        // Only sync into the active backing store when updating the currently active mode
        // so hydrating templateShapes from format selection never clobbers chartShapes/chartConfig.
        if (!mode || mode === get().activeMode) {
          syncShapesToActiveStore(shapes);
        }
      }
    }),
    {
      name: 'decoration-store',
      storage: createExpiringStorage('decoration-store'),
      partialize: (state) => ({ 
        activeMode: state.activeMode,
        chartShapes: state.chartShapes,
        templateShapes: state.templateShapes,
        formatShapes: state.formatShapes,
        shapes: state.shapes, 
        globalShapeSettings: state.globalShapeSettings 
      })
    }
  )
)

/** Reorders one or more shapes sequentially along the stack (`front` / `forward` / `backward` / `back`). */
export function applyShapeLayerOrder(
  deco: Pick<DecorationStore, 'bringToFront' | 'sendToBack' | 'bringForward' | 'sendBackward'>,
  shapeIds: readonly string[],
  action: 'front' | 'forward' | 'backward' | 'back'
) {
  if (shapeIds.length === 0) return
  if (action === 'front') {
    shapeIds.forEach(id => deco.bringToFront(id))
  } else if (action === 'back') {
    ;[...shapeIds].reverse().forEach(id => deco.sendToBack(id))
  } else if (action === 'forward') {
    for (let i = shapeIds.length - 1; i >= 0; i--) deco.bringForward(shapeIds[i])
  } else {
    for (let i = 0; i < shapeIds.length; i++) deco.sendBackward(shapeIds[i])
  }
}
