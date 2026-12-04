"use client"

// Chart Generator - Self-contained Chart Rendering Component
// This file contains the chart rendering component with all necessary imports

import React from "react"
import { createPortal } from "react-dom"
import { useRef, useEffect, useLayoutEffect, useState, useMemo, memo } from "react"
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  LogarithmicScale,
  BarElement,
  LineElement,
  PointElement,
  ArcElement,
  Title,
  SubTitle,
  Tooltip,
  Legend,
  RadialLinearScale,
  Filler,
  ScatterController,
  BubbleController,
  TimeScale,
  BarController,
  LineController,
  PieController,
  DoughnutController,
  PolarAreaController,
  RadarController,
  Decimation,
  Scale
} from "chart.js"
import { Chart } from "react-chartjs-2"
import { useChartStore } from "@/lib/chart-store"
import { useChartActions } from "@/lib/hooks/use-chart-actions"
import { useUIStore } from "@/lib/stores/ui-store"
import { universalImagePlugin } from "@/lib/plugins/universal-image-plugin"
import { useTemplateStore } from "@/lib/template-store"
import exportPlugin from "@/lib/export-plugin"
import { customLabelPlugin } from "@/lib/custom-label-plugin"
import { enhancedTitlePlugin } from "@/lib/enhanced-title-plugin"
import { watermarkPlugin } from "@/lib/plugins/watermark-plugin"
import { zeroLineHighlightPlugin } from "@/lib/plugins/zero-line-plugin"
import { timelineCrosshairPlugin } from "@/lib/plugins/timeline-crosshair-plugin"
import { pie3dPlugin } from "@/lib/plugins/3d-pie-plugin"
import { bar3dPlugin } from "@/lib/plugins/3d-bar-plugin"
import { slicePatternPlugin } from "@/lib/plugins/slice-pattern-plugin"
import { gaugePlugin } from "@/lib/plugins/gauge-plugin"
import { funnelPlugin } from "@/lib/plugins/funnel-plugin"
import { waterfallPlugin } from "@/lib/plugins/waterfall-plugin"
import { chartLayerOverlayPlugin, installChartJsLayerOverlayPatches } from "@/lib/plugins/chart-layer-overlay"
import { useDecorationStore, getShapeLayer } from "@/lib/stores/decoration-store"
import annotationPlugin from 'chartjs-plugin-annotation'

import { parseDimension } from "@/lib/utils/dimension-utils"
import { darkenColor, getHexFromColor } from "@/lib/utils/color-utils"
import {
  applyTextTransform,
  buildCanvasFont,
  installChartJsFontPatches,
} from "@/lib/utils/font-decoration"
// Date adapter for time scales - auto-registers with Chart.js
import 'chartjs-adapter-date-fns'

// Safely resolve annotation plugin across both CJS and ESM module formats
const actualAnnotationPlugin = (annotationPlugin as any)?.id
  ? annotationPlugin
  : ((annotationPlugin as any)?.default || annotationPlugin);

// Register all Chart.js components and plugins
ChartJS.register(
  CategoryScale,
  LinearScale,
  LogarithmicScale,
  BarElement,
  LineElement,
  PointElement,
  ArcElement,
  Title,
  SubTitle,
  Legend,
  RadialLinearScale,
  BarController,
  LineController,
  PieController,
  DoughnutController,
  PolarAreaController,
  RadarController,
  Filler,
  ScatterController,
  BubbleController,
  TimeScale,
  universalImagePlugin,
  customLabelPlugin,
  exportPlugin,
  enhancedTitlePlugin,
  pie3dPlugin,
  bar3dPlugin,
  slicePatternPlugin,
  gaugePlugin,
  funnelPlugin,
  waterfallPlugin,
  timelineCrosshairPlugin,
  chartLayerOverlayPlugin,
  actualAnnotationPlugin,
  Decimation,
  Tooltip
);

// Ensure Chart.js Title and SubTitle layout elements respect 4-way individual padding (top, right, bottom, left)
const TitleElement = (Title as any)?._element;
if (TitleElement && !TitleElement._drawArgs4WayPatched) {
  const originalDrawArgs = TitleElement.prototype._drawArgs;
  TitleElement.prototype._drawArgs = function (offset: number) {
    const args = originalDrawArgs.call(this, offset);
    if (this.isHorizontal()) {
      const padLeft = this._padding?.left || 0;
      const padRight = this._padding?.right || 0;
      const align = this.options?.align || 'center';
      if (align === 'start') {
        args.titleX += padLeft;
      } else if (align === 'end') {
        args.titleX -= padRight;
      } else {
        args.titleX += (padLeft - padRight) / 2;
      }
    } else {
      const padTop = this._padding?.top || 0;
      const padBottom = this._padding?.bottom || 0;
      const align = this.options?.align || 'center';
      if (align === 'start') {
        args.titleY += padTop;
      } else if (align === 'end') {
        args.titleY -= padBottom;
      } else {
        args.titleY += (padTop - padBottom) / 2;
      }
    }
    return args;
  };
  TitleElement._drawArgs4WayPatched = true;
}

// Ensure Chart.js Scale (X-axis, Y-axis) titles respect 4-way individual horizontal padding (left, right)
if (Scale && !(Scale.prototype as any)._drawTitle4WayPatched) {
  const originalScaleDrawTitle = Scale.prototype.drawTitle;
  Scale.prototype.drawTitle = function (...args: any[]) {
    const title = this.options?.title;
    if (!title?.display) return (originalScaleDrawTitle as any).apply(this, args);

    const pad = title.padding;
    const isObj = typeof pad === 'object' && pad !== null;
    const padLeft = isObj ? Number(pad.left) || 0 : 0;
    const padRight = isObj ? Number(pad.right) || 0 : 0;

    const ctx = this.ctx;
    ctx.save();
    if (this.isHorizontal()) {
      // Horizontal scale (e.g. X-axis):
      // left / right moves title horizontally along the axis
      const hShift = padLeft - padRight;
      if (hShift !== 0) {
        ctx.translate(hShift, 0);
      }
    } else {
      // Vertical scale (e.g. Left/Right Y-axis):
      // left / right moves title horizontally perpendicular to axis
      const isRight = this.options?.position === 'right';
      const hShift = isRight ? padRight - padLeft : -padLeft + padRight;
      if (hShift !== 0) {
        ctx.translate(hShift, 0);
      }
    }

    try {
      (originalScaleDrawTitle as any).apply(this, args);
    } finally {
      ctx.restore();
    }
  };
  (Scale.prototype as any)._drawTitle4WayPatched = true;
}

// Ensure Chart.js Scale fit accurately allocates asymmetric top & bottom padding for ticks
if (Scale && !(Scale.prototype as any)._fitCustomPaddingPatched) {
  const originalScaleFit = Scale.prototype.fit;
  Scale.prototype.fit = function () {
    const customPad = (this.options?.ticks as any)?._customPadding;
    if (customPad && this.options?.ticks) {
      const padTop = Number(customPad.top) || 0;
      const padBottom = Number(customPad.bottom) || 0;
      const originalPadding = this.options.ticks.padding;
      // In fit(), Chart.js calculates tickPadding = ticks.padding * 2.
      // Setting ticks.padding to (padTop + padBottom) / 2 ensures total tickPadding = padTop + padBottom!
      this.options.ticks.padding = (padTop + padBottom) / 2;
      try {
        originalScaleFit.call(this);
      } finally {
        this.options.ticks.padding = originalPadding;
      }
      return;
    }
    originalScaleFit.call(this);
  };
  (Scale.prototype as any)._fitCustomPaddingPatched = true;
}

// Install Chart.js native font underline, strikethrough, and textTransform patches
installChartJsFontPatches({
  Scale,
  RadialLinearScale,
  Title,
  Legend,
  Tooltip,
});

// Install Chart.js layer overlay draw patches (Title, SubTitle, Tooltip)
installChartJsLayerOverlayPatches({
  Title,
  Tooltip,
});

// Plugin registration verified

class ChartErrorBoundary extends React.Component<
  { children: React.ReactNode; fallback?: React.ReactNode; resetKey?: any },
  { hasError: boolean; error: Error | null }
> {
  constructor(props: any) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error("Chart Render Crash caught by ChartErrorBoundary:", error, errorInfo);
  }

  componentDidUpdate(prevProps: any) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, error: null });
    }
  }

  handleRetry = () => {
    this.setState({ hasError: false, error: null });
  };

  render() {
    if (this.state.hasError) {
      return this.props.fallback || (
        <div className="flex flex-col items-center justify-center h-full w-full p-4 text-center bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg gap-2">
          <span className="text-xl mb-1">⚠️</span>
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">Preview Error</span>
          <span className="text-[11px] text-slate-400 dark:text-slate-500 max-w-[260px] truncate block" title={this.state.error?.message}>
            {this.state.error?.message || "Unknown error"}
          </span>
          <button
            type="button"
            onClick={this.handleRetry}
            className="mt-2 px-3 py-1 text-xs font-medium bg-blue-600 hover:bg-blue-700 text-white rounded shadow-sm transition-colors cursor-pointer"
          >
            Retry Render
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}


interface SliceColorPickerPopoverProps {
  isOpen: boolean;
  x: number;
  y: number;
  currentColor: string;
  currentBorderColor: string;
  currentValue: number | string;
  onClose: () => void;
  onColorChange: (color: string) => void;
  onBorderColorChange: (color: string) => void;
  onValueChange: (value: string) => void;
}

const SliceColorPickerPopover = ({ isOpen, x, y, currentColor, currentBorderColor, currentValue, onClose, onColorChange, onBorderColorChange, onValueChange }: SliceColorPickerPopoverProps) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const [localValue, setLocalValue] = useState(currentValue);

  // Sync local state when external value changes (e.g. initial open)
  useEffect(() => {
    setLocalValue(currentValue);
  }, [currentValue]);

  // Use ref to hold latest callback to avoid resetting the timer on parent re-renders
  const onValueChangeRef = useRef(onValueChange);
  useEffect(() => {
    onValueChangeRef.current = onValueChange;
  }, [onValueChange]);

  // Debounce the value change
  useEffect(() => {
    if (localValue.toString() !== currentValue.toString()) {
      const handler = setTimeout(() => {
        onValueChangeRef.current(localValue.toString());
      }, 700);
      return () => clearTimeout(handler);
    }
  }, [localValue, currentValue]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        onClose();
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const menuWidth = 140;
  const menuHeight = 44;
  const offsetX = 42; // Center horizontally somewhat
  const offsetY = 10;

  // Default to placing it centered directly above the cursor
  let finalX = x - offsetX;
  let finalY = y - menuHeight - offsetY;

  if (typeof window !== 'undefined') {
    // If it hits the top edge of the screen, fallback to placing it directly below the cursor
    if (finalY < 5) {
      finalY = y + offsetY;
    }

    // Ensure bounds
    finalX = Math.max(5, Math.min(finalX, window.innerWidth - menuWidth - 5));
    finalY = Math.max(5, Math.min(finalY, window.innerHeight - menuHeight - 5));
  }

  const content = (
    <div
      ref={menuRef}
      className="fixed z-[9999] p-1.5 bg-white border border-gray-200 rounded-lg shadow-xl animate-in zoom-in-95 duration-200 flex items-center gap-2"
      style={{ left: `${finalX}px`, top: `${finalY}px` }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="relative" title="Fill Color">
        <button
          className="w-5 h-5 rounded shadow-sm cursor-pointer hover:scale-105 transition-all overflow-hidden bg-cover bg-center p-0 m-0 block"
          style={{
            backgroundColor: currentColor,
            backgroundImage: currentColor.startsWith('rgba') && currentColor.includes(', 0)') ? 'linear-gradient(45deg, #ccc 25%, transparent 25%), linear-gradient(-45deg, #ccc 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #ccc 75%), linear-gradient(-45deg, transparent 75%, #ccc 75%)' : 'none',
            backgroundSize: '5px 5px',
            backgroundPosition: '0 0, 0 2.5px, 2.5px -2.5px, -2.5px 0px'
          }}
          onClick={() => document.getElementById('slice-context-color-popover')?.click()}
        />
        <input
          id="slice-context-color-popover"
          type="color"
          value={getHexFromColor(currentColor)}
          onChange={(e) => onColorChange(e.target.value)}
          className="absolute inset-0 opacity-0 w-full h-full cursor-pointer pointer-events-none"
        />
      </div>

      <div className="relative" title="Border Color">
        <button
          className="w-5 h-5 rounded shadow-sm cursor-pointer hover:scale-105 transition-all overflow-hidden bg-white p-0 m-0 flex items-center justify-center relative"
          onClick={() => document.getElementById('slice-context-border-color-popover')?.click()}
        >
          <div className="w-full h-full rounded" style={{
            border: `3px solid ${currentBorderColor}`
          }}></div>
        </button>
        <input
          id="slice-context-border-color-popover"
          type="color"
          value={getHexFromColor(currentBorderColor)}
          onChange={(e) => onBorderColorChange(e.target.value)}
          className="absolute inset-0 opacity-0 w-full h-full cursor-pointer pointer-events-none"
        />
      </div>

      <div className="w-[1px] h-4 bg-gray-200 mx-0.5"></div>

      <div className="flex items-center" title="Slice Value">
        <input
          type="number"
          value={localValue}
          onChange={(e) => setLocalValue(e.target.value)}
          className="w-16 h-6 text-xs border border-gray-200 rounded px-1.5 outline-none focus:border-blue-400 font-medium text-gray-700"
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              onValueChange(localValue.toString());
              onClose();
            }
            e.stopPropagation();
          }}
          onClick={(e) => e.stopPropagation()}
        />
      </div>
    </div>
  );

  if (typeof window !== 'undefined') {
    return createPortal(content, document.body);
  }
  return null;
};

// Utility to fade any color to a given alpha
function fadeColor(color: any, alpha = 0.15) {
  if (!color) return color;
  if (typeof color !== 'string') return color;
  if (color.startsWith('rgba')) {
    return color.replace(/rgba\(([^)]+),[^)]+\)/, `rgba($1,${alpha})`);
  }
  if (color.startsWith('rgb')) {
    return color.replace(/rgb\(([^)]+)\)/, `rgba($1,${alpha})`);
  }
  if (color.startsWith('#')) {
    let r = 0, g = 0, b = 0;
    if (color.length === 4) {
      r = parseInt(color[1] + color[1], 16);
      g = parseInt(color[2] + color[2], 16);
      b = parseInt(color[3] + color[3], 16);
    } else if (color.length === 7) {
      r = parseInt(color[1] + color[2], 16);
      g = parseInt(color[3] + color[4], 16);
      b = parseInt(color[5] + color[6], 16);
    }
    return `rgba(${r},${g},${b},${alpha})`;
  }
  return color;
}

// Utility to format numbers based on scale ticks.numberFormat configuration
function formatNumberWithConfig(val: number, formatConfig: any): string {
  if (!formatConfig || typeof formatConfig !== 'object') return val.toString();
  const preset = formatConfig.preset || 'none';
  const currencySymbol = formatConfig.currencySymbol || '$';
  const currencyPosition = formatConfig.currencyPosition || 'prefix';
  const decimals = formatConfig.decimals;
  const compact = Boolean(formatConfig.compact) || preset === 'compact';
  const useGrouping = formatConfig.useGrouping !== false;

  if (preset === 'none' && !compact && (decimals === undefined || decimals === 'auto')) {
    return val.toString();
  }

  let formatted = '';
  const fracDigits = (decimals !== undefined && decimals !== 'auto') ? Number(decimals) : (val % 1 === 0 ? 0 : 2);

  try {
    const opts: Intl.NumberFormatOptions = {
      useGrouping,
      maximumFractionDigits: fracDigits,
      minimumFractionDigits: (decimals !== undefined && decimals !== 'auto') ? fracDigits : 0,
    };
    if (compact) {
      opts.notation = 'compact';
      opts.compactDisplay = 'short';
    }
    formatted = new Intl.NumberFormat('en-US', opts).format(val);
  } catch {
    formatted = val.toString();
  }

  if (preset === 'currency') {
    if (currencyPosition === 'prefix') {
      formatted = `${currencySymbol}${formatted}`;
    } else {
      formatted = `${formatted} ${currencySymbol}`;
    }
  } else if (preset === 'percent') {
    formatted = `${formatted}%`;
  }

  return formatted;
}

import {
  useChartConfig,
  useChartData,
  useChartType,
  useLegendFilter,
  useFillArea,
  useFillPoints,
  useShowBorder,
  useShowImages,
  useChartMode,
  useActiveDatasetIndex,
  useUniformityMode,
  useActiveGroupId,
  useChartGroups,
} from "@/lib/hooks/use-chart-state"
import { computeScaledFonts, applyScaledFontsToConfig, applyFontScaling } from "@/lib/utils/font-scale-utils"
import { ensureFontsLoaded } from "@/lib/typography-registry"

export interface ChartGeneratorProps {
  className?: string;
  devicePixelRatioMultiplier?: number;
  /** When provided, use this data instead of reading from the global chart store */
  dataOverride?: { labels: string[]; datasets: any[] };
  /** When provided, use this config instead of reading from the global chart store */
  configOverride?: Record<string, any>;
  /** When provided, use this chart type instead of reading from the global chart store */
  typeOverride?: string;
  /** When true, disables interactive features (context menus, resize handlers, hydration gate, etc.) */
  readOnly?: boolean;
  /** When true, isolates rendering from global Zustand/localStorage stores while keeping tooltips & animations */
  isolated?: boolean;
  /** Optional override for chart mode in readOnly preview */
  chartModeOverride?: 'single' | 'grouped';
  /** When true, forces templates/formats layout behavior (responsive canvas inside scaled zone) */
  isTemplateOrFormat?: boolean;
  /** Layout width in pixels when container is responsive but scaled */
  responsiveWidth?: number;
  /** Layout height in pixels when container is responsive but scaled */
  responsiveHeight?: number;
  /** Force-enable label overlay canvas (used in readOnly/isolated Board, Share, Format previews) */
  enableLabelOverlay?: boolean;
  /** Force-enable title overlay canvas (used in readOnly/isolated Board, Share, Format previews) */
  enableTitleOverlay?: boolean;
}

