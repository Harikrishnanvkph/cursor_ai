import {
  getDefaultConfigForType,
  type ExtendedChartData,
  type ExtendedChartDataset,
  type ExtendedChartOptions,
  type SupportedChartType,
} from "@/lib/chart-defaults"
import { isCoordinateChart } from "@/lib/chart-types"
import { ensurePointIds } from "@/lib/data-binding/data-normalizer"
import { getDefaultImageConfig } from "@/lib/plugins/universal-image-plugin"
import {
  applyOpacityToColor,
  darkenColor,
  generateColorPalette,
} from "@/lib/utils/color-utils"
import type { ParsedSpreadsheet } from "@/lib/utils/spreadsheet-parser"

export interface BuildTemplateChartPayloadOptions {
  model: ParsedSpreadsheet
  chartType: SupportedChartType
  kind: "single" | "grouped"
  uniformityMode?: "uniform" | "mixed"
  title?: string
  selectedSeriesIndex?: number
  existingDatasets?: ExtendedChartDataset[]
}

/**
 * Build isolated chartData and chartConfig for a Template Draft from parsed grid data.
 * Never assigns standalone canvas WxH dimensions so the chart fits responsively inside any template zone.
 */
export function buildTemplateChartFromModel({
  model,
  chartType,
  kind,
  uniformityMode = "uniform",
  title = "Template Chart",
  selectedSeriesIndex = 0,
  existingDatasets = [],
}: BuildTemplateChartPayloadOptions): {
  chartData: ExtendedChartData
  chartConfig: ExtendedChartOptions
  kind: "single" | "grouped"
} {
  const isCoord = isCoordinateChart(chartType)
  const freshConfig = JSON.parse(
    JSON.stringify(getDefaultConfigForType(chartType as any))
  ) as any

  delete freshConfig.width
  delete freshConfig.height
  delete freshConfig.manualDimensions
  delete freshConfig.dynamicDimension
  delete freshConfig.templateDimensions
  delete freshConfig.originalDimensions
  freshConfig.responsive = true
  freshConfig.decorationShapes = []
  freshConfig.background = {
    ...(freshConfig.background || {}),
    type: "transparent",
    color: "transparent",
    opacity: 100,
  }
  if (title.trim()) {
    freshConfig.plugins = freshConfig.plugins || {}
    freshConfig.plugins.title = {
      ...freshConfig.plugins.title,
      display: true,
      text: title.trim(),
    }
  }
  freshConfig.visualSettings = {
    ...freshConfig.visualSettings,
    uniformityMode: kind === "grouped" ? uniformityMode : "uniform",
  }

  if (isCoord) {
    const hasMultiNumericCols = model.datasetValues.length >= 2
    const rawPoints =
      model.coordinatePoints && model.coordinatePoints.length > 0
        ? model.coordinatePoints.map((pt, idx) =>
            hasMultiNumericCols
              ? pt
              : {
                  name: pt.name,
                  x: (idx + 1) * 10,
                  y: model.datasetValues[0]?.[idx] ?? pt.y,
                  r: pt.r ?? 10,
                }
          )
        : model.sliceLabels.map((name, idx) => ({
            name,
            x: (idx + 1) * 10,
            y: model.datasetValues[0]?.[idx] ?? 0,
            r: 10,
          }))

    const data =
      chartType === "bubble"
        ? rawPoints.map((p) => ({ x: p.x, y: p.y, r: p.r ?? 10 }))
        : rawPoints.map((p) => ({ x: p.x, y: p.y }))

    const colors = generateColorPalette(data.length)
    const sliceLabels = rawPoints.map((p) => p.name)
    const ds: ExtendedChartDataset = {
      label: title.trim() || "Series 1",
      data,
      backgroundColor: colors,
      borderColor: colors.map((c) => darkenColor(c, 20)),
      borderWidth: 2,
      pointRadius: 6,
      pointImages: Array(data.length).fill(null),
      pointImageConfig: data.map(() => getDefaultImageConfig(chartType)),
      pointIds: ensurePointIds(undefined, data.length, "tpl_coord_0", true),
      sliceLabels,
      chartType,
      mode: "single",
      chartConfig: JSON.parse(JSON.stringify(freshConfig)),
    }
    return {
      chartData: { labels: sliceLabels, datasets: [ds] },
      chartConfig: freshConfig,
      kind: "single",
    }
  }

  if (kind === "grouped") {
    const count = Math.max(1, model.datasetNames.length)
    const seriesColors = generateColorPalette(count)
    const datasets: ExtendedChartDataset[] = model.datasetNames.map((dsName, idx) => {
      const prev = existingDatasets[idx]
      const dsType =
        uniformityMode === "mixed" && prev?.chartType
          ? (prev.chartType as SupportedChartType)
          : chartType
      const seriesColor = seriesColors[idx % seriesColors.length]
      const values = model.datasetValues[idx] || Array(model.sliceLabels.length).fill(0)
      const isContinuous = dsType === "line" || dsType === "area" || dsType === "radar"
      const fillColor =
        dsType === "area"
          ? applyOpacityToColor(seriesColor, 50)
          : dsType === "radar"
          ? applyOpacityToColor(seriesColor, 25)
          : seriesColor

      return {
        label: dsName || `Series ${idx + 1}`,
        data: values,
        backgroundColor: isContinuous ? fillColor : Array(values.length).fill(fillColor),
        borderColor: isContinuous ? seriesColor : Array(values.length).fill(darkenColor(seriesColor, 20)),
        borderWidth: 2,
        pointRadius: dsType === "line" || dsType === "area" ? 4 : 5,
        fill: dsType === "area" || dsType === "radar",
        sliceLabels: [...model.sliceLabels],
        pointImages: prev?.pointImages?.slice(0, values.length) || Array(values.length).fill(null),
        pointImageConfig: values.map((_, i) => prev?.pointImageConfig?.[i] || getDefaultImageConfig(dsType)),
        pointIds: ensurePointIds(prev?.pointIds, values.length, `tpl_grp_${idx}`, false),
        chartType: dsType,
        mode: "grouped",
        groupId: "default",
        chartConfig: JSON.parse(JSON.stringify(freshConfig)),
      }
    })

    return {
      chartData: { labels: [...model.sliceLabels], datasets },
      chartConfig: freshConfig,
      kind: "grouped",
    }
  }

  // Single series
  const safeIdx =
    selectedSeriesIndex >= 0 && selectedSeriesIndex < model.datasetNames.length
      ? selectedSeriesIndex
      : 0
  const rawValues =
    model.datasetValues[safeIdx] || Array(model.sliceLabels.length).fill(0)
  const isSingleGauge = chartType === "gauge" && rawValues.length === 1
  const values = isSingleGauge
    ? [Math.abs(rawValues[0]), Math.max(0, 100 - Math.abs(rawValues[0]))]
    : rawValues
  const sliceLabels = isSingleGauge
    ? [model.sliceLabels[0] || "Value", "Remaining"]
    : [...model.sliceLabels]

  const isContinuous =
    chartType === "timeline" || chartType === "line" || chartType === "area" || chartType === "radar"
  const baseLineColor = chartType === "timeline" ? "#10b981" : "#2563eb"
  const bg = isSingleGauge
    ? ["#3b82f6", "#e5e7eb"]
    : isContinuous
    ? applyOpacityToColor(baseLineColor, chartType === "timeline" ? 12 : chartType === "area" ? 25 : 20)
    : generateColorPalette(values.length)
  const border = isSingleGauge
    ? ["transparent", "transparent"]
    : isContinuous
    ? baseLineColor
    : (bg as string[]).map((c) => darkenColor(c, 20))

  const prevSingle = existingDatasets[0]
  const ds: ExtendedChartDataset = {
    label: model.datasetNames[safeIdx] || title.trim() || "Series 1",
    data: values,
    backgroundColor: prevSingle?.backgroundColor && !isContinuous && Array.isArray(prevSingle.backgroundColor) && prevSingle.backgroundColor.length === values.length ? prevSingle.backgroundColor : bg,
    borderColor: prevSingle?.borderColor && !isContinuous && Array.isArray(prevSingle.borderColor) && prevSingle.borderColor.length === values.length ? prevSingle.borderColor : border,
    borderWidth: chartType === "gauge" ? 0 : 2,
    pointRadius: chartType === "timeline" ? 0 : 4,
    pointHoverRadius: chartType === "timeline" ? 6 : 5,
    tension: chartType === "timeline" ? 0.15 : 0.25,
    fill: chartType === "area" || chartType === "timeline" || chartType === "radar",
    sliceLabels,
    pointImages: prevSingle?.pointImages?.slice(0, values.length) || Array(values.length).fill(null),
    pointImageConfig: values.map((_, i) => prevSingle?.pointImageConfig?.[i] || getDefaultImageConfig(chartType)),
    pointIds: ensurePointIds(prevSingle?.pointIds, values.length, "tpl_single_0", false),
    chartType,
    mode: "single",
    chartConfig: JSON.parse(JSON.stringify(freshConfig)),
  }

  return {
    chartData: { labels: sliceLabels, datasets: [ds] },
    chartConfig: freshConfig,
    kind: "single",
  }
}

