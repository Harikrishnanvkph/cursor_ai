import test from 'node:test'
import assert from 'node:assert/strict'
import { generateDecorationsSVG } from '../decoration-html-export'
import { exportFormatAsHTML } from '../format-html-export'
import { buildZoneSurfaceCSS, buildZoneBgLayerCSS } from '@/lib/format-text-fit'
import type { DecorationShape } from '@/lib/stores/decoration-store'
import type { RenderedFormat } from '@/lib/format-types'

test('generateDecorationsSVG strips XSS payloads while preserving foreignObject, safe HTML, and vector SVG', () => {
  const shapes: DecorationShape[] = [
    {
      id: 'tb-1',
      type: 'textbox',
      x: 10,
      y: 10,
      width: 200,
      height: 80,
      rotation: 0,
      fillColor: 'transparent',
      fillOpacity: 100,
      strokeColor: '#ffffff',
      strokeWidth: 0,
      strokeStyle: 'solid',
      visible: true,
      locked: false,
      zIndex: 1,
      text: '<b>Safe Bold</b><script>alert(1)</script><img src="x" onerror="alert(2)">',
    },
    {
      id: 'callout-1',
      type: 'text-callout',
      x: 20,
      y: 100,
      width: 200,
      height: 80,
      rotation: 0,
      fillColor: '#111827',
      fillOpacity: 100,
      strokeColor: '#ffffff',
      strokeWidth: 1,
      strokeStyle: 'solid',
      visible: true,
      locked: false,
      zIndex: 2,
      text: '<i>Note</i><script>evil()</script>',
    },
    {
      id: 'svg-1',
      type: 'deco-svg',
      x: 240,
      y: 10,
      width: 64,
      height: 64,
      rotation: 0,
      fillColor: '#38bdf8',
      fillOpacity: 100,
      strokeColor: '#38bdf8',
      strokeWidth: 0,
      strokeStyle: 'solid',
      visible: true,
      locked: false,
      zIndex: 3,
      svgContent: '<svg viewBox="0 0 24 24"><path d="M2 2h20" fill="currentColor" onload="alert(3)"/><script>alert(4)</script></svg>',
    },
    {
      id: 'img-bad',
      type: 'deco-image',
      x: 320,
      y: 10,
      width: 64,
      height: 64,
      rotation: 0,
      fillColor: 'transparent',
      fillOpacity: 100,
      strokeColor: 'transparent',
      strokeWidth: 0,
      strokeStyle: 'solid',
      visible: true,
      locked: false,
      zIndex: 4,
      imageUrl: 'javascript:alert(5)',
    },
    {
      id: 'img-ok',
      type: 'deco-image',
      x: 400,
      y: 10,
      width: 64,
      height: 64,
      rotation: 0,
      fillColor: 'transparent',
      fillOpacity: 100,
      strokeColor: 'transparent',
      strokeWidth: 0,
      strokeStyle: 'solid',
      visible: true,
      locked: false,
      zIndex: 5,
      imageUrl: 'data:image/png;base64,iVBORw0KGgo=',
    },
  ]

  const out = generateDecorationsSVG(shapes, 800, 600)
  assert.ok(out.includes('<foreignObject'), 'Outer foreignObject wrappers must be preserved')
  assert.ok(out.includes('<b>Safe Bold</b>'), 'Safe HTML formatting must remain')
  assert.ok(out.includes('<i>Note</i>'), 'Safe callout HTML must remain')
  assert.ok(out.includes('<path d="M2 2h20"'), 'Legitimate vector path must remain')
  assert.ok(out.includes('href="data:image/png;base64,iVBORw0KGgo="'), 'Safe data:image URL must remain')
  assert.equal(out.includes('<script'), false, 'No script tags may survive')
  assert.equal(out.includes('onerror='), false, 'Event handlers must be stripped')
  assert.equal(out.includes('onload='), false, 'SVG event handlers must be stripped')
  assert.equal(out.includes('javascript:'), false, 'javascript: URLs must be rejected')
})

