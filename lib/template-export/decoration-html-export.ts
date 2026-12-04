"use client"

import {
  DECORATION_LAYER_Z_INDEX,
  getShapeLayer,
  type DecorationLayer,
  type DecorationShape,
} from "@/lib/stores/decoration-store"
import type { NormalizedBindingContext } from "@/lib/data-binding/binding-types"
import { hasBindingTokens } from "@/lib/data-binding/expression-parser"
import { resolveBindingConfig, resolveRecordMonogram, resolveTemplateString } from "@/lib/data-binding/binding-resolver"
import { resolveSemanticIconSvg } from "@/lib/elements/semantic-icons"
import { sanitizeHTML, sanitizeSVG } from "@/lib/utils/sanitize"

// ═══════════════════════════════════════════════════════
// SVG Path Generators (mirrored from DecorationShapeRenderer)
// ═══════════════════════════════════════════════════════

function cloudPath(x: number, y: number, w: number, h: number): string {
  const cx = x + w / 2, cy = y + h / 2
  const rx = w / 2, ry = h / 2
  const bumps = 12
  const points: string[] = []
  for (let i = 0; i < bumps; i++) {
    const angle = (i / bumps) * Math.PI * 2
    const nextAngle = ((i + 1) / bumps) * Math.PI * 2
    const midAngle = (angle + nextAngle) / 2
    const bumpDepth = 0.18

    const px = cx + rx * Math.cos(angle)
    const py = cy + ry * Math.sin(angle)
    const cpx = cx + rx * (1 + bumpDepth) * Math.cos(midAngle)
    const cpy = cy + ry * (1 + bumpDepth) * Math.sin(midAngle)
    const ex = cx + rx * Math.cos(nextAngle)
    const ey = cy + ry * Math.sin(nextAngle)

    if (i === 0) points.push(`M ${px} ${py}`)
    points.push(`Q ${cpx} ${cpy} ${ex} ${ey}`)
  }
  points.push('Z')
  return points.join(' ')
}

function cloudLinePath(points: { x: number; y: number }[]): string {
  if (points.length < 2) return ''
  let d = `M ${points[0].x} ${points[0].y}`
  for (let i = 1; i < points.length; i++) {
    const p1 = points[i - 1], p2 = points[i]
    const dx = p2.x - p1.x, dy = p2.y - p1.y
    const dist = Math.sqrt(dx * dx + dy * dy)
    const bumpSize = 25
    const bumps = Math.max(1, Math.round(dist / bumpSize))

    for (let j = 0; j < bumps; j++) {
      const t2 = (j + 1) / bumps
      const endX = p1.x + dx * t2
      const endY = p1.y + dy * t2
      const segmentDist = dist / bumps
      const radius = segmentDist / 2
      d += ` A ${radius} ${radius} 0 0 1 ${endX} ${endY}`
    }
  }
  return d
}

function polygonPath(points: { x: number; y: number }[]): string {
  if (points.length < 2) return ''
  return points.map((p, i) => (i === 0 ? `M ${p.x} ${p.y}` : `L ${p.x} ${p.y}`)).join(' ') + ' Z'
}

function connectedLinesPath(points: { x: number; y: number }[]): string {
  if (points.length < 2) return ''
  return points.map((p, i) => (i === 0 ? `M ${p.x} ${p.y}` : `L ${p.x} ${p.y}`)).join(' ')
}

function freehandPath(points: { x: number; y: number }[]): string {
  if (points.length < 2) return ''
  let d = `M ${points[0].x} ${points[0].y}`
  if (points.length === 2) {
    return d + ` L ${points[1].x} ${points[1].y}`
  }
  for (let i = 1; i < points.length - 1; i++) {
    const cpX = points[i].x
    const cpY = points[i].y
    const nextX = points[i + 1].x
    const nextY = points[i + 1].y
    const midX = (cpX + nextX) / 2
    const midY = (cpY + nextY) / 2
    d += ` Q ${cpX} ${cpY} ${midX} ${midY}`
  }
  d += ` L ${points[points.length - 1].x} ${points[points.length - 1].y}`
  return d
}

