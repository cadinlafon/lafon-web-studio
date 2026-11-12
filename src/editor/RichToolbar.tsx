/* eslint-disable @typescript-eslint/no-explicit-any */
import { Extension, type Editor } from '@tiptap/core'
import { TextStyleKit } from '@tiptap/extension-text-style'
import { useEditorState } from '@tiptap/react'
import { Component, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { registerOverlayPortal } from '@puckeditor/core'
import { fontLabel, fontsUsedIn } from '@/shared/fonts'
import { useEditorEnv } from './context'
import { FontList, loadFont, siteFontChoices, useDocCss } from './fonts'

/**
 * Floating text toolbar for rich text edited on the canvas (Puck shows it in the selected
 * component's action bar), plus the TipTap extensions it needs and keyboard shortcuts:
 *   ⌘B bold · ⌘I italic · ⌘U underline · ⌘⇧S strikethrough · ⌘K link · ⌘\ clear formatting
 *   ⌘⇧. / ⌘⇧, bigger / smaller text · ⌘⇧L / ⌘⇧E / ⌘⇧R align left / center / right
 */

export const SIZES = [12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 48, 56, 64, 72, 96]

function currentSize(editor: Editor): number | null {
  const v = String(editor.getAttributes('textStyle').fontSize || '')
  const px = /^(\d+(?:\.\d+)?)px$/.exec(v)
  return px ? Number(px[1]) : null
}

function computedSize(editor: Editor): number {
  try {
    if (editor.isDestroyed) return 16
    const { node } = editor.view.domAtPos(editor.state.selection.from)
    const el = (node.nodeType === 1 ? node : node.parentElement) as HTMLElement
    return Math.round(parseFloat(el.ownerDocument.defaultView!.getComputedStyle(el).fontSize)) || 16
  } catch {
    return 16
  }
}

export function stepSize(editor: Editor, dir: 1 | -1) {
  const now = currentSize(editor) ?? computedSize(editor)
  const next = dir > 0 ? SIZES.find((s) => s > now) ?? now + 8 : [...SIZES].reverse().find((s) => s < now) ?? Math.max(8, now - 2)
  return editor.chain().focus().setFontSize(`${next}px`).run()
}

export function promptLink(editor: Editor) {
  const prev = editor.getAttributes('link').href as string | undefined
  const url = window.prompt(prev ? 'Edit link (leave empty to remove)' : 'Link to (https://…, /page/, #section, mailto:…)', prev || 'https://')
  if (url === null) return true
  const chain = editor.chain().focus().extendMarkRange('link')
  if (!url.trim() || url.trim() === 'https://') return chain.unsetLink().run()
  return chain.setLink({ href: url.trim(), target: /^https?:/i.test(url) ? '_blank' : null } as any).run()
}

const Shortcuts = Extension.create({
  name: 'lpsShortcuts',
  addKeyboardShortcuts() {
    return {
      'Mod-k': () => promptLink(this.editor),
      'Mod-\\': () => this.editor.chain().focus().unsetAllMarks().run(),
      'Mod-Shift-.': () => stepSize(this.editor, 1),
      'Mod-Shift-,': () => stepSize(this.editor, -1),
    }
  },
})

/** Merged into every rich-text field by the editor's field renderers. */
export const richtextExtras = {
  tiptap: { extensions: [TextStyleKit.configure({ lineHeight: false, backgroundColor: false }), Shortcuts] },
  renderInlineMenu: ({ children, editor, readOnly }: { children: ReactNode; editor: Editor | null; readOnly: boolean }) =>
    editor && !readOnly ? (
      <ToolbarBoundary fallback={children}>
        <RichToolbar editor={editor} />
      </ToolbarBoundary>
    ) : null,
  renderMenu: ({ children, editor, readOnly }: { children: ReactNode; editor: Editor | null; readOnly: boolean }) => (
    <div data-puck-rte-menu style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 4, padding: 4 }}>
      {children}
      {editor && !readOnly && (
        <ToolbarBoundary fallback={null}>
          <RichToolbar editor={editor} compact />
        </ToolbarBoundary>
      )}
    </div>
  ),
}

