"use client"

import React, { useState, useRef, useCallback, useEffect, useMemo } from "react"
import dynamic from "next/dynamic"
import { useShallow } from "zustand/react/shallow"
import { useRouter } from "next/navigation"
import { Square } from "lucide-react"
import { saveChartToCloud } from "@/lib/save-utils"
import { getEffectiveChartTitle, resolveActiveCloudConversationId, useChartRename } from "@/lib/hooks/use-chart-rename"
import { useChartStore, prepareChartDataForSave } from "@/lib/chart-store"
import { useChatStore } from "@/lib/chat-store"
import { ChartLayout } from "@/components/chart-layout"
import { PanelErrorBoundary } from "@/components/ui/panel-error-boundary"
import { useHistoryStore } from "@/lib/history-store"
import { useTemplateStore } from "@/lib/template-store"
import { useTemplateWorkspaceStore } from "@/lib/stores/template-workspace-store"
import { useAuth } from "@/components/auth/AuthProvider"
import { useSubscriptionQuota } from "@/lib/hooks/use-subscription-quota"
import { HistoryDropdown } from "@/components/history-dropdown"
import { SimpleProfileDropdown } from "@/components/ui/simple-profile-dropdown"
import { UpgradeProDialog } from "@/components/dialogs/upgrade-pro-dialog"
import { toast } from "sonner"
import { useFormatGalleryStore } from "@/lib/stores/format-gallery-store"
import { useChartStyleStore } from "@/lib/stores/chart-style-store"
import { useSettingsStore } from "@/lib/stores/settings-store"
import { useUIStore } from "@/lib/stores/ui-store"
import { useDecorationStore } from "@/lib/stores/decoration-store"
import { useSnapStateStore } from "@/lib/stores/snap-state-store"
import { useChartActions } from "@/lib/hooks/use-chart-actions"
import { useChartExport } from "@/lib/hooks/use-chart-export"
import { useZoomPan } from "@/lib/hooks/use-zoom-pan"
import { dataService } from "@/lib/data-service"
import { DatasetService } from "@/lib/services/dataset-service"
import { GroupService } from "@/lib/services/group-service"
import { parseDimension } from "@/lib/utils/dimension-utils"
import { useSidebarContext, useSidebarInputDispatch } from "@/components/aichat/sidebar-context"
import { useIsMobile, useIsTablet } from "@/lib/hooks/use-screen-dimensions"
import { PromptTemplate, chartTemplate } from "@/components/aichat/prompt_template"
import { ChartAreaSkeleton, GenerationProgressView } from "@/components/aichat/aichat-helpers"
import { ChartPreview } from "@/components/chart-preview"
import { ModernEditorTopBar } from "@/components/editor/modern-editor-topbar"
import { ModernWorkspaceBottomBar } from "@/components/editor/modern-workspace-bottombar"
import { ModernAiChatLeftSidebar, type ModernAiChatRailTab } from "@/components/aichat/modern-aichat-left-sidebar"

const SaveChartDialog = dynamic(() => import("@/components/ui/save-chart-dialog").then(m => m.SaveChartDialog), { ssr: false })
const ClearChartDialog = dynamic(() => import("@/components/dialogs/clear-chart-dialog").then(m => m.ClearChartDialog), { ssr: false })
const FormatGallery = dynamic(() => import("@/components/gallery/FormatGallery").then(m => m.FormatGallery), { ssr: false })
const ChartStyleGalleryPage = dynamic(() => import("@/components/chart-style-gallery/ChartStyleGalleryPage").then(m => m.ChartStyleGalleryPage), { ssr: false })
const TabletAiChatView = dynamic(
  () => import("@/components/aichat/tablet-aichat-view").then(m => m.TabletAiChatView),
  { ssr: false, loading: () => <ChartAreaSkeleton /> }
)
const MobileModernAiChat = dynamic(
  () => import("@/components/aichat/mobile-modern-aichat").then(m => m.MobileModernAiChat),
  { ssr: false, loading: () => <ChartAreaSkeleton /> }
)

export default function AiChatPage() {
  return <AiChatPageContent />
}

