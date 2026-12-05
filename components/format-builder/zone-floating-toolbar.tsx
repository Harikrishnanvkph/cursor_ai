"use client"

import React from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowUpToLine,
  Copy,
  CopyPlus,
  Eye,
  EyeOff,
  Layers,
  Lock,
  Trash2,
  Unlock,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { toast } from 'sonner'
import type { FormatZone } from '@/lib/format-types'
import { hasBindingTokens } from '@/lib/data-binding'
import { getZoneLabel, type ZoneLayerAction } from './format-builder-utils'

interface LayerOrderMenuProps {
  onAction: (action: ZoneLayerAction) => void
  label?: string
  title?: string
  align?: 'start' | 'end'
  side?: 'top' | 'bottom'
  triggerClassName?: string
  iconClassName?: string
  contentClassName?: string
}

/** Shared 4-way stacking-order menu (Bring to Front / Forward / Backward / Back). */
export function LayerOrderMenu({
  onAction,
  label = 'Order',
  title = 'Order',
  align = 'end',
  side = 'bottom',
  triggerClassName = 'h-5 w-5 flex items-center justify-center rounded text-gray-400 hover:text-white hover:bg-gray-700/70 transition-colors',
  iconClassName = 'w-3 h-3',
  contentClassName = 'w-40 rounded-lg z-[9999]',
}: LayerOrderMenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className={triggerClassName} title={title}>
          <Layers className={iconClassName} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align={align}
        side={side}
        className={contentClassName}
        onClick={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <DropdownMenuLabel className="text-[10px] uppercase tracking-wider text-slate-400 py-1">
          {label}
        </DropdownMenuLabel>
        <DropdownMenuItem onClick={() => onAction('front')}>
          <ArrowUpToLine className="h-3.5 w-3.5 mr-2" /> Bring to Front
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => onAction('forward')}>
          <ArrowUp className="h-3.5 w-3.5 mr-2" /> Bring Forward
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => onAction('backward')}>
          <ArrowDown className="h-3.5 w-3.5 mr-2" /> Send Backward
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => onAction('back')}>
          <ArrowDownToLine className="h-3.5 w-3.5 mr-2" /> Send to Back
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

interface ZoneFloatingToolbarProps {
  zone: FormatZone
  zoom: number
  canvasWidth: number
  overlayContainer: HTMLDivElement | null
  isInteracting: boolean
  onToggleLock: (id: string) => void
  onToggleVisibility: (id: string) => void
  onDuplicate: (id: string) => void
  onDuplicateIncrementRank: (id: string) => void
  onReorderLayer: (id: string, action: ZoneLayerAction) => void
  onDelete: (id: string) => void
}

function hasIncrementableBinding(zone: FormatZone): boolean {
  const z = zone as Record<string, any>
  if (z.type === 'text') return hasBindingTokens(z.content)
  if (z.type === 'stat') return Boolean(z.valueBinding || z.labelBinding || z.colorBinding)
  if (z.type === 'image') return Boolean(z.imageBinding) && z.imageBinding?.sourceType !== 'ai_generated'
  return false
}

/**
 * Floating dark-mode action bar rendered over the selected FormatZone inside the canvas overlay,
 * providing parity with DecorationToolbar (Lock, Visibility, Copy, Rank-Copy, Order, Delete).
 */
