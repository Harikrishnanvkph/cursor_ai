"use client"

import { useShallow } from "zustand/react/shallow"
import { cn } from "@/lib/utils"
import { useChartStore } from "@/lib/chart-store"
import { useTemplateStore } from "@/lib/template-store"
import { useFormatGalleryStore, ensureDefaultFormatSelected } from "@/lib/stores/format-gallery-store"
import { useEditorSidebarContext } from "@/components/editor/editor-sidebar-context"
import { HistoryDropdown } from "@/components/history-dropdown"
import {
  AlignEndHorizontal,
  CircleDot,
  Database,
  Grid,
  PanelTop,
  Tag,
  Layers,
  SlidersHorizontal,
  PanelLeft,
  FileText,
  Type,
  BarChart3,
  LayoutGrid,
  ArrowLeft,
  ArrowLeftRight,
  Palette,
  SquareDashed,
  LayoutTemplate,
  Component,
  History,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

interface SidebarProps {
  activeTab: string
  onTabChange: (tab: string) => void
  onToggleLeftSidebar?: () => void
  isLeftSidebarCollapsed?: boolean
}

// ═══════════════════════════════════════════
// Chart Mode Tabs (original)
// ═══════════════════════════════════════════
const CHART_TABS = [
  { id: "types_toggles", label: "General", icon: AlignEndHorizontal },
  { id: "datasets_slices", label: "Data", icon: Database },
  { id: "points", label: "Points", icon: CircleDot },
  { id: "styling", label: "Style", icon: Palette },
  { id: "axes", label: "Axes", icon: Grid },
  { id: "decorations", label: "Graphics", icon: Component },
  { id: "advanced", label: "More", icon: SlidersHorizontal },
]

// ═══════════════════════════════════════════
// Template/Format Mode Tabs (Level 1)
// ═══════════════════════════════════════════
const TEMPLATE_TABS = [
  { id: "tpl_templates", label: "Template", icon: FileText },
  { id: "tpl_format_zones", label: "Selected Template", icon: LayoutGrid },
  { id: "tpl_theme", label: "Theme", icon: Palette },
  { id: "tpl_chart_zone", label: "Chart", icon: BarChart3 },
  { id: "tpl_decorations", label: "Graphics", icon: Component },
  { id: "tpl_background", label: "Bg", icon: SquareDashed },
]

// ═══════════════════════════════════════════
// Template Chart Inspector Tabs (Level 2 — stays in Template Mode)
// ═══════════════════════════════════════════
const TEMPLATE_CHART_TABS = [
  { id: "tpl_chart_general", label: "General", icon: AlignEndHorizontal },
  { id: "tpl_chart_data", label: "Data", icon: Database },
  { id: "tpl_chart_points", label: "Points", icon: CircleDot },
  { id: "tpl_chart_styling", label: "Style", icon: Palette },
  { id: "tpl_chart_axes", label: "Axes", icon: Grid },
  { id: "tpl_chart_advanced", label: "More", icon: SlidersHorizontal },
]

// Export for use in editor/page.tsx
export { CHART_TABS, TEMPLATE_TABS, TEMPLATE_CHART_TABS }

export function getVisibleTemplateTabs(_selectedFormatId: string | null, templateSidebarView: 'template' | 'chart' = 'template') {
  return templateSidebarView === 'chart' ? TEMPLATE_CHART_TABS : TEMPLATE_TABS
}

export function Sidebar({ activeTab, onTabChange, onToggleLeftSidebar, isLeftSidebarCollapsed }: SidebarProps) {
  const { sidebarView, setSidebarView, templateSidebarView, openTemplateChartInspector, exitTemplateChartInspector } = useEditorSidebarContext()
  const {
    chartMode,
    chartData,
    activeDatasetIndex,
    setActiveDatasetIndex,
    groups,
    activeGroupId,
    setActiveGroupId
  } = useChartStore(useShallow(s => ({
    chartMode: s.chartMode,
    chartData: s.chartData,
    activeDatasetIndex: s.activeDatasetIndex,
    setActiveDatasetIndex: s.setActiveDatasetIndex,
    groups: s.groups,
    activeGroupId: s.activeGroupId,
    setActiveGroupId: s.setActiveGroupId,
  })))

  const { editorMode, setEditorMode, currentTemplate } = useTemplateStore(useShallow(s => ({
    editorMode: s.editorMode,
    setEditorMode: s.setEditorMode,
    currentTemplate: s.currentTemplate,
  })))
  const selectedFormatId = useFormatGalleryStore(s => s.selectedFormatId)

  const datasets = chartData.datasets || []
  const isTemplateMode = editorMode === 'template'
  const hasActiveDataset =
    datasets.length > 0 &&
    (chartMode === 'single' ||
      datasets.some(
        (ds: any) =>
          ds?.mode === 'grouped' &&
          (ds.groupId === activeGroupId || (!ds.groupId && activeGroupId === 'default'))
      ))

  // Filter and order template tabs dynamically, or use default chart tabs
  const visibleTabs = isTemplateMode
    ? getVisibleTemplateTabs(selectedFormatId, templateSidebarView)
    : CHART_TABS

  const handleBackToChart = () => {
    setEditorMode('chart')
    onTabChange('types_toggles')
  }

  return (
    <div className="h-full bg-white border-r border-gray-200 p-3 flex flex-col overflow-hidden">
      {/* ── View Toggle: Tools vs Recents ── */}
      <div className="grid grid-cols-2 p-1 bg-slate-100/90 rounded-lg mb-3 flex-shrink-0 border border-slate-200/60">
        <button
          type="button"
          onClick={() => setSidebarView('tools')}
          className={cn(
            "flex items-center justify-center py-1.5 text-xs font-semibold rounded-md transition-all cursor-pointer",
            sidebarView === 'tools'
              ? "bg-white text-slate-800 shadow-2xs font-semibold"
              : "text-slate-500 hover:text-slate-700"
          )}
        >
          Tools
        </button>
        <button
          type="button"
          onClick={() => setSidebarView('recents')}
          className={cn(
            "flex items-center justify-center py-1.5 text-xs font-semibold rounded-md transition-all cursor-pointer",
            sidebarView === 'recents'
              ? "bg-white text-slate-800 shadow-2xs font-semibold"
              : "text-slate-500 hover:text-slate-700"
          )}
        >
          Recents
        </button>
      </div>

      {sidebarView === 'tools' ? (
        <>
          {(isTemplateMode || activeTab !== 'datasets_slices' || onToggleLeftSidebar) && (
            <div className={cn(
              "flex items-center flex-shrink-0 gap-2 mb-4",
              !onToggleLeftSidebar && "pt-1 mb-3"
            )}>
              <div className="flex-1 min-w-0">
                {isTemplateMode ? (
                  // Template mode header
                  <div className="h-8 flex items-center px-3 bg-amber-50 border border-amber-200 rounded-lg shadow-sm">
                    <span className="text-[10px] font-black text-amber-600 uppercase tracking-widest truncate">
                      {selectedFormatId ? '🎨 Format Editor' : '📄 Template Editor'}
                    </span>
                  </div>
                ) : activeTab !== 'datasets_slices' ? (
                  // Chart mode header (hidden inside Data tab)
                  <>
                    {!hasActiveDataset ? (
                      <button
                        type="button"
                        onClick={() => onTabChange('datasets_slices')}
                        className="w-full h-9 flex items-center gap-1.5 px-2.5 bg-slate-50 border border-gray-200 rounded-lg text-left hover:bg-slate-100 cursor-pointer"
                        title="Go to Data to add a dataset"
                      >
                        <Database className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="text-[11px] font-medium text-slate-600 truncate">No dataset selected</span>
                      </button>
                    ) : chartMode === 'single' ? (
                      <div className="relative">
                        <label className="absolute -top-2 left-2.5 px-1 text-[10px] font-medium bg-white text-gray-500 z-10 leading-none select-none pointer-events-none">
                          Datasets
                        </label>
                        <Select
                          value={activeDatasetIndex.toString()}
                          onValueChange={(val) => setActiveDatasetIndex(parseInt(val))}
                        >
                          <SelectTrigger className="h-9 text-xs bg-white border-gray-200 hover:bg-gray-50/60 transition-colors shadow-none rounded-md">
                            <SelectValue placeholder="Select dataset" />
                          </SelectTrigger>
                          <SelectContent>
                            {datasets.map((ds: any, i) => (
                              <SelectItem key={i} value={i.toString()}>
                                {ds.sourceTitle || ds.label || `Dataset ${i + 1}`}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    ) : (
                      <div className="relative">
                        <label className="absolute -top-2 left-2.5 px-1 text-[10px] font-medium bg-white text-gray-500 z-10 leading-none select-none pointer-events-none">
                          Groups
                        </label>
                        <Select
                          value={activeGroupId}
                          onValueChange={setActiveGroupId}
                        >
                          <SelectTrigger className="h-9 text-xs bg-white border-gray-200 hover:bg-gray-50/60 transition-colors shadow-none rounded-md">
                            <SelectValue placeholder="Select group" />
                          </SelectTrigger>
                          <SelectContent>
                            {groups.map((group) => (
                              <SelectItem key={group.id} value={group.id}>
                                {group.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    )}
                  </>
                ) : null}
              </div>

              {onToggleLeftSidebar && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={onToggleLeftSidebar}
                  className="h-9 w-9 p-0 hover:bg-gray-200 hover:shadow-sm transition-all duration-200 rounded-lg flex-shrink-0"
                title={isLeftSidebarCollapsed ? "Expand Left Sidebar" : "Collapse Left Sidebar"}
              >
                <PanelLeft className="h-4 w-4 text-slate-500 hover:text-slate-700 transition-colors" />
              </Button>
            )}
          </div>
          )}

          <nav className="space-y-1 flex-1 overflow-y-auto">
            {isTemplateMode && templateSidebarView === 'chart' && (
              <button
                type="button"
                onClick={() => {
                  exitTemplateChartInspector('tpl_templates')
                  onTabChange('tpl_templates')
                }}
                className="w-full flex items-center gap-2 px-3 py-2 mb-2 rounded-lg text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 transition-colors cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
                <span>Back to Template</span>
              </button>
            )}
            {visibleTabs.map((tab) => {
              const Icon = tab.icon
              return (
                <button
                  key={tab.id}
                  onClick={() => {
                    if (isTemplateMode && tab.id === 'tpl_chart_zone') {
                      openTemplateChartInspector('tpl_chart_data')
                      onTabChange('tpl_chart_data')
                      return
                    }
                    if (tab.id === 'templates') {
                      useTemplateStore.getState().requestTemplateTransition(() => {
                        const templateStore = useTemplateStore.getState()
                        ensureDefaultFormatSelected(useChartStore.getState().chartType || 'bar')
                        templateStore.setGenerateMode('format')
                        templateStore.performEditorModeChange('template')
                        onTabChange('tpl_templates')
                      })
                    } else {
                      onTabChange(tab.id)
                    }
                  }}
                  className={cn(
                    "w-full flex items-center gap-2 px-3 py-2.5 rounded-lg text-left transition-all duration-200 text-sm border",
                    activeTab === tab.id
                      ? isTemplateMode
                        ? "bg-amber-50 text-amber-700 border-amber-200 shadow-sm"
                        : "bg-blue-50 text-blue-700 border-blue-200 shadow-sm"
                      : "text-gray-600 hover:bg-gray-50 hover:text-gray-900 border-transparent",
                  )}
                >
                  <Icon className="h-4 w-4 flex-shrink-0" />
                  <span className="font-medium truncate">{tab.label}</span>
                </button>
              )
            })}
          </nav>
        </>
      ) : (
        /* ── Recents / History Inlined View ── */
        <div className="flex-1 -mx-3 -mb-3 overflow-hidden flex flex-col min-h-0">
          <HistoryDropdown variant="sidebar" />
        </div>
      )}
    </div>
  )
}
