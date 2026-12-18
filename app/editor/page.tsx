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
import { useFormatGalleryStore, ensureDefaultFormatSelected } from "@/lib/stores/format-gallery-store"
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
import { ModernEditorTopBar } from "@/components/editor/modern-editor-topbar"
import { ModernLeftSidebar } from "@/components/editor/modern-left-sidebar"
import { ModernWorkspaceBottomBar } from "@/components/editor/modern-workspace-bottombar"

const ConfirmDialog = dynamic(() => import("@/components/ui/confirm-dialog").then(m => m.ConfirmDialog), { ssr: false })
const SaveChartDialog = dynamic(() => import("@/components/ui/save-chart-dialog").then(m => m.SaveChartDialog), { ssr: false })
const ClearChartDialog = dynamic(() => import("@/components/dialogs/clear-chart-dialog").then(m => m.ClearChartDialog), { ssr: false })
const EditorWelcomeScreen = dynamic(() => import("@/components/editor-welcome-screen").then(m => m.EditorWelcomeScreen), { ssr: false })
const DimensionMismatchDialog = dynamic(() => import("@/components/dialogs/dimension-mismatch-dialog").then(m => m.DimensionMismatchDialog), { ssr: false })
const SaveModeConflictDialog = dynamic(() => import("@/components/dialogs/save-mode-conflict-dialog").then(m => m.SaveModeConflictDialog), { ssr: false })
const ChartSetupDialog = dynamic(() => import("@/components/dialogs/chart-setup-dialog").then(m => m.ChartSetupDialog), { ssr: false })
const ModeChangeConfirmDialog = dynamic(() => import("@/components/dialogs/mode-change-confirm-dialog").then(m => m.ModeChangeConfirmDialog), { ssr: false })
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
  const { activeTab, setActiveTab, leftSidebarCollapsed, setLeftSidebarCollapsed, sidebarView, setSidebarView, requestSubTab } = useEditorSidebarContext()
  const [rightSidebarCollapsed, setRightSidebarCollapsed] = useState(false)
  const chartConfig = useChartConfig()
  const chartType = useChartType()
  const chartData = useChartData()
  const hasData = chartData?.datasets?.length > 0
  const hasJSON = useHasJSON()
  const currentSnapshotId = useCurrentSnapshotId()

  // Track whether the chart store has finished IDB hydration.
  const [storeHydrated, setStoreHydrated] = useState(() =>
    !!(useChartStore.persist as any)?.hasHydrated?.()
  )

  useEffect(() => {
    if (storeHydrated) return
    // Check synchronously first — hydration may have completed between render and effect
    if ((useChartStore.persist as any)?.hasHydrated?.()) {
      setStoreHydrated(true)
      return
    }
    const unsub = (useChartStore.persist as any)?.onFinishHydration?.(() => {
      setStoreHydrated(true)
    })
    return () => { unsub?.() }
  }, [storeHydrated])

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
    templateInBackground,
    showModeChangeConfirm,
    setModeChangeConfirm,
    confirmModeChange,
    cancelModeChange
  } = useTemplateStore(useShallow(s => ({
    setEditorMode: s.setEditorMode,
    currentTemplate: s.currentTemplate,
    editorMode: s.editorMode,
    syncTemplatesFromCloud: s.syncTemplatesFromCloud,
    templateInBackground: s.templateInBackground,
    showModeChangeConfirm: s.showModeChangeConfirm,
    setModeChangeConfirm: s.setModeChangeConfirm,
    confirmModeChange: s.confirmModeChange,
    cancelModeChange: s.cancelModeChange,
  })))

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
    } else if (editorMode === 'template') {
      if (!activeTab.startsWith('tpl_')) {
        setActiveTab('tpl_templates')
      }
    }
  }, [editorMode, activeTab, setActiveTab])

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
  const [showModeConflictDialog, setShowModeConflictDialog] = useState(false)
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
      return getVisibleTemplateTabs(selectedFormatId)
    }
    return CHART_TABS
  }, [editorMode, selectedFormatId])

  // --- Remove independent hook for auto-switching to prevent loop ---

  // Sandwich menu state
  const [sandwichOpen, setSandwichOpen] = useState(false)

  // Dimension mismatch dialog state
  const [showDimensionDialog, setShowDimensionDialog] = useState(false)
  const [dimensionMismatchInfo, setDimensionMismatchInfo] = useState<{
    templateDimensions: { width: number; height: number }
    currentDimensions: { width: number; height: number }
  } | null>(null)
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

      if (targetTab.startsWith('tpl_')) {
        useTemplateStore.getState().requestTemplateTransition(() => {
          setActiveTab(targetTab);
          setMobilePanel(targetTab);
          setSidebarView('tools');
          setLeftSidebarCollapsed(false);
          useTemplateStore.getState().performEditorModeChange('template');
        });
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
  }, [setActiveTab, setEditorMode, setSidebarView, setLeftSidebarCollapsed, requestSubTab]);



  // Check if there's a dimension mismatch between chart and template
  const checkDimensionMismatch = (): boolean => {
    const templateToCheck = currentTemplate || useTemplateStore.getState().templateInBackground
    const templateSavedToCloud = useTemplateStore.getState().templateSavedToCloud

    // No template = no mismatch check needed
    if (!templateToCheck || !templateToCheck.chartArea) return false

    // Template not saved to cloud = no mismatch check needed (user just browsed templates)
    if (!templateSavedToCloud) return false

    // In template mode = no mismatch (dimensions are locked to template)
    if (editorMode === 'template') return false

    // In chart mode with template - check dimensions
    const templateWidth = templateToCheck.chartArea.width
    const templateHeight = templateToCheck.chartArea.height
    const currentWidth = parseDimension(chartConfig.width)
    const currentHeight = parseDimension(chartConfig.height)

    // If responsive mode is active, it means the chart will NOT use fixed dimensions
    // This is a mismatch because template requires specific dimensions
    const isResponsiveMode = chartConfig.responsive === true && !chartConfig.manualDimensions && !chartConfig.templateDimensions

    // Check if dimensions differ OR if responsive mode is on (which means flexible sizing)
    if (isResponsiveMode || templateWidth !== currentWidth || templateHeight !== currentHeight) {
      setDimensionMismatchInfo({
        templateDimensions: { width: templateWidth, height: templateHeight },
        currentDimensions: isResponsiveMode
          ? { width: 0, height: 0 } // Responsive = unknown/variable dimensions
          : { width: currentWidth, height: currentHeight }
      })
      return true
    }

    return false
  }

  // Handle "Go to Template Mode" from dialog
  const handleGoToTemplateMode = () => {
    setShowDimensionDialog(false)
    setDimensionMismatchInfo(null)
    useTemplateStore.getState().requestTemplateTransition(() => {
      useTemplateStore.getState().performEditorModeChange('template')
      setActiveTab('tpl_templates')
    })
  }

  // Helper to sync the active dataset/group's cloud metadata when saving a standalone copy
  // Prevents dataset-settings/index.tsx from reverting backendConversationId back to the original sourceId
  const syncActiveEntityToNewCloudCopy = (newConversationId: string, newSnapshotId: string | null, title: string) => {
    const store = useChartStore.getState()
    if (store.chartMode === 'single') {
      if (store.chartData.datasets[store.activeDatasetIndex]) {
        const newState = DatasetService.updateDataset(store.activeDatasetIndex, {
          sourceId: newConversationId,
          sourceSnapshotId: newSnapshotId || undefined,
          sourceTitle: title
        }, {
          chartType: store.chartType,
          chartData: store.chartData,
          chartConfig: store.chartConfig,
          chartMode: store.chartMode,
          hasJSON: store.hasJSON,
          singleModeData: store.singleModeData,
          groupedModeData: store.groupedModeData
        })
        if (newState) {
          useChartStore.setState({ ...newState, chartTitle: title })
        }
      }
    } else if (store.chartMode === 'grouped' && store.activeGroupId && store.groups) {
      const newState = GroupService.updateGroup(store.activeGroupId, {
        name: title,
        sourceId: newConversationId,
        sourceSnapshotId: newSnapshotId || undefined,
        sourceTitle: title
      }, { groups: store.groups })
      useChartStore.setState({ ...newState, chartTitle: title })
    }
  }

  // Handle "Save as Chart Only" - creates NEW standalone chart copy
  const handleSaveAsChartOnly = async () => {
    if (!user) {
      toast.error("Please sign in to save charts")
      return
    }

    setIsSaving(true)
    try {
      // Create NEW conversation (chart only)
      const baseTitle = getEffectiveChartTitle()
      const conversationTitle = (baseTitle && baseTitle !== "No Chart Available" && baseTitle !== "Untitled Chart")
        ? `${baseTitle} (Copy)`
        : `Chart copy - ${new Date().toLocaleDateString()}`
      const response = await dataService.createConversation(
        conversationTitle,
        'Standalone chart copy (no template)'
      )

      if (response.error || !response.data) {
        toast.error("Failed to create chart copy")
        return
      }

      const newConversationId = response.data.id

      // Save ONLY the active chart snapshot WITHOUT template (prevents other workspace datasets & old sourceIds from leaking)
      const liveStore = useChartStore.getState()
      const chartShapes = JSON.parse(JSON.stringify(useDecorationStore.getState().chartShapes || []))
      const rawChartData = prepareChartDataForSave(
        liveStore.chartData,
        liveStore.chartMode,
        liveStore.activeDatasetIndex,
        liveStore.activeGroupId,
        conversationTitle,
        newConversationId,
        true
      )
      const chartDataToSave = {
        ...rawChartData,
        datasets: Array.isArray(rawChartData?.datasets)
          ? rawChartData.datasets.map((ds: any) => ({
              ...ds,
              chartConfig: { ...(ds.chartConfig || {}), decorationShapes: chartShapes }
            }))
          : rawChartData?.datasets
      }
      const configToSave = {
        ...JSON.parse(JSON.stringify(liveStore.getActiveChartConfig() || {})),
        decorationShapes: chartShapes
      }
      const snapshotResult = await dataService.saveChartSnapshot(
        newConversationId,
        liveStore.chartType,
        chartDataToSave,
        configToSave,
        null,  // NO template structure
        null   // NO template content
      )

      if (snapshotResult.error) {
        toast.error("Failed to save chart snapshot")
        return
      }

      // Clear local template state
      useTemplateStore.getState().clearAllTemplateState()

      // Update local state AND active entity metadata to point to new entry
      const newSnapshotId = snapshotResult.data?.id || null
      syncActiveEntityToNewCloudCopy(newConversationId, newSnapshotId, conversationTitle)
      setBackendConversationId(newConversationId)
      if (newSnapshotId) {
        setCurrentSnapshotId(newSnapshotId)
      }

      // Refresh history store immediately so newly saved chart appears in Recents / History
      try {
        await loadConversationsFromBackend(true)
      } catch (e) {}

      // Close dialog
      setShowDimensionDialog(false)
      setDimensionMismatchInfo(null)

      toast.success("Chart saved as standalone copy!")

    } catch (error) {
      console.error('Save as chart only failed:', error)
      toast.error("Failed to save chart copy")
    } finally {
      setIsSaving(false)
    }
  }

  // Proceed to save dialog (called after dimension check passes or user bypasses mismatch)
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

  // Open save dialog instead of saving directly
  // Check if there's a mode conflict (template chart being saved from chart mode)
  const checkModeConflict = (): boolean => {
    const { editorMode, templateSavedToCloud, currentTemplate, templateInBackground } = useTemplateStore.getState()
    const hasTemplate = !!(currentTemplate || templateInBackground)
    // Conflict: in chart mode, but this chart was originally a template chart from cloud
    return editorMode === 'chart' && templateSavedToCloud && hasTemplate
  }

  // Handle "Save Chart & Discard Template" — strips template, saves as chart-only
  const handleSaveChartDiscardTemplate = async () => {
    setShowModeConflictDialog(false)
    // Clear template state so extractTemplateData() returns null
    useTemplateStore.getState().clearAllTemplateState()
    // Proceed to save dialog (will now save without template)
    proceedToSaveDialog()
  }

  // Handle "Save as Separate Chart" — creates new conversation without template
  const handleSaveAsSeparateChart = async () => {
    setShowModeConflictDialog(false)
    if (!user) {
      toast.error("Please sign in to save charts")
      return
    }
    setIsSaving(true)
    try {
      const baseTitle = getEffectiveChartTitle()
      const conversationTitle = (baseTitle && baseTitle !== "No Chart Available" && baseTitle !== "Untitled Chart")
        ? `${baseTitle} (Copy)`
        : `Chart copy - ${new Date().toLocaleDateString()}`
      const response = await dataService.createConversation(
        conversationTitle,
        'Standalone chart copy (no template)'
      )
      if (response.error || !response.data) {
        toast.error("Failed to create chart copy")
        return
      }
      const newConversationId = response.data.id
      const liveStore = useChartStore.getState()
      const chartShapes = JSON.parse(JSON.stringify(useDecorationStore.getState().chartShapes || []))
      const rawChartData = prepareChartDataForSave(
        liveStore.chartData,
        liveStore.chartMode,
        liveStore.activeDatasetIndex,
        liveStore.activeGroupId,
        conversationTitle,
        newConversationId,
        true
      )
      const chartDataToSave = {
        ...rawChartData,
        datasets: Array.isArray(rawChartData?.datasets)
          ? rawChartData.datasets.map((ds: any) => ({
              ...ds,
              chartConfig: { ...(ds.chartConfig || {}), decorationShapes: chartShapes }
            }))
          : rawChartData?.datasets
      }
      const configToSave = {
        ...JSON.parse(JSON.stringify(liveStore.getActiveChartConfig() || {})),
        decorationShapes: chartShapes
      }
      const snapshotResult = await dataService.saveChartSnapshot(
        newConversationId,
        liveStore.chartType,
        chartDataToSave,
        configToSave,
        null,  // NO template
        null
      )
      if (snapshotResult.error) {
        toast.error("Failed to save chart snapshot")
        return
      }
      // Don't touch the original template chart - update local state AND active entity metadata to new entry
      const newSnapshotId = snapshotResult.data?.id || null
      syncActiveEntityToNewCloudCopy(newConversationId, newSnapshotId, conversationTitle)
      setBackendConversationId(newConversationId)
      if (newSnapshotId) {
        setCurrentSnapshotId(newSnapshotId)
      }
      // Clear template state locally
      useTemplateStore.getState().clearAllTemplateState()

      // Refresh history store immediately so newly saved chart appears in Recents / History
      try {
        await loadConversationsFromBackend(true)
      } catch (e) {}

      toast.success("Chart saved as separate copy!")
    } catch (error) {
      console.error('Save as separate chart failed:', error)
      toast.error("Failed to save chart copy")
    } finally {
      setIsSaving(false)
    }
  }

  const handleSaveClick = () => {
    if (editPresetId) {
      setShowUpdatePresetDialog(true)
      return
    }

    if (!hasJSON || !user) {
      toast.error("No chart to save or user not authenticated");
      return;
    }

    // Check for mode conflict FIRST (template chart being saved from chart mode)
    if (checkModeConflict()) {
      setShowModeConflictDialog(true)
      return
    }

    // Check for dimension mismatch
    if (checkDimensionMismatch()) {
      setShowDimensionDialog(true)
      return // Don't proceed with save dialog, show mismatch dialog instead
    }

    // No conflicts - proceed to save dialog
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
    // Clear everything
    clearCurrentChart()
    clearMessages()
    startNewConversation()
    resetChart()

    // Clear all decoration shapes
    useDecorationStore.getState().clearShapes()
    setHasJSON(false)
    setBackendConversationId(null)
    // Clear all template state to prevent data cascading to new charts
    useTemplateStore.getState().clearAllTemplateState()
    
    // Clear editPresetId state
    setEditPresetId(null)
    setPresetMetadata(null)

    // Show new chart setup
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

    // Set editor mode to chart
    setEditorMode('chart')

    // Clear everything just in case
    clearCurrentChart()
    clearMessages()
    startNewConversation()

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

  // Mobile layout for <=576px
  if (isMobile) {
    return (
      <div className="fixed inset-0 w-full h-full bg-gray-50 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between p-2 border-b bg-white flex-shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <button 
              onClick={() => setSandwichOpen(true)}
              className="p-1.5 hover:bg-slate-100 rounded-lg transition-all active:scale-90 flex-shrink-0"
              title="Open Menu"
            >
              <Menu className="w-5.5 h-5.5 text-slate-700" />
            </button>
          </div>
          <div className="flex items-center gap-2">
            {/* Mobile New / Add Dropdown */}
            {hasJSON && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className="p-1.5 h-8 w-8 flex-shrink-0 flex items-center justify-center rounded-lg text-blue-600 hover:text-blue-700 hover:bg-blue-50 dark:text-blue-500 dark:hover:text-blue-400 dark:hover:bg-blue-950/40 transition-colors cursor-pointer outline-none"
                    title="Add Single or Grouped Chart"
                  >
                    <SquarePen className="w-4 h-4 text-blue-600 dark:text-blue-500" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-44 z-[100] bg-white border border-slate-200 shadow-md rounded-md p-1">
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
            )}

            {hasJSON && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button 
                    className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-all active:scale-90"
                    title="More Options"
                  >
                    <Grip className="w-5.5 h-5.5 text-slate-700 dark:text-slate-300" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-[270px] max-h-[calc(100dvh-70px)] overflow-y-auto overscroll-contain p-1.5 z-[100] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-xl shadow-xl space-y-1">
                {/* File Name & Metadata Section */}
                <div className="px-2.5 py-2 border-b border-slate-100 dark:border-slate-800/60 mb-1 space-y-0.5 animate-none" onClick={(e) => e.stopPropagation()}>
                  {rename.isRenaming && rename.canEditTitle ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        ref={rename.renameInputRef as any}
                        type="text"
                        value={rename.renameValue}
                        onChange={(e) => rename.setRenameValue(e.target.value)}
                        onKeyDown={rename.handleRenameKeyDown}
                        onBlur={() => rename.setIsRenaming(false)}
                        className="flex-1 min-w-0 font-bold text-slate-800 dark:text-slate-100 text-xs.5 bg-transparent border-b border-indigo-500 outline-none w-full px-0 pb-0.5 focus:border-indigo-600"
                        autoFocus
                        disabled={rename.isSavingRename}
                      />
                      <button
                        onClick={rename.handleSaveRename}
                        disabled={rename.isSavingRename}
                        className="p-1 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 rounded text-emerald-600 dark:text-emerald-400 flex-shrink-0 flex items-center justify-center h-6 w-6"
                        title="Save"
                      >
                        {rename.isSavingRename ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-1.5 min-w-0">
                      <span className="font-bold text-slate-800 dark:text-slate-100 text-xs.5 truncate flex-1" title={rename.chartTitle}>
                        {rename.chartTitle}
                      </span>
                      {rename.canEditTitle && (
                        <button 
                          onClick={() => rename.handleStartRename()} 
                          className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded text-slate-400 hover:text-slate-650 transition-colors flex-shrink-0" 
                          title="Rename"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2 text-[9.5px] text-slate-400 dark:text-slate-500 font-medium select-none leading-normal w-full">
                    {(() => {
                      const cfgW = parseDim(activeConfig?.width);
                      const cfgH = parseDim(activeConfig?.height);
                      
                      let w = 800;
                      let h = 600;
                      
                      if (editorMode === 'template') {
                        if (renderedFormat) {
                          w = renderedFormat.skeleton?.dimensions?.width || 800;
                          h = renderedFormat.skeleton?.dimensions?.height || 600;
                        } else {
                          const template = currentTemplate || templateInBackground;
                          if (template) {
                            w = template.width;
                            h = template.height;
                          }
                        }
                      } else {
                        w = cfgW || (originalCloudDimensions ? parseDim(originalCloudDimensions.width) : null) || 800;
                        h = cfgH || (originalCloudDimensions ? parseDim(originalCloudDimensions.height) : null) || 600;
                      }
                      
                      const aspect = getAspectRatio(w, h);
                      
                      const leftLabel = (editorMode === 'template' && currentTemplate)
                        ? `Template - ${currentTemplate.name || "Template"}`
                        : `Chart - ${getChartTypeName(chartType)}`;
                        
                      return (
                        <>
                          <span className="truncate flex-1 min-w-0 text-left" title={leftLabel}>
                            {leftLabel}
                          </span>
                          <span className="flex-shrink-0 text-right font-semibold tabular-nums text-slate-450 dark:text-slate-405">
                            {aspect} | {w}px × {h}px
                          </span>
                        </>
                      );
                    })()}
                  </div>
                </div>

                {/* 1. Segmented Mode Toggle */}
                <div className={`px-2.5 py-0.5 flex justify-center mb-0.5 ${!hasData ? 'opacity-50 pointer-events-none' : ''}`}>
                  <div className="flex w-full bg-slate-100 dark:bg-slate-800 p-0.5 rounded-full border border-slate-200/60 dark:border-slate-700/60 shadow-inner">
                    <button 
                      disabled={!hasData}
                      onClick={(e) => {
                        e.stopPropagation();
                        const templateStore = useTemplateStore.getState();
                        templateStore.setGenerateMode('chart');
                        templateStore.setEditorMode('chart');
                      }} 
                      className={`flex-1 py-1 text-[11px] font-semibold rounded-full transition-colors text-center antialiased subpixel-antialiased ${
                        editorMode === 'chart' 
                          ? 'bg-indigo-600 text-white shadow-sm' 
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                      }`}
                    >
                      Chart
                    </button>
                    <button 
                      disabled={!hasData}
                      onClick={(e) => {
                        e.stopPropagation();
                        useTemplateStore.getState().requestTemplateTransition(() => {
                          const templateStore = useTemplateStore.getState();
                          ensureDefaultFormatSelected(useChartStore.getState().chartType || 'bar');
                          templateStore.setGenerateMode('format');
                          templateStore.performEditorModeChange('template');
                        });
                      }} 
                      className={`flex-1 py-1 text-[11px] font-semibold rounded-full transition-colors text-center antialiased subpixel-antialiased ${
                        editorMode === 'template' 
                          ? 'bg-indigo-600 text-white shadow-sm' 
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                      }`}
                    >
                      Template
                    </button>
                  </div>
                </div>

                <DropdownMenuSeparator className="bg-slate-100 dark:bg-slate-800/80" />

                {/* 2. Select Dropdown for Chart Types */}
                <div className="px-2.5 py-1">
                  <Select 
                    value={chartType} 
                    onValueChange={(val) => {
                      setChartType(val as any);
                    }}
                    disabled={!hasData}
                  >
                    <SelectTrigger className="h-9 w-full text-xs font-semibold border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg flex items-center justify-between px-3 shadow-xs transition-all active:scale-95 antialiased">
                      <div className="truncate text-slate-700 dark:text-slate-300">
                        <SelectValue placeholder="Select Chart Type" />
                      </div>
                    </SelectTrigger>
                    <SelectContent className="z-[110]">
                      {STANDARD_CHART_TYPES.map((type) => (
                        <SelectItem key={type.value} value={type.value} className="text-xs py-1.5">{type.label}</SelectItem>
                      ))}
                      <SelectSeparator />
                      {THREE_D_CHART_TYPES.map((type) => (
                        <SelectItem key={type.value} value={type.value} className="text-xs py-1.5 font-medium text-blue-600 dark:text-blue-400">{type.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* 3. Dynamic Chart Gallery Trigger (in Chart mode) */}
                {editorMode !== 'template' && (
                  <DropdownMenuItem 
                    disabled={!hasData}
                    onClick={() => {
                      setMobilePanel('styling');
                    }}
                    className="flex items-center gap-2 px-2.5 py-2 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg text-xs font-medium cursor-pointer text-slate-700 dark:text-slate-300"
                  >
                    <Palette className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                    <span>Chart Gallery</span>
                  </DropdownMenuItem>
                )}

                {/* 4. Save Chart/Template to Cloud */}
                <DropdownMenuItem 
                  disabled={!hasData}
                  onSelect={handleSaveClick}
                  className="flex items-center gap-2 px-2.5 py-2 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg text-xs font-medium cursor-pointer text-slate-700 dark:text-slate-300"
                >
                  <Cloud className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                  <span>Save to Cloud</span>
                </DropdownMenuItem>

                {/* 4.5 Share Collapsible Accordion */}
                <DropdownMenuItem 
                  disabled={!hasData}
                  onSelect={(e) => {
                    e.preventDefault();
                    if (!currentSnapshotId) {
                      toast.error("Please save your chart to the cloud first to share.");
                      return;
                    }
                    setShareExpanded(!shareExpanded);
                  }}
                  className="flex items-center justify-between w-full px-2.5 py-2 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg text-xs font-semibold cursor-pointer text-slate-700 dark:text-slate-300 select-none active:scale-98 transition-all"
                >
                  <div className="flex items-center gap-2">
                    <Share2 className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                    <span>Share</span>
                  </div>
                  <ChevronDown className={`w-3.5 h-3.5 text-slate-400 dark:text-slate-500 transition-transform duration-200 ${shareExpanded ? "transform rotate-180" : ""}`} />
                </DropdownMenuItem>

                {shareExpanded && currentSnapshotId && (
                  <div className="pl-4 pr-1 py-1 space-y-0.5 bg-slate-50 dark:bg-slate-900/50 rounded-lg animate-in fade-in slide-in-from-top-1 duration-200">
                    <DropdownMenuItem 
                      disabled={!hasData}
                      onClick={handleCopyShareLink}
                      className="flex items-center gap-2 px-2 py-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md text-xs font-medium cursor-pointer text-slate-755 dark:text-slate-355"
                    >
                      <Copy className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                      <span>Copy Link</span>
                    </DropdownMenuItem>
                    <DropdownMenuItem 
                      disabled={!hasData}
                      onClick={handleOpenShareLink}
                      className="flex items-center gap-2 px-2 py-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md text-xs font-medium cursor-pointer text-slate-755 dark:text-slate-355"
                    >
                      <ExternalLink className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                      <span>Open Link</span>
                    </DropdownMenuItem>
                  </div>
                )}

                {/* 5. Export Collapsible Accordion */}
                <DropdownMenuItem 
                  disabled={!hasData}
                  onSelect={(e) => {
                    e.preventDefault();
                    setExportExpanded(!exportExpanded);
                  }}
                  className="flex items-center justify-between w-full px-2.5 py-2 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg text-xs font-semibold cursor-pointer text-slate-700 dark:text-slate-300 select-none active:scale-98 transition-all"
                >
                  <div className="flex items-center gap-2">
                    <Download className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                    <span>Export</span>
                  </div>
                  <ChevronDown className={`w-3.5 h-3.5 text-slate-400 dark:text-slate-500 transition-transform duration-200 ${exportExpanded ? "transform rotate-180" : ""}`} />
                </DropdownMenuItem>

                {exportExpanded && (
                  <div className="pl-3 pr-1 py-1.5 space-y-2 bg-slate-50 dark:bg-slate-900/50 rounded-lg animate-in fade-in slide-in-from-top-1 duration-200">
                    {/* 1. Image Section */}
                    <div>
                      <div className="px-1 pb-1 text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                        Image
                      </div>
                      <div className="p-2 bg-white dark:bg-slate-800 rounded-lg border border-slate-200/80 dark:border-slate-800 space-y-2 select-none" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-slate-600 dark:text-slate-300 shrink-0">Quality:</span>
                          <select
                            value={headerExportQuality}
                            onChange={(e) => setHeaderExportQuality(Number(e.target.value))}
                            className="flex-1 min-w-0 max-w-[155px] text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer shadow-sm truncate"
                          >
                            <option value={4}>4x (UHD 4K)</option>
                            <option value={3}>3x (3K HD)</option>
                            <option value={2}>2x (2K QHD)</option>
                            <option value={1}>1x (Standard)</option>
                          </select>
                        </div>

                        <div className="flex items-center gap-2 pt-0.5">
                          <button
                            type="button"
                            disabled={!hasData}
                            onClick={() => {
                              if (editorMode === 'template') {
                                window.dispatchEvent(new CustomEvent('triggerTemplateExport', { detail: { format: 'png', scale: headerExportQuality } }))
                              } else {
                                exports.handleExport(headerExportQuality)
                              }
                            }}
                            className="flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2.5 bg-slate-50 dark:bg-slate-900 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 font-semibold text-xs rounded-lg border border-indigo-200 dark:border-indigo-800 shadow-sm transition-all active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <FileImage className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                            <span>PNG ({headerExportQuality}x)</span>
                          </button>
                          <button
                            type="button"
                            disabled={!hasData}
                            onClick={() => {
                              if (editorMode === 'template') {
                                window.dispatchEvent(new CustomEvent('triggerTemplateExport', { detail: { format: 'jpeg', scale: headerExportQuality } }))
                              } else {
                                exports.handleExportJPEG(headerExportQuality)
                              }
                            }}
                            className="flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2.5 bg-slate-50 dark:bg-slate-900 hover:bg-amber-50 dark:hover:bg-amber-950/40 text-amber-700 dark:text-amber-300 font-semibold text-xs rounded-lg border border-amber-200 dark:border-amber-800 shadow-sm transition-all active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <ImageIcon className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                            <span>JPEG ({headerExportQuality}x)</span>
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* 2. HTML Section */}
                    <div>
                      <div className="px-1 pb-1 text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                        HTML
                      </div>
                      <DropdownMenuItem 
                        disabled={!hasData}
                        onClick={() => {
                          if (editorMode === 'template') {
                            window.dispatchEvent(new CustomEvent('triggerTemplateExport', { detail: { format: 'html' } }))
                          } else {
                            exports.handleExportHTML()
                          }
                        }}
                        className="flex items-center justify-between px-2.5 py-2 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 rounded-lg text-xs font-medium cursor-pointer text-slate-700 dark:text-slate-200"
                      >
                        <div className="flex items-center gap-2">
                          <FileCode className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                          <span>Interactive HTML</span>
                        </div>
                        <span className="text-[10px] text-slate-400 font-normal">Standalone</span>
                      </DropdownMenuItem>
                    </div>

                    {/* 3. File Section */}
                    <div>
                      <div className="px-1 pb-1 text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                        File
                      </div>
                      <DropdownMenuItem 
                        disabled={!hasData}
                        onClick={() => {
                          if (editorMode === 'template') {
                            window.dispatchEvent(new CustomEvent('triggerTemplateExportCSV'))
                          } else {
                            exports.handleExportCSV()
                          }
                        }}
                        className="flex items-center justify-between px-2.5 py-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-xs font-medium cursor-pointer text-slate-700 dark:text-slate-200"
                      >
                        <div className="flex items-center gap-2">
                          <FileText className="w-4 h-4 text-slate-600 dark:text-slate-400" />
                          <span>CSV Data</span>
                        </div>
                        <span className="text-[10px] text-slate-400 font-normal">Spreadsheet</span>
                      </DropdownMenuItem>
                    </div>
                  </div>
                )}

                {/* 6. Reset / Clear Chart */}
                <DropdownMenuItem 
                  onSelect={handleCancel}
                  className="flex items-center gap-2 px-2.5 py-2 hover:bg-red-50 dark:hover:bg-red-950/20 text-red-650 dark:text-red-450 rounded-lg text-xs font-medium cursor-pointer"
                >
                  <Trash2 className="w-4 h-4 text-red-600 dark:text-red-450" />
                  <span>Clear Workspace</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            )}
            <SimpleProfileDropdown size="sm" />
          </div>
        </div>
        {/* Chart Preview / Welcome Area */}
        <div className={`flex-1 w-full flex flex-col items-center justify-center pb-16 ${hasJSON ? 'p-0 overflow-hidden' : 'p-2 overflow-y-auto'}`}>
          {!storeHydrated ? (
            renderCenterAreaLoader()
          ) : hasJSON ? (
            <div className="w-full max-w-full flex-1 flex flex-col justify-center items-center" style={{ maxHeight: 'calc(100vh - 120px)', height: '100%' }}>
              <PanelErrorBoundary panelName="Chart Preview">
                <ChartPreview
                  activeTab={mobilePanel || activeTab}
                  onTabChange={(tab) => {
                    setMobilePanel(tab);
                    setActiveTab(tab);
                  }}
                  onNewChart={handleNewChart}
                />
              </PanelErrorBoundary>
            </div>
          ) : (
            <EditorWelcomeScreen
              onDatasetClick={() => setMobilePanel('datasets_slices')}
              size="compact"
            />
          )}
        </div>
        {/* Bottom Navigation - horizontally scrollable, tiles never squish */}
        {/* fixed right-0 left-0 bottom-0 top-0 */}
        <nav className="fixed right-0 left-0 bottom-0 w-full bg-white border-t z-50 overflow-x-auto whitespace-nowrap flex-shrink-0">
          <div className="flex flex-row min-w-full">
            {TABS.map((tab) => {
              const Icon = tab.icon
              return (
                <button
                  key={tab.id}
                  onClick={() => {
                    if (tab.id === 'templates') {
                      useTemplateStore.getState().requestTemplateTransition(() => {
                        const templateStore = useTemplateStore.getState()
                        ensureDefaultFormatSelected(useChartStore.getState().chartType || 'bar')
                        templateStore.setGenerateMode('format')
                        templateStore.performEditorModeChange('template')
                        setMobilePanel('tpl_templates')
                        setActiveTab('tpl_templates')
                      })
                    } else {
                      setMobilePanel(tab.id)
                    }
                  }}
                  className={`grow shrink-0 flex flex-col items-center justify-center px-1.5 py-2 min-w-[54px] text-center ${mobilePanel === tab.id ? "text-blue-700" : "text-gray-500"}`}
                >
                  <Icon className="h-6 w-6 mb-1 mx-auto" />
                  <span className="text-xs font-medium truncate w-full">{tab.label}</span>
                </button>
              )
            })}
          </div>
        </nav>
        {/* Backdrop for mobile drawer */}
        {mobilePanel && (
          <div 
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs z-[55] transition-opacity duration-200"
            onClick={() => setMobilePanel(null)}
          />
        )}

        {/* Bottom Sheet/Drawer for Active Panel */}
        {mobilePanel && (
          <div className="fixed bottom-0 left-0 w-full mx-auto bg-white rounded-t-2xl shadow-2xl z-[60] animate-slide-up flex flex-col" style={{ height: '80vh' }}>
            <div className="w-12 h-1 bg-slate-300 rounded-full mx-auto my-2 flex-shrink-0 cursor-pointer hover:bg-slate-400 transition-colors" onClick={() => setMobilePanel(null)} />
            <div className="flex items-center justify-between px-4 pb-1.5 border-b">
              <div className="flex items-center gap-2">
                {(() => {
                  const Icon = TABS.find(t => t.id === mobilePanel)?.icon
                  return Icon ? <Icon className="h-4 w-4 text-blue-600" /> : null
                })()}
                <span className="font-semibold text-sm">{TABS.find(t => t.id === mobilePanel)?.label}</span>
              </div>
              <button onClick={() => setMobilePanel(null)} className="text-gray-400 hover:text-gray-700 p-1 rounded-lg hover:bg-gray-100 transition-colors">
                <svg width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-1">
              <PanelErrorBoundary panelName="Configuration Panel">
                <ConfigPanel
                  activeTab={mobilePanel}
                  onToggleSidebar={() => setMobilePanel(null)}
                  isSidebarCollapsed={false}
                  onTabChange={setMobilePanel}
                  onSaveClick={handleSaveClick}
                />
              </PanelErrorBoundary>
            </div>
          </div>
        )}

        {/* Save Chart Dialog with Name Input */}
        <SaveChartDialog
          open={showSaveChartDialog}
          defaultName={currentChartName}
          isUpdate={!!resolveActiveCloudConversationId()}
          isSaving={isSaving}
          onSave={handleSave}
          onCancel={() => setShowSaveChartDialog(false)}
        />

        {/* Dimension Mismatch Dialog */}
        {dimensionMismatchInfo && (
          <DimensionMismatchDialog
            isOpen={showDimensionDialog}
            onClose={() => {
              setShowDimensionDialog(false)
              setDimensionMismatchInfo(null)
            }}
            templateDimensions={dimensionMismatchInfo.templateDimensions}
            currentDimensions={dimensionMismatchInfo.currentDimensions}
            onGoToTemplateMode={handleGoToTemplateMode}
            onSaveAsChartOnly={handleSaveAsChartOnly}
            isSaving={isSaving}
          />
        )}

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
          onSuccess={() => {
            // Additional success logic if needed
          }}
        />

        {/* Save Mode Conflict Dialog */}
        <SaveModeConflictDialog
          isOpen={showModeConflictDialog}
          onClose={() => setShowModeConflictDialog(false)}
          onSaveChartDiscardTemplate={handleSaveChartDiscardTemplate}
          onSaveAsSeparateChart={handleSaveAsSeparateChart}
          isSaving={isSaving}
        />

        {/* Setup Dialog for New Charts */}
        <ChartSetupDialog
          open={showSetupDialog}
          onClose={() => setShowSetupDialog(false)}
          onConfirm={handleDimensionsConfirmed}
        />

        {/* Mode Change Confirmation Dialog */}
        <ModeChangeConfirmDialog
          open={showModeChangeConfirm}
          onOpenChange={setModeChangeConfirm}
          onConfirm={confirmModeChange}
          onCancel={cancelModeChange}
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
        {/* Sandwich Backdrop overlay */}
        {sandwichOpen && (
          <div 
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs transition-opacity duration-300 animate-in fade-in"
            style={{ zIndex: 90 }}
            onClick={() => setSandwichOpen(false)}
          />
        )}

        {/* Sandwich Drawer Window */}
        <div 
          className={`fixed top-0 bottom-0 left-0 bg-white border-r border-slate-200 flex flex-col shadow-2xl transition-transform duration-300 ease-out transform ${
            sandwichOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
          style={{ zIndex: 100, width: '280px' }}
        >
          {/* Drawer Header */}
          <div className="flex items-center justify-between pl-[18px] pr-3 py-2.5 border-b border-slate-100 flex-shrink-0">
            <div className="flex items-center gap-2">
              <img src="/svg/aichartor-icon-top-rounded.svg" alt="AIChartor" className="h-6 w-6 object-contain" />
              <span className="text-sm font-bold text-slate-700">AIChartor</span>
            </div>
            <button 
              onClick={() => setSandwichOpen(false)}
              className="p-1.5 hover:bg-slate-100 rounded-lg transition-colors"
            >
              <X className="w-5 h-5 text-slate-500" />
            </button>
          </div>

          {/* Drawer Content - Scrollable */}
          <div className="flex-1 flex flex-col min-h-0 overflow-hidden px-0 py-2">
            <div className="flex items-center gap-2 mx-2 mb-2">
              {/* Board Button */}
              <button
                onClick={() => {
                  router.push('/board');
                  setSandwichOpen(false);
                }}
                className="flex-1 h-9 flex items-center justify-center gap-2 px-3 hover:bg-slate-50 border border-slate-200/60 rounded-lg transition-all active:scale-95 shadow-sm text-slate-700 font-semibold text-sm"
                title="Board"
              >
                <LayoutDashboard className="w-4 h-4 text-slate-500" />
                <span>Board</span>
              </button>

              {/* AI Button */}
              <button
                onClick={() => {
                  router.push('/aichat');
                  setSandwichOpen(false);
                }}
                className="flex-1 h-9 flex items-center justify-center gap-2 px-3 hover:bg-slate-50 border border-slate-200/60 rounded-lg transition-all active:scale-95 shadow-sm text-slate-700 font-semibold text-sm"
                title="AI Chat"
              >
                <Sparkles className="w-4 h-4 text-slate-500" />
                <span>AI Chat</span>
              </button>
            </div>

            {/* Divider */}
            <div className="w-full h-px bg-slate-100 mb-2" />

            {/* History Section - remaining space */}
            <div className="flex-1 min-h-0 overflow-hidden">
              <HistoryDropdown variant="sidebar" onConversationRestored={() => setSandwichOpen(false)} />
            </div>
          </div>
        </div>
      </div>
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
              {TABS.map((tab) => {
                const Icon = tab.icon
                return (
                  <button
                    key={tab.id}
                    onClick={() => {
                      if (tab.id === 'templates') {
                        useTemplateStore.getState().requestTemplateTransition(() => {
                          const templateStore = useTemplateStore.getState()
                          ensureDefaultFormatSelected(useChartStore.getState().chartType || 'bar')
                          templateStore.setGenerateMode('format')
                          templateStore.performEditorModeChange('template')
                          setActiveTab('tpl_templates')
                          setRightSidebarCollapsed(false)
                        })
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
        <div className={`flex-1 min-w-0 h-full flex flex-col ${hasJSON ? 'p-0 overflow-hidden' : isTablet ? 'p-2 sm:p-4 overflow-y-auto justify-center items-center' : 'p-4 overflow-y-auto justify-center items-center'}`}>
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
          ) : hasJSON ? (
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

      {/* Dimension Mismatch Dialog */}
      {dimensionMismatchInfo && (
        <DimensionMismatchDialog
          isOpen={showDimensionDialog}
          onClose={() => {
            setShowDimensionDialog(false)
            setDimensionMismatchInfo(null)
          }}
          templateDimensions={dimensionMismatchInfo.templateDimensions}
          currentDimensions={dimensionMismatchInfo.currentDimensions}
          onGoToTemplateMode={handleGoToTemplateMode}
          onSaveAsChartOnly={handleSaveAsChartOnly}
          isSaving={isSaving}
        />
      )}

      {/* Save Mode Conflict Dialog */}
      <SaveModeConflictDialog
        isOpen={showModeConflictDialog}
        onClose={() => setShowModeConflictDialog(false)}
        onSaveChartDiscardTemplate={handleSaveChartDiscardTemplate}
        onSaveAsSeparateChart={handleSaveAsSeparateChart}
        isSaving={isSaving}
      />

      {/* Setup Dialog for New Charts */}
      <ChartSetupDialog
        open={showSetupDialog}
        onClose={() => setShowSetupDialog(false)}
        onConfirm={(dims, initialDatasets, chartType, uniformityMode, groupName, resolvedDatasetType) => {
          handleDimensionsConfirmed(dims, initialDatasets, chartType, uniformityMode, groupName, resolvedDatasetType);
          if (useTemplateStore.getState().editorMode === 'template') {
            useTemplateStore.getState().setEditorMode('chart');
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

      {/* Mode Change Confirmation Dialog */}
      <ModeChangeConfirmDialog
        open={showModeChangeConfirm}
        onOpenChange={setModeChangeConfirm}
        onConfirm={confirmModeChange}
        onCancel={cancelModeChange}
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




