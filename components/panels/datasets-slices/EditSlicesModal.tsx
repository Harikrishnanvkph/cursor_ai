import React, { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Trash2, X, AlertTriangle, GripVertical, FileSpreadsheet, Table, ChevronUp, ChevronDown } from "lucide-react";
import { PasteDataDialog } from "@/components/dialogs/paste-data-dialog";
import { chartDataToGrid } from "@/lib/utils/spreadsheet-parser";
import { cn } from "@/lib/utils";

interface EditSlicesModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  chartData: any;
  chartType: string;
  onSave: (newSliceLabels: string[], newValues: any[][], selectedGroupId: string, rowSourceIndices?: Array<number | null>) => void;
  // New props for group support
  groups?: any[];
  activeGroupId?: string;
  chartMode?: 'single' | 'grouped';
}

export function EditSlicesModal({ open, onOpenChange, chartData, chartType, onSave, groups = [], activeGroupId, chartMode = 'single' }: EditSlicesModalProps) {
  const datasets = chartData.datasets;

  // Group Management State
  const [selectedGroupId, setSelectedGroupId] = useState<string>(activeGroupId || 'default');
  const [sliceLabels, setSliceLabels] = useState<string[]>([]);
  const [values, setValues] = useState<any[][]>([]);
  const [rowSourceIndices, setRowSourceIndices] = useState<Array<number | null>>([]);
  const [originalSliceCount, setOriginalSliceCount] = useState<number>(0);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState<boolean>(false);

  // Drag and drop state for rows
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [dropPosition, setDropPosition] = useState<'top' | 'bottom' | null>(null);
  const [draggableIndex, setDraggableIndex] = useState<number | null>(null);

  // Spreadsheet paste / edit state
  const [isPasteOpen, setIsPasteOpen] = useState<boolean>(false);
  const [initialPasteText, setInitialPasteText] = useState<string>("");
  const [initialPasteGrid, setInitialPasteGrid] = useState<string[][] | undefined>(undefined);
  const [pasteModalMode, setPasteModalMode] = useState<'paste' | 'edit'>('paste');

  // Global paste handler when modal is open
  useEffect(() => {
    if (!open) return;

    const handlePaste = (e: ClipboardEvent) => {
      const text = e.clipboardData?.getData("text");
      if (!text) return;

      if (text.includes("\t") || text.split(/\r?\n/).filter(Boolean).length > 1) {
        e.preventDefault();
        setInitialPasteText(text);
        setInitialPasteGrid(undefined);
        setPasteModalMode('paste');
        setIsPasteOpen(true);
      }
    };

    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, [open]);

  const handleApplySpreadsheetData = (data: {
    datasetNames: string[]
    sliceLabels: string[]
    datasetValues: number[][]
    coordinatePoints?: Array<{ name: string; x: number; y: number; r?: number }>
  }) => {
    if (data.sliceLabels.length === 0) return;

    setSliceLabels(data.sliceLabels);

    const newValues: any[][] = Array.from({ length: data.sliceLabels.length }, (_, rowIdx) => {
      const row = new Array(datasets.length).fill(null);

      filteredDatasets.forEach((ds: any, dsColIdx: number) => {
        const originalIdx = ds.originalIndex;
        const pastedColIdx = dsColIdx < data.datasetValues.length ? dsColIdx : 0;
        const val = data.datasetValues[pastedColIdx]?.[rowIdx];

        if (isCurrentGroupCoordinateChart) {
          const coordPt = data.coordinatePoints?.[rowIdx];
          row[originalIdx] = {
            x: coordPt?.x ?? 0,
            y: coordPt?.y ?? 0,
            r: coordPt?.r ?? (currentGroupChartType === 'bubble' ? 10 : undefined),
          };
        } else {
          row[originalIdx] = val !== undefined ? val : "";
        }
      });

      return row;
    });

    setValues(newValues);
    // Spreadsheet paste/grid replacement: null source indices trigger label-based pointId reconciliation on save
    setRowSourceIndices(Array(data.sliceLabels.length).fill(null));
  };

  // Filter datasets based on mode and selected group
  const getFilteredDatasets = (groupId: string) => {
    if (chartMode === 'single') return datasets.map((d: any, i: number) => ({ ...d, originalIndex: i }));

    // In grouped mode, filter by selected group
    return datasets
      .map((d: any, i: number) => ({ ...d, originalIndex: i }))
      .filter((d: any) => d.groupId === groupId || (!d.groupId && groupId === 'default'));
  };

  // Determine the chart type based on the selected group
  // For groups with baseChartType, use that
  // For default group or unknown, detect from actual data structure
  const getGroupChartType = (groupId: string) => {
    if (chartMode === 'single') return chartType;

    // Check if this group has an explicit baseChartType
    if (groupId !== 'default') {
      const group = groups?.find(g => g.id === groupId);
      if (group?.baseChartType) {
        return group.baseChartType;
      }
    }

    // For default group or groups without baseChartType, 
    // detect from the actual data structure of the first dataset
    const filtered = getFilteredDatasets(groupId);
    if (filtered.length > 0 && filtered[0]?.data?.length > 0) {
      const firstDataPoint = filtered[0].data[0];
      // If first data point is an object with x/y properties, it's a coordinate chart
      if (typeof firstDataPoint === 'object' && firstDataPoint !== null) {
        if ('x' in firstDataPoint || 'y' in firstDataPoint) {
          if ('r' in firstDataPoint) return 'bubble';
          return 'scatter';
        }
      }
      // Otherwise it's a categorical chart (bar, line, etc.)
      return 'bar';
    }

    // Fallback
    return chartType;
  };

  // Computed values based on current selectedGroupId
  const filteredDatasets = getFilteredDatasets(selectedGroupId);
  const currentGroupChartType = getGroupChartType(selectedGroupId);
  const isCurrentGroupCoordinateChart = currentGroupChartType === 'scatter' || currentGroupChartType === 'bubble';

  const handleOpenEditFromExcel = () => {
    let grid: string[][];
    if (isCurrentGroupCoordinateChart) {
      const pts = sliceLabels.map((label, rowIdx) => {
        const firstDs = filteredDatasets[0];
        const val = firstDs ? values[rowIdx]?.[firstDs.originalIndex] : null;
        return {
          name: label || `Point ${rowIdx + 1}`,
          x: Number(val?.x ?? 0),
          y: Number(val?.y ?? 0),
          r: currentGroupChartType === 'bubble' ? Number(val?.r ?? 10) : undefined,
        };
      });
      grid = chartDataToGrid({
        datasetNames: filteredDatasets.map((ds: any, i: number) => ds.label || ds.name || `Dataset ${i + 1}`),
        sliceLabels,
        datasetValues: [],
        isCoordinate: true,
        coordinatePoints: pts,
      });
    } else {
      const dsNames = filteredDatasets.map((ds: any, i: number) => ds.label || ds.name || `Dataset ${i + 1}`);
      const dsValues = filteredDatasets.map((ds: any) => {
        return sliceLabels.map((_, rowIdx) => {
          const v = values[rowIdx]?.[ds.originalIndex];
          return v !== undefined && v !== null && v !== "" ? v : 0;
        });
      });
      grid = chartDataToGrid({
        datasetNames: dsNames,
        sliceLabels,
        datasetValues: dsValues,
        isCoordinate: false,
      });
    }

    setInitialPasteGrid(grid);
    setInitialPasteText("");
    setPasteModalMode('edit');
    setIsPasteOpen(true);
  };

  // Initialize state for a specific group - completely isolated from other groups
  const initializeForGroup = (groupId: string) => {
    const filtered = getFilteredDatasets(groupId);
    if (filtered.length === 0) {
      setSliceLabels([]);
      setValues([]);
      setRowSourceIndices([]);
      return;
    }

    const groupChartType = getGroupChartType(groupId);
    const isCoordinate = groupChartType === 'scatter' || groupChartType === 'bubble';

    // Get the data length from the first dataset in this group
    const firstDataset = filtered[0];
    const dataLength = firstDataset?.data?.length || 0;

    // Generate labels - for coordinate charts, always use generic "Point N" names
    // For categorical charts, try to use existing labels but validate length
    let newLabels: string[];
    if (isCoordinate) {
      // For scatter/bubble, use simple point names
      newLabels = Array.from({ length: dataLength }, (_, i) => `Point ${i + 1}`);
    } else {
      // For categorical charts, use sliceLabels if they match the data length
      const existingLabels = firstDataset?.sliceLabels;
      if (Array.isArray(existingLabels) && existingLabels.length === dataLength) {
        newLabels = [...existingLabels];
      } else {
        newLabels = Array.from({ length: dataLength }, (_, i) => `Slice ${i + 1}`);
      }
    }
    setSliceLabels(newLabels);

    // Build values array - ONLY for filtered datasets
    // Structure: values[rowIdx][originalDatasetIndex]
    // We create a sparse-ish array where only filtered datasets have real values
    const newValues: any[][] = Array.from({ length: dataLength }, (_, rowIdx) => {
      // Create an array with slots for ALL datasets (to maintain indices)
      const row = new Array(datasets.length).fill(null);

      // Fill in values only for datasets in the current group
      filtered.forEach((ds: any) => {
        const originalIdx = ds.originalIndex;
        const val = ds.data[rowIdx];

        if (isCoordinate) {
          if (typeof val === 'object' && val !== null) {
            row[originalIdx] = {
              x: val.x ?? 0,
              y: val.y ?? 0,
              r: val.r ?? (groupChartType === 'bubble' ? 10 : undefined)
            };
          } else {
            row[originalIdx] = {
              x: 0,
              y: 0,
              r: groupChartType === 'bubble' ? 10 : undefined
            };
          }
        } else {
          row[originalIdx] = val ?? "";
        }
      });

      return row;
    });
    setValues(newValues);
    setRowSourceIndices(Array.from({ length: dataLength }, (_, i) => i));
    setOriginalSliceCount(dataLength); // Track original count for deletion detection
  };

  // Initialize state when modal opens
  useEffect(() => {
    if (open) {
      const initialGroupId = activeGroupId || 'default';
      setSelectedGroupId(initialGroupId);
      // Use setTimeout to ensure state update completes before initialization
      setTimeout(() => initializeForGroup(initialGroupId), 0);
    }
  }, [open]); // Only react to modal open/close

  // Re-initialize state when group selection changes (while modal is open)
  useEffect(() => {
    if (open) {
      setShowDeleteConfirm(false); // Reset warning when switching groups
      initializeForGroup(selectedGroupId);
    }
  }, [selectedGroupId, datasets]); // Include datasets as dependency


  const handleLabelChange = (idx: number, value: string) => {
    const newLabels = [...sliceLabels];
    newLabels[idx] = value;
    setSliceLabels(newLabels);
  };

  const handleValueChange = (row: number, originalCol: number, field: string | null, value: string) => {
    const newValues = values.map(arr => [...arr]);
    const numVal = value === "" ? "" : Number(value);

    if (isCurrentGroupCoordinateChart) {
      const currentVal = newValues[row][originalCol] || { x: 0, y: 0 };
      if (field) {
        newValues[row][originalCol] = { ...currentVal, [field]: numVal };
      }
    } else {
      newValues[row][originalCol] = numVal;
    }
    setValues(newValues);
  };

  const handleReorderSlice = (fromIndex: number, toIndex: number, position: 'top' | 'bottom') => {
    if (fromIndex === toIndex) return;

    let targetIndex = position === 'bottom' ? toIndex + 1 : toIndex;
    if (fromIndex < targetIndex) {
      targetIndex -= 1;
    }
    targetIndex = Math.max(0, Math.min(sliceLabels.length - 1, targetIndex));
    if (fromIndex === targetIndex) return;

    setSliceLabels(prev => {
      const copy = [...prev];
      const [moved] = copy.splice(fromIndex, 1);
      copy.splice(targetIndex, 0, moved);
      return copy;
    });

    setValues(prev => {
      const copy = [...prev];
      const [moved] = copy.splice(fromIndex, 1);
      copy.splice(targetIndex, 0, moved);
      return copy;
    });

    setRowSourceIndices(prev => {
      const copy = [...prev];
      const [moved] = copy.splice(fromIndex, 1);
      copy.splice(targetIndex, 0, moved);
      return copy;
    });
  };

  const handleMoveSlice = (fromIndex: number, toIndex: number) => {
    if (toIndex < 0 || toIndex >= sliceLabels.length || fromIndex === toIndex) return;

    setSliceLabels(prev => {
      const copy = [...prev];
      const [moved] = copy.splice(fromIndex, 1);
      copy.splice(toIndex, 0, moved);
      return copy;
    });

    setValues(prev => {
      const copy = [...prev];
      const [moved] = copy.splice(fromIndex, 1);
      copy.splice(toIndex, 0, moved);
      return copy;
    });

    setRowSourceIndices(prev => {
      const copy = [...prev];
      const [moved] = copy.splice(fromIndex, 1);
      copy.splice(toIndex, 0, moved);
      return copy;
    });
  };

  const handleDragStart = (e: React.DragEvent, index: number) => {
    setDraggedIndex(index);
    e.dataTransfer.effectAllowed = 'move';
    try {
      e.dataTransfer.setData('text/plain', String(index));
    } catch (err) {}
  };

  const handleDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';

    if (draggedIndex === null || draggedIndex === index) {
      setDragOverIndex(null);
      setDropPosition(null);
      return;
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const midpoint = rect.top + rect.height / 2;
    const pos = e.clientY < midpoint ? 'top' : 'bottom';

    setDragOverIndex(index);
    setDropPosition(pos);
  };

  const handleDrop = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    if (draggedIndex !== null && dropPosition !== null) {
      handleReorderSlice(draggedIndex, index, dropPosition);
    }
    setDraggedIndex(null);
    setDragOverIndex(null);
    setDropPosition(null);
    setDraggableIndex(null);
  };

  const handleDragEnd = () => {
    setDraggedIndex(null);
    setDragOverIndex(null);
    setDropPosition(null);
    setDraggableIndex(null);
  };

  const handleAddSlice = (insertAtIndex?: number) => {
    const totalCount = sliceLabels.length + 1;
    const newLabel = isCurrentGroupCoordinateChart ? `Point ${totalCount}` : `Slice ${totalCount}`;

    const newRow = datasets.map(() =>
      isCurrentGroupCoordinateChart
        ? { x: 0, y: 0, r: currentGroupChartType === 'bubble' ? 10 : undefined }
        : ""
    );

    if (typeof insertAtIndex === 'number' && insertAtIndex >= 0 && insertAtIndex <= sliceLabels.length) {
      setSliceLabels(prev => {
        const copy = [...prev];
        copy.splice(insertAtIndex, 0, newLabel);
        return copy;
      });
      setValues(prev => {
        const copy = [...prev];
        copy.splice(insertAtIndex, 0, newRow);
        return copy;
      });
      setRowSourceIndices(prev => {
        const copy = [...prev];
        copy.splice(insertAtIndex, 0, null);
        return copy;
      });
    } else {
      setSliceLabels(prev => [...prev, newLabel]);
      setValues(prev => [...prev, newRow]);
      setRowSourceIndices(prev => [...prev, null]);
    }
  };

  const handleRemoveSlice = (idx: number) => {
    if (sliceLabels.length <= 1) return;
    setSliceLabels(sliceLabels.filter((_, i) => i !== idx));
    setValues(values.filter((_, i) => i !== idx));
    setRowSourceIndices(prev => prev.filter((_, i) => i !== idx));
  };

  // Actual save logic - called after confirmation if needed
  const performSave = () => {
    const cleanedValues = values.map(row => row.map(val => {
      if (isCurrentGroupCoordinateChart) {
        return {
          x: Number(val?.x || 0),
          y: Number(val?.y || 0),
          ...(currentGroupChartType === 'bubble' ? { r: Number(val?.r || 10) } : {})
        };
      }
      return val === "" ? null : Number(val);
    }));
    onSave(sliceLabels, cleanedValues, selectedGroupId, rowSourceIndices);
    onOpenChange(false);
  };

  // Handle save button click - check for deletions first
  const handleSave = () => {
    const deletedCount = originalSliceCount - sliceLabels.length;
    if (deletedCount > 0) {
      // Slices were deleted, show confirmation
      setShowDeleteConfirm(true);
    } else {
      // No deletions, save directly
      performSave();
    }
  };

  const renderDatasetInputs = (rowIdx: number, originalColIdx: number, val: any) => {
    if (isCurrentGroupCoordinateChart) {
      return (
        <div className="flex items-center gap-1.5">
          <Input
            draggable={false}
            onDragStart={e => e.stopPropagation()}
            type="number"
            value={val?.x ?? 0}
            onChange={e => handleValueChange(rowIdx, originalColIdx, 'x', e.target.value)}
            className="h-7 text-xs w-16"
            placeholder="X"
          />
          <Input
            draggable={false}
            onDragStart={e => e.stopPropagation()}
            type="number"
            value={val?.y ?? 0}
            onChange={e => handleValueChange(rowIdx, originalColIdx, 'y', e.target.value)}
            className="h-7 text-xs w-16"
            placeholder="Y"
          />
          {currentGroupChartType === 'bubble' && (
            <Input
              draggable={false}
              onDragStart={e => e.stopPropagation()}
              type="number"
              value={val?.r ?? 10}
              onChange={e => handleValueChange(rowIdx, originalColIdx, 'r', e.target.value)}
              className="h-7 text-xs w-14"
              placeholder="R"
            />
          )}
        </div>
      );
    }

    return (
      <Input
        draggable={false}
        onDragStart={e => e.stopPropagation()}
        type="number"
        value={val ?? ""}
        onChange={e => handleValueChange(rowIdx, originalColIdx, null, e.target.value)}
        className="h-7 text-xs w-20"
        placeholder="Value"
      />
    );
  };

  const columnWidth = isCurrentGroupCoordinateChart ? "220px" : "140px";
  const numFilteredDatasets = filteredDatasets.length;

  // Grid layout must account for visible columns only
  const gridTemplateColumns = `44px 160px repeat(${numFilteredDatasets}, ${columnWidth}) 60px`;
  // Min width calculation
  const minWidth = 44 + 160 + (numFilteredDatasets * (isCurrentGroupCoordinateChart ? 220 : 140)) + 60;

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(isOpen) => {
          if (!isOpen) {
            // Reset warning state when dialog closes
            setShowDeleteConfirm(false);
          }
          onOpenChange(isOpen);
        }}
      >
        <DialogContent className="max-w-4xl w-[96vw] sm:w-full max-h-[88vh] flex flex-col p-0 gap-0">
          {/* Modal Header */}
          <DialogHeader className="px-4 sm:px-6 py-3.5 sm:py-4 border-b bg-gray-50/50 flex-shrink-0 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <DialogTitle className="text-base sm:text-lg font-semibold text-gray-900">
                  {isCurrentGroupCoordinateChart ? 'Edit Points' : 'Edit Slices'} {chartMode === 'grouped' ? '(Grouped Mode)' : ''}
                </DialogTitle>
                <p className="text-xs sm:text-sm mt-1 flex flex-wrap items-center gap-1.5">
                  {(() => {
                    // Determine if all datasets in this group have the same chart type
                    const groupDatasetTypes = filteredDatasets.map((ds: any) => {
                      const firstPoint = ds.data?.[0];
                      if (typeof firstPoint === 'object' && firstPoint !== null) {
                        if ('r' in firstPoint) return 'bubble';
                        if ('x' in firstPoint || 'y' in firstPoint) return 'scatter';
                      }
                      return 'categorical'; // bar, line, pie, etc.
                    });

                    const uniqueTypes = [...new Set(groupDatasetTypes)];
                    const isUniform = uniqueTypes.length === 1;
                    const chartTypeName = currentGroupChartType.charAt(0).toUpperCase() + currentGroupChartType.slice(1);
                    const pointsLabel = isCurrentGroupCoordinateChart ? 'points' : 'slices';

                    return (
                      <>
                        <span className={isUniform ? "text-blue-600 font-medium" : "text-amber-600 font-medium"}>
                          {isUniform ? `Uniform ${chartTypeName}` : 'Mixed'} group
                        </span>
                        <span className="text-gray-400">·</span>
                        <span className="text-blue-600 font-medium">{numFilteredDatasets} dataset(s)</span>
                        <span className="text-gray-400">·</span>
                        <span className="text-blue-600 font-medium">{sliceLabels.length} {pointsLabel}</span>
                      </>
                    );
                  })()}
                </p>
              </div>

              {/* Group Selector (Only in Grouped Mode) */}
              {chartMode === 'grouped' && groups.length > 0 && (
                <div className="w-full sm:w-[200px] sm:mr-8">
                  <Select value={selectedGroupId} onValueChange={setSelectedGroupId}>
                    <SelectTrigger className="h-8 text-xs bg-white">
                      <SelectValue placeholder="Select Group" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem key="default" value="default">Default Group</SelectItem>
                      {groups.filter(g => !g.isDefault).map(group => (
                        <SelectItem key={group.id} value={group.id}>{group.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>
          </DialogHeader>

          {/* Scrollable Content Area */}
          <div className="flex-1 overflow-auto min-h-0 relative">
            <div className="min-w-fit inline-block w-full">
              {/* Sticky Header Row */}
              <div
                className="sticky top-0 z-10 grid gap-3 items-center px-4 py-2 bg-gray-50 border-b text-[11px] font-medium text-gray-500 uppercase tracking-wider"
                style={{ gridTemplateColumns, minWidth: `${Math.max(minWidth, 500)}px` }}
              >
                <div className="text-center font-semibold">#</div>
                <div>{isCurrentGroupCoordinateChart ? 'Point Name' : 'Slice Name'}</div>
                {filteredDatasets.map((ds: any, i: number) => (
                  <div key={i} className="truncate px-1" title={chartMode === 'single' ? (ds.sourceTitle || ds.label) : (ds.label || ds.sourceTitle)}>
                    {chartMode === 'single'
                      ? (ds.sourceTitle || ds.label || `Dataset ${ds.originalIndex + 1}`)
                      : (ds.label || `Dataset ${ds.originalIndex + 1}`)
                    }
                  </div>
                ))}
                <div></div>
              </div>

              {/* Data Rows */}
              <div className="p-4 space-y-1.5 ">
                {sliceLabels.map((label, rowIdx) => {
                  const isDragging = draggedIndex === rowIdx;
                  const isDropTop = dragOverIndex === rowIdx && dropPosition === 'top';
                  const isDropBottom = dragOverIndex === rowIdx && dropPosition === 'bottom';

                  return (
                    <div
                      key={rowIdx}
                      draggable={draggableIndex === rowIdx}
                      onDragStart={(e) => handleDragStart(e, rowIdx)}
                      onDragOver={(e) => handleDragOver(e, rowIdx)}
                      onDrop={(e) => handleDrop(e, rowIdx)}
                      onDragEnd={handleDragEnd}
                      className={cn(
                        "relative grid gap-3 items-center py-1.5 px-0 border-b border-gray-100 last:border-0 hover:bg-gray-50/70 transition-colors rounded-sm group",
                        isDragging ? "opacity-35 bg-blue-50/50" : "",
                        isDropTop && "before:absolute before:top-0 before:left-0 before:right-0 before:h-0.5 before:bg-blue-500 before:rounded-full before:z-10",
                        isDropBottom && "after:absolute after:bottom-0 after:left-0 after:right-0 after:h-0.5 after:bg-blue-500 after:rounded-full after:z-10"
                      )}
                      style={{ gridTemplateColumns, minWidth: `${Math.max(minWidth, 500)}px` }}
                    >
                      {/* Row Drag / Reorder Handle */}
                      <div className="flex items-center justify-center h-8 text-xs text-gray-400 font-mono">
                        <button
                          type="button"
                          onMouseEnter={() => setDraggableIndex(rowIdx)}
                          onMouseLeave={() => setDraggableIndex(null)}
                          className="hidden sm:inline-flex cursor-grab active:cursor-grabbing text-gray-300 hover:text-gray-600 p-1 rounded transition-colors"
                          title="Drag to reorder"
                        >
                          <GripVertical className="w-3.5 h-3.5" />
                        </button>
                        {/* Mobile Touch Reorder Buttons */}
                        <div className="flex flex-col sm:hidden items-center justify-center -space-y-1">
                          <button
                            type="button"
                            onClick={() => handleMoveSlice(rowIdx, rowIdx - 1)}
                            disabled={rowIdx === 0}
                            className="p-0.5 text-gray-400 hover:text-gray-700 disabled:opacity-20 transition-colors"
                            title="Move up"
                          >
                            <ChevronUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveSlice(rowIdx, rowIdx + 1)}
                            disabled={rowIdx === sliceLabels.length - 1}
                            className="p-0.5 text-gray-400 hover:text-gray-700 disabled:opacity-20 transition-colors"
                            title="Move down"
                          >
                            <ChevronDown className="w-3 h-3" />
                          </button>
                        </div>
                      </div>

                      {/* Slice/Point Name */}
                      <div className="pt-0.5">
                        <Input
                          draggable={false}
                          onDragStart={e => e.stopPropagation()}
                          value={label}
                          onChange={e => handleLabelChange(rowIdx, e.target.value)}
                          className="h-8 text-xs font-medium"
                          placeholder={isCurrentGroupCoordinateChart ? "Point Name" : "Slice Name"}
                        />
                      </div>

                      {/* Dataset Values - Map FILTERED datasets */}
                      {filteredDatasets.map((ds: any, i: number) => (
                        <div key={i} className="pt-0.5">
                          {/* Use originalIndex to access values array which stores ALL data */}
                          {renderDatasetInputs(rowIdx, ds.originalIndex, values[rowIdx]?.[ds.originalIndex])}
                        </div>
                      ))}

                      {/* Row Actions: Insert below & Delete */}
                      <div className="flex items-center justify-center pt-0.5 gap-0.5">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleAddSlice(rowIdx + 1)}
                          className="h-7 w-7 text-gray-400 sm:text-gray-300 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 hover:text-blue-600 hover:bg-blue-50 rounded-full transition-all"
                          title="Insert slice below"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleRemoveSlice(rowIdx)}
                          disabled={sliceLabels.length <= 1}
                          className="h-7 w-7 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-full transition-colors"
                          title="Remove slice"
                        >
                          <X className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Footer */}
          <DialogFooter className="px-4 sm:px-6 py-3 sm:py-4 border-t bg-gray-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 flex-shrink-0">
            <div className="flex flex-wrap items-center justify-start gap-2 w-full sm:w-auto">
              <Button
                variant="outline"
                onClick={() => handleAddSlice()}
                className="gap-2 text-blue-600 border-blue-200 hover:bg-blue-50 hover:border-blue-300"
              >
                <Plus className="w-4 h-4" />
                Row
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={handleOpenEditFromExcel}
                className="h-9 px-3.5 border border-blue-200/90 text-blue-700 bg-blue-50/70 hover:bg-blue-100/80 hover:border-blue-300 hover:text-blue-800 transition-all shadow-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer"
                title="Open spreadsheet grid to edit current slices/points"
              >
                <Table className="w-4 h-4 text-blue-600" />
                Edit in Grid
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setInitialPasteText("");
                  setInitialPasteGrid(undefined);
                  setPasteModalMode('paste');
                  setIsPasteOpen(true);
                }}
                className="h-9 px-3.5 border border-emerald-200/90 text-emerald-700 bg-emerald-50/70 hover:bg-emerald-100/80 hover:border-emerald-300 hover:text-emerald-800 transition-all shadow-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer"
                title="Paste table from spreadsheet or clipboard (Ctrl+V)"
              >
                <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                Paste As Table
              </Button>
            </div>

            {/* Inline Delete Warning */}
            {showDeleteConfirm ? (
              <div className="flex flex-wrap items-center gap-3 bg-amber-50 border border-amber-200 rounded-lg px-4 py-2 w-full sm:w-auto justify-between">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-5 h-5 text-amber-500 flex-shrink-0" />
                  <span className="text-xs sm:text-sm text-amber-800">
                    <span className="font-semibold text-red-600">{originalSliceCount - sliceLabels.length}</span> {isCurrentGroupCoordinateChart ? 'point(s)' : 'slice(s)'} removed. Save changes?
                  </span>
                </div>
                <div className="flex items-center gap-2 ml-auto">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setShowDeleteConfirm(false);
                      initializeForGroup(selectedGroupId); // Restore original slices
                    }}
                    className="text-gray-600 hover:text-gray-800"
                  >
                    No, Undo
                  </Button>
                  <Button
                    size="sm"
                    onClick={performSave}
                    className="bg-red-600 hover:bg-red-700 text-white"
                  >
                    Yes, Save
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-end gap-2 w-full sm:w-auto">
                <DialogClose asChild>
                  <Button variant="ghost">Cancel</Button>
                </DialogClose>
                <Button onClick={handleSave} className="bg-blue-600 hover:bg-blue-700 text-white min-w-[100px] flex-1 sm:flex-initial">
                  Save Changes
                </Button>
              </div>
            )}
          </DialogFooter>

          <PasteDataDialog
            open={isPasteOpen}
            onClose={() => {
              setIsPasteOpen(false);
              setInitialPasteText("");
              setInitialPasteGrid(undefined);
            }}
            onApply={handleApplySpreadsheetData}
            isCoordinate={isCurrentGroupCoordinateChart}
            datasetType={chartMode}
            initialText={initialPasteText}
            initialGrid={initialPasteGrid}
            mode={pasteModalMode}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}