function bezierPath(points: { x: number; y: number }[]): string {
  if (points.length === 0) return ''
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`
  if (points.length === 2) return `M ${points[0].x} ${points[0].y} L ${points[1].x} ${points[1].y}`

  // Catmull-Rom Spline – interpolating spline that passes through every point.
  let d = `M ${points[0].x} ${points[0].y}`

  for (let i = 0; i < points.length - 1; i++) {
    const p0 = i === 0 ? points[0] : points[i - 1]
    const p1 = points[i]
    const p2 = points[i + 1]
    const p3 = i + 2 < points.length ? points[i + 2] : points[i + 1]

    const cp1x = p1.x + (p2.x - p0.x) / 6
    const cp1y = p1.y + (p2.y - p0.y) / 6
    const cp2x = p2.x - (p3.x - p1.x) / 6
    const cp2y = p2.y - (p3.y - p1.y) / 6

    d += ` C ${cp1x} ${cp1y} ${cp2x} ${cp2y} ${p2.x} ${p2.y}`
  }

  return d
}

function bsplinePath(points: { x: number; y: number }[]): string {
  if (points.length === 0) return ''
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`
  if (points.length === 2) return `M ${points[0].x} ${points[0].y} L ${points[1].x} ${points[1].y}`
  if (points.length === 3) {
    return `M ${points[0].x} ${points[0].y} Q ${points[1].x} ${points[1].y} ${points[2].x} ${points[2].y}`
  }

  const first = points[0]
  const last = points[points.length - 1]
  const ext = [first, first, ...points, last, last]

  const numSegs = ext.length - 3
  const q0 = ext[0], q1 = ext[1], q2 = ext[2]
  const sx = (q0.x + 4 * q1.x + q2.x) / 6
  const sy = (q0.y + 4 * q1.y + q2.y) / 6
  let d = `M ${sx} ${sy}`

  for (let i = 0; i < numSegs; i++) {
    const p0 = ext[i], p1 = ext[i + 1], p2 = ext[i + 2], p3 = ext[i + 3]
    const cp1x = (2 * p1.x + p2.x) / 3
    const cp1y = (2 * p1.y + p2.y) / 3
    const cp2x = (p1.x + 2 * p2.x) / 3
    const cp2y = (p1.y + 2 * p2.y) / 3
    const endX = (p1.x + 4 * p2.x + p3.x) / 6
    const endY = (p1.y + 4 * p2.y + p3.y) / 6
    d += ` C ${cp1x} ${cp1y} ${cp2x} ${cp2y} ${endX} ${endY}`
  }

  return d
}

function regularPolygon(x: number, y: number, w: number, h: number, sides: number): { x: number; y: number }[] {
  const cx = x + w / 2, cy = y + h / 2
  const rx = w / 2, ry = h / 2
  const pts: { x: number; y: number }[] = []
  for (let i = 0; i < sides; i++) {
    const angle = (i / sides) * Math.PI * 2 - Math.PI / 2
    pts.push({ x: cx + rx * Math.cos(angle), y: cy + ry * Math.sin(angle) })
  }
  return pts
}

function getStrokeDasharray(style: string, customPattern?: string): string | undefined {
  if (customPattern) return customPattern
  switch (style) {
    case 'dashed': return '8,6'
    case 'dotted': return '0,8'
    default: return undefined
  }
}

function getStampContent(type: string): string | null {
  if (type.startsWith('num-')) return type.replace('num-', '')
  switch (type) {
    case 'emoji-star': return '⭐'
    case 'emoji-warning': return '⚠️'
    case 'emoji-heart': return '❤️'
    case 'emoji-thumb': return '👍'
    case 'emoji-fire': return '🔥'
    case 'emoji-idea': return '💡'
    case 'emoji-check': return '✅'
    case 'emoji-cross': return '❌'
    case 'emoji-smile': return '😊'
    case 'emoji-sad': return '😢'
    case 'emoji-rocket': return '🚀'
    case 'emoji-target': return '🎯'
    case 'emoji-laugh': return '😂'
    case 'emoji-clap': return '👏'
    case 'emoji-eyes': return '👀'
    case 'emoji-sparkles': return '✨'
    case 'emoji-party': return '🎉'
    case 'emoji-brain': return '🧠'
    case 'emoji-muscle': return '💪'
    case 'emoji-crown': return '👑'
    case 'emoji-diamond': return '💎'
    case 'emoji-medal': return '🏅'
    case 'emoji-clock': return '⏰'
    case 'emoji-lock': return '🔒'
    case 'emoji-umbrella': return '☂️'
    case 'exclamation': return '❗'
    case 'question': return '❓'
    case 'pushpin': return '📌'
  }
  return null
}

const LINE_LIKE_TYPES = ['line', 'arrow', 'double-arrow', 'connected-lines', 'bezier-line', 'bspline-curve', 'freehand']
const POINTS_BASED_TYPES = [...LINE_LIKE_TYPES, 'polygon', 'cloud-line']

function isLineLike(type: string) { return LINE_LIKE_TYPES.includes(type) }
function isPointsBased(type: string) { return POINTS_BASED_TYPES.includes(type) }

function getShapeBounds(shape: DecorationShape): { x: number; y: number; width: number; height: number } {
  if (shape.points && shape.points.length >= 2 && isPointsBased(shape.type)) {
    const xs = shape.points.map(p => p.x)
    const ys = shape.points.map(p => p.y)
    const minX = Math.min(...xs)
    const minY = Math.min(...ys)
    const maxX = Math.max(...xs)
    const maxY = Math.max(...ys)
    const PAD = 12
    const w = Math.max(maxX - minX, PAD * 2)
    const h = Math.max(maxY - minY, PAD * 2)
    return {
      x: minX - (w === PAD * 2 ? PAD - (maxX - minX) / 2 : 0),
      y: minY - (h === PAD * 2 ? PAD - (maxY - minY) / 2 : 0),
      width: w, height: h
    }
  }
  return { x: shape.x, y: shape.y, width: shape.width, height: shape.height }
}

// ═══════════════════════════════════════════════════════
// Single Shape → SVG Element String
// ═══════════════════════════════════════════════════════

