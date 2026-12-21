"use client"

import { create } from "zustand"
import { persist } from "zustand/middleware"
import {
  useChartStore,
  type TemplateDraftChartPayload,
} from "@/lib/chart-store"
import {
  getDefaultConfigForType,
  type ExtendedChartData,
  type ExtendedChartOptions,
  type SupportedChartType,
} from "@/lib/chart-defaults"
import {
  useFormatGalleryStore,
  findFormatInCatalog,
  stripUnsavedFormatPrefix,
  type ContextualUnsplashMeta,
} from "@/lib/stores/format-gallery-store"
import { useDecorationStore, type DecorationShape } from "@/lib/stores/decoration-store"
import { createExpiringStorage } from "@/lib/storage-utils"
import { ensurePointIds } from "@/lib/data-binding/data-normalizer"
import { extractContentFromChartData } from "@/lib/variant-engine"
import { isCoordinateChart } from "@/lib/chart-types"
import type { ChartZone, FormatBlueprintRow } from "@/lib/format-types"

export const MAX_LOCAL_TEMPLATE_DRAFTS = 8

export type TemplateDraftChart = TemplateDraftChartPayload

export interface TemplateDraft {
  id: string
  title: string
  updatedAt: number
  chart: TemplateDraftChart
  template: {
    formatId: string
    baseFormatName: string
    customSnapshot: FormatBlueprintRow | null
    stylePackId: string | null
  }
  content: {
    contentPackage: any | null
    originalContentPackage: any | null
    contentEdited: boolean
    zoneOverrides: Record<string, string>
    contextualImageUrl: string | null
    contextualImageMeta: ContextualUnsplashMeta | null
  }
  decorations: DecorationShape[]
  cloudConversationId: string | null
  cloudSnapshotId: string | null
}

export interface CreateTemplateDraftInput {
  title?: string
  kind: "single" | "grouped"
  chartType: SupportedChartType
  chartData: ExtendedChartData
  chartConfig?: ExtendedChartOptions
  uniformityMode?: "uniform" | "mixed"
  formatId: string
  customSnapshot?: FormatBlueprintRow | null
  stylePackId?: string | null
  contentPackage?: any | null
  originalContentPackage?: any | null
  contentEdited?: boolean
  zoneOverrides?: Record<string, string>
  contextualImageUrl?: string | null
  contextualImageMeta?: ContextualUnsplashMeta | null
  decorations?: DecorationShape[]
  cloudConversationId?: string | null
  cloudSnapshotId?: string | null
  replaceDraftId?: string | null
  bindActiveChatThread?: boolean
}

export type CreateDraftResult =
  | { ok: true; draft: TemplateDraft }
  | { ok: false; reason: "LIMIT_REACHED" | "FORMAT_NOT_FOUND" }

interface TemplateWorkspaceStore {
  drafts: TemplateDraft[]
  activeDraftId: string | null
  hasMigratedLegacySession: boolean

  getActiveDraft: () => TemplateDraft | null
  createDraft: (input: CreateTemplateDraftInput) => CreateDraftResult
  createDraftFromStandaloneChart: (
    formatId: string,
    replaceDraftId?: string | null
  ) => CreateDraftResult
  setActiveDraft: (draftId: string) => void
  duplicateDraft: (
    draftId: string,
    replaceDraftId?: string | null
  ) => CreateDraftResult
  deleteDraft: (draftId: string) => void
  remapActiveDraftTemplate: (formatId: string) => boolean
  switchActiveDraftChartKind: (kind: "single" | "grouped") => void
  updateActiveDraftTitle: (title: string) => void
  updateActiveDraftCloudMeta: (
    conversationId: string | null,
    snapshotId: string | null
  ) => void
  upsertDraftFromCloudRestore: (
    input: CreateTemplateDraftInput & { cloudConversationId: string }
  ) => TemplateDraft | null
  flushLiveCanvasToActiveDraft: () => void
  mountActiveDraftToLiveCanvas: (options?: { preservePreselectedFormat?: boolean }) => void
  detachActiveDraft: () => void
  clearActiveDraft: () => void
  clearAllDrafts: () => void
  reconcileWorkspaceOnHydration: () => void
}

function cloneJson<T>(val: T): T {
  if (val === null || val === undefined) return val
  return JSON.parse(JSON.stringify(val))
}

