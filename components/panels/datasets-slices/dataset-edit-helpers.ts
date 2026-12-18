import { useChartStore, type ExtendedChartDataset, type SupportedChartType } from "@/lib/chart-store"
import { useChatStore } from "@/lib/chat-store"
import { getEffectiveChartTitle, saveChartTitle } from "@/lib/hooks/use-chart-rename"
import type { ChartDimensions } from "@/components/dialogs/chart-setup-dialog"

export function buildDimensionsFromChartConfig(chartConfig: any): ChartDimensions {
  const width = parseFloat(chartConfig?.width || "800")
  const height = parseFloat(chartConfig?.height || "600")
  return {
    width: Number.isFinite(width) && width > 0 ? width : 800,
    height: Number.isFinite(height) && height > 0 ? height : 600,
    isResponsive: Boolean(chartConfig?.responsive),
  }
}

export function buildEditDatasetsForModal({
  chartData,
  chartMode,
  filteredDatasets,
  targetDatasetIndex,
  fallbackChartType,
}: {
  chartData: any
  chartMode: string
  filteredDatasets: ExtendedChartDataset[]
  targetDatasetIndex: number
  fallbackChartType?: SupportedChartType
}): ExtendedChartDataset[] | undefined {
  const datasets = chartData?.datasets || []
  if (chartMode === "single") {
    const currentTarget = datasets[targetDatasetIndex] || filteredDatasets[0] || datasets[0]
    if (!currentTarget) return undefined
    return [
      {
        ...currentTarget,
        chartType: currentTarget.chartType || fallbackChartType,
        sliceLabels: currentTarget.sliceLabels || chartData.labels || [],
      },
    ]
  }
  return filteredDatasets.map((ds) => ({
    ...ds,
    chartType: ds.chartType || fallbackChartType,
    sliceLabels: ds.sliceLabels || chartData.labels || [],
  }))
}

export interface ApplyChartSetupEditParams {
  dims?: ChartDimensions
  datasets?: any[]
  newChartType?: SupportedChartType
  uniformityMode?: "uniform" | "mixed"
  groupName?: string
  chartMode: string
  activeGroupId?: string
  targetDatasetIndex: number
  initialDimensions?: ChartDimensions
  updateGroup?: (id: string, updates: any) => void
}