function escapeHtml(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/** Allow only safe http/https, relative, or data:image/* URLs; escape for HTML attribute interpolation. */
function sanitizeSafeUrl(url?: string): string {
  if (!url || typeof url !== 'string') return ''
  const trimmed = url.trim()
  if (!trimmed) return ''
  const compact = trimmed.replace(/[\x00-\x20]/g, '').toLowerCase()
  if (compact.startsWith('data:')) {
    return /^data:image\/(?:png|jpeg|jpg|webp|gif|svg\+xml);/i.test(compact)
      ? escapeHtml(trimmed)
      : ''
  }
  if (/^(?:https?:)?\/\//i.test(trimmed) || trimmed.startsWith('/')) {
    return escapeHtml(trimmed)
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(compact)) {
    return ''
  }
  return escapeHtml(trimmed)
}

function resolveShapeForExport(
  shape: DecorationShape,
  bindingContext?: NormalizedBindingContext | null
): DecorationShape | null {
  if (!bindingContext) return shape

  let nextShape: DecorationShape = shape
  let colorMissing = false

  if (shape.fillColorBinding) {
    const res = resolveBindingConfig(shape.fillColorBinding, bindingContext)
    if (res.found && res.formatted) {
      nextShape = { ...nextShape, fillColor: res.formatted }
    } else if (res.missingRecord) {
      colorMissing = true
    }
  }
  if (shape.strokeColorBinding) {
    const res = resolveBindingConfig(shape.strokeColorBinding, bindingContext)
    if (res.found && res.formatted) {
      nextShape = { ...nextShape, strokeColor: res.formatted }
    } else if (res.missingRecord) {
      colorMissing = true
    }
  }
  if (shape.textColorBinding) {
    const res = resolveBindingConfig(shape.textColorBinding, bindingContext)
    if (res.found && res.formatted) {
      nextShape = { ...nextShape, textColor: res.formatted }
    } else if (res.missingRecord) {
      colorMissing = true
    }
  }

  if (nextShape.type === 'text-callout' || nextShape.type === 'textbox' || nextShape.type === 'textbox-auto') {
    const rawText = nextShape.text || ''
    if (hasBindingTokens(rawText)) {
      const hasHtml = /<[a-z][\s\S]*>/i.test(rawText)
      const res = resolveTemplateString(rawText, bindingContext, { escapeHtmlValues: hasHtml })
      if (res.allRecordsMissing && nextShape.missingBehavior === 'hide') {
        return null
      }
      return { ...nextShape, text: res.text }
    }
    if (colorMissing && nextShape.missingBehavior === 'hide') return null
    return nextShape
  }

  if (nextShape.type === 'rectangle' && nextShape.progressBinding) {
    const res = resolveBindingConfig(nextShape.progressBinding, bindingContext)
    const effectiveMissing = nextShape.missingBehavior || nextShape.progressBinding.missingBehavior
    if (res.missingRecord && effectiveMissing === 'hide') {
      return null
    }
    let pct = 0
    if (res.found) {
      const num = typeof res.raw === 'number' ? res.raw : parseFloat(String(res.formatted || '0'))
      pct = Number.isFinite(num) ? Math.max(0, Math.min(100, num)) : 0
    }
    return { ...nextShape, __resolvedProgressPct: pct } as DecorationShape
  }

  if (nextShape.type === 'deco-svg') {
    if (nextShape.iconBinding) {
      const res = resolveBindingConfig(nextShape.iconBinding, bindingContext)
      const effectiveMissing = nextShape.missingBehavior || nextShape.iconBinding.missingBehavior
      if (res.missingRecord && effectiveMissing === 'hide') {
        return null
      }
      const nextSvg =
        (res.found && res.formatted ? resolveSemanticIconSvg(res.formatted) : null) ||
        resolveSemanticIconSvg(nextShape.iconName) ||
        nextShape.svgContent
      return { ...nextShape, svgContent: nextSvg }
    }
    if (!nextShape.svgContent && nextShape.iconName) {
      const nextSvg = resolveSemanticIconSvg(nextShape.iconName)
      if (nextSvg) return { ...nextShape, svgContent: nextSvg }
    }
  }

  if (nextShape.type === 'deco-image' && nextShape.imageBinding) {
    const res = resolveBindingConfig(nextShape.imageBinding, bindingContext)
    let resolvedUrl = ''
    if (res.found && res.formatted) {
      resolvedUrl = res.formatted
    } else if (nextShape.imageBinding.fallbackImageUrl) {
      resolvedUrl = nextShape.imageBinding.fallbackImageUrl
    }
    const effectiveMissing = nextShape.missingBehavior || nextShape.imageBinding.missingBehavior
    if (res.missingRecord && !resolvedUrl && effectiveMissing === 'hide') {
      return null
    }
    if (!res.missingRecord && !resolvedUrl) {
      if (nextShape.emptyImageBehavior === 'hide') {
        return null
      }
      if (nextShape.emptyImageBehavior === 'monogram') {
        const mono = resolveRecordMonogram(nextShape.imageBinding, bindingContext)
        return {
          ...nextShape,
          imageUrl: undefined,
          ...(mono ? { __resolvedMonogram: mono } : {}),
        } as DecorationShape
      }
    }
    return { ...nextShape, imageUrl: resolvedUrl || undefined }
  }

  if (colorMissing && nextShape.missingBehavior === 'hide') return null
  return nextShape
}

function shapeSVGContent(shape: DecorationShape): string {
  const { x, y, width: w, height: h, fillColor, fillOpacity, strokeColor, strokeWidth, strokeStyle, rotation, type } = shape
  const safeFill = escapeHtml(isLineLike(type) ? 'none' : (fillColor || 'none'))
  const fill = safeFill
  const safeStrokeColor = escapeHtml(strokeColor || 'none')
  const opacity = fillOpacity / 100
  const dash = getStrokeDasharray(strokeStyle, shape.strokeDashPattern)
  const safeDash = dash ? escapeHtml(dash) : ''
  const bounds = getShapeBounds(shape)
  const transform = rotation ? `rotate(${rotation} ${bounds.x + bounds.width / 2} ${bounds.y + bounds.height / 2})` : ''
  const dashAttr = safeDash ? ` stroke-dasharray="${safeDash}"` : ''
  const commonAttrs = `stroke="${safeStrokeColor}" stroke-width="${strokeWidth}"${dashAttr} stroke-linecap="round" stroke-linejoin="round"${transform ? ` transform="${transform}"` : ''}`

  // Stamp content (emojis, numbers)
  const stampText = getStampContent(type)
  if (stampText) {
    const tAttr = transform ? ` transform="${transform}"` : ''
    const isBold = type.startsWith('num-')
    const fillAttr = isBold ? (fillColor !== 'transparent' ? safeFill : safeStrokeColor) : ''
    return `<g${tAttr}>
      <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="transparent"/>
      <text x="${x + w / 2}" y="${y + h / 2 + Math.min(w, h) * 0.05}" font-size="${Math.min(w, h) * 0.8}" font-family="sans-serif" font-weight="${isBold ? 'bold' : 'normal'}" text-anchor="middle" dominant-baseline="middle"${fillAttr ? ` fill="${fillAttr}"` : ''} style="user-select:none;pointer-events:none">${escapeHtml(stampText)}</text>
    </g>`
  }

  switch (type) {
    case 'rectangle': {
      const rx = shape.borderRadius ?? 2
      const progressPct = typeof (shape as any).__resolvedProgressPct === 'number'
        ? (shape as any).__resolvedProgressPct
        : null
      if (progressPct !== null) {
        const clipId = escapeHtml(`clip-progress-export-${shape.id || Math.random().toString(36).slice(2, 9)}`)
        const fillWidth = Math.max(0, (w * progressPct) / 100)
        const trackFill = escapeHtml(shape.trackColor || 'rgba(148, 163, 184, 0.22)')
        const activeBarFill = fillColor === 'transparent' ? '#3b82f6' : safeFill
        const tAttr = transform ? ` transform="${transform}"` : ''
        return `<g${tAttr}>
          <defs><clipPath id="${clipId}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}"/></clipPath></defs>
          <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${trackFill}" stroke="none"/>
          ${fillWidth > 0 ? `<rect x="${x}" y="${y}" width="${fillWidth}" height="${h}" rx="${rx}" fill="${activeBarFill}" fill-opacity="${opacity}" clip-path="url(#${clipId})" stroke="none"/>` : ''}
          <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="none" stroke="${safeStrokeColor}" stroke-width="${strokeWidth}"${dashAttr} stroke-linecap="round" stroke-linejoin="round"/>
        </g>`
      }
      return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" fill-opacity="${opacity}" rx="${rx}" ${commonAttrs}/>`
    }

    case 'circle':
      return `<ellipse cx="${x + w / 2}" cy="${y + h / 2}" rx="${w / 2}" ry="${h / 2}" fill="${fill}" fill-opacity="${opacity}" ${commonAttrs}/>`

    case 'triangle':
      return `<polygon points="${x + w / 2},${y} ${x + w},${y + h} ${x},${y + h}" fill="${fill}" fill-opacity="${opacity}" ${commonAttrs}/>`

    case 'star': {
      const cx = x + w / 2, cy = y + h / 2
      const outerR = Math.min(w, h) / 2, innerR = outerR * 0.382
      const pts = []
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? outerR : innerR
        const angle = (Math.PI / 5) * i - Math.PI / 2
        pts.push(`${cx + Math.cos(angle) * r},${cy + Math.sin(angle) * r}`)
      }
      return `<polygon points="${pts.join(' ')}" fill="${fill}" fill-opacity="${opacity}" ${commonAttrs}/>`
    }

    case 'checkmark':
      return `<path d="M ${x + w * 0.2} ${y + h * 0.5} L ${x + w * 0.4} ${y + h * 0.75} L ${x + w * 0.8} ${y + h * 0.25}" fill="none" ${commonAttrs}/>`

    case 'crossmark':
      return `<g>
        <line x1="${x + w * 0.2}" y1="${y + h * 0.2}" x2="${x + w * 0.8}" y2="${y + h * 0.8}" ${commonAttrs}/>
        <line x1="${x + w * 0.8}" y1="${y + h * 0.2}" x2="${x + w * 0.2}" y2="${y + h * 0.8}" ${commonAttrs}/>
      </g>`

    case 'dot':
      return `<circle cx="${x + w / 2}" cy="${y + h / 2}" r="${Math.min(w, h) / 2 * 0.8}" fill="${safeStrokeColor}"/>`

    case 'line': {
      const pts = shape.points
      if (pts && pts.length >= 2) {
        const [p1, p2] = pts
        const tAttr = transform ? ` transform="${transform}"` : ''
        return `<g${tAttr}>
          <line x1="${p1.x}" y1="${p1.y}" x2="${p2.x}" y2="${p2.y}" stroke="${safeStrokeColor}" stroke-width="${strokeWidth}"${dashAttr} stroke-linecap="round" stroke-linejoin="round"/>
        </g>`
      }
      return `<line x1="${x}" y1="${y}" x2="${x + w}" y2="${y + h}" ${commonAttrs}/>`
    }

    case 'arrow':
    case 'double-arrow': {
      const pts = shape.points
      if (pts && pts.length >= 2) {
        const [p1, p2] = pts
        const dx = p2.x - p1.x, dy = p2.y - p1.y
        const angle = Math.atan2(dy, dx)
        const arrowSize = Math.max(10, Math.min(Math.sqrt(dx * dx + dy * dy) * 0.12, 18))
        const lineAttrs = `stroke="${safeStrokeColor}" stroke-width="${strokeWidth}"${dashAttr} stroke-linecap="round" stroke-linejoin="round"`
        const solidLineAttrs = `stroke="${safeStrokeColor}" stroke-width="${strokeWidth}" stroke-dasharray="none" stroke-linecap="round" stroke-linejoin="round"`
        const tAttr = transform ? ` transform="${transform}"` : ''
        let svg = `<g${tAttr}>
          <line x1="${p1.x}" y1="${p1.y}" x2="${p2.x}" y2="${p2.y}" ${lineAttrs}/>
          <line x1="${p2.x - arrowSize * Math.cos(angle - 0.4)}" y1="${p2.y - arrowSize * Math.sin(angle - 0.4)}" x2="${p2.x}" y2="${p2.y}" ${solidLineAttrs}/>
          <line x1="${p2.x - arrowSize * Math.cos(angle + 0.4)}" y1="${p2.y - arrowSize * Math.sin(angle + 0.4)}" x2="${p2.x}" y2="${p2.y}" ${solidLineAttrs}/>`
        if (type === 'double-arrow') {
          svg += `
          <line x1="${p1.x + arrowSize * Math.cos(angle - 0.4)}" y1="${p1.y + arrowSize * Math.sin(angle - 0.4)}" x2="${p1.x}" y2="${p1.y}" ${solidLineAttrs}/>
          <line x1="${p1.x + arrowSize * Math.cos(angle + 0.4)}" y1="${p1.y + arrowSize * Math.sin(angle + 0.4)}" x2="${p1.x}" y2="${p1.y}" ${solidLineAttrs}/>`
        }
        svg += '</g>'
        return svg
      }
      return `<line x1="${x}" y1="${y}" x2="${x + w}" y2="${y + h}" ${commonAttrs}/>`
    }

    case 'cloud':
      return `<path d="${cloudPath(x, y, w, h)}" fill="${fill}" fill-opacity="${opacity}" ${commonAttrs}/>`

    case 'polygon':
      if (shape.points && shape.points.length >= 3) {
        return `<path d="${polygonPath(shape.points)}" fill="${fill}" fill-opacity="${opacity}" ${commonAttrs}/>`
      }
      return `<path d="${polygonPath(regularPolygon(x, y, w, h, 6))}" fill="${fill}" fill-opacity="${opacity}" ${commonAttrs}/>`

    case 'connected-lines':
      if (shape.points && shape.points.length >= 2) {
        return `<path d="${connectedLinesPath(shape.points)}" fill="none" ${commonAttrs}/>`
      }
      return `<line x1="${x}" y1="${y + h / 2}" x2="${x + w}" y2="${y + h / 2}" ${commonAttrs}/>`

    case 'cloud-line':
      if (shape.points && shape.points.length >= 2) {
        return `<path d="${cloudLinePath(shape.points)}" fill="${fill}" fill-opacity="${opacity}" ${commonAttrs}/>`
      }
      return `<line x1="${x}" y1="${y + h / 2}" x2="${x + w}" y2="${y + h / 2}" ${commonAttrs}/>`

    case 'bezier-line':
      if (shape.points && shape.points.length >= 2) {
        return `<path d="${bezierPath(shape.points)}" fill="none" ${commonAttrs}/>`
      }
      return `<line x1="${x}" y1="${y + h / 2}" x2="${x + w}" y2="${y + h / 2}" ${commonAttrs}/>`

    case 'bspline-curve':
      if (shape.points && shape.points.length >= 2) {
        return `<path d="${bsplinePath(shape.points)}" fill="none" ${commonAttrs}/>`
      }
      return `<line x1="${x}" y1="${y + h / 2}" x2="${x + w}" y2="${y + h / 2}" ${commonAttrs}/>`

    case 'freehand':
      if (shape.points && shape.points.length >= 2) {
        return `<path d="${freehandPath(shape.points)}" fill="none" ${commonAttrs}/>`
      }
      return ''

    case 'info': {
      const tAttr = transform ? ` transform="${transform}"` : ''
      return `<g${tAttr} stroke="${safeStrokeColor}" stroke-width="${strokeWidth}"${dashAttr} stroke-linecap="round" stroke-linejoin="round">
        <circle cx="${x + w / 2}" cy="${y + h / 2}" r="${Math.min(w, h) / 2 * 0.9}" fill="${fill}" fill-opacity="${opacity}"/>
        <line x1="${x + w / 2}" y1="${y + h * 0.45}" x2="${x + w / 2}" y2="${y + h * 0.75}" stroke-linecap="round"/>
        <line x1="${x + w / 2}" y1="${y + h * 0.25}" x2="${x + w / 2}" y2="${y + h * 0.25}" stroke-linecap="round" stroke-width="${Math.max(2, strokeWidth * 1.5)}"/>
      </g>`
    }

    case 'text-callout': {
      const tailH = Math.min(20, h * 0.3)
      const boxH = h - tailH
      const tAttr = transform ? ` transform="${transform}"` : ''
      const calloutText = shape.text || ''
      const calloutHasHtml = /<[a-z][\s\S]*>/i.test(calloutText)
      return `<g${tAttr}>
        <rect x="${x}" y="${y}" width="${w}" height="${boxH}" fill="${fill}" fill-opacity="${opacity}" rx="6" stroke="${safeStrokeColor}" stroke-width="${strokeWidth}"${dashAttr}/>
        <polygon points="${x + w * 0.3},${y + boxH} ${x + w * 0.5},${y + h} ${x + w * 0.5},${y + boxH}" fill="${fill}" fill-opacity="${opacity}" stroke="${safeStrokeColor}" stroke-width="${strokeWidth}"/>
        ${calloutText ? `<foreignObject x="${x + 6}" y="${y + 4}" width="${w - 12}" height="${boxH - 8}"><div xmlns="http://www.w3.org/1999/xhtml" style="font-size:12px;color:${safeStrokeColor};word-break:break-word;line-height:1.3">${calloutHasHtml ? sanitizeHTML(calloutText) : escapeHtml(calloutText)}</div></foreignObject>` : ''}
      </g>`
    }

    case 'textbox':
    case 'textbox-auto': {
      const fSize = shape.fontSize || 14
      const tAttr = transform ? ` transform="${transform}"` : ''
      const hasHtml = shape.text ? /<[a-z][\s\S]*>/i.test(shape.text) : false
      const textContent = shape.text || ''
      const tbRx = shape.borderRadius ?? 4
      const safeFontFamily = escapeHtml(shape.fontFamily || 'Arial')
      const safeTextColor = escapeHtml(shape.textColor || strokeColor || '#000000')
      return `<g${tAttr}>
        <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" fill-opacity="${opacity}" rx="${tbRx}" stroke="${safeStrokeColor}" stroke-width="${strokeWidth}"${dashAttr}/>
        ${textContent ? `<foreignObject x="${x + 4}" y="${y + 4}" width="${Math.max(0, w - 8)}" height="${Math.max(0, h - 8)}">
          <div xmlns="http://www.w3.org/1999/xhtml" class="deco-textbox-export" style="width:100%;height:100%;font-size:${fSize}px;font-family:${safeFontFamily};font-weight:${escapeHtml(String(shape.fontWeight || 'normal'))};font-style:${escapeHtml(String(shape.fontStyle || 'normal'))};text-decoration:${escapeHtml(String(shape.textDecoration || 'none'))};text-transform:${escapeHtml(String(shape.textTransform || 'none'))};${typeof shape.letterSpacing === 'number' && shape.letterSpacing !== 0 ? `letter-spacing:${shape.letterSpacing}px;` : ''}text-align:${escapeHtml(String(shape.textAlign || 'left'))};color:${safeTextColor};line-height:${shape.lineHeight || 1.4};word-break:break-word;white-space:pre-wrap;user-select:none;pointer-events:none">${hasHtml ? sanitizeHTML(textContent) : escapeHtml(textContent)}</div>
        </foreignObject>` : ''}
      </g>`
    }

    case 'deco-image': {
      const tAttr = transform ? ` transform="${transform}"` : ''
      const pmap: Record<string, string> = { fill: 'none', cover: 'xMidYMid slice', contain: 'xMidYMid meet' }
      const par = shape.imageFit ? pmap[shape.imageFit] : 'xMidYMid slice'
      const rx = shape.borderRadius || 0
      const clipId = escapeHtml(`clip-export-${shape.id || Math.random().toString(36).substr(2, 9)}`)
      const mono = (shape as any).__resolvedMonogram
      const safeImgUrl = sanitizeSafeUrl(shape.imageUrl)
      let svg = `<g${tAttr}>
        <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" fill-opacity="${opacity}" rx="${rx}" stroke="${safeStrokeColor}" stroke-width="${strokeWidth}"${dashAttr}/>`
      if (safeImgUrl) {
        if (rx > 0) {
          svg += `<defs><clipPath id="${clipId}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}"/></clipPath></defs>`
        }
        svg += `<image x="${x}" y="${y}" width="${w}" height="${h}" href="${safeImgUrl}" preserveAspectRatio="${par}"${rx > 0 ? ` clip-path="url(#${clipId})"` : ''} style="pointer-events:none"/>`
      } else if (mono) {
        const fontSize = Math.max(10, Math.round(Math.min(w, h) * 0.38))
        svg += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${escapeHtml(mono.bgTint)}" stroke="${escapeHtml(mono.borderTint)}" stroke-width="${Math.max(1.5, strokeWidth)}"/>`
        svg += `<text x="${x + w / 2}" y="${y + h / 2}" font-size="${fontSize}" font-family="Inter, Arial, sans-serif" font-weight="700" fill="${escapeHtml(mono.color)}" text-anchor="middle" dominant-baseline="central">${escapeHtml(mono.initials)}</text>`
      }
      svg += '</g>'
      return svg
    }

    case 'deco-svg': {
      const tAttr = transform ? ` transform="${transform}"` : ''
      const activeColor = (fillColor && fillColor !== 'original' && fillColor !== 'transparent' && fillColor !== 'none')
        ? fillColor
        : (strokeColor && strokeColor !== 'original' && strokeColor !== 'transparent' && strokeColor !== 'none'
            ? strokeColor
            : null)
      const safeActiveColor = activeColor ? escapeHtml(activeColor) : null
      const svgOpacity = (fillOpacity !== undefined ? fillOpacity : 100) / 100
      let rawSvg = shape.svgContent || (!shape.svgContent && shape.iconName ? resolveSemanticIconSvg(shape.iconName) || '' : '')
      if (rawSvg) {
        rawSvg = sanitizeSVG(rawSvg)
      }
      if (rawSvg && safeActiveColor) {
        rawSvg = rawSvg.replace(/\bcurrentColor\b/gi, safeActiveColor)
      }
      return `<g${tAttr} opacity="${svgOpacity}">
        <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="transparent" stroke="none"/>
        ${rawSvg ? `<foreignObject x="${x}" y="${y}" width="${w}" height="${h}"><div xmlns="http://www.w3.org/1999/xhtml" style="width:100%;height:100%;pointer-events:none;display:flex;align-items:center;justify-content:center;${safeActiveColor ? `color:${safeActiveColor};` : ''}">${rawSvg}</div></foreignObject>` : ''}
      </g>`
    }

    case 'hexagon':
      return `<path d="${polygonPath(regularPolygon(x, y, w, h, 6))}" fill="${fill}" fill-opacity="${opacity}" ${commonAttrs}/>`

    case 'pentagon':
      return `<path d="${polygonPath(regularPolygon(x, y, w, h, 5))}" fill="${fill}" fill-opacity="${opacity}" ${commonAttrs}/>`

    case 'diamond-shape':
      return `<polygon points="${x + w / 2},${y} ${x + w},${y + h / 2} ${x + w / 2},${y + h} ${x},${y + h / 2}" fill="${fill}" fill-opacity="${opacity}" ${commonAttrs}/>`

    case 'heart': {
      const hcx = x + w / 2
      const hpath = `M ${hcx},${y + h * 0.85} C ${x},${y + h * 0.55} ${x},${y + h * 0.1} ${hcx},${y + h * 0.3} C ${x + w},${y + h * 0.1} ${x + w},${y + h * 0.55} ${hcx},${y + h * 0.85} Z`
      return `<path d="${hpath}" fill="${fill}" fill-opacity="${opacity}" ${commonAttrs}/>`
    }

    default:
      return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" fill-opacity="${opacity}" ${commonAttrs}/>`
  }
}

