"use client"

import React from 'react'
import { useFormatBuilder } from '../format-builder-context'
import { ZONE_COLORS, ZONE_ICONS } from '../format-builder-utils'
import { PanelSection } from './panel-section'
import { TextZoneStyles } from '../zone-styles/text-zone-styles'
import { StatZoneStyles } from '../zone-styles/stat-zone-styles'
import { ChartZoneStyles } from '../zone-styles/chart-zone-styles'
import { BackgroundZoneStyles } from '../zone-styles/background-zone-styles'
import { DecorationZoneStyles } from '../zone-styles/decoration-zone-styles'
import { ImageZoneStyles } from '../zone-styles/image-zone-styles'

export function ZonePropertiesContent({ showContentControls = true }: { showContentControls?: boolean }) {
  const { selectedZone } = useFormatBuilder()

  if (!selectedZone) return null

  const zone = selectedZone

  return (
    <div className="space-y-3">
      {/* ── Type-specific style panels ── */}
      {zone.type === 'text' && <TextZoneStyles />}
      {zone.type === 'stat' && <StatZoneStyles />}
      {zone.type === 'chart' && <ChartZoneStyles />}
      {zone.type === 'background' && <BackgroundZoneStyles showContentControls={showContentControls} />}
      {zone.type === 'decoration' && <DecorationZoneStyles />}
      {zone.type === 'image' && <ImageZoneStyles showContentControls={showContentControls} />}
    </div>
  )
}

export function ZonePropertiesPanel() {
  const { selectedZone } = useFormatBuilder()

  if (!selectedZone) return null

  const zone = selectedZone
  const colors = ZONE_COLORS[zone.type] || ZONE_COLORS.decoration

  return (
    <PanelSection
      title={`${zone.type} Properties`}
      icon={ZONE_ICONS[zone.type]}
      accentColor={colors.accent}
      defaultOpen
    >
      <ZonePropertiesContent />
    </PanelSection>
  )
}
