"use client"

import React, { useEffect, useState, useMemo } from "react"
import Link from "next/link"
import { GeistSans } from "geist/font/sans"
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  Copy,
  Home,
  LayoutDashboard,
  Loader2,
  Mail,
  RefreshCw,
  Sliders,
  Sparkles,
} from "lucide-react"
import { useAuth } from "@/components/auth/AuthProvider"
import { SimpleProfileDropdown } from "@/components/ui/simple-profile-dropdown"
import { ThemeToggle } from "@/components/ui/theme-toggle"

const SUPPORT_EMAIL = "support@aichartor.com"

const QUICK_DESTINATIONS = [
  {
    href: "/board",
    title: "Dashboard",
    description: "View your saved charts & templates",
    icon: LayoutDashboard,
  },
  {
    href: "/aichat",
    title: "AI Chat",
    description: "Generate charts with AI prompts",
    icon: Sparkles,
  },
  {
    href: "/editor",
    title: "Advanced Editor",
    description: "Customize data, axes & layouts",
    icon: Sliders,
  },
] as const

interface ErrorProps {
  error: Error & { digest?: string }
  reset: () => void
}

function isChunkLoadError(error: Error): boolean {
  return !!(
    error.name === "ChunkLoadError" ||
    error.message?.includes("ChunkLoadError") ||
    error.message?.includes("Loading chunk") ||
    error.message?.includes("Failed to fetch dynamically imported module") ||
    error.stack?.includes("__webpack_require__")
  )
}

