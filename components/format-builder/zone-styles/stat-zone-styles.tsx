"use client"

import React from 'react'
import { Input } from '@/components/ui/input'
import { X } from 'lucide-react'
import { useFormatBuilder } from '../format-builder-context'
import { DataBindingPopover } from '@/components/data-binding'
import { configToExpression } from '@/lib/data-binding'
import { SurfacePolishControls } from './surface-polish-controls'

export function StatZoneStyles() {
  const { selectedZone, updateZone, updateZoneStyle } = useFormatBuilder()
  if (!selectedZone || selectedZone.type !== 'stat') return null

  const zone = selectedZone as any
  const s = zone.style || {}
  const update = (u: Record<string, any>) => updateZoneStyle(selectedZone.id, u)

  return (
    <div className="space-y-3">
      {/* ── Dynamic Data Bindings ── */}
      <div className="space-y-2 bg-[#0e0e1a]/30 p-2.5 rounded-lg border border-gray-800">
        <label className="text-[10px] text-gray-400 uppercase font-bold tracking-wider block">Dynamic Data Bindings</label>

        <div className="space-y-1">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] text-gray-400">Stat Value</span>
            <DataBindingPopover
              theme="dark"
              mode="config"
              blueprintMode={true}
              targetKind="stat"
              initialConfig={zone.valueBinding}
              initialMissingBehavior={zone.missingBehavior}
              isBound={Boolean(zone.valueBinding)}
              triggerLabel={zone.valueBinding ? "Change" : "Bind Value"}
              side="left"
              align="center"
              triggerClassName="h-6 px-2 text-[10px] border border-orange-500/30"
              onApply={({ config, missingBehavior }) => {
                updateZone(selectedZone.id, { valueBinding: config, contentMode: 'bound', message: '', missingBehavior } as any)
              }}
              onClear={() => {
                updateZone(selectedZone.id, { valueBinding: undefined } as any)
              }}
            />
          </div>
          {zone.valueBinding && (
            <div className="flex items-center justify-between gap-1 px-2 py-1 rounded bg-orange-500/10 border border-orange-500/30 text-[10px] font-mono text-orange-300">
              <span className="truncate">{configToExpression(zone.valueBinding)}</span>
              <button
                type="button"
                onClick={() => updateZone(selectedZone.id, { valueBinding: undefined } as any)}
                className="text-orange-400/70 hover:text-red-400 shrink-0"
                title="Unbind value"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] text-gray-400">Stat Label</span>
            <DataBindingPopover
              theme="dark"
              mode="config"
              blueprintMode={true}
              targetKind="stat"
              initialConfig={zone.labelBinding}
              initialMissingBehavior={zone.missingBehavior}
              isBound={Boolean(zone.labelBinding)}
              triggerLabel={zone.labelBinding ? "Change" : "Bind Label"}
              side="left"
              align="center"
              triggerClassName="h-6 px-2 text-[10px] border border-orange-500/30"
              onApply={({ config, missingBehavior }) => {
                updateZone(selectedZone.id, { labelBinding: config, contentMode: 'bound', message: '', missingBehavior } as any)
              }}
              onClear={() => {
                updateZone(selectedZone.id, { labelBinding: undefined } as any)
              }}
            />
          </div>
          {zone.labelBinding && (
            <div className="flex items-center justify-between gap-1 px-2 py-1 rounded bg-orange-500/10 border border-orange-500/30 text-[10px] font-mono text-orange-300">
              <span className="truncate">{configToExpression(zone.labelBinding)}</span>
              <button
                type="button"
                onClick={() => updateZone(selectedZone.id, { labelBinding: undefined } as any)}
                className="text-orange-400/70 hover:text-red-400 shrink-0"
                title="Unbind label"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] text-gray-400">Accent Color</span>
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
                updateZone(selectedZone.id, { colorBinding: config, missingBehavior } as any)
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
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] text-gray-400">Card Background</span>
            <DataBindingPopover
              theme="dark"
              mode="config"
              blueprintMode={true}
              targetKind="color"
              initialConfig={zone.backgroundColorBinding}
              initialMissingBehavior={zone.missingBehavior}
              isBound={Boolean(zone.backgroundColorBinding)}
              triggerLabel={zone.backgroundColorBinding ? "Change" : "Bind Bg"}
              side="left"
              align="center"
              triggerClassName="h-6 px-2 text-[10px] border border-orange-500/30"
              onApply={({ config, missingBehavior }) => {
                updateZone(selectedZone.id, { backgroundColorBinding: config, missingBehavior } as any)
              }}
              onClear={() => {
                updateZone(selectedZone.id, { backgroundColorBinding: undefined } as any)
              }}
            />
          </div>
          {zone.backgroundColorBinding && (
            <div className="flex items-center justify-between gap-1 px-2 py-1 rounded bg-orange-500/10 border border-orange-500/30 text-[10px] font-mono text-orange-300">
              <span className="truncate">{configToExpression(zone.backgroundColorBinding)}</span>
              <button
                type="button"
                onClick={() => updateZone(selectedZone.id, { backgroundColorBinding: undefined } as any)}
                className="text-orange-400/70 hover:text-red-400 shrink-0"
                title="Unbind background color"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}
        </div>
      </div>

      <label className="text-[10px] text-gray-500 uppercase block border-b border-gray-800 pb-1">Stat Style</label>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="text-[10px] text-gray-500 block">Value Size</label>
          <Input type="number" value={s.valueSize || 48} onChange={e => update({ valueSize: parseInt(e.target.value) || 48 })} className="h-6 text-[10px] bg-gray-900 border-gray-700 text-white" />
        </div>
        <div>
          <label className="text-[10px] text-gray-500 block">Label Size</label>
          <Input type="number" value={s.labelSize || 14} onChange={e => update({ labelSize: parseInt(e.target.value) || 14 })} className="h-6 text-[10px] bg-gray-900 border-gray-700 text-white" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="text-[10px] text-gray-500 block">Bg Color</label>
          <div className="flex items-center gap-1">
            <input type="color" value={s.backgroundColor?.startsWith('#') ? s.backgroundColor : '#f1f5f9'} onChange={e => update({ backgroundColor: e.target.value })} className="w-6 h-6 rounded border border-gray-700 cursor-pointer bg-transparent" />
            <span className="text-[9px] text-gray-500 font-mono truncate flex-1">{s.backgroundColor || 'none'}</span>
            {s.backgroundColor && s.backgroundColor !== 'transparent' && (
              <button type="button" onClick={() => update({ backgroundColor: 'transparent' })} className="text-gray-400 hover:text-red-400 px-1" title="Clear background">
                <X className="w-2.5 h-2.5" />
              </button>
            )}
          </div>
        </div>
        <div>
          <label className="text-[10px] text-gray-500 block">Corner Radius</label>
          <Input type="number" min={0} max={100} value={s.borderRadius ?? 0} onChange={e => update({ borderRadius: Math.max(0, parseInt(e.target.value) || 0) })} className="h-6 text-[10px] bg-gray-900 border-gray-700 text-white" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="text-[10px] text-gray-500 block">Value Color</label>
          <input type="color" value={s.valueColor || '#3b82f6'} onChange={e => update({ valueColor: e.target.value })} className="w-full h-6 rounded border border-gray-700 cursor-pointer bg-transparent" />
        </div>
        <div>
          <label className="text-[10px] text-gray-500 block">Label Color</label>
          <input type="color" value={s.labelColor || '#999999'} onChange={e => update({ labelColor: e.target.value })} className="w-full h-6 rounded border border-gray-700 cursor-pointer bg-transparent" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="text-[10px] text-gray-500 block">Weight</label>
          <select value={s.valueFontWeight || '800'} onChange={e => update({ valueFontWeight: e.target.value })} className="w-full h-6 text-[10px] bg-gray-900 border border-gray-700 rounded text-white">
            <option value="400">Regular</option>
            <option value="600">SemiBold</option>
            <option value="700">Bold</option>
            <option value="800">ExtraBold</option>
            <option value="900">Black</option>
          </select>
        </div>
        <div>
          <label className="text-[10px] text-gray-500 block">Layout</label>
          <select value={s.layout || 'vertical'} onChange={e => update({ layout: e.target.value })} className="w-full h-6 text-[10px] bg-gray-900 border border-gray-700 rounded text-white">
            <option value="vertical">Vertical</option>
            <option value="horizontal">Horizontal</option>
          </select>
        </div>
      </div>
      <SurfacePolishControls style={s} onChange={update} showTextControls />
    </div>
  )
}
