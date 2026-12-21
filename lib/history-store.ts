"use client"

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { useChatStore, ChatMessage, ChartSnapshot } from "@/lib/chat-store";
import { useChartStore, DEFAULT_GROUP, getDefaultConfigForType, type SupportedChartType, type ExtendedChartData } from "@/lib/chart-store";
import { GroupService } from "@/lib/services/group-service";
import { useTemplateStore } from "@/lib/template-store";
import { useFormatGalleryStore, stripUnsavedFormatPrefix, findFormatInCatalog, ensureDefaultFormatSelected } from "@/lib/stores/format-gallery-store";
import { useTemplateWorkspaceStore } from "@/lib/stores/template-workspace-store";
import { useChartStyleStore } from "@/lib/stores/chart-style-store";
import { dataService } from "@/lib/data-service";
import { createExpiringStorage } from "@/lib/storage-utils";
import { useDecorationStore } from "@/lib/stores/decoration-store";
import { useSnapStateStore } from "@/lib/stores/snap-state-store";
import type { ChartOptions } from "chart.js";

export type Conversation = {
  id: string;
  title: string;
  messages: ChatMessage[];
  snapshot: ChartSnapshot | null;
  timestamp: number;
  // Mode metadata from backend
  is_template_mode?: boolean;
  chart_mode?: 'single' | 'grouped';
  width?: string;
  height?: string;
};

export interface RestoreConversationOptions {
  skipModeConfirm?: boolean;
  onRestored?: () => void;
}

interface HistoryStore {
  conversations: Conversation[];
  snapshotCache: Record<string, ChartSnapshot>;
  loading: boolean;
  lastSyncedAt: number | null;
  addConversation: (conv: Omit<Conversation, "id" | "timestamp">) => string;
  deleteConversation: (id: string) => Promise<void>;
  restoreConversation: (id: string, options?: RestoreConversationOptions) => Promise<void>;
  clearAllConversations: () => Promise<void>;
  updateConversation: (id: string, updates: Partial<Omit<Conversation, 'id' | 'timestamp'>>) => void;
  setCachedSnapshot: (conversationId: string, snapshot: ChartSnapshot) => void;
  loadConversationsFromBackend: (forceRefresh?: boolean, options?: { clearSnapshotCache?: boolean }) => Promise<void>;
  hydrateSnapshots: (conversationIds: string[]) => Promise<void>;
}

let activeRestoreSeq = 0;

