import { ExtendedChartDataset, ExtendedChartData, ChartGroup, SupportedChartType, getDefaultConfigForType, ChartMode } from '../chart-defaults';
import { generateColorPalette, darkenColor, applyOpacityToColor } from '../utils/color-utils';
import { getDefaultImageConfig } from '../plugins/universal-image-plugin';
import {
    ensurePointIds,
    generatePointId,
} from '../data-binding/data-normalizer';

export const DatasetService = {
    addDataset: (
        dataset: ExtendedChartDataset,
        currentState: {
            chartType: SupportedChartType;
            chartData: ExtendedChartData;
            chartConfig: any;
            groups: ChartGroup[];
            activeGroupId: string;
            chartMode: ChartMode;
            activeDatasetIndex: number;
            singleModeData: ExtendedChartData;
            groupedModeData: ExtendedChartData;
        }
    ) => {
        // For grouped mode, assign the dataset to the active group
        let finalDataset = { ...dataset };
        let updatedGroups = currentState.groups;
        let newChartType = currentState.chartType; // Track if we need to update global chartType

        if (currentState.chartMode === 'grouped') {
            finalDataset.groupId = currentState.activeGroupId;

            // If this is the first dataset in the group, set the group's category AND update global chartType
            const activeGroup = currentState.groups.find(g => g.id === currentState.activeGroupId);
            const datasetsInGroup = currentState.chartData.datasets.filter(d => d.groupId === currentState.activeGroupId);

            if (activeGroup && activeGroup.category === null && datasetsInGroup.length === 0) {
                // Determine category from dataset's chart type
                const coordinateTypes = ['scatter', 'bubble'];
                const datasetChartType = finalDataset.chartType || currentState.chartType;
                const category = coordinateTypes.includes(datasetChartType) ? 'coordinate' : 'categorical';

                updatedGroups = currentState.groups.map(g =>
                    g.id === currentState.activeGroupId
                        ? { ...g, category, baseChartType: datasetChartType }
                        : g
                );

                // Update global chartType to match the first dataset's type
                if (finalDataset.chartType) {
                    newChartType = finalDataset.chartType;
                }
            }

            // Enforce 50% opacity for area chart in grouped mode
            const datasetChartType = finalDataset.chartType || newChartType;
            if (datasetChartType === 'area') {
                if (Array.isArray(finalDataset.backgroundColor)) {
                    finalDataset.backgroundColor = finalDataset.backgroundColor.map(c =>
                        typeof c === 'string' ? applyOpacityToColor(c, 50) : c
                    );
                } else if (typeof finalDataset.backgroundColor === 'string') {
                    finalDataset.backgroundColor = applyOpacityToColor(finalDataset.backgroundColor, 50);
                }
            }
        }

        let existingDatasets = [...currentState.chartData.datasets];
        
        // CRITICAL FIX: Before appending in single mode, save the CURRENT shared labels into the outgoing 
        // active dataset's sliceLabels so that it doesn't lose its labels when we switch
        if (currentState.chartMode === 'single' && currentState.activeDatasetIndex >= 0 && currentState.activeDatasetIndex < existingDatasets.length) {
            existingDatasets[currentState.activeDatasetIndex] = {
                ...existingDatasets[currentState.activeDatasetIndex]
            };
            if (currentState.chartData.labels && currentState.chartData.labels.length > 0) {
                 existingDatasets[currentState.activeDatasetIndex].sliceLabels = [...currentState.chartData.labels].map(String);
            }
            if (currentState.chartConfig) {
                 existingDatasets[currentState.activeDatasetIndex].chartConfig = JSON.parse(JSON.stringify(currentState.chartConfig));
            }
        }

        // Single Mode Logic: Set new dataset as active and update chart type & chart config
        let newActiveDatasetIndex = currentState.activeDatasetIndex;
        let finalChartConfig: any;
        let incomingLabels: string[] | undefined;
        
        if (currentState.chartMode === 'single') {
            const incomingChartType = (finalDataset.chartType || (finalDataset.type as SupportedChartType) || currentState.chartType || 'bar') as SupportedChartType;
            finalDataset.chartType = incomingChartType;
            newChartType = incomingChartType;

            // Resolve isolated chartConfig for the new single dataset (never inherit outgoing chart's dimensions)
            if (finalDataset.chartConfig) {
                finalChartConfig = JSON.parse(JSON.stringify(finalDataset.chartConfig));
            } else {
                const freshConfig = JSON.parse(JSON.stringify(getDefaultConfigForType(incomingChartType)));
                freshConfig.responsive = false;
                freshConfig.manualDimensions = true;
                freshConfig.dynamicDimension = false;
                freshConfig.templateDimensions = false;
                freshConfig.originalDimensions = false;
                freshConfig.width = '800px';
                freshConfig.height = '600px';
                freshConfig.decorationShapes = [];
                finalChartConfig = freshConfig;
            }
            finalDataset.chartConfig = finalChartConfig;

            // Resolve isolated sliceLabels for the new single dataset
            if (finalDataset.sliceLabels && finalDataset.sliceLabels.length > 0) {
                incomingLabels = [...finalDataset.sliceLabels].map(String);
            } else if (finalDataset.data && Array.isArray(finalDataset.data) && finalDataset.data.length > 0) {
                incomingLabels = finalDataset.data.map((_: any, i: number) => `Label ${i + 1}`);
            } else {
                incomingLabels = ['Slice 1', 'Slice 2', 'Slice 3', 'Slice 4', 'Slice 5'];
            }
            finalDataset.sliceLabels = incomingLabels;
        }

        // Ensure stable pointIds on incoming datasets
        const incomingDataLen = Array.isArray(finalDataset.data) ? finalDataset.data.length : 0;
        if (incomingDataLen > 0) {
            finalDataset.pointIds = ensurePointIds(
                finalDataset.pointIds,
                incomingDataLen,
                finalDataset.sourceId || finalDataset.label || `ds_${existingDatasets.length}`,
                true
            );
        }

        const newChartData = {
            ...currentState.chartData,
            ...(incomingLabels ? { labels: incomingLabels } : {}),
            datasets: [...existingDatasets, finalDataset],
        };

        if (currentState.chartMode === 'single') {
            newActiveDatasetIndex = newChartData.datasets.length - 1;
        }

        // Update the appropriate mode-specific storage
        const modeDataUpdate = currentState.chartMode === 'single'
            ? { singleModeData: newChartData }
            : { groupedModeData: newChartData };

        const stateUpdate: any = {
            chartType: newChartType,
            chartData: newChartData,
            groups: updatedGroups,
            activeDatasetIndex: newActiveDatasetIndex,
            ...modeDataUpdate,
            hasJSON: true,
        };

        if (currentState.chartMode === 'single') {
            stateUpdate.chartTitle = finalDataset.sourceTitle || null;
            stateUpdate.currentSnapshotId = finalDataset.sourceSnapshotId || null;
            stateUpdate.originalCloudDimensions = finalDataset.sourceId && finalChartConfig?.width && finalChartConfig?.height
                ? { width: String(finalChartConfig.width), height: String(finalChartConfig.height) }
                : null;
        }

        if (finalChartConfig) {
            stateUpdate.chartConfig = finalChartConfig;
        }

        return stateUpdate;
    },

    removeDataset: (
        index: number,
        currentState: {
            chartData: ExtendedChartData;
            groups: ChartGroup[];
            chartMode: ChartMode;
            singleModeData: ExtendedChartData;
            groupedModeData: ExtendedChartData;
            activeDatasetIndex: number;
        }
    ) => {
        const datasetToRemove = currentState.chartData.datasets[index];
        const groupId = datasetToRemove?.groupId;

        const newDatasets = currentState.chartData.datasets.filter((_, i) => i !== index);

        const newChartData = {
            ...currentState.chartData,
            datasets: newDatasets,
        };

        // Check if the group is now empty and reset its category
        let updatedGroups = currentState.groups;
        if (currentState.chartMode === 'grouped' && groupId) {
            const datasetsRemainingInGroup = newDatasets.filter(d => d.groupId === groupId);

            if (datasetsRemainingInGroup.length === 0) {
                // Group is empty, reset category so it can be re-determined later
                updatedGroups = currentState.groups.map(g =>
                    g.id === groupId
                        ? { ...g, category: null, baseChartType: undefined }
                        : g
                );
            }
        }

        // Update the appropriate mode-specific storage
        const modeDataUpdate = currentState.chartMode === 'single'
            ? { singleModeData: newChartData }
            : { groupedModeData: newChartData };

        // check if active dataset is removed
        let newActiveDatasetIndex = currentState.activeDatasetIndex;
        if (index === currentState.activeDatasetIndex) {
            newActiveDatasetIndex = Math.max(0, index - 1);
        } else if (index < currentState.activeDatasetIndex) {
            newActiveDatasetIndex = currentState.activeDatasetIndex - 1;
        }

        const stateUpdate: any = {
            chartData: newChartData,
            groups: updatedGroups,
            activeDatasetIndex: newActiveDatasetIndex,
            ...modeDataUpdate,
        };

        if (currentState.chartMode === 'single') {
            if (newDatasets.length > 0) {
                const nextActiveDs = newDatasets[newActiveDatasetIndex];
                if (nextActiveDs) {
                    if (nextActiveDs.chartType) {
                        stateUpdate.chartType = nextActiveDs.chartType;
                    }
                    if (nextActiveDs.chartConfig) {
                        stateUpdate.chartConfig = JSON.parse(JSON.stringify(nextActiveDs.chartConfig));
                    }
                    if (nextActiveDs.sliceLabels && nextActiveDs.sliceLabels.length > 0) {
                        newChartData.labels = [...nextActiveDs.sliceLabels];
                    }
                    stateUpdate.chartTitle = nextActiveDs.sourceTitle || null;
                    stateUpdate.currentSnapshotId = nextActiveDs.sourceSnapshotId || null;
                    stateUpdate.originalCloudDimensions = nextActiveDs.sourceId && nextActiveDs.chartConfig?.width && nextActiveDs.chartConfig?.height
                        ? { width: String(nextActiveDs.chartConfig.width), height: String(nextActiveDs.chartConfig.height) }
                        : null;
                }
            } else {
                stateUpdate.chartTitle = null;
                stateUpdate.currentSnapshotId = null;
                stateUpdate.originalCloudDimensions = null;
            }
        }

        return stateUpdate;
    },

    updateDataset: (
        index: number,
        updates: Partial<ExtendedChartDataset> & { addPoint?: boolean; removePoint?: boolean; randomizeColors?: boolean; datasetColorMode?: string },
        currentState: {
            chartType: SupportedChartType;
            chartData: ExtendedChartData;
            chartConfig: any;
            chartMode: ChartMode;
            hasJSON: boolean;
            singleModeData: ExtendedChartData;
            groupedModeData: ExtendedChartData;
        }
    ) => {
        const dataset = currentState.chartData.datasets[index] as ExtendedChartDataset;
        if (!dataset) return null;

        // Prevent adding/removing points in Grouped Mode
        if (currentState.chartMode === 'grouped' && currentState.chartData.datasets.length > 1 && (updates.addPoint || updates.removePoint)) {
            console.warn('Adding/removing points is not allowed in Grouped Mode to maintain dataset consistency');
            return null;
        }

        let updatedDataset = { ...dataset, ...updates } as ExtendedChartDataset;

        // Reset image callout positions when the dataset's chart type changes
        if ((updates.type && updates.type !== dataset.type) || (updates.chartType && updates.chartType !== dataset.chartType)) {
            if (Array.isArray(updatedDataset.pointImageConfig)) {
                updatedDataset.pointImageConfig = updatedDataset.pointImageConfig.map(config => {
                    if (config) {
                        return {
                            ...config,
                            calloutX: undefined,
                            calloutY: undefined
                        };
                    }
                    return config;
                });
            }
        }

        let changeDescription = `Dataset ${index} updated`;

        // Add Point
        if (updates.addPoint) {
            updatedDataset.data = [...dataset.data, 0];
            const color = dataset.color || (Array.isArray(dataset.backgroundColor) ? dataset.backgroundColor[0] : dataset.backgroundColor) || generateColorPalette(1)[0];
            updatedDataset.backgroundColor = Array.isArray(dataset.backgroundColor)
                ? [...dataset.backgroundColor, color]
                : Array(dataset.data.length + 1).fill(color);
            const nextBorder = updatedDataset.borderColorMode === 'manual'
                ? (Array.isArray(dataset.borderColor) ? (dataset.borderColor[0] || darkenColor(color, 20)) : (dataset.borderColor || darkenColor(color, 20)))
                : darkenColor(color, 20);
            updatedDataset.borderColor = Array.isArray(dataset.borderColor)
                ? [...dataset.borderColor, nextBorder]
                : Array(dataset.data.length + 1).fill(nextBorder);
            updatedDataset.pointImages = [...(dataset.pointImages || []), null];
            updatedDataset.pointImageConfig = [
                ...(dataset.pointImageConfig || []),
                getDefaultImageConfig(currentState.chartType),
            ];
            const basePointIds = ensurePointIds(
                dataset.pointIds,
                dataset.data.length,
                dataset.sourceId || dataset.label || `ds_${index}`,
                true
            );
            updatedDataset.pointIds = [...basePointIds, generatePointId()];
            changeDescription = `Added point to dataset ${index}`;
        }
        // Remove Point
        if (updates.removePoint && dataset.data.length > 1) {
            updatedDataset.data = dataset.data.slice(0, -1);
            updatedDataset.backgroundColor = Array.isArray(dataset.backgroundColor)
                ? dataset.backgroundColor.slice(0, -1)
                : dataset.backgroundColor;
            updatedDataset.borderColor = Array.isArray(dataset.borderColor)
                ? dataset.borderColor.slice(0, -1)
                : dataset.borderColor;
            updatedDataset.pointImages = (dataset.pointImages || []).slice(0, -1);
            updatedDataset.pointImageConfig = (dataset.pointImageConfig || []).slice(0, -1);
            if (Array.isArray(dataset.pointIds)) {
                updatedDataset.pointIds = dataset.pointIds.slice(0, -1);
            }
            changeDescription = `Removed point from dataset ${index}`;
        }
        // Randomize Colors
        if (updates.randomizeColors) {
            const seed = Date.now() + Math.floor(Math.random() * 10000);
            const colors = generateColorPalette(dataset.data.length).map((c, i) => {
                return generateColorPalette(dataset.data.length)[(i + seed) % dataset.data.length];
            });
            updatedDataset.backgroundColor = colors;
            if (!('borderColor' in updates) && updatedDataset.borderColorMode !== 'manual') {
                updatedDataset.borderColor = colors.map(c => darkenColor(c, 20));
            }
            updatedDataset.lastSliceColors = colors;
            changeDescription = `Randomized colors for dataset ${index}`;
        }

        // Handle color mode changes
        if (updates.datasetColorMode) {
            if (updates.datasetColorMode === 'single') {
                if (Array.isArray(dataset.backgroundColor) && dataset.backgroundColor.length > 0) {
                    const bgArray = dataset.backgroundColor as string[];
                    const hasDifferentColors = bgArray.some((c: string) => c !== bgArray[0]);
                    if (hasDifferentColors) {
                        updatedDataset.lastSliceColors = [...bgArray];
                    }
                }
                const baseColor = updates.color || (updates as any).lastDatasetColor || dataset.color || (Array.isArray(dataset.backgroundColor) ? dataset.backgroundColor[0] : dataset.backgroundColor) || generateColorPalette(1)[0];
                updatedDataset.backgroundColor = Array(dataset.data.length).fill(baseColor);
                if (!('borderColor' in updates) && updatedDataset.borderColorMode !== 'manual') {
                    updatedDataset.borderColor = Array(dataset.data.length).fill(darkenColor(baseColor, 20));
                }
            } else if (updates.datasetColorMode === 'slice') {
                const lastColors = (updatedDataset as any).lastSliceColors || dataset.lastSliceColors;
                const colors = lastColors && lastColors.length === dataset.data.length
                    ? lastColors
                    : generateColorPalette(dataset.data.length);
                updatedDataset.backgroundColor = colors;
                if (!('borderColor' in updates) && updatedDataset.borderColorMode !== 'manual') {
                    updatedDataset.borderColor = colors.map((color: string) => darkenColor(color, 20));
                }
            }
        }

        // Explicit per-slice colors
        if (updates.backgroundColor && Array.isArray(updates.backgroundColor)) {
            const colors = updates.backgroundColor as string[];
            updatedDataset.backgroundColor = colors;
            if (!('borderColor' in updates) && updatedDataset.borderColorMode !== 'manual') {
                updatedDataset.borderColor = colors.map((c: string) => darkenColor(c, 20));
            }

            // Only force lastSliceColors and datasetColorMode if the caller didn't explicitly request a specific color mode
            if (!updates.datasetColorMode) {
                updatedDataset.lastSliceColors = colors;
                updatedDataset.datasetColorMode = 'slice';
            }
        }

        // Explicit single color
        if (updates.color) {
            const baseColor = updates.color;
            updatedDataset.color = baseColor as any;
            if (updatedDataset.datasetColorMode === 'single') {
                updatedDataset.backgroundColor = Array(dataset.data.length).fill(baseColor);
                if (!('borderColor' in updates) && updatedDataset.borderColorMode !== 'manual') {
                    updatedDataset.borderColor = Array(dataset.data.length).fill(darkenColor(baseColor, 20));
                }
            }
        }

        // Enforce 50% opacity for area chart in grouped mode after color resolutions
        const datasetChartType = updatedDataset.chartType || currentState.chartType;
        if (currentState.chartMode === 'grouped' && datasetChartType === 'area') {
            const hasColorUpdate = Boolean(
                updates.backgroundColor ||
                updates.randomizeColors ||
                updates.datasetColorMode ||
                updates.chartType ||
                updates.type ||
                updates.color
            );
            const hasExplicitRgbaBackground =
                !updates.chartType &&
                !updates.type &&
                Boolean(updates.backgroundColor) &&
                (Array.isArray(updates.backgroundColor)
                    ? updates.backgroundColor.some((c: any) => typeof c === 'string' && /^rgba\(/i.test(c.trim()))
                    : typeof updates.backgroundColor === 'string' && /^rgba\(/i.test(updates.backgroundColor.trim()));

            if (hasColorUpdate && !hasExplicitRgbaBackground) {
                if (Array.isArray(updatedDataset.backgroundColor)) {
                    updatedDataset.backgroundColor = updatedDataset.backgroundColor.map(c =>
                        typeof c === 'string' ? applyOpacityToColor(c, 50) : c
                    );
                } else if (typeof updatedDataset.backgroundColor === 'string') {
                    updatedDataset.backgroundColor = applyOpacityToColor(updatedDataset.backgroundColor, 50);
                }
            }
        }

        let newLabels = currentState.chartData.labels;
        // If points added/removed, update labels if needed (simple approximation)
        if (updates.addPoint) {
            newLabels = [...(currentState.chartData.labels || []), `Slice ${dataset.data.length + 1}`];
        } else if (updates.removePoint && dataset.data.length > 1) {
            newLabels = (currentState.chartData.labels || []).slice(0, -1);
        }

        const newDatasets = [...currentState.chartData.datasets];
        newDatasets[index] = updatedDataset;

        const newChartData = {
            ...currentState.chartData,
            labels: newLabels,
            datasets: newDatasets,
        };

        // Update the appropriate mode-specific storage
        const modeDataUpdate = currentState.chartMode === 'single'
            ? { singleModeData: newChartData }
            : { groupedModeData: newChartData };

        const shouldSetHasJSON = (newChartData.labels?.length || 0) > 0 &&
            newChartData.datasets.length > 0 &&
            newChartData.datasets.some(d => d.data && d.data.length > 0);

        const newState = {
            chartData: newChartData,
            ...modeDataUpdate,
            hasJSON: shouldSetHasJSON,
        };

        // Undo capture is now handled automatically by zundo middleware on the chart store

        return newState;
    },

    updateDataPoint: (
        datasetIndex: number,
        pointIndex: number,
        field: string,
        value: any,
        currentState: {
            chartData: ExtendedChartData;
            chartMode: ChartMode;
            singleModeData: ExtendedChartData;
            groupedModeData: ExtendedChartData;
        }
    ) => {
        const newChartData = {
            ...currentState.chartData,
            datasets: currentState.chartData.datasets.map((dataset, i) =>
                i === datasetIndex
                    ? {
                        ...dataset,
                        data: dataset.data.map((point, j) =>
                            j === pointIndex
                                ? typeof point === 'object' && point !== null
                                    ? { ...point, [field]: value }
                                    : value
                                : point
                        ),
                    } as ExtendedChartDataset
                    : dataset
            ),
        };

        // Update the appropriate mode-specific storage
        const modeDataUpdate = currentState.chartMode === 'single'
            ? { singleModeData: newChartData }
            : { groupedModeData: newChartData };

        return {
            chartData: newChartData,
            ...modeDataUpdate,
        };
    },

    updatePointImage: (
        datasetIndex: number,
        pointIndex: number,
        imageUrl: string,
        imageConfig: any,
        currentState: {
            chartData: ExtendedChartData;
            chartType: SupportedChartType;
            chartMode: ChartMode;
            singleModeData: ExtendedChartData;
            groupedModeData: ExtendedChartData
        }
    ) => {
        const dataset = currentState.chartData.datasets[datasetIndex];
        if (!dataset) return null;

        // Ensure arrays exist and are the correct length
        const dataLength = dataset.data.length;
        let pointImages = dataset.pointImages || [];
        let pointImageConfig = dataset.pointImageConfig || [];

        // Initialize arrays if they don't exist or are the wrong length
        if (pointImages.length !== dataLength) {
            pointImages = Array(dataLength).fill(null).map((_, idx) =>
                pointImages[idx] !== undefined ? pointImages[idx] : null
            );
        }

        if (pointImageConfig.length !== dataLength) {
            pointImageConfig = Array(dataLength).fill(null).map((_, idx) =>
                pointImageConfig[idx] || getDefaultImageConfig(currentState.chartType)
            );
        }

        // Update the specific point
        const updatedPointImages = [...pointImages];
        updatedPointImages[pointIndex] = imageUrl;

        const updatedPointImageConfig = [...pointImageConfig];
        updatedPointImageConfig[pointIndex] = {
            ...(updatedPointImageConfig[pointIndex] || getDefaultImageConfig(currentState.chartType)),
            ...imageConfig
        };

        const newChartData = {
            ...currentState.chartData,
            datasets: currentState.chartData.datasets.map((d, i) =>
                i === datasetIndex
                    ? {
                        ...d,
                        pointImages: updatedPointImages,
                        pointImageConfig: updatedPointImageConfig,
                    } as ExtendedChartDataset
                    : d
            ),
        };

        // Update the appropriate mode-specific storage
        const modeDataUpdate = currentState.chartMode === 'single'
            ? { singleModeData: newChartData }
            : { groupedModeData: newChartData };

        return {
            chartData: newChartData,
            ...modeDataUpdate,
        };
    },

    updateLabels: (
        labels: string[],
        currentState: {
            chartData: ExtendedChartData;
            chartMode: ChartMode;
            activeDatasetIndex: number;
            activeGroupId: string;
            singleModeData: ExtendedChartData;
            groupedModeData: ExtendedChartData;
            hasJSON: boolean;
        }
    ) => {
        const newChartData = {
            ...currentState.chartData,
            labels,
            datasets: currentState.chartData.datasets.map((dataset, idx) => {
                if (currentState.chartMode === 'single') {
                    // In single mode, only update the active dataset's sliceLabels
                    return idx === currentState.activeDatasetIndex 
                        ? { ...dataset, sliceLabels: labels }
                        : dataset;
                } else {
                    // In grouped mode, update all datasets in the active group
                    return dataset.groupId === currentState.activeGroupId
                        ? { ...dataset, sliceLabels: labels }
                        : dataset;
                }
            })
        };

        // Update the appropriate mode-specific storage
        const modeDataUpdate = currentState.chartMode === 'single'
            ? { singleModeData: newChartData }
            : { groupedModeData: newChartData };

        // Set hasJSON to true if we have both labels and datasets with data
        const shouldSetHasJSON = labels.length > 0 &&
            newChartData.datasets.length > 0 &&
            newChartData.datasets.some(d => d.data && d.data.length > 0);

        return {
            chartData: newChartData,
            ...modeDataUpdate,
            hasJSON: shouldSetHasJSON,
        };
    },
};
