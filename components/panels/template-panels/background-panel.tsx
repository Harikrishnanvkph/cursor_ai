"use client"

import React, { useState } from "react"
import { useShallow } from "zustand/react/shallow"
import { useFormatGalleryStore } from "@/lib/stores/format-gallery-store"
import { Card, CardContent } from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Slider } from "@/components/ui/slider"
import { Palette, FileText, MousePointerClick, Layers, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { AddImageButton, type AddImageResult } from "@/components/shared/add-image-modal"
import { compressImage as sharedCompressImage, validateImageFile } from "@/lib/image-utils"
import { toast } from "sonner"
import type { FormatBlueprintRow } from "@/lib/format-types"
import { useIsModernPanel, MODERN_PANEL_UI } from "@/components/editor/modern-panel-context"
import { cn } from "@/lib/utils"
import { useTemplateStore } from "@/lib/template-store"
import { useChartStore } from "@/lib/chart-store"
import { applyChartContrastToConfig, isColorDark } from "@/lib/utils/template-chart-builder"

function syncTemplateChartContrastForBg(bgColor: string | undefined) {
  if (!bgColor) return
  if (useTemplateStore.getState().editorMode !== 'template') return
  const cs = useChartStore.getState() as any
  if (!cs.chartData?.datasets?.length || typeof cs.updateChartConfig !== 'function') return
  const activeCfg = typeof cs.getActiveChartConfig === 'function' ? cs.getActiveChartConfig() : cs.chartConfig
  const dark = isColorDark(bgColor)
  const textColor = dark ? '#f8fafc' : '#0f172a'
  const gridColor = dark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(15, 23, 42, 0.14)'
  const updated = applyChartContrastToConfig(activeCfg, { textColor, gridColor })
  cs.updateChartConfig(updated)
}

async function validateAndCompressBgImage(file: File, maxDim: number): Promise<string> {
  if (!validateImageFile(file, 10)) {
    throw new Error('Invalid image file. Please select an image under 10MB.')
  }
  return await sharedCompressImage(file, maxDim, maxDim, 0.85, false, true)
}

type BackgroundMode = 'document' | 'section'

/**
 * BackgroundPanel — A unified Background editing panel that works for both
 * Templates and Formats with "Whole Document" / "Selected Section" toggle.
 */
export function BackgroundPanel() {
  const isModern = useIsModernPanel()
  const { selectedFormatId, selectedZoneId, formats, selectedFormatSnapshot } = useFormatGalleryStore(useShallow(s => ({
    selectedFormatId: s.selectedFormatId,
    selectedZoneId: s.selectedZoneId,
    formats: s.formats,
    selectedFormatSnapshot: s.selectedFormatSnapshot,
  })))

  const [bgMode, setBgMode] = useState<BackgroundMode>('document')

  // Find the selected layout — prefer the persisted snapshot (contains user modifications)
  const selectedFormat = selectedFormatId
    ? (selectedFormatSnapshot || formats.find((f) => f.id === selectedFormatId))
    : null

  // Find the selected zone in layout
  const selectedZone = selectedFormat
    ? ((selectedFormat.skeleton as any)?.zones || []).find((z: any) => z.id === selectedZoneId)
    : null

  if (!selectedFormat) {
    return (
      <Card>
        <CardContent className="pt-6">
          <div className="text-center p-4 bg-gray-50 rounded-lg">
            <Palette className="h-8 w-8 text-gray-400 mx-auto mb-2" />
            <p className="text-sm text-gray-600">
              Select a template to edit its background.
            </p>
          </div>
        </CardContent>
      </Card>
    )
  }

  const renderModeToggle = () => (
    <div className={isModern ? "mb-3" : "mb-4"}>
      <div className={isModern ? cn("grid grid-cols-2 gap-1", MODERN_PANEL_UI.segTrack) : "flex bg-gray-100 rounded-lg p-0.5"}>
        <button
          type="button"
          onClick={() => setBgMode('document')}
          className={
            isModern
              ? cn(
                  MODERN_PANEL_UI.segItemBase,
                  "flex items-center justify-center gap-1.5",
                  bgMode === 'document' && MODERN_PANEL_UI.segItemActive
                )
              : `flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all duration-200 ${
                  bgMode === 'document'
                    ? 'bg-white text-gray-900 shadow-sm'
                    : 'text-gray-500 hover:text-gray-700'
                }`
          }
        >
          <Layers className="w-3.5 h-3.5" />
          Whole Document
        </button>
        <button
          type="button"
          onClick={() => setBgMode('section')}
          className={
            isModern
              ? cn(
                  MODERN_PANEL_UI.segItemBase,
                  "flex items-center justify-center gap-1.5",
                  bgMode === 'section' && MODERN_PANEL_UI.segItemActive
                )
              : `flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all duration-200 ${
                  bgMode === 'section'
                    ? 'bg-white text-gray-900 shadow-sm'
                    : 'text-gray-500 hover:text-gray-700'
                }`
          }
        >
          <MousePointerClick className="w-3.5 h-3.5" />
          Selected Section
        </button>
      </div>
    </div>
  )

  return (
    <div className="space-y-4">
      {renderModeToggle()}
      
      {bgMode === 'document' ? (
        <FormatBackgroundEditor format={selectedFormat} />
      ) : (
        selectedZone && selectedZone.type !== 'background' ? (
          <FormatZoneBackgroundEditor
            format={selectedFormat}
            zone={selectedZone}
          />
        ) : (
          <Card>
            <CardContent className="pt-6">
              <div className="text-center p-4 bg-amber-50 rounded-lg border border-amber-200">
                <MousePointerClick className="h-8 w-8 text-amber-400 mx-auto mb-2" />
                <p className="text-sm font-medium text-amber-800">No section selected</p>
                <p className="text-xs text-amber-600 mt-1">
                  Click on a zone (text, stat, or decoration) in the preview to edit its background.
                </p>
              </div>
            </CardContent>
          </Card>
        )
      )}
    </div>
  )
}

// ────────────────────────────────────────────────
// Format Background Editor (Whole Document)
// ────────────────────────────────────────────────

function FormatBackgroundEditor({ format }: { format: FormatBlueprintRow }) {
  const updateZoneStyle = useFormatGalleryStore((s) => s.updateZoneStyle)

  const skeleton = format.skeleton as any
  const zones = skeleton?.zones || []
  const bgZone = zones.find((z: any) => z.type === 'background')
  const bgStyle = bgZone?.style || {}

  const updateBgStyle = (updates: Record<string, any>) => {
    if (bgZone?.id) {
      // Use the store's updateZoneStyle to update both formats[] AND selectedFormatSnapshot
      updateZoneStyle(bgZone.id, updates)
      const effectiveColor = updates.color || updates.bgGradientColor1
      if (effectiveColor) {
        syncTemplateChartContrastForBg(effectiveColor)
      }
    }
  }

  const currentType = bgStyle.type || 'solid'

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex items-center gap-2 px-4 pt-4 pb-2">
          <Palette className="h-4 w-4 text-amber-600" />
          <h3 className="text-sm font-semibold text-slate-800">Format Background</h3>
        </div>
        <CardContent className="space-y-3">
          {/* Background Type */}
          <div>
            <Label className="text-xs font-medium">Background Type</Label>
            <Select
              value={currentType}
              onValueChange={(value) => updateBgStyle({ type: value })}
            >
              <SelectTrigger className="h-7 text-xs mt-1">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="solid">Solid Color</SelectItem>
                <SelectItem value="gradient">Gradient</SelectItem>
                <SelectItem value="image">Image</SelectItem>
                <SelectItem value="pattern">Pattern</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Solid Color */}
          {currentType === 'solid' && (
            <div>
              <Label className="text-xs">Color</Label>
              <div className="flex gap-2 mt-1">
                <Input
                  type="color"
                  value={bgStyle.color || '#ffffff'}
                  onChange={(e) => updateBgStyle({ color: e.target.value })}
                  className="w-10 h-7 p-1"
                />
                <Input
                  type="text"
                  value={bgStyle.color || '#ffffff'}
                  onChange={(e) => updateBgStyle({ color: e.target.value })}
                  className="flex-1 h-7 text-xs"
                  placeholder="#ffffff"
                />
              </div>
            </div>
          )}

          {/* Gradient */}
          {currentType === 'gradient' && (
            <>
              <div>
                <Label className="text-xs">Gradient Type</Label>
                <Select
                  value={bgStyle.gradientType || 'linear'}
                  onValueChange={(value) => updateBgStyle({ gradientType: value })}
                >
                  <SelectTrigger className="h-7 text-xs mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="linear">Linear</SelectItem>
                    <SelectItem value="radial">Radial</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">Direction</Label>
                <Select
                  value={bgStyle.gradientDirection || '135deg'}
                  onValueChange={(value) => updateBgStyle({ gradientDirection: value })}
                  disabled={bgStyle.gradientType === 'radial'}
                >
                  <SelectTrigger className="h-7 text-xs mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="to right">Left → Right</SelectItem>
                    <SelectItem value="to left">Right → Left</SelectItem>
                    <SelectItem value="to bottom">Top → Bottom</SelectItem>
                    <SelectItem value="to top">Bottom → Top</SelectItem>
                    <SelectItem value="135deg">Diagonal (135°)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">Gradient Colors</Label>
                <div className="flex gap-2 mt-1">
                  <Input type="color" value={bgStyle.gradientColor1 || '#ffffff'} onChange={(e) => updateBgStyle({ gradientColor1: e.target.value })} className="w-10 h-7 p-1" />
                  <Input type="color" value={bgStyle.gradientColor2 || '#000000'} onChange={(e) => updateBgStyle({ gradientColor2: e.target.value })} className="w-10 h-7 p-1" />
                </div>
              </div>
            </>
          )}

          {/* Image */}
          {currentType === 'image' && (
            <>
              <div className="flex items-center gap-1.5">
                <AddImageButton
                  className="flex-1 h-8 text-xs"
                  onSelectImage={async (result: AddImageResult) => {
                    if (result.source === 'file' && result.file) {
                      const file = result.file
                      URL.revokeObjectURL(result.url)
                      try {
                        const compressed = await validateAndCompressBgImage(file, 1600)
                        updateBgStyle({ imageUrl: compressed })
                      } catch (err: any) {
                        toast.error(err.message || 'Failed to process image')
                      }
                      return
                    }
                    if (result.url) {
                      updateBgStyle({ imageUrl: result.url })
                    }
                  }}
                />
                {bgStyle.imageUrl && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-8 w-8 p-0 shrink-0 text-slate-500 hover:text-red-600"
                    onClick={() => updateBgStyle({ imageUrl: '' })}
                    title="Clear Image"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
              <div>
                <Label className="text-xs">Image Fit</Label>
                <Select
                  value={bgStyle.imageFit || 'cover'}
                  onValueChange={(value) => updateBgStyle({ imageFit: value })}
                >
                  <SelectTrigger className="h-7 text-xs mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="fill">Fill</SelectItem>
                    <SelectItem value="contain">Contain</SelectItem>
                    <SelectItem value="cover">Cover</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <div className="flex items-center justify-between">
                  <Label className="text-xs">Opacity</Label>
                  <span className="text-xs font-mono text-slate-400">{bgStyle.imageOpacity ?? 100}%</span>
                </div>
                <Slider
                  value={[bgStyle.imageOpacity ?? 100]}
                  onValueChange={([v]) => updateBgStyle({ imageOpacity: v })}
                  min={0} max={100} step={1}
                  className="mt-1.5 flex-1"
                />
              </div>
              <div>
                <div className="flex items-center justify-between">
                  <Label className="text-xs">Blur</Label>
                  <span className="text-xs font-mono text-slate-400">{bgStyle.imageBlur ?? 0}px</span>
                </div>
                <Slider
                  value={[bgStyle.imageBlur ?? 0]}
                  onValueChange={([v]) => updateBgStyle({ imageBlur: v })}
                  min={0} max={20} step={1}
                  className="mt-1.5 flex-1"
                />
              </div>
            </>
          )}

          {/* Pattern */}
          {currentType === 'pattern' && (
            <>
              <div>
                <Label className="text-xs">Pattern Type</Label>
                <Select
                  value={bgStyle.patternType || 'dots'}
                  onValueChange={(value) => updateBgStyle({ patternType: value })}
                >
                  <SelectTrigger className="h-7 text-xs mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="dots">Dots</SelectItem>
                    <SelectItem value="lines">Lines</SelectItem>
                    <SelectItem value="grid">Grid</SelectItem>
                    <SelectItem value="mesh">Mesh</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">Base Color</Label>
                <div className="flex gap-2 mt-1">
                  <Input type="color" value={bgStyle.color || '#ffffff'} onChange={(e) => updateBgStyle({ color: e.target.value })} className="w-10 h-7 p-1" />
                  <Input type="text" value={bgStyle.color || '#ffffff'} onChange={(e) => updateBgStyle({ color: e.target.value })} className="flex-1 h-7 text-xs" />
                </div>
              </div>
              <div>
                <Label className="text-xs">Pattern Color</Label>
                <div className="flex gap-2 mt-1">
                  <Input type="color" value={bgStyle.patternColor || '#e2e8f0'} onChange={(e) => updateBgStyle({ patternColor: e.target.value })} className="w-10 h-7 p-1" />
                  <Input type="text" value={bgStyle.patternColor || '#e2e8f0'} onChange={(e) => updateBgStyle({ patternColor: e.target.value })} className="flex-1 h-7 text-xs" />
                </div>
              </div>
              <div>
                <Label className="text-xs">Pattern Opacity</Label>
                <div className="flex items-center gap-2 mt-1">
                  <Slider
                    value={[Math.round((bgStyle.patternOpacity || 0.3) * 100)]}
                    onValueChange={([v]) => updateBgStyle({ patternOpacity: v / 100 })}
                    min={0} max={100} step={1}
                    className="flex-1"
                  />
                  <span className="text-xs w-10 text-right text-gray-500">{Math.round((bgStyle.patternOpacity || 0.3) * 100)}%</span>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

// ────────────────────────────────────────────────
// Format Zone Background Editor (Selected Section)
// ────────────────────────────────────────────────

function FormatZoneBackgroundEditor({ format, zone }: { format: FormatBlueprintRow; zone: any }) {
  const updateZoneStyle = useFormatGalleryStore((s) => s.updateZoneStyle)

  // Get zone's current background style (stored as bgColor, bgGradient etc. on zone.style or zone itself)
  const zoneStyle = zone.style || {}
  const zoneBgColor = zoneStyle.backgroundColor || zoneStyle.bgColor || ''
  const zoneBgType = zoneStyle.bgType || (zoneBgColor ? 'color' : 'transparent')

  const zoneLabel = zone.role
    ? `${zone.type.charAt(0).toUpperCase() + zone.type.slice(1)} (${zone.role})`
    : zone.subtype
      ? `${zone.type.charAt(0).toUpperCase() + zone.type.slice(1)} (${zone.subtype})`
      : zone.type.charAt(0).toUpperCase() + zone.type.slice(1)

  const zoneDimensions = zone.position
    ? { width: zone.position.width, height: zone.position.height }
    : { width: 0, height: 0 }

  const handleUpdateZoneStyle = (updates: Record<string, any>) => {
    // Use the store's updateZoneStyle to update both formats[] AND selectedFormatSnapshot
    updateZoneStyle(zone.id, updates)
    if (zone.type === 'chart') {
      const effectiveColor = updates.backgroundColor || updates.bgColor || updates.bgGradientColor1
      if (effectiveColor && updates.bgType !== 'transparent') {
        syncTemplateChartContrastForBg(effectiveColor)
      }
    }
  }

  return (
    <Card>
      <div className="flex items-center gap-2 px-4 pt-4 pb-2">
        <Palette className="h-4 w-4 text-blue-600" />
        <h3 className="text-sm font-semibold text-slate-800">{zoneLabel} Background</h3>
      </div>
      <CardContent className="space-y-3">
        {/* Zone info */}
        <div className="flex items-center gap-2 px-2 py-1.5 bg-blue-50 rounded-md border border-blue-100">
          <FileText className="h-3.5 w-3.5 text-blue-500" />
          <span className="text-xs text-blue-700">
            {zoneLabel} zone{zoneDimensions.width > 0 ? ` — ${zoneDimensions.width} × ${zoneDimensions.height}px` : ''}
          </span>
        </div>

        {/* Background Type */}
        <div>
          <Label className="text-xs font-medium">Background Type</Label>
          <Select
            value={zoneBgType}
            onValueChange={(value) => handleUpdateZoneStyle({ bgType: value })}
          >
            <SelectTrigger className="h-7 text-xs mt-1"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="transparent">Transparent</SelectItem>
              <SelectItem value="color">Color</SelectItem>
              <SelectItem value="gradient">Gradient</SelectItem>
              <SelectItem value="image">Image</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* Color */}
        {zoneBgType === 'color' && (
          <div>
            <Label className="text-xs">Background Color</Label>
            <div className="flex gap-2 mt-1">
              <Input
                type="color"
                value={zoneStyle.backgroundColor || '#ffffff'}
                onChange={(e) => handleUpdateZoneStyle({ backgroundColor: e.target.value })}
                className="w-10 h-7 p-1"
              />
              <Input
                type="text"
                value={zoneStyle.backgroundColor || '#ffffff'}
                onChange={(e) => handleUpdateZoneStyle({ backgroundColor: e.target.value })}
                className="flex-1 h-7 text-xs"
                placeholder="#ffffff"
              />
            </div>
          </div>
        )}

        {/* Gradient */}
        {zoneBgType === 'gradient' && (
          <>
            <div>
              <Label className="text-xs">Gradient Type</Label>
              <Select
                value={zoneStyle.bgGradientType || 'linear'}
                onValueChange={(value) => handleUpdateZoneStyle({ bgGradientType: value })}
              >
                <SelectTrigger className="h-7 text-xs mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="linear">Linear</SelectItem>
                  <SelectItem value="radial">Radial</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Direction</Label>
              <Select
                value={zoneStyle.bgGradientDirection || 'to right'}
                onValueChange={(value) => handleUpdateZoneStyle({ bgGradientDirection: value })}
                disabled={zoneStyle.bgGradientType === 'radial'}
              >
                <SelectTrigger className="h-7 text-xs mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="to right">Left → Right</SelectItem>
                  <SelectItem value="to left">Right → Left</SelectItem>
                  <SelectItem value="to bottom">Top → Bottom</SelectItem>
                  <SelectItem value="to top">Bottom → Top</SelectItem>
                  <SelectItem value="135deg">Diagonal (135°)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Gradient Colors</Label>
              <div className="flex gap-2 mt-1">
                <Input type="color" value={zoneStyle.bgGradientColor1 || '#ffffff'} onChange={(e) => handleUpdateZoneStyle({ bgGradientColor1: e.target.value })} className="w-10 h-7 p-1" />
                <Input type="color" value={zoneStyle.bgGradientColor2 || '#000000'} onChange={(e) => handleUpdateZoneStyle({ bgGradientColor2: e.target.value })} className="w-10 h-7 p-1" />
              </div>
            </div>
          </>
        )}

        {/* Image */}
        {zoneBgType === 'image' && (
          <>
            <div className="flex items-center gap-1.5">
              <AddImageButton
                className="flex-1 h-8 text-xs"
                onSelectImage={async (result: AddImageResult) => {
                  if (result.source === 'file' && result.file) {
                    const file = result.file
                    URL.revokeObjectURL(result.url)
                    try {
                      const compressed = await validateAndCompressBgImage(file, 800)
                      handleUpdateZoneStyle({ bgImageUrl: compressed })
                    } catch (err: any) {
                      toast.error(err.message || 'Failed to process image')
                    }
                    return
                  }
                  if (result.url) {
                    handleUpdateZoneStyle({ bgImageUrl: result.url })
                  }
                }}
              />
              {zoneStyle.bgImageUrl && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 w-8 p-0 shrink-0 text-slate-500 hover:text-red-600"
                  onClick={() => handleUpdateZoneStyle({ bgImageUrl: '' })}
                  title="Clear Image"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
            <div>
              <Label className="text-xs">Image Fit</Label>
              <Select
                value={zoneStyle.bgImageFit || 'cover'}
                onValueChange={(value) => handleUpdateZoneStyle({ bgImageFit: value })}
              >
                <SelectTrigger className="h-7 text-xs mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="fill">Fill</SelectItem>
                  <SelectItem value="contain">Contain</SelectItem>
                  <SelectItem value="cover">Cover</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </>
        )}

        {/* Opacity */}
        {zoneBgType !== 'transparent' && (
          <div>
            <Label className="text-xs">Opacity</Label>
            <div className="flex items-center gap-2 mt-1">
              <Input
                type="range"
                min="0"
                max="100"
                value={zoneStyle.bgOpacity ?? 100}
                onChange={(e) => handleUpdateZoneStyle({ bgOpacity: parseInt(e.target.value) })}
                className="flex-1"
              />
              <span className="text-xs w-12 text-right">{zoneStyle.bgOpacity ?? 100}%</span>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function parseOverlayBg(overlayStr?: string): { color: string; opacity: number } {
  if (!overlayStr) return { color: '#000000', opacity: 50 }
  
  const rgbaMatch = overlayStr.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/i)
  if (rgbaMatch) {
    const r = parseInt(rgbaMatch[1], 10)
    const g = parseInt(rgbaMatch[2], 10)
    const b = parseInt(rgbaMatch[3], 10)
    const a = rgbaMatch[4] !== undefined ? parseFloat(rgbaMatch[4]) : 1
    const hex = `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`
    return { color: hex, opacity: Math.round(a * 100) }
  }

  if (overlayStr.startsWith('#')) {
    if (overlayStr.length === 9) {
      const hexColor = overlayStr.slice(0, 7)
      const alphaHex = overlayStr.slice(7, 9)
      const a = parseInt(alphaHex, 16) / 255
      return { color: hexColor, opacity: Math.round(a * 100) }
    }
    return { color: overlayStr, opacity: 100 }
  }

  return { color: '#000000', opacity: 50 }
}

function formatOverlayBg(hexColor: string, opacityPercent: number): string {
  if (opacityPercent === 0) return ''
  const hex = hexColor.replace('#', '')
  const r = parseInt(hex.substring(0, 2) || '0', 16)
  const g = parseInt(hex.substring(2, 4) || '0', 16)
  const b = parseInt(hex.substring(4, 6) || '0', 16)
  const alpha = (opacityPercent / 100).toFixed(2)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

function OverlaySlider({ overlayValue, onChange }: { overlayValue?: string; onChange: (val: string) => void }) {
  const { color, opacity } = parseOverlayBg(overlayValue)
  const [hexColor, setHexColor] = React.useState(color)

  React.useEffect(() => {
    setHexColor(color)
  }, [color])

  const handleOpacityChange = (newOpacity: number) => {
    onChange(formatOverlayBg(hexColor, newOpacity))
  }

  const handleColorChange = (newColor: string) => {
    setHexColor(newColor)
    onChange(formatOverlayBg(newColor, opacity))
  }

  return (
    <div>
      <div className="flex items-center justify-between">
        <Label className="text-xs">Overlay Opacity</Label>
        <span className="text-xs font-mono text-slate-400">{opacity}%</span>
      </div>
      <div className="flex items-center gap-2 mt-1.5">
        <input
          type="color"
          value={hexColor}
          onChange={e => handleColorChange(e.target.value)}
          className="w-7 h-7 rounded border border-slate-700 cursor-pointer bg-transparent flex-shrink-0"
          title="Overlay Color"
        />
        <Slider
          value={[opacity]}
          onValueChange={([v]) => handleOpacityChange(v)}
          min={0} max={100} step={1}
          className="flex-1"
        />
      </div>
    </div>
  )
}
