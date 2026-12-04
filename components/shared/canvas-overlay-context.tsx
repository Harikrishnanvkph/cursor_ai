"use client"

import React, { createContext, useContext, useMemo } from "react"

export interface CanvasOverlayContextValue {
  /** Unscaled 1:1 screen-space DOM node positioned directly over the scaled canvas. */
  container: HTMLDivElement | null
  /** Exact CSS scale applied to the underlying canvas container. */
  scale: number
}

const CanvasOverlayContext = createContext<CanvasOverlayContextValue | null>(null)

export function CanvasOverlayProvider({
  container,
  scale,
  children,
}: {
  container: HTMLDivElement | null
  scale: number
  children: React.ReactNode
}) {
  const value = useMemo(() => ({ container, scale }), [container, scale])
  return (
    <CanvasOverlayContext.Provider value={value}>
      {children}
    </CanvasOverlayContext.Provider>
  )
}

export function useCanvasOverlay(): CanvasOverlayContextValue | null {
  return useContext(CanvasOverlayContext)
}
