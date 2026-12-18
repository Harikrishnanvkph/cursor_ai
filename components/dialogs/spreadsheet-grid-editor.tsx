"use client"

import React, { useState, useEffect, useRef } from "react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { toast } from "sonner"
import {
  ArrowRightLeft,
  Check,
  ClipboardPaste,
  RotateCcw,
  Sparkles,
  Info,
  X,
  Trash2,
  MoreVertical,
  Tag,
  BarChart2,
  EyeOff,
  Table,
  Plus,
  Upload,
} from "lucide-react"
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu"
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
} from "@/components/ui/popover"
import {
  parseDelimitedText,
  parseGridToModel,
  transposeGrid,
  detectGridHeaders,
  isNumericString,
  deleteGridColumn,
  deleteGridRow,
} from "@/lib/utils/spreadsheet-parser"

export interface UseSpreadsheetGridOptions {
  open: boolean
  initialText?: string
  initialGrid?: string[][]
  mode?: "paste" | "edit" | "import"
  isCoordinate?: boolean
  datasetType?: "single" | "grouped"
  chartType?: string
  enableGlobalPaste?: boolean
}

export function useSpreadsheetGrid({
  open,
  initialText = "",
  initialGrid,
  mode = "paste",
  isCoordinate = false,
  datasetType = "grouped",
  chartType,
  enableGlobalPaste = false,
}: UseSpreadsheetGridOptions) {
  const [rawText, setRawText] = useState<string>("")
  const [grid, setGrid] = useState<string[][]>([])
  const [hasHeaderRow, setHasHeaderRow] = useState<boolean>(true)
  const [hasHeaderCol, setHasHeaderCol] = useState<boolean>(true)
  const [labelColIndex, setLabelColIndex] = useState<number>(0)
  const [excludedColIndices, setExcludedColIndices] = useState<number[]>([])
  const [isTransposed, setIsTransposed] = useState<boolean>(false)
  const [explicitRowIndex, setExplicitRowIndex] = useState<number | null>(null)
  const [fileTitle, setFileTitle] = useState<string>("")
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const processText = (text: string, html?: string) => {
    setRawText(text)
    const parsedGrid = parseDelimitedText(text, html)
    if (parsedGrid.length > 0) {
      const detected = detectGridHeaders(parsedGrid)
      setHasHeaderRow(detected.hasHeaderRow)
      setHasHeaderCol(detected.hasHeaderCol)
      setLabelColIndex(detected.labelColIndex)
      setExcludedColIndices([])
      setGrid(parsedGrid)
      setIsTransposed(false)
      setExplicitRowIndex(null)
    } else {
      setGrid([])
      setExcludedColIndices([])
      setLabelColIndex(0)
      setExplicitRowIndex(null)
    }
  }

  useEffect(() => {
    if (open) {
      setFileTitle("")
      setExplicitRowIndex(null)
      if (initialGrid && initialGrid.length > 0) {
        setRawText("")
        setGrid(initialGrid)
        setHasHeaderRow(true)
        setHasHeaderCol(true)
        setLabelColIndex(0)
        setExcludedColIndices([])
        setIsTransposed(false)
      } else if (initialText) {
        processText(initialText)
      } else {
        setRawText("")
        setGrid([])
        setExcludedColIndices([])
        setLabelColIndex(0)
        setIsTransposed(false)
        setTimeout(() => textareaRef.current?.focus(), 50)
      }
    }
  }, [open, initialText, initialGrid])

  useEffect(() => {
    if (!enableGlobalPaste) return
    const handleGlobalPaste = (e: ClipboardEvent) => {
      if (!open) return
      const target = e.target as HTMLElement
      if (target.tagName === "INPUT" || target.tagName === "TEXTAREA") return

      const text = e.clipboardData?.getData("text") || ""
      const html = e.clipboardData?.getData("text/html") || ""
      if (text || html) {
        e.preventDefault()
        processText(text, html)
      }
    }

    window.addEventListener("paste", handleGlobalPaste)
    return () => window.removeEventListener("paste", handleGlobalPaste)
  }, [open, enableGlobalPaste])

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    const cleanName = file.name.replace(/\.[^/.]+$/, "").trim()
    if (cleanName) setFileTitle(cleanName)

    const reader = new FileReader()
    reader.onload = (event) => {
      const text = event.target?.result as string
      if (text) processText(text)
    }
    reader.readAsText(file)
    e.target.value = ""
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    const file = e.dataTransfer.files?.[0]
    if (file) {
      const cleanName = file.name.replace(/\.[^/.]+$/, "").trim()
      if (cleanName) setFileTitle(cleanName)

      const reader = new FileReader()
      reader.onload = (event) => {
        const text = event.target?.result as string
        if (text) processText(text)
      }
      reader.readAsText(file)
    }
  }

  const handlePasteEvent = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const text = e.clipboardData.getData("text")
    const html = e.clipboardData.getData("text/html")
    if (text || html) {
      e.preventDefault()
      processText(text, html)
    }
  }

  const handleTranspose = () => {
    if (grid.length === 0) return
    const transposed = transposeGrid(grid)
    setGrid(transposed)
    setIsTransposed(!isTransposed)
    const detected = detectGridHeaders(transposed)
    setHasHeaderRow(detected.hasHeaderRow)
    setHasHeaderCol(detected.hasHeaderCol)
    setLabelColIndex(detected.labelColIndex)
    setExcludedColIndices([])
  }

  const handleCellChange = (r: number, c: number, val: string) => {
    setGrid((prev) => {
      const currentRows = prev.length
      const currentCols = prev[0]?.length || 0
      const targetRows = Math.max(currentRows, r + 1)
      const targetCols = Math.max(currentCols, c + 1)

      return Array.from({ length: targetRows }, (_, ri) => {
        const existingRow = prev[ri] || []
        return Array.from({ length: targetCols }, (_, ci) => {
          if (ri === r && ci === c) return val
          return existingRow[ci] ?? ""
        })
      })
    })
  }

  const handleCellPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData?.getData("text") || ""
    const html = e.clipboardData?.getData("text/html") || ""
    const hasTableStructure =
      text.includes("\t") ||
      text.split(/\r?\n/).filter(Boolean).length > 1 ||
      html.includes("<table")
    if (hasTableStructure) {
      e.preventDefault()
      processText(text, html)
    }
  }

  const handleClipboardButtonPaste = async () => {
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        if (typeof navigator.clipboard.read === "function") {
          try {
            const items = await navigator.clipboard.read()
            let html = ""
            let text = ""
            for (const item of items) {
              if (!html && item.types.includes("text/html")) {
                const blob = await item.getType("text/html")
                html = await blob.text()
              }
              if (!text && item.types.includes("text/plain")) {
                const blob = await item.getType("text/plain")
                text = await blob.text()
              }
            }
            if (text.trim() || html.trim()) {
              processText(text, html)
              return
            }
          } catch {
            // Fall through to readText if rich clipboard permission is declined or unavailable
          }
        }
        if (typeof navigator.clipboard.readText === "function") {
          const text = await navigator.clipboard.readText()
          if (text && text.trim()) {
            processText(text)
            return
          }
          toast.info("Clipboard is empty. Copy table cells from Excel, Sheets, or CSV first.")
          return
        }
      }
      toast.info("Tap inside the grid and paste your copied table.")
    } catch {
      toast.info("Clipboard access blocked — tap the grid and press Ctrl + V to paste.")
    }
    textareaRef.current?.focus()
  }

  const handleDeleteColumn = (colIdx: number) => {
    if (grid.length === 0 || grid[0].length <= 1) return
    const nextGrid = deleteGridColumn(grid, colIdx)
    setGrid(nextGrid)

    if (labelColIndex === colIdx) {
      setLabelColIndex(0)
    } else if (labelColIndex > colIdx) {
      setLabelColIndex(labelColIndex - 1)
    }

    setExcludedColIndices(
      excludedColIndices
        .filter((c) => c !== colIdx)
        .map((c) => (c > colIdx ? c - 1 : c))
    )
  }

  const handleDeleteRow = (rowIdx: number) => {
    if (grid.length <= 1) return
    setGrid(deleteGridRow(grid, rowIdx))
  }

  const handleToggleColumnIncluded = (colIdx: number) => {
    if (colIdx === labelColIndex) return
    if (excludedColIndices.includes(colIdx)) {
      setExcludedColIndices(excludedColIndices.filter((c) => c !== colIdx))
    } else {
      setExcludedColIndices([...excludedColIndices, colIdx].sort((a, b) => a - b))
    }
  }

  const handleSetLabelColumn = (colIdx: number) => {
    setLabelColIndex(colIdx)
    setExcludedColIndices(excludedColIndices.filter((c) => c !== colIdx))
    setHasHeaderCol(true)
  }

  const handleLoadSample = () => {
    if (chartType === "timeline") {
      const timelineSample = `| Date | Stock Price ($) | Volume (M) |\n|---|---:|---:|\n| 2024-01-02 | $185.64 | 82.5 |\n| 2024-01-03 | $184.25 | 58.4 |\n| 2024-01-04 | $181.91 | 71.9 |\n| 2024-01-05 | $181.18 | 62.3 |\n| 2024-01-08 | $185.56 | 59.1 |\n| 2024-01-09 | $185.14 | 42.8 |\n| 2024-01-10 | $186.19 | 46.7 |\n| 2024-01-11 | $185.59 | 49.1 |\n| 2024-01-12 | $185.92 | 40.4 |`
      setFileTitle("Apple Stock Price")
      processText(timelineSample)
      return
    }
    if (mode === "import") {
      const importSample = `| Quarter | Revenue ($M) | Expenses ($M) | Net Profit ($M) |\n|---|---:|---:|---:|\n| Q1 2024 | $142.5 | $98.0 | $44.5 |\n| Q2 2024 | $168.2 | $109.4 | $58.8 |\n| Q3 2024 | $191.0 | $118.2 | $72.8 |\n| Q4 2024 | $224.6 | $131.5 | $93.1 |`
      setFileTitle("Quarterly Financials")
      processText(importSample)
      return
    }
    const sample = `| Rank | Billionaire | Net Worth | Main source of wealth |\n|---|---|---:|---|\n| 1 | Elon Musk | **$929.0B** | Tesla, SpaceX |\n| 2 | Jeff Bezos | **$369.6B** | Amazon |\n| 3 | Larry Page | **$282.3B** | Google |\n| 4 | Michael Dell | **$273.7B** | Dell Technologies |\n| 5 | Sergey Brin | **$259.8B** | Google |\n| 6 | Mark Zuckerberg | **$257.6B** | Meta/Facebook |`
    processText(sample)
  }

  const handleClear = () => {
    setExplicitRowIndex(null)
    if (mode === "edit" && initialGrid && initialGrid.length > 0) {
      setGrid(initialGrid)
      setHasHeaderRow(true)
      setHasHeaderCol(true)
      setLabelColIndex(0)
      setExcludedColIndices([])
      setIsTransposed(false)
      return
    }
    setRawText("")
    setFileTitle("")
    setGrid([])
    setExcludedColIndices([])
    setLabelColIndex(0)
    setIsTransposed(false)
    setTimeout(() => textareaRef.current?.focus(), 50)
  }

  const handleOpenExcelView = () => {
    let starterGrid: string[][]
    if (mode === "import") {
      // Empty starter grid guided strictly by Row 1 / Row 2 placeholders so Next stays disabled until filled
      const colCount = isCoordinate
        ? chartType === "bubble"
          ? 4
          : 3
        : datasetType === "grouped"
        ? 3
        : 2
      starterGrid = [Array(colCount).fill(""), Array(colCount).fill("")]
    } else if (isCoordinate) {
      starterGrid =
        chartType === "bubble"
          ? [
              ["Point", "X", "Y", "Radius"],
              ["Point 1", "10", "20", "10"],
              ["Point 2", "25", "35", "15"],
              ["Point 3", "40", "25", "12"],
            ]
          : [
              ["Point", "X", "Y"],
              ["Point 1", "10", "20"],
              ["Point 2", "25", "35"],
              ["Point 3", "40", "25"],
            ]
    } else if (datasetType === "grouped") {
      starterGrid = [
        ["", "Dataset 1", "Dataset 2"],
        ["Slice 1", "10", "30"],
        ["Slice 2", "20", "15"],
        ["Slice 3", "15", "25"],
        ["Slice 4", "25", "10"],
      ]
    } else {
      starterGrid = [
        ["", "Dataset 1"],
        ["Slice 1", "10"],
        ["Slice 2", "20"],
        ["Slice 3", "15"],
        ["Slice 4", "25"],
      ]
    }
    setRawText("")
    setFileTitle("")
    setGrid(starterGrid)
    setHasHeaderRow(true)
    setHasHeaderCol(true)
    setLabelColIndex(0)
    setExcludedColIndices([])
    setIsTransposed(false)
    setExplicitRowIndex(null)
  }

  const handleAddColumn = () => {
    if (grid.length === 0) {
      handleOpenExcelView()
      return
    }
    const existingColCount = grid[0]?.length || 0
    const nextDatasetNum = Math.max(1, existingColCount - (hasHeaderCol ? 1 : 0) + 1)
    setGrid((prev) =>
      prev.map((row, rowIdx) => [
        ...row,
        mode === "import"
          ? ""
          : hasHeaderRow && rowIdx === 0
          ? `Dataset ${nextDatasetNum}`
          : "0",
      ])
    )
  }

  const handleAddRow = () => {
    if (grid.length === 0) {
      handleOpenExcelView()
      return
    }
    const numCols = grid[0].length
    const newRow = Array(numCols).fill("")
    if (mode !== "import") {
      const nextNum = grid.length - (hasHeaderRow ? 1 : 0) + 1
      if (hasHeaderCol && labelColIndex >= 0 && labelColIndex < numCols) {
        newRow[labelColIndex] = isCoordinate ? `Point ${nextNum}` : `Slice ${nextNum}`
      }
    }
    setExplicitRowIndex(grid.length)
    setGrid((prev) => [...prev, newRow])
  }

  const includedColIndices = Array.from({ length: grid[0]?.length || 0 }, (_, i) => i).filter(
    (c) => (!hasHeaderCol || c !== labelColIndex) && !excludedColIndices.includes(c)
  )

  const startDataRow = hasHeaderRow ? 1 : 0
  const nonEmptyDataRows = grid
    .slice(startDataRow)
    .filter((row) => row.some((cell) => cell.trim() !== ""))

  const effectiveGrid =
    grid.length === 0
      ? []
      : hasHeaderRow
      ? [grid[0], ...nonEmptyDataRows]
      : nonEmptyDataRows

  const hasValidNumericData = nonEmptyDataRows.some((row) =>
    includedColIndices.some((c) => isNumericString(row[c]))
  )

  const rawParsedModel = parseGridToModel(effectiveGrid, {
    hasHeaderRow,
    hasHeaderCol,
    labelColIndex: hasHeaderCol ? labelColIndex : -1,
    includedColIndices,
    isCoordinate,
  })

  // Do not count empty starter rows as valid slices when nothing has been typed yet
  const model =
    nonEmptyDataRows.length === 0
      ? {
          ...rawParsedModel,
          sliceLabels: [],
          datasetValues: includedColIndices.map(() => []),
          coordinatePoints: [],
        }
      : rawParsedModel

  const canApply =
    grid.length > 0 &&
    nonEmptyDataRows.length > 0 &&
    hasValidNumericData &&
    (model.datasetValues.length > 0 || (isCoordinate && (model.coordinatePoints?.length ?? 0) > 0))

  return {
    rawText,
    grid,
    effectiveGrid,
    isCoordinate,
    hasHeaderRow,
    hasHeaderCol,
    labelColIndex,
    excludedColIndices,
    includedColIndices,
    explicitRowIndex,
    fileTitle,
    textareaRef,
    fileInputRef,
    model,
    canApply,
    processText,
    handleFileUpload,
    handleDrop,
    handlePasteEvent,
    handleCellPaste,
    handleClipboardButtonPaste,
    handleTranspose,
    handleCellChange,
    handleDeleteColumn,
    handleDeleteRow,
    handleToggleColumnIncluded,
    handleSetLabelColumn,
    handleLoadSample,
    handleClear,
    handleOpenExcelView,
    handleAddColumn,
    handleAddRow,
  }
}

