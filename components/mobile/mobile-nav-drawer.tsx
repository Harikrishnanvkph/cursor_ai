"use client"

import React, { useState, useRef, useEffect, useCallback } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  Sparkles,
  SlidersHorizontal,
  LayoutDashboard,
  Check,
  ChevronRight,
  User,
} from "lucide-react"
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet"
import { HistoryDropdown } from "@/components/history-dropdown"
import { UserAvatar } from "@/components/ui/user-avatar"
import { SimpleProfileDropdown } from "@/components/ui/simple-profile-dropdown"
import { useSubscriptionQuota } from "@/lib/hooks/use-subscription-quota"
import type { WorkspaceAppKey } from "@/components/shared/workspace-app-switcher"
import { cn } from "@/lib/utils"

interface NavPageItem {
  key: WorkspaceAppKey
  label: string
  href: string
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>
}

const NAV_PAGES: NavPageItem[] = [
  {
    key: "aichat",
    label: "AI Chart",
    href: "/aichat",
    icon: Sparkles,
  },
  {
    key: "editor",
    label: "Advanced Editor",
    href: "/editor",
    icon: SlidersHorizontal,
  },
  {
    key: "board",
    label: "Dashboard",
    href: "/board",
    icon: LayoutDashboard,
  },
]

export interface MobileNavDrawerProps {
  activeApp: WorkspaceAppKey
  variant?: "light" | "onColor"
  onConversationRestored?: () => void
}

/**
 * Shared ChatGPT-style mobile navigation drawer (<= 767px) triggered by a
 * minimalist asymmetric 2-line sandwich icon. Displays brand header, page links,
 * inline Recents history list, and a pinned bottom Profile row.
 */
