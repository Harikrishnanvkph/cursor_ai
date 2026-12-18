"use client"

import React, { useEffect, useMemo, useRef, useState } from "react"
import { Palette, ImageIcon, Tag } from "lucide-react"
import { useShallow } from "zustand/react/shallow"
import { useChartStore } from "@/lib/chart-store"
import { useEditorSidebarContext } from "@/components/editor/editor-sidebar-context"
import { useIsModernPanel, MODERN_PANEL_UI } from "@/components/editor/modern-panel-context"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"
import { PointsColorsTab } from "./points/points-colors-tab"
import { PointsImagesTab } from "./points/points-images-tab"
import { GroupedSettingsFilter } from "./grouped-settings-filter"
import { LabelsPanel } from "./labels-panel"

type PointsSubTab = "labels" | "images" | "colors"

interface PointsPanelProps {
  initialTab?: PointsSubTab
}

const VALID_POINTS_TABS: readonly PointsSubTab[] = ["labels", "images", "colors"]

function isValidPointsTab(tab?: string | null): tab is PointsSubTab {
  return Boolean(tab && (VALID_POINTS_TABS as readonly string[]).includes(tab))
}

// Persist the user's active sub-tab across sidebar switches
let lastActiveTab: PointsSubTab = "labels"

export function PointsPanel({ initialTab }: PointsPanelProps) {
  const isModern = useIsModernPanel()
  const { chartType, chartMode, chartData, activeGroupId } = useChartStore(
    useShallow((s) => ({
      chartType: s.chartType,
      chartMode: s.chartMode,
      chartData: s.chartData,
      activeGroupId: s.activeGroupId,
    }))
  )
  const isTimeline = chartType === "timeline"
  const { pendingSubTab, clearPendingSubTab } = useEditorSidebarContext()

  const hasActiveDataset = useMemo(() => {
    const datasets = chartData?.datasets || []
    if (datasets.length === 0) return false
    if (chartMode === "grouped") {
      return datasets.some(
        (ds) =>
          ds?.mode === "grouped" &&
          (ds.groupId === activeGroupId || (!ds.groupId && activeGroupId === "default"))
      )
    }
    return true
  }, [chartData?.datasets, chartMode, activeGroupId])

  const [activeTab, setActiveTab] = useState<PointsSubTab>(() => {
    if (isTimeline) {
      lastActiveTab = "colors"
      return "colors"
    }
    if (pendingSubTab?.tab === "points" && isValidPointsTab(pendingSubTab.subTab)) {
      lastActiveTab = pendingSubTab.subTab
      return pendingSubTab.subTab
    }
    if (isValidPointsTab(initialTab)) {
      lastActiveTab = initialTab
      return initialTab
    }
    if (!isValidPointsTab(lastActiveTab)) {
      lastActiveTab = "labels"
    }
    return lastActiveTab
  })
  const prevInitialTabRef = useRef(initialTab)

  // Synchronize when initialTab prop explicitly changes from parent
  useEffect(() => {
    if (initialTab !== prevInitialTabRef.current) {
      prevInitialTabRef.current = initialTab
      if (initialTab) {
        const resolved: PointsSubTab = isTimeline
          ? "colors"
          : isValidPointsTab(initialTab)
            ? initialTab
            : "labels"
        setActiveTab(resolved)
        lastActiveTab = resolved
      }
    }
  }, [initialTab, isTimeline])

  // Honor pending sub-tab routing requests (e.g., ?tab=labels or changeActiveTab)
  useEffect(() => {
    if (pendingSubTab?.tab === "points") {
      if (isTimeline) {
        setActiveTab("colors")
        lastActiveTab = "colors"
      } else if (isValidPointsTab(pendingSubTab.subTab)) {
        setActiveTab(pendingSubTab.subTab)
        lastActiveTab = pendingSubTab.subTab
      }
      clearPendingSubTab()
    }
  }, [pendingSubTab, clearPendingSubTab, isTimeline])

  // Auto-reset to Colors when switching to Timeline Series (including post-hydration)
  useEffect(() => {
    if (isTimeline) {
      lastActiveTab = "colors"
      if (activeTab !== "colors") {
        setActiveTab("colors")
      }
    }
  }, [isTimeline, activeTab])

  const handleSelectTab = (tabId: PointsSubTab) => {
    if (isTimeline && tabId !== "colors") return
    setActiveTab(tabId)
    lastActiveTab = tabId
  }

  const effectiveTab: PointsSubTab = isTimeline ? "colors" : activeTab

  const tabs: { id: PointsSubTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: "labels", label: "Labels", icon: Tag },
    { id: "images", label: "Images", icon: ImageIcon },
    { id: "colors", label: "Colors", icon: Palette },
  ]

  return (
    <div className={isModern ? "space-y-3.5" : "space-y-4"}>
      {/* 3-tab bar */}
      <TooltipProvider delayDuration={200}>
        <div
          className={
            isModern
              ? cn("flex items-center justify-between gap-0.5 w-full", MODERN_PANEL_UI.iconTabTrack)
              : "flex items-center justify-between p-1 bg-slate-100 dark:bg-slate-800 rounded-2xl w-full"
          }
        >
          {tabs.map((tab) => {
            const Icon = tab.icon
            const isActive = effectiveTab === tab.id
            const isDisabled = isTimeline && tab.id !== "colors"

            const button = (
              <button
                key={tab.id}
                type="button"
                disabled={isDisabled}
                onClick={() => handleSelectTab(tab.id)}
                className={
                  isModern
                    ? cn(
                        MODERN_PANEL_UI.iconTabItemBase,
                        isDisabled && "w-full pointer-events-none opacity-45 text-slate-400 hover:text-slate-400 cursor-not-allowed",
                        !isDisabled && isActive && MODERN_PANEL_UI.iconTabItemActive
                      )
                    : `flex-1 py-1.5 flex flex-col items-center justify-center gap-0.5 transition-all duration-200 rounded-xl ${
                        isDisabled
                          ? "w-full bg-transparent text-slate-400 dark:text-slate-500 font-medium pointer-events-none opacity-50 cursor-not-allowed"
                          : isActive
                            ? "bg-blue-600 text-white shadow-sm font-semibold"
                            : "bg-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-200/40 dark:hover:bg-slate-700/40 font-medium"
                      }`
                }
              >
                <Icon
                  className={
                    isModern
                      ? cn("w-4 h-4", isDisabled ? "text-slate-300" : isActive ? "text-indigo-600" : "text-slate-400")
                      : `w-[18px] h-[18px] ${
                          isDisabled
                            ? "text-slate-400 dark:text-slate-500"
                            : isActive
                              ? "text-white"
                              : "text-slate-500 dark:text-slate-400"
                        }`
                  }
                />
                <span className={isModern ? "text-[10.5px] leading-none" : "text-[10px] leading-none"}>
                  {tab.label}
                </span>
              </button>
            )

            if (isDisabled) {
              return (
                <Tooltip key={tab.id}>
                  <TooltipTrigger asChild>
                    <span className="flex-1 flex cursor-not-allowed">{button}</span>
                  </TooltipTrigger>
                  <TooltipContent side="bottom" className="text-xs">
                    Not available for Timeline Series
                  </TooltipContent>
                </Tooltip>
              )
            }

            return button
          })}
        </div>
      </TooltipProvider>

      {/* Tab Panels */}
      <div className={isModern ? "mt-3" : "mt-4 animate-in fade-in duration-200"}>
        {effectiveTab === "labels" && !isTimeline && (
          hasActiveDataset ? (
            <div className="space-y-4">
              <GroupedSettingsFilter />
              <LabelsPanel mode="labels" />
            </div>
          ) : (
            <div
              className="space-y-4 opacity-50 pointer-events-none select-none"
              aria-disabled="true"
              inert={true}
            >
              <LabelsPanel mode="labels" />
            </div>
          )
        )}
        {effectiveTab === "images" && !isTimeline && (
          <PointsImagesTab />
        )}
        {effectiveTab === "colors" && (
          <PointsColorsTab
            onGoToStyling={() =>
              window.dispatchEvent(
                new CustomEvent("changeActiveTab", {
                  detail: { tab: "styling", subTab: "styling" },
                })
              )
            }
          />
        )}
      </div>
    </div>
  )
}
