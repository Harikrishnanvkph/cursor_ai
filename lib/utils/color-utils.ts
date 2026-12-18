/**
 * Shared color utility functions.
 * Consolidates duplicated color helpers from dataset-settings, chart-state-service, etc.
 */

// ──────────────────── Palette Generation ────────────────────

export function generateColorPalette(count: number): string[] {
    const baseColors = [
        '#1976d2', // Blue
        '#2e7d32', // Green
        '#c62828', // Red
        '#f9a825', // Yellow
        '#6a1b9a', // Purple
        '#00838f', // Teal
        '#ef6c00', // Orange
        '#4a148c', // Deep Purple
        '#00695c', // Dark Teal
        '#bf360c', // Deep Orange
    ]

    if (count <= baseColors.length) {
        return baseColors.slice(0, count)
    }

    // Generate additional colors if needed
    const additionalColors: string[] = []
    for (let i = 0; i < count - baseColors.length; i++) {
        const hue = (i * 137.5) % 360 // Golden angle approximation
        additionalColors.push(`hsl(${hue}, 70%, 50%)`)
    }

    return [...baseColors, ...additionalColors]
}

// ──────────────────── Color Parsing Helpers ────────────────────

interface ParsedRgb {
    r: number
    g: number
    b: number
    a?: number
}

function clampByte(n: number): number {
    return Math.max(0, Math.min(255, Math.round(n)))
}

function rgbToHex(r: number, g: number, b: number): string {
    return `#${clampByte(r).toString(16).padStart(2, '0')}${clampByte(g).toString(16).padStart(2, '0')}${clampByte(b).toString(16).padStart(2, '0')}`
}

function hslToRgb(h: number, sPercent: number, lPercent: number): [number, number, number] {
    const hNorm = ((h % 360) + 360) % 360
    const s = Math.max(0, Math.min(100, sPercent)) / 100
    const l = Math.max(0, Math.min(100, lPercent)) / 100

    const c = (1 - Math.abs(2 * l - 1)) * s
    const x = c * (1 - Math.abs((hNorm / 60) % 2 - 1))
    const m = l - c / 2

    let r = 0, g = 0, b = 0
    if (hNorm < 60) { r = c; g = x; b = 0 }
    else if (hNorm < 120) { r = x; g = c; b = 0 }
    else if (hNorm < 180) { r = 0; g = c; b = x }
    else if (hNorm < 240) { r = 0; g = x; b = c }
    else if (hNorm < 300) { r = x; g = 0; b = c }
    else { r = c; g = 0; b = x }

    return [
        clampByte((r + m) * 255),
        clampByte((g + m) * 255),
        clampByte((b + m) * 255),
    ]
}

function parseHexToRgb(hex: string): ParsedRgb | null {
    const raw = hex.startsWith('#') ? hex.slice(1) : hex
    if (!/^[0-9a-f]+$/i.test(raw)) return null

    let rHex = '', gHex = '', bHex = '', aHex = ''
    if (raw.length === 3 || raw.length === 4) {
        rHex = raw[0] + raw[0]
        gHex = raw[1] + raw[1]
        bHex = raw[2] + raw[2]
        if (raw.length === 4) aHex = raw[3] + raw[3]
    } else if (raw.length === 6 || raw.length === 8) {
        rHex = raw.slice(0, 2)
        gHex = raw.slice(2, 4)
        bHex = raw.slice(4, 6)
        if (raw.length === 8) aHex = raw.slice(6, 8)
    } else {
        return null
    }

    const r = parseInt(rHex, 16)
    const g = parseInt(gHex, 16)
    const b = parseInt(bHex, 16)
    if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null

    if (aHex) {
        const a = parseInt(aHex, 16) / 255
        return { r, g, b, a: Number.isNaN(a) ? 1 : a }
    }
    return { r, g, b }
}