export const useHistoryStore = create<HistoryStore>()(
  persist(
    (set, get) => ({
      conversations: [],
      snapshotCache: {},
      loading: false,
      lastSyncedAt: null,
      addConversation: (conv) => {
        const id = Date.now().toString();
        const timestamp = Date.now();
        // Ensure newest first and limit to 50 entries
        set({
          conversations: [
            { id, timestamp, ...conv },
            ...get().conversations
          ].slice(0, 50)
        });
        return id; // Return the created ID
      },
      deleteConversation: async (id) => {
        const deletedConv = get().conversations.find((c) => c.id === id);
        const prevConversations = get().conversations;
        const prevSnapshotCache = get().snapshotCache;
        const prevLastSyncedAt = get().lastSyncedAt;

        // Optimistically remove from local state & snapshot cache immediately
        const { [id]: _removedSnap, ...remainingCache } = prevSnapshotCache;
        set({
          conversations: prevConversations.filter((c) => c.id !== id),
          snapshotCache: remainingCache,
          lastSyncedAt: null,
        });

        // Clean up snap state cache for this chart
        const snapStore = useSnapStateStore.getState();
        const prevChartSnaps = snapStore.chartSnaps;
        const prevSnapState = snapStore.snapState;
        if (snapStore.chartSnaps[id] || snapStore.snapState?.chartId === id) {
          const { [id]: _, ...restSnaps } = snapStore.chartSnaps;
          useSnapStateStore.setState({
            chartSnaps: restSnaps,
            ...(snapStore.snapState?.chartId === id ? { snapState: null } : {})
          });
        }

        // Also clean up any matching Template Draft in useTemplateWorkspaceStore
        const tplWorkspace = useTemplateWorkspaceStore.getState();
        const prevTplDrafts = tplWorkspace.drafts;
        const prevActiveTplDraftId = tplWorkspace.activeDraftId;
        const matchingTplDrafts = prevTplDrafts.filter((d) => d.cloudConversationId === id);
        if (matchingTplDrafts.length > 0) {
          matchingTplDrafts.forEach((d) => tplWorkspace.deleteDraft(d.id));
        }

        // Remove deleted chart's dataset(s) and group(s) from standalone Chart Mode workspace & storage
        const state = useChartStore.getState();
        const prevParkedStandalone = state.parkedStandaloneWorkspace;
        const prevChartSnapshot = {
          chartType: state.chartType,
          chartData: state.chartData,
          singleModeData: state.singleModeData,
          groupedModeData: state.groupedModeData,
          groups: state.groups,
          chartMode: state.chartMode,
          activeDatasetIndex: state.activeDatasetIndex,
          activeGroupId: state.activeGroupId,
          hasJSON: state.hasJSON,
          chartTitle: state.chartTitle,
          currentSnapshotId: state.currentSnapshotId,
          originalCloudDimensions: state.originalCloudDimensions,
          chartConfig: state.chartConfig,
        };
        const prevChatBackendId = useChatStore.getState().backendConversationId;
        const tplState = useTemplateStore.getState();
        const prevTemplateSnapshot = {
          editorMode: tplState.editorMode,
          currentTemplate: tplState.currentTemplate,
          templateInBackground: tplState.templateInBackground,
        };
        const decoState = useDecorationStore.getState();
        const prevDecoMode = decoState.activeMode;
        const prevDecoShapes = decoState.shapes;
        const galleryState = useFormatGalleryStore.getState();
        const prevGallerySnapshot = {
          selectedFormatId: galleryState.selectedFormatId,
          contentPackage: galleryState.contentPackage,
          contextualImageUrl: galleryState.contextualImageUrl,
          selectedFormatSnapshot: galleryState.selectedFormatSnapshot,
        };

        const chartTarget =
          state.activeWorkspace === 'template' && state.parkedStandaloneWorkspace
            ? state.parkedStandaloneWorkspace
            : state;

        const deletedGroupIds = new Set(
          (chartTarget.groups || []).filter((g: any) => !g.isDefault && (g.sourceId === id || g.id === id)).map((g) => g.id)
        );
        const isDeletedDataset = (ds: any) => ds.sourceId === id || (ds.groupId && deletedGroupIds.has(ds.groupId));
        const wasActive =
          state.activeWorkspace === 'chart' &&
          (useChatStore.getState().backendConversationId === id ||
            (chartTarget.chartMode === 'single' && isDeletedDataset(chartTarget.chartData.datasets[chartTarget.activeDatasetIndex] || {})) ||
            (chartTarget.chartMode === 'grouped' && deletedGroupIds.has(chartTarget.activeGroupId)));

        const deletedMode: 'single' | 'grouped' =
          deletedConv?.chart_mode ||
          (deletedGroupIds.size > 0 ? 'grouped' : chartTarget.chartMode || 'single');

        const filterDatasets = (data?: ExtendedChartData): ExtendedChartData => ({
          labels: data?.labels || [],
          datasets: (data?.datasets || []).filter((ds: any) => !isDeletedDataset(ds)),
        });

        const nextChartData = filterDatasets(chartTarget.chartData);
        const nextSingleData = filterDatasets(chartTarget.singleModeData);
        const nextGroupedData = filterDatasets(chartTarget.groupedModeData);
        const nextGroups = (chartTarget.groups || []).filter((g) => !deletedGroupIds.has(g.id));
        const finalGroups = nextGroups.length > 0 ? nextGroups : [DEFAULT_GROUP];

        if (state.activeWorkspace === 'template') {
          if (state.parkedStandaloneWorkspace) {
            useChartStore.setState({
              parkedStandaloneWorkspace: {
                ...state.parkedStandaloneWorkspace,
                chartData: nextChartData,
                singleModeData: nextSingleData,
                groupedModeData: nextGroupedData,
                groups: finalGroups,
                ...(nextChartData.datasets.length === 0 ? { hasJSON: false, currentSnapshotId: null } : {}),
              },
            });
          }
        } else {
          useChartStore.setState({
            chartData: nextChartData,
            singleModeData: nextSingleData,
            groupedModeData: nextGroupedData,
            groups: finalGroups,
          });
        }

        // If the deleted chart was active in Chart Mode, switch to remaining charts or welcome screen
        if (wasActive) {
          const updatedState = useChartStore.getState();
          if (updatedState.chartMode !== deletedMode) {
            updatedState.setChartMode(deletedMode);
          }
          const modeState = useChartStore.getState();

          if (deletedMode === 'single') {
            const singleDatasets = modeState.chartData.datasets.filter((ds: any) => !ds.mode || ds.mode === 'single');
            if (singleDatasets.length > 0) {
              const nextIdx = Math.min(modeState.activeDatasetIndex, modeState.chartData.datasets.length - 1);
              modeState.setActiveDatasetIndex(Math.max(0, nextIdx));
              useChartStore.setState({ hasJSON: true });
            } else {
              useDecorationStore.getState().setShapes([], 'chart');
              useDecorationStore.getState().clearShapeHistory();
              useChatStore.getState().clearThreadsForMode('chart');
              useChartStore.setState({
                hasJSON: false,
                chartTitle: null,
                currentSnapshotId: null,
                originalCloudDimensions: null,
                chartConfig: getDefaultConfigForType(modeState.chartType),
              });
            }
          } else {
            const groupWithDatasets = modeState.groups.find((g) =>
              modeState.chartData.datasets.some((ds: any) => ds.mode === 'grouped' && ds.groupId === g.id)
            );
            if (groupWithDatasets) {
              const groupUpdate = GroupService.setActiveGroup(groupWithDatasets.id, modeState);
              useChartStore.setState({ ...groupUpdate, hasJSON: true });
            } else {
              useDecorationStore.getState().setShapes([], 'chart');
              useDecorationStore.getState().clearShapeHistory();
              useChatStore.getState().clearThreadsForMode('chart');
              useChartStore.setState({
                hasJSON: false,
                activeGroupId: DEFAULT_GROUP.id,
                chartTitle: null,
                currentSnapshotId: null,
                originalCloudDimensions: null,
                chartConfig: getDefaultConfigForType(modeState.chartType),
              });
            }
          }
        }

        const rollbackOptimisticDelete = () => {
          set({
            conversations: prevConversations,
            snapshotCache: prevSnapshotCache,
            lastSyncedAt: prevLastSyncedAt,
          });
          useSnapStateStore.setState({ chartSnaps: prevChartSnaps, snapState: prevSnapState });
          useChartStore.setState({
            ...prevChartSnapshot,
            parkedStandaloneWorkspace: prevParkedStandalone,
          });
          useTemplateWorkspaceStore.setState({
            drafts: prevTplDrafts,
            activeDraftId: prevActiveTplDraftId,
          });
          useChatStore.getState().setBackendConversationId(prevChatBackendId);
          useTemplateStore.setState(prevTemplateSnapshot);
          useFormatGalleryStore.setState(prevGallerySnapshot);
          useDecorationStore.getState().setShapes(prevDecoShapes, prevDecoMode);
        };

        try {
          // Then delete from backend
          const response = await dataService.deleteConversation(id);
          if (response.error) {
            console.error('Failed to delete conversation from backend:', response.error);
            rollbackOptimisticDelete();
          } else {
            console.log('✅ Conversation deleted from backend:', id);
          }
        } catch (error) {
          console.error('Error deleting conversation from backend:', error);
          rollbackOptimisticDelete();
        }
      },
      restoreConversation: async (id, options) => {
        if (!options?.skipModeConfirm && useTemplateStore.getState().showModeChangeConfirm) {
          return;
        }
        const restoreSeq = ++activeRestoreSeq;

        // Try to find conversation in local store first
        let conv = get().conversations.find((c) => c.id === id);

        // Check if we need to fetch from backend:
        // - Not found locally, OR
        // - Found but missing chart data (lazy-loaded lightweight stub from loadConversationsFromBackend)
        const needsFetch = !conv || !conv.snapshot || !conv.snapshot.chartData;

        if (needsFetch) {
          console.log(`Conversation ${conv ? 'incomplete' : 'not found'} locally, fetching from backend...`);
          try {
            // Single API call — getConversation returns chat_messages(*) and chart_snapshots(*)
            // via Supabase relational join, eliminating 3 redundant sequential requests
            const response = await dataService.getConversation(id);
            if (restoreSeq !== activeRestoreSeq) {
              return;
            }
            if (response.data) {
              const convData = response.data;

              // Extract messages from the relational join, sorted by created_at ascending
              const rawMessages = (convData.chat_messages || [])
                .sort((a: any, b: any) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());

              // Extract the current snapshot from the embedded chart_snapshots array
              const currentSnapshot = (convData.chart_snapshots || [])
                .find((s: any) => s.is_current === true) || null;

              // Transform messages to frontend format with proper ChatMessage structure
              const transformedMessages = rawMessages.map((msg: any) => ({
                role: msg.role,
                content: msg.content,
                timestamp: new Date(msg.created_at).getTime(),
                action: msg.action,
                changes: msg.changes,
                // Link chart snapshot if this message has one (cross-reference by chart_snapshot_id)
                chartSnapshot: msg.chart_snapshot_id && convData.chart_snapshots
                  ? (() => {
                      const snap = convData.chart_snapshots.find((s: any) => s.id === msg.chart_snapshot_id);
                      return snap ? {
                        chartType: snap.chart_type,
                        chartData: snap.chart_data,
                        chartConfig: snap.chart_config
                      } : undefined;
                    })()
                  : undefined
              }));

              // Infer chart mode from snapshot if not provided by backend response
              let inferredChartMode: 'single' | 'grouped' = 'single';
              if (currentSnapshot && currentSnapshot.chart_data) {
                const datasets = currentSnapshot.chart_data.datasets || [];
                if (datasets.some((ds: any) => ds.mode === 'grouped')) {
                  inferredChartMode = 'grouped';
                } else if (datasets.some((ds: any) => ds.mode === 'single')) {
                  inferredChartMode = 'single';
                } else if (datasets.length > 1) {
                  inferredChartMode = 'grouped';
                }
              }

              // Transform to frontend format
              conv = {
                id: convData.id,
                title: convData.title,
                messages: transformedMessages,
                snapshot: currentSnapshot ? {
                  id: currentSnapshot.id,
                  chartType: currentSnapshot.chart_type,
                  chartData: currentSnapshot.chart_data,
                  chartConfig: currentSnapshot.chart_config,
                  template_structure: currentSnapshot.template_structure,
                  template_content: currentSnapshot.template_content,
                  is_template_mode: currentSnapshot.is_template_mode
                } : null,
                timestamp: new Date(convData.created_at).getTime(),
                is_template_mode: currentSnapshot?.is_template_mode ?? false,
                chart_mode: conv?.chart_mode ?? inferredChartMode
              };

              // Add to local store for future access
              set((state) => {
                const existingIndex = state.conversations.findIndex(c => c.id === conv?.id);
                if (existingIndex >= 0 && conv) {
                  const newConversations = [...state.conversations];
                  newConversations[existingIndex] = conv;
                  return { conversations: newConversations };
                }
                return {
                  conversations: [conv!, ...state.conversations].slice(0, 50)
                };
              });
            }
          } catch (error) {
            console.error('Failed to fetch conversation from backend:', error);
            return;
          }
        }

        if (restoreSeq !== activeRestoreSeq) {
          return;
        }

        if (!conv) {
          console.error('Conversation not found:', id);
          return;
        }

        if (!options?.skipModeConfirm && useTemplateStore.getState().showModeChangeConfirm) {
          return;
        }

        const resolvedConv = conv;
        const snapshotChartConfig = resolvedConv.snapshot?.chartConfig as any;
        const isTemplateTarget = Boolean(
          resolvedConv.snapshot &&
          (snapshotChartConfig?.formatData ||
            resolvedConv.snapshot.template_structure ||
            resolvedConv.snapshot.is_template_mode)
        );

        const applyRestore = () => {
          // Close any open galleries so restored conversation is immediately visible
          try {
            useChartStyleStore.getState().closeGallery();
            useFormatGalleryStore.getState().closeGallery();
          } catch (e) {}

          const chatStore = useChatStore.getState();

          if (resolvedConv.snapshot && resolvedConv.snapshot.chartData) {
            const templateStore = useTemplateStore.getState();
            const snapshotId = resolvedConv.snapshot.id;
            const targetChartMode: 'single' | 'grouped' =
              resolvedConv.chart_mode || ((resolvedConv.snapshot.chartData?.datasets?.length || 0) > 1 ? 'grouped' : 'single');

            // ═══ PATH A: Restoring a Saved Template Graphic (Strictly Isolated to Template Workspace) ═══
            if (isTemplateTarget) {
              // Ensure we switch to template mode FIRST (parks standalone Chart Mode & its chat thread cleanly)
              if (templateStore.editorMode !== 'template') {
                templateStore.performEditorModeChange('template');
              }

              const chartConfig = resolvedConv.snapshot?.chartConfig as any;
              const templateStructure = resolvedConv.snapshot?.template_structure as any;
              const savedDecorations = chartConfig?.decorationShapes || templateStructure?.decorations || [];

              const isFormatSkeleton = !!templateStructure && (
                templateStructure.isFormatReference === true ||
                (Array.isArray(templateStructure.zones) && !Array.isArray(templateStructure.textAreas))
              );
              const formatData = chartConfig?.formatData || (isFormatSkeleton && templateStructure?.formatId
                ? { formatId: templateStructure.formatId }
                : null);

              if (formatData?.formatId) {
                const { formatId: rawFormatId, contentPackage, contextualImageUrl, formatSnapshot } = formatData;
                const normalizedFormatId = stripUnsavedFormatPrefix(rawFormatId) || rawFormatId;
                const store = useFormatGalleryStore.getState();

                let baseSnapshot: any = (formatSnapshot?.skeleton ? formatSnapshot : null)
                  || findFormatInCatalog(rawFormatId, store.formats, store.userFormats, store.unsavedTemplates)
                  || null;
                if (!baseSnapshot && Array.isArray(templateStructure?.zones)) {
                  const { formatId: _fid, isFormatReference: _ref, ...skeleton } = templateStructure;
                  baseSnapshot = {
                    id: normalizedFormatId,
                    name: resolvedConv.title || 'Saved Template',
                    description: null,
                    skeleton,
                    dimensions: skeleton.dimensions || { width: 800, height: 600, aspect: '4:3', label: 'Default' },
                    tags: [],
                    thumbnail_url: null,
                    user_id: null,
                    is_official: false,
                    is_public: false,
                  };
                }
                const restoredSnapshot = baseSnapshot ? JSON.parse(JSON.stringify(baseSnapshot)) : null;
                if (restoredSnapshot) {
                  restoredSnapshot.id = normalizedFormatId;
                  if (restoredSnapshot.skeleton) {
                    restoredSnapshot.skeleton.decorations = JSON.parse(JSON.stringify(savedDecorations));
                  }
                }

                const tplWorkspace = useTemplateWorkspaceStore.getState();
                const restoredDraft = tplWorkspace.upsertDraftFromCloudRestore({
                  title: resolvedConv.title || restoredSnapshot?.name || 'Saved Template',
                  kind: targetChartMode,
                  chartType: resolvedConv.snapshot.chartType || 'bar',
                  chartData: resolvedConv.snapshot.chartData,
                  chartConfig: resolvedConv.snapshot.chartConfig as any,
                  uniformityMode: (chartConfig?.visualSettings?.uniformityMode as any) || 'uniform',
                  formatId: normalizedFormatId,
                  customSnapshot: restoredSnapshot,
                  contentPackage: contentPackage ? JSON.parse(JSON.stringify(contentPackage)) : null,
                  zoneOverrides: contentPackage?.zoneOverrides ? { ...contentPackage.zoneOverrides } : {},
                  contextualImageUrl: contextualImageUrl || null,
                  decorations: JSON.parse(JSON.stringify(savedDecorations)),
                  cloudConversationId: resolvedConv.id,
                  cloudSnapshotId: snapshotId || null,
                });

                tplWorkspace.mountActiveDraftToLiveCanvas({ preservePreselectedFormat: false });

                // Fallback fetch if format snapshot wasn't in local catalog yet
                if (!restoredSnapshot && restoredDraft) {
                  dataService.getFormat(normalizedFormatId).then((res) => {
                    if (restoreSeq !== activeRestoreSeq) return;
                    if (res.data?.skeleton) {
                      const fetched = JSON.parse(JSON.stringify(res.data));
                      fetched.id = normalizedFormatId;
                      fetched.skeleton.decorations = JSON.parse(JSON.stringify(savedDecorations));
                      useFormatGalleryStore.setState({ selectedFormatSnapshot: fetched });
                      useTemplateWorkspaceStore.getState().flushLiveCanvasToActiveDraft();
                    }
                  }).catch((err) => {
                    console.error('Failed to fetch saved template layout:', err);
                  });
                }

                useTemplateStore.setState({
                  editorMode: 'template',
                  generateMode: 'format',
                  templateSavedToCloud: true,
                });
                useChatStore.getState().loadConversationThread(
                  'template',
                  restoredDraft?.id || null,
                  {
                    messages: resolvedConv.messages,
                    conversationId: resolvedConv.id,
                    backendConversationId: resolvedConv.id,
                    chartSnapshot: {
                      chartType: resolvedConv.snapshot.chartType,
                      chartData: resolvedConv.snapshot.chartData,
                      chartConfig: resolvedConv.snapshot.chartConfig,
                    },
                  }
                );

                const snapStore = useSnapStateStore.getState();
                if (snapStore.chartSnaps[resolvedConv.id]) {
                  snapStore.setSnapState(snapStore.chartSnaps[resolvedConv.id]);
                } else {
                  snapStore.captureFromSnapshot(resolvedConv.snapshot, 'cloud', resolvedConv.id, {
                    chartMode: targetChartMode,
                    title: resolvedConv.title,
                    formatData,
                    editorMode: 'template',
                    generateMode: 'format',
                  });
                }

                options?.onRestored?.();
                return;
              }

              // Legacy non-format template fallback
              if (resolvedConv.snapshot?.template_structure && !isFormatSkeleton) {
                const cloudTemplate = {
                  ...resolvedConv.snapshot.template_structure,
                  decorations: JSON.parse(JSON.stringify(savedDecorations)),
                  id: 'current-cloud-template',
                  name: 'Current Cloud Template',
                  description: 'Original template structure from backend snapshot',
                  isCustom: false,
                  isCloudTemplate: true,
                };
                if (resolvedConv.snapshot.template_content && Array.isArray(resolvedConv.snapshot.template_structure.textAreas)) {
                  const template = resolvedConv.snapshot.template_structure;
                  const content = resolvedConv.snapshot.template_content;
                  cloudTemplate.textAreas = template.textAreas.map((area: any) => {
                    const areaContent = content[area.type];
                    if (areaContent !== undefined) {
                      if (Array.isArray(areaContent)) {
                        const sameTypeAreas = template.textAreas.filter((ta: any) => ta.type === area.type);
                        const index = sameTypeAreas.indexOf(area);
                        return { ...area, content: areaContent[index] || areaContent[0] || area.content };
                      }
                      return { ...area, content: areaContent };
                    }
                    return area;
                  });
                }
                templateStore.setOriginalCloudTemplateContent(cloudTemplate);
                templateStore.setCurrentTemplate(cloudTemplate);
                templateStore.setTemplateSavedToCloud(true);
                templateStore.clearUnusedContents();
                useChartStore.getState().enterTemplateWorkspace(
                  {
                    kind: targetChartMode,
                    chartType: resolvedConv.snapshot.chartType || 'bar',
                    uniformityMode: 'uniform',
                    chartData: resolvedConv.snapshot.chartData,
                    chartConfig: resolvedConv.snapshot.chartConfig as any,
                  },
                  resolvedConv.title,
                  snapshotId || null,
                  null
                );
                const decoStore = useDecorationStore.getState();
                decoStore.setActiveMode('template');
                decoStore.setShapes(JSON.parse(JSON.stringify(savedDecorations)), 'template');
                decoStore.clearShapeHistory();
                useChatStore.getState().loadConversationThread('template', null, {
                  messages: resolvedConv.messages,
                  conversationId: resolvedConv.id,
                  backendConversationId: resolvedConv.id,
                  chartSnapshot: {
                    chartType: resolvedConv.snapshot.chartType,
                    chartData: resolvedConv.snapshot.chartData,
                    chartConfig: resolvedConv.snapshot.chartConfig,
                  },
                });
                options?.onRestored?.();
                return;
              }
            }

            // ═══ PATH B: Restoring a Standalone Chart (Strictly Isolated to Chart Mode) ═══
            if (templateStore.editorMode !== 'chart') {
              templateStore.performEditorModeChange('chart');
            }
            const chartStore = useChartStore.getState();

            const restoreDecorationsAndDims = () => {
              const chartConfig = resolvedConv.snapshot?.chartConfig as any;
              const decorationsToLoad = chartConfig?.decorationShapes || [];
              const decoStore = useDecorationStore.getState();
              decoStore.setActiveMode('chart');
              decoStore.setShapes(JSON.parse(JSON.stringify(decorationsToLoad)), 'chart');
              decoStore.clearShapeHistory();

              if (chartConfig) {
                const width = chartConfig.width ? String(chartConfig.width) : '800';
                const height = chartConfig.height ? String(chartConfig.height) : '600';

                chartStore.setOriginalCloudDimensions({
                  width: width.includes('px') ? width : (width.includes('%') ? width : `${width}px`),
                  height: height.includes('px') ? height : (height.includes('%') ? height : `${height}px`)
                });
              }
            };

            if (chartStore.chartMode !== targetChartMode) {
              chartStore.setChartMode(targetChartMode);
            }

            const currentStore = useChartStore.getState();

            // 2. Check if this cloud chart is already loaded in Chart Mode workspace
            let existingDatasetIndex = -1;
            let existingGroupId: string | null = null;

            if (targetChartMode === 'single' && currentStore.chartData?.datasets) {
              existingDatasetIndex = currentStore.chartData.datasets.findIndex(
                (ds: any) => ds.sourceId === resolvedConv.id
              );
            } else if (targetChartMode === 'grouped' && currentStore.groups) {
              const matchingGroup = currentStore.groups.find(
                (g: any) => g.sourceId === resolvedConv.id || g.id === resolvedConv.id
              );
              if (matchingGroup) {
                existingGroupId = matchingGroup.id;
              }
            }

            const isAlreadyActive = chatStore.backendConversationId === resolvedConv.id;
            if (existingDatasetIndex === -1 && existingGroupId === null && isAlreadyActive) {
              if (targetChartMode === 'single') {
                existingDatasetIndex = currentStore.activeDatasetIndex;
              } else {
                existingGroupId = currentStore.activeGroupId;
              }
            }

            const isExistingInWorkspace = existingDatasetIndex !== -1 || existingGroupId !== null;

            if (isExistingInWorkspace) {
              if (existingDatasetIndex !== -1) {
                if (existingDatasetIndex !== currentStore.activeDatasetIndex) {
                  currentStore.setActiveDatasetIndex(existingDatasetIndex);
                }
                const snapDs = resolvedConv.snapshot.chartData?.datasets?.[0];
                if (snapDs) {
                  const refreshedDatasets = currentStore.chartData.datasets.map((ds: any, idx: number) => {
                    if (idx === existingDatasetIndex) {
                      return {
                        ...ds,
                        ...snapDs,
                        sourceId: resolvedConv.id,
                        sourceSnapshotId: snapshotId || ds.sourceSnapshotId,
                        sourceTitle: resolvedConv.title,
                        chartConfig: resolvedConv.snapshot!.chartConfig ? JSON.parse(JSON.stringify(resolvedConv.snapshot!.chartConfig)) : ds.chartConfig,
                        sliceLabels: resolvedConv.snapshot!.chartData?.labels ? [...resolvedConv.snapshot!.chartData.labels] : ds.sliceLabels
                      };
                    }
                    return ds;
                  });
                  const updatedChartData = {
                    ...currentStore.chartData,
                    labels: resolvedConv.snapshot.chartData?.labels ? [...resolvedConv.snapshot.chartData.labels] : currentStore.chartData.labels,
                    datasets: refreshedDatasets
                  };
                  useChartStore.setState({
                    chartData: updatedChartData,
                    chartConfig: resolvedConv.snapshot.chartConfig ? JSON.parse(JSON.stringify(resolvedConv.snapshot.chartConfig)) : currentStore.chartConfig,
                    chartType: resolvedConv.snapshot.chartType || currentStore.chartType,
                    chartTitle: resolvedConv.title || currentStore.chartTitle,
                    singleModeData: currentStore.chartMode === 'single' ? updatedChartData : currentStore.singleModeData
                  });
                }
              } else if (existingGroupId) {
                if (existingGroupId !== currentStore.activeGroupId) {
                  currentStore.setActiveGroupId(existingGroupId);
                }

                const snapDatasets = resolvedConv.snapshot.chartData?.datasets || [];
                let updatedDatasets = [...currentStore.chartData.datasets];
                if (snapDatasets.length > 0) {
                  updatedDatasets = updatedDatasets.filter((ds: any) =>
                    !(ds.groupId === existingGroupId || (!ds.groupId && existingGroupId === 'default'))
                  );
                  const groupSnapDatasets = snapDatasets.map((ds: any) => ({
                    ...ds,
                    groupId: existingGroupId,
                    sourceId: resolvedConv.id,
                    sourceSnapshotId: snapshotId || ds.sourceSnapshotId,
                    sourceTitle: resolvedConv.title
                  }));
                  updatedDatasets = [...updatedDatasets, ...groupSnapDatasets];
                }

                const updatedGroups = (currentStore.groups || []).map((g: any) =>
                  g.id === existingGroupId
                    ? {
                        ...g,
                        name: resolvedConv.title || g.name,
                        sourceId: resolvedConv.id,
                        sourceSnapshotId: snapshotId || g.sourceSnapshotId,
                        sourceTitle: resolvedConv.title,
                        chartConfig: resolvedConv.snapshot!.chartConfig ? JSON.parse(JSON.stringify(resolvedConv.snapshot!.chartConfig)) : g.chartConfig
                      }
                    : g
                );

                const updatedChartData = {
                  ...currentStore.chartData,
                  labels: resolvedConv.snapshot.chartData?.labels || currentStore.chartData.labels,
                  datasets: updatedDatasets
                };

                useChartStore.setState({
                  chartData: updatedChartData,
                  groupedModeData: updatedChartData,
                  groups: updatedGroups,
                  chartConfig: resolvedConv.snapshot.chartConfig ? JSON.parse(JSON.stringify(resolvedConv.snapshot.chartConfig)) : currentStore.chartConfig,
                  chartType: resolvedConv.snapshot.chartType || currentStore.chartType,
                  chartTitle: resolvedConv.title || currentStore.chartTitle
                });
              }

              if (snapshotId) {
                currentStore.setCurrentSnapshotId(snapshotId);
              }
              currentStore.setHasJSON(true);
              try { (useChartStore as any).temporal?.getState()?.clear(); } catch (e) {}

              useChatStore.getState().loadConversationThread(
                'chart',
                `chart:cloud:${resolvedConv.id}`,
                {
                  messages: resolvedConv.messages,
                  conversationId: resolvedConv.id,
                  backendConversationId: resolvedConv.id,
                  chartSnapshot: {
                    chartType: resolvedConv.snapshot.chartType,
                    chartData: resolvedConv.snapshot.chartData,
                    chartConfig: resolvedConv.snapshot.chartConfig,
                  },
                }
              );

              restoreDecorationsAndDims();

              const snapStore = useSnapStateStore.getState();
              if (snapStore.chartSnaps[resolvedConv.id]) {
                snapStore.setSnapState(snapStore.chartSnaps[resolvedConv.id]);
              } else {
                snapStore.captureFromSnapshot(resolvedConv.snapshot, 'cloud', resolvedConv.id, {
                  chartMode: targetChartMode,
                  title: resolvedConv.title,
                });
              }

              options?.onRestored?.();
              return;
            }

            // 3. Not in Chart Mode workspace yet: append/load into Chart Mode
            const datasets = currentStore.chartData?.datasets || [];
            const isStarterSample = datasets.length <= 1 && !currentStore.hasJSON && (!datasets[0]?.sourceId || datasets[0]?.label === 'Sample Dataset');

            currentStore.setFullChart({
              ...resolvedConv.snapshot,
              id: snapshotId || undefined,
              name: resolvedConv.title,
              conversationId: resolvedConv.id,
              replaceMode: isStarterSample
            });
            currentStore.setHasJSON(true);
            if (snapshotId) {
              currentStore.setCurrentSnapshotId(snapshotId);
            }
            try { (useChartStore as any).temporal?.getState()?.clear(); } catch (e) {}

            useChatStore.getState().loadConversationThread(
              'chart',
              `chart:cloud:${resolvedConv.id}`,
              {
                messages: resolvedConv.messages,
                conversationId: resolvedConv.id,
                backendConversationId: resolvedConv.id,
                chartSnapshot: {
                  chartType: resolvedConv.snapshot.chartType,
                  chartData: resolvedConv.snapshot.chartData,
                  chartConfig: resolvedConv.snapshot.chartConfig,
                },
              }
            );

            restoreDecorationsAndDims();

            useSnapStateStore.getState().captureFromSnapshot(resolvedConv.snapshot, 'cloud', resolvedConv.id, {
              chartMode: targetChartMode,
              title: resolvedConv.title,
              dimensions: resolvedConv.snapshot.chartConfig ? {
                width: (resolvedConv.snapshot.chartConfig as any).width,
                height: (resolvedConv.snapshot.chartConfig as any).height,
              } : null,
            });
          } else {
            try { (useChartStore as any).temporal?.getState()?.clear(); } catch (e) {}
            const activeMode: 'chart' | 'template' =
              useTemplateStore.getState().editorMode === 'template' ? 'template' : 'chart';
            useChatStore.getState().loadConversationThread(
              activeMode,
              activeMode === 'template' ? null : `chart:cloud:${resolvedConv.id}`,
              {
                messages: resolvedConv.messages,
                conversationId: resolvedConv.id,
                backendConversationId: resolvedConv.id,
                chartSnapshot: null,
              }
            );
          }

          options?.onRestored?.();
        };

        applyRestore();
      },
      clearAllConversations: async () => {
        try {
          // First, try to delete all conversations from backend
          const response = await dataService.deleteAllConversations();
          if (response.error) {
            console.error('Failed to delete all conversations from backend:', response.error);
            // Still clear local state even if backend fails
          } else {
            console.log('✅ All conversations deleted from backend');
          }
        } catch (error) {
          console.error('Error deleting all conversations from backend:', error);
          // Still clear local state even if backend fails
        }

        // Clear local state
        set({ conversations: [], snapshotCache: {}, lastSyncedAt: null });
      },
      updateConversation: (id, updates) => {
        set({
          conversations: get().conversations.map(conv =>
            conv.id === id ? { ...conv, ...updates } : conv
          )
        });
      },
      setCachedSnapshot: (conversationId, snapshot) => {
        if (!conversationId || !snapshot) return;
        set((prev) => ({
          snapshotCache: {
            ...prev.snapshotCache,
            [conversationId]: snapshot,
          },
        }));
      },
      loadConversationsFromBackend: async (forceRefresh = false, options) => {
        const now = Date.now();
        const state = get();
        // Skip duplicate network requests during fast route navigation if data is fresh within 60s
        if (!forceRefresh && state.lastSyncedAt && (now - state.lastSyncedAt < 60_000) && state.conversations.length > 0) {
          return;
        }

        const shouldClearSnapshotCache = options?.clearSnapshotCache === true;
        set({
          loading: state.conversations.length === 0,
          ...(shouldClearSnapshotCache ? { snapshotCache: {} } : {}),
        });
        try {
          const response = await dataService.getConversations(50, forceRefresh);

          // Check if there was an error in the response
          if (response.error) {
            console.warn('Failed to load conversations from backend:', response.error);
            set({ loading: false, conversations: [], lastSyncedAt: null });
            return;
          }

          if (response.data && response.data.length > 0) {
            // Transform to lightweight frontend format, preserving any snapshot data already loaded in memory
            const existingMap = new Map(get().conversations.map(c => [c.id, c]));

            const lightweightConversations: Conversation[] = response.data.map((conv: any) => {
              const existing = existingMap.get(conv.id);
              return {
                id: conv.id,
                title: conv.title,
                messages: existing?.messages || [],
                snapshot: existing?.snapshot?.chartData
                  ? existing.snapshot
                  : (conv.current_chart_type ? {
                      chartType: conv.current_chart_type,
                      id: existing?.snapshot?.id || '',
                      conversationId: conv.id,
                      chartData: null,
                      chartConfig: null
                    } as any : null),
                timestamp: new Date(conv.created_at).getTime(),
                is_template_mode: conv.is_template_mode || false,
                chart_mode: conv.chart_mode || 'single',
                width: conv.width || undefined,
                height: conv.height || undefined
              };
            });

            // Prune snapshotCache entries for conversations that no longer exist, while preserving valid cached snapshots
            const validIds = new Set(lightweightConversations.map(c => c.id));
            const currentCache = get().snapshotCache;
            const prunedCache: Record<string, ChartSnapshot> = {};
            for (const [cid, snap] of Object.entries(currentCache)) {
              if (validIds.has(cid)) {
                prunedCache[cid] = snap;
              }
            }

            set({
              conversations: lightweightConversations,
              snapshotCache: prunedCache,
              loading: false,
              lastSyncedAt: Date.now()
            });
            console.log(`✅ Loaded ${lightweightConversations.length} conversations from backend`);
          } else {
            set({ conversations: [], snapshotCache: {}, loading: false, lastSyncedAt: Date.now() });
            console.log('No conversations found in backend');
          }
        } catch (error) {
          console.error('Failed to load conversations from backend:', error);
          // Set empty conversations array on error to prevent UI issues
          set({ loading: false, conversations: [], lastSyncedAt: null });
        }
      },
      hydrateSnapshots: async (conversationIds: string[]) => {
        const state = get();
        const convMap = new Map(state.conversations.map((c) => [c.id, c]));
        const missingIds = [...new Set(conversationIds)].filter((id) => {
          if (!id) return false;
          if (state.snapshotCache[id]?.chartData) return false;
          const conv = convMap.get(id);
          if (conv?.snapshot?.chartData) return false;
          return true;
        });

        if (missingIds.length === 0) return;

        // Fetch in chunks of 24 (matching backend cap)
        for (let i = 0; i < missingIds.length; i += 24) {
          const chunk = missingIds.slice(i, i + 24);
          const response = await dataService.getBatchCurrentSnapshots(chunk);
          if (response.error || !response.data?.snapshots) {
            continue;
          }

          const rawSnapshots = response.data.snapshots;
          const mappedEntries: Record<string, ChartSnapshot> = {};
          Object.entries(rawSnapshots).forEach(([convId, raw]) => {
            if (!raw) return;
            mappedEntries[convId] = {
              id: raw.id,
              chartType: raw.chart_type,
              chartData: raw.chart_data,
              chartConfig: raw.chart_config,
              is_template_mode: raw.is_template_mode || false,
              template_structure: raw.template_structure,
              template_content: raw.template_content,
            };
          });

          if (Object.keys(mappedEntries).length > 0) {
            set((prev) => ({
              snapshotCache: {
                ...prev.snapshotCache,
                ...mappedEntries,
              },
            }));
          }
        }
      },
    }),
    {
      name: (() => {
        // Get current user ID for user-specific storage
        if (typeof window !== 'undefined') {
          const userId = localStorage.getItem('user-id') || 'anonymous';
          return `chat-history-${userId}`;
        }
        return "chat-history-anonymous";
      })(),
      // Use expiring storage - auto-updates timestamp on save, expires after 12 hours
      storage: typeof window !== 'undefined' ? createExpiringStorage('chat-history') : undefined,
      version: 1,
      migrate: (persistedState: any, version: number) => {
        if (version === 0) {
          return {
            conversations: persistedState.conversations || [],
          };
        }
        return persistedState;
      },
      partialize: (state) => ({ conversations: state.conversations }),
    }
  )
);
