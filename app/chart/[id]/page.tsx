"use client"

import React, { useEffect, useState, useRef } from "react"
import { useParams, useRouter } from "next/navigation"
import { dataService } from "@/lib/data-service"
import { Chart as ChartJS } from "chart.js"
import "@/lib/chart-registration" // Import Chart.js registration
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { toast } from "sonner"
import {
  ArrowLeft,
  Download,
  Edit3,
  Loader2,
  Share2, Copy, BarChart2, Calendar, FileCode
} from "lucide-react"
import Link from "next/link"
import Image from "next/image"
import { embedImagesAsBase64 } from "@/lib/utils/html-export-utils"
import { chartTypeMapping, type SupportedChartType } from "@/lib/chart-defaults"
import { formatChartTypeName, getChartTypeBadgeClass } from "@/lib/chart-type-meta"

interface ChartSnapshot {
  chart_type: string
  chart_data: any
  chart_config: any
}

interface ConversationData {
  id: string
  title: string
  created_at: string
  snapshot: ChartSnapshot | null
}

export default function PublicChartPage() {
  const params = useParams()
  const router = useRouter()
  const id = params.id as string
  const [conversation, setConversation] = useState<ConversationData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const chartRef = useRef<ChartJS | null>(null)

  useEffect(() => {
    if (!id) return

    const loadChart = async () => {
      try {
        setLoading(true)
        setError(null)

        // Fetch conversation details (includes current snapshot)
        const convResponse = await dataService.getConversation(id)
        if (convResponse.error || !convResponse.data) {
          setError("Chart not found")
          return
        }

        // Extract current snapshot from conversation response
        const snapshot = convResponse.data.chart_snapshots?.[0]
        if (!snapshot) {
          // Fallback: fetch snapshot separately if not included
          const snapshotResponse = await dataService.getCurrentChartSnapshot(id)
          if (snapshotResponse.error || !snapshotResponse.data) {
            setError("Chart data not available")
            return
          }
          setConversation({
            id: convResponse.data.id,
            title: convResponse.data.title,
            created_at: convResponse.data.created_at,
            snapshot: snapshotResponse.data
          })
          return
        }

        setConversation({
          id: convResponse.data.id,
          title: convResponse.data.title,
          created_at: convResponse.data.created_at,
          snapshot
        })
      } catch (err) {
        console.error("Error loading chart:", err)
        setError("Failed to load chart")
      } finally {
        setLoading(false)
      }
    }

    loadChart()
  }, [id])

  useEffect(() => {
    if (!canvasRef.current || !conversation?.snapshot) return

    const ctx = canvasRef.current.getContext("2d")
    if (!ctx) return

    // Destroy previous chart if exists
    if (chartRef.current) {
      chartRef.current.destroy()
    }

    try {
      const resolvedType = chartTypeMapping[conversation.snapshot.chart_type as SupportedChartType] || conversation.snapshot.chart_type;
      chartRef.current = new ChartJS(ctx, {
        type: resolvedType as any,
        data: {
          ...conversation.snapshot.chart_data,
          datasets: (conversation.snapshot.chart_data?.datasets || []).map((ds: any) => ({
            ...ds,
            type: ds.type ? (chartTypeMapping[ds.type as SupportedChartType] || ds.type) : undefined
          }))
        },
        options: {
          ...conversation.snapshot.chart_config,
          responsive: true,
          maintainAspectRatio: true,
        },
      })
    } catch (error) {
      console.error("Error creating chart:", error)
    }

    return () => {
      if (chartRef.current) {
        chartRef.current.destroy()
        chartRef.current = null
      }
    }
  }, [conversation])

  const handleDownloadPNG = async () => {
    if (!conversation?.snapshot) return

    let chart: ChartJS | null = null
    try {
      const canvas = document.createElement("canvas")
      canvas.width = 1920
      canvas.height = 1080

      const ctx = canvas.getContext("2d")
      if (!ctx) {
        toast.error("Failed to create canvas context")
        return
      }

      const resolvedType = chartTypeMapping[conversation.snapshot.chart_type as SupportedChartType] || conversation.snapshot.chart_type;
      chart = new ChartJS(ctx, {
        type: resolvedType as any,
        data: {
          ...conversation.snapshot.chart_data,
          datasets: (conversation.snapshot.chart_data?.datasets || []).map((ds: any) => ({
            ...ds,
            type: ds.type ? (chartTypeMapping[ds.type as SupportedChartType] || ds.type) : undefined
          }))
        },
        options: {
          ...conversation.snapshot.chart_config,
          animation: false,
          responsive: false,
        },
      })

      await new Promise(resolve => setTimeout(resolve, 500))

      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve))
      if (!blob) {
        toast.error("Failed to generate image")
        return
      }

      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = `${conversation.title.replace(/[^a-z0-9]/gi, '_')}.png`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)

      toast.success("PNG downloaded successfully!")
    } catch (error) {
      console.error("Download error:", error)
      toast.error("Failed to download PNG")
    } finally {
      chart?.destroy()
    }
  }

  const handleDownloadHTML = async () => {
    if (!conversation?.snapshot) return

    try {
      toast.loading("Preparing HTML export...", { id: "html-export" })

      const inferredMode = conversation.snapshot.chart_data?.datasets?.some(
        (ds: any) => ds?.mode === 'grouped' || Boolean(ds?.groupId)
      )
        ? 'grouped'
        : 'single'
      const decorationShapes = Array.isArray(conversation.snapshot.chart_config?.decorationShapes)
        ? conversation.snapshot.chart_config.decorationShapes
        : []

      const { downloadChartAsHTML } = await import("@/lib/html-exporter")
      const exportResult = await downloadChartAsHTML({
        title: conversation.title,
        fileName: `${conversation.title.replace(/[^a-z0-9]/gi, '_')}.html`,
        chartDataOverride: conversation.snapshot.chart_data,
        chartConfigOverride: conversation.snapshot.chart_config,
        chartTypeOverride: conversation.snapshot.chart_type as SupportedChartType,
        chartModeOverride: inferredMode,
        decorationShapesOverride: decorationShapes,
      })

      if (exportResult && !exportResult.success) {
        toast.error("Failed to generate HTML", { id: "html-export" })
        return
      }

      toast.success("HTML downloaded successfully!", { id: "html-export" })
    } catch (error) {
      console.error("HTML export error:", error)
      toast.error("Failed to generate HTML", { id: "html-export" })
    }
  }

  const handleCopyLink = () => {
    navigator.clipboard.writeText(window.location.href)
    toast.success("Link copied to clipboard!")
  }

  const formatDate = (dateString: string) => {
    const date = new Date(dateString)
    return date.toLocaleDateString("en-US", {
      month: "long",
      day: "numeric",
      year: "numeric"
    })
  }

  const getChartTypeColor = (type: string) => {
    return getChartTypeBadgeClass(type)
  }

  /* ─────────────── LOADING STATE ─────────────── */
  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center relative overflow-hidden">
        {/* Ambient glow orbs */}
        <div className="fixed top-[-10%] left-[-5%] w-96 h-96 rounded-full bg-violet-600/20 blur-[120px] pointer-events-none -z-0" />
        <div className="fixed bottom-[-10%] right-[-5%] w-96 h-96 rounded-full bg-indigo-600/20 blur-[120px] pointer-events-none -z-0" />

        <div className="relative z-10 flex flex-col items-center gap-6">
          {/* Gradient logo mark */}
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-violet-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-violet-500/30">
            <BarChart2 className="w-8 h-8 text-white" />
          </div>
          <div className="flex flex-col items-center gap-3">
            <div className="flex items-center gap-2">
              <Loader2 className="h-5 w-5 animate-spin text-violet-400" />
              <span className="text-slate-300 font-medium text-sm tracking-wide">Loading chart</span>
            </div>
            {/* Animated dots */}
            <div className="flex items-center gap-1.5">
              {[0, 150, 300].map((delay) => (
                <span
                  key={delay}
                  className="w-1.5 h-1.5 rounded-full bg-violet-500 animate-bounce"
                  style={{ animationDelay: `${delay}ms` }}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    )
  }

  /* ─────────────── ERROR STATE ─────────────── */
  if (error || !conversation) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
        <div className="text-center max-w-md w-full">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl shadow-xl p-10 flex flex-col items-center gap-5">
            <div className="w-16 h-16 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center">
              <BarChart2 className="w-8 h-8 text-rose-400" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-xl font-bold text-slate-100">Chart Not Found</h1>
              <p className="text-slate-400 text-sm leading-relaxed">
                {error || "The chart you're looking for doesn't exist or has been deleted."}
              </p>
            </div>
            <Link href="/board">
              <Button
                size="sm"
                className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 hover:border-slate-600 transition-all"
              >
                <ArrowLeft className="h-4 w-4 mr-2" />
                Back to Board
              </Button>
            </Link>
          </div>
        </div>
      </div>
    )
  }

  /* ─────────────── MAIN RENDER ─────────────── */
  return (
    <div className="min-h-screen bg-slate-950 flex flex-col">

      {/* ── Header bar ── */}
      <header className="sticky top-0 z-10 bg-slate-900 border-b border-slate-800 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          {/* Brand */}
          <Link href="/" className="flex items-center gap-2.5 group shrink-0">
            <Image src="/svg/aichartor-icon-top-rounded.svg" alt="Logo" width={28} height={28} className="rounded-lg invert" />
            <span className="text-sm font-semibold text-slate-200 group-hover:text-white transition-colors">
              ChartAI
            </span>
          </Link>

          {/* Action buttons */}
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="ghost"
              onClick={handleCopyLink}
              className="h-8 px-3 text-slate-400 hover:text-slate-200 hover:bg-slate-800 border border-transparent hover:border-slate-700 transition-all text-xs gap-1.5"
            >
              <Copy className="h-3.5 w-3.5" />
              Copy link
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={handleDownloadPNG}
              className="h-8 px-3 text-slate-400 hover:text-slate-200 hover:bg-slate-800 border border-transparent hover:border-slate-700 transition-all text-xs gap-1.5"
            >
              <Download className="h-3.5 w-3.5" />
              PNG
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={handleDownloadHTML}
              className="h-8 px-3 text-slate-400 hover:text-slate-200 hover:bg-slate-800 border border-transparent hover:border-slate-700 transition-all text-xs gap-1.5"
            >
              <FileCode className="h-3.5 w-3.5" />
              HTML
            </Button>
          </div>
        </div>
      </header>

      {/* ── Main content ── */}
      <main className="flex-1 flex flex-col items-center justify-start py-10 px-4 sm:px-6">
        <div className="w-full max-w-5xl flex flex-col gap-6">

          {/* Chart title + metadata row */}
          <div className="flex flex-col gap-3">
            <div className="flex items-start gap-3">
              {/* Chart type icon flair */}
              <div className="mt-0.5 w-9 h-9 rounded-xl bg-gradient-to-br from-violet-500/20 to-indigo-600/20 border border-violet-500/20 flex items-center justify-center shrink-0">
                <BarChart2 className="w-4 h-4 text-violet-400" />
              </div>
              <div className="flex flex-col gap-1 min-w-0">
                <h1 className="text-xl font-bold text-slate-100 leading-snug break-words">
                  {conversation.title}
                </h1>
                {/* Gradient underline accent */}
                <div className="h-0.5 w-16 rounded-full bg-gradient-to-r from-violet-500 to-indigo-500 opacity-80" />
              </div>
            </div>

            {/* Metadata row */}
            <div className="flex flex-wrap items-center gap-2 pl-12">
              {conversation.snapshot?.chart_type && (
                <Badge
                  variant="outline"
                  className={`text-xs font-medium border px-2 py-0.5 ${getChartTypeColor(conversation.snapshot.chart_type)}`}
                >
                  {formatChartTypeName(conversation.snapshot.chart_type)}
                </Badge>
              )}
              <span className="flex items-center gap-1.5 text-xs text-slate-500">
                <Calendar className="h-3.5 w-3.5 text-slate-600" />
                {formatDate(conversation.created_at)}
              </span>
            </div>
          </div>

          {/* ── Chart container card ── */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl shadow-xl overflow-hidden">
            {/* Card top bar */}
            <div className="flex items-center justify-between px-5 py-3 border-b border-slate-800/60">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-slate-700" />
                <span className="w-2.5 h-2.5 rounded-full bg-slate-700" />
                <span className="w-2.5 h-2.5 rounded-full bg-slate-700" />
              </div>
              <span className="text-xs text-slate-600 font-mono tracking-wide">chart preview</span>
              <div className="w-12" />
            </div>

            {/* Canvas area */}
            <div className="p-6 sm:p-8">
              <canvas ref={canvasRef} />
            </div>
          </div>

        </div>
      </main>

      {/* ── Footer ── */}
      <footer className="border-t border-slate-800 bg-slate-900 py-5 px-6">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          <p className="text-xs text-slate-600">
            Powered by{" "}
            <Link
              href="/"
              className="text-violet-400 hover:text-violet-300 font-medium transition-colors"
            >
              ChartAI
            </Link>
          </p>
          <div className="flex items-center gap-4">
            <Link href="/board" className="text-xs text-slate-600 hover:text-slate-400 transition-colors">
              Board
            </Link>
            <Link href="/" className="text-xs text-slate-600 hover:text-slate-400 transition-colors">
              Home
            </Link>
          </div>
        </div>
      </footer>
    </div>
  )
}
