"use client"

import { useState } from "react"
import Link from "next/link"
import {
  User,
  LogOut,
  BookOpen,
  DollarSign,
  Settings as SettingsIcon,
  Zap,
  Cloud,
  Sparkles,
  ArrowUpRight,
} from "lucide-react"
import { useAuth } from "@/components/auth/AuthProvider"
import { useGeoLocation } from "@/hooks/useGeoLocation"
import { useSubscriptionQuota } from "@/lib/hooks/use-subscription-quota"
import { UserAvatar } from "./user-avatar"
import { Popover, PopoverTrigger, PopoverContent } from "./popover"
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "./sheet"
import { SettingsDialog } from "@/components/dialogs/settings-dialog"
import { UpgradeProDialog } from "@/components/dialogs/upgrade-pro-dialog"
import { cn } from "@/lib/utils"

interface SimpleProfileDropdownProps {
  size?: 'sm' | 'md' | 'lg'
  variant?: 'button' | 'avatar'
  className?: string
  showNavigation?: boolean
  onColorHeader?: boolean
  renderAsSheet?: boolean
  open?: boolean
  onOpenChange?: (open: boolean) => void
  customNavigationItems?: Array<{
    href: string
    label: string
    icon: React.ComponentType<{ className?: string }>
    iconColor?: string
  }>
}

