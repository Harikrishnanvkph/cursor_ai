"use client"

import React, { useCallback, useEffect, useRef, useState } from "react"
import { hasExceededDragThreshold, magneticSnap, resizeRectWithAspect } from "@/lib/format-image-shapes"

function inferEdgeHandle(width: number, height: number, px: number, py: number): ResizeHandle | null {
  const hs = Math.max(3, Math.min(8, Math.floor(Math.min(width, height) * 0.2)))
  const nearLeft = px <= hs
  const nearRight = px >= width - hs
  const nearTop = py <= hs
  const nearBottom = py >= height - hs
  if (nearLeft && nearTop) return "nw"
  if (nearRight && nearTop) return "ne"
  if (nearLeft && nearBottom) return "sw"
  if (nearRight && nearBottom) return "se"
  if (nearLeft) return "w"
  if (nearRight) return "e"
  if (nearTop) return "n"
  if (nearBottom) return "s"
  return null
}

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

export type ResizeHandle = "nw" | "ne" | "sw" | "se" | "n" | "e" | "s" | "w"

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
  onSelect?: () => void
  onInteractionStart?: () => void
  onContextMenu?: (e: React.MouseEvent) => void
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
  onSelect,
  onInteractionStart,
  onContextMenu,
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
    onSelect?.()
    const elRect = containerRef.current!.getBoundingClientRect()
    const inferredHandle = inferEdgeHandle(elRect.width, elRect.height, e.clientX - elRect.left, e.clientY - elRect.top)
    beginGesture(e, inferredHandle)
  }

  const onMouseDownResize = (handle: ResizeHandle) => (e: React.MouseEvent) => {
    if (disabled || e.button !== 0) return
    e.stopPropagation()
    e.preventDefault()
    onSelect?.()
    beginGesture(e, handle)
  }

  const latestRef = useRef({ clampRect, emitIfChanged, bounds, grid, scale, minWidth, minHeight, aspectRatio, onChange, onInteractionStart })
  latestRef.current = { clampRect, emitIfChanged, bounds, grid, scale, minWidth, minHeight, aspectRatio, onChange, onInteractionStart }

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
    } = latestRef.current
    const start = startRect.current
    const dx = (clientX - startMouse.current.x) / curScale
    const dy = (clientY - startMouse.current.y) / curScale

    if (isDragging) {
      const nx = magneticSnap(start.x + dx, curGrid, altKey)
      const ny = magneticSnap(start.y + dy, curGrid, altKey)
      emit(curClampRect({ x: nx, y: ny, width: start.width, height: start.height }), curOnChange)
    } else if (isResizing) {
      const effectiveRatio =
        curAspectRatio && curAspectRatio > 0
          ? curAspectRatio
          : ctrlKey && start.height > 0
            ? start.width / start.height
            : undefined

      if (effectiveRatio) {
        emit(
          resizeRectWithAspect({
            handle: isResizing,
            start,
            dx,
            dy,
            bounds: curBounds,
            minW: curMinWidth,
            minH: curMinHeight,
            grid: curGrid,
            aspectRatio: effectiveRatio,
            bypassSnap: altKey,
          }),
          curOnChange
        )
        return
      }

      const fixedRight = start.x + start.width
      const fixedBottom = start.y + start.height
      let nx = start.x, ny = start.y, nwidth = start.width, nheight = start.height
      if (isResizing.includes("e")) {
        const right = Math.min(curBounds.width, Math.max(start.x + curMinWidth, magneticSnap(fixedRight + dx, curGrid, altKey)))
        nwidth = right - start.x
      }
      if (isResizing.includes("s")) {
        const bottom = Math.min(curBounds.height, Math.max(start.y + curMinHeight, magneticSnap(fixedBottom + dy, curGrid, altKey)))
        nheight = bottom - start.y
      }
      if (isResizing.includes("w")) {
        nx = Math.max(0, Math.min(fixedRight - curMinWidth, magneticSnap(start.x + dx, curGrid, altKey)))
        nwidth = fixedRight - nx
      }
      if (isResizing.includes("n")) {
        ny = Math.max(0, Math.min(fixedBottom - curMinHeight, magneticSnap(start.y + dy, curGrid, altKey)))
        nheight = fixedBottom - ny
      }
      emit(curClampRect({ x: nx, y: ny, width: nwidth, height: nheight }), curOnChange)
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

  // Hover cursor feedback without clicking: set appropriate cursor when near handles
  useEffect(() => {
    const el = containerRef.current
    if (!el || disabled || isDragging || isResizing) return
    const onMove = (e: MouseEvent) => {
      const rect = el.getBoundingClientRect()
      const handle = inferEdgeHandle(rect.width, rect.height, e.clientX - rect.left, e.clientY - rect.top)
      el.style.cursor = handle ? getResizeCursor(handle) : "move"
    }
    el.addEventListener("mousemove", onMove)
    return () => el.removeEventListener("mousemove", onMove)
  }, [isDragging, isResizing, disabled])

  return (
    <div
      ref={containerRef}
      className={"absolute select-none " + (className || "")}
      style={{ left: x, top: y, width, height, ...style }}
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
      {selected && !disabled && (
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


