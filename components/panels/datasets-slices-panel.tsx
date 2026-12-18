"use client"

import { DatasetSettings } from "./datasets-slices/dataset-settings"

interface DatasetsSlicesPanelProps {
  showAppearanceTabs?: boolean
}

export function DatasetsSlicesPanel({ showAppearanceTabs = false }: DatasetsSlicesPanelProps = {}) {
  return <DatasetSettings showAppearanceTabs={showAppearanceTabs} />
}
