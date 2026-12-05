"use client"

import React, { useCallback, useEffect, useRef, useState } from "react"
import { hasExceededDragThreshold, magneticSnap, resizeRectFree, resizeRectWithAspect } from "@/lib/format-image-shapes"

export type ResizeHandle = "nw" | "ne" | "sw" | "se" | "n" | "e" | "s" | "w"

function getResizeCursor(handle: ResizeHandle): string {
  switch (handle) {
    case "nw":
    case "se":
      return "nwse-resize"
    case "ne":
    case "sw":
      return "nesw-resize"
    case "n":
    case "s":
      return "ns-resize"
    case "e":
    case "w":
      return "ew-resize"
  }
}

export interface DraggableResizableProps {
  x: number
  y: number
  width: number
  height: number
  minWidth?: number
  minHeight?: number
  aspectRatio?: number
  bounds: { width: number; height: number }
  grid?: number // snap size (px). 0 or undefined disables snapping
  // The visual scale applied to the parent surface (e.g., template zoom).
  // Used to convert mouse positions (in CSS pixels) to logical coordinates.
  scale?: number
  selected?: boolean
  disabled?: boolean
  locked?: boolean
  onSelect?: (e: React.MouseEvent) => boolean | void
  onInteractionStart?: () => void
  onInteractionEnd?: () => void
  onContextMenu?: (e: React.MouseEvent) => void
  snapRect?: (
    rect: { x: number; y: number; width: number; height: number },
    mode: 'move' | ResizeHandle,
    modifiers: { altKey: boolean; aspectRatio?: number }
  ) => { x: number; y: number; width: number; height: number } | null
  onChange: (rect: { x: number; y: number; width: number; height: number }) => void
  children?: React.ReactNode
  className?: string
  style?: React.CSSProperties
  label?: string
  accentColor?: string
}

