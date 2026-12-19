"use client"

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { createExpiringStorage } from "@/lib/storage-utils";
import type { SupportedChartType, ExtendedChartData, ExtendedChartOptions, ChartGroup } from "@/lib/chart-store";

export interface SnapStateData {
  chartId?: string | null;
  source: 'cloud' | 'new' | 'manual';
  timestamp: number;
  label?: string;

  // Chart Store
  chartType: SupportedChartType;
  chartData: ExtendedChartData;
  chartConfig: ExtendedChartOptions;
  chartMode: 'single' | 'grouped';
  singleModeData?: ExtendedChartData;
  groupedModeData?: ExtendedChartData;
  groups?: ChartGroup[];
  activeDatasetIndex?: number;
  activeGroupId?: string;
  chartTitle?: string | null;
  fillArea?: boolean;
  showBorder?: boolean;
  showLabels?: boolean;
  showImages?: boolean;
  hasJSON?: boolean;
  currentSnapshotId?: string | null;
  originalCloudDimensions?: { width: string; height: string } | null;

  // UI / Canvas Background
  canvasBgType?: 'default' | 'white' | 'dark' | 'transparent' | 'color';
  canvasBgColor?: string;

  // Decorations
  decorations?: any[];

  // Format & Template fields
  isFormatMode?: boolean;
  selectedFormatId?: string | null;
  selectedFormatSnapshot?: any;
  contentPackage?: any;
  contextualImageUrl?: string | null;
  editorMode?: string;
  generateMode?: string;
}

interface SnapStateStore {
  /** Legacy / active snap state pointer for backward compatibility */
  snapState: SnapStateData | null;
  /** Separate baseline snap states per workspace */
  chartSnapState: SnapStateData | null;
  templateDraftSnaps: Record<string, SnapStateData>;
  /** Cache of initial snap states indexed by chart/conversation ID to prevent duplicate overwrite */
  chartSnaps: Record<string, SnapStateData>;

  /** Set or update the active snap state */
  setSnapState: (snap: SnapStateData) => void;

  /** Capture current live state from all relevant stores as the baseline snap state for the active workspace */
  captureCurrentState: (source: 'cloud' | 'new' | 'manual', chartId?: string | null, label?: string) => void;

  /** Capture baseline directly from an initial cloud snapshot or newly generated chart snapshot */
  captureFromSnapshot: (snapshot: any, source: 'cloud' | 'new', chartId?: string | null, extraMeta?: any) => void;

  /** Restore only the active workspace back to its baseline snap state, and clear its undo/redo history */
  restoreSnapState: () => boolean;

  /** Check if a valid snap state is available for the active workspace */
  hasSnapState: () => boolean;

  /** Clear the active workspace snap state */
  clearSnapState: (targetMode?: 'chart' | 'template', draftId?: string | null) => void;
}

