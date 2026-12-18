"use client"

import { useChartStore } from "@/lib/chart-store"
import { useChartActions } from "@/lib/hooks/use-chart-actions"
import { useTemplateStore } from "@/lib/template-store"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectSeparator, SelectTrigger, SelectValue } from "@/components/ui/select"
import { CATEGORIZED_CHART_TYPES, STANDARD_CHART_TYPES, THREE_D_CHART_TYPES } from "@/lib/chart-types"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"

import { ResponsiveAnimationsPanel } from "@/components/panels/responsive-animations-panel"
import { DatasetsSlicesPanel } from "@/components/panels/datasets-slices-panel"
import { TemplateListTab } from "@/components/panels/template-settings/template-list-tab"
import { FileText, Layout, BarChart3, Edit3, Cloud, Sparkles, LayoutGrid, Palette } from "lucide-react"
import { useFormatGalleryStore, ensureDefaultFormatSelected } from "@/lib/stores/format-gallery-store"
import { useChartStyleStore } from "@/lib/stores/chart-style-store"

import { useState, useCallback, useEffect } from "react"
import { cn } from "@/lib/utils"
import { useUIStore } from "@/lib/stores/ui-store"
import { Plus, Trash2, Eye, EyeOff } from "lucide-react"
import { Input } from "@/components/ui/input"
import { HistoryDropdown } from "@/components/history-dropdown"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useShallow } from "zustand/react/shallow"