test('exportFormatAsHTML sanitizes zones, escapes title/stats, applies chartConfig bg, and keeps image below text', async () => {
  const rendered: RenderedFormat = {
    chartType: 'bar',
    variantId: 'fmt-test-bar',
    variantLabel: 'Test · bar · 4:3',
    colorPalette: {
      primary: '#3b82f6',
      secondary: '#8b5cf6',
      accent: '#f59e0b',
      text: '#ffffff',
      background: '#0f172a',
      chartColors: ['#3b82f6'],
    },
    skeleton: {
      id: 'fmt-test',
      name: 'Test</title><script>alert(1)</script>',
      description: '',
      category: 'infographic',
      tags: [],
      hasPrefilledBackground: false,
      dimensions: { width: 800, height: 600, aspect: '4:3', label: 'Test' },
      zones: [],
      colorPalette: {
        primary: '#3b82f6',
        secondary: '#8b5cf6',
        accent: '#f59e0b',
        text: '#ffffff',
        background: '#0f172a',
        chartColors: ['#3b82f6'],
      },
    },
    renderedZones: [
      {
        zone: {
          id: 'txt-1',
          type: 'text',
          role: 'title',
          position: { x: 20, y: 20, width: 300, height: 60 },
          style: { fontSize: 24, fontFamily: 'Inter', fontWeight: '700', color: '#fff', textAlign: 'left', lineHeight: 1.2 },
        } as any,
        resolvedContent: '<b>Title</b><script>alert(9)</script>',
      },
      {
        zone: {
          id: 'stat-1',
          type: 'stat',
          role: 'highlight',
          position: { x: 20, y: 100, width: 150, height: 80 },
          style: { valueSize: 32, labelSize: 12, valueColor: '#fff', labelColor: '#ccc', layout: 'vertical' },
        } as any,
        resolvedValue: '<img src=x onerror=alert(1)>',
        resolvedLabel: '<script>x</script>',
      },
      {
        zone: {
          id: 'img-1',
          type: 'image',
          position: { x: 20, y: 200, width: 200, height: 200 },
          style: { imageFit: 'cover' },
          imageUrl: 'data:image/png;base64,iVBORw0KGgo=',
        } as any,
        resolvedImageUrl: 'data:image/png;base64,iVBORw0KGgo=',
      },
      {
        zone: {
          id: 'chart-1',
          type: 'chart',
          position: { x: 300, y: 100, width: 400, height: 300 },
          chartConfig: {
            preferredChartTypes: ['bar'],
            backgroundColor: '#123456',
            legendPosition: 'bottom',
          },
        } as any,
        resolvedChartType: 'bar',
        resolvedChartData: { labels: ['A'], datasets: [{ label: 'S', data: [1] }] },
        resolvedChartConfig: { plugins: { legend: { display: false } } },
      },
    ],
  }

  const html = await exportFormatAsHTML(rendered, [], {
    htmlOptions: {
      chartTypeOverride: 'bar',
      chartDataOverride: { labels: ['A'], datasets: [{ label: 'S', data: [1] }] },
      chartConfigOverride: { plugins: { legend: { display: false } } },
      contentPackageOverride: null,
    },
  })

  assert.ok(html.includes('&lt;/title&gt;&lt;script&gt;alert(1)&lt;/script&gt;'), 'Title tag breakout must be escaped')
  assert.ok(html.includes('<b>Title</b>'), 'Safe rich text tag must remain')
  assert.equal(html.includes('<script>alert(9)</script>'), false, 'Zone script tag must be stripped')
  assert.equal(html.includes('<img src=x onerror=alert(1)>'), false, 'Stat XSS must be escaped')
  assert.ok(html.includes('background-color:#123456'), 'Chart zone backgroundColor must be rendered')

  const imgIdx = html.indexOf('data:image/png;base64,iVBORw0KGgo=')
  const txtIdx = html.indexOf('<div class="format-zone format-zone-text')
  assert.ok(imgIdx !== -1 && txtIdx !== -1 && imgIdx < txtIdx, 'Image zone must render before Text zone in z-order')
})

