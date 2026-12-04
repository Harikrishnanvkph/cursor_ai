"use client"

import React, { useState, useEffect, useMemo, useCallback } from "react"
import { GeistSans } from "geist/font/sans"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog"
import { dataService } from "@/lib/data-service"
import { MODERN_PANEL_UI } from "@/components/editor/modern-panel-context"
import { cn } from "@/lib/utils"
import { toast } from "sonner"
import {
  Check,
  Copy,
  Image as ImageIcon,
  Loader2,
  Sparkles,
  Trash2,
  AlertTriangle,
} from "lucide-react"

interface MyImagesManagerProps {
  loadConversationsFromBackend: (forceRefresh?: boolean) => Promise<void>
  searchQuery?: string
  refreshSignal?: number
}

/**
 * Uploaded image library manager using VariantCard-aligned Slate + Indigo UI
 * and Radix Dialog cascade deletion warnings (no hand-rolled modal overlays).
 */
export function MyImagesManager({
  loadConversationsFromBackend,
  searchQuery = "",
  refreshSignal = 0,
}: MyImagesManagerProps) {
  const [images, setImages] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [deletingImage, setDeletingImage] = useState<any | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [usageFilter, setUsageFilter] = useState<"all" | "mapped" | "unused">("all")

  const fetchImages = useCallback(async () => {
    setLoading(true)
    try {
      const res = await dataService.getMyImages()
      if (res.data) {
        setImages(res.data)
      } else {
        toast.error(res.error || "Failed to load images")
      }
    } catch {
      toast.error("Failed to load images")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void fetchImages()
  }, [fetchImages, refreshSignal])

  const filteredImages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return images.filter((img) => {
      const hasMappings = Boolean(
        img.mappings?.charts?.length ||
          img.mappings?.templates?.length ||
          img.mappings?.formats?.length
      )
      if (usageFilter === "mapped" && !hasMappings) return false
      if (usageFilter === "unused" && hasMappings) return false

      if (q) {
        const matchesFilename = (img.filename || "").toLowerCase().includes(q)
        const matchesChart = (img.mappings?.charts || []).some((c: any) =>
          (c.title || "").toLowerCase().includes(q)
        )
        const matchesTpl = (img.mappings?.templates || []).some((t: any) =>
          (t.name || "").toLowerCase().includes(q)
        )
        const matchesFmt = (img.mappings?.formats || []).some((f: any) =>
          (f.name || "").toLowerCase().includes(q)
        )
        if (!matchesFilename && !matchesChart && !matchesTpl && !matchesFmt) {
          return false
        }
      }
      return true
    })
  }, [images, searchQuery, usageFilter])

  const handleCopyUrl = (id: string, url: string) => {
    navigator.clipboard.writeText(url)
    setCopiedId(id)
    setTimeout(() => setCopiedId(null), 2000)
  }

  const handleDelete = async () => {
    if (!deletingImage) return
    setIsDeleting(true)
    try {
      const res = await dataService.deleteMyImage(deletingImage.id)
      if (res.data?.success) {
        toast.success("Image deleted successfully!")
        setDeletingImage(null)
        await fetchImages()
        if (
          res.data.cascade?.charts?.length > 0 ||
          res.data.cascade?.templates?.length > 0 ||
          res.data.cascade?.formats?.length > 0
        ) {
          void loadConversationsFromBackend(true)
        }
      } else {
        toast.error(res.error || "Failed to delete image")
      }
    } catch {
      toast.error("Failed to delete image")
    } finally {
      setIsDeleting(false)
    }
  }

  if (loading) {
    return (
      <div className="py-20 flex flex-col items-center justify-center space-y-3">
        <Loader2 className="h-8 w-8 text-indigo-600 animate-spin" />
        <p className="text-xs text-slate-500 font-medium">
          Loading uploaded images...
        </p>
      </div>
    )
  }

  const hasDeleteMappings = Boolean(
    deletingImage?.mappings?.charts?.length ||
      deletingImage?.mappings?.templates?.length ||
      deletingImage?.mappings?.formats?.length
  )

  return (
    <div className="space-y-4">
      {/* Header & Usage Segmented Control */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200/80">
        <div className="space-y-0.5">
          <p className="text-slate-500 text-xs">
            Manage images stored in your workspace library and inspect where each asset is linked.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <div
            role="tablist"
            aria-label="Image filter"
            className={cn(MODERN_PANEL_UI.segTrack, "flex items-center gap-0.5")}
          >
            {(
              [
                { id: "all", label: "All" },
                { id: "mapped", label: "Mapped" },
                { id: "unused", label: "Unused" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={usageFilter === opt.id}
                onClick={() => setUsageFilter(opt.id)}
                className={cn(
                  MODERN_PANEL_UI.segItemBase,
                  "py-1 px-2.5",
                  usageFilter === opt.id &&
                    "bg-white text-indigo-700 font-semibold shadow-2xs"
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <span className="bg-indigo-50 text-indigo-700 border border-indigo-200/80 rounded-md px-2.5 py-1 text-[11px] font-semibold tabular-nums">
            {filteredImages.length}{" "}
            {filteredImages.length === 1 ? "image" : "images"}
          </span>
        </div>
      </div>

      {filteredImages.length === 0 ? (
        <div className="rounded-xl border border-slate-200/80 bg-white py-16 px-6 text-center max-w-xl mx-auto">
          <div className="max-w-sm mx-auto space-y-4">
            <div className="relative mx-auto w-fit">
              <div className="w-16 h-16 bg-indigo-50 border border-indigo-200/70 rounded-2xl mx-auto flex items-center justify-center">
                <ImageIcon className="h-8 w-8 text-indigo-600" strokeWidth={1.8} />
              </div>
              <div className="absolute -top-1.5 -right-1.5 w-6 h-6 bg-white border border-slate-200 rounded-full flex items-center justify-center shadow-2xs">
                <Sparkles className="h-3 w-3 text-indigo-600" />
              </div>
            </div>
            <div className="space-y-1.5">
              <h3 className="text-base font-bold text-slate-900">
                {images.length === 0 ? "No uploaded images" : "No matching images"}
              </h3>
              <p className="text-slate-500 text-xs leading-relaxed">
                {images.length === 0
                  ? "Images uploaded inside layout formats, image zones, or chart decorations appear here automatically."
                  : "Adjust your search or Mapped/Unused filter to see more assets."}
              </p>
            </div>
          </div>
        </div>
      ) : (
        <div
          className="grid gap-4 sm:gap-5"
          style={{
            gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
          }}
        >
          {filteredImages.map((img) => (
            <Card
              key={img.id}
              className="group border border-slate-200/80 bg-white shadow-none rounded-xl overflow-hidden hover:border-indigo-300 hover:shadow-md transition-[border-color,box-shadow] duration-150 flex flex-col"
            >
              {/* Thumbnail Stage */}
              <div className="relative aspect-video bg-slate-50/90 [background-image:radial-gradient(#cbd5e1_1px,transparent_1px)] [background-size:14px_14px] border-b border-slate-100 flex items-center justify-center overflow-hidden p-4">
                <img
                  src={img.image_url}
                  alt={img.filename}
                  className="max-h-full max-w-full object-contain rounded-md ring-1 ring-slate-900/10 shadow-2xs bg-white"
                />
              </div>

              {/* Card Body */}
              <CardContent className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                <div className="space-y-2.5">
                  <div>
                    <h4
                      className="font-semibold text-sm text-slate-900 truncate"
                      title={img.filename}
                    >
                      {img.filename}
                    </h4>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Uploaded{" "}
                      {new Date(img.created_at).toLocaleDateString(undefined, {
                        year: "numeric",
                        month: "short",
                        day: "numeric",
                      })}
                    </p>
                  </div>

                  {/* Mapping Badges */}
                  <div className="space-y-1.5">
                    <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                      Mapped to
                    </p>

                    {!img.mappings?.charts?.length &&
                    !img.mappings?.templates?.length &&
                    !img.mappings?.formats?.length ? (
                      <Badge
                        variant="outline"
                        className="bg-slate-50 text-slate-500 border-slate-200/80 shadow-none font-medium text-[10px] py-0.5 px-1.5 rounded-md"
                      >
                        Unused / No mappings
                      </Badge>
                    ) : (
                      <div className="flex flex-wrap gap-1 max-h-[104px] overflow-y-auto pr-1">
                        {img.mappings.charts?.map((c: any) => (
                          <Badge
                            key={c.id}
                            variant="outline"
                            className="bg-indigo-50 text-indigo-700 border-indigo-200/70 shadow-none font-medium text-[10px] py-0.5 px-1.5 truncate max-w-[200px] rounded-md"
                            title={`Chart: ${c.title}`}
                          >
                            Chart: {c.title}
                          </Badge>
                        ))}
                        {img.mappings.templates?.map((t: any) => (
                          <Badge
                            key={t.id}
                            variant="outline"
                            className="bg-amber-50 text-amber-700 border-amber-200/70 shadow-none font-medium text-[10px] py-0.5 px-1.5 truncate max-w-[200px] rounded-md"
                            title={`Template: ${t.name}`}
                          >
                            Tpl: {t.name}
                          </Badge>
                        ))}
                        {img.mappings.formats?.map((f: any) => (
                          <Badge
                            key={f.id}
                            variant="outline"
                            className="bg-emerald-50 text-emerald-700 border-emerald-200/70 shadow-none font-medium text-[10px] py-0.5 px-1.5 truncate max-w-[200px] rounded-md"
                            title={`Format: ${f.name}`}
                          >
                            Fmt: {f.name}
                          </Badge>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Action Row */}
                <div className="flex items-center gap-1.5 pt-2 border-t border-slate-100">
                  <Button
                    type="button"
                    onClick={() => handleCopyUrl(img.id, img.image_url)}
                    variant="outline"
                    className="flex-1 h-8 text-xs font-medium px-2 border-slate-200 bg-white hover:bg-slate-50 hover:text-indigo-700 hover:border-indigo-200 text-slate-700 rounded-lg gap-1.5 flex items-center justify-center shadow-none transition-colors cursor-pointer"
                  >
                    {copiedId === img.id ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5 text-slate-400" />
                        <span>Copy URL</span>
                      </>
                    )}
                  </Button>
                  <Button
                    type="button"
                    onClick={() => setDeletingImage(img)}
                    variant="outline"
                    className="h-8 w-8 p-0 border-slate-200 bg-white hover:bg-red-50 hover:border-red-200 text-red-600 hover:text-red-700 rounded-lg flex items-center justify-center shadow-none transition-colors cursor-pointer"
                    title="Delete Image"
                    aria-label="Delete Image"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Radix Dialog Cascade Delete Warning */}
      <Dialog
        open={Boolean(deletingImage)}
        onOpenChange={(open) => {
          if (!open && !isDeleting) setDeletingImage(null)
        }}
      >
        <DialogContent
          hideCloseButton={isDeleting}
          className={`w-[92vw] sm:max-w-md p-0 overflow-hidden bg-white border border-slate-200 rounded-xl shadow-xl ${GeistSans.variable} ${GeistSans.className} font-sans`}
        >
          <DialogHeader className="bg-red-50/70 border-b border-red-100 p-4 sm:p-5 text-left">
            <div className="flex items-center gap-2.5 text-red-600">
              <div className="w-8 h-8 rounded-lg bg-red-100/80 flex items-center justify-center shrink-0">
                <Trash2 className="h-4 w-4" />
              </div>
              <div>
                <DialogTitle className="text-sm sm:text-base font-semibold text-red-950">
                  Delete Uploaded Image?
                </DialogTitle>
                <DialogDescription className="text-slate-600 text-xs mt-0.5">
                  This action is permanent and removes the image from cloud storage.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          {deletingImage && (
            <div className="p-4 sm:p-5 space-y-3.5 text-xs sm:text-sm text-slate-700">
              <p>
                Are you sure you want to permanently delete{" "}
                <strong className="text-slate-900 font-semibold break-all">
                  {deletingImage.filename}
                </strong>
                ?
              </p>

              {hasDeleteMappings ? (
                <div className="p-3.5 bg-red-50/80 border border-red-200/80 rounded-xl space-y-2">
                  <p className="text-xs font-semibold text-red-800 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    Deleting this image will cascade across linked assets:
                  </p>
                  <ul className="text-xs text-red-900 space-y-1 list-disc pl-4 font-medium leading-relaxed max-h-36 overflow-y-auto">
                    {deletingImage.mappings.charts?.map((c: any) => (
                      <li key={c.id}>
                        Chart: <span className="font-semibold">{c.title}</span>
                      </li>
                    ))}
                    {deletingImage.mappings.templates?.map((t: any) => (
                      <li key={t.id}>
                        Template: <span className="font-semibold">{t.name}</span>
                      </li>
                    ))}
                    {deletingImage.mappings.formats?.map((f: any) => (
                      <li key={f.id}>
                        Format Blueprint: <span className="font-semibold">{f.name}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="text-[11px] text-red-700">
                    Associated database conversations and layout blueprints depending on this asset will be removed.
                  </p>
                </div>
              ) : (
                <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200/80 p-3 rounded-xl leading-relaxed">
                  This image is currently unused across charts, templates, and format blueprints.
                </p>
              )}
            </div>
          )}

          <DialogFooter className="bg-slate-50 border-t border-slate-200 px-4 py-3 sm:px-5 flex flex-row items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeletingImage(null)}
              disabled={isDeleting}
              className="h-8 text-xs font-medium px-3.5 border-slate-200 bg-white hover:bg-slate-100 text-slate-700 rounded-lg shadow-none cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={() => void handleDelete()}
              disabled={isDeleting}
              className="h-8 text-xs font-semibold px-3.5 bg-red-600 hover:bg-red-700 text-white rounded-lg flex items-center gap-1.5 shadow-none cursor-pointer"
            >
              {isDeleting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Deleting...
                </>
              ) : (
                "Delete Permanently"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
