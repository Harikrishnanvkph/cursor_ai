"use client"

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useChartStore } from "@/lib/chart-store"
import { useChartActions } from "@/lib/hooks/use-chart-actions"
import { LegendTab } from "./legend-tab"
import { TitleTab } from "./title-tab"
import { BackgroundTab } from "./background-tab"
import { setNestedProperty } from "@/lib/utils"
import { useShallow } from "zustand/react/shallow"

type ConfigPathUpdate = {
    path: string;
    value: any;
}

export function DesignPanel() {
    const { chartConfig, chartType, chartData } = useChartStore(useShallow((s) => ({ chartConfig: s.chartConfig, chartType: s.chartType, chartData: s.chartData })))
    const { updateChartConfig, updateDataset } = useChartActions()

    const applyConfigUpdates = (updates: ConfigPathUpdate[]) => {
        let newConfig = { ...chartConfig }

        updates.forEach(({ path, value }) => {
            newConfig = setNestedProperty(newConfig, path, value);
        })

        updateChartConfig(newConfig)
    }

    const handleConfigUpdate = (path: string, value: any) => {
        applyConfigUpdates([{ path, value }])
    }

    const handleUpdateDataset = (datasetIndex: number, property: string, value: any) => {
        updateDataset(datasetIndex, { [property]: value })
    }

    return (
        <div className="space-y-4">
            <Tabs defaultValue="background" className="w-full">
                <div className="overflow-x-auto">
                    <TabsList className="grid w-full grid-cols-3 gap-1 h-auto p-1 bg-gray-100 rounded-lg">
                        <TabsTrigger
                            value="background"
                            className="text-xs py-2 rounded-md transition-all data-[state=active]:bg-white data-[state=active]:text-gray-900 data-[state=active]:shadow-sm text-gray-500 hover:text-gray-700"
                        >
                            Background
                        </TabsTrigger>
                        <TabsTrigger
                            value="title"
                            className="text-xs py-2 rounded-md transition-all data-[state=active]:bg-white data-[state=active]:text-gray-900 data-[state=active]:shadow-sm text-gray-500 hover:text-gray-700"
                        >
                            Title
                        </TabsTrigger>
                        <TabsTrigger
                            value="legend"
                            className="text-xs py-2 rounded-md transition-all data-[state=active]:bg-white data-[state=active]:text-gray-900 data-[state=active]:shadow-sm text-gray-500 hover:text-gray-700"
                        >
                            Legend
                        </TabsTrigger>
                    </TabsList>
                </div>

                <TabsContent value="background">
                    <BackgroundTab
                        chartConfig={chartConfig}
                        handleConfigUpdate={handleConfigUpdate}
                    />
                </TabsContent>

                <TabsContent value="title">
                    <TitleTab
                        chartConfig={chartConfig}
                        handleConfigUpdate={handleConfigUpdate}
                    />
                </TabsContent>

                <TabsContent value="legend">
                    <LegendTab
                        chartConfig={chartConfig}
                        chartType={chartType}
                        applyConfigUpdates={applyConfigUpdates}
                        handleConfigUpdate={handleConfigUpdate}
                    />
                </TabsContent>
            </Tabs>
        </div>
    )
}
