"use client"

import React, { useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { Input } from '@/components/ui/input'

interface SurfacePolishControlsProps {
  style: Record<string, any>
  onChange: (updates: Record<string, any>) => void
  showTextControls?: boolean
}

export function SurfacePolishControls({
  style,
  onChange,
  showTextControls = false,
}: SurfacePolishControlsProps) {
  const [open, setOpen] = useState(false)
  const borderHex = typeof style.borderColor === 'string' && style.borderColor.startsWith('#')
    ? style.borderColor
    : '#334155'

  return (
    <div className="border-t border-gray-800 pt-2 mt-1">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between text-[10px] text-gray-400 hover:text-gray-200 uppercase tracking-wider font-semibold cursor-pointer py-0.5"
      >
        <span>Surface &amp; Polish</span>
        {open ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
      </button>

      {open && (
        <div className="space-y-2 pt-2">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] text-gray-500 block">Padding (px)</label>
              <Input
                type="number"
                min={0}
                max={64}
                value={style.padding ?? 4}
                onChange={(e) => onChange({ padding: Math.max(0, Math.min(64, parseInt(e.target.value, 10) || 0)) })}
                className="h-6 text-[10px] bg-gray-900 border-gray-700 text-white"
              />
            </div>
            <div>
              <label className="text-[10px] text-gray-500 block">BG Opacity %</label>
              <Input
                type="number"
                min={0}
                max={100}
                value={style.backgroundOpacity ?? 100}
                onChange={(e) => onChange({ backgroundOpacity: Math.max(0, Math.min(100, parseInt(e.target.value, 10) ?? 100)) })}
                className="h-6 text-[10px] bg-gray-900 border-gray-700 text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] text-gray-500 block">Border (px)</label>
              <Input
                type="number"
                min={0}
                max={8}
                value={style.borderWidth ?? 0}
                onChange={(e) => onChange({ borderWidth: Math.max(0, Math.min(8, parseInt(e.target.value, 10) || 0)) })}
                className="h-6 text-[10px] bg-gray-900 border-gray-700 text-white"
              />
            </div>
            <div>
              <label className="text-[10px] text-gray-500 block">Border Color</label>
              <input
                type="color"
                value={borderHex}
                onChange={(e) => onChange({ borderColor: e.target.value, borderWidth: style.borderWidth || 1 })}
                className="w-full h-6 rounded border border-gray-700 cursor-pointer bg-transparent"
              />
            </div>
          </div>

          <div className={showTextControls ? 'grid grid-cols-2 gap-2' : ''}>
            <div>
              <label className="text-[10px] text-gray-500 block">Shadow</label>
              <select
                value={style.boxShadow || 'none'}
                onChange={(e) => onChange({ boxShadow: e.target.value })}
                className="w-full h-6 text-[10px] bg-gray-900 border border-gray-700 rounded text-white"
              >
                <option value="none">None</option>
                <option value="sm">Subtle</option>
                <option value="md">Medium</option>
                <option value="lg">Elevated</option>
              </select>
            </div>
            {showTextControls && (
              <div>
                <label className="text-[10px] text-gray-500 block">Text Shadow</label>
                <select
                  value={style.textShadow || 'none'}
                  onChange={(e) => onChange({ textShadow: e.target.value })}
                  className="w-full h-6 text-[10px] bg-gray-900 border border-gray-700 rounded text-white"
                >
                  <option value="none">None</option>
                  <option value="subtle">Subtle</option>
                  <option value="strong">Strong</option>
                </select>
              </div>
            )}
          </div>

          {showTextControls && (
            <label className="flex items-center gap-2 text-[10px] text-gray-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={style.autoFit !== false}
                onChange={(e) => onChange({ autoFit: e.target.checked })}
                className="rounded border-gray-700 bg-gray-900 text-orange-500"
              />
              Auto-Fit Text to Box
            </label>
          )}
        </div>
      )}
    </div>
  )
}
