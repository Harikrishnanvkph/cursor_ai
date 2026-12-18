"use client"

import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { useState, useEffect } from "react"
import { useChartStore, type ExtendedChartDataset } from "@/lib/chart-store"
import { useChartActions } from "@/lib/hooks/use-chart-actions"
import { useChatStore } from "@/lib/chat-store"
import { toast } from "sonner"
import { useIsModernPanel, MODERN_PANEL_UI } from "@/components/editor/modern-panel-context"
import { cn } from "@/lib/utils"

// Tab sub-components
import { GeneralTab } from "./general-tab"
import { PointsColorsTab } from "@/components/panels/points/points-colors-tab"
import { PointsImagesTab } from "@/components/panels/points/points-images-tab"
import { useShallow } from "zustand/react/shallow"

interface DatasetSettingsProps {
    className?: string
    showAppearanceTabs?: boolean
}

type DatasetTab = 'general' | 'colors' | 'images'

export function DatasetSettings({ className, showAppearanceTabs = false }: DatasetSettingsProps) {
    const isModern = useIsModernPanel()
    const {
        chartData,
        chartType,
        chartMode,
        setChartMode,
        activeDatasetIndex,
        setActiveDatasetIndex,
        chartConfig,
        groups,
        activeGroupId,
        hasJSON,
        setHasJSON,
    } = useChartStore(useShallow((s) => ({ chartData: s.chartData, chartType: s.chartType, chartMode: s.chartMode, setChartMode: s.setChartMode, activeDatasetIndex: s.activeDatasetIndex, setActiveDatasetIndex: s.setActiveDatasetIndex, chartConfig: s.chartConfig, groups: s.groups, activeGroupId: s.activeGroupId, hasJSON: s.hasJSON, setHasJSON: s.setHasJSON })))

    const { updateChartConfig } = useChartActions()

    const uniformityMode = chartConfig?.visualSettings?.uniformityMode || 'uniform';
    const setUniformityMode = (mode: 'uniform' | 'mixed') => {
        updateChartConfig({
            ...chartConfig,
            visualSettings: {
                ...chartConfig?.visualSettings,
                uniformityMode: mode,
                fillArea: chartConfig?.visualSettings?.fillArea ?? true,
                showBorder: chartConfig?.visualSettings?.showBorder ?? true,
                showImages: chartConfig?.visualSettings?.showImages ?? true,
                showLabels: chartConfig?.visualSettings?.showLabels ?? false,
            }
        });
    };

    const {
        addDataset,
        removeDataset,
        updateDataset,
        updateLabels,
        setChartType,
        addGroup,
        updateGroup,
        deleteGroup,
        setActiveGroup,
    } = useChartActions()

    // ─── Tab state ───
    const [activeTab, setActiveTab] = useState<DatasetTab>('general')

    // ─── General tab state ───
    const [showAddDatasetModal, setShowAddDatasetModal] = useState(false)
    const [isEditModeModal, setIsEditModeModal] = useState(false)

    // ─── Delete confirmation state ───
    const [showDeleteConfirmDialog, setShowDeleteConfirmDialog] = useState(false)
    const [datasetToDelete, setDatasetToDelete] = useState<number | null>(null)
    const [showGroupDeleteDialog, setShowGroupDeleteDialog] = useState(false)
    const [groupToDelete, setGroupToDelete] = useState<string | null>(null)

    // ─── Filtered datasets ───
    const filteredDatasets = chartData.datasets.filter(dataset => {
        if (dataset.mode) {
            if (dataset.mode !== chartMode) return false;
            if (chartMode === 'grouped' && !(dataset.groupId === activeGroupId || (!dataset.groupId && activeGroupId === 'default'))) {
                return false;
            }
            return true;
        }
        return true
    })

    // Note: backendConversationId is synchronously kept in sync with the active dataset/group's
    // sourceId via useChartStore.subscribe in chat-store.ts (works regardless of which tab is mounted).

    // ─── Handlers ───

    const handleChartModeChange = (mode: 'single' | 'grouped') => {
        setChartMode(mode);
        if (!hasJSON) setHasJSON(true);
        if (mode === 'single' && activeDatasetIndex === -1) {
            setActiveDatasetIndex(0);
        }
    };

    const handleActiveGroupChange = (groupId: string) => {
        setActiveGroup(groupId);
        const group = groups.find(g => g.id === groupId);
        if (group?.sourceId) {
            useChatStore.getState().setBackendConversationId(group.sourceId);
        } else {
            useChatStore.getState().setBackendConversationId(null);
        }
    };

    const handleActiveDatasetChange = (index: number) => {
        setActiveDatasetIndex(index);
        if (!hasJSON) setHasJSON(true);

        if (chartMode === 'single') {
            const dataset = chartData.datasets[index];
            const sourceId = (dataset as any)?.sourceId;
            if (sourceId) {
                useChatStore.getState().setBackendConversationId(sourceId);
            } else {
                useChatStore.getState().setBackendConversationId(null);
            }
        }
    };

    const handleOpenAddDatasetModal = () => {
        setIsEditModeModal(false);
        setShowAddDatasetModal(true);
    };

    const handleDatasetTileClick = (datasetIndex: number) => {
        const dataset = filteredDatasets[datasetIndex]
        if (!dataset) return

        const actualIndex = chartData.datasets.indexOf(dataset)
        if (actualIndex !== -1) {
            setActiveDatasetIndex(actualIndex)
        }
        setIsEditModeModal(true)
        setShowAddDatasetModal(true)
    }

    const handleDeleteClick = (datasetIndex: number) => {
        setDatasetToDelete(datasetIndex)
        setShowDeleteConfirmDialog(true)
    }

    const handleConfirmDelete = () => {
        if (datasetToDelete !== null) {
            const datasetToRemove = filteredDatasets[datasetToDelete];
            const actualIndex = chartData.datasets.findIndex(d => d === datasetToRemove);
            if (actualIndex !== -1) {
                // Calculate the new active dataset index before deletion
                let newActiveIndex = activeDatasetIndex;
                const remainingDatasets = chartData.datasets.filter((_, i) => i !== actualIndex);
                
                if (activeDatasetIndex === actualIndex) {
                    // Active dataset is being deleted
                    if (remainingDatasets.length > 0) {
                        newActiveIndex = Math.min(actualIndex, remainingDatasets.length - 1);
                    } else {
                        newActiveIndex = 0;
                    }
                } else if (activeDatasetIndex > actualIndex) {
                    // Shifting index down
                    newActiveIndex = activeDatasetIndex - 1;
                }

                // Perform deletion
                removeDataset(actualIndex);

                // Update active dataset index
                setActiveDatasetIndex(newActiveIndex);

                // Sync chart settings for single/grouped mode
                if (remainingDatasets.length === 0) {
                    useChatStore.getState().setBackendConversationId(null);
                    useChartStore.setState({ chartTitle: null, currentSnapshotId: null });
                } else if (chartMode === 'single') {
                    const newActiveDataset = remainingDatasets[newActiveIndex];
                    if (newActiveDataset) {
                        const sourceId = (newActiveDataset as any)?.sourceId;
                        if (sourceId) {
                            useChatStore.getState().setBackendConversationId(sourceId);
                        } else {
                            useChatStore.getState().setBackendConversationId(null);
                        }
                    }
                }
            }
            setShowDeleteConfirmDialog(false);
            setDatasetToDelete(null);
        }
    }

    const handleCancelDelete = () => {
        setShowDeleteConfirmDialog(false)
        setDatasetToDelete(null)
    }

    // ─── Effects ───

    // Auto-switch to uniform mode for incompatible chart types in grouped mode
    useEffect(() => {
        if (chartMode === 'grouped' && ['pie', 'doughnut', 'radar', 'polarArea', 'scatter', 'bubble', 'pie3d', 'doughnut3d'].includes(chartType as any) && uniformityMode === 'mixed') {
            setUniformityMode('uniform');
        }
    }, [chartType, chartMode, uniformityMode, setUniformityMode]);

    // Ensure activeTab resets if images tab is selected when switching to timeline series
    useEffect(() => {
        if (chartType === 'timeline' && activeTab === 'images') {
            setActiveTab('general')
        }
    }, [chartType, activeTab]);

    // ─── Render ───

    const generalTabContent = (
        <GeneralTab
            chartMode={chartMode}
            chartType={chartType}

            groups={groups}
            activeGroupId={activeGroupId}
            activeDatasetIndex={activeDatasetIndex}
            chartData={chartData}
            chartConfig={chartConfig}
            filteredDatasets={filteredDatasets}
            showAddDatasetModal={showAddDatasetModal}
            isEditModeModal={isEditModeModal}
            setShowAddDatasetModal={setShowAddDatasetModal}
            setIsEditModeModal={setIsEditModeModal}
            handleChartModeChange={handleChartModeChange}

            handleActiveGroupChange={handleActiveGroupChange}
            handleActiveDatasetChange={handleActiveDatasetChange}
            handleOpenAddDatasetModal={handleOpenAddDatasetModal}
            handleDatasetTileClick={handleDatasetTileClick}
            handleDeleteClick={handleDeleteClick}
            addGroup={addGroup}
            updateGroup={updateGroup}
            setGroupToDelete={setGroupToDelete}
            setShowGroupDeleteDialog={setShowGroupDeleteDialog}
            addDataset={addDataset}
            updateChartConfig={updateChartConfig}
        />
    )

    return (
        <div className={cn("space-y-3.5", className)}>
            {showAppearanceTabs ? (
                <>
                    {/* Tab Navigation (/aichat mode) */}
                    <div
                        className={
                            isModern
                                ? cn("grid gap-1", chartType === 'timeline' ? "grid-cols-2" : "grid-cols-3", MODERN_PANEL_UI.subSegTrack)
                                : cn("grid gap-1 p-1 bg-slate-100/80 rounded-xl border border-slate-200/60", chartType === 'timeline' ? "grid-cols-2" : "grid-cols-3")
                        }
                    >
                        {[
                            { id: 'general' as const, label: 'General' },
                            { id: 'colors' as const, label: 'Colors' },
                            { id: 'images' as const, label: 'Images' },
                        ].filter(tab => chartType !== 'timeline' || tab.id !== 'images').map((tab) => (
                            <button
                                key={tab.id}
                                type="button"
                                onClick={() => setActiveTab(tab.id)}
                                className={
                                    isModern
                                        ? cn(
                                            MODERN_PANEL_UI.subSegItemBase,
                                            activeTab === tab.id && MODERN_PANEL_UI.subSegItemActive
                                        )
                                        : `px-2 py-1.5 text-[11px] font-medium rounded-lg transition-all cursor-pointer ${activeTab === tab.id
                                            ? 'bg-white text-blue-600 shadow-xs ring-1 ring-slate-200/70'
                                            : 'text-slate-500 hover:text-slate-800 hover:bg-white/50'
                                            }`
                                }
                            >
                                {tab.label}
                            </button>
                        ))}
                    </div>

                    {/* Tab Content */}
                    <div className="min-h-0">
                        {activeTab === 'general' && generalTabContent}
                        {activeTab === 'colors' && <PointsColorsTab />}
                        {activeTab === 'images' && <PointsImagesTab />}
                    </div>
                </>
            ) : (
                <div className="min-h-0">{generalTabContent}</div>
            )}

            {/* Delete Confirmation Dialog */}
            <Dialog open={showDeleteConfirmDialog} onOpenChange={setShowDeleteConfirmDialog}>
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle>Delete Dataset</DialogTitle>
                    </DialogHeader>
                    <div className="space-y-4">
                        <p className="text-sm text-gray-600">
                            Are you sure you want to remove this dataset from the current chart? This will only remove it from the active workspace and won't delete any saved files from your cloud history unless you save the changes.
                        </p>
                        {datasetToDelete !== null && (
                            <div className="p-3 bg-gray-50 rounded-lg">
                                <p className="text-sm font-medium text-gray-900">
                                    Dataset: {chartMode === 'single'
                                        ? (filteredDatasets[datasetToDelete]?.sourceTitle || filteredDatasets[datasetToDelete]?.label || `Dataset ${datasetToDelete + 1}`)
                                        : (filteredDatasets[datasetToDelete]?.label || filteredDatasets[datasetToDelete]?.sourceTitle || `Dataset ${datasetToDelete + 1}`)
                                    }
                                </p>
                                <p className="text-xs text-gray-500">
                                    {filteredDatasets[datasetToDelete]?.data.length || 0} data points
                                </p>
                            </div>
                        )}
                    </div>
                    <div className="flex justify-end gap-2">
                        <Button variant="outline" onClick={handleCancelDelete}>
                            Cancel
                        </Button>
                        <Button variant="destructive" onClick={handleConfirmDelete}>
                            Delete Dataset
                        </Button>
                    </div>
                </DialogContent>
            </Dialog>

            {/* Group Delete Confirmation Dialog */}
            <Dialog open={showGroupDeleteDialog} onOpenChange={setShowGroupDeleteDialog}>
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle>Delete Group</DialogTitle>
                    </DialogHeader>
                    <div className="space-y-4">
                        <p className="text-sm text-gray-600">
                            Are you sure you want to remove this group from the current chart? All datasets in this group will be removed from the active workspace. This won't delete any saved files from your cloud history unless you save the changes.
                        </p>
                        {groupToDelete !== null && (
                            <div className="p-3 bg-red-50 rounded-lg border border-red-100">
                                <p className="text-sm font-medium text-gray-900">
                                    Group: {groups.find(g => g.id === groupToDelete)?.name || 'Unknown'}
                                </p>
                                <p className="text-xs text-red-600 font-medium">
                                    {chartData.datasets.filter(d => d.groupId === groupToDelete).length} dataset(s) will be removed from workspace
                                </p>
                            </div>
                        )}
                    </div>
                    <div className="flex justify-end gap-2">
                        <Button variant="outline" onClick={() => setShowGroupDeleteDialog(false)}>
                            Cancel
                        </Button>
                        <Button
                            variant="destructive"
                            onClick={() => {
                                if (groupToDelete) {
                                    const groupName = groups.find(g => g.id === groupToDelete)?.name || 'Unknown';
                                    deleteGroup(groupToDelete);
                                    toast.success(`Deleted group "${groupName}"`);
                                }
                                setShowGroupDeleteDialog(false);
                                setGroupToDelete(null);
                            }}
                        >
                            Delete Group
                        </Button>
                    </div>
                </DialogContent>
            </Dialog>
        </div>
    )
}