/** A toolbar problem must never take the editor down: fall back to Puck's basic B/I/U menu. */
class ToolbarBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(e: unknown) {
    console.warn('Text toolbar error', e)
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

const CSS = `
.lps-rte{display:flex;align-items:center;gap:1px;padding:0 2px;font:12px/1 Inter,system-ui,-apple-system,sans-serif;color:#f4f4f5;white-space:nowrap}
.lps-rte-sep{width:1px;align-self:stretch;margin:4px 3px;background:rgba(255,255,255,.18)}
.lps-rte button{all:unset;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:4px;height:26px;min-width:26px;padding:0 5px;border-radius:5px;cursor:pointer;color:inherit;opacity:.85}
.lps-rte button:hover{background:rgba(255,255,255,.12);opacity:1}
.lps-rte button[aria-pressed=true]{background:#8b5cf6;color:#fff;opacity:1}
.lps-rte .lps-rte-font{max-width:132px;justify-content:space-between;border:1px solid rgba(255,255,255,.18)}
.lps-rte .lps-rte-font span{overflow:hidden;text-overflow:ellipsis}
.lps-rte .lps-rte-size{width:34px;height:24px;border:1px solid rgba(255,255,255,.18);border-radius:5px;background:transparent;color:inherit;text-align:center;font:inherit;outline:0;padding:0}
.lps-rte .lps-rte-size:focus{border-color:#8b5cf6}
.lps-rte svg{width:15px;height:15px;flex:none}
.lps-rte-compact{color:inherit;flex-wrap:wrap}
.lps-rte-pop{position:fixed;z-index:2147483000;background:#111114;border:1px solid #34343c;border-radius:10px;box-shadow:0 18px 50px rgba(0,0,0,.45);padding:10px;color:#ececf1;font:12px/1.4 Inter,system-ui,sans-serif}
.lps-rte-swatches{display:grid;grid-template-columns:repeat(8,22px);gap:5px}
.lps-rte-swatch{all:unset;width:22px;height:22px;border-radius:5px;cursor:pointer;box-shadow:inset 0 0 0 1px rgba(255,255,255,.2)}
.lps-rte-swatch:hover{outline:2px solid #8b5cf6;outline-offset:1px}
.lps-rte-row{display:flex;align-items:center;gap:8px;margin-top:10px}
.lps-rte-row button{all:unset;cursor:pointer;color:#a1a1ab;font-size:12px}
.lps-rte-row button:hover{color:#fff}
.lps-rte-sizes{display:grid;grid-template-columns:repeat(3,1fr);gap:3px}
.lps-rte-sizes button{all:unset;cursor:pointer;padding:5px 8px;border-radius:5px;text-align:center}
.lps-rte-sizes button:hover{background:#26262c}
.lps-rte-sizes button[aria-pressed=true]{background:rgba(139,92,246,.3)}
`

const I = {
  bold: <path d="M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z" />,
  italic: <path d="M14 5h-4M14 19h-4M15 5l-6 14" />,
  underline: <path d="M7 4v7a5 5 0 0 0 10 0V4M5 20h14" />,
  strike: <path d="M5 12h14M16 7a4 3 0 0 0-4-2c-2.5 0-4 1.3-4 3 0 3.5 8 2.5 8 7 0 1.7-1.8 3-4 3a4.5 3.5 0 0 1-4.5-2.5" />,
  link: <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />,
  left: <path d="M4 6h16M4 10h10M4 14h16M4 18h10" />,
  center: <path d="M4 6h16M7 10h10M4 14h16M7 18h10" />,
  right: <path d="M4 6h16M10 10h10M4 14h16M10 18h10" />,
  clear: <path d="M5 5h11M10 5 7 19M15 13l6 6M21 13l-6 6" />,
  chevron: <path d="m7 10 5 5 5-5" />,
  minus: <path d="M6 12h12" />,
  plus: <path d="M12 6v12M6 12h12" />,
}
function Svg({ d }: { d: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {d}
    </svg>
  )
}

const PALETTE = ['#000000', '#3f3f46', '#71717a', '#a1a1aa', '#d4d4d8', '#ffffff', '#7c2d12', '#b91c1c', '#ea580c', '#d97706', '#ca8a04', '#65a30d', '#16a34a', '#0d9488', '#0284c7', '#2563eb', '#4f46e5', '#7c3aed', '#9333ea', '#c026d3', '#db2777', '#e11d48', '#78350f', '#1e3a8a']

type Pop = 'font' | 'size' | 'color' | null

export function RichToolbar({ editor, compact }: { editor: Editor; compact?: boolean }) {
  const root = useRef<HTMLDivElement>(null)
  useDocCss(root, 'lps-rte-css', CSS)
  const { globalStyles } = useEditorEnv()
  const [pop, setPop] = useState<Pop>(null)
  const [anchor, setAnchor] = useState<DOMRect | null>(null)
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      underline: e.isActive('underline'),
      strike: e.isActive('strike'),
      link: e.isActive('link'),
      font: (e.getAttributes('textStyle').fontFamily as string) || '',
      size: currentSize(e),
      color: (e.getAttributes('textStyle').color as string) || '',
      align: (['center', 'right', 'justify'] as const).find((a) => e.isActive({ textAlign: a })) || 'left',
    }),
  })

  // Make sure fonts already used in this text are loaded in the canvas.
  useEffect(() => {
    const doc = root.current?.ownerDocument
    if (!doc || editor.isDestroyed) return
    for (const f of fontsUsedIn(editor.getHTML())) loadFont(doc, f)
  }, [editor, s?.font])

  if (!s) return null
  const open = (p: Pop) => (e: React.MouseEvent) => {
    setAnchor((e.currentTarget as HTMLElement).getBoundingClientRect())
    setPop(pop === p ? null : p)
  }
  const run = (fn: (c: ReturnType<Editor['chain']>) => ReturnType<Editor['chain']>) => fn(editor.chain().focus()).run()
  const keep = (e: React.MouseEvent) => e.preventDefault() // don't steal focus from the text

  const extra = siteFontChoices(globalStyles)
  const btn = (label: string, icon: ReactNode, active: boolean, onClick: () => void) => (
    <button type="button" title={label} aria-label={label} aria-pressed={active} onMouseDown={keep} onClick={(e) => (e.stopPropagation(), onClick())}>
      <Svg d={icon} />
    </button>
  )

  return (
    <div ref={root} className={compact ? 'lps-rte lps-rte-compact' : 'lps-rte'} data-puck-rte-menu onClick={(e) => e.stopPropagation()}>
      <button type="button" className="lps-rte-font" title="Font" onMouseDown={keep} onClick={open('font')} aria-expanded={pop === 'font'}>
        <span style={{ fontFamily: s.font || undefined }}>{fontLabel(s.font) || 'Font'}</span>
        <Svg d={I.chevron} />
      </button>
      <span className="lps-rte-sep" />
      {btn('Smaller (⌘⇧,)', I.minus, false, () => stepSize(editor, -1))}
      <SizeInput value={s.size} onOpen={open('size')} onSet={(px) => run((c) => (px ? c.setFontSize(`${px}px`) : c.unsetFontSize()))} />
      {btn('Bigger (⌘⇧.)', I.plus, false, () => stepSize(editor, 1))}
      <span className="lps-rte-sep" />
      {!compact && btn('Bold (⌘B)', I.bold, s.bold, () => run((c) => c.toggleBold()))}
      {!compact && btn('Italic (⌘I)', I.italic, s.italic, () => run((c) => c.toggleItalic()))}
      {!compact && btn('Underline (⌘U)', I.underline, s.underline, () => run((c) => c.toggleUnderline()))}
      {btn('Strikethrough (⌘⇧S)', I.strike, s.strike, () => run((c) => c.toggleStrike()))}
      <button type="button" title="Text color" aria-label="Text color" onMouseDown={keep} onClick={open('color')} aria-expanded={pop === 'color'}>
        <span style={{ fontWeight: 700, fontSize: 14, borderBottom: `3px solid ${s.color || 'currentColor'}`, lineHeight: '14px', padding: '0 2px' }}>A</span>
      </button>
      {btn('Link (⌘K)', I.link, s.link, () => promptLink(editor))}
      {!compact && (
        <>
          <span className="lps-rte-sep" />
          {btn('Align left (⌘⇧L)', I.left, s.align === 'left', () => run((c) => c.setTextAlign('left')))}
          {btn('Align center (⌘⇧E)', I.center, s.align === 'center', () => run((c) => c.setTextAlign('center')))}
          {btn('Align right (⌘⇧R)', I.right, s.align === 'right', () => run((c) => c.setTextAlign('right')))}
        </>
      )}
      <span className="lps-rte-sep" />
      {btn('Clear formatting (⌘\\)', I.clear, false, () => run((c) => c.unsetAllMarks()))}

      {pop && anchor && (
        <Popover anchor={anchor} doc={root.current?.ownerDocument} onClose={() => setPop(null)} width={pop === 'font' ? 300 : pop === 'size' ? 190 : 236}>
          {pop === 'font' && (
            <FontList
              autoFocus
              value={s.font}
              extra={extra}
              style={{ height: 340 }}
              onPick={(stack) => {
                setPop(null)
                run((c) => c.setFontFamily(stack))
              }}
            />
          )}
          {pop === 'size' && (
            <div className="lps-rte-sizes">
              {SIZES.map((px) => (
                <button key={px} type="button" aria-pressed={s.size === px} onClick={() => (setPop(null), run((c) => c.setFontSize(`${px}px`)))}>
                  {px}
                </button>
              ))}
              <button type="button" style={{ gridColumn: 'span 3' }} onClick={() => (setPop(null), run((c) => c.unsetFontSize()))}>
                Default size
              </button>
            </div>
          )}
          {pop === 'color' && (
            <div>
              <div className="lps-rte-swatches">
                {[globalStyles?.primary, globalStyles?.text, globalStyles?.muted].filter(Boolean).map((c) => (
                  <button key={`site-${c}`} type="button" className="lps-rte-swatch" title={`Site color ${c}`} style={{ background: c }} onClick={() => (setPop(null), run((ch) => ch.setColor(c!)))} />
                ))}
                {PALETTE.map((c) => (
                  <button key={c} type="button" className="lps-rte-swatch" title={c} style={{ background: c }} onClick={() => (setPop(null), run((ch) => ch.setColor(c)))} />
                ))}
              </div>
              <div className="lps-rte-row">
                <input type="color" aria-label="Custom color" defaultValue={/^#[0-9a-f]{6}$/i.test(s.color) ? s.color : '#000000'} onChange={(e) => editor.chain().setColor(e.target.value).run()} />
                <button type="button" onClick={() => (setPop(null), run((c) => c.unsetColor()))}>
                  Default color
                </button>
              </div>
            </div>
          )}
        </Popover>
      )}
    </div>
  )
}

