"use client"

import { getZoneZIndex, type RenderedFormat, type RenderedZone, type TextZone, type StatZone, type BackgroundZone, type DecorationZone, type ChartZone, type ImageZone } from "@/lib/format-types"
import { getShapeLayer, type DecorationShape } from "@/lib/stores/decoration-store"
import { generateChartHTMLForTemplate, type HTMLExportOptions } from "@/lib/html-exporter"
import { generateLayeredDecorationsSVGAsync, generateDecorationsCSS } from "./decoration-html-export"
import { getPatternCSS } from "@/lib/utils"
import { useChartStore } from "@/lib/chart-store"
import { useFormatGalleryStore } from "@/lib/stores/format-gallery-store"
import { fetchImageAsBase64, embedImagesInHtmlString, generateGoogleFontLinks, extractFontFamiliesFromHtml } from "@/lib/utils/html-export-utils"
import { collectAllChartFonts } from "@/lib/html-exporter/html-export-font-utils"
import { sanitizeHTML, sanitizeSVG } from "@/lib/utils/sanitize"
import {
    buildZoneBgLayerCSS,
    buildZoneSurfaceCSS,
    computeAutoFitFontSize,
    computeAutoFitSingleLineWidth,
    type BoxShadowToken,
} from "@/lib/format-text-fit"
import { getImageShapeGeometry, getImageShapeShadowCSS } from "@/lib/format-image-shapes"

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
import {
    buildBindingContext,
    hasBindingTokens,
    resolveBindingConfig,
    resolveRecordMonogram,
    resolveTemplateString,
} from "@/lib/data-binding"

// ═══════════════════════════════════════════════════════
// Format → HTML Export
// ═══════════════════════════════════════════════════════

/**
 * Generates a self-contained HTML file from a RenderedFormat + decoration shapes.
 * The output visually reproduces the chart preview area.
 */
