"use client"

import React, { useState, useEffect } from 'react'
import dynamic from 'next/dynamic'
import { Plus, Component, LayoutTemplate, Sliders, Layers, Loader2 } from 'lucide-react'
import { FormatBuilderProvider, useFormatBuilder } from './format-builder-context'
import { FormatBuilderToolbar } from './format-builder-toolbar'
import { FormatBuilderCanvas } from './format-builder-canvas'
import { FormatBuilderSidebar } from './format-builder-sidebar'
import { AddZonePanel } from './panels/add-zone-panel'
import { PresetsPanel } from './panels/presets-panel'
import { EditZoneSectionPanel } from './panels/edit-zone-section-panel'
import { EditGraphicsPanel } from './panels/edit-graphics-panel'
import { SelectionPanel } from './panels/selection-panel'
import { ModernPanelProvider } from '@/components/editor/modern-panel-context'
import { MobileStudioSheet } from '@/components/mobile/mobile-studio-sheet'
import { useIsMobile } from '@/lib/hooks/use-screen-dimensions'
import { useDecorationStore } from '@/lib/stores/decoration-store'
import { cn } from '@/lib/utils'
import type { FormatBuilderProps } from './format-builder-types'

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

type MobileBuilderTab = 'add-zone' | 'graphics' | 'presets' | 'edit' | 'layers'

const MOBILE_BUILDER_TABS: Array<{
  id: MobileBuilderTab
  label: string
  icon: React.ComponentType<{ className?: string }>
}> = [
  { id: 'add-zone', label: 'Add Zone', icon: Plus },
  { id: 'graphics', label: 'Graphics', icon: Component },
  { id: 'presets', label: 'Presets', icon: LayoutTemplate },
  { id: 'edit', label: 'Edit', icon: Sliders },
  { id: 'layers', label: 'Layers', icon: Layers },
]

function FormatBuilderInner() {
  const isMobile = useIsMobile()
  const [mobileTab, setMobileTab] = useState<MobileBuilderTab | null>(null)
  const [editMode, setEditMode] = useState<'zone' | 'graphics'>('zone')

  const { selectedZoneId, selectedZoneIds, setPanMode, setMarqueeMode } = useFormatBuilder()
  const drawingMode = useDecorationStore(s => s.drawingMode)
  const selectedShapeId = useDecorationStore(s => s.selectedShapeId)
  const selectedShapeIds = useDecorationStore(s => s.selectedShapeIds)

  const hasSelection = Boolean(selectedZoneId || selectedZoneIds.length > 0 || selectedShapeId || selectedShapeIds.length > 0)

  useEffect(() => {
    if (selectedShapeId || selectedShapeIds.length > 0) {
      setEditMode('graphics')
    } else if (selectedZoneId || selectedZoneIds.length > 0) {
      setEditMode('zone')
    }
  }, [selectedShapeId, selectedShapeIds.length, selectedZoneId, selectedZoneIds.length])

  useEffect(() => {
    if (isMobile && drawingMode) {
      setPanMode(false)
      setMarqueeMode(false)
    }
  }, [isMobile, drawingMode, setPanMode, setMarqueeMode])

  if (!isMobile) {
    return (
      <div className="flex h-full bg-gray-950 text-gray-100">
        {/* Canvas area (toolbar + canvas) */}
        <div className="flex-1 flex flex-col overflow-hidden">
          <FormatBuilderToolbar />
          <FormatBuilderCanvas />
        </div>
        {/* Right sidebar */}
        <FormatBuilderSidebar />
      </div>
    )
  }

  const activeMeta = MOBILE_BUILDER_TABS.find(t => t.id === mobileTab)

  return (
    <div className="flex flex-col h-dvh-screen w-full bg-gray-950 text-gray-100 overflow-hidden">
      <FormatBuilderToolbar />

      {/* Full-width Canvas + Non-modal Dark Split Sheet */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <FormatBuilderCanvas />
        </div>

        <MobileStudioSheet
          dark
          open={mobileTab !== null}
          onClose={() => setMobileTab(null)}
          title={activeMeta?.label || 'Tools'}
          icon={activeMeta?.icon}
          headerExtra={
            mobileTab === 'edit' ? (
              <div className="px-3 py-1.5 bg-gray-900 border-b border-gray-800 grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={() => setEditMode('zone')}
                  className={cn(
                    "py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer",
                    editMode === 'zone' ? "bg-gray-800 text-orange-300" : "text-gray-400"
                  )}
                >
                  Edit Zone
                </button>
                <button
                  type="button"
                  onClick={() => setEditMode('graphics')}
                  className={cn(
                    "py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer",
                    editMode === 'graphics' ? "bg-gray-800 text-indigo-300" : "text-gray-400"
                  )}
                >
                  Edit Graphics
                </button>
              </div>
            ) : undefined
          }
          bodyClassName={mobileTab === 'graphics' ? 'dark fb-graphics-dark bg-gray-950/80 text-gray-200 p-2.5' : undefined}
        >
          {mobileTab === 'add-zone' && <AddZonePanel embedded />}
          {mobileTab === 'graphics' && (
            <ModernPanelProvider enabled={true}>
              <EditorDecorationsPanel hideTopBar />
            </ModernPanelProvider>
          )}
          {mobileTab === 'presets' && <PresetsPanel />}
          {mobileTab === 'edit' && (
            editMode === 'graphics' ? <EditGraphicsPanel /> : <EditZoneSectionPanel embedded hideHeader />
          )}
          {mobileTab === 'layers' && <SelectionPanel />}
        </MobileStudioSheet>
      </div>

      {/* Slim Dark Bottom Tool Dock */}
      <nav
        aria-label="Format builder tools"
        className="h-14 pb-safe bg-gray-900 border-t border-gray-800 flex items-center justify-around px-1 shrink-0"
      >
        {MOBILE_BUILDER_TABS.map((tab) => {
          const Icon = tab.icon
          const active = mobileTab === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMobileTab(prev => prev === tab.id ? null : tab.id)}
              className={cn(
                "relative flex-1 flex flex-col items-center justify-center py-1.5 rounded-xl transition-colors cursor-pointer",
                active
                  ? "bg-gray-800 text-orange-400 font-semibold"
                  : "text-gray-400 hover:text-gray-200"
              )}
            >
              <Icon className="w-[18px] h-[18px] mb-0.5 shrink-0" />
              <span className="text-[11px] leading-tight whitespace-nowrap">{tab.label}</span>
              {tab.id === 'edit' && hasSelection && !active && (
                <span className="absolute top-1.5 right-3 w-1.5 h-1.5 rounded-full bg-orange-400" />
              )}
            </button>
          )
        })}
      </nav>
    </div>
  )
}

/**
 * Format Builder — Admin tool for creating and editing format skeletons.
 *
 * This is a skeleton builder, not a content editor. Admin defines:
 * - Canvas dimensions (size, aspect ratio)
 * - Zone layout (position, size of text/chart/stat/decoration/background zones)
 * - Zone styling (fonts, colors, alignment for when content is placed)
 * - AI Messages (instructions for content generation per zone)
 * - Color palette (applied to data visualization at render time)
 */
export function FormatBuilder({ adminMode = false, editFormat = null }: FormatBuilderProps) {
  return (
    <FormatBuilderProvider editFormat={editFormat} adminMode={adminMode}>
      <FormatBuilderInner />
    </FormatBuilderProvider>
  )
}

export default FormatBuilder
