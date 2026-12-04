"use client"

import React, { useState, useRef, useCallback, useEffect } from "react"
import { Database } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import {
  DataBindingPicker,
  type DataBindingApplyResult,
  type DataBindingPickerProps,
} from "./DataBindingPicker"
import { cn } from "@/lib/utils"

const VIEWPORT_PAD = 12

export interface DataBindingPopoverProps
  extends Omit<DataBindingPickerProps, "onApply" | "onClear" | "onClose" | "onHeaderMouseDown"> {
  onApply: (result: DataBindingApplyResult) => void
  onClear?: () => void
  /** Optional callback when popover opens/closes (used by floating toolbars to hide while binding) */
  onOpenChange?: (open: boolean) => void
  /** Optional custom anchor box style so popover positions cleanly outside the target shape/zone */
  anchorStyle?: React.CSSProperties
  /** Visual state: shows active indicator dot when element already has a binding */
  isBound?: boolean
  /** Optional text label next to icon (omit for compact icon-only toolbar button) */
  triggerLabel?: string
  /** Optional custom trigger title/tooltip */
  title?: string
  /** Popover side */
  side?: "top" | "bottom" | "left" | "right"
  /** Popover align */
  align?: "start" | "center" | "end"
  /** Popover sideOffset */
  sideOffset?: number
  /** Trigger button className */
  triggerClassName?: string
  /** Custom trigger element */
  children?: React.ReactNode
}

