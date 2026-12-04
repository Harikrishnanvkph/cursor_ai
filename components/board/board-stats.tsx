"use client"

import React, { useState } from "react"
import { type Conversation } from "@/lib/history-store"
import { useSubscriptionQuota } from "@/lib/hooks/use-subscription-quota"
import { UpgradeProDialog } from "@/components/dialogs/upgrade-pro-dialog"
import { MODERN_PANEL_UI } from "@/components/editor/modern-panel-context"
import { cn } from "@/lib/utils"
import { Cloud, Zap, ArrowUpRight } from "lucide-react"

interface BoardStatsProps {
  allConversations?: Conversation[]
  variant?: "panel" | "popover"
  onBuyCreditsClick?: () => void
  className?: string
}

/**
 * Displays the user's active plan tier, Cloud Storage quota, and AI Credits usage
 * using unified Slate + Indigo studio styling. Reused inside the Inspector sidebar
 * and the Topbar quota popover.
 */
export function BoardStats({
  allConversations = [],
  variant = "panel",
  onBuyCreditsClick,
  className = "",
}: BoardStatsProps) {
  const {
    user,
    isPro,
    isLite,
    cloudChartsLimit: cloudLimit,
    savedChartsCount,
    aiCreditsLimit,
    aiCreditsRemaining,
    freeAiCreditsRemaining,
    purchasedAiCredits,
  } = useSubscriptionQuota()
  const [isUpgradeOpen, setIsUpgradeOpen] = useState(false)

  const effectiveCloudLimit = cloudLimit || 5
  const effectiveAiLimit = aiCreditsLimit || 10
  const savedCount = user ? savedChartsCount : allConversations.length

  const storagePct = Math.min(100, Math.round((savedCount / effectiveCloudLimit) * 100))
  const creditsPct = Math.min(100, Math.round((aiCreditsRemaining / effectiveAiLimit) * 100))
  const isOutOfCredits = aiCreditsRemaining <= 0
  const isLowCredits = !isOutOfCredits && creditsPct <= 30

  const handleOpenUpgrade = () => {
    onBuyCreditsClick?.()
    setIsUpgradeOpen(true)
  }

  return (
    <div className={className}>
      <div
        className={cn(
          variant === "panel" ? MODERN_PANEL_UI.card : "space-y-3"
        )}
      >
        {/* Header: Plan Tier + Upgrade Link */}
        <div
          className={cn(
            "flex items-center justify-between gap-2",
            variant === "panel"
              ? MODERN_PANEL_UI.sectionHeaderRow
              : "pb-2 border-b border-slate-100"
          )}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={cn(
                "text-[10px] font-bold px-2 py-0.5 rounded-md uppercase tracking-wider leading-tight shrink-0",
                isPro
                  ? "bg-indigo-600 text-white"
                  : isLite
                  ? "bg-indigo-50 text-indigo-700 border border-indigo-200"
                  : "bg-slate-100 text-slate-700 border border-slate-200"
              )}
            >
              {isPro ? "Pro Plan" : isLite ? "Lite Plan" : "Free Plan"}
            </span>
          </div>
          <button
            type="button"
            onClick={handleOpenUpgrade}
            className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-indigo-600 hover:text-indigo-700 hover:underline cursor-pointer whitespace-nowrap"
          >
            <span>+ Buy Credits</span>
            <ArrowUpRight className="w-3 h-3 shrink-0" />
          </button>
        </div>

        {/* Quota Progress Rows */}
        <div className={cn(variant === "panel" ? MODERN_PANEL_UI.cardBody : "space-y-3")}>
          {/* Cloud Storage */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="flex items-center gap-1.5 font-medium text-slate-700 truncate">
                <Cloud className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                <span className="truncate">Cloud Storage</span>
              </span>
              <span
                className={cn(
                  "text-xs font-semibold tabular-nums shrink-0",
                  storagePct >= 100
                    ? "text-rose-600"
                    : storagePct >= 80
                    ? "text-amber-600"
                    : "text-slate-800"
                )}
              >
                {savedCount}/{effectiveCloudLimit}
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
              <div
                className={cn(
                  "h-full rounded-full transition-all duration-300",
                  storagePct >= 100
                    ? "bg-rose-500"
                    : storagePct >= 80
                    ? "bg-amber-500"
                    : "bg-indigo-600"
                )}
                style={{ width: `${Math.min(100, Math.max(storagePct, savedCount > 0 ? 4 : 0))}%` }}
              />
            </div>
          </div>

          {/* AI Credits */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="flex items-center gap-1.5 font-medium text-slate-700 truncate">
                <Zap className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                <span className="truncate">AI Credits</span>
              </span>
              <span
                className={cn(
                  "text-xs font-semibold tabular-nums shrink-0",
                  isOutOfCredits
                    ? "text-rose-600"
                    : isLowCredits
                    ? "text-amber-600"
                    : "text-slate-800"
                )}
              >
                {aiCreditsRemaining}/{effectiveAiLimit}
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
              <div
                className={cn(
                  "h-full rounded-full transition-all duration-300",
                  isOutOfCredits
                    ? "bg-rose-500"
                    : isLowCredits
                    ? "bg-amber-500"
                    : "bg-emerald-600"
                )}
                style={{ width: `${Math.min(100, Math.max(creditsPct, aiCreditsRemaining > 0 ? 4 : 0))}%` }}
              />
            </div>
            <p className="text-[11px] text-slate-500 leading-tight">
              {purchasedAiCredits && purchasedAiCredits > 0
                ? `${freeAiCreditsRemaining ?? 0} free monthly + ${purchasedAiCredits} paid`
                : "Monthly AI generation quota"}
            </p>
          </div>
        </div>
      </div>

      <UpgradeProDialog
        open={isUpgradeOpen}
        onOpenChange={setIsUpgradeOpen}
        featureHighlight="cloud"
        title="Need More Cloud Save Credits?"
        description={`You have used ${savedCount} of your ${effectiveCloudLimit} cloud save credits. Choose a top-up pack to keep saving your charts.`}
      />
    </div>
  )
}
