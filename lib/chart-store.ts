"use client"

import { create } from "zustand"
import { persist } from "zustand/middleware"
import { temporal } from 'zundo'
import type { Chart, ChartConfiguration, ChartData, ChartType, ChartDataset, ChartOptions, ChartTypeRegistry } from "chart.js"
import { getDefaultImageConfig, getImageOptionsForChartType, getDefaultImageType, getDefaultImageSize } from "./plugins/universal-image-plugin"
import {
  ExtendedChartOptions,
  ExtendedChartDataset,
  ExtendedChartData,
  ChartGroup,
  DEFAULT_GROUP,
  SupportedChartType,
  ChartMode,
  defaultChartData,
  singleModeDefaultData,
  groupedModeDefaultData,
  getDefaultConfigForType,
  getDefaultDataForMode,
  prepareChartDataForSave,
  isAreaChart,
  PointImageConfig,
  chartTypeMapping,
  CustomChartType // Need to import this even if only used locally
} from "./chart-defaults"
import { generateColorPalette, darkenColor } from "./utils/color-utils"

import "./types/datalabels" // Import for module augmentation
// undo import removed
import { areDatasetChangesMeaningful, applyDatasetTransformation } from "./utils/dataset-utils"
import { ChartTypeService } from "./services/chart-type-service"
import { DatasetService } from "./services/dataset-service"
import { GroupService } from "./services/group-service"

import { ChartStateService } from "./services/chart-state-service"
import { ChartTransformService } from "./services/chart-transform-service"
import { ChartStyleService } from "./services/chart-style-service"
import { ChartConfigService } from "./services/chart-config-service"
import { createExpiringStorage } from "./storage-utils"
import { useDecorationStore } from "./stores/decoration-store"
import { ensurePointIds } from "./data-binding/data-normalizer"

// Re-export types and constants for compatibility
export type {
  ExtendedChartOptions,
  ExtendedChartDataset,
  ExtendedChartData,
  ChartGroup,
  SupportedChartType,
  ChartMode,
  PointImageConfig,
}

export {
  DEFAULT_GROUP,
  defaultChartData,
  getDefaultConfigForType,
  getDefaultDataForMode,
  prepareChartDataForSave,
  isAreaChart,
  chartTypeMapping
}
// Define the types for chartjs-plugin-datalabels


export interface StandaloneChartSlice {
  chartType: SupportedChartType;
  chartData: ExtendedChartData;
  chartConfig: ExtendedChartOptions;
  chartMode: ChartMode;
  activeDatasetIndex: number;
  lastSingleModeActiveIndex?: number;
  singleModeData: ExtendedChartData;
  groupedModeData: ExtendedChartData;
  uniformityMode: 'uniform' | 'mixed';
  groups: ChartGroup[];
  activeGroupId: string;
  chartTitle: string | null;
  legendFilter: {
    datasets: Record<number, boolean>;
    slices: Record<number, boolean>;
  };
  fillArea: boolean;
  showBorder: boolean;
  showImages: boolean;
  showLabels: boolean;
  hasJSON: boolean;
  currentSnapshotId: string | null;
  originalCloudDimensions: { width: string; height: string } | null;
}

export interface TemplateDraftChartPayload {
  kind: 'single' | 'grouped';
  chartType: SupportedChartType;
  uniformityMode: 'uniform' | 'mixed';
  chartData: ExtendedChartData;
  chartConfig: ExtendedChartOptions;
}

interface ChartStore {
  // Global chart reference for sharing between components
  globalChartRef: React.MutableRefObject<any> | null
  setGlobalChartRef: (ref: React.MutableRefObject<any>) => void
  chartType: SupportedChartType;
  chartData: ExtendedChartData;
  chartConfig: ExtendedChartOptions;
  chartMode: ChartMode;
  activeDatasetIndex: number;
  lastSingleModeActiveIndex?: number;
  // Add separate storage for each mode's datasets
  singleModeData: ExtendedChartData;
  groupedModeData: ExtendedChartData;
  // Add uniformity mode for grouped charts
  uniformityMode: 'uniform' | 'mixed';
  // Groups for organizing datasets in Grouped Mode
  groups: ChartGroup[];
  activeGroupId: string;  // Always has a value (at least 'default')
  // Chart Title persistence
  chartTitle: string | null;
  // Group management actions

  legendFilter: {
    datasets: Record<number, boolean>;
    slices: Record<number, boolean>;
  };
  fillArea: boolean;
  showBorder: boolean;
  showImages: boolean;
  showLabels: boolean;
  hasJSON: boolean;
  currentSnapshotId: string | null; // Track current snapshot ID for updates
  setCurrentSnapshotId: (id: string | null) => void; // Setter for current snapshot ID
  // Original cloud dimensions - preserves dimensions when loaded from cloud
  originalCloudDimensions: { width: string; height: string } | null;
  setOriginalCloudDimensions: (dimensions: { width: string; height: string } | null) => void;

  // Per-chart config resolution
  getActiveChartConfig: () => ExtendedChartOptions;
  setChartData: (data: ExtendedChartData) => void;
  setChartType: (type: SupportedChartType) => void;
  updateChartConfig: (config: ExtendedChartOptions) => void;

