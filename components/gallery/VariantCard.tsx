"use client"

import React, { useRef, useState, useEffect, memo } from "react"
import { Check, StickyNote } from "lucide-react"
import type { FormatBlueprintRow, RenderedFormat } from "@/lib/format-types"
import { FormatRenderer } from "./FormatRenderer"
import { getStandardAspectRatio } from "@/lib/utils/dimension-utils"
import { cn } from "@/lib/utils"

// Zone type -> color mapping for skeleton-only fallback (before IntersectionObserver hydration)
const ZONE_COLORS: Record<string, { bg: string; border: string }> = {
  chart:      { bg: 'rgba(79, 70, 229, 0.22)', border: '#4f46e5' },
  text:       { bg: 'rgba(16, 185, 129, 0.18)', border: '#10b981' },
  stat:       { bg: 'rgba(245, 158, 11, 0.22)', border: '#f59e0b' },
  background: { bg: 'rgba(99, 102, 241, 0.12)', border: '#6366f1' },
  decoration: { bg: 'rgba(100, 116, 139, 0.12)', border: '#64748b' },
}

interface VariantCardProps {
  format: FormatBlueprintRow
  onSelect: (formatId: string) => void
  onOpenNotes?: (formatId: string) => void
  hasNotes?: boolean
  isSelected?: boolean
  renderedVariant?: RenderedFormat
  /** Safe inner stage width in px computed from the grid container so scaled previews never clip */
  maxPreviewWidth?: number
}

function VariantCardInner({
  format,
  onSelect,
  onOpenNotes,
  hasNotes = false,
  isSelected = false,
  renderedVariant,
  maxPreviewWidth = 340,
}: VariantCardProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [isVisible, setIsVisible] = useState(false)
  const [isHydrated, setIsHydrated] = useState(false)

  // Only mount live chart canvases when card approaches or enters viewport
  useEffect(() => {
    if (typeof window === 'undefined' || !('IntersectionObserver' in window)) {
      setIsVisible(true)
      setIsHydrated(true)
      return
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setIsVisible(true)
          observer.disconnect()
        }
      },
      { rootMargin: '200px' }
    )

    if (containerRef.current) observer.observe(containerRef.current)
    return () => observer.disconnect()
  }, [])

  // Defer live FormatRenderer mount by 1 frame so gallery opens instantaneously
  useEffect(() => {
    if (!isVisible) return
    const raf = requestAnimationFrame(() => setIsHydrated(true))
    return () => cancelAnimationFrame(raf)
  }, [isVisible])

  const skeleton = format.skeleton as any
  const zones = skeleton?.zones || []
  const dims = format.dimensions
  const palette = skeleton?.colorPalette

  const previewW = Math.max(180, maxPreviewWidth)
  const previewH = 232
  const scale = Math.min(previewW / dims.width, previewH / dims.height, 1)
  const scaledW = Math.floor(dims.width * scale)
  const scaledH = Math.floor(dims.height * scale)
  const aspectLabel = (dims.aspect || (dims.width && dims.height))
    ? getStandardAspectRatio(dims.width, dims.height, dims.aspect)
    : null

  return (
    <div
      ref={containerRef}
      role="button"
      tabIndex={0}
      onClick={() => onSelect(format.id)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onSelect(format.id)
        }
      }}
      className={cn(
        "group relative flex flex-col rounded-xl border bg-white overflow-hidden text-left w-full cursor-pointer transition-[border-color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500",
        isSelected
          ? "border-indigo-500 ring-2 ring-indigo-500/20 shadow-sm"
          : "border-slate-200/80 hover:border-indigo-300 hover:shadow-md"
      )}
    >
      {/* Template Canvas Preview Stage (shrink-0 prevents Flexbox from clipping scaled child) */}
      <div className="relative w-full h-64 flex items-center justify-center bg-slate-50/90 border-b border-slate-100 overflow-hidden p-3">
        <div
          className="relative shrink-0 rounded-md overflow-hidden shadow-xs bg-white ring-1 ring-slate-900/10"
          style={{ width: scaledW, height: scaledH }}
        >
          {renderedVariant && isHydrated ? (
            <div
              style={{
                width: dims.width,
                height: dims.height,
                transform: `scale(${scale})`,
                transformOrigin: 'top left',
                pointerEvents: 'none',
              }}
            >
              <FormatRenderer
                rendered={renderedVariant}
                scale={1}
                className="w-full h-full"
                renderLocalCanvas={true}
              />
            </div>
          ) : (
            <div
              style={{
                width: dims.width,
                height: dims.height,
                transform: `scale(${scale})`,
                transformOrigin: 'top left',
                pointerEvents: 'none',
                backgroundColor: palette?.background || '#f8fafc',
                position: 'relative',
              }}
            >
              {zones
                .filter((z: any) => z.position)
                .map((zone: any) => {
                  const colors = ZONE_COLORS[zone.type] || ZONE_COLORS.decoration
                  return (
                    <div
                      key={zone.id}
                      className="absolute flex items-center justify-center overflow-hidden"
                      style={{
                        left: zone.position.x,
                        top: zone.position.y,
                        width: zone.position.width,
                        height: zone.position.height,
                        backgroundColor: colors.bg,
                        border: `2px solid ${colors.border}`,
                      }}
                    />
                  )
                })}
            </div>
          )}
        </div>

        {/* Crisp Hover Action Overlay */}
        <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-slate-950/35 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-150 flex items-end justify-center pb-3 pointer-events-none">
          <span className="inline-flex items-center gap-1.5 text-white text-xs font-semibold px-3.5 py-1.5 rounded-lg bg-indigo-600 shadow-sm whitespace-nowrap">
            {isSelected ? (
              <>
                <Check className="w-3.5 h-3.5" strokeWidth={2.5} />
                Selected
              </>
            ) : (
              'Select Template'
            )}
          </span>
        </div>

        {/* Active Template Pill */}
        {isSelected && (
          <div className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-600 text-white text-[10px] font-semibold shadow-sm z-30 whitespace-nowrap">
            <Check className="w-3 h-3" strokeWidth={2.5} />
            <span>Active</span>
          </div>
        )}
      </div>

      {/* Metadata Footer */}
      <div className="px-3.5 py-2.5 flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-xs sm:text-sm font-semibold text-slate-800 truncate flex-1">
            {format.name}
          </h4>
          {aspectLabel && (
            <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200/60 font-semibold shrink-0 tabular-nums whitespace-nowrap">
              {aspectLabel}
            </span>
          )}
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600 font-medium tabular-nums whitespace-nowrap">
              {dims.width}×{dims.height}
            </span>
            <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600 font-medium capitalize truncate whitespace-nowrap">
              {format.category}
            </span>
          </div>

          {onOpenNotes && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onOpenNotes(format.id)
              }}
              title={hasNotes ? "Edit AI generation notes" : "Inspect zones & add AI notes"}
              aria-label="Template structure & AI notes"
              className={cn(
                "p-1 rounded-md text-[10px] transition-colors cursor-pointer shrink-0",
                hasNotes
                  ? "bg-amber-50 text-amber-700 border border-amber-200"
                  : "text-slate-400 hover:text-indigo-600 hover:bg-indigo-50"
              )}
            >
              <StickyNote className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

export const VariantCard = memo(VariantCardInner, (prev, next) => {
  return (
    prev.format.id === next.format.id &&
    prev.isSelected === next.isSelected &&
    prev.hasNotes === next.hasNotes &&
    prev.maxPreviewWidth === next.maxPreviewWidth &&
    prev.format.name === next.format.name &&
    prev.renderedVariant === next.renderedVariant
  )
})
