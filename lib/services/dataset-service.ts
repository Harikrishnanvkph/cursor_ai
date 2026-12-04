import { ExtendedChartDataset, ExtendedChartData, ChartGroup, SupportedChartType, getDefaultConfigForType, ChartMode } from '../chart-defaults';
import { generateColorPalette, darkenColor, applyOpacityToColor } from '../utils/color-utils';
import { getDefaultImageType, getDefaultImageSize, getDefaultImageConfig } from '../plugins/universal-image-plugin';
import { areDatasetChangesMeaningful } from '../utils/dataset-utils';
import {
    ensurePointIds,
    generatePointId,
    reconcilePointIdentity,
    sanitizePointMetadataEntry,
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

        // Ensure stable pointIds and lean sanitized pointMetadata on incoming datasets
        const incomingDataLen = Array.isArray(finalDataset.data) ? finalDataset.data.length : 0;
        if (incomingDataLen > 0) {
            finalDataset.pointIds = ensurePointIds(
                finalDataset.pointIds,
                incomingDataLen,
                finalDataset.sourceId || finalDataset.label || `ds_${existingDatasets.length}`,
                true
            );
        }
        if (Array.isArray(finalDataset.pointMetadata)) {
            finalDataset.pointMetadata = finalDataset.pointMetadata.map((entry) =>
                sanitizePointMetadataEntry(entry)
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

        // Enforce 50% opacity for area chart in grouped mode
        const datasetChartType = updatedDataset.chartType || currentState.chartType;
        if (currentState.chartMode === 'grouped' && datasetChartType === 'area') {
            const hasColorUpdate = updates.backgroundColor || updates.randomizeColors || updates.datasetColorMode || updates.chartType || updates.type;
            if (hasColorUpdate) {
                if (Array.isArray(updatedDataset.backgroundColor)) {
                    updatedDataset.backgroundColor = updatedDataset.backgroundColor.map(c =>
                        typeof c === 'string' ? applyOpacityToColor(c, 50) : c
                    );
                } else if (typeof updatedDataset.backgroundColor === 'string') {
                    updatedDataset.backgroundColor = applyOpacityToColor(updatedDataset.backgroundColor, 50);
                }
            }
        }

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
            updatedDataset.borderColor = Array.isArray(dataset.borderColor)
                ? [...dataset.borderColor, darkenColor(color, 20)]
                : Array(dataset.data.length + 1).fill(darkenColor(color, 20));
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
            if (Array.isArray(dataset.pointMetadata)) {
                updatedDataset.pointMetadata = [...dataset.pointMetadata, {}];
            }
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
            if (Array.isArray(dataset.pointMetadata)) {
                updatedDataset.pointMetadata = dataset.pointMetadata.slice(0, -1);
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
            updatedDataset.borderColor = colors.map(c => darkenColor(c, 20));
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
                const baseColor = (updates as any).lastDatasetColor || dataset.color || (Array.isArray(dataset.backgroundColor) ? dataset.backgroundColor[0] : dataset.backgroundColor) || generateColorPalette(1)[0];
                updatedDataset.backgroundColor = Array(dataset.data.length).fill(baseColor);
                updatedDataset.borderColor = Array(dataset.data.length).fill(darkenColor(baseColor, 20));
            } else if (updates.datasetColorMode === 'slice') {
                const lastColors = (updatedDataset as any).lastSliceColors || dataset.lastSliceColors;
                const colors = lastColors && lastColors.length === dataset.data.length
                    ? lastColors
                    : generateColorPalette(dataset.data.length);
                updatedDataset.backgroundColor = colors;
                updatedDataset.borderColor = colors.map((color: string) => darkenColor(color, 20));
            }
        }

        // Explicit per-slice colors
        if (updates.backgroundColor && Array.isArray(updates.backgroundColor)) {
            const colors = updates.backgroundColor as string[];
            updatedDataset.backgroundColor = colors;
            if (!('borderColor' in updates)) {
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
                updatedDataset.borderColor = Array(dataset.data.length).fill(darkenColor(baseColor, 20));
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

    /**
     * Builds an atomic dataset patch for appending a single slice/point while keeping
     * parallel arrays (`data`, `sliceLabels`, `backgroundColor`, `borderColor`,
     * `pointImages`, `pointImageConfig`, `pointIds`, `pointMetadata`) strictly aligned.
     */
    buildAppendSlicePatch: (
        ds: ExtendedChartDataset,
        options: {
            value: any;
            label: string;
            chartType: SupportedChartType;
            color?: string;
            borderColor?: string;
            includeSliceLabels?: boolean;
            includeBorderColor?: boolean;
            useDefaultImageConfigHelper?: boolean;
        }
    ): Partial<ExtendedChartDataset> => {
        const prevLen = Array.isArray(ds.data) ? ds.data.length : 0;
        const newData = [...(ds.data || []), options.value];
        const color = options.color || '#1E90FF';
        const newBg = Array.isArray(ds.backgroundColor)
            ? [...ds.backgroundColor, color]
            : Array(newData.length).fill((ds.backgroundColor as string) || color);

        const basePointIds = ensurePointIds(
            ds.pointIds,
            prevLen,
            ds.sourceId || ds.label || 'ds',
            true
        );

        const nextImageConfig = options.useDefaultImageConfigHelper
            ? getDefaultImageConfig(options.chartType)
            : getDefaultImageConfig(options.chartType);

        const patch: Partial<ExtendedChartDataset> = {
            data: newData,
            backgroundColor: newBg,
            pointImages: [...(ds.pointImages || Array(prevLen).fill(null)), null],
            pointImageConfig: [...(ds.pointImageConfig || []), nextImageConfig],
            pointIds: [...basePointIds, generatePointId()],
        };

        if (options.includeSliceLabels) {
            patch.sliceLabels = [...(ds.sliceLabels || []), options.label];
        }

        if (options.includeBorderColor) {
            const border = options.borderColor || darkenColor(color, 20);
            patch.borderColor = Array.isArray(ds.borderColor)
                ? [...ds.borderColor, border]
                : Array(newData.length).fill((ds.borderColor as string) || border);
        }

        if (Array.isArray(ds.pointMetadata)) {
            const paddedMeta = Array.from({ length: prevLen }, (_, idx) => ds.pointMetadata?.[idx] ?? {});
            patch.pointMetadata = [...paddedMeta, {}];
        }

        return patch;
    },

    /**
     * Builds an atomic dataset patch for removing a single slice/point at `sliceIndex`,
     * keeping `pointIds` and `pointMetadata` aligned with the remaining rows.
     */
    buildRemoveSlicePatch: (
        ds: ExtendedChartDataset,
        sliceIndex: number,
        options?: { includeSliceLabels?: boolean; includeBorderColor?: boolean }
    ): Partial<ExtendedChartDataset> => {
        const prevLen = Array.isArray(ds.data) ? ds.data.length : 0;
        const basePointIds = ensurePointIds(
            ds.pointIds,
            prevLen,
            ds.sourceId || ds.label || 'ds',
            true
        );

        const patch: Partial<ExtendedChartDataset> = {
            data: (ds.data || []).filter((_: any, i: number) => i !== sliceIndex),
            backgroundColor: (Array.isArray(ds.backgroundColor)
                ? ds.backgroundColor.filter((_: any, i: number) => i !== sliceIndex)
                : ds.backgroundColor) as any,
            pointImages: (ds.pointImages || []).filter((_: any, i: number) => i !== sliceIndex),
            pointImageConfig: (ds.pointImageConfig || []).filter((_: any, i: number) => i !== sliceIndex),
            pointIds: basePointIds.filter((_, i) => i !== sliceIndex),
        };

        if (options?.includeSliceLabels) {
            patch.sliceLabels = (ds.sliceLabels || []).filter((_: any, i: number) => i !== sliceIndex);
        }

        if (options?.includeBorderColor) {
            patch.borderColor = (Array.isArray(ds.borderColor)
                ? ds.borderColor.filter((_: any, i: number) => i !== sliceIndex)
                : ds.borderColor) as any;
        }

        if (Array.isArray(ds.pointMetadata)) {
            patch.pointMetadata = ds.pointMetadata.filter((_: any, i: number) => i !== sliceIndex);
        }

        return patch;
    },

    /**
     * Builds an atomic dataset patch for bulk slice edits (drag-reorder, row insert/delete,
     * label edits, or spreadsheet paste). When `rowSourceIndices` is provided from the UI,
     * row-level parallel arrays (`pointIds`, `pointMetadata`, `pointImages`, `pointImageConfig`,
     * `backgroundColor`, `borderColor`) move strictly with their source row. When all source
     * indices are null (e.g. full spreadsheet paste), falls back to label-based identity
     * reconciliation so existing `pointIds` and `pointMetadata` survive re-imports.
     */
    buildBulkEditSlicesPatch: (
        ds: ExtendedChartDataset,
        newSliceLabels: string[],
        newValuesForDataset: any[],
        chartType: SupportedChartType,
        rowSourceIndices?: Array<number | null>
    ): Partial<ExtendedChartDataset> => {
        const prevLen = Array.isArray(ds.data) ? ds.data.length : 0;
        const nextLen = newSliceLabels.length;
        const prevPointIds = ensurePointIds(
            ds.pointIds,
            prevLen,
            ds.sourceId || ds.label || 'ds',
            true
        );
        const prevMeta = Array.isArray(ds.pointMetadata) ? ds.pointMetadata : undefined;
        const prevImages = Array.isArray(ds.pointImages) ? ds.pointImages : [];
        const prevImageConfigs = Array.isArray(ds.pointImageConfig) ? ds.pointImageConfig : [];
        const prevBg = Array.isArray(ds.backgroundColor)
            ? ds.backgroundColor
            : Array(prevLen).fill((ds.backgroundColor as string) || '#1E90FF');
        const prevBorders = Array.isArray(ds.borderColor) ? ds.borderColor : null;

        const hasExplicitRowMapping =
            Array.isArray(rowSourceIndices) &&
            rowSourceIndices.length === nextLen &&
            rowSourceIndices.some((srcIdx) => srcIdx !== null && srcIdx >= 0 && srcIdx < prevLen);

        if (hasExplicitRowMapping && rowSourceIndices) {
            const seenIds = new Set<string>();
            const nextPointIds: string[] = [];
            const nextMeta: Array<Record<string, any>> | undefined = prevMeta ? [] : undefined;
            const nextImages: Array<string | null> = [];
            const nextImageConfigs: any[] = [];
            const nextBg: string[] = [];
            const nextBorders: string[] | undefined = prevBorders ? [] : undefined;

            for (let r = 0; r < nextLen; r++) {
                const srcIdx = rowSourceIndices[r];
                const validSrc = srcIdx !== null && srcIdx >= 0 && srcIdx < prevLen ? srcIdx : null;

                let id = validSrc !== null ? prevPointIds[validSrc] : undefined;
                if (!id || seenIds.has(id)) {
                    id = generatePointId();
                }
                seenIds.add(id);
                nextPointIds.push(id);

                if (nextMeta && prevMeta) {
                    nextMeta.push(validSrc !== null && prevMeta[validSrc] ? { ...prevMeta[validSrc] } : {});
                }

                nextImages.push(validSrc !== null ? (prevImages[validSrc] ?? null) : null);
                nextImageConfigs.push(
                    validSrc !== null && prevImageConfigs[validSrc]
                        ? { ...prevImageConfigs[validSrc] }
                        : getDefaultImageConfig(chartType)
                );

                const rowColor = validSrc !== null && prevBg[validSrc] ? String(prevBg[validSrc]) : '#1E90FF';
                nextBg.push(rowColor);
                if (nextBorders && prevBorders) {
                    nextBorders.push(
                        validSrc !== null && prevBorders[validSrc]
                            ? String(prevBorders[validSrc])
                            : darkenColor(rowColor, 20)
                    );
                }
            }

            const patch: Partial<ExtendedChartDataset> = {
                sliceLabels: newSliceLabels,
                data: newValuesForDataset,
                pointImageConfig: nextImageConfigs,
                pointImages: nextImages,
                backgroundColor: nextBg,
                pointIds: nextPointIds,
            };
            if (nextBorders) {
                patch.borderColor = nextBorders;
            }
            if (nextMeta) {
                patch.pointMetadata = nextMeta;
            }
            return patch;
        }

        // Full replacement (e.g., spreadsheet paste) or legacy caller without rowSourceIndices:
        // reconcile identity by label so bindings survive re-imports cleanly.
        const reconciled = reconcilePointIdentity({
            previousLabels: ds.sliceLabels || [],
            previousPointIds: prevPointIds,
            previousMetadata: prevMeta || [],
            nextLabels: newSliceLabels,
            datasetKey: ds.sourceId || ds.label || 'ds',
        });

        let pic = [...prevImageConfigs];
        if (nextLen > pic.length) {
            pic = [...pic, ...Array.from({ length: nextLen - pic.length }, () => getDefaultImageConfig(chartType))];
        } else if (nextLen < pic.length) {
            pic = pic.slice(0, nextLen);
        }

        let bg = [...prevBg];
        if (nextLen > bg.length) {
            bg = [...bg, ...Array(nextLen - bg.length).fill('#1E90FF')];
        } else if (nextLen < bg.length) {
            bg = bg.slice(0, nextLen);
        }

        let pis = [...prevImages];
        if (nextLen > pis.length) {
            pis = [...pis, ...Array(nextLen - pis.length).fill(null)];
        } else if (nextLen < pis.length) {
            pis = pis.slice(0, nextLen);
        }

        const patch: Partial<ExtendedChartDataset> = {
            sliceLabels: newSliceLabels,
            data: newValuesForDataset,
            pointImageConfig: pic,
            pointImages: pis,
            backgroundColor: bg,
            pointIds: reconciled.pointIds,
        };

        if (prevBorders) {
            let borders = [...prevBorders];
            if (nextLen > borders.length) {
                borders = [...borders, ...Array(nextLen - borders.length).fill(darkenColor('#1E90FF', 20))];
            } else if (nextLen < borders.length) {
                borders = borders.slice(0, nextLen);
            }
            patch.borderColor = borders;
        }

        if (prevMeta || reconciled.pointMetadata.some((m) => Object.keys(m).length > 0)) {
            patch.pointMetadata = reconciled.pointMetadata;
        }

        return patch;
    }
};