export type SpreadsheetGridController = ReturnType<typeof useSpreadsheetGrid>

interface SpreadsheetHeaderActionsProps {
  controller: SpreadsheetGridController
  excelViewLabel?: string
  onClose: () => void
}

export function SpreadsheetHeaderActions({
  controller,
  excelViewLabel = "Edit in Excel View",
  onClose,
}: SpreadsheetHeaderActionsProps) {
  const { grid, fileInputRef, handleFileUpload, handleLoadSample, handleOpenExcelView } =
    controller

  return (
    <div className="flex flex-wrap items-center justify-end gap-1.5 sm:gap-2">
      {grid.length > 0 && (
        <label
          className="h-8 px-2.5 sm:px-3 text-xs font-semibold text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-50 border border-slate-200 hover:border-slate-300 transition-all gap-1.5 rounded-lg shadow-2xs cursor-pointer inline-flex items-center justify-center select-none whitespace-nowrap"
          title="Upload CSV or TSV file directly from your computer"
        >
          <Upload className="w-3.5 h-3.5 text-slate-500" />
          Upload CSV
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.tsv,.txt"
            className="hidden"
            onChange={handleFileUpload}
          />
        </label>
      )}

      <Button
        variant="outline"
        size="sm"
        onClick={handleLoadSample}
        className="h-8 px-2.5 sm:px-3 text-xs font-semibold text-emerald-700 bg-emerald-50/60 hover:bg-emerald-100/70 border-emerald-200 hover:border-emerald-300 transition-all gap-1.5 rounded-lg shadow-2xs cursor-pointer whitespace-nowrap"
      >
        <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
        Sample
      </Button>

      {grid.length === 0 && (
        <Button
          variant="outline"
          size="sm"
          onClick={handleOpenExcelView}
          className="h-8 px-2.5 sm:px-3 text-xs font-semibold text-blue-700 bg-blue-50/60 hover:bg-blue-100/70 border-blue-200 hover:border-blue-300 transition-all gap-1.5 rounded-lg shadow-2xs cursor-pointer whitespace-nowrap"
          title="Open editable spreadsheet table to enter values manually"
        >
          <Table className="w-3.5 h-3.5 text-blue-600" />
          {excelViewLabel}
        </Button>
      )}

      <Button
        variant="ghost"
        size="icon"
        onClick={onClose}
        className="h-8 w-8 rounded-full text-gray-500 hover:text-gray-900 bg-gray-100/50 hover:bg-gray-100 transition-all cursor-pointer flex items-center justify-center shrink-0"
        title="Close"
      >
        <X className="h-4 w-4" />
      </Button>
    </div>
  )
}

