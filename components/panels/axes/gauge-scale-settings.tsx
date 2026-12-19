"use client"

import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { NumberFormattingSection } from "./number-formatting-section"
import { cn } from "@/lib/utils"
import { ChevronDown } from "lucide-react"
import { useState } from "react"

interface GaugeScaleSettingsProps {
    options: any
    onUpdate: (path: string, value: any) => void
}

export function GaugeScaleSettings({ options, onUpdate }: GaugeScaleSettingsProps) {
    const [rangeOpen, setRangeOpen] = useState(true)

    const gaugePlugin = options?.plugins?.gauge || {}
    const minLabel = gaugePlugin.minLabel ?? '0'
    const maxLabel = gaugePlugin.maxLabel ?? '100'
    const showZeroMarker = gaugePlugin.showZeroMarker !== false

    return (
        <div className="space-y-3">
            {/* Number & Value Formatting Section */}
            <NumberFormattingSection
                value={options?.numberFormat || gaugePlugin.numberFormat}
                onChange={(newFmt) => {
                    onUpdate('numberFormat', newFmt)
                    onUpdate('plugins.gauge.numberFormat', newFmt)
                }}
                defaultOpen={true}
                tooltipDescription="Format gauge center values and tooltips"
            />

            {/* Gauge Scale Range (Min / Max) */}
            <div className="rounded-xl border border-slate-200/70 bg-white overflow-hidden">
                <div
                    className={cn(
                        "flex items-center justify-between gap-2 px-3 py-2.5 cursor-pointer select-none transition-colors",
                        rangeOpen ? "bg-slate-50/80 border-b border-slate-100" : "hover:bg-slate-50/70"
                    )}
                    onClick={() => setRangeOpen(!rangeOpen)}
                >
                    <div className="flex items-center gap-2">
                        <span className="w-1.5 h-1.5 bg-[#7B4CE8] rounded-full shrink-0" />
                        <h3 className="text-xs font-semibold text-slate-800">Scale Limits &amp; Markers</h3>
                    </div>
                    <ChevronDown className={cn("w-4 h-4 text-slate-400 transition-transform duration-150 shrink-0", rangeOpen && "rotate-180")} />
                </div>

                {rangeOpen && (
                    <div className="p-3 space-y-3 bg-white">
                        <div className="grid grid-cols-2 gap-2.5 items-end">
                            <div className="space-y-1">
                                <Label className="text-xs font-medium text-slate-700 whitespace-nowrap">Min Value</Label>
                                <Input
                                    type="text"
                                    value={minLabel}
                                    onChange={(e) => onUpdate('plugins.gauge.minLabel', e.target.value)}
                                    placeholder="0"
                                    className="h-8 text-xs bg-white"
                                />
                            </div>
                            <div className="space-y-1">
                                <Label className="text-xs font-medium text-slate-700 whitespace-nowrap">Max Value</Label>
                                <Input
                                    type="text"
                                    value={maxLabel}
                                    onChange={(e) => onUpdate('plugins.gauge.maxLabel', e.target.value)}
                                    placeholder="100"
                                    className="h-8 text-xs bg-white"
                                />
                            </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                            <div className="min-w-0">
                                <Label className="text-xs text-slate-700 font-medium">Show Zero Reference Marker</Label>
                                <p className="text-[10px] text-slate-500 leading-snug mt-0.5">Displays 0 tick when range spans negative to positive</p>
                            </div>
                            <Switch
                                checked={showZeroMarker}
                                onCheckedChange={(checked) => onUpdate('plugins.gauge.showZeroMarker', checked)}
                                size="sm"
                                className="data-[state=checked]:bg-[#7B4CE8] shrink-0"
                            />
                        </div>
                    </div>
                )}
            </div>

            {/* Helper callout */}
            <div className="rounded-xl border border-violet-200/70 bg-violet-50/50 p-3">
                <p className="text-xs text-slate-600 leading-relaxed">
                    Needle styles, colors, and dial needle geometry can be further customized under the <strong className="text-[#5E35B8]">Appearance</strong> tab.
                </p>
            </div>
        </div>
    )
}
