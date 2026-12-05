"use client"

import React, { useCallback, useMemo, useState } from 'react'
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  Folder,
  FolderOpen,
  Group,
  Lock,
  Pencil,
  Trash2,
  Ungroup,
  Unlock,
} from 'lucide-react'
import { toast } from 'sonner'
import { useFormatBuilder } from '../format-builder-context'
import {
  ZONE_COLORS,
  getSelectionGroupMeta,
  getZoneLabel,
  getZoneZIndex,
  type ZoneLayerAction,
} from '../format-builder-utils'
import { LayerOrderMenu } from '../zone-floating-toolbar'
import { getShapeLayer, useDecorationStore, type DecorationShape } from '@/lib/stores/decoration-store'
import type { FormatGroup, FormatZone } from '@/lib/format-types'

interface LayerItemDescriptor {
  id: string
  kind: 'zone' | 'shape'
  label: string
  typeBadge: string
  groupId?: string
  locked: boolean
  visible: boolean
  isBackground: boolean
  accentColor: string
  sortScore: number
}

type DisplayEntry =
  | { kind: 'group'; group: FormatGroup; members: LayerItemDescriptor[]; locked: boolean; visible: boolean; isSelected: boolean }
  | { kind: 'item'; item: LayerItemDescriptor; isSelected: boolean }

function getGraphicItemLabel(shape: DecorationShape): string {
  const base = shape.type.replace(/-/g, ' ')
  if (shape.text?.trim()) {
    const snippet = shape.text.trim().slice(0, 18)
    return `${base}: ${snippet}${shape.text.trim().length > 18 ? '…' : ''}`
  }
  return base
}

interface LayerRowProps {
  id: string
  itemKind: 'zone' | 'shape'
  label: string
  typeBadge: string
  locked: boolean
  visible: boolean
  isBackground: boolean
  isSelected: boolean
  accentColor: string
  indented: boolean
  onSelect: (id: string, kind: 'zone' | 'shape', e: React.MouseEvent) => void
  onToggleVisible: (id: string, kind: 'zone' | 'shape') => void
  onToggleLock: (id: string, kind: 'zone' | 'shape') => void
  onDuplicate: (id: string, kind: 'zone' | 'shape') => void
  onDelete: (id: string, kind: 'zone' | 'shape') => void
  onReorder: (id: string, kind: 'zone' | 'shape', action: ZoneLayerAction) => void
}