test('exportFormatAsHTML renders Slice 1 surface polish (padding, border, shadow, tabular-nums, auto-fit fontSize)', async () => {
  const longNarrative = 'Apple commands $5.14T across hardware and high-margin services while NVIDIA, Alphabet, Microsoft, and Amazon expand AI infrastructure capacity globally. '.repeat(4)
  const rendered: RenderedFormat = {
    variantId: 'slice1-export-check',
    variantLabel: 'Slice 1 Export Check',
    chartType: 'bar',
    colorPalette: { primary: '#3b82f6', secondary: '#8b5cf6', text: '#ffffff', background: '#0f172a', accent: '#f59e0b' },
    skeleton: {
      id: 'fmt-slice1-sec',
      name: 'Slice 1 Polish',
      description: '',
      category: 'presentation',
      dimensions: { width: 1200, height: 700, aspect: '16:9', label: 'HD' },
      zones: [],
      colorPalette: { primary: '#3b82f6', secondary: '#8b5cf6', text: '#ffffff', background: '#0f172a', accent: '#f59e0b' },
      tags: [],
      hasPrefilledBackground: false,
    } as any,
    renderedZones: [
      {
        zone: {
          id: 'txt-polished',
          type: 'text',
          role: 'body',
          position: { x: 40, y: 40, width: 420, height: 180 },
          style: {
            fontSize: 24,
            fontFamily: 'Inter',
            fontWeight: '400',
            color: '#f8fafc',
            backgroundColor: '#0f172a',
            backgroundOpacity: 80,
            padding: 16,
            borderWidth: 1,
            borderColor: '#334155',
            borderRadius: 12,
            boxShadow: 'md',
            textShadow: 'subtle',
            textAlign: 'left',
            lineHeight: 1.5,
          },
        } as any,
        resolvedContent: longNarrative,
      },
      {
        zone: {
          id: 'stat-polished',
          type: 'stat',
          role: 'highlight',
          position: { x: 500, y: 40, width: 220, height: 110 },
          style: {
            valueSize: 38,
            labelSize: 12,
            valueColor: '#38bdf8',
            labelColor: '#94a3b8',
            layout: 'vertical',
            backgroundColor: '#0f172a',
            backgroundOpacity: 85,
            padding: 12,
            borderRadius: 10,
            boxShadow: 'sm',
          },
        } as any,
        resolvedValue: '$5.14T',
        resolvedLabel: 'Apple Market Cap',
      },
    ],
  }

  const html = await exportFormatAsHTML(rendered, [], {
    htmlOptions: {
      chartTypeOverride: 'bar',
      chartDataOverride: { labels: ['Apple'], datasets: [{ label: 'Cap', data: [5.14] }] },
      chartConfigOverride: {},
      contentPackageOverride: null,
    },
  })

  assert.ok(html.includes('padding:16px'), 'Text zone custom padding must export')
  assert.ok(html.includes('background-color:rgba(15, 23, 42, 0.8)'), 'Hex + backgroundOpacity must export as rgba')
  assert.ok(html.includes('border:1px solid #334155'), 'Border CSS must export')
  assert.ok(html.includes('box-shadow:0 8px 24px rgba(15, 23, 42, 0.28)'), 'boxShadow token must export')
  assert.ok(html.includes('text-shadow:0 1px 3px rgba(0, 0, 0, 0.45)'), 'textShadow token must export')
  assert.ok(html.includes('font-variant-numeric:tabular-nums'), 'tabular-nums must export on stat zone')
  assert.equal(html.includes('font-size:24px'), false, 'Overflowing long body must auto-fit smaller than 24px in export')
})

