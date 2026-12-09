"use client"

import React from 'react'
import {
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowUpToLine,
  Copy,
  CopyPlus,
  Eye,
  EyeOff,
  Group,
  Lock,
  Trash2,
  Unlock,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { useFormatBuilder } from '../format-builder-context'
import { useDecorationStore, type DecorationShape } from '@/lib/stores/decoration-store'
import { DataBindingPopover } from '@/components/data-binding'
import {
  configToExpression,
  expressionToConfig,
  hasBindingTokens,
  type DataBindingConfig,
  type MissingRecordBehavior,
} from '@/lib/data-binding'
import { useShallow } from "zustand/react/shallow"

const LINE_LIKE_TYPES = new Set([
  'freehand',
  'line',
  'arrow',
  'double-arrow',
  'connected-lines',
  'bezier-line',
  'bspline-curve',
  'cloud-line',
])

const TEXT_TYPES = new Set(['textbox', 'textbox-auto', 'text-callout'])

function getGraphicLabel(shape: DecorationShape): string {
  const base = shape.type.replace(/-/g, ' ')
  if (TEXT_TYPES.has(shape.type) && shape.text?.trim()) {
    const preview = shape.text.trim().slice(0, 22)
    return `${base}: ${preview}${shape.text.trim().length > 22 ? '…' : ''}`
  }
  return base
}

function shapeHasAnyBinding(shape: DecorationShape | null | undefined): boolean {
  if (!shape) return false
  return Boolean(
    hasBindingTokens(shape.text || '') ||
      shape.imageBinding ||
      shape.fillColorBinding ||
      shape.strokeColorBinding ||
      shape.textColorBinding ||
      shape.progressBinding ||
      shape.iconBinding
  )
}

function ColorBindingField({
  label,
  colorValue,
  fallbackHex,
  allowTransparent = false,
  binding,
  missingBehavior,
  onColorChange,
  onBindApply,
  onBindClear,
}: {
  label: string
  colorValue: string
  fallbackHex: string
  allowTransparent?: boolean
  binding?: DataBindingConfig
  missingBehavior?: MissingRecordBehavior
  onColorChange: (hex: string) => void
  onBindApply: (config: DataBindingConfig, missingBehavior?: MissingRecordBehavior) => void
  onBindClear: () => void
}) {
  const isTransparent = allowTransparent && colorValue === 'transparent'
  const pickerHex = colorValue.startsWith('#') ? colorValue : fallbackHex

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-1">
        <label className="text-[9px] text-gray-500">{label}</label>
        <DataBindingPopover
          theme="dark"
          mode="config"
          targetKind="color"
          blueprintMode={true}
          initialConfig={binding}
          initialMissingBehavior={missingBehavior}
          isBound={Boolean(binding)}
          triggerLabel={binding ? 'Bound' : 'Bind'}
          side="left"
          align="center"
          triggerClassName="h-4 px-1.5 text-[8px] border border-blue-500/30"
          onApply={({ config, missingBehavior: mb }) => {
            if (config) onBindApply(config, mb)
          }}
          onClear={onBindClear}
        />
      </div>
      <div className="relative">
        <input
          type="color"
          value={pickerHex}
          onChange={(e) => onColorChange(e.target.value)}
          className="absolute inset-0 opacity-0 w-full h-full cursor-pointer"
        />
        <div className="flex items-center gap-2 px-2 py-1 bg-gray-900 border border-gray-700 rounded w-full">
          <div
            className="w-3 aspect-square rounded-sm border border-gray-600/60 shrink-0"
            style={{ backgroundColor: isTransparent ? 'transparent' : colorValue }}
          />
          <span className="text-[10px] text-gray-300 flex-1 truncate">
            {isTransparent ? 'None' : colorValue}
          </span>
        </div>
      </div>
      {binding && (
        <div className="flex items-center justify-between gap-1 px-1.5 py-0.5 rounded bg-blue-500/10 border border-blue-500/30 text-[8px] font-mono text-blue-300">
          <span className="truncate">{configToExpression(binding)}</span>
          <button
            type="button"
            onClick={onBindClear}
            className="text-blue-300/70 hover:text-red-400 shrink-0"
            title={`Unbind ${label.toLowerCase()}`}
          >
            <X className="w-2.5 h-2.5" />
          </button>
        </div>
      )}
    </div>
  )
}