// ═══════════════════════════════════════════════════════
// Public API: Generate decoration layer HTML
// ═══════════════════════════════════════════════════════

export interface DecorationSVGOptions {
  layer?: DecorationLayer
  zIndex?: number
  className?: string
}

export interface LayeredDecorationsSVGResult {
  behindChart: string
  behindLabels: string
  behindTitle: string
  front: string
  hasBehindLabels: boolean
  hasBehindTitle: boolean
}

/**
 * Generate an SVG element containing all decoration shapes (optionally filtered to a single layer).
 * Returns a complete SVG string that can be placed inside the template container.
 */
export function generateDecorationsSVG(
  shapes: DecorationShape[],
  containerWidth: number,
  containerHeight: number,
  bindingContext?: NormalizedBindingContext | null,
  options?: DecorationSVGOptions
): string {
  const targetLayer = options?.layer
  const visibleShapes = shapes
    .filter(s => s.visible && (!targetLayer || getShapeLayer(s) === targetLayer))
    .sort((a, b) => a.zIndex - b.zIndex)
    .map(s => resolveShapeForExport(s, bindingContext))
    .filter((s): s is DecorationShape => s !== null)

  if (visibleShapes.length === 0) return ''

  const svgContent = visibleShapes.map(shape => shapeSVGContent(shape)).join('\n    ')
  const zIndex = options?.zIndex ?? (targetLayer ? DECORATION_LAYER_Z_INDEX[targetLayer] : 20)
  const cls = options?.className || 'decorations-layer'
  const layerAttr = targetLayer ? ` data-deco-layer="${targetLayer}"` : ''

  return `<svg xmlns="http://www.w3.org/2000/svg" class="${cls}"${layerAttr} width="${containerWidth}" height="${containerHeight}" viewBox="0 0 ${containerWidth} ${containerHeight}" style="position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none;z-index:${zIndex};overflow:visible">
    ${svgContent}
  </svg>`
}

