"use client"

import { useState, useMemo, useEffect, useRef } from "react"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from "@/components/ui/carousel"
import { Switch } from "@/components/ui/switch"
import {
  DEFAULT_CHART_WIDTH,
  DEFAULT_CHART_HEIGHT,
  convertToPixels,
  convertFromPixels,
  type DimensionUnit,
} from "@/lib/utils/dimension-utils"
import {
  CanvasDimensionsPicker,
  ChartModeToggle,
  ChartTypeSelectorCard,
  getCategoryIdForChartType,
  type QuickDimensionOption,
} from "@/components/dialogs/chart-setup-shared"
import { applyOpacityToColor } from "@/lib/utils/color-utils"
import { getDefaultImageConfig } from "@/lib/plugins/universal-image-plugin"
import { CATEGORIZED_CHART_TYPES } from "@/lib/chart-types"
import { cn } from "@/lib/utils"
import {
  BarChart3,
  Square,
  RectangleHorizontal,
  Monitor,
  Printer,
  ArrowRightLeft,
  Maximize2,
  Check,
  Smartphone,
  Play,
  Layout,
  FileText,
  Grid3X3,
  ArrowUpDown,
  Plus,
  X,
  Shuffle,
  ChevronLeft,
  Settings2,
  TableProperties,
  Link,
  Unlink,
  Info,
  Pencil,
  GripVertical,
  Table,
} from "lucide-react"
import { PasteDataDialog } from "@/components/dialogs/paste-data-dialog"
import { chartDataToGrid } from "@/lib/utils/spreadsheet-parser"
import { generatePointId } from "@/lib/data-binding/data-normalizer"
import { type SupportedChartType, type ExtendedChartDataset } from "@/lib/chart-store"

// ─── Types ──────────────────────────────────────────────────────────

export interface ChartDimensions {
  width: number   // Always in pixels
  height: number  // Always in pixels
  isResponsive: boolean
}

interface ChartSetupDialogProps {
  open: boolean
  onClose: () => void
  onConfirm: (
    dimensions: ChartDimensions,
    initialDatasets?: any[],
    chartType?: SupportedChartType,
    uniformityMode?: 'uniform' | 'mixed',
    groupName?: string,
    resolvedDatasetType?: 'single' | 'grouped'
  ) => void
  title?: string
  datasetType?: 'single' | 'grouped'
  isCustom?: boolean
  initialDimensions?: ChartDimensions
  initialGroupName?: string
  startAtStep?: 1 | 2
  step2Title?: string
  hideBackButton?: boolean
  initialExistingDatasets?: ExtendedChartDataset[]
  initialActiveDatasetIndex?: number
  initialUniformityMode?: 'uniform' | 'mixed'
  confirmButtonText?: string
  hideDimensions?: boolean
  step1ConfirmText?: string
}

type ChartCategory = 'categorical' | 'coordinate' | '3d' | 'more'

interface DataPoint {
  id?: string
  name: string
  value: number
  x: number
  y: number
  r: number
  color: string
}

interface DatasetConfig {
  id: string
  name: string
  category: ChartCategory
  type: SupportedChartType
  dataPoints: DataPoint[]
  originalStyle?: any
  yAxisID?: 'y' | 'y1'
}

export const Y_AXIS_ELIGIBLE_CHART_TYPES = ['bar', 'line', 'area', 'scatter', 'bubble', 'bar3d'] as const;

const categoricalChartTypes: { value: SupportedChartType; label: string }[] = [
  { value: 'bar', label: 'Bar' },
  { value: 'horizontalBar', label: 'Horizontal Bar' },
  { value: 'stackedBar', label: 'Stacked Bar' },
  { value: 'line', label: 'Line' },
  { value: 'area', label: 'Area' },
  { value: 'pie', label: 'Pie' },
  { value: 'doughnut', label: 'Doughnut' },
  { value: 'radar', label: 'Radar' },
  { value: 'polarArea', label: 'Polar Area' },
  { value: 'pie3d' as any, label: '3D Pie' },
  { value: 'doughnut3d' as any, label: '3D Doughnut' },
  { value: 'bar3d' as any, label: '3D Bar' },
  { value: 'horizontalBar3d' as any, label: '3D Horizontal Bar' },
  { value: 'funnel' as any, label: 'Funnel' },
  { value: 'gauge' as any, label: 'Gauge' },
  { value: 'waterfall' as any, label: 'Waterfall' },
  { value: 'timeline' as any, label: 'Timeline Series' },
]

const coordinateChartTypes: { value: SupportedChartType; label: string }[] = [
  { value: 'scatter', label: 'Scatter' },
  { value: 'bubble', label: 'Bubble' },
]

const darkenColor = (color: string, percent: number) => {
  if (color.startsWith("hsl")) {
    const match = color.match(/hsl\((\d+),\s*(\d+)%,\s*(\d+)%\)/)
    if (match) {
      const [, h, s, l] = match
      const newL = Math.max(0, Number.parseInt(l) - percent)
      return `hsl(${h}, ${s}%, ${newL}%)`
    }
  }
  return color
}

const getDefaultPoints = (category: ChartCategory, count: number = 3, linkedColor?: string): DataPoint[] => {
  if (category === 'coordinate') {
    return Array.from({ length: count }, (_, i) => ({
      id: `pt-coord-${i}-${Math.random().toString(36).slice(2, 7)}`,
      name: `Point ${i + 1}`,
      value: 0,
      x: i * 10,
      y: (i + 1) * 10,
      r: 10,
      color: linkedColor || ['#1E90FF', '#ff6b6b', '#4ecdc4', '#45b7d1', '#96ceb4'][i % 5],
    }))
  }
  return Array.from({ length: count }, (_, i) => ({
    id: `pt-cat-${i}-${Math.random().toString(36).slice(2, 7)}`,
    name: `Slice ${i + 1}`,
    value: [10, 20, 15, 25, 30][i % 5],
    x: 0,
    y: 0,
    r: 10,
    color: linkedColor || ['#1E90FF', '#ff6b6b', '#4ecdc4', '#45b7d1', '#96ceb4'][i % 5],
  }))
}

// ─── Pure Dataset Parsing Helper ────────────────────────────────────
function parseExistingDatasets(
  existingDatasets: any[] | undefined,
  datasetType: 'single' | 'grouped'
): DatasetConfig[] {
  if (existingDatasets && existingDatasets.length > 0) {
    const firstType = existingDatasets[0]?.chartType || 'bar'
    const firstIsCoord = firstType === 'scatter' || firstType === 'bubble'
    const primaryCategory: ChartCategory = firstIsCoord ? 'coordinate' : 'categorical'

    return existingDatasets.map((ds: any, index: number) => {
      let type = ds.chartType || (primaryCategory === 'coordinate' ? 'scatter' : 'bar')
      if (datasetType === 'grouped') {
        if (primaryCategory === 'coordinate' && type !== 'scatter' && type !== 'bubble') {
          type = 'scatter'
        } else if (primaryCategory === 'categorical' && (type === 'scatter' || type === 'bubble')) {
          type = 'bar'
        }
      }
      const isCoord = type === 'scatter' || type === 'bubble'
      let category: ChartCategory = 'categorical'
      if (isCoord) {
        category = 'coordinate'
      } else if (datasetType === 'single') {
        if (['bar3d', 'horizontalBar3d', 'pie3d', 'doughnut3d'].includes(type)) {
          category = '3d'
        } else if (['gauge', 'funnel', 'waterfall', 'timeline'].includes(type)) {
          category = 'more'
        } else {
          category = 'categorical'
        }
      } else {
        category = 'categorical'
      }

      const sampleTimelineDates = ['2024-01-01', '2024-01-02', '2024-01-03', '2024-01-04', '2024-01-05', '2024-01-06', '2024-01-07', '2024-01-08'];
      const points = (ds.data || []).map((val: any, i: number) => {
        let ptName = ds.sliceLabels?.[i] || `${isCoord ? 'Point' : 'Slice'} ${i + 1}`;
        if (type === 'timeline') {
          const isDate = typeof ptName === 'string' && !isNaN(Date.parse(ptName)) && Date.parse(ptName) > 0;
          if (!isDate) {
            ptName = sampleTimelineDates[i] || `2024-01-0${i + 1}`;
          }
        }
        return {
          id: `pt-${index}-${i}-${Math.random().toString(36).slice(2, 7)}`,
          name: ptName,
          value: isCoord ? 0 : (typeof val === 'number' ? val : (Array.isArray(val) ? val[1] - val[0] : val?.y || 0)),
          x: isCoord ? (typeof val === 'object' && val !== null ? (val.x ?? i * 10) : i * 10) : 0,
          y: isCoord ? (typeof val === 'object' && val !== null ? (val.y ?? (i + 1) * 10) : (typeof val === 'number' ? val : (i + 1) * 10)) : 0,
          r: type === 'bubble' ? (typeof val === 'object' && val !== null ? (val.r ?? 10) : 10) : 10,
          color: Array.isArray(ds.backgroundColor) ? (ds.backgroundColor[i] || '#1E90FF') : (ds.backgroundColor || '#1E90FF'),
        };
      });

      return {
        id: `ds-${index}-${ds.label || 'ds'}`,
        name: ds.label || ds.sourceTitle || `Dataset ${index + 1}`,
        category,
        type,
        dataPoints: points.length > 0 ? points : getDefaultPoints(category, 4, datasetType === 'grouped' ? '#1E90FF' : undefined),
        originalStyle: ds,
        yAxisID: (ds.yAxisID === 'y1' ? 'y1' : 'y') as 'y' | 'y1',
      }
    })
  }

  if (datasetType === 'grouped') {
    const firstDataPoints = getDefaultPoints('categorical', 4, '#1E90FF')
    const secondDataPoints = firstDataPoints.map((p, i) => ({
      ...p,
      id: `pt-grp2-${i}-${Math.random().toString(36).slice(2, 7)}`,
      value: [30, 15, 25, 10][i % 4] ?? 10,
      color: '#ff6b6b',
    }))
    return [
      { id: 'ds-0', name: 'Dataset 1', category: 'categorical', type: 'bar', dataPoints: firstDataPoints },
      { id: 'ds-1', name: 'Dataset 2', category: 'categorical', type: 'bar', dataPoints: secondDataPoints },
    ]
  }

  return [{
    id: 'ds-0',
    name: "Dataset 1",
    category: 'categorical',
    type: 'bar',
    dataPoints: getDefaultPoints('categorical', 4, undefined)
  }]
}

const categoryIdToChartCategory = (id: string): ChartCategory =>
  id === 'coordination' ? 'coordinate' : (id as ChartCategory)

// ─── Component ──────────────────────────────────────────────────────

