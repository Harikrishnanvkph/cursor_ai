import React from "react"
import { useTemplateStore } from "@/lib/template-store"
import { useChartStore } from "@/lib/chart-store"
import { useFormatGalleryStore, isUnsavedFormatId } from "@/lib/stores/format-gallery-store"
import { useDecorationStore } from "@/lib/stores/decoration-store"
import { Button } from "@/components/ui/button"
import Link from "next/link"
import { Pencil, Trash2, LayoutGrid, Globe, User, Plus, Save, Check, X, Loader2, FileClock } from "lucide-react"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { useIsModernPanel, MODERN_PANEL_UI } from "@/components/editor/modern-panel-context"
import { getImageShapeGeometry } from "@/lib/format-image-shapes"
import { useShallow } from "zustand/react/shallow"

// Zone type → color mapping for skeleton preview
const ZONE_COLORS: Record<string, { bg: string; border: string }> = {
    chart: { bg: 'rgba(59, 130, 246, 0.3)', border: 'rgba(59, 130, 246, 0.5)' },
    text: { bg: 'rgba(16, 185, 129, 0.2)', border: 'rgba(16, 185, 129, 0.4)' },
    stat: { bg: 'rgba(245, 158, 11, 0.3)', border: 'rgba(245, 158, 11, 0.5)' },
    image: { bg: 'rgba(6, 182, 212, 0.2)', border: 'rgba(6, 182, 212, 0.45)' },
    background: { bg: 'rgba(139, 92, 246, 0.15)', border: 'rgba(139, 92, 246, 0.3)' },
    decoration: { bg: 'rgba(236, 72, 153, 0.12)', border: 'rgba(236, 72, 153, 0.3)' },
}

function TemplateSkeletonPreview({
    skeleton,
    dims,
    height = 140,
}: {
    skeleton: any
    dims: { width: number; height: number }
    height?: number
}) {
    const zones = (skeleton?.zones || []).filter((z: any) => z.visible !== false && z.position)
    const decorations = (skeleton?.decorations || []).filter((d: any) => d && d.visible !== false && typeof d.x === 'number' && typeof d.y === 'number')
    const palette = skeleton?.colorPalette
    const previewW = 240
    const scale = Math.min(previewW / dims.width, height / dims.height, 1)

    return (
        <div
            className="relative w-full mb-2 shrink-0 flex items-center justify-center pointer-events-none"
            style={{ height }}
        >
            <div
                className="relative shadow-sm rounded-sm bg-white ring-1 ring-gray-200 overflow-hidden"
                style={{
                    width: dims.width * scale,
                    height: dims.height * scale,
                    backgroundColor: palette?.background || '#f8f9fa',
                }}
            >
                {zones.map((zone: any) => {
                    const colors = ZONE_COLORS[zone.type] || ZONE_COLORS.decoration
                    const zoneW = zone.position.width * scale
                    const zoneH = zone.position.height * scale
                    const imgGeom = zone.type === 'image'
                        ? getImageShapeGeometry(zone.style?.shape, zone.style?.borderRadius, scale)
                        : null

                    return (
                        <div
                            key={zone.id}
                            className="absolute flex items-center justify-center overflow-hidden"
                            style={{
                                left: zone.position.x * scale,
                                top: zone.position.y * scale,
                                width: zoneW,
                                height: zoneH,
                                backgroundColor: colors.bg,
                                borderColor: colors.border,
                                borderWidth: 1,
                                borderStyle: 'solid',
                                ...(imgGeom?.kind === 'radius' && imgGeom.borderRadiusCss ? { borderRadius: imgGeom.borderRadiusCss } : {}),
                                ...(imgGeom?.kind === 'clip' && imgGeom.clipPathCss ? { clipPath: imgGeom.clipPathCss } : {}),
                            }}
                        >
                            {zoneW > 20 && zoneH > 10 && (
                                <span
                                    className="text-[6px] font-semibold uppercase tracking-wider truncate px-0.5 opacity-70"
                                    style={{ color: colors.border }}
                                >
                                    {zone.type === 'chart' ? '📊' :
                                        zone.type === 'stat' ? '#' :
                                            zone.type === 'image' ? '🖼' :
                                                zone.type === 'text' ? (zone.role === 'title' ? 'T' : 'Aa') : ''}
                                </span>
                            )}
                        </div>
                    )
                })}
                {decorations.map((deco: any, i: number) => {
                    const dw = Math.max(2, (deco.width || 24) * scale)
                    const dh = Math.max(2, (deco.height || 24) * scale)
                    return (
                        <div
                            key={deco.id || i}
                            className="absolute pointer-events-none"
                            style={{
                                left: deco.x * scale,
                                top: deco.y * scale,
                                width: dw,
                                height: dh,
                                backgroundColor: 'rgba(236, 72, 153, 0.14)',
                                border: '1px dashed rgba(236, 72, 153, 0.45)',
                                borderRadius: deco.type === 'circle' ? '9999px' : undefined,
                            }}
                        />
                    )
                })}
            </div>
        </div>
    )
}