  resetChart: () => void;
  setChartMode: (mode: ChartMode) => void;
  setActiveDatasetIndex: (index: number) => void;
  setUniformityMode: (mode: 'uniform' | 'mixed') => void;
  updateLabels: (labels: string[]) => void;
  setChartTitle: (title: string | null) => void;
  toggleFillArea: () => void;
  toggleFillPoints: () => void;
  toggleShowBorder: () => void;
  toggleShowImages: () => void;
  toggleShowLabels: () => void;
  toggleShowLegend: () => void;
  setFullChart: (chart: { chartType: SupportedChartType; chartData: ExtendedChartData; chartConfig: ExtendedChartOptions; id?: string; name?: string; conversationId?: string; replaceMode?: boolean; preserveHistory?: boolean }) => void;
  setHasJSON: (value: boolean) => void;
  /** Initialize chart dimensions from the setup dialog. Sets consistent config flags. */
  initializeChartDimensions: (width: number, height: number, isResponsive: boolean) => void;


  setActiveGroupId: (id: string) => void;

  // Workspace isolation (Chart Mode vs Template Mode)
  activeWorkspace: 'chart' | 'template';
  parkedStandaloneWorkspace: StandaloneChartSlice | null;
  enterTemplateWorkspace: (
    draftChart: TemplateDraftChartPayload | null,
    draftTitle?: string | null,
    draftSnapshotId?: string | null,
    draftId?: string | null
  ) => void;
  exitTemplateWorkspace: () => void;
  resetStandaloneWorkspace: () => void;
  clearTemplateDraftUndoBuffer: (draftId: string) => void;

  updateDataPoint: (datasetIndex: number, pointIndex: number, field: string, value: any) => void;
  pendingChartTypeChange: { targetType: SupportedChartType; currentType: SupportedChartType; direction: 'toScatter' | 'toCategorical' } | null;
  requestChartTypeChange: (targetType: SupportedChartType) => boolean;
  clearPendingChartTypeChange: () => void;
  categoricalDataBackup: ExtendedChartData | null;
  scatterBubbleDataBackup: ExtendedChartData | null;
  setCategoricalDataBackup: (data: ExtendedChartData | null) => void;
  setScatterBubbleDataBackup: (data: ExtendedChartData | null) => void;
  datasetBackups: Map<number, { labels: string[], data: any[], backgroundColor: any, borderColor: any, pointImages: any[], pointImageConfig: any[], pointIds?: string[] }>;
}

// Create the store with persist middleware
// Empty initial state - no datasets until user action
const emptyChartData = {
  labels: [],
  datasets: []
}

// Helper to apply style toggles to per-chart configuration
function applyStyleToggle(state: any, toggleFn: keyof typeof ChartStyleService) {
  const dependencies = {
    shouldDebounceUndoOperation: () => false
  };

  // 1. Inject the resolved active config so ChartStyleService sees the truth
  const activeConfig = state.getActiveChartConfig();
  const serviceState = { ...state, chartConfig: activeConfig };

  // 2. Call the service
  const result: any = (ChartStyleService as any)[toggleFn](serviceState, dependencies);
  if (!result || Object.keys(result).length === 0) return {};

  const updates: any = {};

  // 3. If it updated chartData (e.g. toggleFillArea updates datasets), route that
  if (result.chartData) {
    updates.chartData = result.chartData;
    if (state.chartMode === 'single') {
      updates.singleModeData = result.chartData;
    } else {
      updates.groupedModeData = result.chartData;
    }
  }

  // 4. If it updated chartConfig, route it per-chart (deep clone to prevent shared references)
  if (result.chartConfig) {
    updates.chartConfig = result.chartConfig; // update mirror

    if (state.chartMode === 'single') {
      const newDatasets = (result.chartData || state.chartData).datasets.map((ds: any, i: number) =>
        i === state.activeDatasetIndex ? { ...ds, chartConfig: JSON.parse(JSON.stringify(result.chartConfig)) } : ds
      );
      updates.chartData = { ...(result.chartData || state.chartData), datasets: newDatasets };
      updates.singleModeData = updates.chartData;
    } else {
      updates.groups = state.groups.map((g: any) =>
        g.id === state.activeGroupId ? { ...g, chartConfig: JSON.parse(JSON.stringify(result.chartConfig)) } : g
      );
    }
  }

  return updates;
}

let flushPendingTemporalSnapshot = () => {};
let discardPendingTemporalSnapshot = () => {};

interface UndoSnapshotBuffer {
  past: any[];
  future: any[];
}

let standaloneUndoBuffer: UndoSnapshotBuffer = { past: [], future: [] };
let activeTemplateUndoDraftId: string | null = null;
const templateDraftUndoBuffers = new Map<string, UndoSnapshotBuffer>();
const MAX_UNDO_DRAFT_BUFFERS = 4;
const MAX_UNDO_STEPS_PER_BUFFER = 20;

function extractStandaloneSlice(state: ChartStore): StandaloneChartSlice {
  return {
    chartType: state.chartType,
    chartData: state.chartData,
    chartConfig: state.chartConfig,
    chartMode: state.chartMode,
    activeDatasetIndex: state.activeDatasetIndex,
    lastSingleModeActiveIndex: state.lastSingleModeActiveIndex,
    singleModeData: state.singleModeData,
    groupedModeData: state.groupedModeData,
    uniformityMode: state.uniformityMode,
    groups: state.groups,
    activeGroupId: state.activeGroupId,
    chartTitle: state.chartTitle,
    legendFilter: state.legendFilter,
    fillArea: state.fillArea,
    showBorder: state.showBorder,
    showImages: state.showImages,
    showLabels: state.showLabels,
    hasJSON: state.hasJSON,
    currentSnapshotId: state.currentSnapshotId,
    originalCloudDimensions: state.originalCloudDimensions,
  };
}