function generateDraftId(): string {
  return `tdraft-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

function getTemplateStoreLazy() {
  return require("@/lib/template-store").useTemplateStore
}

function getChatStoreLazy() {
  return require("@/lib/chat-store").useChatStore
}

function resolveCatalogFormat(formatId: string | null | undefined): FormatBlueprintRow | null {
  if (!formatId) return null
  const fmtStore = useFormatGalleryStore.getState()
  const cleanId = stripUnsavedFormatPrefix(formatId) || formatId
  return (
    findFormatInCatalog(cleanId, fmtStore.formats, fmtStore.userFormats, fmtStore.unsavedTemplates) ||
    findFormatInCatalog(formatId, fmtStore.formats, fmtStore.userFormats, fmtStore.unsavedTemplates) ||
    null
  )
}

function extractChartZoneFromFormat(format: FormatBlueprintRow | null): ChartZone | null {
  if (!format) return null
  const zones = (format.skeleton as any)?.zones || []
  return (
    zones.find(
      (z: any) => z?.type === "chart" || z?.role === "chart" || String(z?.id || "").startsWith("chart")
    ) || null
  )
}

function sanitizeTemplateChartConfig(
  rawConfig: ExtendedChartOptions | undefined,
  chartType: SupportedChartType,
  format: FormatBlueprintRow | null
): ExtendedChartOptions {
  const base = cloneJson(getDefaultConfigForType(chartType)) as any
  const merged: any = rawConfig ? cloneJson(rawConfig) : base

  // Template charts must never retain standalone chart canvas dimensions or standalone decorations
  delete merged.width
  delete merged.height
  delete merged.manualDimensions
  delete merged.dynamicDimension
  delete merged.templateDimensions
  delete merged.originalDimensions
  delete merged.formatData
  merged.responsive = true
  merged.decorationShapes = []

  // Keep embedded chart canvas background transparent so template card/zone styling shines through
  merged.background = {
    ...(merged.background || {}),
    type: "transparent",
    color: "transparent",
    opacity: 100,
  }

  // Apply chart zone padding/grid/legend defaults if present and not already customized
  const chartZone = extractChartZoneFromFormat(format)
  if (chartZone?.chartConfig) {
    if (typeof chartZone.chartConfig.padding === "number" && merged.layout?.padding === undefined) {
      merged.layout = { ...(merged.layout || {}), padding: chartZone.chartConfig.padding }
    }
    if (chartZone.chartConfig.legendPosition && merged.plugins?.legend) {
      if (chartZone.chartConfig.legendPosition === "none") {
        merged.plugins.legend.display = false
      } else {
        merged.plugins.legend.display = true
        merged.plugins.legend.position = chartZone.chartConfig.legendPosition
      }
    }
  }

  return merged as ExtendedChartOptions
}

export function buildDraftChartPayload(
  kind: "single" | "grouped",
  chartType: SupportedChartType,
  rawChartData: ExtendedChartData,
  rawConfig?: ExtendedChartOptions,
  uniformityMode: "uniform" | "mixed" = "uniform",
  format: FormatBlueprintRow | null = null
): TemplateDraftChart {
  const cleanConfig = sanitizeTemplateChartConfig(rawConfig, chartType, format)
  const labels = Array.isArray(rawChartData?.labels) ? [...rawChartData.labels] : []
  const rawDatasets = Array.isArray(rawChartData?.datasets) ? rawChartData.datasets : []

  const normalizedDatasets = (kind === "single" ? rawDatasets.slice(0, 1) : rawDatasets).map(
    (ds: any, idx: number) => {
      const cloned = cloneJson(ds)
      // Strip Chart Mode standalone cloud tracking metadata so Template Drafts stay 100% isolated
      delete cloned.sourceId
      delete cloned.sourceSnapshotId
      delete cloned.sourceTitle

      const dsType = (cloned.chartType || chartType) as SupportedChartType
      const dsLen = Array.isArray(cloned.data) ? cloned.data.length : 0
      const pointIds = ensurePointIds(
        cloned.pointIds,
        dsLen,
        cloned.label || `tpl_ds_${idx}`,
        isCoordinateChart(dsType)
      )

      return {
        ...cloned,
        chartType: dsType,
        mode: kind,
        ...(kind === "grouped" ? { groupId: "default" } : { groupId: undefined }),
        sliceLabels:
          Array.isArray(cloned.sliceLabels) && cloned.sliceLabels.length > 0
            ? [...cloned.sliceLabels]
            : [...labels],
        pointIds,
        chartConfig: cloneJson(cleanConfig),
      }
    }
  )

  return {
    kind,
    chartType,
    uniformityMode: kind === "grouped" ? uniformityMode : "uniform",
    chartData: {
      labels,
      datasets: normalizedDatasets,
    },
    chartConfig: cleanConfig,
  }
}

function isSnapshotModifiedFromCatalog(
  snapshot: FormatBlueprintRow | null,
  pristine: FormatBlueprintRow | null
): boolean {
  if (!snapshot) return false
  if (!pristine) return true
  try {
    const snapSkel = snapshot.skeleton as any
    const prisSkel = pristine.skeleton as any
    if ((snapSkel?.stylePackId || null) !== (prisSkel?.stylePackId || null)) return true
    if (JSON.stringify(snapSkel?.zones || []) !== JSON.stringify(prisSkel?.zones || [])) return true
    if (JSON.stringify(snapSkel?.colorPalette || {}) !== JSON.stringify(prisSkel?.colorPalette || {})) return true
    return false
  } catch {
    return true
  }
}

// Guard to prevent mount mutations from triggering passive idle flush
let isMountingDraft = false
// Ensure hydration reconciliation runs strictly once per app session
let hasReconciledWorkspaceOnHydration = false
// In-memory extra series backup when toggling Grouped -> Single -> Grouped within the same session
const groupedExtraSeriesBackup = new Map<string, any[]>()

export const useTemplateWorkspaceStore = create<TemplateWorkspaceStore>()(
  persist(
    (set, get) => ({
      drafts: [],
      activeDraftId: null,
      hasMigratedLegacySession: false,

      getActiveDraft: () => {
        const state = get()
        if (!state.activeDraftId) return null
        return state.drafts.find((d) => d.id === state.activeDraftId) || null
      },

      createDraft: (input) => {
        const state = get()
        const pristineFormat = resolveCatalogFormat(input.formatId)
        const resolvedFormat = input.customSnapshot || pristineFormat
        if (!resolvedFormat && !input.formatId) {
          return { ok: false, reason: "FORMAT_NOT_FOUND" }
        }

        // Flush outgoing edits before creating & switching to the new draft
        if (state.activeDraftId) {
          get().flushLiveCanvasToActiveDraft()
        }

        const latestState = get()
        const isReplacing = Boolean(
          input.replaceDraftId && latestState.drafts.some((d) => d.id === input.replaceDraftId)
        )
        if (!isReplacing && latestState.drafts.length >= MAX_LOCAL_TEMPLATE_DRAFTS) {
          return { ok: false, reason: "LIMIT_REACHED" }
        }

        const cleanFormatId = stripUnsavedFormatPrefix(input.formatId) || resolvedFormat?.id || input.formatId
        const draftChart = buildDraftChartPayload(
          input.kind,
          input.chartType,
          input.chartData,
          input.chartConfig,
          input.uniformityMode || "uniform",
          resolvedFormat
        )

        const derivedTitle =
          input.title?.trim() ||
          (draftChart.chartConfig?.plugins as any)?.title?.text ||
          draftChart.chartData.datasets[0]?.label ||
          `Template Chart ${latestState.drafts.length + 1}`

        let contentPackage = input.contentPackage ? cloneJson(input.contentPackage) : null
        if (!contentPackage && draftChart.chartData.datasets.length > 0) {
          try {
            contentPackage = extractContentFromChartData(
              draftChart.chartType,
              draftChart.chartData as any,
              draftChart.chartConfig as any
            )
          } catch (e) {
            console.warn("Failed to extract content package for new draft:", e)
          }
        }

        const rawBlueprintDecos = (resolvedFormat?.skeleton as any)?.decorations
        const initialDecorations = input.decorations
          ? cloneJson(input.decorations)
          : Array.isArray(rawBlueprintDecos)
          ? cloneJson(rawBlueprintDecos)
          : []

        const customSnapshot =
          input.customSnapshot && isSnapshotModifiedFromCatalog(input.customSnapshot, pristineFormat)
            ? cloneJson({ ...input.customSnapshot, id: cleanFormatId })
            : null

        const newDraft: TemplateDraft = {
          id: generateDraftId(),
          title: derivedTitle,
          updatedAt: Date.now(),
          chart: draftChart,
          template: {
            formatId: cleanFormatId,
            baseFormatName: resolvedFormat?.name || "Template",
            customSnapshot,
            stylePackId:
              input.stylePackId ??
              ((customSnapshot?.skeleton as any)?.stylePackId || null),
          },
          content: {
            contentPackage,
            originalContentPackage: input.originalContentPackage
              ? cloneJson(input.originalContentPackage)
              : contentPackage
              ? cloneJson({ ...contentPackage, zoneOverrides: {}, editedRoles: {} })
              : null,
            contentEdited: Boolean(input.contentEdited),
            zoneOverrides: input.zoneOverrides ? cloneJson(input.zoneOverrides) : {},
            contextualImageUrl: input.contextualImageUrl ?? null,
            contextualImageMeta: input.contextualImageMeta ?? null,
          },
          decorations: initialDecorations,
          cloudConversationId: input.cloudConversationId ?? null,
          cloudSnapshotId: input.cloudSnapshotId ?? null,
        }

        if (isReplacing && input.replaceDraftId) {
          useChartStore.getState().clearTemplateDraftUndoBuffer(input.replaceDraftId)
          groupedExtraSeriesBackup.delete(input.replaceDraftId)
        }

        const nextDrafts = isReplacing
          ? [newDraft, ...latestState.drafts.filter((d) => d.id !== input.replaceDraftId)]
          : [newDraft, ...latestState.drafts]

        set({
          drafts: nextDrafts,
          activeDraftId: newDraft.id,
        })

        // Mount onto live canvas and keep chat thread bound cleanly
        const inTemplateMode = getTemplateStoreLazy().getState().editorMode === "template"
        if (inTemplateMode) {
          get().mountActiveDraftToLiveCanvas({ preservePreselectedFormat: false })
        }
        try {
          if (input.bindActiveChatThread) {
            getChatStoreLazy().getState().rekeyActiveThread?.("template", newDraft.id)
          } else if (inTemplateMode) {
            getChatStoreLazy().getState().syncChatThread?.("template", newDraft.id)
          }
        } catch {}

        return { ok: true, draft: newDraft }
      },

      createDraftFromStandaloneChart: (formatId, replaceDraftId = null) => {
        const chartState = useChartStore.getState()
        const standalone =
          chartState.activeWorkspace === "template" && chartState.parkedStandaloneWorkspace
            ? chartState.parkedStandaloneWorkspace
            : chartState

        const kind: "single" | "grouped" = standalone.chartMode === "grouped" ? "grouped" : "single"
        let sourceChartData: ExtendedChartData
        let sourceConfig: ExtendedChartOptions
        let sourceType: SupportedChartType = standalone.chartType || "bar"
        let sourceTitle = standalone.chartTitle || "Converted Chart"
        let sourceUniformity: "uniform" | "mixed" = standalone.uniformityMode || "uniform"

        if (kind === "single") {
          const activeDs =
            standalone.chartData?.datasets?.[standalone.activeDatasetIndex] ||
            standalone.chartData?.datasets?.[0]
          if (!activeDs) {
            sourceChartData = { labels: [], datasets: [] }
            sourceConfig = standalone.chartConfig
          } else {
            sourceType = (activeDs.chartType || sourceType) as SupportedChartType
            sourceConfig = (activeDs.chartConfig || standalone.chartConfig) as ExtendedChartOptions
            sourceTitle =
              activeDs.sourceTitle ||
              (sourceConfig?.plugins as any)?.title?.text ||
              activeDs.label ||
              sourceTitle
            const labels =
              Array.isArray(activeDs.sliceLabels) && activeDs.sliceLabels.length > 0
                ? [...activeDs.sliceLabels]
                : [...(standalone.chartData?.labels || [])]
            sourceChartData = {
              labels,
              datasets: [cloneJson(activeDs)],
            }
          }
        } else {
          const activeGroup = standalone.groups?.find((g) => g.id === standalone.activeGroupId)
          const groupDatasets = (standalone.chartData?.datasets || []).filter(
            (ds: any) =>
              ds.groupId === standalone.activeGroupId ||
              (!ds.groupId && standalone.activeGroupId === "default")
          )
          sourceType = (activeGroup?.baseChartType || groupDatasets[0]?.chartType || sourceType) as SupportedChartType
          sourceConfig = (activeGroup?.chartConfig || standalone.chartConfig) as ExtendedChartOptions
          sourceUniformity = activeGroup?.uniformityMode || sourceUniformity
          sourceTitle =
            activeGroup?.name ||
            activeGroup?.sourceTitle ||
            (sourceConfig?.plugins as any)?.title?.text ||
            sourceTitle
          sourceChartData = {
            labels: [...(standalone.chartData?.labels || [])],
            datasets: cloneJson(groupDatasets),
          }
        }

        const result = get().createDraft({
          title: sourceTitle,
          kind,
          chartType: sourceType,
          chartData: sourceChartData,
          chartConfig: sourceConfig,
          uniformityMode: sourceUniformity,
          formatId,
          replaceDraftId,
        })

        if (result.ok) {
          const tplStore = getTemplateStoreLazy().getState()
          if (tplStore.editorMode !== "template") {
            tplStore.performEditorModeChange("template")
          } else {
            get().mountActiveDraftToLiveCanvas()
          }
        }

        return result
      },

      setActiveDraft: (draftId) => {
        const state = get()
        if (state.activeDraftId === draftId) return
        const target = state.drafts.find((d) => d.id === draftId)
        if (!target) return

        if (state.activeDraftId) {
          get().flushLiveCanvasToActiveDraft()
        }

        set({ activeDraftId: draftId })
        if (getTemplateStoreLazy().getState().editorMode === "template") {
          get().mountActiveDraftToLiveCanvas({ preservePreselectedFormat: false })
          try {
            getChatStoreLazy().getState().syncChatThread?.("template", draftId)
          } catch {}
        }
      },

      duplicateDraft: (draftId, replaceDraftId = null) => {
        const state = get()
        if (state.activeDraftId === draftId) {
          get().flushLiveCanvasToActiveDraft()
        }
        const latest = get()
        const source = latest.drafts.find((d) => d.id === draftId)
        if (!source) return { ok: false, reason: "FORMAT_NOT_FOUND" }

        return get().createDraft({
          title: `${source.title} (Copy)`,
          kind: source.chart.kind,
          chartType: source.chart.chartType,
          chartData: cloneJson(source.chart.chartData),
          chartConfig: cloneJson(source.chart.chartConfig),
          uniformityMode: source.chart.uniformityMode,
          formatId: source.template.formatId,
          customSnapshot: source.template.customSnapshot ? cloneJson(source.template.customSnapshot) : null,
          stylePackId: source.template.stylePackId,
          contentPackage: source.content.contentPackage ? cloneJson(source.content.contentPackage) : null,
          originalContentPackage: source.content.originalContentPackage
            ? cloneJson(source.content.originalContentPackage)
            : null,
          contentEdited: source.content.contentEdited,
          zoneOverrides: cloneJson(source.content.zoneOverrides),
          contextualImageUrl: source.content.contextualImageUrl,
          contextualImageMeta: source.content.contextualImageMeta
            ? cloneJson(source.content.contextualImageMeta)
            : null,
          decorations: cloneJson(source.decorations),
          cloudConversationId: null,
          cloudSnapshotId: null,
          replaceDraftId,
        })
      },

      deleteDraft: (draftId) => {
        const state = get()
        const remaining = state.drafts.filter((d) => d.id !== draftId)
        useChartStore.getState().clearTemplateDraftUndoBuffer(draftId)
        groupedExtraSeriesBackup.delete(draftId)

        const wasActive = state.activeDraftId === draftId
        const nextActiveId = wasActive ? remaining[0]?.id ?? null : state.activeDraftId

        set({
          drafts: remaining,
          activeDraftId: nextActiveId,
        })

        try {
          getChatStoreLazy().getState().deleteTemplateDraftThread?.(draftId)
        } catch {}

        if (wasActive && getTemplateStoreLazy().getState().editorMode === "template") {
          get().mountActiveDraftToLiveCanvas({ preservePreselectedFormat: false })
          try {
            getChatStoreLazy().getState().syncChatThread?.("template", nextActiveId)
          } catch {}
        }
      },

      remapActiveDraftTemplate: (formatId) => {
        const state = get()
        if (!state.activeDraftId) return false
        get().flushLiveCanvasToActiveDraft()

        const latest = get()
        const active = latest.drafts.find((d) => d.id === latest.activeDraftId)
        if (!active) return false

        const pristine = resolveCatalogFormat(formatId)
        if (!pristine) return false

        const cleanId = stripUnsavedFormatPrefix(pristine.id) || pristine.id
        const nextConfig = sanitizeTemplateChartConfig(
          active.chart.chartConfig,
          active.chart.chartType,
          pristine
        )
        const rawDecos = (pristine.skeleton as any)?.decorations
        const nextDecos = Array.isArray(rawDecos) ? cloneJson(rawDecos) : []
        const nextContentPackage = active.content.contentPackage
          ? { ...cloneJson(active.content.contentPackage), zoneOverrides: {} }
          : null

        const updatedDraft: TemplateDraft = {
          ...active,
          updatedAt: Date.now(),
          chart: {
            ...active.chart,
            chartConfig: nextConfig,
            chartData: {
              ...active.chart.chartData,
              datasets: (active.chart.chartData.datasets || []).map((ds: any) => ({
                ...ds,
                chartConfig: cloneJson(nextConfig),
              })),
            },
          },
          template: {
            formatId: cleanId,
            baseFormatName: pristine.name,
            customSnapshot: null,
            stylePackId: (pristine.skeleton as any)?.stylePackId || null,
          },
          content: {
            ...active.content,
            contentPackage: nextContentPackage,
            zoneOverrides: {},
          },
          decorations: nextDecos,
        }

        set({
          drafts: latest.drafts.map((d) => (d.id === active.id ? updatedDraft : d)),
        })

        if (getTemplateStoreLazy().getState().editorMode === "template") {
          get().mountActiveDraftToLiveCanvas()
        }
        return true
      },

      switchActiveDraftChartKind: (kind) => {
        const state = get()
        if (!state.activeDraftId) return
        get().flushLiveCanvasToActiveDraft()

        const latest = get()
        const active = latest.drafts.find((d) => d.id === latest.activeDraftId)
        if (!active || active.chart.kind === kind) return

        const labels = [...(active.chart.chartData.labels || [])]
        const currentDatasets = active.chart.chartData.datasets || []
        let nextDatasets: any[] = []

        if (kind === "single") {
          if (currentDatasets.length > 1) {
            groupedExtraSeriesBackup.set(active.id, cloneJson(currentDatasets.slice(1)))
          }
          const first = currentDatasets[0]
          if (first) {
            nextDatasets = [
              {
                ...cloneJson(first),
                mode: "single",
                groupId: undefined,
                sliceLabels:
                  Array.isArray(first.sliceLabels) && first.sliceLabels.length > 0
                    ? [...first.sliceLabels]
                    : labels,
              },
            ]
          }
        } else {
          const backedUp = groupedExtraSeriesBackup.get(active.id)
          groupedExtraSeriesBackup.delete(active.id)
          const first = currentDatasets[0]
            ? { ...cloneJson(currentDatasets[0]), mode: "grouped", groupId: "default" }
            : null
          if (backedUp && backedUp.length > 0 && first) {
            nextDatasets = [
              first,
              ...backedUp.map((ds) => ({ ...cloneJson(ds), mode: "grouped", groupId: "default" })),
            ]
          } else if (first) {
            nextDatasets = [first]
          }
        }

        const resolvedFormat = resolveCatalogFormat(active.template.formatId)
        const nextChart = buildDraftChartPayload(
          kind,
          active.chart.chartType,
          { labels, datasets: nextDatasets },
          active.chart.chartConfig,
          active.chart.uniformityMode,
          resolvedFormat
        )

        const updatedDraft: TemplateDraft = {
          ...active,
          updatedAt: Date.now(),
          chart: nextChart,
        }

        set({
          drafts: latest.drafts.map((d) => (d.id === active.id ? updatedDraft : d)),
        })

        if (getTemplateStoreLazy().getState().editorMode === "template") {
          get().mountActiveDraftToLiveCanvas()
        }
      },

      updateActiveDraftTitle: (title) => {
        const state = get()
        if (!state.activeDraftId) return
        const trimmed = title.trim()
        if (!trimmed) return

        set({
          drafts: state.drafts.map((d) =>
            d.id === state.activeDraftId ? { ...d, title: trimmed, updatedAt: Date.now() } : d
          ),
        })
        if (useChartStore.getState().activeWorkspace === "template") {
          useChartStore.setState({ chartTitle: trimmed })
        }
      },

      updateActiveDraftCloudMeta: (conversationId, snapshotId) => {
        const state = get()
        if (!state.activeDraftId) return
        set({
          drafts: state.drafts.map((d) =>
            d.id === state.activeDraftId
              ? {
                  ...d,
                  cloudConversationId: conversationId,
                  cloudSnapshotId: snapshotId,
                  updatedAt: Date.now(),
                }
              : d
          ),
        })
        if (useChartStore.getState().activeWorkspace === "template") {
          useChartStore.setState({ currentSnapshotId: snapshotId })
        }
      },

      upsertDraftFromCloudRestore: (input) => {
        const state = get()
        if (state.activeDraftId) {
          get().flushLiveCanvasToActiveDraft()
        }

        const latest = get()
        const existing = latest.drafts.find(
          (d) => d.cloudConversationId === input.cloudConversationId
        )

        const pristine = resolveCatalogFormat(input.formatId)
        const resolvedFormat = input.customSnapshot || pristine
        const cleanFormatId = stripUnsavedFormatPrefix(input.formatId) || resolvedFormat?.id || input.formatId
        const draftChart = buildDraftChartPayload(
          input.kind,
          input.chartType,
          input.chartData,
          input.chartConfig,
          input.uniformityMode || "uniform",
          resolvedFormat
        )

        const customSnapshot =
          input.customSnapshot && isSnapshotModifiedFromCatalog(input.customSnapshot, pristine)
            ? cloneJson({ ...input.customSnapshot, id: cleanFormatId })
            : null

        const draftPayload: TemplateDraft = {
          id: existing?.id || generateDraftId(),
          title: input.title?.trim() || existing?.title || "Saved Template",
          updatedAt: Date.now(),
          chart: draftChart,
          template: {
            formatId: cleanFormatId,
            baseFormatName: resolvedFormat?.name || existing?.template.baseFormatName || "Template",
            customSnapshot,
            stylePackId:
              input.stylePackId ??
              ((customSnapshot?.skeleton as any)?.stylePackId || null),
          },
          content: {
            contentPackage: input.contentPackage ? cloneJson(input.contentPackage) : null,
            originalContentPackage: input.originalContentPackage
              ? cloneJson(input.originalContentPackage)
              : input.contentPackage
              ? cloneJson({ ...input.contentPackage, zoneOverrides: {}, editedRoles: {} })
              : null,
            contentEdited: Boolean(input.contentEdited),
            zoneOverrides: input.zoneOverrides ? cloneJson(input.zoneOverrides) : {},
            contextualImageUrl: input.contextualImageUrl ?? null,
            contextualImageMeta: input.contextualImageMeta ?? null,
          },
          decorations: input.decorations ? cloneJson(input.decorations) : [],
          cloudConversationId: input.cloudConversationId,
          cloudSnapshotId: input.cloudSnapshotId ?? null,
        }

        let nextDrafts = latest.drafts.filter((d) => d.id !== draftPayload.id)
        if (nextDrafts.length >= MAX_LOCAL_TEMPLATE_DRAFTS) {
          // Evict oldest already-cloud-saved draft first, else oldest draft
          const cloudSaved = [...nextDrafts]
            .filter((d) => Boolean(d.cloudConversationId))
            .sort((a, b) => a.updatedAt - b.updatedAt)
          const evictTarget =
            cloudSaved[0] || [...nextDrafts].sort((a, b) => a.updatedAt - b.updatedAt)[0]
          if (evictTarget) {
            useChartStore.getState().clearTemplateDraftUndoBuffer(evictTarget.id)
            nextDrafts = nextDrafts.filter((d) => d.id !== evictTarget.id)
          }
        }

        set({
          drafts: [draftPayload, ...nextDrafts],
          activeDraftId: draftPayload.id,
        })

        return draftPayload
      },

      flushLiveCanvasToActiveDraft: () => {
        if (isMountingDraft) return
        const tplStore = getTemplateStoreLazy().getState()
        if (tplStore.editorMode !== "template") return

        const state = get()
        if (!state.activeDraftId) return
        const existing = state.drafts.find((d) => d.id === state.activeDraftId)
        if (!existing) return

        const chartState = useChartStore.getState()
        if (chartState.activeWorkspace !== "template") return

        const fmtState = useFormatGalleryStore.getState()
        const decoState = useDecorationStore.getState()

        const resolvedConfig = chartState.getActiveChartConfig?.() ?? chartState.chartConfig
        const kind: "single" | "grouped" = chartState.chartMode === "grouped" ? "grouped" : "single"
        const pristine = resolveCatalogFormat(existing.template.formatId)
        const activeSnapshot = fmtState.selectedFormatSnapshot
        const cleanFormatId =
          stripUnsavedFormatPrefix(fmtState.selectedFormatId || existing.template.formatId) ||
          existing.template.formatId

        const nextCustomSnapshot =
          activeSnapshot && isSnapshotModifiedFromCatalog(activeSnapshot, pristine)
            ? cloneJson({ ...activeSnapshot, id: cleanFormatId })
            : null

        const nextStylePackId =
          ((activeSnapshot?.skeleton as any)?.stylePackId as string | undefined) || null

        const liveDecorations =
          decoState.activeMode === "template" ? decoState.shapes : decoState.templateShapes

        const updated: TemplateDraft = {
          ...existing,
          title: chartState.chartTitle || existing.title,
          updatedAt: Date.now(),
          chart: {
            kind,
            chartType: chartState.chartType,
            uniformityMode: chartState.uniformityMode,
            chartData: cloneJson(chartState.chartData),
            chartConfig: cloneJson(resolvedConfig),
          },
          template: {
            formatId: cleanFormatId,
            baseFormatName: activeSnapshot?.name || pristine?.name || existing.template.baseFormatName,
            customSnapshot: nextCustomSnapshot,
            stylePackId: nextStylePackId,
          },
          content: {
            contentPackage: fmtState.contentPackage ? cloneJson(fmtState.contentPackage) : null,
            originalContentPackage: fmtState.originalContentPackage
              ? cloneJson(fmtState.originalContentPackage)
              : null,
            contentEdited: fmtState.contentEdited,
            zoneOverrides: cloneJson(fmtState.zoneContentOverrides || {}),
            contextualImageUrl: fmtState.contextualImageUrl,
            contextualImageMeta: fmtState.contextualImageMeta
              ? cloneJson(fmtState.contextualImageMeta)
              : null,
          },
          decorations: cloneJson(liveDecorations || []),
          cloudSnapshotId: chartState.currentSnapshotId ?? existing.cloudSnapshotId,
        }

        set({
          drafts: state.drafts.map((d) => (d.id === existing.id ? updated : d)),
        })
      },

      mountActiveDraftToLiveCanvas: (options) => {
        isMountingDraft = true
        try {
          const state = get()
          const active = state.activeDraftId
            ? state.drafts.find((d) => d.id === state.activeDraftId) || null
            : null

          const chartStore = useChartStore.getState()
          const decoStore = useDecorationStore.getState()
          const fmtStore = useFormatGalleryStore.getState()

          if (!active) {
            // Empty Template Mode (shows TemplateWelcomeScreen / empty Template composer)
            chartStore.enterTemplateWorkspace(null, null, null, null)
            const keepPreselected = Boolean(
              options?.preservePreselectedFormat &&
                fmtStore.selectedFormatId &&
                !fmtStore.contentPackage
            )
            useFormatGalleryStore.setState({
              selectedFormatId: keepPreselected ? fmtStore.selectedFormatId : null,
              selectedChartType: keepPreselected ? fmtStore.selectedChartType : null,
              selectedFormatSnapshot: keepPreselected ? fmtStore.selectedFormatSnapshot : null,
              contentPackage: null,
              originalContentPackage: null,
              contentEdited: false,
              zoneContentOverrides: {},
              contextualImageUrl: null,
              contextualImageMeta: null,
              selectedZoneId: null,
              editingZoneId: null,
              hoveredZoneId: null,
              isResizeMode: false,
              isGalleryOpen: false,
            })
            decoStore.setActiveMode("template")
            decoStore.setShapes([], "template")
            decoStore.clearShapeHistory()
            return
          }

          const pristine = resolveCatalogFormat(active.template.formatId)
          const blueprint = active.template.customSnapshot
            ? cloneJson(active.template.customSnapshot)
            : pristine
            ? cloneJson(pristine)
            : null

          chartStore.enterTemplateWorkspace(
            cloneJson(active.chart),
            active.title,
            active.cloudSnapshotId,
            active.id
          )

          useFormatGalleryStore.setState({
            selectedFormatId: active.template.formatId,
            selectedChartType: active.chart.chartType,
            selectedFormatSnapshot: blueprint,
            contentPackage: active.content.contentPackage
              ? cloneJson(active.content.contentPackage)
              : null,
            originalContentPackage: active.content.originalContentPackage
              ? cloneJson(active.content.originalContentPackage)
              : null,
            contentEdited: active.content.contentEdited,
            zoneContentOverrides: cloneJson(active.content.zoneOverrides || {}),
            contextualImageUrl: active.content.contextualImageUrl,
            contextualImageMeta: active.content.contextualImageMeta
              ? cloneJson(active.content.contextualImageMeta)
              : null,
            selectedZoneId: null,
            editingZoneId: null,
            hoveredZoneId: null,
            isResizeMode: false,
            isGalleryOpen: false,
          })

          decoStore.setActiveMode("template")
          decoStore.setShapes(cloneJson(active.decorations || []), "template")
          decoStore.clearShapeHistory()
        } finally {
          isMountingDraft = false
        }
      },

      detachActiveDraft: () => {
        const state = get()
        if (state.activeDraftId) {
          get().flushLiveCanvasToActiveDraft()
        }
        set({ activeDraftId: null })
        if (getTemplateStoreLazy().getState().editorMode === "template") {
          get().mountActiveDraftToLiveCanvas({ preservePreselectedFormat: false })
          try {
            getChatStoreLazy().getState().syncChatThread?.("template", null)
          } catch {}
        }
      },

      clearActiveDraft: () => {
        const state = get()
        if (!state.activeDraftId) return
        get().deleteDraft(state.activeDraftId)
      },

      clearAllDrafts: () => {
        const state = get()
        for (const d of state.drafts) {
          useChartStore.getState().clearTemplateDraftUndoBuffer(d.id)
          groupedExtraSeriesBackup.delete(d.id)
        }
        set({ drafts: [], activeDraftId: null })
        try {
          getChatStoreLazy().getState().clearThreadsForMode?.("template")
        } catch {}
        if (getTemplateStoreLazy().getState().editorMode === "template") {
          get().mountActiveDraftToLiveCanvas({ preservePreselectedFormat: false })
        }
      },

      reconcileWorkspaceOnHydration: () => {
        if (hasReconciledWorkspaceOnHydration) return
        hasReconciledWorkspaceOnHydration = true
        const state = get()
        const tplStore = getTemplateStoreLazy().getState()
        const chartStore = useChartStore.getState()
        const fmtStore = useFormatGalleryStore.getState()
        const decoStore = useDecorationStore.getState()

        // Zero-data-loss upgrade migration: if user upgraded while in an active template session
        if (
          !state.hasMigratedLegacySession &&
          state.drafts.length === 0 &&
          tplStore.editorMode === "template" &&
          fmtStore.selectedFormatId &&
          chartStore.chartData?.datasets?.length > 0
        ) {
          const kind: "single" | "grouped" =
            chartStore.chartMode === "grouped" ? "grouped" : "single"
          const activeConfig = chartStore.getActiveChartConfig?.() ?? chartStore.chartConfig
          const migrated = get().createDraft({
            title: chartStore.chartTitle || fmtStore.selectedFormatSnapshot?.name || "Template Draft",
            kind,
            chartType: chartStore.chartType || "bar",
            chartData: cloneJson(chartStore.chartData),
            chartConfig: cloneJson(activeConfig),
            uniformityMode: chartStore.uniformityMode || "uniform",
            formatId: stripUnsavedFormatPrefix(fmtStore.selectedFormatId) || fmtStore.selectedFormatId,
            customSnapshot: fmtStore.selectedFormatSnapshot
              ? cloneJson(fmtStore.selectedFormatSnapshot)
              : null,
            contentPackage: fmtStore.contentPackage ? cloneJson(fmtStore.contentPackage) : null,
            originalContentPackage: fmtStore.originalContentPackage
              ? cloneJson(fmtStore.originalContentPackage)
              : null,
            contentEdited: fmtStore.contentEdited,
            zoneOverrides: cloneJson(fmtStore.zoneContentOverrides || {}),
            contextualImageUrl: fmtStore.contextualImageUrl,
            contextualImageMeta: fmtStore.contextualImageMeta
              ? cloneJson(fmtStore.contextualImageMeta)
              : null,
            decorations: cloneJson(decoStore.templateShapes || []),
          })
          set({ hasMigratedLegacySession: true })
          if (migrated.ok) {
            // Reset standalone Chart Mode so migrated template data doesn't duplicate into Chart Mode
            chartStore.resetStandaloneWorkspace()
          }
        } else if (!state.hasMigratedLegacySession) {
          set({ hasMigratedLegacySession: true })
        }

        // Normalize editorMode <-> generateMode lockstep on hydration
        const desiredGenerateMode: "chart" | "format" =
          tplStore.editorMode === "template" ? "format" : "chart"
        if (tplStore.generateMode !== desiredGenerateMode) {
          getTemplateStoreLazy().setState({ generateMode: desiredGenerateMode })
        }

        if (tplStore.editorMode === "template") {
          get().mountActiveDraftToLiveCanvas({ preservePreselectedFormat: true })
          try {
            getChatStoreLazy().getState().reconcileAfterHydration?.("template", get().activeDraftId)
          } catch {}
        } else {
          chartStore.exitTemplateWorkspace()
          decoStore.setActiveMode("chart")
          try {
            getChatStoreLazy().getState().reconcileAfterHydration?.("chart")
          } catch {}
        }
      },
    }),
    {
      name: (() => {
        if (typeof window !== "undefined") {
          const userId = localStorage.getItem("user-id") || "anonymous"
          return `template-workspace-${userId}`
        }
        return "template-workspace-anonymous"
      })(),
      storage:
        typeof window !== "undefined" ? createExpiringStorage("template-workspace") : undefined,
      version: 1,
      partialize: (state) => ({
        drafts: state.drafts,
        activeDraftId: state.activeDraftId,
        hasMigratedLegacySession: state.hasMigratedLegacySession,
      }),
    }
  )
)

// Passive one-way 800ms debounced checkpoint flush (NEVER writes back to canvas stores)
if (typeof window !== "undefined") {
  let flushTimer: ReturnType<typeof setTimeout> | null = null

  const schedulePassiveFlush = () => {
    if (isMountingDraft) return
    const tplState = getTemplateStoreLazy().getState()
    if (tplState.editorMode !== "template") return
    if (!useTemplateWorkspaceStore.getState().activeDraftId) return

    if (flushTimer) clearTimeout(flushTimer)
    flushTimer = setTimeout(() => {
      flushTimer = null
      useTemplateWorkspaceStore.getState().flushLiveCanvasToActiveDraft()
    }, 800)
  }

  useChartStore.subscribe((state) => {
    if (state.activeWorkspace === "template") schedulePassiveFlush()
  })
  useFormatGalleryStore.subscribe(() => {
    schedulePassiveFlush()
  })
  useDecorationStore.subscribe((state) => {
    if (state.activeMode === "template") schedulePassiveFlush()
  })

  const flushImmediately = () => {
    if (flushTimer) {
      clearTimeout(flushTimer)
      flushTimer = null
    }
    useTemplateWorkspaceStore.getState().flushLiveCanvasToActiveDraft()
  }

  window.addEventListener("pagehide", flushImmediately)
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushImmediately()
  })

  // Guarantee active Template Draft always mounts if template-workspace-store or format-gallery-store hydrates after mount
  const ensureMountedPostHydration = () => {
    if (!hasReconciledWorkspaceOnHydration) return
    const tplState = getTemplateStoreLazy().getState()
    const wsState = useTemplateWorkspaceStore.getState()
    if (tplState.editorMode === "template" && wsState.activeDraftId) {
      const fmtState = useFormatGalleryStore.getState()
      const activeDraft = wsState.getActiveDraft()
      if (
        activeDraft &&
        (!fmtState.selectedFormatId ||
          fmtState.selectedFormatId !== activeDraft.template.formatId ||
          !fmtState.selectedFormatSnapshot ||
          useChartStore.getState().activeWorkspace !== "template")
      ) {
        wsState.mountActiveDraftToLiveCanvas({ preservePreselectedFormat: false })
        try {
          getChatStoreLazy().getState().reconcileAfterHydration?.("template", activeDraft.id)
        } catch {}
      }
    }
  }

  const fmtPersist = (useFormatGalleryStore as any)?.persist
  if (fmtPersist?.onFinishHydration) {
    fmtPersist.onFinishHydration(ensureMountedPostHydration)
  }
  const tplWsPersist = (useTemplateWorkspaceStore as any)?.persist
  if (tplWsPersist?.onFinishHydration) {
    tplWsPersist.onFinishHydration(ensureMountedPostHydration)
  }
}
