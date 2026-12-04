import { Plugin } from 'chart.js';

/**
 * Syncs an overlay <canvas> buffer size, CSS dimensions, and DPR transform
 * to match the primary Chart.js canvas, then clears it before each draw pass.
 */
export function syncAndClearOverlayCanvas(
  chart: any,
  overlayCanvas: HTMLCanvasElement | null | undefined
): void {
  if (!overlayCanvas || !chart?.canvas) return;
  const baseCanvas = chart.canvas as HTMLCanvasElement;
  if (overlayCanvas.width !== baseCanvas.width) {
    overlayCanvas.width = baseCanvas.width;
  }
  if (overlayCanvas.height !== baseCanvas.height) {
    overlayCanvas.height = baseCanvas.height;
  }
  const logicalW = chart.width || baseCanvas.clientWidth;
  const logicalH = chart.height || baseCanvas.clientHeight;
  if (logicalW > 0 && logicalH > 0) {
    const cssW = `${logicalW}px`;
    const cssH = `${logicalH}px`;
    if (overlayCanvas.style.width !== cssW) overlayCanvas.style.width = cssW;
    if (overlayCanvas.style.height !== cssH) overlayCanvas.style.height = cssH;
  }
  const ctx = overlayCanvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
  const dpr =
    chart.currentDevicePixelRatio ||
    (chart.width > 0 ? baseCanvas.width / chart.width : 1);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

/**
 * Returns the 2D context for custom data labels (overlay canvas when active, else base chart.ctx).
 */
export function getLabelOverlayCtx(chart: any): CanvasRenderingContext2D {
  const overlayCtx = chart?.$labelOverlayCanvas?.getContext?.('2d');
  return overlayCtx || chart.ctx;
}

/**
 * Returns the 2D context for chart Title / SubTitle (title overlay canvas when active, else base chart.ctx).
 */
export function getTitleOverlayCtx(chart: any): CanvasRenderingContext2D {
  const overlayCtx = chart?.$titleOverlayCanvas?.getContext?.('2d');
  return overlayCtx || chart.ctx;
}

/**
 * Returns the topmost available overlay 2D context for interactive Tooltips.
 */
export function getTooltipOverlayCtx(chart: any): CanvasRenderingContext2D {
  const titleCtx = chart?.$titleOverlayCanvas?.getContext?.('2d');
  if (titleCtx) return titleCtx;
  const labelCtx = chart?.$labelOverlayCanvas?.getContext?.('2d');
  if (labelCtx) return labelCtx;
  return chart.ctx;
}

/**
 * Chart.js plugin that ensures attached label and title overlay canvases are
 * cleared and DPR-synced at the exact start of every Chart.js draw cycle.
 */
export const chartLayerOverlayPlugin: Plugin = {
  id: 'chartLayerOverlay',
  beforeInit(chart: any) {
    if (chart.$overlayClearPatched) return;
    const origClear = chart.clear.bind(chart);
    chart.clear = function patchedChartClear() {
      const res = origClear();
      syncAndClearOverlayCanvas(chart, chart.$labelOverlayCanvas);
      syncAndClearOverlayCanvas(chart, chart.$titleOverlayCanvas);
      return res;
    };
    chart.$overlayClearPatched = true;
  },
  afterDestroy(chart: any) {
    chart.$labelOverlayCanvas = null;
    chart.$titleOverlayCanvas = null;
  },
};

/**
 * Patches Chart.js Title (including SubTitle) and Tooltip elements so they paint onto
 * the overlay canvases when attached to the chart instance, while leaving layout measurement untouched.
 */
export function installChartJsLayerOverlayPatches({
  Title,
  Tooltip,
}: {
  Title?: any;
  Tooltip?: any;
}): void {
  const TitleElement = Title?._element;
  if (TitleElement && !TitleElement.prototype._layerOverlayPatched) {
    const origTitleDraw = TitleElement.prototype.draw;
    TitleElement.prototype.draw = function patchedTitleDraw(...args: any[]) {
      const overlayCanvas = (this.chart as any)?.$titleOverlayCanvas;
      const overlayCtx = overlayCanvas?.getContext?.('2d');
      if (!overlayCtx) {
        return origTitleDraw.apply(this, args);
      }
      const prevCtx = this.ctx;
      this.ctx = overlayCtx;
      try {
        return origTitleDraw.apply(this, args);
      } finally {
        this.ctx = prevCtx;
      }
    };
    TitleElement.prototype._layerOverlayPatched = true;
  }

  const TooltipElement = Tooltip?._element;
  if (TooltipElement && !TooltipElement.prototype._layerOverlayPatched) {
    const origTooltipDraw = TooltipElement.prototype.draw;
    TooltipElement.prototype.draw = function patchedTooltipDraw(ctx: CanvasRenderingContext2D, ...rest: any[]) {
      const targetCtx = this.chart ? getTooltipOverlayCtx(this.chart) : ctx;
      return origTooltipDraw.call(this, targetCtx, ...rest);
    };
    TooltipElement.prototype._layerOverlayPatched = true;
  }
}
