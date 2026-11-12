/* eslint-disable @typescript-eslint/no-explicit-any */
import { createUsePuck, type Config } from '@puckeditor/core'
import { useGetPuck } from '@puckeditor/core'
import { ArrowDown, ArrowUp, ChevronRight, ChevronsDownUp, ChevronsUpDown, Copy, Eye, EyeOff, Group, Lock, Pencil, Snowflake, Trash2, Unlock } from 'lucide-react'
import { toast } from 'sonner'
import { groupItems } from './tree'
import { useEffect, useMemo, useState } from 'react'
import { useEditorEnv } from './context'
import { cn } from '@/lib/utils'
import { slotNames, type PuckItem } from '@/shared/render'

const usePuck = createUsePuck()

type Node = { item: PuckItem; children: { slot: string; items: Node[] }[] }

function build(config: Config, items: PuckItem[]): Node[] {
  return (items || []).map((item) => ({
    item,
    children: slotNames(config, item.type).map((slot) => ({ slot, items: build(config, item.props?.[slot] || []) })),
  }))
}

function labelOf(config: Config, item: PuckItem): string {
  if (item.props?._label) return item.props._label
  const base = (config.components as any)[item.type]?.label || item.type
  const raw = item.props?.title || item.props?.text || item.props?.label || item.props?.logoText || item.props?.brand
  const text = typeof raw === 'string' ? raw.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim() : ''
  return text ? `${base} · ${text.slice(0, 28)}` : base
}