export const ChartGenerator = memo(function ChartGenerator({
  className = "",
  devicePixelRatioMultiplier = 1,
  dataOverride,
  configOverride,
  typeOverride,
  readOnly = false,
  isolated = false,
  chartModeOverride,
  isTemplateOrFormat = false,
  responsiveWidth,
  responsiveHeight,
  enableLabelOverlay,
  enableTitleOverlay,
}: ChartGeneratorProps) {
  // Granular hooks to prevent unnecessary re-renders
  // When overrides are provided, use them; otherwise read from store
  const storeChartConfig = useChartConfig();
  const storeChartData = useChartData();
  const storeChartType = useChartType();
  const chartConfig = configOverride ?? storeChartConfig ?? {};
  const chartData = dataOverride ?? storeChartData ?? { datasets: [] };
  const chartType = typeOverride ?? storeChartType ?? 'bar';
  
  const storeLegendFilter = useLegendFilter();
  const storeFillArea = useFillArea();
  const storeFillPoints = useFillPoints();
  const storeShowBorder = useShowBorder();
  const storeShowImages = useShowImages();
  const storeChartMode = useChartMode();
  const activeDatasetIndex = useActiveDatasetIndex();
  const storeUniformityMode = useUniformityMode();
  const activeGroupId = useActiveGroupId();
  const groups = useChartGroups();

  // Use local overrides in readOnly or isolated mode to prevent state leakage from the active editor store
  const isStoreIsolated = readOnly || isolated;

  const legendFilter = isStoreIsolated || configOverride
    ? { datasets: {}, slices: {} }
    : storeLegendFilter;

  const fillArea = isStoreIsolated || configOverride
    ? (chartConfig?.visualSettings?.fillArea ?? true)
    : storeFillArea;

  const fillPoints = isStoreIsolated || configOverride
    ? (chartConfig?.visualSettings?.fillPoints !== false)
    : storeFillPoints;

  const showBorder = isStoreIsolated || configOverride
    ? (chartConfig?.visualSettings?.showBorder ?? true)
    : storeShowBorder;

  const showImages = isStoreIsolated || configOverride
    ? (chartConfig?.visualSettings?.showImages ?? true)
    : storeShowImages;

  const chartMode = isStoreIsolated || configOverride
    ? (chartModeOverride ?? chartConfig?.mode ?? (chartData?.datasets?.length > 1 ? 'grouped' : 'single'))
    : storeChartMode;

  const uniformityMode = isStoreIsolated || configOverride
    ? (chartConfig?.visualSettings?.uniformityMode ?? 'uniform')
    : storeUniformityMode;

  // When rendered inside a template or format, force responsive mode
  // so the chart always fills its container zone regardless of its own fixed dimensions.
  const editorMode = useTemplateStore(s => s.editorMode);
  // template/format mode is active when specified by prop or in template editor mode
  const isInsideTemplateOrFormat = isTemplateOrFormat || (!isolated && editorMode === 'template');

  // When inside a template or format, always force responsive — the chart zone container
  // already defines the correct size. Fixed dimensions must not overflow the zone.
  const isResponsive = isInsideTemplateOrFormat || (chartConfig as any)?.responsive !== false;

  // parseDimension imported from @/lib/utils/dimension-utils
  // Dimensions are irrelevant (always undefined) inside template/format since isResponsive is forced true
  const chartWidth = !isResponsive ? parseDimension((chartConfig as any)?.width) : undefined;
  const chartHeight = !isResponsive ? parseDimension((chartConfig as any)?.height) : undefined;

  const parsedChartWidth = parseDimension((chartConfig as any)?.width, 800);
  const parsedChartHeight = parseDimension((chartConfig as any)?.height, 600);

  // Determine if we should render with fixed dimensions to prevent scale/zoom squeezing
  const useFixedDimensions = !!(
    (responsiveWidth && responsiveHeight) || 
    (!isResponsive && !isInsideTemplateOrFormat) || 
    (chartConfig.manualDimensions && !isInsideTemplateOrFormat)
  );

  const finalWidth = (responsiveWidth && responsiveHeight)
    ? responsiveWidth
    : (isInsideTemplateOrFormat)
      ? 800
      : parsedChartWidth;

  const finalHeight = (responsiveWidth && responsiveHeight)
    ? responsiveHeight
    : (isInsideTemplateOrFormat)
      ? 600
      : parsedChartHeight;

  const chartPropsForZoom = (useFixedDimensions || isInsideTemplateOrFormat)
    ? { width: finalWidth, height: finalHeight }
    : {};

  const responsiveOptionForZoom = readOnly ? false : (useFixedDimensions ? false : (isInsideTemplateOrFormat ? true : isResponsive));

  const layoutRef = useRef({ useFixedDimensions, finalWidth, finalHeight });
  useEffect(() => {
    layoutRef.current = { useFixedDimensions, finalWidth, finalHeight };
  }, [useFixedDimensions, finalWidth, finalHeight]);



  // Actions are stable and don't cause re-renders, but good practice to select them or use getState if appropriate
  // However, using the hook ensures we get the bound functions
  const {

    updateGroup,
    updateDataset
  } = useChartActions();


  const setGlobalChartRef = useChartStore(s => s.setGlobalChartRef);

  const chartRef = useRef<ChartJS>(null);
  const labelOverlayCanvasRef = useRef<HTMLCanvasElement>(null);
  const titleOverlayCanvasRef = useRef<HTMLCanvasElement>(null);

  const storeHasBehindLabels = useDecorationStore(s => s.shapes.some(sh => sh.visible !== false && getShapeLayer(sh) === 'behind-labels'));
  const storeHasBehindTitle = useDecorationStore(s => s.shapes.some(sh => sh.visible !== false && getShapeLayer(sh) === 'behind-title'));
  const needsLabelOverlay = enableLabelOverlay ?? (!isStoreIsolated && storeHasBehindLabels);
  const needsTitleOverlay = enableTitleOverlay ?? (!isStoreIsolated && (storeHasBehindTitle || storeHasBehindLabels));

  const prevOverlayStateRef = useRef<{
    label: boolean;
    title: boolean;
    chart: any;
    labelCanvas: HTMLCanvasElement | null;
    titleCanvas: HTMLCanvasElement | null;
  }>({
    label: false,
    title: false,
    chart: null,
    labelCanvas: null,
    titleCanvas: null,
  });

  const syncOverlayCanvases = () => {
    const chart = chartRef.current as any;
    if (!chart) return;
    const labelCanvas = needsLabelOverlay ? (labelOverlayCanvasRef.current || null) : null;
    const titleCanvas = needsTitleOverlay ? (titleOverlayCanvasRef.current || null) : null;
    chart.$labelOverlayCanvas = labelCanvas;
    chart.$titleOverlayCanvas = titleCanvas;
    const prev = prevOverlayStateRef.current;
    const toggled = prev.label !== needsLabelOverlay || prev.title !== needsTitleOverlay;
    const changed =
      prev.chart !== chart ||
      toggled ||
      prev.labelCanvas !== labelCanvas ||
      prev.titleCanvas !== titleCanvas;
    prevOverlayStateRef.current = {
      label: needsLabelOverlay,
      title: needsTitleOverlay,
      chart,
      labelCanvas,
      titleCanvas,
    };
    if (changed && (toggled || needsLabelOverlay || needsTitleOverlay)) {
      try {
        chart.update('none');
      } catch {
        // Ignore if chart is mid-destroy or not yet sized
      }
    }
  };

  useLayoutEffect(syncOverlayCanvases);
  useEffect(syncOverlayCanvases);
  const [hoveredDatasetIndex, setHoveredDatasetIndex] = useState<number | null>(null);
  const [isMobile, setIsMobile] = useState(false);
  const [timelineRange, setTimelineRange] = useState<string>(() => chartConfig?.plugins?.timelineRangeSelector?.selectedRange || 'Max');

  useEffect(() => {
    if (chartConfig?.plugins?.timelineRangeSelector?.selectedRange) {
      setTimelineRange(chartConfig.plugins.timelineRangeSelector.selectedRange);
    }
  }, [chartConfig?.plugins?.timelineRangeSelector?.selectedRange]);

  // Track browser-level DPR changes (caused by browser zoom in/out).
  // When the user zooms the page via browser (Ctrl+/- or browser menu),
  // window.devicePixelRatio changes. We need to detect this and re-render
  // the chart so it adapts to the new zoom level.
  const [browserDpr, setBrowserDpr] = useState(() => typeof window !== 'undefined' ? window.devicePixelRatio : 1);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let currentDpr = window.devicePixelRatio;
    let mediaQuery: MediaQueryList | null = null;

    const updateDpr = () => {
      const newDpr = window.devicePixelRatio;
      if (newDpr !== currentDpr) {
        currentDpr = newDpr;
        setBrowserDpr(newDpr);
        // Force the existing chart instance to resize and re-render
        // at the new resolution after DPR change
        if (chartRef.current) {
          const { useFixedDimensions: ufd, finalWidth: fw, finalHeight: fh } = layoutRef.current;
          if (ufd && fw && fh) {
            chartRef.current.resize(fw, fh);
          } else {
            chartRef.current.resize();
          }
          chartRef.current.update();
        }
      }
      // Re-register since matchMedia DPR queries are one-shot
      listenForDprChange();
    };

    const listenForDprChange = () => {
      // Clean up previous listener
      if (mediaQuery) {
        mediaQuery.removeEventListener('change', updateDpr);
      }
      // Create a media query that matches the current DPR
      mediaQuery = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
      mediaQuery.addEventListener('change', updateDpr);
    };

    listenForDprChange();
    return () => {
      if (mediaQuery) {
        mediaQuery.removeEventListener('change', updateDpr);
      }
    };
  }, []);

  // Handle dimension changes explicitly to prevent top-left corner squeezing
  useEffect(() => {
    const handleResize = () => {
      if (chartRef.current) {
        if (useFixedDimensions && finalWidth && finalHeight) {
          chartRef.current.resize(finalWidth, finalHeight);
        } else {
          chartRef.current.resize();
        }
        chartRef.current.update();
      }
    };

    handleResize();
    const frameId = requestAnimationFrame(handleResize);
    return () => cancelAnimationFrame(frameId);
  }, [finalWidth, finalHeight, useFixedDimensions]);

  // Refs for stable event listener callbacks — prevents the event listener
  // useEffect from re-running on every render when action functions change
  const actionsRef = useRef({ updateDataset });

  const stateRef = useRef({ chartData });

  // Zustand hydration gate:
  // Prevents the chart from rendering until the chart store has finished hydrating
  // from localStorage. Without this, the component renders first with empty/default
  // state, then re-renders with hydrated data — causing a visible double-load flicker.
  // In readOnly mode, data is provided via props so hydration isn't needed.
  const [storeHydrated, setStoreHydrated] = useState(() =>
    isStoreIsolated || !!(useChartStore.persist as any)?.hasHydrated?.()
  );
  const initialRenderRef = useRef(!isStoreIsolated);
  useEffect(() => {
    if (isStoreIsolated || storeHydrated) return; // Skip hydration gate when data is provided directly or already hydrated
    // Check if already hydrated (can happen if persist completes synchronously)
    const alreadyHydrated = (useChartStore.persist as any)?.hasHydrated?.();
    if (alreadyHydrated) {
      setStoreHydrated(true);
      return;
    }

    // Listen for hydration completion
    const unsub = (useChartStore.persist as any)?.onFinishHydration?.(() => {
      setStoreHydrated(true);
    });

    // Fallback: if the persist API methods are unavailable, hydrate after a brief delay
    const fallbackTimer = setTimeout(() => {
      if (!storeHydrated) setStoreHydrated(true);
    }, 150);

    return () => {
      unsub?.();
      clearTimeout(fallbackTimer);
    };
  }, []);



  // Slice specific context menu
  const [sliceContextMenu, setSliceContextMenu] = useState<{
    isOpen: boolean;
    x: number;
    y: number;
    datasetIndex: number;
    sliceIndex: number;
    currentColor: string;
    currentBorderColor: string;
    currentValue: number | string;
  }>({
    isOpen: false,
    x: 0,
    y: 0,
    datasetIndex: 0,
    sliceIndex: 0,
    currentColor: '#3b82f6',
    currentBorderColor: '#1d4ed8',
    currentValue: 0
  });

  // Mobile detection — skip in readOnly/isolated mode to avoid unnecessary listeners
  useEffect(() => {
    if (isStoreIsolated) return;
    const check = () => setIsMobile(typeof window !== 'undefined' && window.innerWidth <= 768);
    check();
    console.log('Adding Resize event listener')
    window.addEventListener('resize', check);
    return () => {
      console.log('Removing Resize event listener')
      window.removeEventListener('resize', check);
    }
  }, [isStoreIsolated]);

  // Keep refs in sync with latest values (runs every render but does no real work)
  useEffect(() => {
    actionsRef.current = { updateDataset } as any;

    stateRef.current = { chartData } as any;
  });

  // Register chart ref globally — skip in readOnly/isolated mode to avoid overwriting editor's chart ref
  useEffect(() => {
    if (isStoreIsolated) return;
    setGlobalChartRef(chartRef);
  }, [setGlobalChartRef, isStoreIsolated]);

  // Resize the canvas when DPR (zoom) OR chart dimensions change.
  // Only resize() is called here — update() is intentionally omitted for
  // DPR-only changes because react-chartjs-2 already calls chart.update() when
  // options.devicePixelRatio changes. Calling update() here too would cause a
  // redundant double-update that manifests as vibration when DPR jumps at zoom
  // boundaries (e.g. crossing the Full Dimension threshold).
  // The explicit resize(finalWidth, finalHeight) IS necessary here for DPR changes
  // so the canvas buffer is sized correctly at high zoom levels (e.g. 350%+
  // where DPR reaches 6, requiring a 4800px-wide canvas buffer).
  const cappedDevicePixelRatio = Math.min(4, Math.max(1, Math.ceil(browserDpr * devicePixelRatioMultiplier)));

  useEffect(() => {
    if (chartRef.current) {
      if (useFixedDimensions && finalWidth && finalHeight) {
        chartRef.current.resize(finalWidth, finalHeight);
      } else {
        chartRef.current.resize();
      }
    }
  }, [cappedDevicePixelRatio, useFixedDimensions, finalWidth, finalHeight]); // eslint-disable-line react-hooks/exhaustive-deps

  // Re-render chart content when fixed chart dimensions change.
  // react-chartjs-2 does not detect canvas size changes from width/height props,
  // so an explicit update() is needed after resize() to fill the new canvas.
  // This is separate from the resize effect above so that DPR-only changes
  // (handled by react-chartjs-2 internally) don't get a second update() call.
  useEffect(() => {
    if (chartRef.current) {
      chartRef.current.update();
    }
  }, [finalWidth, finalHeight]);

  // Re-render chart canvas when external web fonts finish downloading into document.fonts
  // Prevents canvas staying locked onto fallback Arial when user selects a Google Font.
  useEffect(() => {
    if (typeof document === 'undefined' || !('fonts' in document)) return;

    const handleFontsDone = () => {
      if (chartRef.current) {
        chartRef.current.update('none');
      }
    };

    document.fonts.addEventListener('loadingdone', handleFontsDone);
    return () => {
      document.fonts.removeEventListener('loadingdone', handleFontsDone);
    };
  }, []);

  // Preload any web fonts configured in chart titles, subtitles, legend, tooltips, axes, gauge, or custom labels
  useEffect(() => {
    const fontsToLoad = [
      (chartConfig?.plugins?.title?.font as any)?.family,
      (chartConfig?.plugins?.subtitle?.font as any)?.family,
      (chartConfig?.plugins?.legend?.labels as any)?.font?.family,
      (chartConfig?.plugins?.tooltip as any)?.titleFont?.family,
      (chartConfig?.plugins?.tooltip as any)?.bodyFont?.family,
      (chartConfig?.scales?.x?.title?.font as any)?.family,
      (chartConfig?.scales?.y?.title?.font as any)?.family,
      (chartConfig?.scales?.y1?.title?.font as any)?.family,
      (chartConfig?.scales?.x?.ticks?.font as any)?.family,
      (chartConfig?.scales?.y?.ticks?.font as any)?.family,
      (chartConfig?.scales?.y1?.ticks?.font as any)?.family,
      (chartConfig?.scales as any)?.r?.pointLabels?.font?.family,
      (chartConfig?.scales as any)?.r?.ticks?.font?.family,
      (chartConfig?.scales as any)?.r?.ticks?.major?.font?.family,
      (chartConfig?.plugins as any)?.gauge?.valueFontFamily,
      (chartConfig?.plugins as any)?.gauge?.minMaxFontFamily,
      (chartConfig?.plugins as any)?.customLabelsConfig?.fontFamily,
    ].filter(Boolean);

    if (fontsToLoad.length > 0) {
      ensureFontsLoaded(fontsToLoad);
    }
  }, [chartConfig]);




  // Get enabled datasets (respect single/grouped mode and legendFilter)
  // In readOnly/isolated mode, skip store filtering and use override data as-is
  const enabledDatasets = isStoreIsolated
    ? chartData.datasets
    : chartMode === 'single'
      ? chartData.datasets.filter((_, i) => i === activeDatasetIndex)
      : chartData.datasets
        .map((ds, i) => (legendFilter.datasets[i] === false ? null : ds))
        .filter((ds): ds is typeof chartData.datasets[number] => ds !== null);

  // Filter datasets based on mode and active group
  // In readOnly/isolated mode, skip mode/group filtering
  const modeFilteredDatasets = isStoreIsolated
    ? enabledDatasets
    : enabledDatasets.filter(dataset => {
        if (dataset.mode) {
          if (dataset.mode !== chartMode) return false;

          // For grouped mode, also filter by active group
          if (chartMode === 'grouped' && dataset.groupId !== activeGroupId) {
            return false;
          }
          return true;
        }
        return true;
      });

  // Slice-level visibility (for pie/doughnut/polarArea) - respect legendFilter
  // In readOnly/isolated mode, all slices are visible
  const isSliceVisible = (index: number): boolean => {
    if (isStoreIsolated) return true;
    return (legendFilter.slices[index] !== false);
  };

  // Find all slice indices that are enabled
  const enabledSliceIndicesSet = new Set<number>();
  modeFilteredDatasets.forEach(ds => {
    (ds.data || []).forEach((_: any, idx: number) => {
      if (isSliceVisible(idx)) {
        enabledSliceIndicesSet.add(idx);
      }
    });
  });
  const enabledSliceIndices = Array.from(enabledSliceIndicesSet).sort((a, b) => a - b);

  // Filter x-axis labels to only include enabled slices
  let filteredLabels: string[] = [];

  // For both single and grouped modes, check for sliceLabels in datasets first
  if (modeFilteredDatasets.length > 0) {
    // Check if any dataset has sliceLabels (prioritize the first one found)
    const datasetWithSliceLabels = modeFilteredDatasets.find(ds =>
      ds.sliceLabels && Array.isArray(ds.sliceLabels)
    );

    if (datasetWithSliceLabels) {
      filteredLabels = enabledSliceIndices.map(idx => String(datasetWithSliceLabels.sliceLabels![idx]));
    } else if (Array.isArray(chartData.labels)) {
      filteredLabels = enabledSliceIndices.map(idx => String(chartData.labels![idx]));
    }
  } else if (Array.isArray(chartData.labels)) {
    filteredLabels = enabledSliceIndices.map(idx => String(chartData.labels![idx]));
  }

  // Filter datasets to only include enabled slices
  const filteredDatasets = modeFilteredDatasets.map(ds => {
    const effectiveDatasetType = (chartMode === 'single' || uniformityMode === 'uniform')
      ? chartType
      : (ds.chartType || chartType || 'bar');

    const filterSlice = (arr: any[] | undefined) => {
      if (!arr) return [];
      return enabledSliceIndices.map(idx => arr?.[idx]);
    };

    let newData = filterSlice(ds.data);
    let newBackgroundColor = Array.isArray(ds.backgroundColor)
      ? filterSlice(ds.backgroundColor)
      : [];
    let newBorderColor = Array.isArray(ds.borderColor)
      ? filterSlice(ds.borderColor)
      : [];
    let newPointImages = ds.pointImages ? filterSlice(ds.pointImages) : [];
    let newPointImageConfig = ds.pointImageConfig ? filterSlice(ds.pointImageConfig) : [];

    if (!showImages) {
      newPointImages = newPointImages.map(() => null);
    }

    let processedDs = {
      ...ds,
      data: newData,
      backgroundColor: newBackgroundColor.length ? newBackgroundColor : ds.backgroundColor,
      borderColor: newBorderColor.length ? newBorderColor : ds.borderColor,
      borderWidth: ds.borderWidth,
      fill: ds.fill,
      pointImages: newPointImages.length ? newPointImages : ds.pointImages,
      pointImageConfig: newPointImageConfig.length ? newPointImageConfig : ds.pointImageConfig,
    };

    // Handle Points Fill
    if (effectiveDatasetType === 'line' || effectiveDatasetType === 'area' || effectiveDatasetType === 'timeline' || effectiveDatasetType === 'radar') {
      if (!fillPoints) {
        processedDs.pointBackgroundColor = 'transparent';
      } else if (!processedDs.pointBackgroundColor) {
        processedDs.pointBackgroundColor = processedDs.backgroundColor;
      }
    }

    if (!fillArea) {

      if (Array.isArray(processedDs.backgroundColor)) {
        processedDs.backgroundColor = processedDs.backgroundColor.map(() => 'transparent');
      } else {
        processedDs.backgroundColor = 'transparent';
      }
      if (effectiveDatasetType === 'line' || effectiveDatasetType === 'area' || effectiveDatasetType === 'timeline' || effectiveDatasetType === 'radar') {
        processedDs.fill = false;
      }
      // 3D pie/doughnut types still behave like pie/doughnut for fill
      if (effectiveDatasetType === 'pie3d' || effectiveDatasetType === 'doughnut3d') {
        // No fill changes needed for pie-based types
      }
    } else {
      // When fillArea is true, ensure area charts have a fill value
      // Only default to 'origin' if fill is not already set to a valid value
      if (effectiveDatasetType === 'area' && (processedDs.fill === undefined || processedDs.fill === false)) {
        processedDs.fill = 'origin';
      }

      // Handle Gradient Fill for Area and Line charts
      const isAreaOrLine = effectiveDatasetType === 'area' || effectiveDatasetType === 'line' || effectiveDatasetType === 'timeline' || chartType === 'area' || chartType === 'line' || chartType === 'timeline';
      if (isAreaOrLine && processedDs.gradientFill) {
        if (!processedDs.fill || processedDs.fill === false) {
          processedDs.fill = 'origin';
        }
        const rawBorderColor = Array.isArray(processedDs.borderColor) ? processedDs.borderColor[0] : processedDs.borderColor;
        const rawBgColor = Array.isArray(processedDs.backgroundColor) ? processedDs.backgroundColor[0] : processedDs.backgroundColor;
        const baseColor = (typeof rawBorderColor === 'string' && rawBorderColor !== 'transparent')
          ? rawBorderColor
          : (typeof rawBgColor === 'string' && rawBgColor !== 'transparent' ? rawBgColor : '#3b82f6');
        const topAlpha = typeof processedDs.gradientTopOpacity === 'number' ? processedDs.gradientTopOpacity : 0.45;
        const bottomAlpha = typeof processedDs.gradientBottomOpacity === 'number' ? processedDs.gradientBottomOpacity : 0.0;

        processedDs.backgroundColor = function(context: any) {
          const chart = context.chart;
          const { ctx, chartArea } = chart;
          if (!chartArea) return null;
          const gradient = ctx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
          gradient.addColorStop(0, fadeColor(baseColor, topAlpha));
          gradient.addColorStop(1, fadeColor(baseColor, bottomAlpha));
          return gradient;
        };
      }
    }

    if (!showBorder) {
      if (Array.isArray(processedDs.borderColor)) {
        processedDs.borderColor = processedDs.borderColor.map(() => 'transparent');
      } else {
        processedDs.borderColor = 'transparent';
      }
      processedDs.borderWidth = 0;
    }

    return processedDs;
  });

  // Always ensure datasets have valid Chart.js types
  let filteredDatasetsPatched: any[] = [...filteredDatasets];

  filteredDatasetsPatched = filteredDatasetsPatched.map((ds, i) => {
    // In single mode, use global chartType; in grouped mixed mode, use dataset-specific type
    const datasetType = (chartMode === 'single' || uniformityMode === 'uniform')
      ? chartType
      : (ds.chartType || chartType || 'bar');
    const validType = datasetType === 'stackedBar' || datasetType === 'horizontalBar' || datasetType === 'horizontalBar3d' ? 'bar' :
      (datasetType === 'area' || datasetType === 'timeline' ? 'line' :
        (datasetType === 'pie3d' ? 'pie' :
          (datasetType === 'doughnut3d' ? 'doughnut' :
            (datasetType === 'bar3d' ? 'bar' :
              (datasetType === 'gauge' ? 'doughnut' :
                (datasetType === 'funnel' ? 'bar' :
                  (datasetType === 'waterfall' ? 'bar' : datasetType)))))));

    // In Chart.js, datasets with a LOWER `order` value are rendered last (appearing on top).
    // To ensure line-like/point-like datasets draw on top of bar-like datasets,
    // we add a base offset to the bar-like datasets so they have a higher order (appearing behind).
    const isLineOrPoint = ['line', 'area', 'timeline', 'radar', 'scatter', 'bubble'].includes(datasetType as string);
    const orderOffset = isLineOrPoint ? 0 : 100;
    const defaultOrder = i + orderOffset;

    let patched = { 
      ...ds, 
      type: validType,
      order: ds.order !== undefined && ds.order !== null ? ds.order : defaultOrder
    };
    if (chartType === 'funnel') {
      const coneShape = (chartConfig.plugins as any)?.funnel?.coneShape || 'box';
      const defaultSpacing = coneShape === 'sharp' ? 1.0 : 0.8;
      patched.categoryPercentage = (chartConfig.plugins as any)?.funnel?.spacing ?? defaultSpacing;
      patched.barPercentage = 1.0;
    }
    if (chartType === 'waterfall') {
      const wfConfig = (chartConfig.plugins as any)?.waterfall || {};
      const positiveColor = wfConfig.positiveColor || '#10b981';
      const positiveBorderColor = wfConfig.positiveBorderColor || darkenColor(positiveColor, 20);

      const negativeColor = wfConfig.negativeColor || '#ef4444';
      const negativeBorderColor = wfConfig.negativeBorderColor || darkenColor(negativeColor, 20);

      const startColor = wfConfig.startColor || wfConfig.totalColor || '#3b82f6';
      const startBorderColor = wfConfig.startBorderColor || wfConfig.totalBorderColor || darkenColor(startColor, 20);

      const endColor = wfConfig.endColor || wfConfig.totalColor || '#3b82f6';
      const endBorderColor = wfConfig.endBorderColor || wfConfig.totalBorderColor || darkenColor(endColor, 20);

      const subtotalColor = wfConfig.subtotalColor || wfConfig.totalColor || '#3b82f6';
      const subtotalBorderColor = wfConfig.subtotalBorderColor || wfConfig.totalBorderColor || darkenColor(subtotalColor, 20);

      const showTotal = wfConfig.showTotal !== false;
      const totalLabel = wfConfig.totalLabel || 'Total';
      const treatFirstAsTotal = wfConfig.treatFirstAsTotal !== false;
      const lastLabelStr = Array.isArray(chartData.labels) ? String(chartData.labels[chartData.labels.length - 1] || '').toLowerCase() : '';
      const isLastLabelTotalKeyword = ['total', 'net', 'ending', 'final', 'balance'].some(k => lastLabelStr.includes(k));
      const autoTreatLastAsTotal = wfConfig.treatLastAsTotal === true || (wfConfig.treatLastAsTotal !== false && isLastLabelTotalKeyword);
      const showVirtualTotal = wfConfig.showTotal !== false && !autoTreatLastAsTotal;

      const totalIndicesSet = new Set<number>();
      if (wfConfig.totalIndices && typeof wfConfig.totalIndices === 'string') {
        wfConfig.totalIndices.split(',').forEach((s: string) => {
          const idx = parseInt(s.trim(), 10);
          if (!isNaN(idx)) {
            totalIndicesSet.add(idx);
          }
        });
      }

      let cumulative = 0;
      const originalData = Array.isArray(ds.data) ? ds.data : [];
      const transformedData: [number, number][] = [];
      const bgColors: string[] = [];
      const borderColors: string[] = [];

      originalData.forEach((val: any, idx: number) => {
        const numVal = typeof val === 'number' ? val : 0;
        const labelStr = Array.isArray(chartData.labels) ? String(chartData.labels[idx] || '').toLowerCase() : '';
        const isSubtotalKeyword = labelStr.includes('subtotal') || labelStr.includes('sub-total') || labelStr.includes('gross profit') || labelStr.includes('ebitda');

        let isTotal = false;
        if (treatFirstAsTotal && idx === 0) {
          isTotal = true;
        } else if (autoTreatLastAsTotal && idx === originalData.length - 1) {
          isTotal = true;
        } else if (totalIndicesSet.has(idx) || isSubtotalKeyword) {
          isTotal = true;
        }

        let start = 0;
        let end = 0;
        let color = positiveColor;
        let borderCol = positiveBorderColor;

        if (isTotal) {
          if (idx === 0) {
            start = 0;
            end = numVal;
            cumulative = numVal;
            color = startColor;
            borderCol = startBorderColor;
          } else if (autoTreatLastAsTotal && idx === originalData.length - 1) {
            start = 0;
            end = numVal !== 0 ? numVal : cumulative;
            color = endColor;
            borderCol = endBorderColor;
          } else {
            start = 0;
            end = cumulative;
            color = subtotalColor;
            borderCol = subtotalBorderColor;
          }
        } else {
          start = cumulative;
          end = cumulative + numVal;
          cumulative = end;
          if (numVal >= 0) {
            color = positiveColor;
            borderCol = positiveBorderColor;
          } else {
            color = negativeColor;
            borderCol = negativeBorderColor;
          }
        }

        transformedData.push([start, end]);
        bgColors.push(color);
        borderColors.push(borderCol);
      });

      if (showVirtualTotal) {
        transformedData.push([0, cumulative]);
        bgColors.push(endColor);
        borderColors.push(endBorderColor);
        if (i === 0) {
          filteredLabels.push(totalLabel);
        }
      }

      patched.data = transformedData as any;
      patched.backgroundColor = bgColors;
      patched.borderColor = borderColors;
      patched.borderWidth = ds.borderWidth ?? 1;
      patched.borderSkipped = ds.borderSkipped !== undefined ? ds.borderSkipped : false;
    }
    if (
      chartConfig.hoverFadeEffect !== false &&
      chartMode === 'grouped' && hoveredDatasetIndex !== null
    ) {
      if (i !== hoveredDatasetIndex) {
        patched = {
          ...patched,
          backgroundColor: Array.isArray(patched.backgroundColor)
            ? patched.backgroundColor.map((c: any) => fadeColor(c))
            : fadeColor(patched.backgroundColor),
          borderColor: Array.isArray(patched.borderColor)
            ? patched.borderColor.map((c: any) => fadeColor(c))
            : fadeColor(patched.borderColor),
          pointBackgroundColor: Array.isArray((patched as any).pointBackgroundColor)
            ? (patched as any).pointBackgroundColor.map((c: any) => fadeColor(c))
            : fadeColor((patched as any).pointBackgroundColor),
          pointBorderColor: Array.isArray((patched as any).pointBorderColor)
            ? (patched as any).pointBorderColor.map((c: any) => fadeColor(c))
            : fadeColor((patched as any).pointBorderColor),
          fill: false,
        };
      }
    }
    return patched;
  });

  // Build custom labels config for the current chart
  const globalCustomLabelsConfig = ((chartConfig.plugins as any)?.customLabelsConfig) || {};

  // Helper function to format numbers based on customLabelsConfig
  // Smart auto-detect decimal places based on value magnitude and precision
  // When user hasn't explicitly set decimals, intelligently preserve precision
  const getSmartDecimals = (value: number, explicitDecimals?: number): number => {
    if (explicitDecimals !== undefined && explicitDecimals !== null) return explicitDecimals;
    const absVal = Math.abs(value);
    // Detect the value's own decimal precision (e.g. 2.78 has 2 decimals)
    const valueStr = String(value);
    const dotIndex = valueStr.indexOf('.');
    const valuePrecision = dotIndex >= 0 ? valueStr.length - dotIndex - 1 : 0;
    if (absVal < 10) return Math.min(valuePrecision, 2);       // 2.78 → "2.78"
    if (absVal < 1000) return Math.min(valuePrecision, 1);     // 156.3 → "156.3"
    return 0;                                                   // 10000.8 → "10001"
  };

  const formatLabelValue = (rawValue: any, config: any): string => {
    let numValue: number | null = null;

    // Extract numeric value
    if (typeof rawValue === 'number') {
      numValue = rawValue;
    } else if (Array.isArray(rawValue) && rawValue.length === 2 && typeof rawValue[0] === 'number' && typeof rawValue[1] === 'number') {
      numValue = rawValue[1] - rawValue[0];
    } else if (rawValue && typeof rawValue === 'object' && 'y' in rawValue && typeof rawValue.y === 'number') {
      numValue = rawValue.y;
    }

    if (numValue === null || isNaN(numValue)) {
      return String(rawValue);
    }

    const val = numValue;

    // Determine sign prefix (placed BEFORE any prefix/currency symbol!)
    let signPrefix = '';
    if (val > 0 && config.showPlusSign) {
      signPrefix = '+';
    } else if (val < 0 && config.showNegativeSign !== false) {
      signPrefix = '-';
    }

    // Work with absolute magnitude for formatting numbers
    const absVal = Math.abs(val);

    // Apply decimal places
    const decimals = getSmartDecimals(absVal, config.decimals);
    let formatted = absVal.toFixed(decimals);

    // Apply thousands separator
    const thousandsSep = config.thousandsSeparator ?? ',';
    const decimalSep = config.decimalSeparator ?? '.';

    if (thousandsSep) {
      const parts = formatted.split('.');
      parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, thousandsSep);
      formatted = parts.join(decimalSep !== '.' ? decimalSep : '.');
    } else if (decimalSep !== '.') {
      formatted = formatted.replace('.', decimalSep);
    }

    // Apply abbreviation for large numbers
    if (config.abbreviateLargeNumbers && absVal >= 1000) {
      let abbrev = '';
      let divisor = 1;

      if (absVal >= 1e12) { abbrev = 'T'; divisor = 1e12; }
      else if (absVal >= 1e9) { abbrev = 'B'; divisor = 1e9; }
      else if (absVal >= 1e6) { abbrev = 'M'; divisor = 1e6; }
      else if (absVal >= 1e3) { abbrev = 'K'; divisor = 1e3; }

      formatted = (absVal / divisor).toFixed(decimals > 0 ? Math.min(decimals, 2) : 1) + abbrev;
    }

    // Apply number format
    const numberFormat = config.numberFormat || 'default';
    let currencySymbol = '';
    switch (numberFormat) {
      case 'currency':
        currencySymbol = config.currencySymbol || '$';
        break;
      case 'percent':
        formatted = formatted + '%';
        break;
      case 'scientific':
        formatted = val.toExponential(decimals);
        break;
      case 'compact':
        if (!config.abbreviateLargeNumbers) {
          if (absVal >= 1e9) formatted = (absVal / 1e9).toFixed(1) + 'B';
          else if (absVal >= 1e6) formatted = (absVal / 1e6).toFixed(1) + 'M';
          else if (absVal >= 1e3) formatted = (absVal / 1e3).toFixed(1) + 'K';
        }
        break;
    }

    const prefix = config.prefix || '';
    const suffix = config.suffix || '';

    // Standard assembly: sign BEFORE prefix & currency symbol!
    return signPrefix + prefix + currencySymbol + formatted + suffix;
  };

  const UNSAFE_CALLBACK_TOKENS = /\b(window|document|globalThis|self|top|parent|frames|fetch|XMLHttpRequest|WebSocket|Worker|EventSource|navigator|location|history|localStorage|sessionStorage|indexedDB|caches|cookie|eval|Function|constructor|__proto__|prototype|import|require|process|alert|prompt|confirm)\b/;

  const isSafeUserCallback = (code: string): boolean => {
    if (isStoreIsolated) return false;
    if (!code || code.length > 2000) return false;
    return !UNSAFE_CALLBACK_TOKENS.test(code);
  };

  // Apply custom formatter function if provided
  const applyCustomFormatter = (text: string, value: any, config: any): string => {
    if (config.customFormatter && typeof config.customFormatter === 'string' && config.customFormatter.trim()) {
      if (!isSafeUserCallback(config.customFormatter)) return text;
      try {
        // Create a safe function from the string
        const formatterFn = new Function('value', 'text', `
          "use strict";
          try {
            ${config.customFormatter}
            return text;
          } catch(e) {
            return text;
          }
        `);
        const result = formatterFn(value, text);
        if (typeof result === 'string') return result;
      } catch (e) {
        console.warn('Custom formatter error:', e);
      }
    }
    return text;
  };

  // Apply conditional formatting if provided
  const applyConditionalFormatting = (text: string, value: any, config: any): {
    text: string;
    color?: string;
    fontSize?: number;
    fontWeight?: string;
    backgroundColor?: string;
    borderColor?: string;
  } => {
    if (config.conditionalFormatting && typeof config.conditionalFormatting === 'string' && config.conditionalFormatting.trim()) {
      if (!isSafeUserCallback(config.conditionalFormatting)) return { text };
      try {
        const condFn = new Function('value', 'text', `
          "use strict";
          try {
            ${config.conditionalFormatting}
            return { text: text };
          } catch(e) {
            return { text: text };
          }
        `);
        const result = condFn(typeof value === 'number' ? value : (value?.y ?? 0), text);
        if (result && typeof result === 'object') {
          return {
            text: result.text || text,
            color: result.color,
            fontSize: result.fontSize,
            fontWeight: result.fontWeight,
            backgroundColor: result.backgroundColor,
            borderColor: result.borderColor
          };
        }
        if (typeof result === 'string') {
          return { text: result };
        }
      } catch (e) {
        console.warn('Conditional formatting error:', e);
      }
    }
    return { text };
  };

  const customLabels = useMemo(() => {
    // For timeline series, custom data labels are disabled to preserve performance and legibility
    if (chartType === 'timeline') return [];

    return filteredDatasetsPatched.map((ds, datasetIdx) => {
    let baseConfig = { ...globalCustomLabelsConfig, ...(ds.customLabelsConfig || {}) };
    return ds.data.map((value: any, filteredPointIdx: number) => {
      const wfConfig = (chartConfig.plugins as any)?.waterfall || {};
      const showTotal = wfConfig.showTotal !== false;
      const isVirtualTotalBar = chartType === 'waterfall' && showTotal && filteredPointIdx === ds.data.length - 1;

      // Map filtered index back to original index
      let originalPointIdx = enabledSliceIndices[filteredPointIdx];
      if (isVirtualTotalBar) {
        originalPointIdx = enabledSliceIndices.length;
      }

      // Merge per-slice label overrides if they exist (highest priority)
      const sliceOverride = !isVirtualTotalBar ? ds.sliceLabelOverrides?.[originalPointIdx] : undefined;
      const customLabelsConfig = sliceOverride
        ? { ...baseConfig, ...sliceOverride }
        : baseConfig;

      // If this slice is hidden by legend, also hide its label
      if (!isVirtualTotalBar && (originalPointIdx === undefined || !isSliceVisible(originalPointIdx))) {
        return { text: '' };
      }
      if (customLabelsConfig.display !== true) return { text: '' };

      let text = '';
      let usedFormatLabelValue = false;

      if (isVirtualTotalBar) {
        if (customLabelsConfig.labelContent === 'label') {
          text = wfConfig.totalLabel || 'Total';
        } else if (customLabelsConfig.labelContent === 'index') {
          text = String(filteredPointIdx + 1);
        } else if (customLabelsConfig.labelContent === 'dataset') {
          text = ds.label ?? 'Total';
        } else {
          // Default: format the value
          text = formatLabelValue(value, customLabelsConfig);
          usedFormatLabelValue = true;
        }
      } else if (customLabelsConfig.labelContent === 'label') {
        // For both single and grouped modes, use sliceLabels from the dataset if available
        const originalDs = modeFilteredDatasets[datasetIdx];
        if (originalDs?.sliceLabels && Array.isArray(originalDs.sliceLabels)) {
          text = String(originalDs.sliceLabels[originalPointIdx] ?? value);
        } else {
          text = String(chartData.labels?.[originalPointIdx] ?? value);
        }
      } else if (customLabelsConfig.labelContent === 'percentage') {
        const total = ds.data.reduce((a: number, b: any) => {
          if (typeof b === 'number') return a + b;
          if (b && typeof b === 'object' && 'y' in b && typeof b.y === 'number') return a + b.y;
          return a;
        }, 0);
        let val = 0;
        if (typeof value === 'number') val = value;
        else if (value && typeof value === 'object' && 'y' in value && typeof value.y === 'number') val = value.y;
        const pct = (val / total) * 100;
        let signPrefix = '';
        if (val > 0 && customLabelsConfig.showPlusSign) signPrefix = '+';
        else if (val < 0 && customLabelsConfig.showNegativeSign !== false) signPrefix = '-';
        text = signPrefix + (customLabelsConfig.prefix || '') + Math.abs(pct).toFixed(customLabelsConfig.decimals ?? 1) + '%' + (customLabelsConfig.suffix || '');
        usedFormatLabelValue = true;
      } else if (customLabelsConfig.labelContent === 'index') {
        text = String(originalPointIdx + 1);
      } else if (customLabelsConfig.labelContent === 'dataset') {
        text = ds.label ?? String(value);
      } else {
        // Default: format the value
        text = formatLabelValue(value, customLabelsConfig);
        usedFormatLabelValue = true;
      }

      // Apply custom formatter
      text = applyCustomFormatter(text, value, customLabelsConfig);

      // Apply conditional formatting
      const condResult = applyConditionalFormatting(text, value, customLabelsConfig);
      text = condResult.text;
      const conditionalColor = condResult.color;
      const conditionalFontSize = condResult.fontSize;
      const conditionalFontWeight = condResult.fontWeight;
      const conditionalBgColor = condResult.backgroundColor;
      const conditionalBorderColor = condResult.borderColor;

      // Apply prefix and suffix only if formatLabelValue did not already apply them
      if (!usedFormatLabelValue) {
        if (customLabelsConfig.prefix) text = customLabelsConfig.prefix + text;
        if (customLabelsConfig.suffix) text = text + customLabelsConfig.suffix;
      }

      // Build dynamic font string with conditional overrides
      const fontSize = conditionalFontSize || customLabelsConfig.fontSize || 14;
      const fontWeight = conditionalFontWeight || customLabelsConfig.fontWeight || 'bold';
      const fontFamily = customLabelsConfig.fontFamily || 'Arial';
      const fontStyle = customLabelsConfig.fontStyle || 'normal';
      text = applyTextTransform(text, customLabelsConfig.textTransform);

      let color = conditionalColor || customLabelsConfig.color || '#222';
      let backgroundColor = conditionalBgColor || (customLabelsConfig.shape === 'none' ? undefined : (customLabelsConfig.backgroundColor || '#fff'));
      let borderColor = conditionalBorderColor || (customLabelsConfig.shape === 'none' ? undefined : (customLabelsConfig.borderColor || '#333'));

      if (
        chartConfig.hoverFadeEffect !== false &&
        chartMode === 'grouped' && hoveredDatasetIndex !== null && datasetIdx !== hoveredDatasetIndex
      ) {
        color = 'rgba(0,0,0,0.08)';
        backgroundColor = 'rgba(0,0,0,0.04)';
        borderColor = 'rgba(0,0,0,0.04)';
      }

      let finalAnchor = customLabelsConfig.anchor || 'center';
      let finalAlign = customLabelsConfig.align || 'center';

      return {
        text,
        anchor: finalAnchor,
        shape: customLabelsConfig.shape || 'none',
        align: finalAlign,
        color,
        backgroundColor,
        borderColor,
        borderWidth: customLabelsConfig.shape === 'none' ? 0 : (customLabelsConfig.borderWidth ?? 2),
        borderRadius: customLabelsConfig.shape === 'none' ? 0 : (customLabelsConfig.borderRadius ?? 6),
        padding: customLabelsConfig.shape === 'none' ? 0 : (customLabelsConfig.padding ?? 6),
        font: buildCanvasFont({ style: fontStyle, weight: fontWeight, size: fontSize, family: fontFamily }),
        underline: Boolean(customLabelsConfig.underline),
        strikethrough: Boolean(customLabelsConfig.strikethrough),
        letterSpacing: typeof customLabelsConfig.letterSpacing === 'number' ? customLabelsConfig.letterSpacing : undefined,
        callout: customLabelsConfig.anchor === 'callout',
        calloutColor: customLabelsConfig.calloutColor || '#333',
        draggable: customLabelsConfig.anchor === 'callout',
        arrowLine: customLabelsConfig.arrowLine !== false,
        arrowHead: customLabelsConfig.arrowHead !== false,
        arrowColor: customLabelsConfig.arrowColor || customLabelsConfig.calloutColor || '#333',
        calloutOffset: customLabelsConfig.calloutOffset || 48,
        arrowEndGap: customLabelsConfig.arrowEndGap ?? 8,
      };
    })
  });
  }, [
    chartType,
    filteredDatasetsPatched,
    globalCustomLabelsConfig,
    chartConfig,
    enabledSliceIndices,
    isSliceVisible,
    modeFilteredDatasets,
    activeDatasetIndex
  ]);

  // Determine chart type for Chart.js
  let chartTypeForChart: string = (chartType === 'area' || chartType === 'timeline') ? 'line' :
    (chartType === 'stackedBar' ? 'bar' :
      (chartType === 'horizontalBar' ? 'bar' :
        (chartType === 'pie3d' ? 'pie' :
          (chartType === 'doughnut3d' ? 'doughnut' :
            (chartType === 'bar3d' ? 'bar' :
              (chartType === 'horizontalBar3d' ? 'bar' :
                (chartType === 'gauge' ? 'doughnut' :
                  (chartType === 'funnel' ? 'bar' :
                    (chartType === 'waterfall' ? 'bar' : chartType)))))))));

  // In single mode, ALWAYS use the global chart type (user expects to change the whole chart)
  // In grouped mode with uniform, also use global chart type
  // In grouped mode with mixed, use dataset-specific chart types (handled by patching datasets)
  if (chartMode === 'single') {
    // Single mode: use global chartType (already set above)
    // Do NOT override from dataset's chartType here
  } else {
    // Grouped mode
    if (uniformityMode === 'uniform') {
      chartTypeForChart = (chartType === 'area' || chartType === 'timeline') ? 'line' :
        (chartType === 'stackedBar' ? 'bar' :
          (chartType === 'horizontalBar' ? 'bar' :
            (chartType === 'pie3d' ? 'pie' :
              (chartType === 'doughnut3d' ? 'doughnut' :
                (chartType === 'bar3d' ? 'bar' :
                  (chartType === 'horizontalBar3d' ? 'bar' :
                    (chartType === 'gauge' ? 'doughnut' :
                      (chartType === 'funnel' ? 'bar' :
                        (chartType === 'waterfall' ? 'bar' : chartType)))))))));
    } else {
      // Mixed mode: the chart type is 'bar' as base, but each dataset has its own type
      chartTypeForChart = 'bar';
    }
  }

  // Ensure safe scales and determine if secondary Y-axis (y1) is genuinely active
  const isPlainObject = (v: any) => v && typeof v === 'object' && !Array.isArray(v);
  const safeScalesSrc = (chartConfig as any)?.scales;
  const safeScales = isPlainObject(safeScalesSrc) ? safeScalesSrc : {};

  // Secondary Y-axis requires:
  // 1. At least 2 visible datasets (single-dataset charts cannot have a secondary axis)
  // 2. At least one dataset explicitly assigned to y1
  // 3. scales.y1.display is not false
  const visibleDatasets = filteredDatasetsPatched.filter((ds: any) => !ds.hidden);
  const canHaveRightAxis = visibleDatasets.length >= 2;
  const hasRightAxisDataset = canHaveRightAxis && visibleDatasets.some((ds: any) => ds?.yAxisID === 'y1');
  const showRightAxis = hasRightAxisDataset && safeScales?.y1?.display !== false;

  // Sanitize datasets: If secondary Right Y-axis is NOT active, ensure NO dataset passes yAxisID: 'y1' to Chart.js.
  // Otherwise, Chart.js will auto-generate an unwanted second Y scale on the left edge!
  const sanitizedDatasetsForChart = showRightAxis
    ? filteredDatasetsPatched
    : filteredDatasetsPatched.map((ds: any) => {
        if (ds?.yAxisID === 'y1') {
          const clean = { ...ds };
          delete clean.yAxisID;
          return clean;
        }
        return ds;
      });

  // Robust timestamp parser for Timeline Series chart
  const timelineTimestamps = useMemo(() => {
    if (chartType !== 'timeline') return [];
    const count = filteredLabels.length || sanitizedDatasetsForChart[0]?.data?.length || 0;
    const now = Date.now();
    const dayMs = 86400000;

    return Array.from({ length: count }, (_, idx) => {
      const rawLabel = filteredLabels[idx];

      // 1. If rawLabel is a numeric timestamp
      if (typeof rawLabel === 'number' && !isNaN(rawLabel)) {
        if (rawLabel > 100000000 && rawLabel < 10000000000) return rawLabel * 1000;
        if (rawLabel >= 10000000000) return rawLabel;
      }

      if (typeof rawLabel === 'string' && rawLabel.trim().length > 0) {
        const trimmed = rawLabel.trim();

        // 2. Try ISO or native Date.parse
        const native = Date.parse(trimmed);
        if (!isNaN(native) && native > 0) return native;

        // 3. Try DD/MM/YYYY or DD-MM-YYYY or MM/DD/YYYY
        const dmy = trimmed.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$/);
        if (dmy) {
          const p1 = parseInt(dmy[1], 10);
          const p2 = parseInt(dmy[2], 10);
          const yr = parseInt(dmy[3], 10);
          if (p1 > 12) {
            const d = new Date(yr, p2 - 1, p1).getTime();
            if (!isNaN(d)) return d;
          } else {
            const d = new Date(yr, p1 - 1, p2).getTime();
            if (!isNaN(d)) return d;
          }
        }

        // 4. Try Month Names (e.g. "January", "Feb 2024", "Jan")
        const monthMatch = trimmed.match(/^(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s+(\d{4}))?$/i);
        if (monthMatch) {
          const yr = monthMatch[2] ? parseInt(monthMatch[2], 10) : new Date().getFullYear();
          const parsedM = Date.parse(`${monthMatch[1]} 1, ${yr}`);
          if (!isNaN(parsedM)) return parsedM;
        }
      }

      // 5. Fallback for non-date labels ("Slice 1", "Point 1", etc.): sequential daily points ending today
      return now - (Math.max(1, count) - 1 - idx) * dayMs;
    });
  }, [chartType, filteredLabels, sanitizedDatasetsForChart]);

  // Fine-tune dataset point display for dense Timeline Series charts
  const timelineTunedDatasets = chartType === 'timeline'
    ? sanitizedDatasetsForChart.map((ds: any) => {
        const points = (ds.data || []).map((pt: any, idx: number) => {
          let yVal: number;
          if (typeof pt === 'number') {
            yVal = isNaN(pt) ? 0 : pt;
          } else if (typeof pt === 'object' && pt !== null && pt.y !== undefined) {
            yVal = Number(pt.y) || 0;
          } else {
            yVal = Number(pt) || 0;
          }

          let xTs: number;
          if (typeof pt === 'object' && pt !== null && pt.x !== undefined) {
            const parsedX = typeof pt.x === 'number' ? pt.x : Date.parse(pt.x);
            xTs = !isNaN(parsedX) && parsedX > 0 ? parsedX : (timelineTimestamps[idx] ?? Date.now());
          } else {
            xTs = timelineTimestamps[idx] ?? Date.now();
          }

          return { x: xTs, y: yVal };
        });

        return {
          ...ds,
          data: points,
          pointRadius: ds.pointRadius !== undefined ? ds.pointRadius : 0,
          pointHoverRadius: ds.pointHoverRadius !== undefined ? ds.pointHoverRadius : 5,
          pointHitRadius: ds.pointHitRadius !== undefined ? ds.pointHitRadius : 8,
          tension: ds.tension !== undefined ? ds.tension : 0.15,
          borderWidth: ds.borderWidth !== undefined ? ds.borderWidth : 2,
        };
      })
    : sanitizedDatasetsForChart;

  // Build the chart data for Chart.js
  const chartDataForChart = {
    ...chartData,
    labels: chartType === 'timeline' && timelineTimestamps.length > 0
      ? timelineTimestamps.map(t => new Date(t).toISOString())
      : filteredLabels,
    datasets: timelineTunedDatasets,
  };

  // Compute time bounds for Timeline Series range filtering (1D, 5D, 1M, 6M, YTD, 1Y, 5Y, Max)
  const timelineBounds = useMemo(() => {
    if (chartType !== 'timeline' || timelineRange === 'Max') return null;
    const timestamps = timelineTimestamps.filter((t: number) => !isNaN(t) && t > 0);
    if (timestamps.length === 0) return null;

    const maxTs = Math.max(...timestamps);
    const maxDateObj = new Date(maxTs);
    let minTs: number;

    switch (timelineRange) {
      case '1D':
        minTs = maxTs - 1 * 24 * 60 * 60 * 1000;
        break;
      case '5D':
        minTs = maxTs - 5 * 24 * 60 * 60 * 1000;
        break;
      case '1M':
        minTs = maxTs - 30 * 24 * 60 * 60 * 1000;
        break;
      case '6M':
        minTs = maxTs - 182 * 24 * 60 * 60 * 1000;
        break;
      case 'YTD':
        minTs = new Date(maxDateObj.getFullYear(), 0, 1).getTime();
        break;
      case '1Y':
        minTs = maxTs - 365 * 24 * 60 * 60 * 1000;
        break;
      case '5Y':
        minTs = maxTs - 5 * 365 * 24 * 60 * 60 * 1000;
        break;
      default:
        return null;
    }

    return {
      min: minTs,
      max: maxTs
    };
  }, [chartType, timelineRange, timelineTimestamps]);

  // Compute financial ticker metrics for the active timeframe
  const timelineStats = useMemo(() => {
    if (chartType !== 'timeline') return null;
    const rawData = timelineTunedDatasets?.[0]?.data;
    if (!rawData || rawData.length === 0) return null;

    let startVal: number | null = null;
    let endVal: number | null = null;

    if (!timelineBounds) {
      for (let i = 0; i < rawData.length; i++) {
        const pt = rawData[i];
        const val = typeof pt === 'number' ? pt : (typeof pt === 'object' && pt?.y !== undefined ? Number(pt.y) : NaN);
        if (!isNaN(val)) {
          if (startVal === null) startVal = val;
          endVal = val;
        }
      }
    } else {
      for (let i = 0; i < rawData.length; i++) {
        const pt = rawData[i];
        const ts = typeof pt === 'object' && pt?.x !== undefined ? Number(pt.x) : (timelineTimestamps[i] ?? 0);
        const val = typeof pt === 'number' ? pt : (typeof pt === 'object' && pt?.y !== undefined ? Number(pt.y) : NaN);
        if (!isNaN(val) && !isNaN(ts) && ts > 0) {
          if (ts >= timelineBounds.min && ts <= timelineBounds.max) {
            if (startVal === null) startVal = val;
            endVal = val;
          }
        }
      }
    }

    if (startVal === null || endVal === null) return null;

    const diff = endVal - startVal;
    const pct = startVal !== 0 ? (diff / startVal) * 100 : 0;
    const isPositive = diff >= 0;

    return {
      startVal,
      endVal,
      diff,
      pct,
      isPositive,
      prefix: chartConfig?.scales?.y?.ticks?.prefix ?? '$',
    };
  }, [chartType, timelineBounds, timelineTunedDatasets, timelineTimestamps, chartConfig?.scales?.y?.ticks?.prefix]);

  // Final safety check to ensure chartTypeForChart is valid after all overrides
  if (chartTypeForChart === 'stackedBar' || chartTypeForChart === 'horizontalBar') {
    chartTypeForChart = 'bar';
  } else if (chartTypeForChart === 'area' || chartTypeForChart === 'timeline') {
    chartTypeForChart = 'line';
  } else if (chartTypeForChart === 'pie3d') {
    chartTypeForChart = 'pie';
  } else if (chartTypeForChart === 'doughnut3d') {
    chartTypeForChart = 'doughnut';
  } else if (chartTypeForChart === 'bar3d' || chartTypeForChart === 'horizontalBar3d') {
    chartTypeForChart = 'bar';
  } else if (chartTypeForChart === 'gauge') {
    chartTypeForChart = 'doughnut';
  } else if (chartTypeForChart === 'funnel' || chartTypeForChart === 'waterfall') {
    chartTypeForChart = 'bar';
  }

  // Handle background settings
  const getBackgroundLayers = () => {
    const background = (chartConfig as any)?.background || { type: 'color', color: '#ffffff' };
    const bgZIndex = isInsideTemplateOrFormat ? 2 : 0;
    if (background.type === "image" && background.imageUrl) {
      const opacity = typeof background.opacity === 'number' ? background.opacity : 100;
      const showBaseColor = background.imageWhiteBase !== false;
      const baseColor = background.imageBaseColor || '#ffffff';
      return (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: bgZIndex,
            backgroundColor: showBaseColor ? baseColor : 'transparent',
            overflow: 'hidden',
            pointerEvents: 'none',
          }}
        >
          <div
            style={{
              position: 'absolute',
              inset: 0,
              backgroundImage: `url(${background.imageUrl})`,
              backgroundSize: background.imageFit === 'fill' ? '100% 100%' :
                background.imageFit === 'contain' ? 'contain' : 'cover',
              backgroundPosition: 'center',
              backgroundRepeat: 'no-repeat',
              objectFit: background.imageFit || 'cover',
              opacity: opacity / 100,
              pointerEvents: 'none',
              filter: background.blur ? `blur(${background.blur}px)` : 'none',
            }}
          />
        </div>
      );
    }
    if (background.type === "gradient") {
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
      return (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: bgZIndex,
            backgroundImage: gradient,
            opacity: opacity / 100,
            pointerEvents: 'none',
          }}
        />
      );
    }
    if (background.type === "color" || background.type === undefined) {
      const color = background.color || "#ffffff";
      const opacity = typeof background.opacity === 'number' ? background.opacity : 100;
      let bgStyleColor = color;
      if (opacity < 100) {
        let clean = color.replace('#', '');
        if (clean.length === 3) clean = clean.split('').map((c: string) => c + c).join('');
        if (clean.length === 6) {
          const r = parseInt(clean.substring(0, 2), 16) || 0;
          const g = parseInt(clean.substring(2, 4), 16) || 0;
          const b = parseInt(clean.substring(4, 6), 16) || 0;
          bgStyleColor = `rgba(${r}, ${g}, ${b}, ${opacity / 100})`;
        } else {
          bgStyleColor = `${color}${Math.round(opacity * 2.55).toString(16).padStart(2, '0')}`;
        }
      }
      return (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: bgZIndex,
            backgroundColor: bgStyleColor,
            pointerEvents: 'none',
          }}
        />
      );
    }
    if (background.type === "transparent") {
      return null;
    }
    return null;
  };

  // layout variables are declared at the top of the component to be accessible by hooks

  // Compute tooltip background color with opacity
  const tooltipBgColor = (chartConfig.plugins as any)?.tooltip?.backgroundColor || '#000000';
  const tooltipBgOpacity = ((chartConfig as any)?.plugins?.tooltip?.backgroundOpacity ?? 80) / 100;
  const tooltipBackgroundWithOpacity = fadeColor(tooltipBgColor, tooltipBgOpacity);

  // Build stacked bar config if needed
  const stackedBarConfig = chartType === 'stackedBar' ? {
    ...chartConfig,
    scales: {
      ...chartConfig.scales,
      x: { ...((chartConfig.scales && chartConfig.scales.x) || {}), stacked: true },
      y: { ...((chartConfig.scales && chartConfig.scales.y) || {}), stacked: true },
    },
  } : chartConfig;

  // Do NOT attach Cartesian scales for circular charts like pie/doughnut
  // But radar and polarArea DO need radial scales (r scale)
  const isCircularType = (chartTypeForChart === 'pie' || chartTypeForChart === 'doughnut' || chartTypeForChart === 'radar' || chartTypeForChart === 'polarArea') || chartType === 'gauge';
  const isRadialType = (chartTypeForChart === 'radar' || chartTypeForChart === 'polarArea');
  const optionsScales = isCircularType ? undefined : ({
    x: { ...(safeScales?.x || {}) },
    y: chartType === 'funnel' ? { ...(safeScales?.y || {}), type: 'category' } : { ...(safeScales?.y || {}) },
    ...(showRightAxis ? {
      y1: {
        beginAtZero: safeScales?.y1?.beginAtZero !== undefined ? safeScales.y1.beginAtZero : (safeScales?.y?.beginAtZero ?? true),
        grid: {
          drawOnChartArea: false,
          ...(safeScales?.y1?.grid || {}),
        },
        ...(safeScales?.y1 || {}),
        position: (safeScales?.y1?.position && safeScales?.y1?.position !== 'left') ? safeScales?.y1?.position : 'right',
      }
    } : {})
  } as any);
  // For radial chart types (radar, polarArea), extract ONLY the 'r' scale
  // This prevents leftover x/y scales from Cartesian charts from appearing
  const radialOnlyScales = isRadialType && safeScales?.r ? { r: safeScales.r } : {};
  // Determine if any dataset (or the chart) requests horizontal orientation
  const needsHorizontal = chartType === 'horizontalBar' || chartType === 'horizontalBar3d' || chartType === 'funnel' ||
    filteredDatasetsPatched.some((ds: any) =>
      (ds?.chartType || chartType) === 'horizontalBar' ||
      (ds?.chartType || chartType) === 'horizontalBar3d' ||
      (ds?.chartType || chartType) === 'funnel'
    );

  const dataCountForFonts = filteredLabels.length || chartData.datasets?.[0]?.data?.length || 8;

  // Build baseOptions first
  const baseOptions = {
    ...(chartConfig as any),
    plugins: {
      ...((chartConfig as any)?.plugins || {}),
      waterfall: {
        enabled: chartType === 'waterfall',
        showConnectors: true,
        ...((chartConfig as any)?.plugins?.waterfall || {}),
      },
    },
    indexAxis: needsHorizontal ? 'y' : ((chartConfig as any)?.indexAxis || 'x'),
    // Explicitly override scales: for pie/doughnut, force empty object to avoid axes
    // For radar/polarArea, use ONLY the r scale configuration (not x/y from previous chart types)
    scales: isRadialType ? radialOnlyScales : (isCircularType ? {} : (optionsScales ?? {})),
  } as any;
  let appliedOptions = baseOptions;

  // Suppress animations during initial render to prevent flickering on page load/navigation.
  // After hydration, Chart.js's first render should appear instantly without animation.
  // We track that the very first render with data has happened, then enable animations.
  if (!storeHydrated || initialRenderRef.current) {
    if (storeHydrated && modeFilteredDatasets.length > 0) {
      // Store is hydrated and we have data — this is the first real render.
      // Allow it through with no animation, then mark initial render done.
      initialRenderRef.current = false;
    }
    appliedOptions = {
      ...appliedOptions,
      animation: false,
      transitions: {
        active: { animation: { duration: 0 } }
      }
    };
  }

  // ── Custom Grace Calculation ──
  // Chart.js's native `grace` percentage behaves inconsistently (its range computation
  // doesn't always match user expectations). We replace it with a manual `suggestedMax`
  // calculation so that e.g. grace=100% on max=20 reliably produces axis max=40.
  const computeGraceSuggestedMax = (scaleConfig: any, scaleKey: 'y' | 'y1' = 'y'): number | undefined => {
    // If the axis has an explicit max set by the user, honor that instead of suggestedMax
    if (scaleConfig?.max !== undefined && scaleConfig?.max !== null && scaleConfig?.max !== '') {
      return undefined;
    }

    const graceRaw = scaleConfig?.grace;
    if (graceRaw === undefined || graceRaw === null || graceRaw === 0 || graceRaw === '0%') return undefined;

    // Compute actual data max from visible datasets belonging specifically to this scaleKey
    let dataMax = -Infinity;
    let dataMin = Infinity;
    for (const ds of sanitizedDatasetsForChart) {
      if (!ds.data || ds.hidden) continue;
      const dsAxis = ds.yAxisID === 'y1' ? 'y1' : 'y';
      // In dual-axis mode, only inspect datasets assigned to this axis
      if (showRightAxis && dsAxis !== scaleKey) continue;
      for (const v of ds.data) {
        let num: number | undefined = undefined;
        if (typeof v === 'number') {
          num = v;
        } else if (Array.isArray(v)) {
          num = typeof v[1] === 'number' ? v[1] : (typeof v[0] === 'number' ? v[0] : undefined);
        } else if (v && typeof v === 'object') {
          num = typeof v.y === 'number' ? v.y : undefined;
        }
        if (typeof num === 'number' && isFinite(num)) {
          if (num > dataMax) dataMax = num;
          if (num < dataMin) dataMin = num;
        }
      }
    }
    if (!isFinite(dataMax)) return undefined;

    const isPercent = typeof graceRaw === 'string' && graceRaw.endsWith('%');
    if (isPercent) {
      const pct = parseFloat(graceRaw) || 0;
      // User expectation: if max=20, 100% grace → axis max = 20 + 20 = 40
      return dataMax + (dataMax * pct / 100);
    } else if (typeof graceRaw === 'number') {
      return dataMax + graceRaw;
    }
    return undefined;
  };


  // Check if any slice value is below zero
  const hasNegativeValues = filteredDatasetsPatched.some((ds: any) => 
    Array.isArray(ds.data) && ds.data.some((val: any) => {
      if (typeof val === 'number') return val < 0;
      if (Array.isArray(val)) {
        return val[0] < 0 || val[1] < 0;
      }
      if (val && typeof val === 'object') {
        return (typeof val.y === 'number' && val.y < 0) || (typeof val.x === 'number' && val.x < 0);
      }
      return false;
    })
  );

  // Compute Zero Line Highlight plugin config
  // Determines which axis is the "value" axis and whether highlighting is active
  const zeroLineAxis = needsHorizontal ? 'x' : 'y';
  const zeroLineValueScale = needsHorizontal ? (optionsScales?.x || {}) : (optionsScales?.y || {});
  const highlightZeroLine = zeroLineValueScale.highlightZeroLine === true ||
    (zeroLineValueScale.highlightZeroLine === undefined && hasNegativeValues);
  const zeroLineHighlightConfig = {
    enabled: highlightZeroLine && !isCircularType && !isRadialType,
    axis: zeroLineAxis,
    color: zeroLineValueScale.zeroLineColor || '#1e293b',
    lineWidth: 2.5,
  };

  if (chartType === 'stackedBar') {
    const xBase = { ...(optionsScales?.x || {}) };
    const yBase = { ...(optionsScales?.y || {}) };
    const y1Base = optionsScales?.y1 ? { ...(optionsScales.y1) } : undefined;
    const sugMax = computeGraceSuggestedMax(yBase, 'y');
    const sugMaxY1 = y1Base
      ? computeGraceSuggestedMax(
          { ...y1Base, grace: y1Base.grace !== undefined ? y1Base.grace : yBase.grace },
          'y1'
        )
      : undefined;
    // Strip native grace to prevent double-application
    delete yBase.grace;
    if (y1Base) delete y1Base.grace;

    appliedOptions = {
      ...baseOptions,
      scales: {
        x: {
          ...xBase,
          stacked: true,
          grid: {
            ...(xBase.grid || {}),
            borderDash: xBase.grid?.borderDash || xBase.border?.dash || [],
            borderDashOffset: xBase.grid?.borderDashOffset ?? xBase.border?.dashOffset ?? 0,
            drawOnChartArea: xBase.grid?.drawOnChartArea !== false,
          }
        },
        y: {
          ...yBase,
          stacked: true,
          ...(sugMax !== undefined ? { suggestedMax: sugMax } : {}),
          grid: {
            ...(yBase.grid || {}),
            borderDash: yBase.grid?.borderDash || yBase.border?.dash || [],
            borderDashOffset: yBase.grid?.borderDashOffset ?? yBase.border?.dashOffset ?? 0,
            drawOnChartArea: yBase.grid?.drawOnChartArea !== false,
          },
        },
        ...(y1Base ? {
          y1: {
            ...y1Base,
            position: (y1Base.position && y1Base.position !== 'left') ? y1Base.position : 'right',
            ...(sugMaxY1 !== undefined ? { suggestedMax: sugMaxY1 } : {}),
            grid: {
              ...(y1Base.grid || {}),
              borderDash: y1Base.grid?.borderDash || y1Base.border?.dash || [],
              borderDashOffset: y1Base.grid?.borderDashOffset ?? y1Base.border?.dashOffset ?? 0,
              drawOnChartArea: y1Base.grid?.drawOnChartArea ?? false,
            },
            ticks: {
              ...(y1Base.ticks || {}),
            }
          }
        } : {})
      },
    };
  } else if (!isCircularType && !isRadialType) {
    const xBase = { ...(optionsScales?.x || {}) };
    const yBase = { ...(optionsScales?.y || {}) };
    const y1Base = optionsScales?.y1 ? { ...(optionsScales.y1) } : undefined;
    const sugMax = computeGraceSuggestedMax(yBase, 'y');
    const sugMaxY1 = y1Base
      ? computeGraceSuggestedMax(
          { ...y1Base, grace: y1Base.grace !== undefined ? y1Base.grace : yBase.grace },
          'y1'
        )
      : undefined;
    // Strip native grace to prevent double-application
    delete yBase.grace;
    if (y1Base) delete y1Base.grace;

    // For other Cartesian charts, explicit stacked: false
    appliedOptions = {
      ...baseOptions,
      scales: {
        x: {
          ...xBase,
          stacked: false,
          grid: {
            ...(xBase.grid || {}),
            borderDash: xBase.grid?.borderDash || xBase.border?.dash || [],
            borderDashOffset: xBase.grid?.borderDashOffset ?? xBase.border?.dashOffset ?? 0,
            drawOnChartArea: xBase.grid?.drawOnChartArea !== false,
          }
        },
        y: {
          ...yBase,
          stacked: false,
          ...(sugMax !== undefined ? { suggestedMax: sugMax } : {}),
          grid: {
            ...(yBase.grid || {}),
            borderDash: yBase.grid?.borderDash || yBase.border?.dash || [],
            borderDashOffset: yBase.grid?.borderDashOffset ?? yBase.border?.dashOffset ?? 0,
            drawOnChartArea: yBase.grid?.drawOnChartArea !== false,
          },
          ticks: {
            ...(yBase.ticks || {}),
          }
        },
        ...(y1Base ? {
          y1: {
            ...y1Base,
            position: (y1Base.position && y1Base.position !== 'left') ? y1Base.position : 'right',
            ...(sugMaxY1 !== undefined ? { suggestedMax: sugMaxY1 } : {}),
            grid: {
              ...(y1Base.grid || {}),
              borderDash: y1Base.grid?.borderDash || y1Base.border?.dash || [],
              borderDashOffset: y1Base.grid?.borderDashOffset ?? y1Base.border?.dashOffset ?? 0,
              drawOnChartArea: y1Base.grid?.drawOnChartArea ?? false,
            },
            ticks: {
              ...(y1Base.ticks || {}),
            }
          }
        } : {})
      },
    };
  }

  // HELPER: Recursively parse stringified functions in the options
  const parseCallbacks = (obj: any): any => {
    if (!obj) return obj;
    if (typeof obj === 'string') {
      // Check if string looks like a function definition
      const trimmed = obj.trim();
      if (trimmed.startsWith('function') || trimmed.startsWith('(') || trimmed.includes('=>')) {
        try {
          // Identify if it's a function declaration or expression
          // Basic handling for "function(val) { ... }" pattern which is common from AI
          if (trimmed.startsWith('function')) {
            if (!isSafeUserCallback(trimmed)) {
              return undefined;
            }
            return new Function('"use strict"; return (' + trimmed + ')')();
          }
        } catch (e) {
          console.warn('Failed to parse callback string:', trimmed, e);
          return obj; // Return original string if parsing fails
        }
      }
      return obj;
    }

    if (Array.isArray(obj)) {
      return obj.map(item => parseCallbacks(item));
    }

    if (typeof obj === 'object') {
      const newObj: any = {};
      for (const key in obj) {
        if (Object.prototype.hasOwnProperty.call(obj, key)) {
          newObj[key] = parseCallbacks(obj[key]);
        }
      }
      return newObj;
    }

    return obj;
  };

  // ── Intelligent Font Scaling ────────────────────────────────────────────────
  // Applied LAST to the fully-assembled options object (after stackedBar / Cartesian
  // overrides) so no properties or scales: setups can wipe out our font sizes.
  // - Reads existing explicit sizes from the assembled options and scales proportionally.
  // - Falls back to calibrated baseline sizes if no explicit size is set.
  // - Always writes explicit values so Chart.js global 12px default never wins.
  appliedOptions = applyFontScaling(appliedOptions, {
    width:     finalWidth  || parsedChartWidth  || 800,
    height:    finalHeight || parsedChartHeight || 600,
    dataCount: dataCountForFonts,
    chartType,
  });

  // Apply the parsing to the options
  appliedOptions = parseCallbacks(appliedOptions);

  // ── Universal Scale Tick Prefix & Suffix and Formatting ─────────────────────
  if (appliedOptions.scales && typeof appliedOptions.scales === 'object') {
    Object.keys(appliedOptions.scales).forEach((axisKey) => {
      const scale = appliedOptions.scales[axisKey];
      if (!scale || typeof scale !== 'object') return;

      // Sanitize scale.ticks.padding if it's an object { top, bottom }
      if (scale.ticks && typeof scale.ticks.padding === 'object' && scale.ticks.padding !== null) {
        const rawPad = scale.ticks.padding as any;
        const padTop = Number(rawPad.top) || 0;
        const padBottom = Number(rawPad.bottom) || 0;
        scale.ticks = {
          ...scale.ticks,
          _customPadding: { top: padTop, bottom: padBottom },
          padding: padTop,
        };
      }

      // Bridge Chart.js v2-style ticks.major.{color,font,fontStyle} into v4 scriptable options
      if (scale.ticks?.major?.enabled) {
        const majorCfg = scale.ticks.major;
        const majorColor = majorCfg.color;
        const legacyFontStyle = majorCfg.fontStyle;
        const majorFont: Record<string, any> = {
          ...(majorCfg.font && typeof majorCfg.font === 'object' ? majorCfg.font : {}),
        };
        if (legacyFontStyle === 'italic' && !majorFont.style) {
          majorFont.style = 'italic';
        } else if (legacyFontStyle === 'bold' && !majorFont.weight) {
          majorFont.weight = 'bold';
        }
        const hasMajorFont = Object.values(majorFont).some((v) => v !== undefined && v !== '');

        if (majorColor) {
          const baseColor = scale.ticks.color;
          scale.ticks = {
            ...scale.ticks,
            color: (ctx: any) => {
              if (ctx?.tick?.major) {
                return majorColor;
              }
              return typeof baseColor === 'function' ? baseColor(ctx) : (baseColor ?? ChartJS.defaults.color);
            },
          };
        }

        if (hasMajorFont) {
          const baseFont = scale.ticks.font;
          scale.ticks = {
            ...scale.ticks,
            font: (ctx: any) => {
              const resolvedBase = typeof baseFont === 'function' ? baseFont(ctx) : (baseFont || {});
              if (ctx?.tick?.major) {
                return {
                  ...(resolvedBase || {}),
                  ...majorFont,
                };
              }
              return resolvedBase;
            },
          };
        }
      }

      const prefix = typeof scale.ticks?.prefix === 'string' ? scale.ticks.prefix : '';
      const suffix = typeof scale.ticks?.suffix === 'string' ? scale.ticks.suffix : '';
      const hasPrefixOrSuffix = Boolean(prefix || suffix);
      const originalCallback = scale.ticks?.callback;
      const isValueAxis = (needsHorizontal ? axisKey === 'x' : (axisKey === 'y' || axisKey === 'y1' || axisKey === 'r')) || scale.type === 'linear' || scale.type === 'logarithmic' || scale.type === 'radialLinear';

      if (hasPrefixOrSuffix || isValueAxis) {
        scale.ticks = {
          ...(scale.ticks || {}),
          callback: function (this: any, value: any, index: number, ticks: any[]) {
            let label: any;

            if (typeof originalCallback === 'function') {
              label = originalCallback.call(this, value, index, ticks);
            } else if (this && this.type === 'category') {
              label = this.getLabelForValue ? this.getLabelForValue(value) : value;
            } else if (typeof value === 'number') {
              const numFormat = scale.ticks?.numberFormat;
              if (numFormat && (numFormat.preset && numFormat.preset !== 'none' || numFormat.compact)) {
                label = formatNumberWithConfig(value, numFormat);
              } else {
                const decimals = getSmartDecimals(value);
                label = value.toFixed(decimals);
              }
            } else if (this && typeof this.getLabelForValue === 'function') {
              label = this.getLabelForValue(value);
            } else {
              label = value;
            }

            if (label !== undefined && label !== null && hasPrefixOrSuffix) {
              if (Array.isArray(label)) {
                return label.map((l: any, i: number) => {
                  const p = i === 0 ? prefix : '';
                  const s = i === label.length - 1 ? suffix : '';
                  return `${p}${l}${s}`;
                });
              }
              return `${prefix}${label}${suffix}`;
            }

            return label;
          },
        };
      }
    });
  }

  // ── Scale Threshold / Goal Lines Mapping ─────────────────────────────────────
  if (appliedOptions.scales && typeof appliedOptions.scales === 'object') {
    const existingAnnotations = { ...((appliedOptions.plugins as any)?.annotation?.annotations || {}) };
    let hasAnnotations = Object.keys(existingAnnotations).length > 0;

    ['x', 'y', 'y1'].forEach((scaleKey) => {
      const scaleObj = (appliedOptions.scales as any)?.[scaleKey];
      const th = scaleObj?.threshold;
      if (th && th.enabled && th.value !== undefined && th.value !== null && th.value !== '') {
        const numVal = Number(th.value);
        if (!isNaN(numVal)) {
          hasAnnotations = true;
          const dash = th.style === 'solid' ? [] : th.style === 'dotted' ? [2, 4] : [6, 6];
          const isYScale = scaleKey.startsWith('y');

          // Ensure scale limits expand to include the threshold line so it is always fully visible
          if (scaleObj) {
            if (scaleObj.suggestedMax === undefined || scaleObj.suggestedMax < numVal) {
              scaleObj.suggestedMax = Math.ceil(numVal * 1.05);
            }
            if (numVal < 0 && (scaleObj.suggestedMin === undefined || scaleObj.suggestedMin > numVal)) {
              scaleObj.suggestedMin = Math.floor(numVal * 1.05);
            }
          }

          existingAnnotations[`threshold_${scaleKey}`] = {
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
              font: {
                size: 10,
                weight: 'bold',
              },
              padding: { top: 3, bottom: 3, left: 6, right: 6 },
              borderRadius: 4,
            },
          };
        }
      }
    });

    if (hasAnnotations) {
      appliedOptions = {
        ...appliedOptions,
        plugins: {
          ...appliedOptions.plugins,
          annotation: {
            ...((appliedOptions.plugins as any)?.annotation || {}),
            annotations: existingAnnotations,
          },
        },
      };
    }
  }

  // In readOnly mode (tile preview), force-disable tooltips, animations, and responsive
  // (responsive: false because CSS transform: scale() causes ResizeObserver to report
  // the visual/post-transform size, not the layout size, making Chart.js render at the wrong size)
  if (readOnly) {
    appliedOptions = {
      ...appliedOptions,
      animation: false,
      responsive: false,
      plugins: {
        ...appliedOptions.plugins,
        tooltip: { ...(appliedOptions.plugins?.tooltip || {}), enabled: false },
      },
    };
  }

  // Context menu handlers
  const handleNativeContextMenu = (event: MouseEvent) => {

    if (!chartRef.current) return;

    let elements = chartRef.current.getElementsAtEventForMode(event, 'nearest', { intersect: true }, false);

    if (!elements || elements.length === 0) {
      elements = chartRef.current.getElementsAtEventForMode(event, 'point', { intersect: true }, false);
    }
    if (!elements || elements.length === 0) {
      // In some chart types (Pie/Doughnut), complex arc math or 3D plugins can make 
      // the immediate contextmenu event coordinates fail intersection tests. 
      // However, hovering reliably populates ChartJS's active elements array right before click.
      const active = chartRef.current.getActiveElements();
      if (active && active.length > 0) {
        elements = active;
      }
    }

    if (elements && elements.length > 0) {
      event.preventDefault();
      event.stopPropagation();

      const element = elements[0];
      
      // Resolve global dataset index
      let globalDatasetIndex = element.datasetIndex;
      if (modeFilteredDatasets && modeFilteredDatasets[element.datasetIndex]) {
        const originalDataset = modeFilteredDatasets[element.datasetIndex];
        const foundIndex = stateRef.current.chartData.datasets.indexOf(originalDataset);
        if (foundIndex !== -1) {
          globalDatasetIndex = foundIndex;
        }
      }

      // Resolve global slice index
      let globalSliceIndex = element.index;
      if (enabledSliceIndices && enabledSliceIndices[element.index] !== undefined) {
        globalSliceIndex = enabledSliceIndices[element.index];
      }

      const dataset = stateRef.current.chartData.datasets[globalDatasetIndex];

      let currentColor = '#3b82f6';
      if (dataset && Array.isArray(dataset.backgroundColor) && dataset.backgroundColor[globalSliceIndex]) {
        currentColor = dataset.backgroundColor[globalSliceIndex];
      } else if (dataset && dataset.backgroundColor && typeof dataset.backgroundColor === 'string') {
        currentColor = dataset.backgroundColor;
      }

      let currentBorderColor = '#1d4ed8';
      if (dataset && Array.isArray(dataset.borderColor) && dataset.borderColor[globalSliceIndex]) {
        currentBorderColor = dataset.borderColor[globalSliceIndex];
      } else if (dataset && dataset.borderColor && typeof dataset.borderColor === 'string') {
        currentBorderColor = dataset.borderColor;
      }

      let sliceValue: any = dataset.data ? dataset.data[globalSliceIndex] : 0;
      if (Array.isArray(sliceValue) && sliceValue.length === 2 && typeof sliceValue[0] === 'number' && typeof sliceValue[1] === 'number') {
        sliceValue = sliceValue[1] - sliceValue[0];
      } else if (sliceValue !== null && typeof sliceValue === 'object' && 'y' in sliceValue) {
        sliceValue = sliceValue.y;
      }

      setSliceContextMenu({
        isOpen: true,
        x: event.clientX,
        y: event.clientY,
        datasetIndex: globalDatasetIndex,
        sliceIndex: globalSliceIndex,
        currentColor,
        currentBorderColor,
        currentValue: sliceValue ?? 0
      });
    }
  };



  // Function to load sample data based on current mode
  const loadSampleGroupedData = () => {
    // Set editor mode to chart when loading sample data
    useTemplateStore.getState().setEditorMode('chart');

    // Use the active group ID for the sample data
    const targetGroupId = activeGroupId;

    // Sample labels for grouped data
    const sampleLabels = ['January', 'February', 'March', 'April', 'May', 'June'];

    // Sample datasets to add to the active group
    const sampleDatasets = [
      {
        label: 'Dataset A',
        data: [15, 25, 18, 30, 22, 28],
        backgroundColor: 'rgba(59, 130, 246, 0.8)', // Blue
        borderColor: 'rgba(29, 78, 216, 1)',
        borderWidth: 2,
        tension: 0.3,
        pointImages: [null, null, null, null, null, null],
        pointImageConfig: [
          { type: 'circle', size: 20, position: 'center', arrow: false, borderWidth: 3, borderColor: '#ffffff', fillSlice: true, fillBar: true, imageFit: 'contain' },
          { type: 'circle', size: 20, position: 'center', arrow: false, borderWidth: 3, borderColor: '#ffffff', fillSlice: true, fillBar: true, imageFit: 'contain' },
          { type: 'circle', size: 20, position: 'center', arrow: false, borderWidth: 3, borderColor: '#ffffff', fillSlice: true, fillBar: true, imageFit: 'contain' },
          { type: 'circle', size: 20, position: 'center', arrow: false, borderWidth: 3, borderColor: '#ffffff', fillSlice: true, fillBar: true, imageFit: 'contain' },
          { type: 'circle', size: 20, position: 'center', arrow: false, borderWidth: 3, borderColor: '#ffffff', fillSlice: true, fillBar: true, imageFit: 'contain' },
          { type: 'circle', size: 20, position: 'center', arrow: false, borderWidth: 3, borderColor: '#ffffff', fillSlice: true, fillBar: true, imageFit: 'contain' },
        ],
        mode: 'grouped' as const,
        groupId: targetGroupId,
        sliceLabels: sampleLabels,
        chartType: 'bar' as const,
      },
      {
        label: 'Dataset B',
        data: [20, 30, 25, 35, 28, 32],
        backgroundColor: 'rgba(16, 185, 129, 0.8)', // Emerald green
        borderColor: 'rgba(5, 150, 105, 1)',
        borderWidth: 2,
        tension: 0.3,
        pointImages: [null, null, null, null, null, null],
        pointImageConfig: [
          { type: 'circle', size: 20, position: 'center', arrow: false, borderWidth: 3, borderColor: '#ffffff', fillSlice: true, fillBar: true, imageFit: 'contain' },
          { type: 'circle', size: 20, position: 'center', arrow: false, borderWidth: 3, borderColor: '#ffffff', fillSlice: true, fillBar: true, imageFit: 'contain' },
          { type: 'circle', size: 20, position: 'center', arrow: false, borderWidth: 3, borderColor: '#ffffff', fillSlice: true, fillBar: true, imageFit: 'contain' },
          { type: 'circle', size: 20, position: 'center', arrow: false, borderWidth: 3, borderColor: '#ffffff', fillSlice: true, fillBar: true, imageFit: 'contain' },
          { type: 'circle', size: 20, position: 'center', arrow: false, borderWidth: 3, borderColor: '#ffffff', fillSlice: true, fillBar: true, imageFit: 'contain' },
          { type: 'circle', size: 20, position: 'center', arrow: false, borderWidth: 3, borderColor: '#ffffff', fillSlice: true, fillBar: true, imageFit: 'contain' },
        ],
        mode: 'grouped' as const,
        groupId: targetGroupId,
        sliceLabels: sampleLabels,
        chartType: 'bar' as const,
      },
    ];

    // Update labels if the current chart has no labels
    const store = useChartStore.getState();
    if (!store.chartData.labels || store.chartData.labels.length === 0) {
      store.updateLabels(sampleLabels);
    }

    // Add sample datasets directly to the current group by updating store state.
    // We avoid setFullChart because it creates a new temporary group for grouped datasets.
    const mergedLabels = store.chartData.labels && store.chartData.labels.length > 0
      ? store.chartData.labels : sampleLabels;
    const mergedDatasets = [...store.chartData.datasets, ...sampleDatasets];

    // Use Zustand's setState directly to append datasets without group creation side-effects
    useChartStore.setState({
      chartType: 'bar',
      chartData: {
        ...store.chartData,
        labels: mergedLabels,
        datasets: mergedDatasets,
      },
      groupedModeData: {
        ...store.chartData,
        labels: mergedLabels,
        datasets: mergedDatasets,
      },
      hasJSON: true
    });

    // Update the group's category to 'categorical' since we're loading bar charts
    updateGroup(targetGroupId, { category: 'categorical', baseChartType: 'bar' });

    // Mark as having JSON data
    store.setHasJSON(true);
  };

  const loadSampleSingleData = () => {
    // Set editor mode to chart when loading sample data
    useTemplateStore.getState().setEditorMode('chart');

    // Sample single mode data
    const singleData = {
      labels: ['January', 'February', 'March', 'April', 'May', 'June'],
      datasets: [{
        label: 'Sample Dataset',
        data: [12, 19, 3, 5, 2, 3],
        backgroundColor: [
          'rgba(54, 162, 235, 0.8)',
          'rgba(255, 99, 132, 0.8)',
          'rgba(75, 192, 192, 0.8)',
          'rgba(255, 206, 86, 0.8)',
          'rgba(153, 102, 255, 0.8)',
          'rgba(255, 159, 64, 0.8)',
        ],
        borderColor: [
          'rgba(54, 162, 235, 1)',
          'rgba(255, 99, 132, 1)',
          'rgba(75, 192, 192, 1)',
          'rgba(255, 206, 86, 1)',
          'rgba(153, 102, 255, 1)',
          'rgba(255, 159, 64, 1)',
        ],
        borderWidth: 2,
        tension: 0.3,
        pointImages: [null, null, null, null, null, null],
        pointImageConfig: [
          { type: 'circle', size: 20, position: 'center', arrow: false, borderWidth: 3, borderColor: '#ffffff', fillSlice: true, fillBar: true, imageFit: 'contain' },
          { type: 'circle', size: 20, position: 'center', arrow: false, borderWidth: 3, borderColor: '#ffffff', fillSlice: true, fillBar: true, imageFit: 'contain' },
          { type: 'circle', size: 20, position: 'center', arrow: false, borderWidth: 3, borderColor: '#ffffff', fillSlice: true, fillBar: true, imageFit: 'contain' },
          { type: 'circle', size: 20, position: 'center', arrow: false, borderWidth: 3, borderColor: '#ffffff', fillSlice: true, fillBar: true, imageFit: 'contain' },
          { type: 'circle', size: 20, position: 'center', arrow: false, borderWidth: 3, borderColor: '#ffffff', fillSlice: true, fillBar: true, imageFit: 'contain' },
          { type: 'circle', size: 20, position: 'center', arrow: false, borderWidth: 3, borderColor: '#ffffff', fillSlice: true, fillBar: true, imageFit: 'contain' },
        ],
        mode: 'single' as const,
        sliceLabels: ['January', 'February', 'March', 'April', 'May', 'June'],
        chartType: 'bar' as const,
      }]
    };

    // Update the chart with single mode sample data
    useChartStore.getState().setFullChart({
      chartType: chartType as any,
      chartData: singleData,
      chartConfig: chartConfig
    });

    // Mark as having JSON data
    useChartStore.getState().setHasJSON(true);
  };

  // Get chart border styles
  const chartBorderStyles: React.CSSProperties = {};
  if (chartConfig.borderWidth && chartConfig.borderWidth > 0) {
    chartBorderStyles.border = `${chartConfig.borderWidth}px solid ${chartConfig.borderColor || '#000000'}`;
    chartBorderStyles.borderRadius = `${(chartConfig as any).chartBorderRadius || 0}px`;
    chartBorderStyles.boxSizing = 'border-box';
    if ((chartConfig as any).chartBorderRadius) {
      chartBorderStyles.overflow = 'hidden';
    }
  }

  // Hydration gate: Don't render the chart until the store has finished hydrating.
  // This prevents the visible double-render where the chart first appears empty/default
  // then re-renders with hydrated localStorage data.
  if (!storeHydrated) {
    return (
      <div className="p-0 h-full w-full" />
    );
  }

  const handleBehindChartShapeMouseDown = (e: React.MouseEvent) => {
    if (isStoreIsolated || readOnly || isInsideTemplateOrFormat || e.button !== 0) return;
    const decState = useDecorationStore.getState();
    if (decState.drawingMode) return;
    const behindShapes = decState.shapes.filter(
      (s) => s.visible && !s.locked && getShapeLayer(s) === 'behind-chart'
    );
    if (behindShapes.length === 0) return;
    const chart = chartRef.current;
    if (!chart?.canvas) return;
    try {
      const elements = chart.getElementsAtEventForMode(
        e.nativeEvent,
        'nearest',
        { intersect: true },
        true
      );
      if (elements && elements.length > 0) return;
    } catch {
      // Proceed to hit-test if Chart.js hit detection fails
    }
    const rect = chart.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const logicalW = chart.width || rect.width;
    const logicalH = chart.height || rect.height;
    const px = ((e.clientX - rect.left) / rect.width) * logicalW;
    const py = ((e.clientY - rect.top) / rect.height) * logicalH;

    const sorted = [...behindShapes].sort((a, b) => b.zIndex - a.zIndex);
    for (const s of sorted) {
      let bx = s.x;
      let by = s.y;
      let bw = s.width;
      let bh = s.height;
      if (s.points && s.points.length >= 2) {
        const xs = s.points.map((p) => p.x);
        const ys = s.points.map((p) => p.y);
        const minX = Math.min(...xs);
        const minY = Math.min(...ys);
        const maxX = Math.max(...xs);
        const maxY = Math.max(...ys);
        const PAD = 12;
        bw = Math.max(maxX - minX, PAD * 2);
        bh = Math.max(maxY - minY, PAD * 2);
        bx = minX - (bw === PAD * 2 ? PAD - (maxX - minX) / 2 : 0);
        by = minY - (bh === PAD * 2 ? PAD - (maxY - minY) / 2 : 0);
      }
      let tx = px;
      let ty = py;
      if (s.rotation) {
        const cx = bx + bw / 2;
        const cy = by + bh / 2;
        const rad = (-s.rotation * Math.PI) / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        const dx = px - cx;
        const dy = py - cy;
        tx = cx + dx * cos - dy * sin;
        ty = cy + dx * sin + dy * cos;
      }
      if (tx >= bx && tx <= bx + bw && ty >= by && ty <= by + bh) {
        decState.setSelectedShapeId(s.id);
        e.stopPropagation();
        return;
      }
    }
  };

  return (
    <div className="p-0 h-full w-full">
      {modeFilteredDatasets.length > 0 ? (
        <div
          className={`h-full w-full ${isResponsive ? '' : 'flex items-start justify-center'} relative`}
          style={{
            ...(!isMobile && !isStoreIsolated && isResponsive && !readOnly ? { minHeight: 300, minWidth: 400, height: '100%', width: '100%' } : { height: '100%', width: '100%' }),
            ...chartBorderStyles,
            ...(readOnly ? { pointerEvents: 'none' as const } : {})
          }}
        >
          {getBackgroundLayers()}
          <div
            style={{
              position: isResponsive ? 'absolute' : 'relative',
              width: '100%',
              height: '100%',
              top: isResponsive ? 0 : 'auto',
              left: isResponsive ? 0 : 'auto',
              right: isResponsive ? 0 : 'auto',
              bottom: isResponsive ? 0 : 'auto',
              background: 'transparent',
              display: isResponsive ? 'block' : 'flex',
              alignItems: isResponsive ? 'stretch' : 'center',
              justifyContent: isResponsive ? 'stretch' : 'center',
              maxWidth: '100%',
              maxHeight: '100%',
            }}
            onMouseDown={handleBehindChartShapeMouseDown}
            onMouseLeave={() => !isStoreIsolated && setHoveredDatasetIndex(null)}
            onContextMenu={(e) => !isStoreIsolated && handleNativeContextMenu(e.nativeEvent as MouseEvent)}
          >
            
              <div
                style={{
                  width: (chartConfig.manualDimensions && !isInsideTemplateOrFormat) 
                    ? `${chartWidth}px` 
                    : (responsiveWidth ? `${responsiveWidth}px` : '100%'),
                  height: (chartConfig.manualDimensions && !isInsideTemplateOrFormat) 
                    ? `${chartHeight}px` 
                    : (responsiveHeight ? `${responsiveHeight}px` : '100%'),
                  position: 'relative',
                  minHeight: isResponsive ? '100%' : 'auto',
                  minWidth: isResponsive ? '100%' : 'auto'
                }}
              >
                {/* Timeline Series Financial Header & Range Selector Bar */}
                {chartType === 'timeline' && (
                  <div className="absolute top-2 left-3 right-3 z-20 flex items-center justify-between pointer-events-none gap-2 flex-wrap">
                    {/* Live Financial Metric Ticker */}
                    {chartConfig?.plugins?.timelineRangeSelector?.showStats !== false && timelineStats && (
                      <div className="flex items-baseline gap-2 bg-white/90 dark:bg-slate-900/90 backdrop-blur-xs px-2.5 py-1 rounded-lg border border-slate-200/80 dark:border-slate-800 shadow-2xs pointer-events-auto">
                        <span className="text-sm md:text-base font-bold text-slate-900 dark:text-white font-mono tracking-tight">
                          {timelineStats.prefix}{timelineStats.endVal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </span>
                        <span className={`text-[11px] md:text-xs font-semibold font-mono flex items-center ${timelineStats.isPositive ? 'text-emerald-600' : 'text-red-500'}`}>
                          {timelineStats.isPositive ? '▲ +' : '▼ '}
                          {timelineStats.prefix}{Math.abs(timelineStats.diff).toFixed(2)} ({timelineStats.pct >= 0 ? '+' : ''}{timelineStats.pct.toFixed(2)}%)
                        </span>
                      </div>
                    )}

                    {/* Range Selector Bar */}
                    {chartConfig?.plugins?.timelineRangeSelector?.enabled !== false && (
                      <div className="ml-auto flex items-center gap-0.5 bg-white/90 dark:bg-slate-900/90 backdrop-blur-xs p-1 rounded-lg border border-slate-200/80 dark:border-slate-800 shadow-2xs pointer-events-auto">
                        {(['1D', '5D', '1M', '6M', 'YTD', '1Y', '5Y', 'Max'] as const).map((range) => (
                          <button
                            key={range}
                            type="button"
                            onClick={() => {
                              setTimelineRange(range);
                              if (isStoreIsolated) return;
                              const currentConfig = useChartStore.getState().chartConfig;
                              useChartStore.getState().updateChartConfig({
                                ...currentConfig,
                                plugins: {
                                  ...currentConfig.plugins,
                                  timelineRangeSelector: {
                                    ...(currentConfig.plugins as any)?.timelineRangeSelector,
                                    selectedRange: range,
                                  }
                                } as any
                              });
                            }}
                            className={`px-2 py-0.5 text-[11px] font-semibold rounded transition-all cursor-pointer ${
                              timelineRange === range
                                ? 'bg-blue-600 text-white shadow-xs'
                                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                            }`}
                          >
                            {range}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <ChartErrorBoundary resetKey={`${chartTypeForChart}-${sanitizedDatasetsForChart?.length}-${chartDataForChart?.labels?.length}`}>
                  <Chart
                  key={`${chartTypeForChart}-${useFixedDimensions ? 'fixed-zoom' : (isResponsive ? 'responsive' : 'fixed')}-${useFixedDimensions ? `${finalWidth}-${finalHeight}` : 'auto'}`}
                  ref={chartRef}
                  type={chartTypeForChart as any}
                  data={chartDataForChart}
                  {...((chartConfig.manualDimensions) && {
                    'data-debug-width': chartConfig.width,
                    'data-debug-height': chartConfig.height
                  })}
                  {...chartPropsForZoom}
                  style={{
                    maxWidth: '100%',
                    maxHeight: '100%',
                    display: 'block',
                    position: 'relative',
                    zIndex: 4,
                  }}
                  options={{
                    ...appliedOptions,
                    devicePixelRatio: cappedDevicePixelRatio,
                    circumference: chartType === 'gauge' ? (appliedOptions.circumference ?? 180) : appliedOptions.circumference,
                    rotation: chartType === 'gauge' ? (appliedOptions.rotation ?? 270) : appliedOptions.rotation,
                    responsive: responsiveOptionForZoom,
                    maintainAspectRatio: false,
                    layout: {
                      padding: (globalCustomLabelsConfig.anchor === 'callout')
                        ? 60
                        : (chartType === 'timeline' ? { top: 40, left: 10, right: 10, bottom: 4 } : (appliedOptions.layout?.padding || 0))
                    },
                    scales: {
                      ...appliedOptions.scales,
                      ...(chartType === 'timeline' ? {
                        x: {
                          ...appliedOptions.scales?.x,
                          type: 'time',
                          ...(timelineBounds ? { min: timelineBounds.min, max: timelineBounds.max } : {}),
                          time: {
                            tooltipFormat: 'PP',
                            displayFormats: {
                              millisecond: 'HH:mm:ss.SSS',
                              second: 'HH:mm:ss',
                              minute: 'HH:mm',
                              hour: 'HH:mm',
                              day: 'MMM d',
                              week: 'MMM d',
                              month: 'MMM yyyy',
                              quarter: 'qqq yyyy',
                              year: 'yyyy',
                            }
                          }
                        }
                      } : {})
                    },
                    hover: {
                      intersect: chartType === 'timeline' ? false : (appliedOptions.hover?.intersect ?? false),
                      animationDuration: chartType === 'timeline' ? 0 : (appliedOptions.hover?.animationDuration ?? 400),
                    },
                    interaction: {
                      intersect: chartType === 'timeline' ? false : (appliedOptions.interaction?.intersect ?? true),
                      mode: chartType === 'timeline' ? 'index' : (appliedOptions.interaction?.mode ?? 'point'),
                      axis: chartType === 'timeline' ? 'x' : undefined,
                    },
                    onHover: (event: any, elements: any[]) => {
                      // Only track hovered dataset index in interactive grouped mode when hoverFadeEffect is enabled
                      if (isStoreIsolated || chartMode !== 'grouped' || chartConfig.hoverFadeEffect === false || !appliedOptions.interaction?.mode) {
                        setHoveredDatasetIndex((prev) => (prev === null ? prev : null));
                        return;
                      }

                      const next =
                        elements && elements.length > 0
                          ? elements[0].datasetIndex
                          : null;

                      setHoveredDatasetIndex((prev) => (prev === next ? prev : next));
                    },
                    plugins: ({
                      ...appliedOptions.plugins,
                      zeroLineHighlight: zeroLineHighlightConfig,
                      timelineCrosshair: (chartType === 'timeline' || (appliedOptions.plugins as any)?.timelineCrosshair?.enabled)
                        ? {
                            enabled: (appliedOptions.plugins as any)?.timelineCrosshair?.enabled !== false,
                            lineColor: (appliedOptions.plugins as any)?.timelineCrosshair?.lineColor || (appliedOptions.plugins as any)?.timelineCrosshair?.color || '#94a3b8',
                            lineWidth: (appliedOptions.plugins as any)?.timelineCrosshair?.lineWidth || 1.5,
                            lineDash: (appliedOptions.plugins as any)?.timelineCrosshair?.lineDash || (appliedOptions.plugins as any)?.timelineCrosshair?.dash || [4, 4],
                            showIntersectionPoint: (appliedOptions.plugins as any)?.timelineCrosshair?.showIntersectionPoint !== false,
                            pointColor: '#2563eb',
                            ...((appliedOptions.plugins as any)?.timelineCrosshair || {})
                          }
                        : { enabled: false },
                      pie3d: (chartType === 'pie3d' || chartType === 'doughnut3d')
                        ? { ...((appliedOptions.plugins as any)?.pie3d || {}), enabled: true }
                        : (appliedOptions.plugins as any)?.pie3d,
                      bar3d: (chartType === 'bar3d' || chartType === 'horizontalBar3d')
                        ? { ...((appliedOptions.plugins as any)?.bar3d || {}), enabled: true }
                        : (appliedOptions.plugins as any)?.bar3d,
                      gauge: chartType === 'gauge'
                        ? { ...((appliedOptions.plugins as any)?.gauge || {}), enabled: true }
                        : { enabled: false },
                      funnel: chartType === 'funnel'
                        ? { ...((appliedOptions.plugins as any)?.funnel || {}), enabled: true }
                        : { enabled: false },
                      legendType: ((appliedOptions.plugins as any)?.legendType) || 'dataset',
                      watermark: (appliedOptions as any)?.watermark,
                      customLabels: { shapeSize: 32, labels: customLabels, display: globalCustomLabelsConfig.display === true },
                      legend: {
                        ...((appliedOptions.plugins as any)?.legend),
                        display: ((appliedOptions.plugins as any)?.legend?.display !== false),
                        onClick: (e: any, legendItem: any, legend: any) => {
                          const currentLegendType = legend.options?.plugins?.legendType || (appliedOptions.plugins as any)?.legendType;
                          if (currentLegendType === 'waterfall') {
                            return; // Do nothing for waterfall legend items
                          }
                          const defaultClick = (ChartJS.defaults.plugins.legend as any)?.onClick;
                          if (defaultClick) {
                            defaultClick.call(legend, e, legendItem, legend);
                          }
                        },
                        labels: {
                          ...(((appliedOptions.plugins as any)?.legend)?.labels || {}),
                          generateLabels: (chart: any) => {
                            const legendType = (chart.config?.options?.plugins?.legendType) ||
                              ((appliedOptions.plugins as any)?.legendType) ||
                              (['pie', 'doughnut', 'polarArea', 'gauge', 'funnel', 'pie3d', 'doughnut3d'].includes(chartType) ? 'slice' : 'dataset');
                            const usePointStyle = (appliedOptions.plugins?.legend as any)?.labels?.usePointStyle || false;
                            const pointStyle = (appliedOptions.plugins?.legend as any)?.labels?.pointStyle || 'rect';
                            const fontColor = (appliedOptions.plugins?.legend?.labels as any)?.color || '#000000';
                            const legendTextTransform = (appliedOptions.plugins?.legend?.labels as any)?.font?.textTransform;

                            const createItem = (props: any, isHidden: boolean) => {
                              const rawText = props.text as string | undefined;
                              const transformedText = rawText ? applyTextTransform(rawText, legendTextTransform) : rawText;

                              return {
                                ...props,
                                text: transformedText,
                                pointStyle: usePointStyle ? pointStyle : undefined,
                                fontColor: isHidden ? '#999999' : fontColor,
                                hidden: isHidden,
                              };
                            };

                            const items = [] as any[];
                            if (legendType === 'slice' || legendType === 'both') {
                              for (let i = 0; i < filteredLabels.length; ++i) {
                                // Check if this slice is hidden
                                const isHidden = typeof chart.getDataVisibility === 'function'
                                  ? !chart.getDataVisibility(i)
                                  : false;

                                // For slice legends, find the best color from the first dataset
                                // Handle both array colors (per-slice) and single string colors
                                const ds0 = filteredDatasets[0];
                                let sliceFill = '#ccc';
                                let sliceStroke = '#333';
                                if (ds0) {
                                  const bg = ds0.backgroundColor;
                                  if (Array.isArray(bg) && bg[i]) {
                                    sliceFill = bg[i] as string;
                                  } else if (typeof bg === 'string' && bg) {
                                    sliceFill = bg;
                                  }
                                  const bc = ds0.borderColor;
                                  if (Array.isArray(bc) && bc[i]) {
                                    sliceStroke = bc[i] as string;
                                  } else if (typeof bc === 'string' && bc) {
                                    sliceStroke = bc;
                                  }
                                }

                                items.push(createItem({
                                  text: String(filteredLabels[i]),
                                  fillStyle: sliceFill,
                                  strokeStyle: sliceStroke,
                                  index: i,
                                  datasetIndex: 0,
                                  type: 'slice',
                                }, isHidden));
                              }
                            }
                            if (legendType === 'dataset' || legendType === 'both') {
                              for (let i = 0; i < filteredDatasets.length; ++i) {
                                // Check if this dataset is hidden
                                const isHidden = typeof chart.isDatasetVisible === 'function'
                                  ? !chart.isDatasetVisible(i)
                                  : false;

                                items.push(createItem({
                                  text: filteredDatasets[i].label || `Dataset ${i + 1}`,
                                  fillStyle: Array.isArray(filteredDatasets[i].backgroundColor) ? (filteredDatasets[i].backgroundColor as string[])[0] : (filteredDatasets[i].backgroundColor as string) || '#ccc',
                                  strokeStyle: Array.isArray(filteredDatasets[i].borderColor) ? (filteredDatasets[i].borderColor as string[])[0] : (filteredDatasets[i].borderColor as string) || '#333',
                                  datasetIndex: i,
                                  index: i,
                                  type: 'dataset',
                                }, isHidden));
                              }
                            }
                            if (legendType === 'waterfall' && chartType === 'waterfall') {
                              const wfConfig = chart.config?.options?.plugins?.waterfall || (appliedOptions.plugins as any)?.waterfall || {};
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
                          },
                        },
                      },
                      tooltip: {
                        ...((appliedOptions.plugins as any)?.tooltip),
                        backgroundColor: tooltipBackgroundWithOpacity,
                        callbacks: {
                          ...((appliedOptions.plugins as any)?.tooltip?.callbacks),
                          label: function (context: any) {
                            const mode = (appliedOptions.plugins as any)?.tooltip?.customDisplayMode || 'slice';
                            const chart = context.chart;
                            const data = chart.data;
                            const datasetIndex = context.datasetIndex;
                            const dataIndex = context.dataIndex;
                            const dataset = data.datasets[datasetIndex];
                            const label = data.labels?.[dataIndex];
                            const value = dataset.data[dataIndex];
                            const datasetLabel = dataset.label || `Dataset ${datasetIndex + 1}`;

                            const formatValueWithSync = (val: any, dsObj?: any) => {
                              let numVal: number;
                              if (typeof val === 'number') {
                                numVal = val;
                              } else if (typeof val === 'object' && val !== null && val.y !== undefined) {
                                numVal = Number(val.y);
                              } else if (context.parsed && context.parsed.y !== undefined) {
                                numVal = Number(context.parsed.y);
                              } else {
                                numVal = Number(val);
                              }

                              if (isNaN(numVal)) return String(val ?? '');

                              const targetDs = dsObj || dataset;
                              let scaleFormat: any;
                              if (chartType === 'radar' || chartType === 'polarArea') {
                                scaleFormat = (appliedOptions?.scales as any)?.r?.ticks?.numberFormat;
                              } else if (['pie', 'doughnut', 'pie3d', 'doughnut3d'].includes(chartType)) {
                                scaleFormat = (appliedOptions as any)?.numberFormat || (appliedOptions?.scales as any)?.r?.ticks?.numberFormat;
                              } else if (chartType === 'gauge') {
                                scaleFormat = (appliedOptions as any)?.numberFormat || (appliedOptions?.plugins as any)?.gauge?.numberFormat;
                              } else {
                                const axisKey = needsHorizontal ? 'x' : (targetDs?.yAxisID || 'y');
                                scaleFormat = (appliedOptions?.scales as any)?.[axisKey]?.ticks?.numberFormat;
                              }
                              if (scaleFormat && scaleFormat.syncTooltip !== false && ((scaleFormat.preset && scaleFormat.preset !== 'none') || scaleFormat.compact)) {
                                return formatNumberWithConfig(numVal, scaleFormat);
                              }

                              if (chartType === 'timeline') {
                                const yTick = (appliedOptions?.scales as any)?.y?.ticks;
                                const prefix = typeof yTick?.prefix === 'string' ? yTick.prefix : '';
                                const suffix = typeof yTick?.suffix === 'string' ? yTick.suffix : '';
                                const formatted = numVal.toLocaleString(undefined, {
                                  minimumFractionDigits: numVal % 1 === 0 ? 0 : 2,
                                  maximumFractionDigits: 2
                                });
                                return `${prefix}${formatted}${suffix}`;
                              }

                              return numVal;
                            };

                            if (chartType === 'timeline') {
                              return `${datasetLabel}: ${formatValueWithSync(value)}`;
                            }

                            if (mode === 'slice') {
                              return `${label}: ${formatValueWithSync(value)}`;
                            }
                            if (mode === 'dataset') {
                              let lines = [`${datasetLabel}`, ...dataset.data.map((v: any, i: number) => {
                                const sliceLabel = data.labels?.[i] || `Slice ${i + 1}`;
                                return `${sliceLabel}: ${formatValueWithSync(v)}`;
                              })];
                              return lines;
                            }
                            if (mode === 'xaxis') {
                              let lines = [`${label}`];
                              data.datasets.forEach((ds: any) => {
                                const dsLabel = ds.label || `Dataset`;
                                lines.push(`${dsLabel}: ${formatValueWithSync(ds.data[dataIndex], ds)}`);
                              });
                              return lines;
                            }
                            if (mode === 'yaxis') {
                              let lines: string[] = [];
                              data.datasets.forEach((ds: any, i: number) => {
                                ds.data.forEach((v: any, j: number) => {
                                  if (v === value) {
                                    const dsLabel = ds.label || `Dataset ${i + 1}`;
                                    const sliceLabel = data.labels?.[j] || `Slice ${j + 1}`;
                                    lines.push(`${dsLabel} - ${sliceLabel}: ${formatValueWithSync(v, ds)}`);
                                  }
                                });
                              });
                              return lines.length ? lines : [`${label}: ${formatValueWithSync(value)}`];
                            }
                            return `${label}: ${formatValueWithSync(value)}`;
                          }
                        }
                      },
                    } as any),
                  }}
                  plugins={[watermarkPlugin, zeroLineHighlightPlugin, actualAnnotationPlugin]}
                />
                </ChartErrorBoundary>
                {needsLabelOverlay && (
                  <canvas
                    ref={labelOverlayCanvasRef}
                    data-chart-overlay="labels"
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: '100%',
                      height: '100%',
                      pointerEvents: 'none',
                      zIndex: 10,
                    }}
                  />
                )}
                {needsTitleOverlay && (
                  <canvas
                    ref={titleOverlayCanvasRef}
                    data-chart-overlay="title"
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: '100%',
                      height: '100%',
                      pointerEvents: 'none',
                      zIndex: 14,
                    }}
                  />
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center h-full w-full text-slate-400 gap-4 p-8 bg-slate-50/20">
            <div className="text-center max-w-sm p-6 bg-white rounded-2xl border border-slate-100 shadow-sm animate-in fade-in duration-300">
            <div className="mb-4">
              <svg className="w-12 h-12 mx-auto text-slate-300 mb-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
              </svg>
              <h3 className="text-sm font-semibold text-slate-800">No data available</h3>
              <p className="text-xs text-slate-500 mt-2 leading-relaxed">
                Add a dataset using the <strong>Datasets panel</strong> in the sidebar, or click the button below to add one manually.
              </p>
            </div>
            <button
              onClick={() => {
                window.dispatchEvent(new CustomEvent('openAddDatasetModal'));
              }}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-medium shadow-sm hover:shadow transition-all duration-200 text-xs active:scale-95"
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 4v16m8-8H4" />
              </svg>
              Add Dataset
            </button>
          </div>
        </div>
      )}



      {/* Slice Color Context Menu — skip in readOnly/isolated mode */}
      {!isStoreIsolated && <SliceColorPickerPopover
        isOpen={sliceContextMenu.isOpen}
        x={sliceContextMenu.x}
        y={sliceContextMenu.y}
        currentColor={sliceContextMenu.currentColor}
        currentBorderColor={sliceContextMenu.currentBorderColor}
        currentValue={sliceContextMenu.currentValue}
        onClose={() => setSliceContextMenu(prev => ({ ...prev, isOpen: false }))}
        onColorChange={(newColor) => {
          setSliceContextMenu(prev => ({ ...prev, currentColor: newColor }));

          const currentMode = useChartStore.getState().chartMode;
          const { datasetIndex, sliceIndex } = sliceContextMenu;

          if (currentMode === 'single') {
            const dataset = chartData.datasets[datasetIndex];
            if (!dataset) return;

            const newBgColors = Array.isArray(dataset.backgroundColor)
              ? [...dataset.backgroundColor]
              : Array(dataset.data.length).fill(dataset.backgroundColor || '#3b82f6');
            const newBorderColors = Array.isArray(dataset.borderColor)
              ? [...dataset.borderColor]
              : Array(dataset.data.length).fill(dataset.borderColor || darkenColor((typeof dataset.backgroundColor === 'string' ? dataset.backgroundColor : null) || '#3b82f6', 20));

            newBgColors[sliceIndex] = newColor;
            newBorderColors[sliceIndex] = darkenColor(newColor, 20);

            actionsRef.current.updateDataset(datasetIndex, {
              backgroundColor: newBgColors,
              borderColor: newBorderColors
            });
          } else {
            const dataset = chartData.datasets[datasetIndex];
            if (!dataset) return;

            const isSingleString = typeof dataset.backgroundColor === 'string';
            const bgArr = Array.isArray(dataset.backgroundColor) ? dataset.backgroundColor : [];
            const normalize = (c: any) => typeof c === 'string' ? c.replace(/\s/g, '').toLowerCase() : '';
            const allSame = bgArr.length > 0 && bgArr.every((c: any) => normalize(c) === normalize(bgArr[0]));
            const isDatasetColorMode = (dataset as any).datasetColorMode === 'single' || isSingleString || allSame;

            if (isDatasetColorMode) {
              const sliceCount = dataset.data.length;
              actionsRef.current.updateDataset(datasetIndex, {
                backgroundColor: Array(sliceCount).fill(newColor),
                borderColor: Array(sliceCount).fill(darkenColor(newColor, 20)),
                lastDatasetColor: newColor,
                datasetColorMode: 'single'
              });
            } else {
              const groupId = (dataset as any).groupId;
              chartData.datasets.forEach((ds: any, dsIdx: number) => {
                if ((ds as any).groupId !== groupId) return;
                if ((ds as any).mode !== 'grouped') return;

                const dsBgColors = Array.isArray(ds.backgroundColor)
                  ? [...ds.backgroundColor]
                  : Array(ds.data.length).fill(ds.backgroundColor || '#3b82f6');
                const dsBorderColors = Array.isArray(ds.borderColor)
                  ? [...ds.borderColor]
                  : Array(ds.data.length).fill(ds.borderColor || darkenColor(ds.backgroundColor || '#3b82f6', 20));

                if (sliceIndex < dsBgColors.length) {
                  dsBgColors[sliceIndex] = newColor;
                  dsBorderColors[sliceIndex] = darkenColor(newColor, 20);
                  actionsRef.current.updateDataset(dsIdx, {
                    backgroundColor: dsBgColors,
                    borderColor: dsBorderColors,
                    lastSliceColors: dsBgColors,
                    datasetColorMode: 'slice'
                  });
                }
              });
            }
          }
        }}
        onBorderColorChange={(newBorderColor) => {
          setSliceContextMenu(prev => ({ ...prev, currentBorderColor: newBorderColor }));

          const currentMode = useChartStore.getState().chartMode;
          const { datasetIndex, sliceIndex } = sliceContextMenu;

          if (currentMode === 'single') {
            const dataset = chartData.datasets[datasetIndex];
            if (!dataset) return;

            const newBorderColors = Array.isArray(dataset.borderColor)
              ? [...dataset.borderColor]
              : Array(dataset.data.length).fill(dataset.borderColor || '#1d4ed8');

            newBorderColors[sliceIndex] = newBorderColor;

            actionsRef.current.updateDataset(datasetIndex, {
              borderColor: newBorderColors
            });
          } else {
            const dataset = chartData.datasets[datasetIndex];
            if (!dataset) return;

            const isSingleString = typeof dataset.backgroundColor === 'string';
            const bgArr = Array.isArray(dataset.backgroundColor) ? dataset.backgroundColor : [];
            const normalize = (c: any) => typeof c === 'string' ? c.replace(/\s/g, '').toLowerCase() : '';
            const allSame = bgArr.length > 0 && bgArr.every((c: any) => normalize(c) === normalize(bgArr[0]));
            const isDatasetColorMode = (dataset as any).datasetColorMode === 'single' || isSingleString || allSame;

            if (isDatasetColorMode) {
              const sliceCount = dataset.data.length;
              actionsRef.current.updateDataset(datasetIndex, {
                borderColor: Array(sliceCount).fill(newBorderColor)
              });
            } else {
              const groupId = (dataset as any).groupId;
              chartData.datasets.forEach((ds: any, dsIdx: number) => {
                if ((ds as any).groupId !== groupId) return;
                if ((ds as any).mode !== 'grouped') return;

                const dsBorderColors = Array.isArray(ds.borderColor)
                  ? [...ds.borderColor]
                  : Array(ds.data.length).fill(ds.borderColor || '#1d4ed8');

                if (sliceIndex < dsBorderColors.length) {
                  dsBorderColors[sliceIndex] = newBorderColor;
                  actionsRef.current.updateDataset(dsIdx, {
                    borderColor: dsBorderColors
                  });
                }
              });
            }
          }
        }}
        onValueChange={(newValueStr) => {
          setSliceContextMenu(prev => ({ ...prev, currentValue: newValueStr }));

          const { datasetIndex, sliceIndex } = sliceContextMenu;
          const dataset = chartData.datasets[datasetIndex];
          if (!dataset) return;

          const newData = [...dataset.data];
          const parsedValue = newValueStr === '' ? 0 : Number(newValueStr);

          if (newData[sliceIndex] !== null && typeof newData[sliceIndex] === 'object' && 'y' in newData[sliceIndex]) {
            newData[sliceIndex] = { ...newData[sliceIndex], y: isNaN(parsedValue) ? 0 : parsedValue };
          } else {
            newData[sliceIndex] = isNaN(parsedValue) ? 0 : parsedValue;
          }

          actionsRef.current.updateDataset(datasetIndex, {
            data: newData
          });
        }}
      />}
    </div>
  );
});

export default ChartGenerator;