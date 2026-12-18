import React from "react"
import { Slider } from "@/components/ui/slider"
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu"
import { ZoomIn, ZoomOut, Maximize2, Expand, Check } from "lucide-react"
import { cn } from "@/lib/utils"

export const ZOOM_VALUES: number[] = (() => {
  const values: number[] = [];
  for (let i = 10; i <= 50; i += 1) values.push(i);
  for (let i = 52; i <= 100; i += 2) values.push(i);
  for (let i = 103; i <= 160; i += 3) values.push(i);
  for (let i = 165; i <= 210; i += 5) values.push(i);
  for (let i = 216; i <= 300; i += 6) values.push(i);
  for (let i = 310; i <= 380; i += 10) values.push(i);
  for (let i = 392; i <= 500; i += 12) values.push(i);
  return Array.from(new Set([...values, 75, 125, 150])).sort((a, b) => a - b);
})();

const QUICK_ZOOM_PRESETS = [50, 75, 100, 150, 200] as const;

export function getClosestZoomIndex(currentZoomPct: number): number {
  let closestIndex = 0;
  let minDiff = Infinity;
  for (let i = 0; i < ZOOM_VALUES.length; i++) {
    const diff = Math.abs(ZOOM_VALUES[i] - currentZoomPct);
    if (diff < minDiff) {
      minDiff = diff;
      closestIndex = i;
    }
  }
  return closestIndex;
}

export interface ZoomMenuContentProps {
  currentZoomPct: number;
  closestIndex: number;
  onSliderChange: (value: number[]) => void;
  onResetZoom: () => void;
  onFullDimension?: () => void;
  hasFullDimension?: boolean;
  onZoomIn: () => void;
  onZoomOut: () => void;
}

export function ZoomMenuContent({
  currentZoomPct,
  closestIndex,
  onSliderChange,
  onResetZoom,
  onFullDimension,
  hasFullDimension,
  onZoomIn,
  onZoomOut,
}: ZoomMenuContentProps) {
  return (
    <div className="space-y-2">
      {/* Header row with current zoom badge */}
      <div className="flex items-center justify-between px-1">
        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
          Zoom Level
        </span>
        <span className="text-[11px] font-bold tabular-nums px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200/70">
          {currentZoomPct}%
        </span>
      </div>

      {/* Interactive Slider + Stepper + Quick Presets */}
      <div
        className="rounded-xl bg-slate-50/90 border border-slate-200/70 p-2 space-y-2.5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onZoomOut();
            }}
            className="h-7 w-7 flex items-center justify-center rounded-lg bg-white border border-slate-200 hover:border-slate-300 hover:bg-slate-50 text-slate-600 transition-colors shrink-0 cursor-pointer"
            title="Zoom Out"
            aria-label="Zoom Out"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>

          <Slider
            min={0}
            max={ZOOM_VALUES.length - 1}
            step={1}
            value={[closestIndex]}
            onValueChange={onSliderChange}
            className="flex-1 cursor-pointer [&>span:first-child]:h-1.5 [&>span:first-child]:bg-slate-200 [&>span:first-child>span]:bg-indigo-600 [&_[role=slider]]:h-4 [&_[role=slider]]:w-4 [&_[role=slider]]:border-indigo-600 [&_[role=slider]]:bg-white [&_[role=slider]]:shadow-sm"
            aria-label="Zoom slider"
          />

          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onZoomIn();
            }}
            className="h-7 w-7 flex items-center justify-center rounded-lg bg-white border border-slate-200 hover:border-slate-300 hover:bg-slate-50 text-slate-600 transition-colors shrink-0 cursor-pointer"
            title="Zoom In"
            aria-label="Zoom In"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-5 gap-1">
          {QUICK_ZOOM_PRESETS.map((pct) => {
            const isActive = Math.abs(currentZoomPct - pct) <= 1;
            return (
              <button
                key={pct}
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onSliderChange([getClosestZoomIndex(pct)]);
                }}
                className={cn(
                  "h-6 rounded-md text-[10px] font-semibold tabular-nums border transition-colors cursor-pointer",
                  isActive
                    ? "bg-indigo-600 text-white border-indigo-600 shadow-2xs"
                    : "bg-white text-slate-600 border-slate-200/90 hover:border-indigo-300 hover:text-indigo-700"
                )}
              >
                {pct}%
              </button>
            );
          })}
        </div>
      </div>

      <DropdownMenuSeparator className="my-1 bg-slate-100" />

      {/* View Mode Actions */}
      <DropdownMenuItem
        onClick={onResetZoom}
        className="flex items-center justify-between gap-2 px-2 py-1.5 text-xs cursor-pointer font-medium rounded-lg text-slate-700 hover:bg-slate-50 focus:bg-slate-50"
      >
        <div className="flex items-center gap-2">
          <Maximize2 className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
          <span>Fit to View</span>
        </div>
        {Math.abs(currentZoomPct - 100) <= 1 ? (
          <Check className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
        ) : (
          <span className="text-[10px] text-slate-400 font-semibold tabular-nums">100%</span>
        )}
      </DropdownMenuItem>

      {hasFullDimension && onFullDimension && (
        <DropdownMenuItem
          onClick={() => {
            onFullDimension();
            setTimeout(onFullDimension, 50);
          }}
          className="flex items-center justify-between gap-2 px-2 py-1.5 text-xs cursor-pointer font-medium rounded-lg text-slate-700 hover:bg-slate-50 focus:bg-slate-50"
        >
          <div className="flex items-center gap-2">
            <Expand className="h-3.5 w-3.5 text-slate-500 shrink-0" />
            <span>Full Dimension</span>
          </div>
          <span className="text-[10px] text-slate-400 font-semibold">1:1</span>
        </DropdownMenuItem>
      )}
    </div>
  );
}
