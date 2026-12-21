"use client"

import { Suspense, useState, useEffect, useMemo, useRef } from "react"
import { useShallow } from "zustand/react/shallow"
import { Sidebar, CHART_TABS, TEMPLATE_TABS, getVisibleTemplateTabs } from "@/components/sidebar"
import { ChartPreview } from "@/components/chart-preview"
import { ConfigPanel } from "@/components/config-panel"
import { PanelErrorBoundary } from "@/components/ui/panel-error-boundary"
import { useChartStore, getDefaultConfigForType, prepareChartDataForSave } from "@/lib/chart-store"
import type { SupportedChartType } from "@/lib/chart-defaults"
import { saveChartToCloud } from "@/lib/save-utils"
import { useChartActions } from "@/lib/hooks/use-chart-actions"
import { useTemplateStore } from "@/lib/template-store"
import { useAuth } from "@/components/auth/AuthProvider"
import { dataService } from "@/lib/data-service"
import { Button } from "@/components/ui/button"
import { SimpleProfileDropdown } from "@/components/ui/simple-profile-dropdown"
import { ArrowLeft, Sparkles, AlignEndHorizontal, Database, Palette, Grid, Tag, Layers, Settings, Menu, Download, ChevronLeft, ChevronRight, FileText, Save, X, Loader2, Plus, Info, LayoutDashboard, MessageSquare, Edit3, BarChart2, SlidersHorizontal, PanelLeft, PanelRight, SquarePen, ExternalLink, Share2, Copy, MoreVertical, Pencil, Check, Cloud, Trash2, ChevronDown, Maximize2, Eye, FileImage, ImageIcon, FileCode, Ellipsis, Camera, RotateCcw, ScanSearch, Grip, Upload } from "lucide-react"
import { useLoupeStore } from "@/lib/stores/loupe-store"
import React from "react"
import Link from "next/link"
import dynamic from "next/dynamic"
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu"
import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue } from "@/components/ui/select"
import { STANDARD_CHART_TYPES, THREE_D_CHART_TYPES } from "@/lib/chart-types"
import { useChartExport } from "@/lib/hooks/use-chart-export"
import { useChartRename, getEffectiveChartTitle, resolveActiveCloudConversationId } from "@/lib/hooks/use-chart-rename"
import { HistoryDropdown } from "@/components/history-dropdown"
import { useChatStore } from "@/lib/chat-store"
import { useEditorSidebarContext } from "@/components/editor/editor-sidebar-context"
import { useHistoryStore } from "@/lib/history-store"
import { useRouter, useSearchParams } from "next/navigation"
import { toast } from "sonner"
import { clearCurrentChart } from "@/lib/storage-utils"
import { useFormatGalleryStore } from "@/lib/stores/format-gallery-store"
import { useTemplateWorkspaceStore } from "@/lib/stores/template-workspace-store"
import { useDecorationStore, collectDecorationBlobUrls } from "@/lib/stores/decoration-store"
import { cleanupUnreferencedDecorationFiles } from "@/lib/stores/decoration-file-registry"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import type { ChartDimensions } from "@/components/dialogs/chart-setup-dialog"
import { DatasetService } from "@/lib/services/dataset-service"
import { GroupService } from "@/lib/services/group-service"
import { applyPresetToChart } from "@/lib/chart-style-engine"
import type { PresetCategory } from "@/lib/chart-style-types"
import { getPresetById } from "@/lib/chart-style-defaults"
import { useChartStyleStore } from "@/lib/stores/chart-style-store"
import { useSnapStateStore } from "@/lib/stores/snap-state-store"
import { useSettingsStore } from "@/lib/stores/settings-store"
import { useUIStore } from "@/lib/stores/ui-store"
import { useZoomPan } from "@/lib/hooks/use-zoom-pan"
import { clearChartWorkspace } from "@/lib/services/workspace-clear-service"
import { ModernEditorTopBar } from "@/components/editor/modern-editor-topbar"
import { ModernLeftSidebar } from "@/components/editor/modern-left-sidebar"
import { ModernWorkspaceBottomBar } from "@/components/editor/modern-workspace-bottombar"
import { MobileModernEditor } from "@/components/editor/mobile-modern-editor"

const ConfirmDialog = dynamic(() => import("@/components/ui/confirm-dialog").then(m => m.ConfirmDialog), { ssr: false })
const SaveChartDialog = dynamic(() => import("@/components/ui/save-chart-dialog").then(m => m.SaveChartDialog), { ssr: false })
const ClearChartDialog = dynamic(() => import("@/components/dialogs/clear-chart-dialog").then(m => m.ClearChartDialog), { ssr: false })
const EditorWelcomeScreen = dynamic(() => import("@/components/editor-welcome-screen").then(m => m.EditorWelcomeScreen), { ssr: false })
const TemplateWelcomeScreen = dynamic(() => import("@/components/template-welcome-screen").then(m => m.TemplateWelcomeScreen), { ssr: false })
const ChartSetupDialog = dynamic(() => import("@/components/dialogs/chart-setup-dialog").then(m => m.ChartSetupDialog), { ssr: false })
const UpdatePresetDialog = dynamic(() => import("@/components/chart-style-gallery/update-preset-dialog").then(m => m.UpdatePresetDialog), { ssr: false })

import {
  useChartConfig,
  useChartType,
  useChartData,
  useHasJSON,
  useCurrentSnapshotId
} from "@/lib/hooks/use-chart-state"
import { useIsMobile576, useIsTablet, useScreenDimensions } from "@/lib/hooks/use-screen-dimensions"
import { parseDimension } from "@/lib/utils/dimension-utils"


export default function EditorPage() {
  return (
    <Suspense fallback={null}>
      <EditorPageContent />
    </Suspense>
  )
}

