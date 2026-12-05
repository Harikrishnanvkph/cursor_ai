"use client"

import React, { useState, useRef, useEffect, useCallback } from 'react'
import dynamic from 'next/dynamic'
import { Plus, Component, GripHorizontal, Loader2, LayoutTemplate, Sliders, Shapes, Layers } from 'lucide-react'
import { AddZonePanel } from './panels/add-zone-panel'
import { PresetsPanel } from './panels/presets-panel'
import { EditZoneSectionPanel } from './panels/edit-zone-section-panel'
import { EditGraphicsPanel } from './panels/edit-graphics-panel'
import { SelectionPanel } from './panels/selection-panel'
import { ModernPanelProvider } from '@/components/editor/modern-panel-context'
import { useFormatBuilder } from './format-builder-context'
import { useDecorationStore } from '@/lib/stores/decoration-store'

const EditorDecorationsPanel = dynamic(
  () => import('@/components/panels/template-panels/decorations-panel').then(m => m.DecorationsPanel),
  {
    ssr: false,
    loading: () => (
      <div className="flex items-center justify-center py-8 text-slate-400">
        <Loader2 className="w-4 h-4 animate-spin" />
      </div>
    ),
  }
)

const DEFAULT_UPPER_PCT = 48
const MIN_UPPER_PCT = 18
const MAX_UPPER_PCT = 82

