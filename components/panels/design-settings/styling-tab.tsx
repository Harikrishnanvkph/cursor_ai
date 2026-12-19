import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Slider } from "@/components/ui/slider"
import { Button } from "@/components/ui/button"
import { Palette, CircleDot, Activity, ChevronDown, Brush, Info } from "lucide-react"
import { darkenColor, getHexFromColor } from "@/lib/utils/color-utils"
import { useEffect, useRef, useState } from "react"
import type { ChartType } from "chart.js"
import { useGroupedSettingsTarget } from "@/components/panels/grouped-settings-filter"
import { useChartStore } from "@/lib/chart-store"
import { useUIStore } from "@/lib/stores/ui-store"
import { PATTERN_TYPES, type PatternConfig } from "@/lib/plugins/slice-pattern-plugin"
import { useChartActions } from "@/lib/hooks/use-chart-actions"
import { Switch } from "@/components/ui/switch"
import { FontSettingSection } from "@/components/ui/font-setting-section"

/** Small inline toggle for Point Fill setting — lives inside the Point Settings section */
function PointFillToggle() {
    const chartConfig = useChartStore(s => s.chartConfig)
    const { toggleFillPoints } = useChartActions()
    const fillPoints = chartConfig?.visualSettings?.fillPoints !== false
    return (
        <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-2">
                <CircleDot className="h-3.5 w-3.5 text-gray-500" />
                <Label className="text-xs font-medium text-gray-700">Filled Points</Label>
            </div>
            <Switch
                id="filled-points-toggle"
                checked={fillPoints}
                onCheckedChange={toggleFillPoints}
                size="sm"
                className="data-[state=unchecked]:bg-input/50"
            />
        </div>
    )
}

interface ConfigPathUpdate {
    path: string
    value: any
}

interface StylingTabProps {
    chartData: any
    chartConfig: any
    chartType: ChartType | 'polarArea' | 'radar' | 'scatter' | 'bubble'
    handleUpdateDataset: (datasetIndex: number, property: string, value: any) => void
    handleConfigUpdate: (path: string, value: any) => void
}

/**
 * Safely converts numbers, numeric strings, or Chart.js corner/padding objects to finite numbers,
 * preventing NaN from ever being passed to React inputs.
 */
function toSafeNumber(val: any, fallback = 0): number {
    if (typeof val === 'number') {
        return Number.isFinite(val) ? val : fallback
    }
    if (typeof val === 'object' && val !== null) {
        const corner = val.topLeft ?? val.topRight ?? val.bottomLeft ?? val.bottomRight ?? val.top ?? val.bottom ?? val.left ?? val.right
        if (typeof corner === 'number' && Number.isFinite(corner)) return corner
        return fallback
    }
    if (typeof val === 'string') {
        const parsed = parseFloat(val)
        return Number.isFinite(parsed) ? parsed : fallback
    }
    return fallback
}

