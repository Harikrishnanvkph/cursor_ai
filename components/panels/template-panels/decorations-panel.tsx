"use client"

import React, { useState, useRef, useEffect } from "react"
import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Slider } from "@/components/ui/slider"
import { FontSettingSection } from "@/components/ui/font-setting-section"
import { Card, CardContent } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  Pencil, Minus, ArrowRight, ArrowRightLeft, Square, CircleIcon, MessageSquare,
  Triangle, Star, Hexagon, Cloud, CloudLightning, GitBranch, ChevronDown, Trash2, Copy, CopyPlus,
  Lock, Unlock, Eye, EyeOff, ArrowUpToLine, ArrowDownToLine, ArrowUp, ArrowDown, Layers, Check,
  Pentagon, Diamond, Heart, MousePointer2, SquareDashedMousePointer,
  Type, Image as ImageIcon, FileCode, Upload,
  AlignLeft, AlignCenter, AlignRight, Spline, Octagon, Undo2, Redo2, Blend,
  Sparkles, Paintbrush, Droplets, Highlighter, Search, Globe, Loader2, Database, X
} from "lucide-react"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  useDecorationStore,
  getShapeLayer,
  type DecorationLayer,
  type DecorationShapeType,
  type DrawingMode,
} from "@/lib/stores/decoration-store"
import { DataBindingPopover } from "@/components/data-binding"
import { hasBindingTokens, configToExpression, expressionToConfig, resolveTemplateString, useLiveChartBindingContext } from "@/lib/data-binding"
import { decorationFileRegistry } from "@/lib/stores/decoration-file-registry"
import { isMulticolorSvg, extractSvgColors, replaceSvgColor } from "@/lib/elements/elements-registry"
import { IconifySearchTab } from "./IconifySearchTab"
import { PexelsImageTab } from "./PexelsImageTab"
import { AddImageButton, type AddImageResult } from "@/components/shared/add-image-modal"
import { compressImage } from "@/lib/image-utils"
import { useIsModernPanel, MODERN_PANEL_UI } from "@/components/editor/modern-panel-context"
import { cn } from "@/lib/utils"
import { useShallow } from "zustand/react/shallow"

// ═══════════════════════════════════════════════════════
// Shape definitions for the picker
// ═══════════════════════════════════════════════════════

const CustomPathIcon = (props: any) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" {...props}>
    <circle cx="5" cy="5" r="2.5" />
    <path d="M7.5 5 H17 V12 H7 V19 H16.5" />
    <circle cx="19" cy="19" r="2.5" />
  </svg>
)

const CustomBSplineIcon = (props: any) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
    <path d="M3 18 C6 18, 7 4, 12 4 S18 18, 21 18" />
    <circle cx="3" cy="18" r="1.5" fill="currentColor" />
    <circle cx="12" cy="4" r="1.5" fill="currentColor" />
    <circle cx="21" cy="18" r="1.5" fill="currentColor" />
  </svg>
)

const CustomPolygonIcon = (props: any) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
    <path d="M12 4 L19 10 L16 19 L8 19 L5 10 Z" />
    <circle cx="12" cy="4" r="1.5" fill="currentColor" />
    <circle cx="19" cy="10" r="1.5" fill="currentColor" />
    <circle cx="16" cy="19" r="1.5" fill="currentColor" />
    <circle cx="8" cy="19" r="1.5" fill="currentColor" />
    <circle cx="5" cy="10" r="1.5" fill="currentColor" />
  </svg>
)

export const SHAPE_GROUPS: Array<{ label: string; shapes: { type: DecorationShapeType | 'select' | 'marquee-select'; label: string; icon: React.ElementType }[] }> = [
  {
    label: 'Tools',
    shapes: [
      { type: 'select', label: 'Select', icon: MousePointer2 },
      { type: 'marquee-select', label: 'Marquee', icon: SquareDashedMousePointer },
      { type: 'freehand' as DecorationShapeType, label: 'Draw', icon: Pencil },
    ]
  },
  {
    label: 'Lines',
    shapes: [
      { type: 'line' as DecorationShapeType, label: 'Line', icon: Minus },
      { type: 'arrow' as DecorationShapeType, label: 'Arrow', icon: ArrowRight },
      { type: 'double-arrow' as DecorationShapeType, label: 'Double', icon: ArrowRightLeft },
      { type: 'connected-lines' as DecorationShapeType, label: 'Path', icon: CustomPathIcon },
      { type: 'bezier-line' as DecorationShapeType, label: 'Curve', icon: Spline },
      { type: 'bspline-curve' as DecorationShapeType, label: 'BSpline', icon: CustomBSplineIcon },
    ]
  },
  {
    label: 'Shapes',
    shapes: [
      { type: 'rectangle' as DecorationShapeType, label: 'Rectangle', icon: Square },
      { type: 'circle' as DecorationShapeType, label: 'Circle', icon: CircleIcon },
      { type: 'triangle' as DecorationShapeType, label: 'Triangle', icon: Triangle },
      { type: 'star' as DecorationShapeType, label: 'Star', icon: Star },
      { type: 'polygon' as DecorationShapeType, label: 'Polygon', icon: CustomPolygonIcon },
      { type: 'hexagon' as DecorationShapeType, label: 'Hexagon', icon: Hexagon },
      { type: 'pentagon' as DecorationShapeType, label: 'Pentagon', icon: Pentagon },
      { type: 'diamond-shape' as DecorationShapeType, label: 'Diamond', icon: Diamond },
      { type: 'heart' as DecorationShapeType, label: 'Heart', icon: Heart },
      { type: 'cloud' as DecorationShapeType, label: 'Cloud', icon: Cloud },
      { type: 'cloud-line' as DecorationShapeType, label: 'Cloud Path', icon: CloudLightning },
      { type: 'text-callout' as DecorationShapeType, label: 'Callout', icon: MessageSquare },
    ]
  },
]

// Section element types (for icon lookup)
const SECTION_TYPES: Record<string, { label: string; icon: React.ElementType }> = {
  'textbox': { label: 'Textbox', icon: Type },
  'textbox-auto': { label: 'Auto Textbox', icon: Type },
  'deco-image': { label: 'Image', icon: ImageIcon },
  'deco-svg': { label: 'SVG', icon: FileCode },
}

// ═══════════════════════════════════════════════════════
// Shape List Item (shared between tabs)
// ═══════════════════════════════════════════════════════

