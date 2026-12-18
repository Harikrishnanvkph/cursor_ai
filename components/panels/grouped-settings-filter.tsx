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

function isDatasetInActiveGroup(ds: any, activeGroupId?: string | null): boolean {
  return (
    ds?.mode === 'grouped' &&
    (!activeGroupId || ds.groupId === activeGroupId || (!ds.groupId && activeGroupId === 'default'))
  )
}

let lastFilterScope: { chartMode: string; activeGroupId: string; datasetsLength: number } | null = null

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

  const datasets = chartData?.datasets || []

  // Get available datasets scoped to current mode / active group
  const availableDatasets = chartMode === 'grouped'
    ? datasets
        .map((ds: any, i: number) => ({ ds, index: i }))
        .filter(({ ds }: any) => isDatasetInActiveGroup(ds, activeGroupId))
    : datasets.map((ds: any, i: number) => ({ ds, index: i }))

  // Reset settingsDatasetId when chartMode, activeGroupId, or datasets.length changes or selection becomes out-of-bounds
  useEffect(() => {
    const nextScope = {
      chartMode,
      activeGroupId: activeGroupId || '',
      datasetsLength: datasets.length,
    }
    const scopeChanged =
      lastFilterScope !== null &&
      (lastFilterScope.chartMode !== nextScope.chartMode ||
        lastFilterScope.activeGroupId !== nextScope.activeGroupId ||
        lastFilterScope.datasetsLength !== nextScope.datasetsLength)
    lastFilterScope = nextScope

    if (settingsDatasetId === null) return

    const parsedId = parseInt(settingsDatasetId, 10)
    const isOutOfBounds = Number.isNaN(parsedId) || parsedId < 0 || parsedId >= datasets.length
    const isMissingFromScope = !availableDatasets.some(({ index }) => index === parsedId)

    if (scopeChanged || isOutOfBounds || isMissingFromScope) {
      setSettingsDatasetId(null)
      setSettingsSliceIndex(null)
    }
  }, [chartMode, activeGroupId, datasets.length, availableDatasets, settingsDatasetId, setSettingsDatasetId, setSettingsSliceIndex])

  const parsedDatasetId = settingsDatasetId !== null ? parseInt(settingsDatasetId, 10) : NaN
  const isDatasetSelectionValid =
    !Number.isNaN(parsedDatasetId) &&
    availableDatasets.some(({ index }) => index === parsedDatasetId)

  // Determine active target dataset for slice list
  const selectedDatasetIdx = isDatasetSelectionValid
    ? parsedDatasetId
    : (chartMode === 'single'
        ? activeDatasetIndex
        : (availableDatasets[0]?.index ?? activeDatasetIndex ?? 0))

  const targetDataset = datasets[selectedDatasetIdx] || datasets[0]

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
          value={isDatasetSelectionValid ? String(settingsDatasetId) : 'all'}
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
  const datasets = chartData?.datasets || []

  const scopeMatches =
    lastFilterScope === null ||
    (lastFilterScope.chartMode === chartMode &&
      lastFilterScope.activeGroupId === (activeGroupId || '') &&
      lastFilterScope.datasetsLength === datasets.length)

  if (settingsDatasetId !== null && scopeMatches) {
    const specificIndex = parseInt(settingsDatasetId, 10)
    const isValidIndex =
      !Number.isNaN(specificIndex) &&
      specificIndex >= 0 &&
      specificIndex < datasets.length &&
      (chartMode !== 'grouped' || isDatasetInActiveGroup(datasets[specificIndex], activeGroupId))

    if (isValidIndex) {
      return {
        targetIndices: [specificIndex],
        primaryIndex: specificIndex,
        isAllDatasets: false,
        isSingleDataset: true,
      }
    }
  }

  if (chartMode === 'single') {
    const safeIndex = activeDatasetIndex >= 0 && activeDatasetIndex < datasets.length ? activeDatasetIndex : 0
    return {
      targetIndices: datasets.length > 0 ? [safeIndex] : [],
      primaryIndex: safeIndex,
      isAllDatasets: true,
      isSingleDataset: datasets.length === 1,
    }
  }

  // Grouped mode with "all" selected, strictly scoped to active group
  const groupIndices = datasets
    .map((ds: any, i: number) => ({ ds, i }))
    .filter(({ ds }: any) => isDatasetInActiveGroup(ds, activeGroupId))
    .map(({ i }: any) => i)

  return {
    targetIndices: groupIndices,
    primaryIndex: groupIndices[0] ?? 0,
    isAllDatasets: true,
    isSingleDataset: groupIndices.length === 1,
  }
}
