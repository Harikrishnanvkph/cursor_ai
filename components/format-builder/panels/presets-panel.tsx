"use client"

import React, { useMemo, useState } from 'react'
import { LayoutTemplate, Sparkles, Database } from 'lucide-react'
import { useFormatBuilder } from '../format-builder-context'
import { useDecorationStore } from '@/lib/stores/decoration-store'
import { ensureZoneFontsLoaded } from '@/lib/typography-registry'
import { StylePackStrip } from '@/components/panels/template-panels/style-pack-strip'
import {
  PRESET_DEFINITIONS,
  computeStaggeredAnchorY,
  getNextRankFromZones,
  type PresetCategory,
  type PresetDefinition,
} from '../format-builder-presets'

const FILTER_OPTIONS: { id: PresetCategory; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'editorial', label: 'Editorial' },
  { id: 'corporate', label: 'Corporate' },
  { id: 'infographic', label: 'Infographic' },
  { id: 'social', label: 'Social' },
  { id: 'bound', label: 'Data' },
]

function PresetThumbnail({ presetId }: { presetId: string }) {
  switch (presetId) {
    case 'top-image-hero':
      return (
        <div className="w-full h-14 rounded-md bg-gray-950/90 border border-gray-800 p-1.5 flex flex-col justify-between gap-1">
          <div className="w-full h-6 rounded-sm bg-cyan-500/20 border border-cyan-500/35 flex items-center justify-center">
            <div className="w-2.5 h-2.5 rounded-full bg-cyan-400/70" />
          </div>
          <div className="space-y-0.5 flex flex-col items-center">
            <div className="w-3/4 h-1.5 rounded-full bg-emerald-400/75" />
            <div className="w-1/2 h-1 rounded-full bg-gray-600" />
          </div>
        </div>
      )
    case 'left-photo-story':
      return (
        <div className="w-full h-14 rounded-md bg-gray-950/90 border border-gray-800 p-1.5 flex items-center gap-1.5">
          <div className="w-9 h-full rounded-sm bg-cyan-500/20 border border-cyan-500/35 shrink-0 flex items-center justify-center">
            <div className="w-2.5 h-2.5 rounded-sm bg-cyan-400/70" />
          </div>
          <div className="flex-1 space-y-1">
            <div className="w-4/5 h-1.5 rounded-full bg-emerald-400/75" />
            <div className="w-full h-1 rounded-full bg-gray-600" />
            <div className="w-2/3 h-1 rounded-full bg-gray-700" />
          </div>
        </div>
      )
    case 'quote-avatar':
      return (
        <div className="w-full h-14 rounded-md bg-gray-950/90 border border-gray-800 p-1.5 flex items-center gap-2">
          <div className="w-7 h-7 rounded-full bg-cyan-500/20 border border-cyan-500/40 shrink-0" />
          <div className="flex-1 space-y-1">
            <div className="w-full h-1.5 rounded-full bg-purple-400/80" />
            <div className="w-4/5 h-1 rounded-full bg-purple-400/45" />
            <div className="w-1/2 h-1 rounded-full bg-amber-400/60" />
          </div>
        </div>
      )
    case 'ranked-profile-row':
      return (
        <div className="w-full h-14 rounded-md bg-gray-950/90 border border-gray-800 p-1.5 flex items-center gap-1.5">
          <div className="w-7 h-7 rounded-full bg-sky-500/20 border border-sky-400/40 shrink-0" />
          <div className="flex-1 space-y-1">
            <div className="w-4/5 h-1.5 rounded-full bg-sky-400/80" />
            <div className="w-3/5 h-1 rounded-full bg-gray-600" />
          </div>
          <div className="w-7 h-5 rounded bg-amber-500/20 border border-amber-400/40 shrink-0" />
        </div>
      )
    case 'flag-stat-card':
      return (
        <div className="w-full h-14 rounded-md bg-gray-950/90 border border-gray-800 p-1.5 flex flex-col justify-center gap-1.5">
          <div className="flex items-center gap-1.5">
            <div className="w-5 h-3.5 rounded-[2px] bg-sky-500/25 border border-sky-400/45 shrink-0" />
            <div className="flex-1 h-1.5 rounded-full bg-gray-300/75" />
          </div>
          <div className="flex items-center gap-1.5">
            <div className="w-10 h-2.5 rounded bg-amber-500/30 border border-amber-400/40" />
            <div className="w-6 h-1.5 rounded-full bg-gray-500" />
          </div>
        </div>
      )
    case 'spotlight-ai-card':
      return (
        <div className="w-full h-14 rounded-md bg-gray-950/90 border border-gray-800 p-1.5 flex flex-col justify-between gap-1">
          <div className="w-full h-5 rounded-sm bg-sky-500/20 border border-sky-400/35" />
          <div className="w-2/3 mx-auto h-1.5 rounded-full bg-sky-400/80" />
          <div className="w-4/5 mx-auto h-1 rounded-full bg-purple-400/60" />
        </div>
      )
    case 'editorial-masthead':
      return (
        <div className="w-full h-14 rounded-md bg-gray-950/90 border border-gray-800 p-1.5 flex flex-col justify-between">
          <div className="w-1/2 h-1 rounded-full bg-amber-400/70" />
          <div className="w-4 h-0.5 bg-sky-400 rounded-full" />
          <div className="space-y-0.5">
            <div className="w-11/12 h-2 rounded-sm bg-gray-100/85" />
            <div className="w-3/4 h-1 rounded-full bg-gray-500" />
          </div>
        </div>
      )
    case 'executive-kpi-strip':
      return (
        <div className="w-full h-14 rounded-md bg-gray-950/90 border border-gray-800 p-1.5 flex items-center">
          <div className="w-full h-10 rounded bg-slate-800/75 border border-slate-700/70 grid grid-cols-3 divide-x divide-slate-700/80 items-center px-1">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex flex-col items-center gap-1 px-0.5">
                <div className="w-4 h-0.5 rounded bg-gray-500" />
                <div className={`w-6 h-2 rounded-sm ${i === 0 ? 'bg-sky-400/80' : i === 2 ? 'bg-amber-400/80' : 'bg-gray-200/80'}`} />
                <div className="w-5 h-0.5 rounded bg-gray-600" />
              </div>
            ))}
          </div>
        </div>
      )
    case 'financial-head-to-head':
      return (
        <div className="w-full h-14 rounded-md bg-gray-950/90 border border-gray-800 p-1.5 flex flex-col justify-between">
          <div className="grid grid-cols-2 gap-1.5 flex-1 items-center">
            <div className="flex items-center gap-1 pl-0.5 border-l-2 border-sky-400">
              <div className="space-y-1 flex-1">
                <div className="w-full h-1 rounded bg-sky-400/80" />
                <div className="w-3/4 h-2 rounded-sm bg-gray-200/80" />
              </div>
            </div>
            <div className="flex items-center gap-1 pl-0.5 border-l-2 border-purple-400">
              <div className="space-y-1 flex-1">
                <div className="w-full h-1 rounded bg-gray-400/80" />
                <div className="w-3/4 h-2 rounded-sm bg-gray-200/80" />
              </div>
            </div>
          </div>
          <div className="w-full h-2 rounded bg-slate-800/90 border border-slate-700/60" />
        </div>
      )
    case 'verified-ai-takeaway':
      return (
        <div className="w-full h-14 rounded-md bg-gray-950/90 border border-gray-800 p-1.5 flex items-stretch">
          <div className="w-full rounded bg-slate-800/75 border border-slate-700/70 flex overflow-hidden">
            <div className="w-1 bg-amber-400 shrink-0" />
            <div className="flex-1 p-1.5 flex flex-col justify-between">
              <div className="w-8 h-2 rounded-sm bg-amber-400/85" />
              <div className="space-y-1">
                <div className="w-full h-1 rounded-full bg-purple-300/75" />
                <div className="w-4/5 h-1 rounded-full bg-purple-300/50" />
              </div>
            </div>
          </div>
        </div>
      )
    case 'podium-top-3':
      return (
        <div className="w-full h-14 rounded-md bg-gray-950/90 border border-gray-800 p-1.5 grid grid-cols-3 gap-1 items-end">
          <div className="h-10 rounded-sm bg-slate-800/90 border-t-2 border-sky-400 p-1 flex flex-col items-center justify-between">
            <div className="w-2.5 h-2.5 rounded-full bg-sky-400/40" />
            <div className="w-5 h-1 rounded bg-gray-300/75" />
          </div>
          <div className="h-8 rounded-sm bg-slate-800/80 border-t-2 border-purple-400 p-1 flex flex-col items-center justify-between">
            <div className="w-2 h-2 rounded-full bg-purple-400/40" />
            <div className="w-5 h-1 rounded bg-gray-400/70" />
          </div>
          <div className="h-7 rounded-sm bg-slate-800/70 border-t-2 border-amber-400 p-1 flex flex-col items-center justify-between">
            <div className="w-2 h-2 rounded-full bg-amber-400/40" />
            <div className="w-4 h-1 rounded bg-gray-500/70" />
          </div>
        </div>
      )
    case 'swiss-spectrum-extremes':
      return (
        <div className="w-full h-14 rounded-md bg-gray-950/90 border border-gray-800 p-1.5 flex items-center">
          <div className="w-full h-10 rounded bg-slate-800/70 border border-slate-700/70 px-1.5 flex items-center justify-between gap-1">
            <div className="space-y-1 w-7">
              <div className="w-full h-1 rounded bg-sky-400" />
              <div className="w-5 h-2 rounded-sm bg-gray-100/80" />
            </div>
            <div className="flex-1 flex flex-col items-center gap-1">
              <div className="w-7 h-1.5 rounded bg-slate-700" />
              <div className="w-full h-px bg-gray-600" />
            </div>
            <div className="space-y-1 w-7 flex flex-col items-end">
              <div className="w-full h-1 rounded bg-gray-500" />
              <div className="w-5 h-2 rounded-sm bg-gray-400/80" />
            </div>
          </div>
        </div>
      )
    case 'minimal-report-footer':
      return (
        <div className="w-full h-14 rounded-md bg-gray-950/90 border border-gray-800 p-2 flex flex-col justify-end">
          <div className="border-t border-slate-700 pt-1.5 flex items-center justify-between gap-1">
            <div className="w-10 h-1 rounded bg-gray-500" />
            <div className="w-5 h-1 rounded bg-gray-600" />
            <div className="w-6 h-1 rounded bg-sky-400/75" />
          </div>
        </div>
      )
    case 'social-stat-poster':
    default:
      return (
        <div className="w-full h-14 rounded-md bg-gray-950/90 border border-gray-800 p-1.5 flex items-center justify-center">
          <div className="w-4/5 h-11 rounded-md bg-slate-800/85 border border-sky-500/50 p-1 flex flex-col items-center justify-between">
            <div className="w-8 h-1.5 rounded-full bg-sky-400" />
            <div className="w-10 h-2.5 rounded-sm bg-white/85" />
            <div className="w-12 h-1 rounded-full bg-purple-400/70" />
          </div>
        </div>
      )
  }
}