function SizeInput({ value, onSet, onOpen }: { value: number | null; onSet: (px: number | null) => void; onOpen: (e: React.MouseEvent) => void }) {
  const [draft, setDraft] = useState(value ? String(value) : '')
  useEffect(() => setDraft(value ? String(value) : ''), [value])
  const commit = () => {
    const n = Number(draft)
    if (!draft.trim()) onSet(null)
    else if (n >= 6 && n <= 400) onSet(n)
    else setDraft(value ? String(value) : '')
  }
  return (
    <input
      className="lps-rte-size"
      aria-label="Font size"
      title="Font size (px)"
      inputMode="numeric"
      placeholder="–"
      value={draft}
      onChange={(e) => setDraft(e.target.value.replace(/[^\d.]/g, ''))}
      onDoubleClick={onOpen}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Enter') (e.preventDefault(), commit())
        if (e.key === 'ArrowDown') (e.preventDefault(), onOpen(e as any))
      }}
      onBlur={commit}
    />
  )
}

function Popover({ anchor, doc, onClose, width, children }: { anchor: DOMRect; doc?: Document; onClose: () => void; width: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ left: anchor.left, top: anchor.bottom + 6 })
  useLayoutEffect(() => {
    const win = doc?.defaultView
    if (!win || !ref.current) return
    const h = ref.current.offsetHeight
    const left = Math.max(8, Math.min(anchor.left, win.innerWidth - width - 8))
    const below = anchor.bottom + 6
    const top = below + h > win.innerHeight - 8 && anchor.top - h - 6 > 8 ? anchor.top - h - 6 : below
    setPos({ left, top })
  }, [anchor, doc, width])
  useEffect(() => registerOverlayPortal(ref.current, { disableDragOnFocus: true }), [])
  useEffect(() => {
    if (!doc) return
    const down = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && onClose()
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    doc.addEventListener('mousedown', down)
    doc.addEventListener('keydown', key)
    return () => {
      doc.removeEventListener('mousedown', down)
      doc.removeEventListener('keydown', key)
    }
  }, [doc, onClose])
  if (!doc) return null
  return createPortal(
    <div ref={ref} className="lps-rte-pop" data-puck-rte-menu data-puck-overlay-portal style={{ ...pos, width }} onMouseDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      {children}
    </div>,
    doc.body,
  )
}