/**
 * Convert an existing Template Draft's chartData into a string[][] grid for SpreadsheetGridEditor.
 */
export function templateChartDataToGrid(
  chartData: ExtendedChartData | undefined,
  chartType: SupportedChartType,
  kind: "single" | "grouped"
): string[][] {
  const datasets = chartData?.datasets || []
  if (datasets.length === 0) {
    return [
      ["", "Series 1"],
      ["Category A", "42"],
      ["Category B", "68"],
      ["Category C", "54"],
      ["Category D", "81"],
    ]
  }

  if (isCoordinateChart(chartType)) {
    const ds0 = datasets[0]
    const labels = ds0.sliceLabels || chartData?.labels || []
    const points = (ds0.data || []) as any[]
    const isBubble = chartType === "bubble"
    const header = isBubble ? ["Point", "X", "Y", "Radius"] : ["Point", "X", "Y"]
    const rows = points.map((pt, idx) => {
      const name = String(labels[idx] || `Point ${idx + 1}`)
      const x = typeof pt === "object" && pt !== null ? pt.x ?? idx * 10 : idx * 10
      const y = typeof pt === "object" && pt !== null ? pt.y ?? 0 : Number(pt) || 0
      return isBubble
        ? [name, String(x), String(y), String(pt?.r ?? 10)]
        : [name, String(x), String(y)]
    })
    return [header, ...rows]
  }

  const activeDatasets = kind === "single" ? datasets.slice(0, 1) : datasets
  const labels =
    kind === "single" && activeDatasets[0]?.sliceLabels?.length
      ? activeDatasets[0].sliceLabels
      : chartData?.labels || []
  const rowCount = Math.max(
    labels.length,
    ...activeDatasets.map((d) => (Array.isArray(d.data) ? d.data.length : 0))
  )

  const header = ["", ...activeDatasets.map((d, i) => d.label || `Series ${i + 1}`)]
  const rows: string[][] = []
  for (let r = 0; r < rowCount; r++) {
    const label = String(labels[r] || `Item ${r + 1}`)
    const vals = activeDatasets.map((d) => {
      const v = d.data?.[r]
      return typeof v === "number" ? String(v) : v ? String(v) : "0"
    })
    rows.push([label, ...vals])
  }
  return [header, ...rows]
}

