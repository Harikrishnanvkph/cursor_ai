"use client"

import React, { useRef, useCallback, useEffect } from "react"
import { Send, MessageSquare, Edit3, Sparkles, X, Brain, BarChart2, LineChart, PieChart, ArrowRight, Cpu, Globe, ExternalLink, SlidersHorizontal, RotateCcw, Trash2, AlertCircle } from "lucide-react"
import { useAuth } from "@/components/auth/AuthProvider"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { useChatStore } from "@/lib/chat-store"

interface ChartSnapshot {
  chartType: string
  chartData: any
  chartConfig: any
}

interface ChatMessage {
  role: 'assistant' | 'user'
  content: string
  timestamp: number
  isError?: boolean
  chartSnapshot?: ChartSnapshot
  action?: 'create' | 'modify' | 'update' | 'reset'
  changes?: string[]
  tokensUsed?: number | null
  usage?: { sent?: number; received?: number; total?: number } | null
  modelUsed?: string | null
  searchQuery?: string | null
  searchProvider?: string | null
  searchSources?: Array<{ title: string; url: string; siteName?: string }> | null
}

function isErrorMessage(msg: ChatMessage): boolean {
  if (msg.role !== 'assistant') return false
  if (msg.isError) return true
  const c = msg.content || ''
  return (
    c.includes('Failed to fetch') ||
    c.includes("Couldn't reach the AI server") ||
    c.includes("Sorry, I couldn't process that") ||
    c.includes('Request timed out') ||
    c === 'Generation stopped.' ||
    c.includes('Authentication failed.') ||
    c.includes('Too many requests.') ||
    c.includes('The AI service returned')
  )
}

interface ChatWindowProps {
  messages: ChatMessage[]
  input: string
  setInput: (input: string) => void
  onSend: (e?: React.FormEvent) => void
  handleInputChange?: (e: React.ChangeEvent<HTMLTextAreaElement>) => void
  handlePaste?: () => void
  isProcessing: boolean
  hasActiveChart: boolean
  showActiveBanner: boolean
  setShowActiveBanner: (show: boolean) => void
  messagesEndRef: React.RefObject<HTMLDivElement | null>
  textareaRef: React.RefObject<HTMLTextAreaElement | null>
  currentChartState: ChartSnapshot | null
  className?: string
  compact?: boolean
  isChatDisabled?: boolean
  disabledMessage?: string
  onViewChart?: () => void
  onQuickTune?: () => void
  onRetry?: (prompt: string) => void
  onClearChat?: () => void
  embedded?: boolean
  hideEmptyState?: boolean
  hideProcessingCard?: boolean
  activeChartSummary?: { title: string; typeLabel: string; aspectLabel?: string } | null
  bottomPaddingClass?: string
}

