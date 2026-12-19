"use client"

import React, { useState, useMemo } from "react"
import { Check, Info, ChartColumn } from "lucide-react"
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet"
import {
  CATEGORIZED_CHART_TYPES,
  isCategoryCompatible,
  isChartTypeCompatible,
  getChartIncompatibilityReason,
} from "@/lib/chart-types"
import { cn } from "@/lib/utils"

export interface MobileChartTypeSheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  value: string
  onChange: (type: string) => void
  disabled?: boolean
}

export function MobileChartTypeSheet({
  open,
  onOpenChange,
  value,
  onChange,
  disabled = false,
}: MobileChartTypeSheetProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>("all")

  const visibleCategories = useMemo(() => {
    if (selectedCategory === "all") return CATEGORIZED_CHART_TYPES
    return CATEGORIZED_CHART_TYPES.filter((cat) => cat.id === selectedCategory)
  }, [selectedCategory])

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className="rounded-t-2xl max-h-[82dvh] flex flex-col p-0 pb-safe bg-white border-t border-slate-200 z-[120] font-sans w-full max-w-2xl mx-auto"
      >
        <SheetHeader className="text-left px-4 pt-4 pb-3 border-b border-slate-100 shrink-0">
          <SheetTitle className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <ChartColumn className="w-4 h-4 text-[#7B4CE8]" />
            <span>Choose Chart Type</span>
          </SheetTitle>
          <SheetDescription className="sr-only">
            Select a compatible chart visualization type
          </SheetDescription>

          {/* Horizontal Category Filter Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-2">
            <button
              type="button"
              onClick={() => setSelectedCategory("all")}
              className={cn(
                "h-8 px-3 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 border transition-colors cursor-pointer",
                selectedCategory === "all"
                  ? "bg-violet-50 border-violet-300 text-[#7B4CE8]"
                  : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
              )}
            >
              All
            </button>
            {CATEGORIZED_CHART_TYPES.map((cat) => {
              const active = selectedCategory === cat.id
              const incompatible = !isCategoryCompatible(cat.id, value)
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  className={cn(
                    "h-8 px-3 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 border transition-colors cursor-pointer flex items-center gap-1.5",
                    active
                      ? "bg-violet-50 border-violet-300 text-[#7B4CE8]"
                      : incompatible
                        ? "bg-slate-50 border-slate-200/70 text-slate-400"
                        : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
                  )}
                >
                  <span>{cat.label}</span>
                  {incompatible && (
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
                  )}
                </button>
              )
            })}
          </div>
        </SheetHeader>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 space-y-5">
          {visibleCategories.map((category) => {
            const isCatIncompatible = !isCategoryCompatible(category.id, value)
            const reason = getChartIncompatibilityReason(category.id, value)

            return (
              <div key={category.id} className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    {category.label}
                  </span>
                  {isCatIncompatible && (
                    <span className="text-[10px] font-medium text-amber-700 bg-amber-50 border border-amber-200/70 px-1.5 py-0.5 rounded">
                      Incompatible data
                    </span>
                  )}
                </div>

                {isCatIncompatible && reason && (
                  <div className="flex items-start gap-2 p-2.5 rounded-xl bg-amber-50/80 border border-amber-200/70 text-[11px] text-amber-800 leading-snug">
                    <Info className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                    <span>{reason}</span>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  {category.charts.map((type) => {
                    const isSelected = value === type.value
                    const isIncompatible = !isChartTypeCompatible(type.value, value)
                    return (
                      <button
                        key={type.value}
                        type="button"
                        disabled={disabled || isIncompatible}
                        onClick={() => {
                          if (!disabled && !isIncompatible) {
                            onChange(type.value)
                            onOpenChange(false)
                          }
                        }}
                        className={cn(
                          "min-h-[44px] px-3 py-2 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors",
                          isIncompatible
                            ? "opacity-45 bg-slate-50 border-slate-200/60 text-slate-400 cursor-not-allowed"
                            : isSelected
                              ? "bg-violet-50 border-violet-300 text-[#5E35B8] font-semibold shadow-2xs cursor-pointer"
                              : "bg-white border-slate-200/80 text-slate-700 hover:bg-slate-50 font-medium cursor-pointer"
                        )}
                      >
                        <span className="text-xs truncate">{type.label}</span>
                        {isSelected && (
                          <Check className="w-4 h-4 text-[#7B4CE8] shrink-0" />
                        )}
                      </button>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
      </SheetContent>
    </Sheet>
  )
}
