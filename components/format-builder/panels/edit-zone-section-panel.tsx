"use client"

import React, { useState } from 'react'
import {
  Sliders,
  Sparkles,
  ChevronDown,
  Copy,
  CopyPlus,
  Eye,
  EyeOff,
  Group,
  Lock,
  Trash2,
  Unlink,
  Unlock,
} from 'lucide-react'
import { LayerOrderMenu } from '../zone-floating-toolbar'
import { toast } from 'sonner'
import { useFormatBuilder } from '../format-builder-context'
import { getZoneLabel } from '../format-builder-utils'
import { ZonePropertiesContent } from './zone-properties-panel'
import type { BaseZone } from '@/lib/format-types'
import { configToExpression, expressionToConfig, hasBindingTokens, type CustomAiOutputType } from '@/lib/data-binding'
import { DataBindingPopover } from '@/components/data-binding'

function zoneHasAnyBinding(z: any): boolean {
  if (!z) return false
  return Boolean(
    hasBindingTokens(typeof z.content === 'string' ? z.content : '') ||
      z.valueBinding ||
      z.labelBinding ||
      z.imageBinding ||
      z.colorBinding ||
      z.backgroundColorBinding
  )
}

export function EditZoneSectionPanel({
  embedded = false,
  hideHeader = false,
}: {
  embedded?: boolean
  hideHeader?: boolean
}) {
  const {
    skeleton,
    selectedZoneId,
    selectedZoneIds,
    setSelectedZoneId,
    clearZoneMultiSelect,
    selectedZone,
    updateZone,
    duplicateZone,
    deleteZone,
    deleteSelectedZones,
    reorderZoneLayer,
    toggleZoneLock,
    toggleZoneVisibility,
    createGroupFromSelection,
    duplicateZoneIncrementRank,
  } = useFormatBuilder()

  // INDEPENDENT OPEN STATE — DEFAULTS TO OPEN (TRUE) UNLESS CLOSED BY USER
  const [isOpen, setIsOpen] = useState<boolean>(true)

  const zones = skeleton.zones
  const zone = selectedZone
  const baseZone = zone as BaseZone | null
  const hasBinding = zoneHasAnyBinding(zone)
  const supportsModeSwitch = Boolean(zone && zone.type !== 'chart' && zone.type !== 'background')

  // Detect whether binding is an AI binding vs Chart/Stats data binding
  const isAiBound = Boolean(
    baseZone &&
      hasBinding &&
      ((baseZone.type === 'text' && /\{\{\s*ai\./i.test(String((baseZone as any).content || ''))) ||
        (baseZone.type === 'stat' &&
          ((baseZone as any).valueBinding?.selector?.domain === 'ai' ||
            (baseZone as any).labelBinding?.selector?.domain === 'ai')))
  )
  const hasLegacyAiInstruction = Boolean(
    baseZone &&
      !hasBinding &&
      baseZone.type !== 'chart' &&
      baseZone.type !== 'background' &&
      baseZone.message &&
      baseZone.message.trim().length > 0
  )

  const modeBadge: 'ai-bound' | 'bound' | 'legacy-ai' | 'static' = hasBinding
    ? isAiBound
      ? 'ai-bound'
      : 'bound'
    : hasLegacyAiInstruction
      ? 'legacy-ai'
      : 'static'

  const handleConvertLegacyMessageToBinding = () => {
    if (!baseZone || !baseZone.message?.trim()) return
    const rawMsg = baseZone.message.trim()
    const rawType = baseZone.messageType
    const outputType: CustomAiOutputType | undefined =
      rawType === 'text' || rawType === 'html' || rawType === 'data' ? rawType : undefined
    const expr = configToExpression({
      version: 1,
      selector: {
        domain: 'ai',
        promptText: rawMsg,
        ...(outputType ? { outputType } : {}),
      },
      property: '',
    })
    if (baseZone.type === 'text') {
      updateZone(baseZone.id, { content: expr, contentMode: 'bound', message: '' } as any)
    } else if (baseZone.type === 'stat') {
      updateZone(baseZone.id, {
        valueBinding: expressionToConfig(expr) || undefined,
        contentMode: 'bound',
        message: '',
      } as any)
    }
  }

  const showBody = embedded || hideHeader || isOpen

  return (
    <div className={embedded || hideHeader ? 'flex flex-col h-full min-h-0' : 'border-b border-gray-800/50'}>
      {/* Header — Hidden when rendered inside Lower Box tab switcher */}
      {!hideHeader && (embedded ? (
        <div className="shrink-0 flex items-center gap-2 px-3 py-2 border-b border-gray-800/80 bg-gray-900/70 text-xs font-semibold text-gray-200">
          <Sliders className="w-3.5 h-3.5 text-orange-400 shrink-0" />
          <span className="flex-1 text-left">Edit Zone</span>
          {baseZone && (
            <span className={`text-[9px] px-1.5 py-0.5 rounded font-mono font-bold ${
              modeBadge === 'ai-bound'
                ? 'bg-orange-500/20 text-orange-300'
                : modeBadge === 'bound'
                  ? 'bg-sky-500/20 text-sky-300'
                  : modeBadge === 'legacy-ai'
                    ? 'bg-amber-500/20 text-amber-300'
                    : 'bg-emerald-500/20 text-emerald-400'
            }`}>
              {modeBadge === 'ai-bound'
                ? 'AI Bound'
                : modeBadge === 'bound'
                  ? 'Bound'
                  : modeBadge === 'legacy-ai'
                    ? 'Legacy AI'
                    : 'Static'}
            </span>
          )}
        </div>
      ) : (
        <button
          onClick={() => setIsOpen(prev => !prev)}
          className="w-full flex items-center gap-2 px-3 py-2 text-xs font-semibold text-gray-300 hover:text-white transition-colors"
        >
          <Sliders className="w-3.5 h-3.5 text-orange-400 shrink-0" />
          <span className="flex-1 text-left">Edit Zone</span>
          {baseZone && (
            <span className={`text-[9px] px-1.5 py-0.5 rounded font-mono font-bold ${
              modeBadge === 'ai-bound'
                ? 'bg-orange-500/20 text-orange-300'
                : modeBadge === 'bound'
                  ? 'bg-sky-500/20 text-sky-300'
                  : modeBadge === 'legacy-ai'
                    ? 'bg-amber-500/20 text-amber-300'
                    : 'bg-emerald-500/20 text-emerald-400'
            }`}>
              {modeBadge === 'ai-bound'
                ? 'AI Bound'
                : modeBadge === 'bound'
                  ? 'Bound'
                  : modeBadge === 'legacy-ai'
                    ? 'Legacy AI'
                    : 'Static'}
            </span>
          )}
          <ChevronDown className={`w-3 h-3 text-gray-600 transition-transform duration-200 ${isOpen ? '' : '-rotate-90'}`} />
        </button>
      ))}

      {/* Body */}
      {showBody && (
        <div className={embedded || hideHeader ? 'flex-1 min-h-0 overflow-y-auto px-3 py-2.5 space-y-3' : 'px-3 pb-3 space-y-3'}>
          {/* Multi-select summary bar */}
          {selectedZoneIds.length > 1 && (
            <div className="rounded-md border border-orange-500/35 bg-orange-500/10 p-2 space-y-1.5">
              <div className="flex items-center justify-between text-[10px]">
                <span className="font-semibold text-orange-300">{selectedZoneIds.length} zones selected</span>
                <button
                  type="button"
                  onClick={clearZoneMultiSelect}
                  className="text-gray-400 hover:text-white underline"
                >
                  Clear
                </button>
              </div>
              <p className="text-[9px] text-gray-400">
                Right-click selection to align or arrange, group them, drag together, or delete unlocked items.
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const gid = createGroupFromSelection()
                    if (gid) toast.success('Grouped selected zones')
                  }}
                  className="h-6 rounded bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/35 text-sky-300 text-[10px] font-semibold inline-flex items-center justify-center gap-1 transition-colors"
                >
                  <Group className="w-3 h-3" />
                  Group (Ctrl+G)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const anyLocked = zones.some(z => selectedZoneIds.includes(z.id) && z.locked)
                    if (anyLocked) toast.info('Locked items were kept — unlock before deleting')
                    deleteSelectedZones()
                  }}
                  className="h-6 rounded bg-red-500/20 hover:bg-red-500/30 border border-red-500/35 text-red-300 text-[10px] font-semibold inline-flex items-center justify-center gap-1 transition-colors"
                >
                  <Trash2 className="w-3 h-3" />
                  Delete ({selectedZoneIds.length})
                </button>
              </div>
            </div>
          )}

          {/* Zone Selector Dropdown + Quick Actions */}
          {zones.length > 0 ? (
            <div>
              <label className="text-[9px] font-bold text-gray-500 uppercase tracking-wider block mb-1">
                Select Zone to Edit ({zones.length})
              </label>
              <div className="flex items-center gap-1">
                <select
                  value={selectedZoneId || ''}
                  onChange={(e) => setSelectedZoneId(e.target.value || null)}
                  className="flex-1 min-w-0 h-7 text-[11px] bg-gray-950 border border-gray-800 rounded px-2 text-gray-200 focus:outline-none focus:border-orange-500/40 cursor-pointer font-medium"
                >
                  <option value="" disabled>Select a zone...</option>
                  {zones.map((z) => (
                    <option key={z.id} value={z.id}>
                      {getZoneLabel(z).toUpperCase()} ({z.type}){zoneHasAnyBinding(z) ? ' · Bound' : ''}
                    </option>
                  ))}
                </select>
                {baseZone && (
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => toggleZoneVisibility(baseZone.id)}
                      className={`h-7 w-6 flex items-center justify-center rounded border border-gray-800 bg-gray-950 transition-colors ${
                        baseZone.visible === false
                          ? 'text-gray-500 hover:text-white hover:bg-gray-800'
                          : 'text-gray-400 hover:text-white hover:bg-gray-800'
                      }`}
                      title={baseZone.visible === false ? 'Show zone' : 'Hide zone'}
                    >
                      {baseZone.visible === false ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleZoneLock(baseZone.id)}
                      className={`h-7 w-6 flex items-center justify-center rounded border transition-colors ${
                        baseZone.locked
                          ? 'border-amber-500/40 bg-amber-500/15 text-amber-400 hover:bg-amber-500/25'
                          : 'border-gray-800 bg-gray-950 text-gray-400 hover:text-white hover:bg-gray-800'
                      }`}
                      title={baseZone.locked ? 'Unlock zone' : 'Lock zone'}
                    >
                      {baseZone.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                    </button>
                    {baseZone.type !== 'background' && (
                      <>
                        <LayerOrderMenu
                          triggerClassName="h-7 w-6 flex items-center justify-center rounded border border-gray-800 bg-gray-950 text-gray-400 hover:text-white hover:bg-gray-800 transition-colors"
                          onAction={(action) => reorderZoneLayer(baseZone.id, action)}
                        />
                        <button
                          type="button"
                          onClick={() => duplicateZone(baseZone.id)}
                          className="h-7 w-6 flex items-center justify-center rounded border border-gray-800 bg-gray-950 text-gray-400 hover:text-white hover:bg-gray-800 transition-colors"
                          title="Duplicate zone"
                        >
                          <Copy className="w-3 h-3" />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        if (baseZone.locked) {
                          toast.info('Object is locked — unlock before deleting')
                          return
                        }
                        deleteZone(baseZone.id)
                      }}
                      className={`h-7 w-6 flex items-center justify-center rounded border border-gray-800 bg-gray-950 transition-colors ${
                        baseZone.locked
                          ? 'text-gray-600 cursor-not-allowed'
                          : 'text-gray-400 hover:text-red-400 hover:bg-red-500/15 hover:border-red-500/35'
                      }`}
                      title={baseZone.locked ? 'Unlock before deleting' : 'Delete zone'}
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <p className="text-[10px] text-gray-500 py-1">No zones created yet.</p>
          )}

          {/* Legacy AI Instruction Migration Banner (for older blueprints with zone.message) */}
          {hasLegacyAiInstruction && baseZone && (
            <div className="p-2.5 rounded-md border border-amber-500/35 bg-amber-500/10 space-y-1.5">
              <div className="flex items-center gap-1.5 text-[10px] font-semibold text-amber-300">
                <Sparkles className="w-3 h-3 shrink-0" />
                <span>Legacy AI Instruction</span>
              </div>
              <p className="text-[10px] text-gray-300 leading-snug line-clamp-2">
                &ldquo;{baseZone.message}&rdquo;
              </p>
              {(baseZone.type === 'text' || baseZone.type === 'stat') && (
                <button
                  type="button"
                  onClick={handleConvertLegacyMessageToBinding}
                  className="w-full py-1 px-2 rounded bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 text-[10px] font-semibold transition-colors"
                >
                  Convert to AI Binding
                </button>
              )}
            </div>
          )}

          {/* Always-visible Bind Data / AI / Unbind Quick Action Bar */}
          {baseZone && supportsModeSwitch && (() => {
            const z = baseZone as any
            const rawContent = typeof z.content === 'string' ? z.content : ''
            const isText = baseZone.type === 'text'
            const isStat = baseZone.type === 'stat'
            const isImage = baseZone.type === 'image'
            const isDecoration = baseZone.type === 'decoration'

            const handleUnbindZone = () => {
              if (isText) {
                updateZone(baseZone.id, {
                  content: '',
                  colorBinding: undefined,
                  backgroundColorBinding: undefined,
                  contentMode: 'static',
                } as any)
              } else if (isStat) {
                updateZone(baseZone.id, {
                  valueBinding: undefined,
                  labelBinding: undefined,
                  colorBinding: undefined,
                  backgroundColorBinding: undefined,
                  contentMode: 'static',
                } as any)
              } else if (isImage) {
                updateZone(baseZone.id, { imageBinding: undefined, contentMode: 'static' } as any)
              } else if (isDecoration) {
                updateZone(baseZone.id, { colorBinding: undefined, contentMode: 'static' } as any)
              }
            }

            return (
              <div className="flex items-center gap-1.5">
                <DataBindingPopover
                  theme="dark"
                  mode={isText ? 'token' : 'config'}
                  allowAppend={isText}
                  targetKind={isText ? 'text' : isStat ? 'stat' : isImage ? 'image' : 'color'}
                  blueprintMode={true}
                  initialConfig={
                    isText
                      ? expressionToConfig(rawContent)
                      : isStat
                        ? z.valueBinding
                        : isImage
                          ? z.imageBinding
                          : z.colorBinding
                  }
                  initialMissingBehavior={z.missingBehavior}
                  isBound={hasBinding}
                  triggerLabel={
                    hasBinding
                      ? 'Edit Binding'
                      : isImage
                        ? 'Bind Chart Image'
                        : isDecoration
                          ? 'Bind Chart Color'
                          : 'Bind Data / AI'
                  }
                  side="left"
                  align="center"
                  triggerClassName={
                    hasBinding
                      ? 'flex-1 h-7 px-2.5 text-[10px] font-semibold bg-orange-500/15 hover:bg-orange-500/25 text-orange-300 border border-orange-500/40 rounded-md justify-center'
                      : 'flex-1 h-7 px-2.5 text-[10px] font-semibold bg-orange-500/90 hover:bg-orange-500 text-white border border-orange-400/50 rounded-md justify-center'
                  }
                  onApply={({ expression, config, missingBehavior, action }) => {
                    if (isText) {
                      const nextContent = action === 'append'
                        ? (rawContent ? `${rawContent} ${expression}` : expression)
                        : expression
                      updateZone(baseZone.id, {
                        content: nextContent,
                        missingBehavior,
                        contentMode: 'bound',
                        message: '',
                      } as any)
                    } else if (isStat) {
                      updateZone(baseZone.id, {
                        valueBinding: config,
                        missingBehavior,
                        contentMode: 'bound',
                        message: '',
                      } as any)
                    } else if (isImage) {
                      updateZone(baseZone.id, {
                        imageBinding: config,
                        missingBehavior,
                        contentMode: 'bound',
                        message: '',
                      } as any)
                    } else if (isDecoration) {
                      updateZone(baseZone.id, {
                        colorBinding: config,
                        missingBehavior,
                        contentMode: 'bound',
                        message: '',
                      } as any)
                    }
                  }}
                  onClear={handleUnbindZone}
                />
                {hasBinding && (
                  <button
                    type="button"
                    onClick={handleUnbindZone}
                    className="h-7 px-2 rounded-md border border-gray-700 bg-gray-900 hover:bg-red-500/20 hover:border-red-500/40 text-gray-300 hover:text-red-300 text-[10px] font-semibold inline-flex items-center gap-1 transition-colors shrink-0"
                    title="Unbind data/AI from this zone"
                  >
                    <Unlink className="w-3 h-3" />
                    Unbind
                  </button>
                )}
              </div>
            )
          })()}

          {/* Quick Duplicate & Increment Rank (+1) for bound zones */}
          {baseZone && hasBinding && !isAiBound && (
            <button
              type="button"
              onClick={() => duplicateZoneIncrementRank(baseZone.id)}
              className="w-full py-1.5 px-2.5 rounded-md border border-sky-500/30 bg-sky-500/10 hover:bg-sky-500/20 text-sky-300 text-[10px] font-semibold flex items-center justify-center gap-1.5 transition-colors"
              title="Duplicate this bound zone and advance Rank/Position by +1"
            >
              <CopyPlus className="w-3.5 h-3.5" />
              Duplicate &amp; Next Rank (+1)
            </button>
          )}

          {/* Zone Properties & Controls (always accessible — even when AI/Data bound) */}
          {baseZone ? (
            <div className="pt-1">
              <ZonePropertiesContent showContentControls={true} />
            </div>
          ) : (
            <p className="text-[10px] text-gray-500 text-center py-3">
              Select a zone above or click one on the canvas to edit properties.
            </p>
          )}
        </div>
      )}
    </div>
  )
}
