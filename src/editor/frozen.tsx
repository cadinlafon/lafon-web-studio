/* eslint-disable @typescript-eslint/no-explicit-any */
import { createUsePuck, useGetPuck, type Data, type PuckAction } from '@puckeditor/core'
import { Snowflake, Trash2 } from 'lucide-react'
import { createContext, useCallback, useContext, useEffect, useRef, type MutableRefObject } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { confirm } from '@/components/ui/dialog'
import { cn, errorMessage } from '@/lib/utils'
import { createFrozen, deleteFrozen, getPage, savePageContent, updateFrozen } from '@/services/websites'
import { parseContent } from '@/shared/render'
import { FROZEN_PROP, splitFrozen, type FrozenItem } from '@/shared/frozen'
import type { PuckItem } from '@/shared/render'
import type { Page, Website } from '@/shared/types'

const usePuck = createUsePuck()
export const ROOT_ZONE = 'root:default-zone'

type FrozenEnv = {
  site: Website | null
  pageId: string
  pages: Page[]
  uid: string
  list: FrozenItem[]
  readOnly: boolean
  /** Last item JSON written for each frozen id (so unchanged items are not re-saved). */
  synced: MutableRefObject<Map<string, string>>
  /** Frozen ids whose removal from the canvas must not be treated as "hide on this page". */
  quiet: MutableRefObject<Set<string>>
}
export const FrozenContext = createContext<FrozenEnv | null>(null)
export const useFrozen = () => useContext(FrozenContext)

const itemJson = (item: PuckItem) => {
  const { [FROZEN_PROP]: _, ...props } = item.props || {}
  return JSON.stringify({ ...item, props })
}

/** Keeps frozen items in sync: edits on the canvas are written to `frozenItems`, removals hide them on this page. */
export function useFrozenSync(opts: { site: Website | null; pageId: string; uid: string; list: FrozenItem[]; readOnly: boolean; onPage: (data: Data) => void }) {
  const listRef = useRef(opts.list)
  listRef.current = opts.list
  const synced = useRef<Map<string, string> | null>(null)
  if (!synced.current) {
    synced.current = new Map()
    for (const f of opts.list) {
      try {
        synced.current.set(f.id, JSON.stringify(JSON.parse(f.itemJson)))
      } catch {
        /* corrupt item: rewritten on the next edit */
      }
    }
  }
  const quiet = useRef(new Set<string>())
  const timers = useRef(new Map<string, { t: ReturnType<typeof setTimeout>; run: () => void }>())
  const { onPage, readOnly, site, pageId, uid } = opts

  useEffect(
    () => () => {
      // Write pending edits before leaving the page.
      for (const { t, run } of timers.current.values()) (clearTimeout(t), run())
    },
    [],
  )

  const onData = useCallback(
    (data: Data) => {
      const { page, frozen } = splitFrozen(data)
      onPage(page)
      if (readOnly || !site) return
      for (const [fid, item] of frozen) {
        const rec = listRef.current.find((f) => f.id === fid)
        if (!rec) continue
        const j = JSON.stringify(item)
        if (synced.current!.get(fid) !== j) {
          synced.current!.set(fid, j)
          const prev = timers.current.get(fid)
          if (prev) clearTimeout(prev.t)
          const run = () => {
            timers.current.delete(fid)
            updateFrozen(fid, { itemJson: j }, uid).catch((e) => toast.error(`Couldn’t save “${rec.name}” on every page: ${errorMessage(e)}`))
          }
          timers.current.set(fid, { t: setTimeout(run, 700), run })
        }
        // Put back on the page (undo): no longer excluded here.
        if (rec.excludePageIds?.includes(pageId)) void updateFrozen(fid, { excludePageIds: rec.excludePageIds.filter((p) => p !== pageId) }, uid).catch(() => {})
      }
    },
    [onPage, readOnly, site, pageId, uid],
  )

  const onAction = useCallback(
    (action: PuckAction, _state: any, prev: any) => {
      if (readOnly || action.type !== 'remove' || action.zone !== ROOT_ZONE) return
      const item = prev?.data?.content?.[action.index] as PuckItem | undefined
      const fid = item?.props?.[FROZEN_PROP]
      if (!fid) return
      if (quiet.current.delete(fid)) return
      const rec = listRef.current.find((f) => f.id === fid)
      if (!rec || rec.excludePageIds?.includes(pageId)) return
      updateFrozen(fid, { excludePageIds: [...(rec.excludePageIds || []), pageId] }, uid)
        .then(() => toast.message(`“${rec.name}” hidden on this page only`, { description: 'It stays on your other pages. Turn it back on in Pages → On every page.' }))
        .catch((e) => toast.error(errorMessage(e)))
    },
    [readOnly, pageId, uid],
  )

  return { onData, onAction, synced: synced as MutableRefObject<Map<string, string>>, quiet }
}

