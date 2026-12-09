"use client"

import React from 'react'
import { ArrowDown, ArrowDownToLine, ArrowUp, ArrowUpToLine, Layers } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { ZoneLayerAction } from './format-builder-utils'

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
