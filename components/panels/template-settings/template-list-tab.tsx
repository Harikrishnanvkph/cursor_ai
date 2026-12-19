import React from "react"
import { useTemplateStore } from "@/lib/template-store"
import { useChartStore } from "@/lib/chart-store"
import { useFormatGalleryStore } from "@/lib/stores/format-gallery-store"
import { useDecorationStore } from "@/lib/stores/decoration-store"
import { useTemplateWorkspaceStore } from "@/lib/stores/template-workspace-store"
import { buildStarterTemplateSample } from "@/lib/utils/template-chart-builder"
import { isBestFitTemplateForChart } from "@/components/dialogs/template-picker-grid"
import { TemplateSkeletonPreview } from "./template-skeleton-preview"
import { dataService } from "@/lib/data-service"
import { Button } from "@/components/ui/button"
import Link from "next/link"
import { Pencil, Trash2, LayoutGrid, Globe, User, Plus, Save, Check, X, Loader2, Star } from "lucide-react"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { useIsModernPanel, MODERN_PANEL_UI } from "@/components/editor/modern-panel-context"
import { useShallow } from "zustand/react/shallow"

interface TemplateListTabProps {
    mode?: 'editor' | 'aichat'
}

export function TemplateListTab({ mode = 'editor' }: TemplateListTabProps = {}) {
    const isModern = useIsModernPanel()
    const setGenerateMode = useTemplateStore((s) => s.setGenerateMode)

    const [confirmFormatOpen, setConfirmFormatOpen] = React.useState(false)
    const [pendingDeleteFormatId, setPendingDeleteFormatId] = React.useState<string | null>(null)
    const [savingCustomLayout, setSavingCustomLayout] = React.useState(false)
    const [namingCustomLayout, setNamingCustomLayout] = React.useState(false)
    const [customLayoutNameInput, setCustomLayoutNameInput] = React.useState("")

    const askDeleteFormat = (e: React.MouseEvent, id: string) => {
        e.stopPropagation()
        setPendingDeleteFormatId(id)
        setConfirmFormatOpen(true)
    }

    const cancelDeleteFormat = () => {
        setConfirmFormatOpen(false)
        setPendingDeleteFormatId(null)
    }

    const confirmDeleteFormat = async () => {
        if (pendingDeleteFormatId) {
            try {
                const { deleteFormat } = useFormatGalleryStore.getState()
                const res = await deleteFormat(pendingDeleteFormatId)
                if (res.success) {
                    toast.success("Template deleted successfully")
                } else {
                    toast.error(res.error || "Failed to delete template")
                }
            } catch (error: any) {
                console.error('Error deleting template:', error)
                toast.error(error.message || "Failed to delete template")
            }
        }
        setConfirmFormatOpen(false)
        setPendingDeleteFormatId(null)
    }

    // Format gallery store bindings
    const {
        formats,
        selectedFormatId,
        selectedFormatSnapshot,
        contentPackage,
        setContentPackage,
        userFormats,
        isLoadingUserFormats,
        loadFormats
    } = useFormatGalleryStore(useShallow((s) => ({
        formats: s.formats,
        selectedFormatId: s.selectedFormatId,
        selectedFormatSnapshot: s.selectedFormatSnapshot,
        contentPackage: s.contentPackage,
        setContentPackage: s.setContentPackage,
        userFormats: s.userFormats,
        isLoadingUserFormats: s.isLoadingUserFormats,
        loadFormats: s.loadFormats,
    })))
    const { chartData, chartType, chartConfig } = useChartStore(useShallow((s) => ({ chartData: s.chartData, chartType: s.chartType, chartConfig: s.chartConfig })))
    const templateShapes = useDecorationStore(s => s.templateShapes)
    const editorMode = useTemplateStore(s => s.editorMode)

    // Sub-view toggle: 'global' (Official) or 'mine' (My Templates)
    const [formatView, setFormatView] = React.useState<'global' | 'mine'>('global')

    // Load blueprints respecting store cooldown cache unless not yet populated
    React.useEffect(() => {
        loadFormats()
    }, [loadFormats])

    React.useEffect(() => {
        // Reconstruct content package if this is an actual layout chart or preparing to be one
        if (!contentPackage && chartData?.datasets?.length > 0) {
            import('@/lib/variant-engine').then(({ extractContentFromChartData }) => {
                try {
                    const pkg = extractContentFromChartData(chartType, chartData as any, chartConfig)
                    if (pkg) setContentPackage(pkg)
                } catch (e) {
                    console.error('Failed to extract content package:', e)
                }
            })
        }
    }, [chartData, chartType, chartConfig, contentPackage, setContentPackage])

    const pristineFormat = React.useMemo(() => {
        if (!selectedFormatId) return null
        return [...formats, ...userFormats].find(f => f.id === selectedFormatId) || null
    }, [selectedFormatId, formats, userFormats])

    const hasCustomLayoutEdits = React.useMemo(() => {
        if (editorMode !== 'template' || !selectedFormatId || !pristineFormat) return false
        const pristineDecos = Array.isArray((pristineFormat.skeleton as any)?.decorations)
            ? (pristineFormat.skeleton as any).decorations
            : []
        const hasDecoEdits = JSON.stringify(templateShapes) !== JSON.stringify(pristineDecos)
        const activeZones = (selectedFormatSnapshot?.skeleton as any)?.zones
        const pristineZones = (pristineFormat.skeleton as any)?.zones
        const hasZoneEdits =
            Boolean(activeZones && pristineZones) &&
            JSON.stringify(activeZones) !== JSON.stringify(pristineZones)
        const hasThemeEdit =
            ((selectedFormatSnapshot?.skeleton as any)?.stylePackId || null) !==
            ((pristineFormat.skeleton as any)?.stylePackId || null)
        return hasDecoEdits || hasZoneEdits || hasThemeEdit
    }, [editorMode, selectedFormatId, pristineFormat, selectedFormatSnapshot, templateShapes])

    const handleFormatSelect = (formatId: string) => {
        if (formatId === selectedFormatId && editorMode === 'template') return
        const ws = useTemplateWorkspaceStore.getState()
        const tplStore = useTemplateStore.getState()

        if (ws.activeDraftId) {
            ws.remapActiveDraftTemplate(formatId)
            if (tplStore.editorMode !== 'template') {
                tplStore.performEditorModeChange('template')
            }
            tplStore.setGenerateMode('format')
            return
        }

        // 0 drafts yet -> create Draft #1 with starter sample mapped to this template
        const starter = buildStarterTemplateSample(chartType || 'bar')
        const res = ws.createDraft({
            title: starter.title,
            kind: 'single',
            chartType: starter.chartType,
            chartData: starter.chartData,
            chartConfig: starter.chartConfig,
            formatId,
        })
        if (res.ok) {
            if (tplStore.editorMode !== 'template') {
                tplStore.performEditorModeChange('template')
            }
            tplStore.setGenerateMode('format')
        }
    }

    const startSaveCustomLayout = () => {
        setCustomLayoutNameInput(`${pristineFormat?.name || 'Template'} (Custom)`)
        setNamingCustomLayout(true)
    }

    const confirmSaveCustomLayout = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!selectedFormatSnapshot) return
        const finalName = customLayoutNameInput.trim() || `${pristineFormat?.name || 'Template'} (Custom)`
        setSavingCustomLayout(true)
        try {
            const skeletonToSave = {
                ...(selectedFormatSnapshot.skeleton as any),
                name: finalName,
                decorations: Array.isArray(templateShapes) ? JSON.parse(JSON.stringify(templateShapes)) : [],
            }
            const res = await dataService.createFormat({
                name: finalName,
                description: selectedFormatSnapshot.description || `Customized from ${pristineFormat?.name || 'Template'}`,
                category: selectedFormatSnapshot.category || 'infographic',
                skeleton: skeletonToSave,
                dimensions: selectedFormatSnapshot.dimensions || (selectedFormatSnapshot.skeleton as any)?.dimensions,
                tags: selectedFormatSnapshot.tags || [],
                isOfficial: false,
                isPublic: false,
                sortOrder: 0,
            })
            if (res.error || !res.data) {
                toast.error(res.error || "Failed to save layout")
                return
            }
            toast.success(`Saved "${res.data.name}" to Mine`)
            setNamingCustomLayout(false)
            setCustomLayoutNameInput("")
            await loadFormats(true)
            setFormatView('mine')
        } catch (err: any) {
            toast.error(err?.message || "Failed to save layout")
        } finally {
            setSavingCustomLayout(false)
        }
    }

    const activeFormats = formatView === 'global' ? formats : userFormats
    const isLoading = formatView === 'global'
        ? useFormatGalleryStore.getState().isLoadingFormats
        : isLoadingUserFormats

    return (
        <div className="space-y-2.5">
            {/* 1. First: + Create Template Button */}
            {mode === 'editor' && (
                <Button
                    asChild
                    variant="outline"
                    size="sm"
                    className="w-full h-8 text-xs font-medium bg-white hover:bg-slate-50 text-slate-700 hover:text-slate-900 border-slate-200 hover:border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700 dark:hover:bg-slate-700 shadow-2xs rounded-lg transition-all duration-150 active:scale-[0.99]"
                >
                    <Link href="/editor/custom-format" className="flex items-center justify-center gap-1.5">
                        <Plus className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                        <span>Create Template</span>
                    </Link>
                </Button>
            )}

            {/* 2. Dedicated 2-Tab Catalog Switcher: Global | Mine */}
            <div
                className={
                    isModern
                        ? cn("grid grid-cols-2 gap-1 w-full", MODERN_PANEL_UI.segTrack)
                        : "grid grid-cols-2 p-1 bg-slate-100/90 dark:bg-slate-800/90 rounded-lg border border-slate-200/60 dark:border-slate-700/60 w-full"
                }
            >
                <button
                    type="button"
                    onClick={() => setFormatView('global')}
                    className={
                        isModern
                            ? cn(
                                MODERN_PANEL_UI.segItemBase,
                                "flex items-center justify-center gap-1.5 px-2",
                                formatView === 'global' && MODERN_PANEL_UI.segItemActive
                            )
                            : cn(
                                "flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs rounded-md transition-all cursor-pointer",
                                formatView === 'global'
                                    ? "bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 shadow-2xs font-semibold"
                                    : "text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 font-medium"
                            )
                    }
                >
                    <Globe className="h-3 w-3 shrink-0" />
                    <span className="truncate">Global</span>
                </button>
                <button
                    type="button"
                    onClick={() => setFormatView('mine')}
                    className={
                        isModern
                            ? cn(
                                MODERN_PANEL_UI.segItemBase,
                                "flex items-center justify-center gap-1.5 px-2",
                                formatView === 'mine' && MODERN_PANEL_UI.segItemActive
                            )
                            : cn(
                                "flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs rounded-md transition-all cursor-pointer",
                                formatView === 'mine'
                                    ? "bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 shadow-2xs font-semibold"
                                    : "text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 font-medium"
                            )
                    }
                >
                    <User className="h-3 w-3 shrink-0" />
                    <span className="truncate">Mine</span>
                </button>
            </div>

            {/* 3. Contextual Save Layout to Mine Banner when active draft has custom layout/graphics */}
            {mode === 'editor' && hasCustomLayoutEdits && (
                <div className="p-2.5 rounded-xl bg-amber-50/80 border border-amber-200/90 space-y-2">
                    <div className="text-[11px] font-medium text-amber-900">
                        You modified this layout&apos;s zones, theme, or graphics.
                    </div>
                    {namingCustomLayout ? (
                        <form onSubmit={confirmSaveCustomLayout} className="flex items-center gap-1">
                            <input
                                type="text"
                                value={customLayoutNameInput}
                                onChange={(e) => setCustomLayoutNameInput(e.target.value)}
                                placeholder="Layout name..."
                                autoFocus
                                className="flex-1 min-w-0 h-7 px-2 text-xs rounded-md border border-amber-300 bg-white text-slate-800 focus:outline-none focus:ring-1 focus:ring-amber-400"
                            />
                            <Button
                                type="submit"
                                size="icon"
                                disabled={savingCustomLayout}
                                className="h-7 w-7 bg-amber-600 hover:bg-amber-700 text-white shrink-0"
                                title="Confirm Save"
                            >
                                {savingCustomLayout ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                            </Button>
                            <Button
                                type="button"
                                size="icon"
                                variant="ghost"
                                disabled={savingCustomLayout}
                                onClick={() => setNamingCustomLayout(false)}
                                className="h-7 w-7 text-slate-500 hover:text-slate-700 shrink-0"
                                title="Cancel"
                            >
                                <X className="h-3.5 w-3.5" />
                            </Button>
                        </form>
                    ) : (
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={startSaveCustomLayout}
                            className="w-full h-7 text-[11px] font-semibold bg-white hover:bg-amber-100/70 text-amber-900 border-amber-300 gap-1.5 cursor-pointer"
                        >
                            <Save className="h-3 w-3" />
                            Save Layout to Mine
                        </Button>
                    )}
                </div>
            )}

            {/* 4. Catalog Grid */}
            {isLoading ? (
                <div className="flex justify-center py-10">
                    <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-blue-500" />
                </div>
            ) : activeFormats.length === 0 ? (
                <div className="py-8 text-center border border-dashed border-gray-200 rounded-lg bg-gray-50/50">
                    <LayoutGrid className="h-8 w-8 text-gray-300 mx-auto mb-2" />
                    <p className="text-xs text-gray-500 mb-1">
                        {formatView === 'global'
                            ? 'No global templates available yet.'
                            : "You haven't created any custom templates yet."}
                    </p>
                    {formatView === 'mine' && mode === 'editor' && (
                        <Link
                            href="/editor/custom-format"
                            className="inline-flex items-center gap-1 mt-2 px-3 py-1.5 text-xs font-medium text-blue-600 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 transition-colors"
                        >
                            <Plus className="h-3 w-3" />
                            Create your first template
                        </Link>
                    )}
                </div>
            ) : (
                <div className="grid grid-cols-1 gap-2">
                    {activeFormats.map((format) => {
                        const isSelected = selectedFormatId === format.id
                        const isUserFormat = formatView === 'mine'

                        return (
                            <div
                                key={format.id}
                                className={
                                    isModern
                                        ? cn(
                                            "group p-2 rounded-xl cursor-pointer transition-colors border",
                                            isSelected
                                                ? "border-indigo-400 bg-indigo-50/40 ring-1 ring-indigo-200/70 shadow-sm"
                                                : "border-slate-200/80 bg-white hover:border-slate-300 hover:shadow-sm"
                                        )
                                        : `group p-2 rounded-lg cursor-pointer transition-all duration-200 border ${
                                            isSelected
                                                ? 'border-blue-400 bg-blue-50 ring-1 ring-blue-200 shadow-sm'
                                                : 'border-gray-200 bg-white hover:border-blue-300 hover:shadow-sm'
                                        }`
                                }
                                onClick={() => handleFormatSelect(format.id)}
                            >
                                <div className="min-w-0 flex-1 flex flex-col">
                                    <TemplateSkeletonPreview
                                        skeleton={format.skeleton}
                                        dims={format.dimensions}
                                        height={140}
                                    />

                                    <div className="flex items-center justify-between gap-1.5 px-1">
                                        <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                            {isSelected && (
                                                <span className="inline-block h-2 w-2 rounded-full bg-blue-600 flex-shrink-0" />
                                            )}
                                            <h4 className="font-semibold text-xs text-gray-900 truncate">{format.name}</h4>
                                            {isBestFitTemplateForChart(format, chartType || 'bar') && (
                                                <span className="inline-flex items-center gap-0.5 text-[9px] font-bold px-1.5 py-0.2 rounded-full bg-amber-100 text-amber-800 border border-amber-200 shrink-0">
                                                    <Star className="w-2.5 h-2.5 fill-amber-500 text-amber-600" />
                                                    Best Fit
                                                </span>
                                            )}
                                        </div>
                                        <div className="flex items-center gap-1 flex-shrink-0">
                                            <span className="text-[10px] text-gray-400">
                                                {format.dimensions.width} × {format.dimensions.height}
                                            </span>
                                            {isUserFormat && mode === 'editor' && (
                                                <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                                                    <Link href={`/editor/custom-format?id=${format.id}`} onClick={(e: any) => e.stopPropagation()}>
                                                        <Button size="icon" variant="ghost" className="h-6 w-6" title="Edit" type="button">
                                                            <Pencil className="h-3 w-3" />
                                                        </Button>
                                                    </Link>
                                                    <Button
                                                        size="icon"
                                                        variant="ghost"
                                                        className="h-6 w-6 text-red-400 hover:text-red-600 hover:bg-red-50"
                                                        title="Delete"
                                                        type="button"
                                                        onClick={(e: any) => askDeleteFormat(e, format.id)}
                                                    >
                                                        <Trash2 className="h-3 w-3" />
                                                    </Button>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )
                    })}
                </div>
            )}

            <ConfirmDialog
                open={confirmFormatOpen}
                title="Delete custom template?"
                description="This will permanently remove your custom template. This action cannot be undone."
                confirmText="Delete"
                cancelText="Cancel"
                variant="destructive"
                onConfirm={confirmDeleteFormat}
                onCancel={cancelDeleteFormat}
            />

            {/* Create button — only in Mine view */}
            {mode === 'editor' && formatView === 'mine' && (
                <div className="mt-2">
                    <Link
                        href="/editor/custom-format"
                        className="inline-flex items-center px-3 py-1.5 border border-dashed border-blue-400 rounded-md text-sm text-blue-700 hover:bg-blue-50 transition-colors"
                    >
                        <Plus className="h-3.5 w-3.5 mr-1.5" />
                        Create custom template
                    </Link>
                    <p className="text-xs text-gray-500 mt-1">
                        Design your own layout with zones for charts, text, stats & decorations.
                    </p>
                </div>
            )}
        </div>
    )
}
