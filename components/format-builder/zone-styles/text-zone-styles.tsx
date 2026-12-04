"use client"

import React from 'react'
import { Input } from '@/components/ui/input'
import { Lock, X } from 'lucide-react'
import { useFormatBuilder } from '../format-builder-context'
import { FontFamilySelect } from '@/components/ui/font-family-select'
import { UNIFIED_FONT_FAMILIES, ensureGoogleFontLoaded, findFontByInput } from '@/lib/typography-registry'
import { DataBindingPopover } from '@/components/data-binding'
import { configToExpression, expressionToConfig, hasBindingTokens } from '@/lib/data-binding'
import { SurfacePolishControls } from './surface-polish-controls'

export function TextZoneStyles() {
  const { selectedZone, updateZone, updateZoneStyle } = useFormatBuilder()
  if (!selectedZone || selectedZone.type !== 'text') return null

  const zone = selectedZone as any
  const s = zone.style || {}
  const update = (u: Record<string, any>) => updateZoneStyle(selectedZone.id, u)
  const currentContent = typeof zone.content === 'string' ? zone.content : ''
  const isBound = hasBindingTokens(currentContent)

  const handleUnbindText = () => {
    updateZone(selectedZone.id, { content: '', contentMode: 'static' } as any)
  }

  return (
    <div className="space-y-3">
      {/* ── Dynamic Content / Binding Template ── */}
      <div className="space-y-1.5 bg-[#0e0e1a]/30 p-2.5 rounded-lg border border-gray-800">
        <div className="flex items-center justify-between gap-1">
          <label className="text-[10px] text-gray-400 uppercase font-bold tracking-wider">Content &amp; Data Binding</label>
          <DataBindingPopover
            theme="dark"
            mode="token"
            blueprintMode={true}
            allowAppend={true}
            targetKind="text"
            initialConfig={expressionToConfig(currentContent)}
            isBound={isBound}
            initialMissingBehavior={zone.missingBehavior}
            triggerLabel={isBound ? "Change" : "Bind Data"}
            side="left"
            align="center"
            triggerClassName="h-6 px-2 text-[10px] border border-orange-500/30"
            onApply={({ expression, missingBehavior }) => {
              updateZone(selectedZone.id, {
                content: expression,
                contentMode: 'bound',
                message: '',
                missingBehavior,
              } as any)
            }}
            onClear={handleUnbindText}
          />
        </div>
        {isBound ? (
          <div className="rounded-md border border-orange-500/35 bg-orange-500/10 p-2 space-y-1.5">
            <div className="flex items-center justify-between gap-1">
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-orange-300">
                <Lock className="w-3 h-3 shrink-0" />
                Locked by Data Binding
              </span>
              <button
                type="button"
                onClick={handleUnbindText}
                className="text-[10px] font-medium text-red-400 hover:text-red-300 hover:underline"
              >
                Unbind to edit
              </button>
            </div>
            <code className="block font-mono text-[10px] text-orange-200 bg-gray-950/80 border border-orange-500/25 rounded px-1.5 py-1 truncate" title={currentContent}>
              {currentContent}
            </code>
          </div>
        ) : (
          <textarea
            value={currentContent}
            onChange={(e) => updateZone(selectedZone.id, { content: e.target.value, contentMode: 'static' } as any)}
            placeholder="Static text or click Bind Data..."
            rows={2}
            className="w-full text-[11px] bg-gray-950 border border-gray-800 rounded p-2 text-gray-200 focus:outline-none focus:border-orange-500/40 resize-y placeholder:text-gray-600"
          />
        )}
      </div>

      <label className="text-[10px] text-gray-500 uppercase block border-b border-gray-800 pb-1">Text Style</label>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="text-[10px] text-gray-500 block">Font Size</label>
          <Input type="number" value={s.fontSize || 16} onChange={e => update({ fontSize: parseInt(e.target.value) || 16 })} className="h-6 text-[10px] bg-gray-900 border-gray-700 text-white" />
        </div>
        <div>
          <label className="text-[10px] text-gray-500 block">Weight</label>
          <select value={s.fontWeight || '400'} onChange={e => update({ fontWeight: e.target.value })} className="w-full h-6 text-[10px] bg-gray-900 border border-gray-700 rounded text-white">
            <option value="300">Light</option>
            <option value="400">Regular</option>
            <option value="500">Medium</option>
            <option value="600">SemiBold</option>
            <option value="700">Bold</option>
            <option value="800">ExtraBold</option>
            <option value="900">Black</option>
          </select>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-1">
            <label className="text-[10px] text-gray-500">Color</label>
            <DataBindingPopover
              theme="dark"
              mode="config"
              blueprintMode={true}
              targetKind="color"
              initialConfig={zone.colorBinding}
              initialMissingBehavior={zone.missingBehavior}
              isBound={Boolean(zone.colorBinding)}
              side="left"
              align="center"
              title="Bind text color to chart data"
              triggerClassName="h-5 w-5 p-0 rounded"
              onApply={({ config, missingBehavior }) => updateZone(selectedZone.id, { colorBinding: config, missingBehavior } as any)}
              onClear={() => updateZone(selectedZone.id, { colorBinding: undefined } as any)}
            />
          </div>
          {zone.colorBinding && (
            <div className="flex items-center justify-between gap-1 px-1.5 py-0.5 rounded bg-orange-500/10 border border-orange-500/30 text-[9px] font-mono text-orange-300">
              <span className="truncate">{configToExpression(zone.colorBinding)}</span>
              <button type="button" onClick={() => updateZone(selectedZone.id, { colorBinding: undefined } as any)} className="text-orange-400/70 hover:text-red-400 shrink-0"><X className="w-2.5 h-2.5" /></button>
            </div>
          )}
          <div className="flex items-center gap-1">
            <input type="color" value={s.color || '#ffffff'} onChange={e => update({ color: e.target.value })} className="w-6 h-6 rounded border border-gray-700 cursor-pointer bg-transparent" />
            <span className="text-[9px] text-gray-600 font-mono">{s.color || '#fff'}</span>
          </div>
        </div>
        <div>
          <label className="text-[10px] text-gray-500 block">Align</label>
          <select value={s.textAlign || 'left'} onChange={e => update({ textAlign: e.target.value })} className="w-full h-6 text-[10px] bg-gray-900 border border-gray-700 rounded text-white">
            <option value="left">Left</option>
            <option value="center">Center</option>
            <option value="right">Right</option>
          </select>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="text-[10px] text-gray-500 block">Line Height</label>
          <Input type="number" step="0.1" value={s.lineHeight || 1.3} onChange={e => update({ lineHeight: parseFloat(e.target.value) || 1.3 })} className="h-6 text-[10px] bg-gray-900 border-gray-700 text-white" />
        </div>
        <div>
          <label className="text-[10px] text-gray-500 block">Transform</label>
          <select value={s.textTransform || 'none'} onChange={e => update({ textTransform: e.target.value })} className="w-full h-6 text-[10px] bg-gray-900 border border-gray-700 rounded text-white">
            <option value="none">None</option>
            <option value="uppercase">UPPER</option>
            <option value="lowercase">lower</option>
            <option value="capitalize">Title</option>
          </select>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-1">
            <label className="text-[10px] text-gray-500">Bg Fill</label>
            <DataBindingPopover
              theme="dark"
              mode="config"
              blueprintMode={true}
              targetKind="color"
              initialConfig={zone.backgroundColorBinding}
              initialMissingBehavior={zone.missingBehavior}
              isBound={Boolean(zone.backgroundColorBinding)}
              side="left"
              align="center"
              title="Bind background fill color"
              triggerClassName="h-5 w-5 p-0 rounded"
              onApply={({ config, missingBehavior }) => updateZone(selectedZone.id, { backgroundColorBinding: config, missingBehavior } as any)}
              onClear={() => updateZone(selectedZone.id, { backgroundColorBinding: undefined } as any)}
            />
          </div>
          {zone.backgroundColorBinding && (
            <div className="flex items-center justify-between gap-1 px-1.5 py-0.5 rounded bg-orange-500/10 border border-orange-500/30 text-[9px] font-mono text-orange-300">
              <span className="truncate">{configToExpression(zone.backgroundColorBinding)}</span>
              <button type="button" onClick={() => updateZone(selectedZone.id, { backgroundColorBinding: undefined } as any)} className="text-orange-400/70 hover:text-red-400 shrink-0"><X className="w-2.5 h-2.5" /></button>
            </div>
          )}
          <div className="flex items-center gap-1">
            <input type="color" value={s.backgroundColor?.startsWith('#') ? s.backgroundColor : '#ffffff'} onChange={e => update({ backgroundColor: e.target.value })} className="w-6 h-6 rounded border border-gray-700 cursor-pointer bg-transparent" />
            <span className="text-[9px] text-gray-500 font-mono truncate flex-1">{s.backgroundColor || 'transparent'}</span>
            {s.backgroundColor && s.backgroundColor !== 'transparent' && (
              <button type="button" onClick={() => update({ backgroundColor: 'transparent' })} className="text-[9px] text-gray-400 hover:text-red-400 px-1" title="Clear background">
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
      <div>
        <label className="text-[10px] text-gray-500 block mb-1">Font Family</label>
        <FontFamilySelect
          value={s.fontFamily || "'Inter', sans-serif"}
          onValueChange={(fontFamily) => update({ fontFamily })}
          triggerClassName="h-7 text-[11px] bg-gray-900 border-gray-700 text-white hover:bg-gray-800"
        />
      </div>
      <SurfacePolishControls style={s} onChange={update} showTextControls />
    </div>
  )
}
