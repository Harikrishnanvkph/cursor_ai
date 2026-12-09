"use client"

/**
 * FormatZoneToolbar — Thin wrapper around RichTextToolbar for format zones.
 * 
 * Reads style state from useFormatGalleryStore and maps updates to
 * updateZoneStyle(). All toolbar UI lives in the shared RichTextToolbar.
 */

import React, { useCallback } from "react"
import { createPortal } from "react-dom"
import { useFormatGalleryStore } from "@/lib/stores/format-gallery-store"
import { RichTextToolbar, type RichTextToolbarStyleState, type RichTextToolbarCallbacks } from "./RichTextToolbar"
import { ensureGoogleFontLoaded } from "@/lib/typography-registry"
import { DataBindingPopover } from "@/components/data-binding"
import { expressionToConfig, hasBindingTokens, resolveTemplateString, useLiveChartBindingContext } from "@/lib/data-binding"
import { useCanvasOverlay } from "@/components/shared/canvas-overlay-context"
import { toast } from "sonner"
import { useShallow } from "zustand/react/shallow"

function appendBindingToken(current: string, expression: string): string {
  const trimmed = current.trim()
  if (!trimmed) return expression
  if (/<\/p>\s*$/i.test(current)) {
    return current.replace(/<\/p>\s*$/i, ` ${expression}</p>`)
  }
  return `${current} ${expression}`
}

interface FormatZoneToolbarProps {
  zoneId: string
  zoneType: 'text' | 'stat'
  x: number
  y: number
  zoneWidth?: number
  zoneHeight?: number
  scale?: number
  zoomLevel?: number
  canvasWidth?: number
  canvasHeight?: number
}

