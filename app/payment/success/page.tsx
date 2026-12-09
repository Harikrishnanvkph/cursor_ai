"use client"

import React, { Suspense, useEffect } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { useAuth } from "@/components/auth/AuthProvider"
import { useGeoLocation } from "@/hooks/useGeoLocation"
import { useSubscriptionQuota } from "@/lib/hooks/use-subscription-quota"
import { ALL_CREDIT_PACKS, type CreditPackId } from "@/lib/subscription-config"
import { CheckCircle2, Sparkles, ArrowRight, Zap, Cloud } from "lucide-react"
import { Button } from "@/components/ui/button"

export default function PaymentSuccessPage() {
  return (
    <Suspense fallback={null}>
      <PaymentSuccessContent />
    </Suspense>
  )
}

function PaymentSuccessContent() {
  const { refresh } = useAuth()
  const { isIndia } = useGeoLocation()
  const {
    aiCreditsRemaining,
    freeAiCreditsRemaining,
    purchasedAiCredits,
    cloudChartsLimit,
    permanentCloudCredits,
    bonusCloudCredits,
  } = useSubscriptionQuota()
  const searchParams = useSearchParams()

  const gateway = searchParams.get("gateway") || "Payment"
  const rawPack = (searchParams.get("pack") || searchParams.get("plan") || "ai_pro") as CreditPackId
  const pack = ALL_CREDIT_PACKS[rawPack] || ALL_CREDIT_PACKS.ai_pro
  const isRazorpay = gateway.toLowerCase() === "razorpay"
  const showInr = isRazorpay || (gateway === "Payment" && isIndia)
  const rawAmount = searchParams.get("amount")
  const fallbackAmount = showInr ? (pack.priceInr || (pack.priceUsd === 2 ? 99 : 249)) : pack.priceUsd
  const displayAmount = rawAmount && /^\d+(\.\d+)?$/.test(rawAmount) ? rawAmount : fallbackAmount
  const displayCurrencySymbol = showInr ? "₹" : "$"

  // Verify payment immediately with server upon return and refresh user auth state
  useEffect(() => {
    const paymentId = searchParams.get("payment_id")
    const isDodo = gateway.toLowerCase() === "dodo"

    const doVerifyAndRefresh = async () => {
      if (isDodo && paymentId) {
        try {
          const serverUrl = process.env.NEXT_PUBLIC_SERVER_URL || "http://localhost:5000"
          await fetch(`${serverUrl}/api/payments/dodo/verify`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "include",
            body: JSON.stringify({
              paymentId,
              packId: rawPack,
            }),
          })
        } catch (err) {
          console.warn("Direct Dodo verification attempt failed, relying on webhook:", err)
        }
      }
      refresh()
    }

    doVerifyAndRefresh()
    const timer = setTimeout(() => {
      refresh()
    }, 1500)
    return () => clearTimeout(timer)
  }, [gateway, rawPack, searchParams, refresh])

  return (
    <div className="min-h-screen bg-gradient-to-b from-indigo-50/50 via-white to-slate-50 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 flex items-center justify-center p-4">
      <div className="max-w-lg w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl p-8 sm:p-10 text-center relative overflow-hidden">
        {/* Background decorative glowing accents */}
        <div className="absolute -top-16 -right-16 w-48 h-48 bg-indigo-500/10 dark:bg-indigo-500/20 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-16 -left-16 w-48 h-48 bg-purple-500/10 dark:bg-purple-500/20 rounded-full blur-3xl pointer-events-none" />

        {/* Success Icon */}
        <div className="relative mx-auto w-20 h-20 rounded-2xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mb-6 shadow-lg shadow-emerald-500/20 ring-4 ring-emerald-50 dark:ring-emerald-950/30 animate-in zoom-in-75 duration-300">
          <CheckCircle2 className="w-10 h-10" />
        </div>

        {/* Header */}
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 text-xs font-semibold mb-3 border border-indigo-200/50 dark:border-indigo-800/40">
          <Sparkles className="w-3.5 h-3.5 text-amber-500" />
          <span>Credit Pack Activated</span>
        </div>

        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white mb-2">
          {pack.headlineGrant} Added!
        </h1>
        <p className="text-slate-500 dark:text-slate-400 text-sm mb-8">
          Your <strong className="text-slate-700 dark:text-slate-200">{displayCurrencySymbol}{displayAmount} {pack.userTitle} ({pack.category === "ai" ? "AI Credits" : "Cloud Credits"})</strong> purchase via <strong className="capitalize">{gateway}</strong> is active on your account.
        </p>

        {/* Live Account Credit Balances */}
        <div className="grid grid-cols-2 gap-3 text-left mb-8">
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-800 flex items-start gap-2.5">
            <Zap className="w-5 h-5 text-indigo-500 shrink-0 mt-0.5" />
            <div>
              <div className="text-xs font-bold text-slate-900 dark:text-white">
                {aiCreditsRemaining} Total AI Credits
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {freeAiCreditsRemaining} monthly + {purchasedAiCredits} permanent
              </div>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-800 flex items-start gap-2.5">
            <Cloud className="w-5 h-5 text-purple-500 shrink-0 mt-0.5" />
            <div>
              <div className="text-xs font-bold text-slate-900 dark:text-white">
                {cloudChartsLimit} Cloud Save Slots
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {permanentCloudCredits} permanent{bonusCloudCredits > 0 ? ` + ${bonusCloudCredits} active pack` : ""}
              </div>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row gap-3">
          <Link href="/aichat" className="flex-1">
            <Button className="w-full bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white font-semibold py-6 rounded-xl shadow-lg shadow-indigo-500/25 flex items-center justify-center gap-2 transition-all">
              <span>Create with AI Chat</span>
              <ArrowRight className="w-4 h-4" />
            </Button>
          </Link>
          <Link href="/board" className="flex-1">
            <Button variant="outline" className="w-full border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/80 py-6 rounded-xl font-medium">
              View Board
            </Button>
          </Link>
        </div>
      </div>
    </div>
  )
}
