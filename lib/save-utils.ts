/**
 * Shared Save Utility
 * 
 * Consolidates chart saving logic used across AI Chat page, editor page, 
 * and config panel to ensure consistent behavior.
 */

import { dataService } from './data-service';
import { useChartStore, prepareChartDataForSave } from './chart-store';
import { useChatStore } from './chat-store';
import { useTemplateStore } from './template-store';
import { useHistoryStore } from './history-store';
import { clearCurrentChart } from './storage-utils';
import { toast } from 'sonner';
import { DatasetService } from './services/dataset-service';
import { GroupService } from './services/group-service';
import { useFormatGalleryStore, stripUnsavedFormatPrefix, findFormatInCatalog } from './stores/format-gallery-store';
import { useTemplateWorkspaceStore } from './stores/template-workspace-store';
import { useDecorationStore } from './stores/decoration-store';
import { decorationFileRegistry } from './stores/decoration-file-registry';
import { resolveActiveCloudConversationId } from './hooks/use-chart-rename';

export interface SaveChartOptions {
    /** Custom chart name (used for new saves or renaming) */
    chartName?: string;
    /** User object - required for saving */
    user: { id: string } | null;
    /** Callback when save starts (for loading states) */
    onSaveStart?: () => void;
    /** Callback when save completes */
    onSaveComplete?: (result: SaveChartResult) => void;
}

export interface SaveChartResult {
    success: boolean;
    conversationId?: string;
    snapshotId?: string;
    isUpdate: boolean;
    error?: string;
    code?: string;
}

/**
 * Normalizes chart config before saving to backend.
 * Converts dynamicDimension to manualDimensions and cleans up conflicting flags.
 */
function normalizeChartConfig(chartConfig: any): any {
    const config = { ...chartConfig };

    // If dynamicDimension is active, convert it to manualDimensions
    if (config.dynamicDimension === true) {
        config.manualDimensions = true;
        config.responsive = false;
        delete config.dynamicDimension;

        // Ensure width and height are preserved
        if (!config.width) config.width = '800px';
        if (!config.height) config.height = '600px';
    } else {
        // Clean up - ensure only responsive OR manualDimensions is set
        delete config.dynamicDimension;

        if (config.responsive === true) {
            config.manualDimensions = false;
        } else if (config.manualDimensions === true) {
            config.responsive = false;
        }
    }

    return config;
}

function fileToBase64(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}

/**
 * Main save function - consolidated logic for saving charts to backend.
 * Used by chart-layout.tsx, editor/page.tsx, and config-panel.tsx.
 */