export function DraggableResizable({
  x,
  y,
  width,
  height,
  minWidth = 40,
  minHeight = 30,
  aspectRatio,
  bounds,
  grid,
  scale = 1,
  selected = true,
  disabled = false,
  locked = false,
  onSelect,
  onInteractionStart,
  onInteractionEnd,
  onContextMenu,
  snapRect,
  onChange,
  children,
  className,
  style,
  label,
  accentColor
}: DraggableResizableProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [isResizing, setIsResizing] = useState<ResizeHandle | null>(null)
  const startMouse = useRef({ x: 0, y: 0 })
  const startRect = useRef({ x, y, width, height })
  const lastEmittedRef = useRef<{ x: number; y: number; width: number; height: number } | null>(null)
  const hasMovedRef = useRef(false)
  const rafRef = useRef<number | null>(null)
  const pendingPointerRef = useRef<{ x: number; y: number; ctrlKey: boolean; altKey: boolean } | null>(null)

  const setCursor = (cursor: string) => {
    document.body.style.cursor = cursor
  }

  const clampRect = useCallback((rect: { x: number; y: number; width: number; height: number }) => {
    const nwidth = Math.round(Math.max(minWidth, Math.min(rect.width, bounds.width)))
    const nheight = Math.round(Math.max(minHeight, Math.min(rect.height, bounds.height)))
    const nx = Math.round(Math.max(0, Math.min(rect.x, bounds.width - nwidth)))
    const ny = Math.round(Math.max(0, Math.min(rect.y, bounds.height - nheight)))
    return { x: nx, y: ny, width: nwidth, height: nheight }
  }, [bounds.height, bounds.width, minHeight, minWidth])

  const emitIfChanged = useCallback((next: { x: number; y: number; width: number; height: number }, cb: (r: typeof next) => void) => {
    const prev = lastEmittedRef.current
    if (prev && prev.x === next.x && prev.y === next.y && prev.width === next.width && prev.height === next.height) return
    lastEmittedRef.current = next
    cb(next)
  }, [])

  const beginGesture = (e: React.MouseEvent, handle: ResizeHandle | null) => {
    startMouse.current = { x: e.clientX, y: e.clientY }
    startRect.current = { x, y, width, height }
    lastEmittedRef.current = { x, y, width, height }
    hasMovedRef.current = false
    if (handle) setIsResizing(handle)
    else setIsDragging(true)
  }

  const onMouseDownDrag = (e: React.MouseEvent) => {
    if (disabled || e.button !== 0) return
    e.stopPropagation()
    e.preventDefault()
    // Select-first: unselected elements only select on click without initiating move/resize
    if (!selected) {
      onSelect?.(e)
      return
    }
    if (onSelect?.(e) === false) return
    if (locked) return
    beginGesture(e, null)
  }

  const onMouseDownResize = (handle: ResizeHandle) => (e: React.MouseEvent) => {
    if (disabled || locked || e.button !== 0) return
    e.stopPropagation()
    e.preventDefault()
    if (!selected) onSelect?.(e)
    beginGesture(e, handle)
  }

  const latestRef = useRef({ clampRect, emitIfChanged, bounds, grid, scale, minWidth, minHeight, aspectRatio, onChange, onInteractionStart, onInteractionEnd, snapRect })
  latestRef.current = { clampRect, emitIfChanged, bounds, grid, scale, minWidth, minHeight, aspectRatio, onChange, onInteractionStart, onInteractionEnd, snapRect }

  const computeAndEmit = useCallback((clientX: number, clientY: number, ctrlKey: boolean, altKey: boolean) => {
    const {
      clampRect: curClampRect,
      emitIfChanged: emit,
      bounds: curBounds,
      grid: curGrid,
      scale: curScale,
      minWidth: curMinWidth,
      minHeight: curMinHeight,
      aspectRatio: curAspectRatio,
      onChange: curOnChange,
      snapRect: curSnapRect,
    } = latestRef.current
    const start = startRect.current
    const dx = (clientX - startMouse.current.x) / curScale
    const dy = (clientY - startMouse.current.y) / curScale

    if (isDragging) {
      const raw = { x: start.x + dx, y: start.y + dy, width: start.width, height: start.height }
      const next = curSnapRect
        ? curSnapRect(raw, 'move', { altKey }) || raw
        : { ...raw, x: magneticSnap(raw.x, curGrid, altKey), y: magneticSnap(raw.y, curGrid, altKey) }
      emit(curClampRect(next), curOnChange)
    } else if (isResizing) {
      const effectiveRatio =
        curAspectRatio && curAspectRatio > 0
          ? curAspectRatio
          : ctrlKey && start.height > 0
            ? start.width / start.height
            : undefined
      const bypassGrid = Boolean(curSnapRect)

      const raw = effectiveRatio
        ? resizeRectWithAspect({
            handle: isResizing,
            start,
            dx,
            dy,
            bounds: curBounds,
            minW: curMinWidth,
            minH: curMinHeight,
            grid: bypassGrid ? 0 : curGrid,
            aspectRatio: effectiveRatio,
            bypassSnap: bypassGrid,
            centerExpand: altKey,
          })
        : resizeRectFree({
            handle: isResizing,
            start,
            dx,
            dy,
            bounds: curBounds,
            minW: curMinWidth,
            minH: curMinHeight,
            grid: bypassGrid ? 0 : curGrid,
            bypassSnap: bypassGrid,
            centerExpand: altKey,
          })

      const next = curSnapRect
        ? curSnapRect(raw, isResizing, {
            altKey,
            ...(effectiveRatio ? { aspectRatio: effectiveRatio } : {}),
          }) || raw
        : raw
      emit(curClampRect(next), curOnChange)
    }
  }, [isDragging, isResizing])

  useEffect(() => {
    if (!isDragging && !isResizing) return
    const scheduleUpdate = (x: number, y: number, ctrlKey: boolean, altKey: boolean) => {
      if (!hasMovedRef.current) {
        if (!hasExceededDragThreshold(startMouse.current.x, startMouse.current.y, x, y)) {
          return
        }
        hasMovedRef.current = true
        latestRef.current.onInteractionStart?.()
        setCursor(isDragging ? "grabbing" : getResizeCursor(isResizing!))
      }
      pendingPointerRef.current = { x, y, ctrlKey, altKey }
      if (rafRef.current === null) {
        rafRef.current = requestAnimationFrame(() => {
          rafRef.current = null
          const p = pendingPointerRef.current
          if (p) computeAndEmit(p.x, p.y, p.ctrlKey, p.altKey)
        })
      }
    }
    const onMouseMove = (e: MouseEvent) => scheduleUpdate(e.clientX, e.clientY, e.ctrlKey, e.altKey)
    const onKeyToggle = (e: KeyboardEvent) => {
      if (e.key === "Alt" && isResizing) e.preventDefault()
      if (e.repeat || !hasMovedRef.current || !pendingPointerRef.current) return
      if (e.key === "Alt" || (e.key === "Control" && isResizing)) {
        scheduleUpdate(pendingPointerRef.current.x, pendingPointerRef.current.y, e.ctrlKey, e.altKey)
      }
    }
    const onMouseUp = (e: MouseEvent) => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current)
        rafRef.current = null
      }
      if (hasMovedRef.current || hasExceededDragThreshold(startMouse.current.x, startMouse.current.y, e.clientX, e.clientY)) {
        if (!hasMovedRef.current) latestRef.current.onInteractionStart?.()
        computeAndEmit(e.clientX, e.clientY, e.ctrlKey, e.altKey)
      }
      if (hasMovedRef.current) latestRef.current.onInteractionEnd?.()
      hasMovedRef.current = false
      pendingPointerRef.current = null
      lastEmittedRef.current = null
      setIsDragging(false)
      setIsResizing(null)
      setCursor("")
    }
    document.addEventListener("mousemove", onMouseMove)
    document.addEventListener("mouseup", onMouseUp)
    window.addEventListener("keydown", onKeyToggle)
    window.addEventListener("keyup", onKeyToggle)
    document.body.style.userSelect = "none"
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current)
        rafRef.current = null
      }
      if (hasMovedRef.current) latestRef.current.onInteractionEnd?.()
      document.removeEventListener("mousemove", onMouseMove)
      document.removeEventListener("mouseup", onMouseUp)
      window.removeEventListener("keydown", onKeyToggle)
      window.removeEventListener("keyup", onKeyToggle)
      document.body.style.userSelect = ""
      setCursor("")
    }
  }, [computeAndEmit, isDragging, isResizing])

  const accent = accentColor || "#2563eb" // default blue
  const handleClass = "absolute w-2 h-2 border border-white rounded shadow"
  const restingCursor = disabled ? undefined : (locked || !selected ? "default" : "move")

  return (
    <div
      ref={containerRef}
      data-locked={locked ? "true" : undefined}
      className={"absolute select-none " + (className || "")}
      style={{ left: x, top: y, width, height, cursor: restingCursor, ...style }}
      onMouseDown={disabled ? undefined : onMouseDownDrag}
      onContextMenu={onContextMenu}
    >
      {/* Content */}
      <div className={`w-full h-full`}>
        {label && (
          <div
            className="absolute -top-3 left-0 text-[10px] px-1 py-0.5 rounded border"
            style={{ color: accent, borderColor: accent, background: "rgba(255,255,255,0.9)" }}
          >
            {label}
          </div>
        )}
        {children}
      </div>

      {/* Resize handles */}
      {selected && !disabled && !locked && (
        <>
          <div className={`${handleClass}`} style={{ left: -4, top: -4, cursor: "nwse-resize", backgroundColor: accent }} onMouseDown={onMouseDownResize("nw")} />
          <div className={`${handleClass}`} style={{ right: -4, top: -4, cursor: "nesw-resize", backgroundColor: accent }} onMouseDown={onMouseDownResize("ne")} />
          <div className={`${handleClass}`} style={{ left: -4, bottom: -4, cursor: "nesw-resize", backgroundColor: accent }} onMouseDown={onMouseDownResize("sw")} />
          <div className={`${handleClass}`} style={{ right: -4, bottom: -4, cursor: "nwse-resize", backgroundColor: accent }} onMouseDown={onMouseDownResize("se")} />

          <div className={`${handleClass}`} style={{ left: "50%", top: -4, transform: "translateX(-50%)", cursor: "ns-resize", backgroundColor: accent }} onMouseDown={onMouseDownResize("n")} />
          <div className={`${handleClass}`} style={{ right: -4, top: "50%", transform: "translateY(-50%)", cursor: "ew-resize", backgroundColor: accent }} onMouseDown={onMouseDownResize("e")} />
          <div className={`${handleClass}`} style={{ left: "50%", bottom: -4, transform: "translateX(-50%)", cursor: "ns-resize", backgroundColor: accent }} onMouseDown={onMouseDownResize("s")} />
          <div className={`${handleClass}`} style={{ left: -4, top: "50%", transform: "translateY(-50%)", cursor: "ew-resize", backgroundColor: accent }} onMouseDown={onMouseDownResize("w")} />
        </>
      )}
    </div>
  )
}

export default DraggableResizable