/**
 * Generate separate SVG layers for all 4 decoration bands (`behind-chart`, `behind-labels`, `behind-title`, `front`).
 */
export function generateLayeredDecorationsSVG(
  shapes: DecorationShape[],
  containerWidth: number,
  containerHeight: number,
  bindingContext?: NormalizedBindingContext | null
): LayeredDecorationsSVGResult {
  const behindChart = generateDecorationsSVG(shapes, containerWidth, containerHeight, bindingContext, {
    layer: 'behind-chart',
    zIndex: DECORATION_LAYER_Z_INDEX['behind-chart'],
    className: 'decorations-layer decorations-layer-behind-chart',
  })
  const behindLabels = generateDecorationsSVG(shapes, containerWidth, containerHeight, bindingContext, {
    layer: 'behind-labels',
    zIndex: DECORATION_LAYER_Z_INDEX['behind-labels'],
    className: 'decorations-layer decorations-layer-behind-labels',
  })
  const behindTitle = generateDecorationsSVG(shapes, containerWidth, containerHeight, bindingContext, {
    layer: 'behind-title',
    zIndex: DECORATION_LAYER_Z_INDEX['behind-title'],
    className: 'decorations-layer decorations-layer-behind-title',
  })
  const front = generateDecorationsSVG(shapes, containerWidth, containerHeight, bindingContext, {
    layer: 'front',
    zIndex: DECORATION_LAYER_Z_INDEX['front'],
    className: 'decorations-layer decorations-layer-front',
  })
  return {
    behindChart,
    behindLabels,
    behindTitle,
    front,
    hasBehindLabels: behindLabels.length > 0,
    hasBehindTitle: behindTitle.length > 0,
  }
}