export function MobileNavDrawer({
  activeApp,
  variant = "light",
  onConversationRestored,
}: MobileNavDrawerProps) {
  const router = useRouter()
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [profileSheetOpen, setProfileSheetOpen] = useState(false)
  const profileTimerRef = useRef<number | null>(null)
  const { user, isPro, isLite } = useSubscriptionQuota()

  useEffect(() => {
    return () => {
      if (profileTimerRef.current !== null) {
        window.clearTimeout(profileTimerRef.current)
      }
    }
  }, [])

  const handleConversationRestored = useCallback(() => {
    setDrawerOpen(false)
    onConversationRestored?.()
    if (activeApp === "board") {
      router.push("/aichat")
    }
  }, [activeApp, onConversationRestored, router])

  const handleOpenProfile = useCallback(() => {
    setDrawerOpen(false)
    if (profileTimerRef.current !== null) {
      window.clearTimeout(profileTimerRef.current)
    }
    profileTimerRef.current = window.setTimeout(() => {
      setProfileSheetOpen(true)
      profileTimerRef.current = null
    }, 120)
  }, [])

  const displayName = user?.full_name || user?.email?.split("@")[0] || "Account"
  const tierLabel = isPro ? "PRO" : isLite ? "LITE" : "FREE"
  const tierBadgeClass = isPro
    ? "bg-violet-50 text-[#5E35B8] border border-violet-200/80"
    : "bg-slate-100 text-slate-600 border border-slate-200/80"

  return (
    <>
      <button
        type="button"
        onClick={() => setDrawerOpen(true)}
        aria-label="Open navigation menu"
        title="Open navigation"
        className={cn(
          "h-9 w-9 -ml-1 rounded-xl flex items-center justify-center transition-colors cursor-pointer shrink-0 outline-none",
          variant === "onColor"
            ? "text-white/95 hover:bg-white/15 active:bg-white/25 focus-visible:ring-2 focus-visible:ring-white/75"
            : "text-slate-700 hover:bg-slate-100 active:bg-slate-200/70 hover:text-slate-900 focus-visible:ring-2 focus-visible:ring-[#7B4CE8]/40"
        )}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          className="w-5 h-5"
          aria-hidden="true"
        >
          <line x1="4" y1="8.5" x2="20" y2="8.5" />
          <line x1="4" y1="15.5" x2="14.5" y2="15.5" />
        </svg>
      </button>

      <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
        <SheetContent
          side="left"
          onOpenAutoFocus={(e) => e.preventDefault()}
          onInteractOutside={(e) => {
            const target = e.target as HTMLElement | null
            if (target?.closest?.("[data-confirm-dialog]")) e.preventDefault()
          }}
          className="w-[82vw] max-w-[310px] sm:max-w-[310px] p-0 gap-0 flex flex-col bg-white border-r border-slate-200/80 z-[115] font-sans overflow-hidden"
        >
          <SheetHeader className="sr-only">
            <SheetTitle>Navigation</SheetTitle>
            <SheetDescription>
              Switch pages, browse recent charts, and manage your account
            </SheetDescription>
          </SheetHeader>

          {/* Zone 1: Top Brand Logo Header */}
          <div className="h-[52px] px-4 pr-12 border-b border-slate-100 flex items-center gap-2.5 shrink-0 pt-safe">
            <Link
              href="/"
              prefetch={false}
              onClick={() => setDrawerOpen(false)}
              className="flex items-center gap-2.5 min-w-0 outline-none focus-visible:ring-2 focus-visible:ring-[#7B4CE8]/40 rounded-lg"
            >
              <img
                src="/svg/aichartor-icon-top-rounded.svg"
                alt="AIChartor"
                className="w-6 h-6 object-contain shrink-0"
              />
              <span className="text-[15px] font-bold tracking-tight text-slate-900 truncate">
                AIChartor
              </span>
            </Link>
          </div>

          {/* Zone 2: Pages / Workspaces */}
          <nav
            aria-label="Workspace pages"
            className="px-2.5 py-2.5 border-b border-slate-100 space-y-0.5 shrink-0"
          >
            {NAV_PAGES.map((page) => {
              const Icon = page.icon
              const isActive = activeApp === page.key
              const itemClasses = cn(
                "w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-[13px] transition-colors cursor-pointer",
                isActive
                  ? "bg-violet-50/90 text-[#5E35B8] font-semibold"
                  : "text-slate-700 hover:bg-slate-100/80 hover:text-slate-900 font-medium"
              )

              if (isActive) {
                return (
                  <button
                    key={page.key}
                    type="button"
                    onClick={() => setDrawerOpen(false)}
                    className={itemClasses}
                    aria-current="page"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon className="w-4 h-4 text-[#7B4CE8] shrink-0" strokeWidth={2} />
                      <span className="truncate">{page.label}</span>
                    </span>
                    <Check className="w-4 h-4 text-[#7B4CE8] shrink-0" strokeWidth={2} />
                  </button>
                )
              }

              return (
                <Link
                  key={page.key}
                  href={page.href}
                  prefetch={false}
                  onClick={() => setDrawerOpen(false)}
                  className={itemClasses}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="w-4 h-4 text-slate-500 shrink-0" strokeWidth={1.9} />
                    <span className="truncate">{page.label}</span>
                  </span>
                </Link>
              )
            })}
          </nav>

          {/* Zone 3: Inline Recents List */}
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            <HistoryDropdown
              variant="sidebar"
              headerLabel="Recents"
              compactRows
              onConversationRestored={handleConversationRestored}
            />
          </div>

          {/* Zone 4: Pinned Bottom Profile Section */}
          <div className="border-t border-slate-100 p-2.5 pb-safe bg-slate-50/60 shrink-0">
            {user ? (
              <button
                type="button"
                onClick={handleOpenProfile}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl hover:bg-slate-100/90 active:bg-slate-200/70 transition-colors cursor-pointer text-left"
              >
                <UserAvatar
                  size="sm"
                  showHover={false}
                  className="h-8 w-8 shrink-0 ring-1 ring-slate-200/80"
                />
                <div className="flex flex-col min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-[13px] font-semibold text-slate-900 truncate leading-tight">
                      {displayName}
                    </span>
                    <span
                      className={cn(
                        "text-[9px] font-semibold px-1.5 py-0.5 rounded uppercase tracking-wider shrink-0 leading-none",
                        tierBadgeClass
                      )}
                    >
                      {tierLabel}
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-500 truncate leading-tight mt-0.5">
                    {user.email || "Account & settings"}
                  </span>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" strokeWidth={1.8} />
              </button>
            ) : (
              <Link
                href="/signin"
                prefetch={false}
                onClick={() => setDrawerOpen(false)}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl hover:bg-slate-100/90 active:bg-slate-200/70 transition-colors cursor-pointer text-left"
              >
                <span className="h-8 w-8 rounded-full bg-violet-50 border border-violet-200/70 text-[#7B4CE8] flex items-center justify-center shrink-0">
                  <User className="w-4 h-4" strokeWidth={1.9} />
                </span>
                <div className="flex flex-col min-w-0 flex-1">
                  <span className="text-[13px] font-semibold text-slate-900 truncate leading-tight">
                    Sign in
                  </span>
                  <span className="text-[11px] text-slate-500 truncate leading-tight mt-0.5">
                    Sync charts &amp; credits
                  </span>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" strokeWidth={1.8} />
              </Link>
            )}
          </div>
        </SheetContent>
      </Sheet>

      <SimpleProfileDropdown
        renderAsSheet
        open={profileSheetOpen}
        onOpenChange={setProfileSheetOpen}
      />
    </>
  )
}