interface SpreadsheetGridEditorProps {
  controller: SpreadsheetGridController
  allowAddColumn?: boolean
  resetTooltip?: string
}

export function SpreadsheetGridEditor({
  controller,
  allowAddColumn = false,
  resetTooltip = "Clear and paste new data",
}: SpreadsheetGridEditorProps) {
  const {
    rawText,
    grid,
    isCoordinate,
    hasHeaderRow,
    hasHeaderCol,
    labelColIndex,
    includedColIndices,
    explicitRowIndex,
    textareaRef,
    model,
    processText,
    handleFileUpload,
    handleDrop,
    handlePasteEvent,
    handleCellPaste,
    handleClipboardButtonPaste,
    handleTranspose,
    handleCellChange,
    handleDeleteColumn,
    handleDeleteRow,
    handleToggleColumnIncluded,
    handleSetLabelColumn,
    handleClear,
    handleAddColumn,
    handleAddRow,
  } = controller

  if (grid.length === 0) {
    return (
      <div
        onClick={() => textareaRef.current?.focus()}
        onDragOver={(e) => {
          e.preventDefault()
          e.stopPropagation()
        }}
        onDrop={handleDrop}
        className="relative flex-1 w-full h-full border-2 border-dashed border-gray-300 hover:border-emerald-500 rounded-xl overflow-hidden flex flex-col cursor-pointer transition-all duration-200 group bg-slate-50/30 shadow-inner"
      >
        <div className="absolute inset-0 pointer-events-none select-none flex flex-col overflow-hidden opacity-70 group-hover:opacity-85 transition-opacity">
          <div className="flex items-center h-7 bg-gray-100/90 border-b border-gray-200 flex-shrink-0">
            <div className="w-10 h-full border-r border-gray-200 bg-gray-200/50 flex items-center justify-center flex-shrink-0">
              <span className="w-2 h-2 rounded-xs border-t border-l border-gray-400 rotate-45 transform translate-x-0.5 translate-y-0.5" />
            </div>
            {["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L"].map((letter) => (
              <div
                key={letter}
                className="w-[88px] h-full border-r border-gray-200 text-gray-400 font-mono text-[11px] font-semibold flex items-center justify-center flex-shrink-0"
              >
                {letter}
              </div>
            ))}
          </div>

          <div className="flex-1 flex overflow-hidden">
            <div className="w-10 bg-gray-100/90 border-r border-gray-200 flex flex-col flex-shrink-0">
              {Array.from({ length: 30 }, (_, i) => (
                <div
                  key={i}
                  className="h-7 border-b border-gray-200 text-gray-400 font-mono text-[10px] font-medium flex items-center justify-center flex-shrink-0"
                >
                  {i + 1}
                </div>
              ))}
            </div>

            <div
              className="flex-1 h-full"
              style={{
                backgroundImage: `
                  linear-gradient(to right, #e2e8f0 1px, transparent 1px),
                  linear-gradient(to bottom, #e2e8f0 1px, transparent 1px)
                `,
                backgroundSize: "88px 28px",
                backgroundColor: "#ffffff",
              }}
            />
          </div>
        </div>

        <textarea
          ref={textareaRef}
          value={rawText}
          onChange={(e) => processText(e.target.value)}
          onPaste={handlePasteEvent}
          placeholder="Click here and press Ctrl+V to paste spreadsheet cells..."
          className="absolute inset-0 opacity-0 cursor-pointer w-full h-full z-10"
        />

        <div className="relative z-30 m-auto flex items-center justify-center p-2.5 sm:p-4 pointer-events-none w-full">
          <div className="bg-white/95 backdrop-blur-md px-4 py-5 sm:px-8 sm:py-7 rounded-2xl shadow-xl border border-gray-200/90 flex flex-col items-center text-center w-full max-w-md group-hover:border-emerald-300 group-hover:shadow-2xl transition-all duration-200 pointer-events-auto">
            <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-emerald-50 border border-emerald-200/80 text-emerald-600 flex items-center justify-center shadow-xs mb-3 group-hover:scale-105 transition-transform">
              <ClipboardPaste className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>

            <h3 className="text-sm sm:text-base font-bold text-gray-900 tracking-tight">
              <span className="hidden sm:inline">
                Click here and press{" "}
                <kbd className="px-1.5 py-0.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded font-mono text-xs font-semibold whitespace-nowrap">
                  Ctrl + V
                </kbd>{" "}
                to paste
              </span>
              <span className="sm:hidden">Paste or Upload Table Data</span>
            </h3>
            <p className="text-[11px] sm:text-xs text-gray-500 mt-1.5 max-w-xs leading-relaxed">
              Works seamlessly with Excel, Google Sheets, CSV, web tables, or AI Markdown tables.
            </p>

            <div className="mt-4 flex flex-col items-center gap-2 w-full">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2 w-full sm:w-auto">
                <Button
                  type="button"
                  size="sm"
                  onClick={(e) => {
                    e.stopPropagation()
                    void handleClipboardButtonPaste()
                  }}
                  className="h-9 px-4 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 rounded-lg shadow-2xs hover:shadow-xs transition-all gap-2 cursor-pointer inline-flex items-center justify-center"
                  title="Paste copied cells or CSV from your clipboard in one click"
                >
                  <ClipboardPaste className="w-3.5 h-3.5 shrink-0" />
                  Paste
                </Button>

                <label
                  onClick={(e) => e.stopPropagation()}
                  className="h-9 px-4 py-2 text-xs font-semibold text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-50 active:bg-slate-100 border border-slate-200 hover:border-slate-300 transition-all gap-2 rounded-lg shadow-2xs hover:shadow-xs cursor-pointer inline-flex items-center justify-center select-none whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  Upload CSV File
                  <input
                    type="file"
                    accept=".csv,.tsv,.txt"
                    className="hidden"
                    onChange={handleFileUpload}
                  />
                </label>
              </div>
              <span className="text-[11px] text-gray-400">
                or drag & drop your file anywhere onto this grid
              </span>
            </div>

            <div className="mt-4 pt-3.5 border-t border-gray-100 flex flex-wrap justify-center items-center gap-1.5 sm:gap-2 w-full">
              <span className="inline-flex items-center gap-1.5 text-[10px] sm:text-[11px] font-medium text-gray-600 bg-gray-50 px-2.5 py-1 rounded-md border border-gray-200/80 shadow-2xs">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                Markdown & Web Tables
              </span>
              <span className="inline-flex items-center gap-1.5 text-[10px] sm:text-[11px] font-medium text-gray-600 bg-gray-50 px-2.5 py-1 rounded-md border border-gray-200/80 shadow-2xs">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-500"></span>
                Auto-Detect Headers
              </span>
              <span className="inline-flex items-center gap-1.5 text-[10px] sm:text-[11px] font-medium text-gray-600 bg-gray-50 px-2.5 py-1 rounded-md border border-gray-200/80 shadow-2xs">
                <span className="w-1.5 h-1.5 rounded-full bg-purple-500"></span>
                Auto-Clean Values
              </span>
            </div>
          </div>
        </div>
      </div>
    )
  }

  const MIN_EXCEL_ROWS = 14
  const MIN_EXCEL_COLS = 6
  const activeRowCount = grid.length
  const activeColCount = grid[0]?.length || 0
  const displayRowCount = Math.max(activeRowCount, MIN_EXCEL_ROWS)
  const displayColCount = Math.max(activeColCount, MIN_EXCEL_COLS)

  const getCellPlaceholder = (rowIdx: number, colIdx: number): string => {
    if (rowIdx >= activeRowCount || colIdx >= activeColCount) return ""
    const firstDataRowIdx = hasHeaderRow ? 1 : 0
    const isLabel = hasHeaderCol && colIdx === labelColIndex
    const dsOrder = includedColIndices.indexOf(colIdx)

    if (hasHeaderRow && rowIdx === 0) {
      if (isLabel) return isCoordinate ? "Point Name" : "Label Name"
      if (dsOrder !== -1) {
        if (isCoordinate) {
          return dsOrder === 0 ? "X" : dsOrder === 1 ? "Y" : dsOrder === 2 ? "Radius" : "Value"
        }
        return includedColIndices.length === 1
          ? "Dataset Name"
          : `Dataset ${dsOrder + 1} Name`
      }
      return ""
    }

    if (rowIdx === firstDataRowIdx) {
      if (isLabel) return isCoordinate ? "e.g. Point 1" : "e.g. Slice 1"
      if (dsOrder !== -1) return "e.g. 100"
    }

    return ""
  }

  return (
    <div className="space-y-3.5 flex flex-col flex-1 min-h-0">
      <div className="flex items-center justify-between gap-2.5 px-3 py-2 bg-slate-50/80 border border-gray-200/80 rounded-xl shadow-xs flex-shrink-0 overflow-x-auto">
        <div className="flex items-center gap-2 flex-shrink-0">
          <div className="flex items-center gap-1.5 whitespace-nowrap">
            <Badge
              variant="secondary"
              className="bg-white text-gray-800 border-gray-200 text-xs font-semibold py-1 px-2.5 shadow-2xs"
            >
              {model.datasetNames.length}{" "}
              {model.datasetNames.length === 1 ? "Dataset" : "Datasets"}
            </Badge>
            <span className="text-gray-300 font-bold">×</span>
            <Badge
              variant="secondary"
              className="bg-white text-gray-800 border-gray-200 text-xs font-semibold py-1 px-2.5 shadow-2xs"
            >
              {model.sliceLabels.length}{" "}
              {model.sliceLabels.length === 1 ? "Slice" : "Slices"}
            </Badge>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          <Button
            variant="outline"
            size="sm"
            onClick={handleAddRow}
            className="h-8 text-xs font-semibold text-emerald-700 bg-white hover:bg-emerald-50/70 border-gray-200 hover:border-emerald-200 transition-all gap-1.5 px-3 rounded-lg shadow-2xs cursor-pointer whitespace-nowrap"
            title="Add a new row at the bottom"
          >
            <Plus className="w-3.5 h-3.5 text-emerald-600" />
            Row
          </Button>

          {allowAddColumn && (
            <Button
              variant="outline"
              size="sm"
              onClick={handleAddColumn}
              className="h-8 text-xs font-semibold text-blue-700 bg-white hover:bg-blue-50/70 border-gray-200 hover:border-blue-200 transition-all gap-1.5 px-3 rounded-lg shadow-2xs cursor-pointer whitespace-nowrap"
              title="Add a new dataset column"
            >
              <Plus className="w-3.5 h-3.5 text-blue-600" />
              Column
            </Button>
          )}

          <Button
            variant="outline"
            size="sm"
            onClick={handleTranspose}
            className="h-8 text-xs font-semibold text-gray-700 hover:text-blue-700 bg-white hover:bg-blue-50/50 border-gray-200 hover:border-blue-200 transition-all gap-1.5 px-3 rounded-lg shadow-2xs cursor-pointer whitespace-nowrap"
            title="Swap rows and columns"
          >
            <ArrowRightLeft className="w-3.5 h-3.5 text-blue-500" />
            Transpose
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={handleClear}
            className="h-8 text-xs font-semibold text-gray-500 hover:text-red-600 bg-white hover:bg-red-50/50 border-gray-200 hover:border-red-200 transition-all gap-1.5 px-2.5 rounded-lg shadow-2xs cursor-pointer whitespace-nowrap"
            title={resetTooltip}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </Button>
        </div>
      </div>

      <div className="border border-gray-200 rounded-xl overflow-hidden shadow-xs bg-white flex-1 min-h-0 flex flex-col">
        <div className="overflow-auto flex-1 h-full">
          <table className="min-w-full border-collapse text-xs font-sans">
            <thead>
              <tr className="bg-gray-100/90 text-gray-600 border-b border-gray-200 font-semibold select-none">
                <th className="w-11 min-w-[44px] max-w-[44px] px-2 py-2 text-center text-[10px] text-gray-400 border-r border-gray-200 font-mono sticky left-0 z-20 bg-gray-100/95">
                  #
                </th>
                {Array.from({ length: displayColCount }, (_, colIdx) => {
                  const colLetter = String.fromCharCode(65 + (colIdx % 26))
                  const isActiveCol = colIdx < activeColCount
                  const isLabelCol = isActiveCol && hasHeaderCol && colIdx === labelColIndex
                  const isDatasetCol =
                    isActiveCol && !isLabelCol && includedColIndices.includes(colIdx)

                  if (!isActiveCol) {
                    return (
                      <th
                        key={colIdx}
                        className="w-[125px] min-w-[125px] px-2.5 py-1.5 text-center border-r border-b border-gray-200 last:border-r-0 bg-gray-100/70 text-gray-400 font-mono text-[11px] font-semibold"
                      >
                        {colLetter}
                      </th>
                    )
                  }

                  return (
                    <th
                      key={colIdx}
                      className={`min-w-[140px] px-2.5 py-1.5 text-left border-r border-gray-200 last:border-r-0 font-medium transition-colors ${
                        isLabelCol
                          ? "bg-emerald-50/90 text-emerald-900 border-b-2 border-b-emerald-500"
                          : isDatasetCol
                          ? "bg-blue-50/90 text-blue-900 border-b-2 border-b-blue-500"
                          : "bg-gray-50/70 text-gray-500 border-b-2 border-b-gray-300"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 text-[11px]">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-mono font-bold text-gray-600 text-xs">
                            {colLetter}
                          </span>
                          {isLabelCol ? (
                            <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold uppercase tracking-wider truncate">
                              Labels
                            </span>
                          ) : isDatasetCol ? (
                            <button
                              type="button"
                              onClick={() => handleToggleColumnIncluded(colIdx)}
                              title="Click to toggle or use three dots menu"
                              className="text-[9px] px-1.5 py-0.5 rounded bg-blue-100 hover:bg-blue-200 text-blue-800 font-bold uppercase tracking-wider transition-colors cursor-pointer"
                            >
                              Dataset
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleToggleColumnIncluded(colIdx)}
                              title="Click to toggle or use three dots menu"
                              className="text-[9px] px-1.5 py-0.5 rounded bg-gray-200 hover:bg-blue-100 text-gray-600 hover:text-blue-800 font-medium uppercase tracking-wider transition-colors cursor-pointer"
                            >
                              Excluded
                            </button>
                          )}
                        </div>

                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <button
                              type="button"
                              className="p-1 text-gray-400 hover:text-gray-700 hover:bg-gray-200/60 rounded-md transition-colors cursor-pointer focus:outline-none"
                              title="Column options"
                            >
                              <MoreVertical className="w-3.5 h-3.5" />
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent
                            align="end"
                            className="w-48 shadow-xl rounded-xl p-1 bg-white border border-gray-200 z-[120]"
                          >
                            {!isLabelCol ? (
                              <DropdownMenuItem
                                onClick={() => handleSetLabelColumn(colIdx)}
                                className="flex items-center gap-2 px-2.5 py-1.5 text-xs text-emerald-800 hover:bg-emerald-50 rounded-lg cursor-pointer font-medium"
                              >
                                <Tag className="w-3.5 h-3.5 text-emerald-600" />
                                Set as Category Labels
                              </DropdownMenuItem>
                            ) : (
                              <DropdownMenuItem
                                disabled
                                className="flex items-center gap-2 px-2.5 py-1.5 text-xs text-gray-400 rounded-lg"
                              >
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                                Current Category Labels
                              </DropdownMenuItem>
                            )}

                            {!isLabelCol &&
                              (isDatasetCol ? (
                                <DropdownMenuItem
                                  onClick={() => handleToggleColumnIncluded(colIdx)}
                                  className="flex items-center gap-2 px-2.5 py-1.5 text-xs text-amber-800 hover:bg-amber-50 rounded-lg cursor-pointer font-medium"
                                >
                                  <EyeOff className="w-3.5 h-3.5 text-amber-600" />
                                  Exclude from Chart
                                </DropdownMenuItem>
                              ) : (
                                <DropdownMenuItem
                                  onClick={() => handleToggleColumnIncluded(colIdx)}
                                  className="flex items-center gap-2 px-2.5 py-1.5 text-xs text-blue-800 hover:bg-blue-50 rounded-lg cursor-pointer font-medium"
                                >
                                  <BarChart2 className="w-3.5 h-3.5 text-blue-600" />
                                  Include as Dataset
                                </DropdownMenuItem>
                              ))}

                            <DropdownMenuSeparator className="my-1 bg-gray-100" />

                            <DropdownMenuItem
                              onClick={() => handleDeleteColumn(colIdx)}
                              disabled={activeColCount <= 1}
                              className="flex items-center gap-2 px-2.5 py-1.5 text-xs text-red-600 hover:bg-red-50 hover:text-red-700 rounded-lg cursor-pointer font-medium"
                            >
                              <Trash2 className="w-3.5 h-3.5 text-red-500" />
                              Delete Column
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </th>
                  )
                })}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: displayRowCount }, (_, rowIdx) => {
                const isActiveRow = rowIdx < activeRowCount
                const row = grid[rowIdx] || []
                const hasRowContent = row.some((c) => c.trim() !== "")
                const isHighlightedRow =
                  isActiveRow &&
                  (rowIdx <= (hasHeaderRow ? 1 : 0) ||
                    hasRowContent ||
                    rowIdx === explicitRowIndex)
                const isHeaderRow = isHighlightedRow && hasHeaderRow && rowIdx === 0

                return (
                  <tr
                    key={rowIdx}
                    className={`group/row border-b border-gray-200/70 transition-colors ${
                      isHeaderRow
                        ? "bg-slate-50/90 font-bold text-gray-900"
                        : isHighlightedRow
                        ? "hover:bg-blue-50/20"
                        : "bg-white hover:bg-slate-50/50"
                    }`}
                  >
                    <td
                      className={`w-11 px-2 py-1 text-center text-[10px] border-r border-gray-200 font-mono select-none sticky left-0 z-10 ${
                        isHighlightedRow
                          ? "text-gray-500 bg-gray-50/95 font-medium"
                          : "text-gray-300 bg-gray-50/60"
                      }`}
                    >
                      <span
                        className={
                          isActiveRow && !isHeaderRow && activeRowCount > 2
                            ? "group-hover/row:hidden"
                            : ""
                        }
                      >
                        {rowIdx + 1}
                      </span>
                      {isActiveRow && !isHeaderRow && activeRowCount > 2 && (
                        <button
                          type="button"
                          onClick={() => handleDeleteRow(rowIdx)}
                          title="Delete row"
                          className="hidden group-hover/row:inline-flex items-center justify-center text-red-500 hover:text-red-700 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </td>
                    {Array.from({ length: displayColCount }, (_, colIdx) => {
                      const isActiveCell = isHighlightedRow && colIdx < activeColCount
                      const cell = row[colIdx] ?? ""
                      const isLabelCol =
                        isActiveCell && hasHeaderCol && colIdx === labelColIndex && !isHeaderRow
                      const isDatasetCol =
                        isActiveCell &&
                        !isLabelCol &&
                        includedColIndices.includes(colIdx) &&
                        !isHeaderRow
                      const isNumeric = isNumericString(cell)
                      const placeholder = getCellPlaceholder(rowIdx, colIdx)

                      return (
                        <td
                          key={colIdx}
                          className={`p-0 border-r border-gray-200/70 last:border-r-0 h-8 ${
                            isHeaderRow && colIdx < activeColCount
                              ? "bg-slate-50/90"
                              : isLabelCol
                              ? "bg-emerald-50/35"
                              : isDatasetCol
                              ? "bg-blue-50/20"
                              : "bg-white"
                          }`}
                        >
                          <input
                            type="text"
                            value={cell}
                            placeholder={placeholder}
                            onChange={(e) => handleCellChange(rowIdx, colIdx, e.target.value)}
                            onPaste={handleCellPaste}
                            className={`w-full h-full px-3 py-1.5 bg-transparent border-none focus:outline-none focus:ring-1 focus:ring-inset focus:ring-blue-500 rounded-none text-xs transition-colors placeholder:text-gray-400/90 placeholder:font-normal placeholder:font-sans ${
                              isHeaderRow && colIdx < activeColCount
                                ? "font-bold text-gray-900"
                                : isLabelCol
                                ? "font-semibold text-emerald-950"
                                : isDatasetCol
                                ? "text-right font-mono font-medium text-gray-800"
                                : isActiveCell && isNumeric
                                ? "text-right font-mono text-gray-400"
                                : "text-left text-gray-700"
                            }`}
                          />
                        </td>
                      )
                    })}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

export function SpreadsheetInfoPopover() {
  const [infoOpen, setInfoOpen] = useState(false)

  return (
    <Popover open={infoOpen} onOpenChange={setInfoOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          onMouseEnter={() => setInfoOpen(true)}
          onMouseLeave={() => setInfoOpen(false)}
          onClick={() => setInfoOpen((prev) => !prev)}
          className="h-9 px-2.5 text-xs font-medium text-gray-500 hover:text-emerald-700 hover:bg-emerald-50/70 border border-transparent hover:border-emerald-200 rounded-lg transition-all gap-1.5 cursor-pointer"
          title="Smart Mapping Tips"
        >
          <Info className="w-4 h-4 text-emerald-600" />
          <span className="text-xs font-medium text-gray-600">Info</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="start"
        sideOffset={10}
        onMouseEnter={() => setInfoOpen(true)}
        onMouseLeave={() => setInfoOpen(false)}
        className="w-80 p-3.5 shadow-xl rounded-xl border border-emerald-100 bg-white z-[150] space-y-2 text-xs"
      >
        <div className="flex items-center gap-2 font-bold text-gray-900 border-b border-gray-100 pb-2">
          <div className="p-1 bg-emerald-50 text-emerald-600 rounded-md border border-emerald-100">
            <Sparkles className="w-3.5 h-3.5" />
          </div>
          <span>Smart Column Mapping</span>
        </div>
        <div className="space-y-1.5 text-[11px] text-gray-600 leading-relaxed">
          <div className="flex items-center gap-2">
            <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold text-[9px] uppercase tracking-wider">
              Labels
            </span>
            <span>Category labels for chart slices.</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 font-bold text-[9px] uppercase tracking-wider">
              Dataset
            </span>
            <span>Numeric values plotted on the chart.</span>
          </div>
        </div>
        <div className="pt-2 border-t border-gray-100 text-[11px] text-gray-500 space-y-1">
          <div>
            • Click <strong>⋮</strong> on any column to set labels, exclude, or delete.
          </div>
          <div>• Numbers are auto-cleaned from $, %, B, M, K, etc.</div>
          <div>• You can edit any cell directly in the table.</div>
        </div>
      </PopoverContent>
    </Popover>
  )
}
