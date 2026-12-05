export interface MenuRectPosition {
  left: number
  top: number
  maxHeight: number
}

/**
 * Computes fixed-viewport coordinates for a context menu so it never clips off any screen edge,
 * flipping left or upward near edges and capping height when the viewport is tight.
 */
export function computeMenuPosition({
  x,
  y,
  menuWidth,
  menuHeight,
  viewportWidth,
  viewportHeight,
  margin = 8,
}: {
  x: number
  y: number
  menuWidth: number
  menuHeight: number
  viewportWidth: number
  viewportHeight: number
  margin?: number
}): MenuRectPosition {
  const maxHeight = Math.max(80, viewportHeight - margin * 2)
  const effH = Math.min(menuHeight, maxHeight)
  const maxLeft = Math.max(margin, viewportWidth - menuWidth - margin)
  const maxTop = Math.max(margin, viewportHeight - effH - margin)

  const left =
    x + menuWidth <= viewportWidth - margin
      ? Math.max(margin, x)
      : x - menuWidth >= margin
        ? x - menuWidth
        : Math.max(margin, Math.min(x, maxLeft))

  const top =
    y + effH <= viewportHeight - margin
      ? Math.max(margin, y)
      : y - effH >= margin
        ? y - effH
        : Math.max(margin, Math.min(y, maxTop))

  return {
    left: Math.round(left),
    top: Math.round(top),
    maxHeight: Math.round(maxHeight),
  }
}

/**
 * Computes fixed-viewport coordinates for a cascading submenu next to its trigger row,
 * auto-flipping horizontally (right -> left) and vertically so the submenu stays fully onscreen.
 */
export function computeSubmenuPosition({
  itemRect,
  subWidth,
  subHeight,
  viewportWidth,
  viewportHeight,
  margin = 8,
}: {
  itemRect: { left: number; right: number; top: number; bottom: number }
  subWidth: number
  subHeight: number
  viewportWidth: number
  viewportHeight: number
  margin?: number
}): MenuRectPosition {
  const maxHeight = Math.max(80, viewportHeight - margin * 2)
  const effH = Math.min(subHeight, maxHeight)
  const maxLeft = Math.max(margin, viewportWidth - subWidth - margin)
  const maxTop = Math.max(margin, viewportHeight - effH - margin)

  const rightCandidate = itemRect.right - 2
  const leftCandidate = itemRect.left - subWidth + 2
  const left =
    rightCandidate + subWidth <= viewportWidth - margin
      ? Math.max(margin, rightCandidate)
      : leftCandidate >= margin
        ? leftCandidate
        : Math.max(margin, Math.min(rightCandidate, maxLeft))

  const topCandidate = itemRect.top - 4
  const bottomAlignedTop = itemRect.bottom + 4 - effH
  const top =
    topCandidate + effH <= viewportHeight - margin
      ? Math.max(margin, topCandidate)
      : Math.max(margin, Math.min(bottomAlignedTop, maxTop))

  return {
    left: Math.round(left),
    top: Math.round(top),
    maxHeight: Math.round(maxHeight),
  }
}
