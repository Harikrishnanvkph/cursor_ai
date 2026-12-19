"use client"

import React, { useState } from "react"
import { useShallow } from "zustand/react/shallow"
import { Palette, RotateCcw, Check, Info } from "lucide-react"
import { toast } from "sonner"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { useFormatGalleryStore } from "@/lib/stores/format-gallery-store"
import { FORMAT_STYLE_PACKS, getStylePackById } from "@/lib/format-style-packs"
import { useIsModernPanel } from "@/components/editor/modern-panel-context"
import { cn } from "@/lib/utils"

function cleanFont(cssFont: string): string {
  return cssFont.split(",")[0].replace(/['"]/g, "").trim()
}

export function TemplateThemePanel() {
  const isModern = useIsModernPanel()
  const {
    selectedFormatId,
    selectedFormatSnapshot,
    formats,
    userFormats,
    applyStylePack,
    resetToOriginalTheme,
  } = useFormatGalleryStore(
    useShallow((s) => ({
      selectedFormatId: s.selectedFormatId,
      selectedFormatSnapshot: s.selectedFormatSnapshot,
      formats: s.formats,
      userFormats: s.userFormats,
      applyStylePack: s.applyStylePack,
      resetToOriginalTheme: s.resetToOriginalTheme,
    }))
  )

  const [syncChartColors, setSyncChartColors] = useState(true)

  const activeFormat = selectedFormatId
    ? selectedFormatSnapshot || [...formats, ...userFormats].find((f) => f.id === selectedFormatId)
    : null

  if (!activeFormat) {
    return (
      <Card>
        <CardContent className="pt-6">
          <div className="text-center p-4 bg-gray-50 rounded-lg">
            <Palette className="h-8 w-8 text-gray-400 mx-auto mb-2" />
            <p className="text-sm text-gray-600">Select a template to apply themes.</p>
          </div>
        </CardContent>
      </Card>
    )
  }

  const activePackId = (activeFormat.skeleton as any)?.stylePackId as string | undefined
  const activePack = getStylePackById(activePackId)

  const handleReset = () => {
    const ok = resetToOriginalTheme()
    if (ok) {
      toast.success("Restored original template theme")
    } else {
      toast.info("Already using the original template theme")
    }
  }

  return (
    <div className="space-y-3">
      {/* Header: Title + Info Button + Reset */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Palette className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
          <h3 className="text-xs font-semibold text-slate-800 truncate">Theme</h3>
          <Popover>
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label="About template themes"
                title="Theme details"
                className="p-0.5 rounded-full text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition-colors cursor-pointer"
              >
                <Info className="w-3.5 h-3.5" />
              </button>
            </PopoverTrigger>
            <PopoverContent align="start" side="right" className="w-64 p-3 text-xs space-y-2 z-50">
              <p className="font-semibold text-slate-800">1-Click Template Themes</p>
              <p className="text-slate-600 leading-relaxed">
                Updates fonts, card surfaces, and palette in one click without changing your layout or text edits.
              </p>
              <p className="text-slate-600 leading-relaxed">
                <span className="font-medium text-slate-700">Sync chart colors:</span> updates this draft's series palette plus axis, legend, gridline, and label contrast for dark/light themes without affecting Chart Mode.
              </p>
              {activePack && (
                <div className="pt-1.5 border-t border-slate-100 text-[11px] text-slate-600">
                  <div>
                    <span className="font-medium text-slate-700">Active:</span> {activePack.name}
                  </div>
                  <div className="text-slate-500">
                    Fonts: {cleanFont(activePack.displayFont)} + {cleanFont(activePack.bodyFont)}
                  </div>
                </div>
              )}
            </PopoverContent>
          </Popover>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!activePackId}
          onClick={handleReset}
          className={cn(
            "h-7 px-2 text-[11px] shrink-0 gap-1",
            isModern ? "rounded-lg border-slate-200 text-slate-700 hover:bg-slate-50" : "rounded-md"
          )}
          title="Reset to original theme"
        >
          <RotateCcw className="w-3 h-3" />
          <span>Reset</span>
        </Button>
      </div>

      {/* Sync chart colors compact toggle */}
      <div
        className={cn(
          "flex items-center justify-between gap-2 px-3 py-2 border bg-white",
          isModern ? "rounded-xl border-slate-200/80" : "rounded-lg border-gray-200"
        )}
      >
        <span className="text-xs font-medium text-slate-700">Sync chart colors</span>
        <Switch
          checked={syncChartColors}
          onCheckedChange={setSyncChartColors}
          size="sm"
          aria-label="Sync chart colors with theme"
        />
      </div>

      {/* Compact 1-Click Themes */}
      <div className="space-y-1.5">
        {FORMAT_STYLE_PACKS.map((pack) => {
          const isActive = activePackId === pack.id
          const fontHint = `${cleanFont(pack.displayFont)} + ${cleanFont(pack.bodyFont)}`
          return (
            <button
              key={pack.id}
              type="button"
              onClick={() => applyStylePack(pack.id, syncChartColors)}
              title={`${pack.name} (${fontHint})`}
              className={cn(
                "w-full text-left border px-2.5 py-2 transition-all cursor-pointer flex items-center justify-between gap-2",
                isModern ? "rounded-xl" : "rounded-lg",
                isActive
                  ? "border-indigo-500 bg-indigo-50/70 ring-1 ring-indigo-500/30 shadow-2xs"
                  : "border-slate-200/80 bg-white hover:border-slate-300 hover:bg-slate-50/60"
              )}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="flex -space-x-1 shrink-0">
                  <span className="w-3.5 h-3.5 rounded-full border border-black/15" style={{ backgroundColor: pack.palette.background }} />
                  <span className="w-3.5 h-3.5 rounded-full border border-black/15" style={{ backgroundColor: pack.cardBg }} />
                  <span className="w-3.5 h-3.5 rounded-full border border-black/15" style={{ backgroundColor: pack.palette.primary }} />
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-800 truncate">{pack.name}</div>
                  <div className="text-[10px] text-slate-500 truncate">{pack.subtitle}</div>
                </div>
              </div>

              {isActive && (
                <span className="w-4 h-4 rounded-full bg-indigo-600 text-white flex items-center justify-center shrink-0">
                  <Check className="w-2.5 h-2.5" strokeWidth={2.5} />
                </span>
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}
