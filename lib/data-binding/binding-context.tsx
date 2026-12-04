"use client"

/**
 * Dynamic Data Binding Engine — React Context & Canvas-Root Hook
 *
 * Architectural contract:
 * - Leaf renderers (`FormatRenderer`, `DecorationShapeRenderer`, `ZoneView`) ONLY read
 *   `useBindingContext()` from React Context — NEVER global `useChartStore`.
 *   This guarantees zero localStorage leakage on `/share/[id]`, working mock previews
 *   in `FormatGallery`, and isolated previews on `/board` (`ChartCard`).
 * - Canvas roots in the live editor (`TemplateChartPreview`, etc.) compute the context
 *   ONCE via `useLiveChartBindingContext()`, using narrow primitive selectors on
 *   `chartConfig` so 60fps styling sliders never trigger binding recalculations.
 */

import React, { createContext, useContext, useMemo } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { useChartStore } from '@/lib/chart-store'
import { useFormatGalleryStore } from '@/lib/stores/format-gallery-store'
import type { NormalizedBindingContext } from './binding-types'
import { buildBindingContext } from './data-normalizer'

const BindingContext = createContext<NormalizedBindingContext | null>(null)

export interface BindingContextProviderProps {
  value: NormalizedBindingContext | null
  children: React.ReactNode
}

export function BindingContextProvider({ value, children }: BindingContextProviderProps) {
  return <BindingContext.Provider value={value}>{children}</BindingContext.Provider>
}

/**
 * Pure React Context reader for leaf components (`DecorationShapeRenderer`, toolbars, etc.).
 * Returns `null` if no provider is mounted.
 */
export function useBindingContext(): NormalizedBindingContext | null {
  return useContext(BindingContext)
}

/**
 * Canvas-root hook for the live interactive editor (`TemplateChartPreview`, binding pickers).
 * Selects ONLY bindable slices from `useChartStore` and `useFormatGalleryStore` —
 * intentionally excludes full `chartConfig` object reference so 60fps chart styling
 * sliders (padding, border width, tension, fontSize) never rebuild the binding context.
 */
export function useLiveChartBindingContext(): NormalizedBindingContext {
  const {
    chartType,
    chartData,
    chartMode,
    activeDatasetIndex,
    activeGroupId,
    chartTitle,
    legendFilter,
    titleText,
    subtitleText,
    xAxisTitle,
    yAxisTitle,
    xReverse,
    yReverse,
    customLabels,
  } = useChartStore(
    useShallow((s) => {
      const cfg = (
        s.chartMode === 'single'
          ? s.chartData?.datasets?.[s.activeDatasetIndex]?.chartConfig
          : s.groups?.find((g) => g.id === s.activeGroupId)?.chartConfig
      ) ?? s.chartConfig
      const plugins = (cfg as any)?.plugins
      const scales = (cfg as any)?.scales

      return {
        chartType: s.chartType,
        chartData: s.chartData,
        chartMode: s.chartMode,
        activeDatasetIndex: s.activeDatasetIndex,
        activeGroupId: s.activeGroupId,
        chartTitle: s.chartTitle,
        legendFilter: s.legendFilter,
        titleText: plugins?.title?.text,
        subtitleText: plugins?.subtitle?.text,
        xAxisTitle: scales?.x?.title?.text,
        yAxisTitle: scales?.y?.title?.text,
        xReverse: Boolean(scales?.x?.reverse),
        yReverse: Boolean(scales?.y?.reverse),
        customLabels: plugins?.customLabelsConfig?.labels,
      }
    })
  )

  const contentPackage = useFormatGalleryStore((s) => s.contentPackage)

  return useMemo(() => {
    // Reconstruct minimal config slice containing only bindable properties
    const narrowConfig = {
      plugins: {
        title: { text: titleText },
        subtitle: { text: subtitleText },
        ...(customLabels ? { customLabelsConfig: { labels: customLabels } } : {}),
      },
      scales: {
        x: { title: { text: xAxisTitle }, reverse: xReverse },
        y: { title: { text: yAxisTitle }, reverse: yReverse },
      },
    }

    return buildBindingContext({
      chartType,
      chartData,
      chartConfig: narrowConfig,
      chartMode,
      activeDatasetIndex,
      activeGroupId,
      chartTitle,
      legendFilter,
      contentPackage,
    })
  }, [
    chartType,
    chartData,
    chartMode,
    activeDatasetIndex,
    activeGroupId,
    chartTitle,
    legendFilter,
    titleText,
    subtitleText,
    xAxisTitle,
    yAxisTitle,
    xReverse,
    yReverse,
    customLabels,
    contentPackage,
  ])
}