/**
 * Starter sample data for 1-click "Quick Start with Sample Template"
 */
export function buildStarterTemplateSample(chartType: SupportedChartType = "bar"): {
  title: string
  chartType: SupportedChartType
  chartData: ExtendedChartData
  chartConfig: ExtendedChartOptions
} {
  const labels = ["Q1", "Q2", "Q3", "Q4"]
  const values = [42, 68, 54, 89]
  const palette = generateColorPalette(values.length)
  const cfg = JSON.parse(JSON.stringify(getDefaultConfigForType(chartType as any))) as any
  delete cfg.width
  delete cfg.height
  delete cfg.manualDimensions
  delete cfg.dynamicDimension
  delete cfg.templateDimensions
  delete cfg.originalDimensions
  cfg.responsive = true
  cfg.decorationShapes = []
  cfg.background = { type: "transparent", color: "transparent", opacity: 100 }
  cfg.plugins = cfg.plugins || {}
  cfg.plugins.title = { ...(cfg.plugins.title || {}), display: true, text: "Quarterly Revenue Growth" }

  const ds: ExtendedChartDataset = {
    label: "Revenue ($M)",
    data: values,
    backgroundColor: palette,
    borderColor: palette.map((c) => darkenColor(c, 20)),
    borderWidth: 2,
    sliceLabels: [...labels],
    pointImages: Array(values.length).fill(null),
    pointImageConfig: values.map(() => getDefaultImageConfig(chartType)),
    pointIds: ensurePointIds(undefined, values.length, "tpl_starter_0", false),
    chartType,
    mode: "single",
    chartConfig: JSON.parse(JSON.stringify(cfg)),
  }

  return {
    title: "Quarterly Revenue Growth",
    chartType,
    chartData: { labels, datasets: [ds] },
    chartConfig: cfg,
  }
}

