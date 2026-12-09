"use client"

import React from "react"
import { createPortal } from "react-dom"
import { Button } from "@/components/ui/button"
import { Lock, Unlock, Copy, CopyPlus, Trash2, ArrowUpToLine, ArrowDownToLine, ArrowUp, ArrowDown, Layers, Check } from "lucide-react"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { useDecorationStore, getShapeLayer, type DecorationLayer } from "@/lib/stores/decoration-store"
import { isMulticolorSvg, extractSvgColors, replaceSvgColor } from "@/lib/elements/elements-registry"
import { RichTextToolbar, type RichTextToolbarStyleState, type RichTextToolbarCallbacks } from "@/components/format/RichTextToolbar"
import { DataBindingPopover } from "@/components/data-binding"
import { expressionToConfig, hasBindingTokens, resolveTemplateString, useLiveChartBindingContext } from "@/lib/data-binding"
import { useCanvasOverlay } from "@/components/shared/canvas-overlay-context"
import { toast } from "sonner"
import { useShallow } from "zustand/react/shallow"

function appendBindingToken(current: string | undefined, expression: string): string {
  const base = current || ""
  if (!base.trim()) return expression
  if (/<\/p>\s*$/i.test(base)) {
    return base.replace(/<\/p>\s*$/i, ` ${expression}</p>`)
  }
  return `${base} ${expression}`
}

interface DecorationToolbarProps {
  shapeId: string
  /** Position in SVG coordinates */
  x: number
  y: number
  /** ID of the textbox currently being edited inline */
  editingShapeId?: string | null
  /** Callback to enter editing mode */
  onStartEditing?: (id: string) => void
  zoom?: number
  containerWidth?: number
  placement?: 'above' | 'below'
  blueprintMode?: boolean
}

// Horizontal overlapping circles icon displaying all graphic colors in a single compact button (matching avatar-stack / Venn style)
function OverlappingColorsIcon({ colors }: { colors: string[] }) {
  if (!colors || colors.length === 0) {
    return <div className="w-4 h-4 rounded-full border border-slate-300 shadow-xs" style={{ backgroundColor: "#0F172A" }} />
  }
  if (colors.length === 1) {
    const c = colors[0].startsWith("#") ? colors[0] : "#0F172A"
    return <div className="w-4 h-4 rounded-full border border-slate-300 shadow-xs" style={{ backgroundColor: c }} />
  }

  const count = colors.length
  const r = count <= 3 ? 6.5 : count <= 4 ? 5.8 : 5.0
  const overlap = count <= 3 ? 7 : count <= 4 ? 5.5 : 4.2
  const padding = r + 1.5
  const svgWidth = Math.round(padding * 2 + (count - 1) * overlap)
  const svgHeight = Math.round((r + 1.5) * 2)
  const cy = svgHeight / 2

  // Render from right to left (index count - 1 down to 0) so the leftmost circle sits on top, matching user's image
  const circleIndices = Array.from({ length: count }, (_, i) => i).reverse()

  return (
    <svg
      width={svgWidth}
      height={svgHeight}
      viewBox={`0 0 ${svgWidth} ${svgHeight}`}
      className="shrink-0 drop-shadow-2xs"
    >
      {circleIndices.map((i) => {
        const rawColor = colors[i]
        const c = rawColor.startsWith("#") ? rawColor : "#0F172A"
        const cx = padding + i * overlap
        return (
          <g key={i}>
            <circle
              cx={cx}
              cy={cy}
              r={r}
              fill={c}
              stroke="#ffffff"
              strokeWidth="1.2"
            />
            {/* Subtle outer stroke for light colors */}
            <circle
              cx={cx}
              cy={cy}
              r={r}
              fill="none"
              stroke="rgba(0,0,0,0.15)"
              strokeWidth="0.8"
            />
          </g>
        )
      })}
    </svg>
  )
}

