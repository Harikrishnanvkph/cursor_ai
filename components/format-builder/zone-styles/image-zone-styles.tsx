"use client"
 
import React from 'react'
import { Input } from '@/components/ui/input'
import { useFormatBuilder } from '../format-builder-context'
import type { ImageZone, ImageZoneStyle, ImagePlaceholderShape } from '@/lib/format-types'
import { Trash2, ChevronDown, Sliders, X, Lock, Maximize2 } from 'lucide-react'
import { AddImageButton, type AddImageResult } from '@/components/shared/add-image-modal'
import { DataBindingPopover } from '@/components/data-binding'
import { configToExpression } from '@/lib/data-binding'
import { SurfacePolishControls } from './surface-polish-controls'
import {
  IMAGE_SHAPE_DEFINITIONS,
  computeAspectLockedRect,
  getImageShapeCSS,
  getImageShapeDefinition,
  getImageShapeGeometry,
  isAspectLockedImageShape,
  normalizeImageShape,
  shapeUsesCornerRadius,
} from '@/lib/format-image-shapes'
import { ImageShapeIcon } from '../image-shape-icon'

export function ImageZoneStyles({ showContentControls = true }: { showContentControls?: boolean }) {
  const { skeleton, selectedZone, updateZone, updateZoneStyle, registerBlob, revokeBlob } = useFormatBuilder()
  if (!selectedZone || selectedZone.type !== 'image') return null

  const zone = selectedZone as ImageZone
  const s = zone.style || {}
  const imageUrl = zone.imageUrl || ''
  const activeShape = normalizeImageShape(s.shape)
  const activeShapeDef = getImageShapeDefinition(activeShape)
  const showCornerRadius = shapeUsesCornerRadius(activeShape)
  const shapeGeom = getImageShapeGeometry(activeShape, s.borderRadius, 1)

  const updateStyle = (u: Partial<ImageZoneStyle>) => updateZoneStyle(zone.id, u)

  const handleSelectShape = (nextShape: ImagePlaceholderShape) => {
    const nextStyle: Partial<ImageZoneStyle> = {
      ...s,
      shape: nextShape,
      ...(nextShape === 'square' && activeShape !== 'square' && activeShape !== 'rectangle'
        ? { borderRadius: 0 }
        : nextShape === 'rectangle' && activeShape !== 'rectangle' && activeShape !== 'square'
          ? { borderRadius: s.borderRadius ?? 8 }
          : {}),
    }
    if (isAspectLockedImageShape(nextShape) && zone.position && zone.position.width !== zone.position.height) {
      const lockedPos = computeAspectLockedRect(zone.position, skeleton.dimensions)
      updateZone(zone.id, { style: nextStyle as ImageZoneStyle, position: lockedPos } as any)
      return
    }
    updateStyle(nextStyle)
  }

  const handleRemoveImage = () => {
    revokeBlob(imageUrl)
    updateZone(zone.id, { imageUrl: '' } as any)
  }
 
  return (
    <div className="space-y-4">
      <label className="text-[10px] text-gray-400 uppercase font-bold tracking-wider block border-b border-gray-800 pb-1.5">
        Image Properties
      </label>
 
      {/* ── Dynamic Image Binding ── */}
      <div className="space-y-1.5 bg-[#0e0e1a]/30 p-2.5 rounded-lg border border-gray-800">
        <div className="flex items-center justify-between gap-1">
          <label className="text-[10px] text-gray-400 uppercase font-bold tracking-wider">Dynamic Image</label>
          <DataBindingPopover
            theme="dark"
            mode="config"
            targetKind="image"
            blueprintMode={true}
            initialConfig={zone.imageBinding}
            initialMissingBehavior={zone.missingBehavior}
            isBound={Boolean(zone.imageBinding)}
            triggerLabel={zone.imageBinding ? "Change" : "Bind Image"}
            side="left"
            align="center"
            triggerClassName="h-6 px-2 text-[10px] border border-orange-500/30"
            onApply={({ config, missingBehavior }) => {
              updateZone(zone.id, { imageBinding: config, missingBehavior, contentMode: 'bound', message: '' } as any)
            }}
            onClear={() => {
              updateZone(zone.id, { imageBinding: undefined, contentMode: 'static' } as any)
            }}
          />
        </div>
        {zone.imageBinding && (
          <div className="flex items-center justify-between gap-1 px-2 py-1 rounded bg-orange-500/10 border border-orange-500/30 text-[10px] font-mono text-orange-300">
            <span className="truncate">{configToExpression(zone.imageBinding)}</span>
            <button
              type="button"
              onClick={() => updateZone(zone.id, { imageBinding: undefined, contentMode: 'static' } as any)}
              className="text-orange-400/70 hover:text-red-400 shrink-0"
              title="Unbind dynamic image"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        )}
      </div>

      {/* ── Image Add / Remove ── */}
      {showContentControls ? (
        <div className="flex items-center gap-1.5 bg-[#0e0e1a]/20 p-2 rounded-lg border border-gray-800">
          <AddImageButton
            className="flex-1 h-7 text-[11px] bg-gray-900 border-gray-700 text-gray-200 hover:bg-gray-800 hover:text-white"
            onSelectImage={(result: AddImageResult) => {
              revokeBlob(imageUrl)
              if (result.source === 'file' && result.file) {
                URL.revokeObjectURL(result.url)
                const blobUrl = registerBlob(result.file)
                updateZone(zone.id, { imageUrl: blobUrl } as any)
                return
              }
              if (result.url) {
                updateZone(zone.id, { imageUrl: result.url } as any)
              }
            }}
          />
          {imageUrl && (
            <button
              type="button"
              onClick={handleRemoveImage}
              className="h-7 w-7 flex items-center justify-center hover:bg-gray-800 hover:text-red-400 text-gray-500 rounded border border-gray-700 shrink-0"
              title="Remove Image"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      ) : zone.imageBinding || zone.contentMode === 'bound' ? (
        <div className="p-2.5 rounded border border-blue-500/20 bg-blue-500/5 text-center">
          <p className="text-[10px] text-blue-300 font-semibold">
            Image will be filled automatically from bound chart data
          </p>
        </div>
      ) : (
        <div className="p-2.5 rounded border border-orange-500/10 bg-orange-500/5 text-center">
          <p className="text-[10px] text-orange-400 font-semibold">
            📷 Image content will be generated by AI
          </p>
        </div>
      )}

      {!zone.imageBinding && (
        <label className="flex items-start gap-2 rounded-lg border border-purple-500/20 bg-purple-500/5 px-2.5 py-2 cursor-pointer hover:border-purple-500/35 transition-colors">
          <input
            type="checkbox"
            checked={Boolean(zone.contextual)}
            onChange={(e) => updateZone(zone.id, { contextual: e.target.checked } as any)}
            className="mt-0.5 rounded border-gray-600 bg-gray-900 text-purple-500 focus:ring-purple-500"
          />
          <span className="flex-1 min-w-0">
            <span className="block text-[10px] font-medium text-purple-200">
              Auto Contextual Photo (AI)
            </span>
            <span className="block text-[9px] text-gray-400 leading-tight mt-0.5">
              Fetches topic-matched photo via AI when template runs
            </span>
          </span>
        </label>
      )}
 
      {/* ── Placeholder Shape Selector ── */}
      <div className="space-y-1.5 pt-1">
        <div className="flex items-center justify-between">
          <label className="text-[10px] text-gray-500 uppercase font-semibold tracking-wider">
            Placeholder Shape
          </label>
          <span className="inline-flex items-center gap-1 text-[9px] font-mono text-gray-400">
            {activeShapeDef.aspectLocked ? (
              <>
                <Lock className="w-2.5 h-2.5 text-cyan-400" />
                <span>1:1 Locked</span>
              </>
            ) : (
              <>
                <Maximize2 className="w-2.5 h-2.5 text-gray-500" />
                <span>Free · Ctrl+resize locks ratio</span>
              </>
            )}
          </span>
        </div>
        <div className="grid grid-cols-5 gap-1">
          {IMAGE_SHAPE_DEFINITIONS.map((def) => {
            const isActive = activeShape === def.id
            return (
              <button
                key={def.id}
                type="button"
                onClick={() => handleSelectShape(def.id)}
                title={`${def.label} — ${def.description}`}
                className={`flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 rounded-md border transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-cyan-500/20 border-cyan-500/55 text-cyan-200'
                    : 'bg-gray-950/70 border-gray-800 text-gray-400 hover:border-gray-600 hover:text-gray-200'
                }`}
              >
                <ImageShapeIcon shape={def.id} className="w-3.5 h-3.5" filled={isActive} />
                <span className="text-[8px] font-medium truncate max-w-full leading-none">
                  {def.shortLabel}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      {/* ── Fit & Radius ── */}
      <div className={showCornerRadius ? 'grid grid-cols-2 gap-3 pt-1' : 'grid grid-cols-1 gap-2 pt-1'}>
        <div>
          <label className="text-[10px] text-gray-500 block mb-1">Fit Mode</label>
          <div className="relative">
            <select
              value={s.imageFit || 'cover'}
              onChange={e => updateStyle({ imageFit: e.target.value as any })}
              className="w-full h-8 text-[11px] bg-gray-950 border border-gray-800 rounded-md text-white px-2.5 focus:outline-none focus:border-orange-500/40 cursor-pointer appearance-none"
            >
              <option value="cover">Cover (Crop)</option>
              <option value="contain">Contain (Letterbox)</option>
              <option value="fill">Fill (Stretch)</option>
            </select>
            <ChevronDown className="absolute right-2.5 top-2.5 w-3.5 h-3.5 text-gray-500 pointer-events-none" />
          </div>
        </div>
        {showCornerRadius && (
          <div>
            <label className="text-[10px] text-gray-500 block mb-1">Corner Radius</label>
            <div className="relative flex items-center">
              <Sliders className="absolute left-2.5 w-3.5 h-3.5 text-gray-600" />
              <Input
                type="number"
                min="0"
                value={s.borderRadius ?? (activeShape === 'square' ? 0 : 8)}
                onChange={e => updateStyle({ borderRadius: Math.max(0, parseInt(e.target.value, 10) || 0) })}
                className="pl-8 h-8 text-[11px] bg-gray-950 border-gray-800 text-white focus:outline-none focus:border-orange-500/40 rounded-md [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
              />
            </div>
          </div>
        )}
      </div>

      {zone.imageBinding && (
        <div>
          <label className="text-[10px] text-gray-500 block mb-1">When Image Off</label>
          <select
            value={zone.emptyImageBehavior || 'placeholder'}
            onChange={e => updateZone(zone.id, { emptyImageBehavior: e.target.value as any } as any)}
            className="w-full h-8 text-[11px] bg-gray-950 border border-gray-800 rounded-md text-white px-2.5 focus:outline-none focus:border-orange-500/40 cursor-pointer"
          >
            <option value="placeholder">Show Placeholder</option>
            <option value="monogram">Initials Avatar (Auto)</option>
            <option value="hide">Hide Zone</option>
          </select>
        </div>
      )}
 
      {/* ── Background Color (fallback/underlay) ── */}
      <div className="pt-1">
        <label className="text-[10px] text-gray-500 block mb-1">Fallback Color</label>
        <div className="flex items-center gap-2 p-1.5 bg-[#0e0e1a]/30 border border-gray-800 rounded-md max-w-[150px]">
          <div className="relative w-6 h-6 rounded border border-gray-800 overflow-hidden cursor-pointer shrink-0 bg-[#1e293b]">
            <input
              type="color"
              value={s.backgroundColor || '#1e293b'}
              onChange={e => updateStyle({ backgroundColor: e.target.value })}
              className="absolute inset-0 w-[200%] h-[200%] -translate-x-[25%] -translate-y-[25%] cursor-pointer bg-transparent border-0 p-0"
            />
          </div>
          <span className="text-[10px] text-gray-400 font-mono uppercase font-semibold">
            {s.backgroundColor || '#1E293B'}
          </span>
        </div>
      </div>

      <SurfacePolishControls style={s} onChange={updateStyle} />
 
      {/* ── Mini Image Preview ── */}
      {imageUrl && (
        <div className="mt-2 rounded-lg overflow-hidden border border-gray-800 bg-gray-950/45 p-2">
          <div className="relative w-full h-28 flex items-center justify-center rounded-md overflow-hidden border border-gray-900 bg-[#12121e] p-2">
            <div
              className="relative overflow-hidden"
              style={{
                width: activeShapeDef.aspectLocked ? '88px' : '100%',
                height: '88px',
                backgroundColor: s.backgroundColor || '#1e293b',
                ...getImageShapeCSS(shapeGeom),
              }}
            >
              <img
                src={imageUrl}
                alt="Preview"
                className="w-full h-full"
                style={{
                  objectFit: s.imageFit || 'cover',
                }}
              />
            </div>
            <div className="absolute top-1.5 left-1.5 px-2 py-0.5 rounded-full bg-black/60 backdrop-blur-sm text-[8px] font-bold uppercase tracking-wider text-gray-300 select-none">
              {activeShapeDef.shortLabel} · {s.imageFit || 'cover'}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
