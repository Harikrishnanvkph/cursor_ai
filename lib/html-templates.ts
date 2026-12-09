import { type HTMLExportOptions } from "./html-exporter";
import { generateCompletePluginSystem } from "./html-plugins";
import { useDecorationStore } from "@/lib/stores/decoration-store";
import { generateLayeredDecorationsSVG, generateDecorationsCSS } from "@/lib/template-export/decoration-html-export";
import { buildBindingContext } from "@/lib/data-binding";
import { collectAllChartFonts, generateGoogleFontHeadTags, sanitizeScalesCustomPadding } from "./html-exporter/html-export-font-utils";
import {
  generateNumberFormatHelpersJS,
  generateScaleTicksFormattingJS,
  generateTooltipFormattingJS,
} from "./html-exporter/number-format-runtime";
import { escapeHtml, serializeForInlineScript, sanitizeCssText } from "./utils/sanitize";

/**
 * Generate legend config with generateLabels function for HTML export
 */
function generateLegendConfigWithGenerateLabels(legendConfig: any, chartType?: string): string {
  const legendType = legendConfig.legendType || 'dataset';
  const legendLabelsConfig = legendConfig.labels || {};

  return `{
    ...${serializeForInlineScript(legendConfig, 20)},
    onClick: function(e, legendItem, legend) {
      const currentLegendType = legend.options?.plugins?.legendType || (chartConfig.plugins && chartConfig.plugins.legendType);
      if (currentLegendType === 'waterfall') {
        return;
      }
      const defaultClick = Chart.defaults.plugins.legend.onClick;
      if (defaultClick) {
        defaultClick.call(legend, e, legendItem, legend);
      }
    },
    labels: {
      ...${serializeForInlineScript(legendLabelsConfig, 20)},
      generateLabels: function(chart) {
        const usePointStyle = ${serializeForInlineScript(legendLabelsConfig.usePointStyle || false)};
        const pointStyle = ${serializeForInlineScript(legendLabelsConfig.pointStyle || 'rect')};
        const fontColor = ${serializeForInlineScript(legendLabelsConfig.font?.color || legendLabelsConfig.color || '#000000')};
        
        const createItem = (props, isHidden) => {
          const baseItem = {
            ...props,
            pointStyle: usePointStyle ? pointStyle : undefined,
            fontColor: isHidden ? '#999' : fontColor,
            hidden: isHidden
          };
          
          // Add clean strikethrough indicator when hidden
          if (isHidden && baseItem.text) {
            baseItem.text = '' + baseItem.text;
          }
          
          return baseItem;
        };
        
        const items = [];
        const labels = chart.data.labels || [];
        const datasets = chart.data.datasets || [];
        
        if (${serializeForInlineScript(legendType)} === 'slice' || ${serializeForInlineScript(legendType)} === 'both') {
          for (let i = 0; i < labels.length; ++i) {
            const dataset = datasets[0];
            if (dataset) {
              // Check if this slice is hidden
              const isHidden = typeof chart.getDataVisibility === 'function' 
                ? !chart.getDataVisibility(i) 
                : false;
              
              const backgroundColor = Array.isArray(dataset.backgroundColor) 
                ? dataset.backgroundColor[i] 
                : dataset.backgroundColor || '#ccc';
              const borderColor = Array.isArray(dataset.borderColor) 
                ? dataset.borderColor[i] 
                : dataset.borderColor || '#333';
              items.push(createItem({
                text: String(labels[i]),
                fillStyle: backgroundColor,
                strokeStyle: borderColor,
                index: i,
                datasetIndex: 0,
                type: 'slice',
              }, isHidden));
            }
          }
        }
        if (${serializeForInlineScript(legendType)} === 'dataset' || ${serializeForInlineScript(legendType)} === 'both') {
          for (let i = 0; i < datasets.length; ++i) {
            // Check if this dataset is hidden
            const isHidden = typeof chart.isDatasetVisible === 'function' 
              ? !chart.isDatasetVisible(i) 
              : false;
            
            const dataset = datasets[i];
            const backgroundColor = Array.isArray(dataset.backgroundColor) 
              ? dataset.backgroundColor[0] 
              : dataset.backgroundColor || '#ccc';
            const borderColor = Array.isArray(dataset.borderColor) 
              ? dataset.borderColor[0] 
              : dataset.borderColor || '#333';
            items.push(createItem({
              text: dataset.label || \`Dataset \${i + 1}\`,
              fillStyle: backgroundColor,
              strokeStyle: borderColor,
              datasetIndex: i,
              index: i,
              type: 'dataset',
            }, isHidden));
          }
        }
        if (${serializeForInlineScript(legendType)} === 'waterfall' && ${serializeForInlineScript(chartType)} === 'waterfall') {
          const wfConfig = (chartConfig.plugins && chartConfig.plugins.waterfall) || {};
          const positiveColor = wfConfig.positiveColor || '#10b981';
          const negativeColor = wfConfig.negativeColor || '#ef4444';
          const totalColor = wfConfig.totalColor || '#3b82f6';
          const legendLabels = wfConfig.legendLabels || {};
          const increaseLabel = legendLabels.increase || 'Increase';
          const decreaseLabel = legendLabels.decrease || 'Decrease';
          const totalLabelVal = legendLabels.total || 'Total';
          const hasTotal = wfConfig.showTotal !== false || wfConfig.treatLastAsTotal === true || (wfConfig.totalIndices && wfConfig.totalIndices.trim() !== '');

          items.push(createItem({
            text: increaseLabel,
            fillStyle: positiveColor,
            strokeStyle: positiveColor,
            datasetIndex: 0,
            index: 0,
            type: 'waterfall_increase'
          }, false));

          items.push(createItem({
            text: decreaseLabel,
            fillStyle: negativeColor,
            strokeStyle: negativeColor,
            datasetIndex: 0,
            index: 1,
            type: 'waterfall_decrease'
          }, false));

          if (hasTotal) {
            items.push(createItem({
              text: totalLabelVal,
              fillStyle: totalColor,
              strokeStyle: totalColor,
              datasetIndex: 0,
              index: 2,
              type: 'waterfall_total'
            }, false));
          }
        }
        return items;
      }
    }
  }`;
}