export function EditGraphicsPanel() {
  const {
    shapes,
    selectedShapeId,
    selectedShapeIds,
    setSelectedShapeId,
    clearMultiSelect,
    updateShape,
    removeShape,
    removeShapes,
    duplicateShape,
    duplicateShapeIncrementRank,
    toggleLock,
    bringToFront,
    bringForward,
    sendBackward,
    sendToBack,
  } = useDecorationStore(useShallow((s) => ({ shapes: s.shapes, selectedShapeId: s.selectedShapeId, selectedShapeIds: s.selectedShapeIds, setSelectedShapeId: s.setSelectedShapeId, clearMultiSelect: s.clearMultiSelect, updateShape: s.updateShape, removeShape: s.removeShape, removeShapes: s.removeShapes, duplicateShape: s.duplicateShape, duplicateShapeIncrementRank: s.duplicateShapeIncrementRank, toggleLock: s.toggleLock, bringToFront: s.bringToFront, bringForward: s.bringForward, sendBackward: s.sendBackward, sendToBack: s.sendToBack })))
  const { createGroupFromSelection } = useFormatBuilder()

  const selectedShape = shapes.find((s) => s.id === selectedShapeId) || null
  const isBound = shapeHasAnyBinding(selectedShape)
  const isTextShape = Boolean(selectedShape && TEXT_TYPES.has(selectedShape.type))
  const isLineLike = Boolean(selectedShape && LINE_LIKE_TYPES.has(selectedShape.type))
  const isStampOrEmoji = Boolean(
    selectedShape &&
      (selectedShape.type.startsWith('emoji-') ||
        ['exclamation', 'question', 'pushpin'].includes(selectedShape.type))
  )
  const supportsFillAndStroke = Boolean(
    selectedShape &&
      selectedShape.type !== 'deco-image' &&
      selectedShape.type !== 'deco-svg' &&
      !isStampOrEmoji
  )

  return (
    <div className="flex-1 min-h-0 overflow-y-auto px-3 py-2.5 space-y-3">
      {/* Multi-select summary bar */}
      {selectedShapeIds.length > 1 && (
        <div className="rounded-md border border-indigo-500/35 bg-indigo-500/10 p-2 space-y-1.5">
          <div className="flex items-center justify-between text-[10px]">
            <span className="font-semibold text-indigo-300">
              {selectedShapeIds.length} graphics selected
            </span>
            <button
              type="button"
              onClick={clearMultiSelect}
              className="text-gray-400 hover:text-white underline"
            >
              Clear
            </button>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => {
                const gid = createGroupFromSelection()
                if (gid) toast.success('Grouped selected graphics')
              }}
              className="h-6 rounded bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/35 text-sky-300 text-[10px] font-semibold inline-flex items-center justify-center gap-1 transition-colors"
            >
              <Group className="w-3 h-3" />
              Group (Ctrl+G)
            </button>
            <button
              type="button"
              onClick={() => {
                const unlockedIds = selectedShapeIds.filter(
                  id => !shapes.find(s => s.id === id)?.locked
                )
                if (unlockedIds.length < selectedShapeIds.length) {
                  toast.info('Locked items were kept — unlock before deleting')
                }
                if (unlockedIds.length > 0) {
                  removeShapes(unlockedIds)
                  if (unlockedIds.length === selectedShapeIds.length) {
                    clearMultiSelect()
                  }
                }
              }}
              className="h-6 rounded bg-red-500/20 hover:bg-red-500/30 border border-red-500/35 text-red-300 text-[10px] font-semibold inline-flex items-center justify-center gap-1 transition-colors"
            >
              <Trash2 className="w-3 h-3" />
              Delete ({selectedShapeIds.length})
            </button>
          </div>
        </div>
      )}

      {/* Graphic Selector Dropdown */}
      {shapes.length > 0 ? (
        <div>
          <label className="text-[9px] font-bold text-gray-500 uppercase tracking-wider block mb-1">
            Select Graphic to Edit ({shapes.length})
          </label>
          <div className="flex items-center gap-1">
            <select
              value={selectedShapeId || ''}
              onChange={(e) => setSelectedShapeId(e.target.value || null)}
              className="flex-1 min-w-0 h-7 text-[11px] bg-gray-950 border border-gray-800 rounded px-2 text-gray-200 focus:outline-none focus:border-indigo-500/50 cursor-pointer font-medium capitalize"
            >
              <option value="" disabled>
                Select a graphic...
              </option>
              {shapes.map((s) => (
                <option key={s.id} value={s.id}>
                  {getGraphicLabel(s)}
                </option>
              ))}
            </select>
            {selectedShape && (
              <button
                type="button"
                onClick={() => {
                  if (selectedShape.locked) {
                    toast.info('Object is locked — unlock before deleting')
                    return
                  }
                  removeShape(selectedShape.id)
                }}
                className={`h-7 w-7 flex items-center justify-center bg-gray-800 rounded border border-gray-700 shrink-0 ${
                  selectedShape.locked
                    ? 'text-gray-600 cursor-not-allowed'
                    : 'hover:bg-red-500/20 text-gray-400 hover:text-red-400'
                }`}
                title={selectedShape.locked ? 'Unlock before deleting' : 'Delete graphic'}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      ) : (
        <p className="text-[10px] text-gray-500 text-center py-4">
          No graphics on canvas yet. Add one from the <strong>Graphics</strong> tab above.
        </p>
      )}

      {/* Selected Graphic Controls */}
      {selectedShape ? (
        <div className="bg-gray-800/40 rounded-lg p-2.5 space-y-3 border border-gray-800">
          {/* Quick & Layer Actions */}
          <div className="space-y-1.5">
            <div className="grid grid-cols-7 gap-1">
              <button
                type="button"
                onClick={() => updateShape(selectedShape.id, { visible: selectedShape.visible === false })}
                className="h-7 flex items-center justify-center bg-gray-800 hover:bg-gray-700 text-gray-300 rounded border border-gray-700"
                title={selectedShape.visible !== false ? 'Hide' : 'Show'}
              >
                {selectedShape.visible !== false ? (
                  <Eye className="w-3.5 h-3.5" />
                ) : (
                  <EyeOff className="w-3.5 h-3.5 text-gray-500" />
                )}
              </button>
              <button
                type="button"
                onClick={() => toggleLock(selectedShape.id)}
                className={`h-7 flex items-center justify-center rounded border ${
                  selectedShape.locked
                    ? 'bg-amber-500/15 border-amber-500/40 text-amber-400 hover:bg-amber-500/25'
                    : 'bg-gray-800 hover:bg-gray-700 text-gray-300 border-gray-700'
                }`}
                title={selectedShape.locked ? 'Unlock' : 'Lock'}
              >
                {selectedShape.locked ? (
                  <Lock className="w-3.5 h-3.5" />
                ) : (
                  <Unlock className="w-3.5 h-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => duplicateShape(selectedShape.id)}
                className="h-7 flex items-center justify-center bg-gray-800 hover:bg-gray-700 text-gray-300 rounded border border-gray-700"
                title="Duplicate"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => bringToFront(selectedShape.id)}
                className="h-7 flex items-center justify-center bg-gray-800 hover:bg-gray-700 text-gray-300 rounded border border-gray-700"
                title="Bring to Front"
              >
                <ArrowUpToLine className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => bringForward(selectedShape.id)}
                className="h-7 flex items-center justify-center bg-gray-800 hover:bg-gray-700 text-gray-300 rounded border border-gray-700"
                title="Bring Forward"
              >
                <ArrowUp className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => sendBackward(selectedShape.id)}
                className="h-7 flex items-center justify-center bg-gray-800 hover:bg-gray-700 text-gray-300 rounded border border-gray-700"
                title="Send Backward"
              >
                <ArrowDown className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => sendToBack(selectedShape.id)}
                className="h-7 flex items-center justify-center bg-gray-800 hover:bg-gray-700 text-gray-300 rounded border border-gray-700"
                title="Send to Back"
              >
                <ArrowDownToLine className="w-3.5 h-3.5" />
              </button>
            </div>

            {isBound && (
              <button
                type="button"
                onClick={() => duplicateShapeIncrementRank(selectedShape.id)}
                className="w-full h-7 flex items-center justify-center gap-1.5 rounded bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-sky-300 text-[10px] font-semibold transition-colors"
                title="Duplicate this bound graphic and advance its rank/index by +1"
              >
                <CopyPlus className="w-3.5 h-3.5" />
                Duplicate &amp; Next Rank (+1)
              </button>
            )}
          </div>

          {/* Textbox / Callout Content + Text Color Binding */}
          {isTextShape && (() => {
            const isTextBound = hasBindingTokens(selectedShape.text || '')
            return (
              <div className="space-y-2.5 border-t border-gray-800 pt-2.5">
                <div className="flex items-center justify-between gap-1">
                  <label className="text-[9px] text-gray-400 uppercase font-semibold tracking-wider">
                    Text Content
                  </label>
                  <DataBindingPopover
                    theme="dark"
                    mode="token"
                    allowAppend={true}
                    targetKind="text"
                    blueprintMode={true}
                    initialConfig={expressionToConfig(selectedShape.text || '')}
                    initialMissingBehavior={selectedShape.missingBehavior}
                    isBound={isTextBound}
                    triggerLabel={isTextBound ? 'Edit Binding' : 'Bind Data / AI'}
                    side="left"
                    align="center"
                    triggerClassName="h-5 px-2 text-[9px] border border-blue-500/30"
                    onApply={({ expression, missingBehavior, action }) => {
                      const current = selectedShape.text || ''
                      const nextText =
                        action === 'append'
                          ? current
                            ? `${current} ${expression}`
                            : expression
                          : expression
                      updateShape(selectedShape.id, { text: nextText, missingBehavior })
                    }}
                    onClear={() => updateShape(selectedShape.id, { text: '' })}
                  />
                </div>
                {isTextBound ? (
                  <div className="rounded bg-blue-500/10 border border-blue-500/30 p-2 space-y-1">
                    <div className="flex items-start gap-1.5 text-[10px] font-mono text-blue-200 break-all">
                      <Lock className="w-3 h-3 text-blue-400 shrink-0 mt-0.5" />
                      <span>{selectedShape.text}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => updateShape(selectedShape.id, { text: '' })}
                      className="text-[9px] font-semibold text-blue-300 hover:text-red-300 underline"
                    >
                      Unbind to edit text
                    </button>
                  </div>
                ) : (
                  <textarea
                    rows={2}
                    value={selectedShape.text || ''}
                    onChange={(e) => updateShape(selectedShape.id, { text: e.target.value })}
                    placeholder="Static text or Bind Data / AI..."
                    className="w-full text-[11px] bg-gray-950 border border-gray-800 rounded px-2 py-1.5 text-gray-200 resize-none focus:outline-none focus:border-indigo-500/50"
                  />
                )}

                <ColorBindingField
                  label="Text Color"
                  colorValue={selectedShape.textColor || '#f8fafc'}
                  fallbackHex="#f8fafc"
                  binding={selectedShape.textColorBinding}
                  missingBehavior={selectedShape.missingBehavior}
                  onColorChange={(hex) => updateShape(selectedShape.id, { textColor: hex })}
                  onBindApply={(config, mb) =>
                    updateShape(selectedShape.id, { textColorBinding: config, missingBehavior: mb })
                  }
                  onBindClear={() =>
                    updateShape(selectedShape.id, { textColorBinding: undefined })
                  }
                />
              </div>
            )
          })()}

          {/* Image Frame Binding */}
          {selectedShape.type === 'deco-image' && (
            <div className="space-y-2 border-t border-gray-800 pt-2.5">
              <div className="flex items-center justify-between gap-1">
                <label className="text-[9px] text-gray-400 uppercase font-semibold tracking-wider">
                  Dynamic Image
                </label>
                <DataBindingPopover
                  theme="dark"
                  mode="config"
                  targetKind="image"
                  blueprintMode={true}
                  initialConfig={selectedShape.imageBinding}
                  initialMissingBehavior={selectedShape.missingBehavior}
                  isBound={Boolean(selectedShape.imageBinding)}
                  triggerLabel={selectedShape.imageBinding ? 'Change' : 'Bind Image'}
                  side="left"
                  align="center"
                  triggerClassName="h-5 px-2 text-[9px] border border-blue-500/30"
                  onApply={({ config, missingBehavior }) =>
                    updateShape(selectedShape.id, { imageBinding: config, missingBehavior })
                  }
                  onClear={() => updateShape(selectedShape.id, { imageBinding: undefined })}
                />
              </div>
              {selectedShape.imageBinding ? (
                <div className="flex items-center justify-between gap-1 px-2 py-1 rounded bg-blue-500/10 border border-blue-500/30 text-[10px] font-mono text-blue-300">
                  <span className="truncate">{configToExpression(selectedShape.imageBinding)}</span>
                  <button
                    type="button"
                    onClick={() => updateShape(selectedShape.id, { imageBinding: undefined })}
                    className="text-blue-300/70 hover:text-red-400 shrink-0"
                    title="Unbind dynamic image"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ) : (
                <p className="text-[9px] text-gray-500">
                  Bind to pull point image, logo, or flag dynamically.
                </p>
              )}
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="text-[9px] text-gray-500 block">Fit</label>
                  <select
                    value={selectedShape.imageFit || 'contain'}
                    onChange={(e) =>
                      updateShape(selectedShape.id, { imageFit: e.target.value as any })
                    }
                    className="w-full h-6 text-[10px] bg-gray-950 border border-gray-800 rounded px-1.5 text-gray-200"
                  >
                    <option value="contain">Contain</option>
                    <option value="cover">Cover</option>
                    <option value="fill">Fill</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[9px] text-gray-500 block">Radius</label>
                  <input
                    type="number"
                    min={0}
                    max={200}
                    value={selectedShape.borderRadius ?? 8}
                    onChange={(e) =>
                      updateShape(selectedShape.id, { borderRadius: Number(e.target.value) || 0 })
                    }
                    className="w-full h-6 text-[10px] bg-gray-950 border border-gray-800 rounded px-2 text-gray-200"
                  />
                </div>
              </div>
              {selectedShape.imageBinding && (
                <div className="space-y-1">
                  <label className="text-[9px] text-gray-500 block">When Image Empty</label>
                  <select
                    value={selectedShape.emptyImageBehavior || 'placeholder'}
                    onChange={(e) =>
                      updateShape(selectedShape.id, { emptyImageBehavior: e.target.value as any })
                    }
                    className="w-full h-6 text-[10px] bg-gray-950 border border-gray-800 rounded px-1.5 text-gray-200"
                  >
                    <option value="placeholder">Show Placeholder</option>
                    <option value="monogram">Initials Avatar (Auto)</option>
                    <option value="hide">Hide Frame</option>
                  </select>
                </div>
              )}
            </div>
          )}

          {/* Vector / Icon Controls & Color Binding (deco-svg) */}
          {selectedShape.type === 'deco-svg' && (
            <div className="space-y-2.5 border-t border-gray-800 pt-2.5">
              <div className="flex items-center justify-between gap-1">
                <label className="text-[9px] text-gray-400 uppercase font-semibold tracking-wider">
                  Dynamic Icon
                </label>
                <DataBindingPopover
                  theme="dark"
                  mode="config"
                  targetKind="icon"
                  blueprintMode={true}
                  initialConfig={selectedShape.iconBinding}
                  initialMissingBehavior={selectedShape.missingBehavior}
                  isBound={Boolean(selectedShape.iconBinding)}
                  triggerLabel={selectedShape.iconBinding ? 'Change' : 'Bind Icon'}
                  side="left"
                  align="center"
                  triggerClassName="h-5 px-2 text-[9px] border border-blue-500/30"
                  onApply={({ config, missingBehavior }) =>
                    updateShape(selectedShape.id, { iconBinding: config, missingBehavior })
                  }
                  onClear={() => updateShape(selectedShape.id, { iconBinding: undefined })}
                />
              </div>
              {selectedShape.iconBinding && (
                <div className="flex items-center justify-between gap-1 px-2 py-1 rounded bg-blue-500/10 border border-blue-500/30 text-[10px] font-mono text-blue-300">
                  <span className="truncate">{configToExpression(selectedShape.iconBinding)}</span>
                  <button
                    type="button"
                    onClick={() => updateShape(selectedShape.id, { iconBinding: undefined })}
                    className="text-blue-300/70 hover:text-red-400 shrink-0"
                    title="Unbind dynamic icon"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              )}

              <ColorBindingField
                label="Icon Color"
                colorValue={selectedShape.fillColor || '#f8fafc'}
                fallbackHex="#f8fafc"
                binding={selectedShape.fillColorBinding}
                missingBehavior={selectedShape.missingBehavior}
                onColorChange={(hex) =>
                  updateShape(selectedShape.id, { fillColor: hex, strokeColor: hex })
                }
                onBindApply={(config, mb) =>
                  updateShape(selectedShape.id, {
                    fillColorBinding: config,
                    strokeColorBinding: config,
                    missingBehavior: mb,
                  })
                }
                onBindClear={() =>
                  updateShape(selectedShape.id, {
                    fillColorBinding: undefined,
                    strokeColorBinding: undefined,
                  })
                }
              />
            </div>
          )}

          {/* Rectangle Corner Radius & Progress Fill Binding */}
          {selectedShape.type === 'rectangle' && (
            <div className="space-y-2 border-t border-gray-800 pt-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[9px] text-gray-500">Corner Radius</label>
                <input
                  type="number"
                  min={0}
                  max={200}
                  value={selectedShape.borderRadius ?? 2}
                  onChange={(e) =>
                    updateShape(selectedShape.id, {
                      borderRadius: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-20 h-6 text-[10px] bg-gray-950 border border-gray-800 rounded px-2 text-gray-200 text-right"
                />
              </div>
              <div className="flex items-center justify-between gap-1">
                <label className="text-[9px] text-gray-400 uppercase font-semibold tracking-wider">
                  Progress Fill (0–100%)
                </label>
                <DataBindingPopover
                  theme="dark"
                  mode="config"
                  targetKind="number"
                  blueprintMode={true}
                  initialConfig={selectedShape.progressBinding}
                  initialMissingBehavior={selectedShape.missingBehavior}
                  isBound={Boolean(selectedShape.progressBinding)}
                  triggerLabel={selectedShape.progressBinding ? 'Change' : 'Bind'}
                  side="left"
                  align="center"
                  triggerClassName="h-5 px-2 text-[9px] border border-blue-500/30"
                  onApply={({ config, missingBehavior }) =>
                    updateShape(selectedShape.id, {
                      progressBinding: config,
                      missingBehavior,
                      ...(selectedShape.fillColor === 'transparent'
                        ? { fillColor: '#3b82f6', fillOpacity: 100 }
                        : {}),
                    })
                  }
                  onClear={() => updateShape(selectedShape.id, { progressBinding: undefined })}
                />
              </div>
              {selectedShape.progressBinding && (
                <div className="flex items-center justify-between gap-1 px-2 py-1 rounded bg-blue-500/10 border border-blue-500/30 text-[9px] font-mono text-blue-300">
                  <span className="truncate">{configToExpression(selectedShape.progressBinding)}</span>
                  <button
                    type="button"
                    onClick={() => updateShape(selectedShape.id, { progressBinding: undefined })}
                    className="text-blue-300/70 hover:text-red-400 shrink-0"
                    title="Unbind progress bar"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Shape & Line Color Bindings + Opacity / Stroke Width */}
          {supportsFillAndStroke && (
            <div className="space-y-2.5 border-t border-gray-800 pt-2.5">
              <div className={isLineLike ? 'grid grid-cols-1 gap-2' : 'grid grid-cols-2 gap-2'}>
                {!isLineLike && (
                  <ColorBindingField
                    label="Fill Color"
                    colorValue={selectedShape.fillColor}
                    fallbackHex="#3b82f6"
                    allowTransparent={true}
                    binding={selectedShape.fillColorBinding}
                    missingBehavior={selectedShape.missingBehavior}
                    onColorChange={(hex) => updateShape(selectedShape.id, { fillColor: hex })}
                    onBindApply={(config, mb) =>
                      updateShape(selectedShape.id, {
                        fillColorBinding: config,
                        missingBehavior: mb,
                      })
                    }
                    onBindClear={() =>
                      updateShape(selectedShape.id, { fillColorBinding: undefined })
                    }
                  />
                )}
                <ColorBindingField
                  label={isLineLike ? 'Line Color' : 'Border Color'}
                  colorValue={selectedShape.strokeColor}
                  fallbackHex="#ffffff"
                  allowTransparent={true}
                  binding={selectedShape.strokeColorBinding}
                  missingBehavior={selectedShape.missingBehavior}
                  onColorChange={(hex) => updateShape(selectedShape.id, { strokeColor: hex })}
                  onBindApply={(config, mb) =>
                    updateShape(selectedShape.id, {
                      strokeColorBinding: config,
                      missingBehavior: mb,
                    })
                  }
                  onBindClear={() =>
                    updateShape(selectedShape.id, { strokeColorBinding: undefined })
                  }
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                {!isLineLike && (
                  <div className="space-y-1">
                    <div className="flex justify-between">
                      <label className="text-[9px] text-gray-500">Opacity</label>
                      <span className="text-[9px] text-gray-400">{selectedShape.fillOpacity}%</span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={selectedShape.fillOpacity}
                      onChange={(e) =>
                        updateShape(selectedShape.id, { fillOpacity: Number(e.target.value) })
                      }
                      className="w-full h-1 bg-gray-700 rounded-lg appearance-none cursor-pointer"
                    />
                  </div>
                )}
                <div className="space-y-1">
                  <div className="flex justify-between">
                    <label className="text-[9px] text-gray-500">Stroke Width</label>
                    <span className="text-[9px] text-gray-400">{selectedShape.strokeWidth}px</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="24"
                    value={selectedShape.strokeWidth}
                    onChange={(e) =>
                      updateShape(selectedShape.id, { strokeWidth: Number(e.target.value) })
                    }
                    className="w-full h-1 bg-gray-700 rounded-lg appearance-none cursor-pointer"
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      ) : shapes.length > 0 ? (
        <p className="text-[10px] text-gray-500 text-center py-3">
          Select a graphic above or click one on the canvas to edit colors &amp; bindings.
        </p>
      ) : null}
    </div>
  )
}
