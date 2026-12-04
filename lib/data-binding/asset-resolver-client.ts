"use client"

/**
 * Dynamic Data Binding Engine — Lazy On-Demand Entity Asset Resolver Client
 *
 * When a user binds `.image` or `.logo` to a chart that was generated with
 * `includeImages: false` (or created manually), this client resolves missing
 * portraits/logos on-demand via `POST /api/resolve-entity-assets` without
 * invoking any LLM or consuming AI credits, then hydrates the resolved URLs
 * directly into `useChartStore` (`pointImages` / `pointMetadata[i].logo`).
 */

import { useChartStore } from '@/lib/chart-store'
import { DatasetService } from '@/lib/services/dataset-service'
import { getDefaultImageConfig } from '@/lib/plugins/universal-image-plugin'

export type ResolvableAssetType = 'image' | 'logo' | 'flag'

export interface ResolveAssetsOptions {
  /** Global dataset index inside `useChartStore.getState().chartData.datasets` (defaults to activeDatasetIndex) */
  datasetIndex?: number
  /** Specific 0-based original point indices to resolve; omits/empty resolves all missing indices (capped to 25) */
  pointIndices?: number[]
  /** Asset property to resolve ('image' writes to pointImages[i]; 'logo' writes to pointMetadata[i].logo) */
  assetType: ResolvableAssetType
  /** Optional abort signal */
  signal?: AbortSignal
}

export interface ResolveAssetsResult {
  resolvedCount: number
  attemptedCount: number
  results: Array<{ index: number; assetType: ResolvableAssetType; url: string | null }>
}

const inFlightRequests = new Map<string, Promise<ResolveAssetsResult>>()

function getApiBaseUrl(): string {
  return process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:5000'
}

/**
 * Resolves missing entity portraits/logos/flags for the given dataset and writes
 * any found URLs back to `useChartStore` so every bound template element updates live.
 * Deduplicates concurrent calls for the exact same dataset/indices/assetType.
 */
