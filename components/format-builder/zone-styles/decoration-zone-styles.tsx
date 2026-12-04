"use client"

import React from 'react'
import { Input } from '@/components/ui/input'
import { X } from 'lucide-react'
import { useFormatBuilder } from '../format-builder-context'
import { AddImageButton, type AddImageResult } from '@/components/shared/add-image-modal'
import { DataBindingPopover } from '@/components/data-binding'
import { configToExpression } from '@/lib/data-binding'

// ─── Shape type options matching the editor's decoration system ───
const SHAPE_TYPES = [
  { label: 'Rectangle',  value: 'rectangle' },
  { label: 'Circle',     value: 'circle' },
  { label: 'Triangle',   value: 'triangle' },
  { label: 'Star',       value: 'star' },
  { label: 'Hexagon',    value: 'hexagon' },
  { label: 'Pentagon',   value: 'pentagon' },
  { label: 'Diamond',    value: 'diamond-shape' },
  { label: 'Heart',      value: 'heart' },
  { label: 'Cloud',      value: 'cloud' },
  { label: 'Polygon',    value: 'polygon' },
  { label: 'Dot',        value: 'dot' },
  { label: 'Checkmark',  value: 'checkmark' },
  { label: 'Crossmark',  value: 'crossmark' },
  { label: 'Text Callout', value: 'text-callout' },
]

const LINE_TYPES = [
  { label: 'Line',          value: 'line' },
  { label: 'Arrow',         value: 'arrow' },
  { label: 'Double Arrow',  value: 'double-arrow' },
]

const CONNECTOR_TYPES = [
  { label: 'Connected Lines', value: 'connected-lines' },
  { label: 'Cloud Line',      value: 'cloud-line' },
  { label: 'Freehand',        value: 'freehand' },
]

const ICON_TYPES = [
  // Emojis
  { group: 'Emoji', items: [
    { label: '⭐ Star',     value: 'emoji-star' },
    { label: '🔥 Fire',     value: 'emoji-fire' },
    { label: '❤️ Heart',    value: 'emoji-heart' },
    { label: '👍 Thumb',    value: 'emoji-thumb' },
    { label: '💡 Idea',     value: 'emoji-idea' },
    { label: '✅ Check',    value: 'emoji-check' },
    { label: '❌ Cross',    value: 'emoji-cross' },
    { label: '😊 Smile',    value: 'emoji-smile' },
    { label: '🚀 Rocket',   value: 'emoji-rocket' },
    { label: '🎯 Target',   value: 'emoji-target' },
    { label: '👏 Clap',     value: 'emoji-clap' },
    { label: '✨ Sparkles', value: 'emoji-sparkles' },
    { label: '🎉 Party',    value: 'emoji-party' },
    { label: '🧠 Brain',    value: 'emoji-brain' },
    { label: '💪 Muscle',   value: 'emoji-muscle' },
    { label: '👑 Crown',    value: 'emoji-crown' },
    { label: '💎 Diamond',  value: 'emoji-diamond' },
    { label: '🏅 Medal',    value: 'emoji-medal' },
    { label: '⏰ Clock',    value: 'emoji-clock' },
    { label: '🔒 Lock',     value: 'emoji-lock' },
    { label: '☂️ Umbrella',  value: 'emoji-umbrella' },
  ]},
  // Symbols
  { group: 'Symbols', items: [
    { label: '! Exclamation', value: 'exclamation' },
    { label: '? Question',    value: 'question' },
    { label: '📌 Pushpin',   value: 'pushpin' },
    { label: '🎯 Bullseye',  value: 'bullseye' },
  ]},
  // Number markers
  { group: 'Numbers', items: [
    { label: '0',  value: 'num-0' },
    { label: '1',  value: 'num-1' },
    { label: '2',  value: 'num-2' },
    { label: '3',  value: 'num-3' },
    { label: '4',  value: 'num-4' },
    { label: '5',  value: 'num-5' },
    { label: '6',  value: 'num-6' },
    { label: '7',  value: 'num-7' },
    { label: '8',  value: 'num-8' },
    { label: '9',  value: 'num-9' },
  ]},
]