export function LayersPanel() {
  const config = usePuck((s) => s.config)
  const content = usePuck((s) => s.appState.data.content) as PuckItem[]
  const selectedId = usePuck((s) => (s.selectedItem as any)?.props?.id as string | undefined)
  const dispatch = usePuck((s) => s.dispatch)
  const getSelectorForId = usePuck((s) => s.getSelectorForId)
  const getItemById = usePuck((s) => s.getItemById)
  const tree = useMemo(() => build(config, content), [config, content])
  const { collapsed, toggleCollapsed } = useEditorEnv()
  // Tree rows the user folded in this panel (separate from collapsing on the canvas).
  const [closed, setClosed] = useState<Set<string>>(new Set())
  const parents = useMemo(() => {
    const ids: string[] = []
    const walk = (nodes: Node[]) => nodes.forEach((n) => n.children.some((c) => c.items.length) && (ids.push(n.item.props.id), n.children.forEach((c) => walk(c.items))))
    walk(tree)
    return ids
  }, [tree])
  // Reveal the selected component: unfold its ancestors.
  useEffect(() => {
    if (!selectedId) return
    const path: string[] = []
    const find = (nodes: Node[], trail: string[]): boolean => nodes.some((n) => (n.item.props.id === selectedId ? (path.push(...trail), true) : n.children.some((c) => find(c.items, [...trail, n.item.props.id]))))
    find(tree, [])
    if (path.some((id) => closed.has(id))) setClosed((prev) => new Set([...prev].filter((id) => !path.includes(id))))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId])
  // Shift/⌘-click builds a multi-selection that can be grouped.
  const [multi, setMulti] = useState<string[]>([])
  const getPuck = useGetPuck()
  const pick = (id: string, additive: boolean) => {
    if (!additive) return setMulti([]), select(id)
    setMulti((prev) => {
      const base = prev.length ? prev : selectedId && selectedId !== id ? [selectedId] : []
      return base.includes(id) ? base.filter((x) => x !== id) : [...base, id]
    })
  }
  const groupMulti = () => {
    const puck = getPuck()
    const out = groupItems(puck.config, puck.appState.data, multi)
    if ('error' in out) return toast.message(out.error)
    puck.dispatch({ type: 'setData', data: out.data })
    setMulti([])
    setTimeout(() => select(out.groupId), 50)
  }
  const toggleOpen = (id: string) => setClosed((prev) => (prev.has(id) ? new Set([...prev].filter((x) => x !== id)) : new Set([...prev, id])))

  const select = (id: string) => {
    const sel = getSelectorForId(id)
    if (sel) dispatch({ type: 'setUi', ui: { itemSelector: sel } })
  }
  const patch = (id: string, props: Record<string, unknown>) => {
    const sel = getSelectorForId(id)
    const item = getItemById(id)
    if (!sel || !item) return
    dispatch({ type: 'replace', destinationIndex: sel.index, destinationZone: sel.zone, data: { ...item, props: { ...item.props, ...props } } as any })
  }
  const act = (id: string, kind: 'up' | 'down' | 'dup' | 'del') => {
    const sel = getSelectorForId(id)
    if (!sel) return
    if (kind === 'dup') dispatch({ type: 'duplicate', sourceIndex: sel.index, sourceZone: sel.zone })
    if (kind === 'del') dispatch({ type: 'remove', index: sel.index, zone: sel.zone })
    if (kind === 'up' && sel.index > 0) dispatch({ type: 'reorder', sourceIndex: sel.index, destinationIndex: sel.index - 1, destinationZone: sel.zone })
    if (kind === 'down') dispatch({ type: 'reorder', sourceIndex: sel.index, destinationIndex: sel.index + 1, destinationZone: sel.zone })
  }
  if (!tree.length) return <p className="p-4 text-[12px] text-muted">The page is empty. Drag components from the Add panel onto the canvas.</p>
  return (
    <div className="py-2" role="tree" aria-label="Page layers">
      <div className="flex items-center gap-1 px-3 pb-1">
        <span className="flex-1 text-[11px] font-medium uppercase tracking-wide text-subtle">Page</span>
        <IconBtn label="Expand all layers" onClick={() => setClosed(new Set())} icon={<ChevronsUpDown />} />
        <IconBtn label="Collapse all layers" onClick={() => setClosed(new Set(parents))} icon={<ChevronsDownUp />} />
      </div>
      {multi.length > 0 && (
        <div className="mx-3 mb-1.5 flex items-center gap-2 rounded-md border border-primary/40 bg-primary/10 px-2 py-1 text-[11px]">
          <span className="flex-1">{multi.length} selected</span>
          <button type="button" disabled={multi.length < 2} onClick={groupMulti} className="flex items-center gap-1 rounded bg-primary px-2 py-0.5 text-white disabled:opacity-40 cursor-pointer">
            <Group className="h-3 w-3" /> Group
          </button>
          <button type="button" onClick={() => setMulti([])} className="text-muted hover:text-foreground cursor-pointer">
            Clear
          </button>
        </div>
      )}
      {multi.length === 0 && <p className="px-3 pb-1 text-[10px] text-subtle">Shift-click layers to select several, then group them.</p>}
      {collapsed.size > 0 && (
        <button type="button" onClick={() => [...collapsed].forEach((id) => toggleCollapsed(id, false))} className="mx-3 mb-1 w-[calc(100%-24px)] rounded-md border border-dashed border-border py-1 text-[11px] text-muted hover:text-foreground cursor-pointer">
          Expand {collapsed.size} collapsed on canvas
        </button>
      )}
      {tree.map((n, i) => (
        <LayerRow key={n.item.props.id} node={n} depth={0} index={i} count={tree.length} config={config} selectedId={selectedId} onSelect={pick} multi={multi} onPatch={patch} onAct={act} closed={closed} onToggleOpen={toggleOpen} canvasCollapsed={collapsed} onToggleCanvas={toggleCollapsed} />
      ))}
    </div>
  )
}