export interface HTMLTemplate {
  name: string;
  description: string;
  generate: (chartData: any, chartConfig: any, chartType: string, options: HTMLExportOptions) => string;
}

/**
 * Modern responsive template with clean design
 */
function resolveLegendConfig(
  options: HTMLExportOptions,
  fallback: () => Record<string, any>
) {
  if (options.legendConfigOverride) {
    return options.legendConfigOverride;
  }
  if (options.includeLegend === false) {
    return { display: false };
  }
  return fallback();
}

/**
 * Helper function to generate chart initialization script
 */
function generateChartScript(chartData: any, chartConfig: any, chartType: string, options: HTMLExportOptions, legendConfig: any): string {
  const { includeAnimations, includeTooltips, includeLegend } = options;

  return `
        // Chart Configuration
        const chartConfig = ${serializeForInlineScript(chartConfig, 8)};
        const chartData = ${serializeForInlineScript(chartData, 8)};
        const chartType = ${serializeForInlineScript(chartType)};
        
        const enhancedConfig = {
            ...chartConfig,
            responsive: ${options.includeResponsive !== false},
            maintainAspectRatio: false,
            animation: ${includeAnimations} ? {
                duration: 800,
                easing: 'easeInOutQuart'
            } : false,
            plugins: {
                ...chartConfig.plugins,
                tooltip: ${includeTooltips} ? {
                    enabled: true
                } : { enabled: false },
                legend: ${includeLegend ? generateLegendConfigWithGenerateLabels(legendConfig, options.originalChartType || chartType) : '{ display: false }'}
            }
        };
        
        // Dynamic Zero Baseline Highlight post-processing
        if (enhancedConfig.scales) {
            const needsHorizontal = enhancedConfig.indexAxis === 'y';
            const valueAxisKey = needsHorizontal ? 'x' : 'y';
            const valueAxis = enhancedConfig.scales[valueAxisKey];
            if (valueAxis) {
                valueAxis.grid = valueAxis.grid || {};
                const baseColor = valueAxis.grid.color || 'rgba(0, 0, 0, 0.06)';
                const baseWidth = valueAxis.grid.lineWidth !== undefined ? valueAxis.grid.lineWidth : 1;
                const baseDraw = valueAxis.grid.drawOnChartArea !== false;
                const hasNegativeValues = chartData && Array.isArray(chartData.datasets) && chartData.datasets.some(ds => 
                    Array.isArray(ds.data) && ds.data.some(val => {
                        if (typeof val === 'number') return val < 0;
                        if (Array.isArray(val)) return val[0] < 0 || val[1] < 0;
                        if (val && typeof val === 'object') {
                            return (typeof val.y === 'number' && val.y < 0) || (typeof val.x === 'number' && val.x < 0);
                        }
                        return false;
                    })
                );
                const highlightZeroLine = valueAxis.highlightZeroLine === true || 
                    (valueAxis.highlightZeroLine === undefined && hasNegativeValues);

                if (highlightZeroLine) {
                    valueAxis.grid.color = function(context) {
                        if (context.tick && context.tick.value === 0) {
                            return '#475569'; // charcoal graphite zero line
                        }
                        if (!baseDraw) {
                            return 'transparent'; // mask out non-zero grid lines
                        }
                        return typeof baseColor === 'function' ? baseColor(context) : baseColor;
                    };

                    valueAxis.grid.lineWidth = function(context) {
                        if (context.tick && context.tick.value === 0) {
                            return 2; // thicker zero line
                        }
                        return typeof baseWidth === 'function' ? baseWidth(context) : baseWidth;
                    };

                    valueAxis.grid.drawOnChartArea = true; // statically enable drawOnChartArea to allow tick evaluation
                }
            }
        }

        // Dynamic Goal / Benchmark Threshold Line post-processing
        if (enhancedConfig.scales) {
            const annotations = { ...((enhancedConfig.plugins && enhancedConfig.plugins.annotation && enhancedConfig.plugins.annotation.annotations) || {}) };
            let hasAnnotations = Object.keys(annotations).length > 0;
            ['x', 'y', 'y1'].forEach(function(scaleKey) {
                const scaleObj = enhancedConfig.scales[scaleKey];
                const th = scaleObj && scaleObj.threshold;
                if (th && th.enabled && th.value !== undefined && th.value !== null && th.value !== '') {
                    const numVal = Number(th.value);
                    if (!isNaN(numVal)) {
                        hasAnnotations = true;
                        const dash = th.style === 'solid' ? [] : th.style === 'dotted' ? [2, 4] : [6, 6];
                        const isYScale = scaleKey.indexOf('y') === 0;
                        if (scaleObj) {
                            if (scaleObj.suggestedMax === undefined || scaleObj.suggestedMax < numVal) {
                                scaleObj.suggestedMax = Math.ceil(numVal * 1.05);
                            }
                            if (numVal < 0 && (scaleObj.suggestedMin === undefined || scaleObj.suggestedMin > numVal)) {
                                scaleObj.suggestedMin = Math.floor(numVal * 1.05);
                            }
                        }
                        annotations['threshold_' + scaleKey] = {
                            type: 'line',
                            scaleID: scaleKey,
                            value: numVal,
                            ...(isYScale ? { yMin: numVal, yMax: numVal } : { xMin: numVal, xMax: numVal }),
                            borderColor: th.color || '#ef4444',
                            borderWidth: typeof th.width === 'number' ? th.width : 2,
                            borderDash: dash,
                            label: {
                                display: Boolean(th.label),
                                content: th.label || '',
                                position: th.position || 'end',
                                backgroundColor: th.color || '#ef4444',
                                color: '#ffffff',
                                font: { size: 10, weight: 'bold' },
                                padding: { top: 3, bottom: 3, left: 6, right: 6 },
                                borderRadius: 4
                            }
                        };
                    }
                }
            });
            if (hasAnnotations) {
                enhancedConfig.plugins = enhancedConfig.plugins || {};
                enhancedConfig.plugins.annotation = {
                    ...((enhancedConfig.plugins && enhancedConfig.plugins.annotation) || {}),
                    annotations: annotations
                };
            }
        }
        
        ${generateNumberFormatHelpersJS()}
        ${generateScaleTicksFormattingJS('enhancedConfig')}
        ${generateTooltipFormattingJS('enhancedConfig', options.originalChartType || chartType, chartType)}

        // Dynamic Scale Ticks Asymmetric Padding Sanitization
        if (enhancedConfig.scales) {
            Object.keys(enhancedConfig.scales).forEach(function(axisKey) {
                var scale = enhancedConfig.scales[axisKey];
                if (scale && scale.ticks && typeof scale.ticks.padding === 'object' && scale.ticks.padding !== null) {
                    var rawPad = scale.ticks.padding;
                    var padTop = Number(rawPad.top) || 0;
                    var padBottom = Number(rawPad.bottom) || 0;
                    scale.ticks._customPadding = { top: padTop, bottom: padBottom };
                    scale.ticks.padding = (padTop + padBottom) / 2;
                }
            });
        }

        function initChart() {
            if (window.chartInitialized) return;
            window.chartInitialized = true;

            if (window['chartjs-plugin-annotation'] && typeof Chart !== 'undefined' && Chart.register) {
                try {
                    Chart.register(window['chartjs-plugin-annotation']);
                } catch(e) {}
            }
            const canvas = document.getElementById('chartCanvas');
            if (!canvas) return;
            const ctx = canvas.getContext('2d');
            const chart = new Chart(ctx, {
                type: chartType,
                data: chartData,
                options: enhancedConfig,
                plugins: (window['chartjs-plugin-annotation'] ? [window['chartjs-plugin-annotation']] : [])
            });
            window.chart = chart;
            if (typeof window.__attachChartLayerOverlays === 'function') {
                window.__attachChartLayerOverlays(chart);
            }
        }

        // Wait for web fonts before rendering to canvas
        function startChartWithFonts() {
            if (document.fonts && document.fonts.ready) {
                document.fonts.ready.then(function() {
                    initChart();
                }).catch(function() {
                    initChart();
                });
                setTimeout(function() {
                    if (!window.chartInitialized) initChart();
                }, 1500);
            } else {
                initChart();
            }
        }

        if (document.fonts && document.fonts.addEventListener) {
            document.fonts.addEventListener('loadingdone', function() {
                if (window.chart && typeof window.chart.update === 'function') {
                    window.chart.update('none');
                }
            });
        }

        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', startChartWithFonts);
        } else {
            startChartWithFonts();
        }
        
        window.addEventListener('error', function(event) {
            console.error('Chart error:', event.error);
        });
    `;
}

