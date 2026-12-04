import { generateCustomLabelPluginCode } from "./custom-label-plugin-code";
import { generateUniversalImagePluginCode } from "./image-plugin-code";
import { generateEnhancedTitlePluginCode } from "./enhanced-title-plugin-code";

import { generateSubtitlePluginCode } from "./subtitle-plugin-code";
import { generate3DPiePluginCode } from "./3d-pie-plugin-code";
import { generate3DBarPluginCode } from "./3d-bar-plugin-code";
import { generateSlicePatternPluginCode } from "./slice-pattern-plugin-code";
import { generateWatermarkPluginCode } from "./watermark-plugin-code";
import { generateFunnelPluginCode } from "./funnel-plugin-code";
import { generateGaugePluginCode } from "./gauge-plugin-code";
import { generateWaterfallPluginCode } from "./waterfall-plugin-code";
import { generateTimelineCrosshairPluginCode } from "./timeline-crosshair-plugin-code";
import { generatePaddingAndFontPatchesCode } from "../html-exporter/html-export-font-utils";

// Re-export individual generators for direct use
export {
    generateCustomLabelPluginCode,
    generateUniversalImagePluginCode,

    generate3DPiePluginCode,
    generate3DBarPluginCode,
    generateSlicePatternPluginCode,
    generateWatermarkPluginCode,
    generateFunnelPluginCode,
    generateGaugePluginCode,
    generateWaterfallPluginCode,
    generateTimelineCrosshairPluginCode,
};

/**
 * Generate the complete plugin system for HTML export
 */