export function FormatZoneToolbar({
  zoneId,
  zoneType,
  x,
  y,
  zoneWidth = 200,
  zoneHeight = 50,
  scale = 1,
  zoomLevel,
  canvasWidth = 1200,
  canvasHeight = 800,
}: FormatZoneToolbarProps) {
  const {
    formats,
    userFormats,
    selectedFormatSnapshot,
    selectedFormatId,
    contentPackage,
    setContentPackage,
    updateZoneStyle,
    updateZoneContent,
    updateZoneProps,
    openRichEditor,
    editingZoneId,
    setEditingZoneId
  } = useFormatGalleryStore(useShallow((s) => ({ formats: s.formats, userFormats: s.userFormats, selectedFormatSnapshot: s.selectedFormatSnapshot, selectedFormatId: s.selectedFormatId, contentPackage: s.contentPackage, setContentPackage: s.setContentPackage, updateZoneStyle: s.updateZoneStyle, updateZoneContent: s.updateZoneContent, updateZoneProps: s.updateZoneProps, openRichEditor: s.openRichEditor, editingZoneId: s.editingZoneId, setEditingZoneId: s.setEditingZoneId })))

  const liveBindingContext = useLiveChartBindingContext()
  const overlay = useCanvasOverlay()
  const [isBindingOpen, setIsBindingOpen] = React.useState(false)

  React.useEffect(() => {
    setIsBindingOpen(false)
  }, [zoneId])

  const format = selectedFormatSnapshot || [...formats, ...userFormats].find(f => f.id === selectedFormatId)
  const skeleton = format?.skeleton as any
  const zone = skeleton?.zones?.find((z: any) => z.id === zoneId)
  if (!zone?.style) return null

  const zStyle = zone.style
  const isText = zoneType === 'text'
  const isEditing = editingZoneId === zoneId

  // ── Derive current style values ──────────────
  const styleState: RichTextToolbarStyleState = {
    fontSize: isText ? zStyle.fontSize : zStyle.valueSize,
    fontWeight: isText ? (zStyle.fontWeight || '400') : (zStyle.valueFontWeight || '800'),
    fontStyle: isText ? (zStyle.fontStyle || 'normal') : (zStyle.valueFontStyle || 'normal'),
    textDecoration: isText ? (zStyle.textDecoration || 'none') : (zStyle.valueTextDecoration || 'none'),
    textAlign: zStyle.textAlign || (isText ? 'left' : 'center'),
    textColor: isText ? (zStyle.color || '#1a1a2e') : (zStyle.valueColor || '#1a1a2e'),
    fontFamily: isText ? (zStyle.fontFamily || 'Inter') : (zStyle.valueFontFamily || 'Inter'),
  }

  const isBold = ['700', 'bold', '800', '900'].includes(String(styleState.fontWeight))
  const isItalic = styleState.fontStyle === 'italic'
  const isUnderline = styleState.textDecoration === 'underline'

  // ── Callbacks ────────────────────────────────
  const callbacks: RichTextToolbarCallbacks = {
    onToggleBold: () => {
      if (isText) updateZoneStyle(zoneId, { fontWeight: isBold ? '400' : '700' })
      else updateZoneStyle(zoneId, { valueFontWeight: isBold ? '400' : '800' })
    },
    onToggleItalic: () => {
      if (isText) updateZoneStyle(zoneId, { fontStyle: isItalic ? 'normal' : 'italic' })
      else updateZoneStyle(zoneId, { valueFontStyle: isItalic ? 'normal' : 'italic' })
    },
    onToggleUnderline: () => {
      if (isText) updateZoneStyle(zoneId, { textDecoration: isUnderline ? 'none' : 'underline' })
      else updateZoneStyle(zoneId, { valueTextDecoration: isUnderline ? 'none' : 'underline' })
    },
    onSizeDown: () => {
      const newSize = Math.max(8, styleState.fontSize - 1)
      if (isText) updateZoneStyle(zoneId, { fontSize: newSize })
      else updateZoneStyle(zoneId, { valueSize: newSize })
    },
    onSizeUp: () => {
      const newSize = Math.min(120, styleState.fontSize + 1)
      if (isText) updateZoneStyle(zoneId, { fontSize: newSize })
      else updateZoneStyle(zoneId, { valueSize: newSize })
    },
    onColorChange: (color: string) => {
      if (isText) updateZoneStyle(zoneId, { color })
      else updateZoneStyle(zoneId, { valueColor: color })
    },
    onFontChange: (fontFamily: string) => {
      ensureGoogleFontLoaded(fontFamily)
      if (isText) updateZoneStyle(zoneId, { fontFamily })
      else updateZoneStyle(zoneId, { valueFontFamily: fontFamily })
    },
    onAlignChange: (align: 'left' | 'center' | 'right') => {
      updateZoneStyle(zoneId, { textAlign: align })
    },
    onEdit: () => {
      if (isText && hasBindingTokens(currentZoneText)) {
        toast.info("This text is bound to dynamic data. Click Unbind to edit freely.")
        return
      }
      openRichEditor(zoneId)
    },
  }

  // ── Adaptive Scaling / 1:1 Screen-Space Overlay Positioning ────
  // When an unscaled CanvasOverlayProvider container is present, we portal the toolbar
  // into it at exact whole screen pixels with NO CSS transform: scale(), completely
  // eliminating Chromium's nested scale(z) + scale(1/z) blurry/shady rasterization.
  const effectiveZoom = Math.max(0.15, Math.min(3.0, overlay?.scale ?? zoomLevel ?? scale ?? 1))
  const counterScale = 1 / effectiveZoom

  // Standard physical screen dimensions for the toolbar (in screen px)
  const screenToolbarWidth = isEditing ? 404 : 344
  const screenToolbarHeight = 44
  const screenGap = 10

  // Convert to canvas coordinates
  const canvasToolbarWidth = screenToolbarWidth * counterScale
  const canvasToolbarHeight = screenToolbarHeight * counterScale
  const canvasGap = screenGap * counterScale
  const zHeight = zoneHeight || 50
  const cWidth = canvasWidth || 1200

  // Determine Y position:
  // If there is enough room above the zone within the canvas (plus margin), place above.
  // Otherwise, place it below the zone.
  const canFitAbove = (y - canvasToolbarHeight - canvasGap) >= (6 * counterScale)
  const rawToolbarY = canFitAbove
    ? y - canvasToolbarHeight - canvasGap
    : y + zHeight + canvasGap

  // Determine X position:
  // Align with the left edge of the zone, but clamp so it never overflows canvas bounds.
  const minX = 8 * counterScale
  const maxX = Math.max(minX, cWidth - canvasToolbarWidth - 8 * counterScale)
  const snapToScreenPx = (v: number) => Math.round(v * effectiveZoom) / effectiveZoom
  const toolbarX = snapToScreenPx(Math.max(minX, Math.min(x, maxX)))
  const toolbarY = snapToScreenPx(rawToolbarY)

  const screenToolbarX = Math.round(toolbarX * effectiveZoom)
  const screenToolbarY = Math.round(toolbarY * effectiveZoom)
  const isPortaled = Boolean(overlay?.container)

  const currentZoneText =
    contentPackage?.zoneOverrides?.[zoneId] !== undefined
      ? String(contentPackage.zoneOverrides[zoneId])
      : zone.content !== undefined
      ? String(zone.content)
      : contentPackage && zone.role && (contentPackage as any)[zone.role] !== undefined
      ? String((contentPackage as any)[zone.role])
      : ""

  const isZoneBound = isText
    ? hasBindingTokens(currentZoneText)
    : Boolean(zone.valueBinding)

  const zoneAnchorStyle: React.CSSProperties = {
    left: Math.round(x * effectiveZoom) - screenToolbarX,
    top: Math.round(y * effectiveZoom) - screenToolbarY,
    width: Math.round(Math.max(40, zoneWidth) * effectiveZoom),
    height: Math.round(Math.max(24, zHeight) * effectiveZoom),
  }

  const toolbarNode = (
    <div
      className="format-zone-toolbar absolute z-[60]"
      data-export-ignore="true"
      style={
        isPortaled
          ? {
              left: screenToolbarX,
              top: screenToolbarY,
              width: 'max-content',
              pointerEvents: isBindingOpen ? 'none' : 'auto',
            }
          : {
              left: toolbarX,
              top: toolbarY,
              transform: `scale(${counterScale})`,
              transformOrigin: 'top left',
              width: 'max-content',
              pointerEvents: isBindingOpen ? 'none' : 'auto',
            }
      }
    >
      <div className="relative flex items-center gap-1">
        <div className={isBindingOpen ? "opacity-0 pointer-events-none" : ""}>
          <RichTextToolbar
            style={styleState}
            callbacks={callbacks}
            showEdit={true}
            showLists={false}
            isEditing={false}
          />
        </div>
        <div
          className={
            isBindingOpen
              ? "flex items-center p-0.5 shrink-0 opacity-0 pointer-events-none"
              : "flex items-center bg-white rounded-xl shadow-lg border border-slate-200 p-0.5 shrink-0"
          }
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          {isText ? (
            <DataBindingPopover
              mode="token"
              allowAppend={Boolean(currentZoneText.trim())}
              targetKind="text"
              initialConfig={expressionToConfig(currentZoneText)}
              isBound={isZoneBound}
              initialMissingBehavior={zone.missingBehavior}
              anchorStyle={zoneAnchorStyle}
              onOpenChange={setIsBindingOpen}
              side="right"
              align="center"
              sideOffset={14}
              title="Bind dynamic chart data"
              triggerClassName="h-8 w-8 p-0 rounded-lg"
              onApply={({ expression, missingBehavior, action }) => {
                const nextContent =
                  action === "append"
                    ? appendBindingToken(currentZoneText, expression)
                    : expression
                updateZoneContent(zoneId, nextContent)
                if (contentPackage) {
                  setContentPackage({
                    ...contentPackage,
                    zoneOverrides: {
                      ...(contentPackage.zoneOverrides || {}),
                      [zoneId]: nextContent,
                    },
                  })
                }
                if (missingBehavior) {
                  updateZoneProps(zoneId, { missingBehavior })
                }
              }}
              onClear={() => {
                const detached = hasBindingTokens(currentZoneText)
                  ? resolveTemplateString(currentZoneText, liveBindingContext).text
                  : currentZoneText
                updateZoneContent(zoneId, detached)
                if (contentPackage) {
                  setContentPackage({
                    ...contentPackage,
                    zoneOverrides: {
                      ...(contentPackage.zoneOverrides || {}),
                      [zoneId]: detached,
                    },
                  })
                }
                updateZoneProps(zoneId, { contentMode: 'static' })
              }}
            />
          ) : (
            <DataBindingPopover
              mode="config"
              targetKind="stat"
              initialConfig={zone.valueBinding}
              initialMissingBehavior={zone.missingBehavior}
              isBound={isZoneBound}
              anchorStyle={zoneAnchorStyle}
              onOpenChange={setIsBindingOpen}
              side="right"
              align="center"
              sideOffset={14}
              title="Bind stat value to chart data"
              triggerClassName="h-8 w-8 p-0 rounded-lg"
              onApply={({ config, missingBehavior }) => {
                updateZoneProps(zoneId, {
                  valueBinding: config,
                  missingBehavior,
                })
              }}
              onClear={() => {
                updateZoneProps(zoneId, { valueBinding: undefined })
              }}
            />
          )}
        </div>
      </div>
    </div>
  )

  return isPortaled && overlay?.container
    ? createPortal(toolbarNode, overlay.container)
    : toolbarNode
}