function parseColorToRgb(color: string): ParsedRgb | null {
    const trimmed = color.trim()
    if (!trimmed) return null
    if (trimmed.toLowerCase() === 'transparent') {
        return { r: 0, g: 0, b: 0, a: 0 }
    }

    if (trimmed.startsWith('#')) {
        return parseHexToRgb(trimmed)
    }

    const rgbMatch = trimmed.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i)
    if (rgbMatch) {
        const r = parseFloat(rgbMatch[1])
        const g = parseFloat(rgbMatch[2])
        const b = parseFloat(rgbMatch[3])
        if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null
        let a: number | undefined
        if (rgbMatch[4] !== undefined) {
            const rawA = rgbMatch[4]
            a = rawA.endsWith('%') ? parseFloat(rawA) / 100 : parseFloat(rawA)
            if (Number.isNaN(a)) a = 1
        }
        return { r: clampByte(r), g: clampByte(g), b: clampByte(b), a }
    }

    const hslMatch = trimmed.match(/^hsla?\(\s*([\d.+-]+)\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i)
    if (hslMatch) {
        const h = parseFloat(hslMatch[1])
        const s = parseFloat(hslMatch[2])
        const l = parseFloat(hslMatch[3])
        if (Number.isNaN(h) || Number.isNaN(s) || Number.isNaN(l)) return null
        const [r, g, b] = hslToRgb(h, s, l)
        let a: number | undefined
        if (hslMatch[4] !== undefined) {
            const rawA = hslMatch[4]
            a = rawA.endsWith('%') ? parseFloat(rawA) / 100 : parseFloat(rawA)
            if (Number.isNaN(a)) a = 1
        }
        return { r, g, b, a }
    }

    return null
}

// ──────────────────── Color Darkening ────────────────────

/** Darken a color by a given percentage. Supports 3/4/6/8-digit hex, rgba, rgb, hsl/hsla, and 'transparent'. */
export function darkenColor(color: string, percent: number): string {
    if (!color || typeof color !== 'string') return '#000000'
    const trimmed = color.trim()
    if (!trimmed) return color
    if (trimmed.toLowerCase() === 'transparent') return 'transparent'

    const safePercent = Number.isFinite(percent) ? percent : 0

    // Handle HSL/HSLA colors
    const hslMatch = trimmed.match(/^hsla?\(\s*([\d.+-]+)\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%(?:\s*,\s*([\d.]+))?\s*\)$/i)
    if (hslMatch) {
        const h = parseFloat(hslMatch[1])
        const s = parseFloat(hslMatch[2])
        const l = parseFloat(hslMatch[3])
        const a = hslMatch[4]
        if (!Number.isNaN(h) && !Number.isNaN(s) && !Number.isNaN(l)) {
            const newL = Math.max(0, Math.min(100, Math.round((l - safePercent) * 100) / 100))
            if (a !== undefined) {
                return `hsla(${h}, ${s}%, ${newL}%, ${a})`
            }
            return `hsl(${h}, ${s}%, ${newL}%)`
        }
    }

    // Handle hex colors (3, 4, 6, 8 digits)
    if (trimmed.startsWith('#')) {
        const parsed = parseHexToRgb(trimmed)
        if (!parsed) return color
        const factor = Math.max(0, 1 - safePercent / 100)
        const hex = rgbToHex(parsed.r * factor, parsed.g * factor, parsed.b * factor)
        const raw = trimmed.slice(1)
        if (raw.length === 4) {
            return `${hex}${raw[3]}${raw[3]}`
        }
        if (raw.length === 8) {
            return `${hex}${raw.slice(6, 8)}`
        }
        return hex
    }

    // Handle rgba/rgb colors
    const rgbMatch = trimmed.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i)
    if (rgbMatch) {
        const r = parseFloat(rgbMatch[1])
        const g = parseFloat(rgbMatch[2])
        const b = parseFloat(rgbMatch[3])
        const a = rgbMatch[4]
        if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
            const factor = Math.max(0, 1 - safePercent / 100)
            const newR = clampByte(r * factor)
            const newG = clampByte(g * factor)
            const newB = clampByte(b * factor)
            if (a !== undefined) {
                return `rgba(${newR}, ${newG}, ${newB}, ${a})`
            }
            return `rgb(${newR}, ${newG}, ${newB})`
        }
    }

    return color
}

