import type { FormatCategory, FormatSkeleton, FormatZone } from '@/lib/format-types'
import type { DecorationShape } from '@/lib/stores/decoration-store'
import { getUserStorageKey } from '@/lib/storage-utils'
import type { ZoneHistorySnapshot } from './format-builder-history'
import type { CustomGuideLine } from '@/lib/canvas-smart-guides'

export interface FormatBuilderDraft {
  formatName: string
  formatDesc: string
  category: FormatCategory
  tagsInput: string
  sortOrder: number
  skeleton: FormatSkeleton
  zoneHistory?: { past: ZoneHistorySnapshot[]; future: ZoneHistorySnapshot[] }
  shapeHistory?: { past: DecorationShape[][]; future: DecorationShape[][] }
}

export function getFormatDraftKey(editId: string | null | undefined, adminMode: boolean): string {
  return getUserStorageKey(`custom-format-draft-${adminMode ? 'admin' : 'user'}-${editId ? `edit-${editId}` : 'new'}`)
}

export function getFormatGuidesKey(editId: string | null | undefined, adminMode: boolean): string {
  return getUserStorageKey(`custom-format-guides-${adminMode ? 'admin' : 'user'}-${editId ? `edit-${editId}` : 'new'}`)
}

export function loadCustomGuides(key: string): CustomGuideLine[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (g: any): g is CustomGuideLine =>
        g &&
        typeof g.id === 'string' &&
        (g.axis === 'x' || g.axis === 'y') &&
        typeof g.pos === 'number' &&
        Number.isFinite(g.pos)
    )
  } catch {
    return []
  }
}

export function saveCustomGuides(key: string, guides: CustomGuideLine[]): void {
  if (typeof window === 'undefined') return
  try {
    if (guides.length === 0) window.localStorage.removeItem(key)
    else window.localStorage.setItem(key, JSON.stringify(guides))
  } catch {
    // Ignore storage failures
  }
}

export function parseFormatDraft(raw: string | null | undefined): FormatBuilderDraft | null {
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw)
    if (
      parsed &&
      typeof parsed === 'object' &&
      parsed.skeleton &&
      Array.isArray(parsed.skeleton.zones) &&
      typeof parsed.skeleton.dimensions?.width === 'number'
    ) {
      return parsed as FormatBuilderDraft
    }
  } catch {
    // Ignore corrupt storage entries
  }
  return null
}

export function loadFormatDraft(key: string): FormatBuilderDraft | null {
  if (typeof window === 'undefined') return null
  try {
    return parseFormatDraft(window.localStorage.getItem(key))
  } catch {
    return null
  }
}

export function saveFormatDraft(key: string, draft: FormatBuilderDraft): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(key, JSON.stringify(draft))
  } catch {
    // If history snapshots exceed localStorage quota, still preserve current canvas without history
    try {
      const { zoneHistory: _zh, shapeHistory: _sh, ...slim } = draft
      window.localStorage.setItem(key, JSON.stringify(slim))
    } catch {
      // Ignore QuotaExceededError / private-mode storage failures
    }
  }
}

export function clearFormatDraft(key: string): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.removeItem(key)
  } catch {
    // Ignore
  }
}

function inlineBlobUrlsInZones(zones: FormatZone[], blobCache: ReadonlyMap<string, string>): FormatZone[] {
  return zones.map((z: any) => {
    const top = typeof z?.imageUrl === 'string' ? blobCache.get(z.imageUrl) : undefined
    const nested = typeof z?.style?.imageUrl === 'string' ? blobCache.get(z.style.imageUrl) : undefined
    if (!top && !nested) return z
    return {
      ...z,
      ...(top ? { imageUrl: top } : {}),
      ...(nested ? { style: { ...z.style, imageUrl: nested } } : {}),
    }
  })
}

function inlineBlobUrlsInDecorations(
  decos: DecorationShape[],
  blobCache: ReadonlyMap<string, string>
): DecorationShape[] {
  return decos.map((d) => {
    const mapped = typeof d?.imageUrl === 'string' ? blobCache.get(d.imageUrl) : undefined
    return mapped ? { ...d, imageUrl: mapped } : d
  })
}

/** Replaces ephemeral `blob:` URLs with cached `data:` URIs without mutating live editor state. */
export function inlineBlobUrlsInSkeleton(
  skeleton: FormatSkeleton,
  blobCache: ReadonlyMap<string, string>
): FormatSkeleton {
  if (blobCache.size === 0) return skeleton
  return {
    ...skeleton,
    zones: inlineBlobUrlsInZones(skeleton.zones || [], blobCache),
    decorations: Array.isArray(skeleton.decorations)
      ? (inlineBlobUrlsInDecorations(skeleton.decorations as unknown as DecorationShape[], blobCache) as any)
      : skeleton.decorations,
  }
}

export function inlineBlobUrlsInDraft(
  draft: FormatBuilderDraft,
  blobCache: ReadonlyMap<string, string>
): FormatBuilderDraft {
  if (blobCache.size === 0) return draft
  const inlineZoneSnap = (s: ZoneHistorySnapshot): ZoneHistorySnapshot => ({
    ...s,
    zones: inlineBlobUrlsInZones(s.zones, blobCache),
  })
  return {
    ...draft,
    skeleton: inlineBlobUrlsInSkeleton(draft.skeleton, blobCache),
    ...(draft.zoneHistory
      ? {
          zoneHistory: {
            past: draft.zoneHistory.past.map(inlineZoneSnap),
            future: draft.zoneHistory.future.map(inlineZoneSnap),
          },
        }
      : {}),
    ...(draft.shapeHistory
      ? {
          shapeHistory: {
            past: draft.shapeHistory.past.map((arr) => inlineBlobUrlsInDecorations(arr, blobCache)),
            future: draft.shapeHistory.future.map((arr) => inlineBlobUrlsInDecorations(arr, blobCache)),
          },
        }
      : {}),
  }
}