export default function Error({ error, reset }: ErrorProps) {
  const { user, loading } = useAuth()
  const [mounted, setMounted] = useState(false)
  const [isAutoRefreshing, setIsAutoRefreshing] = useState(false)
  const [copiedEmail, setCopiedEmail] = useState(false)
  const [copiedDetails, setCopiedDetails] = useState(false)
  const [pageUrl, setPageUrl] = useState("")
  const [retriedOnce, setRetriedOnce] = useState(false)
  const isChunkError = isChunkLoadError(error)

  useEffect(() => {
    setMounted(true)
    if (typeof window !== "undefined") {
      setPageUrl(window.location.href)
    }
    console.error("Application error:", error)

    if (isChunkError) {
      const lastRefreshKey = "chunk_error_last_refresh"
      const lastRefresh = sessionStorage.getItem(lastRefreshKey)
      const now = Date.now()

      if (!lastRefresh || now - parseInt(lastRefresh, 10) > 10000) {
        setIsAutoRefreshing(true)
        sessionStorage.setItem(lastRefreshKey, now.toString())
        setTimeout(() => {
          window.location.reload()
        }, 1500)
      }
    }
  }, [error, isChunkError])

  const mailtoHref = useMemo(() => {
    const subject = isChunkError
      ? "Update / Resource Load Issue on AIChartor"
      : `Bug Report: ${error.name || "Application Error"} on AIChartor`

    const bodyLines = [
      "Hi AIChartor Support Team,",
      "",
      "I ran into an unexpected page error while using AIChartor:",
      "",
      `Page URL: ${pageUrl || "(unknown)"}`,
      `Error Type: ${error.name || "Error"}`,
      `Message: ${error.message || "(no message)"}`,
      error.digest ? `Error ID: ${error.digest}` : null,
      user?.email ? `Account: ${user.email}` : null,
      "",
      "Steps before this happened:",
      "- ",
    ].filter((line): line is string => line !== null)

    return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(
      subject
    )}&body=${encodeURIComponent(bodyLines.join("\n"))}`
  }, [isChunkError, pageUrl, error.name, error.message, error.digest, user?.email])

  const handleCopyEmail = () => {
    if (typeof navigator === "undefined" || !navigator.clipboard) return
    void navigator.clipboard.writeText(SUPPORT_EMAIL)
    setCopiedEmail(true)
    setTimeout(() => setCopiedEmail(false), 2000)
  }

  const handleCopyDiagnostics = () => {
    if (typeof navigator === "undefined" || !navigator.clipboard) return
    const text = [
      `URL: ${pageUrl || "(unknown)"}`,
      `Error: ${error.name}: ${error.message}`,
      error.digest ? `Digest: ${error.digest}` : null,
      process.env.NODE_ENV === "development" && error.stack ? `\n${error.stack}` : null,
    ]
      .filter(Boolean)
      .join("\n")
    void navigator.clipboard.writeText(text)
    setCopiedDetails(true)
    setTimeout(() => setCopiedDetails(false), 2000)
  }

  const handlePrimaryRetry = () => {
    if (isChunkError || retriedOnce) {
      window.location.reload()
      return
    }
    setRetriedOnce(true)
    reset()
  }

  if (isChunkError && isAutoRefreshing) {
    return (
      <div
        className={`${GeistSans.variable} ${GeistSans.className} font-sans min-h-screen bg-white dark:bg-slate-950 flex items-center justify-center p-4`}
      >
        <div className="text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200/70 dark:border-indigo-800/60 flex items-center justify-center mx-auto">
            <Loader2 className="h-6 w-6 animate-spin text-indigo-600 dark:text-indigo-400" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Updating Application...
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Refreshing resources so everything loads cleanly.
            </p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div
      className={`${GeistSans.variable} ${GeistSans.className} font-sans min-h-screen flex flex-col bg-white dark:bg-slate-950 transition-colors duration-300 relative overflow-x-clip`}
    >
      {/* Ambient Grid & Soft Indigo Aura matching 404 / NotFound */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none z-0">
        <div
          className="absolute inset-0 opacity-40"
          style={{
            backgroundImage: `linear-gradient(rgba(120,120,128,0.05) 1px, transparent 1px), linear-gradient(90deg, rgba(120,120,128,0.05) 1px, transparent 1px)`,
            backgroundSize: "60px 60px",
          }}
        />
        <div
          className={`absolute inset-x-0 top-0 h-[420px] bg-gradient-to-b ${
            isChunkError ? "from-amber-500/[0.04]" : "from-indigo-500/[0.045]"
          } to-transparent`}
        />
      </div>

      {/* Top Left Brand Wordmark */}
      <Link
        href="/"
        className="fixed top-5 left-5 sm:top-6 sm:left-8 z-50 flex items-center group transition-transform duration-200 active:scale-95"
      >
        <img
          src="/images/new%20logo%20Text.png"
          alt="AIChartor"
          className="h-4 sm:h-[18px] w-auto object-contain transition-transform duration-300 group-hover:scale-105 dark:invert"
        />
      </Link>

      {/* Top Right Profile Dropdown */}
      <div className="fixed top-4 right-5 sm:top-5 sm:right-8 z-50 flex items-center">
        {mounted && user ? (
          <SimpleProfileDropdown />
        ) : mounted && loading && !user ? (
          <div
            aria-hidden="true"
            className="h-8 w-8 rounded-full bg-slate-200/70 dark:bg-slate-800/70 animate-pulse"
          />
        ) : null}
      </div>

      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-4 sm:px-6 py-14 sm:py-16">
        <div className="w-full max-w-2xl mx-auto flex flex-col items-center text-center">
          {/* Status Pill */}
          <div
            className={`inline-flex items-center gap-2 px-3 py-1 rounded-full border text-xs font-semibold mb-4 ${
              isChunkError
                ? "bg-amber-50/90 dark:bg-amber-950/50 border-amber-200/80 dark:border-amber-800/60 text-amber-700 dark:text-amber-300"
                : "bg-rose-50/90 dark:bg-rose-950/40 border-rose-200/80 dark:border-rose-800/60 text-rose-700 dark:text-rose-300"
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isChunkError
                  ? "bg-amber-500 dark:bg-amber-400"
                  : "bg-rose-500 dark:bg-rose-400"
              }`}
            />
            <span>
              {isChunkError ? "Update Required · Sync Needed" : "Unexpected Error"}
            </span>
          </div>

          {/* Mini Chart Error Illustration Card matching NotFound visual motif */}
          <div className="w-52 h-28 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-[0_8px_30px_rgba(15,23,42,0.06)] dark:shadow-[0_8px_30px_rgba(0,0,0,0.4)] p-3.5 flex flex-col justify-between mx-auto mb-5 select-none">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-400/80" />
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400/80" />
                <span className="w-1.5 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700" />
              </div>
              <span className="text-[10px] font-mono font-medium text-slate-400 dark:text-slate-500">
                {isChunkError ? "chunk_stale" : "runtime_error"}
              </span>
            </div>

            <div className="flex items-end gap-2 h-14 px-1">
              <div className="h-7 flex-1 rounded-md bg-gradient-to-t from-blue-600 to-indigo-500 opacity-75" />
              <div className="h-11 flex-1 rounded-md bg-gradient-to-t from-blue-600 to-indigo-500 opacity-90" />
              <div className="h-5 flex-1 rounded-md bg-gradient-to-t from-indigo-600 to-violet-500 opacity-80" />
              <div
                className={`h-12 flex-1 rounded-md border-2 border-dashed flex items-center justify-center ${
                  isChunkError
                    ? "border-amber-300 dark:border-amber-700 bg-amber-50/70 dark:bg-amber-950/30 text-amber-600 dark:text-amber-400"
                    : "border-rose-300 dark:border-rose-700 bg-rose-50/70 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400"
                }`}
              >
                <AlertTriangle className="w-4 h-4" />
              </div>
            </div>
          </div>

          {/* Headline & Copy */}
          <h1 className="text-2xl sm:text-4xl font-semibold tracking-tight text-slate-900 dark:text-white">
            {isChunkError ? "A quick refresh is needed" : "Something went wrong"}
          </h1>
          <p className="text-sm sm:text-base text-slate-500 dark:text-slate-400 max-w-md mx-auto mt-2.5 leading-relaxed">
            {isChunkError
              ? "A newer version of AIChartor is available. Reloading will fetch the latest assets cleanly."
              : "We hit an unexpected issue while rendering this page. Your saved cloud charts remain safe."}
          </p>

          {/* Primary Recovery Actions */}
          <div className="flex flex-wrap items-center justify-center gap-3 mt-5">
            <button
              type="button"
              onClick={handlePrimaryRetry}
              className="h-10 px-5 rounded-full bg-gradient-to-r from-blue-600 via-indigo-600 to-indigo-700 hover:from-blue-500 hover:to-indigo-600 text-white text-sm font-semibold shadow-sm inline-flex items-center gap-2 transition-all cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>
                {isChunkError
                  ? "Refresh Now"
                  : retriedOnce
                  ? "Reload Page"
                  : "Try Again"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => (window.location.href = "/")}
              className="h-10 px-5 rounded-full border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer"
            >
              <Home className="w-4 h-4" />
              <span>Go Home</span>
            </button>
          </div>

          {/* Contact Support Card */}
          <div className="w-full max-w-xl mt-7 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/90 p-4 sm:p-5 text-left shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200/70 dark:border-indigo-800/60 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0">
                    <Mail className="w-3.5 h-3.5" />
                  </div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Still running into this?
                  </h2>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Email{" "}
                  <a
                    href={mailtoHref}
                    className="font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                  >
                    {SUPPORT_EMAIL}
                  </a>{" "}
                  and we&apos;ll help resolve it quickly. Pre-filled diagnostics are included automatically.
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={mailtoHref}
                  className="h-8 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>Email Support</span>
                </a>
                <button
                  type="button"
                  onClick={handleCopyEmail}
                  className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                  title={`Copy ${SUPPORT_EMAIL}`}
                >
                  {copiedEmail ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-slate-400" />
                      <span>Copy Email</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Expandable Diagnostics (Error Digest always useful; Stack shown in dev) */}
            {(error.digest || process.env.NODE_ENV === "development") && (
              <div className="mt-3.5 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col gap-2">
                <details className="text-xs group">
                  <summary className="cursor-pointer text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 font-medium select-none flex items-center justify-between">
                    <span>
                      Technical Details
                      {error.digest ? ` (ID: ${error.digest})` : ""}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault()
                        handleCopyDiagnostics()
                      }}
                      className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      {copiedDetails ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-600" />
                          <span>Copied Details</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copy Details</span>
                        </>
                      )}
                    </button>
                  </summary>
                  <div className="mt-2 bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 p-3 rounded-lg text-left font-mono text-[11px] overflow-auto max-h-48">
                    <div className="text-rose-600 dark:text-rose-400 font-semibold mb-1">
                      {error.name}: {error.message}
                    </div>
                    {error.digest && (
                      <div className="text-slate-500 dark:text-slate-400 mb-1">
                        Error ID: {error.digest}
                      </div>
                    )}
                    {process.env.NODE_ENV === "development" && error.stack && (
                      <pre className="whitespace-pre-wrap text-slate-600 dark:text-slate-400 leading-relaxed">
                        {error.stack}
                      </pre>
                    )}
                  </div>
                </details>
              </div>
            )}
          </div>

          {/* Quick Destinations */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 w-full max-w-2xl mt-7 pt-6 border-t border-slate-200/70 dark:border-slate-800/80 text-left">
            {QUICK_DESTINATIONS.map((item) => {
              const Icon = item.icon
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="group rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 hover:border-indigo-300 dark:hover:border-indigo-700 hover:shadow-sm p-3.5 flex flex-col justify-between transition-all duration-150"
                >
                  <div className="flex items-center justify-between mb-2">
                    <div className="w-8 h-8 rounded-lg bg-indigo-50/80 dark:bg-indigo-950/60 border border-indigo-200/60 dark:border-indigo-800/60 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
                      <Icon className="w-4 h-4" />
                    </div>
                    <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-white group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                      {item.title}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                      {item.description}
                    </p>
                  </div>
                </Link>
              )
            })}
          </div>
        </div>
      </main>

      {/* Footer matching NotFound */}
      <footer className="relative z-10 border-t border-neutral-200/80 dark:border-slate-800/70 bg-white dark:bg-slate-950">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-neutral-600 dark:text-slate-400">
          <div className="flex items-center gap-4">
            <span>© {new Date().getFullYear()} AIChartor. All rights reserved.</span>
            <Link
              href="/privacy"
              className="hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
            >
              Privacy
            </Link>
            <Link
              href="/terms"
              className="hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
            >
              Terms
            </Link>
          </div>
          <div className="flex items-center gap-2">
            <span className="font-medium">Theme</span>
            <ThemeToggle className="h-8 w-8 rounded-lg border border-neutral-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-neutral-600 hover:text-neutral-900 hover:bg-neutral-100 dark:text-slate-300 dark:hover:text-white dark:hover:bg-slate-800 shadow-sm transition-colors" />
          </div>
        </div>
      </footer>
    </div>
  )
}