export function FormatBuilderSidebar() {
  const [upperTab, setUpperTab] = useState<'add-zone' | 'graphics' | 'presets'>('add-zone')
  const [lowerTab, setLowerTab] = useState<'edit-zone' | 'edit-graphics' | 'selection'>('edit-zone')
  const lowerTabRef = useRef(lowerTab)
  lowerTabRef.current = lowerTab
  const [upperPct, setUpperPct] = useState<number>(DEFAULT_UPPER_PCT)
  const [isResizing, setIsResizing] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  const { selectedZoneId, selectedZoneIds, setPanMode, setMarqueeMode } = useFormatBuilder()
  const drawingMode = useDecorationStore(s => s.drawingMode)
  const selectedShapeId = useDecorationStore(s => s.selectedShapeId)
  const selectedShapeIds = useDecorationStore(s => s.selectedShapeIds)

  // Auto-focus matching Lower Box tab when selecting a graphic vs a zone on canvas,
  // unless user explicitly opened the Selection & Layers tab.
  useEffect(() => {
    if (lowerTabRef.current === 'selection') return
    if (selectedShapeId || selectedShapeIds.length > 0) {
      setLowerTab('edit-graphics')
    }
  }, [selectedShapeId, selectedShapeIds.length])

  useEffect(() => {
    if (lowerTabRef.current === 'selection') return
    if (selectedZoneId || selectedZoneIds.length > 0) {
      setLowerTab('edit-zone')
    }
  }, [selectedZoneId, selectedZoneIds.length])

  // Selecting a drawing tool inside Graphics automatically exits canvas pan & marquee modes
  useEffect(() => {
    if (drawingMode) {
      setPanMode(false)
      setMarqueeMode(false)
    }
  }, [drawingMode, setPanMode, setMarqueeMode])

  const updateSplitFromClientY = useCallback((clientY: number) => {
    const el = containerRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    if (rect.height <= 0) return
    const pct = ((clientY - rect.top) / rect.height) * 100
    setUpperPct(Math.min(MAX_UPPER_PCT, Math.max(MIN_UPPER_PCT, pct)))
  }, [])

  const handleSliderPointerDown = useCallback((e: React.PointerEvent) => {
    e.preventDefault()
    setIsResizing(true)
    updateSplitFromClientY(e.clientY)
  }, [updateSplitFromClientY])

  useEffect(() => {
    if (!isResizing) return
    const prevCursor = document.body.style.cursor
    document.body.style.cursor = 'row-resize'

    const handlePointerMove = (e: PointerEvent) => {
      updateSplitFromClientY(e.clientY)
    }
    const handlePointerUp = () => {
      setIsResizing(false)
    }

    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', handlePointerUp)
    window.addEventListener('pointercancel', handlePointerUp)
    return () => {
      document.body.style.cursor = prevCursor
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', handlePointerUp)
      window.removeEventListener('pointercancel', handlePointerUp)
    }
  }, [isResizing, updateSplitFromClientY])

  const handleSliderKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      setUpperPct(p => Math.max(MIN_UPPER_PCT, p - 4))
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      setUpperPct(p => Math.min(MAX_UPPER_PCT, p + 4))
    }
  }

  return (
    <div
      ref={containerRef}
      className="w-[320px] h-full border-l border-gray-800 bg-gray-900/50 flex flex-col overflow-hidden shrink-0"
    >
      {/* ── Upper Box: Three Tabs (Add Zone | Graphics | Presets) ── */}
      <div
        className="flex flex-col min-h-0 overflow-hidden shrink-0"
        style={{ height: `${upperPct}%` }}
      >
        <div className="shrink-0 p-1.5 bg-gray-900/90 border-b border-gray-800">
          <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-gray-950/90 border border-gray-800/80">
            <button
              type="button"
              onClick={() => setUpperTab('add-zone')}
              className={`flex items-center justify-center gap-1 py-1.5 px-1.5 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                upperTab === 'add-zone'
                  ? 'bg-gray-800 text-white shadow-sm border border-gray-700/70'
                  : 'text-gray-400 hover:text-gray-200 border border-transparent'
              }`}
            >
              <Plus className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="truncate">Add Zone</span>
            </button>
            <button
              type="button"
              onClick={() => setUpperTab('graphics')}
              className={`flex items-center justify-center gap-1 py-1.5 px-1.5 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                upperTab === 'graphics'
                  ? 'bg-gray-800 text-white shadow-sm border border-gray-700/70'
                  : 'text-gray-400 hover:text-gray-200 border border-transparent'
              }`}
            >
              <Component className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
              <span className="truncate">Graphics</span>
            </button>
            <button
              type="button"
              onClick={() => setUpperTab('presets')}
              className={`flex items-center justify-center gap-1 py-1.5 px-1.5 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                upperTab === 'presets'
                  ? 'bg-gray-800 text-white shadow-sm border border-gray-700/70'
                  : 'text-gray-400 hover:text-gray-200 border border-transparent'
              }`}
            >
              <LayoutTemplate className="w-3.5 h-3.5 text-orange-400 shrink-0" />
              <span className="truncate">Presets</span>
            </button>
          </div>
        </div>

        <div
          className={`flex-1 min-h-0 overflow-y-auto ${
            upperTab === 'graphics' ? 'dark fb-graphics-dark bg-gray-950/60 text-gray-200 p-2.5' : ''
          }`}
        >
          {upperTab === 'add-zone' ? (
            <AddZonePanel embedded />
          ) : upperTab === 'graphics' ? (
            <ModernPanelProvider enabled={true}>
              <EditorDecorationsPanel hideTopBar />
            </ModernPanelProvider>
          ) : (
            <PresetsPanel />
          )}
        </div>
      </div>

      {/* ── Slider Resize Handle between Upper & Lower Boxes ── */}
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize upper and lower sidebar boxes"
        aria-valuenow={Math.round(upperPct)}
        aria-valuemin={MIN_UPPER_PCT}
        aria-valuemax={MAX_UPPER_PCT}
        tabIndex={0}
        onPointerDown={handleSliderPointerDown}
        onDoubleClick={() => setUpperPct(DEFAULT_UPPER_PCT)}
        onKeyDown={handleSliderKeyDown}
        title="Drag slider up or down to resize boxes (double-click to reset)"
        className={`relative h-3.5 shrink-0 flex items-center justify-center border-y cursor-row-resize select-none transition-colors group focus:outline-none focus-visible:ring-1 focus-visible:ring-orange-500 ${
          isResizing
            ? 'bg-orange-500/15 border-orange-500/50'
            : 'bg-gray-900 border-gray-800 hover:bg-gray-800 hover:border-orange-500/35'
        }`}
      >
        <div
          className={`w-10 h-1 rounded-full transition-colors flex items-center justify-center ${
            isResizing ? 'bg-orange-400' : 'bg-gray-600 group-hover:bg-orange-400/90'
          }`}
        />
        <GripHorizontal
          className={`w-3.5 h-3.5 ml-1.5 transition-colors ${
            isResizing ? 'text-orange-400' : 'text-gray-600 group-hover:text-orange-400'
          }`}
        />
        {isResizing && (
          <span className="absolute right-2 text-[9px] font-mono font-semibold text-orange-300 bg-gray-950/90 border border-orange-500/40 px-1.5 py-px rounded">
            {Math.round(upperPct)}% / {Math.round(100 - upperPct)}%
          </span>
        )}
      </div>

      {/* ── Lower Box: Three Tabs (Edit Zone | Edit Graphics | Selection) ── */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-gray-900/40">
        <div className="shrink-0 p-1.5 bg-gray-900/90 border-b border-gray-800">
          <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-gray-950/90 border border-gray-800/80">
            <button
              type="button"
              onClick={() => setLowerTab('edit-zone')}
              className={`flex items-center justify-center gap-1 py-1.5 px-1.5 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                lowerTab === 'edit-zone'
                  ? 'bg-gray-800 text-white shadow-sm border border-gray-700/70'
                  : 'text-gray-400 hover:text-gray-200 border border-transparent'
              }`}
            >
              <Sliders className="w-3.5 h-3.5 text-orange-400 shrink-0" />
              <span className="truncate">Edit Zone</span>
            </button>
            <button
              type="button"
              onClick={() => setLowerTab('edit-graphics')}
              className={`flex items-center justify-center gap-1 py-1.5 px-1.5 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                lowerTab === 'edit-graphics'
                  ? 'bg-gray-800 text-white shadow-sm border border-gray-700/70'
                  : 'text-gray-400 hover:text-gray-200 border border-transparent'
              }`}
            >
              <Shapes className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
              <span className="truncate">Edit Graphics</span>
            </button>
            <button
              type="button"
              onClick={() => setLowerTab('selection')}
              className={`flex items-center justify-center gap-1 py-1.5 px-1.5 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                lowerTab === 'selection'
                  ? 'bg-gray-800 text-white shadow-sm border border-gray-700/70'
                  : 'text-gray-400 hover:text-gray-200 border border-transparent'
              }`}
            >
              <Layers className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span className="truncate">Selection</span>
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {lowerTab === 'edit-zone' ? (
            <EditZoneSectionPanel embedded hideHeader />
          ) : lowerTab === 'edit-graphics' ? (
            <EditGraphicsPanel />
          ) : (
            <SelectionPanel />
          )}
        </div>
      </div>
    </div>
  )
}