test('Parity audit fixes: unitless line-height, pre-wrap, chart-area CSS order, label/chart fonts, and bgOpacity/gradient parity', async () => {
  const legacySurface = buildZoneSurfaceCSS({ backgroundColor: '#1e293b', bgOpacity: 50, padding: 8 }, 1)
  assert.equal(legacySurface.backgroundColor, 'rgba(30, 41, 59, 0.5)')
  const gradBg = buildZoneBgLayerCSS({
    bgType: 'gradient',
    bgGradientType: 'linear',
    bgGradientDirection: 'to right',
    bgGradientColor1: '#111827',
    bgGradientColor2: '#3b82f6',
    bgOpacity: 80,
  })
  assert.ok(gradBg.backgroundImage?.includes('linear-gradient(to right, rgba(17, 24, 39, 0.8), rgba(59, 130, 246, 0.8))'))

  const rendered: RenderedFormat = {
    variantId: 'parity-check',
    variantLabel: 'Parity Check',
    chartType: 'bar',
    colorPalette: { primary: '#3b82f6', secondary: '#8b5cf6', text: '#0f172a', background: '#f5f0e8', accent: '#c2410c' },
    skeleton: {
      id: 'fmt-parity',
      name: 'Parity',
      description: '',
      category: 'infographic',
      dimensions: { width: 1000, height: 1200, aspect: '5:6', label: 'Poster' },
      zones: [],
      colorPalette: { primary: '#3b82f6', secondary: '#8b5cf6', text: '#0f172a', background: '#f5f0e8', accent: '#c2410c' },
      tags: [],
      hasPrefilledBackground: false,
    } as any,
    renderedZones: [
      {
        zone: {
          id: 't-lora',
          type: 'text',
          role: 'title',
          position: { x: 40, y: 40, width: 920, height: 120 },
          style: { fontSize: 34, fontFamily: "'Lora', Georgia, serif", fontWeight: '700', color: '#1c1917', textAlign: 'center', lineHeight: 1.25 },
        } as any,
        resolvedContent: 'LINE ONE\nLINE TWO',
      },
      {
        zone: {
          id: 'stat-lbl-font',
          type: 'stat',
          role: 'highlight',
          position: { x: 40, y: 200, width: 300, height: 120 },
          style: { valueSize: 32, labelSize: 13, valueColor: '#c2410c', labelColor: '#57534e', layout: 'vertical', valueFontFamily: "'IBM Plex Mono', monospace", labelFontFamily: "'Plus Jakarta Sans', sans-serif" },
        } as any,
        resolvedValue: '$17T',
        resolvedLabel: 'MARKET CAP',
      },
      {
        zone: {
          id: 'c-parity',
          type: 'chart',
          position: { x: 40, y: 360, width: 920, height: 500 },
          chartConfig: { backgroundColor: '#ffffff', padding: 12, borderRadius: 12, boxShadow: 'sm' },
        } as any,
        resolvedChartType: 'bar',
        resolvedChartData: { labels: ['Apple'], datasets: [{ label: 'Cap', data: [5.14] }] },
        resolvedChartConfig: { plugins: { title: { display: true, font: { family: 'Space Grotesk' } } } },
      },
    ],
  }

  const html = await exportFormatAsHTML(rendered, [], {
    htmlOptions: {
      chartTypeOverride: 'bar',
      chartDataOverride: { labels: ['Apple'], datasets: [{ label: 'Cap', data: [5.14] }] },
      chartConfigOverride: { plugins: { title: { display: true, font: { family: 'Space Grotesk' } } } },
      contentPackageOverride: null,
    },
  })

  assert.ok(html.includes('line-height:1.25;'), 'Text zone must emit unitless line-height matching FormatRenderer')
  assert.ok(html.includes('white-space:pre-wrap'), 'Plain text zone must preserve newlines via white-space:pre-wrap')
  assert.ok(html.includes('margin: 0 0 0.25em 0;'), 'Paragraph margin must match FormatRenderer globals.css')
  assert.ok(html.includes('Plus+Jakarta+Sans') && html.includes('Space+Grotesk') && html.includes('Lora'), 'All zone/label/chart Google Fonts must be linked')
  assert.ok(html.includes('class="chart-area" style="position:absolute;'), '.chart-area must keep position:absolute inline & after chartStyles')
  const relIdx = html.lastIndexOf('position: relative;\n        width:')
  const absIdx = html.lastIndexOf('.chart-area {\n            position: absolute;')
  assert.ok(absIdx > relIdx, '.chart-area absolute rule must come after chartComponents.chartStyles')
})

