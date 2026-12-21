"use client"

import { useState, useEffect } from "react"
import dynamic from "next/dynamic"
import Link from "next/link"
import { BarChart2, Layers, ChartColumn, ChartColumnStacked, Database, Sparkles, Ruler, Zap, Info, ChevronRight, ArrowRight } from "lucide-react"
import { useChartStore } from "@/lib/chart-store"
import { useChartActions } from "@/lib/hooks/use-chart-actions"
import { useChatStore } from "@/lib/chat-store"
import { useTemplateStore } from "@/lib/template-store"
import type { ChartDimensions } from "@/components/dialogs/chart-setup-dialog"

const ChartSetupDialog = dynamic(
  () => import("@/components/dialogs/chart-setup-dialog").then((m) => m.ChartSetupDialog),
  { ssr: false }
)
import { DEFAULT_CHART_WIDTH, DEFAULT_CHART_HEIGHT } from "@/lib/utils/dimension-utils"
import { getDefaultConfigForType } from "@/lib/chart-defaults"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { useIsMobile, useIsTablet } from "@/lib/hooks/use-screen-dimensions"
import { useShallow } from "zustand/react/shallow"

interface EditorWelcomeScreenProps {
  onDatasetClick?: () => void
  size?: "default" | "compact"
  className?: string
}