export function DecorationZoneStyles() {
  const { selectedZone, updateZone, updateZoneStyle, updateZonePosition, registerBlob, revokeBlob } = useFormatBuilder()
  if (!selectedZone || selectedZone.type !== 'decoration') return null

  const zone = selectedZone as any
  const s = zone.style || {}
  const subtype = zone.subtype || 'divider'
  const update = (u: Record<string, any>) => updateZoneStyle(selectedZone.id, u)

  return (
    <div className="space-y-3">
      {/* ─── Dynamic Color Binding ─── */}
      {subtype !== 'image' && (
        <div className="space-y-1.5 bg-[#0e0e1a]/30 p-2.5 rounded-lg border border-gray-800">
          <div className="flex items-center justify-between gap-1">
            <label className="text-[10px] text-gray-400 uppercase font-bold tracking-wider">Dynamic Color</label>
            <DataBindingPopover
              theme="dark"
              mode="config"
              blueprintMode={true}
              targetKind="color"
              initialConfig={zone.colorBinding}
              initialMissingBehavior={zone.missingBehavior}
              isBound={Boolean(zone.colorBinding)}
              triggerLabel={zone.colorBinding ? "Change" : "Bind Color"}
              side="left"
              align="center"
              triggerClassName="h-6 px-2 text-[10px] border border-orange-500/30"
              onApply={({ config, missingBehavior }) => {
                updateZone(selectedZone.id, { colorBinding: config, contentMode: 'bound', missingBehavior } as any)
              }}
              onClear={() => {
                updateZone(selectedZone.id, { colorBinding: undefined } as any)
              }}
            />
          </div>
          {zone.colorBinding && (
            <div className="flex items-center justify-between gap-1 px-2 py-1 rounded bg-orange-500/10 border border-orange-500/30 text-[10px] font-mono text-orange-300">
              <span className="truncate">{configToExpression(zone.colorBinding)}</span>
              <button
                type="button"
                onClick={() => updateZone(selectedZone.id, { colorBinding: undefined } as any)}
                className="text-orange-400/70 hover:text-red-400 shrink-0"
                title="Unbind color"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* ─── Subtype Selector ─── */}
      <div>
        <label className="text-[10px] text-gray-500 uppercase block mb-1">Decoration Type</label>
        <select
          value={subtype}
          onChange={e => {
            const newSubtype = e.target.value
            const styleDefaults: Record<string, any> = {
              divider: { dividerColor: s.dividerColor || s.strokeColor || s.lineColor || '#38BDF8', dividerThickness: s.dividerThickness || 2, dividerStyle: s.dividerStyle || 'solid' },
              border: { borderColor: s.borderColor || s.strokeColor || '#38BDF8', borderWidth: s.borderWidth || 2, borderStyle: s.borderStyle || 'solid', borderRadius: s.borderRadius || 8 },
              shape: { shapeType: s.shapeType || 'rectangle', shapeColor: s.shapeColor || '#F472B6', shapeOpacity: s.shapeOpacity ?? 0.3, strokeColor: s.strokeColor || '#38BDF8', strokeWidth: s.strokeWidth || 0 },
              line: { lineType: s.lineType || 'line', lineColor: s.lineColor || '#38BDF8', lineThickness: s.lineThickness || 2, lineStyle: s.lineStyle || 'solid' },
              connector: { lineType: 'connected-lines', lineColor: '#38BDF8', lineThickness: 2, lineStyle: 'solid' },
              icon: { iconType: s.iconType || 'emoji-star', iconColor: s.iconColor || '#F59E0B', iconSize: s.iconSize || 48 },
              'svg-icon': { svgColor: s.svgColor || '#38BDF8', svgOpacity: s.svgOpacity || 0.8 },
              image: { imageUrl: s.imageUrl || '', imageFit: s.imageFit || 'cover', imageBorderRadius: s.imageBorderRadius || 8 },
              'svg-upload': { svgContent: s.svgContent || '', svgColor: s.svgColor || '#38BDF8', svgOpacity: s.svgOpacity ?? 1 },
            }
            updateZone(selectedZone.id, {
              subtype: newSubtype,
              style: { ...s, ...(styleDefaults[newSubtype] || {}) }
            } as any)
          }}
          className="w-full h-7 text-[11px] bg-gray-900 border border-gray-700 rounded px-2 text-white focus:outline-none focus:border-pink-500"
        >
          <option value="divider">Divider / Line Separator</option>
          <option value="border">Frame Border</option>
          <option value="shape">Shape (Rectangle / Circle / etc.)</option>
          <option value="line">Line / Arrow</option>
          <option value="connector">Connector Lines</option>
          <option value="icon">Icon / Emoji</option>
          <option value="svg-icon">SVG Vector Icon</option>
          <option value="image">Static Image</option>
          <option value="svg-upload">Upload Custom SVG</option>
        </select>
      </div>

      <label className="text-[10px] text-gray-500 uppercase block border-b border-gray-800 pb-1">
        {subtype} Properties
      </label>

      {/* ═══ DIVIDER / SEPARATOR LINE ═══ */}
      {subtype === 'divider' && (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] text-gray-500 block mb-1">Divider Color</label>
              <div className="flex items-center gap-1.5">
                <input
                  type="color"
                  value={s.dividerColor || '#38BDF8'}
                  onChange={e => update({ dividerColor: e.target.value })}
                  className="w-7 h-7 rounded border border-gray-700 cursor-pointer bg-transparent"
                />
                <span className="text-[9px] text-gray-400 font-mono">{s.dividerColor || '#38BDF8'}</span>
              </div>
            </div>
            <div>
              <label className="text-[10px] text-gray-500 block mb-1">Thickness (px)</label>
              <Input
                type="number"
                min="1"
                max="30"
                value={s.dividerThickness || (zone.position?.height && zone.position.height <= 20 ? zone.position.height : 2)}
                onChange={e => {
                  const val = Math.max(1, parseInt(e.target.value) || 1)
                  update({ dividerThickness: val })
                  if (zone.position) {
                    const isHorizontal = zone.position.width >= zone.position.height
                    if (isHorizontal && zone.position.height < val) {
                      updateZonePosition(zone.id, { ...zone.position, height: val })
                    } else if (!isHorizontal && zone.position.width < val) {
                      updateZonePosition(zone.id, { ...zone.position, width: val })
                    }
                  }
                }}
                className="h-7 text-[10px] bg-gray-900 border-gray-700 text-white"
              />
            </div>
          </div>
          <div>
            <label className="text-[10px] text-gray-500 block mb-1">Line Style</label>
            <select
              value={s.dividerStyle || 'solid'}
              onChange={e => update({ dividerStyle: e.target.value })}
              className="w-full h-7 text-[10px] bg-gray-900 border border-gray-700 rounded px-2 text-white"
            >
              <option value="solid">Solid</option>
              <option value="dashed">Dashed</option>
              <option value="dotted">Dotted</option>
            </select>
          </div>
        </div>
      )}

      {/* ═══ BORDER ═══ */}
      {subtype === 'border' && (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] text-gray-500 block mb-1">Border Color</label>
              <div className="flex items-center gap-1.5">
                <input
                  type="color"
                  value={s.borderColor || '#38BDF8'}
                  onChange={e => update({ borderColor: e.target.value })}
                  className="w-7 h-7 rounded border border-gray-700 cursor-pointer bg-transparent"
                />
                <span className="text-[9px] text-gray-400 font-mono">{s.borderColor || '#38BDF8'}</span>
              </div>
            </div>
            <div>
              <label className="text-[10px] text-gray-500 block mb-1">Width (px)</label>
              <Input
                type="number"
                min="1"
                max="30"
                value={s.borderWidth || 2}
                onChange={e => update({ borderWidth: Math.max(1, parseInt(e.target.value) || 1) })}
                className="h-7 text-[10px] bg-gray-900 border-gray-700 text-white"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] text-gray-500 block mb-1">Border Style</label>
              <select
                value={s.borderStyle || 'solid'}
                onChange={e => update({ borderStyle: e.target.value })}
                className="w-full h-7 text-[10px] bg-gray-900 border border-gray-700 rounded px-2 text-white"
              >
                <option value="solid">Solid</option>
                <option value="dashed">Dashed</option>
                <option value="dotted">Dotted</option>
              </select>
            </div>
            <div>
              <label className="text-[10px] text-gray-500 block mb-1">Corner Radius</label>
              <Input
                type="number"
                min="0"
                max="100"
                value={s.borderRadius || 0}
                onChange={e => update({ borderRadius: Math.max(0, parseInt(e.target.value) || 0) })}
                className="h-7 text-[10px] bg-gray-900 border-gray-700 text-white"
              />
            </div>
          </div>
        </div>
      )}

      {/* ═══ SVG ICON ═══ */}
      {subtype === 'svg-icon' && (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] text-gray-500 block mb-1">Color</label>
              <input
                type="color"
                value={s.svgColor || '#38BDF8'}
                onChange={e => update({ svgColor: e.target.value })}
                className="w-full h-7 rounded border border-gray-700 cursor-pointer bg-transparent"
              />
            </div>
            <div>
              <label className="text-[10px] text-gray-500 block mb-1">Opacity</label>
              <Input
                type="number"
                step="0.1"
                min="0"
                max="1"
                value={s.svgOpacity ?? 0.8}
                onChange={e => update({ svgOpacity: parseFloat(e.target.value) })}
                className="h-7 text-[10px] bg-gray-900 border-gray-700 text-white"
              />
            </div>
          </div>
        </div>
      )}

      {/* ═══ SHAPE ═══ */}
      {subtype === 'shape' && (
        <>
          <div>
            <label className="text-[10px] text-gray-500 block mb-1">Shape Type</label>
            <div className="grid grid-cols-3 gap-1">
              {SHAPE_TYPES.map(st => (
                <button
                  key={st.value}
                  onClick={() => update({ shapeType: st.value })}
                  className={`px-1.5 py-1 rounded text-[9px] border transition-colors ${
                    s.shapeType === st.value
                      ? 'bg-pink-500/20 text-pink-400 border-pink-500/40'
                      : 'bg-gray-800/50 text-gray-500 border-gray-700/50 hover:border-gray-600 hover:text-gray-300'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] text-gray-500 block">Fill Color</label>
              <div className="flex items-center gap-1">
                <input type="color" value={s.shapeColor || '#f59e0b'} onChange={e => update({ shapeColor: e.target.value })} className="w-6 h-6 rounded border border-gray-700 cursor-pointer bg-transparent" />
                <span className="text-[8px] text-gray-600 font-mono">{s.shapeColor}</span>
              </div>
            </div>
            <div>
              <label className="text-[10px] text-gray-500 block">Opacity</label>
              <Input type="number" step="0.05" min="0" max="1" value={s.shapeOpacity ?? 0.2} onChange={e => update({ shapeOpacity: parseFloat(e.target.value) })} className="h-6 text-[10px] bg-gray-900 border-gray-700 text-white" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] text-gray-500 block">Stroke Color</label>
              <input type="color" value={s.strokeColor || '#3b82f6'} onChange={e => update({ strokeColor: e.target.value })} className="w-full h-6 rounded border border-gray-700 cursor-pointer bg-transparent" />
            </div>
            <div>
              <label className="text-[10px] text-gray-500 block">Stroke Width</label>
              <Input type="number" value={s.strokeWidth || 0} onChange={e => update({ strokeWidth: parseInt(e.target.value) || 0 })} className="h-6 text-[10px] bg-gray-900 border-gray-700 text-white" />
            </div>
          </div>
          <div>
            <label className="text-[10px] text-gray-500 block">Stroke Style</label>
            <select value={s.strokeStyle || 'solid'} onChange={e => update({ strokeStyle: e.target.value })} className="w-full h-6 text-[10px] bg-gray-900 border border-gray-700 rounded text-white">
              <option value="solid">Solid</option>
              <option value="dashed">Dashed</option>
              <option value="dotted">Dotted</option>
            </select>
          </div>
          <div>
            <label className="text-[10px] text-gray-500 block">Border Radius</label>
            <Input type="number" value={s.borderRadius || 0} onChange={e => update({ borderRadius: parseInt(e.target.value) || 0 })} className="h-6 text-[10px] bg-gray-900 border-gray-700 text-white" />
          </div>
        </>
      )}

      {/* ═══ LINE / ARROW ═══ */}
      {subtype === 'line' && (
        <>
          <div>
            <label className="text-[10px] text-gray-500 block mb-1">Line Type</label>
            <div className="flex gap-1 flex-wrap">
              {LINE_TYPES.map(lt => (
                <button
                  key={lt.value}
                  onClick={() => update({ lineType: lt.value })}
                  className={`px-2 py-1 rounded text-[9px] border transition-colors ${
                    s.lineType === lt.value
                      ? 'bg-pink-500/20 text-pink-400 border-pink-500/40'
                      : 'bg-gray-800/50 text-gray-500 border-gray-700/50 hover:border-gray-600 hover:text-gray-300'
                  }`}
                >
                  {lt.label}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] text-gray-500 block">Color</label>
              <input type="color" value={s.lineColor || '#3b82f6'} onChange={e => update({ lineColor: e.target.value })} className="w-full h-6 rounded border border-gray-700 cursor-pointer bg-transparent" />
            </div>
            <div>
              <label className="text-[10px] text-gray-500 block">Thickness</label>
              <Input type="number" value={s.lineThickness || 2} onChange={e => update({ lineThickness: parseInt(e.target.value) || 2 })} className="h-6 text-[10px] bg-gray-900 border-gray-700 text-white" />
            </div>
          </div>
          <div>
            <label className="text-[10px] text-gray-500 block">Style</label>
            <select value={s.lineStyle || 'solid'} onChange={e => update({ lineStyle: e.target.value })} className="w-full h-6 text-[10px] bg-gray-900 border border-gray-700 rounded text-white">
              <option value="solid">Solid</option>
              <option value="dashed">Dashed</option>
              <option value="dotted">Dotted</option>
            </select>
          </div>
        </>
      )}

      {/* ═══ CONNECTOR ═══ */}
      {subtype === 'connector' && (
        <>
          <div>
            <label className="text-[10px] text-gray-500 block mb-1">Connector Type</label>
            <div className="flex gap-1 flex-wrap">
              {CONNECTOR_TYPES.map(ct => (
                <button
                  key={ct.value}
                  onClick={() => update({ lineType: ct.value })}
                  className={`px-2 py-1 rounded text-[9px] border transition-colors ${
                    s.lineType === ct.value
                      ? 'bg-pink-500/20 text-pink-400 border-pink-500/40'
                      : 'bg-gray-800/50 text-gray-500 border-gray-700/50 hover:border-gray-600 hover:text-gray-300'
                  }`}
                >
                  {ct.label}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] text-gray-500 block">Color</label>
              <input type="color" value={s.lineColor || '#3b82f6'} onChange={e => update({ lineColor: e.target.value })} className="w-full h-6 rounded border border-gray-700 cursor-pointer bg-transparent" />
            </div>
            <div>
              <label className="text-[10px] text-gray-500 block">Thickness</label>
              <Input type="number" value={s.lineThickness || 2} onChange={e => update({ lineThickness: parseInt(e.target.value) || 2 })} className="h-6 text-[10px] bg-gray-900 border-gray-700 text-white" />
            </div>
          </div>
          <div>
            <label className="text-[10px] text-gray-500 block">Style</label>
            <select value={s.lineStyle || 'solid'} onChange={e => update({ lineStyle: e.target.value })} className="w-full h-6 text-[10px] bg-gray-900 border border-gray-700 rounded text-white">
              <option value="solid">Solid</option>
              <option value="dashed">Dashed</option>
              <option value="dotted">Dotted</option>
            </select>
          </div>
        </>
      )}

      {/* ═══ ICON / EMOJI ═══ */}
      {subtype === 'icon' && (
        <>
          {ICON_TYPES.map(group => (
            <div key={group.group}>
              <label className="text-[10px] text-gray-500 uppercase block mb-1">{group.group}</label>
              <div className="grid grid-cols-4 gap-0.5">
                {group.items.map(item => (
                  <button
                    key={item.value}
                    onClick={() => update({ iconType: item.value })}
                    className={`px-1 py-1 rounded text-[8px] border transition-colors text-center ${
                      s.iconType === item.value
                        ? 'bg-pink-500/20 text-pink-400 border-pink-500/40'
                        : 'bg-gray-800/50 text-gray-500 border-gray-700/50 hover:border-gray-600 hover:text-gray-300'
                    }`}
                    title={item.label}
                  >
                    {item.label.split(' ')[0]}
                  </button>
                ))}
              </div>
            </div>
          ))}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] text-gray-500 block">Color</label>
              <input type="color" value={s.iconColor || '#f59e0b'} onChange={e => update({ iconColor: e.target.value })} className="w-full h-6 rounded border border-gray-700 cursor-pointer bg-transparent" />
            </div>
            <div>
              <label className="text-[10px] text-gray-500 block">Size</label>
              <Input type="number" value={s.iconSize || 48} onChange={e => update({ iconSize: parseInt(e.target.value) || 48 })} className="h-6 text-[10px] bg-gray-900 border-gray-700 text-white" />
            </div>
          </div>
        </>
      )}

      {/* ═══ IMAGE ═══ */}
      {subtype === 'image' && (
        <>
          <AddImageButton
            className="w-full h-7 text-[10px] bg-gray-900 border-gray-700 text-gray-200 hover:bg-gray-800 hover:text-white"
            onSelectImage={(result: AddImageResult) => {
              revokeBlob(s.imageUrl || '')
              if (result.source === 'file' && result.file) {
                URL.revokeObjectURL(result.url)
                const blobUrl = registerBlob(result.file)
                update({ imageUrl: blobUrl })
                return
              }
              if (result.url) {
                update({ imageUrl: result.url })
              }
            }}
          />
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] text-gray-500 block">Fit</label>
              <select value={s.imageFit || 'cover'} onChange={e => update({ imageFit: e.target.value })} className="w-full h-6 text-[10px] bg-gray-900 border border-gray-700 rounded text-white">
                <option value="cover">Cover</option>
                <option value="contain">Contain</option>
                <option value="fill">Fill</option>
              </select>
            </div>
            <div>
              <label className="text-[10px] text-gray-500 block">Radius</label>
              <Input type="number" value={s.imageBorderRadius || 0} onChange={e => update({ imageBorderRadius: parseInt(e.target.value) || 0 })} className="h-6 text-[10px] bg-gray-900 border-gray-700 text-white" />
            </div>
          </div>
          {s.imageUrl && (
            <div className="mt-1 rounded overflow-hidden border border-gray-700">
              <img src={s.imageUrl} alt="preview" className="w-full h-16 object-cover" />
            </div>
          )}
        </>
      )}

      {/* ═══ SVG UPLOAD ═══ */}
      {subtype === 'svg-upload' && (
        <>
          <div>
            <label className="text-[10px] text-gray-500 block">Upload SVG File</label>
            <label className="flex items-center justify-center gap-1 px-3 py-2 rounded-md border border-dashed border-gray-600 text-[10px] text-gray-400 hover:border-gray-500 hover:text-gray-300 cursor-pointer transition-colors mt-1">
              <span>Choose .svg file</span>
              <input
                type="file"
                accept=".svg,image/svg+xml"
                className="hidden"
                onChange={e => {
                  const file = e.target.files?.[0]
                  if (!file) return
                  const reader = new FileReader()
                  reader.onload = (ev) => {
                    update({ svgContent: ev.target?.result as string })
                  }
                  reader.readAsText(file)
                }}
              />
            </label>
          </div>
          <div>
            <label className="text-[10px] text-gray-500 block mt-2">Or paste SVG markup</label>
            <textarea
              value={s.svgContent || ''}
              onChange={e => update({ svgContent: e.target.value })}
              placeholder="<svg>...</svg>"
              rows={4}
              className="w-full text-[10px] bg-gray-900 border border-gray-700 rounded px-2 py-1 text-white placeholder:text-gray-600 resize-none focus:outline-none focus:border-gray-500 font-mono mt-0.5"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] text-gray-500 block">Color Override</label>
              <input type="color" value={s.svgColor || '#3b82f6'} onChange={e => update({ svgColor: e.target.value })} className="w-full h-6 rounded border border-gray-700 cursor-pointer bg-transparent" />
            </div>
            <div>
              <label className="text-[10px] text-gray-500 block">Opacity</label>
              <Input type="number" step="0.1" min="0" max="1" value={s.svgOpacity ?? 1} onChange={e => update({ svgOpacity: parseFloat(e.target.value) })} className="h-6 text-[10px] bg-gray-900 border-gray-700 text-white" />
            </div>
          </div>
          {s.svgContent && (
            <div className="mt-1 p-2 rounded border border-gray-700 bg-gray-900/50 max-h-20 overflow-hidden">
              <p className="text-[8px] text-gray-600 truncate">{s.svgContent.substring(0, 100)}…</p>
            </div>
          )}
        </>
      )}
    </div>
  )
}