/**
 * Determine whether a hex / rgb / rgba color string is visually dark (luminance < 0.48).
 */
export function isColorDark(colorStr: string | undefined | null): boolean {
  if (!colorStr || typeof colorStr !== "string") return false
  const s = colorStr.trim().toLowerCase()
  if (!s || s === "transparent" || s === "none") return false

  let r = 255
  let g = 255
  let b = 255

  const hex = s.startsWith("#") ? s.slice(1) : ""
  if (hex.length === 3 || hex.length === 4) {
    r = parseInt(hex[0] + hex[0], 16)
    g = parseInt(hex[1] + hex[1], 16)
    b = parseInt(hex[2] + hex[2], 16)
  } else if (hex.length >= 6) {
    r = parseInt(hex.slice(0, 2), 16)
    g = parseInt(hex.slice(2, 4), 16)
    b = parseInt(hex.slice(4, 6), 16)
  } else {
    const rgbMatch = s.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/)
    if (!rgbMatch) return false
    r = parseInt(rgbMatch[1], 10)
    g = parseInt(rgbMatch[2], 10)
    b = parseInt(rgbMatch[3], 10)
  }

  if ([r, g, b].some((n) => Number.isNaN(n))) return false
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255
  return lum < 0.48
}

/**
 * Apply readable axis ticks, titles, gridlines (~14% alpha), legend, datalabels contrast,
 * optional font family, and transparent canvas background to a chart config.
 */
export function applyChartContrastToConfig<T extends Record<string, any>>(
  rawConfig: T,
  opts: {
    textColor: string
    gridColor?: string
    fontFamily?: string
  }
): T {
  const cfg = JSON.parse(JSON.stringify(rawConfig || {})) as any
  const textColor = opts.textColor
  const gridColor =
    opts.gridColor ||
    (isColorDark(textColor) ? "rgba(15, 23, 42, 0.14)" : "rgba(255, 255, 255, 0.14)")

  cfg.background = {
    ...(cfg.background || {}),
    type: "transparent",
    color: "transparent",
    opacity: 100,
  }

  cfg.scales = { ...(cfg.scales || {}) }
  for (const axisKey of ["x", "y", "r"]) {
    if (cfg.scales[axisKey] || axisKey !== "r") {
      const axis = { ...(cfg.scales[axisKey] || {}) }
      axis.ticks = {
        ...(axis.ticks || {}),
        color: textColor,
        ...(opts.fontFamily ? { font: { ...(axis.ticks?.font || {}), family: opts.fontFamily } } : {}),
      }
      if (axis.title) {
        axis.title = {
          ...axis.title,
          color: textColor,
          ...(opts.fontFamily ? { font: { ...(axis.title?.font || {}), family: opts.fontFamily } } : {}),
        }
      }
      if (axisKey !== "r") {
        axis.grid = { ...(axis.grid || {}), color: gridColor }
      } else {
        axis.angleLines = { ...(axis.angleLines || {}), color: gridColor }
        axis.grid = { ...(axis.grid || {}), color: gridColor }
        axis.pointLabels = { ...(axis.pointLabels || {}), color: textColor }
      }
      cfg.scales[axisKey] = axis
    }
  }

  cfg.plugins = { ...(cfg.plugins || {}) }
  cfg.plugins.legend = {
    ...(cfg.plugins.legend || {}),
    labels: {
      ...(cfg.plugins.legend?.labels || {}),
      color: textColor,
      ...(opts.fontFamily ? { font: { ...(cfg.plugins.legend?.labels?.font || {}), family: opts.fontFamily } } : {}),
    },
  }

  cfg.plugins.datalabels = {
    ...(cfg.plugins.datalabels || {}),
    color: textColor,
    ...(opts.fontFamily ? { font: { ...(cfg.plugins.datalabels?.font || {}), family: opts.fontFamily } } : {}),
  }

  if (cfg.plugins.customLabelsConfig) {
    cfg.plugins.customLabelsConfig = {
      ...cfg.plugins.customLabelsConfig,
      color: textColor,
      ...(opts.fontFamily ? { fontFamily: opts.fontFamily } : {}),
    }
  }

  return cfg as T
}

