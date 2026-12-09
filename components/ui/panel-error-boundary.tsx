"use client"

import React from "react"
import { Button } from "@/components/ui/button"

interface PanelErrorBoundaryProps {
  children: React.ReactNode
  panelName?: string
  resetKey?: string | number | null
}

interface PanelErrorBoundaryState {
  hasError: boolean
  error: Error | null
}

/**
 * Isolates rendering errors in heavy editor/canvas/gallery panels so a single
 * panel failure does not take down the entire workspace.
 */
export class PanelErrorBoundary extends React.Component<
  PanelErrorBoundaryProps,
  PanelErrorBoundaryState
> {
  constructor(props: PanelErrorBoundaryProps) {
    super(props)
    this.state = { hasError: false, error: null }
  }

  static getDerivedStateFromError(error: Error): PanelErrorBoundaryState {
    return { hasError: true, error }
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error(`[PanelErrorBoundary:${this.props.panelName || "Panel"}]`, error, errorInfo)
  }

  componentDidUpdate(prevProps: PanelErrorBoundaryProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, error: null })
    }
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null })
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex flex-col items-center justify-center p-6 text-center rounded-lg border border-red-200 bg-red-50/70 dark:border-red-900/50 dark:bg-red-950/30 m-2">
          <p className="text-sm font-medium text-red-700 dark:text-red-300">
            {this.props.panelName ? `${this.props.panelName} encountered an error.` : "This panel encountered an error."}
          </p>
          <p className="text-xs text-red-600/80 dark:text-red-400/80 mt-1 max-w-sm truncate">
            {this.state.error?.message || "Unexpected rendering failure"}
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={this.handleReset}
            className="mt-3"
          >
            Reload panel
          </Button>
        </div>
      )
    }

    return this.props.children
  }
}