interface TemplateListTabProps {
    mode?: 'editor' | 'aichat'
}

export function TemplateListTab({ mode = 'editor' }: TemplateListTabProps = {}) {
    const isModern = useIsModernPanel()
    const setGenerateMode = useTemplateStore((s) => s.setGenerateMode)

    const [confirmFormatOpen, setConfirmFormatOpen] = React.useState(false)
    const [pendingDeleteFormatId, setPendingDeleteFormatId] = React.useState<string | null>(null)
    const [savingUnsavedId, setSavingUnsavedId] = React.useState<string | null>(null)
    const [namingUnsavedId, setNamingUnsavedId] = React.useState<string | null>(null)
    const [unsavedNameInput, setUnsavedNameInput] = React.useState("")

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
        unsavedTemplates,
        promoteActiveToUnsaved,
        saveUnsavedTemplate,
        discardUnsavedTemplate,
        setSelectedFormat,
        contentPackage,
        setContentPackage,
        userFormats,
        isLoadingUserFormats,
        loadFormats
    } = useFormatGalleryStore(useShallow((s) => ({ formats: s.formats, selectedFormatId: s.selectedFormatId, selectedFormatSnapshot: s.selectedFormatSnapshot, unsavedTemplates: s.unsavedTemplates, promoteActiveToUnsaved: s.promoteActiveToUnsaved, saveUnsavedTemplate: s.saveUnsavedTemplate, discardUnsavedTemplate: s.discardUnsavedTemplate, setSelectedFormat: s.setSelectedFormat, contentPackage: s.contentPackage, setContentPackage: s.setContentPackage, userFormats: s.userFormats, isLoadingUserFormats: s.isLoadingUserFormats, loadFormats: s.loadFormats })))
    const { chartData, chartType, chartConfig } = useChartStore(useShallow((s) => ({ chartData: s.chartData, chartType: s.chartType, chartConfig: s.chartConfig })))
    const templateShapes = useDecorationStore(s => s.templateShapes)
    const editorMode = useTemplateStore(s => s.editorMode)

    // Sub-view toggle: 'global' (Official), 'mine' (My Templates), or 'unsaved' (Local Unsaved Templates)
    const [formatView, setFormatView] = React.useState<'global' | 'mine' | 'unsaved'>('global')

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

    // Auto-promote active template into Unsaved Templates if its zones OR Graphics/Textboxes differ from pristine catalog
    React.useEffect(() => {
        if (editorMode !== 'template' || !selectedFormatId || isUnsavedFormatId(selectedFormatId)) return
        const pristine = [...formats, ...userFormats].find(f => f.id === selectedFormatId)
        if (!pristine) return

        const pristineDecos = Array.isArray((pristine.skeleton as any)?.decorations)
            ? (pristine.skeleton as any).decorations
            : []
        const hasDecoEdits = JSON.stringify(templateShapes) !== JSON.stringify(pristineDecos)

        const activeZones = (selectedFormatSnapshot?.skeleton as any)?.zones
        const pristineZones = (pristine.skeleton as any)?.zones
        const hasZoneEdits =
            Boolean(activeZones && pristineZones) &&
            JSON.stringify(activeZones) !== JSON.stringify(pristineZones)

        if (hasDecoEdits || hasZoneEdits) {
            promoteActiveToUnsaved()
        }
    }, [editorMode, selectedFormatId, selectedFormatSnapshot, formats, userFormats, templateShapes, promoteActiveToUnsaved])

    const handleFormatSelect = (formatId: string) => {
        // Never wipe or flash when clicking the already-selected template in template mode
        if (formatId === selectedFormatId && editorMode === 'template') return
        useTemplateStore.getState().requestTemplateTransition(() => {
            // Clear legacy template state and switch cleanly (Content Bank text carries over; Unsaved Templates stay preserved)
            useTemplateStore.getState().clearAllTemplateState()
            setSelectedFormat(formatId, chartType || 'bar')
            useTemplateStore.getState().performEditorModeChange('template')
            setGenerateMode('format')
        })
    }

    const startSaveUnsaved = (e: React.MouseEvent, id: string, baseName: string) => {
        e.stopPropagation()
        setNamingUnsavedId(id)
        setUnsavedNameInput(`${baseName} (Custom)`)
    }

    const cancelSaveUnsaved = (e?: React.MouseEvent) => {
        e?.stopPropagation()
        setNamingUnsavedId(null)
        setUnsavedNameInput("")
    }

    const confirmSaveUnsaved = async (e: React.MouseEvent | React.FormEvent, id: string) => {
        e.stopPropagation()
        if ('preventDefault' in e) e.preventDefault()
        setSavingUnsavedId(id)
        try {
            const res = await saveUnsavedTemplate(id, unsavedNameInput.trim())
            if (res.success) {
                toast.success(`Saved "${res.format?.name || 'Template'}" to My Templates`)
                setNamingUnsavedId(null)
                setUnsavedNameInput("")
                setFormatView('mine')
            } else {
                toast.error(res.error || "Failed to save template")
            }
        } finally {
            setSavingUnsavedId(null)
        }
    }

    const handleDiscardUnsaved = (e: React.MouseEvent, id: string) => {
        e.stopPropagation()
        if (namingUnsavedId === id) {
            setNamingUnsavedId(null)
            setUnsavedNameInput("")
        }
        discardUnsavedTemplate(id)
        toast.info("Unsaved template discarded")
    }

    const activeFormats = formatView === 'global' ? formats : userFormats
    const isLoading = formatView === 'global'
        ? useFormatGalleryStore.getState().isLoadingFormats
        : formatView === 'mine'
            ? isLoadingUserFormats
            : false

    const safeUnsaved = unsavedTemplates || []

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

            {/* 2. Dedicated 3-Tab Switcher: Global | Mine | Unsaved */}
            <div
                className={
                    isModern
                        ? cn("grid grid-cols-3 gap-1 w-full", MODERN_PANEL_UI.segTrack)
                        : "grid grid-cols-3 p-1 bg-slate-100/90 dark:bg-slate-800/90 rounded-lg border border-slate-200/60 dark:border-slate-700/60 w-full"
                }
            >
                <button
                    type="button"
                    onClick={() => setFormatView('global')}
                    className={
                        isModern
                            ? cn(
                                MODERN_PANEL_UI.segItemBase,
                                "flex items-center justify-center gap-1 px-1.5",
                                formatView === 'global' && MODERN_PANEL_UI.segItemActive
                            )
                            : cn(
                                "flex items-center justify-center gap-1 py-1.5 px-1.5 text-xs rounded-md transition-all cursor-pointer",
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
                                "flex items-center justify-center gap-1 px-1.5",
                                formatView === 'mine' && MODERN_PANEL_UI.segItemActive
                            )
                            : cn(
                                "flex items-center justify-center gap-1 py-1.5 px-1.5 text-xs rounded-md transition-all cursor-pointer",
                                formatView === 'mine'
                                    ? "bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 shadow-2xs font-semibold"
                                    : "text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 font-medium"
                            )
                    }
                >
                    <User className="h-3 w-3 shrink-0" />
                    <span className="truncate">Mine</span>
                </button>
                <button
                    type="button"
                    onClick={() => setFormatView('unsaved')}
                    className={
                        isModern
                            ? cn(
                                MODERN_PANEL_UI.segItemBase,
                                "flex items-center justify-center gap-1 px-1.5",
                                formatView === 'unsaved' && MODERN_PANEL_UI.segItemActive
                            )
                            : cn(
                                "flex items-center justify-center gap-1 py-1.5 px-1.5 text-xs rounded-md transition-all cursor-pointer",
                                formatView === 'unsaved'
                                    ? "bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 shadow-2xs font-semibold"
                                    : "text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 font-medium"
                            )
                    }
                >
                    <FileClock className={cn("h-3 w-3 shrink-0", safeUnsaved.length > 0 && "text-amber-600")} />
                    <span className="truncate">Unsaved</span>
                    {safeUnsaved.length > 0 && (
                        <span className="inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full text-[9px] font-bold bg-amber-500 text-white leading-none shrink-0">
                            {safeUnsaved.length}
                        </span>
                    )}
                </button>
            </div>

            {/* 3. Dedicated Unsaved Templates View */}
            {formatView === 'unsaved' ? (
                safeUnsaved.length === 0 ? (
                    <div className="py-8 px-4 text-center border border-dashed border-slate-200 rounded-xl bg-slate-50/60">
                        <FileClock className="h-8 w-8 text-slate-300 mx-auto mb-2" />
                        <p className="text-xs font-medium text-slate-600 mb-1">
                            No unsaved templates yet
                        </p>
                        <p className="text-[11px] text-slate-400 leading-relaxed">
                            When you resize, restyle, or customize any Global or custom template, your working copy is kept safely here even if you switch templates.
                        </p>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 gap-2">
                        {safeUnsaved.map((unsaved) => {
                            const isSelected = selectedFormatId === unsaved.id
                            const previewFormat =
                                isSelected && selectedFormatSnapshot ? selectedFormatSnapshot : unsaved.snapshot
                            const dims = previewFormat.dimensions || { width: 1080, height: 1080 }
                            const isNaming = namingUnsavedId === unsaved.id
                            const isSaving = savingUnsavedId === unsaved.id

                            return (
                                <div
                                    key={unsaved.id}
                                    onClick={() => handleFormatSelect(unsaved.id)}
                                    className={cn(
                                        "p-2 rounded-xl cursor-pointer transition-colors border bg-white",
                                        isSelected
                                            ? "border-amber-400 bg-amber-50/30 ring-1 ring-amber-300/80 shadow-sm"
                                            : "border-slate-200/80 hover:border-amber-300 hover:shadow-sm"
                                    )}
                                >
                                    <TemplateSkeletonPreview
                                        skeleton={previewFormat.skeleton}
                                        dims={dims}
                                        height={140}
                                    />

                                    <div className="px-1 space-y-2">
                                        <div className="flex items-center justify-between gap-1.5">
                                            <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                                {isSelected && (
                                                    <span className="inline-block h-2 w-2 rounded-full bg-amber-500 flex-shrink-0" />
                                                )}
                                                <h4 className="font-semibold text-xs text-gray-900 truncate">
                                                    {unsaved.name}
                                                </h4>
                                            </div>
                                            <span className="text-[10px] text-gray-400 flex-shrink-0">
                                                {dims.width} × {dims.height}
                                            </span>
                                        </div>

                                        {mode === 'editor' && (
                                            isNaming ? (
                                                <form
                                                    onSubmit={(e) => confirmSaveUnsaved(e, unsaved.id)}
                                                    onClick={(e) => e.stopPropagation()}
                                                    className="flex items-center gap-1"
                                                >
                                                    <input
                                                        type="text"
                                                        value={unsavedNameInput}
                                                        onChange={(e) => setUnsavedNameInput(e.target.value)}
                                                        placeholder="Template name..."
                                                        autoFocus
                                                        className="flex-1 min-w-0 h-7 px-2 text-xs rounded-md border border-slate-300 bg-white text-slate-800 focus:outline-none focus:ring-1 focus:ring-amber-400"
                                                    />
                                                    <Button
                                                        type="submit"
                                                        size="icon"
                                                        disabled={isSaving}
                                                        className="h-7 w-7 bg-amber-600 hover:bg-amber-700 text-white shrink-0"
                                                        title="Confirm Save"
                                                    >
                                                        {isSaving ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                                                    </Button>
                                                    <Button
                                                        type="button"
                                                        size="icon"
                                                        variant="ghost"
                                                        disabled={isSaving}
                                                        onClick={cancelSaveUnsaved}
                                                        className="h-7 w-7 text-slate-500 hover:text-slate-700 shrink-0"
                                                        title="Cancel"
                                                    >
                                                        <X className="h-3.5 w-3.5" />
                                                    </Button>
                                                </form>
                                            ) : (
                                                <div className="flex items-center gap-1.5">
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        variant="outline"
                                                        onClick={(e) => startSaveUnsaved(e, unsaved.id, unsaved.baseFormatName)}
                                                        className="flex-1 h-7 text-[11px] font-medium bg-amber-50/70 hover:bg-amber-100 text-amber-900 border-amber-200/90 rounded-lg"
                                                    >
                                                        <Save className="h-3 w-3 mr-1" />
                                                        Save to Mine
                                                    </Button>
                                                    <Button
                                                        type="button"
                                                        size="icon"
                                                        variant="ghost"
                                                        onClick={(e) => handleDiscardUnsaved(e, unsaved.id)}
                                                        className="h-7 w-7 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg shrink-0"
                                                        title="Discard unsaved template"
                                                    >
                                                        <Trash2 className="h-3.5 w-3.5" />
                                                    </Button>
                                                </div>
                                            )
                                        )}
                                    </div>
                                </div>
                            )
                        })}
                    </div>
                )
            ) : isLoading ? (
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