export function SimpleProfileDropdown({
  size = 'md',
  variant = 'button',
  className,
  showNavigation = true,
  onColorHeader = false,
  renderAsSheet = false,
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
  customNavigationItems
}: SimpleProfileDropdownProps) {
  const { signOut } = useAuth()
  const { isIndia, currencySymbol } = useGeoLocation()
  const {
    user,
    isPro,
    isLite,
    aiCreditsLimit,
    aiCreditsRemaining,
    freeAiCreditsRemaining,
    purchasedAiCredits,
    cloudChartsLimit: cloudLimit,
    savedChartsCount: cloudCount,
    permanentCloudCredits,
    bonusCloudCredits,
  } = useSubscriptionQuota()
  const [internalOpen, setInternalOpen] = useState(false)
  const open = controlledOpen ?? internalOpen
  const setOpen = (next: boolean) => {
    if (controlledOpen === undefined) {
      setInternalOpen(next)
    }
    controlledOnOpenChange?.(next)
  }
  const [isSettingsOpen, setIsSettingsOpen] = useState(false)
  const [isUpgradeOpen, setIsUpgradeOpen] = useState(false)

  const defaultNavigationItems = [
    {
      href: "/about",
      label: "About",
      icon: User
    },
    {
      href: "/documentation",
      label: "Documentation",
      icon: BookOpen
    },
    {
      href: "/pricing",
      label: "Pricing",
      icon: DollarSign
    }
  ]

  const navigationItems = customNavigationItems || defaultNavigationItems

  const aiCreditPercent =
    aiCreditsLimit > 0
      ? Math.max(0, Math.min(100, Math.round((aiCreditsRemaining / aiCreditsLimit) * 100)))
      : 0
  const cloudPercent =
    cloudLimit > 0
      ? Math.max(0, Math.min(100, Math.round((cloudCount / cloudLimit) * 100)))
      : 0

  const displayName = user?.full_name || user?.email?.split("@")[0] || "Account"
  const tierLabel = isPro ? "PRO" : isLite ? "LITE" : "FREE"
  const tierBadgeClass = isPro
    ? "bg-violet-50 dark:bg-violet-950/70 text-[#5E35B8] dark:text-violet-300 border border-violet-200/80 dark:border-violet-800/70"
    : isLite
      ? "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700"
      : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700"

  const menuContent = (
    <>
      {/* 1. Identity Header */}
      <div
        className={cn(
          "px-3.5 py-3 bg-slate-50/70 dark:bg-slate-950/50 border-b border-slate-200/70 dark:border-slate-800/80 flex items-center gap-3",
          renderAsSheet && "pr-12"
        )}
      >
        <UserAvatar
          size="md"
          showHover={false}
          className="h-9 w-9 shrink-0 ring-1 ring-slate-200/80 dark:ring-slate-700/80"
        />
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[13px] font-semibold text-slate-900 dark:text-slate-100 truncate leading-snug">
              {displayName}
            </p>
            <span
              className={cn(
                "text-[10px] font-semibold px-1.5 py-0.5 rounded-md uppercase tracking-wider shrink-0 leading-none",
                tierBadgeClass
              )}
            >
              {tierLabel}
            </span>
          </div>
          <p className="text-[11.5px] text-slate-500 dark:text-slate-400 truncate leading-snug mt-0.5">
            {user?.email}
          </p>
        </div>
      </div>

      {/* 2. Usage & Credits Section */}
      <div className="p-3 border-b border-slate-200/70 dark:border-slate-800/80 space-y-2.5">
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-xl bg-slate-50/80 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800/80 p-2.5">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
              <Zap className="w-3 h-3 text-[#7B4CE8] dark:text-violet-400 shrink-0" />
              <span>AI Credits</span>
            </div>
            <div className="text-[13px] font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-1 leading-tight">
              {aiCreditsRemaining}
              <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                {" "}/ {aiCreditsLimit}
              </span>
            </div>
            <div className="mt-1.5 h-1 w-full rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-[#7B4CE8] dark:bg-violet-500 transition-[width] duration-300"
                style={{ width: `${aiCreditPercent}%` }}
              />
            </div>
            <div className="text-[10px] text-slate-400 dark:text-slate-500 leading-tight mt-1.5 truncate">
              {freeAiCreditsRemaining} free + {purchasedAiCredits} paid
            </div>
          </div>

          <div className="rounded-xl bg-slate-50/80 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800/80 p-2.5">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
              <Cloud className="w-3 h-3 text-[#7B4CE8] dark:text-violet-400 shrink-0" />
              <span>Cloud Saves</span>
            </div>
            <div className="text-[13px] font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-1 leading-tight">
              {cloudCount}
              <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                {" "}/ {cloudLimit}
              </span>
            </div>
            <div className="mt-1.5 h-1 w-full rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-[#7B4CE8] dark:bg-violet-500 transition-[width] duration-300"
                style={{ width: `${cloudPercent}%` }}
              />
            </div>
            <div className="text-[10px] text-slate-400 dark:text-slate-500 leading-tight mt-1.5 truncate">
              {permanentCloudCredits} perm{bonusCloudCredits > 0 ? ` + ${bonusCloudCredits} pack` : ""}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setOpen(false)
            setIsUpgradeOpen(true)
          }}
          className="w-full h-9 py-2 px-3 rounded-xl bg-[#7B4CE8] hover:bg-[#6A3CD8] text-white text-xs font-semibold flex items-center justify-between transition-colors cursor-pointer shadow-sm"
        >
          <span className="flex items-center gap-1.5 whitespace-nowrap">
            <Sparkles className="w-3.5 h-3.5 text-violet-200 shrink-0" />
            <span>Top Up Credits</span>
          </span>
          <span className="flex items-center gap-1 text-[11px] font-medium text-violet-100 whitespace-nowrap">
            <span>From {currencySymbol}{isIndia ? "99" : "2"}</span>
            <ArrowUpRight className="w-3.5 h-3.5 text-violet-200 shrink-0" />
          </span>
        </button>
      </div>

      {/* 3. Navigation & Settings Menu Items */}
      {showNavigation && (
        <div className="p-1.5 space-y-0.5 border-b border-slate-200/70 dark:border-slate-800/80">
          <button
            type="button"
            onClick={() => {
              setOpen(false)
              setIsSettingsOpen(true)
            }}
            className="group flex items-center gap-2.5 w-full px-2.5 py-2 rounded-xl text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer text-left"
          >
            <SettingsIcon className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 group-hover:text-[#7B4CE8] dark:group-hover:text-violet-400 shrink-0 transition-colors" />
            <span>Settings</span>
          </button>

          {navigationItems.map((item, index) => (
            <Link
              key={index}
              href={item.href}
              onClick={() => setOpen(false)}
              className="group flex items-center gap-2.5 w-full px-2.5 py-2 rounded-xl text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
            >
              <item.icon className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 group-hover:text-[#7B4CE8] dark:group-hover:text-violet-400 shrink-0 transition-colors" />
              <span>{item.label}</span>
            </Link>
          ))}
        </div>
      )}

      {/* 4. Logout Row */}
      <div className="p-1.5">
        <button
          type="button"
          onClick={() => {
            setOpen(false)
            signOut()
          }}
          className="flex items-center gap-2.5 w-full px-2.5 py-2 rounded-xl text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50/80 dark:hover:bg-rose-950/40 transition-colors cursor-pointer text-left"
        >
          <LogOut className="w-3.5 h-3.5 shrink-0" />
          <span>Logout</span>
        </button>
      </div>
    </>
  )

  if (renderAsSheet) {
    return (
      <>
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetContent
            side="bottom"
            className="rounded-t-2xl max-h-[85dvh] overflow-y-auto p-0 pb-safe bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 z-[125] font-sans w-full max-w-2xl mx-auto"
          >
            <SheetHeader className="sr-only">
              <SheetTitle>Account</SheetTitle>
              <SheetDescription>Profile, credits, settings, and account actions</SheetDescription>
            </SheetHeader>
            {menuContent}
          </SheetContent>
        </Sheet>

        <SettingsDialog open={isSettingsOpen} onOpenChange={setIsSettingsOpen} />
        <UpgradeProDialog open={isUpgradeOpen} onOpenChange={setIsUpgradeOpen} />
      </>
    )
  }

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label="Account menu"
            className={cn(
              "relative inline-flex items-center justify-center align-middle leading-none p-0 rounded-full transition-shadow duration-150 focus:outline-none cursor-pointer",
              onColorHeader
                ? "focus-visible:ring-2 focus-visible:ring-white/80"
                : "focus-visible:ring-2 focus-visible:ring-[#7B4CE8]/60",
              variant === 'button' ? "overflow-hidden" : "",
              className
            )}
          >
            <UserAvatar
              size={size}
              showBorder={!onColorHeader}
              showHover={!onColorHeader}
              className={onColorHeader ? "ring-2 ring-white/45 hover:ring-white/85 transition-shadow duration-150" : undefined}
            />
          </button>
        </PopoverTrigger>

        <PopoverContent
          align="end"
          sideOffset={14}
          collisionPadding={12}
          className="w-72 p-0 bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-[0_12px_36px_-8px_rgba(15,23,42,0.12),0_4px_12px_-2px_rgba(15,23,42,0.05)] dark:shadow-[0_16px_40px_rgba(0,0,0,0.55)] rounded-2xl z-[100] font-sans overflow-hidden data-[state=open]:!animate-none data-[state=closed]:!animate-none"
        >
          {menuContent}
        </PopoverContent>
      </Popover>

      <SettingsDialog open={isSettingsOpen} onOpenChange={setIsSettingsOpen} />
      <UpgradeProDialog open={isUpgradeOpen} onOpenChange={setIsUpgradeOpen} />
    </>
  )
}
