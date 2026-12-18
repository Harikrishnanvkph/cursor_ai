"use client"

import React from "react"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Check, FileSpreadsheet, Table } from "lucide-react"
import {
  useSpreadsheetGrid,
  SpreadsheetHeaderActions,
  SpreadsheetGridEditor,
  SpreadsheetInfoPopover,
} from "@/components/dialogs/spreadsheet-grid-editor"

interface PasteDataDialogProps {
  open: boolean
  onClose: () => void
  onApply: (data: {
    datasetNames: string[]
    sliceLabels: string[]
    datasetValues: number[][]
    coordinatePoints?: Array<{ name: string; x: number; y: number; r?: number }>
  }) => void
  isCoordinate?: boolean
  datasetType?: "single" | "grouped"
  chartType?: string
  initialText?: string
  initialGrid?: string[][]
  mode?: "paste" | "edit"
}

export function PasteDataDialog({
  open,
  onClose,
  onApply,
  isCoordinate = false,
  datasetType = "grouped",
  chartType,
  initialText = "",
  initialGrid,
  mode = "paste",
}: PasteDataDialogProps) {
  const controller = useSpreadsheetGrid({
    open,
    initialText,
    initialGrid,
    mode,
    isCoordinate,
    datasetType,
    chartType,
    enableGlobalPaste: true,
  })

  const { model, canApply } = controller

  const handleApply = () => {
    if (!canApply) return
    onApply({
      datasetNames: model.datasetNames,
      sliceLabels: model.sliceLabels,
      datasetValues: model.datasetValues,
      coordinatePoints: model.coordinatePoints,
    })
    onClose()
  }

  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent
        disableAnimation={true}
        hideCloseButton={true}
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="w-[96vw] sm:w-full max-w-[850px] max-h-[92dvh] h-[min(720px,92dvh)] flex flex-col overflow-hidden p-0 gap-0 border border-gray-200 shadow-2xl rounded-xl bg-white"
      >
        <DialogHeader className="px-3.5 sm:px-6 pt-3 sm:pt-5 pb-2.5 sm:pb-4 border-b border-gray-100 bg-white flex-shrink-0">
          <div className="flex flex-wrap sm:flex-nowrap items-start sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              <div
                className={`p-1.5 rounded-lg shadow-sm border ${
                  mode === "edit"
                    ? "bg-blue-50 text-blue-600 border-blue-100/60"
                    : "bg-emerald-50 text-emerald-600 border-emerald-100/60"
                }`}
              >
                {mode === "edit" ? (
                  <Table className="w-5 h-5" />
                ) : (
                  <FileSpreadsheet className="w-5 h-5" />
                )}
              </div>
              <div>
                <DialogTitle className="text-base font-bold text-gray-900 tracking-tight">
                  {mode === "edit" ? "Edit in Grid" : "Paste As Table"}
                </DialogTitle>
                <DialogDescription className="text-xs text-gray-500 mt-0.5">
                  {mode === "edit" ? (
                    <>
                      Edit data directly in the grid or press{" "}
                      <kbd className="px-1.5 py-0.5 bg-gray-100 border border-gray-200 rounded text-[10px] font-mono text-gray-700 font-semibold">
                        Ctrl + V
                      </kbd>{" "}
                      to paste.
                    </>
                  ) : (
                    <>
                      Paste cells from Excel, Sheets, or CSV with{" "}
                      <kbd className="px-1.5 py-0.5 bg-gray-100 border border-gray-200 rounded text-[10px] font-mono text-gray-700 font-semibold">
                        Ctrl + V
                      </kbd>
                      .
                    </>
                  )}
                </DialogDescription>
              </div>
            </div>

            <SpreadsheetHeaderActions
              controller={controller}
              excelViewLabel="Edit in Excel View"
              onClose={onClose}
            />
          </div>
        </DialogHeader>

        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <div className="flex-1 min-h-0 p-2.5 sm:p-4 md:p-5 flex flex-col bg-white overflow-hidden">
            <SpreadsheetGridEditor
              controller={controller}
              allowAddColumn={datasetType === "grouped" && !isCoordinate}
              resetTooltip={
                mode === "edit" ? "Restore original chart data" : "Clear and paste new data"
              }
            />
          </div>

          <div className="p-3 sm:p-4 bg-white border-t border-gray-100 flex flex-wrap items-center justify-between gap-2.5 flex-shrink-0">
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={onClose}
                className="h-9 px-4 text-xs font-semibold text-gray-700 bg-white hover:bg-gray-50 border border-gray-200 rounded-lg shadow-xs transition-all cursor-pointer"
              >
                Cancel
              </Button>
              <SpreadsheetInfoPopover />
            </div>

            <Button
              size="sm"
              onClick={handleApply}
              disabled={!canApply}
              className={`h-9 px-5 text-xs font-bold text-white rounded-lg shadow-sm hover:shadow-md transition-all gap-1.5 flex items-center justify-center w-full sm:w-auto disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${
                mode === "edit"
                  ? "bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700"
                  : "bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700"
              }`}
            >
              <Check className="w-4 h-4" />
              {mode === "edit" ? "Save & Apply" : "Apply to Chart"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