export async function exportFormatAsHTML(
    rendered: RenderedFormat,
    decorationShapes: DecorationShape[],
    options: { fileName?: string; htmlOptions?: HTMLExportOptions } = {}
): Promise<string> {
    const { fileName = 'chart-format' } = options
    const { skeleton, renderedZones, colorPalette } = rendered
    const { width, height } = skeleton.dimensions

    // Read reactive contentPackage from format store unless overridden (e.g. isolated share page)
    const hasOverrideState = Boolean(
        options.htmlOptions?.chartDataOverride ||
        options.htmlOptions?.chartConfigOverride ||
        options.htmlOptions?.chartTypeOverride ||
        options.htmlOptions?.contentPackageOverride
    )
    const contentPackage = options.htmlOptions?.contentPackageOverride ?? (hasOverrideState ? null : useFormatGalleryStore.getState().contentPackage)

    // ── Find the chart zone to generate chart JS ──────
    const chartZone = renderedZones.find(rz => rz.zone.type === 'chart')
    const chartPos = chartZone?.zone.position

    // Resolve per-chart config (same logic as use-chart-state hooks)
    const storeState = useChartStore.getState()
    const baseConfig = options.htmlOptions?.chartConfigOverride ?? chartZone?.resolvedChartConfig ?? storeState.chartConfig
    let resolvedConfig = baseConfig
    if (!options.htmlOptions?.chartConfigOverride && !hasOverrideState) {
        if (storeState.chartMode === 'single') {
            const ds = storeState.chartData?.datasets?.[storeState.activeDatasetIndex]
            resolvedConfig = (ds as any)?.chartConfig ?? baseConfig
        } else {
            const group = (storeState as any).groups?.find((g: any) => g.id === storeState.activeGroupId)
            resolvedConfig = group?.chartConfig ?? baseConfig
        }
    }
    const visualSettings = (resolvedConfig as any)?.visualSettings ?? {}

    // Generate chart components using existing infrastructure (matching padded inner container size)
    let chartComponents = { pluginsScript: '', chartStyles: '', chartContainer: '', chartScript: '' }
    if (chartPos) {
        const chartPad = Math.max(0, Number((chartZone?.zone as ChartZone)?.chartConfig?.padding) || 0)
        const baseHtmlOptions: HTMLExportOptions = {
            title: skeleton.name,
            width: Math.max(40, chartPos.width - chartPad * 2),
            height: Math.max(40, chartPos.height - chartPad * 2),
            backgroundColor: 'transparent',
            includeResponsive: true,
            includeAnimations: true,
            includeTooltips: true,
            includeLegend: resolvedConfig?.plugins?.legend?.display ?? true,
            fillArea: visualSettings.fillArea,
            showBorder: visualSettings.showBorder,
            showImages: visualSettings.showImages ?? true,
            showLabels: visualSettings.showLabels ?? true,
            hasBehindLabels: decorationShapes.some(s => s.visible && getShapeLayer(s) === 'behind-labels'),
            hasBehindTitle: decorationShapes.some(s => s.visible && getShapeLayer(s) === 'behind-title'),
            fileName: `${fileName}.html`,
            template: "standard",
            ...(options.htmlOptions || {})
        }
        try {
            chartComponents = await generateChartHTMLForTemplate(baseHtmlOptions)
        } catch (e) {
            console.warn('Failed to generate chart HTML for format export:', e)
        }
    }

    // Build deterministic BindingContext matching the exact data being exported
    const bindingChartData =
        options.htmlOptions?.chartDataOverride ??
        (hasOverrideState ? chartZone?.resolvedChartData : storeState.chartData) ??
        chartZone?.resolvedChartData ??
        storeState.chartData
    const bindingChartType =
        options.htmlOptions?.chartTypeOverride ??
        rendered.chartType ??
        chartZone?.resolvedChartType ??
        storeState.chartType
    const bindingChartMode =
        options.htmlOptions?.chartModeOverride ??
        (hasOverrideState
            ? ((bindingChartData?.datasets?.length || 0) > 1 ? 'grouped' : 'single')
            : storeState.chartMode)

    const bindingContext = buildBindingContext({
        chartType: bindingChartType,
        chartData: bindingChartData,
        chartConfig: resolvedConfig,
        chartMode: bindingChartMode,
        activeDatasetIndex: hasOverrideState ? 0 : storeState.activeDatasetIndex,
        activeGroupId: hasOverrideState ? 'default' : storeState.activeGroupId,
        chartTitle: hasOverrideState ? skeleton.name : storeState.chartTitle,
        legendFilter: hasOverrideState ? { datasets: {}, slices: {} } : storeState.legendFilter,
        contentPackage,
    })

    // ── Asynchronously pre-process zones (contentPackage mapping + binding resolution + Base64 images) ────
    const processedRenderedZones = (await Promise.all(
        renderedZones.map(async rz => {
            if ((rz.zone as any).visible === false) return null
            const cloned = JSON.parse(JSON.stringify(rz)) as RenderedZone
            
            // Map text & stat zone content from contentPackage
            if (contentPackage) {
                if (cloned.zone.type === 'text') {
                    if (cloned.zone.id && contentPackage.zoneOverrides && contentPackage.zoneOverrides[cloned.zone.id] !== undefined) {
                        cloned.resolvedContent = String(contentPackage.zoneOverrides[cloned.zone.id])
                    } else if (cloned.zone.id && (contentPackage as any)[cloned.zone.id] !== undefined) {
                        cloned.resolvedContent = String((contentPackage as any)[cloned.zone.id])
                    } else if (cloned.zone.role && (contentPackage as any)[cloned.zone.role] !== undefined && !cloned.resolvedContent) {
                        cloned.resolvedContent = String((contentPackage as any)[cloned.zone.role])
                    }
                } else if (cloned.zone.type === 'stat') {
                    const valKey = `${cloned.zone.id}_value`
                    const labelKey = `${cloned.zone.id}_label`
                    if ((contentPackage as any)[valKey] !== undefined) {
                        cloned.resolvedValue = String((contentPackage as any)[valKey])
                    }
                    if ((contentPackage as any)[labelKey] !== undefined) {
                        cloned.resolvedLabel = String((contentPackage as any)[labelKey])
                    }
                }
            }

            // Resolve dynamic data bindings for text, stat, image, and decoration zones
            if (cloned.zone.type === 'text') {
                const textZone = cloned.zone as TextZone
                if (textZone.colorBinding) {
                    const cRes = resolveBindingConfig(textZone.colorBinding, bindingContext)
                    if (cRes.found && cRes.formatted) {
                        textZone.style = { ...textZone.style, color: cRes.formatted }
                    }
                }
                if (textZone.backgroundColorBinding) {
                    const bgRes = resolveBindingConfig(textZone.backgroundColorBinding, bindingContext)
                    if (bgRes.found && bgRes.formatted) {
                        textZone.style = { ...textZone.style, backgroundColor: bgRes.formatted, bgType: 'color' } as any
                    }
                }
                const rawText = cloned.resolvedContent || (textZone as any).content || ''
                if (hasBindingTokens(rawText)) {
                    const hasHtml = /<[a-z][\s\S]*>/i.test(rawText)
                    const res = resolveTemplateString(rawText, bindingContext, { escapeHtmlValues: hasHtml })
                    if (res.allRecordsMissing && textZone.missingBehavior === 'hide') {
                        return null
                    }
                    cloned.resolvedContent = res.text
                }
            } else if (cloned.zone.type === 'stat') {
                const statZone = cloned.zone as StatZone
                if (statZone.colorBinding) {
                    const cRes = resolveBindingConfig(statZone.colorBinding, bindingContext)
                    if (cRes.found && cRes.formatted) {
                        statZone.style = { ...statZone.style, valueColor: cRes.formatted }
                    }
                }
                if (statZone.backgroundColorBinding) {
                    const bgRes = resolveBindingConfig(statZone.backgroundColorBinding, bindingContext)
                    if (bgRes.found && bgRes.formatted) {
                        statZone.style = { ...statZone.style, backgroundColor: bgRes.formatted, bgType: 'color' } as any
                    }
                }
                let valueMissing = false
                let labelMissing = false

                if (statZone.valueBinding) {
                    const res = resolveBindingConfig(statZone.valueBinding, bindingContext)
                    cloned.resolvedValue = res.formatted || (res.found ? String(res.raw ?? '') : '—')
                    valueMissing = res.missingRecord
                } else if (hasBindingTokens(cloned.resolvedValue || '')) {
                    const res = resolveTemplateString(cloned.resolvedValue || '', bindingContext)
                    cloned.resolvedValue = res.text || '—'
                    valueMissing = res.allRecordsMissing
                }

                if (statZone.labelBinding) {
                    const res = resolveBindingConfig(statZone.labelBinding, bindingContext)
                    cloned.resolvedLabel = res.formatted
                    labelMissing = res.missingRecord
                } else if (hasBindingTokens(cloned.resolvedLabel || '')) {
                    const res = resolveTemplateString(cloned.resolvedLabel || '', bindingContext)
                    cloned.resolvedLabel = res.text
                    labelMissing = res.allRecordsMissing
                }

                const hasBoth = Boolean(statZone.valueBinding || hasBindingTokens(rz.resolvedValue || '')) &&
                    Boolean(statZone.labelBinding || hasBindingTokens(rz.resolvedLabel || ''))
                const missingRecord = hasBoth ? (valueMissing && labelMissing) : (valueMissing || labelMissing)
                const effectiveMissing =
                    statZone.missingBehavior || statZone.valueBinding?.missingBehavior || statZone.labelBinding?.missingBehavior
                if (missingRecord && effectiveMissing === 'hide') {
                    return null
                }
            } else if (cloned.zone.type === 'image') {
                const imgZone = cloned.zone as ImageZone
                if (imgZone.imageBinding) {
                    const res = resolveBindingConfig(imgZone.imageBinding, bindingContext)
                    let boundUrl = ''
                    if (res.found && res.formatted) {
                        boundUrl = res.formatted
                    } else if (imgZone.imageBinding.fallbackImageUrl) {
                        boundUrl = imgZone.imageBinding.fallbackImageUrl
                    }
                    const effectiveMissing = imgZone.missingBehavior || imgZone.imageBinding.missingBehavior
                    if (res.missingRecord && !boundUrl && effectiveMissing === 'hide') {
                        return null
                    }
                    if (!res.missingRecord && !boundUrl) {
                        if (imgZone.emptyImageBehavior === 'hide') {
                            return null
                        }
                        if (imgZone.emptyImageBehavior === 'monogram') {
                            const mono = resolveRecordMonogram(imgZone.imageBinding, bindingContext)
                            if (mono) {
                                ;(cloned as any).__resolvedMonogram = mono
                            }
                        }
                    }
                    cloned.resolvedImageUrl = boundUrl || undefined
                    // Clear stale static placeholder URL so renderImageZoneHTML doesn't fall back to it
                    imgZone.imageUrl = boundUrl || undefined
                }
            } else if (cloned.zone.type === 'decoration') {
                const decoZone = cloned.zone as DecorationZone
                if (decoZone.colorBinding) {
                    const cRes = resolveBindingConfig(decoZone.colorBinding, bindingContext)
                    if (cRes.missingRecord && (decoZone.missingBehavior || decoZone.colorBinding.missingBehavior) === 'hide') {
                        return null
                    }
                    if (cRes.found && cRes.formatted) {
                        const c = cRes.formatted
                        decoZone.style = {
                            ...decoZone.style,
                            shapeColor: c,
                            borderColor: c,
                            dividerColor: c,
                            lineColor: c,
                            svgColor: c,
                            iconColor: c,
                        }
                    }
                }
            }

            const embedImg = async (url?: string): Promise<string | undefined> => {
                if (!url || typeof url !== 'string' || url.startsWith('data:image/')) return url
                try { return await fetchImageAsBase64(url) } catch { return url }
            }
            if (cloned.resolvedImageUrl) cloned.resolvedImageUrl = await embedImg(cloned.resolvedImageUrl)
            const cz: any = cloned.zone
            if (cz?.imageUrl) cz.imageUrl = await embedImg(cz.imageUrl)
            if (cz?.style?.imageUrl) cz.style.imageUrl = await embedImg(cz.style.imageUrl)
            if (cz?.style?.bgImageUrl) cz.style.bgImageUrl = await embedImg(cz.style.bgImageUrl)
            if (cloned.resolvedContent && cloned.resolvedContent.includes('<img')) {
                try {
                    cloned.resolvedContent = await embedImagesInHtmlString(cloned.resolvedContent)
                } catch (e) {
                    console.warn('Failed to base64 embed format text zone images', e)
                }
            }
            return cloned
        })
    )).filter((rz): rz is RenderedZone => rz !== null)

    // ── Collect custom fonts across zones, rich text, chart config/data, and decorations ──
    const fontFamilies: string[] = [
        ...collectAllChartFonts(resolvedConfig, bindingChartData, decorationShapes),
    ]
    for (const rz of processedRenderedZones) {
        const s = (rz.zone as any).style
        if (s?.fontFamily) fontFamilies.push(s.fontFamily)
        if (s?.valueFontFamily) fontFamilies.push(s.valueFontFamily)
        if (s?.labelFontFamily) fontFamilies.push(s.labelFontFamily)
        if (rz.resolvedContent) {
            fontFamilies.push(...extractFontFamiliesFromHtml(rz.resolvedContent))
        }
    }
    const googleFontLinks = generateGoogleFontLinks(fontFamilies)

    // ── Sort zones by rendering order ──────────────────
    const sortedZones = [...processedRenderedZones].sort((a, b) => getZoneZIndex(a.zone) - getZoneZIndex(b.zone))

    // ── Generate zone HTML ────────────────────────────
    const zonesHTML = sortedZones.map(rz => renderZoneHTML(rz, colorPalette, chartComponents)).filter(Boolean).join('\n        ')

    // ── Generate layered decoration shapes SVGs ───────
    const layeredDecos = await generateLayeredDecorationsSVGAsync(decorationShapes, width, height, bindingContext)

    // ── Build the final HTML ──────────────────────────
    const html = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${escapeHtml(skeleton.name || 'Chart Format')}</title>
    ${googleFontLinks}
    <script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.js"></script>
    <script src="https://cdn.jsdelivr.net/npm/chartjs-adapter-date-fns@3.0.0/dist/chartjs-adapter-date-fns.bundle.min.js"></script>
    <script src="https://cdn.jsdelivr.net/npm/chartjs-plugin-annotation@3.1.0/dist/chartjs-plugin-annotation.min.js"></script>
    
    <!-- Custom Plugins -->
    <script>
        ${chartComponents.pluginsScript}
    </script>
    
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        
        body {
            font-family: 'Inter', Arial, sans-serif;
            background-color: #f5f5f5;
            display: flex;
            justify-content: center;
            align-items: center;
            min-height: 100vh;
            padding: 40px;
            margin: 0;
            -webkit-font-smoothing: antialiased;
            -moz-osx-font-smoothing: grayscale;
            text-rendering: optimizeLegibility;
        }

        .format-viewport {
            position: relative;
            width: ${width}px;
            height: ${height}px;
            flex-shrink: 0;
        }

        .format-container {
            position: relative;
            width: ${width}px;
            height: ${height}px;
            min-width: ${width}px;
            min-height: ${height}px;
            max-width: ${width}px;
            max-height: ${height}px;
            overflow: hidden;
            background-color: #ffffff;
            border-radius: 0px;
            box-shadow: 0 4px 20px rgba(0, 0, 0, 0.15);
            transform-origin: top left;
            -webkit-font-smoothing: antialiased;
            -moz-osx-font-smoothing: grayscale;
            text-rendering: optimizeLegibility;
        }
        
        .format-zone {
            position: absolute;
            overflow: hidden;
        }
        
        .format-zone-text {
            word-break: break-word;
            box-sizing: border-box;
            z-index: 15;
            -webkit-font-smoothing: antialiased;
        }
        
        .format-zone-text p {
            margin: 0 0 0.25em 0;
            text-align: inherit;
            line-height: inherit;
            font-family: inherit;
            font-size: inherit;
            color: inherit;
            font-weight: inherit;
        }
        
        .format-zone-text > p:first-child,
        .format-zone-text > h1:first-child,
        .format-zone-text > h2:first-child,
        .format-zone-text > h3:first-child,
        .format-zone-text > h4:first-child,
        .format-zone-text > ul:first-child,
        .format-zone-text > ol:first-child {
            margin-top: 0 !important;
        }
        
        .format-zone-text > p:last-child,
        .format-zone-text > h1:last-child,
        .format-zone-text > h2:last-child,
        .format-zone-text > h3:last-child,
        .format-zone-text > h4:last-child,
        .format-zone-text > ul:last-child,
        .format-zone-text > ol:last-child {
            margin-bottom: 0 !important;
        }
        
        .format-zone-text h1 { font-size: 2em; font-weight: bold; margin: 0.5em 0; text-align: inherit; }
        .format-zone-text h2 { font-size: 1.5em; font-weight: bold; margin: 0.5em 0; text-align: inherit; }
        .format-zone-text h3 { font-size: 1.17em; font-weight: bold; margin: 0.5em 0; text-align: inherit; }
        .format-zone-text h4 { font-size: 1em; font-weight: bold; margin: 0.5em 0; text-align: inherit; }
        
        .format-zone-text p:empty,
        .format-zone-text p:has(br:only-child) {
            min-height: 1em;
        }
        
        .format-zone-text img {
            max-width: 100%;
            height: auto;
            display: inline-block;
            vertical-align: middle;
            object-fit: fill;
        }
        
        .format-zone-text mark {
            background-color: #fef08a;
            padding: 0.1em 0.2em;
            border-radius: 0.2em;
        }
        
        .format-zone-text u, .html-content-area u {
            text-decoration: underline !important;
        }
        
        .format-zone-text s, .format-zone-text strike, .format-zone-text del,
        .html-content-area s, .html-content-area strike, .html-content-area del {
            text-decoration: line-through !important;
        }
        
        .format-zone-text u s, .format-zone-text u strike, .format-zone-text u del,
        .html-content-area u s, .html-content-area u strike, .html-content-area u del,
        .format-zone-text s u, .format-zone-text strike u, .format-zone-text del u,
        .html-content-area s u, .html-content-area strike u, .html-content-area del u {
            text-decoration: underline line-through !important;
        }
        
        .format-zone-text ul { list-style-type: disc; padding-left: 1.25em; margin: 0.25em 0; }
        .format-zone-text ol { list-style-type: decimal; padding-left: 1.25em; margin: 0.25em 0; }
        .format-zone-text li { margin: 0.2em 0; line-height: inherit; font-family: inherit; font-size: inherit; color: inherit; }
        
        .format-zone-stat {
            display: flex;
            align-items: center;
            justify-content: center;
            z-index: 15;
        }
        
        ${chartComponents.chartStyles}
        .chart-area {
            position: absolute;
            overflow: hidden;
        }
        ${generateDecorationsCSS()}
        
        @media print {
            body { padding: 0; background-color: white; }
            .format-viewport { width: ${width}px !important; height: ${height}px !important; }
            .format-container { transform: none !important; border-radius: 0; box-shadow: none; }
        }
    </style>
</head>
<body>
    <div class="format-viewport">
        <div class="format-container">
            ${layeredDecos.behindChart}
            ${zonesHTML}
            ${layeredDecos.behindLabels}
            ${layeredDecos.behindTitle}
            ${layeredDecos.front}
        </div>
    </div>
    
    <script>
        (function() {
            var vp = document.querySelector('.format-viewport');
            var ct = document.querySelector('.format-container');
            var W = ${width}, H = ${height};
            function fitFormatViewport() {
                if (!vp || !ct) return;
                var availW = Math.max(240, window.innerWidth - 32);
                var s = availW < W ? availW / W : 1;
                ct.style.transform = s < 1 ? 'scale(' + s + ')' : 'none';
                vp.style.width = Math.round(W * s) + 'px';
                vp.style.height = Math.round(H * s) + 'px';
            }
            fitFormatViewport();
            window.addEventListener('resize', fitFormatViewport);
        })();
        ${chartComponents.chartScript}
    </script>
</body>
</html>`

    return html
}

// ═══════════════════════════════════════════════════════
// Zone Rendering Helpers
// ═══════════════════════════════════════════════════════

function renderZoneHTML(
    rz: RenderedZone,
    palette: any,
    chartComponents: { chartContainer: string }
): string {
    const { zone } = rz

    switch (zone.type) {
        case 'background':
            return renderBackgroundZoneHTML(rz)
        case 'text':
            return renderTextZoneHTML(rz)
        case 'stat':
            return renderStatZoneHTML(rz)
        case 'chart':
            return renderChartZoneHTML(rz, chartComponents)
        case 'decoration':
            return renderDecorationZoneHTML(rz)
        case 'image':
            return renderImageZoneHTML(rz)
        default:
            return ''
    }
}

function renderBackgroundZoneHTML(rz: RenderedZone): string {
    const zone = rz.zone as BackgroundZone
    const style: string[] = ['position:absolute', 'inset:0', 'z-index:0']

    const zStyle: any = zone.style || {}
    const rawBgUrl = rz.resolvedImageUrl || zStyle.imageUrl || zStyle.bgImageUrl || (zone as any)?.imageUrl
    const opacity = zStyle.imageOpacity !== undefined ? zStyle.imageOpacity / 100 : (zStyle.opacity !== undefined ? zStyle.opacity : 1)

    // Image background
    if (rawBgUrl) {
        const safeBgUrl = sanitizeSafeUrl(rawBgUrl)
        if (!safeBgUrl) return ''
        const fit = escapeHtml(zStyle.imageFit || 'cover')
        const isBaseTrans = zStyle.baseColorType === 'transparent' ||
            zStyle.baseColor === 'transparent' ||
            zStyle.backgroundColor === 'transparent'
        const baseColor = isBaseTrans ? 'transparent' : (zStyle.baseColor || zStyle.backgroundColor || '#ffffff')

        const containerStyle = [...style]
        if (baseColor && baseColor !== 'transparent') {
            containerStyle.push(`background-color:${escapeHtml(String(baseColor))}`)
        }

        let imgStyle = `width:100%;height:100%;object-fit:${fit}`
        if (opacity < 1) {
            imgStyle += `;opacity:${opacity}`
        }
        if (zStyle.imageBlur || zStyle.blur) {
            imgStyle += `;filter:blur(${Number(zStyle.imageBlur || zStyle.blur) || 0}px)`
        }
        let imgHtml = `<div style="${containerStyle.join(';')}">`
        imgHtml += `<img src="${safeBgUrl}" alt="" style="${imgStyle}"/>`
        if (zStyle.overlay) {
            imgHtml += `<div style="position:absolute;inset:0;background-color:${escapeHtml(String(zStyle.overlay))}"></div>`
        }
        imgHtml += '</div>'
        return imgHtml
    }

    // Gradient background
    if (rz.resolvedGradient) {
        style.push(`background:${rz.resolvedGradient}`)
        return `<div style="${style.join(';')}"></div>`
    }

    // Solid color
    if (zone.style.type === 'solid' && zone.style.color) {
        style.push(`background-color:${zone.style.color}`)
        return `<div style="${style.join(';')}"></div>`
    }

    // Gradient from style
    if (zone.style.type === 'gradient' && zone.style.gradientColor1) {
        const dir = zone.style.gradientDirection || '135deg'
        const c2 = zone.style.gradientColor2 || zone.style.gradientColor1
        style.push(`background:linear-gradient(${dir}, ${zone.style.gradientColor1}, ${c2})`)
        return `<div style="${style.join(';')}"></div>`
    }

    // Pattern
    if (zone.style.type === 'pattern') {
        const color = zone.style.patternColor || '#e2e8f0'
        const patternOpacity = zone.style.patternOpacity || 0.3
        const patternType = zone.style.patternType || 'dots'
        const { styleString } = getPatternCSS(patternType, color, 1)
        
        style.push(`background-color:${zone.style.color || '#ffffff'}`)
        style.push(styleString)
        style.push(`opacity:${patternOpacity}`)
        return `<div style="${style.join(';')}"></div>`
    }

    return ''
}

function renderTextZoneHTML(rz: RenderedZone): string {
    const zone = rz.zone as TextZone
    const pos = zone.position
    if (!pos) return ''

    let text = rz.resolvedContent || ''
    if (!text) return ''

    const zStyle: any = zone.style || {}
    const surface = buildZoneSurfaceCSS(zStyle, 1, { defaultPadding: 4 })
    const baseFontSize = zone.style.fontSize || 14
    const lineHeightVal = zone.style.lineHeight || 1.6
    const fontSize =
        zone.style.autoFit !== false
            ? computeAutoFitFontSize({
                  text,
                  baseFontSize,
                  width: pos.width,
                  height: pos.height,
                  lineHeight: lineHeightVal,
                  padding: surface.paddingPx,
                  fontFamily: zone.style.fontFamily,
                  fontWeight: zone.style.fontWeight,
                  textTransform: zone.style.textTransform,
                  letterSpacing: zone.style.letterSpacing,
              })
            : baseFontSize
    const hasHtml = /<[a-z][\s\S]*>/i.test(text)
    const bgLayer = buildZoneBgLayerCSS(zStyle)

    const style = [
        `left:${pos.x}px`,
        `top:${pos.y}px`,
        `width:${pos.width}px`,
        `height:${pos.height}px`,
        `padding:${surface.paddingCss}`,
        'box-sizing:border-box',
        `font-family:${zone.style.fontFamily || 'Inter, sans-serif'}`,
        `font-size:${fontSize}px`,
        `font-weight:${zone.style.fontWeight || '400'}`,
        `color:${escapeHtml(String(zone.style.color || '#1a1a2e'))}`,
        surface.backgroundColor ? `background-color:${escapeHtml(surface.backgroundColor)}` : '',
        bgLayer.backgroundImage ? `background-image:${escapeHtml(bgLayer.backgroundImage)}` : '',
        bgLayer.backgroundSize ? `background-size:${escapeHtml(bgLayer.backgroundSize)}` : '',
        bgLayer.backgroundPosition ? `background-position:${bgLayer.backgroundPosition}` : '',
        bgLayer.backgroundRepeat ? `background-repeat:${bgLayer.backgroundRepeat}` : '',
        surface.border ? `border:${escapeHtml(surface.border)}` : '',
        surface.borderRadius ? `border-radius:${surface.borderRadius}` : '',
        surface.boxShadow ? `box-shadow:${surface.boxShadow}` : '',
        surface.textShadow ? `text-shadow:${surface.textShadow}` : '',
        `text-align:${zone.style.textAlign || 'left'}`,
        `line-height:${lineHeightVal}`,
        zone.style.letterSpacing ? `letter-spacing:${zone.style.letterSpacing}px` : '',
        zone.style.fontStyle ? `font-style:${zone.style.fontStyle}` : '',
        zone.style.textTransform && zone.style.textTransform !== 'none' ? `text-transform:${zone.style.textTransform}` : '',
        zone.style.textDecoration && zone.style.textDecoration !== 'none' ? `text-decoration:${zone.style.textDecoration}` : '',
        'word-break:break-word',
        `white-space:${hasHtml ? 'normal' : 'pre-wrap'}`,
        'overflow:hidden',
        `z-index:${getZoneZIndex(zone)}`
    ].filter(Boolean).join(';')

    const renderedText = hasHtml ? sanitizeHTML(text) : escapeHtml(text)
    return `<div class="format-zone format-zone-text html-content-area" style="${style}">${renderedText}</div>`
}

function renderStatZoneHTML(rz: RenderedZone): string {
    const zone = rz.zone as StatZone
    const pos = zone.position
    if (!pos) return ''

    const rawValue = String(rz.resolvedValue || '—')
    const value = escapeHtml(rawValue)
    const label = rz.resolvedLabel ? escapeHtml(String(rz.resolvedLabel)) : ''
    const layout = zone.style.layout || 'vertical'

    const zStyle: any = zone.style || {}
    const surface = buildZoneSurfaceCSS(zStyle, 1, { defaultPadding: 4 })
    const effectiveValueSize = computeAutoFitSingleLineWidth({
        text: rawValue,
        baseFontSize: zone.style.valueSize || 28,
        width: pos.width,
        padding: surface.paddingPx,
        fontFamily: zone.style.valueFontFamily,
        fontWeight: zone.style.valueFontWeight || '800',
    })

    const statBgLayer = buildZoneBgLayerCSS(zStyle)

    const containerStyle = [
        `left:${pos.x}px`,
        `top:${pos.y}px`,
        `width:${pos.width}px`,
        `height:${pos.height}px`,
        'display:flex',
        `flex-direction:${layout === 'vertical' ? 'column' : 'row'}`,
        'align-items:center',
        'justify-content:center',
        'gap:2px',
        `padding:${surface.paddingCss}`,
        'box-sizing:border-box',
        surface.backgroundColor ? `background-color:${escapeHtml(surface.backgroundColor)}` : '',
        statBgLayer.backgroundImage ? `background-image:${escapeHtml(statBgLayer.backgroundImage)}` : '',
        statBgLayer.backgroundSize ? `background-size:${escapeHtml(statBgLayer.backgroundSize)}` : '',
        statBgLayer.backgroundPosition ? `background-position:${statBgLayer.backgroundPosition}` : '',
        statBgLayer.backgroundRepeat ? `background-repeat:${statBgLayer.backgroundRepeat}` : '',
        surface.border ? `border:${escapeHtml(surface.border)}` : '',
        surface.borderRadius ? `border-radius:${surface.borderRadius}` : '',
        surface.boxShadow ? `box-shadow:${surface.boxShadow}` : '',
        surface.textShadow ? `text-shadow:${surface.textShadow}` : '',
        `text-align:${escapeHtml(String(zone.style.textAlign || 'center'))}`,
        `z-index:${getZoneZIndex(zone)}`,
    ].filter(Boolean).join(';')

    const valueStyle = [
        `font-size:${effectiveValueSize}px`,
        `font-weight:${escapeHtml(String(zone.style.valueFontWeight || '800'))}`,
        `font-family:${escapeHtml(String(zone.style.valueFontFamily || 'Inter, sans-serif'))}`,
        zone.style.valueFontStyle ? `font-style:${escapeHtml(String(zone.style.valueFontStyle))}` : '',
        zone.style.valueTextDecoration && zone.style.valueTextDecoration !== 'none' ? `text-decoration:${escapeHtml(String(zone.style.valueTextDecoration))}` : '',
        zone.style.tabularNums === false ? '' : 'font-variant-numeric:tabular-nums',
        `color:${escapeHtml(String(zone.style.valueColor || '#1a1a2e'))}`,
        'line-height:1.1',
    ].filter(Boolean).join(';')

    const labelStyle = [
        `font-size:${zone.style.labelSize}px`,
        `font-family:${escapeHtml(String(zone.style.labelFontFamily || 'Inter, sans-serif'))}`,
        `color:${escapeHtml(String(zone.style.labelColor || '#6b7280'))}`,
        'line-height:1.2',
        'text-align:center',
    ].join(';')

    return `<div class="format-zone format-zone-stat" style="${containerStyle}">
        <span style="${valueStyle}">${value}</span>
        ${label ? `<span style="${labelStyle}">${label}</span>` : ''}
    </div>`
}

function renderChartZoneHTML(rz: RenderedZone, chartComponents: { chartContainer: string }): string {
    const zone = rz.zone as ChartZone
    const pos = zone.position
    if (!pos) return ''

    const chartCfg = zone.chartConfig || {}
    const surface = buildZoneSurfaceCSS(chartCfg, 1, { defaultPadding: 0 })
    const style = [
        'position:absolute',
        `left:${pos.x}px`,
        `top:${pos.y}px`,
        `width:${pos.width}px`,
        `height:${pos.height}px`,
        'box-sizing:border-box',
        'overflow:hidden',
        surface.paddingPx > 0 ? `padding:${surface.paddingCss}` : '',
        surface.backgroundColor ? `background-color:${escapeHtml(surface.backgroundColor)}` : '',
        surface.border ? `border:${escapeHtml(surface.border)}` : '',
        surface.borderRadius ? `border-radius:${surface.borderRadius}` : '',
        surface.boxShadow ? `box-shadow:${surface.boxShadow}` : '',
        typeof (zone as any).zIndex === 'number' ? `z-index:${getZoneZIndex(zone)}` : '',
    ].filter(Boolean).join(';')

    return `<div class="chart-area" style="${style}">
        <div style="position:relative;width:100%;height:100%">${chartComponents.chartContainer}</div>
    </div>`
}

function renderDecorationZoneHTML(rz: RenderedZone): string {
    const zone = rz.zone as DecorationZone
    const pos = zone.position
    if (!pos) return ''

    const baseStyle = [
        `left:${pos.x}px`,
        `top:${pos.y}px`,
        `width:${pos.width}px`,
        `height:${pos.height}px`,
        'pointer-events:none',
        `z-index:${getZoneZIndex(zone)}`,
    ]

    // SVG decoration
    if (zone.subtype === 'svg-icon' && rz.resolvedSvg) {
        baseStyle.push(
            'display:flex',
            'align-items:center',
            'justify-content:center',
            `opacity:${zone.style.svgOpacity || 0.6}`,
            `color:${zone.style.svgColor || '#6b7280'}`
        )
        return `<div class="format-zone" style="${baseStyle.join(';')}">${sanitizeSVG(rz.resolvedSvg)}</div>`
    }

    // Border decoration
    if (zone.subtype === 'border') {
        baseStyle.push(
            `border:${zone.style.borderWidth || 1}px ${zone.style.borderStyle || 'solid'} ${zone.style.borderColor || '#e5e7eb'}`,
            zone.style.borderRadius ? `border-radius:${zone.style.borderRadius}px` : ''
        )
        return `<div class="format-zone" style="${baseStyle.filter(Boolean).join(';')}"></div>`
    }

    // Divider decoration
    if (zone.subtype === 'divider') {
        const isHorizontal = pos.width >= pos.height
        const thickness = Math.max(1, zone.style.dividerThickness || 2)
        const lineColor = escapeHtml(String(zone.style.dividerColor || '#e5e7eb'))
        const lineStyle = zone.style.dividerStyle || 'solid'
        baseStyle.push('display:flex', 'align-items:center', 'justify-content:center')
        const divStyle = [
            `width:${isHorizontal ? '100%' : `${thickness}px`}`,
            `height:${isHorizontal ? `${thickness}px` : '100%'}`,
            lineStyle === 'solid' ? `background-color:${lineColor}` : 'background-color:transparent',
            lineStyle !== 'solid' && isHorizontal ? `border-top:${thickness}px ${escapeHtml(String(lineStyle))} ${lineColor}` : '',
            lineStyle !== 'solid' && !isHorizontal ? `border-left:${thickness}px ${escapeHtml(String(lineStyle))} ${lineColor}` : '',
            isHorizontal ? 'border-radius:1px' : '',
        ].filter(Boolean).join(';')
        return `<div class="format-zone" style="${baseStyle.join(';')}"><div style="${divStyle}"></div></div>`
    }

    // Shape decoration
    if (zone.subtype === 'shape') {
        const shapeRadius = zone.style.shapeType === 'circle'
            ? 'border-radius:50%'
            : (zone.style.borderRadius ? `border-radius:${zone.style.borderRadius}px` : '')
        const strokeW = zone.style.strokeWidth || 0
        const borderCss = strokeW > 0
            ? `border:${strokeW}px ${escapeHtml(String(zone.style.strokeStyle || 'solid'))} ${escapeHtml(String(zone.style.strokeColor || zone.style.shapeColor || '#e5e7eb'))}`
            : ''
        baseStyle.push(
            'box-sizing:border-box',
            `background-color:${escapeHtml(String(zone.style.shapeColor || '#e5e7eb'))}`,
            `opacity:${zone.style.shapeOpacity ?? 0.3}`,
            shapeRadius,
            borderCss
        )
        return `<div class="format-zone" style="${baseStyle.filter(Boolean).join(';')}"></div>`
    }

    return ''
}

function renderImageZoneHTML(rz: RenderedZone): string {
    const zone = rz.zone as ImageZone
    const pos = zone.position
    if (!pos) return ''

    const s: any = zone.style || {}
    const imageUrl = rz.resolvedImageUrl || zone.imageUrl
    const mono = (rz as any).__resolvedMonogram
    const shapeGeom = getImageShapeGeometry(s.shape, s.borderRadius, 1)
    const shapeClipCss =
        shapeGeom.kind === 'clip' && shapeGeom.clipPathCss
            ? `clip-path:${shapeGeom.clipPathCss}`
            : shapeGeom.borderRadiusCss
              ? `border-radius:${shapeGeom.borderRadiusCss}`
              : ''
    const buildSvgBorder = (strokeColor: string, strokeWidth: number): string => {
        if (shapeGeom.kind !== 'clip' || !shapeGeom.svgPoints) return ''
        return `<svg viewBox="0 0 100 100" preserveAspectRatio="none" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible"><polygon points="${escapeHtml(shapeGeom.svgPoints)}" fill="none" stroke="${escapeHtml(strokeColor)}" stroke-width="${Math.max(0.5, Number(strokeWidth) || 1)}" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>`
    }

    if (!imageUrl) {
        if (mono) {
            const fontSize = Math.max(10, Math.round(Math.min(pos.width, pos.height) * 0.36))
            const monoStyle = [
                `left:${pos.x}px`,
                `top:${pos.y}px`,
                `width:${pos.width}px`,
                `height:${pos.height}px`,
                shapeClipCss,
                `background-color:${escapeHtml(String(mono.bgTint))}`,
                shapeGeom.kind === 'radius' ? `border:1.5px solid ${escapeHtml(String(mono.borderTint))}` : '',
                `color:${escapeHtml(String(mono.color))}`,
                'position:absolute',
                'display:flex',
                'align-items:center',
                'justify-content:center',
                'font-size:' + `${fontSize}px`,
                'font-weight:700',
                'font-family:Inter, Arial, sans-serif',
                `z-index:${getZoneZIndex(zone)}`,
            ].filter(Boolean).join(';')
            const svgBorder = buildSvgBorder(String(mono.borderTint), 1.5)
            return `<div class="format-zone" style="${monoStyle}">${escapeHtml(String(mono.initials || ''))}${svgBorder}</div>`
        }
        return ''
    }

    const safeImageUrl = sanitizeSafeUrl(imageUrl)
    if (!safeImageUrl) return ''

    const fit = escapeHtml(s.imageFit || 'cover')
    const surface = buildZoneSurfaceCSS(s, 1, { defaultPadding: 0 })
    const shadow = getImageShapeShadowCSS(s.shape, s.boxShadow as BoxShadowToken | undefined)
    const opacityVal = s.imageOpacity !== undefined
        ? Number(s.imageOpacity) / 100
        : (s.opacity !== undefined ? (Number(s.opacity) > 1 ? Number(s.opacity) / 100 : Number(s.opacity)) : 1)
    const blurVal = Number(s.imageBlur || s.blur || 0) || 0

    const outerStyle = [
        `left:${pos.x}px`,
        `top:${pos.y}px`,
        `width:${pos.width}px`,
        `height:${pos.height}px`,
        'position:absolute',
        `z-index:${getZoneZIndex(zone)}`,
        shapeGeom.kind === 'radius' && shapeGeom.borderRadiusCss ? `border-radius:${shapeGeom.borderRadiusCss}` : '',
        shadow.boxShadow ? `box-shadow:${shadow.boxShadow}` : '',
        shadow.filter ? `filter:${shadow.filter}` : '',
    ].filter(Boolean).join(';')

    const innerShellStyle = [
        'width:100%',
        'height:100%',
        'box-sizing:border-box',
        'position:relative',
        'overflow:hidden',
        surface.paddingPx > 0 ? `padding:${surface.paddingCss}` : '',
        shapeClipCss,
        surface.backgroundColor ? `background-color:${escapeHtml(surface.backgroundColor)}` : '',
        shapeGeom.kind === 'radius' && surface.border ? `border:${escapeHtml(surface.border)}` : '',
    ].filter(Boolean).join(';')

    const imgWrapStyle = [
        'width:100%',
        'height:100%',
        'position:relative',
        'overflow:hidden',
        shapeClipCss,
    ].filter(Boolean).join(';')

    const imgInlineStyle = [
        'width:100%',
        'height:100%',
        `object-fit:${fit}`,
        `object-position:${escapeHtml(String(s.objectPosition || 'center'))}`,
        Number.isFinite(opacityVal) && opacityVal < 1 ? `opacity:${opacityVal}` : '',
        blurVal > 0 ? `filter:blur(${blurVal}px)` : '',
    ].filter(Boolean).join(';')

    const svgBorder = surface.border
        ? buildSvgBorder(String(s.borderColor || 'rgba(255, 255, 255, 0.16)'), Number(s.borderWidth) || 1)
        : ''

    let imgHtml = `<div class="format-zone" style="${outerStyle}">`
    imgHtml += `<div style="${innerShellStyle}">`
    imgHtml += `<div style="${imgWrapStyle}">`
    imgHtml += `<img src="${safeImageUrl}" alt="" style="${imgInlineStyle}"/>`
    if (s.overlay) {
        imgHtml += `<div style="position:absolute;inset:0;background-color:${escapeHtml(String(s.overlay))}"></div>`
    }
    imgHtml += `</div></div>${svgBorder}</div>`
    return imgHtml
}