export function DecorationToolbar({ shapeId, x, y, editingShapeId, onStartEditing, zoom = 1.0, containerWidth, placement, blueprintMode = false }: DecorationToolbarProps) {
  const {
    shapes,
    activeMode,
    duplicateShape,
    duplicateShapeIncrementRank,
    toggleLock,
    removeShape,
    bringToFront,
    sendToBack,
    bringForward,
    sendBackward,
    setShapeLayer,
    updateShape,
  } = useDecorationStore(useShallow((s) => ({ shapes: s.shapes, activeMode: s.activeMode, duplicateShape: s.duplicateShape, duplicateShapeIncrementRank: s.duplicateShapeIncrementRank, toggleLock: s.toggleLock, removeShape: s.removeShape, bringToFront: s.bringToFront, sendToBack: s.sendToBack, bringForward: s.bringForward, sendBackward: s.sendBackward, setShapeLayer: s.setShapeLayer, updateShape: s.updateShape })))
  const liveBindingContext = useLiveChartBindingContext()
  const overlay = useCanvasOverlay()
  const [isBindingOpen, setIsBindingOpen] = React.useState(false)

  React.useEffect(() => {
    setIsBindingOpen(false)
  }, [shapeId])

  const shape = shapes.find(s => s.id === shapeId)
  if (!shape) return null

  const currentLayer = getShapeLayer(shape)
  const behindTitleLabel = activeMode === 'chart' ? 'Behind Title' : 'Behind Title & Text'
  const layerOptions: { value: DecorationLayer; label: string }[] = [
    { value: 'front', label: 'Above Everything' },
    { value: 'behind-title', label: behindTitleLabel },
    { value: 'behind-labels', label: 'Behind Labels' },
    { value: 'behind-chart', label: 'Behind Chart' },
  ]

  const detachBoundText = (rawText?: string) => {
    if (blueprintMode) return ""
    const raw = rawText || ""
    return hasBindingTokens(raw) ? resolveTemplateString(raw, liveBindingContext).text : raw
  }

  const isTextbox = shape.type === 'textbox' || shape.type === 'textbox-auto'
  const isEditing = editingShapeId === shapeId

  // Position toolbar at the given coordinates (caller handles offset)
  const toolbarY = y

  // Intelligent menu / popover placement:
  // If the toolbar is ABOVE the shape, the shape is beneath it, so popovers/dropdowns open UPWARDS ('top').
  // If the toolbar is BELOW the shape, the shape is above it, so popovers/dropdowns open DOWNWARDS ('bottom').
  const isToolbarBelow = placement ? placement === 'below' : (toolbarY > (shape.y + (shape.height || 0) / 2))
  const popoverSide: 'top' | 'bottom' = isToolbarBelow ? 'bottom' : 'top'

  const handleDeleteShape = () => {
    if (blueprintMode && shape.locked) {
      toast.info('Object is locked — unlock before deleting')
      return
    }
    removeShape(shapeId)
  }

  const renderLayerDropdown = () => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className={
            blueprintMode
              ? "h-8 w-8 p-0 rounded-lg hover:bg-gray-800 text-gray-200 hover:text-white shrink-0"
              : currentLayer !== 'front'
                ? "h-8 w-8 p-0 rounded-lg bg-blue-50 text-blue-600 hover:bg-blue-100 shrink-0"
                : "h-8 w-8 p-0 rounded-lg hover:bg-slate-100 text-slate-800 shrink-0"
          }
          title="Layer"
        >
          <Layers className="w-3.5 h-3.5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        side={popoverSide}
        className="w-48 rounded-xl z-[9999]"
        onClick={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <DropdownMenuLabel className="text-[10px] uppercase tracking-wider text-slate-400 py-1">
          Order
        </DropdownMenuLabel>
        <DropdownMenuItem onClick={() => bringToFront(shapeId)}>
          <ArrowUpToLine className="h-3.5 w-3.5 mr-2" /> Bring to Front
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => bringForward(shapeId)}>
          <ArrowUp className="h-3.5 w-3.5 mr-2" /> Bring Forward
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => sendBackward(shapeId)}>
          <ArrowDown className="h-3.5 w-3.5 mr-2" /> Send Backward
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => sendToBack(shapeId)}>
          <ArrowDownToLine className="h-3.5 w-3.5 mr-2" /> Send to Back
        </DropdownMenuItem>
        {!blueprintMode && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-[10px] uppercase tracking-wider text-slate-400 py-1">
              Layer
            </DropdownMenuLabel>
            {layerOptions.map((opt) => (
              <DropdownMenuItem
                key={opt.value}
                onClick={() => setShapeLayer(shapeId, opt.value)}
                className="flex items-center justify-between"
              >
                <span>{opt.label}</span>
                {currentLayer === opt.value && <Check className="h-3.5 w-3.5 text-blue-600 ml-2" />}
              </DropdownMenuItem>
            ))}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )

  // ── Rich text toolbar for textbox shapes ──────
  if (isTextbox) {
    const isBold = shape.fontWeight === 'bold'
    const isItalic = shape.fontStyle === 'italic'
    const decStr = shape.textDecoration || 'none'
    const isUnderline = decStr.includes('underline')
    const hasLineThrough = decStr.includes('line-through')

    const styleState: RichTextToolbarStyleState = {
      fontSize: shape.fontSize || 14,
      fontWeight: shape.fontWeight || 'normal',
      fontStyle: shape.fontStyle || 'normal',
      textDecoration: shape.textDecoration || 'none',
      textAlign: shape.textAlign || 'left',
      textColor: shape.textColor || '#1e293b',
      fontFamily: shape.fontFamily || 'Arial',
    }

    const callbacks: RichTextToolbarCallbacks = {
      onToggleBold: () => updateShape(shapeId, { fontWeight: isBold ? 'normal' : 'bold' }),
      onToggleItalic: () => updateShape(shapeId, { fontStyle: isItalic ? 'normal' : 'italic' }),
      onToggleUnderline: () => {
        const nextUnderline = !isUnderline
        const parts = []
        if (nextUnderline) parts.push('underline')
        if (hasLineThrough) parts.push('line-through')
        updateShape(shapeId, { textDecoration: parts.length > 0 ? parts.join(' ') : 'none' })
      },
      onSizeDown: () => updateShape(shapeId, { fontSize: Math.max(6, (shape.fontSize || 14) - 1) }),
      onSizeUp: () => updateShape(shapeId, { fontSize: Math.min(120, (shape.fontSize || 14) + 1) }),
      onColorChange: (color: string) => updateShape(shapeId, { textColor: color }),
      onFontChange: (fontFamily: string) => updateShape(shapeId, { fontFamily }),
      onAlignChange: (align: 'left' | 'center' | 'right') => updateShape(shapeId, { textAlign: align }),
      onBulletList: () => {
        if (!isEditing && onStartEditing) {
          onStartEditing(shapeId)
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              document.execCommand('insertUnorderedList', false, undefined)
            })
          })
        } else {
          document.execCommand('insertUnorderedList', false, undefined)
        }
      },
      onNumberList: () => {
        if (!isEditing && onStartEditing) {
          onStartEditing(shapeId)
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              document.execCommand('insertOrderedList', false, undefined)
            })
          })
        } else {
          document.execCommand('insertOrderedList', false, undefined)
        }
      },
      onEdit: () => {
        if (hasBindingTokens(shape.text)) {
          toast.info("This text is bound to dynamic data. Click Unbind to edit freely.")
          return
        }
        if (onStartEditing) onStartEditing(shapeId)
      },
    }

    const toolbarWidth = isEditing ? 350 : 290
    const foX = Math.max(0, x)
    const foY = Math.max(0, toolbarY)
    const effectiveZoom = overlay?.scale ?? zoom
    const screenX = Math.round(foX * effectiveZoom)
    const screenY = Math.round(foY * effectiveZoom)
    const isPortaled = Boolean(overlay?.container)
    const shapeAnchorStyle: React.CSSProperties = {
      left: Math.round(shape.x * effectiveZoom) - screenX,
      top: Math.round(shape.y * effectiveZoom) - screenY,
      width: Math.round(Math.max(24, shape.width || 120) * effectiveZoom),
      height: Math.round(Math.max(24, shape.height || 36) * effectiveZoom),
    }

    const textboxToolbarContent = (
        <div
          className="relative flex flex-col items-center gap-1.5 font-sans antialiased select-none w-fit"
          onMouseDown={e => e.stopPropagation()}
          onTouchStart={e => e.stopPropagation()}
          onClick={e => e.stopPropagation()}
          style={
            isPortaled
              ? { pointerEvents: isBindingOpen ? 'none' : 'auto' }
              : {
                  transform: `scale(${1 / zoom})`,
                  transformOrigin: 'top left',
                }
          }
        >
          {/* Row 1: Rich Text Formatting Toolbar Pill (hidden while binding popover is open) */}
          <div className={isBindingOpen ? "opacity-0 pointer-events-none" : ""}>
            <RichTextToolbar
              style={styleState}
              callbacks={callbacks}
              showEdit={true}
              showLists={true}
              isEditing={isEditing}
            />
          </div>

          {/* Row 2: Management Controls Pill (hidden while binding popover is open) */}
          <div
            className={
              isBindingOpen
                ? "flex items-center gap-0.5 p-0.5 shrink-0 opacity-0 pointer-events-none"
                : blueprintMode
                  ? "flex items-center gap-0.5 bg-gray-950/95 opacity-100 rounded-xl shadow-xl border border-gray-700/90 p-0.5 shrink-0"
                  : "flex items-center gap-0.5 bg-white opacity-100 rounded-xl shadow-lg border border-slate-200 p-0.5 shrink-0"
            }
          >
            <DataBindingPopover
              mode="token"
              allowAppend={!blueprintMode && Boolean(shape.text?.trim())}
              targetKind="text"
              blueprintMode={blueprintMode}
              theme={blueprintMode ? "dark" : "light"}
              initialConfig={expressionToConfig(shape.text || "")}
              isBound={hasBindingTokens(shape.text)}
              initialMissingBehavior={shape.missingBehavior}
              anchorStyle={shapeAnchorStyle}
              onOpenChange={setIsBindingOpen}
              side="right"
              align="center"
              sideOffset={14}
              title="Bind dynamic chart data"
              triggerClassName={
                blueprintMode
                  ? hasBindingTokens(shape.text)
                    ? "h-8 w-8 p-0 rounded-lg shrink-0 text-orange-400 bg-orange-500/20 hover:bg-orange-500/30 hover:text-orange-300"
                    : "h-8 w-8 p-0 rounded-lg shrink-0 text-orange-400 hover:bg-orange-500/20 hover:text-orange-300"
                  : hasBindingTokens(shape.text)
                    ? "h-8 w-8 p-0 rounded-lg shrink-0 text-blue-600 bg-blue-50 hover:bg-blue-100"
                    : "h-8 w-8 p-0 rounded-lg shrink-0 text-slate-800 hover:bg-slate-100 hover:text-slate-950"
              }
              onApply={({ expression, missingBehavior, action }) => {
                updateShape(shapeId, {
                  text: action === "append" ? appendBindingToken(shape.text, expression) : expression,
                  missingBehavior,
                })
              }}
              onClear={() => {
                updateShape(shapeId, { text: detachBoundText(shape.text) })
              }}
            />
            {(hasBindingTokens(shape.text) || Boolean(shape.textColorBinding) || Boolean(shape.fillColorBinding) || Boolean(shape.strokeColorBinding)) && (
              <Button
                variant="ghost"
                size="sm"
                className={
                  blueprintMode
                    ? "h-8 w-8 p-0 rounded-lg hover:bg-sky-500/20 text-sky-400 shrink-0"
                    : "h-8 w-8 p-0 rounded-lg hover:bg-blue-50 text-blue-600 shrink-0"
                }
                onClick={() => duplicateShapeIncrementRank(shapeId)}
                title="Duplicate & Increment Rank (+1)"
              >
                <CopyPlus className="w-3.5 h-3.5" />
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              className={
                blueprintMode
                  ? shape.locked
                    ? "h-8 w-8 p-0 rounded-lg bg-amber-500/20 text-amber-400 hover:bg-amber-500/30 shrink-0"
                    : "h-8 w-8 p-0 rounded-lg hover:bg-gray-800 text-gray-200 hover:text-white shrink-0"
                  : "h-8 w-8 p-0 rounded-lg hover:bg-slate-100 text-slate-800 shrink-0"
              }
              onClick={() => toggleLock(shapeId)}
              title={shape.locked ? "Unlock" : "Lock"}
            >
              {shape.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className={
                blueprintMode
                  ? "h-8 w-8 p-0 rounded-lg hover:bg-gray-800 text-gray-200 hover:text-white shrink-0"
                  : "h-8 w-8 p-0 rounded-lg hover:bg-slate-100 text-slate-800 shrink-0"
              }
              onClick={() => duplicateShape(shapeId)}
              title="Duplicate"
            >
              <Copy className="w-3.5 h-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className={
                blueprintMode
                  ? `h-8 w-8 p-0 rounded-lg hover:bg-red-500/20 text-gray-200 hover:text-red-400 shrink-0 ${shape.locked ? 'opacity-40 cursor-not-allowed' : ''}`
                  : "h-8 w-8 p-0 rounded-lg hover:bg-slate-100 hover:text-red-600 text-slate-800 shrink-0"
              }
              onClick={handleDeleteShape}
              title={blueprintMode && shape.locked ? "Unlock before deleting" : "Delete"}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </Button>
            {renderLayerDropdown()}
          </div>
        </div>
    )

    if (isPortaled && overlay?.container) {
      return createPortal(
        <div
          data-export-ignore="true"
          className="absolute z-[60]"
          style={{
            left: screenX,
            top: screenY,
            width: 'max-content',
            pointerEvents: isBindingOpen ? 'none' : 'auto',
          }}
        >
          {textboxToolbarContent}
        </div>,
        overlay.container
      )
    }

    return (
      <foreignObject
        data-export-ignore="true"
        x={foX}
        y={foY}
        width={toolbarWidth / zoom}
        height={85 / zoom}
        style={{ overflow: 'visible', pointerEvents: isBindingOpen ? 'none' : 'auto' }}
      >
        {textboxToolbarContent}
      </foreignObject>
    )
  }

  // Calculate colors for deco-svg or standard shapes (images don't have vector fill colors)
  const isImage = shape.type === 'deco-image'
  const isCallout = shape.type === 'text-callout'
  const isLineLikeShape = ['freehand', 'line', 'arrow', 'double-arrow', 'connected-lines', 'bezier-line', 'bspline-curve', 'cloud-line'].includes(shape.type)
  const isColorBindable = !isImage && shape.type !== 'deco-svg' && !shape.type.startsWith('emoji-') && !['exclamation', 'question', 'pushpin'].includes(shape.type)
  const supportsBinding = isImage || isCallout || isColorBindable
  const hasColorBinding = Boolean(shape.fillColorBinding || shape.strokeColorBinding || shape.textColorBinding)
  const hasActiveBinding = isImage
    ? Boolean(shape.imageBinding)
    : isCallout
    ? (hasBindingTokens(shape.text) || hasColorBinding)
    : Boolean(hasColorBinding || shape.progressBinding || shape.iconBinding)
  const svgColors = shape.type === 'deco-svg' ? extractSvgColors(shape.svgContent) : []
  const resolvedSvgColors = svgColors.map(color => {
    return color.startsWith('#')
      ? color
      : (shape.fillColor && shape.fillColor.startsWith('#') ? shape.fillColor : '#0F172A')
  })

  // Has color button: 180px (single overlapping or single swatch button). Images: 140px.
  const hasColorButton = !isImage
  const extraBindingButtons = (isImage ? 1 : 0) + (isCallout ? 1 : 0) + (!isCallout && isColorBindable ? 1 : 0) + (hasActiveBinding ? 1 : 0)
  const toolbarWidth = (hasColorButton ? 180 : 140) + extraBindingButtons * 34

  // Constrain X position inside container if containerWidth is provided to prevent clipping/overflow
  const maxAllowedX = containerWidth ? (containerWidth * zoom - toolbarWidth - 10) / zoom : x
  const finalX = containerWidth ? Math.max(10 / zoom, Math.min(x, maxAllowedX)) : Math.max(0, x)

  const foStdY = Math.max(10 / zoom, toolbarY)
  const effectiveStdZoom = overlay?.scale ?? zoom
  const stdScreenX = Math.round(finalX * effectiveStdZoom)
  const stdScreenY = Math.round(foStdY * effectiveStdZoom)
  const isStdPortaled = Boolean(overlay?.container)
  const stdShapeAnchorStyle: React.CSSProperties = {
    left: Math.round(shape.x * effectiveStdZoom) - stdScreenX,
    top: Math.round(shape.y * effectiveStdZoom) - stdScreenY,
    width: Math.round(Math.max(24, shape.width || 100) * effectiveStdZoom),
    height: Math.round(Math.max(24, shape.height || 60) * effectiveStdZoom),
  }

  // ── Standard toolbar for non-textbox shapes ──
  const stdToolbarContent = (
      <div
        className={
          isBindingOpen
            ? "relative flex flex-nowrap items-center gap-0.5 p-0.5 w-fit shrink-0 opacity-0 pointer-events-none"
            : blueprintMode
              ? "relative flex flex-nowrap items-center gap-0.5 bg-gray-950/95 opacity-100 rounded-xl shadow-xl border border-gray-700/90 p-0.5 w-fit shrink-0"
              : "relative flex flex-nowrap items-center gap-0.5 bg-white opacity-100 rounded-xl shadow-lg border border-slate-200 p-0.5 w-fit shrink-0"
        }
        onMouseDown={e => e.stopPropagation()}
        onTouchStart={e => e.stopPropagation()}
        onClick={e => e.stopPropagation()}
        style={
          isStdPortaled
            ? {
                width: toolbarWidth,
                pointerEvents: isBindingOpen ? 'none' : 'auto',
              }
            : {
                transform: `scale(${1 / zoom})`,
                transformOrigin: 'top left',
                width: toolbarWidth,
              }
        }
      >
        {/* Color button: Horizontal overlapping circles button for multi-color SVGs, or single swatch for 1-color shapes */}
        {!isImage && (
          shape.type === 'deco-svg' ? (
            svgColors.length > 1 ? (
              <Popover>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    className={`relative flex items-center justify-center h-8 px-1.5 rounded-lg shrink-0 transition-colors cursor-pointer ${blueprintMode ? 'hover:bg-gray-800' : 'hover:bg-slate-100'}`}
                    title={`Graphic Colors (${svgColors.length}) - Click to edit individually`}
                  >
                    <OverlappingColorsIcon colors={resolvedSvgColors} />
                  </button>
                </PopoverTrigger>
                <PopoverContent
                  align="start"
                  side={popoverSide}
                  sideOffset={6}
                  className="w-auto p-1 bg-white rounded-lg shadow-lg border border-slate-200 z-[9999]"
                  onClick={(e) => e.stopPropagation()}
                  onMouseDown={(e) => e.stopPropagation()}
                >
                  <div className="flex flex-wrap items-center gap-1 max-w-[200px]">
                    {svgColors.map((color, idx) => {
                      const displayColor = resolvedSvgColors[idx] || '#0F172A'
                      return (
                        <div
                          key={idx}
                          className="relative flex items-center justify-center h-5 w-5 rounded-md border border-slate-300 shadow-2xs overflow-hidden shrink-0 cursor-pointer hover:scale-110 hover:border-blue-500 transition-transform"
                          style={{ backgroundColor: displayColor }}
                          title={`Color #${idx + 1}`}
                        >
                          <input
                            type="color"
                            value={displayColor}
                            onChange={(e) => {
                              const newColor = e.target.value
                              const newSvg = replaceSvgColor(shape.svgContent || '', color, newColor)
                              updateShape(shapeId, {
                                svgContent: newSvg,
                                fillColor: newColor,
                                strokeColor: newColor,
                              })
                            }}
                            className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                          />
                        </div>
                      )
                    })}
                  </div>
                </PopoverContent>
              </Popover>
            ) : (
              <div
                className={`relative flex items-center justify-center h-8 w-8 rounded-lg p-1 shrink-0 cursor-pointer ${blueprintMode ? 'hover:bg-gray-800' : 'hover:bg-slate-100'}`}
                title={`Change color (${resolvedSvgColors[0] || '#0F172A'})`}
              >
                <input
                  type="color"
                  value={resolvedSvgColors[0] || '#0F172A'}
                  onChange={(e) => {
                    const newColor = e.target.value
                    const newSvg = replaceSvgColor(shape.svgContent || '', svgColors[0] || 'currentColor', newColor)
                    updateShape(shapeId, {
                      svgContent: newSvg,
                      fillColor: newColor,
                      strokeColor: newColor,
                    })
                  }}
                  className="absolute inset-0 opacity-0 cursor-pointer w-full h-full z-10"
                />
                <div
                  className="w-4 h-4 rounded-full border border-slate-300 shadow-xs"
                  style={{ backgroundColor: resolvedSvgColors[0] || '#0F172A' }}
                />
              </div>
            )
          ) : (
            <div className={`relative flex items-center justify-center h-8 w-8 rounded-lg p-1 shrink-0 cursor-pointer ${blueprintMode ? 'hover:bg-gray-800' : 'hover:bg-slate-100'}`} title="Change Color">
              <input
                type="color"
                value={shape.fillColor?.startsWith('#') ? shape.fillColor : (shape.strokeColor?.startsWith('#') ? shape.strokeColor : '#EAB308')}
                onChange={(e) => updateShape(shapeId, { fillColor: e.target.value, strokeColor: e.target.value })}
                className="absolute inset-0 opacity-0 cursor-pointer w-full h-full z-10"
              />
              <div
                className="w-4 h-4 rounded-full border border-slate-300 shadow-xs"
                style={{ backgroundColor: shape.fillColor?.startsWith('#') ? shape.fillColor : (shape.strokeColor?.startsWith('#') ? shape.strokeColor : '#EAB308') }}
              />
            </div>
          )
        )}
        {isImage && (
          <DataBindingPopover
            mode="config"
            targetKind="image"
            blueprintMode={blueprintMode}
            theme={blueprintMode ? "dark" : "light"}
            initialConfig={shape.imageBinding}
            initialMissingBehavior={shape.missingBehavior}
            isBound={Boolean(shape.imageBinding)}
            anchorStyle={stdShapeAnchorStyle}
            onOpenChange={setIsBindingOpen}
            side="right"
            align="center"
            sideOffset={14}
            title="Bind image to dynamic chart data"
            triggerClassName={
              blueprintMode
                ? Boolean(shape.imageBinding)
                  ? "h-8 w-8 p-0 rounded-lg shrink-0 text-orange-400 bg-orange-500/20 hover:bg-orange-500/30 hover:text-orange-300"
                  : "h-8 w-8 p-0 rounded-lg shrink-0 text-orange-400 hover:bg-orange-500/20 hover:text-orange-300"
                : Boolean(shape.imageBinding)
                  ? "h-8 w-8 p-0 rounded-lg shrink-0 text-blue-600 bg-blue-50 hover:bg-blue-100"
                  : "h-8 w-8 p-0 rounded-lg shrink-0 text-slate-800 hover:bg-slate-100 hover:text-slate-950"
            }
            onApply={({ config, missingBehavior }) => {
              updateShape(shapeId, {
                imageBinding: config,
                missingBehavior,
              })
            }}
            onClear={() => {
              updateShape(shapeId, { imageBinding: undefined })
            }}
          />
        )}
        {isCallout && (
          <DataBindingPopover
            mode="token"
            allowAppend={!blueprintMode && Boolean(shape.text?.trim())}
            targetKind="text"
            blueprintMode={blueprintMode}
            theme={blueprintMode ? "dark" : "light"}
            initialConfig={expressionToConfig(shape.text || "")}
            isBound={hasBindingTokens(shape.text)}
            initialMissingBehavior={shape.missingBehavior}
            anchorStyle={stdShapeAnchorStyle}
            onOpenChange={setIsBindingOpen}
            side="right"
            align="center"
            sideOffset={14}
            title="Bind callout text to dynamic chart data"
            triggerClassName={
              blueprintMode
                ? hasBindingTokens(shape.text)
                  ? "h-8 w-8 p-0 rounded-lg shrink-0 text-orange-400 bg-orange-500/20 hover:bg-orange-500/30 hover:text-orange-300"
                  : "h-8 w-8 p-0 rounded-lg shrink-0 text-orange-400 hover:bg-orange-500/20 hover:text-orange-300"
                : hasBindingTokens(shape.text)
                  ? "h-8 w-8 p-0 rounded-lg shrink-0 text-blue-600 bg-blue-50 hover:bg-blue-100"
                  : "h-8 w-8 p-0 rounded-lg shrink-0 text-slate-800 hover:bg-slate-100 hover:text-slate-950"
            }
            onApply={({ expression, missingBehavior, action }) => {
              updateShape(shapeId, {
                text: action === "append" ? appendBindingToken(shape.text, expression) : expression,
                missingBehavior,
              })
            }}
            onClear={() => {
              updateShape(shapeId, { text: detachBoundText(shape.text) })
            }}
          />
        )}
        {!isCallout && isColorBindable && (
          <DataBindingPopover
            mode="config"
            targetKind="color"
            blueprintMode={blueprintMode}
            theme={blueprintMode ? "dark" : "light"}
            initialConfig={isLineLikeShape ? shape.strokeColorBinding : (shape.fillColorBinding || shape.strokeColorBinding)}
            initialMissingBehavior={shape.missingBehavior}
            isBound={hasColorBinding}
            anchorStyle={stdShapeAnchorStyle}
            onOpenChange={setIsBindingOpen}
            side="right"
            align="center"
            sideOffset={14}
            title={isLineLikeShape ? "Bind line color to chart data" : "Bind shape color to chart data"}
            triggerClassName={
              blueprintMode
                ? hasColorBinding
                  ? "h-8 w-8 p-0 rounded-lg shrink-0 text-orange-400 bg-orange-500/20 hover:bg-orange-500/30 hover:text-orange-300"
                  : "h-8 w-8 p-0 rounded-lg shrink-0 text-orange-400 hover:bg-orange-500/20 hover:text-orange-300"
                : hasColorBinding
                  ? "h-8 w-8 p-0 rounded-lg shrink-0 text-blue-600 bg-blue-50 hover:bg-blue-100"
                  : "h-8 w-8 p-0 rounded-lg shrink-0 text-slate-800 hover:bg-slate-100 hover:text-slate-950"
            }
            onApply={({ config, missingBehavior }) => {
              if (isLineLikeShape) {
                updateShape(shapeId, { strokeColorBinding: config, missingBehavior })
              } else {
                updateShape(shapeId, { fillColorBinding: config, strokeColorBinding: config, missingBehavior })
              }
            }}
            onClear={() => {
              updateShape(shapeId, { fillColorBinding: undefined, strokeColorBinding: undefined })
            }}
          />
        )}
        {hasActiveBinding && (
          <Button
            variant="ghost"
            size="sm"
            className={
              blueprintMode
                ? "h-8 w-8 p-0 rounded-lg hover:bg-sky-500/20 text-sky-400 shrink-0"
                : "h-8 w-8 p-0 rounded-lg hover:bg-blue-50 text-blue-600 shrink-0"
            }
            onClick={() => duplicateShapeIncrementRank(shapeId)}
            title="Duplicate & Increment Rank (+1)"
          >
            <CopyPlus className="w-3.5 h-3.5" />
          </Button>
        )}
        <Button
          variant="ghost"
          size="sm"
          className={
            blueprintMode
              ? shape.locked
                ? "h-8 w-8 p-0 rounded-lg bg-amber-500/20 text-amber-400 hover:bg-amber-500/30 shrink-0"
                : "h-8 w-8 p-0 rounded-lg hover:bg-gray-800 text-gray-200 hover:text-white shrink-0"
              : "h-8 w-8 p-0 rounded-lg hover:bg-slate-100 text-slate-800 shrink-0"
          }
          onClick={() => toggleLock(shapeId)}
          title={shape.locked ? "Unlock" : "Lock"}
        >
          {shape.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className={
            blueprintMode
              ? "h-8 w-8 p-0 rounded-lg hover:bg-gray-800 text-gray-200 hover:text-white shrink-0"
              : "h-8 w-8 p-0 rounded-lg hover:bg-slate-100 text-slate-800 shrink-0"
          }
          onClick={() => duplicateShape(shapeId)}
          title="Duplicate"
        >
          <Copy className="w-3.5 h-3.5" />
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className={
            blueprintMode
              ? `h-8 w-8 p-0 rounded-lg hover:bg-red-500/20 text-gray-200 hover:text-red-400 shrink-0 ${shape.locked ? 'opacity-40 cursor-not-allowed' : ''}`
              : "h-8 w-8 p-0 rounded-lg hover:bg-slate-100 hover:text-red-600 text-slate-800 shrink-0"
          }
          onClick={handleDeleteShape}
          title={blueprintMode && shape.locked ? "Unlock before deleting" : "Delete"}
        >
          <Trash2 className="w-3.5 h-3.5" />
        </Button>
        {renderLayerDropdown()}
      </div>
  )

  if (isStdPortaled && overlay?.container) {
    return createPortal(
      <div
        data-export-ignore="true"
        className="absolute z-[60]"
        style={{
          left: stdScreenX,
          top: stdScreenY,
          width: 'max-content',
          pointerEvents: isBindingOpen ? 'none' : 'auto',
        }}
      >
        {stdToolbarContent}
      </div>,
      overlay.container
    )
  }

  return (
    <foreignObject
      data-export-ignore="true"
      x={finalX}
      y={foStdY}
      width={(toolbarWidth + 24) / zoom}
      height={48 / zoom}
      style={{ overflow: 'visible', pointerEvents: isBindingOpen ? 'none' : 'auto' }}
    >
      {stdToolbarContent}
    </foreignObject>
  )
}