/**
 * Plain template - minimal HTML with just the chart and required scripts
 */
export const plainTemplate: HTMLTemplate = {
  name: "Plain",
  description: "Bare HTML page with only the chart and no extra layout or styling",
  generate: (chartData, chartConfig, chartType, options) => {
    const width = (options.width && options.width > 0) ? options.width : 800;
    const height = (options.height && options.height > 0) ? options.height : 600;
    const title = options.title || "Chart Export";
    const { backgroundColor, includeAnimations, includeTooltips, includeLegend } = options;
    const legendConfig = resolveLegendConfig(options, () => ({
      display: true,
      position: 'top',
      labels: {
        usePointStyle: true,
        padding: 10,
        font: { size: 12, weight: '500' },
        color: '#000000'
      }
    }));

    // Get background configuration from chartConfig
    const background = (chartConfig as any)?.background || { type: 'color', color: '#ffffff' };
    let backgroundLayerHTML = '';
    let chartContainerStyle = '';

    if (background.type === "image" && background.imageUrl) {
      const opacity = typeof background.opacity === 'number' ? background.opacity : 100;
      const imageFit = background.imageFit || 'cover';
      const backgroundSize = imageFit === 'fill' ? '100% 100%' :
        imageFit === 'contain' ? 'contain' : 'cover';
      // Use the imageUrl directly without JSON.stringify to avoid double-quoting data URLs
      const imageUrl = background.imageUrl.startsWith('data:')
        ? background.imageUrl
        : JSON.stringify(background.imageUrl);
      const blur = background.blur ? `; filter: blur(${background.blur}px)` : '';
      const baseColor = background.imageWhiteBase !== false ? (background.imageBaseColor || '#ffffff') : 'transparent';
      chartContainerStyle = `background-color: ${baseColor}; overflow: hidden;`;
      backgroundLayerHTML = `<div class="chart-background" style="position: absolute; inset: 0; z-index: 0; background-image: url(${imageUrl}); background-size: ${backgroundSize}; background-position: center; background-repeat: no-repeat; opacity: ${opacity / 100}; pointer-events: none${blur};"></div>`;
    } else if (background.type === "gradient") {
      const color1 = background.gradientColor1 || '#ffffff';
      const color2 = background.gradientColor2 || '#000000';
      const opacity = background.opacity || 100;
      const gradientType = background.gradientType || 'linear';
      const direction = background.gradientDirection || 'to right';
      let gradient;
      if (gradientType === 'radial') {
        gradient = `radial-gradient(circle, ${color1}, ${color2})`;
      } else {
        gradient = `linear-gradient(${direction}, ${color1}, ${color2})`;
      }
      backgroundLayerHTML = `<div class="chart-background" style="position: absolute; inset: 0; z-index: 0; background-image: ${gradient}; opacity: ${opacity / 100}; pointer-events: none;"></div>`;
    } else if (background.type === "color" || background.type === undefined) {
      const color = background.color || "#ffffff";
      const opacity = background.opacity || 100;
      // Convert hex color to rgba if opacity is not 100%
      if (opacity < 100 && color.startsWith('#')) {
        const r = parseInt(color.slice(1, 3), 16);
        const g = parseInt(color.slice(3, 5), 16);
        const b = parseInt(color.slice(5, 7), 16);
        const alpha = opacity / 100;
        chartContainerStyle = `background-color: rgba(${r}, ${g}, ${b}, ${alpha});`;
      } else {
        chartContainerStyle = `background-color: ${color};`;
      }
    } else if (background.type === "transparent") {
      chartContainerStyle = `background-color: transparent;`;
    }

    // Collect and link all Google Fonts used in chart and textboxes
    const decorationShapes = options.decorationShapesOverride ?? (useDecorationStore.getState().shapes || []);
    const allFonts = collectAllChartFonts(chartConfig, chartData, decorationShapes);
    const googleFontsHTML = generateGoogleFontHeadTags(allFonts);
    sanitizeScalesCustomPadding(chartConfig?.scales);
    const layeredDecos = decorationShapes.length > 0
      ? generateLayeredDecorationsSVG(
          decorationShapes,
          width || 800,
          height || 600,
          buildBindingContext({
            chartType,
            chartData,
            chartConfig,
            chartMode: (chartData?.datasets?.length || 0) > 1 ? 'grouped' : 'single',
            activeDatasetIndex: 0,
            contentPackage: options.contentPackageOverride ?? null,
          })
        )
      : null;
    const showLabelOverlay = Boolean(layeredDecos?.hasBehindLabels);
    const showTitleOverlay = Boolean(layeredDecos?.hasBehindTitle || layeredDecos?.hasBehindLabels);

    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${escapeHtml(title)}</title>
${googleFontsHTML ? googleFontsHTML + '\n' : ''}    <script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.js"></script>
    <script src="https://cdn.jsdelivr.net/npm/chartjs-adapter-date-fns@3.0.0/dist/chartjs-adapter-date-fns.bundle.min.js"></script>
    <script src="https://cdn.jsdelivr.net/npm/chartjs-plugin-annotation@3.1.0/dist/chartjs-plugin-annotation.min.js"></script>
    <script>
        ${generateCompletePluginSystem(chartConfig)}
    </script>
    <style>
        ${generateDecorationsCSS()}
        body {
            margin: 0;
            padding: 0;
        }
        .chart-container {
            position: relative;
            width: ${width}px;
            height: ${height}px;
            ${chartContainerStyle}
        }
        .chart-wrapper {
            position: absolute;
            inset: 0;
            width: 100%;
            height: 100%;
            background: transparent;
        }
        #chartCanvas {
            display: block;
            width: 100%;
            height: 100%;
        }
    </style>
</head>
<body>
    <div class="chart-container">
        ${backgroundLayerHTML}
        <div class="chart-wrapper">
            ${layeredDecos?.behindChart || ''}
            <canvas id="chartCanvas" width="${width}" height="${height}" style="position: relative; z-index: 4;"></canvas>
            ${layeredDecos?.behindLabels || ''}
            ${showLabelOverlay ? `<canvas id="chartLabelOverlayCanvas" width="${width}" height="${height}" style="position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 10;"></canvas>` : ''}
            ${layeredDecos?.behindTitle || ''}
            ${showTitleOverlay ? `<canvas id="chartTitleOverlayCanvas" width="${width}" height="${height}" style="position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 14;"></canvas>` : ''}
            ${layeredDecos?.front || ''}
        </div>
    </div>
    <script>${generateChartScript(chartData, chartConfig, chartType, options, legendConfig)}</script>
</body>
</html>`;
  }
};


// Export all templates
export const htmlTemplates = {
  plain: plainTemplate
};

export const templateList = Object.entries(htmlTemplates).map(([key, template]) => ({
  id: key,
  name: template.name,
  description: template.description
})); 
