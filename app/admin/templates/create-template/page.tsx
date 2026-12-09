"use client"

import React, { Suspense, useEffect, useState } from "react"
import { FormatBuilder } from "@/components/format-builder"
import { useSearchParams, useRouter } from "next/navigation"
import { useAuth } from "@/components/auth/AuthProvider"
import { dataService } from "@/lib/data-service"

function AdminCreateTemplateContent() {
  const searchParams = useSearchParams()
  const editId = searchParams.get('id')
  const { user, sessionVerified } = useAuth()
  const router = useRouter()
  const [editTemplate, setEditTemplate] = useState<any>(null)
  const [isLoadingTemplate, setIsLoadingTemplate] = useState(!!editId)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [retryCount, setRetryCount] = useState(0)

  // Redirect unauthenticated or non-admin users to admin sign-in
  useEffect(() => {
    if (!sessionVerified) return
    if (!user || !user.is_admin) {
      router.replace('/admin/signin?redirect=/admin/templates/create-template')
    }
  }, [user, sessionVerified, router])

  // Load template for editing if ID is provided
  useEffect(() => {
    if (!sessionVerified) return
    if (!user || !user.is_admin) return

    if (!editId) {
      setEditTemplate(null)
      setLoadError(null)
      setIsLoadingTemplate(false)
      return
    }

    let cancelled = false
    setIsLoadingTemplate(true)
    setLoadError(null)

    const loadTemplate = async () => {
      try {
        const res = await dataService.getFormat(editId)
        if (res.error) throw new Error(res.error)
        if (!res.data) throw new Error('Template not found.')
        if (!cancelled) {
          setEditTemplate(res.data)
        }
      } catch (err: any) {
        console.error('Failed to load template for editing:', err)
        if (!cancelled) {
          setEditTemplate(null)
          setLoadError(err?.message || 'Failed to load template for editing.')
        }
      } finally {
        if (!cancelled) {
          setIsLoadingTemplate(false)
        }
      }
    }

    loadTemplate()
    return () => {
      cancelled = true
    }
  }, [editId, sessionVerified, user, retryCount])

  if (!sessionVerified || !user?.is_admin) return null

  if (isLoadingTemplate) {
    return (
      <div className="min-h-screen bg-gray-950 flex items-center justify-center">
        <div className="flex items-center gap-3">
          <div className="h-5 w-5 rounded-full border-2 border-orange-500 border-t-transparent animate-spin" />
          <span className="text-sm text-gray-400">Loading template...</span>
        </div>
      </div>
    )
  }

  if (editId && loadError) {
    return (
      <div className="min-h-screen bg-gray-950 flex items-center justify-center p-4">
        <div className="max-w-md w-full rounded-xl border border-gray-800 bg-gray-900 p-6 text-center space-y-4 shadow-2xl">
          <h2 className="text-base font-semibold text-white">Unable to Load Template</h2>
          <p className="text-xs text-red-400 break-words">{loadError}</p>
          <div className="flex items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => router.push('/admin/templates')}
              className="px-3.5 py-2 rounded-lg text-xs font-medium text-gray-300 bg-gray-800 hover:bg-gray-700 border border-gray-700 transition-colors"
            >
              Back to Templates
            </button>
            <button
              type="button"
              onClick={() => setRetryCount((c) => c + 1)}
              className="px-3.5 py-2 rounded-lg text-xs font-semibold text-white bg-orange-600 hover:bg-orange-500 transition-colors"
            >
              Retry
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="w-full h-screen">
      <FormatBuilder key={editTemplate?.id || 'new'} adminMode editFormat={editTemplate} />
    </div>
  )
}

export default function AdminCreateTemplatePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-gray-950 flex items-center justify-center">
          <div className="flex items-center gap-3">
            <div className="h-5 w-5 rounded-full border-2 border-orange-500 border-t-transparent animate-spin" />
            <span className="text-sm text-gray-400">Loading template builder...</span>
          </div>
        </div>
      }
    >
      <AdminCreateTemplateContent />
    </Suspense>
  )
}
