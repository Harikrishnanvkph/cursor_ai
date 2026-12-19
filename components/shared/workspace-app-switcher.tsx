"use client"

import React, { useState } from "react"
import Link from "next/link"
import { ChevronDown, ChevronRight, Check, Clock } from "lucide-react"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { UserAvatar } from "@/components/ui/user-avatar"
import { SimpleProfileDropdown } from "@/components/ui/simple-profile-dropdown"
import { useSubscriptionQuota } from "@/lib/hooks/use-subscription-quota"
import { cn } from "@/lib/utils"

export type WorkspaceAppKey = "board" | "aichat" | "editor"

interface WorkspaceAppMeta {
  key: WorkspaceAppKey
  label: string
  description: string
  href: string
}

const WORKSPACE_APPS: WorkspaceAppMeta[] = [
  {
    key: "editor",
    label: "Advanced Editor",
    description: "Full canvas & infographic design",
    href: "/editor",
  },
  {
    key: "aichat",
    label: "AI Chart",
    description: "Create charts with AI prompts",
    href: "/aichat",
  },
  {
    key: "board",
    label: "Dashboard",
    description: "Manage saved charts & templates",
    href: "/board",
  },
]

interface WorkspaceAppSwitcherProps {
  activeApp: WorkspaceAppKey
  /** On /board, show the app label from phab (450px+); in editors, show from lg (1024px+). */
  labelBreakpoint?: "phab" | "lg"
  /** Visual style: 'onColor' for violet studio headers (default), 'light' for airy white mobile headers. */
  variant?: "onColor" | "light"
  /** Always show the active app label regardless of breakpoint. */
  alwaysShowLabel?: boolean
  /** Optional callback to open Recent Charts / History from inside the switcher menu. */
  onOpenRecents?: () => void
  /** Show the user profile & account row at the bottom of the switcher menu (opens as a mobile sheet). */
  showProfile?: boolean
}

/**
 * Shared workspace switcher dropdown anchored at the top-left of Modern topbars
 * across Dashboard (/board), AI Chart (/aichat), and Advanced Editor (/editor).
 */
export function WorkspaceAppSwitcher({
  activeApp,
  labelBreakpoint = "lg",
  variant = "onColor",
  alwaysShowLabel = false,
  onOpenRecents,
  showProfile = false,
}: WorkspaceAppSwitcherProps) {
  const [profileSheetOpen, setProfileSheetOpen] = useState(false)
  const { user, isPro, isLite } = useSubscriptionQuota()
  const currentApp = WORKSPACE_APPS.find((app) => app.key === activeApp) ?? WORKSPACE_APPS[0]
  const otherApps = WORKSPACE_APPS.filter((app) => app.key !== activeApp)
  const isLight = variant === "light"

  const displayName = user?.full_name || user?.email?.split("@")[0] || "Account"
  const tierLabel = isPro ? "PRO" : isLite ? "LITE" : "FREE"
  const tierBadgeClass = isPro
    ? "bg-violet-50 text-[#5E35B8] border border-violet-200/80"
    : "bg-slate-100 text-slate-600 border border-slate-200/80"

  return (
    <>
      <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={cn(
            "h-8 px-2 flex items-center rounded-lg transition-colors group cursor-pointer outline-none flex-shrink-0",
            isLight
              ? "gap-1.5 bg-slate-100/80 hover:bg-slate-200/70 text-slate-800 focus-visible:ring-2 focus-visible:ring-[#7B4CE8]/40"
              : "gap-2 bg-transparent hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-white/75"
          )}
          title="Switch View"
        >
          <img
            src={isLight ? "/svg/aichartor-icon-top-rounded.svg" : "/images/aichartor-icon-logo.png"}
            alt="AIChartor"
            className={cn(
              "object-contain shrink-0",
              isLight ? "w-[18px] h-[18px]" : "w-5 h-5 brightness-0 invert"
            )}
          />
          <span
            className={cn(
              "tracking-tight whitespace-nowrap",
              isLight ? "text-xs font-semibold text-slate-800" : "text-sm font-semibold text-white",
              alwaysShowLabel
                ? "inline"
                : labelBreakpoint === "phab"
                  ? "hidden phab:inline"
                  : "hidden lg:inline"
            )}
          >
            {currentApp.label}
          </span>
          <ChevronDown
            className={cn(
              "w-3.5 h-3.5 transition-colors shrink-0",
              isLight
                ? "text-slate-500 group-hover:text-slate-700"
                : "text-white/80 group-hover:text-white"
            )}
            strokeWidth={1.8}
          />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="w-64 p-1.5 rounded-xl bg-white border border-slate-200 shadow-lg z-[120] font-sans"
      >
        <DropdownMenuItem className="flex items-start justify-between px-3 py-2.5 rounded-lg cursor-default bg-violet-50 text-[#5E35B8] focus:bg-violet-50 focus:text-[#5E35B8]">
          <div className="flex flex-col gap-0.5 min-w-0 pr-2">
            <span className="text-sm font-semibold leading-tight">{currentApp.label}</span>
            <span className="text-xs text-slate-500 font-normal leading-normal">
              {currentApp.description}
            </span>
          </div>
          <Check className="w-4 h-4 text-[#7B4CE8] shrink-0 mt-0.5" strokeWidth={1.8} />
        </DropdownMenuItem>

        <DropdownMenuSeparator className="my-1 bg-slate-200" />

        {otherApps.map((app) => (
          <DropdownMenuItem key={app.key} asChild>
            <Link
              href={app.href}
              prefetch={false}
              className="flex items-start justify-between px-3 py-2.5 rounded-lg cursor-pointer hover:bg-slate-100 transition-colors w-full"
            >
              <div className="flex flex-col gap-0.5 min-w-0">
                <span className="text-sm font-semibold text-slate-800 leading-tight">
                  {app.label}
                </span>
                <span className="text-xs text-slate-500 font-normal leading-normal">
                  {app.description}
                </span>
              </div>
            </Link>
          </DropdownMenuItem>
        ))}

        {onOpenRecents && (
          <>
            <DropdownMenuSeparator className="my-1 bg-slate-200" />
            <DropdownMenuItem
              onClick={onOpenRecents}
              className="flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg cursor-pointer hover:bg-slate-100 transition-colors w-full"
            >
              <div className="flex flex-col gap-0.5 min-w-0">
                <span className="text-sm font-semibold text-slate-800 leading-tight">
                  Recent Charts
                </span>
                <span className="text-xs text-slate-500 font-normal leading-normal truncate">
                  Open saved charts &amp; history
                </span>
              </div>
              <Clock className="w-4 h-4 text-slate-400 shrink-0" strokeWidth={1.8} />
            </DropdownMenuItem>
          </>
        )}

        {showProfile && (
          <>
            <DropdownMenuSeparator className="my-1 bg-slate-200" />
            <DropdownMenuItem
              onClick={() => setProfileSheetOpen(true)}
              className="flex items-center gap-2.5 px-3 py-2 rounded-lg cursor-pointer hover:bg-slate-100 transition-colors w-full"
            >
              <UserAvatar size="sm" showHover={false} className="shrink-0" />
              <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-sm font-semibold text-slate-800 leading-tight truncate">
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
                <span className="text-xs text-slate-500 font-normal leading-normal truncate">
                  {user?.email || "Account & settings"}
                </span>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" strokeWidth={1.8} />
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>

      {showProfile && (
        <SimpleProfileDropdown
          renderAsSheet
          open={profileSheetOpen}
          onOpenChange={setProfileSheetOpen}
        />
      )}
    </>
  )
}
