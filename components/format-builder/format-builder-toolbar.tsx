"use client"

import React from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  ZoomIn, ZoomOut, Hand,
  Grid3X3, ArrowLeft, Save, X, Search, Info,
  FileText, Pencil, Check, ChevronDown,
  SquareDashedMousePointer,
  Maximize2, ArrowLeftRight, Undo2, Redo2, Trash2, Copy, Ruler,
} from 'lucide-react'
import { useFormatBuilder } from './format-builder-context'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator
} from '@/components/ui/dropdown-menu'
import { Slider } from '@/components/ui/slider'
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover'
import {
  buildCopyFormatName,
  buildFormatSaveSkeleton,
  CATEGORY_OPTIONS,
  MAX_FORMAT_NAME_LENGTH,
} from './format-builder-utils'
import type { FormatCategory } from '@/lib/format-types'
import {
  convertFromPixels,
  convertToPixels,
  getStandardAspectRatio,
  type DimensionUnit,
} from '@/lib/utils/dimension-utils'

const ZOOM_VALUES: number[] = (() => {
  let values: number[] = [];
  for (let i = 10; i <= 50; i += 1) values.push(i);
  for (let i = 52; i <= 100; i += 2) values.push(i);
  for (let i = 103; i <= 160; i += 3) values.push(i);
  for (let i = 165; i <= 210; i += 5) values.push(i);
  for (let i = 216; i <= 300; i += 6) values.push(i);
  for (let i = 310; i <= 380; i += 10) values.push(i);
  for (let i = 392; i <= 500; i += 12) values.push(i);
  return values;
})();
import { useRouter } from 'next/navigation'
import { dataService } from '@/lib/data-service'
import { toast } from 'sonner'
import { useDecorationStore } from '@/lib/stores/decoration-store'
import { useFormatGalleryStore } from '@/lib/stores/format-gallery-store'
import { decorationFileRegistry } from '@/lib/stores/decoration-file-registry'
import { useShallow } from "zustand/react/shallow"

const POPULAR_DIMENSION_PRESETS = [
  { label: 'Instagram Post',    aspect: '1:1',    width: 1080, height: 1080 },
  { label: 'Instagram Portrait',aspect: '4:5',    width: 1080, height: 1350 },
  { label: 'Story / Reels',     aspect: '9:16',   width: 1080, height: 1920 },
  { label: 'HD / YouTube',      aspect: '16:9',   width: 1920, height: 1080 },
  { label: 'X / Twitter Post',  aspect: '16:9',   width: 1200, height: 675  },
  { label: 'LinkedIn Post',     aspect: '1.91:1', width: 1200, height: 627  },
  { label: 'Pinterest Pin',     aspect: '2:3',    width: 1000, height: 1500 },
  { label: 'A4 Portrait',       aspect: '1:√2',   width: 794,  height: 1123 },
  { label: 'A4 Landscape',      aspect: '√2:1',   width: 1123, height: 794  },
] as const

