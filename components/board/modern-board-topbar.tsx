"use client"

import React, { useEffect, useState } from "react"
import Link from "next/link"
import { type Conversation } from "@/lib/history-store"
import { useSubscriptionQuota } from "@/lib/hooks/use-subscription-quota"
import { WorkspaceAppSwitcher } from "@/components/shared/workspace-app-switcher"
import { SimpleProfileDropdown } from "@/components/ui/simple-profile-dropdown"
import { BoardStats } from "@/components/board/board-stats"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { cn } from "@/lib/utils"
import {
  Menu,
  Search,
  X,
  RefreshCw,
  Check,
  Cloud,
  Zap,
  Plus,
  Sparkles,
  PencilRuler,
  ChevronDown,
} from "lucide-react"

interface ModernBoardTopBarProps {
  viewTab: "charts" | "images"
  searchQuery: string
  onSearchChange: (q: string) => void
  searchInputRef?: React.RefObject<HTMLInputElement | null>
  allConversations: Conversation[]
  isSyncing: boolean
  syncCooldown: number
  onSync: () => void
  onOpenMobileMenu: () => void
}

/**
 * Modern h-[52px] studio topbar for /board matching ModernEditorTopBar
 * layout density, Slate + Indigo tokens, and DRY WorkspaceAppSwitcher.
 */
