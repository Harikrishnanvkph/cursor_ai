import { parseColorToRgb } from '@/lib/data-binding/unit-color-utils'

export type BoxShadowToken = 'none' | 'sm' | 'md' | 'lg'
export type TextShadowToken = 'none' | 'subtle' | 'strong'

export const BOX_SHADOW_CSS: Record<BoxShadowToken, string | undefined> = {
  none: undefined,
  sm: '0 2px 8px rgba(15, 23, 42, 0.18)',
  md: '0 8px 24px rgba(15, 23, 42, 0.28)',
  lg: '0 16px 40px rgba(15, 23, 42, 0.38)',
}

export const TEXT_SHADOW_CSS: Record<TextShadowToken, string | undefined> = {
  none: undefined,
  subtle: '0 1px 3px rgba(0, 0, 0, 0.45)',
  strong: '0 2px 8px rgba(0, 0, 0, 0.72)',
}

export function resolveBgColorWithOpacity(bgColor?: string, opacity?: number): string | undefined {
  if (!bgColor || bgColor === 'transparent') return undefined
  if (typeof opacity !== 'number' || !Number.isFinite(opacity) || opacity >= 100) return bgColor
  const alpha = Math.round(Math.max(0, Math.min(100, opacity))) / 100
  const rgb = parseColorToRgb(bgColor)
  return rgb ? `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})` : bgColor
}

function getFontWidthRatio(fontFamily?: string, fontWeight?: string | number, textTransform?: string): number {
  const ff = String(fontFamily || '').toLowerCase()
  let ratio = /bebas|oswald|anton|condensed/.test(ff) ? 0.44 : /mono|courier|consolas|fira code|jetbrains/.test(ff) ? 0.62 : 0.56
  if (textTransform === 'uppercase') ratio *= 1.06
  const nw = typeof fontWeight === 'number' ? fontWeight : fontWeight === 'bold' ? 700 : parseInt(String(fontWeight || '400'), 10) || 400
  return nw >= 700 ? ratio * 1.04 : ratio
}

const HTML_ENTITIES: [RegExp, string][] = [
  [/&nbsp;/gi, ' '], [/&amp;/gi, '&'], [/&lt;/gi, '<'], [/&gt;/gi, '>'], [/&quot;/gi, '"'], [/&#39;/g, "'"],
]

function htmlToPlainParagraphs(raw: string): string[] {
  let s = raw.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(?:p|div|li|h[1-6])>/gi, '\n').replace(/<li\b[^>]*>/gi, '• ').replace(/<[^>]+>/g, '')
  for (const [re, ch] of HTML_ENTITIES) s = s.replace(re, ch)
  const lines = s.split(/\r?\n/)
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop()
  return lines
}

export interface AutoFitTextOptions {
  text: string
  baseFontSize: number
  width: number
  height: number
  lineHeight?: number
  padding?: number
  fontFamily?: string
  fontWeight?: string | number
  textTransform?: string
  letterSpacing?: number
  minFontSize?: number
}

/** O(1) pure text auto-fit: keeps baseFontSize within 8% tolerance, scales down cleanly on overflow. */
export function computeAutoFitFontSize({
  text, baseFontSize, width, height, lineHeight = 1.5, padding = 4,
  fontFamily, fontWeight, textTransform, letterSpacing = 0, minFontSize,
}: AutoFitTextOptions): number {
  if (!text?.trim() || width <= 16 || height <= 12 || baseFontSize <= 10) return baseFontSize
  const paragraphs = htmlToPlainParagraphs(text)
  const ratio = getFontWidthRatio(fontFamily, fontWeight, textTransform)
  const availW = Math.max(20, width - padding * 2)
  const availH = Math.max(12, height - padding * 2)
  const lh = Math.max(1.0, lineHeight || 1.5)
  const minPx = minFontSize ?? Math.max(10, Math.round(baseFontSize * 0.55))

  const estimateH = (fs: number) => {
    const cpl = Math.max(1, Math.floor(availW / Math.max(3, fs * ratio + (letterSpacing || 0))))
    let total = 0
    for (let i = 0; i < paragraphs.length; i++) {
      const len = paragraphs[i].trim().length
      total += len === 0 ? 1 : Math.max(1, Math.ceil(len / cpl))
    }
    return total * fs * lh
  }

  if (estimateH(baseFontSize) <= availH * 1.08) return baseFontSize
  let lo = minPx, hi = Math.floor(baseFontSize), best = minPx
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (estimateH(mid) <= availH) { best = mid; lo = mid + 1 } else { hi = mid - 1 }
  }
  return Math.max(minPx, Math.min(baseFontSize, best))
}