export function ChartSetupDialog({
  open,
  onClose,
  onConfirm,
  title = "Set Up Chart Dimensions",
  datasetType = 'single',
  isCustom = false,
  initialDimensions,
  initialGroupName,
  startAtStep = 1,
  step2Title,
  hideBackButton = false,
  initialExistingDatasets,
  initialActiveDatasetIndex,
  initialUniformityMode,
  confirmButtonText,
  hideDimensions = false,
  step1ConfirmText,
}: ChartSetupDialogProps) {
  // ── Step State & Active Series Mode ──
  const [step, setStep] = useState<1 | 2>((startAtStep === 2 ? 2 : 1) as 1 | 2)
  const [activeDatasetType, setActiveDatasetType] = useState<'single' | 'grouped'>(datasetType)
  const canChooseMode = !(initialExistingDatasets && initialExistingDatasets.length > 0)

  // ── Step 1: Dimensions & Chart Type State ──
  const [widthPx, setWidthPx] = useState(initialDimensions?.width || DEFAULT_CHART_WIDTH)
  const [heightPx, setHeightPx] = useState(initialDimensions?.height || DEFAULT_CHART_HEIGHT)
  const [unit, setUnit] = useState<DimensionUnit>('px')
  const [isResponsive, setIsResponsive] = useState(!!initialDimensions?.isResponsive)
  const [groupName, setGroupName] = useState(() => initialGroupName || (datasetType === 'grouped' ? "Group 1" : "Chart 1"))

  const [widthInput, setWidthInput] = useState(() => (initialDimensions?.width || DEFAULT_CHART_WIDTH).toString())
  const [heightInput, setHeightInput] = useState(() => (initialDimensions?.height || DEFAULT_CHART_HEIGHT).toString())

  // ── Step 2: Data Entry State (Synchronous Instant Initialization) ──
  const [datasets, setDatasets] = useState<DatasetConfig[]>(() =>
    parseExistingDatasets(initialExistingDatasets, datasetType)
  )
  const [step1CategoryId, setStep1CategoryId] = useState<string>(() =>
    getCategoryIdForChartType(initialExistingDatasets?.[0]?.chartType || 'bar')
  )
  const [activeDatasetId, setActiveDatasetId] = useState<string>(() => {
    const selIdx = (initialActiveDatasetIndex !== undefined && initialActiveDatasetIndex >= 0 && initialActiveDatasetIndex < datasets.length) ? initialActiveDatasetIndex : 0;
    return datasets[selIdx]?.id || datasets[0]?.id || 'ds-0'
  })
  const [uniformityMode, setUniformityMode] = useState<'uniform' | 'mixed'>(initialUniformityMode || 'uniform')
  const [isColorLinked, setIsColorLinked] = useState(datasetType === 'grouped')

  const activeDataset = datasets.find(d => d.id === activeDatasetId) || datasets[0]
  const datasetName = activeDataset?.name || ''
  const chartCategory = activeDataset?.category || 'categorical'
  const chartType = activeDataset?.type || 'bar'
  const dataPoints = activeDataset?.dataPoints || []

  const isBubbleChart = chartType === 'bubble'
  const isFirstDatasetActive = datasets.length > 0 && activeDatasetId === datasets[0].id
  const isSingle = !activeDatasetType || activeDatasetType === 'single'
  const canEditSlices = isSingle || isFirstDatasetActive
  const canEditLabels = isSingle || isFirstDatasetActive
  const isYAxisEligible = Y_AXIS_ELIGIBLE_CHART_TYPES.includes(chartType as any)

  const updateActiveDataset = (updates: Partial<DatasetConfig>) => {
    setDatasets(prev => prev.map(d => d.id === activeDatasetId ? { ...d, ...updates } : d))
  }

  const toggleColorLinked = () => {
    const nextMode = !isColorLinked;
    setIsColorLinked(nextMode);

    if (nextMode && activeDataset?.dataPoints.length > 0) {
      const firstColor = activeDataset.dataPoints[0].color;
      updateActiveDataset({
        dataPoints: activeDataset.dataPoints.map(p => ({ ...p, color: firstColor }))
      });
    }
  }

  const prevOpenRef = useRef(open)
  useEffect(() => {
    const wasOpen = prevOpenRef.current
    prevOpenRef.current = open

    if (open && !wasOpen) {
      setActiveDatasetType(datasetType)
      setStep((startAtStep === 2 ? 2 : 1) as 1 | 2)
      setIsColorLinked(datasetType === 'grouped')
      if (initialDimensions) {
        setWidthPx(initialDimensions.width)
        setHeightPx(initialDimensions.height)
        setWidthInput(initialDimensions.width.toString())
        setHeightInput(initialDimensions.height.toString())
        setIsResponsive(initialDimensions.isResponsive)
        setUnit('px')
      } else {
        setWidthPx(DEFAULT_CHART_WIDTH)
        setHeightPx(DEFAULT_CHART_HEIGHT)
        setWidthInput(DEFAULT_CHART_WIDTH.toString())
        setHeightInput(DEFAULT_CHART_HEIGHT.toString())
        setIsResponsive(false)
        setUnit('px')
      }

      if (initialGroupName) {
        setGroupName(initialGroupName)
      } else {
        setGroupName(datasetType === 'grouped' ? "Group 1" : "Chart 1")
      }

      const loaded = parseExistingDatasets(initialExistingDatasets, datasetType)
      setDatasets(loaded)
      setStep1CategoryId(getCategoryIdForChartType(loaded[0]?.type || 'bar'))
      const selIdx = (initialActiveDatasetIndex !== undefined && initialActiveDatasetIndex >= 0 && initialActiveDatasetIndex < loaded.length) ? initialActiveDatasetIndex : 0;
      setActiveDatasetId(loaded[selIdx]?.id || loaded[0]?.id || '')
      if (initialUniformityMode) {
        setUniformityMode(initialUniformityMode)
      } else {
        setUniformityMode('uniform')
      }
    }
  }, [open, startAtStep, datasetType, initialDimensions, initialGroupName, initialExistingDatasets, initialActiveDatasetIndex, initialUniformityMode])

  // ── Handlers (Step 1) ──
  const handleSelectPreset = (preset: QuickDimensionOption) => {
    setWidthPx(preset.width)
    setHeightPx(preset.height)
    setWidthInput(convertFromPixels(preset.width, unit).toString())
    setHeightInput(convertFromPixels(preset.height, unit).toString())
    setIsResponsive(false)
  }

  const handleModeSwitch = (nextMode: 'single' | 'grouped') => {
    if (nextMode === activeDatasetType) return
    setActiveDatasetType(nextMode)
    setIsColorLinked(nextMode === 'grouped')

    // Keep auto-generated names aligned with selected mode while preserving custom names
    setGroupName(prev => {
      const trimmed = prev.trim()
      if (!trimmed || /^Chart\s+\d+$/i.test(trimmed) || /^Group\s+\d+$/i.test(trimmed)) {
        const numMatch = trimmed.match(/(\d+)$/)
        const suffix = numMatch ? numMatch[1] : '1'
        return nextMode === 'grouped' ? `Group ${suffix}` : `Chart ${suffix}`
      }
      return prev
    })

    if (nextMode === 'grouped') {
      setDatasets(prev => {
        const first = prev[0] || {
          id: 'ds-0',
          name: 'Dataset 1',
          category: 'categorical' as ChartCategory,
          type: 'bar' as SupportedChartType,
          dataPoints: getDefaultPoints('categorical', 4, '#1E90FF'),
        }
        const unsupportedGrouped = first.category === '3d' || first.category === 'more'
        const normalizedCategory: ChartCategory = unsupportedGrouped ? 'categorical' : first.category
        const normalizedType: SupportedChartType = unsupportedGrouped ? 'bar' : first.type
        if (unsupportedGrouped) {
          setStep1CategoryId('categorical')
        }
        const baseFirst: DatasetConfig = {
          ...first,
          category: normalizedCategory,
          type: normalizedType,
        }
        if (prev.length >= 2) {
          return prev.map((d, i) => (i === 0 ? baseFirst : { ...d, category: normalizedCategory, type: normalizedType }))
        }
        const secondPoints = baseFirst.dataPoints.map((p, i) => ({
          ...p,
          id: `pt-grp2-${i}-${Math.random().toString(36).slice(2, 7)}`,
          value: normalizedCategory === 'coordinate' ? 0 : ([30, 15, 25, 10][i % 4] ?? 10),
          y: normalizedCategory === 'coordinate' ? ((i + 1) * 15) : p.y,
          color: '#ff6b6b',
        }))
        const secondDs: DatasetConfig = {
          id: 'ds-1',
          name: 'Dataset 2',
          category: normalizedCategory,
          type: normalizedType,
          dataPoints: secondPoints,
        }
        return [baseFirst, secondDs]
      })
    } else {
      setUniformityMode('uniform')
      setDatasets(prev => {
        const first = prev[0]
        if (!first) return prev
        setActiveDatasetId(first.id)
        return [first]
      })
    }
  }

  const handleStep1SelectChartType = (nextType: SupportedChartType) => {
    const catId = getCategoryIdForChartType(nextType)
    setStep1CategoryId(catId)
    const nextCategory = categoryIdToChartCategory(catId)
    const nextIsCoord = nextCategory === 'coordinate'
    if (nextIsCoord && uniformityMode === 'mixed') {
      setUniformityMode('uniform')
    }

    const patchTimeline = (pts: DataPoint[]) => {
      const sampleDates = ['2024-01-01', '2024-01-02', '2024-01-03', '2024-01-04', '2024-01-05', '2024-01-06', '2024-01-07', '2024-01-08']
      return pts.map((p, idx) => {
        const isExistingDate = typeof p.name === 'string' && !isNaN(Date.parse(p.name)) && Date.parse(p.name) > 0
        return {
          ...p,
          name: isExistingDate ? p.name : (sampleDates[idx] || `2024-01-0${idx + 1}`),
          value: typeof p.value === 'number' && p.value > 0 ? p.value : ([150, 155, 152, 160, 158][idx % 5]),
        }
      })
    }

    setDatasets(prev => prev.map((d, idx) => {
      if (activeDatasetType === 'single' && idx > 0) return d
      const wasCoord = d.category === 'coordinate'
      let nextPoints = (wasCoord === nextIsCoord)
        ? d.dataPoints
        : getDefaultPoints(nextCategory, d.dataPoints.length || 4, activeDatasetType === 'grouped' ? (idx === 0 ? '#1E90FF' : '#ff6b6b') : undefined)
      if (nextType === 'timeline') {
        nextPoints = patchTimeline(nextPoints)
      }
      return {
        ...d,
        category: nextCategory,
        type: nextType,
        dataPoints: nextPoints,
      }
    }))
  }

  const handleWidthChange = (val: string) => {
    setWidthInput(val)
    const num = parseFloat(val)
    if (!isNaN(num) && num > 0) {
      setWidthPx(Math.round(convertToPixels(num, unit)))
    }
  }

  const handleHeightChange = (val: string) => {
    setHeightInput(val)
    const num = parseFloat(val)
    if (!isNaN(num) && num > 0) {
      setHeightPx(Math.round(convertToPixels(num, unit)))
    }
  }

  const handleWidthBlur = () => {
    const num = parseFloat(widthInput)
    if (isNaN(num) || num <= 0) {
      setWidthInput(convertFromPixels(widthPx, unit).toString())
    } else {
      setWidthInput(num.toString())
    }
  }

  const handleHeightBlur = () => {
    const num = parseFloat(heightInput)
    if (isNaN(num) || num <= 0) {
      setHeightInput(convertFromPixels(heightPx, unit).toString())
    } else {
      setHeightInput(num.toString())
    }
  }

  const handleUnitChange = (newUnit: DimensionUnit) => {
    setUnit(newUnit)
    setWidthInput(convertFromPixels(widthPx, newUnit).toString())
    setHeightInput(convertFromPixels(heightPx, newUnit).toString())
  }

  const handleSwapDimensions = () => {
    setWidthPx(heightPx)
    setHeightPx(widthPx)
    setWidthInput(convertFromPixels(heightPx, unit).toString())
    setHeightInput(convertFromPixels(widthPx, unit).toString())
  }


  // ── Randomizer State ──
  const [isAutoRandom, setIsAutoRandom] = useState(true);
  const [randomMin, setRandomMin] = useState(10);
  const [randomMax, setRandomMax] = useState(100);

  // ── Spreadsheet Paste / Edit State ──
  const [isPasteOpen, setIsPasteOpen] = useState(false);
  const [initialPasteText, setInitialPasteText] = useState("");
  const [initialPasteGrid, setInitialPasteGrid] = useState<string[][] | undefined>(undefined);
  const [pasteModalMode, setPasteModalMode] = useState<'paste' | 'edit'>('paste');

  // Reset paste modal state when dialog closes
  useEffect(() => {
    if (!open) {
      setIsPasteOpen(false);
      setInitialPasteText("");
      setInitialPasteGrid(undefined);
    }
  }, [open]);

  // Global paste handler when in Step 2: detects spreadsheet clipboard data (TSV or multi-line)
  useEffect(() => {
    if (!open || step !== 2) return;

    const handlePaste = (e: ClipboardEvent) => {
      const text = e.clipboardData?.getData("text");
      if (!text) return;

      // Check if text has tab character or multiple lines (meaning it's copied from Excel / spreadsheet)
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
  }, [open, step]);

  const handleOpenEditFromExcel = () => {
    const isCoord = chartCategory === 'coordinate';
    let grid: string[][];

    if (isCoord) {
      const pts = (activeDataset?.dataPoints || []).map((p, i) => ({
        name: p.name || `Point ${i + 1}`,
        x: p.x ?? 0,
        y: p.y ?? 0,
        r: isBubbleChart ? (p.r ?? 10) : undefined,
      }));
      grid = chartDataToGrid({
        datasetNames: [activeDataset?.name || 'Dataset 1'],
        sliceLabels: pts.map(p => p.name),
        datasetValues: [pts.map(p => p.y)],
        isCoordinate: true,
        coordinatePoints: pts,
      });
    } else {
      const targetDatasets = activeDatasetType === 'grouped' ? datasets : (activeDataset ? [activeDataset] : datasets);
      const dsNames = targetDatasets.map((d, i) => d.name || `Dataset ${i + 1}`);
      const sLabels = (targetDatasets[0]?.dataPoints || []).map((p, i) => p.name || `Slice ${i + 1}`);
      const dsValues = targetDatasets.map(d => d.dataPoints.map(p => p.value ?? 0));
      grid = chartDataToGrid({
        datasetNames: dsNames,
        sliceLabels: sLabels,
        datasetValues: dsValues,
        isCoordinate: false,
      });
    }

    setInitialPasteGrid(grid);
    setInitialPasteText("");
    setPasteModalMode('edit');
    setIsPasteOpen(true);
  };

  const handleApplySpreadsheetData = (data: {
    datasetNames: string[]
    sliceLabels: string[]
    datasetValues: number[][]
    coordinatePoints?: Array<{ name: string; x: number; y: number; r?: number }>
  }) => {
    const baseColors = ['#1E90FF', '#ff6b6b', '#4ecdc4', '#45b7d1', '#96ceb4', '#f59e0b', '#8b5cf6', '#ec4899'];

    if (chartCategory === 'coordinate' && data.coordinatePoints && data.coordinatePoints.length > 0) {
      const points: DataPoint[] = data.coordinatePoints.map((pt, i) => ({
        id: `pt-coord-${i}-${Math.random().toString(36).slice(2, 7)}`,
        name: pt.name,
        value: 0,
        x: pt.x,
        y: pt.y,
        r: pt.r ?? 10,
        color: isColorLinked
          ? (activeDataset?.dataPoints?.[0]?.color || '#1E90FF')
          : (['#1E90FF', '#ff6b6b', '#4ecdc4', '#45b7d1', '#96ceb4'][i % 5] || '#1E90FF'),
      }));
      updateActiveDataset({ dataPoints: points });
      return;
    }

    // Categorical charts
    if (activeDatasetType === 'grouped') {
      if (data.datasetNames.length > 1) {
        const firstDs = datasets[0];
        const category = uniformityMode === 'uniform' ? firstDs.category : 'categorical';
        const type = uniformityMode === 'uniform' ? firstDs.type : 'bar';

        const newDatasets: DatasetConfig[] = data.datasetNames.map((name, dsIdx) => {
          const existingDs = datasets[dsIdx];
          const dsBaseColor = baseColors[dsIdx % baseColors.length];

          const points: DataPoint[] = data.sliceLabels.map((label, sliceIdx) => {
            const val = data.datasetValues[dsIdx]?.[sliceIdx] ?? 0;
            return {
              id: `pt-${dsIdx}-${sliceIdx}-${Math.random().toString(36).slice(2, 7)}`,
              name: label,
              value: val,
              x: 0,
              y: 0,
              r: 10,
              color: isColorLinked
                ? (existingDs?.dataPoints?.[0]?.color || dsBaseColor)
                : (['#1E90FF', '#ff6b6b', '#4ecdc4', '#45b7d1', '#96ceb4'][sliceIdx % 5] || '#1E90FF'),
            };
          });

          return {
            id: existingDs?.id || `ds-${dsIdx}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name: name || `Dataset ${dsIdx + 1}`,
            category: uniformityMode === 'uniform' ? firstDs.category : (existingDs?.category || category),
            type: uniformityMode === 'uniform' ? firstDs.type : (existingDs?.type || type),
            dataPoints: points,
            originalStyle: existingDs?.originalStyle,
          };
        });

        setDatasets(newDatasets);
        setActiveDatasetId(newDatasets[0].id);
      } else {
        const targetVals = data.datasetValues[0] || [];
        setDatasets(prev => prev.map(d => {
          const isTarget = d.id === activeDatasetId;
          const dsBaseColor = d.dataPoints[0]?.color || baseColors[0];

          const points: DataPoint[] = data.sliceLabels.map((label, sliceIdx) => {
            const existingPt = d.dataPoints[sliceIdx];
            return {
              id: existingPt?.id || `pt-${d.id}-${sliceIdx}-${Math.random().toString(36).slice(2, 7)}`,
              name: label,
              value: isTarget ? (targetVals[sliceIdx] ?? 0) : (existingPt?.value ?? 10),
              x: 0,
              y: 0,
              r: 10,
              color: isColorLinked
                ? dsBaseColor
                : (existingPt?.color || baseColors[sliceIdx % baseColors.length]),
            };
          });

          return {
            ...d,
            name: isTarget && data.datasetNames[0] ? data.datasetNames[0] : d.name,
            dataPoints: points,
          };
        }));
      }
    } else {
      // Single dataset mode
      const points: DataPoint[] = data.sliceLabels.map((label, i) => ({
        id: `pt-${i}-${Math.random().toString(36).slice(2, 7)}`,
        name: label,
        value: data.datasetValues[0]?.[i] ?? 0,
        x: 0,
        y: 0,
        r: 10,
        color: isColorLinked
          ? (dataPoints[0]?.color || '#1E90FF')
          : (['#1E90FF', '#ff6b6b', '#4ecdc4', '#45b7d1', '#96ceb4'][i % 5] || '#1E90FF'),
      }));

      updateActiveDataset({
        name: data.datasetNames[0] || activeDataset?.name || "Dataset 1",
        dataPoints: points,
      });
    }
  };

  // ── Handlers (Step 2) ──
  const triggerCategoryChange = (category: ChartCategory) => {
    applyCategoryChange(category);
  }

  const triggerTypeChange = (v: string) => {
    applyTypeChange(v as SupportedChartType);
  }

  // Chart types that fundamentally cannot participate in mixed mode:
  // - coordinate charts (scatter, bubble): must remain uniform
  // - non-cartesian / radial / polar charts: pie, doughnut, radar, polarArea
  const MIXED_INCOMPATIBLE_TYPES = [
    'scatter', 'bubble',                         // coordinate charts - must remain uniform
    'pie', 'doughnut', 'pie3d', 'doughnut3d',    // radial / polar — no cartesian axis
    'radar', 'polarArea',                        // polar coordinate system
  ] as const;

  const isMixedModeDisabled = (
    activeDatasetType === 'grouped' &&
    (MIXED_INCOMPATIBLE_TYPES.includes(datasets[0]?.type as any) || chartCategory === 'coordinate')
  );

  const triggerModeChange = (mode: 'uniform' | 'mixed') => {
    if (uniformityMode === mode) return;
    // Block switching to mixed when the base chart type is incompatible or coordinate.
    if (mode === 'mixed' && isMixedModeDisabled) return;
    applyModeChange(mode);
  }

  const applyModeChange = (mode: 'uniform' | 'mixed') => {
    setUniformityMode(mode);
    setDatasets(prev => {
      const first = prev[0];
      if (!first) return prev;
      return prev.map((d, i) => {
        if (i === 0) return d;
        // In grouped mode, all datasets MUST match the first dataset's category
        const matchCategory = first.category;
        const targetType = mode === 'uniform' ? first.type : (d.category === matchCategory ? d.type : first.type);
        return {
          ...d,
          category: matchCategory,
          type: targetType,
          dataPoints: d.category === matchCategory ? d.dataPoints : getDefaultPoints(matchCategory, d.dataPoints.length || 4)
        };
      });
    });
  }

  const applyCategoryChange = (category: ChartCategory) => {
    let defaultType: SupportedChartType;
    if (category === 'coordinate') {
      defaultType = 'scatter';
    } else if (category === '3d') {
      defaultType = 'bar3d';
    } else if (category === 'more') {
      defaultType = 'gauge';
    } else {
      defaultType = 'bar';
    }

    // Coordinate charts do not support mixed mode; force uniformity to uniform
    if (category === 'coordinate') {
      setUniformityMode('uniform');
    }
    if (activeDatasetType === 'grouped') {
      // In grouped mode, every dataset in the chart MUST share the same category
      setDatasets(prev => prev.map(d => {
        const isCurrentCoord = d.category === 'coordinate';
        const isNextCoord = category === 'coordinate';
        const nextType = (isCurrentCoord === isNextCoord)
          ? (category === 'coordinate' ? (prev[0]?.type === 'bubble' ? 'bubble' : 'scatter') : d.type)
          : defaultType;

        return {
          ...d,
          category,
          type: nextType,
          dataPoints: (isCurrentCoord === isNextCoord)
            ? d.dataPoints
            : getDefaultPoints(category, d.dataPoints.length || 4)
        };
      }));
    } else {
      const isCurrentCoord = chartCategory === 'coordinate';
      const isNextCoord = category === 'coordinate';
      const newPoints = (isCurrentCoord === isNextCoord)
        ? dataPoints
        : getDefaultPoints(category, dataPoints.length || 4);

      updateActiveDataset({
        category,
        type: defaultType,
        dataPoints: newPoints
      });
    }
  }

  const applyTypeChange = (type: SupportedChartType) => {
    const isCoordType = type === 'scatter' || type === 'bubble';
    if (isCoordType && uniformityMode === 'mixed') {
      setUniformityMode('uniform');
    }

    if (type === 'timeline') {
      const sampleDates = ['2024-01-01', '2024-01-02', '2024-01-03', '2024-01-04', '2024-01-05', '2024-01-06', '2024-01-07', '2024-01-08'];
      const patchTimelinePoints = (pts: DataPoint[]) => pts.map((p, idx) => {
        const isExistingDate = typeof p.name === 'string' && !isNaN(Date.parse(p.name)) && Date.parse(p.name) > 0;
        return {
          ...p,
          name: isExistingDate ? p.name : (sampleDates[idx] || `2024-01-0${idx + 1}`),
          value: typeof p.value === 'number' && p.value > 0 ? p.value : [150, 155, 152, 160, 158][idx % 5],
        };
      });

      if ((uniformityMode === 'uniform' || isCoordType) && activeDatasetType === 'grouped') {
        setDatasets(prev => prev.map(d => ({ ...d, type, dataPoints: patchTimelinePoints(d.dataPoints) })));
      } else {
        updateActiveDataset({ type, dataPoints: patchTimelinePoints(dataPoints) });
      }
      return;
    }

    if ((uniformityMode === 'uniform' || isCoordType) && activeDatasetType === 'grouped') {
      setDatasets(prev => prev.map(d => ({ ...d, type })))
    } else {
      updateActiveDataset({ type })
    }
  }

  const handleRandomize = () => {
    const randomizedPoints = dataPoints.map(point => {
      if (chartCategory === 'coordinate') {
        const minX = isAutoRandom ? 0 : randomMin;
        const maxX = isAutoRandom ? 100 : randomMax;
        const minY = isAutoRandom ? 0 : randomMin;
        const maxY = isAutoRandom ? 100 : randomMax;
        return {
          ...point,
          x: Math.floor(Math.random() * (maxX - minX + 1)) + minX,
          y: Math.floor(Math.random() * (maxY - minY + 1)) + minY,
          r: Math.floor(Math.random() * 20) + 5,
        }
      } else {
        const min = isAutoRandom ? 10 : randomMin;
        const max = isAutoRandom ? 110 : randomMax;
        return {
          ...point,
          value: Math.floor(Math.random() * (max - min + 1)) + min,
        }
      }
    })
    updateActiveDataset({ dataPoints: randomizedPoints })
  }

  // ── Drag & Drop State for Slices ──
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null)
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null)
  const [dropPosition, setDropPosition] = useState<'top' | 'bottom' | null>(null)
  const [draggableIndex, setDraggableIndex] = useState<number | null>(null)

  const handleReorderPoint = (fromIndex: number, toIndex: number, position: 'top' | 'bottom') => {
    if (fromIndex === toIndex) return

    const reorder = <T,>(arr: T[], from: number, to: number, pos: 'top' | 'bottom'): T[] => {
      if (from === to) return arr
      const result = [...arr]
      const [removed] = result.splice(from, 1)
      let insertIndex = to
      if (from < to) {
        insertIndex = pos === 'top' ? to - 1 : to
      } else {
        insertIndex = pos === 'top' ? to : to + 1
      }
      insertIndex = Math.max(0, Math.min(result.length, insertIndex))
      result.splice(insertIndex, 0, removed)
      return result
    }

    if (activeDatasetType === 'grouped') {
      setDatasets(prev => prev.map(d => {
        const reorderedPoints = reorder(d.dataPoints, fromIndex, toIndex, position)
        let updatedOriginalStyle = d.originalStyle
        if (d.originalStyle) {
          updatedOriginalStyle = {
            ...d.originalStyle,
            ...(Array.isArray(d.originalStyle.pointImages) ? {
              pointImages: reorder(d.originalStyle.pointImages, fromIndex, toIndex, position)
            } : {}),
            ...(Array.isArray(d.originalStyle.pointImageConfig) ? {
              pointImageConfig: reorder(d.originalStyle.pointImageConfig, fromIndex, toIndex, position)
            } : {}),
            ...(Array.isArray(d.originalStyle.pointImageSearchQueries) ? {
              pointImageSearchQueries: reorder(d.originalStyle.pointImageSearchQueries, fromIndex, toIndex, position)
            } : {}),
            ...(Array.isArray(d.originalStyle.pointIds) ? {
              pointIds: reorder(d.originalStyle.pointIds, fromIndex, toIndex, position)
            } : {}),
            ...(Array.isArray(d.originalStyle.backgroundColor) ? {
              backgroundColor: reorder(d.originalStyle.backgroundColor, fromIndex, toIndex, position)
            } : {}),
            ...(Array.isArray(d.originalStyle.borderColor) ? {
              borderColor: reorder(d.originalStyle.borderColor, fromIndex, toIndex, position)
            } : {})
          }
        }
        return {
          ...d,
          dataPoints: reorderedPoints,
          originalStyle: updatedOriginalStyle
        }
      }))
    } else {
      const reorderedPoints = reorder(dataPoints, fromIndex, toIndex, position)
      let updatedOriginalStyle = activeDataset?.originalStyle
      if (activeDataset?.originalStyle) {
        updatedOriginalStyle = {
          ...activeDataset.originalStyle,
          ...(Array.isArray(activeDataset.originalStyle.pointImages) ? {
            pointImages: reorder(activeDataset.originalStyle.pointImages, fromIndex, toIndex, position)
          } : {}),
          ...(Array.isArray(activeDataset.originalStyle.pointImageConfig) ? {
            pointImageConfig: reorder(activeDataset.originalStyle.pointImageConfig, fromIndex, toIndex, position)
          } : {}),
          ...(Array.isArray(activeDataset.originalStyle.pointImageSearchQueries) ? {
            pointImageSearchQueries: reorder(activeDataset.originalStyle.pointImageSearchQueries, fromIndex, toIndex, position)
          } : {}),
          ...(Array.isArray(activeDataset.originalStyle.pointIds) ? {
            pointIds: reorder(activeDataset.originalStyle.pointIds, fromIndex, toIndex, position)
          } : {}),
          ...(Array.isArray(activeDataset.originalStyle.backgroundColor) ? {
            backgroundColor: reorder(activeDataset.originalStyle.backgroundColor, fromIndex, toIndex, position)
          } : {}),
          ...(Array.isArray(activeDataset.originalStyle.borderColor) ? {
            borderColor: reorder(activeDataset.originalStyle.borderColor, fromIndex, toIndex, position)
          } : {})
        }
      }
      updateActiveDataset({
        dataPoints: reorderedPoints,
        originalStyle: updatedOriginalStyle
      })
    }
  }

  const handleDragStart = (e: React.DragEvent, index: number) => {
    if (!canEditSlices) return
    setDraggedIndex(index)
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', index.toString())
  }

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>, index: number) => {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'

    if (draggedIndex === null || draggedIndex === index) {
      setDragOverIndex(null)
      setDropPosition(null)
      return
    }

    const rect = e.currentTarget.getBoundingClientRect()
    const offsetY = e.clientY - rect.top
    const isTopHalf = offsetY < rect.height / 2
    const pos = isTopHalf ? 'top' : 'bottom'

    setDragOverIndex(index)
    setDropPosition(pos)
  }

  const handleDrop = (e: React.DragEvent<HTMLDivElement>, targetIndex: number) => {
    e.preventDefault()
    if (draggedIndex === null || draggedIndex === targetIndex) {
      setDraggedIndex(null)
      setDragOverIndex(null)
      setDropPosition(null)
      setDraggableIndex(null)
      return
    }

    const pos = dropPosition || 'bottom'
    handleReorderPoint(draggedIndex, targetIndex, pos)

    setDraggedIndex(null)
    setDragOverIndex(null)
    setDropPosition(null)
    setDraggableIndex(null)
  }

  const handleDragEnd = () => {
    setDraggedIndex(null)
    setDragOverIndex(null)
    setDropPosition(null)
    setDraggableIndex(null)
  }

  const spliceOriginalStyleInsert = (originalStyle: any, type: SupportedChartType, insertIdx: number, color: string) => {
    if (!originalStyle) return originalStyle
    const insertAt = <T,>(arr: T[], value: T): T[] => {
      const next = [...arr]
      const bounded = Math.max(0, Math.min(next.length, insertIdx))
      next.splice(bounded, 0, value)
      return next
    }
    return {
      ...originalStyle,
      ...(Array.isArray(originalStyle.pointImages) ? {
        pointImages: insertAt(originalStyle.pointImages, null)
      } : {}),
      ...(Array.isArray(originalStyle.pointImageConfig) ? {
        pointImageConfig: insertAt(originalStyle.pointImageConfig, getDefaultImageConfig(type))
      } : {}),
      ...(Array.isArray(originalStyle.pointImageSearchQueries) ? {
        pointImageSearchQueries: insertAt(originalStyle.pointImageSearchQueries, '')
      } : {}),
      ...(Array.isArray(originalStyle.pointIds) ? {
        pointIds: insertAt(originalStyle.pointIds, generatePointId())
      } : {}),
      ...(Array.isArray(originalStyle.backgroundColor) ? {
        backgroundColor: insertAt(originalStyle.backgroundColor, color)
      } : {}),
      ...(Array.isArray(originalStyle.borderColor) ? {
        borderColor: insertAt(originalStyle.borderColor, darkenColor(color, 20))
      } : {}),
    }
  }

  const spliceOriginalStyleRemove = (originalStyle: any, removeIdx: number) => {
    if (!originalStyle) return originalStyle
    const without = <T,>(arr: T[]): T[] => arr.filter((_, i) => i !== removeIdx)
    return {
      ...originalStyle,
      ...(Array.isArray(originalStyle.pointImages) ? {
        pointImages: without(originalStyle.pointImages)
      } : {}),
      ...(Array.isArray(originalStyle.pointImageConfig) ? {
        pointImageConfig: without(originalStyle.pointImageConfig)
      } : {}),
      ...(Array.isArray(originalStyle.pointImageSearchQueries) ? {
        pointImageSearchQueries: without(originalStyle.pointImageSearchQueries)
      } : {}),
      ...(Array.isArray(originalStyle.pointIds) ? {
        pointIds: without(originalStyle.pointIds)
      } : {}),
      ...(Array.isArray(originalStyle.backgroundColor) ? {
        backgroundColor: without(originalStyle.backgroundColor)
      } : {}),
      ...(Array.isArray(originalStyle.borderColor) ? {
        borderColor: without(originalStyle.borderColor)
      } : {}),
    }
  }

  const handleAddPoint = (insertAtIndex?: number) => {
    const targetIdx = insertAtIndex !== undefined ? insertAtIndex : dataPoints.length
    const newPoint: DataPoint = {
      id: `pt-new-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: `${chartCategory === 'coordinate' ? 'Point' : 'Slice'} ${dataPoints.length + 1}`,
      value: 0,
      x: targetIdx * 10,
      y: 0,
      r: 10,
      color: ['#1E90FF', '#ff6b6b', '#4ecdc4', '#45b7d1', '#96ceb4'][dataPoints.length % 5],
    }

    if (activeDatasetType === 'grouped') {
      setDatasets(prev => prev.map(d => {
        const linkedColor = isColorLinked && d.dataPoints.length > 0 ? d.dataPoints[0].color : newPoint.color
        const updatedPoints = [...d.dataPoints]
        const insertIdx = insertAtIndex !== undefined && insertAtIndex >= 0 && insertAtIndex <= updatedPoints.length
          ? insertAtIndex
          : updatedPoints.length
        updatedPoints.splice(insertIdx, 0, { ...newPoint, color: linkedColor })
        return {
          ...d,
          dataPoints: updatedPoints,
          originalStyle: spliceOriginalStyleInsert(d.originalStyle, d.type, insertIdx, linkedColor),
        }
      }))
    } else {
      const linkedColor = isColorLinked && dataPoints.length > 0 ? dataPoints[0].color : newPoint.color
      const updatedPoints = [...dataPoints]
      const insertIdx = insertAtIndex !== undefined && insertAtIndex >= 0 && insertAtIndex <= updatedPoints.length
        ? insertAtIndex
        : updatedPoints.length
      updatedPoints.splice(insertIdx, 0, { ...newPoint, color: linkedColor })
      updateActiveDataset({
        dataPoints: updatedPoints,
        originalStyle: spliceOriginalStyleInsert(activeDataset?.originalStyle, chartType, insertIdx, linkedColor),
      })
    }
  }

  const handleRemovePoint = (index: number) => {
    if (dataPoints.length > 1) {
      if (activeDatasetType === 'grouped') {
        setDatasets(prev => prev.map(d => ({
          ...d,
          dataPoints: d.dataPoints.filter((_, i) => i !== index),
          originalStyle: spliceOriginalStyleRemove(d.originalStyle, index),
        })))
      } else {
        updateActiveDataset({
          dataPoints: dataPoints.filter((_, i) => i !== index),
          originalStyle: spliceOriginalStyleRemove(activeDataset?.originalStyle, index),
        })
      }
    }
  }

  const handleUpdatePoint = (index: number, field: keyof DataPoint, value: string | number) => {
    if (activeDatasetType === 'grouped' && field === 'name') {
      setDatasets(prev => prev.map(d => {
        const updated = [...d.dataPoints]
        if (updated[index]) {
          updated[index] = { ...updated[index], name: value as string }
        }
        return { ...d, dataPoints: updated }
      }))
    } else {
      let updated = [...dataPoints]
      if (field === 'color' && isColorLinked) {
        updated = updated.map(p => ({ ...p, color: value as string }))
      } else {
        updated[index] = { ...updated[index], [field]: value }
      }
      updateActiveDataset({ dataPoints: updated })
    }
  }

  const removeDataset = (id: string) => {
    const index = datasets.findIndex(d => d.id === id);
    if (index === -1) return;
    // In grouped mode the first 2 datasets are protected and cannot be deleted
    if (activeDatasetType === 'grouped' && index < 2) return;
    if (datasets.length <= 1) return;

    const newDatasets = datasets.filter(d => d.id !== id);
    setDatasets(newDatasets);

    if (activeDatasetId === id) {
      setActiveDatasetId(newDatasets[Math.max(0, index - 1)].id);
    }
  }

  const availableChartTypes = useMemo(() => {
    if (activeDatasetType === 'single') {
      if (chartCategory === 'coordinate') {
        return coordinateChartTypes;
      }
      if (chartCategory === '3d') {
        return (CATEGORIZED_CHART_TYPES.find(c => c.id === '3d')?.charts || []) as { value: SupportedChartType; label: string }[];
      }
      if (chartCategory === 'more') {
        return (CATEGORIZED_CHART_TYPES.find(c => c.id === 'more')?.charts || []) as { value: SupportedChartType; label: string }[];
      }
      return (CATEGORIZED_CHART_TYPES.find(c => c.id === 'categorical')?.charts || []) as { value: SupportedChartType; label: string }[];
    }

    const baseTypes = chartCategory === 'coordinate' ? coordinateChartTypes : categoricalChartTypes;
    if (activeDatasetType !== 'grouped') return baseTypes;

    if (uniformityMode === 'mixed' && datasets.length > 0) {
      const firstType = datasets[0].type;
      const firstCategory = datasets[0].category;

      if (firstCategory === 'coordinate') {
        return coordinateChartTypes;
      }

      if (['bar', 'line', 'area'].includes(firstType)) {
        return baseTypes.filter(type => ['bar', 'line', 'area'].includes(type.value as string));
      }

      if (firstType === 'horizontalBar') {
        return baseTypes.filter(type => ['horizontalBar', 'line', 'area'].includes(type.value as string));
      }

      if (firstType === 'horizontalBar3d') {
        return baseTypes.filter(type => type.value === 'horizontalBar3d');
      }

      if (firstType === 'bar3d') {
        return baseTypes.filter(type => type.value === 'bar3d');
      }

      return baseTypes.filter(type =>
        !['pie', 'doughnut', 'pie3d', 'doughnut3d', 'bar3d', 'horizontalBar3d', 'stackedBar'].includes(type.value as string)
      );
    }

    return baseTypes;
  }, [chartCategory, activeDatasetType, uniformityMode, datasets[0]?.type, datasets[0]?.category, datasets.length > 0]);

  const handleConfirm = () => {
    const dims = { width: widthPx, height: heightPx, isResponsive }

    if (isCustom && step === 2) {
      const builtDatasets: ExtendedChartDataset[] = datasets.map(ds => {
        const colors = ds.dataPoints.map(p => p.color)
        let data: any[]

        // If uniformity is 'uniform', force the first dataset's type onto all
        const actualType = (uniformityMode === 'uniform' && activeDatasetType === 'grouped')
          ? datasets[0].type
          : ds.type

        if (actualType === 'scatter') {
          data = ds.dataPoints.map(p => ({ x: p.x, y: p.y }))
        } else if (actualType === 'bubble') {
          data = ds.dataPoints.map(p => ({ x: p.x, y: p.y, r: p.r }))
        } else {
          data = ds.dataPoints.map(p => p.value)
        }

        const timelineBaseColor = typeof colors[0] === 'string' ? colors[0] : '#2563eb';
        const finalColors = actualType === 'timeline'
          ? timelineBaseColor
          : (activeDatasetType === 'grouped' && actualType === 'area')
            ? colors.map(c => typeof c === 'string' ? applyOpacityToColor(c, 50) : c)
            : colors

        const originalColors = ds.originalStyle?.backgroundColor;
        const colorsChanged = Array.isArray(originalColors)
          ? (originalColors.length !== colors.length || originalColors.some((c: any, idx: number) => c !== colors[idx]))
          : originalColors !== colors[0];

        const borderColors = actualType === 'timeline'
          ? timelineBaseColor
          : (!colorsChanged && ds.originalStyle?.borderColor && Array.isArray(ds.originalStyle.borderColor) && ds.originalStyle.borderColor.length === colors.length)
            ? ds.originalStyle.borderColor
            : (!colorsChanged && typeof ds.originalStyle?.borderColor === 'string')
              ? ds.originalStyle.borderColor
              : colors.map(c => darkenColor(c, 20));

        if (ds.originalStyle) {
          const originalPointImages = Array.isArray(ds.originalStyle.pointImages) ? ds.originalStyle.pointImages : [];
          const originalPointConfig = Array.isArray(ds.originalStyle.pointImageConfig) ? ds.originalStyle.pointImageConfig : [];
          const originalQueries = Array.isArray(ds.originalStyle.pointImageSearchQueries) ? ds.originalStyle.pointImageSearchQueries : null;
          const originalPointIds = Array.isArray(ds.originalStyle.pointIds) ? ds.originalStyle.pointIds : null;

          // Resize point images, configs, queries, and pointIds to match new dataPoints length
          const resizedPointImages = ds.dataPoints.map((_, i) =>
            originalPointImages[i] !== undefined ? originalPointImages[i] : null
          );
          const resizedPointConfig = ds.dataPoints.map((_, i) =>
            originalPointConfig[i] || getDefaultImageConfig(actualType)
          );
          const resizedQueries = originalQueries
            ? ds.dataPoints.map((_, i) => originalQueries[i] ?? '')
            : undefined;
          const resizedPointIds = originalPointIds
            ? ds.dataPoints.map((_, i) => originalPointIds[i] || generatePointId())
            : undefined;

          const isEligible = Y_AXIS_ELIGIBLE_CHART_TYPES.includes(actualType as any);

          return {
            ...ds.originalStyle,
            label: ds.name,
            data,
            backgroundColor: finalColors,
            borderColor: borderColors,
            fill: actualType === 'timeline' ? false : (actualType === 'area' ? true : ds.originalStyle.fill),
            sliceLabels: ds.dataPoints.map(p => p.name),
            chartType: actualType,
            mode: activeDatasetType,
            pointImages: resizedPointImages,
            pointImageConfig: resizedPointConfig,
            ...(resizedQueries ? { pointImageSearchQueries: resizedQueries } : {}),
            ...(resizedPointIds ? { pointIds: resizedPointIds } : {}),
            ...(isEligible && ds.yAxisID === 'y1' ? { yAxisID: 'y1' } : { yAxisID: undefined }),
          };
        }

        const isEligible = Y_AXIS_ELIGIBLE_CHART_TYPES.includes(actualType as any);
        const defaultPointConfig = ds.dataPoints.map(() => getDefaultImageConfig(actualType));
        return {
          label: ds.name,
          data,
          backgroundColor: finalColors,
          borderColor: borderColors,
          borderWidth: 2,
          pointRadius: actualType === 'timeline' ? 0 : 5,
          tension: actualType === 'timeline' ? 0.15 : 0,
          fill: actualType === 'area',
          pointImages: Array(ds.dataPoints.length).fill(null),
          pointImageConfig: defaultPointConfig,
          mode: activeDatasetType,
          sliceLabels: ds.dataPoints.map(p => p.name),
          chartType: actualType,
          ...(isEligible && ds.yAxisID === 'y1' ? { yAxisID: 'y1' } : {}),
        };
      })

      // The chartType parameter passed out will be the first dataset's type
      onConfirm(dims, builtDatasets, datasets[0].type, uniformityMode, groupName, activeDatasetType)
    } else if (!isCustom) {
      onConfirm(dims, undefined, datasets[0]?.type, uniformityMode, groupName, activeDatasetType)
    }
  }

  // ── Rendering ──
  return (
    <>
      <Dialog open={open} onOpenChange={(isOpen) => { if (!isOpen) onClose() }}>
        <DialogContent
          disableAnimation={true}
          onOpenAutoFocus={(e) => e.preventDefault()}
          overlayClassName={isPasteOpen ? "!hidden opacity-0 pointer-events-none" : undefined}
          className={`w-[96vw] sm:w-full max-h-[90dvh] flex flex-col overflow-hidden p-0 gap-0 ${
            step === 2
              ? 'h-[min(740px,92vh)] max-w-[920px]'
              : isCustom
                ? (hideDimensions ? 'h-auto max-w-[820px]' : 'h-auto max-w-[760px]')
                : 'h-[min(740px,92vh)] max-w-[820px]'
          } ${isPasteOpen ? '!hidden invisible opacity-0 pointer-events-none' : ''}`}
        >

        {/* ── Header ── */}
        <DialogHeader className={`px-4 sm:px-6 pt-3.5 sm:pt-4 pb-3 flex-shrink-0 border-b border-gray-100 bg-white`}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-4">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-4 w-full">
              <div className="flex items-center gap-2.5 sm:gap-3">
                {step === 2 && !hideBackButton && (
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => {
                      setStep1CategoryId(getCategoryIdForChartType(datasets[0]?.type || 'bar'))
                      setStep(1)
                    }}
                    className="h-8 w-8 -ml-1 text-gray-500 hover:text-gray-900 bg-gray-50 hover:bg-gray-100 rounded-full transition-colors flex-shrink-0"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                )}
                <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
                  <div className="p-1.5 bg-blue-50 text-blue-600 rounded-lg shadow-sm border border-blue-100/50 flex-shrink-0">
                    <TableProperties className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <DialogTitle className="text-base sm:text-lg font-bold text-gray-900 tracking-tight truncate">
                      {step === 1 ? (title === "Set Up Chart Dimensions" ? "Choose Chart & Dimensions" : title) : (step2Title || "Initialize")}
                    </DialogTitle>
                    {step === 1 && (
                      <DialogDescription className="text-[11px] sm:text-xs text-gray-500 truncate mt-0.5">
                        {hideDimensions
                          ? "Pick single or grouped mode, choose your chart type, then click Next to edit data."
                          : isCustom
                            ? "Pick single or grouped mode and set canvas size."
                            : "Pick single or grouped series, choose chart type, and set canvas size."}
                      </DialogDescription>
                    )}
                  </div>
                </div>
              </div>

              {step === 2 && (
                <>
                  <div className="hidden sm:block h-6 w-px bg-gray-200 mx-1 flex-shrink-0" />
                  <div className="flex items-center h-8 border border-gray-200 rounded-lg shadow-sm overflow-hidden focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-100/50 transition-all bg-white w-full sm:w-auto">
                    <div className="flex items-center justify-center h-full px-2 sm:px-2.5 bg-gray-100 border-r border-gray-200 flex-shrink-0">
                      <Label className="text-[10px] font-bold text-gray-500 uppercase tracking-wider whitespace-nowrap m-0 cursor-default">
                        {activeDatasetType === 'grouped' ? 'Group Name' : 'Chart Name'}
                      </Label>
                    </div>
                    <div className="relative flex items-center flex-1">
                      <Input
                        type="text"
                        value={groupName}
                        onChange={(e) => setGroupName(e.target.value)}
                        className="h-full w-full sm:w-[220px] md:w-[300px] border-none focus-visible:ring-0 focus-visible:ring-offset-0 pl-2.5 pr-8 text-sm font-semibold text-gray-800 shadow-none bg-white rounded-none"
                        placeholder={activeDatasetType === 'grouped' ? 'Enter group name' : 'Enter chart name'}
                      />
                      <Pencil className="absolute right-2.5 h-3.5 w-3.5 text-gray-400 pointer-events-none" />
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </DialogHeader>

        {/* ── Step 1: Chart Mode, Type & Dimensions ── */}
        {step === 1 && (
          <>
            <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-5 py-3.5 space-y-3 bg-gray-50/40">
              {canChooseMode && (
                <div className="flex flex-wrap items-center justify-between gap-2.5 bg-white border border-gray-200 rounded-xl px-3.5 py-2.5 shadow-sm">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="text-[11px] font-bold text-gray-500 uppercase tracking-wider whitespace-nowrap">
                      Chart Mode
                    </span>
                    <ChartModeToggle
                      value={activeDatasetType}
                      onChange={handleModeSwitch}
                    />
                  </div>
                  <span className="text-[11px] text-gray-500">
                    {activeDatasetType === 'grouped'
                      ? `${datasets.length} datasets · compares series side-by-side`
                      : 'Single series · supports all chart types'}
                  </span>
                </div>
              )}

              {(!isCustom || hideDimensions) && (
                <ChartTypeSelectorCard
                  selectedChartType={datasets[0]?.type || 'bar'}
                  activeCategoryId={step1CategoryId}
                  onCategoryChange={setStep1CategoryId}
                  onSelectChartType={handleStep1SelectChartType}
                  allowedCategoryIds={activeDatasetType === 'grouped' ? ['categorical', 'coordination'] : undefined}
                  title="Chart Type"
                />
              )}

              {hideDimensions && (
                <div className="flex flex-wrap items-center gap-2.5 bg-white border border-gray-200 rounded-xl px-3.5 py-2.5 shadow-sm">
                  <Label className="text-[11px] font-bold text-gray-500 uppercase tracking-wider whitespace-nowrap">
                    {activeDatasetType === 'grouped' ? 'Group Name' : 'Chart Name'}
                  </Label>
                  <div className="relative flex-1 min-w-[200px]">
                    <Input
                      type="text"
                      value={groupName}
                      onChange={(e) => setGroupName(e.target.value)}
                      placeholder={activeDatasetType === 'grouped' ? 'Enter group name...' : 'Enter chart title...'}
                      className="h-8 pr-8 text-xs font-semibold text-gray-800 bg-slate-50/70 border-slate-200"
                    />
                    <Pencil className="absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400 pointer-events-none" />
                  </div>
                </div>
              )}

              {!hideDimensions && (
                <CanvasDimensionsPicker
                  widthPx={widthPx}
                  heightPx={heightPx}
                  unit={unit}
                  widthInput={widthInput}
                  heightInput={heightInput}
                  isResponsive={isResponsive}
                  onSelectPreset={handleSelectPreset}
                  onToggleResponsive={() => setIsResponsive(prev => !prev)}
                  onUnitChange={handleUnitChange}
                  onWidthChange={handleWidthChange}
                  onWidthBlur={handleWidthBlur}
                  onHeightChange={handleHeightChange}
                  onHeightBlur={handleHeightBlur}
                  onSwapDimensions={handleSwapDimensions}
                />
              )}
            </div>

            <div className="px-4 sm:px-6 py-3 bg-gray-50/90 border-t border-gray-100 flex items-center justify-between gap-2 flex-shrink-0">
              <Button variant="outline" onClick={onClose} className="h-9 text-xs sm:text-sm font-medium">
                Cancel
              </Button>
              <Button
                onClick={() => {
                  if (isCustom) setStep(2)
                  else handleConfirm()
                }}
                className="h-9 px-5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white text-xs sm:text-sm font-semibold shadow-sm hover:shadow transition-all"
              >
                {isCustom ? (step1ConfirmText || "Next") : (confirmButtonText || "Create Chart")}
              </Button>
            </div>
          </>
        )}

        {/* ── Step 2: Data Entry ── */}
        {step === 2 && (
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            {/* Header Configuration */}
            <div className="px-4 py-2.5 bg-white border-b border-gray-100 flex-shrink-0">
              <div className={cn("grid gap-2.5 items-start", activeDatasetType === 'grouped'
                ? (isYAxisEligible
                  ? "grid-cols-1 sm:grid-cols-2 md:grid-cols-5"
                  : "grid-cols-1 sm:grid-cols-2 md:grid-cols-4")
                : "grid-cols-1 sm:grid-cols-3")}>
                <div className="w-full">
                  <Label className="text-xs font-medium text-gray-600 h-4 flex items-center mb-1.5 leading-none">Dataset Name</Label>
                  <Input
                    value={datasetName}
                    onChange={e => updateActiveDataset({ name: e.target.value })}
                    className="h-8 text-sm border-gray-200 bg-white shadow-sm hover:border-blue-300 focus-visible:ring-2 focus-visible:ring-blue-100 transition-all font-medium text-gray-700"
                    placeholder="e.g. Q1 Sales"
                  />
                </div>
                <div className="w-full">
                  <Label className="text-xs font-medium text-gray-600 h-4 flex items-center mb-1.5 leading-none">Category</Label>
                  {(() => {
                    const isCategoryDisabled = activeDatasetType === 'grouped' && datasets.length > 0 && activeDatasetId !== datasets[0].id;
                    const selectEl = (
                      <Select
                        value={chartCategory}
                        onValueChange={(v) => triggerCategoryChange(v as ChartCategory)}
                        disabled={isCategoryDisabled}
                      >
                        <SelectTrigger className="h-8 text-sm border-gray-200 bg-white shadow-sm hover:border-blue-300 focus:ring-2 focus:ring-blue-100 transition-all font-medium text-gray-700 disabled:opacity-50 disabled:cursor-not-allowed">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {activeDatasetType === 'single' ? (
                            <>
                              <SelectItem value="categorical">Categorical Chart</SelectItem>
                              <SelectItem value="coordinate">Coordinate Chart</SelectItem>
                              <SelectItem value="3d">3D Chart</SelectItem>
                              <SelectItem value="more">More</SelectItem>
                            </>
                          ) : (
                            <>
                              <SelectItem value="categorical">Categorical Chart</SelectItem>
                              <SelectItem value="coordinate">Coordinate Chart</SelectItem>
                            </>
                          )}
                        </SelectContent>
                      </Select>
                    );

                    if (!isCategoryDisabled) return selectEl;

                    return (
                      <TooltipProvider>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <div className="cursor-not-allowed">
                              <div className="pointer-events-none">
                                {selectEl}
                              </div>
                            </div>
                          </TooltipTrigger>
                          <TooltipContent side="top" sideOffset={5} className="bg-slate-800 text-white border-slate-700 shadow-xl px-3 py-2 z-[150]">
                            <p className="text-xs font-medium text-center">To change category, please use the first dataset tab.</p>
                          </TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                    );
                  })()}
                </div>
                <div className="w-full">
                  <Label className="text-xs font-medium text-gray-600 h-4 flex items-center mb-1.5 leading-none">Chart Type</Label>
                  {(() => {
                    const isTypeDisabled = uniformityMode === 'uniform' && activeDatasetType === 'grouped' && datasets.length > 0 && activeDatasetId !== datasets[0].id;
                    const selectEl = (
                      <Select
                        value={chartType}
                        onValueChange={triggerTypeChange}
                        disabled={isTypeDisabled}
                      >
                        <SelectTrigger className="h-8 text-sm border-gray-200 bg-white shadow-sm hover:border-blue-300 focus:ring-2 focus:ring-blue-100 transition-all font-medium text-gray-700 disabled:opacity-50 disabled:cursor-not-allowed">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {availableChartTypes.map((type) => (
                            <SelectItem key={type.value} value={type.value}>{type.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    );

                    if (!isTypeDisabled) return selectEl;

                    return (
                      <TooltipProvider>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <div className="cursor-not-allowed">
                              <div className="pointer-events-none">
                                {selectEl}
                              </div>
                            </div>
                          </TooltipTrigger>
                          <TooltipContent side="top" sideOffset={5} className="bg-slate-800 text-white border-slate-700 shadow-xl px-3 py-2 z-[150] max-w-[200px]">
                            <p className="text-xs font-medium text-center">To change chart type, please use the first dataset tab or switch Group Mode to Mixed.</p>
                          </TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                    );
                  })()}
                </div>

                {/* Axis Assignment: Left Y / Right Y (Grouped mode + vertical bar, line, area, scatter, bubble, 3d bar only) */}
                {activeDatasetType === 'grouped' && isYAxisEligible && (
                  <div className="w-full">
                    <div className="h-4 flex items-center gap-1 mb-1.5">
                      <Label className="text-xs font-medium text-gray-600 leading-none">Y Axis</Label>
                      <Popover>
                        <PopoverTrigger asChild>
                          <button
                            type="button"
                            className="inline-flex items-center justify-center p-0.5 text-blue-500 hover:text-blue-600 rounded transition-colors focus:outline-none"
                            title="Y-Axis Information"
                          >
                            <Info className="h-3.5 w-3.5 cursor-pointer" />
                          </button>
                        </PopoverTrigger>
                        <PopoverContent
                          side="top"
                          sideOffset={10}
                          className="bg-slate-800 text-white border-slate-700 shadow-2xl p-3 rounded-lg z-[200] w-[280px]"
                        >
                          <div className="space-y-2.5 text-xs">
                            <div className="font-semibold text-white border-b border-white/10 pb-1.5 flex items-center gap-1.5">
                              <span>Y-Axis Scale Assignment</span>
                            </div>
                            <div className="space-y-2 leading-relaxed">
                              <div className="bg-slate-700/60 p-2 rounded border border-white/5">
                                <span className="font-bold text-blue-400 block mb-0.5">Left Y (Primary / Normal)</span>
                                <span className="text-gray-300 text-[11px] block">
                                  Standard vertical axis on the left. Use for normal charts where all datasets share the same scale or unit (e.g. all in dollars $).
                                </span>
                              </div>
                              <div className="bg-slate-700/60 p-2 rounded border border-white/5">
                                <span className="font-bold text-purple-400 block mb-0.5">Right Y (Secondary / Dual-Axis)</span>
                                <span className="text-gray-300 text-[11px] block">
                                  Secondary axis on the right for two-axis charts. Use when comparing datasets with different units or scales (e.g. Sales in $ on the left vs. Margin or Growth in % on the right).
                                </span>
                              </div>
                            </div>
                          </div>
                        </PopoverContent>
                      </Popover>
                    </div>
                    {(() => {
                      const isFirstDataset = datasets.length > 0 && activeDatasetId === datasets[0].id;
                      const selectEl = (
                        <Select
                          value={activeDataset?.yAxisID || 'y'}
                          onValueChange={(v) => updateActiveDataset({ yAxisID: v as 'y' | 'y1' })}
                          disabled={isFirstDataset}
                        >
                          <SelectTrigger className={cn(
                            "h-8 text-sm border-gray-200 bg-white shadow-sm hover:border-blue-300 focus:ring-2 focus:ring-blue-100 transition-all font-medium disabled:opacity-50 disabled:cursor-not-allowed",
                            activeDataset?.yAxisID === 'y1' ? "text-purple-700 border-purple-200" : "text-gray-700"
                          )}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="y">Left Y (Primary)</SelectItem>
                            <SelectItem value="y1">Right Y (Secondary)</SelectItem>
                          </SelectContent>
                        </Select>
                      );

                      if (!isFirstDataset) return selectEl;

                      return (
                        <TooltipProvider>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <div className="cursor-not-allowed">
                                <div className="pointer-events-none">
                                  {selectEl}
                                </div>
                              </div>
                            </TooltipTrigger>
                            <TooltipContent side="top" sideOffset={5} className="bg-slate-800 text-white border-slate-700 shadow-xl px-3 py-2 z-[150] max-w-[200px]">
                              <p className="text-xs font-medium text-center">The first dataset anchors the primary Left Y-Axis and cannot be reassigned.</p>
                            </TooltipContent>
                          </Tooltip>
                        </TooltipProvider>
                      );
                    })()}
                  </div>
                )}

                {/* Group Mode (if applicable) seamlessly fits into the same row */}
                {activeDatasetType === 'grouped' && (
                  <div className="w-full">
                    <div className="h-4 flex items-center gap-1 mb-1.5">
                      <Label className="text-xs font-medium text-gray-600 leading-none">Group Mode</Label>
                      <Popover>
                        <PopoverTrigger asChild>
                          <button type="button" className="inline-flex items-center justify-center p-0.5 text-blue-500 hover:text-blue-600 rounded transition-colors focus:outline-none">
                            <Info className="h-3.5 w-3.5 cursor-pointer" />
                          </button>
                        </PopoverTrigger>
                        <PopoverContent side="top" sideOffset={10} className="bg-slate-800 text-white border-slate-700 shadow-2xl p-0 overflow-hidden z-[200] w-[300px]">
                          <Carousel className="w-full">
                            <CarouselContent>
                              <CarouselItem>
                                <div className="flex flex-col">
                                  <div className="bg-white p-2">
                                    <div className="text-[9px] font-bold text-gray-400 uppercase tracking-wider mb-1">Example: Uniform Mode</div>
                                    <img
                                      src="/uniform-preview.png"
                                      alt="Uniform Mode"
                                      className="w-full h-auto rounded border border-gray-100 shadow-sm"
                                    />
                                  </div>
                                  <div className="p-3 border-t border-white/10 bg-slate-800/50">
                                    <p className="text-[11px] leading-relaxed text-gray-300">
                                      <span className="text-blue-400 font-bold">Uniform Mode</span>: All datasets share the same category and chart type. Best for direct comparisons.
                                    </p>
                                  </div>
                                </div>
                              </CarouselItem>
                              <CarouselItem>
                                <div className="flex flex-col h-full">
                                  <div className="bg-white p-2">
                                    <div className="text-[9px] font-bold text-gray-400 uppercase tracking-wider mb-1">Example: Mixed Mode</div>
                                    <img
                                      src="/mixed-preview.png"
                                      alt="Mixed Mode"
                                      className="w-full h-auto rounded border border-gray-100 shadow-sm"
                                    />
                                  </div>
                                  <div className="p-3 border-t border-white/10 bg-slate-800/50 h-full">
                                    <p className="text-[11px] leading-relaxed text-gray-300">
                                      <span className="text-pink-400 font-bold">Mixed Mode</span>: Each dataset has its own chart type and category. Ideal for combo charts.
                                    </p>
                                  </div>
                                </div>
                              </CarouselItem>
                            </CarouselContent>
                            <div className="absolute bottom-12 right-4 flex gap-1 z-20">
                              <CarouselPrevious className="static translate-y-0 h-6 w-6 bg-slate-700 border-slate-600 hover:bg-slate-600 text-white" />
                              <CarouselNext className="static translate-y-0 h-6 w-6 bg-slate-700 border-slate-600 hover:bg-slate-600 text-white" />
                            </div>
                          </Carousel>
                        </PopoverContent>
                      </Popover>
                    </div>
                    <div className="flex bg-gray-100/90 border border-gray-200/80 p-0.5 rounded-lg h-8 shadow-xs">
                      <button
                        onClick={() => triggerModeChange('uniform')}
                        className={cn(
                          "flex-1 flex items-center justify-center gap-1 sm:gap-1.5 rounded-md text-[11px] sm:text-xs font-semibold transition-all px-1.5",
                          uniformityMode === 'uniform' ? "bg-white shadow-xs text-blue-700" : "text-gray-500 hover:text-gray-700"
                        )}
                      >
                        <Settings2 className="h-3.5 w-3.5" /> Uniform
                      </button>
                      {isMixedModeDisabled ? (
                        <TooltipProvider>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span className="flex-1 cursor-not-allowed">
                                <button
                                  disabled
                                  className="w-full h-full flex items-center justify-center gap-1 sm:gap-1.5 rounded-md text-[11px] sm:text-xs font-medium text-gray-300 cursor-not-allowed opacity-50 px-1.5"
                                >
                                  <TableProperties className="h-3.5 w-3.5" /> Mixed
                                </button>
                              </span>
                            </TooltipTrigger>
                            <TooltipContent side="top" sideOffset={6} className="bg-slate-800 text-white border-slate-700 shadow-xl px-3 py-2 z-[200] max-w-[200px]">
                              <p className="text-xs font-medium text-center">
                                {chartCategory === 'coordinate'
                                  ? "Mixed mode is not available for coordinate charts. Scatter and Bubble datasets must remain uniform."
                                  : "Mixed mode is not available for this chart type. Switch to a cartesian type (e.g. Bar, Line) first."}
                              </p>
                            </TooltipContent>
                          </Tooltip>
                        </TooltipProvider>
                      ) : (
                        <button
                          onClick={() => triggerModeChange('mixed')}
                          className={cn(
                            "flex-1 flex items-center justify-center gap-1 sm:gap-1.5 rounded-md text-[11px] sm:text-xs font-semibold transition-all px-1.5",
                            uniformityMode === 'mixed' ? "bg-white shadow-xs text-purple-700" : "text-gray-500 hover:text-gray-700"
                          )}
                        >
                          <TableProperties className="h-3.5 w-3.5" /> Mixed
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>


            {/* Dataset Tabs (for Grouped Mode) */}
            {activeDatasetType === 'grouped' && (
              <div className="flex items-center px-4 pt-1 bg-white border-b border-gray-100 overflow-x-auto no-scrollbar gap-1 flex-shrink-0">
                {datasets.map((ds, index) => {
                  // In grouped mode the first 2 datasets are default/protected — no delete button
                  const isDeletable = activeDatasetType === 'grouped' ? index > 1 : index > 0;
                  return (
                    <div key={ds.id} className="relative group flex items-center">
                      <button
                        onClick={() => setActiveDatasetId(ds.id)}
                        className={`py-2 text-xs font-medium border-b-2 transition-colors whitespace-nowrap pl-4 ${isDeletable ? 'pr-8' : 'pr-4'} ${activeDatasetId === ds.id
                          ? 'border-blue-600 text-blue-700 bg-blue-50/50 rounded-t-sm'
                          : 'border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-50 hover:border-gray-200'
                          }`}
                      >
                        {ds.name}
                        {isYAxisEligible && ds.yAxisID === 'y1' && (
                          <span className="ml-1.5 text-[9px] px-1 py-0.5 rounded bg-purple-100 text-purple-700 font-bold leading-none">R</span>
                        )}
                      </button>
                      {isDeletable && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation()
                            removeDataset(ds.id)
                          }}
                          className={`absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-full text-gray-400 hover:text-red-500 hover:bg-red-50 opacity-0 group-hover:opacity-100 transition-opacity ${activeDatasetId === ds.id ? 'opacity-100' : ''
                            }`}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  );
                })}
                <button
                  onClick={() => {
                    const newId = crypto.randomUUID()
                    const first = datasets[0]
                    const category = first?.category || 'categorical'
                    const type = uniformityMode === 'uniform' ? first.type : first.type
                    
                    setDatasets(prev => {
                      const baseColor = ['#1E90FF', '#ff6b6b', '#4ecdc4', '#45b7d1', '#96ceb4'][prev.length % 5] || '#1E90FF';
                      const synchronizedPoints = category === 'coordinate'
                        ? getDefaultPoints('coordinate', first.dataPoints.length || 4, isColorLinked ? baseColor : undefined)
                        : first.dataPoints.map((point, index) => ({
                            name: point.name, // Inherit same labels for consistency
                            value: [10, 20, 15, 25, 30][index % 5] || 10,
                            x: index * 10,
                            y: (index + 1) * 10,
                            r: 10,
                            color: isColorLinked 
                               ? baseColor 
                               : ['#1E90FF', '#ff6b6b', '#4ecdc4', '#45b7d1', '#96ceb4'][index % 5] || '#1E90FF',
                          }));
                      
                      return [...prev, {
                        id: newId,
                        name: `Dataset ${prev.length + 1}`,
                        category,
                        type,
                        dataPoints: synchronizedPoints,
                        yAxisID: 'y' as const,
                      }];
                    });
                    setActiveDatasetId(newId)
                  }}
                  className="px-3 py-2 text-xs font-medium text-gray-500 hover:text-blue-600 hover:bg-blue-50 transition-colors border-b-2 border-transparent flex items-center gap-1 whitespace-nowrap rounded-t-sm"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Dataset
                </button>
              </div>
            )}

            {/* Data Grid Scroll Container */}
            <div className="flex-1 min-h-0 flex flex-col overflow-x-auto">
              <div className="min-w-[500px] sm:min-w-0 flex-1 flex flex-col min-h-0">
                {/* Data Grid Header */}
                <div className="flex items-center gap-1.5 px-2 py-1.5 bg-gray-50 border-b border-gray-100 text-[10px] font-semibold text-gray-500 uppercase tracking-wider mx-1 flex-shrink-0">
              <div className="w-5 flex-shrink-0" />
              <div className="grid grid-cols-12 gap-2 flex-1 items-center">
                {chartCategory === 'coordinate' ? (
                  <>
                    <div className="col-span-3">Label</div>
                    <div className="col-span-2">X</div>
                    <div className="col-span-2">Y</div>
                    {isBubbleChart ? (
                      <>
                        <div className="col-span-2 text-center">Radius</div>
                        <div className="col-span-2 flex items-center justify-center gap-1">
                          Color
                          <TooltipProvider>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <button onClick={toggleColorLinked} className={`p-0.5 rounded-sm transition-colors ${isColorLinked ? 'bg-blue-100 text-blue-600 shadow-sm' : 'hover:bg-gray-200 text-gray-400'}`}>
                                  {isColorLinked ? <Link className="h-3 w-3" /> : <Unlink className="h-3 w-3" />}
                                </button>
                              </TooltipTrigger>
                              <TooltipContent side="top" className="text-[10px] font-medium z-[200]">
                                {isColorLinked ? 'Unlink Colors (Individual Mode)' : 'Link Colors (Dataset Mode)'}
                              </TooltipContent>
                            </Tooltip>
                          </TooltipProvider>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="col-span-2"></div>
                        <div className="col-span-2 flex items-center justify-center gap-1">
                          Color
                          <TooltipProvider>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <button onClick={toggleColorLinked} className={`p-0.5 rounded-sm transition-colors ${isColorLinked ? 'bg-blue-100 text-blue-600 shadow-sm' : 'hover:bg-gray-200 text-gray-400'}`}>
                                  {isColorLinked ? <Link className="h-3 w-3" /> : <Unlink className="h-3 w-3" />}
                                </button>
                              </TooltipTrigger>
                              <TooltipContent side="top" className="text-[10px] font-medium z-[200]">
                                {isColorLinked ? 'Unlink Colors (Individual Mode)' : 'Link Colors (Dataset Mode)'}
                              </TooltipContent>
                            </Tooltip>
                          </TooltipProvider>
                        </div>
                      </>
                    )}
                    <div className="col-span-1"></div>
                  </>
                ) : (
                  <>
                    {chartType === 'waterfall' ? (
                      <>
                        <div className="col-span-4">Label</div>
                        <div className="col-span-4 text-center">Direction</div>
                        <div className="col-span-3">Value</div>
                        <div className="col-span-1"></div>
                      </>
                    ) : chartType === 'timeline' ? (
                      <>
                        <div className="col-span-6">Date / Timestamp</div>
                        <div className="col-span-5">Value</div>
                        <div className="col-span-1"></div>
                      </>
                    ) : (
                      <>
                        <div className="col-span-5">Label</div>
                        <div className="col-span-4">Value</div>
                        <div className="col-span-2 flex items-center justify-center gap-1">
                          Color
                          <TooltipProvider>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <button onClick={toggleColorLinked} className={`p-0.5 rounded-sm transition-colors ${isColorLinked ? 'bg-blue-100 text-blue-600 shadow-sm' : 'hover:bg-gray-200 text-gray-400'}`}>
                                  {isColorLinked ? <Link className="h-3 w-3" /> : <Unlink className="h-3 w-3" />}
                                </button>
                              </TooltipTrigger>
                              <TooltipContent side="top" className="text-[10px] font-medium z-[200]">
                                {isColorLinked ? 'Unlink Colors (Individual Mode)' : 'Link Colors (Dataset Mode)'}
                              </TooltipContent>
                            </Tooltip>
                          </TooltipProvider>
                        </div>
                        <div className="col-span-1"></div>
                      </>
                    )}
                  </>
                )}
              </div>
            </div>

            {/* Data Grid Body */}
            <div className="flex-1 min-h-0 overflow-y-auto px-2 py-2 space-y-0.5 bg-white">
              {dataPoints.map((point, index) => {
                const isDragging = draggedIndex === index;
                const isDropTop = dragOverIndex === index && dropPosition === 'top';
                const isDropBottom = dragOverIndex === index && dropPosition === 'bottom';

                return (
                  <div
                    key={point.id || index}
                    draggable={canEditSlices && draggableIndex === index}
                    onDragStart={(e) => handleDragStart(e, index)}
                    onDragOver={(e) => handleDragOver(e, index)}
                    onDrop={(e) => handleDrop(e, index)}
                    onDragEnd={handleDragEnd}
                    className={cn(
                      "relative flex items-center gap-1.5 py-1 px-2 rounded-lg transition-colors group mx-1",
                      isDragging ? "opacity-35 bg-blue-50/50" : "hover:bg-gray-50/80",
                      isDropTop && "before:absolute before:top-0 before:left-0 before:right-0 before:h-0.5 before:bg-blue-500 before:rounded-full before:z-10",
                      isDropBottom && "after:absolute after:bottom-0 after:left-0 after:right-0 after:h-0.5 after:bg-blue-500 after:rounded-full after:z-10"
                    )}
                  >
                    {/* Drag Handle */}
                    <div className="w-5 flex-shrink-0 flex items-center justify-center">
                      {canEditSlices ? (
                        <button
                          type="button"
                          onMouseEnter={() => setDraggableIndex(index)}
                          onMouseLeave={() => setDraggableIndex(null)}
                          className="cursor-grab active:cursor-grabbing text-gray-300 hover:text-gray-600 p-0.5 rounded transition-colors group-hover:opacity-100"
                          title="Drag to reorder"
                        >
                          <GripVertical className="h-3.5 w-3.5" />
                        </button>
                      ) : (
                        <TooltipProvider>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span className="cursor-not-allowed opacity-30 text-gray-400 p-0.5">
                                <GripVertical className="h-3.5 w-3.5" />
                              </span>
                            </TooltipTrigger>
                            <TooltipContent side="top" sideOffset={5} className="bg-slate-800 text-white border-slate-700 shadow-xl px-3 py-2 z-[150]">
                              <p className="text-xs font-medium">To reorder slices, please use the first dataset tab.</p>
                            </TooltipContent>
                          </Tooltip>
                        </TooltipProvider>
                      )}
                    </div>

                    {/* Columns grid */}
                    <div className="grid grid-cols-12 gap-2 flex-1 items-center">
                      {chartCategory === 'coordinate' ? (
                        <>
                          <div className="col-span-3">
                            {canEditLabels ? (
                              <Input
                                draggable={false}
                                onDragStart={(e) => e.stopPropagation()}
                                value={point.name}
                                onChange={e => handleUpdatePoint(index, 'name', e.target.value)}
                                className="h-8 text-xs border-gray-200 bg-white shadow-sm hover:border-blue-300 focus-visible:ring-2 focus-visible:ring-blue-100 transition-all font-medium text-gray-700"
                              />
                            ) : (
                              <TooltipProvider>
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <span className="block">
                                      <Input value={point.name} disabled className="h-8 text-xs border-gray-200 bg-gray-50 shadow-sm transition-all font-medium text-gray-400 cursor-not-allowed" />
                                    </span>
                                  </TooltipTrigger>
                                  <TooltipContent side="top" sideOffset={5} className="bg-slate-800 text-white border-slate-700 shadow-xl px-3 py-2 z-[150]">
                                    <p className="text-xs font-medium">To edit labels, please use the first dataset tab.</p>
                                  </TooltipContent>
                                </Tooltip>
                              </TooltipProvider>
                            )}
                          </div>
                          <div className="col-span-2">
                            <Input
                              draggable={false}
                              onDragStart={(e) => e.stopPropagation()}
                              type="number"
                              value={point.x}
                              onChange={e => handleUpdatePoint(index, 'x', Number(e.target.value))}
                              className="h-8 text-xs border-gray-200 bg-white shadow-sm hover:border-blue-300 focus-visible:ring-2 focus-visible:ring-blue-100 transition-all font-medium text-gray-700"
                            />
                          </div>
                          <div className="col-span-2">
                            <Input
                              draggable={false}
                              onDragStart={(e) => e.stopPropagation()}
                              type="number"
                              value={point.y}
                              onChange={e => handleUpdatePoint(index, 'y', Number(e.target.value))}
                              className="h-8 text-xs border-gray-200 bg-white shadow-sm hover:border-blue-300 focus-visible:ring-2 focus-visible:ring-blue-100 transition-all font-medium text-gray-700"
                            />
                          </div>
                          {isBubbleChart ? (
                            <div className="col-span-2">
                              <Input
                                draggable={false}
                                onDragStart={(e) => e.stopPropagation()}
                                type="number"
                                value={point.r}
                                onChange={e => handleUpdatePoint(index, 'r', Number(e.target.value))}
                                className="h-8 text-xs border-gray-200 bg-white shadow-sm hover:border-blue-300 focus-visible:ring-2 focus-visible:ring-blue-100 transition-all font-medium text-gray-700"
                                min="1"
                              />
                            </div>
                          ) : (
                            <div className="col-span-2"></div>
                          )}
                          <div className="col-span-2 flex justify-center">
                            <div className="flex items-center">
                              <label className="relative flex-shrink-0 cursor-pointer overflow-hidden rounded-md shadow-sm focus-within:ring-0 border border-gray-200">
                                <input type="color" value={point.color} onChange={e => handleUpdatePoint(index, 'color', e.target.value)} className="w-8 h-8 opacity-0 absolute inset-[-10px] cursor-pointer" />
                                <div className="w-6 h-6 rounded-sm" style={{ backgroundColor: point.color }} />
                              </label>
                            </div>
                          </div>
                          <div className="col-span-1 flex items-center justify-end gap-0.5">
                            {canEditSlices ? (
                              <>
                                <TooltipProvider>
                                  <Tooltip>
                                    <TooltipTrigger asChild>
                                      <Button
                                        variant="ghost"
                                        size="icon"
                                        onClick={() => handleAddPoint(index + 1)}
                                        className="h-6 w-6 text-gray-300 opacity-0 group-hover:opacity-100 hover:text-blue-600 hover:bg-blue-50 transition-all"
                                      >
                                        <Plus className="h-3.5 w-3.5" />
                                      </Button>
                                    </TooltipTrigger>
                                    <TooltipContent side="top" sideOffset={5} className="text-xs">
                                      Insert row below
                                    </TooltipContent>
                                  </Tooltip>
                                </TooltipProvider>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => handleRemovePoint(index)}
                                  disabled={dataPoints.length <= 1}
                                  className="h-6 w-6 text-gray-400 hover:text-red-500 hover:bg-red-50 transition-opacity"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </Button>
                              </>
                            ) : (
                              <TooltipProvider>
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <span className="cursor-not-allowed">
                                      <Button variant="ghost" size="icon" disabled className="h-6 w-6 text-gray-300 transition-opacity">
                                        <X className="h-3.5 w-3.5" />
                                      </Button>
                                    </span>
                                  </TooltipTrigger>
                                  <TooltipContent side="top" sideOffset={5} className="bg-slate-800 text-white border-slate-700 shadow-xl px-3 py-2 z-[150]">
                                    <p className="text-xs font-medium">To remove slices, please use the first dataset tab.</p>
                                  </TooltipContent>
                                </Tooltip>
                              </TooltipProvider>
                            )}
                          </div>
                        </>
                      ) : (
                        <>
                          {chartType === 'waterfall' ? (
                            <>
                              <div className="col-span-4">
                                {canEditLabels ? (
                                  <Input
                                    draggable={false}
                                    onDragStart={(e) => e.stopPropagation()}
                                    value={point.name}
                                    onChange={e => handleUpdatePoint(index, 'name', e.target.value)}
                                    className="h-8 text-xs border-gray-200 bg-white shadow-sm hover:border-blue-300 focus-visible:ring-2 focus-visible:ring-blue-100 transition-all font-medium text-gray-700"
                                  />
                                ) : (
                                  <TooltipProvider>
                                    <Tooltip>
                                      <TooltipTrigger asChild>
                                        <span className="block">
                                          <Input value={point.name} disabled className="h-8 text-xs border-gray-200 bg-gray-50 shadow-sm transition-all font-medium text-gray-400 cursor-not-allowed" />
                                        </span>
                                      </TooltipTrigger>
                                      <TooltipContent side="top" sideOffset={5} className="bg-slate-800 text-white border-slate-700 shadow-xl px-3 py-2 z-[150]">
                                        <p className="text-xs font-medium">To edit labels, please use the first dataset tab.</p>
                                      </TooltipContent>
                                    </Tooltip>
                                  </TooltipProvider>
                                )}
                              </div>
                              <div className="col-span-4 flex items-center justify-center">
                                {(() => {
                                  if (index === 0) {
                                    return (
                                      <div className="flex bg-indigo-50/90 py-1 px-2.5 rounded-lg border border-indigo-200/80 w-full justify-center items-center gap-1.5 shadow-sm text-indigo-700 font-bold text-[11px]">
                                        <span className="w-2 h-2 rounded-full bg-indigo-600 animate-pulse"></span>
                                        Starting Point
                                      </div>
                                    );
                                  }
                                  const isDecrease = point.value < 0;
                                  const isSubtotal = (point.name || '').toLowerCase().includes('subtotal') || (point.name || '').toLowerCase().includes('gross profit');
                                  return (
                                    <div className="flex bg-gray-100/80 p-0.5 rounded-lg border border-gray-200/60 w-full shadow-inner">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const cleanName = (point.name || '').replace(/\s*subtotal/gi, '').trim();
                                          handleUpdatePoint(index, 'name', cleanName || `Slice ${index + 1}`);
                                          handleUpdatePoint(index, 'value', Math.abs(point.value));
                                        }}
                                        className={`flex-1 py-1 text-[10px] font-bold rounded-md transition-all ${
                                          !isDecrease && !isSubtotal
                                            ? 'bg-emerald-500 text-white shadow-sm font-semibold'
                                            : 'text-gray-500 hover:text-gray-700 hover:bg-gray-200/50'
                                        }`}
                                      >
                                        Increase
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const cleanName = (point.name || '').replace(/\s*subtotal/gi, '').trim();
                                          handleUpdatePoint(index, 'name', cleanName || `Slice ${index + 1}`);
                                          handleUpdatePoint(index, 'value', -Math.abs(point.value));
                                        }}
                                        className={`flex-1 py-1 text-[10px] font-bold rounded-md transition-all ${
                                          isDecrease && !isSubtotal
                                            ? 'bg-rose-500 text-white shadow-sm font-semibold'
                                            : 'text-gray-500 hover:text-gray-700 hover:bg-gray-200/50'
                                        }`}
                                      >
                                        Decrease
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const current = point.name || `Slice ${index + 1}`;
                                          if (!isSubtotal) {
                                            handleUpdatePoint(index, 'name', `${current} Subtotal`);
                                          }
                                        }}
                                        className={`flex-1 py-1 text-[10px] font-bold rounded-md transition-all ${
                                          isSubtotal
                                            ? 'bg-sky-600 text-white shadow-sm font-semibold'
                                            : 'text-gray-500 hover:text-gray-700 hover:bg-gray-200/50'
                                        }`}
                                      >
                                        Subtotal
                                      </button>
                                    </div>
                                  );
                                })()}
                              </div>
                              <div className="col-span-3">
                                <Input
                                  draggable={false}
                                  onDragStart={(e) => e.stopPropagation()}
                                  type="number"
                                  value={Math.abs(point.value)}
                                  onChange={e => {
                                    const val = Number(e.target.value);
                                    const isDecrease = point.value < 0;
                                    handleUpdatePoint(index, 'value', isDecrease ? -Math.abs(val) : Math.abs(val));
                                  }}
                                  className="h-8 text-xs border-gray-200 bg-white shadow-sm hover:border-blue-300 focus-visible:ring-2 focus-visible:ring-blue-100 transition-all font-medium text-gray-700"
                                />
                              </div>
                              <div className="col-span-1 flex items-center justify-end gap-0.5">
                                {canEditSlices ? (
                                  <>
                                    <TooltipProvider>
                                      <Tooltip>
                                        <TooltipTrigger asChild>
                                          <Button
                                            variant="ghost"
                                            size="icon"
                                            onClick={() => handleAddPoint(index + 1)}
                                            className="h-6 w-6 text-gray-300 opacity-0 group-hover:opacity-100 hover:text-blue-600 hover:bg-blue-50 transition-all"
                                          >
                                            <Plus className="h-3.5 w-3.5" />
                                          </Button>
                                        </TooltipTrigger>
                                        <TooltipContent side="top" sideOffset={5} className="text-xs">
                                          Insert row below
                                        </TooltipContent>
                                      </Tooltip>
                                    </TooltipProvider>
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      onClick={() => handleRemovePoint(index)}
                                      disabled={dataPoints.length <= 1}
                                      className="h-6 w-6 text-gray-400 hover:text-red-500 hover:bg-red-50 transition-opacity"
                                    >
                                      <X className="h-3.5 w-3.5" />
                                    </Button>
                                  </>
                                ) : (
                                  <TooltipProvider>
                                    <Tooltip>
                                      <TooltipTrigger asChild>
                                        <span className="cursor-not-allowed">
                                          <Button variant="ghost" size="icon" disabled className="h-6 w-6 text-gray-300 transition-opacity">
                                            <X className="h-3.5 w-3.5" />
                                          </Button>
                                        </span>
                                      </TooltipTrigger>
                                      <TooltipContent side="top" sideOffset={5} className="bg-slate-800 text-white border-slate-700 shadow-xl px-3 py-2 z-[150]">
                                        <p className="text-xs font-medium">To remove slices, please use the first dataset tab.</p>
                                      </TooltipContent>
                                    </Tooltip>
                                  </TooltipProvider>
                                )}
                              </div>
                            </>
                          ) : chartType === 'timeline' ? (
                            <>
                              <div className="col-span-6">
                                {canEditLabels ? (
                                  <Input
                                    draggable={false}
                                    onDragStart={(e) => e.stopPropagation()}
                                    value={point.name}
                                    placeholder="YYYY-MM-DD"
                                    onChange={e => handleUpdatePoint(index, 'name', e.target.value)}
                                    className="h-8 text-xs border-gray-200 bg-white shadow-sm hover:border-blue-300 focus-visible:ring-2 focus-visible:ring-blue-100 transition-all font-medium text-gray-700 font-mono"
                                  />
                                ) : (
                                  <TooltipProvider>
                                    <Tooltip>
                                      <TooltipTrigger asChild>
                                        <span className="block">
                                          <Input value={point.name} disabled className="h-8 text-xs border-gray-200 bg-gray-50 shadow-sm transition-all font-medium text-gray-400 cursor-not-allowed font-mono" />
                                        </span>
                                      </TooltipTrigger>
                                      <TooltipContent side="top" sideOffset={5} className="bg-slate-800 text-white border-slate-700 shadow-xl px-3 py-2 z-[150]">
                                        <p className="text-xs font-medium">To edit dates, please use the first dataset tab.</p>
                                      </TooltipContent>
                                    </Tooltip>
                                  </TooltipProvider>
                                )}
                              </div>
                              <div className="col-span-5">
                                <Input
                                  draggable={false}
                                  onDragStart={(e) => e.stopPropagation()}
                                  type="number"
                                  value={point.value}
                                  onChange={e => handleUpdatePoint(index, 'value', Number(e.target.value))}
                                  className="h-8 text-xs border-gray-200 bg-white shadow-sm hover:border-blue-300 focus-visible:ring-2 focus-visible:ring-blue-100 transition-all font-medium text-gray-700"
                                />
                              </div>
                              <div className="col-span-1 flex items-center justify-end gap-0.5">
                                {canEditSlices ? (
                                  <>
                                    <TooltipProvider>
                                      <Tooltip>
                                        <TooltipTrigger asChild>
                                          <Button
                                            variant="ghost"
                                            size="icon"
                                            onClick={() => handleAddPoint(index + 1)}
                                            className="h-6 w-6 text-gray-300 opacity-0 group-hover:opacity-100 hover:text-blue-600 hover:bg-blue-50 transition-all"
                                          >
                                            <Plus className="h-3.5 w-3.5" />
                                          </Button>
                                        </TooltipTrigger>
                                        <TooltipContent side="top" sideOffset={5} className="text-xs">
                                          Insert row below
                                        </TooltipContent>
                                      </Tooltip>
                                    </TooltipProvider>
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      onClick={() => handleRemovePoint(index)}
                                      disabled={dataPoints.length <= 1}
                                      className="h-6 w-6 text-gray-400 hover:text-red-500 hover:bg-red-50 transition-opacity"
                                    >
                                      <X className="h-3.5 w-3.5" />
                                    </Button>
                                  </>
                                ) : (
                                  <TooltipProvider>
                                    <Tooltip>
                                      <TooltipTrigger asChild>
                                        <span className="cursor-not-allowed">
                                          <Button variant="ghost" size="icon" disabled className="h-6 w-6 text-gray-300 transition-opacity">
                                            <X className="h-3.5 w-3.5" />
                                          </Button>
                                        </span>
                                      </TooltipTrigger>
                                      <TooltipContent side="top" sideOffset={5} className="bg-slate-800 text-white border-slate-700 shadow-xl px-3 py-2 z-[150]">
                                        <p className="text-xs font-medium">To remove points, please use the first dataset tab.</p>
                                      </TooltipContent>
                                    </Tooltip>
                                  </TooltipProvider>
                                )}
                              </div>
                            </>
                          ) : (
                            <>
                              <div className="col-span-5">
                                {canEditLabels ? (
                                  <Input
                                    draggable={false}
                                    onDragStart={(e) => e.stopPropagation()}
                                    value={point.name}
                                    onChange={e => handleUpdatePoint(index, 'name', e.target.value)}
                                    className="h-8 text-xs border-gray-200 bg-white shadow-sm hover:border-blue-300 focus-visible:ring-2 focus-visible:ring-blue-100 transition-all font-medium text-gray-700"
                                  />
                                ) : (
                                  <TooltipProvider>
                                    <Tooltip>
                                      <TooltipTrigger asChild>
                                        <span className="block">
                                          <Input value={point.name} disabled className="h-8 text-xs border-gray-200 bg-gray-50 shadow-sm transition-all font-medium text-gray-400 cursor-not-allowed" />
                                        </span>
                                      </TooltipTrigger>
                                      <TooltipContent side="top" sideOffset={5} className="bg-slate-800 text-white border-slate-700 shadow-xl px-3 py-2 z-[150]">
                                        <p className="text-xs font-medium">To edit labels, please use the first dataset tab.</p>
                                      </TooltipContent>
                                    </Tooltip>
                                  </TooltipProvider>
                                )}
                              </div>
                              <div className="col-span-4">
                                <Input
                                  draggable={false}
                                  onDragStart={(e) => e.stopPropagation()}
                                  type="number"
                                  value={point.value}
                                  onChange={e => handleUpdatePoint(index, 'value', Number(e.target.value))}
                                  className="h-8 text-xs border-gray-200 bg-white shadow-sm hover:border-blue-300 focus-visible:ring-2 focus-visible:ring-blue-100 transition-all font-medium text-gray-700"
                                />
                              </div>
                              <div className="col-span-2 flex justify-center">
                                <div className="flex items-center">
                                  <label className="relative flex-shrink-0 cursor-pointer overflow-hidden rounded-md shadow-sm focus-within:ring-0 border border-gray-200">
                                    <input type="color" value={point.color} onChange={e => handleUpdatePoint(index, 'color', e.target.value)} className="w-8 h-8 opacity-0 absolute inset-[-10px] cursor-pointer" />
                                    <div className="w-6 h-6 rounded-sm" style={{ backgroundColor: point.color }} />
                                  </label>
                                </div>
                              </div>
                              <div className="col-span-1 flex items-center justify-end gap-0.5">
                                {canEditSlices ? (
                                  <>
                                    <TooltipProvider>
                                      <Tooltip>
                                        <TooltipTrigger asChild>
                                          <Button
                                            variant="ghost"
                                            size="icon"
                                            onClick={() => handleAddPoint(index + 1)}
                                            className="h-6 w-6 text-gray-300 opacity-0 group-hover:opacity-100 hover:text-blue-600 hover:bg-blue-50 transition-all"
                                          >
                                            <Plus className="h-3.5 w-3.5" />
                                          </Button>
                                        </TooltipTrigger>
                                        <TooltipContent side="top" sideOffset={5} className="text-xs">
                                          Insert row below
                                        </TooltipContent>
                                      </Tooltip>
                                    </TooltipProvider>
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      onClick={() => handleRemovePoint(index)}
                                      disabled={dataPoints.length <= 1}
                                      className="h-6 w-6 text-gray-400 hover:text-red-500 hover:bg-red-50 transition-opacity"
                                    >
                                      <X className="h-3.5 w-3.5" />
                                    </Button>
                                  </>
                                ) : (
                                  <TooltipProvider>
                                    <Tooltip>
                                      <TooltipTrigger asChild>
                                        <span className="cursor-not-allowed">
                                          <Button variant="ghost" size="icon" disabled className="h-6 w-6 text-gray-300 transition-opacity">
                                            <X className="h-3.5 w-3.5" />
                                          </Button>
                                        </span>
                                      </TooltipTrigger>
                                      <TooltipContent side="top" sideOffset={5} className="bg-slate-800 text-white border-slate-700 shadow-xl px-3 py-2 z-[150]">
                                        <p className="text-xs font-medium">To remove slices, please use the first dataset tab.</p>
                                      </TooltipContent>
                                    </Tooltip>
                                  </TooltipProvider>
                                )}
                              </div>
                            </>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
              {chartType === 'waterfall' && (
                <div className="mx-2 my-2.5 p-3 bg-gradient-to-r from-blue-50/90 via-indigo-50/80 to-blue-50/90 border border-blue-200/90 rounded-xl shadow-sm flex items-center justify-between transition-all">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center font-black text-sm shadow-md shadow-blue-500/20">
                      ∑
                    </div>
                    <div>
                      <div className="text-xs font-bold text-slate-800 flex items-center gap-2">
                        Total / Net Calculated Bar
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 border border-blue-200/60">
                          Auto-Generated
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 font-medium">
                        Automatically computed from starting baseline and step changes
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-base font-extrabold text-blue-600 tracking-tight">
                      {dataPoints.reduce((sum, pt) => sum + (Number(pt.value) || 0), 0).toLocaleString()}
                    </div>
                    <div className="text-[10px] font-bold text-blue-400 uppercase tracking-wider">
                      Ending Net Total
                    </div>
                  </div>
                </div>
              )}
            </div>

              </div>
            </div>

            {/* Footer */}
            <div className="p-3 sm:p-4 bg-white border-t border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 flex-shrink-0">
              <div className="flex flex-wrap items-center gap-2">
                {canEditSlices ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleAddPoint()}
                    className="h-9 px-4 border-dashed border-gray-300 text-gray-600 hover:text-blue-600 hover:bg-blue-50 transition-colors"
                  >
                    <Plus className="h-4 w-4 mr-1.5" />
                    Row
                  </Button>
                ) : (
                  <TooltipProvider>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span className="cursor-not-allowed">
                          <Button
                            variant="outline"
                            size="sm"
                            disabled
                            className="h-9 px-4 border-dashed border-gray-200 text-gray-400 cursor-not-allowed"
                          >
                            <Plus className="h-4 w-4 mr-1.5" />
                            Row
                          </Button>
                        </span>
                      </TooltipTrigger>
                      <TooltipContent side="top" align="start" sideOffset={5} className="bg-slate-800 text-white border-slate-700 shadow-xl px-3 py-2 z-[150]">
                        <p className="text-xs font-medium text-center">To add rows, please use the first dataset tab.</p>
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                )}
                <div className="flex items-center gap-1 bg-white rounded-md border border-gray-200 shadow-sm">
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button variant="ghost" size="icon" className="h-9 w-9 rounded-r-none border-r border-gray-200 hover:bg-gray-50 hover:text-blue-600">
                        <Settings2 className="h-4 w-4 text-gray-500" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-56 p-3" align="start" side="top" sideOffset={8}>
                      <div className="space-y-3">
                        <div className="flex items-center justify-between">
                          <Label className="text-xs font-medium text-gray-700">Auto Bounds</Label>
                          <Switch checked={isAutoRandom} onCheckedChange={setIsAutoRandom} />
                        </div>
                        {!isAutoRandom && (
                          <div className="grid grid-cols-2 gap-2 pt-1">
                            <div className="space-y-1.5">
                              <Label className="text-[10px] text-gray-500 uppercase">Min</Label>
                              <Input type="number" value={randomMin} onChange={(e) => setRandomMin(Number(e.target.value))} className="h-7 text-xs" />
                            </div>
                            <div className="space-y-1.5">
                              <Label className="text-[10px] text-gray-500 uppercase">Max</Label>
                              <Input type="number" value={randomMax} onChange={(e) => setRandomMax(Number(e.target.value))} className="h-7 text-xs" />
                            </div>
                          </div>
                        )}
                      </div>
                    </PopoverContent>
                  </Popover>
                  <Button variant="ghost" size="sm" onClick={handleRandomize} className="h-9 px-3 rounded-l-none hover:bg-gray-50 hover:text-blue-600 text-gray-600 font-medium">
                    <Shuffle className="h-4 w-4 mr-1.5" />
                    Randomize
                  </Button>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleOpenEditFromExcel}
                  className="h-9 px-3.5 border border-blue-200/90 text-blue-700 bg-blue-50/70 hover:bg-blue-100/80 hover:border-blue-300 hover:text-blue-800 transition-all shadow-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer"
                  title="Open spreadsheet grid to edit current chart data"
                >
                  <Table className="h-4 w-4 text-blue-600" />
                  Edit in Grid
                </Button>
              </div>
              <Button
                onClick={handleConfirm}
                disabled={!datasetName.trim()}
                className="w-full sm:w-auto bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-medium shadow-md hover:shadow-lg transition-all duration-200"
              >
                {confirmButtonText || (activeDatasetType === 'grouped' ? "Create Group" : "Create Chart")}
              </Button>
            </div>
          </div>
        )}

      </DialogContent>
    </Dialog>

    <PasteDataDialog
      open={isPasteOpen}
      onClose={() => {
        setIsPasteOpen(false);
        setInitialPasteText("");
        setInitialPasteGrid(undefined);
      }}
      onApply={handleApplySpreadsheetData}
      isCoordinate={chartCategory === 'coordinate'}
      datasetType={activeDatasetType}
      chartType={chartType}
      initialText={initialPasteText}
      initialGrid={initialPasteGrid}
      mode={pasteModalMode}
    />
  </>
  )
}
