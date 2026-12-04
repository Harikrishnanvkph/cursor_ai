import type { Metadata } from "next"
import { BoardShell } from "@/components/board/board-shell"

export const metadata: Metadata = {
  title: "Board | AIChartor",
  description: "View and manage your saved charts and visualizations.",
}

export default function BoardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return <BoardShell>{children}</BoardShell>
}
