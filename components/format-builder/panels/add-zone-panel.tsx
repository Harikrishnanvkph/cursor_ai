"use client"

import React, { useState } from 'react'
import { Plus, BarChart3, Type, Hash, Image, ImageIcon, ChevronRight, ChevronDown } from 'lucide-react'
import { useFormatBuilder } from '../format-builder-context'
import { TEXT_ROLES, STAT_ROLES } from '../format-builder-utils'
import { PanelSection } from './panel-section'
import type { ZoneType, ImagePlaceholderShape } from '@/lib/format-types'
import { IMAGE_SHAPE_DEFINITIONS } from '@/lib/format-image-shapes'
import { ImageShapeIcon } from '../image-shape-icon'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

export function AddZonePanel({
  isOpen,
  onToggle,
  embedded = false,
}: {
  isOpen?: boolean
  onToggle?: () => void
  embedded?: boolean
}) {
  const { addZone } = useFormatBuilder()
  const [expandedType, setExpandedType] = useState<ZoneType | null>(null)
  const [imageShapesOpen, setImageShapesOpen] = useState(false)

  const toggleExpand = (type: ZoneType) => {
    setExpandedType(prev => prev === type ? null : type)
  }

  const inlineImageShapes = IMAGE_SHAPE_DEFINITIONS.filter(s => s.inlinePrimary)

  const handleAddImageShape = (shape: ImagePlaceholderShape) => {
    addZone('image', { shape })
    setImageShapesOpen(false)
  }

  const content = (
    <>
      <p className={`text-[9px] text-gray-500 mb-2 ${embedded ? '' : '-mt-1'}`}>
        Layout slots for text, charts, stats, and media
      </p>
      <div className="space-y-1">
        {/* Text — expands to show roles */}
        <ZoneTypeRow
          icon={<Type className="w-3.5 h-3.5" />}
          label="Text"
          color="emerald"
          expanded={expandedType === 'text'}
          hasSubMenu
          onClick={() => toggleExpand('text')}
        />
        {expandedType === 'text' && (
          <div className="pl-5 space-y-0.5">
            {TEXT_ROLES.map(r => (
              <button
                key={r.value}
                onClick={() => { addZone('text', { role: r.value }); setExpandedType(null) }}
                className="w-full text-left px-2.5 py-1.5 rounded text-[11px] text-gray-400 hover:bg-emerald-500/10 hover:text-emerald-400 transition-colors"
              >
                {r.label}
              </button>
            ))}
          </div>
        )}

        {/* Chart — direct add */}
        <ZoneTypeRow
          icon={<BarChart3 className="w-3.5 h-3.5" />}
          label="Chart"
          color="blue"
          onClick={() => addZone('chart')}
        />

        {/* Stat — expands to show roles */}
        <ZoneTypeRow
          icon={<Hash className="w-3.5 h-3.5" />}
          label="Stat"
          color="amber"
          expanded={expandedType === 'stat'}
          hasSubMenu
          onClick={() => toggleExpand('stat')}
        />
        {expandedType === 'stat' && (
          <div className="pl-5 space-y-0.5">
            {STAT_ROLES.map(r => (
              <button
                key={r.value}
                onClick={() => { addZone('stat', { role: r.value }); setExpandedType(null) }}
                className="w-full text-left px-2.5 py-1.5 rounded text-[11px] text-gray-400 hover:bg-amber-500/10 hover:text-amber-400 transition-colors"
              >
                {r.label}
              </button>
            ))}
          </div>
        )}

        {/* Background — direct add */}
        <ZoneTypeRow
          icon={<Image className="w-3.5 h-3.5" />}
          label="Background"
          color="purple"
          onClick={() => addZone('background')}
        />

        {/* Image — direct add + inline shape quick-pickers in the same row */}
        <div className="w-full flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium text-cyan-400 hover:bg-cyan-500/10 transition-colors">
          <button
            type="button"
            onClick={() => handleAddImageShape('rectangle')}
            className="flex items-center gap-2 text-left text-cyan-400 hover:text-cyan-300 transition-colors cursor-pointer shrink-0 py-0.5"
            title="Add Image placeholder (Rectangle)"
          >
            <ImageIcon className="w-3.5 h-3.5 shrink-0" />
            <span>Image</span>
          </button>

          <div className="flex items-center gap-0.5 shrink-0 bg-gray-950/75 border border-gray-800/90 rounded-md p-0.5">
            {inlineImageShapes.map((shapeDef) => (
              <button
                key={shapeDef.id}
                type="button"
                onClick={() => handleAddImageShape(shapeDef.id)}
                title={`${shapeDef.label} — ${shapeDef.description}`}
                aria-label={`Add ${shapeDef.label} image placeholder`}
                className="w-6 h-6 flex items-center justify-center rounded text-cyan-300/80 hover:text-white hover:bg-cyan-500/25 transition-colors cursor-pointer"
              >
                <ImageShapeIcon shape={shapeDef.id} className="w-3.5 h-3.5" />
              </button>
            ))}

            <Popover open={imageShapesOpen} onOpenChange={setImageShapesOpen}>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  title="More image placeholder shapes"
                  aria-label="More image placeholder shapes"
                  className={`w-5 h-6 flex items-center justify-center rounded transition-colors cursor-pointer ${
                    imageShapesOpen
                      ? 'bg-cyan-500/25 text-white'
                      : 'text-gray-400 hover:text-cyan-200 hover:bg-cyan-500/20'
                  }`}
                >
                  <ChevronDown className="w-3 h-3" />
                </button>
              </PopoverTrigger>
              <PopoverContent
                align="end"
                side="bottom"
                sideOffset={6}
                className="w-64 p-2.5 bg-gray-900 border-gray-800 text-gray-200 z-[150] shadow-2xl rounded-xl"
              >
                <div className="flex items-center justify-between mb-2 px-0.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                    Image Shapes
                  </span>
                  <span className="text-[9px] text-gray-500">Click to place</span>
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {IMAGE_SHAPE_DEFINITIONS.map((shapeDef) => (
                    <button
                      key={shapeDef.id}
                      type="button"
                      onClick={() => handleAddImageShape(shapeDef.id)}
                      className="flex items-center gap-2 px-2 py-1.5 rounded-md border border-gray-800/90 bg-gray-950/70 hover:bg-cyan-500/15 hover:border-cyan-500/40 text-left transition-colors cursor-pointer group"
                      title={shapeDef.description}
                    >
                      <ImageShapeIcon
                        shape={shapeDef.id}
                        className="w-4 h-4 text-cyan-400 group-hover:text-cyan-300 shrink-0"
                        filled
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] font-medium text-gray-200 group-hover:text-white truncate leading-tight">
                          {shapeDef.label}
                        </div>
                        <div className="text-[8px] text-gray-500 leading-tight">
                          {shapeDef.aspectLocked ? '1:1 locked' : 'Free size'}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </PopoverContent>
            </Popover>
          </div>
        </div>
      </div>
    </>
  )

  if (embedded) {
    return <div className="p-2.5">{content}</div>
  }

  return (
    <PanelSection title="Add Content Zone" icon={<Plus className="w-3.5 h-3.5" />} isOpen={isOpen} onToggle={onToggle}>
      {content}
    </PanelSection>
  )
}

function ZoneTypeRow({
  icon, label, color, expanded, hasSubMenu, onClick
}: {
  icon: React.ReactNode
  label: string
  color: string
  expanded?: boolean
  hasSubMenu?: boolean
  onClick: () => void
}) {
  const colorMap: Record<string, string> = {
    emerald: 'hover:bg-emerald-500/10 text-emerald-400',
    blue: 'hover:bg-blue-500/10 text-blue-400',
    amber: 'hover:bg-amber-500/10 text-amber-400',
    purple: 'hover:bg-purple-500/10 text-purple-400',
    cyan: 'hover:bg-cyan-500/10 text-cyan-400',
    pink: 'hover:bg-pink-500/10 text-pink-400',
  }

  const expandedBgMap: Record<string, string> = {
    emerald: 'bg-emerald-500/10',
    blue: 'bg-blue-500/10',
    amber: 'bg-amber-500/10',
    purple: 'bg-purple-500/10',
    cyan: 'bg-cyan-500/10',
    pink: 'bg-pink-500/10',
  }

  return (
    <button
      onClick={onClick}
      className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-md text-xs font-medium transition-colors ${colorMap[color] || ''} ${expanded ? (expandedBgMap[color] || '') : ''}`}
    >
      {icon}
      <span className="flex-1 text-left">{label}</span>
      {hasSubMenu && (
        <ChevronRight className={`w-3 h-3 text-gray-600 transition-transform ${expanded ? 'rotate-90' : ''}`} />
      )}
    </button>
  )
}
