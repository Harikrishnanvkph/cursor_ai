"use client"

import { useChartStore } from "@/lib/chart-store"
import { useUIStore } from "@/lib/stores/ui-store"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { useEffect } from "react"
import { useIsModernPanel } from "@/components/editor/modern-panel-context"
import { useShallow } from "zustand/react/shallow"

/**
 * GroupedSettingsFilter - Shows Dataset and Slice dropdowns
 * at the top of Design, Labels, and Styling panels.
 * 
 * Dataset dropdown: Select "All Datasets" or a specific dataset
 * Slice dropdown: Select "All Slices" or a specific slice/data point
 */
export function GroupedSettingsFilter() {
  const isModern = useIsModernPanel()
  const {
    chartMode,
    chartData,
    chartType,
    activeDatasetIndex,
    activeGroupId,
  } = useChartStore(useShallow((s) => ({ chartMode: s.chartMode, chartData: s.chartData, chartType: s.chartType, activeDatasetIndex: s.activeDatasetIndex, activeGroupId: s.activeGroupId })))

  const {
    settingsDatasetId,
    setSettingsDatasetId,
    settingsSliceIndex,
    setSettingsSliceIndex,
  } = useUIStore(useShallow((s) => ({ settingsDatasetId: s.settingsDatasetId, setSettingsDatasetId: s.setSettingsDatasetId, settingsSliceIndex: s.settingsSliceIndex, setSettingsSliceIndex: s.setSettingsSliceIndex })))

  // Slices only apply to categorical/slice-based chart types (pie, doughnut, bar, polarArea, etc.)
  // Continuous series like timeline, line, scatter, bubble do NOT have slices.
  const isSliceSupported = !['timeline', 'line', 'scatter', 'bubble'].includes(chartType as string)

  // Get available datasets
  const availableDatasets = chartMode === 'grouped' && activeGroupId
    ? chartData.datasets
        .map((ds: any, i: number) => ({ ds, index: i }))
        .filter(({ ds }: any) => !ds.groupId || ds.groupId === activeGroupId)
    : chartData.datasets.map((ds: any, i: number) => ({ ds, index: i }))

  // Determine active target dataset for slice list
  const selectedDatasetIdx = settingsDatasetId !== null 
    ? parseInt(settingsDatasetId) 
    : (availableDatasets[0]?.index ?? activeDatasetIndex ?? 0)

  const targetDataset = chartData.datasets[selectedDatasetIdx] || chartData.datasets[0]

  const sliceLabels: string[] =
    (targetDataset as any)?.sliceLabels ||
    chartData.labels?.map(String) ||
    []
  const sliceCount = targetDataset?.data?.length || sliceLabels.length || 0
  const displaySliceCount = Math.min(sliceCount, 100)

  // Reset slice selection when dataset, group changes, or if slices not supported
  useEffect(() => {
    setSettingsSliceIndex(null)
  }, [activeDatasetIndex, activeGroupId, setSettingsSliceIndex])

  useEffect(() => {
    if (!isSliceSupported && settingsSliceIndex !== null) {
      setSettingsSliceIndex(null)
    }
  }, [isSliceSupported, settingsSliceIndex, setSettingsSliceIndex])

  if (!chartData?.datasets || chartData.datasets.length === 0) return null

  // If there's only one dataset and slices are not supported, there is nothing to filter
  if (availableDatasets.length <= 1 && !isSliceSupported) return null

  const handleDatasetChange = (value: string) => {
    setSettingsDatasetId(value === 'all' ? null : value)
    setSettingsSliceIndex(null) // Reset slice selection when dataset changes
  }

  const handleSliceChange = (value: string) => {
    setSettingsSliceIndex(value === 'all' ? null : Number(value))
  }

  return (
    <div className={isModern ? "flex items-start gap-2.5 pb-3 border-b border-slate-100" : "flex items-start gap-3 pb-3 mb-1 border-b border-gray-100 dark:border-gray-800"}>
      {/* Dataset Dropdown */}
      <div className="flex-1 min-w-0">
        <label className={isModern ? "text-[11px] font-medium text-slate-500 mb-1 block" : "text-[10px] font-semibold text-gray-500 uppercase tracking-wider mb-1 block"}>
          Dataset
        </label>
        <Select
          value={settingsDatasetId !== null ? String(settingsDatasetId) : 'all'}
          onValueChange={handleDatasetChange}
        >
          <SelectTrigger className={isModern ? "h-8 text-xs bg-white border-slate-200/90 hover:bg-slate-50 transition-colors" : "h-8 text-xs bg-gray-50 dark:bg-gray-800 border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"}>
            <SelectValue placeholder="All Datasets" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all" className={isModern ? "text-xs font-medium text-indigo-600" : "text-xs font-medium text-blue-600"}>
              All Datasets
            </SelectItem>
            {availableDatasets.length > 0 && <SelectSeparator />}
            {availableDatasets.map(({ ds, index }: any) => (
              <SelectItem key={index} value={String(index)} className="text-xs">
                {ds.label || ds.name || ds.sourceTitle || `Dataset ${index + 1}`}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Slice Dropdown - only for slice-based charts */}
      {isSliceSupported && (
        <div className="flex-1 min-w-0">
          <label className={isModern ? "text-[11px] font-medium text-slate-500 mb-1 block" : "text-[10px] font-semibold text-gray-500 uppercase tracking-wider mb-1 block"}>
            Slice
          </label>
          <Select
            value={settingsSliceIndex !== null ? String(settingsSliceIndex) : 'all'}
            onValueChange={handleSliceChange}
          >
            <SelectTrigger className={isModern ? "h-8 text-xs bg-white border-slate-200/90 hover:bg-slate-50 transition-colors" : "h-8 text-xs bg-gray-50 dark:bg-gray-800 border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"}>
              <SelectValue placeholder="All Slices" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all" className={isModern ? "text-xs font-medium text-indigo-600" : "text-xs font-medium text-blue-600"}>
                All Slices
              </SelectItem>
              {sliceCount > 0 && <SelectSeparator />}
              {Array.from({ length: displaySliceCount }, (_, idx) => (
                <SelectItem key={idx} value={String(idx)} className="text-xs">
                  {String(sliceLabels[idx] || chartData.labels?.[idx] || `Slice ${idx + 1}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
    </div>
  )
}

/**
 * Hook: useGroupedSettingsTarget
 * 
 * Returns the dataset indices that the current settings should apply to,
 * based on the settings filter state.
 */
export function useGroupedSettingsTarget() {
  const {
    chartMode,
    chartData,
    activeDatasetIndex,
    activeGroupId,
  } = useChartStore(useShallow((s) => ({ chartMode: s.chartMode, chartData: s.chartData, activeDatasetIndex: s.activeDatasetIndex, activeGroupId: s.activeGroupId })))

  const settingsDatasetId = useUIStore((s) => s.settingsDatasetId)

  if (settingsDatasetId !== null) {
    const specificIndex = parseInt(settingsDatasetId)
    return {
      targetIndices: [specificIndex],
      primaryIndex: specificIndex,
      isAllDatasets: false,
      isSingleDataset: true,
    }
  }

  if (chartMode === 'single') {
    return {
      targetIndices: [activeDatasetIndex],
      primaryIndex: activeDatasetIndex,
      isAllDatasets: true,
      isSingleDataset: chartData.datasets.length === 1,
    }
  }

  // Grouped mode with "all" selected
  const groupIndices = chartData.datasets
    .map((ds: any, i: number) => ({ ds, i }))
    .filter(({ ds }: any) => !activeGroupId || ds.groupId === activeGroupId)
    .map(({ i }: any) => i)

  return {
    targetIndices: groupIndices.length > 0 ? groupIndices : chartData.datasets.map((_, i) => i),
    primaryIndex: groupIndices[0] ?? 0,
    isAllDatasets: true,
    isSingleDataset: false,
  }
}
