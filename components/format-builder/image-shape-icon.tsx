"use client"

import React from 'react'
import type { ImagePlaceholderShape } from '@/lib/format-types'
import { getImageShapeDefinition, type ImageShapeGeometry } from '@/lib/format-image-shapes'

export function ImageShapeIcon({
  shape,
  className = 'w-3.5 h-3.5',
  filled = false,
}: {
  shape: ImagePlaceholderShape
  className?: string
  filled?: boolean
}) {
  const strokeProps = {
    fill: filled ? 'currentColor' : 'none',
    fillOpacity: filled ? 0.18 : 0,
    stroke: 'currentColor',
    strokeWidth: 1.6,
  }
  const renderBody = () => {
    if (shape === 'rectangle') return <rect x="2.5" y="4.5" width="15" height="11" rx="1.8" {...strokeProps} />
    if (shape === 'square') return <rect x="3.5" y="3.5" width="13" height="13" rx="1.4" {...strokeProps} />
    if (shape === 'circle') return <circle cx="10" cy="10" r="6.75" {...strokeProps} />
    if (shape === 'ellipse') return <ellipse cx="10" cy="10" rx="7.5" ry="5" {...strokeProps} />
    if (shape === 'arch') return <path d="M4 17V9.5A6 6 0 0 1 16 9.5V17Z" strokeLinejoin="round" {...strokeProps} />
    const pts = (getImageShapeDefinition(shape).svgPoints || '50,0 100,50 50,100 0,50')
      .split(' ')
      .map((p) => {
        const [px, py] = p.split(',').map(Number)
        return `${(2.5 + (px / 100) * 15).toFixed(2)},${(2.5 + (py / 100) * 15).toFixed(2)}`
      })
      .join(' ')
    return <polygon points={pts} strokeLinejoin="round" {...strokeProps} />
  }
  return <svg viewBox="0 0 20 20" className={className} fill="none" aria-hidden="true">{renderBody()}</svg>
}

export function PolygonOutlineSvg({
  geom,
  strokeColor,
  strokeWidth,
  dashed = false,
}: {
  geom: ImageShapeGeometry
  strokeColor: string
  strokeWidth: number
  dashed?: boolean
}) {
  if (geom.kind !== 'clip' || !geom.svgPoints) return null
  return (
    <svg
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      className="absolute inset-0 w-full h-full pointer-events-none overflow-visible"
      aria-hidden="true"
    >
      <polygon
        points={geom.svgPoints}
        fill="none"
        stroke={strokeColor}
        strokeWidth={strokeWidth}
        strokeDasharray={dashed ? '6 4' : undefined}
        vectorEffect="non-scaling-stroke"
        strokeLinejoin="round"
      />
    </svg>
  )
}