function ShapeListItem({ shape, isSelected, onSelect, onUpdate, onRemove, onDuplicate, onDuplicateIncrementRank, onToggleLock, onBringFront, onSendBack, onBringForward, onSendBackward, onSetLayer }: {
  shape: any
  isSelected: boolean
  onSelect: () => void
  onUpdate: (updates: any) => void
  onRemove: () => void
  onDuplicate: () => void
  onDuplicateIncrementRank: () => void
  onToggleLock: () => void
  onBringFront: () => void
  onSendBack: () => void
  onBringForward: () => void
  onSendBackward: () => void
  onSetLayer: (layer: DecorationLayer) => void
}) {
  const liveBindingContext = useLiveChartBindingContext()
  const activeMode = useDecorationStore((s) => s.activeMode)
  const isCustomFormat = activeMode === 'custom-format'
  const currentLayer = getShapeLayer(shape)
  const layerBadgeLabel: Record<DecorationLayer, string> = {
    'front': 'Front',
    'behind-title': activeMode === 'chart' ? 'Behind Title' : 'Behind Title & Text',
    'behind-labels': 'Behind Labels',
    'behind-chart': 'Behind Chart',
  }
  const isTextbox = shape.type === 'textbox' || shape.type === 'textbox-auto'
  const isImage = shape.type === 'deco-image'
  const isCallout = shape.type === 'text-callout'
  const isSvg = shape.type === 'deco-svg'
  const isNumber = shape.type.startsWith('num-')
  const isSection = isTextbox || isImage || isSvg
  const useBorderLabels = isTextbox || isNumber || isImage
  const hasColorBinding = Boolean(shape.fillColorBinding || shape.strokeColorBinding || shape.textColorBinding)
  const isTextBound = (isTextbox || isCallout) && hasBindingTokens(shape.text)
  const hasActiveBinding = isImage
    ? Boolean(shape.imageBinding)
    : (isTextbox || isCallout)
    ? (isTextBound || hasColorBinding)
    : Boolean(hasColorBinding || shape.progressBinding || shape.iconBinding)

  const handleUnbindText = () => {
    const raw = shape.text || ''
    const detached = hasBindingTokens(raw) ? resolveTemplateString(raw, liveBindingContext).text : raw
    onUpdate({ text: detached })
  }

  const sectionInfo = SECTION_TYPES[shape.type]
  const ShapeIcon = sectionInfo?.icon || SHAPE_GROUPS.flatMap(g => g.shapes).find(s => s.type === shape.type)?.icon || Square

  return (
    <Card
      className={`transition-all cursor-pointer ${isSelected
        ? 'ring-2 ring-blue-500 border-blue-300 shadow-md'
        : 'border-gray-100 hover:border-gray-200 hover:shadow-sm'
        }`}
      onClick={onSelect}
    >
      {/* Header */}
      <div className="flex items-center gap-2 px-3 py-2">
        <div className="w-4 h-4 rounded-sm border flex items-center justify-center" style={{
          backgroundColor: isSection ? undefined : (shape.fillColor !== 'transparent' ? shape.fillColor : undefined),
          borderColor: isSection ? '#94a3b8' : shape.strokeColor,
          backgroundImage: isImage && shape.imageUrl ? `url(${shape.imageUrl})` : undefined,
          backgroundPosition: isImage && shape.imageUrl ? 'center' : undefined,
          backgroundSize: isImage && shape.imageUrl ? 'cover' : undefined,
        }}>
          <ShapeIcon className="w-2.5 h-2.5 text-white mix-blend-difference" />
        </div>
        <span className="text-xs font-medium flex-1 truncate capitalize flex items-center gap-1">
          <span className="truncate">
            {sectionInfo?.label || shape.type.replace(/-/g, ' ')}
            {isTextbox && shape.text ? `: ${shape.text.slice(0, 15)}${shape.text.length > 15 ? '…' : ''}` : ''}
          </span>
          {hasActiveBinding && (
            <span
              className="inline-flex items-center px-1 py-0.5 rounded bg-blue-50 text-blue-600 border border-blue-200/80 shrink-0"
              title="Bound to dynamic chart data"
            >
              <Database className="w-2.5 h-2.5" />
            </span>
          )}
          {currentLayer !== 'front' && (
            <span
              className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200/80 text-[9px] font-medium normal-case shrink-0"
              title={`Layer: ${layerBadgeLabel[currentLayer]}`}
            >
              {currentLayer === 'behind-title' ? 'Behind Title' : layerBadgeLabel[currentLayer]}
            </span>
          )}
        </span>
        <div className="flex items-center gap-0.5">
          <Button variant="ghost" size="sm" className="h-5 w-5 p-0" onClick={(e) => { e.stopPropagation(); onUpdate({ visible: !shape.visible }) }}>
            {shape.visible ? <Eye className="h-3 w-3 text-slate-400" /> : <EyeOff className="h-3 w-3 text-slate-300" />}
          </Button>
          <Button variant="ghost" size="sm" className="h-5 w-5 p-0" onClick={(e) => { e.stopPropagation(); onRemove() }}>
            <Trash2 className="h-3 w-3 text-red-400" />
          </Button>
        </div>
      </div>

      {/* Expanded editor */}
      {isSelected && (
        <CardContent className="space-y-5 pt-1 pb-4 border-t border-slate-100" onClick={(e) => e.stopPropagation()}>
          {/* Quick actions */}
          <div className="grid grid-cols-3 gap-1.5 pt-2">
            <Button
              variant="outline"
              size="sm"
              className="h-8 p-0 flex items-center justify-center hover:bg-slate-50"
              onClick={onDuplicate}
              title="Duplicate"
            >
              <Copy className="h-3.5 w-3.5 text-slate-700" />
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 p-0 flex items-center justify-center hover:bg-slate-50"
              onClick={onToggleLock}
              title={shape.locked ? 'Unlock' : 'Lock'}
            >
              {shape.locked ? (
                <Lock className="h-3.5 w-3.5 text-amber-600" />
              ) : (
                <Unlock className="h-3.5 w-3.5 text-slate-700" />
              )}
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  className={cn(
                    "h-8 px-2 flex items-center justify-center gap-1 text-[11px] font-medium hover:bg-slate-50",
                    currentLayer !== 'front' && "border-blue-200 bg-blue-50/70 text-blue-700 hover:bg-blue-100/70"
                  )}
                  title="Layer"
                >
                  <Layers className="h-3.5 w-3.5" />
                  <span>Layer</span>
                  <ChevronDown className="h-3 w-3 opacity-70" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48 rounded-xl z-[9999]">
                <DropdownMenuLabel className="text-[10px] uppercase tracking-wider text-slate-400 py-1">
                  Order
                </DropdownMenuLabel>
                <DropdownMenuItem onClick={onBringFront}>
                  <ArrowUpToLine className="h-3.5 w-3.5 mr-2" /> Bring to Front
                </DropdownMenuItem>
                <DropdownMenuItem onClick={onBringForward}>
                  <ArrowUp className="h-3.5 w-3.5 mr-2" /> Bring Forward
                </DropdownMenuItem>
                <DropdownMenuItem onClick={onSendBackward}>
                  <ArrowDown className="h-3.5 w-3.5 mr-2" /> Send Backward
                </DropdownMenuItem>
                <DropdownMenuItem onClick={onSendBack}>
                  <ArrowDownToLine className="h-3.5 w-3.5 mr-2" /> Send to Back
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuLabel className="text-[10px] uppercase tracking-wider text-slate-400 py-1">
                  Layer
                </DropdownMenuLabel>
                {(['front', 'behind-title', 'behind-labels', 'behind-chart'] as DecorationLayer[]).map((layerVal) => (
                  <DropdownMenuItem
                    key={layerVal}
                    onClick={() => onSetLayer(layerVal)}
                    className="flex items-center justify-between"
                  >
                    <span>{layerVal === 'front' ? 'Above Everything' : layerBadgeLabel[layerVal]}</span>
                    {currentLayer === layerVal && <Check className="h-3.5 w-3.5 text-blue-600 ml-2" />}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          {hasActiveBinding && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full h-7 text-[11px] gap-1.5 text-blue-700 border-blue-200 bg-blue-50/60 hover:bg-blue-100/70"
              onClick={onDuplicateIncrementRank}
              title="Duplicate this bound element and advance its rank/index by +1"
            >
              <CopyPlus className="h-3.5 w-3.5" />
              Duplicate &amp; Next Rank (+1)
            </Button>
          )}

          {/* ── Textbox-specific controls ────────────── */}
          {isTextbox && (
            <>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <Label className="text-[10px] uppercase text-slate-400 font-bold tracking-wider">Text Content</Label>
                  <DataBindingPopover
                    theme={isCustomFormat ? "dark" : "light"}
                    blueprintMode={isCustomFormat}
                    mode="token"
                    allowAppend={Boolean(shape.text?.trim())}
                    targetKind="text"
                    initialConfig={expressionToConfig(shape.text || '')}
                    isBound={hasBindingTokens(shape.text)}
                    initialMissingBehavior={shape.missingBehavior}
                    triggerLabel="Bind Data"
                    side={isCustomFormat ? "left" : "right"}
                    align="center"
                    triggerClassName="h-6 px-2 text-[10px] border border-blue-200/80"
                    onApply={({ expression, missingBehavior, action }) => {
                      const base = shape.text || ''
                      onUpdate({
                        text: action === 'append' && base.trim() ? `${base} ${expression}` : expression,
                        missingBehavior,
                      })
                    }}
                    onClear={handleUnbindText}
                  />
                </div>
                {isTextBound ? (
                  <div className="rounded-md border border-blue-200 bg-blue-50/70 p-2 space-y-1.5">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-blue-700">
                        <Lock className="w-3 h-3 shrink-0" />
                        Locked by Data Binding
                      </span>
                      <button
                        type="button"
                        onClick={handleUnbindText}
                        className="text-[10px] font-medium text-red-600 hover:text-red-700 hover:underline"
                      >
                        Unbind to edit
                      </button>
                    </div>
                    <code className="block font-mono text-[10px] text-blue-800 bg-white/80 border border-blue-200/70 rounded px-1.5 py-1 truncate" title={shape.text}>
                      {shape.text}
                    </code>
                  </div>
                ) : (
                  <Textarea
                    value={shape.text || ''}
                    onChange={e => onUpdate({ text: e.target.value })}
                    placeholder="Enter text..."
                    className="min-h-[60px] text-xs resize-none"
                    rows={3}
                  />
                )}
              </div>
              <FontSettingSection
                idPrefix="deco-textbox"
                value={{
                  family: shape.fontFamily,
                  size: shape.fontSize,
                  weight: shape.fontWeight || 'normal',
                  style: shape.fontStyle,
                  color: shape.textColor,
                  underline: (shape.textDecoration || '').includes('underline'),
                  strikethrough: (shape.textDecoration || '').includes('line-through'),
                  textTransform: shape.textTransform,
                  letterSpacing: shape.letterSpacing,
                }}
                defaultFamily="Arial"
                defaultSize={14}
                defaultWeight="400"
                defaultColor="#1e293b"
                showSize={shape.type === 'textbox'}
                weightOutputFormat="named"
                sizeMin={6}
                sizeMax={120}
                onChange={(patch) => {
                  const updates: Record<string, any> = {}
                  if (patch.family !== undefined) updates.fontFamily = patch.family
                  if (patch.size !== undefined) updates.fontSize = patch.size
                  if (patch.weight !== undefined) updates.fontWeight = patch.weight
                  if (patch.style !== undefined) updates.fontStyle = patch.style
                  if (patch.textTransform !== undefined) updates.textTransform = patch.textTransform
                  if (patch.letterSpacing !== undefined) updates.letterSpacing = patch.letterSpacing
                  if (patch.color !== undefined) updates.textColor = patch.color
                  if (patch.underline !== undefined || patch.strikethrough !== undefined) {
                    const nextU = patch.underline !== undefined ? patch.underline : (shape.textDecoration || '').includes('underline')
                    const nextS = patch.strikethrough !== undefined ? patch.strikethrough : (shape.textDecoration || '').includes('line-through')
                    const parts: string[] = []
                    if (nextU) parts.push('underline')
                    if (nextS) parts.push('line-through')
                    updates.textDecoration = parts.length > 0 ? parts.join(' ') : 'none'
                  }
                  onUpdate(updates)
                }}
              />
              <div className="flex flex-wrap items-center gap-3">
                <div>
                  <Label className="text-[10px] text-slate-500 block mb-1">Alignment</Label>
                  <div className="inline-flex gap-1">
                    <Button variant={shape.textAlign === 'left' || !shape.textAlign ? 'default' : 'outline'} size="sm" className="h-8 w-8 p-0"
                      onClick={() => onUpdate({ textAlign: 'left' })}>
                      <AlignLeft className="h-3.5 w-3.5" />
                    </Button>
                    <Button variant={shape.textAlign === 'center' ? 'default' : 'outline'} size="sm" className="h-8 w-8 p-0"
                      onClick={() => onUpdate({ textAlign: 'center' })}>
                      <AlignCenter className="h-3.5 w-3.5" />
                    </Button>
                    <Button variant={shape.textAlign === 'right' ? 'default' : 'outline'} size="sm" className="h-8 w-8 p-0"
                      onClick={() => onUpdate({ textAlign: 'right' })}>
                      <AlignRight className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
                <div className="flex-1 min-w-[110px]">
                  <div className="flex justify-between mb-1">
                    <Label className="text-[10px] text-slate-500">Line Height</Label>
                    <span className="text-[10px] text-slate-400">{shape.lineHeight || 1.4}</span>
                  </div>
                  <Slider value={[Math.round((shape.lineHeight || 1.4) * 10)]} onValueChange={([v]) => onUpdate({ lineHeight: v / 10 })} min={8} max={30} />
                </div>
              </div>
            </>
          )}

          {/* ── Image-specific controls ──────────────── */}
          {isImage && (
            <ImagePropertyEditor shape={shape} onUpdate={onUpdate} />
          )}

          {/* ── SVG-specific controls (Canva Elements & Iconify) ── */}
          {isSvg && (() => {
            const colors = extractSvgColors(shape.svgContent)
            return (
              <div className="space-y-3">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-[10px] uppercase text-slate-400 font-bold tracking-wider block">
                      Graphic Colors ({colors.length})
                    </Label>
                    {shape.originalSvg && (
                      <button
                        type="button"
                        onClick={() => onUpdate({ svgContent: shape.originalSvg, fillColor: 'original', strokeColor: 'original' })}
                        className="text-[10px] text-indigo-600 hover:text-indigo-800 font-medium"
                      >
                        Reset to Original
                      </button>
                    )}
                  </div>

                  {/* Compact color boxes */}
                  <div className="flex flex-wrap items-center gap-2">
                    {colors.map((color, idx) => {
                      const displayColor = color.startsWith('#')
                        ? color
                        : (shape.fillColor && shape.fillColor.startsWith('#') ? shape.fillColor : '#0F172A')
                      const pickerValue = /^#[0-9a-f]{3}$/i.test(displayColor)
                        ? `#${displayColor[1]}${displayColor[1]}${displayColor[2]}${displayColor[2]}${displayColor[3]}${displayColor[3]}`
                        : /^#[0-9a-f]{6}$/i.test(displayColor)
                        ? displayColor
                        : '#0F172A'
                      return (
                        <div
                          key={idx}
                          className="relative h-7 w-7 shrink-0"
                          title={color === 'currentColor' ? displayColor : color}
                        >
                          <Input
                            type="color"
                            value={pickerValue}
                            onChange={e => {
                              const newColor = e.target.value
                              const newSvg = replaceSvgColor(shape.svgContent || '', color, newColor)
                              onUpdate({ svgContent: newSvg, fillColor: newColor, strokeColor: newColor })
                            }}
                            className="h-7 w-7 p-0 border opacity-0 absolute inset-0 z-10 cursor-pointer"
                          />
                          <div
                            className="h-7 w-7 rounded-md border border-slate-300 shadow-2xs hover:scale-105 transition-transform"
                            style={{ backgroundColor: displayColor }}
                          />
                        </div>
                      )
                    })}
                  </div>
                </div>
              <div>
                <div className="flex justify-between mb-1.5">
                  <Label className="text-[10px] text-slate-500">Opacity</Label>
                  <span className="text-[10px] text-slate-400">{shape.fillOpacity ?? 100}%</span>
                </div>
                <Slider
                  value={[shape.fillOpacity ?? 100]}
                  onValueChange={([v]) => onUpdate({ fillOpacity: v })}
                  min={10}
                  max={100}
                />
              </div>
              <details className="text-[10px] text-slate-400">
                <summary className="cursor-pointer hover:text-slate-600 font-medium select-none mb-1">
                  Advanced: View / Edit SVG Code
                </summary>
                <Textarea
                  value={shape.svgContent || ''}
                  onChange={e => onUpdate({ svgContent: e.target.value })}
                  placeholder="<svg>...</svg>"
                  className="min-h-[80px] text-xs font-mono resize-none mt-1"
                  rows={4}
                />
              </details>
            </div>
          )})()}

          {/* Style (for shapes that have fill/stroke) */}
          {!isImage && !isSvg && !shape.type.startsWith('emoji-') && !['exclamation', 'question', 'pushpin'].includes(shape.type) && (
            <div>
              <Label className="text-[10px] uppercase text-slate-400 font-bold tracking-wider block mb-2">Style</Label>
              <div className="grid grid-cols-2 gap-3">
                {!['freehand', 'line', 'arrow', 'double-arrow', 'connected-lines', 'bezier-line', 'bspline-curve', 'cloud-line'].includes(shape.type) && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-1">
                      <Label className="text-[10px] text-slate-500">{isNumber ? 'Color' : 'Fill'}</Label>
                      <DataBindingPopover
                        theme={isCustomFormat ? "dark" : "light"}
                        blueprintMode={isCustomFormat}
                        mode="config"
                        targetKind="color"
                        initialConfig={shape.fillColorBinding}
                        initialMissingBehavior={shape.missingBehavior}
                        isBound={Boolean(shape.fillColorBinding)}
                        side={isCustomFormat ? "left" : "right"}
                        align="center"
                        title="Bind fill color to chart data"
                        triggerClassName="h-5 w-5 p-0 rounded"
                        onApply={({ config, missingBehavior }) => onUpdate({ fillColorBinding: config, missingBehavior })}
                        onClear={() => onUpdate({ fillColorBinding: undefined })}
                      />
                    </div>
                    {shape.fillColorBinding && (
                      <div className="flex items-center justify-between gap-1 px-1.5 py-0.5 rounded bg-blue-50 border border-blue-200 text-[9px] font-mono text-blue-700">
                        <span className="truncate">{configToExpression(shape.fillColorBinding)}</span>
                        <button type="button" onClick={() => onUpdate({ fillColorBinding: undefined })} className="text-blue-400 hover:text-red-500 shrink-0"><X className="w-2.5 h-2.5" /></button>
                      </div>
                    )}
                    <div className="relative flex items-center gap-2">
                      <Input type="color" value={shape.fillColor.startsWith('#') ? shape.fillColor : '#3b82f6'} onChange={e => onUpdate({ fillColor: e.target.value })} className="h-8 w-8 p-0 border opacity-0 absolute z-10 cursor-pointer" />
                      <div className="h-8 w-8 rounded border border-slate-200 flex-shrink-0" style={{ backgroundColor: shape.fillColor.startsWith('#') ? shape.fillColor : '#3b82f6' }} />
                      <span className="text-[9px] text-slate-400 font-mono uppercase truncate">{shape.fillColor}</span>
                    </div>
                  </div>
                )}
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-1">
                    <Label className="text-[10px] text-slate-500">{useBorderLabels ? 'Border Color' : 'Stroke'}</Label>
                    <DataBindingPopover
                      theme={isCustomFormat ? "dark" : "light"}
                      blueprintMode={isCustomFormat}
                      mode="config"
                      targetKind="color"
                      initialConfig={shape.strokeColorBinding}
                      initialMissingBehavior={shape.missingBehavior}
                      isBound={Boolean(shape.strokeColorBinding)}
                      side={isCustomFormat ? "left" : "right"}
                      align="center"
                      title="Bind border/stroke color to chart data"
                      triggerClassName="h-5 w-5 p-0 rounded"
                      onApply={({ config, missingBehavior }) => onUpdate({ strokeColorBinding: config, missingBehavior })}
                      onClear={() => onUpdate({ strokeColorBinding: undefined })}
                    />
                  </div>
                  {shape.strokeColorBinding && (
                    <div className="flex items-center justify-between gap-1 px-1.5 py-0.5 rounded bg-blue-50 border border-blue-200 text-[9px] font-mono text-blue-700">
                      <span className="truncate">{configToExpression(shape.strokeColorBinding)}</span>
                      <button type="button" onClick={() => onUpdate({ strokeColorBinding: undefined })} className="text-blue-400 hover:text-red-500 shrink-0"><X className="w-2.5 h-2.5" /></button>
                    </div>
                  )}
                  <div className="relative flex items-center gap-2">
                    <Input type="color" value={shape.strokeColor.startsWith('#') ? shape.strokeColor : '#1e40af'} onChange={e => onUpdate({ strokeColor: e.target.value })} className="h-8 w-8 p-0 border opacity-0 absolute z-10 cursor-pointer" />
                    <div className="h-8 w-8 rounded border border-slate-200 flex-shrink-0" style={{ backgroundColor: shape.strokeColor.startsWith('#') ? shape.strokeColor : '#1e40af' }} />
                    <span className="text-[9px] text-slate-400 font-mono uppercase truncate">{shape.strokeColor}</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Fill Opacity */}
          {!['freehand', 'line', 'arrow', 'double-arrow', 'connected-lines', 'bezier-line', 'bspline-curve', 'cloud-line'].includes(shape.type) && !isImage && !isSvg && !shape.type.startsWith('emoji-') && !['exclamation', 'question', 'pushpin'].includes(shape.type) && (
            <div>
              <div className="flex justify-between mb-1.5">
                <Label className="text-[10px] text-slate-500">{isTextbox ? 'Background Opacity' : isNumber ? 'Opacity' : 'Fill Opacity'}</Label>
                <span className="text-[10px] text-slate-400">{shape.fillOpacity}%</span>
              </div>
              <Slider value={[shape.fillOpacity]} onValueChange={([v]) => onUpdate({ fillOpacity: v })} min={0} max={100} />
            </div>
          )}

          {/* Stroke/Border Width & Style */}
          {!isSvg && !isImage && !shape.type.startsWith('emoji-') && !['exclamation', 'question', 'pushpin'].includes(shape.type) && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label className="text-[10px] text-slate-500 block mb-1.5">{useBorderLabels ? 'Border Width' : 'Stroke Width'}</Label>
                  <Input
                    type="number"
                    min="0" max="100"
                    className="h-8 text-xs bg-white"
                    value={shape.strokeWidth}
                    onChange={(e) => onUpdate({ strokeWidth: Math.max(0, parseFloat(e.target.value) || 0) })}
                  />
                </div>
                <div>
                  <Label className="text-[10px] text-slate-500 block mb-1.5">{useBorderLabels ? 'Border Style' : 'Stroke Style'}</Label>
                  <Select value={shape.strokeStyle} onValueChange={(v: any) => onUpdate({ strokeStyle: v, strokeDashPattern: undefined })}>
                    <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="solid" className="text-xs">Solid</SelectItem>
                      <SelectItem value="dashed" className="text-xs">Dashed</SelectItem>
                      <SelectItem value="dotted" className="text-xs">Dotted</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {shape.strokeStyle !== 'solid' && (() => {
                const isDotted = shape.strokeStyle === 'dotted';
                const currentPattern = shape.strokeDashPattern || (isDotted ? '0,8' : '8,6');
                const dashParts = currentPattern.split(',');
                const dashLen = dashParts[0] || (isDotted ? '0' : '8');
                const gapLen = dashParts[1] || (isDotted ? '8' : '6');

                return (
                  <div className="flex items-center gap-3 overflow-hidden animate-in fade-in duration-300">
                    {!isDotted && (
                      <div className="flex-1 space-y-1.5">
                        <Label className="text-[10px] text-slate-500 whitespace-nowrap">Dash Length</Label>
                        <Input
                          type="number"
                          min="1" max="100"
                          className="h-6 text-[10px]"
                          value={dashLen}
                          onChange={(e) => onUpdate({ strokeDashPattern: `${e.target.value},${gapLen}` })}
                        />
                      </div>
                    )}
                    <div className="flex-1 space-y-1.5">
                      <Label className="text-[10px] text-slate-500 whitespace-nowrap">Gap Length</Label>
                      <Input
                        type="number"
                        min="1" max="100"
                        className="h-6 text-[10px]"
                        value={gapLen}
                        onChange={(e) => onUpdate({ strokeDashPattern: `${isDotted ? '0' : dashLen},${e.target.value}` })}
                      />
                    </div>
                  </div>
                )
              })()}
            </div>
          )}

          {/* Text for text-callout */}
          {shape.type === 'text-callout' && (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <Label className="text-[10px] text-slate-500">Callout Text</Label>
                <DataBindingPopover
                  theme={isCustomFormat ? "dark" : "light"}
                  blueprintMode={isCustomFormat}
                  mode="token"
                  allowAppend={Boolean(shape.text?.trim())}
                  targetKind="text"
                  initialConfig={expressionToConfig(shape.text || '')}
                  isBound={hasBindingTokens(shape.text)}
                  initialMissingBehavior={shape.missingBehavior}
                  triggerLabel="Bind Data"
                  side={isCustomFormat ? "left" : "right"}
                  align="center"
                  triggerClassName="h-6 px-2 text-[10px] border border-blue-200/80"
                  onApply={({ expression, missingBehavior, action }) => {
                    const base = shape.text || ''
                    onUpdate({
                      text: action === 'append' && base.trim() ? `${base} ${expression}` : expression,
                      missingBehavior,
                    })
                  }}
                  onClear={handleUnbindText}
                />
              </div>
              {isTextBound ? (
                <div className="rounded-md border border-blue-200 bg-blue-50/70 p-2 space-y-1">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-blue-700">
                      <Lock className="w-3 h-3 shrink-0" />
                      Locked by Data Binding
                    </span>
                    <button
                      type="button"
                      onClick={handleUnbindText}
                      className="text-[10px] font-medium text-red-600 hover:text-red-700 hover:underline"
                    >
                      Unbind
                    </button>
                  </div>
                  <code className="block font-mono text-[10px] text-blue-800 bg-white/80 border border-blue-200/70 rounded px-1.5 py-0.5 truncate" title={shape.text}>
                    {shape.text}
                  </code>
                </div>
              ) : (
                <Input
                  value={shape.text || ''}
                  onChange={e => onUpdate({ text: e.target.value })}
                  placeholder="Enter text..."
                  className="h-8 text-xs"
                />
              )}
            </div>
          )}
        </CardContent>
      )}
    </Card>
  )
}


// ═══════════════════════════════════════════════════════
// Image Property Editor sub-component
// ═══════════════════════════════════════════════════════

function ImagePropertyEditor({ shape, onUpdate }: { shape: any, onUpdate: (u: any) => void }) {
  const isCustomFormat = useDecorationStore((s) => s.activeMode === 'custom-format')
  return (
    <>
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <Label className="text-[10px] uppercase text-slate-400 font-bold tracking-wider flex items-center gap-1">
            <Database className="h-3 w-3 text-blue-600" />
            Dynamic Image
          </Label>
          <DataBindingPopover
            theme={isCustomFormat ? "dark" : "light"}
            blueprintMode={isCustomFormat}
            mode="config"
            targetKind="image"
            initialConfig={shape.imageBinding}
            initialMissingBehavior={shape.missingBehavior}
            isBound={Boolean(shape.imageBinding)}
            triggerLabel={shape.imageBinding ? "Change" : "Bind Image"}
            side={isCustomFormat ? "left" : "right"}
            align="center"
            triggerClassName="h-6 px-2 text-[10px] border border-blue-200/80"
            onApply={({ config, missingBehavior }) => {
              onUpdate({ imageBinding: config, missingBehavior })
            }}
            onClear={() => {
              onUpdate({ imageBinding: undefined })
            }}
          />
        </div>
        {shape.imageBinding && (
          <div className="flex items-center justify-between gap-1.5 px-2 py-1 rounded-md bg-blue-50 border border-blue-200 text-[10px] font-mono text-blue-700">
            <span className="truncate">{configToExpression(shape.imageBinding)}</span>
            <button
              type="button"
              onClick={() => onUpdate({ imageBinding: undefined })}
              className="text-blue-400 hover:text-red-500 shrink-0"
              title="Unbind dynamic image"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        )}
      </div>
      <div>
        <Label className="text-[10px] text-slate-500">Image Fit</Label>
        <div className="flex gap-1 mt-1.5">
          {(['fill', 'cover', 'contain'] as const).map(fit => (
            <Button key={fit} size="sm" variant={shape.imageFit === fit ? 'default' : 'outline'}
              onClick={() => onUpdate({ imageFit: fit })} className="flex-1 text-[10px] h-8 capitalize">{fit}</Button>
          ))}
        </div>
      </div>
      {/* Border: Radius, Width, Color in the same line */}
      <div className="grid grid-cols-3 gap-2">
        <div>
          <Label className="text-[10px] text-slate-500 block mb-1 truncate" title="Border Radius">Radius</Label>
          <div className="relative">
            <Input
              type="number"
              min={0}
              max={100}
              value={shape.borderRadius ?? 0}
              onChange={e => onUpdate({ borderRadius: Math.max(0, parseInt(e.target.value) || 0) })}
              className="h-8 text-xs pr-4"
            />
            <span className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[9px] text-slate-400 pointer-events-none select-none">px</span>
          </div>
        </div>

        <div>
          <Label className="text-[10px] text-slate-500 block mb-1 truncate" title="Border Width">Width</Label>
          <div className="relative">
            <Input
              type="number"
              min={0}
              max={50}
              value={shape.strokeWidth ?? 0}
              onChange={e => onUpdate({ strokeWidth: Math.max(0, parseFloat(e.target.value) || 0) })}
              className="h-8 text-xs pr-4"
            />
            <span className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[9px] text-slate-400 pointer-events-none select-none">px</span>
          </div>
        </div>

        <div>
          <Label className="text-[10px] text-slate-500 block mb-1 truncate" title="Border Color">Color</Label>
          <div className="relative flex items-center h-8 rounded-md border border-slate-200 px-2 bg-white cursor-pointer hover:border-slate-300">
            <Input
              type="color"
              value={shape.strokeColor?.startsWith('#') ? shape.strokeColor : '#cbd5e1'}
              onChange={e => onUpdate({ strokeColor: e.target.value })}
              className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
            />
            <div
              className="h-4 w-4 rounded-sm border border-slate-300 mr-1.5 shrink-0"
              style={{ backgroundColor: shape.strokeColor?.startsWith('#') ? shape.strokeColor : '#cbd5e1' }}
            />
            <span className="text-[9px] text-slate-600 font-mono uppercase truncate">
              {shape.strokeColor || '#cbd5e1'}
            </span>
          </div>
        </div>
      </div>
      <div>
        <div className="flex justify-between mb-1.5">
          <Label className="text-[10px] text-slate-500">Opacity</Label>
          <span className="text-[10px] text-slate-400">{shape.fillOpacity}%</span>
        </div>
        <Slider value={[shape.fillOpacity]} onValueChange={([v]) => onUpdate({ fillOpacity: v })} min={0} max={100} />
      </div>
    </>
  )
}


// ═══════════════════════════════════════════════════════
// Panel Component
// ═══════════════════════════════════════════════════════

const GRAPHICS_ALLOWED_MODES: ("elements" | "emojis")[] = ["elements", "emojis"]
const SHAPE_ICON_ALLOWED_MODES: ("icons")[] = ["icons"]

export function DecorationsPanel({ hideTopBar = false }: { hideTopBar?: boolean } = {}) {
  const {
    shapes,
    selectedShapeId,
    selectedShapeIds,
    drawingMode,
    setSelectedShapeId,
    clearMultiSelect,
    setDrawingMode,
    updateShape,
    removeShape,
    clearShapes,
    addShape,
    duplicateShape,
    duplicateShapeIncrementRank,
    globalShapeSettings,
    setGlobalShapeSettings,
    toggleLock,
    bringToFront,
    sendToBack,
    bringForward,
    sendBackward,
    setShapeLayer,
    canUndo,
    canRedo,
    undoShapeAction,
    redoShapeAction
  } = useDecorationStore(useShallow((s) => ({ shapes: s.shapes, selectedShapeId: s.selectedShapeId, selectedShapeIds: s.selectedShapeIds, drawingMode: s.drawingMode, setSelectedShapeId: s.setSelectedShapeId, clearMultiSelect: s.clearMultiSelect, setDrawingMode: s.setDrawingMode, updateShape: s.updateShape, removeShape: s.removeShape, clearShapes: s.clearShapes, addShape: s.addShape, duplicateShape: s.duplicateShape, duplicateShapeIncrementRank: s.duplicateShapeIncrementRank, globalShapeSettings: s.globalShapeSettings, setGlobalShapeSettings: s.setGlobalShapeSettings, toggleLock: s.toggleLock, bringToFront: s.bringToFront, sendToBack: s.sendToBack, bringForward: s.bringForward, sendBackward: s.sendBackward, setShapeLayer: s.setShapeLayer, canUndo: s.canUndo, canRedo: s.canRedo, undoShapeAction: s.undoShapeAction, redoShapeAction: s.redoShapeAction })))

  const isModern = useIsModernPanel()
  const [isPickerOpen, setIsPickerOpen] = useState(true)
  const [isSettingsOpen, setIsSettingsOpen] = useState(true)
  const [showClearConfirm, setShowClearConfirm] = useState(false)
  const [svgCode, setSvgCode] = useState('')
  const svgFileRef = useRef<HTMLInputElement>(null)
  const [activeTab, setActiveTab] = useState<'graphics' | 'shapes' | 'section' | 'images'>('graphics')
  const [shapesSubTab, setShapesSubTab] = useState<'basic' | 'advanced'>('basic')
  const elementsListRef = useRef<HTMLDivElement>(null)
  const shapesListRef = useRef<HTMLDivElement>(null)
  const sectionListRef = useRef<HTMLDivElement>(null)
  const imagesListRef = useRef<HTMLDivElement>(null)



  const handleAddQuickText = (preset: 'heading' | 'subheading' | 'body') => {
    const fontSize = preset === 'heading' ? 24 : preset === 'subheading' ? 18 : 13
    const text = preset === 'heading' ? 'Add Heading' : preset === 'subheading' ? 'Add Subheading' : 'Add body text'
    const isCustomFormat = useDecorationStore.getState().activeMode === 'custom-format'
    const newId = addShape({
      type: 'textbox-auto',
      x: 100,
      y: 100,
      width: preset === 'heading' ? 200 : preset === 'subheading' ? 160 : 120,
      height: fontSize * 1.4 + 8,
      rotation: 0,
      fillColor: 'transparent',
      fillOpacity: 100,
      strokeColor: 'transparent',
      strokeWidth: 0,
      strokeStyle: 'solid',
      visible: true,
      locked: false,
      zIndex: shapes.length + 1,
      text,
      fontSize,
      fontFamily: "'Inter', sans-serif",
      textColor: isCustomFormat ? '#f8fafc' : '#0F172A',
      fontWeight: preset === 'heading' ? 'bold' : preset === 'subheading' ? '600' : 'normal',
      autoSize: true,
    })
    setSelectedShapeId(newId)
    setDrawingMode(null)
  }

  const handleScrollToHistory = () => {
    const targetRef = activeTab === 'graphics' ? elementsListRef : activeTab === 'shapes' ? shapesListRef : activeTab === 'images' ? imagesListRef : sectionListRef
    if (targetRef.current) {
      targetRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' })
      targetRef.current.focus()
    }
  }

  const selectedShape = shapes.find(s => s.id === selectedShapeId)

  // Separate shapes vs section elements
  const SECTION_TYPE_LIST = ['textbox', 'textbox-auto', 'deco-image', 'deco-svg']
  const shapeElements = shapes.filter(s => !SECTION_TYPE_LIST.includes(s.type))
  const sectionElements = shapes.filter(s => SECTION_TYPE_LIST.includes(s.type))
  const imageElements = shapes.filter(s => s.type === 'deco-image')
  const activeCount = activeTab === 'graphics'
    ? shapes.filter(s => s.type === 'deco-svg').length
    : activeTab === 'shapes'
    ? shapeElements.length
    : activeTab === 'images'
    ? imageElements.length
    : sectionElements.length

  const handleSelectTool = (type: DrawingMode | 'select') => {
    if (type === 'select') {
      setDrawingMode(null)
      return
    }
    if (drawingMode === type) {
      setDrawingMode(null)
    } else {
      setDrawingMode(type)
    }
  }

  // ── Section: Add Image directly ────────────────────
  const handleAddImageSelect = async (result: AddImageResult) => {
    let finalUrl = result.url.trim()
    if (!finalUrl) return

    if (result.source === 'file' && result.file) {
      try {
        finalUrl = await compressImage(result.file, 1200, 1200, 0.8, false, true)
        if (result.url.startsWith('blob:')) {
          try {
            URL.revokeObjectURL(result.url)
          } catch (_) {}
        }
      } catch (err) {
        console.error('Failed to compress decoration image:', err)
      }
      if (finalUrl.startsWith('blob:') && result.file) {
        decorationFileRegistry.set(finalUrl, result.file)
      }
    }

    let width = 150
    let height = 150
    if (result.dimensions?.width && result.dimensions?.height) {
      const aspect = result.dimensions.width / result.dimensions.height
      width = 200
      height = Math.round(width / aspect)
      if (height > 280) {
        height = 280
        width = Math.round(height * aspect)
      } else if (height < 70) {
        height = 70
        width = Math.round(height * aspect)
      }
    }

    const newShapeId = addShape({
      type: 'deco-image',
      x: 50, y: 50, width, height,
      rotation: 0, fillColor: 'transparent', fillOpacity: 100,
      strokeColor: '#cbd5e1', strokeWidth: 0, strokeStyle: 'solid',
      visible: true, locked: false, zIndex: shapes.length + 1,
      imageUrl: finalUrl,
      imageFit: 'contain', borderRadius: 0,
    })
    if (newShapeId) {
      setSelectedShapeId(newShapeId)
    }
  }

  // ── Section: Add SVG from file ─────────────────────
  const handleAddSvgFile = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = (e) => {
      const content = e.target?.result as string
      addShape({
        type: 'deco-svg',
        x: 50, y: 50, width: 150, height: 150,
        rotation: 0, fillColor: 'transparent', fillOpacity: 100,
        strokeColor: '#a5b4fc', strokeWidth: 1, strokeStyle: 'solid',
        visible: true, locked: false, zIndex: shapes.length + 1,
        svgContent: content,
      })
    }
    reader.readAsText(file)
    event.target.value = ''
  }

  const handleAddSvgCode = () => {
    if (!svgCode.trim()) return
    addShape({
      type: 'deco-svg',
      x: 50, y: 50, width: 150, height: 150,
      rotation: 0, fillColor: 'transparent', fillOpacity: 100,
      strokeColor: '#a5b4fc', strokeWidth: 1, strokeStyle: 'solid',
      visible: true, locked: false, zIndex: shapes.length + 1,
      svgContent: svgCode.trim(),
    })
    setSvgCode('')
  }

  const [showSectionClearConfirm, setShowSectionClearConfirm] = useState(false)
  const [showShapesClearConfirm, setShowShapesClearConfirm] = useState(false)

  const clearSectionElements = () => {
    const sectionShapes = shapes.filter(s => SECTION_TYPE_LIST.includes(s.type))
    sectionShapes.forEach(s => removeShape(s.id))
    setShowSectionClearConfirm(false)
  }

  const clearShapeElements = () => {
    const onlyShapes = shapes.filter(s => !SECTION_TYPE_LIST.includes(s.type))
    onlyShapes.forEach(s => removeShape(s.id))
    setShowShapesClearConfirm(false)
  }

  // Build list renderer for any set of shapes
  const renderElementList = (elements: typeof shapes, emptyIcon: React.ElementType, emptyText: string, listType?: 'section' | 'shapes' | 'elements') => {
    const EmptyIcon = emptyIcon
    const isSection = listType === 'section'
    const isShapes = listType === 'shapes'
    const showConfirm = isSection ? showSectionClearConfirm : isShapes ? showShapesClearConfirm : false
    const setShowConfirm = isSection ? setShowSectionClearConfirm : isShapes ? setShowShapesClearConfirm : () => { }
    const clearFn = isSection ? clearSectionElements : isShapes ? clearShapeElements : () => { }

    if (elements.length === 0 && !drawingMode) {
      return (
        <div className="text-center py-6 text-slate-400">
          <EmptyIcon className="h-8 w-8 mx-auto mb-2 opacity-30" />
          <p className="text-xs">{emptyText}</p>
        </div>
      )
    }
    if (elements.length === 0) return null
    return (
      <div className="space-y-2">
        <div className="flex justify-between items-center px-1 py-1">
          <span className="text-xs text-gray-400 font-medium">{elements.length} element{elements.length !== 1 ? 's' : ''}</span>
          <div className="flex gap-1.5 items-center">
            {!showConfirm && selectedShapeId && elements.find(s => s.id === selectedShapeId) && (
              <Button size="sm" variant="ghost" onClick={() => setSelectedShapeId(null)} className="text-xs text-gray-500 h-6 px-2">
                Deselect
              </Button>
            )}
            {listType && elements.length > 0 && (
              !showConfirm ? (
                <Button size="sm" variant="ghost" onClick={() => setShowConfirm(true)} className="text-xs text-red-400 h-6 px-2">
                  Clear All
                </Button>
              ) : (
                <div className="flex gap-1 items-center">
                  <span className="text-[10px] text-red-500">Sure?</span>
                  <Button size="sm" variant="destructive" onClick={clearFn} className="text-xs h-6 px-2">
                    Confirm
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setShowConfirm(false)} className="text-xs h-6 px-2">
                    Cancel
                  </Button>
                </div>
              )
            )}
          </div>
        </div>
        {[...elements]
          .sort((a, b) => (a.id === selectedShapeId ? -1 : b.id === selectedShapeId ? 1 : 0))
          .map(shape => (
            <ShapeListItem
              key={shape.id}
              shape={shape}
              isSelected={selectedShapeId === shape.id}
              onSelect={() => setSelectedShapeId(selectedShapeId === shape.id ? null : shape.id)}
              onUpdate={(updates) => updateShape(shape.id, updates)}
              onRemove={() => removeShape(shape.id)}
              onDuplicate={() => duplicateShape(shape.id)}
              onDuplicateIncrementRank={() => duplicateShapeIncrementRank(shape.id)}
              onToggleLock={() => toggleLock(shape.id)}
              onBringFront={() => bringToFront(shape.id)}
              onSendBack={() => sendToBack(shape.id)}
              onBringForward={() => bringForward(shape.id)}
              onSendBackward={() => sendBackward(shape.id)}
              onSetLayer={(layer) => setShapeLayer(shape.id, layer)}
            />
          ))
        }
      </div>
    )
  }

  return (
    <div className="space-y-2.5">
      {!hideTopBar && (
        <div className="flex w-full items-center justify-between pb-2 mb-1 border-b border-slate-100">
          <div className="flex items-center gap-1.5">
            <div className="flex items-center p-0.5 bg-slate-100/90 rounded-lg border border-slate-200/70">
              <Button
                variant="ghost"
                size="sm"
                className={`h-6.5 w-7 p-0 rounded-md transition-all cursor-pointer ${
                  drawingMode === null
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/50'
                }`}
                onClick={() => handleSelectTool('select')}
                title="Select Tool"
              >
                <MousePointer2 className="h-3.5 w-3.5" />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className={`h-6.5 w-7 p-0 rounded-md transition-all cursor-pointer ${
                  drawingMode === 'marquee-select'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/50'
                }`}
                onClick={() => handleSelectTool('marquee-select')}
                title="Marquee Select"
              >
                <SquareDashedMousePointer className="h-3.5 w-3.5" />
              </Button>
            </div>
            <button
              type="button"
              onClick={handleScrollToHistory}
              title="Scroll to canvas elements list"
              className="inline-flex items-center justify-center bg-slate-100 hover:bg-blue-100 text-slate-600 hover:text-blue-700 text-[11px] font-medium px-2 py-0.5 rounded-full min-w-[20px] h-[20px] transition-colors cursor-pointer"
            >
              {activeCount}
            </button>
          </div>
          <div className="flex gap-1 items-center">
            <Button
              variant="ghost"
              size="sm"
              className="h-7 w-7 p-0 rounded-lg hover:bg-slate-100 text-slate-500 disabled:opacity-30"
              disabled={!canUndo()}
              onClick={() => undoShapeAction()}
              title="Undo (Ctrl+Z)"
            >
              <Undo2 className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 w-7 p-0 rounded-lg hover:bg-slate-100 text-slate-500 disabled:opacity-30"
              disabled={!canRedo()}
              onClick={() => redoShapeAction()}
              title="Redo (Ctrl+Shift+Z)"
            >
              <Redo2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      )}
      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as 'graphics' | 'shapes' | 'section' | 'images')} className="w-full">
        <TabsList
          className={
            isModern
              ? cn("grid w-full grid-cols-4 gap-1 h-auto", MODERN_PANEL_UI.iconTabTrack)
              : "grid w-full grid-cols-4 gap-1.5 h-auto p-1 bg-slate-100/70 rounded-xl border border-slate-200/50"
          }
        >
          <TabsTrigger
            value="graphics"
            className={
              isModern
                ? "group flex flex-col items-center justify-center py-1.5 px-1 rounded-[6px] text-slate-500 hover:text-slate-900 data-[state=active]:bg-white data-[state=active]:text-indigo-700 data-[state=active]:shadow-sm transition-colors cursor-pointer"
                : "group flex flex-col items-center justify-center py-2 px-1 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-white/60 data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-2xs data-[state=active]:border data-[state=active]:border-slate-200/60 transition-all cursor-pointer"
            }
          >
            <Sparkles className={cn("h-4 w-4 mb-0.5 transition-colors", isModern ? "text-slate-400 group-hover:text-slate-600 group-data-[state=active]:text-indigo-600" : "mb-1 text-slate-400 group-hover:text-slate-600 group-data-[state=active]:text-indigo-600")} />
            <span className={cn("font-medium leading-none group-data-[state=active]:font-semibold", isModern ? "text-[10.5px]" : "text-[11px] tracking-tight")}>
              Graphics
            </span>
          </TabsTrigger>
          <TabsTrigger
            value="shapes"
            className={
              isModern
                ? "group flex flex-col items-center justify-center py-1.5 px-1 rounded-[6px] text-slate-500 hover:text-slate-900 data-[state=active]:bg-white data-[state=active]:text-indigo-700 data-[state=active]:shadow-sm transition-colors cursor-pointer"
                : "group flex flex-col items-center justify-center py-2 px-1 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-white/60 data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-2xs data-[state=active]:border data-[state=active]:border-slate-200/60 transition-all cursor-pointer"
            }
          >
            <Hexagon className={cn("h-4 w-4 mb-0.5 transition-colors", isModern ? "text-slate-400 group-hover:text-slate-600 group-data-[state=active]:text-indigo-600" : "mb-1 text-slate-400 group-hover:text-slate-600 group-data-[state=active]:text-violet-600")} />
            <span className={cn("font-medium leading-none group-data-[state=active]:font-semibold", isModern ? "text-[10.5px]" : "text-[11px] tracking-tight")}>
              Shapes
            </span>
          </TabsTrigger>
          <TabsTrigger
            value="section"
            className={
              isModern
                ? "group flex flex-col items-center justify-center py-1.5 px-1 rounded-[6px] text-slate-500 hover:text-slate-900 data-[state=active]:bg-white data-[state=active]:text-indigo-700 data-[state=active]:shadow-sm transition-colors cursor-pointer"
                : "group flex flex-col items-center justify-center py-2 px-1 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-white/60 data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-2xs data-[state=active]:border data-[state=active]:border-slate-200/60 transition-all cursor-pointer"
            }
          >
            <Type className={cn("h-4 w-4 mb-0.5 transition-colors", isModern ? "text-slate-400 group-hover:text-slate-600 group-data-[state=active]:text-indigo-600" : "mb-1 text-slate-400 group-hover:text-slate-600 group-data-[state=active]:text-blue-600")} />
            <span className={cn("font-medium leading-none group-data-[state=active]:font-semibold", isModern ? "text-[10.5px]" : "text-[11px] tracking-tight")}>
              Text
            </span>
          </TabsTrigger>
          <TabsTrigger
            value="images"
            className={
              isModern
                ? "group flex flex-col items-center justify-center py-1.5 px-1 rounded-[6px] text-slate-500 hover:text-slate-900 data-[state=active]:bg-white data-[state=active]:text-indigo-700 data-[state=active]:shadow-sm transition-colors cursor-pointer"
                : "group flex flex-col items-center justify-center py-2 px-1 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-white/60 data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-2xs data-[state=active]:border data-[state=active]:border-slate-200/60 transition-all cursor-pointer"
            }
          >
            <ImageIcon className={cn("h-4 w-4 mb-0.5 transition-colors", isModern ? "text-slate-400 group-hover:text-slate-600 group-data-[state=active]:text-indigo-600" : "mb-1 text-slate-400 group-hover:text-slate-600 group-data-[state=active]:text-emerald-600")} />
            <span className={cn("font-medium leading-none group-data-[state=active]:font-semibold", isModern ? "text-[10.5px]" : "text-[11px] tracking-tight")}>
              Image
            </span>
          </TabsTrigger>
        </TabsList>
        {/* ═══════════ GRAPHICS TAB (Elements + Emojis) ═══════════ */}
        <TabsContent value="graphics" className="mt-3">
          <IconifySearchTab
            renderElementList={renderElementList}
            elementsListRef={elementsListRef}
            allowedModes={GRAPHICS_ALLOWED_MODES}
            initialMode="elements"
          />
        </TabsContent>


        {/* ═══════════ SHAPES TAB ═══════════ */}
        <TabsContent value="shapes" className="space-y-3.5 mt-3">
          {/* Sub-tabs: Drawing vs All Icons & Shapes */}
          <div className={isModern ? cn("grid grid-cols-2 gap-1", MODERN_PANEL_UI.subSegTrack) : "grid grid-cols-2 gap-1 p-1 bg-slate-100/90 rounded-xl"}>
            <button
              type="button"
              onClick={() => setShapesSubTab('basic')}
              className={
                isModern
                  ? cn(
                      MODERN_PANEL_UI.subSegItemBase,
                      "flex items-center justify-center gap-1.5",
                      shapesSubTab === 'basic' && MODERN_PANEL_UI.subSegItemActive
                    )
                  : `flex items-center justify-center gap-1.5 py-1.5 text-xs rounded-lg transition-all cursor-pointer ${
                      shapesSubTab === 'basic'
                        ? 'bg-white text-slate-900 shadow-2xs font-semibold'
                        : 'text-slate-500 hover:text-slate-800 font-medium'
                    }`
              }
            >
              <Pencil className={cn("w-3.5 h-3.5 shrink-0", isModern ? (shapesSubTab === 'basic' ? "text-indigo-600" : "text-slate-400") : "text-blue-500")} />
              <span>Drawing</span>
            </button>
            <button
              type="button"
              onClick={() => setShapesSubTab('advanced')}
              className={
                isModern
                  ? cn(
                      MODERN_PANEL_UI.subSegItemBase,
                      "flex items-center justify-center gap-1.5",
                      shapesSubTab === 'advanced' && MODERN_PANEL_UI.subSegItemActive
                    )
                  : `flex items-center justify-center gap-1.5 py-1.5 text-xs rounded-lg transition-all cursor-pointer ${
                      shapesSubTab === 'advanced'
                        ? 'bg-white text-slate-900 shadow-2xs font-semibold'
                        : 'text-slate-500 hover:text-slate-800 font-medium'
                    }`
              }
            >
              <Globe className={cn("w-3.5 h-3.5 shrink-0", isModern ? (shapesSubTab === 'advanced' ? "text-indigo-600" : "text-slate-400") : "text-indigo-500")} />
              <span>All Icons & Shapes</span>
            </button>
          </div>

          {shapesSubTab === 'basic' ? (
            <>
              {/* Multiple Selection Actions */}
          {selectedShapeIds.length > 1 && (
            <div className="p-3 bg-amber-50/80 rounded-lg border border-amber-200">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-amber-700">{selectedShapeIds.length} objects selected</span>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" className="h-8 text-[10px] text-red-600 border-red-200 hover:bg-red-50 hover:text-red-700" onClick={() => { selectedShapeIds.forEach(id => removeShape(id)); clearMultiSelect(); }}>
                    <Trash2 className="w-3 h-3 mr-1" /> Delete
                  </Button>
                  <Button variant="outline" size="sm" className="h-8 text-[10px]" onClick={clearMultiSelect}>
                    Cancel
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* Global Settings */}
          {drawingMode && ['freehand', 'line', 'arrow', 'double-arrow', 'connected-lines', 'bezier-line', 'bspline-curve', 'cloud-line', 'rectangle', 'circle', 'triangle', 'star', 'polygon', 'hexagon', 'pentagon', 'diamond-shape', 'heart', 'cloud', 'text-callout', 'checkmark', 'crossmark', 'dot', 'pushpin', 'bullseye'].some(mode => drawingMode === mode || drawingMode.startsWith('num-') || drawingMode.startsWith('emoji-')) && (() => {
            const isLineDrawing = ['freehand', 'line', 'arrow', 'double-arrow', 'connected-lines', 'bezier-line', 'bspline-curve'].includes(drawingMode)

            return (
              <div
                className={
                  isModern
                    ? MODERN_PANEL_UI.card
                    : `relative overflow-hidden transition-all duration-300 border rounded-lg ${isSettingsOpen ? 'bg-blue-50/40 border-blue-200 shadow-sm' : 'bg-white border-slate-100 hover:border-slate-200'}`
                }
              >
                <button
                  type="button"
                  onClick={() => setIsSettingsOpen(!isSettingsOpen)}
                  className={
                    isModern
                      ? cn(MODERN_PANEL_UI.cardHeader, isSettingsOpen && MODERN_PANEL_UI.cardHeaderOpen)
                      : "w-full h-9 px-3 flex items-center justify-between group transition-colors"
                  }
                >
                  {isModern ? (
                    <>
                      <Pencil className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      <span className={cn(MODERN_PANEL_UI.cardTitle, "flex-1")}>Global Tool Settings</span>
                      <ChevronDown className={cn("h-4 w-4 text-slate-400 transition-transform duration-150", isSettingsOpen && "rotate-180")} />
                    </>
                  ) : (
                    <>
                      <div className="flex items-center gap-2">
                        <div className={`p-1 rounded-md transition-all duration-300 ${isSettingsOpen ? 'bg-blue-500 text-white shadow-blue-200 shadow-sm scale-105' : 'bg-slate-100 text-slate-500 group-hover:bg-blue-50 group-hover:text-blue-500'}`}>
                          <Pencil className="h-3 w-3" />
                        </div>
                        <Label className={`text-[11px] font-bold tracking-wide uppercase cursor-pointer transition-colors ${isSettingsOpen ? 'text-blue-900' : 'text-slate-600 group-hover:text-blue-600'}`}>
                          Global Tool Settings
                        </Label>
                      </div>
                      <ChevronDown className={`h-3.5 w-3.5 transition-all duration-500 ${isSettingsOpen ? 'rotate-180 text-blue-500' : 'text-slate-400 group-hover:text-blue-400'}`} />
                    </>
                  )}
                </button>

                {isSettingsOpen && (
                  <div className={isModern ? MODERN_PANEL_UI.cardBodyMuted : "px-3 pb-3 pt-1 space-y-3 animate-in fade-in slide-in-from-top-2 duration-300 ease-out border-t border-blue-100/50"}>
                    <div className="grid grid-cols-2 gap-3">
                      {/* Fill settings (only for closed shapes) */}
                      {!isLineDrawing && (
                        <>
                          <div className="col-span-2">
                            <Label className="text-[10px] text-slate-500 block mb-1">Fill Color</Label>
                            <div className="flex items-center gap-2">
                              <div className="relative flex items-center gap-2 flex-1">
                                <Input type="color" value={globalShapeSettings.fillColor === 'transparent' ? '#ffffff' : globalShapeSettings.fillColor} onChange={e => setGlobalShapeSettings({ fillColor: e.target.value })} className="h-8 w-8 p-0 border opacity-0 absolute z-10 cursor-pointer" />
                                <div className={`h-8 w-8 rounded border border-slate-200 flex-shrink-0 ${globalShapeSettings.fillColor === 'transparent' ? 'bg-[url(data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAAXNSR0IArs4c6QAAADhJREFUKFNjYMACzp8//z+UjxUwIqkxYFIETgBRD1YJ4uNRY2CRQDaQahw2kGwzVjWQ9JDoRRAAAGB7W9+j/TqBAAAAAElFTkSuQmCC)]' : ''}`} style={{ backgroundColor: globalShapeSettings.fillColor === 'transparent' ? undefined : globalShapeSettings.fillColor }} />
                                <span className="text-[9px] text-slate-400 font-mono uppercase truncate">
                                  {globalShapeSettings.fillColor === 'transparent' ? 'None' : globalShapeSettings.fillColor}
                                </span>
                              </div>
                              <Button
                                variant="outline"
                                size="sm"
                                className={`h-8 px-3 text-[10px] ${globalShapeSettings.fillColor === 'transparent' ? 'bg-slate-100 text-slate-700' : 'text-slate-400 hover:text-slate-600'}`}
                                onClick={() => setGlobalShapeSettings({ fillColor: globalShapeSettings.fillColor === 'transparent' ? '#ffffff' : 'transparent' })}
                              >
                                Toggle Clear
                              </Button>
                            </div>
                          </div>
                          <div className="col-span-2 mb-1">
                            <div className="flex justify-between mb-1.5">
                              <Label className="text-[10px] text-slate-500">Fill Opacity</Label>
                              <span className="text-[10px] text-slate-400">{globalShapeSettings.fillOpacity}%</span>
                            </div>
                            <Slider value={[globalShapeSettings.fillOpacity]} disabled={globalShapeSettings.fillColor === 'transparent'} onValueChange={([v]) => setGlobalShapeSettings({ fillOpacity: v })} min={0} max={100} />
                          </div>
                        </>
                      )}
                      {/* Stroke settings */}
                      <div>
                        <Label className="text-[10px] text-slate-500 block mb-1">Outline Color</Label>
                        <div className="relative flex items-center gap-2">
                          <Input type="color" value={globalShapeSettings.strokeColor} onChange={e => setGlobalShapeSettings({ strokeColor: e.target.value })} className="h-8 w-8 p-0 border opacity-0 absolute z-10 cursor-pointer" />
                          <div className="h-8 w-8 rounded border border-slate-200 flex-shrink-0" style={{ backgroundColor: globalShapeSettings.strokeColor }} />
                        </div>
                      </div>
                      <div>
                        <Label className="text-[10px] text-slate-500 block mb-1.5">Outline Width</Label>
                        <div className="flex gap-1.5">
                          {[1, 2, 4, 8].map(w => (
                            <button
                              key={w}
                              onClick={() => setGlobalShapeSettings({ strokeWidth: w })}
                              className={`w-8 h-8 rounded border flex items-center justify-center transition-colors ${globalShapeSettings.strokeWidth === w ? 'bg-blue-100 border-blue-400 text-blue-600 shadow-sm' : 'bg-white hover:bg-slate-50 text-slate-400'}`}
                            >
                              <span className="text-[10px] font-medium">{w}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="col-span-2">
                        <Label className="text-[10px] text-slate-500 block mb-1.5">Outline Style</Label>
                        <div className="flex bg-white p-0.5 rounded-md border border-slate-200">
                          {(['solid', 'dashed', 'dotted'] as const).map(style => (
                            <button
                              key={style}
                              onClick={() => setGlobalShapeSettings({ strokeStyle: style, strokeDashPattern: undefined })}
                              className={`flex-1 flex justify-center items-center h-6 rounded-sm transition-all text-[10px] font-medium ${globalShapeSettings.strokeStyle === style ? 'bg-slate-100 text-slate-800 shadow-sm border border-slate-300/50' : 'text-slate-500 hover:text-slate-700'}`}
                            >
                              <div className={`w-6 h-0 border-t-2 border-current ${style === 'dashed' ? 'border-dashed' : style === 'dotted' ? 'border-dotted' : ''}`} />
                            </button>
                          ))}
                        </div>
                        {globalShapeSettings.strokeStyle !== 'solid' && (() => {
                          const isDotted = globalShapeSettings.strokeStyle === 'dotted';
                          const currentPattern = globalShapeSettings.strokeDashPattern || (isDotted ? '0,8' : '8,6');
                          const dashParts = currentPattern.split(',');
                          const dashLen = dashParts[0] || (isDotted ? '0' : '8');
                          const gapLen = dashParts[1] || (isDotted ? '8' : '6');

                          return (
                            <div className="mt-2.5 flex items-center gap-3 overflow-hidden animate-in slide-in-from-top-2 fade-in duration-300">
                              {!isDotted && (
                                <div className="flex-1 space-y-1.5 animate-in fade-in zoom-in-95 duration-200">
                                  <Label className="text-[10px] text-slate-500 whitespace-nowrap">Dash Length</Label>
                                  <Input
                                    type="number"
                                    min="1" max="100"
                                    className="h-6 text-[10px] bg-white border-slate-200"
                                    value={dashLen}
                                    onChange={(e) => setGlobalShapeSettings({ strokeDashPattern: `${e.target.value},${gapLen}` })}
                                  />
                                </div>
                              )}
                              <div className="flex-1 space-y-1.5 animate-in fade-in zoom-in-95 duration-200">
                                <Label className="text-[10px] text-slate-500 whitespace-nowrap">Gap Length</Label>
                                <Input
                                  type="number"
                                  min="1" max="100"
                                  className="h-6 text-[10px] bg-white border-slate-200"
                                  value={gapLen}
                                  onChange={(e) => setGlobalShapeSettings({ strokeDashPattern: `${isDotted ? '0' : dashLen},${e.target.value}` })}
                                />
                              </div>
                            </div>
                          )
                        })()}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )
          })()}

          {/* Shape Picker */}
          <div className={`relative overflow-hidden transition-all duration-300 border rounded-lg ${isPickerOpen ? 'bg-slate-50/30 border-blue-200 shadow-sm' : 'bg-white border-slate-100 hover:border-slate-200'}`}>
            <button
              onClick={() => setIsPickerOpen(!isPickerOpen)}
              className="w-full h-9 px-3 flex items-center justify-between group transition-colors"
            >
              <div className="flex items-center gap-2">
                <div className={`p-1 rounded-md transition-all duration-300 ${isPickerOpen ? 'bg-amber-500 text-white shadow-amber-200 shadow-md scale-105' : 'bg-slate-100 text-slate-500 group-hover:bg-amber-50 group-hover:text-amber-500'}`}>
                  <Hexagon className="h-3.5 w-3.5" />
                </div>
                <span className={`text-xs font-bold transition-colors ${isPickerOpen ? 'text-slate-900' : 'text-slate-600 group-hover:text-amber-600'}`}>
                  {drawingMode ? `Drawing: ${drawingMode}` : 'Add Shape'}
                </span>
              </div>
              <ChevronDown className={`h-3.5 w-3.5 transition-all duration-500 ${isPickerOpen ? 'rotate-180 text-amber-500' : 'text-slate-400 group-hover:text-amber-400'}`} />
            </button>

            {isPickerOpen && (
              <div className="px-2 pb-3 pt-1 space-y-2.5 animate-in fade-in slide-in-from-top-2 duration-300 ease-out">
                {SHAPE_GROUPS.map(g => {
                  const isLabeledToolGroup = g.label === 'Tools'
                  const visibleShapes = isLabeledToolGroup
                    ? g.shapes.filter(s => s.type !== 'select' && s.type !== 'marquee-select')
                    : g.shapes
                  if (visibleShapes.length === 0) return null
                  const gridCols = isLabeledToolGroup ? 'grid grid-cols-1' : 'grid grid-cols-5'
                  return (
                    <div key={g.label} className="space-y-1.5">
                      <div className="flex items-center gap-2">
                        <div className="h-[1px] flex-1 bg-slate-100" />
                        <Label className="text-[9px] uppercase text-slate-400 font-black tracking-[0.15em] whitespace-nowrap">{g.label}</Label>
                        <div className="h-[1px] flex-1 bg-slate-100" />
                      </div>
                      <div className={`${gridCols} gap-1`}>
                        {visibleShapes.map(s => {
                          const isActive = drawingMode === s.type
                          const isLabeledTool = s.type === 'freehand'
                          return (
                            <Button
                              key={s.type}
                              variant={isActive ? "default" : "outline"}
                              title={s.label}
                              className={`${isLabeledTool ? 'h-8 w-full px-3 flex items-center justify-center gap-1.5' : 'h-8 w-8 p-0 flex items-center justify-center'} transition-all duration-200 ${isActive
                                ? 'bg-amber-500 hover:bg-amber-600 text-white border-amber-500 shadow-md shadow-amber-200/50'
                                : 'hover:border-amber-400 hover:bg-amber-50/50 hover:text-amber-600 border-slate-100 bg-white/50'
                                }`}
                              onClick={() => handleSelectTool(s.type as any)}
                            >
                              <s.icon className={isLabeledTool ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
                              {isLabeledTool && (
                                <span className="text-[10px] font-semibold">
                                  {s.label}
                                </span>
                              )}
                            </Button>
                          )
                        })}
                      </div>
                    </div>
                  )
                })}

                {drawingMode && (
                  <p className="text-[10px] text-slate-400 text-center px-2">
                    {drawingMode === 'freehand' && 'Click and drag on the canvas to draw freely'}
                    {drawingMode === 'line' && 'Click and drag to draw a line. Hold Shift for angle snapping'}
                    {drawingMode === 'arrow' && 'Click and drag to draw an arrow. Hold Shift for angle snapping'}
                    {drawingMode === 'double-arrow' && 'Click and drag to draw a double arrow'}
                    {drawingMode === 'rectangle' && 'Click and drag to draw a rectangle'}
                    {drawingMode === 'circle' && 'Click and drag to draw a circle/ellipse'}
                    {drawingMode === 'triangle' && 'Click and drag to draw a triangle'}
                    {drawingMode === 'star' && 'Click and drag to draw a star'}
                    {drawingMode === 'polygon' && 'Click to add points. Double-click to close the shape'}
                    {drawingMode === 'cloud' && 'Click and drag to draw a cloud shape'}
                    {drawingMode === 'text-callout' && 'Click and drag to create a text callout'}
                    {drawingMode === 'connected-lines' && 'Click to add points. Double-click to finish'}
                    {drawingMode === 'bezier-line' && 'Click to add points. Double-click to finish. Curve strictly passes through points (Catmull-Rom)'}
                    {drawingMode === 'bspline-curve' && 'Click to add control points. Double-click to finish. Curve smoothly flows near points (DaVinci Resolve-style)'}
                    {drawingMode === 'cloud-line' && 'Click to add points to a cloud-line path. Double-click to finish'}
                    {drawingMode === 'marquee-select' && 'Click and drag a rectangle to select multiple shapes'}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Shape List */}
          <div
            ref={shapesListRef}
            tabIndex={-1}
            className="scroll-mt-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50 focus-visible:ring-offset-2 rounded-lg"
          >
            {renderElementList(shapeElements, Hexagon, 'No shapes added yet. Select a tool above and draw on the canvas.', 'shapes')}
          </div>
        </>
      ) : (
        <IconifySearchTab
          renderElementList={renderElementList}
          elementsListRef={shapesListRef}
          allowedModes={SHAPE_ICON_ALLOWED_MODES}
          initialMode="icons"
        />
      )}
    </TabsContent>

        {/* ═══════════ TEXT & MEDIA TAB ═══════════ */}
        <TabsContent value="section" className="space-y-4 mt-3">

          {/* ── Canva-style 1-Click Text Presets ── */}
          <div className="space-y-2">
            <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 block px-1">
              Add Text to Canvas
            </span>
            <Button
              variant="outline"
              className="w-full h-11 justify-start px-3 text-sm font-bold bg-white hover:bg-slate-50 border-slate-200 shadow-2xs group"
              onClick={() => handleAddQuickText('heading')}
            >
              <Type className="h-4 w-4 mr-2.5 text-blue-500 group-hover:scale-110 transition-transform" />
              Add a heading
            </Button>
            <Button
              variant="outline"
              className="w-full h-9 justify-start px-3 text-xs font-semibold bg-white hover:bg-slate-50 border-slate-200 shadow-2xs group"
              onClick={() => handleAddQuickText('subheading')}
            >
              <Type className="h-3.5 w-3.5 mr-2.5 text-slate-500 group-hover:scale-110 transition-transform" />
              Add a subheading
            </Button>
            <Button
              variant="outline"
              className="w-full h-8 justify-start px-3 text-[11px] font-normal text-slate-600 bg-white hover:bg-slate-50 border-slate-200 shadow-2xs group"
              onClick={() => handleAddQuickText('body')}
            >
              <Type className="h-3 w-3 mr-2.5 text-slate-400 group-hover:scale-110 transition-transform" />
              Add a little bit of body text
            </Button>
          </div>

          {/* ── Draw Custom Textbox ────────────────── */}
          <div className="border rounded-lg overflow-hidden">
            <div className="flex items-center gap-2 px-3 py-2 bg-slate-50/50 border-b border-slate-100">
              <Type className="h-3.5 w-3.5 text-slate-500" />
              <span className="text-xs font-semibold text-slate-700">Draw Text Tool</span>
            </div>
            <div className="px-3 py-3 space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <Button
                  variant={drawingMode === 'textbox' ? 'default' : 'outline'}
                  size="sm"
                  className={`h-16 flex flex-col items-center justify-center gap-1.5 text-[10px] group transition-all ${drawingMode === 'textbox' ? 'bg-blue-500 hover:bg-blue-600 border-blue-500' : 'hover:border-blue-400 hover:bg-blue-50/50'}`}
                  onClick={() => handleSelectTool('textbox' as DrawingMode)}
                >
                  <div className={`relative w-7 h-6 flex items-center justify-center transition-opacity ${drawingMode === 'textbox' ? 'opacity-100' : 'opacity-70 group-hover:opacity-100'}`}>
                    <div className="absolute inset-0 border-[1.5px] border-dashed border-current rounded-[3px] opacity-50" />
                    <Type className="h-3.5 w-3.5" strokeWidth={2.5} />
                  </div>
                  <div className="flex flex-col items-center leading-none">
                    <span className="font-bold">Area Text</span>
                    <span className="text-[8px] opacity-70 mt-0.5">Fixed bounding box</span>
                  </div>
                </Button>
                <Button
                  variant={drawingMode === 'textbox-auto' ? 'default' : 'outline'}
                  size="sm"
                  className={`h-16 flex flex-col items-center justify-center gap-1.5 text-[10px] group transition-all ${drawingMode === 'textbox-auto' ? 'bg-blue-500 hover:bg-blue-600 border-blue-500' : 'hover:border-blue-400 hover:bg-blue-50/50'}`}
                  onClick={() => handleSelectTool('textbox-auto' as DrawingMode)}
                >
                  <div className={`relative w-7 h-6 flex items-center justify-center transition-opacity ${drawingMode === 'textbox-auto' ? 'opacity-100' : 'opacity-70 group-hover:opacity-100'}`}>
                    <Type className="h-4 w-4 -ml-1" strokeWidth={2.5} />
                    <div className="absolute right-1 bottom-1 w-[1.5px] h-3.5 bg-current animate-pulse opacity-80" />
                  </div>
                  <div className="flex flex-col items-center leading-none">
                    <span className="font-bold">Point Text</span>
                    <span className="text-[8px] opacity-70 mt-0.5">Auto-sizing</span>
                  </div>
                </Button>
              </div>
              {(drawingMode === 'textbox' || drawingMode === 'textbox-auto') && (
                <p className="text-[10px] text-blue-500 text-center animate-in fade-in">
                  Click and drag on canvas to draw the textbox
                </p>
              )}
            </div>
          </div>

          {/* ── Add Image ────────────────────────────── */}
          <AddImageButton
            onSelectImage={handleAddImageSelect}
            className="w-full h-9 text-xs border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
          />

          {/* ── Add SVG ──────────────────────────────── */}
          <div className="border rounded-lg overflow-hidden">
            <div className="flex items-center gap-2 px-3 py-2.5 bg-slate-50/50 border-b border-slate-100">
              <FileCode className="h-4 w-4 text-violet-500" />
              <span className="text-xs font-bold text-slate-700">Add SVG</span>
            </div>
            <div className="p-2 space-y-2">
              <input ref={svgFileRef} type="file" accept=".svg" onChange={handleAddSvgFile} className="hidden" />
              <Button variant="outline" size="sm" className="w-full h-10 text-xs" onClick={() => svgFileRef.current?.click()}>
                <Upload className="h-3.5 w-3.5 mr-1.5" /> Upload SVG
              </Button>
              <Textarea
                value={svgCode}
                onChange={(e) => setSvgCode(e.target.value)}
                placeholder="Paste SVG code here..."
                className="min-h-[60px] text-xs font-mono resize-none placeholder:font-sans placeholder:font-normal placeholder:text-slate-400"
                rows={3}
              />
              <Button variant="outline" size="sm" className="w-full h-8 text-xs" onClick={handleAddSvgCode} disabled={!svgCode.trim()}>
                Add SVG from Code
              </Button>
            </div>
          </div>

          {/* Cancel drawing mode */}
          {drawingMode && SECTION_TYPE_LIST.includes(drawingMode) && (
            <Button
              variant="outline"
              size="sm"
              className="w-full text-xs border-red-200 text-red-500 hover:bg-red-50"
              onClick={() => setDrawingMode(null)}
            >
              Cancel Drawing Mode
            </Button>
          )}

          {/* Section Elements List */}
          <div
            ref={sectionListRef}
            tabIndex={-1}
            className="scroll-mt-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50 focus-visible:ring-offset-2 rounded-lg"
          >
            {renderElementList(sectionElements, Type, 'No section elements yet. Add a textbox, image, or SVG above.', 'section')}
          </div>
        </TabsContent>

        {/* ═══════════ IMAGES TAB (Pexels Stock Photos + Custom Uploads) ═══════════ */}
        <TabsContent value="images" className="mt-3">
          <PexelsImageTab
            renderElementList={renderElementList}
            imagesListRef={imagesListRef}
          />
        </TabsContent>
      </Tabs>
    </div>
  )
}
