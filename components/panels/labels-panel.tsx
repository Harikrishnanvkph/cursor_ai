"use client"

import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { Card, CardContent } from "@/components/ui/card"
import { Slider } from "@/components/ui/slider"
import { useChartStore } from "@/lib/chart-store"
import { useChartActions } from "@/lib/hooks/use-chart-actions"
import { Info } from "lucide-react"
import { PiePanel } from "./pie-panel"
import { setNestedProperty, cn } from "@/lib/utils"
import { useIsModernPanel, MODERN_PANEL_UI } from "@/components/editor/modern-panel-context"
import { useGroupedSettingsTarget } from "./grouped-settings-filter"
import { StylingTab } from "./design-settings/styling-tab"
import { useUIStore } from "@/lib/stores/ui-store"
import { FontSettingSection } from "@/components/ui/font-setting-section"
import { useShallow } from "zustand/react/shallow"

type ConfigPathUpdate = {
    path: string;
    value: any;
};

interface LabelsPanelProps {
    mode?: 'styling' | 'labels'
}

export function LabelsPanel({ mode = 'labels' }: LabelsPanelProps) {
    const isModern = useIsModernPanel()
    const { chartConfig, chartData, chartMode, chartType } = useChartStore(useShallow((s) => ({ chartConfig: s.chartConfig, chartData: s.chartData, chartMode: s.chartMode, chartType: s.chartType })))
    const { updateChartConfig, updateDataset } = useChartActions()
    const { targetIndices, isAllDatasets } = useGroupedSettingsTarget()

    const isGroupedMode = chartMode === 'grouped';
    const isSingleMode = chartMode === 'single';
    const applyToAll = isAllDatasets;

    // Slice-level targeting
    const settingsSliceIndex = useUIStore((s) => s.settingsSliceIndex)
    const isSliceMode = settingsSliceIndex !== null
    const activeDatasetIndex = useChartStore(s => s.activeDatasetIndex)

    // Helper to update customLabelsConfig in chartConfig
    const handleCustomLabelConfigUpdate = (path: string, value: any) => {
        const isAnchorUpdate = path === 'anchor';
        
        if (isSliceMode) {
            // Per-slice override: store only the changed property in sliceLabelOverrides
            const indices = targetIndices.length > 0 ? targetIndices : [activeDatasetIndex]
            indices.forEach((dsIndex: number) => {
                const ds = chartData.datasets[dsIndex]
                if (!ds) return
                const overrides = { ...((ds as any).sliceLabelOverrides || {}) }
                const sliceOverride = { ...(overrides[settingsSliceIndex] || {}) }
                sliceOverride[path] = value
                if (isAnchorUpdate) {
                    delete sliceOverride.x;
                    delete sliceOverride.y;
                }
                overrides[settingsSliceIndex] = sliceOverride
                updateDataset(dsIndex, { sliceLabelOverrides: overrides })
            })
        } else if (!applyToAll) {
            targetIndices.forEach((index: number) => {
                const ds = chartData.datasets[index];
                if (!ds) return;
                let currentConfig = { ...((ds as any).customLabelsConfig || {}) };
                if (isAnchorUpdate) {
                    delete currentConfig.x;
                    delete currentConfig.y;
                }
                const newConfig = setNestedProperty(currentConfig, path, value);
                updateDataset(index, { customLabelsConfig: newConfig });
            });
        } else {
            const fullPath = `plugins.customLabelsConfig.${path}`;
            const currentConfig = useChartStore.getState().getActiveChartConfig();
            let newConfig = setNestedProperty(currentConfig, fullPath, value);
            if (isAnchorUpdate && newConfig.plugins?.customLabelsConfig) {
                newConfig.plugins.customLabelsConfig.x = undefined;
                newConfig.plugins.customLabelsConfig.y = undefined;
            }
            updateChartConfig(newConfig);
            
            // Clear individual dataset overrides for this property when updating globally
            chartData.datasets.forEach((ds: any, index: number) => {
                if (ds && ds.customLabelsConfig && ds.customLabelsConfig[path] !== undefined) {
                    const clonedConfig = { ...ds.customLabelsConfig };
                    delete clonedConfig[path];
                    updateDataset(index, { customLabelsConfig: clonedConfig });
                }
            });

            // Also clear this specific property from all sliceLabelOverrides
            chartData.datasets.forEach((ds: any, index: number) => {
                if (ds && ds.sliceLabelOverrides) {
                    const overrides = { ...ds.sliceLabelOverrides }
                    let changed = false
                    for (const sliceIdx of Object.keys(overrides)) {
                        if (overrides[sliceIdx] && overrides[sliceIdx][path] !== undefined) {
                            overrides[sliceIdx] = { ...overrides[sliceIdx] }
                            delete overrides[sliceIdx][path]
                            // Clean up empty overrides
                            if (Object.keys(overrides[sliceIdx]).length === 0) {
                                delete overrides[sliceIdx]
                            }
                            changed = true
                        }
                    }
                    if (changed) {
                        updateDataset(index, { sliceLabelOverrides: Object.keys(overrides).length > 0 ? overrides : undefined })
                    }
                }
            });
        }
    }

    // Helper to update general chartConfig (for Legend settings)
    const handleConfigUpdate = (path: string, value: any) => {
        const currentConfig = useChartStore.getState().getActiveChartConfig();
        const newConfig = setNestedProperty(currentConfig, path, value);
        updateChartConfig(newConfig);
    };

    const handleUpdateDataset = (datasetIndex: number, property: string, value: any) => {
        updateDataset(datasetIndex, { [property]: value })
    }

    // Apply multiple config updates at once
    const applyConfigUpdates = (updates: ConfigPathUpdate[]) => {
        const currentConfig = useChartStore.getState().getActiveChartConfig();
        let newConfig = { ...currentConfig };
        for (const { path, value } of updates) {
            newConfig = setNestedProperty(newConfig, path, value);
        }
        updateChartConfig(newConfig);
    };

    // Read current custom label config
    let customLabelsConfig = ((chartConfig.plugins as any)?.customLabelsConfig) || {};
    
    // Override with dataset specific config if targeting a specific dataset
    if (!applyToAll) {
        if (targetIndices.length > 0) {
            const ds = chartData.datasets[targetIndices[0]];
            if (ds && (ds as any).customLabelsConfig) {
                // Merge to ensure missing properties fallback to global
                customLabelsConfig = { ...customLabelsConfig, ...(ds as any).customLabelsConfig };
            }
        }
    }

    // Override with per-slice config if a specific slice is selected
    if (isSliceMode) {
        const indices = targetIndices.length > 0 ? targetIndices : [activeDatasetIndex]
        const primaryDs = chartData.datasets[indices[0]]
        if (primaryDs) {
            // First merge dataset-level overrides
            if ((primaryDs as any).customLabelsConfig) {
                customLabelsConfig = { ...customLabelsConfig, ...(primaryDs as any).customLabelsConfig };
            }
            // Then merge slice-level overrides (highest priority)
            const sliceOverride =
                (primaryDs as any).sliceLabelOverrides?.[settingsSliceIndex] ??
                indices
                    .map((idx: number) => (chartData.datasets[idx] as any)?.sliceLabelOverrides?.[settingsSliceIndex])
                    .find(Boolean)
            if (sliceOverride) {
                customLabelsConfig = { ...customLabelsConfig, ...sliceOverride }
            }
        }
    }

    return (
        <div className="space-y-4">
            {mode === 'styling' ? (
                /* ==================== STYLING TAB CONTENT ==================== */
                <StylingTab
                    chartData={chartData}
                    chartConfig={chartConfig}
                    chartType={chartType as any}
                    handleUpdateDataset={handleUpdateDataset}
                    handleConfigUpdate={handleConfigUpdate}
                />
            ) : (
                /* ==================== LABELS TAB CONTENT ==================== */
                <>
                    <Tabs defaultValue="data-labels" className="w-full">
                        <TabsList
                            className={
                                isModern
                                    ? cn("grid w-full grid-cols-2 gap-1 h-auto", MODERN_PANEL_UI.subSegTrack)
                                    : "w-full h-auto p-0 bg-transparent border-b border-gray-200 rounded-none justify-start gap-4"
                            }
                        >
                            <TabsTrigger
                                value="data-labels"
                                className={
                                    isModern
                                        ? cn(
                                              MODERN_PANEL_UI.subSegItemBase,
                                              "data-[state=active]:bg-white data-[state=active]:text-indigo-700 data-[state=active]:font-semibold data-[state=active]:shadow-xs data-[state=active]:ring-1 data-[state=active]:ring-slate-200/70"
                                          )
                                        : "text-xs px-1 pb-2 pt-0 rounded-none bg-transparent border-b-2 border-transparent data-[state=active]:border-blue-500 data-[state=active]:text-blue-600 data-[state=active]:shadow-none data-[state=active]:bg-transparent"
                                }
                            >
                                Data
                            </TabsTrigger>
                            <TabsTrigger
                                value="custom"
                                className={
                                    isModern
                                        ? cn(
                                              MODERN_PANEL_UI.subSegItemBase,
                                              "data-[state=active]:bg-white data-[state=active]:text-indigo-700 data-[state=active]:font-semibold data-[state=active]:shadow-xs data-[state=active]:ring-1 data-[state=active]:ring-slate-200/70"
                                          )
                                        : "text-xs px-1 pb-2 pt-0 rounded-none bg-transparent border-b-2 border-transparent data-[state=active]:border-blue-500 data-[state=active]:text-blue-600 data-[state=active]:shadow-none data-[state=active]:bg-transparent"
                                }
                            >
                                Custom
                            </TabsTrigger>
                        </TabsList>

                        {/* ==================== DATA LABELS TAB ==================== */}
                        <TabsContent value="data-labels" className="space-y-4 mt-4">

                            {/* Show Data Labels Toggle */}
                            <div
                                className={cn(
                                    "flex items-center justify-between p-3 border",
                                    isModern
                                        ? "bg-slate-50/70 rounded-xl border-slate-200/80"
                                        : "bg-blue-50 rounded-lg border-blue-100"
                                )}
                            >
                                <Label
                                    className={cn(
                                        "text-xs font-semibold",
                                        isModern ? "text-slate-800" : "text-sm font-medium text-blue-900"
                                    )}
                                >
                                    Show Data Labels
                                </Label>
                                <Switch
                                    checked={customLabelsConfig.display === true}
                                    onCheckedChange={(checked) => {
                                        if (isGroupedMode && !applyToAll) {
                                            handleCustomLabelConfigUpdate("display", checked);
                                        } else {
                                            applyConfigUpdates([
                                                { path: "plugins.datalabels.display", value: checked },
                                                { path: "plugins.customLabelsConfig.display", value: checked },
                                                { path: "visualSettings.showLabels", value: checked }
                                            ]);
                                        }
                                    }}
                                    className={isModern ? "data-[state=checked]:bg-indigo-600" : "data-[state=checked]:bg-blue-600"}
                                />
                            </div>

                            {/* Position and Content */}
                            <div className="grid grid-cols-2 gap-3">
                                <div className="space-y-1">
                                    <Label className="text-xs font-medium">Position</Label>
                                    <Select
                                        value={customLabelsConfig.anchor || "center"}
                                        onValueChange={(value) => handleCustomLabelConfigUpdate("anchor", value)}
                                    >
                                        <SelectTrigger className="h-8 text-xs">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {/* Hide Top/Bottom for sharp cone funnel since trapezoids don't suit edge labels */}
                                            {!(chartType === 'funnel' && (chartConfig.plugins as any)?.funnel?.coneShape === 'sharp') && (
                                                <SelectItem value="top">Top</SelectItem>
                                            )}
                                            <SelectItem value="center">Center</SelectItem>
                                            {!(chartType === 'funnel' && (chartConfig.plugins as any)?.funnel?.coneShape === 'sharp') && (
                                                <SelectItem value="bottom">Bottom</SelectItem>
                                            )}
                                            <SelectItem value="callout">Callout</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>

                                <div className="space-y-1">
                                    <Label className="text-xs font-medium">Content</Label>
                                    <Select
                                        value={customLabelsConfig.labelContent || "value"}
                                        onValueChange={(value) => handleCustomLabelConfigUpdate("labelContent", value)}
                                    >
                                        <SelectTrigger className="h-8 text-xs">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="value">Value</SelectItem>
                                            <SelectItem value="label">Label</SelectItem>
                                            <SelectItem value="percentage">Percentage</SelectItem>
                                            <SelectItem value="index">Index</SelectItem>
                                            <SelectItem value="dataset">Dataset</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                            </div>

                            {/* Callout Arrow Options - Only show when callout is selected */}
                            {customLabelsConfig.anchor === 'callout' && (
                                <div
                                    className={cn(
                                        "p-3 border space-y-3",
                                        isModern
                                            ? "bg-slate-50/70 rounded-xl border-slate-200/80"
                                            : "bg-blue-50 rounded-lg border-blue-100"
                                    )}
                                >
                                    <p
                                        className={cn(
                                            "text-xs font-semibold",
                                            isModern ? "text-slate-700" : "text-blue-800"
                                        )}
                                    >
                                        Callout Arrow Settings
                                    </p>

                                    <div className="grid grid-cols-2 gap-3">
                                        <div className="flex items-center justify-between">
                                            <Label className="text-xs font-medium">Arrow Line</Label>
                                            <Switch
                                                checked={customLabelsConfig.arrowLine !== false}
                                                onCheckedChange={(checked) => handleCustomLabelConfigUpdate("arrowLine", checked)}
                                                className="data-[state=checked]:bg-blue-600"
                                            />
                                        </div>

                                        <div className="flex items-center justify-between">
                                            <Label className="text-xs font-medium">Arrow Head</Label>
                                            <Switch
                                                checked={customLabelsConfig.arrowHead !== false}
                                                onCheckedChange={(checked) => handleCustomLabelConfigUpdate("arrowHead", checked)}
                                                className="data-[state=checked]:bg-blue-600"
                                            />
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-2 gap-3">
                                        <div className="space-y-1">
                                            <Label className="text-xs font-medium">End Gap</Label>
                                            <Input
                                                type="number"
                                                value={customLabelsConfig.arrowEndGap ?? ''}
                                                onChange={(e) => handleCustomLabelConfigUpdate("arrowEndGap", e.target.value ? Number(e.target.value) : undefined)}
                                                placeholder="8"
                                                className="h-8 text-xs"
                                                min={0}
                                                max={30}
                                            />
                                        </div>

                                        <div className="space-y-1">
                                            <Label className="text-xs font-medium">Arrow Color</Label>
                                            <div className="flex items-center gap-2">
                                                <div className="relative w-6 h-6 shrink-0">
                                                    <div
                                                        className="w-6 h-6 rounded-full border-2 border-white shadow-md cursor-pointer hover:scale-105 transition-transform"
                                                        style={{ backgroundColor: customLabelsConfig.arrowColor || '#333333' }}
                                                    />
                                                    <input
                                                        type="color"
                                                        aria-label="Pick callout arrow color"
                                                        value={customLabelsConfig.arrowColor || '#333333'}
                                                        onChange={(e) => handleCustomLabelConfigUpdate("arrowColor", e.target.value)}
                                                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                                                    />
                                                </div>
                                                <Input
                                                    value={customLabelsConfig.arrowColor || '#333333'}
                                                    onChange={(e) => handleCustomLabelConfigUpdate("arrowColor", e.target.value)}
                                                    className="w-20 h-8 text-xs font-mono uppercase"
                                                    placeholder="#333"
                                                />
                                            </div>
                                        </div>
                                    </div>

                                    <p
                                        className={cn(
                                            "text-[11px]",
                                            isModern ? "text-slate-600" : "text-blue-700"
                                        )}
                                    >
                                        You can drag labels in the chart to reposition them.
                                    </p>
                                </div>
                            )}


                            {/* Shape */}
                            <div className="space-y-1">
                                <Label className="text-xs font-medium">Shape</Label>
                                <Select
                                    value={customLabelsConfig.shape || 'none'}
                                    onValueChange={(value) => handleCustomLabelConfigUpdate("shape", value)}
                                >
                                    <SelectTrigger className="h-8 text-xs">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="rectangle">Rectangle</SelectItem>
                                        <SelectItem value="circle">Circle</SelectItem>
                                        <SelectItem value="star">Star</SelectItem>
                                        <SelectItem value="none">None</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>

                            <FontSettingSection
                                idPrefix="custom-labels"
                                value={{
                                    family: customLabelsConfig.fontFamily,
                                    size: customLabelsConfig.fontSize,
                                    weight: customLabelsConfig.fontWeight,
                                    style: customLabelsConfig.fontStyle,
                                    color: customLabelsConfig.color,
                                    underline: customLabelsConfig.underline,
                                    strikethrough: customLabelsConfig.strikethrough,
                                    textTransform: customLabelsConfig.textTransform,
                                    letterSpacing: customLabelsConfig.letterSpacing,
                                }}
                                defaultFamily="Arial"
                                defaultSize={14}
                                defaultWeight="bold"
                                defaultColor="#000000"
                                sizeMin={6}
                                sizeMax={48}
                                onChange={(patch) => {
                                    if (patch.family !== undefined) handleCustomLabelConfigUpdate("fontFamily", patch.family)
                                    if (patch.size !== undefined) handleCustomLabelConfigUpdate("fontSize", patch.size)
                                    if (patch.weight !== undefined) handleCustomLabelConfigUpdate("fontWeight", patch.weight)
                                    if (patch.style !== undefined) handleCustomLabelConfigUpdate("fontStyle", patch.style)
                                    if (patch.underline !== undefined) handleCustomLabelConfigUpdate("underline", patch.underline)
                                    if (patch.strikethrough !== undefined) handleCustomLabelConfigUpdate("strikethrough", patch.strikethrough)
                                    if (patch.textTransform !== undefined) handleCustomLabelConfigUpdate("textTransform", patch.textTransform)
                                    if (patch.letterSpacing !== undefined) handleCustomLabelConfigUpdate("letterSpacing", patch.letterSpacing)
                                    if (patch.color !== undefined) handleCustomLabelConfigUpdate("color", patch.color)
                                }}
                            />

                            {/* Background and Border Colors (only when shape is not none) */}
                            {customLabelsConfig.shape !== 'none' && (
                                <>
                                    <div className="grid grid-cols-2 gap-3">
                                        <div className="space-y-1">
                                            <Label className="text-xs font-medium">Background</Label>
                                            <div className="flex items-center gap-2">
                                                <div className="relative w-6 h-6 rounded-md border-2 border-white shadow-md hover:scale-110 transition-transform overflow-hidden flex-shrink-0" style={{ backgroundColor: customLabelsConfig.backgroundColor || '#ffffff' }}>
                                                    <input
                                                        id="label-bg-color"
                                                        type="color"
                                                        value={customLabelsConfig.backgroundColor || '#ffffff'}
                                                        onChange={(e) => handleCustomLabelConfigUpdate("backgroundColor", e.target.value)}
                                                        className="absolute -inset-2 w-[200%] h-[200%] opacity-0 cursor-pointer"
                                                    />
                                                </div>
                                                <Input
                                                    value={customLabelsConfig.backgroundColor || '#ffffff'}
                                                    onChange={(e) => handleCustomLabelConfigUpdate("backgroundColor", e.target.value)}
                                                    className="w-20 h-8 text-xs font-mono uppercase"
                                                />
                                            </div>
                                        </div>

                                        <div className="space-y-1">
                                            <Label className="text-xs font-medium">Border</Label>
                                            <div className="flex items-center gap-2">
                                                <div className="relative w-6 h-6 rounded-md border-2 border-white shadow-md hover:scale-110 transition-transform overflow-hidden flex-shrink-0" style={{ backgroundColor: customLabelsConfig.borderColor || '#000000' }}>
                                                    <input
                                                        id="label-border-color"
                                                        type="color"
                                                        value={customLabelsConfig.borderColor || '#000000'}
                                                        onChange={(e) => handleCustomLabelConfigUpdate("borderColor", e.target.value)}
                                                        className="absolute -inset-2 w-[200%] h-[200%] opacity-0 cursor-pointer"
                                                    />
                                                </div>
                                                <Input
                                                    value={customLabelsConfig.borderColor || '#000000'}
                                                    onChange={(e) => handleCustomLabelConfigUpdate("borderColor", e.target.value)}
                                                    className="w-20 h-8 text-xs font-mono uppercase"
                                                />
                                            </div>
                                        </div>
                                    </div>

                                    {/* Border Width, Radius, Padding */}
                                    <div className="grid grid-cols-3 gap-3">
                                        <div className="space-y-1">
                                            <Label className="text-xs font-medium">Border W.</Label>
                                            <Input
                                                type="number"
                                                value={customLabelsConfig.borderWidth || ''}
                                                onChange={(e) => handleCustomLabelConfigUpdate("borderWidth", e.target.value ? Number(e.target.value) : undefined)}
                                                placeholder="2"
                                                className="h-8 text-xs"
                                                min={0}
                                                max={8}
                                            />
                                        </div>

                                        <div className="space-y-1">
                                            <Label className="text-xs font-medium">Radius</Label>
                                            <Input
                                                type="number"
                                                value={customLabelsConfig.borderRadius || ''}
                                                onChange={(e) => handleCustomLabelConfigUpdate("borderRadius", e.target.value ? Number(e.target.value) : undefined)}
                                                placeholder="6"
                                                className="h-8 text-xs"
                                                min={0}
                                                max={20}
                                            />
                                        </div>

                                        <div className="space-y-1">
                                            <Label className="text-xs font-medium">Padding</Label>
                                            <Input
                                                type="number"
                                                value={customLabelsConfig.padding || ''}
                                                onChange={(e) => handleCustomLabelConfigUpdate("padding", e.target.value ? Number(e.target.value) : undefined)}
                                                placeholder="6"
                                                className="h-8 text-xs"
                                                min={0}
                                                max={20}
                                            />
                                        </div>
                                    </div>
                                </>
                            )}
                        </TabsContent>

                        {/* ==================== CUSTOM TAB ==================== */}
                        <TabsContent value="custom" className="space-y-4 mt-4">

                            {/* Prefix & Suffix */}
                            <div className="grid grid-cols-2 gap-3">
                                <div className="space-y-1">
                                    <Label className="text-xs font-medium">Prefix</Label>
                                    <Input
                                        value={customLabelsConfig.prefix || ""}
                                        onChange={(e) => handleCustomLabelConfigUpdate("prefix", e.target.value)}
                                        placeholder="$, #, @"
                                        className="h-8 text-xs"
                                    />
                                </div>

                                <div className="space-y-1">
                                    <Label className="text-xs font-medium">Suffix</Label>
                                    <Input
                                        value={customLabelsConfig.suffix || ""}
                                        onChange={(e) => handleCustomLabelConfigUpdate("suffix", e.target.value)}
                                        placeholder="%, °C, K"
                                        className="h-8 text-xs"
                                    />
                                </div>
                            </div>

                            {/* Separators */}
                            <div className="grid grid-cols-2 gap-3">
                                <div className="space-y-1">
                                    <Label className="text-xs font-medium">Thousands Sep.</Label>
                                    <Input
                                        value={customLabelsConfig.thousandsSeparator || ","}
                                        onChange={(e) => handleCustomLabelConfigUpdate("thousandsSeparator", e.target.value)}
                                        placeholder=","
                                        className="h-8 text-xs"
                                    />
                                </div>

                                <div className="space-y-1">
                                    <Label className="text-xs font-medium">Decimal Sep.</Label>
                                    <Input
                                        value={customLabelsConfig.decimalSeparator || "."}
                                        onChange={(e) => handleCustomLabelConfigUpdate("decimalSeparator", e.target.value)}
                                        placeholder="."
                                        className="h-8 text-xs"
                                    />
                                </div>
                            </div>

                            {/* Decimals and Format */}
                            <div className="grid grid-cols-2 gap-3">
                                <div className="space-y-1">
                                    <Label className="text-xs font-medium">Decimal Places</Label>
                                    <Select
                                        value={String(customLabelsConfig.decimals ?? 0)}
                                        onValueChange={(value) => handleCustomLabelConfigUpdate("decimals", parseInt(value))}
                                    >
                                        <SelectTrigger className="h-8 text-xs">
                                            <SelectValue placeholder="0" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="0">0</SelectItem>
                                            <SelectItem value="1">1</SelectItem>
                                            <SelectItem value="2">2</SelectItem>
                                            <SelectItem value="3">3</SelectItem>
                                            <SelectItem value="4">4</SelectItem>
                                            <SelectItem value="5">5</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>

                                <div className="space-y-1">
                                    <Label className="text-xs font-medium">Number Format</Label>
                                    <Select
                                        value={customLabelsConfig.numberFormat || "default"}
                                        onValueChange={(value) => handleCustomLabelConfigUpdate("numberFormat", value)}
                                    >
                                        <SelectTrigger className="h-8 text-xs">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="default">Default</SelectItem>
                                            <SelectItem value="currency">Currency</SelectItem>
                                            <SelectItem value="percent">Percent</SelectItem>
                                            <SelectItem value="scientific">Scientific</SelectItem>
                                            <SelectItem value="compact">Compact</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                            </div>

                            {/* Currency Symbol */}
                            <div className="space-y-1">
                                <div className="flex items-center gap-1">
                                    <Label className="text-xs font-medium">Currency Symbol</Label>
                                    <TooltipProvider>
                                        <Tooltip delayDuration={200}>
                                            <TooltipTrigger asChild>
                                                <Info className="h-3 w-3 text-muted-foreground cursor-help" />
                                            </TooltipTrigger>
                                            <TooltipContent side="top" className="text-xs">
                                                Set <strong>Number Format</strong> to <strong>Currency</strong> for this to work
                                            </TooltipContent>
                                        </Tooltip>
                                    </TooltipProvider>
                                </div>
                                <Select
                                    value={customLabelsConfig.currencySymbol || "$"}
                                    onValueChange={(value) => handleCustomLabelConfigUpdate("currencySymbol", value)}
                                >
                                    <SelectTrigger className="h-8 text-xs">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="$">$ (USD)</SelectItem>
                                        <SelectItem value="€">€ (EUR)</SelectItem>
                                        <SelectItem value="£">£ (GBP)</SelectItem>
                                        <SelectItem value="¥">¥ (JPY)</SelectItem>
                                        <SelectItem value="₹">₹ (INR)</SelectItem>
                                        <SelectItem value="₽">₽ (RUB)</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>

                            {/* Toggles Row 1 */}
                            <div className="grid grid-cols-2 gap-3">
                                <div className="flex items-center justify-between">
                                    <Label className="text-xs font-medium">Abbreviate Large</Label>
                                    <Switch
                                        checked={customLabelsConfig.abbreviateLargeNumbers || false}
                                        onCheckedChange={(checked) => handleCustomLabelConfigUpdate("abbreviateLargeNumbers", checked)}
                                    />
                                </div>

                                <div className="flex items-center justify-between">
                                    <Label className="text-xs font-medium">Plus Sign</Label>
                                    <Switch
                                        checked={customLabelsConfig.showPlusSign || false}
                                        onCheckedChange={(checked) => handleCustomLabelConfigUpdate("showPlusSign", checked)}
                                    />
                                </div>
                            </div>

                            {/* Custom Formatter */}
                            <div className="space-y-1">
                                <Label className="text-xs font-medium">Custom Formatter</Label>
                                <Textarea
                                    value={customLabelsConfig.customFormatter || ""}
                                    onChange={(e) => handleCustomLabelConfigUpdate("customFormatter", e.target.value)}
                                    placeholder="function(value) { return value + ' units'; }"
                                    className="h-16 text-xs font-mono"
                                />
                            </div>

                            {/* Conditional Formatting */}
                            <div className="space-y-1">
                                <div className="flex items-center gap-1">
                                    <Label className="text-xs font-medium">Conditional Format</Label>
                                    <TooltipProvider>
                                        <Tooltip delayDuration={200}>
                                            <TooltipTrigger asChild>
                                                <Info className="h-3 w-3 text-muted-foreground cursor-help" />
                                            </TooltipTrigger>
                                            <TooltipContent side="top" className="max-w-xs text-xs">
                                                <p className="font-semibold mb-1">Conditional Formatting Features:</p>
                                                <ul className="list-disc pl-3 space-y-0.5">
                                                    <li><code>text</code> - Change label text</li>
                                                    <li><code>color</code> - Change text color</li>
                                                    <li><code>fontSize</code> - Dynamic font size (number)</li>
                                                    <li><code>fontWeight</code> - Bold/normal</li>
                                                    <li><code>backgroundColor</code> - Label background</li>
                                                    <li><code>borderColor</code> - Label border</li>
                                                </ul>
                                                <p className="mt-1 text-muted-foreground">Example:</p>
                                                <code className="block text-[10px] mt-0.5">if (value {'>'} 100) return {'{'} text: 'High', color: '#22c55e', fontSize: 16 {'}'}</code>
                                            </TooltipContent>
                                        </Tooltip>
                                    </TooltipProvider>
                                </div>
                                <Textarea
                                    value={customLabelsConfig.conditionalFormatter || ""}
                                    onChange={(e) => handleCustomLabelConfigUpdate("conditionalFormatter", e.target.value)}
                                    placeholder={`if (value > 100) {\n  return {\n    text: 'High Amount',\n    color: '#22c55e',\n    fontWeight: 'bold'\n  };\n}`}
                                    className="h-20 text-xs font-mono"
                                />
                            </div>
                        </TabsContent>
                    </Tabs>

                    {/* Specialized panel for pie/doughnut in Labels mode */}
                    {(chartType === 'pie' || chartType === 'doughnut') && (
                        <PiePanel />
                    )}
                </>
            )}
        </div>
    )
}