function LayerRow(props: {
  node: Node
  depth: number
  index: number
  count: number
  config: Config
  selectedId?: string
  onSelect: (id: string, additive: boolean) => void
  multi: string[]
  onPatch: (id: string, p: Record<string, unknown>) => void
  onAct: (id: string, k: 'up' | 'down' | 'dup' | 'del') => void
  closed: Set<string>
  onToggleOpen: (id: string) => void
  canvasCollapsed: Set<string>
  onToggleCanvas: (id: string) => void
}) {
  const { node, depth, config, selectedId, onSelect, onPatch, onAct } = props
  const { item } = node
  const id = item.props.id as string
  const open = !props.closed.has(id)
  const [renaming, setRenaming] = useState(false)
  const hasKids = node.children.some((c) => c.items.length)
  const container = node.children.length > 0
  const onCanvasCollapsed = props.canvasCollapsed.has(id)
  const locked = !!item.props._locked
  const hidden = !!item.props._hidden
  return (
    <div role="treeitem" aria-expanded={hasKids ? open : undefined} aria-selected={selectedId === id}>
      <div
        className={cn('group flex h-7 items-center gap-1 pr-1 text-[12px] cursor-pointer', props.multi.includes(id) ? 'bg-primary/25 text-foreground ring-1 ring-inset ring-primary/50' : selectedId === id ? 'bg-primary/15 text-foreground' : 'text-muted hover:bg-panel-2 hover:text-foreground', hidden && 'opacity-50')}
        style={{ paddingLeft: 8 + depth * 14 }}
        onClick={(e) => onSelect(id, e.shiftKey || e.metaKey || e.ctrlKey)}
      >
        <button type="button" className={cn('flex h-4 w-4 items-center justify-center', !hasKids && 'invisible')} onClick={(e) => (e.stopPropagation(), props.onToggleOpen(id))} aria-label={open ? 'Collapse' : 'Expand'}>
          <ChevronRight className={cn('h-3 w-3 transition-transform', open && 'rotate-90')} />
        </button>
        {renaming ? (
          <input
            autoFocus
            className="h-5 flex-1 rounded border border-primary bg-panel-2 px-1 text-[12px] text-foreground outline-none"
            defaultValue={item.props._label || ''}
            placeholder={labelOf(config, { ...item, props: { ...item.props, _label: '' } })}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
              if (e.key === 'Escape') setRenaming(false)
            }}
            onBlur={(e) => {
              onPatch(id, { _label: e.target.value.trim() || undefined })
              setRenaming(false)
            }}
          />
        ) : (
          <span className="flex-1 truncate" onDoubleClick={() => setRenaming(true)}>
            {labelOf(config, item)}
          </span>
        )}
        {item.props._frozen && <Snowflake className="h-3 w-3 text-sky-400" aria-label="On every page" />}
        {locked && <Lock className="h-3 w-3 text-warning" />}
        {onCanvasCollapsed && (
          <span onClick={(e) => e.stopPropagation()} className="group-hover:hidden">
            <IconBtn label="Expand on canvas" onClick={() => props.onToggleCanvas(id)} icon={<ChevronsUpDown className="text-primary" />} />
          </span>
        )}
        <span className="hidden items-center gap-0.5 group-hover:flex" onClick={(e) => e.stopPropagation()}>
          {container && <IconBtn label={onCanvasCollapsed ? 'Expand on canvas' : 'Collapse on canvas (editor only)'} onClick={() => props.onToggleCanvas(id)} icon={onCanvasCollapsed ? <ChevronsUpDown /> : <ChevronsDownUp />} />}
          <IconBtn label="Rename" onClick={() => setRenaming(true)} icon={<Pencil />} />
          <IconBtn label={hidden ? 'Show' : 'Hide on published site'} onClick={() => onPatch(id, { _hidden: !hidden || undefined })} icon={hidden ? <EyeOff /> : <Eye />} />
          <IconBtn label={locked ? 'Unlock' : 'Lock'} onClick={() => onPatch(id, { _locked: !locked || undefined })} icon={locked ? <Unlock /> : <Lock />} />
          <IconBtn label="Move up" disabled={locked || props.index === 0} onClick={() => onAct(id, 'up')} icon={<ArrowUp />} />
          <IconBtn label="Move down" disabled={locked || props.index >= props.count - 1} onClick={() => onAct(id, 'down')} icon={<ArrowDown />} />
          <IconBtn label="Duplicate" onClick={() => onAct(id, 'dup')} icon={<Copy />} />
          <IconBtn label="Delete" disabled={locked} onClick={() => onAct(id, 'del')} icon={<Trash2 />} />
        </span>
      </div>
      {open &&
        node.children.map((c) =>
          c.items.length ? (
            <div key={c.slot}>
              {node.children.length > 1 && (
                <div className="text-[10px] uppercase tracking-wide text-subtle" style={{ paddingLeft: 30 + depth * 14 }}>
                  {c.slot.replace(/^col/, 'Column ')}
                </div>
              )}
              {c.items.map((child, i) => (
                <LayerRow key={child.item.props.id} {...props} node={child} depth={depth + 1} index={i} count={c.items.length} />
              ))}
            </div>
          ) : null,
        )}
    </div>
  )
}

function IconBtn({ label, onClick, icon, disabled }: { label: string; onClick: () => void; icon: React.ReactNode; disabled?: boolean }) {
  return (
    <button type="button" title={label} aria-label={label} disabled={disabled} onClick={onClick} className="flex h-5 w-5 items-center justify-center rounded text-muted hover:bg-elevated hover:text-foreground disabled:opacity-30 [&_svg]:h-3 [&_svg]:w-3 cursor-pointer">
      {icon}
    </button>
  )
}
