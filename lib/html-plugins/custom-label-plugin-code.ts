import { type CustomLabel, type CustomLabelPluginOptions } from "../custom-label-plugin";

// Drag state for image callouts
const dragState = {
    isDragging: false,
    dragDatasetIndex: -1,
    dragPointIndex: -1,
    dragOffsetX: 0,
    dragOffsetY: 0
};

// Drag state for custom labels
const labelDragState = {
    isDragging: false,
    dragDatasetIndex: -1,
    dragPointIndex: -1,
    dragOffsetX: 0,
    dragOffsetY: 0
};

/**
 * Generate the custom label plugin code for HTML export
 */
export function generateCustomLabelPluginCode(customLabelsConfig: CustomLabelPluginOptions): string {
    if (!customLabelsConfig || !customLabelsConfig.labels) {
        return '';
    }

    return `
(() => {
// Global drag state for HTML export
window.labelDragState = ${JSON.stringify(customLabelsConfig.labels?.map((dataset, datasetIdx) =>
        dataset?.map((label, pointIdx) => {
            if (label.x != null && label.y != null) {
                return { [datasetIdx + "_" + pointIdx]: { x: label.x, y: label.y } };
            }
            return null;
        }).filter(Boolean)
    ).flat().reduce((acc, item) => ({ ...acc, ...item }), {}) || {})};

// Custom Label Plugin for HTML Export
const customLabelPlugin = {
  id: 'customLabels',
  afterDatasetsDraw(chart) {
    const opts = ${JSON.stringify(customLabelsConfig)};
    if (!opts || !opts.labels) return;
    
    // Top-level display guard: when labels are toggled off, skip all rendering
    if (opts.display === false) return;
    
    const ctx = (chart.$labelOverlayCanvas && chart.$labelOverlayCanvas.getContext('2d')) || chart.ctx;
    const shapeSize = opts.shapeSize ?? 32;
    
    // 3D Tilt Support
    const pie3dOpts = chart.options.plugins?.pie3d;
    const is3dActive = !!pie3dOpts?.enabled;
    const tilt = is3dActive ? (typeof pie3dOpts.tilt === 'number' ? pie3dOpts.tilt : 0.75) : 1.0;
    const chartArea = chart.chartArea;
    const centerY_chart = (chartArea.top + chartArea.bottom) / 2;
    const transformY = (valY) => is3dActive ? centerY_chart + (valY - centerY_chart) * tilt : valY;

    chart.data.datasets.forEach((dataset, datasetIdx) => {
      const meta = chart.getDatasetMeta(datasetIdx);
      if (!meta || !meta.data) return;
      // Respect default Chart.js dataset visibility
      if (typeof chart.isDatasetVisible === 'function' && chart.isDatasetVisible(datasetIdx) === false) return;
      
      const labelArr = opts.labels[datasetIdx] || [];
      meta.data.forEach((element, pointIdx) => {
        const label = labelArr[pointIdx];
        if (!label || !label.text) return;
        // Respect default slice visibility for pie/doughnut/polarArea
        if ((chart.config.type === 'pie' || chart.config.type === 'doughnut' || chart.config.type === 'polarArea') &&
            typeof chart.getDataVisibility === 'function' && chart.getDataVisibility(pointIdx) === false) return;
        
        // Gauge plugin natively handles non-callout labels using curved text
        const isGauge = chart.options.plugins?.gauge?.enabled;
        if (isGauge && datasetIdx === 0 && label.anchor !== 'callout') return;
        
        // Position logic
        let x = label.x;
        let y = label.y;
        
        // Apply tilt adjustment to absolute Y if provided and we're in 3D mode
        if (y != null && is3dActive) {
          y = transformY(y);
        }

        let anchor = label.anchor || 'center';
        let isDraggedPosition = false;
        const chartType = chart.config.type;
        const shapeSize = opts.shapeSize ?? 32;

        if (anchor === 'callout' && label.draggable) {
          // Unified callout positioning: check drag state first, then stored position, then compute default
          const key = datasetIdx + "_" + pointIdx;
          if (window.labelDragState && window.labelDragState[key]) {
            x = window.labelDragState[key].x;
            y = window.labelDragState[key].y;
            isDraggedPosition = true;
          } else if (label.x != null && label.y != null) {
            x = label.x;
            y = label.y;
            isDraggedPosition = true;
          } else {
            // Compute default position per chart type
            const offset = label.calloutOffset || shapeSize * 1.5;
            if (chartType === 'pie' || chartType === 'doughnut' || chartType === 'polarArea') {
              const cArea = chart.chartArea;
              const centerX = element.x ?? (cArea.left + cArea.width / 2);
              const centerY = element.y ?? (cArea.top + cArea.height / 2);
              const midAngle = getMidAngle(chart, datasetIdx, pointIdx, element);
              const outerRadius = element.outerRadius ?? Math.min(cArea.width, cArea.height) / 2;
              const r = outerRadius + offset;
              x = centerX + Math.cos(midAngle) * r;
              y = transformY(centerY + Math.sin(midAngle) * r);
            } else {
              const topLimit = (chart.chartArea?.top || 0) + 30;
              const elemY = element.y ?? 0;
              const elemX = element.x ?? 0;
              const xShift = (pointIdx % 2 === 0 ? 1 : -1) * (offset * 0.6);
              x = elemX + xShift;
              y = elemY - offset < topLimit ? elemY + offset : elemY - offset;
            }
          }
        }
        
        if (x == null || y == null) {
          // Measure exact text bounds to detect boundary overflow
          ctx.save();
          ctx.font = label.font || 'bold 14px Arial';
          const fontUtilsMeasure = typeof window !== 'undefined' ? window.__chartFontUtils : null;
          const textWidth = (fontUtilsMeasure && fontUtilsMeasure.withCanvasLetterSpacing)
            ? fontUtilsMeasure.withCanvasLetterSpacing(ctx, label.letterSpacing, () => ctx.measureText(label.text || '').width)
            : ctx.measureText(label.text || '').width;
          const fontSizeMatch = typeof label.font === 'string' ? label.font.match(/(\d+(?:\.\d+)?)px/i) : null;
          const textHeight = (fontSizeMatch && fontSizeMatch[1] ? parseFloat(fontSizeMatch[1]) : 14) || 14;
          ctx.restore();

          const rightLimit = (chart.chartArea?.right || chart.width || 800) - 6;
          const topLimit = (chart.chartArea?.top || 0) + 6;
          const bottomLimit = (chart.chartArea?.bottom || chart.height || 600) - 6;

          // Anchor-based logic for center, top, bottom
          if (chartType === 'bar' || chartType === 'horizontalBar' || chartType === 'bar3d' || chartType === 'horizontalBar3d') {
            const isHorizontal = (chart.options.indexAxis === 'y') || chartType === 'horizontalBar' || chartType === 'horizontalBar3d';
            const gap = 4;
            if (isHorizontal) {
              const isFunnel = !!chart.options.plugins?.funnel?.enabled;
              const leftEdge = Math.min(element.x ?? 0, element.base ?? 0);
              const rightEdge = Math.max(element.x ?? 0, element.base ?? 0);
              
              if (anchor === 'center') {
                x = (leftEdge + rightEdge) / 2;
                y = element.y ?? 0;
                label.align = 'center';
                label.textBaseline = 'middle';
              } else if (anchor === 'top') {
                const endEdge = isFunnel ? leftEdge : rightEdge;
                if (label.shape && label.shape !== 'none') {
                  const shapeW = shapeSize ?? 32;
                  if (endEdge + shapeW + gap > rightLimit) {
                    x = endEdge - shapeW / 2 - gap;
                  } else {
                    x = endEdge + shapeW / 2 + gap;
                  }
                  label.align = 'center';
                } else {
                  if (endEdge + textWidth + gap > rightLimit) {
                    // Adjust internally inside the bar slice when space outside is insufficient
                    x = Math.max(leftEdge + 6, endEdge - gap - 4);
                    label.align = 'right';
                  } else {
                    x = endEdge + gap;
                    label.align = 'left';
                  }
                }
                y = element.y ?? 0;
                label.textBaseline = 'middle';
              } else if (anchor === 'bottom') {
                const startEdge = isFunnel ? rightEdge : leftEdge;
                x = startEdge + gap;
                y = element.y ?? 0;
                label.align = 'left';
                label.textBaseline = 'middle';
              }
            } else {
              const barTop = Math.min(element.y ?? 0, element.base ?? 0);
              const barBottom = Math.max(element.y ?? 0, element.base ?? 0);
              if (anchor === 'center') {
                x = element.x ?? 0;
                y = (barTop + barBottom) / 2;
                label.align = 'center';
                label.textBaseline = 'middle';
              } else if (anchor === 'top') {
                x = element.x ?? 0;
                if (label.shape && label.shape !== 'none') {
                  const shapeH = shapeSize ?? 32;
                  if (barTop - shapeH - gap < topLimit) {
                    y = barTop + shapeH / 2 + gap;
                  } else {
                    y = barTop - shapeH / 2 - gap;
                  }
                  label.textBaseline = 'middle';
                } else {
                  if (barTop - textHeight - gap < topLimit) {
                    // Adjust internally inside the bar slice top when top space is insufficient
                    y = barTop + gap + 2;
                    label.textBaseline = 'top';
                  } else {
                    y = barTop - gap;
                    label.textBaseline = 'bottom';
                  }
                }
                label.align = 'center';
              } else if (anchor === 'bottom') {
                x = element.x ?? 0;
                y = barBottom - gap;
                label.align = 'center';
                label.textBaseline = 'bottom';
              }
            }
          } else if (chartType === 'line' || chartType === 'area' || chartType === 'scatter' || chartType === 'bubble' || chartType === 'radar') {
            x = element.x ?? 0;
            const radius = getElementRadius(element);
            const gap = 3;

            if (label.shape && label.shape !== 'none') {
              const halfH = (shapeSize ?? 32) / 2;
              if (anchor === 'center') {
                y = element.y ?? 0;
              } else if (anchor === 'top') {
                y = (element.y ?? 0) - radius - halfH - gap;
              } else if (anchor === 'bottom') {
                y = (element.y ?? 0) + radius + halfH + gap;
              }
              label.textBaseline = 'middle';
            } else {
              if (anchor === 'center') {
                y = element.y ?? 0;
                label.textBaseline = 'middle';
              } else if (anchor === 'top') {
                const targetY = (element.y ?? 0) - radius - gap;
                if (targetY - textHeight < topLimit) {
                  y = (element.y ?? 0) + radius + gap;
                  label.textBaseline = 'top';
                } else {
                  y = targetY;
                  label.textBaseline = 'bottom';
                }
              } else if (anchor === 'bottom') {
                const targetY = (element.y ?? 0) + radius + gap;
                if (targetY + textHeight > bottomLimit) {
                  y = (element.y ?? 0) - radius - gap;
                  label.textBaseline = 'bottom';
                } else {
                  y = targetY;
                  label.textBaseline = 'top';
                }
              }
            }
          } else if (chartType === 'pie' || chartType === 'doughnut' || chartType === 'polarArea') {
            const cArea = chart.chartArea;
            const centerX = element.x ?? (cArea.left + cArea.width / 2);
            const centerY = element.y ?? (cArea.top + cArea.height / 2);
            const midAngle = getMidAngle(chart, datasetIdx, pointIdx, element);
            const innerRadius = element.innerRadius ?? 0;
            const outerRadius = element.outerRadius ?? Math.min(cArea.width, cArea.height) / 2;
            if (anchor === 'center') {
              const r = innerRadius + (outerRadius - innerRadius) * 0.5;
              x = centerX + Math.cos(midAngle) * r;
              y = transformY(centerY + Math.sin(midAngle) * r);
            } else if (anchor === 'top') {
              const r = outerRadius + shapeSize * 0.7;
              x = centerX + Math.cos(midAngle) * r;
              y = transformY(centerY + Math.sin(midAngle) * r);
            } else if (anchor === 'bottom') {
              const r = innerRadius + (outerRadius - innerRadius) * 0.2;
              x = centerX + Math.cos(midAngle) * r;
              y = transformY(centerY + Math.sin(midAngle) * r);
            }
          } else {
            x = element.x ?? 0;
            y = element.y ?? 0;
          }
        }
        
        // Apply 3D tilt transform only for non-callout labels
        if (!(anchor === 'callout' && label.draggable)) {
          y = transformY(y);
        }

        // Clamp auto-computed callout positions
        if (anchor === 'callout' && !isDraggedPosition && x != null && y != null) {
          const clamped = clampToCanvas(chart, x, y, label);
          x = clamped.x;
          y = clamped.y;
        }

        // Draw callout arrow if needed
        if (anchor === 'callout' && label.callout && (label.arrowLine || label.arrowHead)) {
          ctx.save();
          ctx.strokeStyle = label.arrowColor || label.calloutColor || '#333';
          ctx.lineWidth = 2;
          ctx.setLineDash([]);
          
          let startX = element.x ?? 0;
          let startY = element.y ?? 0;
          
          const chartType = chart.config.type;
          if (chartType === "pie" || chartType === "doughnut" || chartType === "polarArea") {
            // Anchor each arrow to its own slice's outer mid-angle
            const chartArea = chart.chartArea;
            const centerX = element.x ?? (chartArea.left + chartArea.width / 2);
            const centerY = element.y ?? (chartArea.top + chartArea.height / 2);
            const midAngle = getMidAngle(chart, datasetIdx, pointIdx, element);
            const outerRadius = element.outerRadius ?? Math.min(chartArea.width, chartArea.height) / 2;
            startX = centerX + Math.cos(midAngle) * outerRadius;
            startY = transformY(centerY + Math.sin(midAngle) * outerRadius);
          }
          
          const endGap = label.arrowEndGap ?? 8;
          let endX = x ?? 0;
          let endY = y ?? 0;
          
          const dx = endX - startX;
          const dy = endY - startY;
          const distance = Math.sqrt(dx * dx + dy * dy);
          
          if (distance > endGap) {
            const unitX = dx / distance;
            const unitY = dy / distance;
            const targetX = endX - unitX * endGap;
            const targetY = endY - unitY * endGap;
            
            if (label.arrowLine) {
              ctx.beginPath();
              ctx.moveTo(startX, startY);
              // Optional elbow support in exported HTML as well
              if (label.arrowSegments === 2) {
                let bendX = label.arrowBendX;
                let bendY = label.arrowBendY;
                if ((bendX == null || bendY == null) && label.arrowBendRelX != null && label.arrowBendRelY != null) {
                  bendX = label.arrowBendRelX * chart.width;
                  bendY = label.arrowBendRelY * chart.height;
                }
                if (bendX == null || bendY == null) {
                  // Default elbow for pies: short radial first segment
                  if (chartType === 'pie' || chartType === 'doughnut' || chartType === 'polarArea') {
                    const midAngle = getMidAngle(chart, datasetIdx, pointIdx, element);
                    const elbow = (label.arrowElbowLength ?? 14);
                    bendX = startX + Math.cos(midAngle) * elbow;
                    bendY = startY + Math.sin(midAngle) * elbow;
                  } else {
                    bendX = startX + (targetX - startX) * 0.2;
                    bendY = startY;
                  }
                }
                ctx.lineTo(bendX, bendY);
                ctx.lineTo(targetX, targetY);
              } else {
                ctx.lineTo(targetX, targetY);
              }
              ctx.stroke();
            }
            
            if (label.arrowHead) {
              const style = label.arrowHeadStyle || 'open';
              const headPos = label.arrowHeadPosition || 'end';
              const headLen = label.arrowHeadSize ?? 10;
              const headAng = label.arrowHeadAngle ?? (Math.PI / 6);
              let tipX = targetX, tipY = targetY, fromX = startX, fromY = startY;
              if (label.arrowSegments === 2) {
                let bendX = label.arrowBendX;
                let bendY = label.arrowBendY;
                if ((bendX == null || bendY == null) && label.arrowBendRelX != null && label.arrowBendRelY != null) {
                  bendX = label.arrowBendRelX * chart.width;
                  bendY = label.arrowBendRelY * chart.height;
                }
                if (headPos === 'start') { tipX = startX; tipY = startY; fromX = bendX ?? targetX; fromY = bendY ?? targetY; }
                else { tipX = targetX; tipY = targetY; fromX = bendX ?? startX; fromY = bendY ?? startY; }
              } else {
                if (headPos === 'start') { tipX = startX; tipY = startY; fromX = targetX; fromY = targetY; }
                else { tipX = targetX; tipY = targetY; fromX = startX; fromY = startY; }
              }
              const a = Math.atan2(tipY - fromY, tipX - fromX);
              if (style === 'bar') {
                const nx = Math.cos(a + Math.PI/2) * (headLen/2);
                const ny = Math.sin(a + Math.PI/2) * (headLen/2);
                ctx.beginPath();
                ctx.moveTo(tipX - nx, tipY - ny);
                ctx.lineTo(tipX + nx, tipY + ny);
                ctx.stroke();
              } else if (style === 'filled') {
                const lx = tipX - headLen * Math.cos(a - headAng);
                const ly = tipY - headLen * Math.sin(a - headAng);
                const rx = tipX - headLen * Math.cos(a + headAng);
                const ry = tipY - headLen * Math.sin(a + headAng);
                ctx.beginPath();
                ctx.moveTo(tipX, tipY);
                ctx.lineTo(lx, ly);
                ctx.lineTo(rx, ry);
                ctx.closePath();
                const prevFill = ctx.fillStyle;
                ctx.fillStyle = label.arrowColor || label.calloutColor || '#333';
                ctx.fill();
                ctx.fillStyle = prevFill;
              } else {
                ctx.beginPath();
                ctx.moveTo(tipX, tipY);
                ctx.lineTo(tipX - headLen * Math.cos(a - headAng), tipY - headLen * Math.sin(a - headAng));
                ctx.moveTo(tipX, tipY);
                ctx.lineTo(tipX - headLen * Math.cos(a + headAng), tipY - headLen * Math.sin(a + headAng));
                ctx.stroke();
              }
            }
          }
          
          ctx.restore();
        }
        
        // --- Draw shape/background ---
        if (label.shape !== 'none' && label.shape !== undefined) {
          ctx.save();
          ctx.font = label.font || 'bold 14px Arial';
          const borderRadius = label.borderRadius ?? 6;
          const w = shapeSize;
          const h = shapeSize;
          
          // Background fill
          if (label.backgroundColor) {
            ctx.fillStyle = label.backgroundColor;
            if (label.shape === 'rectangle') {
              roundRect(ctx, x - w / 2, y - h / 2, w, h, borderRadius);
              ctx.fill();
            } else if (label.shape === 'circle') {
              ctx.beginPath();
              ctx.arc(x, y, w / 2, 0, 2 * Math.PI);
              ctx.fill();
            } else if (label.shape === 'star') {
              drawStar(ctx, x, y, w / 2, 5);
              ctx.fill();
            }
          }
          
          // Border stroke
          if (label.borderColor && label.borderWidth) {
            ctx.strokeStyle = label.borderColor;
            ctx.lineWidth = label.borderWidth;
            if (label.shape === 'rectangle') {
              roundRect(ctx, x - w / 2, y - h / 2, w, h, borderRadius);
              ctx.stroke();
            } else if (label.shape === 'circle') {
              ctx.beginPath();
              ctx.arc(x, y, w / 2, 0, 2 * Math.PI);
              ctx.stroke();
            } else if (label.shape === 'star') {
              drawStar(ctx, x, y, w / 2, 5);
              ctx.stroke();
            }
          }
          ctx.restore();
        }
        
        // --- Draw text ---
        ctx.save();
        ctx.font = label.font || 'bold 14px Arial';
        ctx.fillStyle = label.color || '#222';
        ctx.textAlign = label.align || 'center';
        ctx.textBaseline = label.textBaseline || 'middle';
        const fontUtilsDraw = typeof window !== 'undefined' ? window.__chartFontUtils : null;
        const drawLabelText = () => {
          ctx.fillText(label.text, x, y);
          if ((label.underline || label.strikethrough) && fontUtilsDraw && fontUtilsDraw.drawCanvasTextDecoration) {
            fontUtilsDraw.drawCanvasTextDecoration(ctx, label.text, x, y, {
              underline: Boolean(label.underline),
              strikethrough: Boolean(label.strikethrough),
              color: label.color || '#222',
              fontSize: (typeof label.font === 'string' && label.font.match(/(\d+(?:\.\d+)?)px/i)) ? parseFloat(label.font.match(/(\d+(?:\.\d+)?)px/i)[1]) : 14
            });
          }
        };
        if (fontUtilsDraw && fontUtilsDraw.withCanvasLetterSpacing) {
          fontUtilsDraw.withCanvasLetterSpacing(ctx, label.letterSpacing, drawLabelText);
        } else {
          drawLabelText();
        }
        ctx.restore();
      });
    });
  }
};

// Helper functions
function getElementRadius(element) {
  if (!element) return 6;
  if (typeof element.options?.radius === 'number' && element.options.radius > 0) return element.options.radius;
  if (typeof element.options?.pointRadius === 'number' && element.options.pointRadius > 0) return element.options.pointRadius;
  if (typeof element.size === 'number' && element.size > 0) return element.size / 2;
  if (typeof element.radius === 'number' && element.radius > 0) return element.radius;
  return 6;
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawStar(ctx, cx, cy, r, points) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const angle = (i * Math.PI) / points;
    const radius = i % 2 === 0 ? r : r * 0.5;
    const x = cx + Math.cos(angle) * radius;
    const y = cy + Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function getMidAngle(chart, datasetIdx, pointIdx, element) {
  const isGauge = chart.options.plugins?.gauge?.enabled;
  if (isGauge) {
    const dataset = chart.data.datasets[datasetIdx];
    const totalValue = dataset.data.reduce((sum, val) => sum + Math.abs(Number(val) || 0), 0);
    let cumulativeAngle = Math.PI;
    for (let i = 0; i < pointIdx; i++) {
      const sliceValue = Math.abs(Number(dataset.data[i]) || 0);
      const sliceRatio = totalValue > 0 ? sliceValue / totalValue : 0;
      cumulativeAngle += sliceRatio * Math.PI;
    }
    const sliceValue = Math.abs(Number(dataset.data[pointIdx]) || 0);
    const sliceRatio = totalValue > 0 ? sliceValue / totalValue : 0;
    return cumulativeAngle + (sliceRatio * Math.PI) / 2;
  }
  const startAngle = element.startAngle ?? 0;
  const endAngle = element.endAngle ?? 0;
  return (startAngle + endAngle) / 2;
}

function clampToCanvas(chart, cx, cy, label) {
  const canvasW = chart.width;
  const canvasH = chart.height;
  const margin = 5;
  const shapeSize = 32;
  const halfW = shapeSize / 2;
  const halfH = shapeSize / 2;
  if (cx - halfW < margin) cx = margin + halfW;
  if (cx + halfW > canvasW - margin) cx = canvasW - margin - halfW;
  if (cy - halfH < margin) cy = margin + halfH;
  if (cy + halfH > canvasH - margin) cy = canvasH - margin - halfH;
  return { x: cx, y: cy };
}

// Register the plugin
Chart.register(customLabelPlugin);

// Add drag functionality for custom labels
customLabelPlugin.afterInit = function(chart) {
  const canvas = chart.canvas;
  let dragging = false;
  let isHovering = false;
  let dragKey = '';
  let offsetX = 0;
  let offsetY = 0;

  function getLabelAt(x, y) {
    const opts = ${JSON.stringify(customLabelsConfig)};
    if (!opts || !opts.labels) return null;
    const shapeSize = opts.shapeSize ?? 32;

    // Define transformY locally for 3D hit-testing
    const pie3dOpts = chart.options.plugins?.pie3d;
    const is3dActive = !!(pie3dOpts?.enabled);
    const tilt = is3dActive ? (typeof pie3dOpts.tilt === 'number' ? pie3dOpts.tilt : 0.75) : 1.0;
    const chartArea = chart.chartArea;
    const centerY_chart = (chartArea.top + chartArea.bottom) / 2;
    const localTransformY = (valY) => is3dActive ? centerY_chart + (valY - centerY_chart) * tilt : valY;
    
    for (let datasetIdx = 0; datasetIdx < opts.labels.length; ++datasetIdx) {
      const arr = opts.labels[datasetIdx];
      for (let pointIdx = 0; pointIdx < arr.length; ++pointIdx) {
        const label = arr[pointIdx];
        if (!label || label.anchor !== 'callout' || !label.draggable) continue;
        
        let lx, ly;
        const key = datasetIdx + "_" + pointIdx;
        if (window.labelDragState[key]) {
          lx = window.labelDragState[key].x;
          ly = window.labelDragState[key].y;
        } else if (label.x != null && label.y != null) {
          lx = label.x;
          ly = label.y;
        } else {
          const meta = chart.getDatasetMeta(datasetIdx);
          const element = meta.data[pointIdx];
          const offset = label.calloutOffset || shapeSize * 1.5;
          if (chart.config.type === 'pie' || chart.config.type === 'doughnut' || chart.config.type === 'polarArea') {
            const cArea = chart.chartArea;
            const cX = element.x ?? (cArea.left + cArea.width / 2);
            const cY = element.y ?? (cArea.top + cArea.height / 2);
            const midAngle = getMidAngle(chart, datasetIdx, pointIdx, element);
            const outerRadius = element.outerRadius ?? Math.min(cArea.width, cArea.height) / 2;
            const r = outerRadius + offset;
            lx = cX + Math.cos(midAngle) * r;
            ly = localTransformY(cY + Math.sin(midAngle) * r);
          } else {
            lx = element.x ?? 0;
            ly = Math.min(element.y ?? 0, element.base ?? 0) - offset;
          }
        }

        // Apply clamping to match afterDraw
        const clamped = clampToCanvas(chart, lx, ly, label);
        lx = clamped.x;
        ly = clamped.y;
        
        // Hit test (circle)
        if (Math.hypot(x - lx, y - ly) < shapeSize / 1.5) {
          return { datasetIdx, pointIdx, lx, ly, key };
        }
      }
    }
    return null;
  }

  function onMouseDown(e) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = rect.width ? (chart.width || rect.width) / rect.width : 1;
    const scaleY = rect.height ? (chart.height || rect.height) / rect.height : 1;
    const x = (e.clientX - rect.left) * scaleX;
    const y = (e.clientY - rect.top) * scaleY;
    const hit = getLabelAt(x, y);
    if (hit) {
      dragging = true;
      dragKey = hit.key;
      offsetX = x - hit.lx;
      offsetY = y - hit.ly;
      canvas.style.cursor = 'grabbing';
      e.preventDefault();
    }
  }

  function onMouseMove(e) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = rect.width ? (chart.width || rect.width) / rect.width : 1;
    const scaleY = rect.height ? (chart.height || rect.height) / rect.height : 1;
    const x = (e.clientX - rect.left) * scaleX;
    const y = (e.clientY - rect.top) * scaleY;
    if (dragging && dragKey) {
      window.labelDragState[dragKey] = { x: x - offsetX, y: y - offsetY };
      if (chart && !chart.isDestroyed && chart.ctx) { try { chart.update('none'); } catch(e){} }
    } else {
      // Hover effect
      const hit = getLabelAt(x, y);
      if (hit) {
        canvas.style.cursor = 'grab';
        isHovering = true;
      } else if (isHovering) {
        canvas.style.cursor = 'default';
        isHovering = false;
      }
    }
  }

  function onMouseUp() {
    dragging = false;
    isHovering = false; // Reset isHovering on mouse up
    dragKey = '';
    canvas.style.cursor = 'default';
  }

  // Touch event handlers for mobile/tablet support
  function onTouchStart(e) {
    if (e.touches.length !== 1) return;
    const touch = e.touches[0];
    const rect = canvas.getBoundingClientRect();
    const scaleX = rect.width ? (chart.width || rect.width) / rect.width : 1;
    const scaleY = rect.height ? (chart.height || rect.height) / rect.height : 1;
    const x = (touch.clientX - rect.left) * scaleX;
    const y = (touch.clientY - rect.top) * scaleY;
    const hit = getLabelAt(x, y);
    if (hit) {
      dragging = true;
      dragKey = hit.key;
      offsetX = x - hit.lx;
      offsetY = y - hit.ly;
      canvas.style.cursor = 'grabbing';
      e.preventDefault();
    }
  }

  function onTouchMove(e) {
    if (e.touches.length !== 1) return;
    const touch = e.touches[0];
    const rect = canvas.getBoundingClientRect();
    const scaleX = rect.width ? (chart.width || rect.width) / rect.width : 1;
    const scaleY = rect.height ? (chart.height || rect.height) / rect.height : 1;
    const x = (touch.clientX - rect.left) * scaleX;
    const y = (touch.clientY - rect.top) * scaleY;
    if (dragging && dragKey) {
      window.labelDragState[dragKey] = { x: x - offsetX, y: y - offsetY };
      if (chart && !chart.isDestroyed && chart.ctx) { try { chart.update('none'); } catch(e){} }
      e.preventDefault();
    }
  }

  function onTouchEnd(e) {
    if (dragging) {
      dragging = false;
      dragKey = '';
      canvas.style.cursor = 'default';
      e.preventDefault();
    }
  }

  // Add event listeners for both mouse and touch
  canvas.addEventListener('mousedown', onMouseDown);
  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mouseup', onMouseUp);
  canvas.addEventListener('mouseleave', onMouseUp);

  // Touch event listeners for mobile/tablet support
  canvas.addEventListener('touchstart', onTouchStart, { passive: false });
  canvas.addEventListener('touchmove', onTouchMove, { passive: false });
  canvas.addEventListener('touchend', onTouchEnd, { passive: false });

  chart.$customLabelCleanup = () => {
    canvas.removeEventListener('mousedown', onMouseDown);
    canvas.removeEventListener('mousemove', onMouseMove);
    canvas.removeEventListener('mouseup', onMouseUp);
    canvas.removeEventListener('mouseleave', onMouseUp);
    canvas.removeEventListener('touchstart', onTouchStart);
    canvas.removeEventListener('touchmove', onTouchMove);
    canvas.removeEventListener('touchend', onTouchEnd);
  };
};

customLabelPlugin.beforeDestroy = function(chart) {
  if (typeof chart.$customLabelCleanup === 'function') {
    chart.$customLabelCleanup();
    delete chart.$customLabelCleanup;
  }
};
})();
`;
}
