"use client"

import { useState, useEffect } from "react"
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { useChartStore } from "@/lib/chart-store"
import { useChatStore } from "@/lib/chat-store"
import { useTemplateStore } from "@/lib/template-store"
import { useTemplateWorkspaceStore } from "@/lib/stores/template-workspace-store"
import { useDecorationStore } from "@/lib/stores/decoration-store"
import { useFormatGalleryStore } from "@/lib/stores/format-gallery-store"
import { useChartStyleStore } from "@/lib/stores/chart-style-store"
import { useSnapStateStore } from "@/lib/stores/snap-state-store"
import { clearCurrentChart, clearTemplateWorkspaceStorage } from "@/lib/storage-utils"

interface ClearChartDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    onSuccess?: () => void
}

export function ClearChartDialog({
    open,
    onOpenChange,
    onSuccess,
}: ClearChartDialogProps) {
    const [alsoClearOther, setAlsoClearOther] = useState(false)

    const editorMode = useTemplateStore((s) => s.editorMode)
    const draftsCount = useTemplateWorkspaceStore((s) => s.drafts.length)
    const activeDraftId = useTemplateWorkspaceStore((s) => s.activeDraftId)

    const setHasJSON = useChartStore((s) => s.setHasJSON)
    const resetStandaloneWorkspace = useChartStore((s) => s.resetStandaloneWorkspace)
    const clearMessages = useChatStore((s) => s.clearMessages)
    const startNewConversation = useChatStore((s) => s.startNewConversation)
    const setBackendConversationId = useChatStore((s) => s.setBackendConversationId)

    useEffect(() => {
        if (open) setAlsoClearOther(false)
    }, [open])

    const clearChartModeOnly = () => {
        clearMessages()
        startNewConversation(true)
        setBackendConversationId(null)
        try {
            useChartStyleStore.getState().closeGallery()
        } catch {}
        clearCurrentChart()
        resetStandaloneWorkspace()
        useSnapStateStore.getState().clearSnapState("chart")
        setHasJSON(false)
    }

    const clearAllTemplateMode = () => {
        try {
            useChartStyleStore.getState().closeGallery()
            useFormatGalleryStore.getState().resetGallery()
        } catch {}
        useTemplateWorkspaceStore.getState().clearAllDrafts()
        useTemplateStore.getState().clearAllTemplateState()
        useDecorationStore.getState().setShapes([], "template")
        useDecorationStore.getState().clearShapeHistory()
        useSnapStateStore.getState().clearSnapState("template")
        clearTemplateWorkspaceStorage()
        // Keep editorMode in template after clearing template drafts
        useTemplateStore.setState({ editorMode: "template", generateMode: "format" })
        useTemplateWorkspaceStore.getState().mountActiveDraftToLiveCanvas()
    }

    const handleConfirmClearChartMode = () => {
        if (onSuccess) onSuccess()
        clearChartModeOnly()
        if (alsoClearOther) {
            clearAllTemplateMode()
            useTemplateStore.setState({ editorMode: "chart", generateMode: "chart" })
        }
        onOpenChange(false)
    }

    const handleClearActiveDraftOnly = () => {
        if (onSuccess) onSuccess()
        if (activeDraftId) {
            useSnapStateStore.getState().clearSnapState("template", activeDraftId)
            useTemplateWorkspaceStore.getState().clearActiveDraft()
        } else {
            clearAllTemplateMode()
        }
        if (alsoClearOther) {
            clearChartModeOnly()
        }
        onOpenChange(false)
    }

    const handleClearAllTemplateDrafts = () => {
        if (onSuccess) onSuccess()
        clearAllTemplateMode()
        if (alsoClearOther) {
            clearChartModeOnly()
        }
        onOpenChange(false)
    }

    const isTemplate = editorMode === "template"

    return (
        <AlertDialog open={open} onOpenChange={onOpenChange}>
            <AlertDialogContent className="w-[92vw] sm:w-full sm:max-w-[500px] font-sans">
                <AlertDialogHeader>
                    <AlertDialogTitle>
                        {isTemplate ? "Clear Template Workspace" : "Clear Chart Workspace"}
                    </AlertDialogTitle>
                    <AlertDialogDescription asChild>
                        <div className="space-y-3 text-sm text-muted-foreground">
                            {isTemplate ? (
                                <p>
                                    Choose whether to remove only the currently open template draft or clear all{" "}
                                    {draftsCount} local template {draftsCount === 1 ? "draft" : "drafts"}.
                                    Your standalone Chart Mode charts and cloud-saved items remain completely safe.
                                </p>
                            ) : (
                                <p>
                                    Are you sure you want to clear your local Chart Mode workspace and start fresh?
                                    Your Template Mode drafts and cloud-saved charts remain completely safe.
                                </p>
                            )}

                            <div className="flex items-center space-x-2 pt-1">
                                <Checkbox
                                    id="also-clear-other-workspace"
                                    checked={alsoClearOther}
                                    onCheckedChange={(checked) => setAlsoClearOther(Boolean(checked))}
                                />
                                <Label
                                    htmlFor="also-clear-other-workspace"
                                    className="text-xs font-medium text-slate-600 cursor-pointer"
                                >
                                    {isTemplate
                                        ? "Also clear Chart Mode workspace"
                                        : "Also clear Template Mode drafts"}
                                </Label>
                            </div>
                        </div>
                    </AlertDialogDescription>
                </AlertDialogHeader>

                <AlertDialogFooter className="flex-col sm:flex-row gap-2">
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    {isTemplate ? (
                        <>
                            {draftsCount > 1 && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={handleClearAllTemplateDrafts}
                                    className="border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700"
                                >
                                    Clear All Drafts ({draftsCount})
                                </Button>
                            )}
                            <AlertDialogAction
                                onClick={handleClearActiveDraftOnly}
                                className="bg-red-600 hover:bg-red-700"
                            >
                                {draftsCount > 1 ? "Clear This Draft" : "Clear Template"}
                            </AlertDialogAction>
                        </>
                    ) : (
                        <AlertDialogAction
                            onClick={handleConfirmClearChartMode}
                            className="bg-red-600 hover:bg-red-700"
                        >
                            Clear Chart Workspace
                        </AlertDialogAction>
                    )}
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    )
}
