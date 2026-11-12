/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Data, PuckAction } from '@puckeditor/core'
import { puckId } from '@/lib/utils'
import type { PuckItem } from '@/shared/render'
import { insertAfter } from './tree'

/**
 * Drag-to-canvas for panels (Assets, Elements): a panel arms the props for the component type it is
 * dragging; when Puck inserts that type, the blank component is filled in with them.
 */
type Pending = { type: string; props: Record<string, unknown> | Promise<Record<string, unknown>> }
let pending: Pending | null = null

export function armInsert(type: string, props: Pending['props']) {
  const mine: Pending = { type, props }
  pending = mine
  const clear = () => setTimeout(() => pending === mine && (pending = null), 600)
  window.addEventListener('pointerup', clear, { once: true, capture: true })
}
export const disarmInsert = () => void (pending = null)

type PuckApi = () => { dispatch: (a: any) => void; getItemBySelector: (s: any) => any; appState: { data: Data; ui: any }; config: any; selectedItem: any }

export function handleArmedInsert(action: PuckAction, getPuck: PuckApi) {
  if (action.type !== 'insert' || !pending || pending.type !== action.componentType) return
  const p = pending
  pending = null
  Promise.resolve(p.props).then((props) =>
    setTimeout(() => {
      const puck = getPuck()
      const item = puck.getItemBySelector({ index: action.destinationIndex, zone: action.destinationZone }) as PuckItem | undefined
      if (!item || item.type !== p.type) return
      puck.dispatch({ type: 'replace', destinationIndex: action.destinationIndex, destinationZone: action.destinationZone, data: { ...item, props: { ...item.props, ...props, id: item.props.id } } })
    }),
  )
}

/** Click-to-add: put a new component after the selected one (or at the end of the page) and select it. */
export async function addComponent(getPuck: PuckApi, type: string, props: Record<string, unknown> | Promise<Record<string, unknown>>) {
  const resolved = await props
  const puck = getPuck()
  const defaults = JSON.parse(JSON.stringify(puck.config.components?.[type]?.defaultProps || {}))
  const id = puckId(type)
  const item = { type, props: { ...defaults, ...resolved, id } } as PuckItem
  puck.dispatch({ type: 'setData', data: insertAfter(puck.config, puck.appState.data, item, puck.selectedItem?.props?.id) })
  return id
}