/**
 * Strip standalone canvas dimensions and keep template-embedded chart config responsive + transparent.
 */
export function sanitizeConfigForTemplateDraft(
  baseConfig: ExtendedChartOptions | undefined,
  chartType: SupportedChartType,
  opts?: {
    title?: string
    kind?: "single" | "grouped"
    uniformityMode?: "uniform" | "mixed"
  }
): ExtendedChartOptions {
  const fallback = JSON.parse(JSON.stringify(getDefaultConfigForType(chartType as any)))
  const cfg: any = baseConfig ? JSON.parse(JSON.stringify(baseConfig)) : fallback
  delete cfg.width
  delete cfg.height
  delete cfg.manualDimensions
  delete cfg.dynamicDimension
  delete cfg.templateDimensions
  delete cfg.originalDimensions
  cfg.responsive = true
  cfg.decorationShapes = []
  cfg.background = {
    ...(cfg.background || {}),
    type: "transparent",
    color: "transparent",
    opacity: 100,
  }
  if (opts?.title && opts.title.trim()) {
    cfg.plugins = cfg.plugins || {}
    cfg.plugins.title = {
      ...(cfg.plugins.title || {}),
      display: true,
      text: opts.title.trim(),
    }
  }
  if (opts?.kind) {
    cfg.visualSettings = {
      ...(cfg.visualSettings || {}),
      uniformityMode: opts.kind === "grouped" ? (opts.uniformityMode || "uniform") : "uniform",
    }
  }
  return cfg as ExtendedChartOptions
}

/**
 * Merge newly extracted Content Bank data into an existing package while preserving user-edited roles and zoneOverrides.
 */
export function mergeRefreshedContentPackage(currentPkg: any | null, refreshed: any | null): any | null {
  if (!refreshed) return currentPkg
  const editedRoles = currentPkg?.editedRoles || {}
  return {
    ...refreshed,
    title: editedRoles.title && currentPkg?.title ? currentPkg.title : refreshed.title,
    titles: editedRoles.title && currentPkg?.titles ? currentPkg.titles : refreshed.titles,
    subtitle: editedRoles.subtitle && currentPkg?.subtitle ? currentPkg.subtitle : refreshed.subtitle,
    subtitles: editedRoles.subtitle && currentPkg?.subtitles ? currentPkg.subtitles : refreshed.subtitles,
    body: editedRoles.body && currentPkg?.body ? currentPkg.body : refreshed.body,
    narratives: editedRoles.body && currentPkg?.narratives ? currentPkg.narratives : refreshed.narratives,
    source: editedRoles.source && currentPkg?.source ? currentPkg.source : refreshed.source,
    callout: editedRoles.callout && currentPkg?.callout ? currentPkg.callout : refreshed.callout,
    editedRoles,
    zoneOverrides: currentPkg?.zoneOverrides || {},
  }
}