/** Index where a frozen item goes: after the frozen header items, or at the very end. */
function slotFor(content: PuckItem[], list: FrozenItem[], position: 'top' | 'bottom') {
  if (position === 'bottom') return content.length
  let i = 0
  while (i < content.length && content[i].props?.[FROZEN_PROP] && list.find((f) => f.id === content[i].props[FROZEN_PROP])?.position !== 'bottom') i++
  return i
}

export function useFrozenActions() {
  const env = useFrozen()
  const dispatch = usePuck((s) => s.dispatch)
  const getPuck = useGetPuck()
  const getSelectorForId = usePuck((s) => s.getSelectorForId)

  const freeze = async (item: PuckItem, label: string) => {
    if (!env?.site) return
    const sel = getSelectorForId(item.props.id)
    if (!sel || sel.zone !== ROOT_ZONE) return toast.message('Only top-level sections can be frozen', { description: 'Move it out of its container (or freeze the container) first.' })
    const content = getPuck().appState.data.content as PuckItem[]
    const position = sel.index <= content.length / 2 ? 'top' : 'bottom'
    try {
      const clean = JSON.parse(itemJson(item))
      const fid = await createFrozen(env.site, env.uid, clean, label, position)
      env.synced.current.set(fid, JSON.stringify(clean))
      const rest = content.filter((c) => c.props.id !== item.props.id)
      const at = slotFor(rest, env.list, position)
      rest.splice(at, 0, { ...clean, props: { ...clean.props, [FROZEN_PROP]: fid } })
      dispatch({ type: 'setData', data: { ...getPuck().appState.data, content: rest as any } })
      toast.success(`“${label}” now shows on every page`, { description: `Pinned to the ${position} of each page. Edit it on any page and the change applies everywhere.` })
      await replaceDuplicates(clean, position, label)
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  /** Other pages often already have their own copy (e.g. every template page has a Header): offer to remove it. */
  const replaceDuplicates = async (clean: PuckItem, position: 'top' | 'bottom', label: string) => {
    if (!env) return
    const others = env.pages.filter((p) => p.id !== env.pageId)
    const found: { id: string; name: string; json: string; revision: number }[] = []
    for (const p of others) {
      const page = await getPage(p.id).catch(() => null)
      if (!page) continue
      const data = parseContent(page.contentJson)
      const list = data.content as PuckItem[]
      const at = position === 'top' ? 0 : list.length - 1
      if (list[at]?.type !== clean.type) continue
      list.splice(at, 1)
      found.push({ id: p.id, name: p.name, json: JSON.stringify(data), revision: page.revision })
    }
    if (!found.length) return
    const ok = await confirm({
      title: `Replace the ${position === 'top' ? 'first' : 'last'} ${label} on ${found.length} other page${found.length > 1 ? 's' : ''}?`,
      description: `${found.map((f) => f.name).join(', ')} already ${found.length > 1 ? 'have their own' : 'has its own'} ${label}. Remove ${found.length > 1 ? 'them' : 'it'} so the frozen one isn’t shown twice? You can restore earlier versions from History.`,
      confirmLabel: 'Replace',
    })
    if (!ok) return
    let done = 0
    for (const f of found) {
      try {
        await savePageContent(f.id, f.json, f.revision, env.uid)
        done++
      } catch (e) {
        toast.error(`Couldn’t update ${f.name}: ${errorMessage(e)}`)
      }
    }
    if (done) toast.success(`Replaced on ${done} page${done > 1 ? 's' : ''}`)
  }

  const setPosition = async (rec: FrozenItem, position: 'top' | 'bottom') => {
    if (!env) return
    await updateFrozen(rec.id, { position }, env.uid)
    const content = [...(getPuck().appState.data.content as PuckItem[])]
    const i = content.findIndex((c) => c.props?.[FROZEN_PROP] === rec.id)
    if (i < 0) return
    const [it] = content.splice(i, 1)
    content.splice(slotFor(content, env.list.map((f) => (f.id === rec.id ? { ...f, position } : f)), position), 0, it)
    dispatch({ type: 'setData', data: { ...getPuck().appState.data, content: content as any } })
  }

  const showHere = async (rec: FrozenItem, show: boolean) => {
    if (!env) return
    const content = [...(getPuck().appState.data.content as PuckItem[])]
    const i = content.findIndex((c) => c.props?.[FROZEN_PROP] === rec.id)
    if (!show) {
      if (i >= 0) dispatch({ type: 'remove', index: i, zone: ROOT_ZONE }) // onAction records the exclusion
      return
    }
    await updateFrozen(rec.id, { excludePageIds: (rec.excludePageIds || []).filter((p) => p !== env.pageId) }, env.uid)
    if (i >= 0) return
    const item = JSON.parse(rec.itemJson)
    content.splice(slotFor(content, env.list, rec.position), 0, { ...item, props: { ...item.props, [FROZEN_PROP]: rec.id } })
    dispatch({ type: 'setData', data: { ...getPuck().appState.data, content: content as any } })
  }

  const setPageShown = async (rec: FrozenItem, pageId: string, show: boolean) => {
    if (!env) return
    if (pageId === env.pageId) return showHere(rec, show)
    const set = new Set(rec.excludePageIds || [])
    if (show) set.delete(pageId)
    else set.add(pageId)
    await updateFrozen(rec.id, { excludePageIds: [...set] }, env.uid).catch((e) => toast.error(errorMessage(e)))
  }

  /** Keep a normal copy on this page and remove the frozen item from every other page. */
  const unfreeze = async (rec: FrozenItem) => {
    if (!env) return
    if (!(await confirm({ title: `Unfreeze “${rec.name}”?`, description: 'It stays on this page as a normal section and is removed from all other pages.', confirmLabel: 'Unfreeze' }))) return
    await deleteFrozen(rec.id)
    env.synced.current.delete(rec.id)
    const content = (getPuck().appState.data.content as PuckItem[]).map((c) => {
      if (c.props?.[FROZEN_PROP] !== rec.id) return c
      const { [FROZEN_PROP]: _, ...props } = c.props
      return { ...c, props }
    })
    dispatch({ type: 'setData', data: { ...getPuck().appState.data, content: content as any } })
    toast.success('Unfrozen')
  }

  const removeEverywhere = async (rec: FrozenItem) => {
    if (!env) return
    if (!(await confirm({ title: `Delete “${rec.name}” from every page?`, description: 'This removes it from all pages of the website. You can undo on this page, but other pages lose it.', danger: true, confirmLabel: 'Delete everywhere' }))) return
    env.quiet.current.add(rec.id)
    await deleteFrozen(rec.id)
    env.synced.current.delete(rec.id)
    const i = (getPuck().appState.data.content as PuckItem[]).findIndex((c) => c.props?.[FROZEN_PROP] === rec.id)
    if (i >= 0) dispatch({ type: 'remove', index: i, zone: ROOT_ZONE })
    else env.quiet.current.delete(rec.id)
  }

  return { freeze, setPosition, showHere, setPageShown, unfreeze, removeEverywhere }
}

/** Shown above the fields when a frozen item is selected. */
export function FrozenBox({ fid }: { fid: string }) {
  const env = useFrozen()
  const a = useFrozenActions()
  const rec = env?.list.find((f) => f.id === fid)
  if (!env || !rec) return null
  return (
    <div className="m-3 rounded-lg border border-sky-500/40 bg-sky-500/10 p-3 text-[12px]">
      <div className="mb-1 flex items-center gap-1.5 font-medium text-sky-300">
        <Snowflake className="h-3.5 w-3.5" /> On every page
      </div>
      <p className="mb-2 text-[11px] leading-relaxed text-muted">Changes you make here apply to every page where it shows.</p>
      <FrozenControls rec={rec} pages={env.pages} readOnly={env.readOnly} actions={a} />
    </div>
  )
}

function FrozenControls({ rec, pages, readOnly, actions }: { rec: FrozenItem; pages: Page[]; readOnly: boolean; actions: ReturnType<typeof useFrozenActions> }) {
  return (
    <>
      <div className="mb-2 grid grid-cols-2 gap-1 rounded-md bg-panel-2 p-0.5 text-[11px]">
        {(['top', 'bottom'] as const).map((p) => (
          <button key={p} type="button" disabled={readOnly} onClick={() => actions.setPosition(rec, p)} className={cn('rounded py-1 cursor-pointer', rec.position === p ? 'bg-elevated text-foreground shadow' : 'text-muted hover:text-foreground')}>
            Pinned to {p}
          </button>
        ))}
      </div>
      <div className="mb-1 text-[10px] font-medium uppercase tracking-wide text-subtle">Show on</div>
      <div className="mb-2 flex max-h-44 flex-col gap-0.5 overflow-y-auto">
        {pages.map((p) => {
          const shown = !(rec.excludePageIds || []).includes(p.id)
          return (
            <label key={p.id} className="flex items-center gap-2 rounded px-1 py-0.5 hover:bg-panel-2 cursor-pointer">
              <input type="checkbox" disabled={readOnly} checked={shown} onChange={(e) => actions.setPageShown(rec, p.id, e.target.checked)} />
              <span className="flex-1 truncate">{p.name}</span>
              <span className="font-mono text-[10px] text-subtle">/{p.isHomepage ? '' : p.slug}</span>
            </label>
          )
        })}
      </div>
      {!readOnly && (
        <div className="flex gap-1.5">
          <Button size="xs" variant="outline" onClick={() => actions.unfreeze(rec)}>
            Unfreeze
          </Button>
          <Button size="xs" variant="ghost" className="text-danger" onClick={() => actions.removeEverywhere(rec)}>
            <Trash2 /> Delete everywhere
          </Button>
        </div>
      )}
    </>
  )
}

/** "On every page" list for the Pages panel. */
export function FrozenList() {
  const env = useFrozen()
  const a = useFrozenActions()
  if (!env?.site) return null
  return (
    <div className="mt-3 border-t border-border pt-3">
      <div className="mb-1.5 flex items-center gap-1.5 px-1 text-[11px] font-medium uppercase tracking-wide text-subtle">
        <Snowflake className="h-3 w-3" /> On every page
      </div>
      {env.list.length === 0 ? (
        <p className="px-1 text-[11px] leading-relaxed text-subtle">Nothing frozen yet. Select a section (like your navigation or footer) and click the ❄ Freeze button to show it on every page.</p>
      ) : (
        env.list.map((rec) => {
          const here = !(rec.excludePageIds || []).includes(env.pageId)
          return (
            <div key={rec.id} className="mb-1.5 rounded-md border border-border p-2 text-[12px]">
              <div className="flex items-center gap-2">
                <span className="flex-1 truncate font-medium">{rec.name}</span>
                <span className="text-[10px] text-subtle">{rec.position}</span>
              </div>
              <label className="mt-1 flex items-center gap-2 text-[11px] text-muted cursor-pointer">
                <input type="checkbox" disabled={env.readOnly} checked={here} onChange={(e) => a.showHere(rec, e.target.checked)} /> Show on this page
              </label>
              <div className="text-[10px] text-subtle">{rec.excludePageIds?.length ? `Hidden on ${rec.excludePageIds.length} page${rec.excludePageIds.length > 1 ? 's' : ''}` : 'On all pages'}</div>
            </div>
          )
        })
      )}
    </div>
  )
}