function toColorInputHex(color: string): string {
    const hex = getHexFromColor(color || '')
    if (/^#[0-9a-fA-F]{6}$/.test(hex)) return hex
    if (/^#[0-9a-fA-F]{3}$/.test(hex)) {
        return `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`
    }
    return '#000000'
}

export function StylingTab({ chartData, chartConfig, chartType, handleUpdateDataset, handleConfigUpdate }: StylingTabProps) {
    const { updateChartConfig } = useChartActions()

    // Use the shared grouped settings target hook for per-dataset filtering
    const { targetIndices: getTargetDatasetIndicesArray, primaryIndex } = useGroupedSettingsTarget()
    const getTargetDatasetIndices = () => getTargetDatasetIndicesArray

    // Slice-level targeting
    const chartMode = useChartStore(s => s.chartMode)
    const settingsSliceIndex = useUIStore((s) => s.settingsSliceIndex)
    const isSliceMode = settingsSliceIndex !== null

    // Safely get a reference to the primary dataset we are editing to read its current values
    const primaryDataset = chartData.datasets[primaryIndex] || chartData.datasets[0] || {};
    const effectiveChartType = primaryDataset.chartType || primaryDataset.type || chartType;

    const [borderColorMode, setBorderColorMode] = useState<'auto' | 'manual'>(
        () => primaryDataset.borderColorMode || 'auto'
    )
    const [manualBorderColor, setManualBorderColor] = useState('#000000')
    const lastTypedBorderRef = useRef<string | null>(null)

    /**
     * Helper: update a dataset property with per-slice awareness.
     * - If a specific slice is selected, converts scalar property to an array and modifies only that index.
     * - If "All" is selected, applies uniformly to all slices.
     */
    const handleSliceAwareUpdate = (property: string, value: any, defaultValue: any) => {
        if (isSliceMode) {
            // Per-slice update: modify only the selected index
            getTargetDatasetIndices().forEach(index => {
                const ds = chartData.datasets[index]
                if (!ds) return
                const sliceCount = (ds.data || []).length
                const existing = ds[property]
                // Convert to array if needed
                let arr: any[]
                if (Array.isArray(existing)) {
                    arr = [...existing]
                } else {
                    arr = new Array(sliceCount).fill(existing ?? defaultValue)
                }
                // Ensure array is long enough
                while (arr.length < sliceCount) arr.push(defaultValue)
                arr[settingsSliceIndex] = value
                handleUpdateDataset(index, property, arr)
            })
        } else {
            // "All" mode: apply uniformly
            getTargetDatasetIndices().forEach(index => {
                handleUpdateDataset(index, property, value)
            })
        }
    }

    /**
     * Read a property value for the current slice or the whole dataset.
     * If a specific slice is selected, tries to read from the array at that index.
     */
    const readSliceAwareValue = (property: string, defaultValue: any) => {
        const val = primaryDataset[property]
        if (isSliceMode && Array.isArray(val) && settingsSliceIndex < val.length) {
            return val[settingsSliceIndex]
        }
        return Array.isArray(val) ? val[0] : (val ?? defaultValue)
    }

    const rawBorderColor = readSliceAwareValue('borderColor', '#000000')

    useEffect(() => {
        setBorderColorMode(primaryDataset.borderColorMode || 'auto')
    }, [primaryDataset.borderColorMode, primaryIndex])

    useEffect(() => {
        if (typeof rawBorderColor === 'string' && rawBorderColor.trim() !== '') {
            if (lastTypedBorderRef.current === rawBorderColor) {
                lastTypedBorderRef.current = null
                return
            }
            const hex = getHexFromColor(rawBorderColor)
            setManualBorderColor(hex.startsWith('#') ? hex : rawBorderColor)
        } else if (rawBorderColor == null) {
            setManualBorderColor('#000000')
        }
    }, [rawBorderColor, primaryIndex, settingsSliceIndex, primaryDataset.borderColorMode])

    return (
        <div className="space-y-3 mt-4">
            {/* Slice Border Styling - Only for slice-based, bar, and waterfall charts */}
            {(effectiveChartType === 'pie' || effectiveChartType === 'doughnut' || effectiveChartType === 'polarArea' || effectiveChartType === 'bar' || effectiveChartType === 'horizontalBar' || effectiveChartType === 'stackedBar' as any || effectiveChartType === 'waterfall' as any || effectiveChartType === 'pie3d' as any || effectiveChartType === 'doughnut3d' as any || effectiveChartType === 'bar3d' as any || effectiveChartType === 'horizontalBar3d' as any || effectiveChartType === 'gauge' as any || effectiveChartType === 'funnel' as any) && (
                <div className="space-y-3">
                    <div className="flex items-center gap-2 px-3 py-2.5 bg-violet-50/55 rounded-xl border border-violet-200/70">
                        <Palette className="h-4 w-4 text-[#7B4CE8]" />
                        <h3 className="text-xs font-semibold text-slate-800">
                            Border Styling
                        </h3>
                    </div>

                    {/* Border Width and Border Radius - Horizontal Layout */}
                    <div className="grid grid-cols-2 gap-3">
                        {/* Border Width */}
                        <div className="space-y-1">
                            <Label className="text-xs font-medium">Border Width</Label>
                            <div className="flex items-center gap-2">
                                <Input
                                    type="number"
                                    value={toSafeNumber(readSliceAwareValue('borderWidth', 2), 2)}
                                    onChange={(e) => {
                                        const value = e.target.value === '' ? 0 : toSafeNumber(e.target.value, 2)
                                        handleSliceAwareUpdate('borderWidth', value, 2)
                                    }}
                                    className="w-full h-8 text-xs"
                                    placeholder="2"
                                    min={0}
                                    max={10}
                                    step={1}
                                />
                                <span className="text-xs text-gray-500 w-4">px</span>
                            </div>
                        </div>

                        {/* Border Radius */}
                        <div className="space-y-1">
                            <Label className="text-xs font-medium">Border Radius</Label>
                            <div className="flex items-center gap-2">
                                <Input
                                    type="number"
                                    value={toSafeNumber(readSliceAwareValue('borderRadius', 0), 0)}
                                    onChange={(e) => {
                                        const raw = e.target.value === '' ? 0 : toSafeNumber(e.target.value, 0)
                                        const current = readSliceAwareValue('borderRadius', 0)
                                        if (typeof current === 'object' && current !== null) {
                                            handleSliceAwareUpdate('borderRadius', {
                                                topLeft: raw,
                                                topRight: raw,
                                                bottomLeft: current.bottomLeft ?? 0,
                                                bottomRight: current.bottomRight ?? 0,
                                            }, 0)
                                        } else {
                                            handleSliceAwareUpdate('borderRadius', raw, 0)
                                        }
                                    }}
                                    className="w-full h-8 text-xs"
                                    placeholder="0"
                                    min={0}
                                    max={200}
                                    step={1}
                                />
                                <span className="text-xs text-gray-500 w-4">px</span>
                            </div>
                        </div>
                    </div>
 
                    {/* Border Rounding - Only for bar-based charts */}
                    {((effectiveChartType as any) === 'bar' || effectiveChartType === 'horizontalBar' || effectiveChartType === 'stackedBar' || effectiveChartType === 'waterfall' as any || effectiveChartType === 'bar3d' as any || effectiveChartType === 'horizontalBar3d' as any || effectiveChartType === 'funnel' as any) && (
                        <div className="space-y-1.5">
                            <Label className="text-xs font-medium text-slate-700">Border Rounding</Label>
                            <div className="grid grid-cols-2 gap-0.5 p-[3px] bg-slate-100/90 rounded-lg h-8">
                                <button
                                    type="button"
                                    className={`h-full text-xs rounded-[6px] transition-colors cursor-pointer ${readSliceAwareValue('borderSkipped', 'start') === 'start' ? 'bg-white text-[#7B4CE8] font-semibold shadow-2xs' : 'text-slate-600 hover:text-slate-900 font-medium'}`}
                                    onClick={() => handleSliceAwareUpdate('borderSkipped', 'start', 'start')}
                                >
                                    One Side
                                </button>
                                <button
                                    type="button"
                                    className={`h-full text-xs rounded-[6px] transition-colors cursor-pointer ${readSliceAwareValue('borderSkipped', 'start') === false ? 'bg-white text-[#7B4CE8] font-semibold shadow-2xs' : 'text-slate-600 hover:text-slate-900 font-medium'}`}
                                    onClick={() => handleSliceAwareUpdate('borderSkipped', false, 'start')}
                                >
                                    Both Sides
                                </button>
                            </div>
                        </div>
                    )}

                    {/* Border Color */}
                    <div className="space-y-2">
                        <Label className="text-xs font-medium text-slate-700">Border Color</Label>
                        <div className="grid grid-cols-2 gap-0.5 p-[3px] bg-slate-100/90 rounded-lg h-8">
                            <button
                                type="button"
                                className={`h-full text-xs rounded-[6px] transition-colors cursor-pointer ${borderColorMode === 'auto' ? 'bg-white text-[#7B4CE8] font-semibold shadow-2xs' : 'text-slate-600 hover:text-slate-900 font-medium'}`}
                                onClick={() => {
                                    setBorderColorMode('auto')
                                    // Apply auto border colors (darkened background colors)
                                    getTargetDatasetIndices().forEach(index => {
                                        const dataset = chartData.datasets[index];
                                        if (!dataset) return;
                                        const bgColors = Array.isArray(dataset.backgroundColor)
                                            ? dataset.backgroundColor
                                            : [dataset.backgroundColor]
                                        const autoBorderColors = bgColors.map((color: string) => darkenColor(String(color), 20))
                                        handleUpdateDataset(index, 'borderColorMode', 'auto')
                                        handleUpdateDataset(index, 'borderColor', autoBorderColors)
                                    })
                                }}
                            >
                                Auto
                            </button>
                            <button
                                type="button"
                                className={`h-full text-xs rounded-[6px] transition-colors cursor-pointer ${borderColorMode === 'manual' ? 'bg-white text-[#7B4CE8] font-semibold shadow-2xs' : 'text-slate-600 hover:text-slate-900 font-medium'}`}
                                onClick={() => {
                                    setBorderColorMode('manual')
                                    getTargetDatasetIndices().forEach(index => {
                                        handleUpdateDataset(index, 'borderColorMode', 'manual')
                                    })
                                }}
                            >
                                Manual
                            </button>
                        </div>

                        {borderColorMode === 'manual' && (
                            <div className="flex items-center gap-2 h-8">
                                <div className="relative w-6 h-6 rounded-full border-2 border-white shadow-md cursor-pointer hover:scale-110 transition-transform overflow-hidden flex-shrink-0" style={{ backgroundColor: manualBorderColor }}>
                                    <input
                                        type="color"
                                        value={toColorInputHex(manualBorderColor)}
                                        onChange={(e) => {
                                            lastTypedBorderRef.current = e.target.value
                                            setManualBorderColor(e.target.value)
                                            handleSliceAwareUpdate('borderColor', e.target.value, '#000000')
                                        }}
                                        className="absolute -inset-2 w-[200%] h-[200%] opacity-0 cursor-pointer"
                                    />
                                </div>
                                <Input
                                    value={manualBorderColor}
                                    onChange={(e) => {
                                        lastTypedBorderRef.current = e.target.value
                                        setManualBorderColor(e.target.value)
                                        handleSliceAwareUpdate('borderColor', e.target.value, '#000000')
                                    }}
                                    className="h-8 text-xs flex-1"
                                />
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* Point Settings - For all point-based charts */}
            {(effectiveChartType === 'line' || effectiveChartType === 'area' as any || effectiveChartType === 'radar' || effectiveChartType === 'scatter' || effectiveChartType === 'bubble') && (
                <div className="space-y-3">
                    <div className="flex items-center gap-2 px-3 py-2.5 bg-violet-50/55 rounded-xl border border-violet-200/70">
                        <CircleDot className="h-4 w-4 text-[#7B4CE8]" />
                        <h3 className="text-xs font-semibold text-slate-800">
                            Point Markers
                        </h3>
                    </div>

                    {/* Filled Points Toggle */}
                    <PointFillToggle />

                    {/* Row 1: Point Radius, Hover Radius, Border Width */}
                    <div className={`grid gap-3 ${effectiveChartType === 'bubble' ? 'grid-cols-2' : 'grid-cols-3'}`}>
                        {/* Point Radius - not for bubble (bubble uses r value in data) */}
                        {effectiveChartType !== 'bubble' && (
                            <div className="space-y-1">
                                <Label className="text-xs font-medium">Point Radius</Label>
                                <Input
                                    type="number"
                                    value={toSafeNumber(readSliceAwareValue('pointRadius', 5), 5)}
                                    onChange={(e) => {
                                        const value = e.target.value === '' ? 0 : toSafeNumber(e.target.value, 5)
                                        handleSliceAwareUpdate('pointRadius', value, 5)
                                    }}
                                    className="h-8 text-xs"
                                    placeholder="5"
                                    min={0}
                                    max={20}
                                    step={1}
                                />
                            </div>
                        )}

                        <div className="space-y-1">
                            <Label className="text-xs font-medium">Hover Radius</Label>
                            <Input
                                type="number"
                                value={toSafeNumber(readSliceAwareValue('pointHoverRadius', 8), 8)}
                                onChange={(e) => {
                                    const value = e.target.value === '' ? 0 : toSafeNumber(e.target.value, 8)
                                    handleSliceAwareUpdate('pointHoverRadius', value, 8)
                                }}
                                className="h-8 text-xs"
                                placeholder="8"
                                min={0}
                                max={30}
                                step={1}
                            />
                        </div>

                        <div className="space-y-1">
                            <Label className="text-xs font-medium">Border Width</Label>
                            <Input
                                type="number"
                                value={toSafeNumber(readSliceAwareValue('pointBorderWidth', 1), 1)}
                                onChange={(e) => {
                                    const value = e.target.value === '' ? 0 : toSafeNumber(e.target.value, 1)
                                    handleSliceAwareUpdate('pointBorderWidth', value, 1)
                                }}
                                className="h-8 text-xs"
                                placeholder="1"
                                min={0}
                                max={5}
                                step={1}
                            />
                        </div>
                    </div>

                    {/* Row 2: Point Style, Hover Border Width */}
                    <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1">
                            <Label className="text-xs font-medium">Point Style</Label>
                            <Select
                                value={readSliceAwareValue('pointStyle', 'circle')}
                                onValueChange={(value) => {
                                    handleSliceAwareUpdate('pointStyle', value, 'circle')
                                }}
                            >
                                <SelectTrigger className="h-8 text-xs">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="circle">Circle</SelectItem>
                                    <SelectItem value="cross">Cross</SelectItem>
                                    <SelectItem value="crossRot">Cross (Rotated)</SelectItem>
                                    <SelectItem value="dash">Dash</SelectItem>
                                    <SelectItem value="line">Line</SelectItem>
                                    <SelectItem value="rect">Rectangle</SelectItem>
                                    <SelectItem value="rectRounded">Rounded Rectangle</SelectItem>
                                    <SelectItem value="rectRot">Diamond</SelectItem>
                                    <SelectItem value="star">Star</SelectItem>
                                    <SelectItem value="triangle">Triangle</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>

                        <div className="space-y-1">
                            <Label className="text-xs font-medium">Hover Border Width</Label>
                            <Input
                                type="number"
                                value={toSafeNumber(readSliceAwareValue('pointHoverBorderWidth', 2), 2)}
                                onChange={(e) => {
                                    const value = e.target.value === '' ? 0 : toSafeNumber(e.target.value, 2)
                                    handleSliceAwareUpdate('pointHoverBorderWidth', value, 2)
                                }}
                                className="h-8 text-xs"
                                placeholder="2"
                                min={0}
                                max={10}
                                step={1}
                            />
                        </div>
                    </div>

                    {/* Bubble-specific settings */}
                    {effectiveChartType === 'bubble' && (
                        <div className="pt-2 border-t border-slate-100 space-y-3">
                            <div className="text-xs font-medium text-slate-700">Bubble Size Range</div>
                            <div className="grid grid-cols-2 gap-3">
                                <div className="space-y-1">
                                    <Label className="text-xs font-medium">Min Radius</Label>
                                    <Input
                                        type="number"
                                        value={toSafeNumber((chartConfig as any)?.elements?.point?.radius, 3)}
                                        onChange={(e) => {
                                            const value = e.target.value === '' ? 0 : toSafeNumber(e.target.value, 3)
                                            handleConfigUpdate('elements.point.radius', value)
                                        }}
                                        className="h-8 text-xs"
                                        placeholder="3"
                                        min={1}
                                        max={20}
                                        step={1}
                                    />
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-xs font-medium">Max Radius</Label>
                                    <Input
                                        type="number"
                                        value={toSafeNumber((chartConfig as any)?.elements?.point?.hoverRadius, 20)}
                                        onChange={(e) => {
                                            const value = e.target.value === '' ? 0 : toSafeNumber(e.target.value, 20)
                                            handleConfigUpdate('elements.point.hoverRadius', value)
                                        }}
                                        className="h-8 text-xs"
                                        placeholder="20"
                                        min={5}
                                        max={50}
                                        step={1}
                                    />
                                </div>
                            </div>
                            <p className="text-xs text-gray-500 italic">
                                Tip: The 'r' value in your data controls individual bubble sizes.
                            </p>
                        </div>
                    )}
                </div>
            )}

            {/* Line Properties - Only for line, area, radar, and timeline charts */}
            {(effectiveChartType === 'line' || effectiveChartType === 'area' as any || effectiveChartType === 'radar' || (effectiveChartType as any) === 'timeline') && (
                <div className="space-y-3">
                    <div className="flex items-center gap-2 px-3 py-2.5 bg-violet-50/55 rounded-xl border border-violet-200/70">
                        <Activity className="h-4 w-4 text-[#7B4CE8]" />
                        <h3 className="text-xs font-semibold text-slate-800">
                            Line Properties
                        </h3>
                    </div>

                    <div className="grid grid-cols-3 gap-3">
                        <div className="space-y-1">
                            <Label className="text-xs font-medium">Line Width</Label>
                            <Input
                                type="number"
                                value={toSafeNumber(primaryDataset.borderWidth, 2)}
                                onChange={(e) => {
                                    const value = e.target.value === '' ? 0 : toSafeNumber(e.target.value, 2)
                                    getTargetDatasetIndices().forEach(index => {
                                        handleUpdateDataset(index, 'borderWidth', value)
                                    })
                                }}
                                className="h-8 text-xs"
                                placeholder="2"
                                min={0}
                                max={10}
                                step={1}
                            />
                        </div>

                        <div className="space-y-1">
                            <Label className="text-xs font-medium">Line Tension</Label>
                            <Slider
                                value={[toSafeNumber(primaryDataset.tension, 0)]}
                                onValueChange={([value]) => {
                                    getTargetDatasetIndices().forEach(index => {
                                        handleUpdateDataset(index, 'tension', value)
                                    })
                                }}
                                min={0}
                                max={1}
                                step={0.1}
                                className="mt-2"
                            />
                            <div className="text-xs text-gray-500 mt-1">{toSafeNumber(primaryDataset.tension, 0).toFixed(1)}</div>
                        </div>

                        <div className="space-y-1">
                            <Label className="text-xs font-medium">Line Style</Label>
                            <Select
                                value={
                                    primaryDataset.borderDash
                                        ? (JSON.stringify(primaryDataset.borderDash) === JSON.stringify([5, 5]) ? 'dashed' : 'dotted')
                                        : 'solid'
                                }
                                onValueChange={(value) => {
                                    const borderDash = value === 'solid' ? undefined : value === 'dashed' ? [5, 5] : [2, 2]
                                    getTargetDatasetIndices().forEach(index => {
                                        handleUpdateDataset(index, 'borderDash', borderDash)
                                    })
                                }}
                            >
                                <SelectTrigger className="h-8 text-xs">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="solid">Solid</SelectItem>
                                    <SelectItem value="dashed">Dashed</SelectItem>
                                    <SelectItem value="dotted">Dotted</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                    </div>

                    {/* Area Fill Settings - For area, line, and timeline charts */}
                    {(effectiveChartType === 'area' as any || effectiveChartType === 'line' as any || (effectiveChartType as any) === 'timeline') && (
                        <div className="pt-2 border-t border-slate-100 space-y-3">
                            <div className="flex items-center justify-between">
                                <div className="text-xs font-semibold text-slate-700">Area Fill Settings</div>
                                <div className="flex items-center gap-1 bg-gray-100 p-0.5 rounded-md border border-gray-200">
                                    {(effectiveChartType === 'line' || (effectiveChartType as any) === 'timeline') && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                getTargetDatasetIndices().forEach(index => {
                                                    handleUpdateDataset(index, 'fill', false)
                                                    handleUpdateDataset(index, 'gradientFill', false)
                                                })
                                            }}
                                            className={`px-2 py-0.5 text-[10px] font-medium rounded transition-all ${
                                                !primaryDataset.fill ? 'bg-white text-[#7B4CE8] shadow-2xs' : 'text-gray-500 hover:text-gray-800'
                                            }`}
                                        >
                                            None
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        onClick={() => {
                                            getTargetDatasetIndices().forEach(index => {
                                                handleUpdateDataset(index, 'fill', 'origin')
                                                handleUpdateDataset(index, 'gradientFill', false)
                                            })
                                        }}
                                        className={`px-2 py-0.5 text-[10px] font-medium rounded transition-all ${
                                            (effectiveChartType === 'area' ? !primaryDataset.gradientFill : (primaryDataset.fill && !primaryDataset.gradientFill))
                                                ? 'bg-white text-[#7B4CE8] shadow-2xs' 
                                                : 'text-gray-500 hover:text-gray-800'
                                        }`}
                                    >
                                        Solid
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            getTargetDatasetIndices().forEach(index => {
                                                handleUpdateDataset(index, 'fill', 'origin')
                                                handleUpdateDataset(index, 'gradientFill', true)
                                            })
                                        }}
                                        className={`px-2 py-0.5 text-[10px] font-medium rounded transition-all ${
                                            primaryDataset.gradientFill ? 'bg-white text-[#7B4CE8] shadow-2xs' : 'text-gray-500 hover:text-gray-800'
                                        }`}
                                    >
                                        Gradient
                                    </button>
                                </div>
                            </div>

                            {/* When Gradient Fill is Active */}
                            {primaryDataset.gradientFill ? (
                                <div className="space-y-3 p-2.5 bg-violet-50/50 rounded-xl border border-violet-200/60">
                                    <div className="space-y-1">
                                        <Label className="text-xs font-medium text-slate-700">Gradient Preset</Label>
                                        <Select
                                            value={primaryDataset.gradientPreset || 'subtle'}
                                            onValueChange={(val) => {
                                                let top = 0.45;
                                                let bottom = 0.0;
                                                if (val === 'vibrant') { top = 0.75; bottom = 0.05; }
                                                else if (val === 'soft') { top = 0.25; bottom = 0.0; }
                                                getTargetDatasetIndices().forEach(index => {
                                                    handleUpdateDataset(index, 'gradientPreset', val);
                                                    if (val !== 'custom') {
                                                        handleUpdateDataset(index, 'gradientTopOpacity', top);
                                                        handleUpdateDataset(index, 'gradientBottomOpacity', bottom);
                                                    }
                                                });
                                            }}
                                        >
                                            <SelectTrigger className="h-8 text-xs bg-white">
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="subtle">Subtle Glow (Top 45% → Base 0%)</SelectItem>
                                                <SelectItem value="vibrant">Vibrant Glow (Top 75% → Base 5%)</SelectItem>
                                                <SelectItem value="soft">Soft Tint (Top 25% → Base 0%)</SelectItem>
                                                <SelectItem value="custom">Custom Opacity...</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>

                                    <div className="grid grid-cols-2 gap-3 pt-1">
                                        <div className="space-y-1">
                                            <div className="flex justify-between text-[11px] font-medium text-gray-700">
                                                <span>Peak (Top)</span>
                                                <span>{Math.round((primaryDataset.gradientTopOpacity ?? 0.45) * 100)}%</span>
                                            </div>
                                            <Slider
                                                value={[Math.round((primaryDataset.gradientTopOpacity ?? 0.45) * 100)]}
                                                onValueChange={([val]) => {
                                                    getTargetDatasetIndices().forEach(index => {
                                                        handleUpdateDataset(index, 'gradientPreset', 'custom');
                                                        handleUpdateDataset(index, 'gradientTopOpacity', val / 100);
                                                    });
                                                }}
                                                min={10}
                                                max={100}
                                                step={5}
                                                className="mt-1"
                                            />
                                        </div>

                                        <div className="space-y-1">
                                            <div className="flex justify-between text-[11px] font-medium text-gray-700">
                                                <span>Base (Bottom)</span>
                                                <span>{Math.round((primaryDataset.gradientBottomOpacity ?? 0.0) * 100)}%</span>
                                            </div>
                                            <Slider
                                                value={[Math.round((primaryDataset.gradientBottomOpacity ?? 0.0) * 100)]}
                                                onValueChange={([val]) => {
                                                    getTargetDatasetIndices().forEach(index => {
                                                        handleUpdateDataset(index, 'gradientPreset', 'custom');
                                                        handleUpdateDataset(index, 'gradientBottomOpacity', val / 100);
                                                    });
                                                }}
                                                min={0}
                                                max={50}
                                                step={5}
                                                className="mt-1"
                                            />
                                        </div>
                                    </div>

                                    <div className="space-y-1 pt-1">
                                        <Label className="text-xs font-medium">Fill Target</Label>
                                        <Select
                                            value={primaryDataset.fill === '-1' ? 'stack' : primaryDataset.fill === 'end' ? 'end' : 'origin'}
                                            onValueChange={(value) => {
                                                const fillValue = value === 'stack' ? '-1' : value;
                                                getTargetDatasetIndices().forEach(index => {
                                                    handleUpdateDataset(index, 'fill', fillValue);
                                                });
                                            }}
                                        >
                                            <SelectTrigger className="h-8 text-xs bg-white">
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="origin">Origin (Baseline)</SelectItem>
                                                <SelectItem value="stack">Stacked (Previous Dataset)</SelectItem>
                                                <SelectItem value="end">End (Top)</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>
                                </div>
                            ) : (!primaryDataset.fill && (effectiveChartType === 'line' || (effectiveChartType as any) === 'timeline')) ? (
                                <p className="text-xs text-gray-500 italic py-1">No fill under line. Click <strong>Solid</strong> or <strong>Gradient</strong> above to add an area fill.</p>
                            ) : (
                                /* When Solid Fill is Active */
                                <div className="grid grid-cols-2 gap-3">
                                    <div className="space-y-1">
                                        <Label className="text-xs font-medium">Fill Target</Label>
                                        <Select
                                            value={
                                                primaryDataset.fill === '-1' ? 'stack' :
                                                    primaryDataset.fill === 'end' ? 'end' : 'origin'
                                            }
                                            onValueChange={(value) => {
                                                const fillValue = value === 'stack' ? '-1' : value
                                                getTargetDatasetIndices().forEach(index => {
                                                    handleUpdateDataset(index, 'fill', fillValue)
                                                })
                                            }}
                                        >
                                            <SelectTrigger className="h-8 text-xs">
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="origin">Origin (Baseline)</SelectItem>
                                                <SelectItem value="stack">Stacked (Previous Dataset)</SelectItem>
                                                <SelectItem value="end">End (Top)</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>

                                    <div className="space-y-1">
                                        <Label className="text-xs font-medium">Fill Opacity</Label>
                                        <div className="flex items-center gap-2">
                                            <Slider
                                                value={[(() => {
                                                    const bgColor = primaryDataset.backgroundColor
                                                    const firstColor = Array.isArray(bgColor) ? bgColor[0] : bgColor
                                                    if (typeof firstColor === 'string') {
                                                        if (firstColor.startsWith('rgba')) {
                                                            const match = firstColor.match(/rgba?\([^,]+,[^,]+,[^,]+,\s*([\d.]+)\)/)
                                                            return match ? Math.round(parseFloat(match[1]) * 100) : 60
                                                        }
                                                        if (firstColor.startsWith('#')) return 100
                                                    }
                                                    return 60
                                                })()]}
                                                onValueChange={([value]) => {
                                                    const opacity = value / 100
                                                    const convertColorToRgba = (color: string): string => {
                                                        if (!color) return `rgba(59, 130, 246, ${opacity})`
                                                        let r = 59, g = 130, b = 246
                                                        if (color.startsWith('#')) {
                                                            const hex = color.replace('#', '')
                                                            r = parseInt(hex.substring(0, 2), 16)
                                                            g = parseInt(hex.substring(2, 4), 16)
                                                            b = parseInt(hex.substring(4, 6), 16)
                                                        } else if (color.startsWith('rgba') || color.startsWith('rgb')) {
                                                            const match = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/)
                                                            if (match) {
                                                                r = parseInt(match[1])
                                                                g = parseInt(match[2])
                                                                b = parseInt(match[3])
                                                            }
                                                        }
                                                        return `rgba(${r}, ${g}, ${b}, ${opacity})`
                                                    }
                                                    getTargetDatasetIndices().forEach(index => {
                                                        const dataset = chartData.datasets[index];
                                                        if (!dataset) return;
                                                        const bgColors = dataset.backgroundColor
                                                        if (Array.isArray(bgColors)) {
                                                            const newColors = bgColors.map((c: string) => convertColorToRgba(c))
                                                            handleUpdateDataset(index, 'backgroundColor', newColors)
                                                        } else {
                                                            handleUpdateDataset(index, 'backgroundColor', convertColorToRgba(bgColors))
                                                        }
                                                    })
                                                }}
                                                min={0}
                                                max={100}
                                                step={5}
                                                className="mt-2 flex-1"
                                            />
                                            <div className="text-xs text-gray-500 mt-2 w-8 text-right">
                                                {(() => {
                                                    const bgColor = primaryDataset.backgroundColor
                                                    const firstColor = Array.isArray(bgColor) ? bgColor[0] : bgColor
                                                    if (typeof firstColor === 'string') {
                                                        if (firstColor.startsWith('rgba')) {
                                                            const match = firstColor.match(/rgba?\([^,]+,[^,]+,[^,]+,\s*([\d.]+)\)/)
                                                            return match ? Math.round(parseFloat(match[1]) * 100) : 60
                                                        }
                                                        if (firstColor.startsWith('#')) return 100
                                                    }
                                                    return 60
                                                })()}%
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>
                    )}
                </div>
            )}

            {/* 3D Effect Settings - Only for pie3d and doughnut3d */}
            {(effectiveChartType === 'pie3d' as any || effectiveChartType === 'doughnut3d' as any) && (
                <div className="space-y-3">
                    <div className="flex items-center gap-2 px-3 py-2.5 bg-violet-50/55 rounded-xl border border-violet-200/70">
                        <svg className="h-4 w-4 text-[#7B4CE8]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <ellipse cx="12" cy="10" rx="10" ry="6" />
                            <path d="M2 10v4c0 3.31 4.48 6 10 6s10-2.69 10-6v-4" />
                        </svg>
                        <h3 className="text-xs font-semibold text-slate-800">
                            3D Effect Settings
                        </h3>
                    </div>

                    {/* Depth */}
                    <div className="space-y-1">
                        <div className="flex items-center justify-between">
                            <Label className="text-xs font-medium">Depth</Label>
                            <span className="text-xs text-gray-500">{(chartConfig.plugins as any)?.pie3d?.depth ?? 20}px</span>
                        </div>
                        <Slider
                            value={[Number((chartConfig.plugins as any)?.pie3d?.depth ?? 20)]}
                            onValueChange={([value]) => handleConfigUpdate('plugins.pie3d.depth', value)}
                            min={1}
                            max={200}
                            step={1}
                        />
                    </div>

                    {/* Tilt */}
                    <div className="space-y-1">
                        <div className="flex items-center justify-between">
                            <Label className="text-xs font-medium">Tilt Angle</Label>
                            <span className="text-xs text-gray-500">{Math.round((1 - Number((chartConfig.plugins as any)?.pie3d?.tilt ?? 0.75)) * 100)}°</span>
                        </div>
                        <Slider
                            value={[Number((chartConfig.plugins as any)?.pie3d?.tilt ?? 0.75)]}
                            onValueChange={([value]) => handleConfigUpdate('plugins.pie3d.tilt', value)}
                            min={0.4}
                            max={1.0}
                            step={0.05}
                        />
                        <div className="flex justify-between text-[10px] text-gray-400">
                            <span>More tilted</span>
                            <span>Flat</span>
                        </div>
                    </div>

                    {/* Wall Darkening */}
                    <div className="space-y-1">
                        <div className="flex items-center justify-between">
                            <Label className="text-xs font-medium">Wall Darkening</Label>
                            <span className="text-xs text-gray-500">{Math.round(Number((chartConfig.plugins as any)?.pie3d?.darken ?? 0.25) * 100)}%</span>
                        </div>
                        <Slider
                            value={[Number((chartConfig.plugins as any)?.pie3d?.darken ?? 0.25)]}
                            onValueChange={([value]) => handleConfigUpdate('plugins.pie3d.darken', value)}
                            min={0}
                            max={0.6}
                            step={0.05}
                        />
                    </div>

                    {/* Shadow Settings */}
                    <div className="pt-2 border-t border-slate-100 space-y-3">
                        <div className="text-xs font-medium text-slate-700">Shadow</div>

                        <div className="space-y-3">
                            {/* Shadow Blur */}
                            <div className="space-y-1">
                                <Label className="text-xs font-medium">Blur</Label>
                                <div className="flex items-center gap-2">
                                    <Slider
                                        value={[Number((chartConfig.plugins as any)?.pie3d?.shadowBlur ?? 10)]}
                                        onValueChange={([value]) => handleConfigUpdate('plugins.pie3d.shadowBlur', value)}
                                        min={0}
                                        max={40}
                                        step={1}
                                        className="flex-1"
                                    />
                                    <span className="text-xs text-gray-500 w-6 text-right">{(chartConfig.plugins as any)?.pie3d?.shadowBlur ?? 10}</span>
                                </div>
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                                {/* Shadow Offset X */}
                                <div className="space-y-1">
                                    <Label className="text-xs font-medium">Offset X</Label>
                                    <div className="flex items-center gap-2">
                                        <Slider
                                            value={[Number((chartConfig.plugins as any)?.pie3d?.shadowOffsetX ?? 0)]}
                                            onValueChange={([value]) => handleConfigUpdate('plugins.pie3d.shadowOffsetX', value)}
                                            min={-30}
                                            max={30}
                                            step={1}
                                            className="flex-1"
                                        />
                                        <span className="text-xs text-gray-500 w-6 text-right">{(chartConfig.plugins as any)?.pie3d?.shadowOffsetX ?? 0}</span>
                                    </div>
                                </div>

                                {/* Shadow Offset Y */}
                                <div className="space-y-1">
                                    <Label className="text-xs font-medium">Offset Y</Label>
                                    <div className="flex items-center gap-2">
                                        <Slider
                                            value={[Number((chartConfig.plugins as any)?.pie3d?.shadowOffsetY ?? 5)]}
                                            onValueChange={([value]) => handleConfigUpdate('plugins.pie3d.shadowOffsetY', value)}
                                            min={-30}
                                            max={30}
                                            step={1}
                                            className="flex-1"
                                        />
                                        <span className="text-xs text-gray-500 w-6 text-right">{(chartConfig.plugins as any)?.pie3d?.shadowOffsetY ?? 5}</span>
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Shadow Color */}
                        <div className="space-y-1">
                            <Label className="text-xs font-medium">Shadow Color</Label>
                            <div className="flex items-center gap-2 h-8">
                                <div className="relative w-6 h-6 rounded-full border-2 border-white shadow-md cursor-pointer hover:scale-110 transition-transform overflow-hidden flex-shrink-0" style={{ backgroundColor: (chartConfig.plugins as any)?.pie3d?.shadowColor || 'rgba(0,0,0,0.3)' }}>
                                    <input
                                        type="color"
                                        value="#000000"
                                        onChange={(e) => {
                                            // Convert hex to rgba with 0.3 alpha
                                            const hex = e.target.value;
                                            const r = parseInt(hex.slice(1, 3), 16);
                                            const g = parseInt(hex.slice(3, 5), 16);
                                            const b = parseInt(hex.slice(5, 7), 16);
                                            handleConfigUpdate('plugins.pie3d.shadowColor', `rgba(${r},${g},${b},0.3)`);
                                        }}
                                        className="absolute -inset-2 w-[200%] h-[200%] opacity-0 cursor-pointer"
                                    />
                                </div>
                                <Input
                                    value={(chartConfig.plugins as any)?.pie3d?.shadowColor || 'rgba(0,0,0,0.3)'}
                                    onChange={(e) => handleConfigUpdate('plugins.pie3d.shadowColor', e.target.value)}
                                    className="h-8 text-xs flex-1"
                                    placeholder="rgba(0,0,0,0.3)"
                                />
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* 3D Bar Effect Settings - Only for bar3d and horizontalBar3d */}
            {(effectiveChartType === 'bar3d' as any || effectiveChartType === 'horizontalBar3d' as any) && (
                <div className="space-y-3 mt-4 border-gray-100">
                    <div className="flex items-center gap-2 px-3 py-2.5 bg-violet-50/55 rounded-xl border border-violet-200/70">
                        <svg className="h-4 w-4 text-[#7B4CE8]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
                            <polyline points="3.29 7 12 12 20.71 7" />
                            <line x1="12" y1="22" x2="12" y2="12" />
                        </svg>
                        <h3 className="text-xs font-semibold text-slate-800">
                            3D Bar Settings
                        </h3>
                    </div>

                    {/* Depth */}
                    <div className="space-y-1">
                        <div className="flex items-center justify-between">
                            <Label className="text-xs font-medium">3D Depth</Label>
                            <span className="text-xs text-gray-500">{(chartConfig.plugins as any)?.bar3d?.depth ?? 12}px</span>
                        </div>
                        <Slider
                            value={[Number((chartConfig.plugins as any)?.bar3d?.depth ?? 12)]}
                            onValueChange={([value]) => handleConfigUpdate('plugins.bar3d.depth', value)}
                            min={1}
                            max={100}
                            step={1}
                        />
                    </div>

                    {/* Angle */}
                    <div className="space-y-1">
                        <div className="flex items-center justify-between">
                            <Label className="text-xs font-medium">Perspective Angle</Label>
                            <span className="text-xs text-gray-500">{(chartConfig.plugins as any)?.bar3d?.angle ?? 45}°</span>
                        </div>
                        <Slider
                            value={[Number((chartConfig.plugins as any)?.bar3d?.angle ?? 45)]}
                            onValueChange={([value]) => handleConfigUpdate('plugins.bar3d.angle', value)}
                            min={0}
                            max={90}
                            step={5}
                        />
                        <div className="flex justify-between text-[10px] text-gray-400">
                            <span>Sideways</span>
                            <span>Frontal</span>
                        </div>
                    </div>

                    {/* Shading */}
                    <div className="space-y-1">
                        <div className="flex items-center justify-between">
                            <Label className="text-xs font-medium">3D Shading (Darken)</Label>
                            <span className="text-xs text-gray-500">{Math.round(Number((chartConfig.plugins as any)?.bar3d?.darken ?? 0.2) * 100)}%</span>
                        </div>
                        <Slider
                            value={[Number((chartConfig.plugins as any)?.bar3d?.darken ?? 0.2)]}
                            onValueChange={([value]) => handleConfigUpdate('plugins.bar3d.darken', value)}
                            min={0}
                            max={0.5}
                            step={0.05}
                        />
                    </div>

                    {/* Shadow Settings for 3D Bars */}
                    <div className="pt-2 border-t border-slate-100 space-y-3">
                        <div className="text-xs font-medium text-slate-700">Shadow</div>

                        <div className="space-y-3">
                            {/* Shadow Blur */}
                            <div className="space-y-1">
                                <Label className="text-xs font-medium">Blur</Label>
                                <div className="flex items-center gap-2">
                                    <Slider
                                        value={[Number((chartConfig.plugins as any)?.bar3d?.shadowBlur ?? 10)]}
                                        onValueChange={([value]) => handleConfigUpdate('plugins.bar3d.shadowBlur', value)}
                                        min={0}
                                        max={40}
                                        step={1}
                                        className="flex-1"
                                    />
                                    <span className="text-xs text-gray-500 w-6 text-right">{(chartConfig.plugins as any)?.bar3d?.shadowBlur ?? 10}</span>
                                </div>
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                                {/* Shadow Offset X */}
                                <div className="space-y-1">
                                    <Label className="text-xs font-medium">Offset X</Label>
                                    <div className="flex items-center gap-2">
                                        <Slider
                                            value={[Number((chartConfig.plugins as any)?.bar3d?.shadowOffsetX ?? 0)]}
                                            onValueChange={([value]) => handleConfigUpdate('plugins.bar3d.shadowOffsetX', value)}
                                            min={-30}
                                            max={30}
                                            step={1}
                                            className="flex-1"
                                        />
                                        <span className="text-xs text-gray-500 w-6 text-right">{(chartConfig.plugins as any)?.bar3d?.shadowOffsetX ?? 0}</span>
                                    </div>
                                </div>

                                {/* Shadow Offset Y */}
                                <div className="space-y-1">
                                    <Label className="text-xs font-medium">Offset Y</Label>
                                    <div className="flex items-center gap-2">
                                        <Slider
                                            value={[Number((chartConfig.plugins as any)?.bar3d?.shadowOffsetY ?? 5)]}
                                            onValueChange={([value]) => handleConfigUpdate('plugins.bar3d.shadowOffsetY', value)}
                                            min={-30}
                                            max={30}
                                            step={1}
                                            className="flex-1"
                                        />
                                        <span className="text-xs text-gray-500 w-6 text-right">{(chartConfig.plugins as any)?.bar3d?.shadowOffsetY ?? 5}</span>
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Shadow Color */}
                        <div className="space-y-1">
                            <Label className="text-xs font-medium">Shadow Color</Label>
                            <div className="flex items-center gap-2 h-8">
                                <div className="relative w-6 h-6 rounded-full border-2 border-white shadow-md cursor-pointer hover:scale-110 transition-transform overflow-hidden flex-shrink-0" style={{ backgroundColor: (chartConfig.plugins as any)?.bar3d?.shadowColor || 'rgba(0,0,0,0.3)' }}>
                                    <input
                                        type="color"
                                        value="#000000"
                                        onChange={(e) => {
                                            const hex = e.target.value;
                                            const r = parseInt(hex.slice(1, 3), 16);
                                            const g = parseInt(hex.slice(3, 5), 16);
                                            const b = parseInt(hex.slice(5, 7), 16);
                                            handleConfigUpdate('plugins.bar3d.shadowColor', `rgba(${r},${g},${b},0.3)`);
                                        }}
                                        className="absolute -inset-2 w-[200%] h-[200%] opacity-0 cursor-pointer"
                                    />
                                </div>
                                <Input
                                    value={(chartConfig.plugins as any)?.bar3d?.shadowColor || 'rgba(0,0,0,0.3)'}
                                    onChange={(e) => handleConfigUpdate('plugins.bar3d.shadowColor', e.target.value)}
                                    className="h-8 text-xs flex-1"
                                    placeholder="rgba(0,0,0,0.3)"
                                />
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Funnel Chart Settings - Only for funnel charts */}
            {(effectiveChartType === 'funnel' as any) && (
                <div className="space-y-3 mt-4">
                    <div className="flex items-center gap-2 px-3 py-2.5 bg-violet-50/55 rounded-xl border border-violet-200/70">
                        <svg className="h-4 w-4 text-[#7B4CE8]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
                        </svg>
                        <h3 className="text-xs font-semibold text-slate-800">
                            Funnel Styling
                        </h3>
                    </div>

                    {/* Cone Shape */}
                    <div className="space-y-1">
                        <Label className="text-xs font-medium">Cone Shape</Label>
                        <Select
                            value={(chartConfig.plugins as any)?.funnel?.coneShape || 'box'}
                            onValueChange={(value) => handleConfigUpdate('plugins.funnel.coneShape', value)}
                        >
                            <SelectTrigger className="h-8 text-xs">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="box">Box (Rectangular)</SelectItem>
                                <SelectItem value="sharp">Sharp (Trapezoid)</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>

                    {/* Show Connectors Toggle - Only if not sharp cone */}
                    {(chartConfig.plugins as any)?.funnel?.coneShape !== 'sharp' && (
                        <>
                            <div className="flex items-center justify-between p-2 mt-2 bg-gray-50 rounded-md border border-gray-100">
                                <Label className="text-xs font-medium text-gray-700">Show Connectors</Label>
                                <Switch
                                    checked={(chartConfig.plugins as any)?.funnel?.showConnectors !== false}
                                    onCheckedChange={(checked) => handleConfigUpdate('plugins.funnel.showConnectors', checked)}
                                    size="sm"
                                />
                            </div>

                            {/* Connector Color and Opacity (if connectors are shown) */}
                            {(chartConfig.plugins as any)?.funnel?.showConnectors !== false && (
                                <div className="grid grid-cols-2 gap-4 mt-3">
                                    {/* Connector Color */}
                                    <div className="space-y-2">
                                        <div className="flex items-center h-5">
                                            <Label className="text-xs font-medium text-gray-700">Connector Color</Label>
                                        </div>
                                        <div className="flex items-center h-8">
                                            <div className="relative w-8 h-8 rounded-full border-2 border-white shadow-md cursor-pointer hover:scale-110 transition-transform overflow-hidden flex-shrink-0" style={{ backgroundColor: (chartConfig.plugins as any)?.funnel?.connectorColor || 'rgba(0,0,0,0.08)' }}>
                                                <input
                                                    type="color"
                                                    value={(chartConfig.plugins as any)?.funnel?.connectorColor?.startsWith('rgba') ? '#000000' : ((chartConfig.plugins as any)?.funnel?.connectorColor || '#000000')}
                                                    onChange={(e) => {
                                                        const hex = e.target.value;
                                                        const r = parseInt(hex.slice(1, 3), 16);
                                                        const g = parseInt(hex.slice(3, 5), 16);
                                                        const b = parseInt(hex.slice(5, 7), 16);
                                                        handleConfigUpdate('plugins.funnel.connectorColor', `rgba(${r},${g},${b},1)`);
                                                    }}
                                                    className="absolute -inset-2 w-[200%] h-[200%] opacity-0 cursor-pointer"
                                                />
                                            </div>
                                        </div>
                                    </div>

                                    {/* Connector Opacity */}
                                    <div className="space-y-2">
                                        <div className="flex items-center justify-between h-5">
                                            <Label className="text-xs font-medium text-gray-700">Opacity</Label>
                                            <span className="text-xs font-medium text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded text-[10px] font-mono">
                                                {Math.round(Number((chartConfig.plugins as any)?.funnel?.connectorOpacity ?? 0.15) * 100)}%
                                            </span>
                                        </div>
                                        <div className="flex items-center h-8">
                                            <Slider
                                                value={[Number((chartConfig.plugins as any)?.funnel?.connectorOpacity ?? 0.15)]}
                                                onValueChange={([value]) => handleConfigUpdate('plugins.funnel.connectorOpacity', value)}
                                                min={0}
                                                max={1}
                                                step={0.05}
                                                className="w-full"
                                            />
                                        </div>
                                    </div>
                                </div>
                            )}
                        </>
                    )}

                    {/* Slice Spacing */}
                    <div className="space-y-1 mt-3">
                        <div className="flex items-center justify-between">
                            <Label className="text-xs font-medium">Slice Spacing</Label>
                            <span className="text-xs text-gray-500">
                                {Math.round((1 - ((chartConfig.plugins as any)?.funnel?.spacing ?? ((chartConfig.plugins as any)?.funnel?.coneShape === 'sharp' ? 1 : 0.8))) * 100)}%
                            </span>
                        </div>
                        <Slider
                            value={[(chartConfig.plugins as any)?.funnel?.spacing ?? ((chartConfig.plugins as any)?.funnel?.coneShape === 'sharp' ? 1 : 0.8)]}
                            onValueChange={([value]) => handleConfigUpdate('plugins.funnel.spacing', value)}
                            min={0.1}
                            max={1}
                            step={0.05}
                        />
                    </div>
                </div>
            )}

            {/* Gauge Chart Settings - Only for gauge charts */}
            {(effectiveChartType === 'gauge' as any) && (
                <div className="mt-4 space-y-4">
                    {/* ── Section Header ── */}
                    <div className="flex items-center gap-2 px-3 py-2.5 bg-violet-50/55 rounded-xl border border-violet-200/70">
                        <Activity className="h-4 w-4 text-[#7B4CE8]" />
                        <h3 className="text-xs font-semibold text-slate-800">Gauge Styling</h3>
                    </div>

                    {/* ── Needle Settings ── */}
                    <div className="p-3 bg-gray-50 rounded-lg border border-gray-200 space-y-4">
                        <p className="text-xs font-semibold text-gray-700 tracking-wide uppercase">Needle</p>

                        {/* Needle Type */}
                        <div className="space-y-1.5">
                            <Label className="text-xs font-medium text-gray-600">Type</Label>
                            <Select
                                value={(chartConfig.plugins as any)?.gauge?.needleType || 'triangle'}
                                onValueChange={(value) => handleConfigUpdate('plugins.gauge.needleType', value)}
                            >
                                <SelectTrigger className="h-9 text-xs">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="triangle">Triangle (Speedometer)</SelectItem>
                                    <SelectItem value="line">Line (Thin Pointer)</SelectItem>
                                    <SelectItem value="arrow">Arrow (Pointer Head)</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>

                        {/* Needle Color */}
                        <div className="space-y-1.5">
                            <Label className="text-xs font-medium text-gray-600">Color</Label>
                            <div className="flex items-center gap-2">
                                <div className="relative w-8 h-8 rounded-md border border-gray-300 cursor-pointer hover:scale-105 transition-transform overflow-hidden flex-shrink-0" style={{ backgroundColor: (chartConfig.plugins as any)?.gauge?.needleColor || '#374151' }}>
                                    <input
                                        type="color"
                                        value={(chartConfig.plugins as any)?.gauge?.needleColor || '#374151'}
                                        onChange={(e) => handleConfigUpdate('plugins.gauge.needleColor', e.target.value)}
                                        className="absolute -inset-2 w-[200%] h-[200%] opacity-0 cursor-pointer"
                                    />
                                </div>
                                <Input
                                    value={(chartConfig.plugins as any)?.gauge?.needleColor || '#374151'}
                                    onChange={(e) => handleConfigUpdate('plugins.gauge.needleColor', e.target.value)}
                                    className="h-9 text-xs font-mono flex-1"
                                />
                            </div>
                        </div>

                        {/* Needle Width & Base Size */}
                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-1.5">
                                <div className="flex items-center justify-between">
                                    <Label className="text-xs font-medium text-gray-600">Width</Label>
                                    <span className="text-[10px] font-mono text-gray-400 bg-gray-100 px-1.5 py-0.5 rounded">
                                        {(chartConfig.plugins as any)?.gauge?.needleWidth ?? 3}px
                                    </span>
                                </div>
                                <Slider
                                    value={[Number((chartConfig.plugins as any)?.gauge?.needleWidth ?? 3)]}
                                    onValueChange={([value]) => handleConfigUpdate('plugins.gauge.needleWidth', value)}
                                    min={1}
                                    max={20}
                                    step={1}
                                />
                            </div>
                            <div className="space-y-1.5">
                                <div className="flex items-center justify-between">
                                    <Label className="text-xs font-medium text-gray-600">Base Size</Label>
                                    <span className="text-[10px] font-mono text-gray-400 bg-gray-100 px-1.5 py-0.5 rounded">
                                        {(chartConfig.plugins as any)?.gauge?.needleBaseRadius ?? 8}px
                                    </span>
                                </div>
                                <Slider
                                    value={[Number((chartConfig.plugins as any)?.gauge?.needleBaseRadius ?? 8)]}
                                    onValueChange={([value]) => handleConfigUpdate('plugins.gauge.needleBaseRadius', value)}
                                    min={2}
                                    max={30}
                                    step={1}
                                />
                            </div>
                        </div>
                    </div>

                    {/* ── Arc Settings ── */}
                    <div className="p-3 bg-gray-50 rounded-lg border border-gray-200 space-y-4">
                        <p className="text-xs font-semibold text-gray-700 tracking-wide uppercase">Arc</p>
                        <div className="space-y-1.5">
                            <div className="flex items-center justify-between">
                                <Label className="text-xs font-medium text-gray-600">Thickness</Label>
                                <span className="text-[10px] font-mono text-gray-400 bg-gray-100 px-1.5 py-0.5 rounded">
                                    {100 - parseInt(String(chartConfig.cutout || '75%'))}%
                                </span>
                            </div>
                            <Slider
                                value={[100 - parseInt(String(chartConfig.cutout || '75%'))]}
                                onValueChange={([value]) => handleConfigUpdate('cutout', (100 - value) + '%')}
                                min={5}
                                max={60}
                                step={1}
                            />
                        </div>
                    </div>

                    {/* ── Value Display ── */}
                    <div className="p-3 bg-gray-50 rounded-lg border border-gray-200 space-y-4">
                        <div className="flex items-center justify-between">
                            <p className="text-xs font-semibold text-gray-700 tracking-wide uppercase">Value Display</p>
                            <Switch
                                checked={(chartConfig.plugins as any)?.gauge?.showValue !== false}
                                onCheckedChange={(checked) => handleConfigUpdate('plugins.gauge.showValue', checked)}
                            />
                        </div>

                        {(chartConfig.plugins as any)?.gauge?.showValue !== false && (<>
                        {/* Display Content & Needle Value row */}
                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-1.5">
                                <Label className="text-xs font-medium text-gray-600">Display</Label>
                                <Select
                                    value={(chartConfig.plugins as any)?.gauge?.valueDisplayContent || 'number'}
                                    onValueChange={(value) => handleConfigUpdate('plugins.gauge.valueDisplayContent', value)}
                                >
                                    <SelectTrigger className="h-9 text-xs">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="number">Number</SelectItem>
                                        <SelectItem value="label">Label</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-1.5">
                                <Label className="text-xs font-medium text-gray-600">Needle Value</Label>
                                <Input
                                    type="number"
                                    value={(chartConfig.plugins as any)?.gauge?.needleValue ?? ''}
                                    onChange={(e) => {
                                        const val = e.target.value;
                                        if (val === '') {
                                            handleConfigUpdate('plugins.gauge.needleValue', undefined);
                                            return;
                                        }
                                        const numVal = Number(val);
                                        const parsedMin = Number((chartConfig.plugins as any)?.gauge?.minLabel);
                                        const parsedMax = Number((chartConfig.plugins as any)?.gauge?.maxLabel);
                                        const minVal = isNaN(parsedMin) ? 0 : parsedMin;
                                        const maxVal = isNaN(parsedMax) ? 100 : parsedMax;
                                        const clamped = Math.min(Math.max(numVal, minVal), maxVal);
                                        handleConfigUpdate('plugins.gauge.needleValue', clamped);
                                    }}
                                    className="h-9 text-xs"
                                    placeholder="Auto"
                                    min={isNaN(Number((chartConfig.plugins as any)?.gauge?.minLabel)) ? 0 : Number((chartConfig.plugins as any)?.gauge?.minLabel)}
                                    max={isNaN(Number((chartConfig.plugins as any)?.gauge?.maxLabel)) ? 100 : Number((chartConfig.plugins as any)?.gauge?.maxLabel)}
                                />
                            </div>
                        </div>

                        {/* Position */}
                        <div className="space-y-1.5">
                            <Label className="text-xs font-medium text-gray-600">Position</Label>
                            <Select
                                value={(chartConfig.plugins as any)?.gauge?.valuePosition || 'bottom'}
                                onValueChange={(value) => handleConfigUpdate('plugins.gauge.valuePosition', value)}
                            >
                                <SelectTrigger className="h-9 text-xs bg-white">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="bottom">Bottom</SelectItem>
                                    <SelectItem value="center">Center</SelectItem>
                                    <SelectItem value="top">Top</SelectItem>
                                    <SelectItem value="left">Left</SelectItem>
                                    <SelectItem value="right">Right</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>

                        <FontSettingSection
                            idPrefix="gauge-value"
                            value={{
                                family: (chartConfig.plugins as any)?.gauge?.valueFontFamily,
                                size: (chartConfig.plugins as any)?.gauge?.valueFontSize,
                                weight: (chartConfig.plugins as any)?.gauge?.valueFontWeight,
                                style: (chartConfig.plugins as any)?.gauge?.valueFontStyle,
                                color: (chartConfig.plugins as any)?.gauge?.valueColor,
                                underline: (chartConfig.plugins as any)?.gauge?.valueUnderline,
                                strikethrough: (chartConfig.plugins as any)?.gauge?.valueStrikethrough,
                                textTransform: (chartConfig.plugins as any)?.gauge?.valueTextTransform,
                                letterSpacing: (chartConfig.plugins as any)?.gauge?.valueLetterSpacing,
                            }}
                            defaultFamily="'Inter', sans-serif"
                            defaultSize={28}
                            defaultWeight="700"
                            defaultColor="#111827"
                            sizeMin={10}
                            sizeMax={72}
                            onChange={(patch) => {
                                if (patch.family !== undefined) handleConfigUpdate('plugins.gauge.valueFontFamily', patch.family)
                                if (patch.size !== undefined) handleConfigUpdate('plugins.gauge.valueFontSize', patch.size)
                                if (patch.weight !== undefined) handleConfigUpdate('plugins.gauge.valueFontWeight', patch.weight)
                                if (patch.style !== undefined) handleConfigUpdate('plugins.gauge.valueFontStyle', patch.style)
                                if (patch.underline !== undefined) handleConfigUpdate('plugins.gauge.valueUnderline', patch.underline)
                                if (patch.strikethrough !== undefined) handleConfigUpdate('plugins.gauge.valueStrikethrough', patch.strikethrough)
                                if (patch.textTransform !== undefined) handleConfigUpdate('plugins.gauge.valueTextTransform', patch.textTransform)
                                if (patch.letterSpacing !== undefined) handleConfigUpdate('plugins.gauge.valueLetterSpacing', patch.letterSpacing)
                                if (patch.color !== undefined) handleConfigUpdate('plugins.gauge.valueColor', patch.color)
                            }}
                        />

                        {/* Prefix & Suffix */}
                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-1.5">
                                <Label className="text-xs font-medium text-gray-600">Prefix</Label>
                                <Input
                                    value={(chartConfig.plugins as any)?.gauge?.valuePrefix || ''}
                                    onChange={(e) => handleConfigUpdate('plugins.gauge.valuePrefix', e.target.value)}
                                    className="h-9 text-xs"
                                    placeholder="e.g. $"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label className="text-xs font-medium text-gray-600">Suffix</Label>
                                <Input
                                    value={(chartConfig.plugins as any)?.gauge?.valueSuffix || ''}
                                    onChange={(e) => handleConfigUpdate('plugins.gauge.valueSuffix', e.target.value)}
                                    className="h-9 text-xs"
                                    placeholder="e.g. %"
                                />
                            </div>
                        </div>
                        </>)}
                    </div>

                    {/* ── Min / Max Labels ── */}
                    <div className="p-3 bg-gray-50 rounded-lg border border-gray-200 space-y-4">
                        <div className="flex items-center justify-between">
                            <p className="text-xs font-semibold text-gray-700 tracking-wide uppercase">Min / Max Labels</p>
                            <Switch
                                checked={(chartConfig.plugins as any)?.gauge?.showMinMax !== false}
                                onCheckedChange={(checked) => handleConfigUpdate('plugins.gauge.showMinMax', checked)}
                            />
                        </div>

                        {(chartConfig.plugins as any)?.gauge?.showMinMax !== false && (
                            <div className="space-y-4">
                                {/* Format Select */}
                                <div className="space-y-1.5">
                                    <Label className="text-xs font-medium text-gray-600">Format</Label>
                                    <Select
                                        value={(chartConfig.plugins as any)?.gauge?.minMaxFormat || 'percentage'}
                                        onValueChange={(value) => {
                                            const gaugeData = chartData.datasets?.[0]?.data || [];
                                            const totalValue = gaugeData.reduce((sum: number, val: any) => sum + Math.abs(Number(val) || 0), 0);
                                            
                                            const newConfig = JSON.parse(JSON.stringify(chartConfig));
                                            if (!newConfig.plugins) newConfig.plugins = {};
                                            if (!newConfig.plugins.gauge) newConfig.plugins.gauge = {};
                                            
                                            newConfig.plugins.gauge.minMaxFormat = value;
                                            if (value === 'total') {
                                                const currentMin = Number(newConfig.plugins.gauge.minLabel) || 0;
                                                newConfig.plugins.gauge.minLabel = String(currentMin);
                                                newConfig.plugins.gauge.maxLabel = String(currentMin + totalValue);
                                            } else {
                                                newConfig.plugins.gauge.minLabel = '0';
                                                newConfig.plugins.gauge.maxLabel = '100';
                                            }
                                            updateChartConfig(newConfig);
                                        }}
                                    >
                                        <SelectTrigger className="h-9 text-xs">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="percentage">Percentage (0-100)</SelectItem>
                                            <SelectItem value="total">Total Number</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>

                                {/* Min / Max text inputs */}
                                <div className="grid grid-cols-2 gap-4">
                                    <div className="space-y-1.5">
                                        <Label className="text-xs font-medium text-gray-600">Min Label</Label>
                                        <Input
                                            value={(chartConfig.plugins as any)?.gauge?.minLabel ?? '0'}
                                            onChange={(e) => {
                                                const val = e.target.value;
                                                const isTotalFormat = (chartConfig.plugins as any)?.gauge?.minMaxFormat === 'total';
                                                if (isTotalFormat) {
                                                    const gaugeData = chartData.datasets?.[0]?.data || [];
                                                    const totalValue = gaugeData.reduce((sum: number, v: any) => sum + Math.abs(Number(v) || 0), 0);
                                                    
                                                    const newConfig = JSON.parse(JSON.stringify(chartConfig));
                                                    if (!newConfig.plugins) newConfig.plugins = {};
                                                    if (!newConfig.plugins.gauge) newConfig.plugins.gauge = {};
                                                    newConfig.plugins.gauge.minLabel = val;
                                                    // Auto-adjust max
                                                    const numericVal = Number(val);
                                                    if (!isNaN(numericVal)) {
                                                        newConfig.plugins.gauge.maxLabel = String(numericVal + totalValue);
                                                    }
                                                    updateChartConfig(newConfig);
                                                } else {
                                                    handleConfigUpdate('plugins.gauge.minLabel', val);
                                                }
                                            }}
                                            className="h-9 text-xs"
                                            placeholder="0"
                                            disabled={(chartConfig.plugins as any)?.gauge?.minMaxFormat !== 'total'}
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label className="text-xs font-medium text-gray-600">Max Label</Label>
                                        <Input
                                            value={(chartConfig.plugins as any)?.gauge?.maxLabel ?? '100'}
                                            onChange={(e) => {
                                                const val = e.target.value;
                                                const isTotalFormat = (chartConfig.plugins as any)?.gauge?.minMaxFormat === 'total';
                                                if (isTotalFormat) {
                                                    const gaugeData = chartData.datasets?.[0]?.data || [];
                                                    const totalValue = gaugeData.reduce((sum: number, v: any) => sum + Math.abs(Number(v) || 0), 0);
                                                    
                                                    const newConfig = JSON.parse(JSON.stringify(chartConfig));
                                                    if (!newConfig.plugins) newConfig.plugins = {};
                                                    if (!newConfig.plugins.gauge) newConfig.plugins.gauge = {};
                                                    newConfig.plugins.gauge.maxLabel = val;
                                                    // Auto-adjust min
                                                    const numericVal = Number(val);
                                                    if (!isNaN(numericVal)) {
                                                        newConfig.plugins.gauge.minLabel = String(numericVal - totalValue);
                                                    }
                                                    updateChartConfig(newConfig);
                                                } else {
                                                    handleConfigUpdate('plugins.gauge.maxLabel', val);
                                                }
                                            }}
                                            className="h-9 text-xs"
                                            placeholder="100"
                                            disabled={(chartConfig.plugins as any)?.gauge?.minMaxFormat !== 'total'}
                                        />
                                    </div>
                                </div>

                                <FontSettingSection
                                    idPrefix="gauge-minmax"
                                    value={{
                                        family:
                                            (chartConfig.plugins as any)?.gauge?.minMaxFontFamily ||
                                            (chartConfig.plugins as any)?.gauge?.valueFontFamily,
                                        size: (chartConfig.plugins as any)?.gauge?.minMaxFontSize,
                                        weight: (chartConfig.plugins as any)?.gauge?.minMaxFontWeight,
                                        style: (chartConfig.plugins as any)?.gauge?.minMaxFontStyle,
                                        color: (chartConfig.plugins as any)?.gauge?.minMaxColor,
                                        underline: (chartConfig.plugins as any)?.gauge?.minMaxUnderline,
                                        strikethrough: (chartConfig.plugins as any)?.gauge?.minMaxStrikethrough,
                                        textTransform: (chartConfig.plugins as any)?.gauge?.minMaxTextTransform,
                                        letterSpacing: (chartConfig.plugins as any)?.gauge?.minMaxLetterSpacing,
                                    }}
                                    defaultFamily="'Inter', sans-serif"
                                    defaultSize={12}
                                    defaultWeight="400"
                                    defaultColor="#6b7280"
                                    sizeMin={8}
                                    sizeMax={28}
                                    onChange={(patch) => {
                                        if (patch.family !== undefined) handleConfigUpdate('plugins.gauge.minMaxFontFamily', patch.family)
                                        if (patch.size !== undefined) handleConfigUpdate('plugins.gauge.minMaxFontSize', patch.size)
                                        if (patch.weight !== undefined) handleConfigUpdate('plugins.gauge.minMaxFontWeight', patch.weight)
                                        if (patch.style !== undefined) handleConfigUpdate('plugins.gauge.minMaxFontStyle', patch.style)
                                        if (patch.underline !== undefined) handleConfigUpdate('plugins.gauge.minMaxUnderline', patch.underline)
                                        if (patch.strikethrough !== undefined) handleConfigUpdate('plugins.gauge.minMaxStrikethrough', patch.strikethrough)
                                        if (patch.textTransform !== undefined) handleConfigUpdate('plugins.gauge.minMaxTextTransform', patch.textTransform)
                                        if (patch.letterSpacing !== undefined) handleConfigUpdate('plugins.gauge.minMaxLetterSpacing', patch.letterSpacing)
                                        if (patch.color !== undefined) handleConfigUpdate('plugins.gauge.minMaxColor', patch.color)
                                    }}
                                />

                                {/* Zero Reference Marker Options */}
                                <div className="space-y-3 pt-3 border-t border-gray-200 mt-2">
                                    <div className="flex items-center justify-between">
                                        <p className="text-[11px] font-semibold text-gray-600 uppercase tracking-wider">Zero Marker</p>
                                        <Switch
                                            checked={(chartConfig.plugins as any)?.gauge?.showZeroMarker !== false}
                                            onCheckedChange={(checked) => handleConfigUpdate('plugins.gauge.showZeroMarker', checked)}
                                        />
                                    </div>
                                    
                                    {(chartConfig.plugins as any)?.gauge?.showZeroMarker !== false && (
                                        <div className="space-y-1.5">
                                            <Label className="text-xs font-medium text-gray-600">Position</Label>
                                            <Select
                                                value={(chartConfig.plugins as any)?.gauge?.zeroMarkerPosition || 'inner'}
                                                onValueChange={(value) => handleConfigUpdate('plugins.gauge.zeroMarkerPosition', value)}
                                            >
                                                <SelectTrigger className="h-9 text-xs">
                                                    <SelectValue />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="inner">Inner Edge</SelectItem>
                                                    <SelectItem value="outer">Outer Edge</SelectItem>
                                                </SelectContent>
                                            </Select>
                                        </div>
                                    )}
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* Waterfall Chart Settings - Only for waterfall charts */}
            {(effectiveChartType === 'waterfall' as any) && (
                <div className="space-y-4 mt-4">
                    {/* Section Header */}
                    <div className="flex items-center gap-2 px-3 py-2.5 bg-violet-50/55 rounded-xl border border-violet-200/70">
                        <svg className="h-4 w-4 text-[#7B4CE8]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M3 17V7a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v10" />
                            <path d="M9 19v-4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v4" />
                            <path d="M15 21v-8a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v8" />
                        </svg>
                        <h3 className="text-xs font-semibold text-slate-800">
                            Waterfall Styling
                        </h3>
                    </div>

                    {/* Colors Segment */}
                    <div className="p-3 bg-gray-50 rounded-lg border border-gray-200 space-y-4">
                        <p className="text-xs font-semibold text-gray-700 tracking-wide uppercase">Series Fill & Border Colors</p>

                        {/* Increase Color (Positive) */}
                        <div className="space-y-1.5 p-2 bg-white rounded-md border border-gray-200">
                            <Label className="text-[11px] font-semibold text-emerald-700 block">
                                Increase (Positive)
                            </Label>
                            <div className="grid grid-cols-2 gap-2">
                                <div>
                                    <span className="text-[10px] text-gray-500 font-medium block mb-1">Slice Color</span>
                                    <div className="flex items-center gap-1.5">
                                        <div className="relative w-6 h-6 rounded border border-gray-300 overflow-hidden flex-shrink-0" style={{ backgroundColor: (chartConfig.plugins as any)?.waterfall?.positiveColor || '#10b981' }}>
                                            <input
                                                type="color"
                                                value={(chartConfig.plugins as any)?.waterfall?.positiveColor || '#10b981'}
                                                onChange={(e) => handleConfigUpdate('plugins.waterfall.positiveColor', e.target.value)}
                                                className="absolute -inset-2 w-[200%] h-[200%] opacity-0 cursor-pointer"
                                            />
                                        </div>
                                        <Input
                                            value={(chartConfig.plugins as any)?.waterfall?.positiveColor || '#10b981'}
                                            onChange={(e) => handleConfigUpdate('plugins.waterfall.positiveColor', e.target.value)}
                                            className="h-7 text-[11px] font-mono px-1.5"
                                        />
                                    </div>
                                </div>
                                <div>
                                    <span className="text-[10px] text-gray-500 font-medium block mb-1">Border Color</span>
                                    <div className="flex items-center gap-1.5">
                                        <div className="relative w-6 h-6 rounded border border-gray-300 overflow-hidden flex-shrink-0" style={{ backgroundColor: (chartConfig.plugins as any)?.waterfall?.positiveBorderColor || '#059669' }}>
                                            <input
                                                type="color"
                                                value={(chartConfig.plugins as any)?.waterfall?.positiveBorderColor || '#059669'}
                                                onChange={(e) => handleConfigUpdate('plugins.waterfall.positiveBorderColor', e.target.value)}
                                                className="absolute -inset-2 w-[200%] h-[200%] opacity-0 cursor-pointer"
                                            />
                                        </div>
                                        <Input
                                            value={(chartConfig.plugins as any)?.waterfall?.positiveBorderColor || '#059669'}
                                            onChange={(e) => handleConfigUpdate('plugins.waterfall.positiveBorderColor', e.target.value)}
                                            className="h-7 text-[11px] font-mono px-1.5"
                                        />
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Decrease Color (Negative) */}
                        <div className="space-y-1.5 p-2 bg-white rounded-md border border-gray-200">
                            <Label className="text-[11px] font-semibold text-rose-700 block">
                                Decrease (Negative)
                            </Label>
                            <div className="grid grid-cols-2 gap-2">
                                <div>
                                    <span className="text-[10px] text-gray-500 font-medium block mb-1">Slice Color</span>
                                    <div className="flex items-center gap-1.5">
                                        <div className="relative w-6 h-6 rounded border border-gray-300 overflow-hidden flex-shrink-0" style={{ backgroundColor: (chartConfig.plugins as any)?.waterfall?.negativeColor || '#ef4444' }}>
                                            <input
                                                type="color"
                                                value={(chartConfig.plugins as any)?.waterfall?.negativeColor || '#ef4444'}
                                                onChange={(e) => handleConfigUpdate('plugins.waterfall.negativeColor', e.target.value)}
                                                className="absolute -inset-2 w-[200%] h-[200%] opacity-0 cursor-pointer"
                                            />
                                        </div>
                                        <Input
                                            value={(chartConfig.plugins as any)?.waterfall?.negativeColor || '#ef4444'}
                                            onChange={(e) => handleConfigUpdate('plugins.waterfall.negativeColor', e.target.value)}
                                            className="h-7 text-[11px] font-mono px-1.5"
                                        />
                                    </div>
                                </div>
                                <div>
                                    <span className="text-[10px] text-gray-500 font-medium block mb-1">Border Color</span>
                                    <div className="flex items-center gap-1.5">
                                        <div className="relative w-6 h-6 rounded border border-gray-300 overflow-hidden flex-shrink-0" style={{ backgroundColor: (chartConfig.plugins as any)?.waterfall?.negativeBorderColor || '#dc2626' }}>
                                            <input
                                                type="color"
                                                value={(chartConfig.plugins as any)?.waterfall?.negativeBorderColor || '#dc2626'}
                                                onChange={(e) => handleConfigUpdate('plugins.waterfall.negativeBorderColor', e.target.value)}
                                                className="absolute -inset-2 w-[200%] h-[200%] opacity-0 cursor-pointer"
                                            />
                                        </div>
                                        <Input
                                            value={(chartConfig.plugins as any)?.waterfall?.negativeBorderColor || '#dc2626'}
                                            onChange={(e) => handleConfigUpdate('plugins.waterfall.negativeBorderColor', e.target.value)}
                                            className="h-7 text-[11px] font-mono px-1.5"
                                        />
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Start Point Color */}
                        <div className="space-y-1.5 p-2 bg-white rounded-md border border-gray-200">
                            <Label className="text-[11px] font-semibold text-[#5E35B8] block">
                                Start Point
                            </Label>
                            <div className="grid grid-cols-2 gap-2">
                                <div>
                                    <span className="text-[10px] text-gray-500 font-medium block mb-1">Slice Color</span>
                                    <div className="flex items-center gap-1.5">
                                        <div className="relative w-6 h-6 rounded border border-gray-300 overflow-hidden flex-shrink-0" style={{ backgroundColor: (chartConfig.plugins as any)?.waterfall?.startColor || '#3b82f6' }}>
                                            <input
                                                type="color"
                                                value={(chartConfig.plugins as any)?.waterfall?.startColor || '#3b82f6'}
                                                onChange={(e) => handleConfigUpdate('plugins.waterfall.startColor', e.target.value)}
                                                className="absolute -inset-2 w-[200%] h-[200%] opacity-0 cursor-pointer"
                                            />
                                        </div>
                                        <Input
                                            value={(chartConfig.plugins as any)?.waterfall?.startColor || '#3b82f6'}
                                            onChange={(e) => handleConfigUpdate('plugins.waterfall.startColor', e.target.value)}
                                            className="h-7 text-[11px] font-mono px-1.5"
                                        />
                                    </div>
                                </div>
                                <div>
                                    <span className="text-[10px] text-gray-500 font-medium block mb-1">Border Color</span>
                                    <div className="flex items-center gap-1.5">
                                        <div className="relative w-6 h-6 rounded border border-gray-300 overflow-hidden flex-shrink-0" style={{ backgroundColor: (chartConfig.plugins as any)?.waterfall?.startBorderColor || '#1d4ed8' }}>
                                            <input
                                                type="color"
                                                value={(chartConfig.plugins as any)?.waterfall?.startBorderColor || '#1d4ed8'}
                                                onChange={(e) => handleConfigUpdate('plugins.waterfall.startBorderColor', e.target.value)}
                                                className="absolute -inset-2 w-[200%] h-[200%] opacity-0 cursor-pointer"
                                            />
                                        </div>
                                        <Input
                                            value={(chartConfig.plugins as any)?.waterfall?.startBorderColor || '#1d4ed8'}
                                            onChange={(e) => handleConfigUpdate('plugins.waterfall.startBorderColor', e.target.value)}
                                            className="h-7 text-[11px] font-mono px-1.5"
                                        />
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* End Total Color */}
                        <div className="space-y-1.5 p-2 bg-white rounded-md border border-gray-200">
                            <Label className="text-[11px] font-semibold text-[#5E35B8] block">
                                End Total
                            </Label>
                            <div className="grid grid-cols-2 gap-2">
                                <div>
                                    <span className="text-[10px] text-gray-500 font-medium block mb-1">Slice Color</span>
                                    <div className="flex items-center gap-1.5">
                                        <div className="relative w-6 h-6 rounded border border-gray-300 overflow-hidden flex-shrink-0" style={{ backgroundColor: (chartConfig.plugins as any)?.waterfall?.endColor || (chartConfig.plugins as any)?.waterfall?.totalColor || '#3b82f6' }}>
                                            <input
                                                type="color"
                                                value={(chartConfig.plugins as any)?.waterfall?.endColor || (chartConfig.plugins as any)?.waterfall?.totalColor || '#3b82f6'}
                                                onChange={(e) => {
                                                    handleConfigUpdate('plugins.waterfall.endColor', e.target.value);
                                                    handleConfigUpdate('plugins.waterfall.totalColor', e.target.value);
                                                }}
                                                className="absolute -inset-2 w-[200%] h-[200%] opacity-0 cursor-pointer"
                                            />
                                        </div>
                                        <Input
                                            value={(chartConfig.plugins as any)?.waterfall?.endColor || (chartConfig.plugins as any)?.waterfall?.totalColor || '#3b82f6'}
                                            onChange={(e) => {
                                                handleConfigUpdate('plugins.waterfall.endColor', e.target.value);
                                                handleConfigUpdate('plugins.waterfall.totalColor', e.target.value);
                                            }}
                                            className="h-7 text-[11px] font-mono px-1.5"
                                        />
                                    </div>
                                </div>
                                <div>
                                    <span className="text-[10px] text-gray-500 font-medium block mb-1">Border Color</span>
                                    <div className="flex items-center gap-1.5">
                                        <div className="relative w-6 h-6 rounded border border-gray-300 overflow-hidden flex-shrink-0" style={{ backgroundColor: (chartConfig.plugins as any)?.waterfall?.endBorderColor || (chartConfig.plugins as any)?.waterfall?.totalBorderColor || '#1d4ed8' }}>
                                            <input
                                                type="color"
                                                value={(chartConfig.plugins as any)?.waterfall?.endBorderColor || (chartConfig.plugins as any)?.waterfall?.totalBorderColor || '#1d4ed8'}
                                                onChange={(e) => {
                                                    handleConfigUpdate('plugins.waterfall.endBorderColor', e.target.value);
                                                    handleConfigUpdate('plugins.waterfall.totalBorderColor', e.target.value);
                                                }}
                                                className="absolute -inset-2 w-[200%] h-[200%] opacity-0 cursor-pointer"
                                            />
                                        </div>
                                        <Input
                                            value={(chartConfig.plugins as any)?.waterfall?.endBorderColor || (chartConfig.plugins as any)?.waterfall?.totalBorderColor || '#1d4ed8'}
                                            onChange={(e) => {
                                                handleConfigUpdate('plugins.waterfall.endBorderColor', e.target.value);
                                                handleConfigUpdate('plugins.waterfall.totalBorderColor', e.target.value);
                                            }}
                                            className="h-7 text-[11px] font-mono px-1.5"
                                        />
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Subtotal Color */}
                        <div className="space-y-1.5 p-2 bg-white rounded-md border border-gray-200">
                            <Label className="text-[11px] font-semibold text-[#5E35B8] block">
                                Subtotal
                            </Label>
                            <div className="grid grid-cols-2 gap-2">
                                <div>
                                    <span className="text-[10px] text-gray-500 font-medium block mb-1">Slice Color</span>
                                    <div className="flex items-center gap-1.5">
                                        <div className="relative w-6 h-6 rounded border border-gray-300 overflow-hidden flex-shrink-0" style={{ backgroundColor: (chartConfig.plugins as any)?.waterfall?.subtotalColor || '#3b82f6' }}>
                                            <input
                                                type="color"
                                                value={(chartConfig.plugins as any)?.waterfall?.subtotalColor || '#3b82f6'}
                                                onChange={(e) => handleConfigUpdate('plugins.waterfall.subtotalColor', e.target.value)}
                                                className="absolute -inset-2 w-[200%] h-[200%] opacity-0 cursor-pointer"
                                            />
                                        </div>
                                        <Input
                                            value={(chartConfig.plugins as any)?.waterfall?.subtotalColor || '#3b82f6'}
                                            onChange={(e) => handleConfigUpdate('plugins.waterfall.subtotalColor', e.target.value)}
                                            className="h-7 text-[11px] font-mono px-1.5"
                                        />
                                    </div>
                                </div>
                                <div>
                                    <span className="text-[10px] text-gray-500 font-medium block mb-1">Border Color</span>
                                    <div className="flex items-center gap-2">
                                        <div className="relative w-6 h-6 rounded border border-gray-300 overflow-hidden flex-shrink-0" style={{ backgroundColor: (chartConfig.plugins as any)?.waterfall?.subtotalBorderColor || '#1d4ed8' }}>
                                            <input
                                                type="color"
                                                value={(chartConfig.plugins as any)?.waterfall?.subtotalBorderColor || '#1d4ed8'}
                                                onChange={(e) => handleConfigUpdate('plugins.waterfall.subtotalBorderColor', e.target.value)}
                                                className="absolute -inset-2 w-[200%] h-[200%] opacity-0 cursor-pointer"
                                            />
                                        </div>
                                        <Input
                                            value={(chartConfig.plugins as any)?.waterfall?.subtotalBorderColor || '#1d4ed8'}
                                            onChange={(e) => handleConfigUpdate('plugins.waterfall.subtotalBorderColor', e.target.value)}
                                            className="h-7 text-[11px] font-mono px-1.5"
                                        />
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Total Rules Segment */}
                    <div className="p-3 bg-gray-50 rounded-lg border border-gray-200 space-y-4">
                        <p className="text-xs font-semibold text-gray-700 tracking-wide uppercase">Total & Subtotal Rules</p>

                        {/* Show Automatic Total Slice */}
                        <div className="flex items-center justify-between">
                            <Label className="text-xs font-medium text-gray-700">Show Automatic Total Slice</Label>
                            <Switch
                                checked={(chartConfig.plugins as any)?.waterfall?.showTotal !== false}
                                onCheckedChange={(checked) => handleConfigUpdate('plugins.waterfall.showTotal', checked)}
                            />
                        </div>

                        {/* Total Slice Name */}
                        {((chartConfig.plugins as any)?.waterfall?.showTotal !== false) && (
                            <div className="space-y-1.5">
                                <Label className="text-xs font-medium text-gray-600">Total Slice Name</Label>
                                <Input
                                    value={(chartConfig.plugins as any)?.waterfall?.totalLabel || 'Total'}
                                    onChange={(e) => handleConfigUpdate('plugins.waterfall.totalLabel', e.target.value)}
                                    className="h-9 text-xs"
                                    placeholder="e.g. Total"
                                />
                            </div>
                        )}

                        {/* Treat Last Bar as Total */}
                        {!((chartConfig.plugins as any)?.waterfall?.showTotal !== false) && (
                            <div className="flex items-center justify-between">
                                <Label className="text-xs font-medium text-gray-700">Treat Last Bar as Total</Label>
                                <Switch
                                    checked={(chartConfig.plugins as any)?.waterfall?.treatLastAsTotal !== false}
                                    onCheckedChange={(checked) => handleConfigUpdate('plugins.waterfall.treatLastAsTotal', checked)}
                                />
                            </div>
                        )}

                        {/* Custom Total Indices */}
                        <div className="space-y-1.5">
                            <div className="flex items-center justify-between">
                                <Label className="text-xs font-medium text-gray-600">Subtotal Indices (0-indexed)</Label>
                                <span className="text-[10px] text-gray-400">e.g. 2, 5</span>
                            </div>
                            <Input
                                value={(chartConfig.plugins as any)?.waterfall?.totalIndices || ''}
                                onChange={(e) => handleConfigUpdate('plugins.waterfall.totalIndices', e.target.value)}
                                className="h-9 text-xs"
                                placeholder="Comma-separated, e.g. 2, 5"
                            />
                            <p className="text-[10px] text-gray-500 leading-normal">
                                Indexes specified here will display as standard, ground-spanning subtotal columns instead of delta steps.
                            </p>
                        </div>
                    </div>

                    {/* Connectors Segment */}
                    <div className="p-3 bg-gray-50 rounded-lg border border-gray-200 space-y-4">
                        <div className="flex items-center justify-between">
                            <p className="text-xs font-semibold text-gray-700 tracking-wide uppercase">Connectors</p>
                            <Switch
                                checked={(chartConfig.plugins as any)?.waterfall?.showConnectors !== false}
                                onCheckedChange={(checked) => handleConfigUpdate('plugins.waterfall.showConnectors', checked)}
                            />
                        </div>

                        {(chartConfig.plugins as any)?.waterfall?.showConnectors !== false && (
                            <div className="space-y-4 pt-2 border-t border-gray-100">
                                {/* Connector Color */}
                                <div className="space-y-1.5">
                                    <Label className="text-xs font-medium text-gray-600">Connector Color</Label>
                                    <div className="flex items-center gap-2">
                                        <div className="relative w-8 h-8 rounded-md border border-gray-300 cursor-pointer hover:scale-105 transition-transform overflow-hidden flex-shrink-0" style={{ backgroundColor: (chartConfig.plugins as any)?.waterfall?.connectorColor || 'rgba(0,0,0,0.35)' }}>
                                            <input
                                                type="color"
                                                value={(chartConfig.plugins as any)?.waterfall?.connectorColor?.startsWith('rgba') ? '#000000' : ((chartConfig.plugins as any)?.waterfall?.connectorColor || '#000000')}
                                                onChange={(e) => handleConfigUpdate('plugins.waterfall.connectorColor', e.target.value)}
                                                className="absolute -inset-2 w-[200%] h-[200%] opacity-0 cursor-pointer"
                                            />
                                        </div>
                                        <Input
                                            value={(chartConfig.plugins as any)?.waterfall?.connectorColor || 'rgba(0,0,0,0.35)'}
                                            onChange={(e) => handleConfigUpdate('plugins.waterfall.connectorColor', e.target.value)}
                                            className="h-9 text-xs font-mono flex-1"
                                        />
                                    </div>
                                </div>

                                {/* Connector Width */}
                                <div className="space-y-1.5">
                                    <div className="flex items-center justify-between">
                                        <Label className="text-xs font-medium text-gray-600">Width</Label>
                                        <span className="text-[10px] font-mono text-gray-400 bg-gray-100 px-1.5 py-0.5 rounded">
                                            {(chartConfig.plugins as any)?.waterfall?.connectorWidth ?? 1.5}px
                                        </span>
                                    </div>
                                    <Slider
                                        value={[Number((chartConfig.plugins as any)?.waterfall?.connectorWidth ?? 1.5)]}
                                        onValueChange={([value]) => handleConfigUpdate('plugins.waterfall.connectorWidth', value)}
                                        min={0.5}
                                        max={5}
                                        step={0.5}
                                    />
                                </div>

                                {/* Connector Line Style */}
                                <div className="space-y-1.5">
                                    <Label className="text-xs font-medium text-gray-600">Line Style</Label>
                                    <Select
                                        value={(chartConfig.plugins as any)?.waterfall?.connectorStyle || 'dashed'}
                                        onValueChange={(val) => handleConfigUpdate('plugins.waterfall.connectorStyle', val)}
                                    >
                                        <SelectTrigger className="h-9 text-xs bg-white">
                                            <SelectValue placeholder="Select line style" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="solid">Solid</SelectItem>
                                            <SelectItem value="dashed">Dashed</SelectItem>
                                            <SelectItem value="dotted">Dotted</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* ═══════ Draw Designs on Slices ═══════ */}
            <DrawDesignsSection
                chartData={chartData}
                chartType={effectiveChartType}
                handleUpdateDataset={handleUpdateDataset}
            />
        </div>
    )
}

// ── Constants ───────────────────────────────────────────────────────────────

const DEFAULT_PATTERN: PatternConfig = {
    type: '',
    color: 'rgba(0,0,0,0.5)',
    lineWidth: 2,
    spacing: 8,
    opacity: 100,
};

// Chart types that should NOT show this section
const EXCLUDED_CHART_TYPES = ['line', 'scatter', 'bubble', 'timeline'];
// Chart types that use dataset-area mode instead of per-slice
const AREA_MODE_TYPES = ['area', 'radar'];

// ── Sub-component ───────────────────────────────────────────────────────────

interface DrawDesignsSectionProps {
    chartData: any;
    chartType: ChartType | 'polarArea' | 'radar' | 'scatter' | 'bubble';
    handleUpdateDataset: (datasetIndex: number, property: string, value: any) => void;
}

function DrawDesignsSection({ chartData, chartType, handleUpdateDataset }: DrawDesignsSectionProps) {
    const [isOpen, setIsOpen] = useState(false);
    const [selectedSliceIndex, setSelectedSliceIndex] = useState<number | 'all'>('all');

    const chartMode = useChartStore(s => s.chartMode);
    const { targetIndices: getTargetDatasetIndicesArray, primaryIndex } = useGroupedSettingsTarget();
    const getTargetDatasetIndices = () => getTargetDatasetIndicesArray;

    const primaryDataset = chartData.datasets[primaryIndex] || chartData.datasets[0] || {};

    // Don't render for excluded types
    if (EXCLUDED_CHART_TYPES.includes(chartType as string)) return null;

    const isAreaMode = AREA_MODE_TYPES.includes(chartType as string);
    const isGroupedMode = chartMode === 'grouped';
    const isSingleMode = chartMode === 'single';

    // Determine whether we show per-slice selection (only single mode + non-area chart types)
    const showSlicePicker = isSingleMode && !isAreaMode;

    // Read current pattern config
    const getCurrentPattern = (): PatternConfig | null => {
        if (isAreaMode || isGroupedMode) {
            return primaryDataset.datasetPattern || null;
        }
        // Per-slice in single mode
        const patterns = primaryDataset.slicePatterns;
        if (selectedSliceIndex === 'all') {
            if (patterns && Array.isArray(patterns)) {
                const found = patterns.find(p => p && p.type);
                if (found) return found;
            }
            return null;
        }
        if (patterns && patterns[selectedSliceIndex]) {
            return patterns[selectedSliceIndex];
        }
        return null;
    };

    const currentPattern = getCurrentPattern();
    const currentType = currentPattern?.type || '';
    const currentColor = currentPattern?.color || DEFAULT_PATTERN.color;
    const currentLineWidth = currentPattern?.lineWidth ?? DEFAULT_PATTERN.lineWidth;
    const currentSpacing = currentPattern?.spacing ?? DEFAULT_PATTERN.spacing;
    const currentOpacity = currentPattern?.opacity ?? 100;

    // Apply pattern update
    const applyPattern = (updates: Partial<PatternConfig>) => {
        const indices = getTargetDatasetIndices();

        if (isAreaMode || isGroupedMode) {
            // Whole-dataset pattern
            const current: PatternConfig = primaryDataset.datasetPattern || { ...DEFAULT_PATTERN };
            const newPattern: PatternConfig = { ...current, ...updates };
            // If type is cleared, remove the pattern
            if (!newPattern.type) {
                indices.forEach(idx => handleUpdateDataset(idx, 'datasetPattern', null));
            } else {
                indices.forEach(idx => handleUpdateDataset(idx, 'datasetPattern', newPattern));
            }
        } else {
            // Per-slice pattern
            indices.forEach(idx => {
                const ds = chartData.datasets[idx];
                if (!ds) return;
                const sliceCount = (ds.data || []).length;
                const patterns: (PatternConfig | null)[] = [...(ds.slicePatterns || new Array(sliceCount).fill(null))];
                // Ensure array is long enough
                while (patterns.length < sliceCount) patterns.push(null);

                if (selectedSliceIndex === 'all') {
                    for (let i = 0; i < sliceCount; i++) {
                        const current: PatternConfig = patterns[i] || { ...DEFAULT_PATTERN };
                        const newPattern: PatternConfig = { ...current, ...updates };
                        if (!newPattern.type) {
                            patterns[i] = null;
                        } else {
                            patterns[i] = newPattern;
                        }
                    }
                } else {
                    const current: PatternConfig = patterns[selectedSliceIndex] || { ...DEFAULT_PATTERN };
                    const newPattern: PatternConfig = { ...current, ...updates };
                    if (!newPattern.type) {
                        patterns[selectedSliceIndex] = null;
                    } else {
                        patterns[selectedSliceIndex] = newPattern;
                    }
                }
                handleUpdateDataset(idx, 'slicePatterns', patterns);
            });
        }
    };

    // Remove pattern
    const removePattern = () => {
        applyPattern({ type: '' });
    };

    // Get slice labels for the picker
    const sliceLabels: string[] = primaryDataset.sliceLabels ||
        (chartData.labels || []).map(String) ||
        (primaryDataset.data || []).map((_: any, i: number) => `Slice ${i + 1}`);

    return (
        <div className="space-y-2">
            {/* Collapsible header */}
            <button
                type="button"
                onClick={() => setIsOpen(!isOpen)}
                className="w-full flex items-center gap-2 px-3 py-2.5 bg-violet-50/55 rounded-xl border border-violet-200/70 hover:bg-violet-50 transition-colors cursor-pointer"
            >
                <Brush className="h-4 w-4 text-[#7B4CE8]" />
                <span className="text-xs font-semibold text-slate-800 flex-1 text-left">Draw Designs on Slices</span>
                <span
                    className="relative group"
                    onClick={(e) => e.stopPropagation()}
                >
                    <Info className="h-3.5 w-3.5 text-[#7B4CE8]/65 hover:text-[#7B4CE8] transition-colors" />
                    <span className="absolute right-0 top-5 z-50 hidden group-hover:block w-48 p-2 text-xs text-white bg-gray-800 rounded-lg shadow-lg">
                        {isGroupedMode
                            ? 'Pattern applies to the entire selected dataset in grouped mode.'
                            : isAreaMode
                            ? "Pattern applies to the current dataset's filled area."
                            : 'Select a slice and apply a decorative pattern overlay.'}
                    </span>
                </span>
                <ChevronDown className={`h-4 w-4 text-slate-500 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
            </button>

            {isOpen && (
                <div className="space-y-3 pl-1 pr-1">
                    {/* Slice picker — only for single-mode, non-area chart types */}
                    {showSlicePicker && (
                        <div className="space-y-1">
                            <Label className="text-xs font-medium">Slice</Label>
                            <Select
                                value={String(selectedSliceIndex)}
                                onValueChange={(val) => setSelectedSliceIndex(val === 'all' ? 'all' : Number(val))}
                            >
                                <SelectTrigger className="h-8 text-xs">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">All Slices</SelectItem>
                                    {sliceLabels.slice(0, 100).map((label: string, idx: number) => (
                                        <SelectItem key={idx} value={String(idx)}>{label || `Slice ${idx + 1}`}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    )}


                    {/* Design picker */}
                    <div className="space-y-1">
                        <Label className="text-xs font-medium">Design</Label>
                        <Select
                            value={currentType || 'none'}
                            onValueChange={(val) => {
                                if (val === 'none') {
                                    removePattern();
                                } else {
                                    applyPattern({ type: val });
                                }
                            }}
                        >
                            <SelectTrigger className="h-8 text-xs">
                                <SelectValue placeholder="None" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="none">None</SelectItem>
                                {Object.entries(PATTERN_TYPES).map(([key, label]) => (
                                    <SelectItem key={key} value={key}>{label}</SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>

                    {/* Pattern customization — only show if a pattern is selected */}
                    {currentType && (
                        <div className="space-y-3 p-3 bg-gray-50 rounded-lg border border-gray-200">
                            {/* Color */}
                            <div className="space-y-1">
                                <Label className="text-xs font-medium">Pattern Color</Label>
                                <div className="flex items-center gap-2 h-8 relative">
                                    <div className="relative w-6 h-6 rounded-full border-2 border-white shadow-md cursor-pointer hover:scale-110 transition-transform overflow-hidden flex-shrink-0" style={{ backgroundColor: currentColor }}>
                                        <input
                                            type="color"
                                            value={currentColor.startsWith('#') ? currentColor : '#000000'}
                                            onChange={(e) => applyPattern({ color: e.target.value })}
                                            className="absolute -inset-2 w-[200%] h-[200%] opacity-0 cursor-pointer"
                                        />
                                    </div>
                                    <Input
                                        value={currentColor}
                                        onChange={(e) => applyPattern({ color: e.target.value })}
                                        className="h-8 text-xs flex-1"
                                        placeholder="rgba(0,0,0,0.5)"
                                    />
                                </div>
                            </div>

                            {/* Line Width & Spacing */}
                            <div className="grid grid-cols-2 gap-3">
                                <div className="space-y-1">
                                    <div className="flex items-center justify-between">
                                        <Label className="text-xs font-medium">Line Width</Label>
                                        <span className="text-xs text-gray-500">{currentLineWidth}px</span>
                                    </div>
                                    <Slider
                                        value={[currentLineWidth]}
                                        onValueChange={([val]) => applyPattern({ lineWidth: val })}
                                        min={1}
                                        max={8}
                                        step={0.5}
                                    />
                                </div>

                                <div className="space-y-1">
                                    <div className="flex items-center justify-between">
                                        <Label className="text-xs font-medium">Spacing</Label>
                                        <span className="text-xs text-gray-500">{currentSpacing}px</span>
                                    </div>
                                    <Slider
                                        value={[currentSpacing]}
                                        onValueChange={([val]) => applyPattern({ spacing: val })}
                                        min={4}
                                        max={30}
                                        step={1}
                                    />
                                </div>
                            </div>

                            {/* Opacity */}
                            <div className="space-y-1">
                                <div className="flex items-center justify-between">
                                    <Label className="text-xs font-medium">Opacity</Label>
                                    <span className="text-xs text-gray-500">{currentOpacity}%</span>
                                </div>
                                <Slider
                                    value={[currentOpacity]}
                                    onValueChange={([val]) => applyPattern({ opacity: val })}
                                    min={5}
                                    max={100}
                                    step={5}
                                />
                            </div>

                            {/* Remove pattern button */}
                            <Button
                                variant="outline"
                                size="sm"
                                className="w-full h-7 text-xs text-red-600 border-red-200 hover:bg-red-50"
                                onClick={removePattern}
                            >
                                Remove Pattern
                            </Button>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
