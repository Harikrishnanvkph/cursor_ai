"use client";

import { useChartStore } from "@/lib/chart-store";
import { useChartActions } from "@/lib/hooks/use-chart-actions";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"; // Added import for Tabs components
import { PieChartIcon } from "lucide-react";
import {
  FontSettingSection,
  mapChartJsFontValue,
  applyChartJsFontPatch,
} from "@/components/ui/font-setting-section";

// Assuming PiePanelProps is defined elsewhere or will be defined.
// For the purpose of this edit, we'll assume it's a type that includes `className`.
interface PiePanelProps {
  className?: string;
}

export function PiePanel({ className }: PiePanelProps) {
  const chartConfig = useChartStore((s) => s.chartConfig);
  const { updateChartConfig } = useChartActions();

  const dataLabelsConfig = chartConfig.plugins?.datalabels;

  const handleDatalabelsUpdate = (path: string, value: any) => {
    const newConfig = {
      ...chartConfig,
      plugins: {
        ...chartConfig.plugins,
        datalabels: {
          ...chartConfig.plugins?.datalabels,
          [path]: value,
        },
      },
    };
    updateChartConfig(newConfig);
  };

  const handleFontUpdate = (path: string, value: any) => {
    const newConfig = {
      ...chartConfig,
      plugins: {
        ...chartConfig.plugins,
        datalabels: {
          ...chartConfig.plugins?.datalabels,
          font: {
            ...(chartConfig.plugins?.datalabels as any)?.font,
            [path]: value,
          },
        },
      },
    };
    updateChartConfig(newConfig);
  };

  // Ensure formatter exists for pie/doughnut
  const currentFormatter = dataLabelsConfig?.formatter;
  const isPercentageFormat = (dataLabelsConfig as any)?.displayMode === 'percentage' ||
    (typeof currentFormatter === 'function' && currentFormatter.toString().includes('percentage'));

  const toggleFormat = () => {
    const nextIsPercentage = !isPercentageFormat;
    const newFormatter = nextIsPercentage
      ? (value: any, context: any) => { // Show percentage
        const total = context.chart.data.datasets[0].data.reduce((acc: number, val: number) => acc + val, 0);
        const percentage = (value / total * 100).toFixed(1) + '%';
        return percentage;
      }
      : (value: any, context: any) => value; // Show actual value
    const newConfig = {
      ...chartConfig,
      plugins: {
        ...chartConfig.plugins,
        datalabels: {
          ...chartConfig.plugins?.datalabels,
          displayMode: nextIsPercentage ? 'percentage' : 'value',
          formatter: newFormatter,
        },
      },
    };
    updateChartConfig(newConfig);
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm flex items-center gap-2">
          <PieChartIcon className="h-4 w-4" />
          Pie Chart Settings
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <Tabs defaultValue="labels" className="w-full">
          <TabsList className="grid w-full grid-cols-1 gap-1 h-auto p-1 bg-gray-100 rounded-lg">
            <TabsTrigger
              value="labels"
              className="text-xs py-2 rounded-md transition-all data-[state=active]:bg-white data-[state=active]:text-gray-900 data-[state=active]:shadow-sm text-gray-500 hover:text-gray-700"
            >
              Data Labels
            </TabsTrigger>
          </TabsList>
          <TabsContent value="labels" className="space-y-4 pt-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Label Appearance</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center space-x-2">
                  <Switch
                    id="showDataLabels"
                    checked={dataLabelsConfig?.display === true}
                    onCheckedChange={(checked) => handleDatalabelsUpdate("display", checked)}
                  />
                  <Label htmlFor="showDataLabels">Show Data Labels</Label>
                </div>

                {dataLabelsConfig?.display && (
                  <>
                    <FontSettingSection
                      idPrefix="pie-datalabels"
                      value={mapChartJsFontValue(dataLabelsConfig?.font, dataLabelsConfig?.color as string)}
                      defaultFamily="Arial"
                      defaultSize={14}
                      defaultWeight="bold"
                      defaultColor="#000000"
                      weightOutputFormat="named"
                      sizeMin={6}
                      sizeMax={48}
                      showStyle={true}
                      showDecoration={false}
                      showTextCase={false}
                      showLetterSpacing={false}
                      onChange={(patch) =>
                        applyChartJsFontPatch(
                          patch,
                          (field, val) => handleFontUpdate(field, val),
                          (color) => handleDatalabelsUpdate("color", color)
                        )
                      }
                    />
                    <div className="flex items-center space-x-2">
                      <Switch
                        id="labelFormat"
                        checked={isPercentageFormat}
                        onCheckedChange={toggleFormat}
                      />
                      <Label htmlFor="labelFormat">
                        Show as Percentage (vs. Value)
                      </Label>
                    </div>

                    <div>
                      <Label htmlFor="labelPosition">Label Position (Anchor)</Label>
                      <Select
                        value={dataLabelsConfig?.anchor as string || 'center'}
                        onValueChange={(value) => handleDatalabelsUpdate('anchor', value)}
                      >
                        <SelectTrigger id="labelPosition">
                          <SelectValue placeholder="Select position" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="center">Center</SelectItem>
                          <SelectItem value="end">End (Outside)</SelectItem>
                          <SelectItem value="start">Start (Inside)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label htmlFor="labelAlign">Label Alignment (relative to Anchor)</Label>
                      <Select
                        value={dataLabelsConfig?.align as string || 'center'}
                        onValueChange={(value) => handleDatalabelsUpdate('align', value)}
                      >
                        <SelectTrigger id="labelAlign">
                          <SelectValue placeholder="Select alignment" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="center">Center</SelectItem>
                          <SelectItem value="end">End</SelectItem>
                          <SelectItem value="start">Start</SelectItem>
                          <SelectItem value="top">Top</SelectItem>
                          <SelectItem value="bottom">Bottom</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  );
}
