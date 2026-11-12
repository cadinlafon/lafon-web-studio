import type { Data } from '@puckeditor/core'
import type { PuckItem } from './render'

/**
 * Frozen items: one component (a navigation bar, a footer, a banner…) shown on every page of a
 * website. It is stored once in `frozenItems/{id}` and pinned to the top or bottom of each page,
 * except the pages listed in `excludePageIds`. Editing it on any page updates it everywhere.
 */
export type FrozenItem = {
  id: string
  workspaceId: string
  websiteId: string
  name: string
  position: 'top' | 'bottom'
  /** Serialized Puck item (with nested slots). */
  itemJson: string
  excludePageIds: string[]
  order: number
  updatedAt?: unknown
  updatedBy?: string
}

/** Marker prop on the root of a frozen item while it is shown inside a page. */
export const FROZEN_PROP = '_frozen'

export function frozenFor(frozen: FrozenItem[] | undefined, pageId: string) {
  const list = (frozen || []).filter((f) => !f.excludePageIds?.includes(pageId)).sort((a, b) => a.order - b.order)
  const parse = (f: FrozenItem): PuckItem | null => {
    try {
      const item = JSON.parse(f.itemJson)
      return item && typeof item.type === 'string' ? { ...item, props: { ...item.props, [FROZEN_PROP]: f.id } } : null
    } catch {
      return null
    }
  }
  return {
    top: list.filter((f) => f.position !== 'bottom').map(parse).filter((x): x is PuckItem => !!x),
    bottom: list.filter((f) => f.position === 'bottom').map(parse).filter((x): x is PuckItem => !!x),
  }
}

/** Page data with the website's frozen items added at the top and bottom. */
export function withFrozen(data: Data, frozen: FrozenItem[] | undefined, pageId: string): Data {
  if (!frozen?.length) return data
  const { top, bottom } = frozenFor(frozen, pageId)
  return { ...data, content: [...top, ...((data.content as PuckItem[]) || []).filter((c) => !c.props?.[FROZEN_PROP]), ...bottom] as any }
}

/** Split editor data back into the page's own content and the frozen items it shows. */
export function splitFrozen(data: Data): { page: Data; frozen: Map<string, PuckItem> } {
  const frozen = new Map<string, PuckItem>()
  const content: PuckItem[] = []
  for (const c of (data.content as PuckItem[]) || []) {
    const fid = c.props?.[FROZEN_PROP]
    if (fid) {
      const { [FROZEN_PROP]: _, ...props } = c.props
      frozen.set(fid, { ...c, props })
    } else content.push(c)
  }
  return { page: { ...data, content: content as any }, frozen }
}
