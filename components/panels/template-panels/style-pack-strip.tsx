"use client"

import React from 'react'
import { Sparkles } from 'lucide-react'
import { FORMAT_STYLE_PACKS } from '@/lib/format-style-packs'

interface StylePackStripProps {
  variant?: 'light' | 'dark'
  activePackId?: string
  onSelect: (packId: string) => void
  syncChartColors?: boolean
  onToggleSyncChartColors?: (v: boolean) => void
}

export function StylePackStrip({
  variant = 'light',
  activePackId,
  onSelect,
  syncChartColors,
  onToggleSyncChartColors,
}: StylePackStripProps) {
  const dark = variant === 'dark'
  return (
    <div className={dark ? 'rounded-lg border border-gray-800 bg-gray-900/60 p-2 space-y-2' : 'rounded-xl border border-slate-200/80 bg-white p-2.5 space-y-2'}>
      <div className="flex items-center justify-between gap-2">
        <span className={`inline-flex items-center gap-1 font-semibold ${dark ? 'text-[10px] text-gray-200 uppercase tracking-wider' : 'text-xs text-slate-700'}`}>
          <Sparkles className={dark ? 'w-3 h-3 text-orange-400' : 'w-3.5 h-3.5 text-indigo-500'} />
          1-Click Style Packs
        </span>
        {onToggleSyncChartColors && (
          <label className={`flex items-center gap-1 text-[10px] cursor-pointer select-none ${dark ? 'text-gray-400' : 'text-slate-500'}`}>
            <input
              type="checkbox"
              checked={Boolean(syncChartColors)}
              onChange={(e) => onToggleSyncChartColors(e.target.checked)}
              className="rounded border-slate-300"
            />
            Sync chart colors
          </label>
        )}
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        {FORMAT_STYLE_PACKS.map((pack) => {
          const active = activePackId === pack.id
          return (
            <button
              key={pack.id}
              type="button"
              onClick={() => onSelect(pack.id)}
              title={pack.subtitle}
              className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-left transition-all cursor-pointer ${
                active
                  ? dark
                    ? 'border-orange-500/70 bg-orange-500/15 text-white'
                    : 'border-indigo-500 bg-indigo-50/70 text-slate-900 shadow-2xs'
                  : dark
                    ? 'border-gray-800 bg-gray-950/70 text-gray-300 hover:border-gray-700 hover:text-white'
                    : 'border-slate-200 bg-slate-50/60 text-slate-700 hover:border-slate-300 hover:bg-white'
              }`}
            >
              <span className="flex -space-x-1 shrink-0">
                <span className="w-3 h-3 rounded-full border border-black/20" style={{ backgroundColor: pack.palette.background }} />
                <span className="w-3 h-3 rounded-full border border-black/20" style={{ backgroundColor: pack.cardBg }} />
                <span className="w-3 h-3 rounded-full border border-black/20" style={{ backgroundColor: pack.palette.primary }} />
              </span>
              <span className="text-[10px] font-medium truncate">{pack.name}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