export function DataBindingPopover({
  onApply,
  onClear,
  onOpenChange,
  anchorStyle,
  isBound = false,
  triggerLabel,
  title = "Bind dynamic chart data",
  side = "bottom",
  align = "end",
  sideOffset = 10,
  triggerClassName,
  theme = "light",
  children,
  ...pickerProps
}: DataBindingPopoverProps) {
  // `open` is the ONLY React state in this component. Dragging is applied straight to the
  // DOM node (no setState), so moving the popover never re-renders the heavy picker.
  const [open, setOpen] = useState(false)
  const openRef = useRef(false)
  const contentElRef = useRef<HTMLDivElement | null>(null)
  const offsetRef = useRef({ x: 0, y: 0 })
  const isDraggingRef = useRef(false)
  const cleanupClampRef = useRef<(() => void) | null>(null)

  const applyOffset = useCallback((x: number, y: number) => {
    offsetRef.current = { x, y }
    const el = contentElRef.current
    if (!el) return
    el.style.translate = x !== 0 || y !== 0 ? `${x}px ${y}px` : ""
  }, [])

  const hasTabs = pickerProps.targetKind !== "image"

  const clampToViewport = useCallback(
    (wrapperEl?: HTMLElement | null) => {
      if (!openRef.current || isDraggingRef.current) return
      const el = contentElRef.current
      if (!el) return
      const wrapper = wrapperEl ?? (el.closest("[data-radix-popper-content-wrapper]") as HTMLElement | null)
      // Ignore Radix's pre-position offscreen sentinel until Floating UI resolves placement
      if (wrapper?.style.transform?.includes("-200%")) return
      const r = el.getBoundingClientRect()
      if (r.width === 0 || r.height === 0) return
      const vw = window.innerWidth
      const vh = window.innerHeight
      let dx = 0
      let dy = 0
      if (r.right > vw - VIEWPORT_PAD) dx = vw - VIEWPORT_PAD - r.right
      if (r.left + dx < VIEWPORT_PAD) dx = VIEWPORT_PAD - r.left
      if (r.bottom > vh - VIEWPORT_PAD) dy = vh - VIEWPORT_PAD - r.bottom
      if (r.top + dy < VIEWPORT_PAD) dy = VIEWPORT_PAD - r.top
      if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
        applyOffset(Math.round(offsetRef.current.x + dx), Math.round(offsetRef.current.y + dy))
      }
    },
    [applyOffset]
  )

  // Callback ref fires the instant PopoverContent mounts inside Radix's portal so we clamp
  // before paint whenever Radix/Floating UI overflows the main axis (e.g. middle-screen triggers).
  const setContentRef = useCallback(
    (node: HTMLDivElement | null) => {
      if (node === contentElRef.current) return
      cleanupClampRef.current?.()
      cleanupClampRef.current = null
      contentElRef.current = node
      if (!node || !openRef.current) return

      const wrapper = node.closest("[data-radix-popper-content-wrapper]") as HTMLElement | null
      let rafId = 0
      const scheduleClamp = () => {
        cancelAnimationFrame(rafId)
        rafId = requestAnimationFrame(() => clampToViewport(wrapper))
      }

      let mutObserver: MutationObserver | null = null
      if (wrapper && typeof MutationObserver !== "undefined") {
        mutObserver = new MutationObserver(() => clampToViewport(wrapper))
        mutObserver.observe(wrapper, { attributes: true, attributeFilter: ["style"] })
      }

      let resObserver: ResizeObserver | null = null
      if (!hasTabs && typeof ResizeObserver !== "undefined") {
        resObserver = new ResizeObserver(scheduleClamp)
        resObserver.observe(node)
      }

      window.addEventListener("resize", scheduleClamp)
      clampToViewport(wrapper)
      scheduleClamp()

      cleanupClampRef.current = () => {
        cancelAnimationFrame(rafId)
        mutObserver?.disconnect()
        resObserver?.disconnect()
        window.removeEventListener("resize", scheduleClamp)
      }
    },
    [clampToViewport, hasTabs]
  )

  const handleOpenChange = useCallback(
    (next: boolean) => {
      openRef.current = next
      if (next) offsetRef.current = { x: 0, y: 0 } // content is freshly mounted on every open
      setOpen(next)
      onOpenChange?.(next)
    },
    [onOpenChange]
  )

  const handleHeaderMouseDown = useCallback(
    (e: React.MouseEvent) => {
      if (e.button !== 0) return
      const target = e.target as HTMLElement
      if (target.closest("button, input, select, a")) return
      const el = contentElRef.current
      if (!el) return
      e.preventDefault()
      e.stopPropagation()

      // Bounds are measured ONCE at drag start (no layout reads while moving)
      const rect = el.getBoundingClientRect()
      const vw = window.innerWidth
      const vh = window.innerHeight
      const minDx = VIEWPORT_PAD - rect.left
      const maxDx = Math.max(minDx, vw - VIEWPORT_PAD - rect.right)
      const minDy = VIEWPORT_PAD - rect.top
      const maxDy = Math.max(minDy, vh - VIEWPORT_PAD - rect.bottom)

      const startX = e.clientX
      const startY = e.clientY
      const initial = { ...offsetRef.current }
      let lastX = startX
      let lastY = startY
      let frame = 0
      isDraggingRef.current = true

      const paint = () => {
        frame = 0
        const dx = Math.max(minDx, Math.min(maxDx, lastX - startX))
        const dy = Math.max(minDy, Math.min(maxDy, lastY - startY))
        applyOffset(initial.x + dx, initial.y + dy)
      }

      const handleMove = (moveEvt: MouseEvent) => {
        lastX = moveEvt.clientX
        lastY = moveEvt.clientY
        if (!frame) frame = requestAnimationFrame(paint) // at most one DOM write per frame
      }

      const handleUp = () => {
        if (frame) {
          cancelAnimationFrame(frame)
          paint()
        }
        isDraggingRef.current = false
        window.removeEventListener("mousemove", handleMove)
        window.removeEventListener("mouseup", handleUp)
        document.body.style.userSelect = ""
      }

      document.body.style.userSelect = "none"
      window.addEventListener("mousemove", handleMove)
      window.addEventListener("mouseup", handleUp)
    },
    [applyOffset]
  )

  useEffect(() => {
    return () => {
      openRef.current = false
      cleanupClampRef.current?.()
      cleanupClampRef.current = null
      isDraggingRef.current = false
      document.body.style.userSelect = ""
    }
  }, [])

  const handleApply = useCallback(
    (result: DataBindingApplyResult) => {
      openRef.current = false
      onApply(result)
      handleOpenChange(false)
    },
    [onApply, handleOpenChange]
  )

  const handleClear = onClear
    ? () => {
        openRef.current = false
        onClear()
        handleOpenChange(false)
      }
    : undefined

  const handleClose = useCallback(() => handleOpenChange(false), [handleOpenChange])

  // Image bindings have no tab strip, so their height is naturally stable. Every other kind has
  // tabs of different heights -> use a FIXED height so switching tabs (e.g. Point -> AI) never
  // resizes the popover, which is what used to make Radix re-position it and look glitchy.
  const sizeStyle: React.CSSProperties = hasTabs
    ? { height: "min(440px, calc(100dvh - 24px))", animation: "none" }
    : { maxHeight: "min(440px, calc(100dvh - 24px))", animation: "none" }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      {anchorStyle && (
        <PopoverAnchor asChild>
          <div
            aria-hidden="true"
            style={{
              position: "absolute",
              pointerEvents: "none",
              ...anchorStyle,
            }}
          />
        </PopoverAnchor>
      )}
      <PopoverTrigger asChild>
        {children || (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            title={title}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className={cn(
              "relative h-7 px-2 gap-1 text-xs font-medium",
              isBound
                ? theme === "dark"
                  ? "text-orange-400 bg-orange-500/15 hover:bg-orange-500/25"
                  : "text-blue-700 bg-blue-50 hover:bg-blue-100"
                : theme === "dark"
                  ? "text-gray-300 hover:bg-gray-800 hover:text-white"
                  : "text-slate-700 hover:bg-slate-100",
              triggerClassName
            )}
          >
            <Database className="w-3.5 h-3.5 shrink-0" strokeWidth={1.8} />
            {triggerLabel && <span>{triggerLabel}</span>}
            {isBound && (
              <span
                className={cn(
                  "absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full",
                  theme === "dark" ? "bg-orange-400" : "bg-blue-600"
                )}
              />
            )}
          </Button>
        )}
      </PopoverTrigger>
      <PopoverContent
        ref={setContentRef}
        side={side}
        align={align}
        sideOffset={sideOffset}
        collisionPadding={VIEWPORT_PAD}
        avoidCollisions={true}
        sticky="always"
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        style={sizeStyle}
        className={cn(
          "w-[348px] max-w-[calc(100vw-24px)] p-0 z-[160] shadow-2xl rounded-xl overflow-hidden flex flex-col data-[state=open]:animate-none data-[state=closed]:animate-none",
          theme === "dark"
            ? "bg-gray-900 border-gray-800/90 text-gray-100"
            : "bg-white border-slate-200 text-slate-900"
        )}
      >
        <DataBindingPicker
          {...pickerProps}
          theme={theme}
          onApply={handleApply}
          onClear={handleClear}
          onClose={handleClose}
          onHeaderMouseDown={handleHeaderMouseDown}
        />
      </PopoverContent>
    </Popover>
  )
}
