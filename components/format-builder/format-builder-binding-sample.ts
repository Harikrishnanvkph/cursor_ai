"use client"

import { useMemo } from "react"
import {
  buildBindingContext,
  useLiveChartBindingContext,
  type NormalizedBindingContext,
} from "@/lib/data-binding"

let cachedSampleContext: NormalizedBindingContext | null = null

export function getFormatBuilderSampleBindingContext(): NormalizedBindingContext {
  if (cachedSampleContext) return cachedSampleContext
  const ctx = buildBindingContext({
    chartType: "horizontalBar",
    chartMode: "single",
    activeDatasetIndex: 0,
    chartData: {
      labels: ["Alpha Corp", "Beta Systems", "Gamma Labs", "Delta Cloud", "Epsilon AI"],
      datasets: [
        {
          label: "Sample Metric",
          data: [248, 205, 174, 142, 118],
          backgroundColor: ["#3b82f6", "#6366f1", "#8b5cf6", "#ec4899", "#f59e0b"],
          pointIds: ["sample_1", "sample_2", "sample_3", "sample_4", "sample_5"],
          pointMetadata: [
            { subtitle: "Technology", company: "Alpha", badge: "#1 Leader", countryCode: "US", category: "Tech", unit: "$B", icon: "rocket" },
            { subtitle: "Enterprise", company: "Beta", badge: "#2", countryCode: "DE", category: "SaaS", unit: "$B", icon: "building" },
            { subtitle: "Research", company: "Gamma", badge: "#3", countryCode: "GB", category: "Bio", unit: "$B", icon: "cpu" },
            { subtitle: "Infrastructure", company: "Delta", badge: "#4", countryCode: "JP", category: "Cloud", unit: "$B", icon: "globe" },
            { subtitle: "Automation", company: "Epsilon", badge: "#5", countryCode: "FR", category: "AI", unit: "$B", icon: "sparkles" },
          ],
        } as any,
      ],
    },
    chartConfig: {
      plugins: {
        title: { text: "Top 5 Sample Entities" },
        subtitle: { text: "Preview dataset for template authoring" },
      },
    } as any,
    contentPackage: {
      title: "Top 5 Sample Entities",
      subtitle: "Preview dataset for template authoring",
      source: "Sample Source",
      unitMeta: { prefix: "$", suffix: "B", isAdditive: true, collectiveNoun: "combined sample total" },
    },
  })
  cachedSampleContext = ctx
  return ctx
}

/**
 * Returns the live chart binding context if chart data exists, otherwise falls back
 * to a clean 5-record sample context so FormatBuilder authors can discover & preview bindings.
 */
export function useFormatBuilderBindingContext(): NormalizedBindingContext {
  const live = useLiveChartBindingContext()
  return useMemo(() => {
    const activeDs = live.datasets[live.activeDatasetIndex] ?? live.datasets[0]
    if (activeDs && activeDs.records.length > 0) {
      return live
    }
    return getFormatBuilderSampleBindingContext()
  }, [live])
}
