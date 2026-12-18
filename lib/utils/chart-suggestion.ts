import type { SupportedChartType } from "@/lib/chart-defaults"
import type { ParsedSpreadsheet } from "@/lib/utils/spreadsheet-parser"
import { isCoordinateChart } from "@/lib/chart-types"

export interface ImportedTableSummary {
  rowCount: number
  seriesCount: number
  suggestedTitle: string
  tags: string[]
}

const GROUPED_CAPABLE_TYPES: ReadonlySet<string> = new Set([
  "bar",
  "horizontalBar",
  "stackedBar",
  "line",
  "area",
  "radar",
  "bar3d",
  "horizontalBar3d",
])

export function supportsGroupedSeries(chartType: string): boolean {
  return GROUPED_CAPABLE_TYPES.has(chartType)
}

function inferTitle(datasetNames: string[], fileTitle?: string): string {
  if (fileTitle && fileTitle.trim()) return fileTitle.trim()
  const nonGeneric = datasetNames.filter(
    (n) => n.trim() && !/^Dataset\s+\d+$/i.test(n.trim())
  )
  if (nonGeneric.length === 1) return nonGeneric[0].trim()
  if (nonGeneric.length > 1) return `${nonGeneric[0].trim()} vs ${nonGeneric[1].trim()}`
  return "Imported Chart"
}

export function summarizeImportedTable(
  model: ParsedSpreadsheet,
  options?: { fileTitle?: string }
): ImportedTableSummary {
  const { datasetNames, sliceLabels } = model
  const rowCount = sliceLabels.length
  const seriesCount = datasetNames.length

  const tags: string[] = [
    seriesCount > 1 ? `${seriesCount} Series (Grouped)` : "Single Series",
    `${rowCount} ${rowCount === 1 ? "Point" : "Categories"}`,
  ]

  return {
    rowCount,
    seriesCount,
    suggestedTitle: inferTitle(datasetNames, options?.fileTitle),
    tags,
  }
}

export function getImportAdaptationHint(
  chartType: SupportedChartType,
  seriesCount: number,
  datasetNames: string[]
): { kind: "grouped" | "coordinate" | "single-subset" | "single"; message: string } {
  if (isCoordinateChart(chartType)) {
    const xName = datasetNames[0] || "Col 1"
    const yName = datasetNames[1] || datasetNames[0] || "Col 2"
    if (chartType === "bubble") {
      const rName = datasetNames[2] ? `, ${datasetNames[2]} → Size` : ", default Size"
      return {
        kind: "coordinate",
        message: `Maps ${xName} → X, ${yName} → Y${rName}`,
      }
    }
    return {
      kind: "coordinate",
      message: seriesCount >= 2 ? `Plots ${xName} (X) vs ${yName} (Y)` : `Plots index (X) vs ${xName} (Y)`,
    }
  }

  if (seriesCount > 1 && supportsGroupedSeries(chartType)) {
    return {
      kind: "grouped",
      message: `Creates a grouped chart comparing all ${seriesCount} columns side-by-side`,
    }
  }

  if (seriesCount > 1 && !supportsGroupedSeries(chartType)) {
    return {
      kind: "single-subset",
      message: `Single-series chart — will use "${datasetNames[0] || "Dataset 1"}"`,
    }
  }

  return {
    kind: "single",
    message: `Creates a single chart from "${datasetNames[0] || "Dataset 1"}"`,
  }
}
