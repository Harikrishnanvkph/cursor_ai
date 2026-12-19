"use client"

import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { cn } from "@/lib/utils"
import { useState } from "react"
import { ChevronDown } from "lucide-react"
import { NumberFormattingSection } from "./number-formatting-section"
import {
  FontSettingSection,
  mapChartJsFontValue,
  applyChartJsFontPatch,
} from "@/components/ui/font-setting-section"

interface RadialAxisSettingsProps {
  config: any
  onUpdate: (path: string, value: any) => void
  chartType: string
  className?: string
}

export function RadialAxisSettings({ config, onUpdate, chartType, className }: RadialAxisSettingsProps) {
  const [gridDropdownOpen, setGridDropdownOpen] = useState(false)
  const [ticksDropdownOpen, setTicksDropdownOpen] = useState(false)
  const [labelsDropdownOpen, setLabelsDropdownOpen] = useState(false)
  const [angleLinesDropdownOpen, setAngleLinesDropdownOpen] = useState(false)

  const updateConfig = (path: string, value: any) => {
    onUpdate(`scales.r.${path}`, value)
  }

  return (
    <div className={cn("space-y-3", className)}>
      {/* Main Toggle */}
      <div className="flex items-center justify-between px-3 py-2.5 bg-white rounded-xl border border-slate-200/70">
        <Label className="text-xs font-semibold text-slate-800">Show Radial Axis</Label>
        <Switch
          checked={config?.display !== false}
          onCheckedChange={(checked) => updateConfig('display', checked)}
          className="data-[state=checked]:bg-[#7B4CE8]"
        />
      </div>

      {config?.display !== false && (
        <div className="space-y-3 px-0.5">
          {/* Begin at Zero */}
          <div className="flex items-center justify-between">
            <Label className="text-xs font-medium text-slate-700">Begin at Zero</Label>
            <Switch
              checked={config?.beginAtZero !== false}
              onCheckedChange={(checked) => updateConfig('beginAtZero', checked)}
              className="data-[state=checked]:bg-[#7B4CE8]"
            />
          </div>

          {/* Min/Max Values */}
          <div className="grid grid-cols-2 gap-2.5 items-end">
            <div className="space-y-1">
              <Label className="text-xs font-medium text-slate-700">Min Value</Label>
              <Input
                type="number"
                value={config?.min || ''}
                onChange={(e) => updateConfig('min', e.target.value === '' ? undefined : Number(e.target.value))}
                placeholder="Auto"
                className="h-8 text-xs bg-white"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-medium text-slate-700">Max Value</Label>
              <Input
                type="number"
                value={config?.max || ''}
                onChange={(e) => updateConfig('max', e.target.value === '' ? undefined : Number(e.target.value))}
                placeholder="Auto"
                className="h-8 text-xs bg-white"
              />
            </div>
          </div>
        </div>
      )}

      {/* Grid Lines Section */}
      <div className="rounded-xl border border-slate-200/70 bg-white overflow-hidden">
        <div
          className={cn(
            "flex items-center gap-2 px-3 py-2.5 cursor-pointer select-none transition-colors",
            gridDropdownOpen ? "bg-slate-50/80 border-b border-slate-100" : "hover:bg-slate-50/70"
          )}
          onClick={() => setGridDropdownOpen(!gridDropdownOpen)}
        >
          <span className="w-1.5 h-1.5 bg-[#7B4CE8] rounded-full shrink-0" />
          <h3 className="text-xs font-semibold text-slate-800 flex-1">Grid Lines</h3>
          <div onClick={(e) => e.stopPropagation()}>
            <Switch
              checked={config?.grid?.display !== false}
              onCheckedChange={(checked) => updateConfig('grid.display', checked)}
              className="data-[state=checked]:bg-[#7B4CE8]"
            />
          </div>
          <ChevronDown className={cn("w-4 h-4 text-slate-400 transition-transform duration-150 shrink-0", gridDropdownOpen && "rotate-180")} />
        </div>
        {gridDropdownOpen && (
          <div className={cn("p-3 space-y-3 bg-white", config?.grid?.display === false && "opacity-50 pointer-events-none")}>
            <div className="grid grid-cols-2 gap-2.5 items-end">
              <div className="flex items-center justify-between h-8 px-2 rounded-lg bg-slate-50/70 border border-slate-200/60">
                <Label className="text-xs font-medium text-slate-700 whitespace-nowrap">Circular</Label>
                <Switch
                  checked={chartType === 'polarArea' ? config?.grid?.circular !== false : config?.grid?.circular === true}
                  onCheckedChange={(checked) => updateConfig('grid.circular', checked)}
                  className="data-[state=checked]:bg-[#7B4CE8]"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-medium text-slate-700">Line Width</Label>
                <Input
                  type="number"
                  value={config?.grid?.lineWidth || 1}
                  onChange={(e) => updateConfig('grid.lineWidth', e.target.value ? Number(e.target.value) : 1)}
                  className="h-8 text-xs bg-white"
                  min={0}
                  max={10}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-medium text-slate-700">Color</Label>
              <Input
                type="color"
                value={config?.grid?.color || '#e5e7eb'}
                onChange={(e) => updateConfig('grid.color', e.target.value)}
                className="h-8 w-full cursor-pointer"
              />
            </div>
          </div>
        )}
      </div>

      {/* Angle Lines Section */}
      <div className="rounded-xl border border-slate-200/70 bg-white overflow-hidden">
        <div
          className={cn(
            "flex items-center gap-2 px-3 py-2.5 cursor-pointer select-none transition-colors",
            angleLinesDropdownOpen ? "bg-slate-50/80 border-b border-slate-100" : "hover:bg-slate-50/70"
          )}
          onClick={() => setAngleLinesDropdownOpen(!angleLinesDropdownOpen)}
        >
          <span className="w-1.5 h-1.5 bg-[#7B4CE8] rounded-full shrink-0" />
          <h3 className="text-xs font-semibold text-slate-800 flex-1">Angle Lines</h3>
          <div onClick={(e) => e.stopPropagation()}>
            <Switch
              checked={chartType === 'polarArea' ? config?.angleLines?.display === true : config?.angleLines?.display !== false}
              onCheckedChange={(checked) => updateConfig('angleLines.display', checked)}
              className="data-[state=checked]:bg-[#7B4CE8]"
            />
          </div>
          <ChevronDown className={cn("w-4 h-4 text-slate-400 transition-transform duration-150 shrink-0", angleLinesDropdownOpen && "rotate-180")} />
        </div>
        {angleLinesDropdownOpen && (
          <div className={cn("p-3 bg-white", (chartType === 'polarArea' ? config?.angleLines?.display !== true : config?.angleLines?.display === false) && "opacity-50 pointer-events-none")}>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <Label className="text-xs font-medium text-slate-700">Color</Label>
                <Input
                  type="color"
                  value={config?.angleLines?.color || '#e5e7eb'}
                  onChange={(e) => updateConfig('angleLines.color', e.target.value)}
                  className="h-8 w-full cursor-pointer"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-medium text-slate-700">Line Width</Label>
                <Input
                  type="number"
                  value={config?.angleLines?.lineWidth ?? 1}
                  onChange={(e) => updateConfig('angleLines.lineWidth', e.target.value === '' ? 1 : Number(e.target.value))}
                  className="h-8 text-xs bg-white"
                  min={0}
                  max={10}
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Point Labels Section */}
      <div className="rounded-xl border border-slate-200/70 bg-white overflow-hidden">
        <div
          className={cn(
            "flex items-center gap-2 px-3 py-2.5 cursor-pointer select-none transition-colors",
            labelsDropdownOpen ? "bg-slate-50/80 border-b border-slate-100" : "hover:bg-slate-50/70"
          )}
          onClick={() => setLabelsDropdownOpen(!labelsDropdownOpen)}
        >
          <span className="w-1.5 h-1.5 bg-[#7B4CE8] rounded-full shrink-0" />
          <h3 className="text-xs font-semibold text-slate-800 flex-1">Point Labels</h3>
          <div onClick={(e) => e.stopPropagation()}>
            <Switch
              checked={chartType === 'polarArea' ? config?.pointLabels?.display === true : config?.pointLabels?.display !== false}
              onCheckedChange={(checked) => updateConfig('pointLabels.display', checked)}
              className="data-[state=checked]:bg-[#7B4CE8]"
            />
          </div>
          <ChevronDown className={cn("w-4 h-4 text-slate-400 transition-transform duration-150 shrink-0", labelsDropdownOpen && "rotate-180")} />
        </div>
        {labelsDropdownOpen && (
          <div className={cn("p-3 space-y-3 bg-white", (chartType === 'polarArea' ? config?.pointLabels?.display !== true : config?.pointLabels?.display === false) && "opacity-50 pointer-events-none")}>
            <FontSettingSection
              idPrefix="radial-point-labels"
              value={mapChartJsFontValue(config?.pointLabels?.font, config?.pointLabels?.color)}
              defaultFamily="Arial"
              defaultSize={12}
              defaultWeight="400"
              defaultColor="#666666"
              sizeMin={8}
              sizeMax={28}
              onChange={(patch) =>
                applyChartJsFontPatch(
                  patch,
                  (field, val) => updateConfig(`pointLabels.font.${field}`, val),
                  (color) => updateConfig('pointLabels.color', color)
                )
              }
            />
            <div className="space-y-1">
              <Label className="text-xs font-medium text-slate-700">Padding</Label>
              <Input
                type="number"
                value={config?.pointLabels?.padding ?? 20}
                onChange={(e) => updateConfig('pointLabels.padding', e.target.value === '' ? 20 : Number(e.target.value))}
                className="h-8 text-xs bg-white"
                min={0}
                max={50}
              />
            </div>
          </div>
        )}
      </div>

      {/* Number & Value Formatting Section */}
      <NumberFormattingSection
        value={config?.ticks?.numberFormat}
        onChange={(newFmt) => updateConfig('ticks.numberFormat', newFmt)}
        defaultOpen={false}
      />

      {/* Scale Labels Section */}
      <div className="rounded-xl border border-slate-200/70 bg-white overflow-hidden">
        <div
          className={cn(
            "flex items-center gap-2 px-3 py-2.5 cursor-pointer select-none transition-colors",
            ticksDropdownOpen ? "bg-slate-50/80 border-b border-slate-100" : "hover:bg-slate-50/70"
          )}
          onClick={() => setTicksDropdownOpen(!ticksDropdownOpen)}
        >
          <span className="w-1.5 h-1.5 bg-[#7B4CE8] rounded-full shrink-0" />
          <h3 className="text-xs font-semibold text-slate-800 flex-1">Scale Labels</h3>
          <div onClick={(e) => e.stopPropagation()}>
            <Switch
              checked={config?.ticks?.display !== false}
              onCheckedChange={(checked) => updateConfig('ticks.display', checked)}
              className="data-[state=checked]:bg-[#7B4CE8]"
            />
          </div>
          <ChevronDown className={cn("w-4 h-4 text-slate-400 transition-transform duration-150 shrink-0", ticksDropdownOpen && "rotate-180")} />
        </div>
        {ticksDropdownOpen && (
          <div className={cn("p-3 space-y-3 bg-white", config?.ticks?.display === false && "opacity-50 pointer-events-none")}>
            {/* Row 0: Show Above Chart and Show Backdrop */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-medium text-slate-700">Above Chart</Label>
                <Switch
                  checked={(config?.ticks?.z ?? 1) > 0}
                  onCheckedChange={(checked) => updateConfig('ticks.z', checked ? 10 : 0)}
                  className="data-[state=checked]:bg-[#7B4CE8]"
                />
              </div>
              <div className="flex items-center justify-between">
                <Label className="text-xs font-medium text-slate-700">Backdrop</Label>
                <Switch
                  checked={config?.ticks?.showLabelBackdrop !== false}
                  onCheckedChange={(checked) => updateConfig('ticks.showLabelBackdrop', checked)}
                  className="data-[state=checked]:bg-[#7B4CE8]"
                />
              </div>
            </div>

            {/* Row 1: Backdrop Color and Backdrop Padding */}
            <div className="grid grid-cols-2 gap-2.5 items-end">
              <div className="space-y-1">
                <Label className="text-xs font-medium text-slate-700">Backdrop Color</Label>
                <Input
                  type="color"
                  value={config?.ticks?.backdropColor || '#ffffff'}
                  onChange={(e) => updateConfig('ticks.backdropColor', e.target.value)}
                  className="h-8 w-full cursor-pointer"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-medium text-slate-700">Padding</Label>
                <Input
                  type="number"
                  value={config?.ticks?.backdropPadding ?? 4}
                  onChange={(e) => updateConfig('ticks.backdropPadding', e.target.value === '' ? 4 : Number(e.target.value))}
                  className="h-8 text-xs bg-white"
                  min={0}
                  max={20}
                />
              </div>
            </div>

            {/* Row 2: Step Size */}
            <div className="space-y-1">
              <Label className="text-xs font-medium text-slate-700">Step Size</Label>
              <Input
                type="number"
                value={config?.ticks?.stepSize || ''}
                onChange={(e) => updateConfig('ticks.stepSize', e.target.value === '' ? undefined : Number(e.target.value))}
                placeholder="Auto"
                className="h-8 text-xs bg-white"
              />
            </div>

            <FontSettingSection
              idPrefix="radial-ticks"
              value={mapChartJsFontValue(config?.ticks?.font, config?.ticks?.color)}
              defaultFamily="Arial"
              defaultSize={12}
              defaultWeight="400"
              defaultColor="#666666"
              sizeMin={8}
              sizeMax={28}
              onChange={(patch) =>
                applyChartJsFontPatch(
                  patch,
                  (field, val) => updateConfig(`ticks.font.${field}`, val),
                  (color) => updateConfig('ticks.color', color)
                )
              }
            />
          </div>
        )}
      </div>
    </div>
  )
}