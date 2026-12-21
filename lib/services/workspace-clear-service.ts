"use client"

import { useChartStore } from "@/lib/chart-store"
import { useChatStore } from "@/lib/chat-store"
import { useTemplateStore } from "@/lib/template-store"
import { useTemplateWorkspaceStore } from "@/lib/stores/template-workspace-store"
import { useDecorationStore } from "@/lib/stores/decoration-store"
import { useFormatGalleryStore } from "@/lib/stores/format-gallery-store"
import { useChartStyleStore } from "@/lib/stores/chart-style-store"
import { useSnapStateStore } from "@/lib/stores/snap-state-store"
import { clearCurrentChart, clearTemplateWorkspaceStorage } from "@/lib/storage-utils"

/**
 * Clears ONLY Chart Mode workspace (canvas, decorations, snap state, chart chat threads,
 * and Chart Mode storage). Never touches Template Mode drafts, format gallery, or template chat threads.
 */
export function clearChartWorkspace(): void {
  const chatStore = useChatStore.getState()
  if (chatStore.activeChatMode === "chart") {
    chatStore.stopGeneration()
  }
  try {
    useChartStyleStore.getState().closeGallery()
  } catch {}

  chatStore.clearThreadsForMode("chart")
  useChartStore.getState().resetStandaloneWorkspace()
  useSnapStateStore.getState().clearSnapState("chart")
  clearCurrentChart()
}

/**
 * Clears ONLY the active Template Draft (and its bound chat thread).
 * If it was the last remaining local template draft, also resets template gallery/legacy state
 * while staying in Template Mode. Never touches Chart Mode.
 */
export function clearActiveTemplateDraft(): void {
  const chatStore = useChatStore.getState()
  if (chatStore.activeChatMode === "template") {
    chatStore.stopGeneration()
  }
  try {
    useChartStyleStore.getState().closeGallery()
    useFormatGalleryStore.getState().closeGallery()
  } catch {}

  const tplWorkspace = useTemplateWorkspaceStore.getState()
  const activeDraftId = tplWorkspace.activeDraftId

  if (activeDraftId) {
    useSnapStateStore.getState().clearSnapState("template", activeDraftId)
    tplWorkspace.clearActiveDraft()

    if (useTemplateWorkspaceStore.getState().drafts.length === 0) {
      useTemplateStore.getState().clearAllTemplateState({ switchToChartMode: false })
      try {
        useFormatGalleryStore.getState().resetGallery()
      } catch {}
      useDecorationStore.getState().setShapes([], "template")
      useDecorationStore.getState().clearShapeHistory()
      useChatStore.getState().clearThreadsForMode("template")
    }
    if (useTemplateStore.getState().editorMode === "template") {
      useTemplateStore.setState({ editorMode: "template", generateMode: "format" })
    }
    return
  }

  clearAllTemplateWorkspace()
}

/**
 * Clears ALL local Template Mode drafts, format gallery state, decorations, snap states,
 * template storage, and template chat threads. Never touches Chart Mode or switches out of Template Mode.
 */
export function clearAllTemplateWorkspace(): void {
  const chatStore = useChatStore.getState()
  if (chatStore.activeChatMode === "template") {
    chatStore.stopGeneration()
  }
  try {
    useChartStyleStore.getState().closeGallery()
    useFormatGalleryStore.getState().resetGallery()
  } catch {}

  useTemplateWorkspaceStore.getState().clearAllDrafts()
  useTemplateStore.getState().clearAllTemplateState({ switchToChartMode: false })
  useDecorationStore.getState().setShapes([], "template")
  useDecorationStore.getState().clearShapeHistory()
  useSnapStateStore.getState().clearSnapState("template")
  clearTemplateWorkspaceStorage()

  if (useTemplateStore.getState().editorMode === "template") {
    useTemplateStore.setState({ editorMode: "template", generateMode: "format" })
    useTemplateWorkspaceStore.getState().mountActiveDraftToLiveCanvas({ preservePreselectedFormat: false })
    useChatStore.getState().clearThreadsForMode("template")
  }
}

/**
 * Starts a fresh empty chat/canvas inside the user's CURRENT mode without switching modes
 * and without leaking or wiping the other mode.
 */
export function startFreshChatInActiveMode(): void {
  try {
    useChartStyleStore.getState().closeGallery()
    useFormatGalleryStore.getState().closeGallery()
  } catch {}

  const currentMode = useTemplateStore.getState().editorMode === "template" ? "template" : "chart"

  if (currentMode === "template") {
    useChatStore.getState().stopGeneration()
    const tplWorkspace = useTemplateWorkspaceStore.getState()
    const activeDraft = tplWorkspace.getActiveDraft()

    if (activeDraft && !activeDraft.cloudConversationId) {
      useSnapStateStore.getState().clearSnapState("template", activeDraft.id)
      tplWorkspace.deleteDraft(activeDraft.id)
    }

    // Detach any remaining active draft so the user lands on a clean empty Template composer
    if (useTemplateWorkspaceStore.getState().activeDraftId) {
      useTemplateWorkspaceStore.getState().detachActiveDraft()
    } else {
      useTemplateWorkspaceStore.getState().mountActiveDraftToLiveCanvas({ preservePreselectedFormat: false })
    }

    try {
      useFormatGalleryStore.getState().clearSelection()
    } catch {}
    useTemplateStore.getState().clearAllTemplateState({ switchToChartMode: false })
    useTemplateStore.setState({ editorMode: "template", generateMode: "format" })
    // Reset only the active empty template thread (preserves parked threads of saved drafts)
    useChatStore.getState().startNewConversation(true)
    return
  }

  clearChartWorkspace()
  useTemplateStore.setState({ editorMode: "chart", generateMode: "chart" })
}
