"use client"

import { toast } from 'sonner'
import { clampExportScale } from './export-scale'
import { useChartStore } from '@/lib/chart-store'
import { getProxiedImageUrl, requiresProxy } from '@/lib/utils/image-proxy-utils'

export interface DOMScreenshotOptions {
  width: number
  height: number
  scale?: number
  format?: 'png' | 'jpeg'
  quality?: number
  fileName?: string
}

export interface CaptureElementOptions {
  width: number
  height: number
  scale?: number
  format?: 'png' | 'jpeg'
  quality?: number
  filter?: (node: Node) => boolean
}

const DEFAULT_EXPORT_EXCLUDE_CLASSES = [
  'format-zone-toolbar',
  'format-zone-selection-border',
  'format-zone-type-badge',
]

function isDefaultExportIncluded(node: Node): boolean {
  if (!(node instanceof HTMLElement)) return true
  if (node.getAttribute('data-export-ignore') === 'true') return false
  for (const cls of DEFAULT_EXPORT_EXCLUDE_CLASSES) {
    if (node.classList.contains(cls)) return false
  }
  return true
}

/** Mirror cross-origin Google Font stylesheets lacking CORS cssRules access and preload exact zone weights/styles. */
async function prepareFontsForDOMCapture(element: HTMLElement): Promise<HTMLStyleElement[]> {
  const mirroredStyles: HTMLStyleElement[] = []
  if (typeof document === 'undefined') return mirroredStyles

  const mirrorTasks: Promise<void>[] = []
  for (const sheet of Array.from(document.styleSheets)) {
    const href = sheet.href
    if (!href) continue
    let unreadable = false
    try {
      void sheet.cssRules.length
    } catch {
      unreadable = true
    }
    if (unreadable && /fonts\.googleapis\.com/i.test(href)) {
      mirrorTasks.push(
        fetch(href, { mode: 'cors' })
          .then((res) => (res.ok ? res.text() : ''))
          .then((css) => {
            if (!css) return
            const styleEl = document.createElement('style')
            styleEl.setAttribute('data-export-font-mirror', 'true')
            styleEl.textContent = css
            document.head.appendChild(styleEl)
            mirroredStyles.push(styleEl)
          })
          .catch(() => {})
      )
    }
  }
  if (mirrorTasks.length > 0) await Promise.all(mirrorTasks)

  if ('fonts' in document && typeof (document.fonts as any).load === 'function') {
    const specs = new Set<string>()
    const nodes = [element, ...Array.from(element.querySelectorAll('*'))]
    for (const el of nodes) {
      if (!(el instanceof HTMLElement)) continue
      const cs = getComputedStyle(el)
      const primary = cs.fontFamily?.split(',')[0]?.replace(/['"]/g, '').trim()
      if (!primary) continue
      const st = cs.fontStyle === 'italic' ? 'italic ' : ''
      const wt = cs.fontWeight || '400'
      specs.add(`${st}${wt} 16px "${primary}"`)
    }
    await Promise.race([
      Promise.all([
        (document.fonts as any).ready,
        ...Array.from(specs).map((s) => (document.fonts as any).load(s).catch(() => {})),
      ]),
      new Promise((resolve) => setTimeout(resolve, 2000)),
    ]).catch(() => {})
  }
  return mirroredStyles
}

async function fetchUrlAsDataUrl(src: string): Promise<string> {
  const targetUrl = requiresProxy(src) ? getProxiedImageUrl(src) : src
  const res = await fetch(targetUrl)
  const blob = await res.blob()
  return await new Promise<string>((resolve) => {
    const reader = new FileReader()
    reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : '')
    reader.onerror = () => resolve('')
    reader.readAsDataURL(blob)
  })
}

/**
 * Shared high-fidelity DOM -> PNG/JPEG capture used by both Editor and Share views.
 * Handles transform stripping, clamped DPR boost on Chart.js canvases, cross-origin Google Font
 * cssRules mirroring, weight preloading, and base64 inlining for both <img> and <svg><image>.
 */
export async function captureElementToDataUrl(
  element: HTMLElement,
  options: CaptureElementOptions
): Promise<string> {
  const { width, height, format = 'png', quality = 1, filter } = options
  const effectiveScale = clampExportScale(width, height, options.scale ?? 4)

  const origTransform = element.style.transform
  const origTransformOrigin = element.style.transformOrigin
  element.style.transform = 'none'
  element.style.transformOrigin = 'top left'

  const chartBackups: { chart: any; origDpr: number; origWidth: number; origHeight: number }[] = []
  const canvasReplacements: { canvas: HTMLCanvasElement; img: HTMLImageElement }[] = []
  const imgRestores: { img: HTMLImageElement; origSrc: string }[] = []
  const svgImgRestores: { el: SVGImageElement; attr: 'href' | 'xlink:href'; orig: string }[] = []
  let mirroredFontStyles: HTMLStyleElement[] = []

  try {
    await new Promise((resolve) => setTimeout(resolve, 80))

    const { Chart: ChartJS } = await import('chart.js')
    const canvases = Array.from(element.querySelectorAll('canvas'))
    for (const canvas of canvases) {
      let chart = ChartJS.getChart(canvas)
      if (!chart) {
        const globalChart = useChartStore.getState().globalChartRef?.current
        if (globalChart && (globalChart.canvas === canvas || canvases.length === 1)) {
          chart = globalChart
        }
      }
      if (chart) {
        const origDpr = chart.options.devicePixelRatio || window.devicePixelRatio || 1
        const origWidth = chart.width
        const origHeight = chart.height
        chartBackups.push({ chart, origDpr, origWidth, origHeight })
        chart.options.devicePixelRatio = effectiveScale
        chart.resize(origWidth, origHeight)
        chart.update('none')
      }
    }

    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    )

    for (const canvas of canvases) {
      try {
        const snap = canvas.toDataURL('image/png')
        const img = document.createElement('img')
        img.src = snap
        img.className = canvas.className
        img.style.cssText = canvas.style.cssText
        img.style.display = 'block'
        img.style.width = `${canvas.clientWidth || canvas.offsetWidth}px`
        img.style.height = `${canvas.clientHeight || canvas.offsetHeight}px`
        canvas.parentNode?.insertBefore(img, canvas)
        canvas.style.display = 'none'
        canvasReplacements.push({ canvas, img })
      } catch (e) {
        console.warn('Failed to snapshot canvas for export:', e)
      }
    }

    const replacedSet = new Set(canvasReplacements.map((cr) => cr.img))
    const allImages = Array.from(element.querySelectorAll('img')).filter((img) => !replacedSet.has(img))
    await Promise.all(
      allImages.map(async (img) => {
        const src = img.src || img.getAttribute('src') || ''
        if (!src || src.startsWith('data:')) return
        try {
          const dataUrl = await fetchUrlAsDataUrl(src)
          if (dataUrl) {
            imgRestores.push({ img, origSrc: src })
            img.src = dataUrl
          }
        } catch (err) {
          console.warn('Failed to inline image for export:', src, err)
        }
      })
    )

    const svgImages = Array.from(element.querySelectorAll('svg image')) as SVGImageElement[]
    await Promise.all(
      svgImages.map(async (el) => {
        const href = el.getAttribute('href')
        const xlinkHref = el.getAttribute('xlink:href')
        const raw = href || xlinkHref || ''
        if (!raw || raw.startsWith('data:')) return
        try {
          const dataUrl = await fetchUrlAsDataUrl(raw)
          if (dataUrl) {
            const attr: 'href' | 'xlink:href' = href !== null ? 'href' : 'xlink:href'
            svgImgRestores.push({ el, attr, orig: raw })
            el.setAttribute(attr, dataUrl)
          }
        } catch (err) {
          console.warn('Failed to inline SVG image for export:', raw, err)
        }
      })
    )

    mirroredFontStyles = await prepareFontsForDOMCapture(element)

    const { domToPng, domToJpeg } = await import('modern-screenshot')
    const captureOpts = {
      scale: effectiveScale,
      width,
      height,
      quality,
      filter: (node: Node) => isDefaultExportIncluded(node) && (filter ? filter(node) : true),
      style: {
        transform: 'none',
        transformOrigin: 'top left',
      },
    }

    return format === 'jpeg'
      ? await domToJpeg(element, captureOpts)
      : await domToPng(element, captureOpts)
  } finally {
    for (const styleEl of mirroredFontStyles) styleEl.remove()
    for (const { el, attr, orig } of svgImgRestores) el.setAttribute(attr, orig)
    for (const { img, origSrc } of imgRestores) img.src = origSrc
    for (const { canvas, img } of canvasReplacements) {
      canvas.style.display = ''
      if (img.parentNode) img.parentNode.removeChild(img)
    }
    for (const { chart, origDpr, origWidth, origHeight } of chartBackups) {
      chart.options.devicePixelRatio = origDpr
      chart.resize(origWidth, origHeight)
      chart.update('none')
    }
    element.style.transform = origTransform
    element.style.transformOrigin = origTransformOrigin
  }
}