const LayerMemberRow = React.memo(function LayerMemberRow({
  id,
  itemKind,
  label,
  typeBadge,
  locked,
  visible,
  isBackground,
  isSelected,
  accentColor,
  indented,
  onSelect,
  onToggleVisible,
  onToggleLock,
  onDuplicate,
  onDelete,
  onReorder,
}: LayerRowProps) {
  return (
    <div
      onClick={(e) => onSelect(id, itemKind, e)}
      className={`group flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] cursor-pointer transition-colors ${
        indented ? 'ml-4' : ''
      } ${
        isSelected
          ? 'bg-orange-500/15 border-orange-500/50 text-white'
          : 'bg-gray-950/60 border-gray-800/80 text-gray-300 hover:bg-gray-800/60 hover:border-gray-700'
      } ${!visible ? 'opacity-50' : ''}`}
    >
      <span
        className="w-2 h-2 rounded-full shrink-0"
        style={{ backgroundColor: accentColor }}
      />
      <span className="truncate flex-1 font-medium capitalize" title={label}>
        {label}
      </span>
      <span className="text-[9px] uppercase tracking-wide px-1 py-px rounded bg-gray-900 border border-gray-800 text-gray-400 shrink-0">
        {typeBadge}
      </span>

      <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          onClick={() => onToggleVisible(id, itemKind)}
          className={`h-5 w-5 flex items-center justify-center rounded hover:bg-gray-700/70 transition-colors ${
            visible ? 'text-gray-400 hover:text-white' : 'text-gray-500 hover:text-gray-200'
          }`}
          title={visible ? 'Hide' : 'Show'}
        >
          {visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
        </button>

        <button
          type="button"
          onClick={() => onToggleLock(id, itemKind)}
          className={`h-5 w-5 flex items-center justify-center rounded hover:bg-gray-700/70 transition-colors ${
            locked ? 'text-amber-400 bg-amber-500/15' : 'text-gray-400 hover:text-white'
          }`}
          title={locked ? 'Unlock' : 'Lock'}
        >
          {locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
        </button>

        {!isBackground && (
          <>
            <LayerOrderMenu onAction={(action) => onReorder(id, itemKind, action)} />

            <button
              type="button"
              onClick={() => onDuplicate(id, itemKind)}
              className="h-5 w-5 flex items-center justify-center rounded text-gray-400 hover:text-white hover:bg-gray-700/70 transition-colors"
              title="Duplicate"
            >
              <Copy className="w-3 h-3" />
            </button>

            <button
              type="button"
              onClick={() => onDelete(id, itemKind)}
              className={`h-5 w-5 flex items-center justify-center rounded transition-colors ${
                locked
                  ? 'text-gray-600 cursor-not-allowed'
                  : 'text-gray-400 hover:text-red-400 hover:bg-red-500/15'
              }`}
              title={locked ? 'Unlock before deleting' : 'Delete'}
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </>
        )}
      </div>
    </div>
  )
})

/**
 * Photoshop-style Selection & Layers panel for Custom Format Builder.
 * Shows stacked Content Zones, Decoration Graphics, collapsible persistent Groups, and Background.
 */
export function SelectionPanel() {
  const {
    skeleton,
    selectedZoneId,
    selectedZoneIds,
    setSelectedZoneId,
    toggleZoneSelection,
    clearZoneMultiSelect,
    activeGroupId,
    suppressNextZoneClearRef,
    duplicateZone,
    deleteZone,
    toggleZoneLock,
    toggleZoneVisibility,
    reorderZoneLayer,
    createGroupFromSelection,
    ungroupById,
    ungroupSelection,
    selectGroup,
    renameGroup,
    toggleGroupLock,
    toggleGroupVisibility,
    reorderGroupLayer,
    duplicateGroup,
    deleteGroup,
  } = useFormatBuilder()

  const shapes = useDecorationStore(s => s.shapes)
  const selectedShapeId = useDecorationStore(s => s.selectedShapeId)
  const selectedShapeIds = useDecorationStore(s => s.selectedShapeIds)
  const setSelectedShapeId = useDecorationStore(s => s.setSelectedShapeId)
  const toggleShapeSelection = useDecorationStore(s => s.toggleShapeSelection)
  const clearMultiSelect = useDecorationStore(s => s.clearMultiSelect)
  const updateShape = useDecorationStore(s => s.updateShape)
  const toggleLock = useDecorationStore(s => s.toggleLock)
  const duplicateShape = useDecorationStore(s => s.duplicateShape)
  const removeShape = useDecorationStore(s => s.removeShape)
  const bringToFront = useDecorationStore(s => s.bringToFront)
  const bringForward = useDecorationStore(s => s.bringForward)
  const sendBackward = useDecorationStore(s => s.sendBackward)
  const sendToBack = useDecorationStore(s => s.sendToBack)

  // Local ephemeral UI state — toggling folders never triggers undo snapshots or draft serialization
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => new Set())
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null)
  const [draftGroupName, setDraftGroupName] = useState('')

  const selectedZoneSet = useMemo(() => {
    const set = new Set(selectedZoneIds)
    if (selectedZoneId) set.add(selectedZoneId)
    return set
  }, [selectedZoneId, selectedZoneIds])

  const selectedShapeSet = useMemo(() => {
    const set = new Set(selectedShapeIds)
    if (selectedShapeId) set.add(selectedShapeId)
    return set
  }, [selectedShapeId, selectedShapeIds])

  const { entries, backgroundZone, totalSelectedCount, canGroupSelection, isSelectionGrouped } = useMemo(() => {
    const groups = skeleton.groups || []
    const groupMap = new Map<string, FormatGroup>(groups.map(g => [g.id, g]))
    const bgZone = skeleton.zones.find(z => z.type === 'background') || null
    const allItems: LayerItemDescriptor[] = []

    skeleton.zones.forEach((z, idx) => {
      if (z.type === 'background') return
      const band = getZoneZIndex(z)
      allItems.push({
        id: z.id,
        kind: 'zone',
        label: getZoneLabel(z),
        typeBadge: z.type,
        groupId: z.groupId && groupMap.has(z.groupId) ? z.groupId : undefined,
        locked: Boolean(z.locked),
        visible: z.visible !== false,
        isBackground: false,
        accentColor: ZONE_COLORS[z.type]?.accent || '#94a3b8',
        sortScore: band * 10000 + idx,
      })
    })

    shapes.forEach((s, idx) => {
      const layer = getShapeLayer(s)
      const band = layer === 'front' ? 20 : 1
      allItems.push({
        id: s.id,
        kind: 'shape',
        label: getGraphicItemLabel(s),
        typeBadge: 'gfx',
        groupId: s.groupId && groupMap.has(s.groupId) ? s.groupId : undefined,
        locked: Boolean(s.locked),
        visible: s.visible !== false,
        isBackground: false,
        accentColor: '#818cf8',
        sortScore: band * 10000 + (s.zIndex || idx),
      })
    })

    allItems.sort((a, b) => b.sortScore - a.sortScore)

    const membersByGroup = new Map<string, LayerItemDescriptor[]>()
    for (const item of allItems) {
      if (!item.groupId) continue
      const bucket = membersByGroup.get(item.groupId)
      if (bucket) bucket.push(item)
      else membersByGroup.set(item.groupId, [item])
    }

    const emittedGroups = new Set<string>()
    const displayEntries: DisplayEntry[] = []

    for (const item of allItems) {
      if (item.groupId) {
        if (emittedGroups.has(item.groupId)) continue
        emittedGroups.add(item.groupId)
        const group = groupMap.get(item.groupId)!
        const members = membersByGroup.get(item.groupId) || []
        const groupLocked = group.locked !== undefined ? Boolean(group.locked) : members.some(m => m.locked)
        const groupVisible = group.visible !== undefined ? group.visible !== false : members.some(m => m.visible)
        displayEntries.push({
          kind: 'group',
          group,
          members,
          locked: groupLocked,
          visible: groupVisible,
          isSelected: activeGroupId === group.id,
        })
      } else {
        const isSel = item.kind === 'zone' ? selectedZoneSet.has(item.id) : selectedShapeSet.has(item.id)
        displayEntries.push({ kind: 'item', item, isSelected: isSel })
      }
    }

    const { totalCount, canGroup, isGrouped } = getSelectionGroupMeta({
      zones: skeleton.zones,
      shapes,
      selectedZoneIds: selectedZoneSet,
      selectedShapeIds: selectedShapeSet,
      activeGroupId,
    })

    return {
      entries: displayEntries,
      backgroundZone: bgZone,
      totalSelectedCount: totalCount,
      canGroupSelection: canGroup,
      isSelectionGrouped: isGrouped,
    }
  }, [skeleton.zones, skeleton.groups, shapes, activeGroupId, selectedZoneSet, selectedShapeSet])

  const handleSelectItem = useCallback((id: string, kind: 'zone' | 'shape', e: React.MouseEvent) => {
    const isAdditive = e.shiftKey || e.ctrlKey || e.metaKey
    if (kind === 'zone') {
      if (isAdditive) {
        toggleZoneSelection(id)
      } else {
        clearMultiSelect()
        setSelectedShapeId(null)
        setSelectedZoneId(id)
      }
    } else {
      if (isAdditive) {
        const curCount = selectedShapeSet.size
        const nextHas = selectedShapeSet.has(id)
        const nextCount = nextHas ? curCount - 1 : curCount + 1
        suppressNextZoneClearRef.current = nextCount > 0 || selectedZoneSet.size > 0
        toggleShapeSelection(id)
      } else {
        clearZoneMultiSelect()
        setSelectedShapeId(id)
      }
    }
  }, [
    toggleZoneSelection, clearMultiSelect, setSelectedShapeId, setSelectedZoneId,
    selectedShapeSet, selectedZoneSet.size, suppressNextZoneClearRef, toggleShapeSelection, clearZoneMultiSelect,
  ])

  const handleToggleVisible = useCallback((id: string, kind: 'zone' | 'shape') => {
    if (kind === 'zone') {
      toggleZoneVisibility(id)
    } else {
      const s = useDecorationStore.getState().shapes.find(item => item.id === id)
      if (s) updateShape(id, { visible: s.visible === false })
    }
  }, [toggleZoneVisibility, updateShape])

  const handleToggleLock = useCallback((id: string, kind: 'zone' | 'shape') => {
    if (kind === 'zone') {
      toggleZoneLock(id)
    } else {
      toggleLock(id)
    }
  }, [toggleZoneLock, toggleLock])

  const handleDuplicate = useCallback((id: string, kind: 'zone' | 'shape') => {
    if (kind === 'zone') {
      clearMultiSelect()
      setSelectedShapeId(null)
      duplicateZone(id)
    } else {
      clearZoneMultiSelect()
      duplicateShape(id)
    }
  }, [clearMultiSelect, setSelectedShapeId, duplicateZone, clearZoneMultiSelect, duplicateShape])

  const handleDelete = useCallback((id: string, kind: 'zone' | 'shape') => {
    if (kind === 'zone') {
      const z = skeleton.zones.find(item => item.id === id)
      if (z?.locked) {
        toast.info('Object is locked — unlock before deleting')
        return
      }
      deleteZone(id)
    } else {
      const s = useDecorationStore.getState().shapes.find(item => item.id === id)
      if (s?.locked) {
        toast.info('Object is locked — unlock before deleting')
        return
      }
      removeShape(id)
    }
  }, [skeleton.zones, deleteZone, removeShape])

  const handleReorder = useCallback((id: string, kind: 'zone' | 'shape', action: ZoneLayerAction) => {
    if (kind === 'zone') {
      reorderZoneLayer(id, action)
    } else {
      if (action === 'front') bringToFront(id)
      else if (action === 'forward') bringForward(id)
      else if (action === 'backward') sendBackward(id)
      else sendToBack(id)
    }
  }, [reorderZoneLayer, bringToFront, bringForward, sendBackward, sendToBack])

  const toggleCollapse = (groupId: string) => {
    setCollapsedIds(prev => {
      const next = new Set(prev)
      if (next.has(groupId)) next.delete(groupId)
      else next.add(groupId)
      return next
    })
  }

  const startRename = (group: FormatGroup, e: React.MouseEvent) => {
    e.stopPropagation()
    setEditingGroupId(group.id)
    setDraftGroupName(group.name)
  }

  const commitRename = (groupId: string) => {
    if (draftGroupName.trim()) {
      renameGroup(groupId, draftGroupName)
    }
    setEditingGroupId(null)
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      {/* Top Selection Action Bar */}
      <div className="shrink-0 px-3 py-2 border-b border-gray-800/90 bg-gray-900/70 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
            Layers ({entries.length + (backgroundZone ? 1 : 0)})
          </span>
          {totalSelectedCount > 0 && (
            <span className="text-[9px] px-1.5 py-px rounded bg-orange-500/20 border border-orange-500/40 text-orange-300 font-semibold">
              {totalSelectedCount} sel
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {canGroupSelection && (
            <button
              type="button"
              onClick={() => {
                const gid = createGroupFromSelection()
                if (gid) toast.success('Grouped items')
              }}
              className="h-6 px-2 rounded bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 text-sky-300 text-[10px] font-semibold inline-flex items-center gap-1 transition-colors"
              title="Group selected items (Ctrl+G)"
            >
              <Group className="w-3 h-3" />
              Group
            </button>
          )}
          {isSelectionGrouped && (
            <button
              type="button"
              onClick={ungroupSelection}
              className="h-6 px-2 rounded bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-300 text-[10px] font-semibold inline-flex items-center gap-1 transition-colors"
              title="Ungroup (Ctrl+Shift+G)"
            >
              <Ungroup className="w-3 h-3" />
              Ungroup
            </button>
          )}
          {totalSelectedCount > 1 && (
            <button
              type="button"
              onClick={() => {
                clearZoneMultiSelect()
                clearMultiSelect()
              }}
              className="text-[10px] text-gray-400 hover:text-white underline px-1"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Layer Tree List */}
      <div className="flex-1 min-h-0 overflow-y-auto px-2.5 py-2 space-y-1">
        {entries.length === 0 && !backgroundZone ? (
          <div className="text-[10px] text-gray-500 text-center py-6 px-2 space-y-1">
            <p>No objects on canvas yet.</p>
            <p className="text-gray-600">Add zones or graphics above, then Shift+Click items here or on the canvas to group them.</p>
          </div>
        ) : (
          <>
            {entries.map((entry) => {
              if (entry.kind === 'item') {
                const { item, isSelected } = entry
                return (
                  <LayerMemberRow
                    key={`${item.kind}-${item.id}`}
                    id={item.id}
                    itemKind={item.kind}
                    label={item.label}
                    typeBadge={item.typeBadge}
                    locked={item.locked}
                    visible={item.visible}
                    isBackground={false}
                    isSelected={isSelected}
                    accentColor={item.accentColor}
                    indented={false}
                    onSelect={handleSelectItem}
                    onToggleVisible={handleToggleVisible}
                    onToggleLock={handleToggleLock}
                    onDuplicate={handleDuplicate}
                    onDelete={handleDelete}
                    onReorder={handleReorder}
                  />
                )
              }

              const { group, members, locked, visible, isSelected } = entry
              const isCollapsed = collapsedIds.has(group.id)
              const isRenaming = editingGroupId === group.id

              return (
                <div key={`grp-${group.id}`} className="space-y-1">
                  {/* Photoshop Group Folder Row */}
                  <div
                    onClick={() => selectGroup(group.id)}
                    className={`flex items-center gap-1 rounded-md border px-1.5 py-1 text-[11px] cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-orange-500/20 border-orange-500/60 text-white'
                        : 'bg-gray-900/90 border-gray-700/80 text-gray-200 hover:bg-gray-800/80'
                    } ${!visible ? 'opacity-50' : ''}`}
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        toggleCollapse(group.id)
                      }}
                      className="h-5 w-4 flex items-center justify-center rounded text-gray-400 hover:text-white shrink-0"
                      title={isCollapsed ? 'Expand group' : 'Collapse group'}
                    >
                      {isCollapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>

                    {isCollapsed ? (
                      <Folder className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    ) : (
                      <FolderOpen className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    )}

                    {isRenaming ? (
                      <div className="flex items-center gap-1 flex-1 min-w-0" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="text"
                          value={draftGroupName}
                          autoFocus
                          onChange={(e) => setDraftGroupName(e.target.value)}
                          onBlur={() => commitRename(group.id)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') commitRename(group.id)
                            else if (e.key === 'Escape') setEditingGroupId(null)
                          }}
                          className="flex-1 min-w-0 h-5 px-1 text-[11px] bg-gray-950 border border-orange-500/50 rounded text-white focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => commitRename(group.id)}
                          className="h-5 w-5 flex items-center justify-center rounded bg-orange-500/20 text-orange-300"
                        >
                          <Check className="w-3 h-3" />
                        </button>
                      </div>
                    ) : (
                      <span
                        onDoubleClick={(e) => startRename(group, e)}
                        className="flex-1 truncate font-semibold"
                        title={`${group.name} (double-click to rename)`}
                      >
                        {group.name}
                      </span>
                    )}

                    <span className="text-[9px] px-1 rounded bg-gray-950 border border-gray-800 text-gray-400 shrink-0">
                      {members.length}
                    </span>

                    <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                      {!isRenaming && (
                        <button
                          type="button"
                          onClick={(e) => startRename(group, e)}
                          className="h-5 w-5 flex items-center justify-center rounded text-gray-400 hover:text-white hover:bg-gray-700/70 transition-colors"
                          title="Rename group"
                        >
                          <Pencil className="w-2.5 h-2.5" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => toggleGroupVisibility(group.id)}
                        className={`h-5 w-5 flex items-center justify-center rounded hover:bg-gray-700/70 transition-colors ${
                          visible ? 'text-gray-400 hover:text-white' : 'text-gray-500'
                        }`}
                        title={visible ? 'Hide group' : 'Show group'}
                      >
                        {visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleGroupLock(group.id)}
                        className={`h-5 w-5 flex items-center justify-center rounded hover:bg-gray-700/70 transition-colors ${
                          locked ? 'text-amber-400 bg-amber-500/15' : 'text-gray-400 hover:text-white'
                        }`}
                        title={locked ? 'Unlock group' : 'Lock group'}
                      >
                        {locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                      </button>

                      <LayerOrderMenu
                        label="Group Order"
                        title="Group Order"
                        onAction={(action) => reorderGroupLayer(group.id, action)}
                      />

                      <button
                        type="button"
                        onClick={() => duplicateGroup(group.id)}
                        className="h-5 w-5 flex items-center justify-center rounded text-gray-400 hover:text-white hover:bg-gray-700/70 transition-colors"
                        title="Duplicate group"
                      >
                        <Copy className="w-3 h-3" />
                      </button>

                      <button
                        type="button"
                        onClick={() => ungroupById(group.id)}
                        className="h-5 w-5 flex items-center justify-center rounded text-amber-300 hover:text-amber-200 hover:bg-amber-500/20 transition-colors"
                        title="Ungroup"
                      >
                        <Ungroup className="w-3 h-3" />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          if (locked || members.some(m => m.locked)) {
                            toast.info('Group has locked items — unlock before deleting')
                            return
                          }
                          deleteGroup(group.id)
                        }}
                        className={`h-5 w-5 flex items-center justify-center rounded transition-colors ${
                          locked || members.some(m => m.locked)
                            ? 'text-gray-600 cursor-not-allowed'
                            : 'text-gray-400 hover:text-red-400 hover:bg-red-500/15'
                        }`}
                        title={locked ? 'Unlock before deleting' : 'Delete group & members'}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  {/* Child Members under Expanded Folder */}
                  {!isCollapsed && (
                    <div className="space-y-1 border-l border-gray-800 ml-2.5 pl-1">
                      {members.map((member) => {
                        const childSelected =
                          !isSelected &&
                          (member.kind === 'zone'
                            ? selectedZoneSet.has(member.id)
                            : selectedShapeSet.has(member.id))
                        return (
                          <LayerMemberRow
                            key={`${member.kind}-${member.id}`}
                            id={member.id}
                            itemKind={member.kind}
                            label={member.label}
                            typeBadge={member.typeBadge}
                            locked={member.locked}
                            visible={member.visible}
                            isBackground={false}
                            isSelected={childSelected}
                            accentColor={member.accentColor}
                            indented={false}
                            onSelect={handleSelectItem}
                            onToggleVisible={handleToggleVisible}
                            onToggleLock={handleToggleLock}
                            onDuplicate={handleDuplicate}
                            onDelete={handleDelete}
                            onReorder={handleReorder}
                          />
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            })}

            {/* Pinned Background Layer */}
            {backgroundZone && (
              <div className="pt-1 border-t border-gray-800/70">
                <LayerMemberRow
                  id={backgroundZone.id}
                  itemKind="zone"
                  label={getZoneLabel(backgroundZone)}
                  typeBadge="bg"
                  locked={Boolean(backgroundZone.locked)}
                  visible={backgroundZone.visible !== false}
                  isBackground={true}
                  isSelected={selectedZoneSet.has(backgroundZone.id)}
                  accentColor={ZONE_COLORS.background?.accent || '#475569'}
                  indented={false}
                  onSelect={handleSelectItem}
                  onToggleVisible={handleToggleVisible}
                  onToggleLock={handleToggleLock}
                  onDuplicate={handleDuplicate}
                  onDelete={handleDelete}
                  onReorder={handleReorder}
                />
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
