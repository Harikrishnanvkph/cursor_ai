import { filterChartDataForExport, processTimelineDataForExport } from "@/lib/html-exporter"
import { sanitizeSpreadsheetCell } from "@/lib/utils/spreadsheet-parser"

export interface ExportChartCSVOptions {
  chartData: any
  chartConfig: any
  chartType: string
  chartMode?: string
  activeDatasetIndex?: number
  legendFilter?: any
  activeGroupId?: string
  fileName?: string
}

/**
 * Serializes chart datasets/labels (including timeline date formatting) to UTF-8 CSV
 * and triggers browser file download. Shared by useChartExport and Board cards.
 */
export function exportChartDataAsCSV({
  chartData,
  chartConfig,
  chartType,
  chartMode = "single",
  activeDatasetIndex = 0,
  legendFilter = { datasets: {}, slices: {} },
  activeGroupId = "default",
  fileName = "chart-data.csv",
}: ExportChartCSVOptions): void {
  const exportData = filterChartDataForExport(
    JSON.parse(JSON.stringify(chartData || { labels: [], datasets: [] })),
    chartMode,
    activeDatasetIndex,
    legendFilter,
    activeGroupId,
    chartType
  )

  const isTimeline = chartType === "timeline"
  let processedExportData = exportData
  if (isTimeline) {
    const selectedRange =
      (chartConfig?.plugins as any)?.timelineRangeSelector?.selectedRange || "Max"
    processedExportData = processTimelineDataForExport(exportData, selectedRange)
  }

  const formatCsvCell = (val: any): string => {
    if (val === undefined || val === null) return ""
    if (typeof val === "object") {
      if ("x" in val && "y" in val) {
        if (isTimeline) return String(val.y)
        const str =
          "r" in val
            ? `x: ${val.x}, y: ${val.y}, r: ${val.r}`
            : `x: ${val.x}, y: ${val.y}`
        return `"${str.replace(/"/g, '""')}"`
      }
      return `"${JSON.stringify(val).replace(/"/g, '""')}"`
    }
    const str = sanitizeSpreadsheetCell(String(val))
    if (str.includes(",") || str.includes('"') || str.includes("\n")) {
      return `"${str.replace(/"/g, '""')}"`
    }
    return str
  }

  const datasets = processedExportData.datasets || []
  const rowCount = Math.max(
    processedExportData.labels?.length || 0,
    ...datasets.map((d: any) => (Array.isArray(d.data) ? d.data.length : 0))
  )

  const headers = [
    isTimeline ? "Date" : "Label",
    ...datasets.map((d: any) => {
      const yAxisSuffix = d.yAxisID === "y1" ? " (Right Y)" : ""
      return formatCsvCell(`${d.label || "Dataset"}${yAxisSuffix}`)
    }),
  ]

  const rows: string[] = []
  for (let i = 0; i < rowCount; i++) {
    let rowLabel =
      processedExportData.labels?.[i] ||
      datasets[0]?.sliceLabels?.[i] ||
      `Point ${i + 1}`
    if (isTimeline && typeof rowLabel === "string" && rowLabel.includes("T")) {
      rowLabel = rowLabel.split("T")[0]
    }
    const row = [
      formatCsvCell(rowLabel),
      ...datasets.map((d: any) => formatCsvCell(d.data?.[i])),
    ]
    rows.push(row.join(","))
  }

  const csvContent = [headers.join(","), ...rows].join("\n")
  const blob = new Blob(["\uFEFF" + csvContent], {
    type: "text/csv;charset=utf-8;",
  })
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = fileName
  link.click()
  URL.revokeObjectURL(url)
}