export const useSnapStateStore = create<SnapStateStore>()(
  persist(
    (set, get) => ({
      snapState: null,
      chartSnapState: null,
      templateDraftSnaps: {},
      chartSnaps: {},

      setSnapState: (snap) => {
        const isTemplate = snap.editorMode === 'template' || snap.isFormatMode;
        if (isTemplate) {
          const { useTemplateWorkspaceStore } = require("@/lib/stores/template-workspace-store");
          const draftId = useTemplateWorkspaceStore.getState().activeDraftId;
          set((prev) => ({
            snapState: snap,
            ...(draftId ? { templateDraftSnaps: { ...prev.templateDraftSnaps, [draftId]: snap } } : {}),
          }));
        } else {
          set({ snapState: snap, chartSnapState: snap });
        }
      },

      captureCurrentState: (source, chartId, label) => {
        try {
          const { useChartStore } = require("@/lib/chart-store");
          const { useUIStore } = require("@/lib/stores/ui-store");
          const { useDecorationStore } = require("@/lib/stores/decoration-store");
          const { useFormatGalleryStore } = require("@/lib/stores/format-gallery-store");
          const { useTemplateStore } = require("@/lib/template-store");

          const chartState = useChartStore.getState();
          const uiState = useUIStore.getState();
          const decoState = useDecorationStore.getState();
          const formatState = useFormatGalleryStore.getState();
          const templateState = useTemplateStore.getState();

          const id = chartId || chartState.currentSnapshotId || chartState.chartData?.datasets?.[0]?.sourceId || `chart-${Date.now()}`;

          const activeChartConfig = chartState.getActiveChartConfig?.() ?? chartState.chartConfig ?? {};

          const snap: SnapStateData = {
            chartId: id,
            source,
            timestamp: Date.now(),
            label: label || (source === 'cloud' ? 'Cloud Initial' : source === 'new' ? 'New Initial' : 'Manual Snapshot'),

            chartType: chartState.chartType,
            chartData: JSON.parse(JSON.stringify(chartState.chartData || { labels: [], datasets: [] })),
            chartConfig: JSON.parse(JSON.stringify(activeChartConfig)),
            chartMode: chartState.chartMode,
            singleModeData: chartState.singleModeData ? JSON.parse(JSON.stringify(chartState.singleModeData)) : undefined,
            groupedModeData: chartState.groupedModeData ? JSON.parse(JSON.stringify(chartState.groupedModeData)) : undefined,
            groups: chartState.groups ? JSON.parse(JSON.stringify(chartState.groups)) : undefined,
            activeDatasetIndex: chartState.activeDatasetIndex,
            activeGroupId: chartState.activeGroupId,
            chartTitle: chartState.chartTitle,
            fillArea: chartState.fillArea,
            showBorder: chartState.showBorder,
            showLabels: chartState.showLabels,
            showImages: chartState.showImages,
            hasJSON: chartState.hasJSON,
            currentSnapshotId: chartState.currentSnapshotId,
            originalCloudDimensions: chartState.originalCloudDimensions,

            canvasBgType: uiState.canvasBgType,
            canvasBgColor: uiState.canvasBgColor,

            decorations: decoState.shapes ? JSON.parse(JSON.stringify(decoState.shapes)) : [],

            isFormatMode: templateState.editorMode === 'template' || !!formatState.selectedFormatId,
            selectedFormatId: formatState.selectedFormatId,
            selectedFormatSnapshot: formatState.selectedFormatSnapshot ? JSON.parse(JSON.stringify(formatState.selectedFormatSnapshot)) : null,
            contentPackage: formatState.contentPackage ? JSON.parse(JSON.stringify(formatState.contentPackage)) : null,
            contextualImageUrl: formatState.contextualImageUrl,
            editorMode: templateState.editorMode,
            generateMode: templateState.generateMode,
          };

          set((prev) => {
            const nextSnaps: Record<string, SnapStateData> = {
              ...prev.chartSnaps,
              [id]: snap,
            };
            const keys = Object.keys(nextSnaps);
            if (keys.length > 10) {
              keys
                .sort((a, b) => (nextSnaps[b]?.timestamp || 0) - (nextSnaps[a]?.timestamp || 0))
                .slice(10)
                .forEach((oldKey) => {
                  delete nextSnaps[oldKey];
                });
            }
            return {
              snapState: snap,
              ...(templateState.editorMode === 'template'
                ? (() => {
                    const { useTemplateWorkspaceStore } = require("@/lib/stores/template-workspace-store");
                    const draftId = useTemplateWorkspaceStore.getState().activeDraftId;
                    return draftId
                      ? { templateDraftSnaps: { ...prev.templateDraftSnaps, [draftId]: snap } }
                      : {};
                  })()
                : { chartSnapState: snap }),
              chartSnaps: nextSnaps,
            };
          });
        } catch (err) {
          console.error("[SnapStateStore] Error capturing current state:", err);
        }
      },

      captureFromSnapshot: (snapshot, source, chartId, extraMeta) => {
        try {
          const prev = get();
          const id = chartId || snapshot?.id || `cloud-${Date.now()}`;

          // If this cloud chart already has an initial baseline captured, preserve it and simply activate it!
          // Ensures loading the same chart a second time from cloud does not overwrite the original point of source.
          if (source === 'cloud' && prev.chartSnaps[id]) {
            set({ snapState: prev.chartSnaps[id] });
            return;
          }

          const snap: SnapStateData = {
            chartId: id,
            source,
            timestamp: Date.now(),
            label: source === 'cloud' ? 'Cloud Initial' : 'New Initial',

            chartType: snapshot?.chartType || 'bar',
            chartData: snapshot?.chartData ? JSON.parse(JSON.stringify(snapshot.chartData)) : { labels: [], datasets: [] },
            chartConfig: snapshot?.chartConfig ? JSON.parse(JSON.stringify(snapshot.chartConfig)) : {},
            chartMode: extraMeta?.chartMode || (snapshot?.chartData?.datasets?.length > 1 ? 'grouped' : 'single'),
            chartTitle: extraMeta?.title || snapshot?.chartTitle || null,
            hasJSON: true,
            currentSnapshotId: snapshot?.id || id,
            originalCloudDimensions: extraMeta?.dimensions || null,

            canvasBgType: (extraMeta?.canvasBgType === 'transparent' ? 'transparent' : 'color'),
            canvasBgColor: extraMeta?.canvasBgColor,

            decorations: extraMeta?.decorations ? JSON.parse(JSON.stringify(extraMeta.decorations)) : [],

            isFormatMode: !!extraMeta?.formatData || !!snapshot?.template_structure,
            selectedFormatId: extraMeta?.formatData?.formatId || null,
            selectedFormatSnapshot: extraMeta?.formatData?.formatSnapshot || null,
            contentPackage: extraMeta?.formatData?.contentPackage || null,
            contextualImageUrl: extraMeta?.formatData?.contextualImageUrl || null,
            editorMode: extraMeta?.editorMode,
            generateMode: extraMeta?.generateMode,
          };

          set((prevState) => {
            const nextSnaps: Record<string, SnapStateData> = {
              ...prevState.chartSnaps,
              [id]: snap,
            };
            const keys = Object.keys(nextSnaps);
            if (keys.length > 10) {
              keys
                .sort((a, b) => (nextSnaps[b]?.timestamp || 0) - (nextSnaps[a]?.timestamp || 0))
                .slice(10)
                .forEach((oldKey) => {
                  delete nextSnaps[oldKey];
                });
            }
            return {
              snapState: snap,
              ...(snap.editorMode === 'template' || snap.isFormatMode
                ? (() => {
                    const { useTemplateWorkspaceStore } = require("@/lib/stores/template-workspace-store");
                    const draftId = useTemplateWorkspaceStore.getState().activeDraftId;
                    return draftId
                      ? { templateDraftSnaps: { ...prevState.templateDraftSnaps, [draftId]: snap } }
                      : {};
                  })()
                : { chartSnapState: snap }),
              chartSnaps: nextSnaps,
            };
          });
        } catch (err) {
          console.error("[SnapStateStore] Error capturing snapshot:", err);
        }
      },

      restoreSnapState: () => {
        const { useTemplateStore } = require("@/lib/template-store");
        const { useTemplateWorkspaceStore } = require("@/lib/stores/template-workspace-store");
        const editorMode = useTemplateStore.getState().editorMode;
        const activeDraftId = useTemplateWorkspaceStore.getState().activeDraftId;
        const state = get();
        const activeSnap =
          editorMode === 'template'
            ? (activeDraftId ? state.templateDraftSnaps[activeDraftId] : null) ||
              (state.snapState?.editorMode === 'template' || state.snapState?.isFormatMode ? state.snapState : null)
            : state.chartSnapState || (state.snapState && !state.snapState.isFormatMode && state.snapState.editorMode !== 'template' ? state.snapState : null);

        if (!activeSnap) return false;
        const snapState = activeSnap;

        const applySnapRestore = (): boolean => {
          try {
            const { useChartStore } = require("@/lib/chart-store");
            const { useUIStore } = require("@/lib/stores/ui-store");
            const { useDecorationStore } = require("@/lib/stores/decoration-store");
            const { useFormatGalleryStore } = require("@/lib/stores/format-gallery-store");

            // 1. Restore chart store state into the active workspace
            useChartStore.setState({
              chartType: snapState.chartType,
              chartData: JSON.parse(JSON.stringify(snapState.chartData)),
              chartConfig: JSON.parse(JSON.stringify(snapState.chartConfig)),
              chartMode: snapState.chartMode,
              singleModeData: snapState.singleModeData ? JSON.parse(JSON.stringify(snapState.singleModeData)) : snapState.singleModeData,
              groupedModeData: snapState.groupedModeData ? JSON.parse(JSON.stringify(snapState.groupedModeData)) : snapState.groupedModeData,
              groups: snapState.groups ? JSON.parse(JSON.stringify(snapState.groups)) : snapState.groups,
              activeDatasetIndex: snapState.activeDatasetIndex ?? 0,
              activeGroupId: snapState.activeGroupId ?? 'default',
              chartTitle: snapState.chartTitle ?? null,
              fillArea: snapState.fillArea ?? true,
              showBorder: snapState.showBorder ?? true,
              showLabels: snapState.showLabels ?? false,
              showImages: snapState.showImages ?? true,
              hasJSON: snapState.hasJSON ?? true,
              currentSnapshotId: snapState.currentSnapshotId ?? null,
              originalCloudDimensions: snapState.originalCloudDimensions ?? null,
            });

            // 2. Restore canvas background (normalize legacy 'default' to 'color')
            if (snapState.canvasBgType) {
              const normalizedBgType = snapState.canvasBgType === 'transparent' ? 'transparent' : 'color';
              useUIStore.getState().setCanvasBg(normalizedBgType, snapState.canvasBgColor);
            }

            // 3. Restore format / template if restoring in template mode
            if (editorMode === 'template' && snapState.selectedFormatId) {
              useFormatGalleryStore.setState({
                selectedFormatId: snapState.selectedFormatId,
                selectedFormatSnapshot: snapState.selectedFormatSnapshot ? JSON.parse(JSON.stringify(snapState.selectedFormatSnapshot)) : null,
                contentPackage: snapState.contentPackage ? JSON.parse(JSON.stringify(snapState.contentPackage)) : null,
                contextualImageUrl: snapState.contextualImageUrl ?? null,
              });
            }

            // 4. Restore decorations into the active mode only
            const targetDecoMode = editorMode === 'template' ? 'template' : 'chart';
            const decoStore = useDecorationStore.getState();
            decoStore.setActiveMode(targetDecoMode);
            if (snapState.decorations && snapState.decorations.length > 0) {
              decoStore.setShapes(JSON.parse(JSON.stringify(snapState.decorations)), targetDecoMode);
            } else {
              decoStore.setShapes([], targetDecoMode);
            }
            decoStore.clearShapeHistory();

            if (editorMode === 'template') {
              useTemplateWorkspaceStore.getState().flushLiveCanvasToActiveDraft();
            }

            // 5. Reset and remove all undo and redo history for active workspace
            setTimeout(() => {
              try {
                (useChartStore as any).temporal?.getState()?.clear();
              } catch (e) {
                console.warn('[SnapStateStore] Error clearing temporal history:', e);
              }
            }, 0);

            return true;
          } catch (err) {
            console.error("[SnapStateStore] Failed to restore snap state:", err);
            return false;
          }
        };

        return applySnapRestore();
      },

      hasSnapState: () => {
        const { useTemplateStore } = require("@/lib/template-store");
        const { useTemplateWorkspaceStore } = require("@/lib/stores/template-workspace-store");
        const editorMode = useTemplateStore.getState().editorMode;
        const activeDraftId = useTemplateWorkspaceStore.getState().activeDraftId;
        const state = get();
        if (editorMode === 'template') {
          return Boolean(
            (activeDraftId && state.templateDraftSnaps[activeDraftId]) ||
            (state.snapState && (state.snapState.editorMode === 'template' || state.snapState.isFormatMode))
          );
        }
        return Boolean(
          state.chartSnapState ||
          (state.snapState && !state.snapState.isFormatMode && state.snapState.editorMode !== 'template')
        );
      },

      clearSnapState: (targetMode, draftId) => {
        const { useTemplateStore } = require("@/lib/template-store");
        const mode = targetMode || useTemplateStore.getState().editorMode;
        if (mode === 'template') {
          if (draftId) {
            set((prev) => {
              const { [draftId]: _, ...rest } = prev.templateDraftSnaps;
              return { templateDraftSnaps: rest };
            });
          } else {
            set({ templateDraftSnaps: {} });
          }
        } else {
          set({ chartSnapState: null, snapState: null });
        }
      },
    }),
    {
      name: "snap-state-store",
      storage: typeof window !== "undefined" ? createExpiringStorage("snap-state-store") : undefined,
    }
  )
);