/**
 * Export a DOM element as a pixel-perfect image by screenshotting it with html2canvas.
 * This captures everything exactly as the browser renders it — chart canvas, text areas,
 * decorations SVG, backgrounds, patterns, custom fonts — all in one shot.
 */
export async function exportDOMElementAsImage(
  element: HTMLElement,
  options: DOMScreenshotOptions
): Promise<void> {
  const {
    width,
    height,
    scale: requestedScale = 4,
    format = 'png',
    quality = 1,
    fileName = `chart-export-${new Date().toISOString().slice(0, 10)}`
  } = options
  const scale = clampExportScale(width, height, requestedScale)

  const toastId = 'dom-screenshot-export'
  toast.loading('Preparing image export...', { id: toastId })

  // Save original styles so we can restore them after screenshot
  const origTransform = element.style.transform
  const origTransformOrigin = element.style.transformOrigin

  try {
    // 1. Add export-mode class to hide UI-only elements (guides, selection rings, hover effects)
    element.classList.add('dom-export-mode')

    // 2. Strip CSS transforms (zoom/pan) so html2canvas captures at native resolution
    element.style.transform = 'none'
    element.style.transformOrigin = 'top left'

    // 3. Wait for the browser to repaint with the cleaned-up state and ensure fonts are loaded
    await new Promise(resolve => setTimeout(resolve, 150))
    if (typeof document !== 'undefined' && 'fonts' in document) {
      try {
        await Promise.race([
          (document.fonts as any).ready,
          new Promise(resolve => setTimeout(resolve, 1500))
        ])
      } catch (_) {}
    }

    // 4. Capture the DOM element with html2canvas (hardened for CORS images & SVG <image> elements)
    const { default: html2canvas } = await import('html2canvas')
    const canvas = await html2canvas(element, {
      scale,
      backgroundColor: null, // Preserve transparency
      useCORS: true,
      allowTaint: false,
      width,
      height,
      logging: false,
      onclone: (clonedDoc: Document) => {
        // Ensure all cloned <img> and SVG <image> nodes carry crossorigin="anonymous" so canvas never taints
        clonedDoc.querySelectorAll('img').forEach((img) => {
          if (!img.getAttribute('crossorigin') && !img.src.startsWith('data:')) {
            img.setAttribute('crossorigin', 'anonymous')
          }
        })
        clonedDoc.querySelectorAll('svg image').forEach((svgImg) => {
          const href = svgImg.getAttribute('href') || svgImg.getAttribute('xlink:href') || ''
          if (href && !href.startsWith('data:') && !svgImg.getAttribute('crossorigin')) {
            svgImg.setAttribute('crossorigin', 'anonymous')
          }
        })
      },
      // Ignore elements marked for export exclusion
      ignoreElements: (el: Element) => {
        return el.hasAttribute('data-export-ignore')
      }
    })

    // 5. Convert canvas to blob and trigger download
    const mimeType = format === 'jpeg' ? 'image/jpeg' : 'image/png'
    const dataUrl = canvas.toDataURL(mimeType, quality)

    const link = document.createElement('a')
    link.href = dataUrl
    link.download = `${fileName}.${format}`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)

    toast.success('Image downloaded successfully!', { id: toastId })
  } catch (error) {
    console.error('DOM screenshot export failed:', error)
    toast.error('Failed to export image. Please try again.', { id: toastId })
    throw error
  } finally {
    // 6. Always restore original state
    element.classList.remove('dom-export-mode')
    element.style.transform = origTransform
    element.style.transformOrigin = origTransformOrigin
  }
}