export function computeAutoFitSingleLineWidth({
  text, baseFontSize, width, padding = 4, fontFamily, fontWeight, minFontSize,
}: {
  text: string; baseFontSize: number; width: number; padding?: number; fontFamily?: string; fontWeight?: string | number; minFontSize?: number
}): number {
  if (!text?.trim() || width <= 20 || baseFontSize <= 12) return baseFontSize
  const ratio = getFontWidthRatio(fontFamily, fontWeight)
  const availW = Math.max(20, width - padding * 2)
  const chars = text.trim().length
  if (chars * baseFontSize * ratio <= availW * 1.04) return baseFontSize
  const minPx = minFontSize ?? Math.max(12, Math.round(baseFontSize * 0.55))
  return Math.max(minPx, Math.min(baseFontSize, Math.floor(availW / Math.max(1, chars * ratio))))
}

export interface ZoneSurfaceCSSResult {
  paddingPx: number; paddingCss: string; backgroundColor?: string; border?: string; borderRadius?: string; boxShadow?: string; textShadow?: string
}

export function buildZoneSurfaceCSS(
  style: any,
  scale = 1,
  options?: { defaultPadding?: number; resolvedBgOverride?: string; fallbackBorderRadius?: number }
): ZoneSurfaceCSSResult {
  const paddingPx = typeof style?.padding === 'number' && Number.isFinite(style.padding) && style.padding >= 0
    ? style.padding : (options?.defaultPadding ?? 4)
  const bgOpacity = style?.backgroundOpacity ?? style?.bgOpacity
  const backgroundColor = resolveBgColorWithOpacity(
    options?.resolvedBgOverride !== undefined ? options.resolvedBgOverride : style?.backgroundColor,
    bgOpacity
  )
  const bw = typeof style?.borderWidth === 'number' && Number.isFinite(style.borderWidth) && style.borderWidth > 0 ? style.borderWidth : 0
  const border = bw > 0 ? `${Math.max(0.5, bw * scale)}px solid ${style?.borderColor || 'rgba(255, 255, 255, 0.16)'}` : undefined
  const br = typeof style?.borderRadius === 'number' && style.borderRadius > 0 ? style.borderRadius : options?.fallbackBorderRadius
  const borderRadius = typeof br === 'number' && br > 0 ? `${br * scale}px` : undefined
  const boxShadow = style?.boxShadow && style.boxShadow !== 'none' ? BOX_SHADOW_CSS[style.boxShadow as BoxShadowToken] : undefined
  const textShadow = style?.textShadow && style.textShadow !== 'none' ? TEXT_SHADOW_CSS[style.textShadow as TextShadowToken] : undefined

  return {
    paddingPx, paddingCss: `${paddingPx * scale}px`,
    ...(backgroundColor ? { backgroundColor } : {}),
    ...(border ? { border } : {}),
    ...(borderRadius ? { borderRadius } : {}),
    ...(boxShadow ? { boxShadow } : {}),
    ...(textShadow ? { textShadow } : {}),
  }
}

export function buildZoneBgLayerCSS(
  style: any,
  resolveImgUrl?: (url: string) => string
): { backgroundImage?: string; backgroundSize?: string; backgroundPosition?: string; backgroundRepeat?: string } {
  if (!style) return {}
  const bgType = style.bgType
  const opacity = style.bgOpacity ?? style.backgroundOpacity ?? 100
  if (bgType === 'gradient') {
    const type = style.bgGradientType || 'linear'
    const c1 = resolveBgColorWithOpacity(style.bgGradientColor1 || '#ffffff', opacity) || '#ffffff'
    const c2 = resolveBgColorWithOpacity(style.bgGradientColor2 || '#000000', opacity) || '#000000'
    const dir = type === 'linear' ? (style.bgGradientDirection || 'to right') : 'circle'
    return { backgroundImage: type === 'linear' ? `linear-gradient(${dir}, ${c1}, ${c2})` : `radial-gradient(${dir}, ${c1}, ${c2})` }
  }
  if (bgType === 'image' && style.bgImageUrl) {
    const url = resolveImgUrl ? resolveImgUrl(style.bgImageUrl) : style.bgImageUrl
    const alpha = Math.max(0, Math.min(100, Number(opacity) || 100)) / 100
    return {
      backgroundImage: alpha < 1
        ? `linear-gradient(rgba(255, 255, 255, ${1 - alpha}), rgba(255, 255, 255, ${1 - alpha})), url("${url}")`
        : `url("${url}")`,
      backgroundSize: style.bgImageFit === 'fill' ? '100% 100%' : (style.bgImageFit || 'cover'),
      backgroundPosition: 'center',
      backgroundRepeat: 'no-repeat',
    }
  }
  return {}
}