function createEmptyStandaloneSlice(): StandaloneChartSlice {
  return {
    chartType: 'bar',
    chartData: emptyChartData,
    chartConfig: getDefaultConfigForType('bar'),
    chartMode: 'single',
    activeDatasetIndex: 0,
    lastSingleModeActiveIndex: 0,
    singleModeData: emptyChartData,
    groupedModeData: emptyChartData,
    uniformityMode: 'uniform',
    groups: [DEFAULT_GROUP],
    activeGroupId: DEFAULT_GROUP.id,
    chartTitle: null,
    legendFilter: { datasets: {}, slices: {} },
    fillArea: true,
    showBorder: true,
    showImages: true,
    showLabels: false,
    hasJSON: false,
    currentSnapshotId: null,
    originalCloudDimensions: null,
  };
}

function saveCurrentUndoBuffer(target: 'chart' | 'template', draftId: string | null) {
  try {
    const temporalApi = (useChartStore as any).temporal;
    if (!temporalApi) return;
    const tState = temporalApi.getState();
    const buf: UndoSnapshotBuffer = {
      past: Array.isArray(tState.pastStates) ? tState.pastStates.slice(-MAX_UNDO_STEPS_PER_BUFFER) : [],
      future: Array.isArray(tState.futureStates) ? tState.futureStates.slice(-MAX_UNDO_STEPS_PER_BUFFER) : [],
    };
    if (target === 'chart') {
      standaloneUndoBuffer = buf;
    } else if (draftId) {
      if (templateDraftUndoBuffers.has(draftId)) {
        templateDraftUndoBuffers.delete(draftId);
      }
      templateDraftUndoBuffers.set(draftId, buf);
      while (templateDraftUndoBuffers.size > MAX_UNDO_DRAFT_BUFFERS) {
        const oldestKey = templateDraftUndoBuffers.keys().next().value;
        if (oldestKey) templateDraftUndoBuffers.delete(oldestKey);
        else break;
      }
    }
  } catch (e) {}
}

function restoreUndoBuffer(target: 'chart' | 'template', draftId: string | null) {
  try {
    const temporalApi = (useChartStore as any).temporal;
    if (!temporalApi) return;
    const buf: UndoSnapshotBuffer =
      target === 'chart'
        ? standaloneUndoBuffer
        : (draftId && templateDraftUndoBuffers.get(draftId)) || { past: [], future: [] };
    temporalApi.setState({
      pastStates: buf.past,
      futureStates: buf.future,
    });
  } catch (e) {}
}