/**
 * Async version of generateDecorationsSVG that resolves dynamic bindings and converts
 * shape images (deco-image, including bound portraits/logos/flags) to base64
 * for offline standalone HTML compatibility.
 */
export async function generateDecorationsSVGAsync(
  shapes: DecorationShape[],
  containerWidth: number,
  containerHeight: number,
  bindingContext?: NormalizedBindingContext | null,
  options?: DecorationSVGOptions
): Promise<string> {
  const targetLayer = options?.layer
  const visibleShapes = shapes
    .filter(s => s.visible && (!targetLayer || getShapeLayer(s) === targetLayer))
    .sort((a, b) => a.zIndex - b.zIndex)
    .map(s => resolveShapeForExport(s, bindingContext))
    .filter((s): s is DecorationShape => s !== null)

  if (visibleShapes.length === 0) return ''

  // Import fetchImageAsBase64 lazily or directly
  const { fetchImageAsBase64 } = await import('@/lib/utils/html-export-utils')

  const processedShapes = await Promise.all(
    visibleShapes.map(async shape => {
      const cloned = JSON.parse(JSON.stringify(shape)) as DecorationShape
      if (cloned.imageUrl && !cloned.imageUrl.startsWith('data:image/')) {
        try {
          cloned.imageUrl = await fetchImageAsBase64(cloned.imageUrl)
        } catch (e) {
          console.warn(`Failed to base64 embed decoration shape image: ${cloned.imageUrl}`, e)
        }
      }
      return cloned
    })
  )

  const svgContent = processedShapes.map(shape => shapeSVGContent(shape)).join('\n    ')
  const zIndex = options?.zIndex ?? (targetLayer ? DECORATION_LAYER_Z_INDEX[targetLayer] : 20)
  const cls = options?.className || 'decorations-layer'
  const layerAttr = targetLayer ? ` data-deco-layer="${targetLayer}"` : ''

  return `<svg xmlns="http://www.w3.org/2000/svg" class="${cls}"${layerAttr} width="${containerWidth}" height="${containerHeight}" viewBox="0 0 ${containerWidth} ${containerHeight}" style="position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none;z-index:${zIndex};overflow:visible">
    ${svgContent}
  </svg>`
}