// ──────────────────── Color Conversion ────────────────────

/** Convert an RGBA/RGB/HSL/3-digit-hex string to a 6-digit hex string. */
export function rgbaToHex(rgba: string): string {
    if (!rgba || typeof rgba !== 'string') return '#3b82f6'
    const trimmed = rgba.trim()
    if (trimmed.toLowerCase() === 'transparent') return '#000000'
    const parsed = parseColorToRgb(trimmed)
    if (parsed) {
        return rgbToHex(parsed.r, parsed.g, parsed.b)
    }
    return trimmed || '#3b82f6'
}

/** Convert a hex (3/4/6/8-digit), rgb, hsl, or 'transparent' color to rgba with a given alpha. */
export function hexToRgba(hex: string, alpha: number): string {
    const safeAlpha = Number.isFinite(alpha) ? Math.max(0, Math.min(1, alpha)) : 1
    if (!hex || typeof hex !== 'string') return `rgba(59, 130, 246, ${safeAlpha})`

    const trimmed = hex.trim()
    if (!trimmed) return `rgba(59, 130, 246, ${safeAlpha})`
    if (trimmed.toLowerCase() === 'transparent') return 'rgba(0, 0, 0, 0)'

    const parsed = parseColorToRgb(trimmed) || parseHexToRgb(trimmed)
    if (!parsed) return `rgba(59, 130, 246, ${safeAlpha})`

    return `rgba(${parsed.r}, ${parsed.g}, ${parsed.b}, ${safeAlpha})`
}

/**
 * Extract a valid 6-digit `#rrggbb` hex color from any color format (3/4/6/8-digit hex, rgb/rgba, hsl/hsla, 'transparent').
 * Safe for `<input type="color">` which strictly requires `#rrggbb`.
 */
export function getHexFromColor(color: string): string {
    if (!color || typeof color !== 'string') return '#000000'
    const trimmed = color.trim()
    if (!trimmed || trimmed.toLowerCase() === 'transparent') return '#000000'

    const parsed = parseColorToRgb(trimmed)
    if (parsed) {
        return rgbToHex(parsed.r, parsed.g, parsed.b)
    }
    return '#000000'
}

/**
 * Determine if a color (hex, rgb, rgba, hsl) is dark.
 * Uses ITU-R BT.709 perceived luminance formula.
 * Returns true if luminance < 0.5.
 */
export function isDarkColor(color: string | null | undefined): boolean {
    if (!color || color.trim().toLowerCase() === 'transparent') return false
    const parsed = parseColorToRgb(color)
    if (!parsed) return false
    const lum = (0.2126 * parsed.r + 0.7152 * parsed.g + 0.0722 * parsed.b) / 255
    return lum < 0.5
}

// ──────────────────── Opacity ────────────────────

/** Apply opacity to any color format (hex, rgba, rgb, hsl, 'transparent'). */
export function applyOpacityToColor(color: string | undefined, opacityPercent: number): string {
    if (!color || typeof color !== 'string') return 'rgba(59, 130, 246, 1)' // Default blue
    const trimmed = color.trim()
    if (!trimmed) return 'rgba(59, 130, 246, 1)'
    if (trimmed.toLowerCase() === 'transparent') return 'transparent'

    const safePercent = Number.isFinite(opacityPercent) ? Math.max(0, Math.min(100, opacityPercent)) : 100
    const alpha = safePercent / 100

    const parsed = parseColorToRgb(trimmed)
    if (parsed) {
        return `rgba(${parsed.r}, ${parsed.g}, ${parsed.b}, ${alpha})`
    }

    return color
}