export const useChartStore = create<ChartStore>()(
  temporal(
    persist(
      (set, get) => ({
        // Global chart reference
      globalChartRef: null,
      setGlobalChartRef: (ref) => set({ globalChartRef: ref }),

      chartType: 'bar',
      chartData: emptyChartData,
      setChartData: (data: ExtendedChartData) => set((state) => ({
        chartData: data,
        ...(state.chartMode === 'single' ? { singleModeData: data } : { groupedModeData: data })
      })),
      chartConfig: getDefaultConfigForType('bar'),
      chartMode: 'single',
      activeDatasetIndex: 0,
      // Add separate storage for each mode's datasets - start empty
      singleModeData: emptyChartData,
      groupedModeData: emptyChartData,
      // Add uniformity mode for grouped charts
      uniformityMode: 'uniform',
      // Groups for organizing datasets in Grouped Mode
      groups: [DEFAULT_GROUP],
      activeGroupId: DEFAULT_GROUP.id,
      chartTitle: null,
      legendFilter: {
        datasets: {},
        slices: {}
      },
      fillArea: true,
      showBorder: true,
      showImages: true,
      showLabels: true,
      hasJSON: false,
      currentSnapshotId: null, // Initialize to null
      // Original cloud dimensions - null for new charts, set when loaded from cloud
      originalCloudDimensions: null,
      setOriginalCloudDimensions: (dimensions) => set({ originalCloudDimensions: dimensions }),

      activeWorkspace: 'chart',
      parkedStandaloneWorkspace: null,

      clearTemplateDraftUndoBuffer: (draftId) => {
        if (draftId) {
          templateDraftUndoBuffers.delete(draftId);
          if (activeTemplateUndoDraftId === draftId) {
            activeTemplateUndoDraftId = null;
          }
        }
      },

      enterTemplateWorkspace: (draftChart, draftTitle = null, draftSnapshotId = null, draftId = null) => {
        const temporalApi = (useChartStore as any).temporal?.getState?.();
        if (temporalApi) temporalApi.pause();

        try {
          const state = get();
          if (state.activeWorkspace === 'chart') {
            saveCurrentUndoBuffer('chart', null);
          } else {
            saveCurrentUndoBuffer('template', activeTemplateUndoDraftId);
          }

          const parkedStandalone =
            state.activeWorkspace === 'chart'
              ? extractStandaloneSlice(state)
              : (state.parkedStandaloneWorkspace || createEmptyStandaloneSlice());

          if (!draftChart) {
            const emptyConfig = getDefaultConfigForType('bar');
            set({
              activeWorkspace: 'template',
              parkedStandaloneWorkspace: parkedStandalone,
              chartType: 'bar',
              chartData: emptyChartData,
              chartConfig: emptyConfig,
              chartMode: 'single',
              activeDatasetIndex: 0,
              lastSingleModeActiveIndex: 0,
              singleModeData: emptyChartData,
              groupedModeData: emptyChartData,
              uniformityMode: 'uniform',
              groups: [DEFAULT_GROUP],
              activeGroupId: DEFAULT_GROUP.id,
              chartTitle: null,
              legendFilter: { datasets: {}, slices: {} },
              fillArea: true,
              showBorder: true,
              showImages: true,
              showLabels: false,
              hasJSON: false,
              currentSnapshotId: null,
              originalCloudDimensions: null,
            });
            activeTemplateUndoDraftId = null;
            restoreUndoBuffer('template', null);
            return;
          }

          const kind = draftChart.kind === 'grouped' ? 'grouped' : 'single';
          const resolvedConfig = draftChart.chartConfig || getDefaultConfigForType(draftChart.chartType || 'bar');
          const visual = (resolvedConfig as any)?.visualSettings || {};
          const resolvedGroup: ChartGroup = {
            ...DEFAULT_GROUP,
            name: draftTitle || 'Template Chart',
            uniformityMode: draftChart.uniformityMode || 'uniform',
            baseChartType: draftChart.chartType,
            chartConfig: resolvedConfig,
          };

          set({
            activeWorkspace: 'template',
            parkedStandaloneWorkspace: parkedStandalone,
            chartType: draftChart.chartType || 'bar',
            chartData: draftChart.chartData || emptyChartData,
            chartConfig: resolvedConfig,
            chartMode: kind,
            activeDatasetIndex: 0,
            lastSingleModeActiveIndex: 0,
            singleModeData: kind === 'single' ? (draftChart.chartData || emptyChartData) : emptyChartData,
            groupedModeData: kind === 'grouped' ? (draftChart.chartData || emptyChartData) : emptyChartData,
            uniformityMode: draftChart.uniformityMode || 'uniform',
            groups: [resolvedGroup],
            activeGroupId: DEFAULT_GROUP.id,
            chartTitle: draftTitle ?? null,
            legendFilter: { datasets: {}, slices: {} },
            fillArea: visual.fillArea ?? true,
            showBorder: visual.showBorder ?? true,
            showImages: visual.showImages ?? true,
            showLabels: visual.showLabels ?? false,
            hasJSON: Boolean(draftChart.chartData?.datasets?.length),
            currentSnapshotId: draftSnapshotId ?? null,
            originalCloudDimensions: null,
          });

          activeTemplateUndoDraftId = draftId || null;
          restoreUndoBuffer('template', activeTemplateUndoDraftId);
        } finally {
          if (temporalApi) temporalApi.resume();
        }
      },

      exitTemplateWorkspace: () => {
        const state = get();
        if (state.activeWorkspace === 'chart') return;

        const temporalApi = (useChartStore as any).temporal?.getState?.();
        if (temporalApi) temporalApi.pause();

        try {
          saveCurrentUndoBuffer('template', activeTemplateUndoDraftId);
          const restored = state.parkedStandaloneWorkspace || createEmptyStandaloneSlice();
          set({
            activeWorkspace: 'chart',
            parkedStandaloneWorkspace: null,
            ...restored,
          });
          activeTemplateUndoDraftId = null;
          restoreUndoBuffer('chart', null);
        } finally {
          if (temporalApi) temporalApi.resume();
        }
      },

      resetStandaloneWorkspace: () => {
        const state = get();
        standaloneUndoBuffer = { past: [], future: [] };
        const emptySlice = createEmptyStandaloneSlice();
        if (state.activeWorkspace === 'chart') {
          useDecorationStore.getState().setShapes([], 'chart');
          useDecorationStore.getState().clearShapeHistory();
          set(emptySlice);
          try { (useChartStore as any).temporal?.getState()?.clear(); } catch (e) {}
        } else {
          useDecorationStore.setState({ chartShapes: [] });
          set({ parkedStandaloneWorkspace: emptySlice });
        }
      },


      // Pending chart type change for transition handling (scatter/bubble <-> categorical)
      pendingChartTypeChange: null,
      // Data backups for chart type transitions
      categoricalDataBackup: null,
      scatterBubbleDataBackup: null,

      requestChartTypeChange: (targetType: SupportedChartType) => {
        const state = get();
        const result = ChartTypeService.shouldShowTransitionSetup(state.chartType, targetType, state.chartData.datasets);

        if (result.needed && result.direction) {
          set({
            pendingChartTypeChange: {
              targetType,
              currentType: state.chartType,
              direction: result.direction
            }
          });
          return true;
        }

        return false;
      },

      clearPendingChartTypeChange: () => set({ pendingChartTypeChange: null }),

      setCategoricalDataBackup: (data) => set({ categoricalDataBackup: data }),
      setScatterBubbleDataBackup: (data) => set({ scatterBubbleDataBackup: data }),

      // Resolve the active chart's config based on mode
      getActiveChartConfig: () => {
        const state = get();
        if (state.chartMode === 'single') {
          const ds = state.chartData.datasets[state.activeDatasetIndex];
          return ds?.chartConfig ?? state.chartConfig;
        }
        const group = state.groups.find(g => g.id === state.activeGroupId);
        return group?.chartConfig ?? state.chartConfig;
      },
      setChartType: (type) => set({ chartType: type }),
      // Write config to the active chart (dataset or group) AND the global mirror
      updateChartConfig: (config) => set((state) => {
        if (state.chartMode === 'single') {
          const clonedConfig = JSON.parse(JSON.stringify(config));
          const newDatasets = state.chartData.datasets.map((ds, i) =>
            i === state.activeDatasetIndex ? { ...ds, chartConfig: clonedConfig } : ds
          );
          const newChartData = { ...state.chartData, datasets: newDatasets };
          const modeUpdate = { singleModeData: newChartData };
          return { chartConfig: config, chartData: newChartData, ...modeUpdate };
        } else {
          // Grouped mode: write to the active group's chartConfig AND sync datasets belonging to this group
          // IMPORTANT: Each entity gets its own independent deep clone to prevent shared references
          const newGroups = state.groups.map(g =>
            g.id === state.activeGroupId ? { ...g, chartConfig: JSON.parse(JSON.stringify(config)) } : g
          );
          const newDatasets = state.chartData.datasets.map((ds: any) =>
            ds.groupId === state.activeGroupId ? { ...ds, chartConfig: JSON.parse(JSON.stringify(config)) } : ds
          );
          const newChartData = { ...state.chartData, datasets: newDatasets };
          return { chartConfig: config, groups: newGroups, chartData: newChartData, groupedModeData: newChartData };
        }
      }),
      updateDataset: (index: number, updates: Partial<ExtendedChartDataset> & { addPoint?: boolean; removePoint?: boolean; randomizeColors?: boolean }) => set((state) => {
        const newState = DatasetService.updateDataset(index, updates, {
          chartType: state.chartType,
          chartData: state.chartData,
          chartConfig: state.chartConfig,
          chartMode: state.chartMode,
          hasJSON: state.hasJSON,
          singleModeData: state.singleModeData,
          groupedModeData: state.groupedModeData
        });

        return newState || state;
      }),
      updateDataPoint: (datasetIndex: number, pointIndex: number, field: string, value: any) => set((state) => {
        const newState = DatasetService.updateDataPoint(datasetIndex, pointIndex, field, value, {
          chartData: state.chartData,
          chartMode: state.chartMode,
          singleModeData: state.singleModeData,
          groupedModeData: state.groupedModeData
        });
        return newState;
      }),


      // Data operations - temporary transformations with auto-backup
      datasetBackups: new Map(),

      resetChart: () => {
        useDecorationStore.getState().clearShapes();
        useDecorationStore.getState().clearShapeHistory();
        set((state) => ChartStateService.resetChart());
        try { (useChartStore as any).temporal?.getState()?.clear(); } catch (e) {}
      },
      setChartMode: (mode) => {
        set((state) => {
          const nextState = ChartStateService.setChartMode(mode, state);

          // Sync title and snapshot ID strictly from the new mode's active entity
          // (backendConversationId is synced synchronously via useChartStore.subscribe in chat-store.ts)
          const targetData = nextState.chartData || state.chartData;
          const targetActiveDatasetIndex = nextState.activeDatasetIndex !== undefined ? nextState.activeDatasetIndex : state.activeDatasetIndex;
          const targetActiveGroupId = nextState.activeGroupId !== undefined ? nextState.activeGroupId : state.activeGroupId;
          const targetGroups = nextState.groups || state.groups || [];

          let nextChartTitle: string | null = null;
          let nextSnapshotId: string | null = null;
          let nextOriginalCloudDimensions: { width: string; height: string } | null = null;

          if (mode === 'single') {
            const datasets = targetData?.datasets || [];
            if (datasets.length > 0) {
              const activeDs = datasets[targetActiveDatasetIndex];
              if (activeDs) {
                nextChartTitle = activeDs.sourceTitle || null;
                nextSnapshotId = activeDs.sourceSnapshotId || null;
                if (activeDs.sourceId && activeDs.chartConfig?.width && activeDs.chartConfig?.height) {
                  nextOriginalCloudDimensions = {
                    width: String(activeDs.chartConfig.width),
                    height: String(activeDs.chartConfig.height),
                  };
                }
              }
            }
          } else {
            // Grouped mode: sync with the active group
            const activeGroup = targetGroups.find(g => g.id === targetActiveGroupId);
            if (activeGroup) {
              nextChartTitle = activeGroup.name || activeGroup.sourceTitle || null;
              nextSnapshotId = activeGroup.sourceSnapshotId || null;
              if (activeGroup.sourceId && activeGroup.chartConfig?.width && activeGroup.chartConfig?.height) {
                nextOriginalCloudDimensions = {
                  width: String(activeGroup.chartConfig.width),
                  height: String(activeGroup.chartConfig.height),
                };
              }
            }
          }

          return {
            ...nextState,
            chartTitle: nextChartTitle,
            currentSnapshotId: nextSnapshotId,
            originalCloudDimensions: nextOriginalCloudDimensions
          };
        });
      },

      setActiveDatasetIndex: (index) => set((state) => {
        const dataset = state.chartData.datasets[index];
        if (!dataset) return { activeDatasetIndex: index };

        // 1. Commit outgoing dataset's active chartConfig, sliceLabels, and snapshot reference
        const outgoingIndex = state.activeDatasetIndex;
        const commitDatasets = state.chartData.datasets.map((ds, i) => {
          if (i === outgoingIndex && i !== index) {
            return {
              ...ds,
              chartConfig: state.chartConfig ? JSON.parse(JSON.stringify(state.chartConfig)) : ds.chartConfig,
              sliceLabels: state.chartData.labels && state.chartData.labels.length > 0 ? [...state.chartData.labels] : ds.sliceLabels,
              sourceSnapshotId: ds.sourceSnapshotId || (ds.sourceId && state.currentSnapshotId ? state.currentSnapshotId : undefined),
            };
          }
          return ds;
        });

        const targetDataset = commitDatasets[index] || dataset;
        const newType = targetDataset.chartType || (targetDataset.type as SupportedChartType) || 'bar';

        // 2. Resolve incoming dataset's isolated chartConfig (never inherit outgoing chart's dimensions)
        const newConfig = targetDataset.chartConfig
          ? JSON.parse(JSON.stringify(targetDataset.chartConfig))
          : (() => {
              const freshConfig = JSON.parse(JSON.stringify(getDefaultConfigForType(newType)));
              freshConfig.responsive = false;
              freshConfig.manualDimensions = true;
              freshConfig.dynamicDimension = false;
              freshConfig.templateDimensions = false;
              freshConfig.originalDimensions = false;
              freshConfig.width = '800px';
              freshConfig.height = '600px';
              freshConfig.decorationShapes = [];
              return freshConfig;
            })();

        // 3. Resolve incoming dataset's labels
        const newLabels = (targetDataset.sliceLabels && targetDataset.sliceLabels.length > 0)
          ? [...targetDataset.sliceLabels]
          : (targetDataset.data ? targetDataset.data.map((_: any, i: number) => `Label ${i + 1}`) : state.chartData.labels);

        // 4. Update the dataset's own chartConfig and sliceLabels in the datasets array
        const finalDatasets = commitDatasets.map((ds, i) =>
          i === index ? { ...ds, chartConfig: newConfig, sliceLabels: newLabels } : ds
        );
        const newChartData = { ...state.chartData, labels: newLabels, datasets: finalDatasets };

        const outgoingDataset = commitDatasets[outgoingIndex];
        const resolvedSnapshotId = targetDataset.sourceSnapshotId
          || (targetDataset.sourceId && targetDataset.sourceId === outgoingDataset?.sourceId ? state.currentSnapshotId : null)
          || null;
        const resolvedCloudDims = targetDataset.sourceId
          ? (targetDataset.sourceId === outgoingDataset?.sourceId && state.originalCloudDimensions
              ? state.originalCloudDimensions
              : (newConfig?.width && newConfig?.height
                  ? { width: String(newConfig.width), height: String(newConfig.height) }
                  : null))
          : null;

        return {
          activeDatasetIndex: index,
          chartType: newType,
          chartConfig: newConfig,
          chartData: newChartData,
          chartTitle: targetDataset.sourceTitle || null,
          currentSnapshotId: resolvedSnapshotId,
          originalCloudDimensions: resolvedCloudDims,
          ...(state.chartMode === 'single' ? { singleModeData: newChartData } : { groupedModeData: newChartData })
        } as any;
      }),
      setActiveGroupId: (id) => set((state) => GroupService.setActiveGroup(id, state)),
      setUniformityMode: (mode: 'uniform' | 'mixed') => set({ uniformityMode: mode }),
      setHasJSON: (value: boolean) => set({ hasJSON: value }),
      updateLabels: (labels: string[]) => set((state) => {
        // Delegate to DatasetService which correctly handles single-mode isolation
        // (only updates the active dataset's sliceLabels in single mode)
        return DatasetService.updateLabels(labels, {
          chartData: state.chartData,
          chartMode: state.chartMode,
          activeDatasetIndex: state.activeDatasetIndex,
          activeGroupId: state.activeGroupId,
          singleModeData: state.singleModeData,
          groupedModeData: state.groupedModeData,
          hasJSON: state.hasJSON,
        });
      }),
      toggleFillArea: () => set((state) => applyStyleToggle(state, 'toggleFillArea')),
      toggleFillPoints: () => set((state) => applyStyleToggle(state, 'toggleFillPoints')),
      toggleShowBorder: () => set((state) => applyStyleToggle(state, 'toggleShowBorder')),
      toggleShowImages: () => set((state) => applyStyleToggle(state, 'toggleShowImages')),
      toggleShowLabels: () => set((state) => applyStyleToggle(state, 'toggleShowLabels')),
      toggleShowLegend: () => set((state) => applyStyleToggle(state, 'toggleShowLegend')),
      setChartTitle: (title: string | null) => set((state) => ChartStateService.setChartTitle(title, state)),
      setFullChart: (params) => set((state) => {
        const nextState = ChartStateService.setFullChart(params, state);
        if (params.replaceMode && !params.preserveHistory) {
          setTimeout(() => {
            try { (useChartStore as any).temporal?.getState()?.clear(); } catch (e) {}
          }, 0);
        }
        return nextState;
      }),
      setCurrentSnapshotId: (id: string | null) => set({ currentSnapshotId: id }),

      // Initialize chart dimensions from the setup dialog
      initializeChartDimensions: (width: number, height: number, isResponsive: boolean) => set((state) => {
        const dimUpdate: Partial<ExtendedChartOptions> = isResponsive
          ? { responsive: true, manualDimensions: false, dynamicDimension: false, templateDimensions: false, originalDimensions: false }
          : { responsive: false, manualDimensions: true, dynamicDimension: false, templateDimensions: false, originalDimensions: false, width: `${width}px`, height: `${height}px` };
        const newConfig = { ...state.chartConfig, ...dimUpdate };
        // Also update per-chart config in single mode datasets
        const newDatasets = state.chartData.datasets.map((ds, i) =>
          i === state.activeDatasetIndex ? { ...ds, chartConfig: { ...(ds.chartConfig || {}), ...dimUpdate } } : ds
        );
        const newChartData = { ...state.chartData, datasets: newDatasets };
        return {
          chartConfig: newConfig,
          chartData: newChartData,
          ...(state.chartMode === 'single' ? { singleModeData: newChartData } : { groupedModeData: newChartData }),
        };
      }),


    }),
    {
      name: (() => {
        if (typeof window !== 'undefined') {
          const userId = localStorage.getItem('user-id') || 'anonymous';
          return `chart-store-${userId}`;
        }
        return 'chart-store-anonymous';
      })(),
      storage: typeof window !== 'undefined' ? createExpiringStorage('chart-store') : undefined,
      onRehydrateStorage: () => (state, error) => {
        if (!error && state) {
          setTimeout(() => {
            try { (useChartStore as any).temporal?.getState()?.clear(); } catch (e) {}
          }, 0);
        }
      },
      version: 7,
      migrate: (persistedState: any, version: number) => {
        let state = persistedState || {};

        // Helper to ensure ALL datasets have a chartType
        const backfillChartType = (data: any, globalType: string) => {
          if (data?.datasets) {
            return {
              ...data,
              datasets: data.datasets.map((ds: any) => ({
                ...ds,
                chartType: ds.chartType || globalType,
              })),
            };
          }
          return data;
        };

        // Migration for version 0 -> 1: (Handled by defaults or simple property additions)
        if (version < 1) {
          // Add basic structure if missing
          state = {
            ...state,
            groups: state.groups || [DEFAULT_GROUP],
            activeGroupId: state.activeGroupId || 'default',
          };
        }

        // Migration for version 1 -> 2: Ensure groups and activeGroupId exist
        if (version < 2) {
          state = {
            ...state,
            groups: state.groups || [DEFAULT_GROUP],
            activeGroupId: state.activeGroupId || 'default',
          };
        }

        // Migration for version 2 -> 3: (Add mode-specific storage if missing)
        if (version < 3) {
          state = {
            ...state,
            singleModeData: state.singleModeData || state.chartData || emptyChartData,
            groupedModeData: state.groupedModeData || state.chartData || emptyChartData,
          };
        }

        // Migration for version 3 -> 4: CRITICAL FIX for chartType persistence
        // Backfill chartType for all datasets that might be missing it
        if (version < 4) {
          const globalType = state.chartType || 'bar';
          state = {
            ...state,
            chartData: backfillChartType(state.chartData, globalType),
            singleModeData: backfillChartType(state.singleModeData, globalType),
            groupedModeData: backfillChartType(state.groupedModeData, globalType),
          };
        }

        // Migration for version 4 -> 5: Per-chart config
        // Backfill chartConfig into all datasets and groups from the global chartConfig
        if (version < 5) {
          const globalConfig = state.chartConfig || getDefaultConfigForType(state.chartType || 'bar');
          const backfillConfig = (data: any) => {
            if (data?.datasets) {
              return {
                ...data,
                datasets: data.datasets.map((ds: any) => ({
                  ...ds,
                  chartConfig: ds.chartConfig || JSON.parse(JSON.stringify(globalConfig)),
                })),
              };
            }
            return data;
          };
          state = {
            ...state,
            chartData: backfillConfig(state.chartData),
            singleModeData: backfillConfig(state.singleModeData),
            groupedModeData: backfillConfig(state.groupedModeData),
            groups: (state.groups || []).map((g: any) => ({
              ...g,
              chartConfig: g.chartConfig || JSON.parse(JSON.stringify(globalConfig)),
            })),
          };
        }

        // Migration for version 5 -> 6: Dynamic Data Binding Engine stable pointIds
        // Backfill deterministic/stable pointIds onto all existing persisted datasets non-destructively
        if (version < 6) {
          const backfillPointIds = (data: any) => {
            if (data?.datasets && Array.isArray(data.datasets)) {
              return {
                ...data,
                datasets: data.datasets.map((ds: any, idx: number) => {
                  const len = Array.isArray(ds?.data) ? ds.data.length : 0;
                  if (len === 0) return ds;
                  return {
                    ...ds,
                    pointIds: ensurePointIds(
                      ds.pointIds,
                      len,
                      ds.sourceId || ds.label || `ds_${idx}`,
                      false
                    ),
                  };
                }),
              };
            }
            return data;
          };
          state = {
            ...state,
            chartData: backfillPointIds(state.chartData),
            singleModeData: backfillPointIds(state.singleModeData),
            groupedModeData: backfillPointIds(state.groupedModeData),
          };
        }

        // Migration for version 6 -> 7: Ensure chart-store always persists standalone Chart Mode state
        if (version < 7) {
          state = {
            ...state,
            activeWorkspace: 'chart',
            parkedStandaloneWorkspace: null,
          };
        }

        return state;
      },
      partialize: (state) => {
        // Always persist standalone Chart Mode data even if the browser closes while in Template Mode!
        // Template Mode drafts are persisted independently by useTemplateWorkspaceStore.
        const standalone =
          state.activeWorkspace === 'template' && state.parkedStandaloneWorkspace
            ? state.parkedStandaloneWorkspace
            : state;
        return {
          chartType: standalone.chartType,
          chartData: standalone.chartData,
          chartConfig: standalone.chartConfig,
          chartMode: standalone.chartMode,
          activeDatasetIndex: standalone.activeDatasetIndex,
          singleModeData: standalone.singleModeData,
          groupedModeData: standalone.groupedModeData,
          uniformityMode: standalone.uniformityMode,
          groups: standalone.groups,
          activeGroupId: standalone.activeGroupId,
          chartTitle: standalone.chartTitle,
          legendFilter: standalone.legendFilter,
          fillArea: standalone.fillArea,
          showBorder: standalone.showBorder,
          showLabels: standalone.showLabels,
          showImages: standalone.showImages,
          hasJSON: standalone.hasJSON,
          currentSnapshotId: standalone.currentSnapshotId,
          originalCloudDimensions: standalone.originalCloudDimensions,
        };
      },
    }
  ),
  {
    partialize: (state) => ({
      chartType: state.chartType,
      chartData: state.chartData,
      chartConfig: state.chartConfig,
      chartMode: state.chartMode,
      activeDatasetIndex: state.activeDatasetIndex,
      activeGroupId: state.activeGroupId,
      // Mode-specific data must be tracked so undo restores the correct mode state
      singleModeData: state.singleModeData,
      groupedModeData: state.groupedModeData,
      groups: state.groups,
      // UI toggle flags must be tracked so undo restores toggle states
      fillArea: state.fillArea,
      showBorder: state.showBorder,
      showLabels: state.showLabels,
      showImages: state.showImages,
      hasJSON: state.hasJSON,
    }),
    limit: 25,
    // Throttle undo snapshot recording so 60fps slider/color-picker drags coalesce into 1 history step
    handleSet: (handleSet) => {
      let timeoutId: ReturnType<typeof setTimeout> | null = null;
      let leadingArgs: Parameters<typeof handleSet> | null = null;
      let latestArgs: Parameters<typeof handleSet> | null = null;

      const flush = () => {
        if (timeoutId) {
          clearTimeout(timeoutId);
          timeoutId = null;
        }
        if (leadingArgs && latestArgs) {
          // Keep arg[0] (pastState) from when the edit burst began, while keeping latest trailing args
          const merged = [...latestArgs] as Parameters<typeof handleSet>;
          merged[0] = leadingArgs[0];
          leadingArgs = null;
          latestArgs = null;
          handleSet(...merged);
        } else {
          leadingArgs = null;
          latestArgs = null;
        }
      };

      const discard = () => {
        if (timeoutId) {
          clearTimeout(timeoutId);
          timeoutId = null;
        }
        leadingArgs = null;
        latestArgs = null;
      };

      flushPendingTemporalSnapshot = flush;
      discardPendingTemporalSnapshot = discard;

      return (...args: Parameters<typeof handleSet>) => {
        if (!leadingArgs) {
          leadingArgs = args;
        }
        latestArgs = args;
        if (!timeoutId) {
          timeoutId = setTimeout(flush, 500);
        }
      };
    },
    // Flush or discard any pending throttled drag snapshot before undo/redo/pause/clear
    wrapTemporal: (temporalConfig) => (set, get, store) => {
      const base = temporalConfig(set, get, store);
      return {
        ...base,
        undo: (steps?: number) => {
          flushPendingTemporalSnapshot();
          return base.undo(steps);
        },
        redo: (steps?: number) => {
          flushPendingTemporalSnapshot();
          return base.redo(steps);
        },
        clear: () => {
          discardPendingTemporalSnapshot();
          return base.clear();
        },
        pause: () => {
          flushPendingTemporalSnapshot();
          return base.pause();
        },
      };
    },
    // Prevent duplicate snapshots when state hasn't actually changed (shallow is faster than JSON.stringify)
    equality: (pastState, currentState) => {
      const keys = Object.keys(pastState) as (keyof typeof pastState)[];
      return keys.every(key => pastState[key] === currentState[key]);
    },
  }
)
);