test('exportFormatAsHTML exports shaped image zones with circle/clip-path, SVG borders, monograms, and contain/cover/fill fits', async () => {
  const rendered: RenderedFormat = {
    variantId: 'img-shapes-export',
    variantLabel: 'Image Shapes Export',
    chartType: 'bar',
    colorPalette: { primary: '#3b82f6', secondary: '#8b5cf6', text: '#ffffff', background: '#0f172a', accent: '#f59e0b' },
    skeleton: {
      id: 'fmt-img-shapes',
      name: 'Image Shapes',
      description: '',
      category: 'infographic',
      dimensions: { width: 1000, height: 800, aspect: '5:4', label: 'Test' },
      zones: [],
      colorPalette: { primary: '#3b82f6', secondary: '#8b5cf6', text: '#ffffff', background: '#0f172a', accent: '#f59e0b' },
      tags: [],
      hasPrefilledBackground: false,
    } as any,
    renderedZones: [
      {
        zone: {
          id: 'img-circle',
          type: 'image',
          position: { x: 20, y: 20, width: 160, height: 160 },
          style: { shape: 'circle', imageFit: 'contain', padding: 6, backgroundColor: '#ffffff' },
          imageUrl: 'data:image/png;base64,iVBORw0KGgo=',
        } as any,
        resolvedImageUrl: 'data:image/png;base64,iVBORw0KGgo=',
      },
      {
        zone: {
          id: 'img-hex',
          type: 'image',
          position: { x: 220, y: 20, width: 200, height: 180 },
          style: { shape: 'hexagon', imageFit: 'fill', borderWidth: 2, borderColor: '#38bdf8', boxShadow: 'md' },
          imageUrl: 'data:image/png;base64,iVBORw0KGgo=',
        } as any,
        resolvedImageUrl: 'data:image/png;base64,iVBORw0KGgo=',
      },
      {
        zone: {
          id: 'img-diamond-mono',
          type: 'image',
          contentMode: 'bound',
          imageBinding: { version: 1, selector: { domain: 'record', mode: 'rank', position: 1 }, property: 'image' },
          emptyImageBehavior: 'monogram',
          position: { x: 460, y: 20, width: 120, height: 120 },
          style: { shape: 'diamond', imageFit: 'cover' },
        } as any,
      },
    ],
  }

  const html = await exportFormatAsHTML(rendered, [], {
    htmlOptions: {
      chartTypeOverride: 'bar',
      chartDataOverride: { labels: ['Alpha'], datasets: [{ label: 'S', data: [42] }] },
      chartConfigOverride: {},
      contentPackageOverride: null,
    },
  })

  assert.ok(html.includes('border-radius:50%'), 'Circle image zone must emit border-radius:50%')
  assert.ok(html.includes('object-fit:contain'), 'Contain fit must be preserved')
  assert.ok(html.includes('object-fit:fill'), 'Fill fit must be preserved')
  assert.ok(html.includes('clip-path:polygon(50% 0%, 100% 25%, 100% 75%, 50% 100%, 0% 75%, 0% 25%)'), 'Hexagon clip-path must be emitted')
  assert.ok(html.includes('<polygon points="50,0 100,25 100,75 50,100 0,75 0,25"'), 'Polygon border SVG must be emitted for bordered hex image')
  assert.ok(html.includes('drop-shadow('), 'Polygon boxShadow must emit drop-shadow filter')
  assert.ok(html.includes('clip-path:polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%)'), 'Diamond monogram must emit diamond clip-path')
})
