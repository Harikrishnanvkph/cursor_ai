"use client"

import React, { useState, useEffect } from "react"
import { useChartStore } from "@/lib/chart-store"
import { useChartActions } from "@/lib/hooks/use-chart-actions"
import { setNestedProperty } from "@/lib/utils"
import { Layers, Type, Activity, Palette } from "lucide-react"

import { BackgroundTab } from "./design-settings/background-tab"
import { TitleTab } from "./design-settings/title-tab"
import { LegendTab } from "./design-settings/legend-tab"
import { StylingTab } from "./design-settings/styling-tab"
import { GroupedSettingsFilter } from "./grouped-settings-filter"
import { useEditorSidebarContext } from "@/components/editor/editor-sidebar-context"
import { useIsModernPanel, MODERN_PANEL_UI } from "@/components/editor/modern-panel-context"
import { cn } from "@/lib/utils"
import { useShallow } from "zustand/react/shallow"

interface CombinedStylingPanelProps {
    initialTab?: string
}

const VALID_STYLING_TABS = ["bg", "title", "legend", "styling"] as const
type StylingSubTab = (typeof VALID_STYLING_TABS)[number]

function isValidStylingTab(tab?: string | null): tab is StylingSubTab {
    return Boolean(tab && (VALID_STYLING_TABS as readonly string[]).includes(tab))
}

// Persist the user's active sub-tab across sidebar switches
let lastActiveTab: StylingSubTab = "bg"

export function CombinedStylingPanel({ initialTab }: CombinedStylingPanelProps) {
    const isModern = useIsModernPanel()
    const { chartConfig, chartData, chartType } = useChartStore(
        useShallow((s) => ({ chartConfig: s.chartConfig, chartData: s.chartData, chartType: s.chartType }))
    )
    const { updateChartConfig, updateDataset } = useChartActions()
    const { pendingSubTab, clearPendingSubTab } = useEditorSidebarContext()

    const [activeTab, setActiveTab] = useState<StylingSubTab>(() => {
        if (pendingSubTab?.tab === "styling" && isValidStylingTab(pendingSubTab.subTab)) {
            lastActiveTab = pendingSubTab.subTab
            return pendingSubTab.subTab
        }
        if (isValidStylingTab(initialTab)) {
            lastActiveTab = initialTab
            return initialTab
        }
        if (!isValidStylingTab(lastActiveTab)) {
            lastActiveTab = "bg"
        }
        return lastActiveTab
    })
    const prevInitialTabRef = React.useRef(initialTab)

    // Synchronize ONLY when initialTab prop explicitly changes from parent
    useEffect(() => {
        if (initialTab !== prevInitialTabRef.current) {
            prevInitialTabRef.current = initialTab
            if (initialTab) {
                const resolved: StylingSubTab = isValidStylingTab(initialTab) ? initialTab : "bg"
                setActiveTab(resolved)
                lastActiveTab = resolved
            }
        }
    }, [initialTab])

    // Honor pending sub-tab routing requests (e.g., Waterfall "Go to Styling" CTA)
    useEffect(() => {
        if (pendingSubTab?.tab === "styling") {
            if (isValidStylingTab(pendingSubTab.subTab)) {
                setActiveTab(pendingSubTab.subTab)
                lastActiveTab = pendingSubTab.subTab
            }
            clearPendingSubTab()
        }
    }, [pendingSubTab, clearPendingSubTab])

    const handleSelectTab = (tabId: string) => {
        const resolved: StylingSubTab = isValidStylingTab(tabId) ? tabId : "bg"
        setActiveTab(resolved)
        lastActiveTab = resolved
    }

    const applyConfigUpdates = (updates: { path: string; value: any }[]) => {
        const currentConfig = useChartStore.getState().getActiveChartConfig()
        let newConfig = { ...currentConfig }
        updates.forEach(({ path, value }) => {
            newConfig = setNestedProperty(newConfig, path, value)
        })
        updateChartConfig(newConfig)
    }

    const handleConfigUpdate = (path: string, value: any) => {
        applyConfigUpdates([{ path, value }])
    }

    const handleUpdateDataset = (datasetIndex: number, property: string, value: any) => {
        updateDataset(datasetIndex, { [property]: value })
    }

    const tabs = [
        { id: "bg", label: "Bg", icon: Layers },
        { id: "title", label: "Title", icon: Type },
        { id: "legend", label: "Legend", icon: Activity },
        { id: "styling", label: "Styling", icon: Palette },
    ]

    const safeActiveTab: StylingSubTab = isValidStylingTab(activeTab) ? activeTab : "bg"

    return (
        <div className={isModern ? "space-y-3.5" : "space-y-4"}>
            {/* Flat 4-tab bar */}
            <div
                className={
                    isModern
                        ? cn("flex items-center justify-between gap-0.5 w-full", MODERN_PANEL_UI.iconTabTrack)
                        : "flex items-center justify-between p-1 bg-slate-100 dark:bg-slate-800 rounded-2xl w-full"
                }
            >
                {tabs.map((tab) => {
                    const Icon = tab.icon
                    const isActive = safeActiveTab === tab.id
                    return (
                        <button
                            key={tab.id}
                            type="button"
                            onClick={() => handleSelectTab(tab.id)}
                            className={
                                isModern
                                    ? cn(
                                        MODERN_PANEL_UI.iconTabItemBase,
                                        isActive && MODERN_PANEL_UI.iconTabItemActive
                                    )
                                    : `flex-1 py-1.5 flex flex-col items-center justify-center gap-0.5 transition-all duration-200 rounded-xl ${
                                        isActive
                                            ? "bg-blue-600 text-white shadow-sm font-semibold"
                                            : "bg-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-200/40 dark:hover:bg-slate-700/40 font-medium"
                                    }`
                            }
                        >
                            <Icon
                                className={
                                    isModern
                                        ? cn("w-4 h-4", isActive ? "text-indigo-600" : "text-slate-400")
                                        : `w-[18px] h-[18px] ${isActive ? "text-white" : "text-slate-500 dark:text-slate-400"}`
                                }
                            />
                            <span className={isModern ? "text-[10.5px] leading-none" : "text-[10px] leading-none"}>{tab.label}</span>
                        </button>
                    )
                })}
            </div>

            {/* Tab Panels */}
            <div className={isModern ? "mt-3" : "mt-4 animate-in fade-in duration-200"}>
                {safeActiveTab === "bg" && (
                    <BackgroundTab
                        chartConfig={chartConfig}
                        handleConfigUpdate={handleConfigUpdate}
                    />
                )}
                {safeActiveTab === "title" && (
                    <TitleTab
                        chartConfig={chartConfig}
                        handleConfigUpdate={handleConfigUpdate}
                    />
                )}
                {safeActiveTab === "legend" && (
                    <LegendTab
                        chartConfig={chartConfig}
                        chartType={chartType}
                        applyConfigUpdates={applyConfigUpdates}
                        handleConfigUpdate={handleConfigUpdate}
                    />
                )}
                {safeActiveTab === "styling" && (
                    <div className="space-y-4">
                        <GroupedSettingsFilter />
                        <StylingTab
                            chartData={chartData}
                            chartConfig={chartConfig}
                            chartType={chartType as any}
                            handleUpdateDataset={handleUpdateDataset}
                            handleConfigUpdate={handleConfigUpdate}
                        />
                    </div>
                )}
            </div>
        </div>
    )
}