/**
 * Async version of generateLayeredDecorationsSVG with base64 image embedding.
 */
export async function generateLayeredDecorationsSVGAsync(
  shapes: DecorationShape[],
  containerWidth: number,
  containerHeight: number,
  bindingContext?: NormalizedBindingContext | null
): Promise<LayeredDecorationsSVGResult> {
  const [behindChart, behindLabels, behindTitle, front] = await Promise.all([
    generateDecorationsSVGAsync(shapes, containerWidth, containerHeight, bindingContext, {
      layer: 'behind-chart',
      zIndex: DECORATION_LAYER_Z_INDEX['behind-chart'],
      className: 'decorations-layer decorations-layer-behind-chart',
    }),
    generateDecorationsSVGAsync(shapes, containerWidth, containerHeight, bindingContext, {
      layer: 'behind-labels',
      zIndex: DECORATION_LAYER_Z_INDEX['behind-labels'],
      className: 'decorations-layer decorations-layer-behind-labels',
    }),
    generateDecorationsSVGAsync(shapes, containerWidth, containerHeight, bindingContext, {
      layer: 'behind-title',
      zIndex: DECORATION_LAYER_Z_INDEX['behind-title'],
      className: 'decorations-layer decorations-layer-behind-title',
    }),
    generateDecorationsSVGAsync(shapes, containerWidth, containerHeight, bindingContext, {
      layer: 'front',
      zIndex: DECORATION_LAYER_Z_INDEX['front'],
      className: 'decorations-layer decorations-layer-front',
    }),
  ])
  return {
    behindChart,
    behindLabels,
    behindTitle,
    front,
    hasBehindLabels: behindLabels.length > 0,
    hasBehindTitle: behindTitle.length > 0,
  }
}

/**
 * Generate CSS for decoration text boxes in the exported HTML
 */
export function generateDecorationsCSS(): string {
  return `
    .decorations-layer { position: absolute; top: 0; left: 0; width: 100%; height: 100%; pointer-events: none; overflow: visible; }
    .deco-textbox-export p, .deco-textbox-export div { margin: 0; padding: 0; }
    .deco-textbox-export ul { list-style-type: disc; padding-left: 16px; margin: 2px 0; }
    .deco-textbox-export ol { list-style-type: decimal; padding-left: 16px; margin: 2px 0; }
    .deco-textbox-export li { margin-bottom: 1px; }
  `
}