export function ZoneFloatingToolbar({
  zone,
  zoom,
  canvasWidth,
  overlayContainer,
  isInteracting,
  onToggleLock,
  onToggleVisibility,
  onDuplicate,
  onDuplicateIncrementRank,
  onReorderLayer,
  onDelete,
}: ZoneFloatingToolbarProps) {
  if (isInteracting || !overlayContainer || !zone.position || zone.type === 'background') {
    return null
  }

  const pos = zone.position
  const showIncrementCopy = hasIncrementableBinding(zone)
  const buttonCount = showIncrementCopy ? 6 : 5
  const approxWidth = buttonCount * 34 + 12
  const rawCenterX = (pos.x + pos.width / 2) * zoom - approxWidth / 2
  const maxX = Math.max(8, canvasWidth * zoom - approxWidth - 8)
  const screenX = Math.round(Math.max(8, Math.min(rawCenterX, maxX)))

  const topAbove = Math.round(pos.y * zoom - 44)
  const placeBelow = topAbove < 10
  const screenY = placeBelow ? Math.round((pos.y + pos.height) * zoom + 8) : topAbove
  const popoverSide: 'top' | 'bottom' = placeBelow ? 'bottom' : 'top'

  const isLocked = Boolean(zone.locked)
  const isHidden = zone.visible === false
  const zoneLabel = getZoneLabel(zone)

  const btnBase =
    'h-8 w-8 p-0 rounded-lg hover:bg-gray-800 text-gray-200 hover:text-white shrink-0'

  const handleDelete = () => {
    if (isLocked) {
      toast.info('Object is locked — unlock before deleting')
      return
    }
    onDelete(zone.id)
  }

  return createPortal(
    <div
      data-export-ignore="true"
      className="absolute z-[60]"
      style={{
        left: screenX,
        top: screenY,
        width: 'max-content',
      }}
      onMouseDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="relative flex flex-nowrap items-center gap-0.5 bg-gray-950/95 opacity-100 rounded-xl shadow-xl border border-gray-700/90 p-0.5 w-fit shrink-0">
        {showIncrementCopy && (
          <Button
            variant="ghost"
            size="sm"
            className="h-8 w-8 p-0 rounded-lg hover:bg-sky-500/20 text-sky-400 shrink-0"
            onClick={() => onDuplicateIncrementRank(zone.id)}
            title={`Duplicate ${zoneLabel} & Increment Rank (+1)`}
          >
            <CopyPlus className="w-3.5 h-3.5" />
          </Button>
        )}

        <Button
          variant="ghost"
          size="sm"
          className={
            isLocked
              ? 'h-8 w-8 p-0 rounded-lg bg-amber-500/20 text-amber-400 hover:bg-amber-500/30 shrink-0'
              : btnBase
          }
          onClick={() => onToggleLock(zone.id)}
          title={isLocked ? 'Unlock Zone' : 'Lock Zone'}
        >
          {isLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
        </Button>

        <Button
          variant="ghost"
          size="sm"
          className={
            isHidden
              ? 'h-8 w-8 p-0 rounded-lg bg-gray-800 text-gray-400 hover:text-white shrink-0'
              : btnBase
          }
          onClick={() => onToggleVisibility(zone.id)}
          title={isHidden ? 'Show Zone' : 'Hide Zone'}
        >
          {isHidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
        </Button>

        <Button
          variant="ghost"
          size="sm"
          className={btnBase}
          onClick={() => onDuplicate(zone.id)}
          title="Duplicate Zone"
        >
          <Copy className="w-3.5 h-3.5" />
        </Button>

        <LayerOrderMenu
          align="start"
          side={popoverSide}
          triggerClassName={`inline-flex items-center justify-center ${btnBase}`}
          iconClassName="w-3.5 h-3.5"
          contentClassName="w-44 rounded-xl z-[9999]"
          onAction={(action) => onReorderLayer(zone.id, action)}
        />

        <Button
          variant="ghost"
          size="sm"
          className={`h-8 w-8 p-0 rounded-lg hover:bg-red-500/20 text-gray-200 hover:text-red-400 shrink-0 ${
            isLocked ? 'opacity-40 cursor-not-allowed' : ''
          }`}
          onClick={handleDelete}
          title={isLocked ? 'Unlock before deleting' : 'Delete Zone'}
        >
          <Trash2 className="w-3.5 h-3.5" />
        </Button>
      </div>
    </div>,
    overlayContainer
  )
}