export function FormatBuilderToolbar() {
  const router = useRouter()
  const {
    skeleton, formatName, setFormatName,
    formatDesc, setFormatDesc,
    category, setCategory,
    tagsInput, setTagsInput,
    sortOrder, setSortOrder,
    zoom, setZoom, showGuides, setShowGuides,
    showRulers, setShowRulers, smartGuidesEnabled, setSmartGuidesEnabled,
    customGuides, clearCustomGuides,
    gridSize, setGridSize,
    panMode, setPanMode,
    marqueeMode, setMarqueeMode,
    setPanOffset,
    setDimensions,
    clearAll,
    isEditing, editFormat,
    adminMode,
    isDirty, markSaved, clearDraft,
    canUndoZones, canRedoZones, undoZones, redoZones,
    blobRegistry,
  } = useFormatBuilder()

  const {
    selectedShapeId,
    selectedShapeIds,
    shapes,
    canUndo: canUndoShapes,
    canRedo: canRedoShapes,
    undoShapeAction,
    redoShapeAction,
  } = useDecorationStore(useShallow((s) => ({ selectedShapeId: s.selectedShapeId, selectedShapeIds: s.selectedShapeIds, shapes: s.shapes, canUndo: s.canUndo, canRedo: s.canRedo, undoShapeAction: s.undoShapeAction, redoShapeAction: s.redoShapeAction })))

  const [confirmCancelOpen, setConfirmCancelOpen] = React.useState(false)
  const [confirmClearOpen, setConfirmClearOpen] = React.useState(false)
  const lastGridSizeRef = React.useRef<number>(gridSize > 0 ? gridSize : 10)
  if (gridSize > 0) {
    lastGridSizeRef.current = gridSize
  }
  const isGridActive = showGuides && gridSize > 0
  const handleToggleGrid = () => {
    if (isGridActive) {
      setShowGuides(false)
      setGridSize(0)
    } else {
      setShowGuides(true)
      setGridSize(lastGridSizeRef.current || 10)
    }
  }

  const [isBusy, setIsBusy] = React.useState(false)
  const [busyMessage, setBusyMessage] = React.useState('')
  const dims = skeleton.dimensions

  // ─── File Menu & Inline Rename State ───
  const [fileMenuOpen, setFileMenuOpen] = React.useState(false)
  const [isRenamingInMenu, setIsRenamingInMenu] = React.useState(false)
  const [isRenamingHeader, setIsRenamingHeader] = React.useState(false)
  const [showAdditionalInfo, setShowAdditionalInfo] = React.useState(false)
  const [isSavingCopyInMenu, setIsSavingCopyInMenu] = React.useState(false)
  const [copyNameInput, setCopyNameInput] = React.useState('')
  const menuRenameInputRef = React.useRef<HTMLInputElement>(null)
  const headerRenameInputRef = React.useRef<HTMLInputElement>(null)
  const copyNameInputRef = React.useRef<HTMLInputElement>(null)

  React.useEffect(() => {
    if (isRenamingInMenu) {
      requestAnimationFrame(() => {
        menuRenameInputRef.current?.focus()
        menuRenameInputRef.current?.select()
      })
    }
  }, [isRenamingInMenu])

  React.useEffect(() => {
    if (isSavingCopyInMenu) {
      requestAnimationFrame(() => {
        copyNameInputRef.current?.focus()
        copyNameInputRef.current?.select()
      })
    }
  }, [isSavingCopyInMenu])

  React.useEffect(() => {
    if (isRenamingHeader) {
      requestAnimationFrame(() => {
        headerRenameInputRef.current?.focus()
        headerRenameInputRef.current?.select()
      })
    }
  }, [isRenamingHeader])

  // ─── Dimensions Popover State (px / cm / mm) ───
  const [dimOpen, setDimOpen] = React.useState(false)
  const [dimUnit, setDimUnit] = React.useState<DimensionUnit>('px')
  const [widthInput, setWidthInput] = React.useState(String(dims.width))
  const [heightInput, setHeightInput] = React.useState(String(dims.height))
  const [dimError, setDimError] = React.useState('')

  React.useEffect(() => {
    setWidthInput(String(convertFromPixels(dims.width, dimUnit)))
    setHeightInput(String(convertFromPixels(dims.height, dimUnit)))
  }, [dims.width, dims.height, dimUnit, dimOpen])

  const applyManualDimensions = (wStr = widthInput, hStr = heightInput, unit = dimUnit) => {
    const rawW = parseFloat(wStr)
    const rawH = parseFloat(hStr)
    if (isNaN(rawW) || isNaN(rawH) || rawW <= 0 || rawH <= 0) {
      setDimError('Enter valid positive dimensions')
      return
    }
    const pxW = convertToPixels(rawW, unit)
    const pxH = convertToPixels(rawH, unit)
    if (pxW < 200 || pxH < 200) {
      setDimError('Minimum size is 200 × 200 px')
      return
    }
    if (pxW > 4000 || pxH > 4000) {
      setDimError('Maximum size is 4000 × 4000 px')
      return
    }
    setDimError('')
    const aspect = getStandardAspectRatio(pxW, pxH)
    setDimensions(pxW, pxH, aspect, 'Custom')
  }

  const handleSwapDimensions = () => {
    const nextW = dims.height
    const nextH = dims.width
    const aspect = getStandardAspectRatio(nextW, nextH)
    setDimensions(nextW, nextH, aspect, 'Custom')
  }

  const currentZoomPct = Math.round(zoom * 100)

  let closestIndex = 0
  let minDiff = Infinity
  for (let i = 0; i < ZOOM_VALUES.length; i++) {
    const diff = Math.abs(ZOOM_VALUES[i] - currentZoomPct)
    if (diff < minDiff) {
      minDiff = diff
      closestIndex = i
    }
  }

  const handleSliderChange = React.useCallback((value: number[]) => {
    const newZoomPct = ZOOM_VALUES[value[0]]
    setZoom(newZoomPct / 100)
  }, [setZoom])

  const handleZoomIn = React.useCallback(() => {
    setZoom(prev => Math.min(prev + 0.1, 5))
  }, [setZoom])

  const handleZoomOut = React.useCallback(() => {
    setZoom(prev => Math.max(prev - 0.1, 0.1))
  }, [setZoom])

  const handleFitToView = React.useCallback(() => {
    let fitScale = 0.5
    if (typeof window !== 'undefined') {
      const wrapper = document.querySelector('.canvas-wrapper')
      // p-3 padding is 12px on all sides (total 24px horizontal and vertical padding offset)
      const padding = 12
      // Safety buffer of 8px (4px on each side) to prevent rounding/subpixel scrollbars
      const safetyBuffer = 8
      const totalPadding = (padding * 2) + safetyBuffer

      let width = window.innerWidth - 300 // default fallback (300px right sidebar)
      let height = window.innerHeight - 49 // default fallback (49px top toolbar)

      if (wrapper) {
        width = wrapper.clientWidth
        height = wrapper.clientHeight
      }

      const availableWidth = Math.max(10, width - totalPadding)
      const availableHeight = Math.max(10, height - totalPadding)

      const scaleX = availableWidth / dims.width
      const scaleY = availableHeight / dims.height
      fitScale = Math.min(scaleX, scaleY, 1.0)
    } else {
      fitScale = Math.min(0.85, 600 / Math.max(dims.width, dims.height))
    }
    setZoom(fitScale)
    setPanOffset({ x: 0, y: 0 })
  }, [dims.width, dims.height, setZoom, setPanOffset])

  const handleFullDimension = React.useCallback(() => {
    setZoom(1.0)
    setPanOffset({ x: 0, y: 0 })
  }, [setZoom, setPanOffset])

  // Auto-fit on initial mount to ensure canvas fits perfectly on the screen
  const hasAutoFitted = React.useRef(false)
  React.useEffect(() => {
    if (!hasAutoFitted.current && dims.width > 0 && dims.height > 0) {
      hasAutoFitted.current = true
      // Use setTimeout to let the DOM layout settle
      const timer = setTimeout(() => {
        handleFitToView()
      }, 100)
      return () => clearTimeout(timer)
    }
  }, [dims.width, dims.height, handleFitToView])

  // Convert a File object to a base64 data URI (one-time conversion at save time)
  const fileToBase64 = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result as string)
      reader.onerror = reject
      reader.readAsDataURL(file)
    })
  }

  // Check if a URL is a local image (blob or base64) that needs uploading
  const isLocalImage = (url: string | undefined): boolean => {
    return !!url && (url.startsWith('data:image/') || url.startsWith('blob:'))
  }

  // Resolve a local image URL to base64 for upload
  const resolveLocalImage = async (url: string): Promise<string> => {
    if (url.startsWith('blob:')) {
      let file = blobRegistry.current?.get(url)
      if (!file) {
        file = decorationFileRegistry.get(url)
      }
      if (!file) throw new Error('Blob URL not found in registry — the file may have been revoked')
      return await fileToBase64(file)
    }
    return url // already base64
  }

  const uploadLocalImagesInSkeleton = async (skel: any): Promise<any> => {
    // Deep clone to avoid mutating local state
    const cleanSkeleton = JSON.parse(JSON.stringify(skel))
    const uploadTasks: Promise<void>[] = []

    // 1. Collect zone image uploads to run concurrently
    if (cleanSkeleton.zones && Array.isArray(cleanSkeleton.zones)) {
      for (const zone of cleanSkeleton.zones) {
        // Background zone
        if (zone.type === 'background' && zone.style?.type === 'image' && isLocalImage(zone.style?.imageUrl)) {
          const originalUrl = zone.style.imageUrl
          uploadTasks.push(
            (async () => {
              const base64 = await resolveLocalImage(originalUrl)
              const res = await dataService.uploadImage(base64)
              if (res.data?.publicUrl) {
                zone.style.imageUrl = res.data.publicUrl
              } else {
                throw new Error(res.error || 'Failed to upload background image')
              }
            })()
          )
        }
        // Image zone
        if (zone.type === 'image' && isLocalImage(zone.imageUrl || zone.style?.imageUrl)) {
          const originalUrl = zone.imageUrl || zone.style.imageUrl
          uploadTasks.push(
            (async () => {
              const base64 = await resolveLocalImage(originalUrl)
              const res = await dataService.uploadImage(base64)
              if (res.data?.publicUrl) {
                zone.imageUrl = res.data.publicUrl
                if (zone.style) {
                  zone.style.imageUrl = res.data.publicUrl
                }
              } else {
                throw new Error(res.error || 'Failed to upload image zone file')
              }
            })()
          )
        }
        // Decoration zone with image subtype
        if (zone.type === 'decoration' && isLocalImage(zone.style?.imageUrl)) {
          const originalUrl = zone.style.imageUrl
          uploadTasks.push(
            (async () => {
              const base64 = await resolveLocalImage(originalUrl)
              const res = await dataService.uploadImage(base64)
              if (res.data?.publicUrl) {
                zone.style.imageUrl = res.data.publicUrl
              } else {
                throw new Error(res.error || 'Failed to upload decoration zone image')
              }
            })()
          )
        }
      }
    }

    // 2. Collect decoration image uploads to run concurrently
    if (cleanSkeleton.decorations && Array.isArray(cleanSkeleton.decorations)) {
      for (const deco of cleanSkeleton.decorations) {
        if (isLocalImage(deco.imageUrl)) {
          const originalUrl = deco.imageUrl
          uploadTasks.push(
            (async () => {
              const base64 = await resolveLocalImage(originalUrl)
              const res = await dataService.uploadImage(base64)
              if (res.data?.publicUrl) {
                deco.imageUrl = res.data.publicUrl
              } else {
                throw new Error(res.error || 'Failed to upload decoration image')
              }
            })()
          )
        }
      }
    }

    if (uploadTasks.length > 0) {
      await Promise.all(uploadTasks)
    }

    return cleanSkeleton
  }

  const persistFormat = async (targetName: string, isCopy: boolean) => {
    const trimmed = targetName.trim()
    if (!trimmed) {
      toast.error(isCopy ? 'Please enter a name for the copy' : 'Please enter a template name')
      return
    }
    setIsBusy(true)
    setBusyMessage('Uploading images to storage...')
    try {
      const initialSkeleton = buildFormatSaveSkeleton({
        skeleton,
        decorations: useDecorationStore.getState().shapes,
        name: trimmed,
        description: formatDesc,
        category,
        tagsInput,
        sortOrder,
        adminMode,
        isCopy,
      })
      const finalSkeleton = await uploadLocalImagesInSkeleton(initialSkeleton)
      setBusyMessage(isCopy ? 'Saving template copy...' : (isEditing ? 'Updating template...' : 'Creating template...'))

      const payload = {
        name: finalSkeleton.name,
        description: finalSkeleton.description,
        category: finalSkeleton.category,
        skeleton: finalSkeleton,
        dimensions: finalSkeleton.dimensions,
        tags: finalSkeleton.tags,
        isOfficial: adminMode,
        isPublic: adminMode,
        sortOrder: finalSkeleton.sortOrder ?? sortOrder,
      }
      const res = !isCopy && isEditing && editFormat?.id
        ? await dataService.updateFormat(editFormat.id, payload)
        : await dataService.createFormat(payload)
      if (res.error) throw new Error(res.error)
      if (isCopy && !res.data?.id) throw new Error('Copy saved without a template ID')

      if (isCopy && res.data) {
        useFormatGalleryStore.setState((state) => ({
          userFormats: res.data.is_official
            ? state.userFormats
            : [res.data, ...state.userFormats.filter(f => f.id !== res.data.id)],
          ...(res.data.is_official
            ? { formats: [res.data, ...state.formats.filter(f => f.id !== res.data.id)] }
            : {}),
        }))
        setIsSavingCopyInMenu(false)
        setFileMenuOpen(false)
        markSaved()
        toast.success(`Saved copy "${trimmed}" — now editing copy`)
        const editBasePath = adminMode ? '/admin/templates/create-template' : '/editor/custom-format'
        router.replace(`${editBasePath}?id=${encodeURIComponent(res.data.id)}`)
        return
      }

      // Force reload the format gallery store cache to fetch the newly created/updated format
      try {
        await useFormatGalleryStore.getState().loadFormats(true)
        if (isEditing && editFormat?.id && res.data && useFormatGalleryStore.getState().selectedFormatId === editFormat.id) {
          useFormatGalleryStore.setState({ selectedFormatSnapshot: JSON.parse(JSON.stringify(res.data)) })
        }
      } catch (galleryErr) {
        console.error('Failed to reload format gallery store cache:', galleryErr)
      }

      markSaved()
      toast.success(isEditing ? 'Template updated!' : 'Template created!')
      router.push(adminMode ? '/admin/templates' : '/editor')
    } catch (err: any) {
      toast.error(err.message || (isCopy ? 'Failed to save copy' : 'Failed to save'))
    } finally {
      setIsBusy(false)
      setBusyMessage('')
    }
  }

  const startSaveCopy = () => {
    if (!isEditing || !editFormat?.id || isBusy) return
    const gallery = useFormatGalleryStore.getState()
    const existingNames = [...gallery.formats, ...gallery.userFormats].map(f => f.name)
    setCopyNameInput(buildCopyFormatName(formatName, editFormat.name, existingNames))
    setIsRenamingInMenu(false)
    setIsSavingCopyInMenu(true)
  }

  const navigateAway = () => router.push(adminMode ? '/admin/templates' : '/editor')
  const handleCancel = () => {
    if (isDirty || (blobRegistry.current && blobRegistry.current.size > 0)) {
      setConfirmCancelOpen(true)
      return
    }
    navigateAway()
  }

  const hasShapeSelection = Boolean(selectedShapeId || selectedShapeIds.length > 0)
  const zoneCount = skeleton.zones.length
  const decorationCount = shapes.length
  const hasHistory = canUndoZones || canRedoZones || canUndoShapes() || canRedoShapes()
  const hasClearableItems = zoneCount > 0 || decorationCount > 0 || Boolean(skeleton.decorations && skeleton.decorations.length > 0) || hasHistory
  const clearSummaryParts: string[] = []
  if (zoneCount > 0) clearSummaryParts.push(`${zoneCount} ${zoneCount === 1 ? 'zone' : 'zones'}`)
  if (decorationCount > 0) clearSummaryParts.push(`${decorationCount} ${decorationCount === 1 ? 'graphic' : 'graphics'}`)
  const clearSummaryLabel = clearSummaryParts.join(' · ') || (hasHistory ? 'History' : '')
  const canUndoAny = hasShapeSelection ? canUndoShapes() : (canUndoZones || canUndoShapes())
  const canRedoAny = hasShapeSelection ? canRedoShapes() : (canRedoZones || canRedoShapes())

  const handleToolbarUndo = () => {
    if (hasShapeSelection) {
      if (canUndoShapes()) undoShapeAction()
      return
    }
    if (!undoZones() && canUndoShapes()) {
      undoShapeAction()
    }
  }

  const handleToolbarRedo = () => {
    if (hasShapeSelection) {
      if (canRedoShapes()) redoShapeAction()
      return
    }
    if (!redoZones() && canRedoShapes()) {
      redoShapeAction()
    }
  }

  return (
    <>
      {/* Busy overlay */}
      {isBusy && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80">
          <div className="flex items-center gap-3 rounded-xl bg-gray-900 px-6 py-4 shadow-2xl border border-gray-700">
            <div className="h-5 w-5 rounded-full border-2 border-orange-500 border-t-transparent animate-spin" />
            <span className="text-sm font-medium text-gray-200">
              {busyMessage || (isEditing ? 'Updating…' : 'Creating…')}
            </span>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between px-2.5 md:px-4 py-2 border-b border-gray-800 bg-gray-950 shrink-0 gap-2 md:gap-3 max-md:overflow-x-auto max-md:no-scrollbar">
        {/* ─── LEFT: Back + File Menu (Canva-style) + File Name ─── */}
        <div className="flex items-center gap-2 min-w-0">
          <button
            onClick={handleCancel}
            className="p-1.5 rounded-lg hover:bg-gray-800 text-gray-400 hover:text-white transition-colors focus:outline-none focus:ring-0 focus-visible:ring-0 shrink-0"
            title={adminMode ? 'Back to Templates' : 'Back to Editor'}
          >
            <ArrowLeft className="w-4 h-4" />
          </button>

          <div className="w-px h-5 bg-gray-800 shrink-0" />

          {/* Canva-style File Menu Popover */}
          <Popover
            open={fileMenuOpen}
            onOpenChange={(open) => {
              setFileMenuOpen(open)
              if (!open) {
                setIsRenamingInMenu(false)
                setIsSavingCopyInMenu(false)
              }
            }}
          >
            <PopoverTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                className={`h-8 px-2.5 gap-1.5 text-xs font-medium rounded-md shrink-0 transition-colors focus:outline-none focus:ring-0 focus-visible:ring-0 ${
                  fileMenuOpen
                    ? 'bg-gray-800 text-white'
                    : 'text-gray-200 hover:text-white hover:bg-gray-800'
                }`}
                title="File menu (Rename, Save/Update, Clear All, Cancel, Additional Info)"
              >
                <FileText className="h-3.5 w-3.5 text-orange-400 shrink-0" />
                <span>File</span>
              </Button>
            </PopoverTrigger>
            <PopoverContent
              align="start"
              sideOffset={8}
              className="w-80 p-0 bg-gray-900 border-gray-800 text-gray-200 z-[150] shadow-2xl rounded-xl overflow-hidden"
            >
              {/* Header: Format Title + Inline Rename Pencil */}
              <div className="p-3.5 border-b border-gray-800 bg-gray-950/60">
                {isRenamingInMenu ? (
                  <div className="flex items-center gap-1.5">
                    <Input
                      ref={menuRenameInputRef}
                      value={formatName}
                      onChange={e => setFormatName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === 'Escape') {
                          setIsRenamingInMenu(false)
                        }
                      }}
                      placeholder="Template name"
                      className="h-8 text-xs bg-gray-900 border-orange-500/60 text-white focus-visible:ring-0"
                    />
                    <button
                      type="button"
                      onClick={() => setIsRenamingInMenu(false)}
                      className="h-8 w-8 shrink-0 rounded-md bg-orange-500/20 hover:bg-orange-500/30 text-orange-300 border border-orange-500/40 flex items-center justify-center transition-colors"
                      title="Done renaming"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-white truncate">
                        {formatName.trim() || 'Untitled Template'}
                      </p>
                      <p className="text-[10px] text-gray-500 font-mono mt-0.5">
                        {dims.width} × {dims.height} px · {dims.aspect}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsRenamingInMenu(true)}
                      className="p-1.5 rounded-md text-gray-400 hover:text-white hover:bg-gray-800 transition-colors shrink-0"
                      title="Rename template"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              {/* Primary File Actions (Same Row: Save/Update + Cancel, plus Save a Copy for saved templates) */}
              <div className="p-2 border-b border-gray-800 space-y-1.5">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      setFileMenuOpen(false)
                      persistFormat(formatName, false)
                    }}
                    className="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-semibold text-white bg-orange-600 hover:bg-orange-500 transition-colors disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5 shrink-0" />
                    <span>{isEditing ? 'Update Template' : 'Create Template'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      setFileMenuOpen(false)
                      handleCancel()
                    }}
                    className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-gray-300 bg-gray-800/80 hover:bg-red-500/20 hover:text-red-300 border border-gray-700/80 hover:border-red-500/40 transition-colors disabled:opacity-50 shrink-0"
                  >
                    <X className="w-3.5 h-3.5 shrink-0" />
                    <span>Cancel</span>
                  </button>
                </div>

                {isEditing && editFormat?.id && (
                  isSavingCopyInMenu ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault()
                        persistFormat(copyNameInput, true)
                      }}
                      className="p-2 rounded-lg bg-gray-950/80 border border-orange-500/35 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-orange-300 flex items-center gap-1.5">
                          <Copy className="w-3 h-3 shrink-0" />
                          Save Copy As
                        </span>
                        <span className="text-[10px] text-gray-500">Original untouched</span>
                      </div>
                      <Input
                        ref={copyNameInputRef}
                        value={copyNameInput}
                        maxLength={MAX_FORMAT_NAME_LENGTH}
                        disabled={isBusy}
                        onChange={(e) => setCopyNameInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') {
                            e.preventDefault()
                            e.stopPropagation()
                            setIsSavingCopyInMenu(false)
                          }
                        }}
                        placeholder="New template name"
                        className="h-8 text-xs bg-gray-900 border-gray-700 text-white focus-visible:ring-0 focus-visible:border-orange-500"
                      />
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="submit"
                          size="sm"
                          disabled={isBusy || !copyNameInput.trim()}
                          className="flex-1 h-7 text-xs font-semibold bg-orange-600 hover:bg-orange-500 text-white"
                        >
                          Save Copy &amp; Edit
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={isBusy}
                          onClick={() => setIsSavingCopyInMenu(false)}
                          className="h-7 px-2.5 text-xs text-gray-300 hover:text-white hover:bg-gray-800"
                        >
                          Cancel
                        </Button>
                      </div>
                    </form>
                  ) : (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={startSaveCopy}
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-orange-200 bg-orange-500/10 hover:bg-orange-500/20 border border-orange-500/25 hover:border-orange-500/45 transition-colors disabled:opacity-50"
                      title="Save current layout as a new template without overwriting this one"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Copy className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                        <span className="font-semibold">Save a Copy</span>
                      </span>
                      <span className="text-[10px] text-orange-300/80 shrink-0">Keep original</span>
                    </button>
                  )
                )}
              </div>

              {/* Canvas Clear Action */}
              <div className="p-1.5 border-b border-gray-800">
                <button
                  type="button"
                  disabled={isBusy || !hasClearableItems}
                  onClick={() => {
                    setFileMenuOpen(false)
                    setConfirmClearOpen(true)
                  }}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-red-300 hover:bg-red-500/15 hover:text-red-200 transition-colors disabled:opacity-40 disabled:pointer-events-none"
                  title={hasClearableItems ? 'Remove all zones, graphics, and undo/redo history' : 'Canvas and history are already empty'}
                >
                  <span className="flex items-center gap-2.5">
                    <Trash2 className="w-3.5 h-3.5 text-red-400 shrink-0" />
                    <span>Clear All</span>
                  </span>
                  <span className="text-[10px] text-gray-500 font-mono">
                    {clearSummaryLabel || 'Empty'}
                  </span>
                </button>
              </div>

              {/* Collapsible Additional Info */}
              <div className="p-1.5">
                <button
                  type="button"
                  onClick={() => setShowAdditionalInfo(prev => !prev)}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-gray-300 hover:bg-gray-800 hover:text-white transition-colors"
                >
                  <span className="flex items-center gap-2.5">
                    <Info className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                    <span>Additional Info</span>
                  </span>
                  <ChevronDown className={`w-3.5 h-3.5 text-gray-500 transition-transform ${showAdditionalInfo ? 'rotate-180' : ''}`} />
                </button>

                {showAdditionalInfo && (
                  <div className="px-2.5 pb-2.5 pt-2 space-y-2.5 border-t border-gray-800/80 mt-1">
                    <div>
                      <label className="text-[10px] text-gray-500 uppercase mb-1 block">Description</label>
                      <textarea
                        value={formatDesc}
                        onChange={e => setFormatDesc(e.target.value)}
                        placeholder="Brief description…"
                        rows={2}
                        className="w-full text-xs bg-gray-950 border border-gray-800 rounded-md px-2 py-1.5 text-white placeholder:text-gray-600 resize-none focus:outline-none focus:border-gray-600"
                      />
                    </div>
                    <div className={adminMode ? 'grid grid-cols-2 gap-2' : 'grid grid-cols-1 gap-2'}>
                      <div>
                        <label className="text-[10px] text-gray-500 uppercase mb-1 block">Category</label>
                        <select
                          value={category}
                          onChange={e => setCategory(e.target.value as FormatCategory)}
                          className="w-full h-7 text-xs bg-gray-950 border border-gray-800 rounded-md px-2 text-white focus:outline-none focus:border-gray-600"
                        >
                          {CATEGORY_OPTIONS.map(c => (
                            <option key={c.value} value={c.value}>{c.label}</option>
                          ))}
                        </select>
                      </div>
                      {adminMode && (
                        <div>
                          <label className="text-[10px] text-gray-500 uppercase mb-1 block">Sort Order</label>
                          <Input
                            type="number"
                            value={sortOrder}
                            onChange={e => setSortOrder(parseInt(e.target.value) || 0)}
                            className="h-7 text-xs bg-gray-950 border-gray-800 text-white focus-visible:ring-0 focus:border-gray-600"
                          />
                        </div>
                      )}
                    </div>
                    <div>
                      <label className="text-[10px] text-gray-500 uppercase mb-1 block">Tags (comma-separated)</label>
                      <Input
                        value={tagsInput}
                        onChange={e => setTagsInput(e.target.value)}
                        placeholder="dark, stats, minimal"
                        className="h-7 text-xs bg-gray-950 border-gray-800 text-white placeholder:text-gray-600 focus-visible:ring-0 focus:border-gray-600"
                      />
                    </div>
                  </div>
                )}
              </div>
            </PopoverContent>
          </Popover>

          {/* File Name beside File Button (click to rename inline) */}
          {isRenamingHeader ? (
            <Input
              ref={headerRenameInputRef}
              value={formatName}
              onChange={e => setFormatName(e.target.value)}
              onBlur={() => setIsRenamingHeader(false)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === 'Escape') {
                  setIsRenamingHeader(false)
                }
              }}
              placeholder="Template name"
              disabled={isBusy}
              className="h-7 w-[220px] text-xs bg-gray-900 border-orange-500/60 text-white placeholder:text-gray-600 focus-visible:ring-0"
            />
          ) : (
            <button
              type="button"
              onClick={() => setIsRenamingHeader(true)}
              className="text-xs font-medium text-gray-300 hover:text-white hover:bg-gray-800/70 px-2 py-1 rounded-md truncate max-w-[240px] transition-colors text-left"
              title="Click to rename template"
            >
              {formatName.trim() || 'Untitled Template'}
            </button>
          )}
        </div>

        {/* ─── RIGHT: Undo/Redo + Canvas Tool Icons + Size Button at Right-Most ─── */}
        <div className="flex items-center gap-1.5 shrink-0">
          {/* Undo / Redo */}
          <Button
            variant="ghost"
            size="sm"
            disabled={!canUndoAny}
            onClick={handleToolbarUndo}
            className="h-7 w-7 p-0 text-gray-400 hover:text-white hover:bg-gray-800 disabled:opacity-30"
            title="Undo (Ctrl+Z)"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={!canRedoAny}
            onClick={handleToolbarRedo}
            className="h-7 w-7 p-0 text-gray-400 hover:text-white hover:bg-gray-800 disabled:opacity-30"
            title="Redo (Ctrl+Shift+Z)"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </Button>

          <div className="w-px h-5 bg-gray-800 mx-0.5" />

          {/* Custom Zoom Dropdown */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-gray-400 hover:text-white hover:bg-gray-800 select-none flex items-center justify-center rounded flex-shrink-0 transition-colors focus:outline-none focus:ring-0 focus-visible:ring-0 focus-visible:ring-offset-0" title={`Zoom (${currentZoomPct}%)`}>
                <Search className="h-3.5 w-3.5 shrink-0" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52 p-2 z-[150] bg-gray-900 border-gray-800 text-gray-200" onCloseAutoFocus={(e) => e.preventDefault()}>
              <DropdownMenuItem onClick={handleFitToView} className="text-xs py-1.5 cursor-pointer font-medium text-gray-300 hover:text-white focus:bg-gray-800 focus:text-white">
                <span className="flex-1">100% (Fit to View)</span>
              </DropdownMenuItem>

              <DropdownMenuItem onClick={handleFullDimension} className="text-xs py-1.5 cursor-pointer font-medium text-gray-300 hover:text-white focus:bg-gray-800 focus:text-white">
                <span className="flex-1">Full Dimension</span>
              </DropdownMenuItem>

              <DropdownMenuSeparator className="my-1 border-gray-800" />

              <div className="px-3 py-3" onClick={(e) => e.stopPropagation()}>
                <Slider
                  min={0}
                  max={ZOOM_VALUES.length - 1}
                  step={1}
                  value={[closestIndex]}
                  onValueChange={handleSliderChange}
                  className="cursor-pointer"
                />
              </div>

              <DropdownMenuSeparator className="my-1 border-gray-800" />
              <div className="flex items-center justify-between gap-1 px-1 py-0.5">
                <DropdownMenuItem
                  onSelect={(e) => { e.preventDefault(); handleZoomOut(); }}
                  className="h-8 w-8 flex items-center justify-center rounded cursor-pointer focus:bg-gray-800 text-gray-400 hover:text-white"
                  title="Zoom Out"
                >
                  <ZoomOut className="h-4 w-4" />
                </DropdownMenuItem>

                <span className="text-xs font-semibold tabular-nums text-gray-200 font-mono select-none px-2">
                  {currentZoomPct}%
                </span>

                <DropdownMenuItem
                  onSelect={(e) => { e.preventDefault(); handleZoomIn(); }}
                  className="h-8 w-8 flex items-center justify-center rounded cursor-pointer focus:bg-gray-800 text-gray-400 hover:text-white"
                  title="Zoom In"
                >
                  <ZoomIn className="h-4 w-4" />
                </DropdownMenuItem>
              </div>
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Seamless Split Grid Toggle + Size Dropdown (Left: direct On/Off toggle, Right: size menu) */}
          <div
            className={`inline-flex items-center h-7 px-0.5 rounded transition-colors ${
              isGridActive
                ? 'text-blue-400 bg-gray-800/80 hover:bg-gray-800'
                : 'text-gray-400 hover:bg-gray-800'
            }`}
          >
            <button
              type="button"
              onClick={handleToggleGrid}
              className={`h-full pl-1 pr-0.5 flex items-center justify-center transition-colors focus:outline-none focus-visible:ring-0 ${
                isGridActive ? 'hover:text-blue-300' : 'hover:text-white'
              }`}
              title={isGridActive ? `Grid On (${gridSize}px) — Click to turn Off` : `Grid Off — Click to turn On (${lastGridSizeRef.current}px)`}
              aria-label={isGridActive ? 'Turn grid off' : 'Turn grid on'}
            >
              <Grid3X3 className="h-3.5 w-3.5 shrink-0" />
            </button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className={`h-full pl-0.5 pr-1 flex items-center justify-center transition-colors focus:outline-none focus-visible:ring-0 ${
                    isGridActive ? 'hover:text-blue-300' : 'hover:text-white'
                  }`}
                  title="Grid size options"
                  aria-label="Open grid size options"
                >
                  <ChevronDown className="h-3 w-3 opacity-70 shrink-0" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-32 p-1 z-[150] bg-gray-900 border-gray-800 text-gray-200">
                <DropdownMenuItem
                  onClick={() => {
                    setShowGuides(false)
                    setGridSize(0)
                  }}
                  className="text-xs py-1.5 cursor-pointer flex items-center justify-between text-gray-300 hover:text-white focus:bg-gray-800 focus:text-white"
                >
                  <span>Off</span>
                  {!isGridActive && <Check className="w-3.5 h-3.5 text-orange-400" />}
                </DropdownMenuItem>
                <DropdownMenuSeparator className="my-1 border-gray-800" />
                {[5, 10, 20].map((size) => (
                  <DropdownMenuItem
                    key={size}
                    onClick={() => {
                      lastGridSizeRef.current = size
                      setShowGuides(true)
                      setGridSize(size)
                    }}
                    className="text-xs py-1.5 cursor-pointer flex items-center justify-between text-gray-300 hover:text-white focus:bg-gray-800 focus:text-white font-mono"
                  >
                    <span>{size}px</span>
                    {showGuides && gridSize === size && <Check className="w-3.5 h-3.5 text-orange-400" />}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          {/* Seamless Split Rulers & Smart Snapping Control */}
          <div
            className={`inline-flex items-center h-7 px-0.5 rounded transition-colors ${
              showRulers
                ? 'text-cyan-400 bg-gray-800/80 hover:bg-gray-800'
                : 'text-gray-400 hover:bg-gray-800'
            }`}
          >
            <button
              type="button"
              onClick={() => setShowRulers(prev => !prev)}
              className={`h-full pl-1 pr-0.5 flex items-center justify-center transition-colors focus:outline-none focus-visible:ring-0 ${
                showRulers ? 'hover:text-cyan-300' : 'hover:text-white'
              }`}
              title={showRulers ? 'Rulers On (Ctrl+R) — Click to hide' : 'Rulers Off (Ctrl+R) — Click to show'}
              aria-label={showRulers ? 'Hide rulers' : 'Show rulers'}
            >
              <Ruler className="h-3.5 w-3.5 shrink-0" />
            </button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className={`h-full pl-0.5 pr-1 flex items-center justify-center transition-colors focus:outline-none focus-visible:ring-0 ${
                    showRulers ? 'hover:text-cyan-300' : 'hover:text-white'
                  }`}
                  title="Ruler & Smart Alignment options"
                  aria-label="Open ruler and smart alignment options"
                >
                  <ChevronDown className="h-3 w-3 opacity-70 shrink-0" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52 p-1 z-[150] bg-gray-900 border-gray-800 text-gray-200">
                <DropdownMenuItem
                  onClick={() => setShowRulers(prev => !prev)}
                  className="text-xs py-1.5 cursor-pointer flex items-center justify-between text-gray-300 hover:text-white focus:bg-gray-800 focus:text-white"
                >
                  <span>Show Rulers</span>
                  <span className="flex items-center gap-1.5">
                    <span className="text-[10px] font-mono text-gray-500">Ctrl+R</span>
                    {showRulers && <Check className="w-3.5 h-3.5 text-cyan-400" />}
                  </span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => setSmartGuidesEnabled(prev => !prev)}
                  className="text-xs py-1.5 cursor-pointer flex items-center justify-between text-gray-300 hover:text-white focus:bg-gray-800 focus:text-white"
                  title="Auto-align edges, centers, and equal gaps (hold Alt while moving to bypass snapping; hold Alt while resizing to expand from center)"
                >
                  <span>Smart Alignment Guides</span>
                  {smartGuidesEnabled && <Check className="w-3.5 h-3.5 text-orange-400" />}
                </DropdownMenuItem>
                {customGuides.length > 0 && (
                  <>
                    <DropdownMenuSeparator className="my-1 border-gray-800" />
                    <DropdownMenuItem
                      onClick={clearCustomGuides}
                      className="text-xs py-1.5 cursor-pointer flex items-center justify-between text-red-300 hover:text-red-200 focus:bg-red-500/15 focus:text-red-200"
                    >
                      <span>Clear Ruler Guides</span>
                      <span className="text-[10px] font-mono text-gray-400">{customGuides.length}</span>
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          <div className="w-px h-5 bg-gray-800 mx-0.5" />

          {/* Pan Tool (Icon-only) */}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              const next = !panMode
              setPanMode(next)
              if (next) {
                setMarqueeMode(false)
                useDecorationStore.setState({ drawingMode: null })
              }
            }}
            className={`h-7 w-7 p-0 ${panMode ? 'text-blue-400 bg-gray-800' : 'text-gray-400'} hover:text-white hover:bg-gray-800 focus:outline-none focus:ring-0 focus-visible:ring-0 focus-visible:ring-offset-0`}
            title={panMode ? 'Disable pan tool' : 'Pan canvas'}
          >
            <Hand className="h-3.5 w-3.5" />
          </Button>

          {/* Marquee Multi-Select Tool (Icon-only) */}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              const next = !marqueeMode
              setMarqueeMode(next)
              if (next) {
                setPanMode(false)
                useDecorationStore.setState({ drawingMode: null })
              }
            }}
            className={`h-7 w-7 p-0 ${marqueeMode ? 'text-orange-400 bg-orange-500/15 border border-orange-500/40' : 'text-gray-400 border border-transparent'} hover:text-white hover:bg-gray-800 focus:outline-none focus:ring-0 focus-visible:ring-0 focus-visible:ring-offset-0`}
            title={marqueeMode ? 'Disable marquee selection' : 'Marquee tool (drag anywhere, even over objects, to select; normal cursor also drags from empty space)'}
          >
            <SquareDashedMousePointer className="h-3.5 w-3.5" />
          </Button>

          <div className="w-px h-5 bg-gray-800 mx-0.5" />

          {/* Square Dimensions Popover — Right-Most */}
          <Popover open={dimOpen} onOpenChange={setDimOpen}>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                className="h-8 px-2.5 bg-gray-900 border-gray-700 text-gray-300 hover:text-white hover:bg-gray-800 rounded focus:outline-none focus:ring-0 focus-visible:ring-0 focus-visible:ring-offset-0 flex items-center gap-1.5 text-xs font-medium"
                title={`Canvas Size: ${dims.width} × ${dims.height} px (${dims.aspect})`}
              >
                <Maximize2 className="h-3.5 w-3.5 text-orange-400 shrink-0" />
                <span className="font-mono text-[11px]">{dims.width}×{dims.height}</span>
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-[340px] p-4 bg-gray-900 border-gray-800 text-gray-200 z-[150] shadow-2xl rounded-lg space-y-3.5">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-xs font-semibold text-gray-200 uppercase tracking-wider">Canvas Dimensions</h4>
                  <p className="text-[10px] text-gray-500 font-mono mt-0.5">
                    {dims.width} × {dims.height} px · {dims.aspect}
                  </p>
                </div>
                {/* Unit Switcher: px | cm | mm */}
                <div className="flex items-center bg-gray-950 border border-gray-800 rounded-md p-0.5 text-[10px] font-semibold">
                  {(['px', 'cm', 'mm'] as DimensionUnit[]).map((u) => (
                    <button
                      key={u}
                      type="button"
                      onClick={() => {
                        setDimUnit(u)
                        setDimError('')
                      }}
                      className={`px-2 py-0.5 rounded uppercase transition-colors ${
                        dimUnit === u
                          ? 'bg-orange-500/20 text-orange-300 border border-orange-500/40'
                          : 'text-gray-500 hover:text-gray-300 border border-transparent'
                      }`}
                    >
                      {u}
                    </button>
                  ))}
                </div>
              </div>

              {/* Manual Width & Height Inputs */}
              <div className="flex items-end gap-1.5">
                <div className="flex-1">
                  <label className="text-[10px] text-gray-500 uppercase mb-1 block">Width ({dimUnit})</label>
                  <Input
                    type="number"
                    step={dimUnit === 'px' ? 1 : 0.1}
                    value={widthInput}
                    onChange={(e) => setWidthInput(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && applyManualDimensions()}
                    className="h-8 text-xs bg-gray-950 border-gray-800 text-white font-mono"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleSwapDimensions}
                  className="h-8 w-8 shrink-0 flex items-center justify-center rounded-md border border-gray-800 bg-gray-950 text-gray-400 hover:text-white hover:bg-gray-800 transition-colors"
                  title="Swap width and height"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5" />
                </button>
                <div className="flex-1">
                  <label className="text-[10px] text-gray-500 uppercase mb-1 block">Height ({dimUnit})</label>
                  <Input
                    type="number"
                    step={dimUnit === 'px' ? 1 : 0.1}
                    value={heightInput}
                    onChange={(e) => setHeightInput(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && applyManualDimensions()}
                    className="h-8 text-xs bg-gray-950 border-gray-800 text-white font-mono"
                  />
                </div>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => applyManualDimensions()}
                  className="h-8 px-3 text-xs bg-orange-600 hover:bg-orange-500 text-white shrink-0"
                >
                  Apply
                </Button>
              </div>

              {dimError && (
                <p className="text-[10px] text-red-400 -mt-1">{dimError}</p>
              )}

              {/* Popular Post & Print Aspect Ratio Presets */}
              <div className="space-y-1.5 pt-2 border-t border-gray-800">
                <span className="text-[10px] text-gray-500 uppercase font-semibold tracking-wider block">
                  Popular Post &amp; Print Ratios
                </span>
                <div className="grid grid-cols-2 gap-1.5 max-h-[210px] overflow-y-auto pr-0.5">
                  {POPULAR_DIMENSION_PRESETS.map((p) => {
                    const isActive = dims.width === p.width && dims.height === p.height
                    return (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => {
                          setDimensions(p.width, p.height, p.aspect, p.label)
                          setDimError('')
                        }}
                        className={`text-left px-2.5 py-1.5 rounded-md border transition-all ${
                          isActive
                            ? 'bg-orange-500/15 border-orange-500/45 text-orange-300'
                            : 'bg-gray-950/70 border-gray-800 text-gray-300 hover:border-gray-600 hover:bg-gray-800/70'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[11px] font-medium truncate">{p.label}</span>
                          <span className={`text-[9px] font-mono px-1 rounded shrink-0 ${
                            isActive ? 'bg-orange-500/25 text-orange-200' : 'bg-gray-800 text-gray-400'
                          }`}>
                            {p.aspect}
                          </span>
                        </div>
                        <div className="text-[9px] text-gray-500 font-mono mt-0.5">
                          {dimUnit === 'px'
                            ? `${p.width} × ${p.height} px`
                            : `${convertFromPixels(p.width, dimUnit)} × ${convertFromPixels(p.height, dimUnit)} ${dimUnit}`}
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>
            </PopoverContent>
          </Popover>
        </div>
      </div>

      <ConfirmDialog
        open={confirmCancelOpen}
        title="Discard unsaved changes?"
        description="You have unsaved changes in this custom template. Leaving now will discard them."
        confirmText="Discard Changes"
        cancelText="Keep Editing"
        variant="destructive"
        onConfirm={() => {
          setConfirmCancelOpen(false)
          clearDraft()
          navigateAway()
        }}
        onCancel={() => setConfirmCancelOpen(false)}
      />

      <ConfirmDialog
        open={confirmClearOpen}
        title="Clear everything on canvas?"
        description={
          clearSummaryParts.length > 0
            ? `This will remove all ${clearSummaryParts.join(' and ')} from the canvas and clear undo/redo history while keeping your template name and dimensions. This cannot be undone.`
            : 'This will clear your undo/redo history while keeping your template name and dimensions. This cannot be undone.'
        }
        confirmText="Clear All"
        cancelText="Keep"
        variant="destructive"
        onConfirm={() => {
          setConfirmClearOpen(false)
          clearAll()
        }}
        onCancel={() => setConfirmClearOpen(false)}
      />
    </>
  )
}