export function ModernBoardTopBar({
  viewTab,
  searchQuery,
  onSearchChange,
  searchInputRef,
  allConversations,
  isSyncing,
  syncCooldown,
  onSync,
  onOpenMobileMenu,
}: ModernBoardTopBarProps) {
  const {
    user,
    cloudChartsLimit,
    savedChartsCount,
    aiCreditsLimit,
    aiCreditsRemaining,
  } = useSubscriptionQuota()
  const [quotaOpen, setQuotaOpen] = useState(false)

  const effectiveCloudLimit = cloudChartsLimit || 5
  const effectiveAiLimit = aiCreditsLimit || 10
  const savedCount = user ? savedChartsCount : allConversations.length
  const isStorageFull = savedCount >= effectiveCloudLimit
  const isOutOfCredits = aiCreditsRemaining <= 0

  // Keyboard "/" focuses desktop search bar cleanly
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "/") return
      const target = e.target as HTMLElement | null
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return
      }
      if (searchInputRef?.current && window.innerWidth >= 768) {
        e.preventDefault()
        searchInputRef.current.focus()
      }
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [searchInputRef])

  return (
    <header className="modern-studio-header h-[52px] min-h-[52px] px-3 lg:px-4 flex items-center justify-between gap-2 lg:gap-4 flex-shrink-0 z-30 select-none w-full min-w-0 antialiased text-white">
      {/* ZONE 1 — LEFT: Mobile Hamburger + App Switcher */}
      <div className="flex items-center gap-1.5 flex-shrink-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="flex phab:hidden h-8 w-8 text-white/95 hover:bg-white/15 rounded-lg items-center justify-center cursor-pointer shrink-0 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-white/75"
          aria-label="Open Navigation Menu"
        >
          <Menu className="h-[18px] w-[18px]" strokeWidth={1.8} />
        </button>

        <WorkspaceAppSwitcher activeApp="board" labelBreakpoint="phab" />
      </div>

      {/* ZONE 2 — CENTER: Desktop Global Search */}
      <div className="hidden md:flex items-center justify-center flex-1 max-w-md min-w-0 px-2">
        <div className="relative w-full group">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-white/75 group-focus-within:text-[#7B4CE8] transition-colors pointer-events-none" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={
              viewTab === "images"
                ? "Search uploaded images... ( / )"
                : "Search saved charts & templates... ( / )"
            }
            className="h-8 w-full pl-8 pr-7 text-xs text-white placeholder-white/75 bg-white/15 hover:bg-white/20 border-0 rounded-lg focus:bg-white focus:text-slate-900 focus:placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-white/60 transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded text-white/80 hover:text-white group-focus-within:text-slate-400 group-focus-within:hover:text-slate-700 hover:bg-white/15 group-focus-within:hover:bg-slate-100 transition-colors cursor-pointer"
              aria-label="Clear search"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* ZONE 3 — RIGHT: Sync, Always-Visible Quota Popover, + New Chart CTA, Profile */}
      <div className="flex items-center justify-end gap-1.5 flex-shrink-0">
        {/* Sync / Refresh */}
        <button
          type="button"
          onClick={onSync}
          disabled={isSyncing || syncCooldown > 0}
          className="h-8 px-2 lg:px-2.5 rounded-lg bg-white/15 hover:bg-white/25 text-white transition-colors disabled:opacity-50 flex items-center justify-center gap-1.5 cursor-pointer shrink-0 text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-white/75"
          title={syncCooldown > 0 ? "Synced" : "Refresh from cloud"}
          aria-label="Sync library"
        >
          {isSyncing ? (
            <RefreshCw className="w-3.5 h-3.5 animate-spin text-white shrink-0" />
          ) : syncCooldown > 0 ? (
            <Check className="w-3.5 h-3.5 text-emerald-200 shrink-0" />
          ) : (
            <RefreshCw className="w-3.5 h-3.5 shrink-0" strokeWidth={1.8} />
          )}
          <span className="hidden lg:inline">
            {syncCooldown > 0 ? "Synced" : "Sync"}
          </span>
        </button>

        {/* Persistent Quota Summary Pill -> Popover */}
        <Popover open={quotaOpen} onOpenChange={setQuotaOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              className={cn(
                "h-8 px-2 lg:px-2.5 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-white/75 tabular-nums",
                isOutOfCredits || isStorageFull
                  ? "bg-amber-300/25 text-amber-50 hover:bg-amber-300/35"
                  : "bg-white/15 text-white hover:bg-white/25"
              )}
              title="Cloud storage & AI credit quotas"
            >
              <span className="hidden sm:inline-flex items-center gap-1">
                <Cloud className="w-3.5 h-3.5 shrink-0 opacity-90" />
                <span>
                  {savedCount}/{effectiveCloudLimit}
                </span>
              </span>
              <span className="hidden sm:block w-px h-3 bg-white/30" />
              <span className="inline-flex items-center gap-1">
                <Zap className="w-3.5 h-3.5 fill-current shrink-0 opacity-90" />
                <span>
                  {aiCreditsRemaining}/{effectiveAiLimit}
                </span>
              </span>
            </button>
          </PopoverTrigger>
          <PopoverContent
            align="end"
            side="bottom"
            sideOffset={6}
            className="w-72 p-3.5 bg-white border border-slate-200 shadow-lg rounded-xl z-50 font-sans"
          >
            <BoardStats
              allConversations={allConversations}
              variant="popover"
              onBuyCreditsClick={() => setQuotaOpen(false)}
            />
          </PopoverContent>
        </Popover>

        {/* Primary CTA: New Chart Split Menu — single solid white CTA */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="h-8 px-2.5 lg:px-3 flex-shrink-0 flex items-center justify-center gap-1.5 rounded-lg bg-white hover:bg-[#F5F2FF] text-[#5E35B8] font-semibold text-xs shadow-sm transition-colors duration-150 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white/80"
              title="Create a new chart"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" strokeWidth={2.2} />
              <span className="hidden xs:inline">New Chart</span>
              <ChevronDown className="w-3 h-3 opacity-80 shrink-0 hidden sm:inline" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            className="w-56 p-1.5 z-50 rounded-xl bg-white border border-slate-200 shadow-lg font-sans"
          >
            <DropdownMenuItem asChild>
              <Link
                href="/aichat"
                prefetch={false}
                className="flex items-start gap-2.5 px-2.5 py-2 rounded-lg cursor-pointer hover:bg-indigo-50/70 transition-colors"
              >
                <div className="w-7 h-7 rounded-md bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0 mt-0.5">
                  <Sparkles className="w-3.5 h-3.5" />
                </div>
                <div className="flex flex-col">
                  <span className="text-xs font-semibold text-slate-900">
                    Create with AI
                  </span>
                  <span className="text-[11px] text-slate-500 leading-snug">
                    Generate from natural language
                  </span>
                </div>
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link
                href="/editor"
                prefetch={false}
                className="flex items-start gap-2.5 px-2.5 py-2 rounded-lg cursor-pointer hover:bg-slate-100/80 transition-colors"
              >
                <div className="w-7 h-7 rounded-md bg-slate-100 text-slate-700 flex items-center justify-center shrink-0 mt-0.5">
                  <PencilRuler className="w-3.5 h-3.5" />
                </div>
                <div className="flex flex-col">
                  <span className="text-xs font-semibold text-slate-900">
                    Advanced Editor
                  </span>
                  <span className="text-[11px] text-slate-500 leading-snug">
                    Full canvas &amp; dataset controls
                  </span>
                </div>
              </Link>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <div className="flex items-center justify-center flex-shrink-0 pl-0.5">
          <SimpleProfileDropdown size="sm" onColorHeader />
        </div>
      </div>
    </header>
  )
}
