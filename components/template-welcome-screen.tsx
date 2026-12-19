"use client"

import React, { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { useChartStore } from "@/lib/chart-store"
import { useFormatGalleryStore } from "@/lib/stores/format-gallery-store"
import { useTemplateWorkspaceStore } from "@/lib/stores/template-workspace-store"
import { buildStarterTemplateSample } from "@/lib/utils/template-chart-builder"
import { NewTemplateChartModal } from "@/components/dialogs/new-template-chart-modal"
import { ConvertToTemplateModal } from "@/components/dialogs/convert-to-template-modal"
import { defaultFormats } from "@/lib/format-defaults"
import { toast } from "sonner"
import { ArrowRight, LayoutTemplate, Sparkles, Table, Wand2 } from "lucide-react"

export function TemplateWelcomeScreen() {
  const [createModalOpen, setCreateModalOpen] = useState(false)
  const [convertModalOpen, setConvertModalOpen] = useState(false)

  const formats = useFormatGalleryStore((s) => s.formats)
  const userFormats = useFormatGalleryStore((s) => s.userFormats)
  const loadFormats = useFormatGalleryStore((s) => s.loadFormats)

  const activeWorkspace = useChartStore((s) => s.activeWorkspace)
  const parkedStandaloneWorkspace = useChartStore((s) => s.parkedStandaloneWorkspace)
  const liveHasJSON = useChartStore((s) => s.hasJSON)
  const liveDatasets = useChartStore((s) => s.chartData?.datasets)

  useEffect(() => {
    loadFormats()
  }, [loadFormats])

  const standaloneHasChart =
    activeWorkspace === "template"
      ? Boolean(
          parkedStandaloneWorkspace?.hasJSON &&
            (parkedStandaloneWorkspace?.chartData?.datasets?.length || 0) > 0
        )
      : Boolean(liveHasJSON && (liveDatasets?.length || 0) > 0)

  const standaloneTitle =
    activeWorkspace === "template"
      ? parkedStandaloneWorkspace?.chartTitle ||
        parkedStandaloneWorkspace?.chartData?.datasets?.[0]?.label ||
        "Your Standalone Chart"
      : useChartStore.getState().chartTitle ||
        liveDatasets?.[0]?.label ||
        "Your Standalone Chart"

  const handleQuickStartSample = () => {
    const catalog = [...userFormats, ...formats]
    const targetFormat = catalog[0] || {
      id: defaultFormats[0].id,
      name: defaultFormats[0].name,
    }
    const starter = buildStarterTemplateSample("bar")
    const res = useTemplateWorkspaceStore.getState().createDraft({
      title: starter.title,
      kind: "single",
      chartType: starter.chartType,
      chartData: starter.chartData,
      chartConfig: starter.chartConfig,
      formatId: targetFormat.id,
    })

    if (res.ok) {
      toast.success(`Started sample template with "${targetFormat.name}"`)
    } else {
      toast.error("Could not create sample template draft")
    }
  }

  return (
    <div className="h-full w-full flex items-center justify-center p-6 overflow-y-auto bg-gradient-to-br from-slate-50 via-white to-amber-50/30">
      <div className="max-w-3xl w-full space-y-6">
        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 border border-amber-200/80 text-amber-800 text-xs font-semibold">
            <LayoutTemplate className="w-3.5 h-3.5" />
            Template Mode Workspace
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            Create Charts Paired with Ready-to-Publish Templates
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 max-w-xl mx-auto">
            Your Template Mode drafts stay completely separate from Chart Mode. Pick how you want to start below.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Card 1: Quick Start Sample */}
          <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-xs hover:shadow-md hover:border-amber-300 transition-all flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 border border-amber-200/70 flex items-center justify-center">
                <Wand2 className="w-4 h-4" />
              </div>
              <h3 className="text-sm font-bold text-slate-900">Quick Start Sample</h3>
              <p className="text-xs text-slate-500 leading-relaxed">
                Launch immediately with a sample bar chart mapped to a polished template layout you can customize.
              </p>
            </div>
            <Button
              type="button"
              onClick={handleQuickStartSample}
              className="w-full h-9 text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white gap-1.5 cursor-pointer"
            >
              Start with Sample
              <ArrowRight className="w-3.5 h-3.5" />
            </Button>
          </div>

          {/* Card 2: Create / Import Data & Map Template */}
          <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-xs hover:shadow-md hover:border-indigo-300 transition-all flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-200/70 flex items-center justify-center">
                <Table className="w-4 h-4" />
              </div>
              <h3 className="text-sm font-bold text-slate-900">Create or Import Data</h3>
              <p className="text-xs text-slate-500 leading-relaxed">
                Paste a table, upload CSV, pick Single or Grouped, and map it directly onto any template.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={() => setCreateModalOpen(true)}
              className="w-full h-9 text-xs font-semibold border-indigo-200 text-indigo-700 hover:bg-indigo-50 gap-1.5 cursor-pointer"
            >
              New Template Chart
              <ArrowRight className="w-3.5 h-3.5" />
            </Button>
          </div>

          {/* Card 3: Convert Current Chart from Chart Mode */}
          <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-xs hover:shadow-md hover:border-emerald-300 transition-all flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-200/70 flex items-center justify-center">
                <Sparkles className="w-4 h-4" />
              </div>
              <h3 className="text-sm font-bold text-slate-900">Convert from Chart Mode</h3>
              <p className="text-xs text-slate-500 leading-relaxed">
                {standaloneHasChart
                  ? `Clone "${standaloneTitle}" into a new Template Draft without altering your Chart Mode original.`
                  : "Create a chart in Chart Mode first, then clone it here anytime as an independent template."}
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              disabled={!standaloneHasChart}
              onClick={() => setConvertModalOpen(true)}
              className="w-full h-9 text-xs font-semibold border-emerald-200 text-emerald-700 hover:bg-emerald-50 disabled:opacity-50 gap-1.5 cursor-pointer"
            >
              Convert Current Chart
              <ArrowRight className="w-3.5 h-3.5" />
            </Button>
          </div>
        </div>
      </div>

      <NewTemplateChartModal
        open={createModalOpen}
        onOpenChange={setCreateModalOpen}
        initialMode="create"
      />

      <ConvertToTemplateModal
        open={convertModalOpen}
        onOpenChange={setConvertModalOpen}
      />
    </div>
  )
}