export function generateCompletePluginSystem(chartConfig: any): string {
    const customLabelsConfig = (chartConfig.plugins as any)?.customLabels;

    const subtitleConfig = (chartConfig.plugins as any)?.subtitle;
    const titleConfig = (chartConfig.plugins as any)?.title;
    const hasCustomLabels = customLabelsConfig && customLabelsConfig.labels;
    const hasImages = chartConfig.data?.datasets?.some((ds: any) => Array.isArray(ds.pointImages) && ds.pointImages.some((v: any) => !!v));

    const hasSubtitle = subtitleConfig && subtitleConfig.display && subtitleConfig.text;
    const has3DPie = (chartConfig.plugins as any)?.pie3d?.enabled;
    const has3DBar = (chartConfig.plugins as any)?.bar3d?.enabled;
    const hasFunnel = (chartConfig.plugins as any)?.funnel?.enabled;
    const hasWatermark = !!(chartConfig.plugins as any)?.watermark || !!(chartConfig as any)?.watermark;
    const hasGauge = (chartConfig.plugins as any)?.gauge?.enabled;
    const hasWaterfall = (chartConfig.plugins as any)?.waterfall?.enabled;
    const hasTimelineCrosshair = (chartConfig.plugins as any)?.timelineCrosshair?.enabled !== false &&
        (chartConfig.chartType === 'timeline' || (chartConfig.plugins as any)?.timelineCrosshair !== undefined);

    const hasEnhancedTitle = Boolean(
        titleConfig?.display &&
        (titleConfig?.shadow || titleConfig?.stroke || (titleConfig?.rotation !== false && titleConfig?.rotation !== undefined))
    );
    let pluginCode = '';

    // Add enhanced title plugin if needed
    if (hasEnhancedTitle) {
        pluginCode += generateEnhancedTitlePluginCode();
    }

    // Add custom label plugin if needed
    if (hasCustomLabels) {
        pluginCode += generateCustomLabelPluginCode(customLabelsConfig);
    }

    // Add universal image plugin if needed
    if (hasImages) {
        pluginCode += generateUniversalImagePluginCode();
    }



    // Add 3D Pie plugin if needed
    if (has3DPie) {
        pluginCode += generate3DPiePluginCode();
    }

    // Add 3D Bar plugin if needed
    if (has3DBar) {
        pluginCode += generate3DBarPluginCode();
    }

    // Add Funnel plugin if needed
    if (hasFunnel) {
        pluginCode += generateFunnelPluginCode();
    }

    // Add Gauge plugin if needed
    if (hasGauge) {
        pluginCode += generateGaugePluginCode();
    }

    // Add Waterfall plugin if needed
    if (hasWaterfall) {
        pluginCode += generateWaterfallPluginCode();
    }

    // Add Timeline Crosshair plugin if needed
    if (hasTimelineCrosshair) {
        pluginCode += generateTimelineCrosshairPluginCode();
    }

    // Add Slice Pattern plugin if any dataset has patterns
    const hasPatterns = chartConfig.data?.datasets?.some((ds: any) =>
        (ds.datasetPattern && ds.datasetPattern.type) ||
        (Array.isArray(ds.slicePatterns) && ds.slicePatterns.some((p: any) => p && p.type))
    );
    if (hasPatterns) {
        pluginCode += generateSlicePatternPluginCode();
    }

    // Add Watermark plugin if needed
    if (hasWatermark) {
        pluginCode += generateWatermarkPluginCode();
    }

    // Add Zero Line Highlight plugin if enabled
    if ((chartConfig.plugins as any)?.zeroLineHighlight?.enabled) {
        pluginCode += `
        // Zero Line Highlight Plugin
        const zeroLineHighlightPlugin = {
            id: 'zeroLineHighlight',
            beforeDatasetsDraw(chart) {
                const opts = chart.config?.options?.plugins?.zeroLineHighlight;
                if (!opts || opts.enabled !== true) return;
                const axisKey = opts.axis || 'y';
                const scale = chart.scales?.[axisKey];
                if (!scale || scale.type === 'category' || scale.min > 0 || scale.max < 0) return;
                const { ctx, chartArea } = chart;
                if (!chartArea) return;
                const zeroPixel = scale.getPixelForValue(0);
                if (axisKey === 'y') {
                    if (zeroPixel < chartArea.top - 1 || zeroPixel > chartArea.bottom + 1) return;
                } else {
                    if (zeroPixel < chartArea.left - 1 || zeroPixel > chartArea.right + 1) return;
                }
                ctx.save();
                ctx.beginPath();
                if (axisKey === 'y') {
                    ctx.moveTo(chartArea.left, zeroPixel);
                    ctx.lineTo(chartArea.right, zeroPixel);
                } else {
                    ctx.moveTo(zeroPixel, chartArea.top);
                    ctx.lineTo(zeroPixel, chartArea.bottom);
                }
                ctx.lineWidth = opts.lineWidth ?? 2.5;
                ctx.strokeStyle = opts.color || '#1e293b';
                ctx.stroke();
                ctx.restore();
            }
        };
        Chart.register(zeroLineHighlightPlugin);
        `;
    }

    // Always include Chart.js 4-way padding, title alignment, and asymmetric tick padding runtime patches
    pluginCode += generatePaddingAndFontPatchesCode();

    // Include Chart.js layer overlay sync + Title/Tooltip context routing for layered HTML exports
    pluginCode += `
    // Chart Layer Overlay Plugin & Patches for HTML Export
    (function() {
      if (typeof Chart === 'undefined') return;
      function syncOverlay(chart, overlay) {
        if (!overlay || !chart || !chart.canvas) return;
        var base = chart.canvas;
        if (overlay.width !== base.width) overlay.width = base.width;
        if (overlay.height !== base.height) overlay.height = base.height;
        var w = chart.width || base.clientWidth;
        var h = chart.height || base.clientHeight;
        if (w > 0 && h > 0) {
          overlay.style.width = w + 'px';
          overlay.style.height = h + 'px';
        }
        var octx = overlay.getContext('2d');
        if (!octx) return;
        octx.setTransform(1, 0, 0, 1, 0, 0);
        octx.clearRect(0, 0, overlay.width, overlay.height);
        var dpr = chart.currentDevicePixelRatio || (chart.width > 0 ? base.width / chart.width : 1);
        octx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      var chartLayerOverlayPlugin = {
        id: 'chartLayerOverlay',
        beforeInit: function(chart) {
          if (chart.$overlayClearPatched) return;
          var origClear = chart.clear.bind(chart);
          chart.clear = function() {
            var r = origClear();
            syncOverlay(chart, chart.$labelOverlayCanvas);
            syncOverlay(chart, chart.$titleOverlayCanvas);
            return r;
          };
          chart.$overlayClearPatched = true;
        }
      };
      if (Chart.register) Chart.register(chartLayerOverlayPlugin);
      var titlePlugin = Chart.Title || (Chart.registry && Chart.registry.plugins && Chart.registry.plugins.get && Chart.registry.plugins.get('title'));
      var TitleEl = titlePlugin && titlePlugin._element;
      if (TitleEl && !TitleEl.prototype._layerOverlayPatched) {
        var origTitleDraw = TitleEl.prototype.draw;
        TitleEl.prototype.draw = function() {
          var octx = this.chart && this.chart.$titleOverlayCanvas && this.chart.$titleOverlayCanvas.getContext('2d');
          if (!octx) return origTitleDraw.apply(this, arguments);
          var prev = this.ctx;
          this.ctx = octx;
          try { return origTitleDraw.apply(this, arguments); } finally { this.ctx = prev; }
        };
        TitleEl.prototype._layerOverlayPatched = true;
      }
      var tipPlugin = Chart.Tooltip || (Chart.registry && Chart.registry.plugins && Chart.registry.plugins.get && Chart.registry.plugins.get('tooltip'));
      var TipEl = tipPlugin && tipPlugin._element;
      if (TipEl && !TipEl.prototype._layerOverlayPatched) {
        var origTipDraw = TipEl.prototype.draw;
        TipEl.prototype.draw = function(ctx) {
          var octx = (this.chart && ((this.chart.$titleOverlayCanvas && this.chart.$titleOverlayCanvas.getContext('2d')) || (this.chart.$labelOverlayCanvas && this.chart.$labelOverlayCanvas.getContext('2d')))) || ctx;
          var args = Array.prototype.slice.call(arguments);
          args[0] = octx;
          return origTipDraw.apply(this, args);
        };
        TipEl.prototype._layerOverlayPatched = true;
      }
      window.__attachChartLayerOverlays = function(chart) {
        if (!chart) return;
        var lEl = document.getElementById('chartLabelOverlayCanvas');
        var tEl = document.getElementById('chartTitleOverlayCanvas');
        chart.$labelOverlayCanvas = lEl || null;
        chart.$titleOverlayCanvas = tEl || null;
        if (lEl || tEl) {
          try { chart.update('none'); } catch(e) {}
        }
      };
    })();
    `;

    // Note: SubTitle plugin is built into Chart.js (chart.umd.js includes it)
    // No need to generate custom subtitle plugin code

    return pluginCode;
}