if (typeof window !== 'undefined') {
  let prevState = useChartStore.getState();

  useChartStore.subscribe((state) => {
    // Only run when Chart Mode workspace and decoration mode are active
    if (state.activeWorkspace !== 'chart' || useDecorationStore.getState().activeMode !== 'chart') {
      prevState = state;
      return;
    }
    
    // We want to detect if the active dataset/group's decorationShapes changed
    // OR if the active dataset index, active group ID, or chartMode changed!
    const activeConfig = state.chartMode === 'single'
      ? state.chartData.datasets[state.activeDatasetIndex]?.chartConfig
      : state.groups.find(g => g.id === state.activeGroupId)?.chartConfig;
      
    const prevActiveConfig = prevState.chartMode === 'single'
      ? prevState.chartData.datasets[prevState.activeDatasetIndex]?.chartConfig
      : prevState.groups.find(g => g.id === prevState.activeGroupId)?.chartConfig;
      
    const activeIndexChanged = state.activeDatasetIndex !== prevState.activeDatasetIndex;
    const activeGroupChanged = state.activeGroupId !== prevState.activeGroupId;
    const modeChanged = state.chartMode !== prevState.chartMode;
    const shapesRefChanged = activeConfig?.decorationShapes !== prevActiveConfig?.decorationShapes;
    const shapesChanged = shapesRefChanged &&
      JSON.stringify(activeConfig?.decorationShapes || []) !== JSON.stringify(prevActiveConfig?.decorationShapes || []);
    
    if (activeIndexChanged || activeGroupChanged || modeChanged || shapesChanged) {
      const incomingShapes = activeConfig?.decorationShapes || [];
      const currentDecoShapes = useDecorationStore.getState().shapes;
      
      // Only set if different to prevent infinite loops
      if (incomingShapes !== currentDecoShapes && JSON.stringify(incomingShapes) !== JSON.stringify(currentDecoShapes)) {
        useDecorationStore.getState().setShapes(incomingShapes, 'chart');
        useDecorationStore.getState().clearShapeHistory();
      }
    }

    prevState = state;
  });
}
