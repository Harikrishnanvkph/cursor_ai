"use client"

import React from "react"
import Link from "next/link"
import { ChevronDown, Check } from "lucide-react"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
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
}

/**
 * Shared workspace switcher dropdown anchored at the top-left of Modern topbars
 * across Dashboard (/board), AI Chart (/aichat), and Advanced Editor (/editor).
 */
export function WorkspaceAppSwitcher({
  activeApp,
  labelBreakpoint = "lg",
}: WorkspaceAppSwitcherProps) {
  const currentApp = WORKSPACE_APPS.find((app) => app.key === activeApp) ?? WORKSPACE_APPS[0]
  const otherApps = WORKSPACE_APPS.filter((app) => app.key !== activeApp)

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="h-8 px-2 flex items-center gap-2 rounded-lg bg-transparent hover:bg-white/15 transition-colors group cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white/75 flex-shrink-0"
          title="Switch View"
        >
          <img
            src="/images/aichartor-icon-logo.png"
            alt="AIChartor"
            className="w-5 h-5 object-contain shrink-0 brightness-0 invert"
          />
          <span
            className={cn(
              "text-sm font-semibold tracking-tight text-white whitespace-nowrap",
              labelBreakpoint === "phab" ? "hidden phab:inline" : "hidden lg:inline"
            )}
          >
            {currentApp.label}
          </span>
          <ChevronDown
            className="w-3.5 h-3.5 text-white/80 group-hover:text-white transition-colors shrink-0"
            strokeWidth={1.8}
          />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="w-64 p-1.5 rounded-xl bg-white border border-slate-200 shadow-lg z-50 font-sans"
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
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