export function ChatWindow({
  messages,
  input,
  setInput,
  onSend,
  isProcessing,
  hasActiveChart,
  showActiveBanner,
  setShowActiveBanner,
  messagesEndRef,
  textareaRef,
  handleInputChange,
  handlePaste,
  className = "",
  currentChartState,
  isChatDisabled = false,
  disabledMessage = "Please attach a template to start the conversation.",
  onViewChart,
  onQuickTune,
  onRetry,
  onClearChat,
  embedded = false,
  hideEmptyState = false,
  hideProcessingCard = false,
  activeChartSummary,
  bottomPaddingClass,
}: ChatWindowProps) {
  const { user } = useAuth()
  const userGreetingName = React.useMemo(() => {
    if (!user) return ""
    const name = user.full_name || (user as any)?.name || user.user_metadata?.full_name || user.email?.split('@')[0]
    return name || ""
  }, [user])
  const userFirstName = React.useMemo(() => {
    if (!userGreetingName) return ""
    return userGreetingName.trim().split(/\s+/)[0] || userGreetingName
  }, [userGreetingName])

  // Phased progress ticker during AI generation
  const [processingPhase, setProcessingPhase] = React.useState(0)
  const processingPhases = React.useMemo(() => [
    "Structuring layout & dimensions...",
    "Synthesizing chart data & metrics...",
    "Drafting editorial story & callouts...",
    "Assembling AI Content Bank blocks...",
  ], [])

  React.useEffect(() => {
    if (!isProcessing) {
      setProcessingPhase(0)
      return
    }
    const interval = setInterval(() => {
      setProcessingPhase((prev) => (prev + 1) % processingPhases.length)
    }, 1800)
    return () => clearInterval(interval)
  }, [isProcessing, processingPhases.length])

  const isConversationEmpty = messages.length === 0 || messages.every(m =>
    m.role === 'assistant' && (
      m.content.includes('Hi! Describe the chart') ||
      m.content.includes('Please attach a template') ||
      m.content.includes('Select a template from the options') ||
      m.content.includes('Describe your chart content') ||
      m.content.includes('Please select a format')
    )
  )

  const visibleMessages = messages.filter(m => !(m.role === 'assistant' && (
    m.content.includes('Hi! Describe the chart') ||
    m.content.includes('Please attach a template') ||
    m.content.includes('Select a template from the options') ||
    m.content.includes('Describe your chart content') ||
    m.content.includes('Please select a format')
  )))

  if (embedded && isConversationEmpty && hideEmptyState) {
    return <div ref={messagesEndRef} />
  }

  return (
    <div className={`flex flex-col ${embedded ? (isConversationEmpty ? "w-full flex-1" : "w-full") : "h-full"} ${className}`}>
      {/* Messages or Gemini Hero Empty State */}
      <div className={`px-3.5 pt-3.5 ${bottomPaddingClass || (embedded ? "pb-3" : "pb-24")} space-y-3 bg-transparent font-sans flex flex-col min-w-0 ${embedded ? (isConversationEmpty ? "flex-1" : "") : "flex-1 overflow-y-auto overflow-x-hidden"}`}>
        {isConversationEmpty ? (
          <div className={`flex-1 flex flex-col items-center justify-center text-center select-none ${embedded ? "px-2 py-3" : "px-4 py-8 animate-in fade-in duration-300"}`}>
            {/* 4-pointed Gemini Star (mobile screen size only) */}
            <div className={`relative flex items-center justify-center md:hidden ${embedded ? "mb-3" : "mb-5"}`}>
              <div className={`relative rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm flex items-center justify-center ${embedded ? "w-11 h-11" : "w-14 h-14"}`}>
                <svg
                  className={embedded ? "w-6 h-6" : "w-8 h-8"}
                  viewBox="0 0 24 24"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <defs>
                    <linearGradient id="geminiStarChatWindowGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#38bdf8" />
                      <stop offset="35%" stopColor="#818cf8" />
                      <stop offset="70%" stopColor="#c084fc" />
                      <stop offset="100%" stopColor="#f472b6" />
                    </linearGradient>
                  </defs>
                  <path
                    d="M12 0C12 6.627 6.627 12 0 12C6.627 12 12 17.373 12 24C12 17.373 17.373 12 24 12C17.373 12 12 6.627 12 0Z"
                    fill="url(#geminiStarChatWindowGrad)"
                  />
                </svg>
              </div>
            </div>

            {embedded ? (
              <h2 className="text-[20px] font-bold tracking-tight text-slate-900 dark:text-slate-100 leading-snug mb-1">
                {userFirstName ? (
                  <>
                    <span className="block text-[13px] font-semibold bg-gradient-to-r from-indigo-500 via-purple-500 to-pink-500 bg-clip-text text-transparent mb-0.5">
                      Welcome back, {userFirstName}
                    </span>
                    <span>What would you like to create?</span>
                  </>
                ) : (
                  <span>What would you like to create?</span>
                )}
              </h2>
            ) : (
              <h2 className="text-xl font-bold tracking-tight text-slate-800 dark:text-slate-100 mb-1.5">
                Let's Jump in{userGreetingName ? (
                  <>
                    ,{" "}
                    <span className="bg-gradient-to-r from-indigo-500 via-purple-500 to-pink-500 bg-clip-text text-transparent">
                      {userGreetingName}
                    </span>
                  </>
                ) : ""}
              </h2>
            )}

            {isChatDisabled ? (
              <div className="p-4 bg-amber-50/80 border border-amber-200/80 rounded-2xl text-sm text-amber-800 font-medium mb-4 max-w-sm leading-relaxed">
                <p className="font-semibold mb-1">Template Required</p>
                <p className="text-xs">{disabledMessage || "Please attach a template to start the conversation."}</p>
              </div>
            ) : (
              <p className={`text-xs text-slate-500 dark:text-slate-400 max-w-xs leading-relaxed ${embedded ? "mb-4" : "mb-6"}`}>
                {embedded ? "Pick a starter or describe your data below" : "Type or Select a prompt"}
              </p>
            )}

            {!isChatDisabled && (
              <TooltipProvider delayDuration={100}>
                <div className={`w-full flex flex-col gap-2 ${embedded ? "max-w-[340px]" : "max-w-xs"}`}>
                  {[
                    {
                      label: "Top Tech Companies by Market Cap",
                      icon: BarChart2,
                      prompt: "Create a bar chart comparing the top 5 tech companies by market cap in USD billions",
                    },
                    {
                      label: "Quarterly Revenue Growth",
                      icon: LineChart,
                      prompt: "Create a line chart showing quarterly revenue growth from Q1 to Q4",
                    },
                    {
                      label: "Global Smartphone Market Share",
                      icon: PieChart,
                      prompt: "Create a donut chart of global smartphone market share by leading brands",
                    },
                  ].map((item, idx) => {
                    const Icon = item.icon
                    return (
                      <Tooltip key={idx}>
                        <TooltipTrigger asChild>
                          <button
                            type="button"
                            onClick={() => {
                              setInput(item.prompt)
                              if (textareaRef?.current) {
                                textareaRef.current.focus()
                              }
                            }}
                            className={`flex items-center rounded-xl text-left bg-slate-50/80 dark:bg-slate-900/80 hover:bg-indigo-50/60 dark:hover:bg-slate-800 border border-slate-200/70 dark:border-slate-800 hover:border-indigo-200/80 shadow-2xs transition-all active:scale-[0.98] group cursor-pointer ${embedded ? "gap-2.5 px-3 py-2.5" : "gap-3 px-3.5 py-2.5"}`}
                            title={item.prompt}
                          >
                            <div className="p-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 group-hover:bg-indigo-100 transition-colors flex-shrink-0">
                              <Icon className="w-3.5 h-3.5" />
                            </div>
                            <span className="text-xs font-medium text-slate-700 dark:text-slate-200 group-hover:text-indigo-900 dark:group-hover:text-indigo-300 flex-1 min-w-0 truncate">
                              {item.label}
                            </span>
                            <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-indigo-500 group-hover:translate-x-0.5 transition-all flex-shrink-0" />
                          </button>
                        </TooltipTrigger>
                        <TooltipContent
                          side="top"
                          sideOffset={8}
                          className="max-w-[300px] p-3 bg-slate-900 text-white rounded-xl shadow-2xl border border-slate-800 text-xs leading-relaxed z-[150]"
                        >
                          <div className="flex items-center gap-1.5 text-[10px] font-bold text-indigo-300 uppercase tracking-wider mb-1">
                            <Sparkles className="w-3 h-3 text-indigo-400" />
                            <span>Full Prompt</span>
                          </div>
                          <p className="text-slate-100 font-medium select-none">{item.prompt}</p>
                        </TooltipContent>
                      </Tooltip>
                    )
                  })}
                </div>
              </TooltipProvider>
            )}
          </div>
        ) : (
          <div className="flex flex-col space-y-3 w-full min-w-0">
            {visibleMessages.map((msg, idx) => {
              const isErr = isErrorMessage(msg)
              const prevUserMsg = isErr
                ? [...visibleMessages.slice(0, idx)].reverse().find(m => m.role === 'user')
                : undefined
              const isStopped = msg.content === 'Generation stopped.'
              const displayContent = /failed to fetch/i.test(msg.content)
                ? "Couldn't reach the AI server. Check your connection and try again."
                : msg.content

              return (
                <div
                  key={idx}
                  className={`rounded-2xl whitespace-pre-wrap break-words font-medium text-sm min-w-0 overflow-hidden ${msg.role === "user"
                    ? "bg-gradient-to-br from-indigo-500 to-purple-600 text-white self-end ml-auto w-fit max-w-[82%] px-4 py-2.5 border border-indigo-400/30 shadow-xs shadow-indigo-500/20"
                    : isErr
                    ? "bg-rose-50/85 dark:bg-rose-950/30 text-rose-900 dark:text-rose-100 self-start mr-auto w-full px-3.5 py-3 border border-rose-200/80 dark:border-rose-900/60"
                    : embedded
                    ? "bg-transparent text-slate-800 dark:text-slate-100 self-start mr-auto w-full px-1 py-1.5"
                    : "bg-slate-100/90 dark:bg-slate-900 text-slate-800 dark:text-slate-100 self-start mr-auto w-full px-3.5 py-3 border border-slate-200/70 dark:border-slate-800 shadow-xs"
                    }`}
                  style={{ wordBreak: 'break-word', overflowWrap: 'anywhere' }}
                >
                  {msg.role === 'assistant' ? (
                    <div className="w-full min-w-0 space-y-2">
                      {/* Header: Logo and Title (or Error state header) */}
                      <div className="flex items-center justify-between gap-2 min-w-0 pb-0.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {isErr ? (
                            <div className="p-1 bg-white dark:bg-rose-900/50 rounded-md flex-shrink-0 border border-rose-200/70 dark:border-rose-800/70">
                              <AlertCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                            </div>
                          ) : (
                            <div className="p-1 bg-white dark:bg-slate-800 rounded-md flex-shrink-0 shadow-2xs border border-slate-200/60 dark:border-slate-700/60">
                              <Sparkles className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                            </div>
                          )}
                          <span className={`text-xs font-semibold select-none ${isErr ? "text-rose-800 dark:text-rose-200" : "text-slate-800 dark:text-slate-100"}`}>
                            {isErr ? (isStopped ? "Stopped" : "Request failed") : "AI Assistant"}
                          </span>
                        </div>
                        {!isErr && msg.modelUsed && !msg.tokensUsed && !msg.usage?.total && (
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-200/60 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 shrink-0">
                            {msg.modelUsed}
                          </span>
                        )}
                      </div>

                      {/* Web Search summary (if any) - full width */}
                      {!isErr && msg.searchQuery && (
                        <div className="p-2 bg-blue-50/80 dark:bg-blue-950/40 border border-blue-200/70 dark:border-blue-800/50 rounded-xl text-xs min-w-0 w-full">
                          <div className="flex items-center gap-1.5 font-medium text-blue-700 dark:text-blue-300 min-w-0">
                            <Globe className="w-3.5 h-3.5 text-blue-500 dark:text-blue-400 flex-shrink-0" />
                            <span className="truncate min-w-0 flex-1">
                              Searched the web: <strong className="font-semibold text-blue-900 dark:text-blue-100">"{msg.searchQuery}"</strong>
                            </span>
                          </div>
                          {msg.searchSources && msg.searchSources.length > 0 && (
                            <div className="mt-1.5 flex flex-wrap gap-1.5 pt-1.5 border-t border-blue-200/50 dark:border-blue-800/40 min-w-0">
                              {msg.searchSources.slice(0, 5).map((source, sIdx) => (
                                <a
                                  key={sIdx}
                                  href={source.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/90 dark:bg-slate-800 text-[10px] text-slate-700 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 border border-slate-200/80 dark:border-slate-700 transition-colors max-w-[180px] truncate shadow-2xs"
                                  title={source.title}
                                >
                                  <ExternalLink className="w-2.5 h-2.5 opacity-60 flex-shrink-0" />
                                  <span className="truncate">{source.siteName || source.title}</span>
                                </a>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Message Content - fully fills the space across 100% width */}
                      <div className={`break-words min-w-0 leading-relaxed ${isErr ? "text-xs text-rose-800/90 dark:text-rose-200/90 font-normal" : "text-xs sm:text-sm text-slate-800 dark:text-slate-100 font-normal"}`} style={{ overflowWrap: 'anywhere' }}>
                        {displayContent}
                      </div>

                      {/* Inline Recovery Actions on Failed / Stopped Turns (all screen sizes) */}
                      {isErr && !isProcessing && (onRetry || onClearChat) && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          {onRetry && prevUserMsg && (
                            <button
                              type="button"
                              onClick={() => onRetry(prevUserMsg.content)}
                              className="h-8 px-3 rounded-lg bg-white hover:bg-rose-100/70 text-rose-700 border border-rose-200/90 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>Retry</span>
                            </button>
                          )}
                          {onClearChat && (
                            <button
                              type="button"
                              onClick={onClearChat}
                              className="h-8 px-3 rounded-lg bg-transparent hover:bg-rose-100/60 text-rose-700/85 hover:text-rose-800 border border-transparent hover:border-rose-200/70 text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Clear Chat</span>
                            </button>
                          )}
                        </div>
                      )}

                      {/* Optional Inline Chart Ready Result Card (legacy non-embedded callers) */}
                      {!isErr && onViewChart && (() => {
                        const visibleAssistantMsgs = visibleMessages.filter(m => m.role === 'assistant')
                        const isLatestAssistant = visibleAssistantMsgs[visibleAssistantMsgs.length - 1] === msg
                        const showCard = Boolean(msg.chartSnapshot) || (isLatestAssistant && hasActiveChart && !isProcessing)
                        if (!showCard) return null
                        const snapTitle = msg.chartSnapshot?.chartConfig?.plugins?.title?.text
                        const cardTitle = (Array.isArray(snapTitle) ? snapTitle.join(' ') : snapTitle) || activeChartSummary?.title || "Generated Chart"
                        const cardType = msg.chartSnapshot?.chartType || activeChartSummary?.typeLabel || "Chart"
                        const statusLabel = msg.action === 'modify' || msg.action === 'update' ? 'Updated' : 'Ready to view'
                        return (
                          <div className="mt-2 rounded-xl bg-white border border-violet-200/80 p-2.5 shadow-2xs flex items-center justify-between gap-2.5">
                            <div className="flex items-center gap-2 min-w-0 flex-1">
                              <div className="w-8 h-8 rounded-lg bg-violet-50 border border-violet-200/70 text-[#7B4CE8] flex items-center justify-center shrink-0">
                                <BarChart2 className="w-4 h-4" />
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="text-xs font-semibold text-slate-900 truncate">
                                  {String(cardTitle)}
                                </div>
                                <div className="text-[11px] text-slate-500 truncate capitalize">
                                  {cardType}{activeChartSummary?.aspectLabel ? ` · ${activeChartSummary.aspectLabel}` : ""} · {statusLabel}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {onQuickTune && (
                                <button
                                  type="button"
                                  onClick={onQuickTune}
                                  className="h-8 w-8 rounded-lg border border-slate-200 bg-slate-50 hover:bg-violet-50 hover:border-violet-200 text-slate-600 hover:text-[#7B4CE8] flex items-center justify-center transition-colors cursor-pointer"
                                  title="Quick tune chart"
                                  aria-label="Quick tune chart"
                                >
                                  <SlidersHorizontal className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={onViewChart}
                                className="h-8 px-3 rounded-lg bg-[#7B4CE8] hover:bg-[#6A3CD8] text-white text-xs font-semibold inline-flex items-center gap-1 shadow-2xs transition-colors cursor-pointer whitespace-nowrap"
                              >
                                <span>View</span>
                                <ArrowRight className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        )
                      })()}

                      {/* Token usage and model footer - hidden in minimal embedded mobile stream */}
                      {!embedded && !isErr && (Boolean(msg.tokensUsed) || Boolean(msg.usage?.total)) && (
                        <div className="mt-2 pt-2 border-t border-slate-200/60 dark:border-slate-800 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400 select-none min-w-0 w-full">
                          <div className="flex items-center gap-1.5 font-normal min-w-0 flex-wrap">
                            <Cpu className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400 flex-shrink-0" />
                            <span className="break-words">
                              {msg.usage && typeof msg.usage.sent === 'number' && typeof msg.usage.received === 'number' ? (
                                <>
                                  <span className="font-semibold text-slate-700 dark:text-slate-200">{(msg.usage.total || msg.tokensUsed)?.toLocaleString()}</span> tokens
                                  <span className="text-slate-400 dark:text-slate-500 font-mono text-[10px] ml-1">
                                    ({msg.usage.sent.toLocaleString()} in · {msg.usage.received.toLocaleString()} out)
                                  </span>
                                </>
                              ) : (
                                <>
                                  <span className="font-semibold text-slate-700 dark:text-slate-200">{msg.tokensUsed?.toLocaleString()}</span> tokens
                                </>
                              )}
                            </span>
                          </div>
                          {msg.modelUsed && (
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-200/60 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 shrink-0">
                              {msg.modelUsed}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="break-words min-w-0 leading-relaxed text-xs sm:text-sm font-normal" style={{ overflowWrap: 'anywhere' }}>
                      {msg.content}
                    </div>
                  )}
                </div>
              )
            })}
            {isProcessing && !hideProcessingCard && (
              <div className="bg-slate-50/90 dark:bg-slate-900 text-slate-800 dark:text-slate-100 self-start mr-auto border border-slate-200/80 dark:border-slate-800 rounded-2xl px-3.5 py-3 w-full shadow-2xs min-w-0 overflow-hidden space-y-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-7 h-7 rounded-lg bg-violet-50 border border-violet-200/70 flex items-center justify-center flex-shrink-0">
                    <Sparkles className="w-3.5 h-3.5 text-[#7B4CE8] animate-pulse" />
                  </div>
                  <div className="flex flex-col min-w-0 flex-1">
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                      {processingPhases[processingPhase]}
                    </span>
                    <span className="text-[11px] text-slate-400 font-normal">
                      Step {processingPhase + 1} of {processingPhases.length}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => useChatStore.getState().stopGeneration()}
                    className="h-7 px-2.5 rounded-lg bg-white hover:bg-rose-50 border border-slate-200/80 hover:border-rose-200 text-[11px] font-semibold text-slate-600 hover:text-rose-600 transition-colors shrink-0 cursor-pointer"
                  >
                    Stop
                  </button>
                </div>
                <div className="h-1 w-full rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#7B4CE8] to-indigo-500 transition-all duration-700 ease-out"
                    style={{ width: `${Math.min(95, (processingPhase + 1) * 23)}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

    </div>
  )
} 