"use client"

import React from "react"
import { AlignHorizontalJustifyStart, Copy, EyeOff, Group, Layers, Lock, Trash2, Ungroup, Unlock } from "lucide-react"
import {
  CanvasContextMenu,
  buildAlignSubmenuItems,
  buildArrangeSubmenuItems,
  type CanvasContextMenuItem,
  type ContextAlignAction,
  type ContextDistributeAxis,
  type ContextLayerOrderAction,
} from "./canvas-context-menu"

interface MultiSelectContextMenuProps {
  x: number
  y: number
  onCopy: () => void
  onDelete: () => void
  onClose: () => void
  headerLabel?: string
  canGroup?: boolean
  isGrouped?: boolean
  onGroup?: () => void
  onUngroup?: () => void
  isLocked?: boolean
  onToggleLock?: () => void
  onHide?: () => void
  onReorderLayer?: (action: ContextLayerOrderAction) => void
  onAlign?: (alignment: ContextAlignAction) => void
  alignDisabled?: boolean
  canDistribute?: boolean
  onDistribute?: (axis: ContextDistributeAxis) => void
  deleteDisabled?: boolean
}

/**
 * Standardized Affinity-style vertical context menu for multi-selected objects and groups
 * (shared across Custom Format Builder and Chart Editor decoration layers).
 */
export function MultiSelectContextMenu({
  x,
  y,
  onCopy,
  onDelete,
  onClose,
  headerLabel,
  canGroup = false,
  isGrouped = false,
  onGroup,
  onUngroup,
  isLocked = false,
  onToggleLock,
  onHide,
  onReorderLayer,
  onAlign,
  alignDisabled = false,
  canDistribute = false,
  onDistribute,
  deleteDisabled = false,
}: MultiSelectContextMenuProps) {
  const items: CanvasContextMenuItem[] = []

  if (headerLabel) {
    items.push(
      { kind: "label", key: "multi-header", text: headerLabel },
      { kind: "separator", key: "multi-sep-top" }
    )
  }

  items.push({
    kind: "action",
    key: "multi-duplicate",
    label: "Duplicate",
    icon: <Copy className="w-3.5 h-3.5" />,
    onSelect: onCopy,
  })

  if (canGroup && onGroup) {
    items.push({
      kind: "action",
      key: "multi-group",
      label: "Group",
      shortcut: "Ctrl+G",
      accent: "sky",
      icon: <Group className="w-3.5 h-3.5" />,
      onSelect: onGroup,
    })
  }

  if (isGrouped && onUngroup) {
    items.push({
      kind: "action",
      key: "multi-ungroup",
      label: "Ungroup",
      shortcut: "Ctrl+Shift+G",
      accent: "amber",
      icon: <Ungroup className="w-3.5 h-3.5" />,
      onSelect: onUngroup,
    })
  }

  if (onToggleLock || onHide) {
    items.push({ kind: "separator", key: "multi-sep-state" })
    if (onToggleLock) {
      items.push({
        kind: "action",
        key: "multi-lock",
        label: isLocked ? "Unlock" : "Lock",
        accent: isLocked ? "amber" : undefined,
        icon: isLocked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />,
        onSelect: onToggleLock,
      })
    }
    if (onHide) {
      items.push({
        kind: "action",
        key: "multi-hide",
        label: "Hide",
        icon: <EyeOff className="w-3.5 h-3.5" />,
        onSelect: onHide,
      })
    }
  }

  if (onReorderLayer || onAlign) {
    items.push({ kind: "separator", key: "multi-sep-arrange" })
    if (onReorderLayer) {
      items.push({
        kind: "submenu",
        key: "multi-arrange",
        label: "Arrange",
        icon: <Layers className="w-3.5 h-3.5" />,
        items: buildArrangeSubmenuItems(onReorderLayer),
      })
    }
    if (onAlign) {
      items.push({
        kind: "submenu",
        key: "multi-align",
        label: "Align",
        disabled: alignDisabled,
        title: alignDisabled ? "Unlock items to align" : undefined,
        icon: <AlignHorizontalJustifyStart className="w-3.5 h-3.5" />,
        items: buildAlignSubmenuItems(onAlign, { canDistribute, onDistribute }),
      })
    }
  }

  items.push(
    { kind: "separator", key: "multi-sep-delete" },
    {
      kind: "action",
      key: "multi-delete",
      label: "Delete",
      shortcut: "Del",
      danger: true,
      disabled: deleteDisabled,
      title: deleteDisabled ? "Unlock items before deleting" : undefined,
      icon: <Trash2 className="w-3.5 h-3.5" />,
      onSelect: onDelete,
    }
  )

  return (
    <CanvasContextMenu
      x={x}
      y={y}
      ariaLabel="Multi-selection actions"
      items={items}
      onClose={onClose}
    />
  )
}