export async function applyChartSetupEdit({
  dims,
  datasets,
  newChartType,
  uniformityMode,
  groupName,
  chartMode,
  activeGroupId,
  targetDatasetIndex,
  initialDimensions,
  updateGroup,
}: ApplyChartSetupEditParams): Promise<void> {
  if (!datasets || datasets.length === 0) return

  const store = useChartStore.getState()
  const currentData = store.chartData

  const didDimensionsChange = Boolean(
    dims &&
      initialDimensions &&
      (dims.width !== initialDimensions.width ||
        dims.height !== initialDimensions.height ||
        dims.isResponsive !== initialDimensions.isResponsive)
  )

  const applyDimensionPatch = (cfg: any) => {
    if (!didDimensionsChange || !dims) return cfg
    const cloned = JSON.parse(JSON.stringify(cfg || {}))
    if (dims.isResponsive) {
      cloned.responsive = true
      cloned.manualDimensions = false
      cloned.dynamicDimension = false
    } else {
      cloned.responsive = false
      cloned.manualDimensions = true
      cloned.dynamicDimension = false
      cloned.width = `${dims.width}px`
      cloned.height = `${dims.height}px`
    }
    return cloned
  }

  if (chartMode === "grouped" && activeGroupId) {
    const isInTargetGroup = (d: any) =>
      d.groupId === activeGroupId || (!d.groupId && activeGroupId === "default")
    const otherDatasets = currentData.datasets.filter((d: any) => !isInTargetGroup(d))
    const currentGroup = store.groups?.find((g: any) => g.id === activeGroupId)
    const trimmedGroupName = groupName?.trim()
    const previousGroupName = currentGroup?.name || getEffectiveChartTitle()

    let activeCfg = applyDimensionPatch(
      currentGroup?.chartConfig || store.getActiveChartConfig()
    )
    activeCfg = JSON.parse(JSON.stringify(activeCfg || {}))

    if (uniformityMode) {
      activeCfg.visualSettings = {
        ...(activeCfg.visualSettings || {}),
        uniformityMode,
      }
    }

    if (trimmedGroupName && activeCfg?.plugins?.title) {
      const currentCanvasText = String(activeCfg.plugins.title.text || "").trim()
      if (
        !currentCanvasText ||
        currentCanvasText === previousGroupName ||
        currentCanvasText === currentGroup?.name ||
        currentCanvasText === "Chart 1"
      ) {
        activeCfg.plugins = activeCfg.plugins || {}
        activeCfg.plugins.title = {
          ...activeCfg.plugins.title,
          text: trimmedGroupName,
        }
      }
    }

    const updatedGroupDatasets = datasets.map((dataset) => ({
      ...dataset,
      groupId: activeGroupId,
      mode: "grouped",
      chartConfig: JSON.parse(JSON.stringify(activeCfg)),
    }))

    const mergedDatasets = [...otherDatasets, ...updatedGroupDatasets]
    const nextLabels =
      updatedGroupDatasets[0]?.sliceLabels || currentData.labels
    const newChartData = {
      ...currentData,
      labels: nextLabels,
      datasets: mergedDatasets,
    }

    const prevActiveDs = currentData.datasets[store.activeDatasetIndex]
    const prevGroupDatasets = currentData.datasets.filter(isInTargetGroup)
    const idxInGroup = prevActiveDs ? prevGroupDatasets.indexOf(prevActiveDs) : -1
    const clampedGroupIdx =
      idxInGroup >= 0 ? Math.min(updatedGroupDatasets.length - 1, idxInGroup) : 0
    const nextActiveDatasetIndex =
      updatedGroupDatasets.length > 0
        ? otherDatasets.length + Math.max(0, clampedGroupIdx)
        : 0

    const resolvedBaseChartType = (newChartType ||
      updatedGroupDatasets[0]?.chartType ||
      currentGroup?.baseChartType ||
      store.chartType) as SupportedChartType
    const nextCategory: "categorical" | "coordinate" =
      resolvedBaseChartType === "scatter" || resolvedBaseChartType === "bubble"
        ? "coordinate"
        : "categorical"

    const groupUpdates: Record<string, any> = {
      chartConfig: JSON.parse(JSON.stringify(activeCfg)),
      category: nextCategory,
      baseChartType: resolvedBaseChartType,
      ...(uniformityMode ? { uniformityMode } : {}),
      ...(trimmedGroupName ? { name: trimmedGroupName } : {}),
    }

    useChartStore.setState({
      chartData: newChartData,
      groupedModeData: newChartData,
      chartConfig: activeCfg,
      activeDatasetIndex: nextActiveDatasetIndex,
      chartType: resolvedBaseChartType,
      ...(mergedDatasets.length > 0 ? { hasJSON: true } : {}),
    })

    if (updateGroup) {
      updateGroup(activeGroupId, groupUpdates)
    } else {
      useChartStore.setState((state: any) => ({
        groups: (state.groups || []).map((g: any) =>
          g.id === activeGroupId ? { ...g, ...groupUpdates } : g
        ),
      }))
    }

    useChatStore.getState().updateChartState({
      chartType: resolvedBaseChartType,
      chartData: newChartData,
      chartConfig: activeCfg,
    })

    if (trimmedGroupName && currentGroup?.name !== trimmedGroupName) {
      await saveChartTitle(trimmedGroupName, { silent: true })
    }
    return
  }

  const firstDataset = datasets[0]
  const safeTargetIdx =
    targetDatasetIndex >= 0 && targetDatasetIndex < currentData.datasets.length
      ? targetDatasetIndex
      : 0
  const existingTarget = currentData.datasets[safeTargetIdx] || {}
  const previousTitle = getEffectiveChartTitle()
  const trimmedGroupName = groupName?.trim()

  let updatedTargetConfig = applyDimensionPatch(
    existingTarget.chartConfig || store.getActiveChartConfig()
  )
  if (trimmedGroupName && updatedTargetConfig?.plugins?.title) {
    const currentCanvasText = String(updatedTargetConfig.plugins.title.text || "").trim()
    if (!currentCanvasText || currentCanvasText === previousTitle || currentCanvasText === "Chart 1") {
      const clonedConfig = JSON.parse(JSON.stringify(updatedTargetConfig))
      clonedConfig.plugins = clonedConfig.plugins || {}
      clonedConfig.plugins.title = {
        ...clonedConfig.plugins.title,
        text: trimmedGroupName,
      }
      updatedTargetConfig = clonedConfig
    }
  }

  const updatedDatasets = [...currentData.datasets]
  updatedDatasets[safeTargetIdx] = {
    ...existingTarget,
    ...firstDataset,
    label: firstDataset.name || firstDataset.label || existingTarget.label,
    chartType:
      newChartType || firstDataset.type || firstDataset.chartType || existingTarget.chartType,
    sliceLabels: firstDataset.sliceLabels || existingTarget.sliceLabels || currentData.labels,
    chartConfig: updatedTargetConfig,
  }
  const newChartData = {
    ...currentData,
    labels: firstDataset.sliceLabels || existingTarget.sliceLabels || currentData.labels,
    datasets: updatedDatasets,
  }
  useChartStore.setState({
    chartData: newChartData,
    singleModeData: newChartData,
    chartConfig: updatedTargetConfig,
    ...(newChartType && safeTargetIdx === store.activeDatasetIndex
      ? { chartType: newChartType as any }
      : {}),
  })
  useChatStore.getState().updateChartState({
    chartType: newChartType || store.chartType,
    chartData: newChartData,
    chartConfig: updatedTargetConfig,
  })
  if (trimmedGroupName) {
    await saveChartTitle(trimmedGroupName, { silent: true })
  }
}