export async function resolveAndHydrateEntityAssets(
  options: ResolveAssetsOptions
): Promise<ResolveAssetsResult> {
  const state = useChartStore.getState()
  const dsIndex =
    typeof options.datasetIndex === 'number'
      ? options.datasetIndex
      : state.chartMode === 'single'
        ? state.activeDatasetIndex
        : 0

  const dataset = state.chartData?.datasets?.[dsIndex]
  if (!dataset || !Array.isArray(dataset.data) || dataset.data.length === 0) {
    return { resolvedCount: 0, attemptedCount: 0, results: [] }
  }

  const labels: string[] =
    Array.isArray(dataset.sliceLabels) && dataset.sliceLabels.length > 0
      ? dataset.sliceLabels.map((l: any) => String(l ?? ''))
      : (state.chartData?.labels || []).map((l: any) => String(l ?? ''))

  const candidateIndices =
    Array.isArray(options.pointIndices) && options.pointIndices.length > 0
      ? options.pointIndices.filter((i) => Number.isInteger(i) && i >= 0 && i < dataset.data.length)
      : Array.from({ length: Math.min(dataset.data.length, 25) }, (_, i) => i)

  const missingIndices = candidateIndices.filter((idx) => {
    if (options.assetType === 'image') {
      return !dataset.pointImages?.[idx]
    }
    if (options.assetType === 'logo') {
      return !dataset.pointMetadata?.[idx]?.logo
    }
    return !dataset.pointMetadata?.[idx]?.flag
  })

  if (missingIndices.length === 0) {
    return { resolvedCount: 0, attemptedCount: 0, results: [] }
  }

  const chartTitle =
    String(
      (state.chartConfig as any)?.plugins?.title?.text ||
        state.chartTitle ||
        dataset.sourceTitle ||
        dataset.label ||
        ''
    ).trim()

  const entities = missingIndices.slice(0, 25).map((idx) => {
    const meta = dataset.pointMetadata?.[idx] || {}
    return {
      index: idx,
      name: String(labels[idx] || '').trim(),
      assetType: options.assetType,
      organization: typeof meta.organization === 'string' ? meta.organization : '',
      domain: typeof meta.domain === 'string' ? meta.domain : '',
      countryCode: typeof meta.countryCode === 'string' ? meta.countryCode : '',
      wikiTitle: typeof meta.wikiTitle === 'string' ? meta.wikiTitle : '',
      context: chartTitle,
    }
  }).filter((e) => e.name || e.organization || e.domain || e.countryCode)

  if (entities.length === 0) {
    return { resolvedCount: 0, attemptedCount: 0, results: [] }
  }

  const dedupeKey = `${dsIndex}:${options.assetType}:${entities.map((e) => `${e.index}:${e.name}`).join('|')}`
  const existing = inFlightRequests.get(dedupeKey)
  if (existing) return existing

  const promise = (async (): Promise<ResolveAssetsResult> => {
    try {
      const response = await fetch(`${getApiBaseUrl()}/api/resolve-entity-assets`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entities, chartTitle }),
        signal: options.signal,
      })

      if (!response.ok) {
        return { resolvedCount: 0, attemptedCount: entities.length, results: [] }
      }

      const payload = await response.json()
      const resolvedItems: Array<{ index: number; assetType: ResolvableAssetType; url: string | null }> =
        Array.isArray(payload?.results) ? payload.results : []

      const validHits = resolvedItems.filter(
        (item) => typeof item?.url === 'string' && item.url.trim().length > 0
      )

      if (validHits.length > 0) {
        // Re-read fresh store state before applying patch to avoid clobbering concurrent user edits
        const latestState = useChartStore.getState()
        const latestDs = latestState.chartData?.datasets?.[dsIndex]
        if (latestDs && Array.isArray(latestDs.data)) {
          const dataLen = latestDs.data.length
          const patch: Record<string, any> = {}

          if (options.assetType === 'image') {
            const nextImages = Array.from({ length: dataLen }, (_, i) => latestDs.pointImages?.[i] ?? null)
            const nextConfigs = Array.from(
              { length: dataLen },
              (_, i) => latestDs.pointImageConfig?.[i] || getDefaultImageConfig(latestState.chartType)
            )
            for (const hit of validHits) {
              if (hit.index >= 0 && hit.index < dataLen && !nextImages[hit.index]) {
                nextImages[hit.index] = hit.url
              }
            }
            patch.pointImages = nextImages
            patch.pointImageConfig = nextConfigs
          } else {
            const field = options.assetType === 'logo' ? 'logo' : 'flag'
            const nextMeta = Array.from({ length: dataLen }, (_, i) => ({
              ...(latestDs.pointMetadata?.[i] || {}),
            }))
            for (const hit of validHits) {
              if (hit.index >= 0 && hit.index < dataLen && !nextMeta[hit.index][field]) {
                nextMeta[hit.index][field] = hit.url!
              }
            }
            patch.pointMetadata = nextMeta
          }

          const updatedState = DatasetService.updateDataset(dsIndex, patch, {
            chartType: latestState.chartType,
            chartData: latestState.chartData,
            chartConfig: latestState.chartConfig,
            chartMode: latestState.chartMode,
            hasJSON: latestState.hasJSON,
            singleModeData: latestState.singleModeData,
            groupedModeData: latestState.groupedModeData,
          })
          if (updatedState) {
            useChartStore.setState(updatedState as any)
          }
        }
      }

      return {
        resolvedCount: validHits.length,
        attemptedCount: entities.length,
        results: resolvedItems,
      }
    } catch {
      return { resolvedCount: 0, attemptedCount: entities.length, results: [] }
    } finally {
      inFlightRequests.delete(dedupeKey)
    }
  })()

  inFlightRequests.set(dedupeKey, promise)
  return promise
}
