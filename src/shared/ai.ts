/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Config } from '@puckeditor/core'
import { slotNames, type PuckItem } from './render'

/**
 * The page-building AI agent. The model never writes HTML: it returns a short list of edit
 * operations on the Puck page data, which the editor validates and applies (undoable).
 */

export type AiOp =
  | { op: 'add'; component: AiComponent; after?: string | null; inside?: { id: string; slot: string } | null; position?: 'top' | 'bottom' }
  | { op: 'update'; id: string; props: Record<string, unknown> }
  | { op: 'remove'; id: string }
  | { op: 'move'; id: string; after?: string | null; position?: 'top' | 'bottom' }
  | { op: 'theme'; globalStyles: Record<string, string> }
export type AiComponent = { type: string; props?: Record<string, unknown> }
export type AiResult = { reply: string; actions: AiOp[] }

/** Components the agent may not create (raw code / linked components). */
export const AI_BLOCKED = new Set(['CustomHtml', 'ReusableRef'])

const THEME_KEYS = ['primary', 'primaryText', 'text', 'muted', 'background', 'surface', 'border', 'headingFont', 'bodyFont', 'radius', 'maxWidth']

/** A compact description of every component and its props, for the system prompt. */
export function aiCatalog(config: Config): string {
  const lines: string[] = []
  for (const [name, comp] of Object.entries(config.components as Record<string, any>)) {
    if (AI_BLOCKED.has(name)) continue
    const props: string[] = []
    for (const [key, f] of Object.entries((comp.fields || {}) as Record<string, any>)) {
      props.push(`${key}:${describeField(f)}`)
    }
    lines.push(`- ${name} (${comp.label || name}): ${props.join('; ')}`)
  }
  return lines.join('\n')
}

function describeField(f: any): string {
  switch (f?.type) {
    case 'slot':
      return 'slot(array of child components)'
    case 'richtext':
      return 'html(<p>, <strong>, <em>, <a>; short)'
    case 'select':
    case 'radio':
      return (f.options || []).map((o: any) => JSON.stringify(o.value)).join('|')
    case 'array':
      return `array of {${Object.keys(f.arrayFields || {}).join(',')}}`
    case 'number':
      return 'number'
    case 'custom': {
      const k = f.metadata?.kind
      if (k === 'style') return 'style'
      if (k === 'link') return 'link'
      if (k === 'asset') return 'image'
      if (k === 'color') return '"#hex"'
      if (k === 'icon') return 'icon name'
      return 'value'
    }
    default:
      return 'text'
  }
}

export function aiSystemPrompt(config: Config, opts: { siteName: string; pageName: string; pages: { id: string; name: string; slug: string }[]; canTheme: boolean }) {
  return `You are the design assistant inside LaFon Page Studio, a visual website builder. You edit the page the user is looking at ("${opts.pageName}" on the website "${opts.siteName}") by returning edit operations. Be helpful and make real, polished, well-written changes (real copy, not lorem ipsum).

Reply with ONLY one JSON object, no prose outside it:
{"reply": "1-3 friendly sentences saying what you did or answering the question", "actions": [ ...operations... ]}

Operations:
- {"op":"add","component":{"type":"Hero","props":{...}},"after":"<id of an existing item>"} — omit "after" to add at the end of the page; use "position":"top" to add at the top; use "inside":{"id":"<container id>","slot":"<slot prop name>"} to add into a container.
- {"op":"update","id":"<id>","props":{...only the props to change...}}
- {"op":"remove","id":"<id>"}
- {"op":"move","id":"<id>","after":"<id>"} or {"op":"move","id":"<id>","position":"top"|"bottom"}
${opts.canTheme ? `- {"op":"theme","globalStyles":{"primary":"#hex", ...}} — website-wide colors/fonts. Keys: ${THEME_KEYS.join(', ')}. Fonts are CSS stacks like "'Inter', system-ui, sans-serif" (any Google Font).` : ''}
Use "actions": [] when the user only asks a question.

Prop formats:
- style: {"base":{...}, "tablet":{...}, "mobile":{...}} with keys padding ("64px 24px"), margin, maxWidth, minHeight, textAlign, fontFamily, fontSize ("48px"), fontWeight, lineHeight, letterSpacing, textTransform, color, bgColor, bgGradient ("linear-gradient(135deg,#a855f7,#ec4899)"), bgImage (url), radius ("16px"), shadow ("none|sm|md|lg|xl"), borderWidth, borderStyle, borderColor, opacity. Only include what you change; updates merge into the existing style.
- link: {"kind":"url","url":"https://… or #popup-name"} or {"kind":"page","pageId":"<page id>"}
- image: {"url":"https://…","alt":"…"}  (use https://images.unsplash.com/photo-… or https://picsum.photos/seed/<word>/1200/800 for placeholders)
- html: simple inline HTML like "<p>Text with <strong>bold</strong></p>"
- slot children: arrays of {"type":"…","props":{…}} (ids are generated for you; never invent ids for new items)
- Graphic svg: a full "<svg viewBox=…>…</svg>" using fill="currentColor" so color applies.
- Never invent props that are not listed.

Website pages: ${opts.pages.map((p) => `${p.name} (id ${p.id}, /${p.slug})`).join('; ') || 'only this page'}.

Components:
${aiCatalog(config)}`
}

