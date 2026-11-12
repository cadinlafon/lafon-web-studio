/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Config, Data } from '@puckeditor/core'
import { puckId } from '@/lib/utils'
import { slotNames, type PuckItem } from '@/shared/render'

/** Where an item sits: the array that holds it (root content or a slot) and its index. */
export type Loc = { list: PuckItem[]; index: number; parent: PuckItem | null; slot: string | null }

export function locate(config: Config, data: Data, id: string): Loc | null {
  const visit = (list: PuckItem[], parent: PuckItem | null, slot: string | null): Loc | null => {
    for (let i = 0; i < list.length; i++) {
      const it = list[i]
      if (it?.props?.id === id) return { list, index: i, parent, slot }
      for (const s of slotNames(config, it.type)) {
        const kids = it.props?.[s]
        if (Array.isArray(kids)) {
          const hit = visit(kids, it, s)
          if (hit) return hit
        }
      }
    }
    return null
  }
  return visit((data.content as PuckItem[]) || [], null, null)
}

const clone = (d: Data): Data => JSON.parse(JSON.stringify(d))

/** Wrap items that share a container into one Group, placed where the first one was. */
export function groupItems(config: Config, data: Data, ids: string[]): { data: Data; groupId: string } | { error: string } {
  const d = clone(data)
  const locs = ids.map((id) => locate(config, d, id))
  if (locs.some((l) => !l)) return { error: 'Some of those items no longer exist.' }
  const first = locs[0]!
  if (locs.some((l) => l!.list !== first.list)) return { error: 'Pick items that sit in the same container (side by side in Layers).' }
  if (locs.some((l) => l!.list[l!.index].props?._frozen)) return { error: 'Frozen items can’t be grouped. Unfreeze it first.' }
  const sorted = [...locs].sort((a, b) => a!.index - b!.index) as Loc[]
  const items = sorted.map((l) => l.list[l.index])
  for (const l of [...sorted].reverse()) first.list.splice(l.index, 1)
  const defaults = (config.components as any).Group?.defaultProps || {}
  const groupId = puckId('Group')
  first.list.splice(sorted[0].index, 0, { type: 'Group', props: { ...JSON.parse(JSON.stringify(defaults)), id: groupId, items } } as PuckItem)
  return { data: d, groupId }
}

/** Replace a Group with its children. */
export function ungroup(config: Config, data: Data, id: string): Data | null {
  const d = clone(data)
  const loc = locate(config, d, id)
  if (!loc) return null
  const g = loc.list[loc.index]
  const kids = slotNames(config, g.type).flatMap((s) => (Array.isArray(g.props?.[s]) ? g.props[s] : []))
  loc.list.splice(loc.index, 1, ...kids)
  return d
}

/** Insert an item after `afterId` (same container), or at the end of the page. */
export function insertAfter(config: Config, data: Data, item: PuckItem, afterId?: string | null): Data {
  const d = clone(data)
  const loc = afterId ? locate(config, d, afterId) : null
  if (loc && !loc.list[loc.index].props?._frozen) loc.list.splice(loc.index + 1, 0, item)
  else {
    // Before any frozen footer items at the end of the page.
    const list = d.content as PuckItem[]
    let at = list.length
    while (at > 0 && list[at - 1].props?._frozen) at--
    list.splice(at, 0, item)
  }
  return d
}

/** Merge props into an item anywhere in the tree. */
export function patchItem(config: Config, data: Data, id: string, patch: Record<string, unknown>): Data | null {
  const d = clone(data)
  const loc = locate(config, d, id)
  if (!loc) return null
  const it = loc.list[loc.index]
  loc.list[loc.index] = { ...it, props: { ...it.props, ...patch } }
  return d
}
