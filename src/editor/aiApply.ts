/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Config, Data } from '@puckeditor/core'
import { errorMessage, puckId } from '@/lib/utils'
import { AI_BLOCKED, THEME_KEYS, type AiOp } from '@/shared/ai'
import { FROZEN_PROP } from '@/shared/frozen'
import { slotNames, type PuckItem } from '@/shared/render'
import { safeCssValue } from '@/shared/sanitize'
import { insertAfter, locate } from './tree'

/* ------------------------------------------------------------------ applying operations */

function toItem(config: Config, c: any, depth = 0): PuckItem | null {
  if (!c || typeof c.type !== 'string' || depth > 8) return null
  const comp = (config.components as any)[c.type]
  if (!comp || AI_BLOCKED.has(c.type)) return null
  const defaults = JSON.parse(JSON.stringify(comp.defaultProps || {}))
  const props: Record<string, any> = { ...defaults }
  const slots = slotNames(config, c.type)
  for (const [k, v] of Object.entries((c.props || {}) as Record<string, any>)) {
    if (k === 'id' || k.startsWith('_')) continue
    if (!(k in (comp.fields || {})) && k !== 'strokes') continue
    props[k] = slots.includes(k) ? (Array.isArray(v) ? v.map((x) => toItem(config, x, depth + 1)).filter(Boolean) : []) : v
  }
  if (c.props?.style && typeof c.props.style === 'object') props.style = mergeStyle(defaults.style, c.props.style)
  props.id = puckId(c.type)
  return { type: c.type, props } as PuckItem
}

function mergeStyle(a: any, b: any) {
  const out: any = { ...(a || {}) }
  for (const dev of ['base', 'tablet', 'mobile']) if (b?.[dev] && typeof b[dev] === 'object') out[dev] = { ...(out[dev] || {}), ...b[dev] }
  return out
}

function topIndex(list: PuckItem[]) {
  let i = 0
  while (i < list.length && list[i].props?.[FROZEN_PROP]) i++
  return i
}

export function applyOps(config: Config, data: Data, ops: AiOp[]): { data: Data; applied: number; theme: Record<string, string> | null; skipped: string[] } {
  let d: Data = JSON.parse(JSON.stringify(data))
  let applied = 0
  let theme: Record<string, string> | null = null
  const skipped: string[] = []
  for (const op of ops || []) {
    try {
      if (op.op === 'add') {
        const item = toItem(config, op.component)
        if (!item) {
          skipped.push(`unknown component “${(op.component as any)?.type}”`)
          continue
        }
        if (op.inside?.id) {
          const loc = locate(config, d, op.inside.id)
          const parent = loc?.list[loc.index]
          const slot = parent && slotNames(config, parent.type).includes(op.inside.slot) ? op.inside.slot : parent ? slotNames(config, parent.type)[0] : undefined
          if (!parent || !slot) {
            skipped.push('container not found')
            continue
          }
          parent.props[slot] = [...(parent.props[slot] || []), item]
        } else if (op.position === 'top') {
          const list = d.content as PuckItem[]
          list.splice(topIndex(list), 0, item)
        } else d = insertAfter(config, d, item, op.after || null)
        applied++
      } else if (op.op === 'update') {
        const loc = locate(config, d, op.id)
        if (!loc) {
          skipped.push(`item ${op.id} not found`)
          continue
        }
        const it = loc.list[loc.index]
        const comp = (config.components as any)[it.type]
        const slots = slotNames(config, it.type)
        const next = { ...it.props }
        for (const [k, v] of Object.entries(op.props || {})) {
          if (k === 'id' || k.startsWith('_') || !(k in (comp?.fields || {}))) continue
          if (k === 'style') next.style = mergeStyle(next.style, v)
          else if (slots.includes(k)) next[k] = Array.isArray(v) ? v.map((x) => toItem(config, x)).filter(Boolean) : next[k]
          else next[k] = v
        }
        if (it.type === 'CustomHtml') next.mode = 'sandboxed'
        loc.list[loc.index] = { ...it, props: next }
        applied++
      } else if (op.op === 'remove') {
        const loc = locate(config, d, op.id)
        if (!loc) continue
        loc.list.splice(loc.index, 1)
        applied++
      } else if (op.op === 'move') {
        const loc = locate(config, d, op.id)
        if (!loc) continue
        const [it] = loc.list.splice(loc.index, 1)
        if (op.position === 'top') (d.content as PuckItem[]).splice(topIndex(d.content as PuckItem[]), 0, it)
        else d = insertAfter(config, d, it, op.position === 'bottom' ? null : op.after || null)
        applied++
      } else if (op.op === 'theme') {
        theme = { ...(theme || {}) }
        for (const k of THEME_KEYS) {
          const v = (op.globalStyles as any)?.[k]
          if (typeof v === 'string' && safeCssValue(v)) theme[k] = v
        }
      }
    } catch (e) {
      skipped.push(errorMessage(e))
    }
  }
  return { data: d, applied, theme: theme && Object.keys(theme).length ? theme : null, skipped }
}

