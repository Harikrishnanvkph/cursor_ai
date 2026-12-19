"use client"

import React from "react"
import { getImageShapeGeometry } from "@/lib/format-image-shapes"

const ZONE_COLORS: Record<string, { bg: string; border: string }> = {
  chart: { bg: "rgba(59, 130, 246, 0.3)", border: "rgba(59, 130, 246, 0.5)" },
  text: { bg: "rgba(16, 185, 129, 0.2)", border: "rgba(16, 185, 129, 0.4)" },
  stat: { bg: "rgba(245, 158, 11, 0.3)", border: "rgba(245, 158, 11, 0.5)" },
  image: { bg: "rgba(6, 182, 212, 0.2)", border: "rgba(6, 182, 212, 0.45)" },
  background: { bg: "rgba(139, 92, 246, 0.15)", border: "rgba(139, 92, 246, 0.3)" },
  decoration: { bg: "rgba(236, 72, 153, 0.12)", border: "rgba(236, 72, 153, 0.3)" },
}

export function TemplateSkeletonPreview({
  skeleton,
  dims,
  height = 140,
  previewWidth = 240,
}: {
  skeleton: any
  dims: { width: number; height: number }
  height?: number
  previewWidth?: number
}) {
  const zones = (skeleton?.zones || []).filter((z: any) => z.visible !== false && z.position)
  const decorations = (skeleton?.decorations || []).filter(
    (d: any) => d && d.visible !== false && typeof d.x === "number" && typeof d.y === "number"
  )
  const palette = skeleton?.colorPalette
  const safeW = Math.max(1, dims?.width || 1080)
  const safeH = Math.max(1, dims?.height || 1080)
  const scale = Math.min(previewWidth / safeW, height / safeH, 1)

  return (
    <div
      className="relative w-full mb-2 shrink-0 flex items-center justify-center pointer-events-none"
      style={{ height }}
    >
      <div
        className="relative shadow-sm rounded-sm bg-white ring-1 ring-gray-200 overflow-hidden"
        style={{
          width: safeW * scale,
          height: safeH * scale,
          backgroundColor: palette?.background || "#f8f9fa",
        }}
      >
        {zones.map((zone: any) => {
          const colors = ZONE_COLORS[zone.type] || ZONE_COLORS.decoration
          const zoneW = zone.position.width * scale
          const zoneH = zone.position.height * scale
          const imgGeom =
            zone.type === "image"
              ? getImageShapeGeometry(zone.style?.shape, zone.style?.borderRadius, scale)
              : null

          return (
            <div
              key={zone.id}
              className="absolute flex items-center justify-center overflow-hidden"
              style={{
                left: zone.position.x * scale,
                top: zone.position.y * scale,
                width: zoneW,
                height: zoneH,
                backgroundColor: colors.bg,
                borderColor: colors.border,
                borderWidth: 1,
                borderStyle: "solid",
                ...(imgGeom?.kind === "radius" && imgGeom.borderRadiusCss
                  ? { borderRadius: imgGeom.borderRadiusCss }
                  : {}),
                ...(imgGeom?.kind === "clip" && imgGeom.clipPathCss
                  ? { clipPath: imgGeom.clipPathCss }
                  : {}),
              }}
            >
              {zoneW > 20 && zoneH > 10 && (
                <span
                  className="text-[6px] font-semibold uppercase tracking-wider truncate px-0.5 opacity-70"
                  style={{ color: colors.border }}
                >
                  {zone.type === "chart"
                    ? "📊"
                    : zone.type === "stat"
                    ? "#"
                    : zone.type === "image"
                    ? "🖼"
                    : zone.type === "text"
                    ? zone.role === "title"
                      ? "T"
                      : "Aa"
                    : ""}
                </span>
              )}
            </div>
          )
        })}
        {decorations.map((deco: any, i: number) => {
          const dw = Math.max(2, (deco.width || 24) * scale)
          const dh = Math.max(2, (deco.height || 24) * scale)
          return (
            <div
              key={deco.id || i}
              className="absolute pointer-events-none"
              style={{
                left: deco.x * scale,
                top: deco.y * scale,
                width: dw,
                height: dh,
                backgroundColor: "rgba(236, 72, 153, 0.14)",
                border: "1px dashed rgba(236, 72, 153, 0.45)",
                borderRadius: deco.type === "circle" ? "9999px" : undefined,
              }}
            />
          )
        })}
      </div>
    </div>
  )
}