export function PresetsPanel() {
  const {
    skeleton,
    setSkeleton,
    setSelectedZoneIds,
    setPanMode,
    setMarqueeMode,
    commitZoneHistory,
    applyStylePack,
  } = useFormatBuilder()
  const setSelectedShapeId = useDecorationStore((s) => s.setSelectedShapeId)
  const [filter, setFilter] = useState<PresetCategory>('all')

  const nextRank = useMemo(() => getNextRankFromZones(skeleton.zones), [skeleton.zones])

  const visiblePresets = useMemo(
    () =>
      filter === 'all'
        ? PRESET_DEFINITIONS
        : filter === 'bound'
          ? PRESET_DEFINITIONS.filter((p) => p.category === 'bound' || p.isBound)
          : PRESET_DEFINITIONS.filter((p) => p.category === filter),
    [filter]
  )

  const handleApplyPreset = (preset: PresetDefinition) => {
    commitZoneHistory()
    const stamp = Date.now()
    const approxBlockHeight = preset.approxHeight ?? (preset.id === 'ranked-profile-row' ? 96 : 220)
    const defaultY = Math.round(skeleton.dimensions.height * (preset.defaultYRatio ?? 0.22))
    const anchorY = computeStaggeredAnchorY(skeleton.zones, skeleton.dimensions, defaultY, approxBlockHeight)

    const newZones = preset.buildZones({
      dims: skeleton.dimensions,
      palette: skeleton.colorPalette,
      nextRank,
      anchorY,
      stamp,
    })

    ensureZoneFontsLoaded(newZones)

    setSkeleton((prev) => ({
      ...prev,
      zones: [...prev.zones, ...newZones],
    }))
    setSelectedShapeId(null)
    setPanMode(false)
    setMarqueeMode(false)
    setSelectedZoneIds(newZones.map((z) => z.id))
  }

  return (
    <div className="p-2.5 space-y-2.5">
      <StylePackStrip
        variant="dark"
        activePackId={skeleton.stylePackId}
        onSelect={applyStylePack}
      />

      <div className="space-y-1.5">
        <p className="text-[9px] text-gray-500">
          Curated layout blocks with static, dynamic &amp; AI bindings
        </p>
        <div className="flex flex-wrap items-center gap-1 bg-gray-950 border border-gray-800 rounded-md p-1">
          {FILTER_OPTIONS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(item.id)}
              className={`px-1.5 py-0.5 rounded text-[9px] font-semibold transition-colors cursor-pointer ${
                filter === item.id
                  ? 'bg-orange-500/20 text-orange-300 border border-orange-500/40'
                  : 'text-gray-400 hover:text-gray-200 border border-transparent'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        {visiblePresets.map((preset) => (
          <button
            key={preset.id}
            type="button"
            onClick={() => handleApplyPreset(preset)}
            className="group text-left rounded-lg border border-gray-800 bg-gray-900/70 hover:bg-gray-800/80 hover:border-orange-500/45 p-2 transition-all flex flex-col gap-1.5 cursor-pointer"
          >
            <PresetThumbnail presetId={preset.id} />

            <div className="space-y-0.5 min-w-0">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] font-semibold text-gray-200 group-hover:text-white truncate">
                  {preset.name}
                </span>
                <span className="flex items-center gap-0.5 shrink-0">
                  {preset.hasAi && (
                    <span title="Grounded AI prompt binding">
                      <Sparkles className="w-2.5 h-2.5 text-purple-400" />
                    </span>
                  )}
                  {(preset.isBound || preset.category === 'bound') && (
                    <span title="Dynamic data binding">
                      <Database className="w-2.5 h-2.5 text-sky-400" />
                    </span>
                  )}
                </span>
              </div>
              <p className="text-[9px] text-gray-500 leading-tight line-clamp-2">
                {preset.description}
              </p>
              {preset.autoRank && (
                <span className="inline-block text-[8px] font-mono font-semibold text-sky-300 bg-sky-500/15 border border-sky-500/30 rounded px-1 py-px">
                  Inserts Rank #{nextRank}
                </span>
              )}
            </div>
          </button>
        ))}
      </div>

      <div className="flex items-center gap-1.5 text-[9px] text-gray-500 px-1 pt-0.5">
        <LayoutTemplate className="w-3 h-3 text-orange-400/80 shrink-0" />
        <span>All inserted zones stay grouped so you can drag them together.</span>
      </div>
    </div>
  )
}
