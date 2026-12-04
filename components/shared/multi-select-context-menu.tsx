"use client"

import React, { useEffect, useRef } from "react"
import { createPortal } from "react-dom"
import { Copy, Trash2 } from "lucide-react"

interface MultiSelectContextMenuProps {
  x: number
  y: number
  onCopy: () => void
  onDelete: () => void
  onClose: () => void
}

/**
 * Compact icons-only right-click menu for copying (duplicating) or deleting multi-selected objects.
 */
export function MultiSelectContextMenu({
  x,
  y,
  onCopy,
  onDelete,
  onClose,
}: MultiSelectContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    const handlePointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onCloseRef.current()
      }
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current()
    }
    window.addEventListener("mousedown", handlePointerDown, true)
    window.addEventListener("keydown", handleKeyDown)
    return () => {
      window.removeEventListener("mousedown", handlePointerDown, true)
      window.removeEventListener("keydown", handleKeyDown)
    }
  }, [])

  const clampedX =
    typeof window !== "undefined" ? Math.max(8, Math.min(x, window.innerWidth - 96)) : x
  const clampedY =
    typeof window !== "undefined" ? Math.max(8, Math.min(y, window.innerHeight - 48)) : y

  const content = (
    <div
      ref={menuRef}
      role="menu"
      aria-label="Multi-selection actions"
      data-export-ignore="true"
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
      style={{
        position: "fixed",
        left: clampedX,
        top: clampedY,
        zIndex: 200,
      }}
      className="flex items-center gap-1 rounded-xl border border-gray-700/90 bg-gray-950/95 p-1 shadow-2xl shadow-black/70 backdrop-blur-md"
    >
      <button
        type="button"
        role="menuitem"
        title="Copy"
        aria-label="Copy selected objects"
        onClick={() => {
          onCopy()
          onClose()
        }}
        className="flex h-8 w-8 items-center justify-center rounded-lg text-gray-200 transition-colors hover:bg-white/10 hover:text-white"
      >
        <Copy className="h-4 w-4" />
      </button>
      <div className="h-4 w-px bg-gray-800" />
      <button
        type="button"
        role="menuitem"
        title="Delete"
        aria-label="Delete selected objects"
        onClick={() => {
          onDelete()
          onClose()
        }}
        className="flex h-8 w-8 items-center justify-center rounded-lg text-red-400 transition-colors hover:bg-red-500/20 hover:text-red-300"
      >
        <Trash2 className="h-4 w-4" />
      </button>
    </div>
  )

  return typeof document !== "undefined" ? createPortal(content, document.body) : content
}