/** The page as the model sees it: ids, types and props, with bulky values shortened. */
export function compactPage(config: Config, content: PuckItem[], maxChars = 24000): string {
  const shrink = (v: any, depth: number): any => {
    if (typeof v === 'string') return v.length > 240 ? `${v.slice(0, 240)}…` : v
    if (Array.isArray(v)) return depth > 6 ? '[…]' : v.slice(0, 30).map((x) => shrink(x, depth + 1))
    if (v && typeof v === 'object') {
      const out: any = {}
      for (const [k, x] of Object.entries(v)) {
        if (k === 'puck' || k === 'editMode') continue
        if (k === 'svg') out[k] = '[svg]'
        else if (k === 'strokes') out[k] = `[${Array.isArray(x) ? x.length : 0} strokes]`
        else out[k] = shrink(x, depth + 1)
      }
      return out
    }
    return v
  }
  const item = (it: PuckItem): any => {
    const slots = slotNames(config, it.type)
    const props: any = {}
    for (const [k, v] of Object.entries(it.props || {})) {
      if (slots.includes(k)) props[k] = Array.isArray(v) ? v.map(item) : []
      else props[k] = shrink({ [k]: v }, 0)[k]
    }
    return { type: it.type, props }
  }
  let json = JSON.stringify(content.map(item))
  if (json.length > maxChars) json = JSON.stringify(content.map((it) => ({ type: it.type, props: { id: it.props.id, _label: it.props._label, title: typeof it.props.title === 'string' ? it.props.title.slice(0, 80) : undefined } })))
  return json
}

/** Pull the JSON object out of a model reply (handles ```json fences and stray prose). */
export function parseAiReply(text: string): AiResult | null {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text)?.[1]
  const candidates = [fenced, text]
  for (const c of candidates) {
    if (!c) continue
    const start = c.indexOf('{')
    if (start < 0) continue
    // Walk to the matching closing brace, respecting strings.
    let depth = 0
    let inStr = false
    let esc = false
    for (let i = start; i < c.length; i++) {
      const ch = c[i]
      if (inStr) {
        if (esc) esc = false
        else if (ch === '\\') esc = true
        else if (ch === '"') inStr = false
        continue
      }
      if (ch === '"') inStr = true
      else if (ch === '{') depth++
      else if (ch === '}' && --depth === 0) {
        try {
          const obj = JSON.parse(c.slice(start, i + 1))
          if (obj && typeof obj === 'object') return { reply: String(obj.reply || obj.message || ''), actions: Array.isArray(obj.actions) ? obj.actions : [] }
        } catch {
          break
        }
      }
    }
  }
  return null
}

export { THEME_KEYS }
