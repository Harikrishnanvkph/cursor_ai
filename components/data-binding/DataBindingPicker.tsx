"use client"

import React, { useMemo, useState, useEffect, useRef } from "react"
import {
  Database,
  Copy,
  Check,
  Sparkles,
  Code2,
  SlidersHorizontal,
  Image as ImageIcon,
  Loader2,
  Unlink,
  ChevronDown,
  ChevronUp,
  Search,
  AlertCircle,
  X,
  GripVertical,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { toast } from "sonner"
import {
  configToExpression,
  discoverBindableData,
  expressionToConfig,
  resolveAndHydrateEntityAssets,
  resolveBindingConfig,
  resolveExpression,
  useLiveChartBindingContext,
  validateBindingExpression,
  type BindingFormatOptions,
  type BindingSelector,
  type CustomAiOutputType,
  type DataBindingConfig,
  type DatasetScope,
  type MissingRecordBehavior,
  type NormalizedBindingContext,
  type NumberFormatKind,
} from "@/lib/data-binding"
import { getProxiedImageUrl } from "@/lib/utils/image-proxy-utils"
import { resolveSemanticIconSvg } from "@/lib/elements/semantic-icons"
import { sanitizeSVG } from "@/lib/utils/sanitize"
import { cn } from "@/lib/utils"

export interface DataBindingApplyResult {
  expression: string
  config: DataBindingConfig
  missingBehavior: MissingRecordBehavior
  /** 'replace' replaces target text (default); 'append' appends after existing text */
  action?: "replace" | "append"
}

export interface DataBindingPickerProps {
  /** 'token' binds inline `{{...}}`; 'config' binds structured DataBindingConfig (images/stats) */
  mode?: "token" | "config"
  /** When true (token mode), primary button replaces content and a secondary "+ Append" button is offered */
  allowAppend?: boolean
  /** Optional target hint to prioritize relevant properties */
  targetKind?: "any" | "text" | "image" | "stat" | "color" | "number" | "icon"
  /** Blueprint authoring mode (FormatBuilder): uses abstract Rank 1..10 slots instead of live chart data */
  blueprintMode?: boolean
  /** Existing structured binding when editing a bound slot */
  initialConfig?: DataBindingConfig | null
  /** Initial missing behavior for the slot */
  initialMissingBehavior?: MissingRecordBehavior
  /** Optional explicit context (defaults to live chart store context) */
  bindingContext?: NormalizedBindingContext | null
  /** Called when user clicks Insert / Apply */
  onApply: (result: DataBindingApplyResult) => void
  /** Optional clear/unbind callback for structured slots */
  onClear?: () => void
  /** Optional close callback (renders compact close button in header) */
  onClose?: () => void
  /** Optional header mousedown handler for dragging/panning the floating popover */
  onHeaderMouseDown?: (e: React.MouseEvent) => void
  /** Visual theme ('light' for editor popovers, 'dark' for FormatBuilder) */
  theme?: "light" | "dark"
  /** Optional compact className */
  className?: string
}

type DomainTab = "record" | "stats" | "chart" | "ai" | "theme"
type AddressingMode = "rank" | "rankAsc" | "display" | "point" | "id"

const CORE_TEXT_PROPERTY_KEYS = new Set(["name", "value", "percentage", "rank"])
const CORE_NUMBER_PROPERTY_KEYS = new Set(["percentOfMax", "percentage", "value", "rank", "seriesDelta", "seriesChangePct"])
const BLUEPRINT_POSITIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const
const COLOR_PROPERTY_OPTIONS = [
  { key: "color", label: "Slice / Bar Color" },
  { key: "borderColor", label: "Border Color" },
]
const THEME_COLOR_PROPERTY_OPTIONS = [
  { key: "primary", label: "Theme Primary" },
  { key: "secondary", label: "Theme Secondary" },
  { key: "accent", label: "Theme Accent" },
  { key: "background", label: "Theme Background" },
  { key: "text", label: "Theme Text" },
]
const IMAGE_PROPERTY_OPTIONS = [
  { key: "image", label: "Primary Image / Portrait" },
  { key: "logo", label: "Company / Brand Logo" },
  { key: "flag", label: "Country Flag" },
]
const BLUEPRINT_NUMBER_PROPERTY_OPTIONS = [
  { key: "percentOfMax", label: "Percent of Leader (0–100)" },
  { key: "percentage", label: "Share of Total (%)" },
  { key: "value", label: "Raw Value" },
  { key: "seriesDelta", label: "Series Delta (S2 − S1)" },
  { key: "seriesChangePct", label: "Series Change (%)" },
]
const AI_ICON_PROPERTY_OPTIONS = [
  { key: "stat(1).icon", label: "KPI #1 Icon (Semantic)" },
  { key: "stat(2).icon", label: "KPI #2 Icon (Semantic)" },
  { key: "stat(3).icon", label: "KPI #3 Icon (Semantic)" },
  { key: "calloutIcon", label: "Callout / Takeaway Icon" },
  { key: "topicIcon", label: "Topic Header Icon" },
]
const AI_PROMPT_SUGGESTIONS = [
  { label: "Headline", prompt: "Generate a compelling headline about the key trend" },
  { label: "Key Insight", prompt: "Write one surprising analytical insight from the data" },
  { label: "Summary", prompt: "Write 2 concise sentences explaining the main finding" },
  { label: "Compare Top 2", prompt: "Compare the top two entries with exact figures" },
  { label: "Source Note", prompt: "Include the verified data source and timeframe" },
] as const
const AI_KPI_EXTRA_OPTIONS = [
  { key: "stat(1).value", label: "KPI #1 Value (Smart Auto)" },
  { key: "stat(1).label", label: "KPI #1 Label" },
  { key: "stat(1).subtext", label: "KPI #1 Subtext" },
  { key: "stat(1).icon", label: "KPI #1 Icon" },
  { key: "stat(2).value", label: "KPI #2 Value (Smart Auto)" },
  { key: "stat(2).label", label: "KPI #2 Label" },
  { key: "stat(3).value", label: "KPI #3 Value (Smart Auto)" },
  { key: "stat(3).label", label: "KPI #3 Label" },
  { key: "calloutIcon", label: "AI Callout Icon" },
  { key: "topicIcon", label: "AI Topic Icon" },
]
const BLUEPRINT_TEXT_PROPERTY_OPTIONS = [
  { key: "name", label: "Name / Label" },
  { key: "value", label: "Value" },
  { key: "percentage", label: "Percentage Share (%)" },
  { key: "percentOfMax", label: "Percent of Max (0–100)" },
  { key: "deltaFromMax", label: "Delta vs Leader" },
  { key: "rank", label: "Rank (#)" },
  { key: "initials", label: "Initials (Monogram)" },
  { key: "unit", label: "Unit" },
  { key: "meta.subtitle", label: "Subtitle" },
  { key: "meta.company", label: "Company / Org" },
  { key: "meta.category", label: "Category" },
  { key: "meta.badge", label: "Badge" },
  { key: "url", label: "Associated URL" },
]

export function DataBindingPicker({
  mode = "token",
  allowAppend = false,
  targetKind = "any",
  blueprintMode = false,
  initialConfig,
  initialMissingBehavior,
  bindingContext: propContext,
  onApply,
  onClear,
  onClose,
  onHeaderMouseDown,
  theme = "light",
  className,
}: DataBindingPickerProps) {
  const liveContext = useLiveChartBindingContext()
  const context = propContext ?? liveContext
  const isDark = theme === "dark"

  // Determine initial state from initialConfig or targetKind
  const defaultDomain: DomainTab =
    targetKind === "image"
      ? "record"
      : targetKind === "color"
        ? initialConfig?.selector.domain === "theme"
          ? "theme"
          : "record"
        : targetKind === "icon"
          ? initialConfig?.selector.domain === "record"
            ? "record"
            : "ai"
          : initialConfig?.selector.domain === "stats"
            ? "stats"
            : initialConfig?.selector.domain === "chart"
              ? "chart"
              : initialConfig?.selector.domain === "ai"
                ? "ai"
                : initialConfig?.selector.domain === "theme"
                  ? "theme"
                  : targetKind === "stat" && !initialConfig
                    ? "stats"
                    : "record"

  const defaultAddressing: AddressingMode =
    initialConfig?.selector.domain === "record"
      ? initialConfig.selector.mode === "rankAsc" ||
        initialConfig.selector.mode === "display" ||
        initialConfig.selector.mode === "point" ||
        (initialConfig.selector.mode === "id" && !blueprintMode)
        ? initialConfig.selector.mode
        : "rank"
      : "rank"

  const defaultPosition =
    initialConfig?.selector.domain === "record" &&
    "position" in initialConfig.selector
      ? initialConfig.selector.mode === "index"
        ? initialConfig.selector.position + 1
        : initialConfig.selector.position
      : 1

  const defaultRecordId =
    initialConfig?.selector.domain === "record" && initialConfig.selector.mode === "id"
      ? initialConfig.selector.id
      : ""

  const initialPropertyFromConfig =
    initialConfig?.selector.domain === "ai" && initialConfig.selector.statPosition
      ? `stat(${initialConfig.selector.statPosition}).${initialConfig.property || "value"}`
      : initialConfig?.selector.domain === "record" && initialConfig.property === "subtitle"
        ? "meta.subtitle"
        : initialConfig?.property

  const defaultProperty =
    initialPropertyFromConfig ||
    (targetKind === "image"
      ? "image"
      : targetKind === "color"
        ? defaultDomain === "theme"
          ? "primary"
          : "color"
        : targetKind === "icon"
          ? defaultDomain === "record"
            ? "icon"
            : "stat(1).icon"
          : targetKind === "number"
            ? "percentOfMax"
            : targetKind === "stat"
              ? "max"
              : defaultDomain === "stats"
                ? "sum"
                : defaultDomain === "chart"
                  ? "title"
                  : defaultDomain === "ai"
                    ? "punchyTitle"
                    : defaultDomain === "theme"
                      ? "primary"
                      : "name")

  const [inputMode, setInputMode] = useState<"visual" | "manual">("visual")
  const [domain, setDomain] = useState<DomainTab>(defaultDomain)
  const [datasetIndex, setDatasetIndex] = useState<number>(() => {
    if (initialConfig?.dataset?.type === "number") {
      return Math.max(0, initialConfig.dataset.value - 1)
    }
    return 0
  })
  const [addressing, setAddressing] = useState<AddressingMode>(defaultAddressing)
  const [position, setPosition] = useState<number>(defaultPosition)
  const [selectedRecordId, setSelectedRecordId] = useState<string>(defaultRecordId)
  const [property, setProperty] = useState<string>(defaultProperty)
  const [aiSubMode, setAiSubMode] = useState<"preset" | "custom">(() =>
    initialConfig?.selector.domain === "ai" && initialConfig.selector.promptText ? "custom" : "preset"
  )
  const [customPrompt, setCustomPrompt] = useState<string>(() =>
    initialConfig?.selector.domain === "ai" && initialConfig.selector.promptText
      ? initialConfig.selector.promptText
      : ""
  )
  const [customOutputType, setCustomOutputType] = useState<CustomAiOutputType>(() =>
    initialConfig?.selector.domain === "ai" && initialConfig.selector.outputType
      ? initialConfig.selector.outputType
      : "auto"
  )
  const [searchQuery, setSearchQuery] = useState<string>("")

  // Formatting options
  const [prefix, setPrefix] = useState<string>(initialConfig?.format?.prefix ?? "")
  const [suffix, setSuffix] = useState<string>(initialConfig?.format?.suffix ?? "")
  const [numberFormat, setNumberFormat] = useState<NumberFormatKind>(
    initialConfig?.format?.numberFormat ?? "auto"
  )
  const [decimals, setDecimals] = useState<string>(
    initialConfig?.format?.decimals !== undefined && initialConfig?.format?.decimals !== null
      ? String(initialConfig.format.decimals)
      : ""
  )
  const [currency, setCurrency] = useState<string>(initialConfig?.format?.currency ?? "USD")
  const [fallback, setFallback] = useState<string>(initialConfig?.format?.fallback ?? "")
  const [fallbackImageUrl, setFallbackImageUrl] = useState<string>(
    initialConfig?.fallbackImageUrl ?? ""
  )
  const [preservedAlpha, setPreservedAlpha] = useState<number | null>(
    initialConfig?.format?.alpha ?? null
  )
  const [preservedContrastText, setPreservedContrastText] = useState<boolean>(
    Boolean(initialConfig?.format?.contrastText)
  )
  const [preservedClamp, setPreservedClamp] = useState<[number, number] | null>(
    initialConfig?.format?.clamp ?? null
  )
  const [preservedTruncate] = useState<number | null>(
    initialConfig?.format?.truncate ?? null
  )
  const [preservedTextTransform] = useState<BindingFormatOptions["textTransform"] | null>(
    initialConfig?.format?.textTransform ?? null
  )
  const [missingBehavior, setMissingBehavior] = useState<MissingRecordBehavior>(
    initialMissingBehavior ?? initialConfig?.missingBehavior ?? "fallback"
  )
  const [showAdvancedFormat, setShowAdvancedFormat] = useState<boolean>(false)

  // Manual expression state
  const [manualExpr, setManualExpr] = useState<string>(() =>
    initialConfig ? configToExpression(initialConfig) : ""
  )
  const [copied, setCopied] = useState(false)
  const [isResolvingAssets, setIsResolvingAssets] = useState(false)

  // Discover bindable schema from live context
  const catalog = useMemo(
    () => discoverBindableData(context, { searchQuery }),
    [context, searchQuery]
  )

  const activeDsCatalog = catalog.datasets[datasetIndex] ?? catalog.datasets[0]
  const activeDataset = context.datasets[datasetIndex] ?? context.datasets[0]

  // Keep selectedRecordId valid when switching into 'id' addressing mode
  useEffect(() => {
    if (addressing === "id" && !selectedRecordId && activeDsCatalog?.recordsByRank?.[0]) {
      setSelectedRecordId(activeDsCatalog.recordsByRank[0].id)
    }
  }, [addressing, selectedRecordId, activeDsCatalog])

  // Record options based on current addressing mode
  const recordOptions = useMemo(() => {
    if (!activeDsCatalog) return []
    switch (addressing) {
      case "display":
        return activeDsCatalog.recordsByDisplay
      case "point":
        return activeDsCatalog.recordsByRow
      case "rankAsc":
        return [...activeDsCatalog.recordsByRank].sort((a, b) => a.rankAsc - b.rankAsc)
      case "rank":
      case "id":
      default:
        return activeDsCatalog.recordsByRank
    }
  }, [activeDsCatalog, addressing])

  // Property options dynamically filtered by targetKind, blueprintMode, and actual dataset population
  const basePropertyOptions = useMemo(() => {
    if (domain === "theme") {
      return THEME_COLOR_PROPERTY_OPTIONS
    }
    if (domain === "record") {
      if (targetKind === "color") {
        return COLOR_PROPERTY_OPTIONS
      }

      if (targetKind === "image") {
        return IMAGE_PROPERTY_OPTIONS
      }

      if (targetKind === "icon") {
        return [{ key: "icon", label: "Point Icon" }]
      }

      if (targetKind === "number") {
        if (blueprintMode) {
          return BLUEPRINT_NUMBER_PROPERTY_OPTIONS
        }
        const discoveredNums = (activeDsCatalog?.properties || []).filter(
          (p) => p.category === "number" && (CORE_NUMBER_PROPERTY_KEYS.has(p.key) || p.isPopulated || initialConfig?.property === p.key)
        )
        return discoveredNums.length > 0
          ? discoveredNums.map((p) => ({ key: p.key, label: p.label }))
          : BLUEPRINT_NUMBER_PROPERTY_OPTIONS
      }

      if (blueprintMode) {
        return BLUEPRINT_TEXT_PROPERTY_OPTIONS
      }

      const discovered = activeDsCatalog?.properties || []

      // Text / Stat elements: exclude image & color properties, and only show optional metadata
      // (unit, url, customLabel, meta.*) when actually present in the chart data.
      if (discovered.length > 0) {
        const filtered = discovered.filter((p) => {
          if (targetKind === "text" || targetKind === "stat") {
            if (p.category === "image" || p.category === "color") return false
          }
          if (CORE_TEXT_PROPERTY_KEYS.has(p.key)) return true
          if (initialConfig?.property === p.key) return true
          return p.isPopulated
        })
        if (filtered.length > 0) {
          return filtered.map((p) => ({
            key: p.key,
            label: p.label,
            category: p.category,
            isPopulated: p.isPopulated,
          }))
        }
      }
      return [
        { key: "name", label: "Name / Label", category: "text" as const, isPopulated: true },
        { key: "value", label: "Value", category: "number" as const, isPopulated: true },
        { key: "percentage", label: "Percentage Share (%)", category: "number" as const, isPopulated: true },
        { key: "rank", label: "Rank (#)", category: "number" as const, isPopulated: true },
      ]
    }
    if (domain === "stats") {
      return (
        activeDsCatalog?.stats || [
          { key: "sum", label: "Total (Sum)", value: null },
          { key: "avg", label: "Average", value: null },
          { key: "median", label: "Median", value: null },
          { key: "min", label: "Minimum", value: null },
          { key: "max", label: "Maximum", value: null },
          { key: "range", label: "Range (Max − Min)", value: null },
          { key: "count", label: "Count", value: null },
        ]
      ).map((s) => ({ key: s.key, label: s.label }))
    }
    if (domain === "chart") {
      if (blueprintMode) {
        return catalog.chartProperties.map((p) => ({ key: p.key, label: p.label }))
      }
      const populated = catalog.chartProperties.filter(
        (p) => Boolean(p.value) || p.key === "title" || p.key === "subtitle" || initialConfig?.property === p.key
      )
      return (populated.length > 0 ? populated : catalog.chartProperties).map((p) => ({
        key: p.key,
        label: p.label,
      }))
    }
    if (targetKind === "icon") {
      return AI_ICON_PROPERTY_OPTIONS
    }
    if (blueprintMode) {
      return [...catalog.aiProperties.map((p) => ({ key: p.key, label: p.label })), ...AI_KPI_EXTRA_OPTIONS]
    }
    const populatedAi = catalog.aiProperties.filter(
      (p) => Boolean(p.value) || p.key === "punchyTitle" || p.key === "summary" || initialConfig?.property === p.key
    )
    const baseAi = (populatedAi.length > 0 ? populatedAi : catalog.aiProperties).map((p) => ({
      key: p.key,
      label: p.label,
    }))
    return [...baseAi, ...AI_KPI_EXTRA_OPTIONS]
  }, [domain, targetKind, blueprintMode, activeDsCatalog, activeDataset, catalog, initialConfig?.property])

  const propertyOptions = useMemo(() => {
    if (
      property &&
      !(domain === "ai" && aiSubMode === "custom") &&
      !basePropertyOptions.some((o) => o.key === property)
    ) {
      return [...basePropertyOptions, { key: property, label: property }]
    }
    return basePropertyOptions
  }, [basePropertyOptions, property, domain, aiSubMode])

  const bodyRef = useRef<HTMLDivElement>(null)

  // Reset property sensibly when switching domain tabs
  const handleDomainChange = (next: DomainTab) => {
    setDomain(next)
    bodyRef.current?.scrollTo({ top: 0 })
    if (next === "record") {
      setProperty(
        targetKind === "image"
          ? "image"
          : targetKind === "icon"
            ? "icon"
            : targetKind === "color"
              ? "color"
              : targetKind === "number"
                ? "percentOfMax"
                : "name"
      )
    } else if (next === "theme") {
      setProperty("primary")
    } else if (next === "stats") {
      setProperty("sum")
    } else if (next === "chart") {
      setProperty("title")
    } else {
      setProperty(targetKind === "icon" ? "stat(1).icon" : "punchyTitle")
    }
  }

  // Construct current structured DataBindingConfig from visual controls
  const visualConfig = useMemo<DataBindingConfig>(() => {
    const dsScope: DatasetScope =
      context.datasets.length > 1 && datasetIndex > 0
        ? { type: "number", value: datasetIndex + 1 }
        : { type: "active" }

    let selector: BindingSelector
    let finalProperty = property
    if (domain === "record") {
      if (addressing === "id") {
        selector = {
          domain: "record",
          mode: "id",
          id: selectedRecordId || activeDsCatalog?.recordsByRank?.[0]?.id || "pt_0",
        }
      } else {
        selector = {
          domain: "record",
          mode: addressing,
          position: Math.max(1, position),
        }
      }
    } else if (domain === "theme") {
      selector = { domain: "theme" }
    } else if (domain === "stats") {
      selector = { domain: "stats" }
    } else if (domain === "chart") {
      selector = { domain: "chart" }
    } else {
      if (aiSubMode === "custom" && targetKind !== "icon") {
        selector = {
          domain: "ai",
          promptText: customPrompt.trim() || "Summarize the key insight from this chart",
          ...(customOutputType !== "auto" ? { outputType: customOutputType } : {}),
        }
        finalProperty = ""
      } else {
        const statMatch = property.match(/^stat\((\d+)\)\.([a-zA-Z0-9_]+)$/)
        if (statMatch) {
          selector = { domain: "ai", statPosition: Number(statMatch[1]) }
          finalProperty = statMatch[2]
        } else {
          selector = { domain: "ai" }
        }
      }
    }

    const format: BindingFormatOptions = {}
    if (targetKind !== "image" && targetKind !== "color" && targetKind !== "icon" && domain !== "theme") {
      if (prefix) format.prefix = prefix
      if (suffix) format.suffix = suffix
      if (numberFormat !== "auto") format.numberFormat = numberFormat
      if (decimals.trim() !== "" && Number.isInteger(Number(decimals))) {
        format.decimals = Math.max(0, Math.min(6, Number(decimals)))
      }
      if (numberFormat === "currency" && currency.trim()) {
        format.currency = currency.trim().toUpperCase()
      }
      if (fallback) format.fallback = fallback
      if (preservedClamp) format.clamp = preservedClamp
      if (preservedTruncate) format.truncate = preservedTruncate
      if (preservedTextTransform && preservedTextTransform !== "none") {
        format.textTransform = preservedTextTransform
      }
    }
    if (typeof preservedAlpha === "number") {
      format.alpha = preservedAlpha
    }
    if (preservedContrastText) {
      format.contrastText = true
    }

    return {
      version: 1,
      ...(dsScope.type !== "active" ? { dataset: dsScope } : {}),
      selector,
      property: finalProperty,
      ...(Object.keys(format).length > 0 ? { format } : {}),
      missingBehavior,
      ...(targetKind === "image" && fallbackImageUrl.trim()
        ? { fallbackImageUrl: fallbackImageUrl.trim() }
        : {}),
    }
  }, [
    context.datasets.length,
    datasetIndex,
    domain,
    addressing,
    position,
    selectedRecordId,
    activeDsCatalog,
    property,
    aiSubMode,
    customPrompt,
    customOutputType,
    targetKind,
    prefix,
    suffix,
    numberFormat,
    decimals,
    currency,
    fallback,
    preservedClamp,
    preservedTruncate,
    preservedTextTransform,
    preservedAlpha,
    preservedContrastText,
    missingBehavior,
    fallbackImageUrl,
  ])

  const generatedExpression = useMemo(
    () => configToExpression(visualConfig),
    [visualConfig]
  )

  // Keep manualExpr synchronized when switching into manual mode
  const handleToggleInputMode = (nextMode: "visual" | "manual") => {
    if (nextMode === "manual") {
      setManualExpr(generatedExpression)
    } else if (manualExpr.trim()) {
      const parsedCfg = expressionToConfig(manualExpr)
      if (parsedCfg) {
        let nextProp = parsedCfg.property
        if (parsedCfg.selector.domain === "record") {
          setDomain("record")
          if (parsedCfg.selector.mode === "id") {
            setAddressing("id")
            setSelectedRecordId(parsedCfg.selector.id)
          } else if (
            parsedCfg.selector.mode === "rank" ||
            parsedCfg.selector.mode === "rankAsc" ||
            parsedCfg.selector.mode === "display" ||
            parsedCfg.selector.mode === "point"
          ) {
            setAddressing(parsedCfg.selector.mode)
            setPosition(parsedCfg.selector.position)
          }
        } else if (parsedCfg.selector.domain === "theme") {
          setDomain("theme")
        } else if (parsedCfg.selector.domain === "stats") {
          setDomain("stats")
        } else if (parsedCfg.selector.domain === "chart") {
          setDomain("chart")
        } else if (parsedCfg.selector.domain === "ai") {
          setDomain("ai")
          if (parsedCfg.selector.promptText) {
            setAiSubMode("custom")
            setCustomPrompt(parsedCfg.selector.promptText)
            setCustomOutputType(parsedCfg.selector.outputType || "auto")
            nextProp = ""
          } else {
            setAiSubMode("preset")
            if (parsedCfg.selector.statPosition) {
              nextProp = `stat(${parsedCfg.selector.statPosition}).${parsedCfg.property || "value"}`
            }
          }
        }
        setProperty(nextProp)
        setPrefix(parsedCfg.format?.prefix ?? "")
        setSuffix(parsedCfg.format?.suffix ?? "")
        setNumberFormat(parsedCfg.format?.numberFormat ?? "auto")
        setFallback(parsedCfg.format?.fallback ?? "")
        setPreservedAlpha(parsedCfg.format?.alpha ?? null)
        setPreservedContrastText(Boolean(parsedCfg.format?.contrastText))
        setPreservedClamp(parsedCfg.format?.clamp ?? null)
      }
    }
    setInputMode(nextMode)
  }

  // Validation & live preview
  const activeExpression = inputMode === "manual" ? manualExpr : generatedExpression
  const validation = useMemo(
    () => validateBindingExpression(activeExpression),
    [activeExpression]
  )

  // Blueprint mode (Custom Format builder) only shows the generated expression, never a live value,
  // so skip resolving against chart data on every keystroke / tab switch.
  const liveResolution = useMemo(() => {
    if (blueprintMode) {
      return { found: false, formatted: "", missingRecord: false } as unknown as ReturnType<typeof resolveExpression>
    }
    if (inputMode === "manual") {
      return resolveExpression(manualExpr, context)
    }
    return resolveBindingConfig(visualConfig, context)
  }, [blueprintMode, inputMode, manualExpr, visualConfig, context])

  const isColorBinding = targetKind === "color" || domain === "theme" || property === "color" || property === "borderColor"

  const isImageBinding =
    targetKind === "image" ||
    property === "image" ||
    property === "logo" ||
    property === "flag"

  const isIconBinding =
    targetKind === "icon" ||
    property === "icon" ||
    property.endsWith(".icon") ||
    property === "calloutIcon" ||
    property === "topicIcon"

  const canResolveMissingAsset =
    !blueprintMode &&
    domain === "record" &&
    (property === "image" || property === "logo" || property === "flag") &&
    !liveResolution.found &&
    Boolean(activeDataset && activeDataset.records.length > 0)

  const handleResolveMissingAssets = async () => {
    if (isResolvingAssets) return
    const assetType = property === "logo" ? "logo" : property === "flag" ? "flag" : "image"
    setIsResolvingAssets(true)
    try {
      const res = await resolveAndHydrateEntityAssets({ assetType })
      if (res.resolvedCount > 0) {
        toast.success(`Resolved ${res.resolvedCount} ${assetType}${res.resolvedCount === 1 ? "" : "s"}`)
      } else {
        toast.info(`No ${assetType}s found automatically — you can add URLs in the Data tab`)
      }
    } catch {
      toast.error("Could not resolve assets right now")
    } finally {
      setIsResolvingAssets(false)
    }
  }

  const handleCopyExpr = async () => {
    try {
      await navigator.clipboard.writeText(activeExpression)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      // Ignore clipboard failure in restricted iframes
    }
  }

  const handleApplyClick = (action: "replace" | "append" = "replace") => {
    if (inputMode === "visual" && domain === "ai" && aiSubMode === "custom" && !customPrompt.trim()) {
      toast.error("Please enter an AI instruction prompt")
      return
    }
    if (inputMode === "manual") {
      if (!validation.valid) {
        toast.error(validation.error || "Invalid binding expression")
        return
      }
      const parsedCfg = expressionToConfig(manualExpr) || visualConfig
      const exprToEmit = manualExpr.trim().startsWith("{{")
        ? manualExpr.trim()
        : `{{${manualExpr.trim()}}}`
      onApply({
        expression: exprToEmit,
        config: {
          ...parsedCfg,
          missingBehavior,
          ...(targetKind === "image" && fallbackImageUrl.trim()
            ? { fallbackImageUrl: fallbackImageUrl.trim() }
            : {}),
        },
        missingBehavior,
        action,
      })
      return
    }

    onApply({
      expression: generatedExpression,
      config: visualConfig,
      missingBehavior,
      action,
    })
  }

  // Theme helper classes
  const surfaceCls = isDark
    ? "bg-gray-900 text-gray-100 border-gray-800"
    : "bg-white text-slate-900 border-slate-200"
  const subSurfaceCls = isDark
    ? "bg-gray-950/70 border-gray-800 text-gray-200"
    : "bg-slate-50 border-slate-200/80 text-slate-800"
  const mutedTextCls = isDark ? "text-gray-400" : "text-slate-500"
  const inputCls = isDark
    ? "h-8 text-xs bg-gray-950 border-gray-700 text-gray-100 placeholder:text-gray-500"
    : "h-8 text-xs bg-white border-slate-200 text-slate-900 placeholder:text-slate-400"

  const previewUrl =
    isImageBinding && liveResolution.found && liveResolution.formatted
      ? getProxiedImageUrl(liveResolution.formatted, { width: 320, format: "webp" })
      : isImageBinding && fallbackImageUrl.trim()
        ? getProxiedImageUrl(fallbackImageUrl.trim(), { width: 320, format: "webp" })
        : ""

  const selectedPointValue =
    addressing === "id" ? selectedRecordId : String(position)

  const handlePointSelectChange = (val: string) => {
    if (addressing === "id") {
      setSelectedRecordId(val)
    } else {
      const n = parseInt(val, 10)
      if (Number.isFinite(n) && n >= 1) setPosition(n)
    }
  }

  const domainTabs: ReadonlyArray<{ id: DomainTab; label: string }> =
    targetKind === "color"
      ? [
          { id: "record", label: "Point Color" },
          { id: "theme", label: "Theme Palette" },
        ]
      : targetKind === "icon"
        ? [
            { id: "ai", label: "AI / KPI Icon" },
            { id: "record", label: "Point Icon" },
          ]
        : targetKind === "image"
          ? []
          : [
              { id: "record", label: "Point" },
              { id: "stats", label: "Stats" },
              { id: "chart", label: "Chart" },
              { id: "ai", label: "AI" },
            ]

  return (
    <div className={cn("w-full flex-1 min-h-0 flex flex-col text-left overflow-hidden", surfaceCls, className)}>
      {/* ── Pinned Header (drag handle to pan popover freely) ── */}
      <div
        onMouseDown={onHeaderMouseDown}
        title={onHeaderMouseDown ? "Drag to move" : undefined}
        className={cn(
          "shrink-0 flex items-center justify-between gap-2 px-3 py-2 border-b select-none",
          onHeaderMouseDown && "cursor-grab active:cursor-grabbing",
          isDark ? "border-gray-800 bg-gray-900" : "border-slate-100 bg-white"
        )}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          {onHeaderMouseDown && (
            <GripVertical className={cn("w-3.5 h-3.5 shrink-0 opacity-45", mutedTextCls)} />
          )}
          <Database className={cn("w-3.5 h-3.5 shrink-0", isDark ? "text-orange-400" : "text-blue-600")} />
          <span className="text-xs font-semibold whitespace-nowrap">Data Binding</span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <div
            className={cn(
              "inline-flex items-center rounded-md p-0.5 border text-[10px] font-medium",
              isDark ? "bg-gray-950 border-gray-800" : "bg-slate-100 border-slate-200"
            )}
          >
            <button
              type="button"
              onClick={() => handleToggleInputMode("visual")}
              className={cn(
                "px-2 py-0.5 rounded transition-colors flex items-center gap-1",
                inputMode === "visual"
                  ? isDark
                    ? "bg-gray-800 text-orange-400"
                    : "bg-white text-blue-700 shadow-2xs"
                  : mutedTextCls
              )}
            >
              <SlidersHorizontal className="w-2.5 h-2.5" />
              Visual
            </button>
            <button
              type="button"
              onClick={() => handleToggleInputMode("manual")}
              className={cn(
                "px-2 py-0.5 rounded transition-colors flex items-center gap-1",
                inputMode === "manual"
                  ? isDark
                    ? "bg-gray-800 text-orange-400"
                    : "bg-white text-blue-700 shadow-2xs"
                  : mutedTextCls
              )}
            >
              <Code2 className="w-2.5 h-2.5" />
              Code
            </button>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              title="Close"
              className={cn(
                "p-1 rounded-md transition-colors",
                isDark
                  ? "text-gray-400 hover:bg-gray-800 hover:text-white"
                  : "text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              )}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* ── Scrollable Body ── */}
      <div ref={bodyRef} className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 py-2.5 space-y-2.5">
        {inputMode === "visual" ? (
          <>
            {/* Domain / Source tabs */}
            {domainTabs.length > 0 && (
              <div
                className={cn(
                  "grid gap-0.5 p-0.5 rounded-lg border text-[11px] font-medium",
                  domainTabs.length === 2 ? "grid-cols-2" : "grid-cols-4",
                  isDark ? "bg-gray-950 border-gray-800" : "bg-slate-100/90 border-slate-200/80"
                )}
              >
                {domainTabs.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => handleDomainChange(tab.id)}
                    className={cn(
                      "py-1 rounded-md transition-colors",
                      domain === tab.id
                        ? isDark
                          ? "bg-gray-800 text-orange-400"
                          : "bg-white text-blue-700 shadow-2xs"
                        : mutedTextCls
                    )}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            )}

            {/* Dataset selector (only shown in live mode when chart has multiple datasets) */}
            {!blueprintMode && (domain === "record" || domain === "stats") && catalog.datasets.length > 1 && (
              <div className="space-y-1">
                <Label className={cn("text-[10px] font-medium", mutedTextCls)}>Dataset</Label>
                <Select
                  value={String(datasetIndex)}
                  onValueChange={(v) => setDatasetIndex(Number(v))}
                >
                  <SelectTrigger className={cn(inputCls, "h-7")}>
                    <SelectValue placeholder="Select dataset" />
                  </SelectTrigger>
                  <SelectContent className="z-[180]">
                    {catalog.datasets.map((ds) => (
                      <SelectItem key={ds.id} value={String(ds.index)} className="text-xs">
                        {ds.label} ({ds.totalRecords} records)
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* Record selector + Addressing mode */}
            {domain === "record" && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label className={cn("text-[10px] font-medium shrink-0", mutedTextCls)}>Data point</Label>
                  <div
                    className={cn(
                      "inline-flex items-center rounded-md p-0.5 border",
                      isDark ? "bg-gray-950/70 border-gray-800/80" : "bg-slate-100 border-slate-200"
                    )}
                  >
                    {(
                      [
                        { id: "rank", label: "Rank ↓", title: "Rank highest to lowest" },
                        { id: "rankAsc", label: "Rank ↑", title: "Rank lowest to highest" },
                        { id: "display", label: "Display", title: "Visual order in chart" },
                        { id: "point", label: "Row", title: "Original dataset row" },
                        ...(!blueprintMode
                          ? [{ id: "id" as const, label: "Pin", title: "Pin to this specific entity across reorders" }]
                          : []),
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        title={m.title}
                        onClick={() => setAddressing(m.id)}
                        className={cn(
                          "px-1.5 py-0.5 rounded text-[9px] font-medium transition-colors",
                          addressing === m.id
                            ? isDark
                              ? "bg-gray-800 text-orange-300"
                              : "bg-white text-blue-700 shadow-2xs"
                            : cn("hover:opacity-90", mutedTextCls)
                        )}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                {!blueprintMode && activeDsCatalog?.isDense && (
                  <div className="relative">
                    <Search className="w-3 h-3 absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
                    <Input
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={`Search ${activeDsCatalog.totalRecords} records...`}
                      className={cn(inputCls, "h-7 pl-7")}
                    />
                  </div>
                )}

                <Select value={selectedPointValue} onValueChange={handlePointSelectChange}>
                  <SelectTrigger className={cn(inputCls, "h-7")}>
                    <SelectValue placeholder="Choose data point" />
                  </SelectTrigger>
                  <SelectContent className="z-[180] max-h-56">
                    {blueprintMode ? (
                      BLUEPRINT_POSITIONS.map((pos) => {
                        const slotLabel =
                          addressing === "display"
                            ? `Display #${pos}`
                            : addressing === "point"
                              ? `Row #${pos}`
                              : addressing === "rankAsc"
                                ? `Bottom #${pos}`
                                : `Rank ${pos}`
                        return (
                          <SelectItem key={`bp-${addressing}-${pos}`} value={String(pos)} className="text-xs">
                            {slotLabel}
                          </SelectItem>
                        )
                      })
                    ) : recordOptions.length === 0 ? (
                      <SelectItem value="1" className="text-xs">
                        Position 1 (no records yet)
                      </SelectItem>
                    ) : (
                      recordOptions.map((rec) => {
                        const val =
                          addressing === "id"
                            ? rec.id
                            : addressing === "display"
                              ? String(rec.displayOrder ?? rec.rowNumber)
                              : addressing === "point"
                                ? String(rec.rowNumber)
                                : addressing === "rankAsc"
                                  ? String(rec.rankAsc)
                                  : String(rec.rank)

                        const badge =
                          addressing === "id"
                            ? "Pinned"
                            : addressing === "display"
                              ? `Display #${rec.displayOrder ?? rec.rowNumber}`
                              : addressing === "point"
                                ? `Row #${rec.rowNumber}`
                                : addressing === "rankAsc"
                                  ? `Bottom #${rec.rankAsc}`
                                  : `Rank ${rec.rank}`

                        return (
                          <SelectItem key={`${addressing}-${rec.id}`} value={val} className="text-xs">
                            {badge} — {rec.name}
                            {rec.value !== null ? ` (${rec.value.toLocaleString()})` : ""}
                          </SelectItem>
                        )
                      })
                    )}
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* AI Mode Switcher: Preset Bundle Field vs Custom Prompt Instruction */}
            {domain === "ai" && targetKind !== "icon" && (
              <div className="space-y-2">
                <div
                  className={cn(
                    "grid grid-cols-2 gap-0.5 p-0.5 rounded-lg border text-[10px] font-semibold",
                    isDark ? "bg-gray-950 border-gray-800" : "bg-slate-100/90 border-slate-200/80"
                  )}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setAiSubMode("preset")
                      if (!property) setProperty("punchyTitle")
                    }}
                    className={cn(
                      "py-1 rounded-md transition-colors",
                      aiSubMode === "preset"
                        ? isDark
                          ? "bg-gray-800 text-orange-400"
                          : "bg-white text-blue-700 shadow-2xs"
                        : mutedTextCls
                    )}
                  >
                    AI Preset Field
                  </button>
                  <button
                    type="button"
                    onClick={() => setAiSubMode("custom")}
                    className={cn(
                      "py-1 rounded-md transition-colors flex items-center justify-center gap-1",
                      aiSubMode === "custom"
                        ? isDark
                          ? "bg-gray-800 text-orange-400"
                          : "bg-white text-blue-700 shadow-2xs"
                        : mutedTextCls
                    )}
                  >
                    <Sparkles className="w-2.5 h-2.5" />
                    Custom Prompt
                  </button>
                </div>

                {aiSubMode === "custom" && (
                  <div className="space-y-2">
                    <div className="space-y-1">
                      <Label className={cn("text-[10px] font-medium", mutedTextCls)}>
                        AI Instruction Prompt
                      </Label>
                      <textarea
                        value={customPrompt}
                        onChange={(e) => setCustomPrompt(e.target.value)}
                        rows={2}
                        placeholder="e.g. Write a 1-sentence hook comparing #1 and #2..."
                        className={cn(
                          "w-full text-xs rounded-md border px-2.5 py-1.5 resize-y min-h-[52px] focus:outline-none",
                          isDark
                            ? "bg-gray-950 border-gray-700 text-gray-100 placeholder:text-gray-500 focus:border-orange-500/60"
                            : "bg-white border-slate-200 text-slate-900 placeholder:text-slate-400 focus:border-blue-400"
                        )}
                      />
                    </div>

                    {/* Quick suggestion chips */}
                    <div className="space-y-1">
                      <Label className={cn("text-[10px] font-medium", mutedTextCls)}>Suggestions</Label>
                      <div className="flex flex-wrap gap-1">
                        {AI_PROMPT_SUGGESTIONS.map((s) => (
                          <button
                            key={s.label}
                            type="button"
                            onClick={() => setCustomPrompt(s.prompt)}
                            className={cn(
                              "px-2 py-0.5 rounded-full text-[10px] border transition-colors",
                              isDark
                                ? "bg-gray-950 border-gray-800 text-gray-300 hover:border-orange-500/40 hover:text-orange-300"
                                : "bg-slate-50 border-slate-200 text-slate-600 hover:border-blue-300 hover:text-blue-700"
                            )}
                          >
                            {s.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Output Type */}
                    <div className="space-y-1">
                      <Label className={cn("text-[10px] font-medium", mutedTextCls)}>Output Type</Label>
                      <Select
                        value={customOutputType}
                        onValueChange={(v) => setCustomOutputType(v as CustomAiOutputType)}
                      >
                        <SelectTrigger className={cn(inputCls, "h-7")}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="z-[180]">
                          <SelectItem value="auto" className="text-xs">Auto detect</SelectItem>
                          <SelectItem value="text" className="text-xs">Plain text</SelectItem>
                          <SelectItem value="html" className="text-xs">HTML content</SelectItem>
                          <SelectItem value="data" className="text-xs">Data / JSON</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Property selector */}
            {propertyOptions.length > 1 && !(domain === "ai" && aiSubMode === "custom" && targetKind !== "icon") && (
              <div className="space-y-1">
                <Label className={cn("text-[10px] font-medium", mutedTextCls)}>Property</Label>
                <Select value={property} onValueChange={setProperty}>
                  <SelectTrigger className={cn(inputCls, "h-7")}>
                    <SelectValue placeholder="Choose property" />
                  </SelectTrigger>
                  <SelectContent className="z-[180] max-h-56">
                    {propertyOptions.map((opt) => (
                      <SelectItem key={opt.key} value={opt.key} className="text-xs">
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* Lazy On-Demand Asset Resolver Banner when binding missing image/logo/flag */}
            {canResolveMissingAsset && (
              <div
                className={cn(
                  "rounded-md border px-2.5 py-1.5 flex items-center justify-between gap-2",
                  isDark
                    ? "bg-orange-950/30 border-orange-800/60 text-orange-200"
                    : "bg-blue-50/70 border-blue-200 text-blue-900"
                )}
              >
                <div className="text-[10px] leading-snug">
                  No <span className="font-semibold">.{property}</span> found yet.
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={isResolvingAssets}
                  onClick={handleResolveMissingAssets}
                  className="h-6 px-2 text-[10px] shrink-0 gap-1"
                >
                  {isResolvingAssets ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Sparkles className="w-3 h-3" />
                  )}
                  Auto-Fetch
                </Button>
              </div>
            )}

            {/* Prefix & Suffix for text/numeric bindings; Color Style for color bindings; missing behavior for image & icon bindings */}
            {isColorBinding ? (
              <div className="space-y-2">
                <div className="space-y-1">
                  <Label className={cn("text-[10px] font-medium", mutedTextCls)}>Color Style</Label>
                  <div
                    className={cn(
                      "grid grid-cols-3 gap-0.5 p-0.5 rounded-lg border text-[10px] font-medium",
                      isDark ? "bg-gray-950 border-gray-800" : "bg-slate-100/90 border-slate-200/80"
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setPreservedAlpha(null)
                        setPreservedContrastText(false)
                      }}
                      className={cn(
                        "py-1 rounded-md transition-colors",
                        !preservedContrastText && preservedAlpha === null
                          ? isDark
                            ? "bg-gray-800 text-orange-400"
                            : "bg-white text-blue-700 shadow-2xs"
                          : mutedTextCls
                      )}
                    >
                      Exact Color
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPreservedContrastText(false)
                        if (typeof preservedAlpha !== "number") setPreservedAlpha(0.12)
                      }}
                      className={cn(
                        "py-1 rounded-md transition-colors",
                        !preservedContrastText && typeof preservedAlpha === "number"
                          ? isDark
                            ? "bg-gray-800 text-orange-400"
                            : "bg-white text-blue-700 shadow-2xs"
                          : mutedTextCls
                      )}
                    >
                      Soft Tint
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPreservedAlpha(null)
                        setPreservedContrastText(true)
                      }}
                      className={cn(
                        "py-1 rounded-md transition-colors",
                        preservedContrastText
                          ? isDark
                            ? "bg-gray-800 text-orange-400"
                            : "bg-white text-blue-700 shadow-2xs"
                          : mutedTextCls
                      )}
                    >
                      Auto Contrast
                    </button>
                  </div>
                </div>

                {typeof preservedAlpha === "number" && !preservedContrastText && (
                  <div className="flex items-center justify-between gap-2">
                    <Label className={cn("text-[10px] font-medium", mutedTextCls)}>Tint Opacity (%)</Label>
                    <Input
                      type="number"
                      min={5}
                      max={95}
                      value={Math.round(preservedAlpha * 100)}
                      onChange={(e) => {
                        const pct = Math.max(5, Math.min(95, Number(e.target.value) || 12))
                        setPreservedAlpha(Number((pct / 100).toFixed(2)))
                      }}
                      className={cn(inputCls, "h-7 w-20 text-right")}
                    />
                  </div>
                )}

                <div className="space-y-0.5">
                  <Label className={cn("text-[10px] font-medium", mutedTextCls)}>If record missing</Label>
                  <Select
                    value={missingBehavior}
                    onValueChange={(v) => setMissingBehavior(v as MissingRecordBehavior)}
                  >
                    <SelectTrigger className={cn(inputCls, "h-7")}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="z-[180]">
                      <SelectItem value="fallback" className="text-xs">Keep static color</SelectItem>
                      <SelectItem value="hide" className="text-xs">Hide element</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            ) : isIconBinding ? (
              <div className="space-y-0.5">
                <Label className={cn("text-[10px] font-medium", mutedTextCls)}>If missing</Label>
                <Select
                  value={missingBehavior}
                  onValueChange={(v) => setMissingBehavior(v as MissingRecordBehavior)}
                >
                  <SelectTrigger className={cn(inputCls, "h-7")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="z-[180]">
                    <SelectItem value="fallback" className="text-xs">Keep static icon</SelectItem>
                    <SelectItem value="hide" className="text-xs">Hide element</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            ) : !isImageBinding ? (
              <>
                {!(domain === "ai" && aiSubMode === "custom") && (
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-0.5">
                      <Label className={cn("text-[10px] font-medium", mutedTextCls)}>Prefix</Label>
                      <Input
                        value={prefix}
                        onChange={(e) => setPrefix(e.target.value)}
                        placeholder="e.g. $"
                        className={cn(inputCls, "h-7")}
                      />
                    </div>
                    <div className="space-y-0.5">
                      <Label className={cn("text-[10px] font-medium", mutedTextCls)}>Suffix</Label>
                      <Input
                        value={suffix}
                        onChange={(e) => setSuffix(e.target.value)}
                        placeholder="e.g. Billion"
                        className={cn(inputCls, "h-7")}
                      />
                    </div>
                  </div>
                )}

                {/* Collapsible Number Format & Fallback Controls */}
                <div>
                  <button
                    type="button"
                    onClick={() => setShowAdvancedFormat((v) => !v)}
                    className={cn(
                      "text-[10px] font-medium flex items-center gap-1 transition-colors",
                      isDark ? "text-gray-400 hover:text-gray-200" : "text-slate-500 hover:text-slate-800"
                    )}
                  >
                    {showAdvancedFormat ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                    {domain === "ai" && aiSubMode === "custom"
                      ? "Prefix, suffix, fallback & missing behavior"
                      : "Number format, fallback & missing behavior"}
                  </button>
                  {showAdvancedFormat && (
                    <div className={cn("mt-1.5 p-2 rounded-md border space-y-2", subSurfaceCls)}>
                      {domain === "ai" && aiSubMode === "custom" && (
                        <div className="grid grid-cols-2 gap-1.5">
                          <div className="space-y-0.5">
                            <Label className={cn("text-[10px]", mutedTextCls)}>Prefix</Label>
                            <Input
                              value={prefix}
                              onChange={(e) => setPrefix(e.target.value)}
                              placeholder="e.g. $"
                              className={cn(inputCls, "h-7")}
                            />
                          </div>
                          <div className="space-y-0.5">
                            <Label className={cn("text-[10px]", mutedTextCls)}>Suffix</Label>
                            <Input
                              value={suffix}
                              onChange={(e) => setSuffix(e.target.value)}
                              placeholder="e.g. Billion"
                              className={cn(inputCls, "h-7")}
                            />
                          </div>
                        </div>
                      )}
                      <div className="grid grid-cols-2 gap-1.5">
                        <div className="space-y-0.5">
                          <Label className={cn("text-[10px]", mutedTextCls)}>Format</Label>
                          <Select
                            value={numberFormat}
                            onValueChange={(v) => setNumberFormat(v as NumberFormatKind)}
                          >
                            <SelectTrigger className={cn(inputCls, "h-7")}>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent className="z-[180]">
                              <SelectItem value="auto" className="text-xs">Auto</SelectItem>
                              <SelectItem value="autoUnit" className="text-xs">Auto Unit ($823.5B)</SelectItem>
                              <SelectItem value="smartScale" className="text-xs">Smart Scale ($1.83T)</SelectItem>
                              <SelectItem value="number" className="text-xs">Number (1,234)</SelectItem>
                              <SelectItem value="compact" className="text-xs">Compact (1.5M)</SelectItem>
                              <SelectItem value="currency" className="text-xs">Currency ($240)</SelectItem>
                              <SelectItem value="percent" className="text-xs">Percent (24%)</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-0.5">
                          <Label className={cn("text-[10px]", mutedTextCls)}>Decimals</Label>
                          <Input
                            type="number"
                            min={0}
                            max={6}
                            value={decimals}
                            onChange={(e) => setDecimals(e.target.value)}
                            placeholder="Auto"
                            className={cn(inputCls, "h-7")}
                          />
                        </div>
                      </div>

                      {numberFormat === "currency" && (
                        <div className="space-y-0.5">
                          <Label className={cn("text-[10px]", mutedTextCls)}>Currency Code</Label>
                          <Input
                            value={currency}
                            onChange={(e) => setCurrency(e.target.value)}
                            placeholder="USD, EUR, INR..."
                            maxLength={6}
                            className={cn(inputCls, "h-7 uppercase")}
                          />
                        </div>
                      )}

                      <div className="grid grid-cols-2 gap-1.5">
                        <div className="space-y-0.5">
                          <Label className={cn("text-[10px]", mutedTextCls)}>Fallback text</Label>
                          <Input
                            value={fallback}
                            onChange={(e) => setFallback(e.target.value)}
                            placeholder="e.g. N/A"
                            className={cn(inputCls, "h-7")}
                          />
                        </div>
                        <div className="space-y-0.5">
                          <Label className={cn("text-[10px]", mutedTextCls)}>If missing</Label>
                          <Select
                            value={missingBehavior}
                            onValueChange={(v) => setMissingBehavior(v as MissingRecordBehavior)}
                          >
                            <SelectTrigger className={cn(inputCls, "h-7")}>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent className="z-[180]">
                              <SelectItem value="fallback" className="text-xs">Use fallback</SelectItem>
                              <SelectItem value="hide" className="text-xs">Hide element</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-0.5">
                  <Label className={cn("text-[10px] font-medium", mutedTextCls)}>Fallback URL</Label>
                  <Input
                    value={fallbackImageUrl}
                    onChange={(e) => setFallbackImageUrl(e.target.value)}
                    placeholder="Optional URL"
                    className={cn(inputCls, "h-7")}
                  />
                </div>
                <div className="space-y-0.5">
                  <Label className={cn("text-[10px] font-medium", mutedTextCls)}>If missing</Label>
                  <Select
                    value={missingBehavior}
                    onValueChange={(v) => setMissingBehavior(v as MissingRecordBehavior)}
                  >
                    <SelectTrigger className={cn(inputCls, "h-7")}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="z-[180]">
                      <SelectItem value="placeholder" className="text-xs">Show placeholder</SelectItem>
                      <SelectItem value="hide" className="text-xs">Hide element</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            )}
          </>
        ) : (
          /* Manual expression editor */
          <div className="space-y-1.5">
            <Label className={cn("text-[10px] font-medium", mutedTextCls)}>
              Binding expression (safe grammar, no JS eval)
            </Label>
            <Input
              value={manualExpr}
              onChange={(e) => setManualExpr(e.target.value)}
              placeholder="{{rank(1).name}}"
              className={cn(inputCls, "font-mono text-[11px]")}
            />
            {!validation.valid && manualExpr.trim() !== "" && (
              <div className="flex items-center gap-1 text-[10px] text-red-500">
                <AlertCircle className="w-3 h-3 shrink-0" />
                <span>{validation.error}</span>
              </div>
            )}
            <div className={cn("text-[10px] leading-relaxed", mutedTextCls)}>
              Examples: <code>{"{{rank(1).name}}"}</code>, <code>{"{{rank(1).value | currency('USD', 0) | suffix('B')}}"}</code>,{" "}
              <code>{"{{stats.sum | compact}}"}</code>, <code>{"{{display(1).image}}"}</code>
            </div>
          </div>
        )}
      </div>

      {/* ── Slim Footer (compact token / preview + actions, low visual noise) ── */}
      <div
        className={cn(
          "shrink-0 border-t px-3 py-2 space-y-1.5",
          isDark ? "border-gray-800/80 bg-gray-950/60" : "border-slate-200/80 bg-slate-50/80"
        )}
      >
        {blueprintMode ? (
          <div className="flex items-center justify-between gap-2 px-0.5 min-h-[20px]">
            <code
              className={cn(
                "font-mono text-[10px] truncate flex-1",
                isDark ? "text-gray-400" : "text-slate-600"
              )}
              title={activeExpression}
            >
              {activeExpression}
            </code>
            <button
              type="button"
              onClick={handleCopyExpr}
              className={cn(
                "p-1 rounded transition-colors shrink-0",
                isDark ? "text-gray-500 hover:bg-gray-800 hover:text-gray-200" : "text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
              )}
              title={`Copy ${activeExpression}`}
            >
              {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2 px-0.5 min-h-[24px]">
            <div className="min-w-0 flex-1 flex items-center gap-2">
              {isColorBinding ? (
                liveResolution.found && liveResolution.formatted ? (
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-slate-300/60 shrink-0"
                      style={{ backgroundColor: liveResolution.formatted }}
                    />
                    <span className="text-[11px] font-mono font-medium truncate">
                      {liveResolution.formatted}
                    </span>
                  </div>
                ) : (
                  <span className={cn("text-[11px] italic truncate", mutedTextCls)}>
                    {liveResolution.missingRecord ? "Record out of range" : "No color found"}
                  </span>
                )
              ) : isIconBinding ? (
                (() => {
                  const iconKey = liveResolution.found && liveResolution.formatted ? liveResolution.formatted : ''
                  const iconSvg = resolveSemanticIconSvg(iconKey)
                  return iconSvg ? (
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-4 h-4 inline-flex items-center justify-center shrink-0 [&>svg]:w-3.5 [&>svg]:h-3.5 text-amber-500"
                        dangerouslySetInnerHTML={{ __html: sanitizeSVG(iconSvg) }}
                      />
                      <span className="text-[11px] font-mono font-medium truncate">{iconKey}</span>
                    </div>
                  ) : (
                    <span className={cn("text-[11px] italic truncate", mutedTextCls)}>
                      {liveResolution.missingRecord ? "Record out of range" : "No icon keyword"}
                    </span>
                  )
                })()
              ) : isImageBinding ? (
                previewUrl ? (
                  <div className="flex items-center gap-1.5 min-w-0">
                    <img
                      src={previewUrl}
                      alt=""
                      crossOrigin="anonymous"
                      className="w-5 h-5 rounded object-cover border border-slate-300/30 shrink-0"
                    />
                    <span className="text-[11px] font-medium truncate">
                      {liveResolution.found ? "Image ready" : "Fallback image"}
                    </span>
                  </div>
                ) : (
                  <div className={cn("flex items-center gap-1.5 text-[11px]", mutedTextCls)}>
                    <ImageIcon className="w-3.5 h-3.5 opacity-60 shrink-0" />
                    <span className="truncate">No image for this point</span>
                  </div>
                )
              ) : liveResolution.formatted ? (
                <span className="text-[11px] font-semibold truncate">
                  {liveResolution.formatted}
                </span>
              ) : (
                <span className={cn("text-[11px] italic truncate", mutedTextCls)}>
                  {liveResolution.missingRecord ? "Record out of range" : "Empty value"}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <span className={cn("text-[9px] uppercase tracking-wider", mutedTextCls)}>
                Preview
              </span>
              <button
                type="button"
                onClick={handleCopyExpr}
                className={cn(
                  "p-1 rounded transition-colors",
                  isDark ? "text-gray-500 hover:bg-gray-800 hover:text-gray-200" : "text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                )}
                title={`Copy ${activeExpression}`}
              >
                {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
              </button>
            </div>
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex items-center justify-between gap-2">
          {onClear && initialConfig ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onClear}
              className="h-7 px-2 text-xs text-red-400 hover:text-red-300 hover:bg-red-500/10 gap-1"
            >
              <Unlink className="w-3 h-3" />
              Unbind
            </Button>
          ) : (
            <div />
          )}
          <div className="flex items-center gap-1.5">
            {mode === "token" && allowAppend && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={
                  (inputMode === "manual" && !validation.valid) ||
                  (inputMode === "visual" && domain === "ai" && aiSubMode === "custom" && !customPrompt.trim())
                }
                onClick={() => handleApplyClick("append")}
                title="Append this binding to the existing text"
                className={cn(
                  "h-7 px-2.5 text-xs font-medium",
                  isDark
                    ? "border-gray-700 bg-gray-900 text-gray-200 hover:bg-gray-800"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                )}
              >
                + Append
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              disabled={
                (inputMode === "manual" && !validation.valid) ||
                (inputMode === "visual" && domain === "ai" && aiSubMode === "custom" && !customPrompt.trim())
              }
              onClick={() => handleApplyClick("replace")}
              className={cn(
                "h-7 px-3 text-xs font-medium shadow-xs",
                isDark
                  ? "bg-orange-500 hover:bg-orange-600 text-white"
                  : "bg-blue-600 hover:bg-blue-700 text-white"
              )}
            >
              {mode === "token" && !allowAppend ? "Insert Binding" : "Apply Binding"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