export function EditorWelcomeScreen({ onDatasetClick, size = "default", className = "" }: EditorWelcomeScreenProps) {
  const { setFullChart, setHasJSON, setChartMode } = useChartStore(useShallow((s) => ({ setFullChart: s.setFullChart, setHasJSON: s.setHasJSON, setChartMode: s.setChartMode })))
  const setEditorMode = useTemplateStore((s) => s.setEditorMode)
  const { clearMessages, setBackendConversationId } = useChatStore(useShallow((s) => ({ clearMessages: s.clearMessages, setBackendConversationId: s.setBackendConversationId })))
  const { addDataset } = useChartActions()

  // ── Setup dialog state ──
  const [showSetupDialog, setShowSetupDialog] = useState(false)
  const [pendingAction, setPendingAction] = useState<'sample' | 'custom' | null>(null)
  const [datasetType, setDatasetType] = useState<'single' | 'grouped'>('single')

  // Always reset Welcome Screen UI state when the component is shown
  // This fulfills the "Golden Rule" that the welcome screen starts with defaults.
  useEffect(() => {
    setDatasetType('single')
    setPendingAction(null)
    setShowSetupDialog(false)
  }, [])

  // ── Build sample data ──
  const buildSampleData = () => {
    if (datasetType === 'grouped') {
      return {
        labels: ['January', 'February', 'March', 'April', 'May', 'June'],
        datasets: [
          {
            label: 'Sales',
            data: [120, 190, 130, 150, 120, 130],
            backgroundColor: 'rgba(54, 162, 235, 0.8)',
            borderColor: 'rgba(54, 162, 235, 1)',
            borderWidth: 2,
          },
          {
            label: 'Expenses',
            data: [80, 110, 70, 150, 90, 60],
            backgroundColor: 'rgba(255, 99, 132, 0.8)',
            borderColor: 'rgba(255, 99, 132, 1)',
            borderWidth: 2,
          }
        ]
      }
    }

    return {
      labels: ['January', 'February', 'March', 'April', 'May', 'June'],
      datasets: [{
        label: 'Sample Dataset',
        data: [12, 19, 3, 5, 2, 3],
        backgroundColor: [
          'rgba(54, 162, 235, 0.8)',
          'rgba(255, 99, 132, 0.8)',
          'rgba(75, 192, 192, 0.8)',
          'rgba(255, 206, 86, 0.8)',
          'rgba(153, 102, 255, 0.8)',
          'rgba(255, 159, 64, 0.8)',
        ],
        borderColor: [
          'rgba(54, 162, 235, 1)',
          'rgba(255, 99, 132, 1)',
          'rgba(75, 192, 192, 1)',
          'rgba(255, 206, 86, 1)',
          'rgba(153, 102, 255, 1)',
          'rgba(255, 159, 64, 1)',
        ],
        borderWidth: 2,
        pointImages: [null, null, null, null, null, null],
        pointImageConfig: [
          { type: "circle", size: 20, position: "center", arrow: false, borderWidth: 3, borderColor: "#ffffff", fillSlice: true, fillBar: true, imageFit: "contain" },
          { type: "circle", size: 20, position: "center", arrow: false, borderWidth: 3, borderColor: "#ffffff", fillSlice: true, fillBar: true, imageFit: "contain" },
          { type: "circle", size: 20, position: "center", arrow: false, borderWidth: 3, borderColor: "#ffffff", fillSlice: true, fillBar: true, imageFit: "contain" },
          { type: "circle", size: 20, position: "center", arrow: false, borderWidth: 3, borderColor: "#ffffff", fillSlice: true, fillBar: true, imageFit: "contain" },
          { type: "circle", size: 20, position: "center", arrow: false, borderWidth: 3, borderColor: "#ffffff", fillSlice: true, fillBar: true, imageFit: "contain" },
          { type: "circle", size: 20, position: "center", arrow: false, borderWidth: 3, borderColor: "#ffffff", fillSlice: true, fillBar: true, imageFit: "contain" },
        ],
        mode: 'single' as const,
        sliceLabels: ['January', 'February', 'March', 'April', 'May', 'June'],
        chartType: 'bar' as const,
      }]
    }
  }

  // ── Apply dimensions to chart config ──
  const buildConfigWithDimensions = (dims: ChartDimensions, targetType: string = 'bar') => {
    const baseConfig = getDefaultConfigForType(targetType as any)
    if (dims.isResponsive) {
      return {
        ...baseConfig,
        responsive: true,
        manualDimensions: false,
        dynamicDimension: false,
      }
    }
    return {
      ...baseConfig,
      responsive: false,
      manualDimensions: true,
      dynamicDimension: false,
      width: `${dims.width}px`,
      height: `${dims.height}px`,
    }
  }

  // ── Quick Load: Sample data at default 800×600 ──
  const handleQuickLoadSample = () => {
    clearMessages()
    setBackendConversationId(null)
    setEditorMode('chart')

    const sampleData = buildSampleData()
    const config = buildConfigWithDimensions({
      width: DEFAULT_CHART_WIDTH,
      height: DEFAULT_CHART_HEIGHT,
      isResponsive: false,
    })

    // Switch to the selected mode first (this swaps chartData to the correct mode's data)
    setChartMode(datasetType)

    if (datasetType === 'single') {
      // Single mode: append if data exists, fresh start if empty
      const { chartData } = useChartStore.getState()
      if (chartData.datasets && chartData.datasets.length > 0) {
        addDataset(sampleData.datasets[0])
        setHasJSON(true)
      } else {
        setFullChart({
          chartType: 'bar',
          chartData: sampleData,
          chartConfig: config,
          name: 'Untitled Chart',
          replaceMode: true
        })
        setHasJSON(true)
      }
    } else {
      // Grouped mode: setFullChart WITHOUT replaceMode creates a new group and appends
      setFullChart({
        chartType: 'bar',
        chartData: sampleData,
        chartConfig: config,
        name: 'Sample Group',
        replaceMode: true
      })
      setHasJSON(true)
      setTimeout(() => {
        try {
          const { useSnapStateStore } = require('@/lib/stores/snap-state-store');
          useSnapStateStore.getState().captureCurrentState('new', null, 'Sample Chart');
        } catch (e) {}
      }, 50);
    }
  }

  // ── Custom Dimensions: open dialog then load sample data ──
  const handleCustomDimensionSample = () => {
    setPendingAction('sample')
    setShowSetupDialog(true)
  }

  // ── Custom Dimensions: open dialog then go to datasets ──
  const handleCustomDimensionDataset = () => {
    setPendingAction('custom')
    setShowSetupDialog(true)
  }

  // ── Dialog confirmed ──
  const handleDimensionsConfirmed = (
    dims: ChartDimensions,
    initialDatasets?: any[],
    chartType?: any,
    uniformityMode?: 'uniform' | 'mixed',
    groupName?: string,
    resolvedDatasetType?: 'single' | 'grouped'
  ) => {
    setShowSetupDialog(false)
    clearMessages()
    setBackendConversationId(null)
    setEditorMode('chart')

    const targetMode = resolvedDatasetType || datasetType
    const effectiveSampleType = (pendingAction === 'sample' && (chartType === 'scatter' || chartType === 'bubble'))
      ? 'bar'
      : (chartType || 'bar')
    const config = buildConfigWithDimensions(dims, effectiveSampleType)

    if (pendingAction === 'sample') {
      const sampleData = buildSampleData()

      // Switch to the selected mode first
      setChartMode(targetMode)

      if (targetMode === 'single') {
        const { chartData } = useChartStore.getState()
        if (chartData.datasets && chartData.datasets.length > 0) {
          addDataset(sampleData.datasets[0])
          setHasJSON(true)
        } else {
          setFullChart({
            chartType: effectiveSampleType,
            chartData: sampleData,
            chartConfig: config,
            name: 'Untitled Chart',
            replaceMode: true
          })
          setHasJSON(true)
        }
      } else {
        // Grouped mode: setFullChart WITHOUT replaceMode creates a new group and appends
        setFullChart({
          chartType: effectiveSampleType,
          chartData: sampleData,
          chartConfig: config,
          name: groupName || 'Sample Group',
          replaceMode: true
        })
        setHasJSON(true)
        setTimeout(() => {
          try {
            const { useSnapStateStore } = require('@/lib/stores/snap-state-store');
            useSnapStateStore.getState().captureCurrentState('new', null, 'Sample Chart');
          } catch (e) {}
        }, 50);
      }
    } else if (pendingAction === 'custom') {
      // Initialize chart with the entered dimensions and dataset
      setChartMode(targetMode)
      
      const newChartData = {
        labels: initialDatasets?.[0]?.sliceLabels || [],
        datasets: initialDatasets || []
      }

      const newConfig = { ...config }
      if (uniformityMode && targetMode === 'grouped') {
        newConfig.visualSettings = {
          ...newConfig.visualSettings,
          uniformityMode
        }
      } else if (targetMode === 'single' && groupName) {
        newConfig.plugins = newConfig.plugins || {};
        newConfig.plugins.title = {
          ...newConfig.plugins.title,
          display: true,
          text: groupName
        };
      }

      setFullChart({
        chartType: chartType || 'bar',
        chartData: newChartData,
        chartConfig: newConfig,
        name: groupName,
        replaceMode: true
      })
      setHasJSON(true)
      setTimeout(() => {
        try {
          const { useSnapStateStore } = require('@/lib/stores/snap-state-store');
          useSnapStateStore.getState().captureCurrentState('new', null, groupName || 'Custom Chart');
        } catch (e) {}
      }, 50);
      // Navigate to datasets tab
      if (onDatasetClick) {
        onDatasetClick()
      }
    }

    setPendingAction(null)
  }

  const isMobileDetected = useIsMobile()
  const isTabletDetected = useIsTablet()
  const isMobile = size === "compact" || isMobileDetected
  const isTablet = !isMobile && isTabletDetected

  // ══════════════════════════════════════════════════════════
  // 1. MOBILE DEDICATED VIEW (< 768px)
  // Minimal, airy, mobile-native layout on uniform pure white
  // ══════════════════════════════════════════════════════════
  if (isMobile) {
    return (
      <>
        <div className={`w-full h-full flex flex-col items-center justify-center overflow-y-auto px-5 py-6 bg-white antialiased ${className}`}>
          <div className="w-full max-w-[340px] space-y-5">
            {/* Hero */}
            <div className="flex flex-col items-center text-center">
              <div className="w-11 h-11 rounded-2xl bg-violet-50 border border-violet-100 text-[#7B4CE8] flex items-center justify-center mb-3 mx-auto">
                <ChartColumn className="w-5 h-5" strokeWidth={1.9} />
              </div>
              <h2 className="text-[20px] font-bold tracking-tight text-slate-900 leading-snug">
                Create a Chart
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Pick a structure and start building
              </p>
            </div>

            {/* Clean Series Toggle */}
            <div className="space-y-1.5">
              <div
                role="radiogroup"
                aria-label="Dataset Structure"
                className="grid grid-cols-2 p-1 rounded-xl bg-slate-100/90 border border-slate-200/70 gap-1"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={datasetType === 'single'}
                  onClick={() => setDatasetType('single')}
                  className={`h-9 flex items-center justify-center gap-1.5 px-2.5 rounded-lg text-xs font-semibold transition-colors duration-150 cursor-pointer ${
                    datasetType === 'single'
                      ? 'bg-white text-[#5E35B8] shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <ChartColumn
                    className={`w-3.5 h-3.5 shrink-0 ${datasetType === 'single' ? 'text-[#7B4CE8]' : 'text-slate-400'}`}
                    strokeWidth={1.9}
                  />
                  <span className="truncate">Single</span>
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={datasetType === 'grouped'}
                  onClick={() => setDatasetType('grouped')}
                  className={`h-9 flex items-center justify-center gap-1.5 px-2.5 rounded-lg text-xs font-semibold transition-colors duration-150 cursor-pointer ${
                    datasetType === 'grouped'
                      ? 'bg-white text-[#5E35B8] shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <ChartColumnStacked
                    className={`w-3.5 h-3.5 shrink-0 ${datasetType === 'grouped' ? 'text-[#7B4CE8]' : 'text-slate-400'}`}
                    strokeWidth={1.9}
                  />
                  <span className="truncate">Grouped</span>
                </button>
              </div>
              <div className="flex items-center justify-center gap-1">
                <span className="text-[11px] text-slate-400">
                  {datasetType === 'single' ? 'One dataset across categories' : 'Compare multiple datasets'}
                </span>
                <Popover>
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      className="text-slate-400 hover:text-slate-600 p-0.5 rounded transition-colors duration-150 cursor-pointer"
                      aria-label="Dataset structure explanation"
                    >
                      <Info className="h-3 w-3" />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent className="w-64 p-3 text-xs z-[100] shadow-lg border border-slate-200/90 text-slate-600 space-y-1.5 bg-white rounded-xl" side="top">
                    <div>
                      <strong className="text-slate-900 block font-semibold text-xs">Single Chart:</strong>
                      Visualizes a single dataset or metric across categories.
                    </div>
                    <div>
                      <strong className="text-slate-900 block font-semibold text-xs">Grouped Chart:</strong>
                      Visualizes multiple datasets simultaneously for comparison.
                    </div>
                  </PopoverContent>
                </Popover>
              </div>
            </div>

            {/* Action Hierarchy */}
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={handleQuickLoadSample}
                className="w-full h-11 rounded-xl bg-[#7B4CE8] hover:bg-[#6A3CD8] text-white text-[13px] font-semibold flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer"
              >
                <Zap className="w-4 h-4 shrink-0" strokeWidth={2} />
                <span>Quick Start with Sample</span>
              </button>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleCustomDimensionSample}
                  className="rounded-xl border border-slate-200/80 bg-slate-50/70 hover:bg-violet-50/50 hover:border-violet-200/80 p-3 text-left flex flex-col gap-1 transition-colors cursor-pointer"
                >
                  <span className="w-7 h-7 rounded-lg bg-white border border-slate-200/70 text-slate-600 flex items-center justify-center shrink-0">
                    <Ruler className="w-3.5 h-3.5" strokeWidth={1.9} />
                  </span>
                  <span className="text-xs font-semibold text-slate-900 leading-tight mt-0.5">
                    Custom Size
                  </span>
                  <span className="text-[11px] text-slate-500 leading-tight">
                    Pick ratio + sample
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleCustomDimensionDataset}
                  className="rounded-xl border border-slate-200/80 bg-slate-50/70 hover:bg-violet-50/50 hover:border-violet-200/80 p-3 text-left flex flex-col gap-1 transition-colors cursor-pointer"
                >
                  <span className="w-7 h-7 rounded-lg bg-white border border-slate-200/70 text-[#7B4CE8] flex items-center justify-center shrink-0">
                    <Database className="w-3.5 h-3.5" strokeWidth={1.9} />
                  </span>
                  <span className="text-xs font-semibold text-slate-900 leading-tight mt-0.5">
                    Add My Data
                  </span>
                  <span className="text-[11px] text-slate-500 leading-tight">
                    Size + custom table
                  </span>
                </button>
              </div>
            </div>

            {/* Subtle AI link */}
            <Link
              href="/aichat"
              prefetch={false}
              className="flex items-center justify-center gap-1.5 text-xs font-medium text-slate-500 hover:text-[#7B4CE8] transition-colors pt-1"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#7B4CE8] shrink-0" />
              <span>Or generate with AI</span>
              <ArrowRight className="w-3 h-3 shrink-0" />
            </Link>
          </div>
        </div>

        {/* Chart Setup Dialog */}
        <ChartSetupDialog
          open={showSetupDialog}
          onClose={() => {
            setShowSetupDialog(false)
            setPendingAction(null)
          }}
          onConfirm={handleDimensionsConfirmed}
          title={pendingAction === 'sample' ? 'Choose Chart Size' : 'Set Up Chart Dimensions'}
          datasetType={datasetType}
          isCustom={pendingAction === 'custom'}
        />
      </>
    )
  }

  // ══════════════════════════════════════════════════════════
  // 2. TABLET (768px – 1023px) & 3. DESKTOP (>= 1024px)
  // Unified modern Indigo + Slate studio layout matching AI Chart Studio
  // Performance rule: strictly color-only transitions, zero hover shadows/transforms
  // ══════════════════════════════════════════════════════════
  return (
    <>
      <div
        className={`w-full flex justify-center items-center my-auto ${
          isTablet ? "py-4 px-4" : "py-6 px-4 sm:px-6"
        } antialiased ${className}`}
      >
        <div className={`w-full ${isTablet ? "max-w-lg space-y-3.5" : "max-w-xl space-y-4"} mx-auto`}>
          {/* Header */}
          <div className="flex flex-col items-center text-center">
            <h2
              className={`${
                isTablet ? "text-lg" : "text-xl"
              } font-bold tracking-tight text-slate-900 dark:text-white`}
            >
              Design Your Chart with{" "}
              <span className="bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 bg-clip-text text-transparent">
                Full Control
              </span>
            </h2>
          </div>

          {/* ── Section 1: Dataset Structure ── */}
          <div className="space-y-2">
            <div className="flex items-center justify-between px-0.5">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Dataset Structure
                </span>
                <Popover>
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      className="p-0.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 focus:outline-none rounded transition-colors duration-150 inline-flex items-center justify-center cursor-pointer"
                      title="Dataset structure explanation"
                      aria-label="Dataset structure explanation"
                    >
                      <Info className="h-3.5 w-3.5" />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent className="w-72 sm:w-80 p-3 text-xs z-[100] shadow-lg border border-slate-200/90 text-slate-600 space-y-2 bg-white rounded-xl" side="top" align="start">
                    <div>
                      <strong className="text-slate-900 block mb-0.5 font-semibold">Single Chart:</strong>
                      Visualizes a single dataset or metric across different categories. Best for pie, donut, and single-series bar/line charts.
                    </div>
                    <div>
                      <strong className="text-slate-900 block mb-0.5 font-semibold">Grouped Chart:</strong>
                      Visualizes multiple datasets or metrics simultaneously for comparison. Best for grouped bars, stacked charts, and multi-line charts.
                    </div>
                  </PopoverContent>
                </Popover>
              </div>
              <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                {datasetType === 'single' ? 'Single series' : 'Multi-series comparison'}
              </span>
            </div>

            {/* Segmented Pill Switch */}
            <div
              role="radiogroup"
              aria-label="Dataset Structure"
              className="grid grid-cols-2 p-1 bg-slate-100 dark:bg-slate-800/90 rounded-xl border border-slate-200 dark:border-slate-700/60 gap-1"
            >
              <button
                type="button"
                role="radio"
                aria-checked={datasetType === 'single'}
                onClick={() => setDatasetType('single')}
                className={`flex items-center justify-center gap-2 py-1.5 px-3 rounded-lg text-xs font-semibold transition-colors duration-150 cursor-pointer ${
                  datasetType === 'single'
                    ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-xs ring-1 ring-slate-200 dark:ring-slate-700'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-white/50 dark:hover:bg-slate-800/50'
                }`}
              >
                <BarChart2 className="w-3.5 h-3.5 shrink-0" strokeWidth={1.8} />
                <span className="truncate">Single Chart</span>
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded-md font-medium shrink-0 ${
                    datasetType === 'single'
                      ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300'
                      : 'bg-slate-200/70 dark:bg-slate-700/70 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  1 series
                </span>
              </button>

              <button
                type="button"
                role="radio"
                aria-checked={datasetType === 'grouped'}
                onClick={() => setDatasetType('grouped')}
                className={`flex items-center justify-center gap-2 py-1.5 px-3 rounded-lg text-xs font-semibold transition-colors duration-150 cursor-pointer ${
                  datasetType === 'grouped'
                    ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-xs ring-1 ring-slate-200 dark:ring-slate-700'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-white/50 dark:hover:bg-slate-800/50'
                }`}
              >
                <Layers className="w-3.5 h-3.5 shrink-0" strokeWidth={1.8} />
                <span className="truncate">Grouped Chart</span>
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded-md font-medium shrink-0 ${
                    datasetType === 'grouped'
                      ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300'
                      : 'bg-slate-200/70 dark:bg-slate-700/70 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  Multi
                </span>
              </button>
            </div>
          </div>

          {/* ── Section 2: Start with Sample Data ── */}
          <div className="space-y-2">
            <div className="flex items-center justify-between px-0.5">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Start with Sample Data
              </span>
              <span className="text-[11px] text-slate-400 dark:text-slate-500 font-mono">
                {DEFAULT_CHART_WIDTH}×{DEFAULT_CHART_HEIGHT} default
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {/* Quick Start */}
              <button
                type="button"
                onClick={handleQuickLoadSample}
                className="flex flex-col justify-between p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-indigo-300 dark:hover:border-indigo-700 hover:bg-indigo-50/20 text-left transition-colors duration-150 group cursor-pointer"
              >
                <div className="flex items-start gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800/60 group-hover:bg-indigo-100/70 group-hover:border-indigo-300 flex items-center justify-center shrink-0 transition-colors duration-150">
                    <Zap className="w-4 h-4 text-indigo-600 dark:text-indigo-400" strokeWidth={1.8} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-xs font-bold tracking-tight text-slate-800 dark:text-slate-100 group-hover:text-indigo-700 dark:group-hover:text-indigo-300 transition-colors duration-150">
                        Quick Start
                      </span>
                      <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/60 shrink-0 leading-none">
                        Instant
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                      Load sample data on a {DEFAULT_CHART_WIDTH}×{DEFAULT_CHART_HEIGHT} px canvas.
                    </p>
                  </div>
                </div>

                <div className="mt-2 pt-1.5 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-[10.5px] text-slate-400 dark:text-slate-500">
                  <span className="truncate">6 data points · Ready to style</span>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors duration-150 shrink-0" strokeWidth={1.8} />
                </div>
              </button>

              {/* Choose Canvas Size */}
              <button
                type="button"
                onClick={handleCustomDimensionSample}
                className="flex flex-col justify-between p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-indigo-300 dark:hover:border-indigo-700 hover:bg-indigo-50/20 text-left transition-colors duration-150 group cursor-pointer"
              >
                <div className="flex items-start gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/60 group-hover:bg-indigo-50 group-hover:border-indigo-200 flex items-center justify-center shrink-0 transition-colors duration-150">
                    <Ruler className="w-4 h-4 text-slate-600 dark:text-slate-300 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors duration-150" strokeWidth={1.8} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-xs font-bold tracking-tight text-slate-800 dark:text-slate-100 group-hover:text-indigo-700 dark:group-hover:text-indigo-300 transition-colors duration-150">
                        Choose Canvas Size
                      </span>
                      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 group-hover:bg-indigo-50 group-hover:text-indigo-600 transition-colors duration-150 shrink-0 leading-none">
                        Presets
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                      Pick a preset or custom size, then add sample data.
                    </p>
                  </div>
                </div>

                <div className="mt-2 pt-1.5 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-[10.5px] text-slate-400 dark:text-slate-500">
                  <span className="truncate">Aspect ratios · px / mm / cm</span>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors duration-150 shrink-0" strokeWidth={1.8} />
                </div>
              </button>
            </div>
          </div>

          {/* ── Section 3: Start from Scratch (Your Own Data) ── */}
          <div className="space-y-2">
            <div className="flex items-center justify-between px-0.5">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Start from Scratch
              </span>
              <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                Custom dimensions & table
              </span>
            </div>

            <div
              onClick={handleCustomDimensionDataset}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  handleCustomDimensionDataset()
                }
              }}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/60 hover:border-indigo-300 dark:hover:border-indigo-700 hover:bg-indigo-50/25 p-2.5 sm:p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-colors duration-150 group cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 group-hover:border-indigo-200 flex items-center justify-center shrink-0 transition-colors duration-150">
                  <Database className="w-4 h-4 text-indigo-600 dark:text-indigo-400" strokeWidth={1.8} />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold tracking-tight text-slate-900 dark:text-slate-100">
                      Set Dimensions & Add Data
                    </span>
                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/60 leading-none">
                      Custom Data
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                    Configure canvas size first, then enter or paste your dataset.
                  </p>
                </div>
              </div>

              <span className="h-8 px-3 rounded-lg bg-indigo-600 group-hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors duration-150">
                <span>Set Up Chart</span>
                <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.8} />
              </span>
            </div>
          </div>

          {/* ── Footer Callout Bar (matches AI Chart Studio) ── */}
          <div className="rounded-xl bg-slate-50/80 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Prefer generating charts from natural language prompts?
              </span>
            </div>

            <Link
              href="/aichat"
              prefetch={false}
              className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 whitespace-nowrap transition-colors duration-150 shrink-0"
            >
              <span>Open AI Chart</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
        </div>
      </div>

      {/* ── Chart Setup Dialog ── */}
      <ChartSetupDialog
        open={showSetupDialog}
        onClose={() => {
          setShowSetupDialog(false)
          setPendingAction(null)
        }}
        onConfirm={handleDimensionsConfirmed}
        title={pendingAction === 'sample' ? 'Choose Chart Size' : 'Set Up Chart Dimensions'}
        datasetType={datasetType}
        isCustom={pendingAction === 'custom'}
      />
    </>
  )
}