function AiChatPageContent() {
  const { user, sessionReady } = useAuth()
  const router = useRouter()
  const [isUpgradeOpen, setIsUpgradeOpen] = useState(false)
  const { isPro, aiCreditsLimit, aiCreditsRemaining, freeAiCreditsRemaining, purchasedAiCredits } = useSubscriptionQuota()

  const {
    chartConfig,
    chartData,
    chartType,
    setChartType,
    resetChart,
    hasJSON,
    setHasJSON,
    originalCloudDimensions,
    currentSnapshotId
  } = useChartStore(useShallow(s => ({
    chartConfig: s.chartConfig,
    chartData: s.chartData,
    chartType: s.chartType,
    setChartType: s.setChartType,
    resetChart: s.resetChart,
    hasJSON: s.hasJSON,
    setHasJSON: s.setHasJSON,
    originalCloudDimensions: s.originalCloudDimensions,
    currentSnapshotId: s.currentSnapshotId,
  })))

  const {
    messages,
    currentChartState,
    isProcessing,
    continueConversation,
    retryPrompt,
    startNewConversation,
    clearMessages,
    setMessages,
    backendConversationId,
    selectedModel,
    setSelectedModel,
    includeImages,
    setIncludeImages
  } = useChatStore(useShallow(s => ({
    messages: s.messages,
    currentChartState: s.currentChartState,
    isProcessing: s.isProcessing,
    continueConversation: s.continueConversation,
    retryPrompt: s.retryPrompt,
    startNewConversation: s.startNewConversation,
    clearMessages: s.clearMessages,
    setMessages: s.setMessages,
    backendConversationId: s.backendConversationId,
    selectedModel: s.selectedModel,
    setSelectedModel: s.setSelectedModel,
    includeImages: s.includeImages,
    setIncludeImages: s.setIncludeImages,
  })))

  const { loadConversationsFromBackend, restoreConversation } = useHistoryStore(useShallow(s => ({
    loadConversationsFromBackend: s.loadConversationsFromBackend,
    restoreConversation: s.restoreConversation,
  })))
  const {
    generateMode,
    editorMode,
    currentTemplate,
    templateInBackground,
    syncTemplatesFromCloud,
  } = useTemplateStore(useShallow(s => ({
    generateMode: s.generateMode,
    editorMode: s.editorMode,
    currentTemplate: s.currentTemplate,
    templateInBackground: s.templateInBackground,
    syncTemplatesFromCloud: s.syncTemplatesFromCloud,
  })))

  const activeDraft = useTemplateWorkspaceStore(s =>
    s.activeDraftId ? s.drafts.find(d => d.id === s.activeDraftId) || null : null
  )

  const { isGalleryOpen, openGallery, selectedFormatId, contentPackage, formats, userFormats, selectedFormatSnapshot } = useFormatGalleryStore(useShallow(s => ({
    isGalleryOpen: s.isGalleryOpen,
    openGallery: s.openGallery,
    selectedFormatId: s.selectedFormatId,
    contentPackage: s.contentPackage,
    formats: s.formats,
    userFormats: s.userFormats,
    selectedFormatSnapshot: s.selectedFormatSnapshot,
  })))

  const renderedFormat = useMemo(() => {
    if (!selectedFormatId || !contentPackage) return null
    return selectedFormatSnapshot || [...formats, ...userFormats].find(f => f.id === selectedFormatId)
  }, [selectedFormatId, contentPackage, selectedFormatSnapshot, formats, userFormats])

  const activeConfig = useChartStore(s => {
    if (s.chartMode === 'single') {
      const ds = s.chartData.datasets[s.activeDatasetIndex]
      return ds?.chartConfig ?? s.chartConfig
    }
    const group = s.groups?.find(g => g.id === s.activeGroupId)
    return group?.chartConfig ?? s.chartConfig
  })

  const isStyleGalleryOpen = useChartStyleStore(s => s.isGalleryOpen)

  const [input, setInput] = useState("")
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const hasRestoredRef = useRef(false)
  const lastSyncedChartStateRef = useRef<string | null>(null)
  const lastHealedChartRef = useRef<any>(null)
  const hasMountSyncedRef = useRef(false)
  const lastShownChartKeyRef = useRef<string | null>(null)

  // Reset refs and scroll position on every mount to handle navigation properly
  useEffect(() => {
    window.scrollTo(0, 0)
    hasMountSyncedRef.current = false
    lastSyncedChartStateRef.current = null
    lastShownChartKeyRef.current = null
  }, [])

  // Consolidated mount-time sync: chartStore <-> chatStore
  useEffect(() => {
    if (hasMountSyncedRef.current) return
    hasMountSyncedRef.current = true

    const chartStoreState = useChartStore.getState()
    const chatStoreState = useChatStore.getState()

    if (chartStoreState.hasJSON && chartStoreState.chartData?.datasets?.length > 0) {
      chatStoreState.updateChartState({
        chartType: chartStoreState.chartType as any,
        chartData: chartStoreState.chartData as any,
        chartConfig: chartStoreState.chartConfig as any
      })
      chartStoreState.setHasJSON(true)
      hasRestoredRef.current = true
    }
  }, [])

  // Auto-migrate legacy 'template' mode to modern blueprint format mode
  useEffect(() => {
    if (generateMode === 'template') {
      useTemplateStore.getState().setGenerateMode('format')
    }
  }, [generateMode])

  // Chat is always enabled in both chart and template modes
  const isChatDisabled = false

  // Update initial message when template mode changes
  useEffect(() => {
    if (messages.length === 1 && messages[0].role === 'assistant') {
      const templateMessage = 'Describe your chart content. You can optionally select a template first, or browse templates after generation.'
      const defaultMessage = 'Hi! Describe the chart you want to create, or ask me to modify an existing chart.'

      const isTemplateMode = generateMode === 'format' || generateMode === 'template'
      const currentMessage = messages[0].content

      if (isTemplateMode && !selectedFormatId && currentMessage !== templateMessage && currentMessage !== defaultMessage) {
        setMessages([{ ...messages[0], content: templateMessage }])
      } else if (!isTemplateMode && currentMessage === templateMessage) {
        setMessages([{ ...messages[0], content: defaultMessage }])
      }
    }
  }, [generateMode, selectedFormatId, messages, setMessages])

  const [showActiveBanner, setShowActiveBanner] = useState(false)
  const sidebarContext = useSidebarContext()
  const setSidebarChatInput = useSidebarInputDispatch()
  const leftSidebarOpen = sidebarContext.leftSidebarOpen
  const setLeftSidebarOpen = sidebarContext.setLeftSidebarOpen
  const [hasLoadedBackendData, setHasLoadedBackendData] = useState(false)

  // Screen dimension hooks
  const isTablet = useIsTablet()
  const isMobile = useIsMobile()

  const [isTemplateModalOpen, setIsTemplateModalOpen] = useState(false)

  // Auto-sync backend data when user logs in (keyed on user?.id + sessionReady so stale JWTs
  // finish single-flight /auth/me refresh before parallel conversations + templates requests fire)
  const userId = user?.id
  useEffect(() => {
    if (userId && sessionReady && !hasLoadedBackendData) {
      setHasLoadedBackendData(true)
      Promise.all([
        loadConversationsFromBackend(),
        syncTemplatesFromCloud()
      ])
        .then(() => {
          const chatStore = useChatStore.getState()
          if (chatStore.backendConversationId && !currentChartState) {
            restoreConversation(chatStore.backendConversationId).catch(() => {})
          }
        })
        .catch(() => {
          setHasLoadedBackendData(false)
        })
    }

    if (!userId && hasLoadedBackendData) {
      setHasLoadedBackendData(false)
    }
  }, [userId, sessionReady, hasLoadedBackendData, loadConversationsFromBackend, syncTemplatesFromCloud, currentChartState, restoreConversation])

  const [showSaveChartDialog, setShowSaveChartDialog] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [saveChartDialogName, setSaveChartDialogName] = useState("")

  const handleSaveToCloudClick = useCallback(() => {
    const existingBackendId = resolveActiveCloudConversationId()
    const effectiveTitle = getEffectiveChartTitle()

    let defaultName = "Untitled Chart"
    if (effectiveTitle && effectiveTitle !== "No Chart Available" && effectiveTitle !== "Untitled Chart") {
      defaultName = effectiveTitle
    } else if (existingBackendId) {
      const conversations = useHistoryStore.getState().conversations
      const existingConversation = conversations.find(c => c.id === existingBackendId)
      if (existingConversation?.title) {
        defaultName = existingConversation.title
      }
    } else {
      const chartTitleFromConfig = activeConfig?.plugins?.title?.text
      if (chartTitleFromConfig) {
        defaultName = Array.isArray(chartTitleFromConfig) ? chartTitleFromConfig.join(' ') : String(chartTitleFromConfig)
      }
    }

    setSaveChartDialogName(defaultName)
    setShowSaveChartDialog(true)
  }, [activeConfig])

  const handleSaveChart = useCallback(async (name: string) => {
    setIsSaving(true)
    try {
      await saveChartToCloud({
        chartName: name,
        user,
        onSaveComplete: () => {
          setIsSaving(false)
          setShowSaveChartDialog(false)
        }
      })
    } catch {
      setIsSaving(false)
    }
  }, [user])

  const isUpdate = !!backendConversationId

  const handleSend = useCallback(async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    if (!input.trim() || isProcessing || isChatDisabled) return

    // Guard: Check AI credits (1 for chart, 2 for template/format mode)
    const templateStore = useTemplateStore.getState()
    const formatStore = useFormatGalleryStore.getState()
    const isTemplate =
      templateStore.editorMode === 'template' ||
      templateStore.generateMode === 'template' ||
      templateStore.generateMode === 'format' ||
      Boolean(formatStore.selectedFormatId) ||
      Boolean(templateStore.currentTemplate)
    const requiredCredits = isTemplate ? 2 : 1

    if (user && aiCreditsRemaining < requiredCredits) {
      setIsUpgradeOpen(true)
      toast.error(
        isTemplate
          ? `Template mode requires 2 AI credits, but you have ${aiCreditsRemaining} remaining. Top up your AI credits to continue!`
          : `You have reached your limit of ${aiCreditsLimit} AI credits. Top up your AI credits to continue!`
      )
      return
    }

    const userInput = input.trim()
    setInput("")

    if (textareaRef.current) {
      textareaRef.current.style.height = "36px"
    }

    try {
      await continueConversation(userInput)
    } catch (err: any) {
      if (err?.code === 'AI_CREDITS_EXHAUSTED' || err?.message?.toLowerCase().includes('credit')) {
        setIsUpgradeOpen(true)
      }
      toast.error(err.message || "Failed to process request")
    }

    setTimeout(() => {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" })
    }, 100)
  }, [input, isProcessing, continueConversation, isChatDisabled, setInput, textareaRef, user, aiCreditsRemaining, aiCreditsLimit])

  const handleRetryPrompt = useCallback(async (prompt: string) => {
    if (!prompt.trim() || isProcessing || isChatDisabled) return
    const templateStore = useTemplateStore.getState()
    const formatStore = useFormatGalleryStore.getState()
    const isTemplate =
      templateStore.editorMode === 'template' ||
      templateStore.generateMode === 'template' ||
      templateStore.generateMode === 'format' ||
      Boolean(formatStore.selectedFormatId) ||
      Boolean(templateStore.currentTemplate)
    const requiredCredits = isTemplate ? 2 : 1

    if (user && aiCreditsRemaining < requiredCredits) {
      setIsUpgradeOpen(true)
      toast.error(
        isTemplate
          ? `Template mode requires 2 AI credits, but you have ${aiCreditsRemaining} remaining. Top up your AI credits to continue!`
          : `You have reached your limit of ${aiCreditsLimit} AI credits. Top up your AI credits to continue!`
      )
      return
    }

    try {
      await retryPrompt(prompt)
    } catch (err: any) {
      if (err?.code === 'AI_CREDITS_EXHAUSTED' || err?.message?.toLowerCase().includes('credit')) {
        setIsUpgradeOpen(true)
      }
      toast.error(err.message || "Failed to process request")
    }

    setTimeout(() => {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" })
    }, 100)
  }, [isProcessing, isChatDisabled, retryPrompt, user, aiCreditsRemaining, aiCreditsLimit])

  const handleTemplateClick = useCallback(() => {
    setInput(chartTemplate)
    setSidebarChatInput(chartTemplate)
    setTimeout(() => {
      const ref = sidebarContext.textareaRef?.current || textareaRef.current
      if (ref) {
        ref.focus()
        ref.style.height = "36px"
        ref.style.height = `${ref.scrollHeight}px`
      }
    }, 0)
  }, [sidebarContext, setSidebarChatInput])

  const handleInputChange = useCallback((e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value
    setInput(val)

    const el = e.target
    if (!val) {
      el.style.height = "38px"
      el.style.overflowY = "hidden"
    } else {
      el.style.height = "auto"
      const singleRowHeight = 38
      const twoRowsMaxHeight = 68
      const nextHeight = Math.min(Math.max(el.scrollHeight, singleRowHeight), twoRowsMaxHeight)
      el.style.height = `${nextHeight}px`
      el.style.overflowY = el.scrollHeight > twoRowsMaxHeight ? "auto" : "hidden"
    }
  }, [])

  const handlePaste = useCallback(() => {
    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.style.height = "auto"
        const singleRowHeight = 38
        const twoRowsMaxHeight = 68
        const nextHeight = Math.min(Math.max(textareaRef.current.scrollHeight, singleRowHeight), twoRowsMaxHeight)
        textareaRef.current.style.height = `${nextHeight}px`
        textareaRef.current.style.overflowY = textareaRef.current.scrollHeight > twoRowsMaxHeight ? "auto" : "hidden"
      }
    })
  }, [])

  const handleNewConversation = useCallback(() => {
    try {
      useChartStyleStore.getState().closeGallery()
      useFormatGalleryStore.getState().closeGallery()
    } catch {}
    // Switch mode FIRST so syncChatThreadForMode never overwrites the freshly cleared thread
    useTemplateStore.getState().setEditorMode('chart')
    useTemplateStore.getState().setGenerateMode('chart')
    startNewConversation()
    setShowActiveBanner(false)
    lastShownChartKeyRef.current = null
  }, [startNewConversation])

  const handleResetChart = useCallback(() => {
    useChatStore.getState().stopGeneration()
    try {
      useChartStyleStore.getState().closeGallery()
      useFormatGalleryStore.getState().closeGallery()
    } catch {}
    clearMessages()
    useChartStore.getState().resetStandaloneWorkspace()
    setHasJSON(false)
    setShowActiveBanner(false)
    useChartStore.getState().setCurrentSnapshotId(null)
    useFormatGalleryStore.getState().resetGallery()
    useTemplateWorkspaceStore.getState().clearAllDrafts()
    useTemplateStore.getState().clearAllTemplateState()
    useSnapStateStore.getState().clearSnapState('chart')
    useSnapStateStore.getState().clearSnapState('template')
    useTemplateStore.getState().setEditorMode('chart')
    useTemplateStore.getState().setGenerateMode('chart')
    lastShownChartKeyRef.current = null
  }, [clearMessages, setHasJSON])

  // Auto-scroll to bottom when new messages arrive
  const prevMessagesCountRef = useRef(messages.length)
  useEffect(() => {
    if (messages.length > 1 && messages.length > prevMessagesCountRef.current) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" })
    }
    prevMessagesCountRef.current = messages.length
  }, [messages])

  // Track currentChartState changes and self-heal live chart store if a generated chart is missing from canvas
  useEffect(() => {
    if (currentChartState) {
      const ds = currentChartState.chartData?.datasets
      const chartStateHash = `${currentChartState.chartType}_${ds?.length || 0}_${currentChartState.chartData?.labels?.length || 0}`

      if (
        editorMode === 'chart' &&
        Array.isArray(ds) &&
        ds.length > 0 &&
        (chartData?.datasets?.length ?? 0) === 0 &&
        lastHealedChartRef.current !== currentChartState
      ) {
        lastHealedChartRef.current = currentChartState
        const liveStore = useChartStore.getState()
        if (liveStore.activeWorkspace !== 'chart') {
          liveStore.exitTemplateWorkspace()
        }
        useChartStore.getState().setFullChart({
          ...currentChartState,
          replaceMode: true,
          preserveHistory: true,
        })
        setHasJSON(true)
      }

      if (lastSyncedChartStateRef.current !== chartStateHash) {
        lastSyncedChartStateRef.current = chartStateHash
        setHasJSON(true)
      }
    } else {
      lastSyncedChartStateRef.current = null
      lastHealedChartRef.current = null
    }
  }, [currentChartState, editorMode, chartData?.datasets?.length, hasJSON, setHasJSON])

  const hasActiveChart = currentChartState !== null && hasJSON
  const hasVisualContent = Boolean(
    (chartData?.datasets?.length > 0 && hasJSON) ||
    (editorMode === 'template' && (Boolean(activeDraft) || currentTemplate || templateInBackground))
  )
  const hasConversationMessages = useMemo(
    () => messages.some(m =>
      m.role === 'user' || (
        m.role === 'assistant' && !(
          m.content.includes('Hi! Describe the chart') ||
          m.content.includes('Please attach a template') ||
          m.content.includes('Select a template from the options') ||
          m.content.includes('Describe your chart content') ||
          m.content.includes('Please select a format')
        )
      )
    ),
    [messages]
  )

  // Active banner tracking via in-memory ref
  useEffect(() => {
    if (hasActiveChart) {
      const ds = currentChartState?.chartData?.datasets
      const chartKey = `${currentChartState?.chartType}_${ds?.length || 0}_${currentChartState?.chartData?.labels?.length || 0}`
      if (lastShownChartKeyRef.current !== chartKey) {
        lastShownChartKeyRef.current = chartKey
        setShowActiveBanner(true)
      }
    }
  }, [hasActiveChart, currentChartState])

  // Auto-hide banner after 8 seconds
  useEffect(() => {
    if (showActiveBanner && hasActiveChart) {
      const timer = setTimeout(() => {
        setShowActiveBanner(false)
      }, 8000)
      return () => clearTimeout(timer)
    }
  }, [showActiveBanner, hasActiveChart])

  // Store hydration guard (chart store + template workspace store)
  const [storeHydrated, setStoreHydrated] = useState(() =>
    Boolean(
      (useChartStore.persist as any)?.hasHydrated?.() &&
      (useTemplateWorkspaceStore.persist as any)?.hasHydrated?.()
    )
  )

  useEffect(() => {
    const checkHydrated = () =>
      Boolean(
        (useChartStore.persist as any)?.hasHydrated?.() &&
        (useTemplateWorkspaceStore.persist as any)?.hasHydrated?.()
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
    const fallback = setTimeout(() => {
      setStoreHydrated(true)
      useTemplateWorkspaceStore.getState().reconcileWorkspaceOnHydration()
    }, 300)
    return () => {
      clearTimeout(fallback)
      unsubChart?.()
      unsubTplWs?.()
    }
  }, [])

  // Content readiness - synchronously ready if already hydrated, no artificial timer delay
  const [contentReady, setContentReady] = useState(() =>
    !!(useChartStore.persist as any)?.hasHydrated?.()
  )

  useEffect(() => {
    if (!storeHydrated || contentReady) return
    const raf = requestAnimationFrame(() => {
      setContentReady(true)
    })
    return () => cancelAnimationFrame(raf)
  }, [storeHydrated, contentReady])

  // ── Modern Interface State & Handlers (/aichat Desktop & Tablet) ──
  const editorInterface = useSettingsStore(s => s.editorInterface)
  const isModern = storeHydrated && !isMobile && editorInterface === "modern"

  const [modernRailTab, setModernRailTab] = useState<ModernAiChatRailTab>("chat")
  const [modernPanelCollapsed, setModernPanelCollapsed] = useState(false)
  const chartContainerRef = useRef<HTMLDivElement | null>(null)
  const zoomPan = useZoomPan()
  const rename = useChartRename()
  const exports = useChartExport({
    onToggleLeftSidebar: () => setModernPanelCollapsed(v => !v),
    isLeftSidebarCollapsed: modernPanelCollapsed,
  })
  const { setChartType: applyChartTypeChange } = useChartActions()
  const canvasBgType = useUIStore(s => s.canvasBgType)
  const canvasBgColor = useUIStore(s => s.canvasBgColor)

  const [showClearDialog, setShowClearDialog] = useState(false)
  const [isSharingLink, setIsSharingLink] = useState(false)

  const handleModernSaveClick = useCallback(() => {
    if (!hasJSON && !activeDraft) {
      toast.error("No chart to save")
      return
    }
    handleSaveToCloudClick()
  }, [hasJSON, activeDraft, handleSaveToCloudClick])

  const handleCopyShareLink = useCallback(async () => {
    if (!currentSnapshotId) {
      toast.error("Please ensure the chart is saved before sharing.")
      return
    }
    try {
      setIsSharingLink(true)
      toast.loading("Generating share link...", { id: "share-link" })
      const response = await dataService.generateShareLink(currentSnapshotId)
      if (response.error || !response.data) {
        throw new Error(response.error || "Failed to generate link")
      }
      const shareUrl = `${window.location.origin}/share/${response.data.share_id}`
      await navigator.clipboard.writeText(shareUrl)
      toast.success("Share link copied to clipboard!", { id: "share-link" })
    } catch (err: any) {
      toast.error(err.message || "Failed to generate share link.", { id: "share-link" })
    } finally {
      setIsSharingLink(false)
    }
  }, [currentSnapshotId])

  const handleOpenShareLink = useCallback(async () => {
    if (!currentSnapshotId) {
      toast.error("Please ensure the chart is saved before sharing.")
      return
    }
    const newWindow = window.open("about:blank", "_blank")
    if (!newWindow) {
      toast.error("Pop-up blocked! Please allow popups for this site.")
      return
    }
    try {
      setIsSharingLink(true)
      toast.loading("Generating share link...", { id: "share-link" })
      const response = await dataService.generateShareLink(currentSnapshotId)
      if (response.error || !response.data) {
        throw new Error(response.error || "Failed to generate link")
      }
      const shareUrl = `${window.location.origin}/share/${response.data.share_id}`
      newWindow.location.href = shareUrl
      toast.dismiss("share-link")
    } catch (err: any) {
      newWindow.close()
      toast.error(err.message || "Failed to generate share link.", { id: "share-link" })
    } finally {
      setIsSharingLink(false)
    }
  }, [currentSnapshotId])

  const handleModernNewChat = useCallback(() => {
    handleNewConversation()
    setInput("")
    setSidebarChatInput("")
    setModernRailTab("chat")
    setModernPanelCollapsed(false)
  }, [handleNewConversation, setSidebarChatInput])

  // Modern AI Chat Layout (Desktop & Tablet >= 768px when editorInterface === "modern")
  if (isModern) {
    return (
      <div className="flex-1 flex flex-col min-w-0 h-screen w-full overflow-hidden bg-white">
        <ModernEditorTopBar
          activeApp="aichat"
          chartType={chartType}
          onChartTypeChange={(type) => applyChartTypeChange(type as any)}
          chartContainerRef={chartContainerRef}
          rename={rename}
          zoomPan={zoomPan}
          exports={exports}
          hasJSON={hasJSON}
          hasData={hasVisualContent}
          hasChatMessages={hasConversationMessages}
          isSaving={isSaving}
          isSharingLink={isSharingLink}
          currentSnapshotId={currentSnapshotId}
          onSaveClick={handleModernSaveClick}
          onClearClick={() => setShowClearDialog(true)}
          onCopyShareLink={handleCopyShareLink}
          onOpenShareLink={handleOpenShareLink}
          onNewChatClick={handleModernNewChat}
        />

        {/* Main Workspace Row */}
        <div className="flex-1 flex min-w-0 min-h-0 w-full bg-white overflow-hidden relative">
          <ModernAiChatLeftSidebar
            activeTab={modernRailTab}
            onTabChange={setModernRailTab}
            collapsed={modernPanelCollapsed}
            onCollapsedChange={setModernPanelCollapsed}
            isTablet={isTablet}
            messages={messages}
            input={input}
            setInput={setInput}
            onSend={handleSend}
            onRetry={handleRetryPrompt}
            onInputChange={handleInputChange}
            onPaste={handlePaste}
            onNewChat={handleModernNewChat}
            isProcessing={isProcessing}
            isChatDisabled={isChatDisabled}
            hasActiveChart={hasActiveChart}
            showActiveBanner={showActiveBanner}
            setShowActiveBanner={setShowActiveBanner}
            selectedModel={selectedModel}
            setSelectedModel={setSelectedModel}
            includeImages={includeImages}
            setIncludeImages={setIncludeImages}
            aiCreditsRemaining={aiCreditsRemaining}
            aiCreditsLimit={aiCreditsLimit}
            freeAiCreditsRemaining={freeAiCreditsRemaining}
            purchasedAiCredits={purchasedAiCredits}
            onOpenUpgrade={() => setIsUpgradeOpen(true)}
            textareaRef={textareaRef}
            messagesEndRef={messagesEndRef}
            currentChartState={currentChartState}
          />

          {/* Center Canvas / Content Area */}
          <div className="flex-1 min-w-0 h-full flex flex-col overflow-hidden relative bg-white">
            {!contentReady && hasJSON && !isGalleryOpen && !isStyleGalleryOpen && (
              <div className="absolute inset-0 z-20 bg-white">
                <ChartAreaSkeleton />
              </div>
            )}

            {isGalleryOpen ? (
              <FormatGallery
                leftSidebarOpen={!modernPanelCollapsed}
                setLeftSidebarOpen={(open) => setModernPanelCollapsed(!open)}
              />
            ) : isStyleGalleryOpen ? (
              <PanelErrorBoundary panelName="Chart Style Gallery">
                <ChartStyleGalleryPage />
              </PanelErrorBoundary>
            ) : hasVisualContent ? (
              <div
                className="flex-1 min-h-0 w-full flex flex-col overflow-hidden relative"
                style={{
                  backgroundColor: canvasBgType === "transparent" ? "transparent" : canvasBgColor,
                  backgroundImage:
                    canvasBgType === "transparent"
                      ? `linear-gradient(45deg, #f1f5f9 25%, transparent 25%), linear-gradient(-45deg, #f1f5f9 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #f1f5f9 75%), linear-gradient(-45deg, transparent 75%, #f1f5f9 75%)`
                      : undefined,
                  backgroundSize: canvasBgType === "transparent" ? "20px 20px" : undefined,
                  backgroundPosition:
                    canvasBgType === "transparent" ? "0 0, 0 10px, 10px -10px, -10px 0px" : undefined,
                }}
              >
                {isProcessing && (
                  <div className="absolute top-3 left-1/2 -translate-x-1/2 z-40 bg-white px-4 py-2 rounded-full border border-indigo-200/80 shadow-lg flex items-center gap-3 animate-in fade-in slide-in-from-top-2 duration-200">
                    <div className="w-2.5 h-2.5 rounded-full bg-indigo-600 animate-ping" />
                    <span className="text-xs font-semibold text-slate-800">
                      Updating chart with AI...
                    </span>
                    <button
                      type="button"
                      onClick={() => useChatStore.getState().stopGeneration()}
                      className="text-xs px-2.5 py-0.5 rounded-full bg-slate-100 hover:bg-red-50 hover:text-red-600 text-slate-600 font-medium transition-colors flex items-center gap-1 cursor-pointer"
                    >
                      <Square className="w-2.5 h-2.5 fill-current text-red-500" />
                      <span>Cancel</span>
                    </button>
                  </div>
                )}

                <div className="flex-1 min-h-0 w-full flex flex-col overflow-hidden">
                  <PanelErrorBoundary panelName="Chart Preview">
                    <ChartPreview
                      variant="aichat"
                      hideToolbar={true}
                      externalZoomPan={zoomPan}
                      externalContainerRef={chartContainerRef}
                      onToggleLeftSidebar={() => setModernPanelCollapsed(v => !v)}
                      isLeftSidebarCollapsed={modernPanelCollapsed}
                    />
                  </PanelErrorBoundary>
                </div>

                <ModernWorkspaceBottomBar
                  chartContainerRef={chartContainerRef}
                  zoomPan={zoomPan}
                  isSidebarCollapsed={modernPanelCollapsed}
                  onOpenDimensionsPanel={() => {
                    useUIStore.getState().setActiveSidebarTab("general")
                    setModernRailTab("tools")
                    setModernPanelCollapsed(false)
                  }}
                />
              </div>
            ) : isProcessing ? (
              <GenerationProgressView />
            ) : (
              <PromptTemplate
                size="large"
                onSampleClick={() => {
                  handleTemplateClick()
                  setModernRailTab("chat")
                  setModernPanelCollapsed(false)
                }}
                isTemplateModalOpen={isTemplateModalOpen}
                setIsTemplateModalOpen={setIsTemplateModalOpen}
              />
            )}
          </div>
        </div>

        {/* Modern AI Chat Dialogs */}
        <ClearChartDialog
          open={showClearDialog}
          onOpenChange={setShowClearDialog}
          onSuccess={() => {
            setShowActiveBanner(false)
            lastShownChartKeyRef.current = null
          }}
        />

        <SaveChartDialog
          open={showSaveChartDialog}
          defaultName={saveChartDialogName}
          isUpdate={!!resolveActiveCloudConversationId()}
          isSaving={isSaving}
          onSave={handleSaveChart}
          onCancel={() => setShowSaveChartDialog(false)}
        />

        <UpgradeProDialog
          open={isUpgradeOpen}
          onOpenChange={setIsUpgradeOpen}
          featureHighlight="ai"
          title="Need More AI Credits?"
          description={`You have ${aiCreditsRemaining} AI credits remaining. Choose a top-up pack to keep generating charts.`}
        />
      </div>
    )
  }

  // Universal Gallery views (Desktop & Tablet full-page; Mobile renders as overlays inside MobileModernAiChat)
  if (!isMobile && isGalleryOpen) {
    return (
      <FormatGallery
        leftSidebarOpen={leftSidebarOpen}
        setLeftSidebarOpen={setLeftSidebarOpen}
      />
    )
  }

  if (!isMobile && isStyleGalleryOpen) {
    return (
      <PanelErrorBoundary panelName="Chart Style Gallery">
        <ChartStyleGalleryPage />
      </PanelErrorBoundary>
    )
  }

  // Tablet Layout (768px - 1023px)
  if (isTablet) {
    return (
      <TabletAiChatView
        user={user}
        handleNewConversation={handleNewConversation}
        handleResetChart={handleResetChart}
        storeHydrated={storeHydrated}
        contentReady={contentReady}
        hasJSON={hasJSON}
        chartData={chartData}
        isProcessing={isProcessing}
        messages={messages}
        input={input}
        setInput={setInput}
        handleSend={handleSend}
        onRetry={handleRetryPrompt}
        hasConversationMessages={hasConversationMessages}
        handleInputChange={handleInputChange}
        handlePaste={handlePaste}
        textareaRef={textareaRef}
        messagesEndRef={messagesEndRef}
        isChatDisabled={isChatDisabled}
        hasActiveChart={hasActiveChart}
        showActiveBanner={showActiveBanner}
        setShowActiveBanner={setShowActiveBanner}
        selectedModel={selectedModel}
        setSelectedModel={setSelectedModel}
        includeImages={includeImages}
        setIncludeImages={setIncludeImages}
        aiCreditsRemaining={aiCreditsRemaining}
        aiCreditsLimit={aiCreditsLimit}
        freeAiCreditsRemaining={freeAiCreditsRemaining}
        purchasedAiCredits={purchasedAiCredits}
        isUpgradeOpen={isUpgradeOpen}
        setIsUpgradeOpen={setIsUpgradeOpen}
        isTemplateModalOpen={isTemplateModalOpen}
        setIsTemplateModalOpen={setIsTemplateModalOpen}
        currentChartState={currentChartState}
        currentSnapshotId={currentSnapshotId}
        showSaveChartDialog={showSaveChartDialog}
        setShowSaveChartDialog={setShowSaveChartDialog}
        saveChartDialogName={saveChartDialogName}
        isUpdate={isUpdate}
        isSaving={isSaving}
        handleSaveChart={handleSaveChart}
        handleSaveToCloudClick={handleSaveToCloudClick}
      />
    )
  }

  // Mobile Layout (< 768px) — Always renders Modern Mobile Studio UI
  if (isMobile) {
    return (
      <MobileModernAiChat
        user={user}
        storeHydrated={storeHydrated}
        contentReady={contentReady}
        hasJSON={hasJSON}
        chartData={chartData}
        chartType={chartType}
        setChartType={setChartType}
        isProcessing={isProcessing}
        messages={messages}
        input={input}
        setInput={setInput}
        handleSend={handleSend}
        onRetry={handleRetryPrompt}
        hasConversationMessages={hasConversationMessages}
        handleInputChange={handleInputChange}
        handlePaste={handlePaste}
        textareaRef={textareaRef}
        messagesEndRef={messagesEndRef}
        isChatDisabled={isChatDisabled}
        hasActiveChart={hasActiveChart}
        showActiveBanner={showActiveBanner}
        setShowActiveBanner={setShowActiveBanner}
        selectedModel={selectedModel}
        setSelectedModel={setSelectedModel}
        includeImages={includeImages}
        setIncludeImages={setIncludeImages}
        aiCreditsRemaining={aiCreditsRemaining}
        aiCreditsLimit={aiCreditsLimit}
        freeAiCreditsRemaining={freeAiCreditsRemaining}
        purchasedAiCredits={purchasedAiCredits}
        isUpgradeOpen={isUpgradeOpen}
        setIsUpgradeOpen={setIsUpgradeOpen}
        isTemplateModalOpen={isTemplateModalOpen}
        setIsTemplateModalOpen={setIsTemplateModalOpen}
        currentChartState={currentChartState}
        handleNewConversation={handleNewConversation}
        handleResetChart={handleResetChart}
        activeConfig={activeConfig}
        originalCloudDimensions={originalCloudDimensions}
        currentSnapshotId={currentSnapshotId}
        renderedFormat={renderedFormat}
        showSaveChartDialog={showSaveChartDialog}
        setShowSaveChartDialog={setShowSaveChartDialog}
        saveChartDialogName={saveChartDialogName}
        isUpdate={isUpdate}
        isSaving={isSaving}
        handleSaveChart={handleSaveChart}
        handleSaveToCloudClick={handleSaveToCloudClick}
      />
    )
  }

  // Desktop Layout (default)
  return (
    <>
      {/* Floating global header for history and avatar */}
      {storeHydrated && !hasVisualContent && !isTablet && !isMobile && !isGalleryOpen && !isStyleGalleryOpen && (
        <div className="fixed top-4 right-4 z-50 flex items-center gap-3">
          <HistoryDropdown variant="full" />
          <SimpleProfileDropdown size="sm" />
        </div>
      )}

      {/* Skeleton overlay: covers the content area until chart/format is fully painted */}
      {(!storeHydrated || (!contentReady && hasJSON)) && (
        <div className="absolute inset-0 z-20 bg-white dark:bg-slate-950 rounded-l-2xl">
          <ChartAreaSkeleton />
        </div>
      )}

      {/* Real content */}
      {hasVisualContent ? (
        <div className="relative w-full h-full flex-1 flex flex-col">
          {isProcessing && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-4 py-2 rounded-full border border-indigo-200/80 dark:border-indigo-800 shadow-lg flex items-center gap-3 animate-in fade-in slide-in-from-top-2 duration-200">
              <div className="w-2.5 h-2.5 rounded-full bg-indigo-600 animate-ping" />
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                Updating chart with AI...
              </span>
              <button
                type="button"
                onClick={() => {
                  useChatStore.getState().stopGeneration()
                }}
                className="text-xs px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 text-slate-600 dark:text-slate-300 font-medium transition-colors flex items-center gap-1 cursor-pointer"
              >
                <Square className="w-2.5 h-2.5 fill-current text-red-500" />
                <span>Cancel</span>
              </button>
            </div>
          )}
          <ChartLayout
            leftSidebarOpen={leftSidebarOpen}
            setLeftSidebarOpen={setLeftSidebarOpen}
          />
        </div>
      ) : isProcessing ? (
        <GenerationProgressView />
      ) : (
        <PromptTemplate
          size="large"
          onSampleClick={handleTemplateClick}
          isTemplateModalOpen={isTemplateModalOpen}
          setIsTemplateModalOpen={setIsTemplateModalOpen}
        />
      )}

      {/* Save Dialog Popup */}
      <SaveChartDialog
        open={showSaveChartDialog}
        defaultName={saveChartDialogName}
        isUpdate={isUpdate}
        isSaving={isSaving}
        onSave={handleSaveChart}
        onCancel={() => setShowSaveChartDialog(false)}
      />

      {/* Upgrade Pro Dialog for Desktop Viewport */}
      <UpgradeProDialog
        open={isUpgradeOpen}
        onOpenChange={setIsUpgradeOpen}
        featureHighlight="ai"
        title="Need More AI Credits?"
        description={`You have ${aiCreditsRemaining} AI credits remaining. Choose a top-up pack to keep generating charts.`}
      />
    </>
  )
}