export function ConfigSidebar({ variant = "default" }: { variant?: "default" | "modern" } = {}) {
  const isModern = variant === "modern"
  const router = useRouter()

  const {
    chartType,
    chartData,
    chartConfig,
  } = useChartStore(useShallow((s) => ({ chartType: s.chartType, chartData: s.chartData, chartConfig: s.chartConfig })))

  const {
    updateChartConfig,
    setChartType,
    toggleFillArea,
    toggleShowBorder,
    toggleShowImages,
    toggleShowLabels
  } = useChartActions()

  const fillArea = chartConfig?.visualSettings?.fillArea ?? true;
  const showBorder = chartConfig?.visualSettings?.showBorder ?? true;
  const showImages = chartConfig?.visualSettings?.showImages ?? true;
  const showLabels = chartConfig?.visualSettings?.showLabels ?? false;

  const {
    currentTemplate,
    editorMode,
    setEditorMode,
    applyTemplate,
    originalCloudTemplateContent,
    generateMode,
  } = useTemplateStore(useShallow((s) => ({ currentTemplate: s.currentTemplate, editorMode: s.editorMode, setEditorMode: s.setEditorMode, applyTemplate: s.applyTemplate, originalCloudTemplateContent: s.originalCloudTemplateContent, generateMode: s.generateMode })))

  const { activeSidebarTab, setActiveSidebarTab } = useUIStore(useShallow((s) => ({ activeSidebarTab: s.activeSidebarTab, setActiveSidebarTab: s.setActiveSidebarTab })))
  const [visitedTabs, setVisitedTabs] = useState<Set<string>>(() => new Set([activeSidebarTab]))

  useEffect(() => {
    setVisitedTabs((prev) => {
      if (prev.has(activeSidebarTab)) return prev
      const next = new Set(prev)
      next.add(activeSidebarTab)
      return next
    })
  }, [activeSidebarTab])
  const contentPackage = useFormatGalleryStore(s => s.contentPackage)
  const openGallery = useFormatGalleryStore(s => s.openGallery)
  const openStyleGallery = useChartStyleStore(s => s.openGallery)

  // Determine if we have a "Current Cloud Template" available from snapshot
  const currentCloudTemplate = originalCloudTemplateContent?.id === "current-cloud-template"
    ? originalCloudTemplateContent
    : null



  const handleToggleFillArea = useCallback((checked: boolean) => {
    toggleFillArea()
    // Only update datasets if we need to change their fill property
    // Don't trigger individual dataset updates for simple toggles
  }, [toggleFillArea])

  const handleToggleShowBorder = useCallback((checked: boolean) => {
    toggleShowBorder()
    // Only update datasets if we need to change their border properties
    // Don't trigger individual dataset updates for simple toggles
  }, [toggleShowBorder])

  const handleToggleShowImages = useCallback((checked: boolean) => {
    toggleShowImages()
  }, [toggleShowImages])


  return (
    <div className={cn("h-full flex flex-col", isModern && "antialiased")}>
      <div className={cn("flex-1 overflow-y-auto", isModern ? "p-3.5 space-y-4" : "p-4 space-y-4")}>


        <div className="w-full">
          {/* Action buttons (Browse Formats & Chart Styles in same row) */}
          {((contentPackage && generateMode === 'format') || (chartData?.datasets?.length > 0)) && (
            <div className={cn("mb-3 flex items-center gap-2", isModern ? "px-0" : "px-1")}>
              {contentPackage && generateMode === 'format' && (
                <button
                  onClick={() => openGallery()}
                  className={cn(
                    "flex-1 min-w-0 flex items-center justify-center gap-1.5 text-xs font-medium rounded-lg transition-all shadow-sm cursor-pointer",
                    isModern
                      ? "h-8 px-2.5 text-indigo-700 bg-indigo-50/80 hover:bg-indigo-100/80 border border-indigo-200/80"
                      : "px-2 py-1.5 text-blue-600 bg-blue-50 hover:bg-blue-100 border border-blue-200"
                  )}
                  title="Formats"
                >
                  <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Formats</span>
                </button>
              )}

              {chartData?.datasets?.length > 0 && (
                <button
                  onClick={() => openStyleGallery(chartType)}
                  className={cn(
                    "flex-1 min-w-0 flex items-center justify-center gap-1.5 text-xs font-medium rounded-lg transition-all shadow-sm cursor-pointer",
                    isModern
                      ? "h-8 px-2.5 text-violet-700 bg-violet-50/80 hover:bg-violet-100/80 border border-violet-200/80"
                      : "px-2 py-1.5 text-violet-600 bg-violet-50 hover:bg-violet-100 border border-violet-200"
                  )}
                  title="Chart Styles"
                >
                  <Palette className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Chart Styles</span>
                </button>
              )}
            </div>
          )}

          <div
            className={cn(
              "grid w-full grid-cols-3 gap-1 h-auto",
              isModern
                ? "p-[3px] bg-slate-100/90 rounded-lg border border-slate-200/70"
                : "p-1 bg-gray-100 rounded-lg"
            )}
          >
            <button
              onClick={() => setActiveSidebarTab('general')}
              className={
                isModern
                  ? cn(
                      "text-xs py-1.5 rounded-[6px] transition-colors cursor-pointer",
                      activeSidebarTab === 'general'
                        ? "bg-white shadow-sm font-semibold text-slate-900"
                        : "text-slate-600 hover:text-slate-900 font-medium"
                    )
                  : `text-xs py-2 rounded-md transition-all ${activeSidebarTab === 'general' ? 'bg-white shadow-sm font-medium text-gray-900' : 'text-gray-500 hover:text-gray-700'}`
              }
            >General</button>
            <button
              onClick={() => setActiveSidebarTab('datasets')}
              className={
                isModern
                  ? cn(
                      "text-xs py-1.5 rounded-[6px] transition-colors cursor-pointer",
                      activeSidebarTab === 'datasets'
                        ? "bg-white shadow-sm font-semibold text-slate-900"
                        : "text-slate-600 hover:text-slate-900 font-medium"
                    )
                  : `text-xs py-2 rounded-md transition-all ${activeSidebarTab === 'datasets' ? 'bg-white shadow-sm font-medium text-gray-900' : 'text-gray-500 hover:text-gray-700'}`
              }
            >Data</button>
            <button
              onClick={() => setActiveSidebarTab('templates')}
              className={
                isModern
                  ? cn(
                      "text-xs py-1.5 rounded-[6px] transition-colors cursor-pointer",
                      activeSidebarTab === 'templates'
                        ? "bg-white shadow-sm font-semibold text-slate-900"
                        : "text-slate-600 hover:text-slate-900 font-medium"
                    )
                  : `text-xs py-2 rounded-md transition-all ${activeSidebarTab === 'templates' ? 'bg-white shadow-sm font-medium text-gray-900' : 'text-gray-500 hover:text-gray-700'}`
              }
            >Templates</button>
          </div>

          {visitedTabs.has('general') && (
          <div className={`mt-4 space-y-4 ${activeSidebarTab === 'general' ? 'block' : 'hidden'}`}>
            {/* Mode Toggle + Chart Type (inline) */}
            <div className="flex items-center gap-2">
              <div
                className={cn(
                  "flex items-center gap-0 flex-shrink-0",
                  isModern
                    ? "h-8 p-[3px] bg-slate-100/90 rounded-lg border border-slate-200/70"
                    : "bg-gray-100 rounded-full p-[2px] border border-gray-200"
                )}
              >
                <button
                  onClick={() => setEditorMode('chart')}
                  className={
                    isModern
                      ? cn(
                          "h-full px-2.5 text-xs leading-none rounded-[6px] flex items-center transition-colors cursor-pointer",
                          editorMode === 'chart'
                            ? "bg-white text-slate-900 font-semibold shadow-sm"
                            : "bg-transparent text-slate-600 hover:text-slate-900 font-medium"
                        )
                      : `px-2 py-1 text-xs font-medium rounded-full transition-all ${editorMode === 'chart' ? 'bg-blue-500 text-white shadow-sm' : 'bg-transparent text-gray-500 hover:text-gray-700'}`
                  }
                >Chart</button>
                <button
                  onClick={() => {
                    useTemplateStore.getState().requestTemplateTransition(() => {
                      if (!useFormatGalleryStore.getState().selectedFormatId) {
                        ensureDefaultFormatSelected(chartType || 'bar')
                        setActiveSidebarTab('templates')
                      }
                      useTemplateStore.getState().setGenerateMode('format')
                      useTemplateStore.getState().performEditorModeChange('template')
                    })
                  }}
                  className={
                    isModern
                      ? cn(
                          "h-full px-2.5 text-xs leading-none rounded-[6px] flex items-center transition-colors cursor-pointer",
                          editorMode === 'template'
                            ? "bg-white text-slate-900 font-semibold shadow-sm"
                            : "bg-transparent text-slate-600 hover:text-slate-900 font-medium"
                        )
                      : `px-2 py-1 text-xs font-medium rounded-full transition-all ${editorMode === 'template' ? 'bg-blue-500 text-white shadow-sm' : 'bg-transparent text-gray-500 hover:text-gray-700'}`
                  }
                >Template</button>
              </div>
              <Select value={chartType} onValueChange={(value: any) => setChartType(value)}>
                <SelectTrigger className={cn("flex-1 h-8 text-xs bg-white", isModern ? "border-slate-200/80 rounded-lg shadow-sm font-medium text-slate-700" : "border-gray-200")}>
                  <SelectValue placeholder="Type" />
                </SelectTrigger>
                <SelectContent className="z-[1001] max-h-[320px]">
                  {CATEGORIZED_CHART_TYPES.map((category, idx) => (
                    <div key={category.id}>
                      {idx > 0 && <SelectSeparator />}
                      <SelectGroup>
                        <SelectLabel className="text-[11px] font-bold uppercase tracking-wider text-slate-400 px-2 py-1">
                          {category.label}
                        </SelectLabel>
                        {category.charts.map((type) => (
                          <SelectItem key={type.value} value={type.value} className="text-xs py-1.5">
                            {type.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </div>
                  ))}
                </SelectContent>
              </Select>
            </div>


            {/* Compact Toggles (Single Row) */}
            <div
              className={
                isModern
                  ? "grid grid-cols-4 gap-1 p-2.5 rounded-xl bg-slate-50/80 border border-slate-200/70"
                  : "flex items-center justify-between gap-1 px-1 mb-2"
              }
            >
              <div className="flex flex-col items-center gap-1.5">
                <Switch
                  id="fill-toggle"
                  size="sm"
                  checked={fillArea}
                  onCheckedChange={handleToggleFillArea}
                  className={isModern ? undefined : "data-[state=unchecked]:bg-input/50"}
                />
                <Label htmlFor="fill-toggle" className={isModern ? "text-[11px] font-medium text-slate-600 cursor-pointer" : "text-xs text-gray-600"}>Fill</Label>
              </div>
              <div className="flex flex-col items-center gap-1.5">
                <Switch
                  id="border-toggle"
                  size="sm"
                  checked={showBorder}
                  onCheckedChange={(checked) => handleToggleShowBorder(checked)}
                  disabled={!fillArea}
                  className={isModern ? undefined : "data-[state=unchecked]:bg-input/50"}
                />
                <Label htmlFor="border-toggle" className={isModern ? "text-[11px] font-medium text-slate-600 cursor-pointer" : "text-xs text-gray-600"}>Border</Label>
              </div>
              <div className="flex flex-col items-center gap-1.5">
                <Switch
                  id="show-images-toggle"
                  size="sm"
                  checked={showImages}
                  onCheckedChange={handleToggleShowImages}
                  className={isModern ? undefined : "data-[state=unchecked]:bg-input/50"}
                />
                <Label htmlFor="show-images-toggle" className={isModern ? "text-[11px] font-medium text-slate-600 cursor-pointer" : "text-xs text-gray-600"}>Image</Label>
              </div>
              <div className="flex flex-col items-center gap-1.5">
                <Switch
                  id="show-labels-toggle"
                  size="sm"
                  checked={showLabels}
                  onCheckedChange={toggleShowLabels}
                  className={isModern ? undefined : "data-[state=unchecked]:bg-input/50"}
                />
                <Label htmlFor="show-labels-toggle" className={isModern ? "text-[11px] font-medium text-slate-600 cursor-pointer" : "text-xs text-gray-600"}>Label</Label>
              </div>
            </div>

            {/* Responsive Animations Panel */}
            <ResponsiveAnimationsPanel />
          </div>
          )}

          {visitedTabs.has('datasets') && (
          <div className={`mt-3 ${activeSidebarTab === 'datasets' ? 'block' : 'hidden'}`}>
            <DatasetsSlicesPanel showAppearanceTabs={true} />
          </div>
          )}



          {visitedTabs.has('templates') && (
          <div className={`mt-3 ${activeSidebarTab === 'templates' ? 'block' : 'hidden'}`}>
            <TemplateListTab mode="aichat" />
          </div>
          )}
        </div>
      </div>
    </div>
  )
}