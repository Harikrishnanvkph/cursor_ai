"use client"

import React from "react"
import { GeistSans } from "geist/font/sans"
import { ProtectedRoute } from "@/components/auth/ProtectedRoute"
import { BoardFontProvider } from "@/components/board/board-font-provider"

/**
 * Client App Shell for /board matching /aichat & /editor viewport framing
 * while letting app/board/layout.tsx stay a Server Component exporting metadata.
 */
export function BoardShell({ children }: { children: React.ReactNode }) {
  return (
    <ProtectedRoute>
      <BoardFontProvider>
        <div
          className={`board-page-container ${GeistSans.variable} ${GeistSans.className} font-sans flex flex-col h-[100dvh] w-screen bg-white text-slate-900 overflow-hidden antialiased`}
        >
          {children}
        </div>
      </BoardFontProvider>
    </ProtectedRoute>
  )
}
