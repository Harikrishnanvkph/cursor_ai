"use client"

import React, { useEffect, useLayoutEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import {
  AlignHorizontalJustifyCenter,
  AlignHorizontalJustifyEnd,
  AlignHorizontalJustifyStart,
  AlignHorizontalSpaceAround,
  AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd,
  AlignVerticalJustifyStart,
  AlignVerticalSpaceAround,
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowUpToLine,
  ChevronRight,
} from "lucide-react"

import {
  computeMenuPosition,
  computeSubmenuPosition,
  type MenuRectPosition,
} from "@/lib/utils/context-menu-position"

export { computeMenuPosition, computeSubmenuPosition, type MenuRectPosition }
export type ContextLayerOrderAction = "front" | "forward" | "backward" | "back"
export type ContextAlignAction = "left" | "center-h" | "right" | "top" | "center-v" | "bottom"
export type ContextDistributeAxis = "horizontal" | "vertical"

export type CanvasContextMenuItem =
  | { kind: "separator"; key: string }
  | { kind: "label"; key: string; text: string; badge?: string }
  | { kind: "custom"; key: string; render: () => React.ReactNode }
  | {
      kind: "action"
      key: string
      label: string
      icon?: React.ReactNode
      shortcut?: string
      onSelect: () => void
      disabled?: boolean
      danger?: boolean
      accent?: "sky" | "amber" | "orange"
      title?: string
    }
  | {
      kind: "submenu"
      key: string
      label: string
      icon?: React.ReactNode
      disabled?: boolean
      title?: string
      items: CanvasContextMenuItem[]
    }

const MENU_PANEL_BASE =
  "rounded-md border border-white/15 bg-[#222429] py-1 text-gray-200 shadow-lg shadow-black/60 select-none overflow-y-auto"
const MENU_PANEL_CLASS = `min-w-[184px] max-w-[244px] ${MENU_PANEL_BASE}`
const SUBMENU_PANEL_CLASS = `min-w-[152px] max-w-[220px] ${MENU_PANEL_BASE}`

/** Shared Affinity-style Arrange submenu items (Bring to Front / Forward / Backward / Back). */
export function buildArrangeSubmenuItems(
  onAction: (action: ContextLayerOrderAction) => void
): CanvasContextMenuItem[] {
  return [
    { kind: "action", key: "order-front", label: "Bring to Front", icon: <ArrowUpToLine className="w-3.5 h-3.5" />, onSelect: () => onAction("front") },
    { kind: "action", key: "order-forward", label: "Bring Forward", icon: <ArrowUp className="w-3.5 h-3.5" />, onSelect: () => onAction("forward") },
    { kind: "action", key: "order-backward", label: "Send Backward", icon: <ArrowDown className="w-3.5 h-3.5" />, onSelect: () => onAction("backward") },
    { kind: "action", key: "order-back", label: "Send to Back", icon: <ArrowDownToLine className="w-3.5 h-3.5" />, onSelect: () => onAction("back") },
  ]
}

/** Shared Affinity-style Align submenu items with optional Distribute Evenly actions. */
export function buildAlignSubmenuItems(
  onAlign: (alignment: ContextAlignAction) => void,
  options?: { canDistribute?: boolean; onDistribute?: (axis: ContextDistributeAxis) => void }
): CanvasContextMenuItem[] {
  const items: CanvasContextMenuItem[] = [
    { kind: "action", key: "align-left", label: "Left", icon: <AlignHorizontalJustifyStart className="w-3.5 h-3.5" />, onSelect: () => onAlign("left") },
    { kind: "action", key: "align-center-h", label: "Center", icon: <AlignHorizontalJustifyCenter className="w-3.5 h-3.5" />, onSelect: () => onAlign("center-h") },
    { kind: "action", key: "align-right", label: "Right", icon: <AlignHorizontalJustifyEnd className="w-3.5 h-3.5" />, onSelect: () => onAlign("right") },
    { kind: "separator", key: "align-sep-v" },
    { kind: "action", key: "align-top", label: "Top", icon: <AlignVerticalJustifyStart className="w-3.5 h-3.5" />, onSelect: () => onAlign("top") },
    { kind: "action", key: "align-center-v", label: "Middle", icon: <AlignVerticalJustifyCenter className="w-3.5 h-3.5" />, onSelect: () => onAlign("center-v") },
    { kind: "action", key: "align-bottom", label: "Bottom", icon: <AlignVerticalJustifyEnd className="w-3.5 h-3.5" />, onSelect: () => onAlign("bottom") },
  ]
  if (options?.canDistribute && options.onDistribute) {
    items.push(
      { kind: "separator", key: "align-sep-dist" },
      { kind: "action", key: "dist-h", label: "Distribute Horizontally", icon: <AlignHorizontalSpaceAround className="w-3.5 h-3.5" />, onSelect: () => options.onDistribute!("horizontal") },
      { kind: "action", key: "dist-v", label: "Distribute Vertically", icon: <AlignVerticalSpaceAround className="w-3.5 h-3.5" />, onSelect: () => options.onDistribute!("vertical") }
    )
  }
  return items
}

function getActionToneClass(item: Extract<CanvasContextMenuItem, { kind: "action" }>): string {
  if (item.disabled) return "text-gray-500 opacity-45 cursor-not-allowed"
  if (item.danger) return "text-red-400 hover:bg-red-500/20 hover:text-red-200"
  if (item.accent === "sky") return "text-sky-300 hover:bg-sky-500/20 hover:text-sky-100"
  if (item.accent === "amber") return "text-amber-300 hover:bg-amber-500/20 hover:text-amber-100"
  if (item.accent === "orange") return "text-orange-300 hover:bg-orange-500/20 hover:text-orange-100"
  return "text-gray-200 hover:bg-white/[0.11] hover:text-white"
}

function renderMenuItems(
  items: CanvasContextMenuItem[],
  onClose: () => void,
  submenuControl?: {
    openKey: string | null
    onHoverSubmenu: (key: string, anchor: HTMLElement, items: CanvasContextMenuItem[]) => void
    onHoverOther: () => void
    onToggleSubmenu: (key: string, anchor: HTMLElement, items: CanvasContextMenuItem[]) => void
  }
) {
  return items.map((item) => {
    if (item.kind === "separator") {
      return <div key={item.key} role="separator" className="my-1 mx-1.5 h-px bg-white/10" />
    }
    if (item.kind === "label") {
      return (
        <div
          key={item.key}
          className="px-2.5 py-1 flex items-center justify-between gap-2 text-[10px] font-medium uppercase tracking-wider text-gray-400"
        >
          <span className="truncate">{item.text}</span>
          {item.badge && (
            <span className="shrink-0 text-[9px] font-semibold text-orange-400 normal-case">
              {item.badge}
            </span>
          )}
        </div>
      )
    }
    if (item.kind === "custom") {
      return (
        <div
          key={item.key}
          onMouseEnter={() => submenuControl?.onHoverOther()}
        >
          {item.render()}
        </div>
      )
    }
    if (item.kind === "submenu") {
      const isOpen = submenuControl?.openKey === item.key
      return (
        <button
          key={item.key}
          type="button"
          role="menuitem"
          aria-haspopup="menu"
          aria-expanded={isOpen}
          disabled={item.disabled}
          title={item.title}
          onMouseEnter={(e) => {
            if (!item.disabled) submenuControl?.onHoverSubmenu(item.key, e.currentTarget, item.items)
          }}
          onClick={(e) => {
            e.stopPropagation()
            if (!item.disabled) submenuControl?.onToggleSubmenu(item.key, e.currentTarget, item.items)
          }}
          className={`w-full flex items-center gap-2 h-[26px] px-2.5 text-left text-[11.5px] leading-[1.35] ${
            item.disabled
              ? "text-gray-500 opacity-45 cursor-not-allowed"
              : isOpen
                ? "bg-white/[0.12] text-white"
                : "text-gray-200 hover:bg-white/[0.11] hover:text-white"
          }`}
        >
          <span className="w-3.5 h-3.5 shrink-0 flex items-center justify-center opacity-85">
            {item.icon}
          </span>
          <span className="flex-1 truncate py-px">{item.label}</span>
          <ChevronRight className="w-3 h-3 shrink-0 text-gray-500 ml-1" />
        </button>
      )
    }

    return (
      <button
        key={item.key}
        type="button"
        role="menuitem"
        disabled={item.disabled}
        title={item.title}
        onMouseEnter={() => submenuControl?.onHoverOther()}
        onClick={(e) => {
          e.stopPropagation()
          if (item.disabled) return
          item.onSelect()
          onClose()
        }}
        className={`w-full flex items-center gap-2 h-[26px] px-2.5 text-left text-[11.5px] leading-[1.35] ${getActionToneClass(item)}`}
      >
        <span className="w-3.5 h-3.5 shrink-0 flex items-center justify-center opacity-85">
          {item.icon}
        </span>
        <span className="flex-1 truncate py-px">{item.label}</span>
        {item.shortcut && (
          <span className="shrink-0 pl-3 text-[10px] text-gray-500 tracking-tight">
            {item.shortcut}
          </span>
        )}
      </button>
    )
  })
}

function SubMenuPanel({
  anchorEl,
  items,
  onCloseAll,
  onMouseEnterPanel,
}: {
  anchorEl: HTMLElement
  items: CanvasContextMenuItem[]
  onCloseAll: () => void
  onMouseEnterPanel: () => void
}) {
  const subRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<MenuRectPosition | null>(null)

  useLayoutEffect(() => {
    const el = subRef.current
    if (!el || typeof window === "undefined") return
    const itemRect = anchorEl.getBoundingClientRect()
    const subRect = el.getBoundingClientRect()
    setPos(
      computeSubmenuPosition({
        itemRect,
        subWidth: subRect.width,
        subHeight: subRect.height,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
      })
    )
  }, [anchorEl, items])

  return (
    <div
      ref={subRef}
      role="menu"
      onMouseEnter={onMouseEnterPanel}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
      style={{
        position: "fixed",
        left: pos ? pos.left : -9999,
        top: pos ? pos.top : -9999,
        maxHeight: pos ? pos.maxHeight : undefined,
        visibility: pos ? "visible" : "hidden",
        zIndex: 210,
      }}
      className={SUBMENU_PANEL_CLASS}
    >
      {renderMenuItems(items, onCloseAll)}
    </div>
  )
}

export interface CanvasContextMenuProps {
  x: number
  y: number
  ariaLabel: string
  items: CanvasContextMenuItem[]
  onClose: () => void
  hidden?: boolean
}

/**
 * Shared Affinity-Photo-inspired compact dark vertical context menu (11.5px text + 14px icons)
 * with synchronous viewport measurement so the menu and cascading submenus never clip offscreen.
 */
export function CanvasContextMenu({
  x,
  y,
  ariaLabel,
  items,
  onClose,
  hidden = false,
}: CanvasContextMenuProps) {
  const rootRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  const [pos, setPos] = useState<MenuRectPosition | null>(null)
  const [openSub, setOpenSub] = useState<{
    key: string
    anchorEl: HTMLElement
    items: CanvasContextMenuItem[]
  } | null>(null)
  const closeSubTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const clearSubTimer = () => {
    if (closeSubTimerRef.current !== null) {
      clearTimeout(closeSubTimerRef.current)
      closeSubTimerRef.current = null
    }
  }

  useEffect(() => clearSubTimer, [])

  useEffect(() => {
    if (hidden) return
    const handlePointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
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
  }, [hidden])

  useLayoutEffect(() => {
    if (hidden) {
      setOpenSub(null)
      return
    }
    const updatePosition = () => {
      const el = menuRef.current
      if (!el || typeof window === "undefined") return
      const rect = el.getBoundingClientRect()
      setPos(
        computeMenuPosition({
          x,
          y,
          menuWidth: rect.width,
          menuHeight: rect.height,
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight,
        })
      )
    }
    updatePosition()
    window.addEventListener("resize", updatePosition)
    return () => window.removeEventListener("resize", updatePosition)
  }, [x, y, hidden, items.length])

  const content = (
    <div ref={rootRef} data-export-ignore="true">
      <div
        ref={menuRef}
        role="menu"
        aria-label={ariaLabel}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        onContextMenu={(e) => e.preventDefault()}
        style={{
          position: "fixed",
          left: pos ? pos.left : x,
          top: pos ? pos.top : y,
          maxHeight: pos ? pos.maxHeight : undefined,
          visibility: pos ? "visible" : "hidden",
          zIndex: 200,
        }}
        className={`${MENU_PANEL_CLASS} ${hidden ? "pointer-events-none opacity-0" : "opacity-100"}`}
      >
        {renderMenuItems(items, onClose, {
          openKey: openSub?.key || null,
          onHoverSubmenu: (key, anchorEl, subItems) => {
            clearSubTimer()
            setOpenSub({ key, anchorEl, items: subItems })
          },
          onHoverOther: () => {
            if (!openSub) return
            clearSubTimer()
            closeSubTimerRef.current = setTimeout(() => setOpenSub(null), 110)
          },
          onToggleSubmenu: (key, anchorEl, subItems) => {
            clearSubTimer()
            setOpenSub((prev) => (prev?.key === key ? null : { key, anchorEl, items: subItems }))
          },
        })}
      </div>

      {!hidden && openSub && (
        <SubMenuPanel
          anchorEl={openSub.anchorEl}
          items={openSub.items}
          onCloseAll={onClose}
          onMouseEnterPanel={clearSubTimer}
        />
      )}
    </div>
  )

  return typeof document !== "undefined" ? createPortal(content, document.body) : content
}