function EditorPageContent() {
  const {
    editPresetId,
    setEditPresetId,
    isBuiltInPreset,
    setIsBuiltInPreset,
    presetMetadata,
    setPresetMetadata
  } = useChartStyleStore(useShallow(s => ({
    editPresetId: s.editPresetId,
    setEditPresetId: s.setEditPresetId,
    isBuiltInPreset: s.isBuiltInPreset,
    setIsBuiltInPreset: s.setIsBuiltInPreset,
    presetMetadata: s.presetMetadata,
    setPresetMetadata: s.setPresetMetadata,
  })))
  const [showUpdatePresetDialog, setShowUpdatePresetDialog] = useState(false)
  const canvasBgType = useUIStore(s => s.canvasBgType)
  const canvasBgColor = useUIStore(s => s.canvasBgColor)

  // Helper function to load compatible dummy data for chart type
  const generateDummyDataForType = (type: string): any => {
    const isArcType = ['pie', 'doughnut', 'polarArea', 'pie3d', 'doughnut3d', 'gauge'].includes(type);
    if (isArcType) {
      return {
        labels: ["Category A", "Category B", "Category C", "Category D", "Category E"],
        datasets: [{
          label: "Sample Data",
          data: [30, 20, 15, 25, 10],
          chartType: type,
        }]
      };
    }

    if (type === 'scatter') {
      return {
        labels: ["P1", "P2", "P3", "P4", "P5", "P6", "P7"],
        datasets: [{
          label: "Scatter Sample",
          data: [
            { x: 10, y: 20 },
            { x: 15, y: 35 },
            { x: 22, y: 15 },
            { x: 28, y: 45 },
            { x: 35, y: 30 },
            { x: 42, y: 55 },
            { x: 50, y: 40 },
          ],
          chartType: 'scatter',
        }]
      };
    }

    if (type === 'bubble') {
      return {
        labels: ["P1", "P2", "P3", "P4", "P5", "P6"],
        datasets: [{
          label: "Bubble Sample",
          data: [
            { x: 10, y: 20, r: 8 },
            { x: 18, y: 32, r: 14 },
            { x: 25, y: 15, r: 10 },
            { x: 32, y: 42, r: 16 },
            { x: 40, y: 28, r: 12 },
            { x: 48, y: 50, r: 9 },
          ],
          chartType: 'bubble',
        }]
      };
    }

    if (type === 'waterfall') {
      return {
        labels: ["Start", "Q1 Sales", "Refunds", "Q2 Sales", "Tax", "Net"],
        datasets: [{
          label: "Cashflow",
          data: [100, 30, -10, 45, -15, 150],
          chartType: "waterfall",
        }]
      };
    }

    if (type === 'gauge') {
      return {
        labels: ["Speed"],
        datasets: [{
          label: "Value",
          data: [65],
          chartType: "gauge",
        }]
      };
    }

    return {
      labels: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
      datasets: [{
        label: "Sample Dataset",
        data: [12, 19, 3, 5, 2, 8, 15],
        chartType: type,
      }]
    };
  };

  const generateDummyGroupedData = (type: string): any => {
    return {
      labels: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
      datasets: [
        {
          label: "Dataset A",
          data: [12, 19, 3, 5, 2, 8, 15],
          chartType: type,
          groupId: "default",
        },
        {
          label: "Dataset B",
          data: [7, 11, 5, 8, 3, 10, 12],
          chartType: type,
          groupId: "default",
        }
      ]
    };
  };

  const exitPresetEditMode = () => {
    setEditPresetId(null)
    setPresetMetadata(null)
    setIsBuiltInPreset(false)
    router.replace("/editor")
  }

  const handlePresetUpdateSuccess = (newDbId?: string) => {
    setShowUpdatePresetDialog(false)
    if (newDbId && isBuiltInPreset) {
      setEditPresetId(newDbId)
      setIsBuiltInPreset(false)
      router.replace(`/editor?editPresetId=${newDbId}`)
    }
    const idToFetch = newDbId || editPresetId
    if (idToFetch) {
      dataService.getChartStylePreset(idToFetch).then((res) => {
        if (res.data) {
          setPresetMetadata({
            name: res.data.name,
            description: res.data.description || '',
            category: res.data.category || 'minimal',
            tags: res.data.tags || [],
            isOfficial: res.data.is_official || false,
          })
        }
      }).catch(console.error)
    }
  }

  const loadPresetForEditing = async (id: string) => {
    try {
      let parsedPreset: any = null
      let presetName = ''
      let isBuiltIn = false

      // Try database first so DB customizations take priority over hardcoded defaults
      let res: any = null
      const builtInPreset = getPresetById(id)

      try {
        res = await dataService.getChartStylePreset(id)
      } catch (err) {
        res = { error: err }
      }

      if (res && !res.error && res.data) {
        const rawPreset = res.data
        presetName = rawPreset.name
        isBuiltIn = false

        setPresetMetadata({
          name: rawPreset.name,
          description: rawPreset.description || '',
          category: rawPreset.category || 'minimal',
          tags: rawPreset.tags || [],
          isOfficial: rawPreset.is_official || false,
        })

        parsedPreset = {
          id: rawPreset.id,
          name: rawPreset.name,
          description: rawPreset.description || '',
          chartType: rawPreset.chart_type,
          colorStrategy: rawPreset.color_strategy,
          configSnapshot: rawPreset.config_snapshot || {},
          datasetStyle: rawPreset.dataset_style || {},
          dimensions: rawPreset.dimensions || null,
          category: rawPreset.category || 'minimal',
          tags: rawPreset.tags || [],
          isOfficial: rawPreset.is_official || false,
          sortOrder: rawPreset.sort_order || 100,
        }
      } else {
        // Fallback to hardcoded built-in presets
        if (!builtInPreset) throw new Error("Preset not found in database or built-in defaults")

        presetName = builtInPreset.name
        isBuiltIn = true

        setPresetMetadata({
          name: builtInPreset.name,
          description: builtInPreset.description || '',
          category: builtInPreset.category || 'minimal',
          tags: builtInPreset.tags || [],
          isOfficial: builtInPreset.isOfficial || false,
        })

        parsedPreset = {
          id: builtInPreset.id,
          name: builtInPreset.name,
          description: builtInPreset.description || '',
          chartType: builtInPreset.chartType,
          colorStrategy: builtInPreset.colorStrategy,
          configSnapshot: builtInPreset.configSnapshot || {},
          datasetStyle: builtInPreset.datasetStyle || {},
          dimensions: builtInPreset.dimensions || null,
          category: builtInPreset.category || 'minimal',
          tags: builtInPreset.tags || [],
          isOfficial: builtInPreset.isOfficial || false,
          sortOrder: builtInPreset.sortOrder || 100,
        }
      }

      setIsBuiltInPreset(isBuiltIn)

      const dummy = parsedPreset.colorStrategy.mode === 'grouped'
        ? generateDummyGroupedData(parsedPreset.chartType)
        : generateDummyDataForType(parsedPreset.chartType)

      // Apply preset styles and ensure preset dimensions are respected
      const result = applyPresetToChart(parsedPreset, dummy, parsedPreset.configSnapshot, {
        applyDimensions: !!parsedPreset.dimensions,
      })

      // Always edit presets inside isolated Chart Mode
      useTemplateStore.getState().performEditorModeChange('chart')
      clearCurrentChart()
      clearMessages()
      startNewConversation()
      
      useChartStore.setState({
        chartType: result.chartType as any,
        chartData: result.chartData,
        chartConfig: result.chartConfig,
        hasJSON: true,
        chartMode: parsedPreset.colorStrategy.mode === 'grouped' ? 'grouped' : 'single',
      })
      setHasJSON(true)

      // Initialize canvas dimensions if defined on preset
      if (parsedPreset.dimensions?.width && parsedPreset.dimensions?.height) {
        useChartStore.getState().initializeChartDimensions(
          parsedPreset.dimensions.width,
          parsedPreset.dimensions.height,
          false
        )
      }
      
      setActiveTab('styling')
      toast.success(`Preset "${presetName}" loaded for editing with dummy data!${isBuiltIn ? ' (Built-in template)' : ''}`)
    } catch (err: any) {
      console.error("Failed to load preset for editing:", err)
      toast.error(err.message || "Failed to load preset")
    }
  }

  // ── Decoration store isolation ──
  // When entering the editor via client-side navigation, force rehydrate to flush
  // any format-builder shapes. Skip on hard refresh to prevent hydration race conditions.
  useEffect(() => {
    if (useDecorationStore.persist?.hasHydrated()) {
      useDecorationStore.persist?.rehydrate?.()
    }
    return () => {
      const referenced = collectDecorationBlobUrls(useDecorationStore.getState())
      cleanupUnreferencedDecorationFiles(referenced)
    }
  }, [])

  const { user, sessionReady, signOut } = useAuth()
  const router = useRouter()
  const searchParams = useSearchParams()
  const {
    activeTab,
    setActiveTab,
    leftSidebarCollapsed,
    setLeftSidebarCollapsed,
    sidebarView,
    setSidebarView,
    templateSidebarView,
    setTemplateSidebarView,
    openTemplateChartInspector,
    exitTemplateChartInspector,
    requestSubTab,
  } = useEditorSidebarContext()
  const [rightSidebarCollapsed, setRightSidebarCollapsed] = useState(false)
  const chartConfig = useChartConfig()
  const chartType = useChartType()
  const chartData = useChartData()
  const hasData = chartData?.datasets?.length > 0
  const hasJSON = useHasJSON()
  const currentSnapshotId = useCurrentSnapshotId()

  const activeDraft = useTemplateWorkspaceStore((s) =>
    s.activeDraftId ? s.drafts.find((d) => d.id === s.activeDraftId) || null : null
  )

  // Track whether chart, template workspace, template, format gallery, and chat stores have finished IDB hydration.
  const [storeHydrated, setStoreHydrated] = useState(() =>
    Boolean(
      (useChartStore.persist as any)?.hasHydrated?.() &&
      (useTemplateWorkspaceStore.persist as any)?.hasHydrated?.() &&
      (useTemplateStore.persist as any)?.hasHydrated?.() &&
      (useFormatGalleryStore.persist as any)?.hasHydrated?.() &&
      (useChatStore.persist as any)?.hasHydrated?.()
    )
  )

  useEffect(() => {
    const checkHydrated = () =>
      Boolean(
        (useChartStore.persist as any)?.hasHydrated?.() &&
        (useTemplateWorkspaceStore.persist as any)?.hasHydrated?.() &&
        (useTemplateStore.persist as any)?.hasHydrated?.() &&
        (useFormatGalleryStore.persist as any)?.hasHydrated?.() &&
        (useChatStore.persist as any)?.hasHydrated?.()
      )

    if (checkHydrated()) {
      setStoreHydrated(true)
      useTemplateWorkspaceStore.getState().reconcileWorkspaceOnHydration()
      return
    }
    const onDone = () => {
      if (checkHydrated()) {
        setStoreHydrated(true)
        useTemplateWorkspaceStore.getState().reconcileWorkspaceOnHydration()
      }
    }
    const unsubChart = (useChartStore.persist as any)?.onFinishHydration?.(onDone)
    const unsubTplWs = (useTemplateWorkspaceStore.persist as any)?.onFinishHydration?.(onDone)
    const unsubTpl = (useTemplateStore.persist as any)?.onFinishHydration?.(onDone)
    const unsubFmt = (useFormatGalleryStore.persist as any)?.onFinishHydration?.(onDone)
    const unsubChat = (useChatStore.persist as any)?.onFinishHydration?.(onDone)
    const fallback = setTimeout(() => {
      setStoreHydrated(true)
      useTemplateWorkspaceStore.getState().reconcileWorkspaceOnHydration()
    }, 300)
    return () => {
      clearTimeout(fallback)
      unsubChart?.()
      unsubTplWs?.()
      unsubTpl?.()
      unsubFmt?.()
      unsubChat?.()
    }
  }, [])

  // Actions (stable functions, safe to pick from store)
  const resetChart = useChartStore(s => s.resetChart)
  const setHasJSON = useChartStore(s => s.setHasJSON)
  const setCurrentSnapshotId = useChartStore(s => s.setCurrentSnapshotId)

  const { updateChartConfig, setChartType } = useChartActions()
  const { 
    setEditorMode, 
    currentTemplate, 
    editorMode, 
    syncTemplatesFromCloud, 
  } = useTemplateStore(useShallow(s => ({
    setEditorMode: s.setEditorMode,
    currentTemplate: s.currentTemplate,
    editorMode: s.editorMode,
    syncTemplatesFromCloud: s.syncTemplatesFromCloud,
  })))

  const hasWorkspaceContent =
    editorMode === 'template'
      ? Boolean(activeDraft || currentTemplate || hasJSON)
      : hasJSON

  // Keep decoration store isolated correctly based on active editor mode (reactive subscription)
  useEffect(() => {
    if (useDecorationStore.persist?.hasHydrated()) {
      useDecorationStore.getState().setActiveMode(editorMode)
    }
  }, [editorMode])
  const { selectedFormatId, contentPackage, formats, userFormats, selectedFormatSnapshot } = useFormatGalleryStore(useShallow(s => ({
    selectedFormatId: s.selectedFormatId,
    contentPackage: s.contentPackage,
    formats: s.formats,
    userFormats: s.userFormats,
    selectedFormatSnapshot: s.selectedFormatSnapshot,
  })))
  const { messages, clearMessages, startNewConversation, setBackendConversationId } = useChatStore(useShallow(s => ({
    messages: s.messages,
    clearMessages: s.clearMessages,
    startNewConversation: s.startNewConversation,
    setBackendConversationId: s.setBackendConversationId,
  })))
  const editorInterface = useSettingsStore(s => s.editorInterface)
  const isModern = editorInterface === "modern"
  const originalCloudDimensions = useChartStore(s => s.originalCloudDimensions)
  const chartContainerRef = useRef<HTMLDivElement>(null)
  const zoomPan = useZoomPan()
  const rename = useChartRename()
  const exports = useChartExport({
    onToggleLeftSidebar: () => setLeftSidebarCollapsed((v) => !v),
    isLeftSidebarCollapsed: leftSidebarCollapsed,
  })
  const [exportExpanded, setExportExpanded] = useState(false)
  const [headerExportQuality, setHeaderExportQuality] = useState(4)
  const [shareExpanded, setShareExpanded] = useState(false)
  // Sync sidebar tab when changing editor mode
  useEffect(() => {
    if (editorMode === 'chart') {
      if (activeTab.startsWith('tpl_')) {
        setActiveTab('types_toggles')
      }
      if (templateSidebarView !== 'template') {
        setTemplateSidebarView('template')
      }
    } else if (editorMode === 'template') {
      if (!activeTab.startsWith('tpl_')) {
        setActiveTab('tpl_templates')
      }
    }
  }, [editorMode, activeTab, setActiveTab, templateSidebarView, setTemplateSidebarView])

  const activeConfig = useChartStore(s => {
    if (s.chartMode === 'single') {
      const ds = s.chartData.datasets[s.activeDatasetIndex];
      return ds?.chartConfig ?? s.chartConfig;
    }
    const group = s.groups?.find(g => g.id === s.activeGroupId);
    return group?.chartConfig ?? s.chartConfig;
  });

  const renderedFormat = useMemo(() => {
    if (!selectedFormatId || !contentPackage) return null;
    return selectedFormatSnapshot 
      || [...formats, ...userFormats].find(f => f.id === selectedFormatId);
  }, [selectedFormatId, contentPackage, selectedFormatSnapshot, formats, userFormats]);

  const parseDim = (val: any): number | null => {
    if (typeof val === 'number') return val;
    if (typeof val === 'string') {
      const parsed = parseInt(val);
      if (!isNaN(parsed)) return parsed;
    }
    return null;
  };

  const getAspectRatio = (width: number, height: number): string => {
    const gcd = (a: number, b: number): number => {
      return b === 0 ? a : gcd(b, a % b);
    };
    const divisor = gcd(width, height);
    const rX = width / divisor;
    const rY = height / divisor;
    
    const ratio = width / height;
    if (Math.abs(ratio - 1) < 0.02) return '1:1';
    if (Math.abs(ratio - 16/9) < 0.02) return '16:9';
    if (Math.abs(ratio - 4/3) < 0.02) return '4:3';
    if (Math.abs(ratio - 3/2) < 0.02) return '3:2';
    if (Math.abs(ratio - 4/5) < 0.02) return '4:5';
    if (Math.abs(ratio - 9/16) < 0.02) return '9:16';
    
    return `${rX}:${rY}`;
  };

  const getChartTypeName = (type: string): string => {
    switch (type) {
      case 'bar': return 'Bar';
      case 'bar3d': return '3D Bar';
      case 'line': return 'Line';
      case 'area': return 'Area';
      case 'pie': return 'Pie';
      case 'pie3d': return '3D Pie';
      case 'doughnut': return 'Doughnut';
      case 'doughnut3d': return '3D Doughnut';
      case 'polarArea': return 'Polar Area';
      case 'radar': return 'Radar';
      case 'scatter': return 'Scatter';
      case 'bubble': return 'Bubble';
      case 'waterfall': return 'Waterfall';
      case 'gauge': return 'Gauge';
      default: return type ? type.charAt(0).toUpperCase() + type.slice(1) : 'Unknown';
    }
  };

  // We no longer have local leftSidebarCollapsed here since it's in context
  const [mobilePanel, setMobilePanel] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [isSharingLink, setIsSharingLink] = useState(false)
  const [showSaveConfirmDialog, setShowSaveConfirmDialog] = useState(false)
  const [showSetupDialog, setShowSetupDialog] = useState(false)
  const [plusModalType, setPlusModalType] = useState<'single' | 'grouped' | null>(null)
  const [showSaveChartDialog, setShowSaveChartDialog] = useState(false)
  const [showClearDialog, setShowClearDialog] = useState(false)
  const [currentChartName, setCurrentChartName] = useState<string>("")

  useEffect(() => {
    const handleOpenAddDataset = () => {
      setPlusModalType('single');
    };
    const handleOpenNewGroup = () => {
      setPlusModalType('grouped');
    };
    window.addEventListener('openAddDatasetModal', handleOpenAddDataset);
    window.addEventListener('openNewGroupModal', handleOpenNewGroup);
    return () => {
      window.removeEventListener('openAddDatasetModal', handleOpenAddDataset);
      window.removeEventListener('openNewGroupModal', handleOpenNewGroup);
    };
  }, []);

  const handleCopyShareLink = async () => {
    if (!currentSnapshotId) {
      toast.error("Please ensure the chart is saved before sharing.");
      return;
    }
    try {
      setIsSharingLink(true);
      toast.loading("Generating share link...", { id: "share-link" });
      const response = await dataService.generateShareLink(currentSnapshotId);
      if (response.error || !response.data) {
        throw new Error(response.error || "Failed to generate link");
      }
      const shareUrl = `${window.location.origin}/share/${response.data.share_id}`;
      await navigator.clipboard.writeText(shareUrl);
      toast.success("Share link copied to clipboard!", { id: "share-link" });
    } catch (err: any) {
      toast.error(err.message || "Failed to generate share link.", { id: "share-link" });
      console.error("Share error:", err);
    } finally {
      setIsSharingLink(false);
    }
  }

  const handleOpenShareLink = async () => {
    if (!currentSnapshotId) {
      toast.error("Please ensure the chart is saved before sharing.");
      return;
    }
    const newWindow = window.open("about:blank", "_blank");
    if (!newWindow) {
      toast.error("Pop-up blocked! Please allow popups for this site.");
      return;
    }
    try {
      setIsSharingLink(true);
      toast.loading("Generating share link...", { id: "share-link" });
      const response = await dataService.generateShareLink(currentSnapshotId);
      if (response.error || !response.data) {
        throw new Error(response.error || "Failed to generate link");
      }
      const shareUrl = `${window.location.origin}/share/${response.data.share_id}`;
      newWindow.location.href = shareUrl;
      toast.dismiss("share-link");
    } catch (err: any) {
      newWindow.close();
      toast.error(err.message || "Failed to generate share link.", { id: "share-link" });
      console.error("Share error:", err);
    } finally {
      setIsSharingLink(false);
    }
  }

  // Computed TABS based on editor mode — used for mobile/tablet bottom nav
  const TABS = useMemo(() => {
    if (editorMode === 'template') {
      return getVisibleTemplateTabs(selectedFormatId, templateSidebarView)
    }
    return CHART_TABS
  }, [editorMode, selectedFormatId, templateSidebarView])

  // --- Remove independent hook for auto-switching to prevent loop ---

  // Sandwich menu state
  const [sandwichOpen, setSandwichOpen] = useState(false)
  const isMobile = useIsMobile576();
  const isTablet = useIsTablet();
  const { width: screenWidth, height: screenHeight } = useScreenDimensions();
  const [hasMounted, setHasMounted] = useState(false);

  useEffect(() => {
    setHasMounted(true);
  }, []);

  const handlePlusModalConfirm = (
    dims: ChartDimensions,
    datasets?: any[],
    newChartType?: any,
    newUniformityMode?: any,
    groupName?: string,
    resolvedDatasetType?: 'single' | 'grouped'
  ) => {
    const isGrouped = resolvedDatasetType ? resolvedDatasetType === 'grouped' : plusModalType === 'grouped';
    setPlusModalType(null);

    const targetType = (newChartType || 'bar') as SupportedChartType;

    if (isGrouped) {
      const freshGroupConfig = JSON.parse(JSON.stringify(getDefaultConfigForType(targetType)));
      freshGroupConfig.templateDimensions = false;
      freshGroupConfig.originalDimensions = false;
      if (dims.isResponsive) {
        freshGroupConfig.responsive = true;
        freshGroupConfig.manualDimensions = false;
        freshGroupConfig.dynamicDimension = false;
        freshGroupConfig.width = `${dims.width}px`;
        freshGroupConfig.height = `${dims.height}px`;
      } else {
        freshGroupConfig.responsive = false;
        freshGroupConfig.manualDimensions = true;
        freshGroupConfig.dynamicDimension = false;
        freshGroupConfig.width = `${dims.width}px`;
        freshGroupConfig.height = `${dims.height}px`;
      }
      if (newUniformityMode) {
        freshGroupConfig.visualSettings = {
          ...freshGroupConfig.visualSettings,
          uniformityMode: newUniformityMode
        };
      }
      if (groupName && groupName.trim()) {
        freshGroupConfig.plugins = freshGroupConfig.plugins || {};
        freshGroupConfig.plugins.title = {
          ...freshGroupConfig.plugins.title,
          display: true,
          text: groupName.trim()
        };
      }
      freshGroupConfig.decorationShapes = [];

      const { id: newGroupId, newState: groupState } = GroupService.addGroup({
        name: groupName || `Group ${(useChartStore.getState().groups || []).length + 1}`,
        category: null,
        uniformityMode: newUniformityMode || 'uniform',
        baseChartType: targetType,
        chartConfig: freshGroupConfig
      }, { groups: useChartStore.getState().groups || [] });
      useChartStore.setState(groupState);

      // Switch to grouped mode FIRST so we never leak singleModeData datasets into groupedModeData
      if (useChartStore.getState().chartMode !== 'grouped') {
        useChartStore.getState().setChartMode('grouped');
      }

      if (datasets && datasets.length > 0) {
        const store = useChartStore.getState();
        const currentGroupedData = store.groupedModeData || { labels: [], datasets: [] };
        const newGroupDatasets = datasets.map(dataset => ({
          ...dataset,
          groupId: newGroupId,
          mode: 'grouped',
          chartConfig: freshGroupConfig
        }));
        const newChartData = {
          ...currentGroupedData,
          datasets: [...(currentGroupedData.datasets || []), ...newGroupDatasets]
        };
        useChartStore.setState({
          chartData: newChartData,
          groupedModeData: newChartData,
          chartType: targetType
        });
      }

      useChartStore.getState().setActiveGroupId(newGroupId);
      useChartStore.getState().updateChartConfig(freshGroupConfig);
    } else {
      // Ensure mode is updated to 'single' if user was in 'grouped' mode
      const chartStore = useChartStore.getState();
      if (chartStore.chartMode !== 'single') {
        chartStore.setChartMode('single');
      }

      const freshSingleConfig = JSON.parse(JSON.stringify(getDefaultConfigForType(targetType)));
      freshSingleConfig.templateDimensions = false;
      freshSingleConfig.originalDimensions = false;
      if (dims.isResponsive) {
        freshSingleConfig.responsive = true;
        freshSingleConfig.manualDimensions = false;
        freshSingleConfig.dynamicDimension = false;
        freshSingleConfig.width = `${dims.width}px`;
        freshSingleConfig.height = `${dims.height}px`;
      } else {
        freshSingleConfig.responsive = false;
        freshSingleConfig.manualDimensions = true;
        freshSingleConfig.dynamicDimension = false;
        freshSingleConfig.width = `${dims.width}px`;
        freshSingleConfig.height = `${dims.height}px`;
      }
      if (groupName && groupName.trim()) {
        freshSingleConfig.plugins = freshSingleConfig.plugins || {};
        freshSingleConfig.plugins.title = {
          ...freshSingleConfig.plugins.title,
          display: true,
          text: groupName.trim()
        };
      }
      freshSingleConfig.decorationShapes = [];

      if (datasets && datasets.length > 0) {
        const trimmedName = groupName?.trim() || undefined;
        datasets.forEach(dataset => {
          const currentState = useChartStore.getState();
          const newState = DatasetService.addDataset({
            ...dataset,
            chartType: targetType,
            chartConfig: freshSingleConfig,
            mode: 'single',
            ...(trimmedName ? { sourceTitle: trimmedName } : {})
          }, currentState as any);
          useChartStore.setState(newState);
        });
      }
      useChartStore.getState().updateChartConfig(freshSingleConfig);
    }

    if (useTemplateStore.getState().editorMode === 'template') {
      useTemplateStore.getState().setEditorMode('chart');
    }
    setActiveTab('datasets_slices');
  };



  // On tablet, collapse both sidebars by default on mount
  useEffect(() => {
    if (isTablet) {
      setLeftSidebarCollapsed(true);
      setRightSidebarCollapsed(true);
    }
  }, [isTablet]);

  // Respect ?tab= or ?editPresetId= query parameters
  // Respect ?tab= query parameter (e.g., /editor?tab=templates)
  useEffect(() => {
    const tabParam = searchParams.get('tab')
    const subTabParam = searchParams.get('subTab')
    const presetIdParam = searchParams.get('editPresetId')

    if (tabParam) {
      const normalizedTab = tabParam === 'labels' ? 'points' : tabParam
      const normalizedSubTab = subTabParam || (tabParam === 'labels' ? 'labels' : undefined)
      setActiveTab(normalizedTab)
      if (normalizedSubTab) {
        requestSubTab(normalizedTab, normalizedSubTab)
      }
      if (CHART_TABS.some(t => t.id === normalizedTab && normalizedTab !== 'templates')) {
        setEditorMode('chart')
      }
      if (!presetIdParam) {
        // Clean tab query param if not in preset edit mode
        router.replace("/editor")
      }
    }

    if (presetIdParam && presetIdParam !== editPresetId) {
      setEditPresetId(presetIdParam)
      loadPresetForEditing(presetIdParam)
    }
  }, [searchParams, router, editPresetId, setActiveTab, requestSubTab, setEditorMode])

  // Auto-sync templates and load conversations from cloud when user logs in
  // Keyed on user?.id + sessionReady so stale JWTs finish single-flight /auth/me refresh first
  const loadConversationsFromBackend = useHistoryStore(s => s.loadConversationsFromBackend)
  const userId = user?.id
  useEffect(() => {
    if (userId && sessionReady) {
      syncTemplatesFromCloud().catch((error) => {
        console.error('Failed to sync templates from cloud:', error);
      });
      loadConversationsFromBackend().catch((error) => {
        console.error('Failed to load conversations from backend:', error);
      });
    }
  }, [userId, sessionReady, syncTemplatesFromCloud, loadConversationsFromBackend]);



  // Listen for custom events to change active tab
  useEffect(() => {
    const handleTabChange = (event: CustomEvent) => {
      const { tab, subTab } = event.detail || {};
      if (!tab || typeof tab !== 'string') return;

      const targetTab = tab === 'labels' ? 'points' : tab;
      const targetSubTab = subTab || (tab === 'labels' ? 'labels' : undefined);

      if (targetTab.startsWith('tpl_chart_')) {
        if (useTemplateStore.getState().editorMode !== 'template') {
          useTemplateStore.getState().performEditorModeChange('template');
        }
        openTemplateChartInspector(targetTab);
        setMobilePanel(targetTab);
        return;
      }

      if (targetTab.startsWith('tpl_')) {
        if (useTemplateStore.getState().editorMode !== 'template') {
          useTemplateStore.getState().performEditorModeChange('template');
        }
        exitTemplateChartInspector(targetTab);
        setMobilePanel(targetTab);
        return;
      }

      setActiveTab(targetTab);
      setMobilePanel(targetTab);
      setSidebarView('tools');
      setLeftSidebarCollapsed(false);
      if (targetSubTab) {
        requestSubTab(targetTab, targetSubTab);
      }

      // Explicitly sync editor mode if a specific tab is targeted
      if (CHART_TABS.some(t => t.id === targetTab && targetTab !== 'templates')) {
        setEditorMode('chart');
      }
    };

    window.addEventListener('changeActiveTab', handleTabChange as EventListener);
    return () => {
      window.removeEventListener('changeActiveTab', handleTabChange as EventListener);
    };
  }, [setActiveTab, setEditorMode, setSidebarView, setLeftSidebarCollapsed, requestSubTab, openTemplateChartInspector, exitTemplateChartInspector]);



  // Proceed to save dialog
  const proceedToSaveDialog = () => {
    // Resolve the active chart entity's cloud ID (never a stale global backendConversationId)
    const existingBackendId = resolveActiveCloudConversationId()
    const effectiveTitle = getEffectiveChartTitle()
    const conversations = useHistoryStore.getState().conversations
    const existingConversation = existingBackendId ? conversations.find(c => c.id === existingBackendId) : null

    const defaultName = (effectiveTitle && effectiveTitle !== "No Chart Available" && effectiveTitle !== "Untitled Chart")
      ? effectiveTitle
      : (existingConversation?.title || "Untitled")

    setCurrentChartName(defaultName)
    setShowSaveChartDialog(true)
  }

  const handleSaveClick = () => {
    if (editPresetId) {
      setShowUpdatePresetDialog(true)
      return
    }

    if (!hasWorkspaceContent || !user) {
      toast.error("No chart to save or user not authenticated");
      return;
    }

    // Separate workspaces have zero cross-mode save conflicts or dimension mismatches
    proceedToSaveDialog()
  };

  const handleSave = async (chartName: string) => {
    setIsSaving(true);

    const result = await saveChartToCloud({
      chartName,
      user,
      onSaveComplete: () => {
        setIsSaving(false);
        setShowSaveChartDialog(false);
        if (chartName) {
          setCurrentChartName(chartName);
        }
      }
    });
  };

  const handleCancel = () => {
    setTimeout(() => {
      setShowClearDialog(true)
    }, 150);
  };

  // Handle new chart creation
  const handleNewChart = () => {
    // Check if there's meaningful existing chart data
    // First, check if we have any datasets with actual data values
    const hasActualChartData = chartData.datasets.length > 0 &&
      chartData.datasets.some(dataset =>
        dataset.data &&
        dataset.data.length > 0 &&
        dataset.data.some(value => value !== 0 && value !== null && value !== undefined)
      );

    // Check if we have a template with actual content (text areas with content)
    const hasTemplateContent = currentTemplate &&
      currentTemplate.textAreas?.some(ta => ta.content && ta.content.trim().length > 0);

    // Only show save dialog if there's BOTH hasJSON flag AND actual meaningful data
    const hasMeaningfulData = hasJSON && (hasActualChartData || hasTemplateContent);

    if (hasMeaningfulData) {
      // Show confirmation dialog
      setShowSaveConfirmDialog(true)
    } else {
      // No meaningful data, show setup dialog directly
      setShowSetupDialog(true)
    }
  };

  const handleSaveAndClear = async () => {
    setShowSaveConfirmDialog(false)
    // Show the save dialog - once saved, the user will manually start a new chart
    handleSaveClick()
  };

  const handleJustClear = () => {
    setShowSaveConfirmDialog(false)
    // Switch cleanly into standalone Chart Mode and reset only Chart Mode workspace (never touches Template Drafts)
    useTemplateStore.getState().performEditorModeChange('chart')
    clearChartWorkspace()
    setEditPresetId(null)
    setPresetMetadata(null)
    setShowSetupDialog(true)
  };

  // Handle dimensions confirmed from the setup dialog
  const handleDimensionsConfirmed = (
    dims: ChartDimensions,
    _initialDatasets?: any[],
    chartType?: any,
    _uniformityMode?: 'uniform' | 'mixed',
    _groupName?: string,
    resolvedDatasetType?: 'single' | 'grouped'
  ) => {
    setShowSetupDialog(false)
    setEditPresetId(null)
    setPresetMetadata(null)

    // Switch cleanly to Chart Mode and reset only Chart Mode workspace
    setEditorMode('chart')
    clearChartWorkspace()

    if (resolvedDatasetType) {
      useChartStore.getState().setChartMode(resolvedDatasetType)
    }

    // Push the chosen dimensions into the store config
    useChartStore.getState().initializeChartDimensions(dims.width, dims.height, dims.isResponsive)

    // Initialize empty chart
    useChartStore.getState().setFullChart({
      chartType: chartType || 'bar',
      chartData: { labels: [], datasets: [] },
      chartConfig: useChartStore.getState().chartConfig // this now has the dimensions applied
    })


    useDecorationStore.getState().clearShapes()
    setHasJSON(false) // Wait until they add data to set to true

    // Go to datasets tab
    setActiveTab('datasets_slices')
  };

  const renderCenterAreaLoader = () => (
    <div className="flex flex-1 flex-col items-center justify-center h-full relative">
      <div className="flex flex-col items-center gap-4 animate-in fade-in zoom-in duration-500">
        <div className="relative">
          <div className="w-16 h-16 rounded-full border-4 border-indigo-100 border-t-indigo-600 animate-spin shadow-lg"></div>
          <div className="absolute inset-0 m-auto w-8 h-8 rounded-full bg-gradient-to-br from-blue-500 to-purple-600 animate-pulse"></div>
        </div>
        <div className="flex flex-col items-center">
          <span className="text-sm font-semibold bg-clip-text text-transparent bg-gradient-to-r from-indigo-600 to-purple-600 animate-pulse">
            Preparing Editor
          </span>
          <span className="text-xs text-gray-400 mt-1">Loading workspace...</span>
        </div>
      </div>
    </div>
  );

  if (!hasMounted) {
    return renderCenterAreaLoader();
  }

  // Mobile layout for <=767px — Always renders Modern Mobile Studio UI
  if (isMobile) {
    return (
      <>
        <MobileModernEditor
          TABS={TABS}
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          mobilePanel={mobilePanel}
          setMobilePanel={setMobilePanel}
          templateSidebarView={templateSidebarView}
          openTemplateChartInspector={openTemplateChartInspector}
          exitTemplateChartInspector={exitTemplateChartInspector}
          storeHydrated={storeHydrated}
          hasWorkspaceContent={hasWorkspaceContent}
          hasJSON={hasJSON}
          hasData={hasData}
          editorMode={editorMode}
          chartType={chartType}
          setChartType={setChartType}
          activeConfig={activeConfig}
          renderedFormat={renderedFormat}
          currentTemplate={currentTemplate}
          originalCloudDimensions={originalCloudDimensions}
          currentSnapshotId={currentSnapshotId}
          isSaving={isSaving}
          isSharingLink={isSharingLink}
          rename={rename}
          zoomPan={zoomPan}
          exports={exports}
          chartContainerRef={chartContainerRef}
          editPresetId={editPresetId}
          isBuiltInPreset={isBuiltInPreset}
          presetMetadata={presetMetadata}
          onOpenUpdatePresetDialog={() => setShowUpdatePresetDialog(true)}
          onExitPresetEditMode={exitPresetEditMode}
          onSaveClick={handleSaveClick}
          onClearClick={handleCancel}
          onNewChart={handleNewChart}
          onCopyShareLink={handleCopyShareLink}
          onOpenShareLink={handleOpenShareLink}
          renderCenterAreaLoader={renderCenterAreaLoader}
        />

        {/* Save Chart Dialog with Name Input */}
        <SaveChartDialog
          open={showSaveChartDialog}
          defaultName={currentChartName}
          isUpdate={!!resolveActiveCloudConversationId()}
          isSaving={isSaving}
          onSave={handleSave}
          onCancel={() => setShowSaveChartDialog(false)}
        />

        {/* Confirmation Dialog for Save/Clear */}
        <ConfirmDialog
          open={showSaveConfirmDialog}
          onCancel={() => setShowSaveConfirmDialog(false)}
          title="Existing Chart Data"
          description="You have unsaved chart data. Would you like to save it before creating a new chart?"
          onConfirm={handleSaveAndClear}
          confirmText="Save"
          cancelText="Cancel"
          onAlternate={handleJustClear}
          alternateText="Discard"
        />

        {/* Clear Chart Dialog */}
        <ClearChartDialog
          open={showClearDialog}
          onOpenChange={setShowClearDialog}
          onSuccess={() => {}}
        />

        {/* Setup Dialog for New Charts */}
        <ChartSetupDialog
          open={showSetupDialog}
          onClose={() => setShowSetupDialog(false)}
          onConfirm={handleDimensionsConfirmed}
        />

        {/* Plus Button Dialog for Single/Grouped Charts */}
        <ChartSetupDialog
          open={plusModalType !== null}
          onClose={() => setPlusModalType(null)}
          title={plusModalType === 'grouped' ? "Create New Group" : "Set Dimensions & Add Data"}
          datasetType={plusModalType === 'grouped' ? 'grouped' : 'single'}
          isCustom={true}
          startAtStep={1}
          step2Title="Add Data"
          initialGroupName={plusModalType === 'grouped' ? `Group ${(useChartStore.getState().groups || []).length + 1}` : `Chart ${(useChartStore.getState().singleModeData?.datasets || []).length + 1}`}
          onConfirm={handlePlusModalConfirm}
        />

        {/* Update Preset Dialog */}
        {editPresetId && (
          <UpdatePresetDialog
            open={showUpdatePresetDialog}
            onOpenChange={setShowUpdatePresetDialog}
            presetId={editPresetId}
            initialData={presetMetadata}
            isBuiltIn={isBuiltInPreset}
            onSuccess={handlePresetUpdateSuccess}
          />
        )}
      </>
    )
  }

  // Unified Non-Mobile Layout (>= 768px: Tablet & Desktop) for both Default and Modern interfaces.
  // Keeping the Center Chart Workspace at a fixed position in the JSX tree ensures switching interfaces
  // preserves all state, undo/redo history, active chart instance, and triggers zero API calls or remounts.
  return (
    <div className="flex-1 flex flex-col min-w-0 h-full w-full overflow-hidden">
      {/* Modern Unified Top Navigation Bar */}
      {isModern && (
        <ModernEditorTopBar
          chartType={chartType}
          onChartTypeChange={(type) => setChartType(type as any)}
          chartContainerRef={chartContainerRef}
          rename={rename}
          zoomPan={zoomPan}
          exports={exports}
          hasJSON={hasJSON}
          hasData={hasData}
          isSaving={isSaving}
          isSharingLink={isSharingLink}
          currentSnapshotId={currentSnapshotId}
          onSaveClick={handleSaveClick}
          onClearClick={handleCancel}
          onCopyShareLink={handleCopyShareLink}
          onOpenShareLink={handleOpenShareLink}
        />
      )}

      {/* Main Workspace Row */}
      <div className="flex-1 flex min-w-0 min-h-0 w-full bg-white overflow-hidden relative">
        {/* Left Navigation / Sidebar Slot */}
        {isModern ? (
          <ModernLeftSidebar
            activeTab={activeTab}
            onTabChange={setActiveTab}
            onNewChart={handleNewChart}
            onSaveClick={handleSaveClick}
            isTablet={isTablet}
          />
        ) : isTablet ? (
          /* Default Tablet Left Sidebar - Collapsed rail, shows only icons */
          <div className="w-16 flex-shrink-0 flex flex-col h-full items-center py-3 bg-white border-r border-gray-200 overflow-hidden group">
            <div className="flex flex-col items-center space-y-3 w-full">
              {/* Company Logo / Toggle Sidebar */}
              <button
                onClick={() => setLeftSidebarCollapsed(false)}
                className="p-2 bg-slate-50 border border-slate-200 rounded-xl shadow-xs hover:bg-slate-100 transition-all flex items-center justify-center w-9 h-9"
                title="Expand Sidebar"
              >
                <img src="/svg/aichartor-icon-top-rounded.svg" alt="Company Logo" className="w-5 h-5 object-contain group-hover:hidden" />
                <PanelLeft className="w-5 h-5 hidden group-hover:block text-slate-500 hover:text-slate-800" />
              </button>

              {/* Quick Navigation Dropdown */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    className="p-1.5 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-500 hover:text-slate-800 border border-slate-200/60 shadow-xs transition-all hover:shadow-sm"
                    title="Quick Navigation"
                  >
                    <ExternalLink className="w-4 h-4" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" side="right" className="w-40 z-50 bg-white/95 backdrop-blur-xl border border-slate-200/80 shadow-lg rounded-xl p-1.5">
                  <DropdownMenuItem
                    onClick={() => router.push('/board')}
                    className="flex items-center gap-2 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:text-slate-900 hover:bg-slate-50 rounded-lg cursor-pointer transition-colors"
                  >
                    <LayoutDashboard className="w-3.5 h-3.5 text-slate-500" />
                    <span>Board</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => router.push('/aichat')}
                    className="flex items-center gap-2 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:text-slate-900 hover:bg-slate-50 rounded-lg cursor-pointer transition-colors"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-slate-500" />
                    <span>AI Chat</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>

            <div className="w-10 h-px bg-gray-200 my-4" />

            {/* Config Tabs Icons */}
            <div className="flex flex-col items-center space-y-1 w-full flex-1 overflow-y-auto overflow-x-hidden no-scrollbar">
              {editorMode === 'template' && templateSidebarView === 'chart' && (
                <button
                  onClick={() => {
                    exitTemplateChartInspector('tpl_templates')
                    setRightSidebarCollapsed(false)
                  }}
                  className="p-2 rounded-lg flex items-center justify-center w-10 h-10 bg-amber-50 text-amber-700 hover:bg-amber-100 border border-amber-200/80 mb-1"
                  title="Back to Template"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
              )}
              {TABS.map((tab) => {
                const Icon = tab.icon
                return (
                  <button
                    key={tab.id}
                    onClick={() => {
                      if (tab.id === 'templates') {
                        const templateStore = useTemplateStore.getState()
                        templateStore.setGenerateMode('format')
                        templateStore.performEditorModeChange('template')
                        exitTemplateChartInspector('tpl_templates')
                        setRightSidebarCollapsed(false)
                        return
                      }
                      if (tab.id === 'tpl_chart_zone') {
                        openTemplateChartInspector('tpl_chart_data')
                        setRightSidebarCollapsed(false)
                        return
                      }
                      setActiveTab(tab.id)
                      setRightSidebarCollapsed(false)
                    }}
                    className={`p-2 rounded-lg flex items-center justify-center w-10 h-10 transition-all duration-200 ${
                      activeTab === tab.id
                        ? "bg-blue-50 text-blue-700 shadow-sm border border-blue-100"
                        : "text-gray-500 hover:bg-gray-100 hover:text-gray-900"
                    }`}
                    title={tab.label}
                  >
                    <Icon className="w-4 h-4" />
                  </button>
                )
              })}
            </div>
          </div>
        ) : null}

        {/* Center Area - Chart Workspace */}
        <div className={`flex-1 min-w-0 h-full flex flex-col ${hasWorkspaceContent ? 'p-0 overflow-hidden' : isTablet ? 'p-2 sm:p-4 overflow-y-auto justify-center items-center' : 'p-4 overflow-y-auto justify-center items-center'}`}>
          {editPresetId && (!isTablet || isModern) && (
            <div className="mx-3 mt-2 mb-2 bg-gradient-to-r from-violet-950 via-purple-950 to-indigo-950 border border-violet-700/50 rounded-xl px-3 py-2 flex items-center justify-between text-white shadow-md shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-6 h-6 rounded-md bg-violet-600/40 border border-violet-400/30 flex items-center justify-center shrink-0">
                  <Palette className="w-3.5 h-3.5 text-violet-300" />
                </div>
                <div className="flex items-center gap-2 min-w-0 truncate">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-violet-300 shrink-0">Preset Editing Mode</span>
                  {isBuiltInPreset && (
                    <span className="text-[10px] bg-amber-500/20 text-amber-300 border border-amber-500/30 px-1.5 py-0.5 rounded font-semibold shrink-0">Built-in Clone</span>
                  )}
                  <span className="text-xs text-gray-200 truncate">
                    &mdash; Editing <strong className="text-white font-semibold">{presetMetadata?.name || editPresetId}</strong>
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setShowUpdatePresetDialog(true)}
                  className="h-7 text-xs bg-violet-600 hover:bg-violet-500 text-white border-violet-400/50 shadow-sm"
                >
                  <Upload className="w-3.5 h-3.5 mr-1" />
                  {isBuiltInPreset ? 'Save to Database' : 'Update Preset'}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={exitPresetEditMode}
                  className="h-7 text-xs text-violet-200 hover:text-white hover:bg-violet-800/40"
                  title="Exit preset editing mode and return to standard chart editing"
                >
                  <X className="w-3.5 h-3.5 mr-1" />
                  Exit Preset Mode
                </Button>
              </div>
            </div>
          )}
          {!storeHydrated ? (
            renderCenterAreaLoader()
          ) : hasWorkspaceContent ? (
            <div
              className="flex-1 min-h-0 w-full flex flex-col overflow-hidden"
              style={
                isModern
                  ? {
                      backgroundColor: canvasBgType === "transparent" ? "transparent" : canvasBgColor,
                      backgroundImage:
                        canvasBgType === "transparent"
                          ? `linear-gradient(45deg, #f1f5f9 25%, transparent 25%), linear-gradient(-45deg, #f1f5f9 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #f1f5f9 75%), linear-gradient(-45deg, transparent 75%, #f1f5f9 75%)`
                          : undefined,
                      backgroundSize: canvasBgType === "transparent" ? "20px 20px" : undefined,
                      backgroundPosition:
                        canvasBgType === "transparent" ? "0 0, 0 10px, 10px -10px, -10px 0px" : undefined,
                    }
                  : undefined
              }
            >
              <div className="flex-1 min-h-0 w-full flex flex-col overflow-hidden">
                <PanelErrorBoundary panelName="Chart Preview">
                  <ChartPreview
                    onToggleLeftSidebar={() => setLeftSidebarCollapsed((v) => !v)}
                    isLeftSidebarCollapsed={leftSidebarCollapsed}
                    onToggleSidebar={!isModern ? () => setRightSidebarCollapsed((v) => !v) : undefined}
                    isSidebarCollapsed={!isModern ? rightSidebarCollapsed : undefined}
                    activeTab={activeTab}
                    onTabChange={setActiveTab}
                    onNewChart={handleNewChart}
                    hideToolbar={isModern}
                    externalZoomPan={zoomPan}
                    externalContainerRef={chartContainerRef}
                  />
                </PanelErrorBoundary>
              </div>
              {isModern && (
                <ModernWorkspaceBottomBar
                  chartContainerRef={chartContainerRef}
                  zoomPan={zoomPan}
                />
              )}
            </div>
          ) : editorMode === 'template' ? (
            <TemplateWelcomeScreen />
          ) : (
            <EditorWelcomeScreen
              onDatasetClick={() => {
                setSidebarView('tools')
                setActiveTab('datasets_slices')
                setLeftSidebarCollapsed(false)
              }}
            />
          )}
        </div>

        {/* Right Panel & Overlays (Default Interface Only) */}
        {!isModern && (
          isTablet ? (
            <>
              {/* Default Tablet Right Sidebar - Collapsed by default */}
              <div className="w-12 flex-shrink-0 flex flex-col h-full bg-white border-l border-gray-200 shadow-sm z-40 relative">
                <div className="p-2 border-b border-gray-200 flex justify-center">
                  <SimpleProfileDropdown size="sm" />
                </div>

                <div className="flex flex-col items-center gap-2 py-2 px-1">
                  <button
                    type="button"
                    onClick={() => setRightSidebarCollapsed(false)}
                    className="p-1.5 h-8 w-8 flex-shrink-0 flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer outline-none focus:outline-none focus-visible:outline-none"
                    title="Expand Sidebar"
                  >
                    <PanelRight className="w-4 h-4" />
                  </button>

                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        type="button"
                        disabled={!hasJSON}
                        className="p-1.5 h-8 w-8 flex-shrink-0 flex items-center justify-center rounded-lg text-blue-600 hover:text-blue-700 hover:bg-blue-50 dark:text-blue-500 dark:hover:text-blue-400 dark:hover:bg-blue-950/40 transition-colors disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-transparent cursor-pointer outline-none"
                        title={!hasJSON ? "Create a chart first to add datasets/groups" : "Add Single or Grouped Chart"}
                      >
                        <SquarePen className="w-4 h-4 text-blue-600 dark:text-blue-500" />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" side="right" className="w-44 z-50 bg-white border border-slate-200 shadow-md rounded-md p-1">
                      <DropdownMenuItem
                        onClick={() => {
                          window.dispatchEvent(new CustomEvent('openAddDatasetModal'));
                        }}
                        className="flex items-center gap-2 px-2.5 py-2 text-xs cursor-pointer font-medium hover:bg-slate-100 rounded-md text-slate-700"
                      >
                        <BarChart2 className="h-4 w-4 text-blue-600" />
                        <div className="flex flex-col">
                          <span className="font-semibold">Single Chart</span>
                          <span className="text-[10px] text-slate-400">Add dataset to chart</span>
                        </div>
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => {
                          window.dispatchEvent(new CustomEvent('openNewGroupModal'));
                        }}
                        className="flex items-center gap-2 px-2.5 py-2 text-xs cursor-pointer font-medium hover:bg-slate-100 rounded-md text-slate-700"
                      >
                        <Layers className="h-4 w-4 text-purple-600" />
                        <div className="flex flex-col">
                          <span className="font-semibold">Grouped Chart</span>
                          <span className="text-[10px] text-slate-400">Create a new group</span>
                        </div>
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>

                  <button
                    type="button"
                    onClick={handleSaveClick}
                    disabled={!hasJSON || isSaving}
                    className="p-1.5 h-8 w-8 flex-shrink-0 flex items-center justify-center rounded-lg text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 dark:text-emerald-500 dark:hover:text-emerald-400 dark:hover:bg-emerald-950/40 transition-colors disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-transparent cursor-pointer outline-none"
                    title="Save chart to online database"
                  >
                    {isSaving ? <Loader2 className="w-4 h-4 animate-spin text-emerald-600" /> : <Save className="w-4 h-4 text-emerald-600 dark:text-emerald-500" />}
                  </button>

                  <button
                    type="button"
                    onClick={handleCancel}
                    disabled={!hasJSON}
                    className="p-1.5 h-8 w-8 flex-shrink-0 flex items-center justify-center rounded-lg text-red-500 hover:text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:text-red-300 dark:hover:bg-red-950/40 transition-colors disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-transparent cursor-pointer outline-none"
                    title="Clear chart and start new"
                  >
                    <Trash2 className="w-4 h-4 text-red-500 dark:text-red-400" />
                  </button>

                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        type="button"
                        disabled={isSharingLink || !currentSnapshotId}
                        className="p-1.5 h-8 w-8 flex-shrink-0 flex items-center justify-center rounded-lg text-slate-600 hover:text-blue-600 hover:bg-blue-50 dark:text-slate-400 dark:hover:text-blue-400 dark:hover:bg-blue-950/40 transition-colors disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-slate-600 cursor-pointer outline-none"
                        title={!currentSnapshotId ? "Save to share" : "Share options"}
                      >
                        {isSharingLink ? (
                          <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                        ) : (
                          <Share2 className="w-4 h-4" />
                        )}
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" side="right" className="w-40 z-50 bg-white border border-slate-200 shadow-md rounded-md p-1">
                      <DropdownMenuItem onClick={handleCopyShareLink} className="flex items-center gap-2 px-2.5 py-1.5 text-xs cursor-pointer font-medium hover:bg-slate-100 rounded-md">
                        <Copy className="h-3.5 w-3.5 text-slate-500" />
                        <span>Copy Link</span>
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={handleOpenShareLink} className="flex items-center gap-2 px-2.5 py-1.5 text-xs cursor-pointer font-medium hover:bg-slate-100 rounded-md">
                        <ExternalLink className="h-3.5 w-3.5 text-slate-500" />
                        <span>Open Link</span>
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>

                  <HistoryDropdown
                    variant="inline"
                    className="border-0 bg-transparent shadow-none hover:bg-slate-100 hover:text-slate-900 text-slate-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 flex-shrink-0"
                  />
                </div>

                <div className="flex-1 cursor-pointer" onClick={() => setRightSidebarCollapsed(false)} title="Expand Sidebar" />
              </div>

              {/* Left Sidebar Overlay when expanded */}
              {(!leftSidebarCollapsed) && (
                <div className="fixed top-0 left-0 h-full w-52 z-40 bg-white shadow-2xl border-r border-gray-200 flex flex-col overflow-hidden">
                  <div className="flex flex-col border-b border-gray-100 flex-shrink-0 pt-2 pb-2">
                    <div className="flex justify-center mb-2">
                      <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-2.5">
                        <img src="/svg/aichartor-icon-top-rounded.svg" alt="Company Logo" className="w-[22px] h-[22px] object-contain" />
                        <span className="text-slate-300 font-light text-sm">|</span>
                        <span>Advanced Editor</span>
                      </span>
                    </div>

                    <div className="flex items-center px-2">
                      <div className="flex items-center gap-1.5 flex-1">
                        <button
                          onClick={() => router.push('/board')}
                          className="flex-1 flex items-center justify-center gap-1.5 h-8 px-2 text-xs font-medium text-slate-600 bg-white hover:bg-slate-50 rounded-md border border-slate-200 shadow-sm transition-colors"
                          title="Board"
                        >
                          <LayoutDashboard className="w-3.5 h-3.5 text-slate-500" />
                          <span>Board</span>
                        </button>
                        <button
                          onClick={() => router.push('/aichat')}
                          className="flex-1 flex items-center justify-center gap-1.5 h-8 px-2 text-xs font-medium text-slate-600 bg-white hover:bg-slate-50 rounded-md border border-slate-200 shadow-sm transition-colors"
                          title="AI Chat"
                        >
                          <Sparkles className="w-3.5 h-3.5 text-slate-500" />
                          <span>AI Chat</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="flex-1 overflow-hidden pt-1">
                    <Sidebar
                      activeTab={activeTab}
                      onTabChange={setActiveTab}
                      onToggleLeftSidebar={() => setLeftSidebarCollapsed(true)}
                      isLeftSidebarCollapsed={leftSidebarCollapsed}
                    />
                  </div>
                </div>
              )}

              {/* Right Sidebar Overlay when expanded */}
              {(!rightSidebarCollapsed) && (
                <div className="fixed top-0 right-0 h-full w-80 z-40 bg-white shadow-2xl border-l border-gray-200 flex flex-col">
                  <PanelErrorBoundary panelName="Configuration Panel">
                    <ConfigPanel
                      activeTab={activeTab}
                      onToggleSidebar={() => setRightSidebarCollapsed(true)}
                      isSidebarCollapsed={false}
                      onTabChange={setActiveTab}
                      onSaveClick={handleSaveClick}
                    />
                  </PanelErrorBoundary>
                </div>
              )}

              {/* Overlay background when any sidebar is open */}
              {(!leftSidebarCollapsed || !rightSidebarCollapsed) && (
                <div className="fixed inset-0 z-30 bg-black/20 transition-opacity" onClick={() => { setLeftSidebarCollapsed(true); setRightSidebarCollapsed(true); }} />
              )}
            </>
          ) : rightSidebarCollapsed ? (
            <div className="w-12 flex-shrink-0 flex flex-col h-full bg-white border-l border-gray-200 shadow-sm">
              <div className="p-2 border-b border-gray-200 flex justify-center bg-white">
                <SimpleProfileDropdown size="sm" />
              </div>

              <div className="flex flex-col items-center gap-2 py-2 px-1">
                <button
                  type="button"
                  onClick={() => setRightSidebarCollapsed((v) => !v)}
                  className="p-1.5 h-8 w-8 flex-shrink-0 flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer outline-none focus:outline-none focus-visible:outline-none"
                  title={rightSidebarCollapsed ? "Expand Sidebar" : "Collapse Sidebar"}
                >
                  <PanelRight className="w-4 h-4" />
                </button>

                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      disabled={!hasJSON}
                      className="p-1.5 h-8 w-8 flex-shrink-0 flex items-center justify-center rounded-lg text-blue-600 hover:text-blue-700 hover:bg-blue-50 dark:text-blue-500 dark:hover:text-blue-400 dark:hover:bg-blue-950/40 transition-colors disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-transparent cursor-pointer outline-none"
                      title={!hasJSON ? "Create a chart first to add datasets/groups" : "Add Single or Grouped Chart"}
                    >
                      <SquarePen className="w-4 h-4 text-blue-600 dark:text-blue-500" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" side="right" className="w-44 z-50 bg-white border border-slate-200 shadow-md rounded-md p-1">
                    <DropdownMenuItem
                      onClick={() => {
                        window.dispatchEvent(new CustomEvent('openAddDatasetModal'));
                      }}
                      className="flex items-center gap-2 px-2.5 py-2 text-xs cursor-pointer font-medium hover:bg-slate-100 rounded-md text-slate-700"
                    >
                      <BarChart2 className="h-4 w-4 text-blue-600" />
                      <div className="flex flex-col">
                        <span className="font-semibold">Single Chart</span>
                        <span className="text-[10px] text-slate-400">Add dataset to chart</span>
                      </div>
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => {
                        window.dispatchEvent(new CustomEvent('openNewGroupModal'));
                      }}
                      className="flex items-center gap-2 px-2.5 py-2 text-xs cursor-pointer font-medium hover:bg-slate-100 rounded-md text-slate-700"
                    >
                      <Layers className="h-4 w-4 text-purple-600" />
                      <div className="flex flex-col">
                        <span className="font-semibold">Grouped Chart</span>
                        <span className="text-[10px] text-slate-400">Create a new group</span>
                      </div>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>

                <button
                  type="button"
                  onClick={handleSaveClick}
                  disabled={!hasJSON || isSaving}
                  className="p-1.5 h-8 w-8 flex-shrink-0 flex items-center justify-center rounded-lg text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 dark:text-emerald-500 dark:hover:text-emerald-400 dark:hover:bg-emerald-950/40 transition-colors disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-transparent cursor-pointer outline-none"
                  title="Save chart to online database"
                >
                  {isSaving ? <Loader2 className="w-4 h-4 animate-spin text-emerald-600" /> : <Save className="w-4 h-4 text-emerald-600 dark:text-emerald-500" />}
                </button>

                <button
                  type="button"
                  onClick={handleCancel}
                  disabled={!hasJSON}
                  className="p-1.5 h-8 w-8 flex-shrink-0 flex items-center justify-center rounded-lg text-red-500 hover:text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:text-red-300 dark:hover:bg-red-950/40 transition-colors disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-transparent cursor-pointer outline-none"
                  title="Clear chart and start new"
                >
                  <Trash2 className="w-4 h-4 text-red-500 dark:text-red-400" />
                </button>

                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      disabled={isSharingLink || !currentSnapshotId}
                      className="p-1.5 h-8 w-8 flex-shrink-0 flex items-center justify-center rounded-lg text-slate-600 hover:text-blue-600 hover:bg-blue-50 dark:text-slate-400 dark:hover:text-blue-400 dark:hover:bg-blue-950/40 transition-colors disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-slate-600 cursor-pointer outline-none"
                      title={!currentSnapshotId ? "Save to share" : "Share options"}
                    >
                      {isSharingLink ? (
                        <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                      ) : (
                        <Share2 className="w-4 h-4" />
                      )}
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" side="right" className="w-40 z-50 bg-white border border-slate-200 shadow-md rounded-md p-1">
                    <DropdownMenuItem onClick={handleCopyShareLink} className="flex items-center gap-2 px-2.5 py-1.5 text-xs cursor-pointer font-medium hover:bg-slate-100 rounded-md">
                      <Copy className="h-3.5 w-3.5 text-slate-500" />
                      <span>Copy Link</span>
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={handleOpenShareLink} className="flex items-center gap-2 px-2.5 py-1.5 text-xs cursor-pointer font-medium hover:bg-slate-100 rounded-md">
                      <ExternalLink className="h-3.5 w-3.5 text-slate-500" />
                      <span>Open Link</span>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>

                <HistoryDropdown
                  variant="inline"
                  className="border-0 bg-transparent shadow-none hover:bg-slate-100 hover:text-slate-900 text-slate-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 flex-shrink-0"
                />
              </div>

              <div className="flex-1 cursor-pointer" onClick={() => setRightSidebarCollapsed(false)} title="Expand Sidebar" />
            </div>
          ) : (
            <div className="w-80 flex-shrink-0 border-l border-gray-200 bg-white overflow-hidden h-full flex flex-col min-h-0">
              <PanelErrorBoundary panelName="Configuration Panel">
                <ConfigPanel
                  activeTab={activeTab}
                  onToggleSidebar={() => setRightSidebarCollapsed((v) => !v)}
                  isSidebarCollapsed={rightSidebarCollapsed}
                  onTabChange={setActiveTab}
                  onNewChart={handleNewChart}
                  onSaveClick={handleSaveClick}
                />
              </PanelErrorBoundary>
            </div>
          )
        )}
      </div>

      {/* Confirmation Dialog for Save/Clear */}
      <ConfirmDialog
        open={showSaveConfirmDialog}
        onCancel={() => setShowSaveConfirmDialog(false)}
        title="Existing Chart Data"
        description="You have unsaved chart data. Would you like to save it before creating a new chart?"
        onConfirm={handleSaveAndClear}
        confirmText="Save"
        cancelText="Cancel"
        onAlternate={handleJustClear}
        alternateText="Discard"
      />

      {/* Save Chart Dialog with Name Input */}
      <SaveChartDialog
        open={showSaveChartDialog}
        defaultName={currentChartName}
        isUpdate={!!resolveActiveCloudConversationId()}
        isSaving={isSaving}
        onSave={handleSave}
        onCancel={() => setShowSaveChartDialog(false)}
      />

      {/* Clear Chart Dialog */}
      <ClearChartDialog
        open={showClearDialog}
        onOpenChange={setShowClearDialog}
        onSuccess={() => {
          // Additional success logic if needed
        }}
      />

      {/* Setup Dialog for New Charts */}
      <ChartSetupDialog
        open={showSetupDialog}
        onClose={() => setShowSetupDialog(false)}
        onConfirm={(dims, initialDatasets, chartType, uniformityMode, groupName, resolvedDatasetType) => {
          handleDimensionsConfirmed(dims, initialDatasets, chartType, uniformityMode, groupName, resolvedDatasetType);
          if (useTemplateStore.getState().editorMode === 'template') {
            useTemplateStore.getState().performEditorModeChange('chart');
          }
        }}
      />

      {/* Plus Button Dialog for Single/Grouped Charts */}
      <ChartSetupDialog
        open={plusModalType !== null}
        onClose={() => setPlusModalType(null)}
        title={plusModalType === 'grouped' ? "Create New Group" : "Set Dimensions & Add Data"}
        datasetType={plusModalType === 'grouped' ? 'grouped' : 'single'}
        isCustom={true}
        startAtStep={1}
        step2Title={plusModalType === 'grouped' ? "Add Data" : "Add Data"}
        initialGroupName={plusModalType === 'grouped' ? `Group ${(useChartStore.getState().groups || []).length + 1}` : `Chart ${(useChartStore.getState().singleModeData?.datasets || []).length + 1}`}
        onConfirm={handlePlusModalConfirm}
      />

      {/* Update Preset Dialog */}
      {editPresetId && (
        <UpdatePresetDialog
          open={showUpdatePresetDialog}
          onOpenChange={setShowUpdatePresetDialog}
          presetId={editPresetId}
          initialData={presetMetadata}
          isBuiltIn={isBuiltInPreset}
          onSuccess={handlePresetUpdateSuccess}
        />
      )}
    </div>
  )
}




