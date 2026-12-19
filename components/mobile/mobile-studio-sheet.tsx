"use client"

import React, { useState, useRef, useEffect, useCallback } from "react"
import { ChevronUp, ChevronDown, X } from "lucide-react"
import { cn } from "@/lib/utils"
import { ModernPanelProvider } from "@/components/editor/modern-panel-context"
import { useSettingsStore, type MobileSheetSnap } from "@/lib/stores/settings-store"

export interface MobileStudioSheetProps {
  open: boolean
  onClose: () => void
  title: string
  icon?: React.ComponentType<{ className?: string }>
  snap?: MobileSheetSnap
  onSnapChange?: (snap: MobileSheetSnap) => void
  headerExtra?: React.ReactNode
  dark?: boolean
  bodyClassName?: string
  children: React.ReactNode
}

/**
 * Non-modal split/peek bottom sheet designed for live canvas editing on <= 767px.
 * Renders in-flow inside a flex column so the chart canvas above shrinks cleanly
 * and ResizeObserver re-centers 100% of the chart in the visible upper half.
 * Drag gestures are bound strictly to the header handle so Radix Sliders, Selects,
 * and scrolling inside the body never conflict.
 */
export function MobileStudioSheet({
  open,
  onClose,
  title,
  icon: Icon,
  snap: controlledSnap,
  onSnapChange,
  headerExtra,
  dark = false,
  bodyClassName,
  children,
}: MobileStudioSheetProps) {
  const defaultSnap = useSettingsStore((s) => s.mobileSheetDefaultSnap)
  const [internalSnap, setInternalSnap] = useState<MobileSheetSnap>(defaultSnap || "peek")

  const activeSnap = controlledSnap ?? internalSnap
  const setActiveSnap = useCallback(
    (next: MobileSheetSnap) => {
      if (controlledSnap === undefined) {
        setInternalSnap(next)
      }
      onSnapChange?.(next)
    },
    [controlledSnap, onSnapChange]
  )

  // Reset to user's preferred default snap each time sheet transitions closed -> open
  const prevOpenRef = useRef(false)
  useEffect(() => {
    if (open && !prevOpenRef.current && controlledSnap === undefined) {
      setInternalSnap(defaultSnap || "peek")
    }
    prevOpenRef.current = open
  }, [open, defaultSnap, controlledSnap])

  // Handle-only pointer drag tracking
  const dragStartYRef = useRef<number | null>(null)
  const [dragDeltaY, setDragDeltaY] = useState(0)

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // Ignore clicks on buttons inside the header
    if ((e.target as HTMLElement).closest("button")) return
    dragStartYRef.current = e.clientY
    setDragDeltaY(0)
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {}
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartYRef.current === null) return
    const delta = e.clientY - dragStartYRef.current
    setDragDeltaY(delta)
  }

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartYRef.current === null) return
    const delta = e.clientY - dragStartYRef.current
    dragStartYRef.current = null
    setDragDeltaY(0)
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {}

    const THRESHOLD = 45
    if (delta > THRESHOLD) {
      if (activeSnap === "full") {
        setActiveSnap("peek")
      } else {
        onClose()
      }
    } else if (delta < -THRESHOLD) {
      if (activeSnap === "peek") {
        setActiveSnap("full")
      }
    }
  }

  if (!open) return null

  const isDragging = dragDeltaY !== 0
  const baseHeight = activeSnap === "full" ? "min(80dvh, calc(100dvh - 112px))" : "46dvh"
  const dynamicHeight = isDragging
    ? `clamp(180px, calc(${baseHeight} - ${dragDeltaY}px), calc(100dvh - 108px))`
    : baseHeight

  return (
    <section
      aria-label={title}
      className={cn(
        "w-full max-w-2xl mx-auto shrink-0 flex flex-col rounded-t-2xl border-t overflow-hidden z-20 antialiased",
        !isDragging && "transition-[height] duration-200 ease-out",
        dark
          ? "bg-gray-900 border-gray-800 text-gray-100 shadow-[0_-10px_30px_rgba(0,0,0,0.45)]"
          : "bg-white border-slate-200/90 text-slate-900 shadow-[0_-8px_28px_rgba(15,23,42,0.08)]"
      )}
      style={{
        height: dynamicHeight,
        minHeight: activeSnap === "peek" ? "240px" : undefined,
        maxHeight: "calc(100dvh - 108px)",
      }}
    >
      {/* Drag Handle + Header Bar (ONLY this zone captures vertical drag) */}
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={cn(
          "shrink-0 select-none touch-none cursor-grab active:cursor-grabbing border-b",
          dark ? "border-gray-800 bg-gray-900" : "border-slate-100 bg-white"
        )}
      >
        <div className="flex justify-center pt-2 pb-1">
          <span
            className={cn(
              "w-10 h-1 rounded-full",
              dark ? "bg-gray-700" : "bg-slate-300"
            )}
          />
        </div>
        <div className="flex items-center justify-between gap-2 px-3.5 pb-2">
          <div className="flex items-center gap-2 min-w-0">
            {Icon && (
              <Icon
                className={cn(
                  "w-4 h-4 shrink-0",
                  dark ? "text-orange-400" : "text-[#7B4CE8]"
                )}
              />
            )}
            <h3
              className={cn(
                "text-xs font-semibold tracking-tight truncate",
                dark ? "text-gray-100" : "text-slate-800"
              )}
            >
              {title}
            </h3>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setActiveSnap(activeSnap === "full" ? "peek" : "full")}
              className={cn(
                "h-7 w-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer",
                dark
                  ? "text-gray-400 hover:text-gray-100 hover:bg-gray-800"
                  : "text-slate-500 hover:text-slate-800 hover:bg-slate-100"
              )}
              title={activeSnap === "full" ? "Half height (show live chart)" : "Expand panel"}
              aria-label={activeSnap === "full" ? "Collapse to peek height" : "Expand panel"}
            >
              {activeSnap === "full" ? (
                <ChevronDown className="w-4 h-4" />
              ) : (
                <ChevronUp className="w-4 h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              className={cn(
                "h-7 w-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer",
                dark
                  ? "text-gray-400 hover:text-gray-100 hover:bg-gray-800"
                  : "text-slate-500 hover:text-slate-800 hover:bg-slate-100"
              )}
              title="Close panel"
              aria-label="Close panel"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Optional Sticky Header Extra (e.g. Dataset / Group / Template Draft switcher) */}
      {headerExtra && <div className="shrink-0">{headerExtra}</div>}

      {/* Scrollable Body */}
      {dark ? (
        <div
          className={cn(
            "flex-1 min-h-0 overflow-y-auto overscroll-contain pb-safe",
            bodyClassName
          )}
        >
          {children}
        </div>
      ) : (
        <ModernPanelProvider>
          <div
            className={cn(
              "modern-tools-scope flex-1 min-h-0 overflow-y-auto overscroll-contain flex flex-col pb-safe",
              bodyClassName
            )}
          >
            {children}
          </div>
        </ModernPanelProvider>
      )}
    </section>
  )
}