export async function saveChartToCloud(options: SaveChartOptions): Promise<SaveChartResult> {
    const { chartName, user, onSaveStart, onSaveComplete } = options;

    // Validation
    if (!user) {
        const result: SaveChartResult = {
            success: false,
            isUpdate: false,
            error: 'Please sign in to save charts'
        };
        toast.error(result.error);
        onSaveComplete?.(result);
        return result;
    }

    const editorMode = useTemplateStore.getState().editorMode;
    if (editorMode === 'template') {
        useTemplateWorkspaceStore.getState().flushLiveCanvasToActiveDraft();
    }

    const store = useChartStore.getState();
    const { hasJSON, chartType, chartData, chartMode, activeDatasetIndex, activeGroupId, groups } = store;
    const activeConfig = store.getActiveChartConfig();
    const activeDraft = editorMode === 'template' ? useTemplateWorkspaceStore.getState().getActiveDraft() : null;

    if (editorMode === 'template' && !activeDraft) {
        const result: SaveChartResult = {
            success: false,
            isUpdate: false,
            error: 'No template draft to save'
        };
        toast.error(result.error);
        onSaveComplete?.(result);
        return result;
    }

    if (!hasJSON) {
        const result: SaveChartResult = {
            success: false,
            isUpdate: false,
            error: 'No chart to save'
        };
        toast.error(result.error);
        onSaveComplete?.(result);
        return result;
    }

    onSaveStart?.();

    try {
        const chatMessages = useChatStore.getState().messages;
        const existingBackendId =
            editorMode === 'template'
                ? (activeDraft?.cloudConversationId || null)
                : resolveActiveCloudConversationId(store, useChatStore.getState().backendConversationId);

        let conversationId: string;
        let isUpdate = false;

        // Check if this chart is already saved to backend
        if (existingBackendId) {
            conversationId = existingBackendId;
            isUpdate = true;

            // Update conversation title if name changed
            if (chartName) {
                await dataService.updateConversation(existingBackendId, { title: chartName });
                useHistoryStore.getState().updateConversation(existingBackendId, { title: chartName });
            }
        } else {
            // Create new conversation
            const conversationTitle = chartName || `Chart saved on ${new Date().toLocaleDateString()}`;

            const response = await dataService.createConversation(
                conversationTitle,
                'Chart saved from editor'
            );

            if (response.error || !response.data) {
                const isLimitError = response.code === 'CLOUD_SAVE_LIMIT_REACHED' || response.error?.toLowerCase().includes('limit');
                const errorMessage = isLimitError
                    ? `Cloud save limit reached. Purchase a Cloud Credits pack or delete existing charts in your Board.`
                    : (response.error || 'Failed to create conversation');

                const result: SaveChartResult = {
                    success: false,
                    isUpdate: false,
                    error: errorMessage,
                    code: response.code
                };
                if (isLimitError) {
                    toast.error(errorMessage, {
                        duration: 8000,
                        action: {
                            label: 'Buy Credits',
                            onClick: () => {
                                if (typeof window !== 'undefined') {
                                    window.location.href = '/pricing';
                                }
                            }
                        }
                    });
                } else {
                    toast.error(errorMessage);
                }
                onSaveComplete?.(result);
                return result;
            }

            conversationId = response.data.id;
            useChatStore.getState().setBackendConversationId(conversationId);
        }

        // Normalize config using the active configuration (dataset/group specific)
        const normalizedConfig = normalizeChartConfig(activeConfig);

        const decoState = useDecorationStore.getState();

        // Process and upload any decoration images loaded via blob/data URLs in parallel
        const decorationShapes = editorMode === 'template' ? decoState.templateShapes : decoState.chartShapes;
        const updatedShapes = [...decorationShapes];

        const pendingUploads: Array<{ index: number; shape: typeof updatedShapes[number] }> = [];
        for (let i = 0; i < updatedShapes.length; i++) {
            const shape = updatedShapes[i];
            if (shape.type === 'deco-image' && shape.imageUrl && (shape.imageUrl.startsWith('blob:') || shape.imageUrl.startsWith('data:'))) {
                pendingUploads.push({ index: i, shape });
            }
        }

        const uploadedShapeUpdates: Array<{ shapeId: string; originalUrl: string; publicUrl: string }> = [];
        if (pendingUploads.length > 0) {
            await Promise.all(
                pendingUploads.map(async ({ index, shape }) => {
                    const originalUrl = shape.imageUrl!;
                    let file = decorationFileRegistry.get(originalUrl);

                    // Handle data: URLs (e.g., pasted images) - convert to File for upload
                    if (!file && originalUrl.startsWith('data:')) {
                        const response = await fetch(originalUrl);
                        const blob = await response.blob();
                        file = new File([blob], `decoration-${shape.id}.png`, { type: blob.type });
                    }

                    if (!file) return;

                    const base64 = await fileToBase64(file);
                    const res = await dataService.uploadImage(base64, file.name);
                    if (res.data?.publicUrl) {
                        const updatedShape = {
                            ...shape,
                            imageUrl: res.data.publicUrl
                        };
                        updatedShapes[index] = updatedShape;

                        // Defer store replacement & blob revocation until cloud save succeeds
                        uploadedShapeUpdates.push({
                            shapeId: shape.id,
                            originalUrl,
                            publicUrl: res.data.publicUrl,
                        });
                    } else {
                        throw new Error(res.error || 'Failed to upload decoration image');
                    }
                })
            );
        }

        // Inject decorations into config unconditionally (including [] when deleted) so cloud & stores stay in sync
        normalizedConfig.decorationShapes = updatedShapes;

        if (editorMode === 'template') {
            const templateStore = useTemplateStore.getState();
            if (templateStore.currentTemplate) {
                const updatedTemplate = {
                    ...templateStore.currentTemplate,
                    decorations: updatedShapes
                };
                useTemplateStore.setState({
                    currentTemplate: updatedTemplate,
                    templateInBackground: updatedTemplate
                });
            }
        } else {
            const chartStore = useChartStore.getState();
            const temporal = useChartStore.temporal?.getState();
            if (temporal) temporal.pause();

            try {
                if (chartMode === 'single') {
                    const activeDs = chartStore.chartData.datasets[activeDatasetIndex];
                    if (activeDs) {
                        const newDatasets = chartStore.chartData.datasets.map((ds, i) =>
                            i === activeDatasetIndex ? { ...ds, chartConfig: { ...(ds.chartConfig || {}), decorationShapes: updatedShapes } } : ds
                        );
                        const newChartData = { ...chartStore.chartData, datasets: newDatasets };
                        useChartStore.setState({
                            chartConfig: { ...(chartStore.chartConfig || {}), decorationShapes: updatedShapes },
                            chartData: newChartData,
                            singleModeData: newChartData
                        });
                    }
                } else if (chartMode === 'grouped') {
                    const newGroups = chartStore.groups.map(g =>
                        g.id === activeGroupId ? { ...g, chartConfig: { ...(g.chartConfig || {}), decorationShapes: updatedShapes } } : g
                    );
                    const newDatasets = (chartStore.chartData.datasets || []).map((ds: any) =>
                        (ds.groupId === activeGroupId || (!ds.groupId && activeGroupId === 'default'))
                            ? { ...ds, chartConfig: { ...(ds.chartConfig || {}), decorationShapes: updatedShapes } }
                            : ds
                    );
                    const newChartData = { ...chartStore.chartData, datasets: newDatasets };
                    useChartStore.setState({
                        chartConfig: { ...(chartStore.chartConfig || {}), decorationShapes: updatedShapes },
                        groups: newGroups,
                        chartData: newChartData,
                        groupedModeData: newChartData
                    });
                }
            } finally {
                if (temporal) temporal.resume();
            }
        }

        // Template / Blueprint layout persistence
        let templateStructure: any = null;
        let templateContent: any = null;

        const { selectedFormatId, contentPackage, contextualImageUrl } = useFormatGalleryStore.getState();
        
        // When in template mode with an active blueprint layout selected
        const isActiveTemplateMode = editorMode === 'template' && !!selectedFormatId;
        
        if (isActiveTemplateMode) {
            const formatStore = useFormatGalleryStore.getState();
            const cleanFormatId = stripUnsavedFormatPrefix(selectedFormatId) || selectedFormatId;
            const snapshotToSave =
                formatStore.selectedFormatSnapshot ||
                findFormatInCatalog(selectedFormatId, formatStore.formats, formatStore.userFormats, formatStore.unsavedTemplates) ||
                null;
            const snapshotWithDecos = snapshotToSave ? JSON.parse(JSON.stringify(snapshotToSave)) : null;
            if (snapshotWithDecos?.skeleton) {
                snapshotWithDecos.skeleton.decorations = updatedShapes;
            }
            if (snapshotWithDecos && formatStore.selectedFormatSnapshot?.id === selectedFormatId) {
                useFormatGalleryStore.setState({ selectedFormatSnapshot: snapshotWithDecos });
            }

            const persistedSnapshot = snapshotWithDecos
                ? { ...snapshotWithDecos, id: cleanFormatId }
                : null;

            normalizedConfig.formatData = {
                formatId: cleanFormatId,
                contentPackage,
                contextualImageUrl,
                formatSnapshot: persistedSnapshot
            };
            
            // Pass blueprint layout to templateStructure so database `is_template_mode = true`
            templateStructure = persistedSnapshot?.skeleton ? {
                ...persistedSnapshot.skeleton,
                formatId: cleanFormatId,
                isFormatReference: true
            } : {
                isFormatReference: true,
                formatId: cleanFormatId
            };

            // Inject current decorations unconditionally into templateStructure
            templateStructure.decorations = updatedShapes;
        } else {
            // Chart-only mode — strip any leftover formatData
            delete normalizedConfig.formatData;
        }

        // Get current snapshot ID for updates
        const { currentSnapshotId, setCurrentSnapshotId } = useChartStore.getState();

        // Fetch snapshot ID if updating but don't have it in memory
        let snapshotIdForUpdate: string | undefined =
            (editorMode === 'template' ? activeDraft?.cloudSnapshotId : currentSnapshotId) || undefined;
        if (!snapshotIdForUpdate && isUpdate) {
            try {
                const currentSnapshot = await dataService.getCurrentChartSnapshot(conversationId);
                if (currentSnapshot.data?.id) {
                    snapshotIdForUpdate = currentSnapshot.data.id;
                    setCurrentSnapshotId(snapshotIdForUpdate || null);
                }
            } catch {
                // If this fails, we'll fall back to creating a new snapshot
            }
        }

        // Prepare chart data with updated metadata from fresh store state
        const savedTitle = chartName || `Chart saved on ${new Date().toLocaleDateString()}`;
        const latestChartData = useChartStore.getState().chartData;
        const chartDataToSave = prepareChartDataForSave(
            latestChartData, chartMode, activeDatasetIndex, activeGroupId, savedTitle, conversationId, !isUpdate
        );
        if (editorMode !== 'template' && Array.isArray(chartDataToSave?.datasets)) {
            chartDataToSave.datasets = chartDataToSave.datasets.map((ds: any) => ({
                ...ds,
                chartConfig: { ...(ds.chartConfig || {}), decorationShapes: updatedShapes }
            }));
        }

        // Save chart snapshot
        const snapshotResult = await dataService.saveChartSnapshot(
            conversationId,
            chartType,
            chartDataToSave,
            normalizedConfig,
            templateStructure,
            templateContent,
            snapshotIdForUpdate
        );

        if (snapshotResult.error) {
            const result: SaveChartResult = {
                success: false,
                isUpdate,
                error: 'Failed to save chart snapshot'
            };
            toast.error(result.error);
            onSaveComplete?.(result);
            return result;
        }

        const snapshotId = snapshotResult.data?.id;

        // Cloud save succeeded; now safe to swap live decoration URLs and revoke replaced blob URLs
        for (const { shapeId, originalUrl, publicUrl } of uploadedShapeUpdates) {
            useDecorationStore.getState().updateShape(shapeId, { imageUrl: publicUrl }, true);
            decorationFileRegistry.delete(originalUrl);
        }

        // Update current snapshot ID in store
        if (snapshotId) {
            setCurrentSnapshotId(snapshotId);
        }

        // Save messages (for new conversations and new follow-ups during updates)
        const messagesToSave = chatMessages.filter(m => {
            return !(m.role === 'assistant' && (
                m.content.includes('Hi! Describe the chart') ||
                m.content.includes('Please attach a template') ||
                m.content.includes('Select a template from the options') ||
                m.content.includes('Describe your chart content') ||
                m.content.includes('Please select a format')
            ));
        });

        let startIndex = 0;
        let shouldSaveMessages = !isUpdate;
        if (isUpdate) {
            try {
                const existingRes = await dataService.getMessages(conversationId);
                if (existingRes.error) {
                    console.warn('Could not fetch existing messages for update save, skipping message persistence to avoid duplicates:', existingRes.error);
                } else if (existingRes.data) {
                    const existingNonGreeting = existingRes.data.filter((m: any) =>
                        !(m.role === 'assistant' && (
                            m.content?.includes('Hi! Describe the chart') ||
                            m.content?.includes('Please attach a template') ||
                            m.content?.includes('Select a template from the options') ||
                            m.content?.includes('Describe your chart content') ||
                            m.content?.includes('Please select a format')
                        ))
                    );
                    startIndex = existingNonGreeting.length;
                    shouldSaveMessages = true;
                }
            } catch (err) {
                console.warn('Could not check existing message count for update save, skipping message persistence to avoid duplicates:', err);
            }
        }

        if (shouldSaveMessages) {
            const newMessages = messagesToSave.slice(startIndex);
            if (newMessages.length > 0) {
                try {
                    const batchPayload = newMessages.map((msg) => ({
                        role: msg.role,
                        content: msg.content,
                        chartSnapshotId: (msg.role === 'assistant' && msg.chartSnapshot)
                            ? snapshotId
                            : undefined,
                        action: msg.action || undefined,
                        changes: msg.changes || undefined,
                    }));
                    const batchRes = await dataService.addMessagesBatch(conversationId, batchPayload);
                    if (batchRes.error) {
                        console.error('Failed to batch save messages:', batchRes.error);
                    }
                } catch (msgError) {
                    console.error('Failed to batch save messages:', msgError);
                }
            }
        }

        // Success!
        toast.success(isUpdate ? 'Chart updated successfully!' : 'Chart saved successfully!');
        console.log(`✅ Chart ${isUpdate ? 'updated' : 'saved'} to backend:`, conversationId);

        // Update backend conversation ID
        useChatStore.getState().setBackendConversationId(conversationId);

        // If in template mode, mark template as saved to cloud and update active draft metadata only
        if (editorMode === 'template') {
            useTemplateStore.getState().setTemplateSavedToCloud(true);
            useTemplateWorkspaceStore.getState().updateActiveDraftCloudMeta(conversationId, snapshotId || null);
            useTemplateWorkspaceStore.getState().updateActiveDraftTitle(savedTitle);
            useTemplateWorkspaceStore.getState().flushLiveCanvasToActiveDraft();
        } else {
            // Chart Mode: Update active dataset's or group's source metadata
            const currentState = useChartStore.getState();

            if (chartMode === 'single') {
                if (currentState.chartData.datasets[activeDatasetIndex]) {
                    const updates = {
                        sourceId: currentState.chartData.datasets[activeDatasetIndex]?.sourceId || conversationId,
                        sourceSnapshotId: snapshotId || currentState.chartData.datasets[activeDatasetIndex]?.sourceSnapshotId,
                        sourceTitle: savedTitle
                    };

                    const newState = DatasetService.updateDataset(activeDatasetIndex, updates, {
                        chartType: currentState.chartType,
                        chartData: currentState.chartData,
                        chartConfig: currentState.chartConfig,
                        chartMode: currentState.chartMode,
                        hasJSON: currentState.hasJSON,
                        singleModeData: currentState.singleModeData,
                        groupedModeData: currentState.groupedModeData
                    });

                    if (newState) {
                        useChartStore.setState(newState);
                    }
                }
            } else if (chartMode === 'grouped' && activeGroupId && groups) {
                const activeGroup = groups.find(g => g.id === activeGroupId);
                if (activeGroup) {
                    const currentState = useChartStore.getState();
                    const updates = {
                        name: savedTitle,
                        sourceId: activeGroup.sourceId || conversationId,
                        sourceSnapshotId: snapshotId || activeGroup.sourceSnapshotId,
                        sourceTitle: savedTitle
                    };

                    const newState = GroupService.updateGroup(activeGroupId, updates, { groups: currentState.groups });
                    useChartStore.setState(newState);
                }
            }

            // Keep chartTitle and local chat thread key in sync in Chart Mode
            useChartStore.getState().setChartTitle(savedTitle);
            useChatStore.getState().rekeyActiveThread('chart', `chart:cloud:${conversationId}`);
        }

        // Update history store conversation + snapshotCache immediately so Board/Recents reflect the save without blocking
        const historyStore = useHistoryStore.getState();
        const savedSnapshotObj: any = {
            id: snapshotId,
            conversationId,
            chartType,
            chartData: JSON.parse(JSON.stringify(chartDataToSave)),
            chartConfig: JSON.parse(JSON.stringify(normalizedConfig)),
            template_structure: templateStructure,
            template_content: templateContent,
            is_template_mode: editorMode === 'template'
        };
        historyStore.setCachedSnapshot(conversationId, savedSnapshotObj);

        const existingConv = historyStore.conversations.find(c => c.id === conversationId);
        if (existingConv) {
            historyStore.updateConversation(conversationId, {
                title: savedTitle,
                is_template_mode: editorMode === 'template',
                chart_mode: chartMode,
                snapshot: savedSnapshotObj
            });
        }

        // Refresh history list from backend in the background (non-blocking) so newly created charts appear in Recents/History
        useHistoryStore.getState().loadConversationsFromBackend(true).catch((refreshErr) => {
            console.warn('Failed to refresh history store after save:', refreshErr);
        });

        // CRITICAL: Always sync chatStore.currentChartState with the live chart store
        // This ensures both stores stay in sync, preventing stale state overwrite on save/navigation
        const liveChartStore = useChartStore.getState();
        const liveActiveConfig = liveChartStore.getActiveChartConfig();
        useChatStore.getState().updateChartState({
            chartType: liveChartStore.chartType,
            chartData: liveChartStore.chartData,
            chartConfig: liveActiveConfig
        });

        const result: SaveChartResult = {
            success: true,
            conversationId,
            snapshotId,
            isUpdate
        };

        onSaveComplete?.(result);
        return result;

    } catch (error) {
        console.error('Failed to save chart:', error);
        const result: SaveChartResult = {
            success: false,
            isUpdate: false,
            error: 'Failed to save chart. Please try again.'
        };
        toast.error(result.error);
        onSaveComplete?.(result);
        return result;
    }
}
