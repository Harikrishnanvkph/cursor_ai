"use client"

import React from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import {
  BarChart2,
  Edit3,
  Layers,
  LayoutTemplate,
  Sparkles,
  Zap,
  RotateCcw,
} from "lucide-react"

interface BoardEmptyStateProps {
  activeTab: "single" | "group" | "templates"
  hasActiveFilters: boolean
  onClearFilters: () => void
}

/**
 * Centered studio empty state matching EditorWelcomeScreen & PromptTemplate
 * Slate + Indigo visual hierarchy.
 */
export function BoardEmptyState({
  activeTab,
  hasActiveFilters,
  onClearFilters,
}: BoardEmptyStateProps) {
  const Icon =
    activeTab === "templates"
      ? LayoutTemplate
      : activeTab === "group"
      ? Layers
      : BarChart2

  const title = hasActiveFilters
    ? "No matching charts found"
    : activeTab === "templates"
    ? "No saved templates yet"
    : activeTab === "group"
    ? "No grouped charts yet"
    : "Ready to create your first chart?"

  const description = hasActiveFilters
    ? "Try clearing or adjusting your active search query or chart-type filter."
    : activeTab === "templates"
    ? "Design reusable, multi-zone infographic templates and saved chart blueprints."
    : activeTab === "group"
    ? "Build multi-dataset grouped visualizations and comparative dashboards."
    : "Generate publication-ready visualizations from natural language prompts or fine-tune datasets in the editor."

  return (
    <div className="rounded-xl border border-slate-200/80 bg-white px-6 py-16 text-center max-w-2xl mx-auto my-6">
      <div className="max-w-md mx-auto space-y-5">
        <div className="relative mx-auto w-fit">
          <div className="w-16 h-16 bg-indigo-50 border border-indigo-200/70 rounded-2xl mx-auto flex items-center justify-center">
            <Icon className="h-8 w-8 text-indigo-600" strokeWidth={1.8} />
          </div>
          <div className="absolute -top-1.5 -right-1.5 w-6 h-6 bg-white border border-slate-200 rounded-full flex items-center justify-center shadow-2xs">
            <Sparkles className="h-3 w-3 text-indigo-600" />
          </div>
        </div>

        <div className="space-y-2">
          <h3 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900">
            {title}
          </h3>
          <p className="text-slate-500 text-xs sm:text-sm leading-relaxed">
            {description}
          </p>
        </div>

        {hasActiveFilters ? (
          <div className="flex justify-center">
            <Button
              type="button"
              variant="outline"
              onClick={onClearFilters}
              className="h-9 px-4 border-slate-200 text-slate-700 hover:bg-slate-50 hover:text-indigo-700 hover:border-indigo-200 text-xs font-semibold rounded-lg shadow-none gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Clear Active Filters
            </Button>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row gap-2.5 justify-center pt-1">
            <Link href="/aichat">
              <Button className="w-full sm:w-auto h-9 px-4 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs shadow-none rounded-lg transition-colors cursor-pointer">
                {activeTab === "templates" ? (
                  <>
                    <LayoutTemplate className="h-3.5 w-3.5 mr-1.5" />
                    Create Template with AI
                  </>
                ) : (
                  <>
                    <Zap className="h-3.5 w-3.5 mr-1.5" />
                    Create with AI
                  </>
                )}
              </Button>
            </Link>
            <Link href="/editor">
              <Button
                variant="outline"
                className="w-full sm:w-auto h-9 px-4 border-slate-200 text-slate-700 hover:bg-slate-50 hover:border-indigo-200 hover:text-indigo-700 text-xs font-semibold rounded-lg shadow-none transition-colors cursor-pointer"
              >
                <Edit3 className="h-3.5 w-3.5 mr-1.5" />
                Open Advanced Editor
              </Button>
            </Link>
          </div>
        )}

        {!hasActiveFilters && activeTab === "single" && (
          <div className="mt-6 p-3.5 bg-slate-50/80 rounded-xl border border-slate-200/80 text-left">
            <h4 className="text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1.5">
              Quick Start
            </h4>
            <ul className="text-xs text-slate-500 space-y-1">
              <li>• Describe your data or question inside AI Chart for instant generation</li>
              <li>• Import CSV/tabular values directly inside Advanced Editor</li>
              <li>• Apply responsive layouts and publish shareable links</li>
            </ul>
          </div>
        )}
      </div>
    </div>
  )
}
