import * as PopoverPrimitive from '@radix-ui/react-popover'
import { ChevronDown } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { allFonts, familyOf, findFont, FONT_CATEGORY_LABELS, fontLabel, fontStack, googleFontsHref, SYSTEM_FONTS, type FontCategory, type FontInfo } from '@/shared/fonts'

/**
 * Font loading and the searchable font list. These components render both in the app and inside
 * the canvas iframe (the floating text toolbar), so they style themselves with an injected
 * stylesheet instead of relying on Tailwind being present in the document.
 */

const loaded = new WeakMap<Document, Set<string>>()
function inject(doc: Document, key: string, href: string) {
  let set = loaded.get(doc)
  if (!set) loaded.set(doc, (set = new Set()))
  if (set.has(key)) return
  set.add(key)
  const link = doc.createElement('link')
  link.rel = 'stylesheet'
  link.href = href
  doc.head.appendChild(link)
}
/** Load a font fully (all weights) into a document. */
export function loadFont(doc: Document, family: string) {
  const href = googleFontsHref([family])
  if (href) inject(doc, `full:${family}`, href)
}
/** Load only the glyphs needed to preview a font's own name (a few hundred bytes). */
export function loadFontPreview(doc: Document, family: string) {
  if (loaded.get(doc)?.has(`full:${family}`)) return
  const href = googleFontsHref([family], { text: family })
  if (href) inject(doc, `preview:${family}`, href)
}

export const PICKER_CSS = `
.lps-fp{display:flex;flex-direction:column;min-height:0;font:13px/1.4 Inter,system-ui,-apple-system,sans-serif;color:#ececf1}
.lps-fp-search{display:flex;align-items:center;gap:6px;margin:0 0 8px;height:32px;border:1px solid #34343c;border-radius:8px;background:#18181c;padding:0 9px}
.lps-fp-search:focus-within{border-color:#8b5cf6}
.lps-fp-search input{flex:1;min-width:0;border:0;outline:0;background:transparent;color:inherit;font:inherit}
.lps-fp-chips{display:flex;flex-wrap:wrap;gap:4px;margin:0 0 8px}
.lps-fp-chip{border:1px solid #34343c;background:transparent;color:#a1a1ab;border-radius:999px;padding:2px 9px;font:inherit;font-size:11px;cursor:pointer}
.lps-fp-chip[aria-pressed=true]{background:#8b5cf6;border-color:#8b5cf6;color:#fff}
.lps-fp-list{overflow-y:auto;min-height:0;flex:1;margin:0 -4px;padding:0 4px}
.lps-fp-group{font-size:10px;font-weight:600;text-transform:uppercase;letter-spacing:.06em;color:#71717a;padding:8px 6px 4px}
.lps-fp-item{display:flex;align-items:center;gap:8px;width:100%;border:0;background:transparent;color:inherit;text-align:left;padding:6px;border-radius:6px;cursor:pointer;font:inherit}
.lps-fp-item:hover,.lps-fp-item:focus-visible{background:#26262c;outline:0}
.lps-fp-item[aria-selected=true]{background:rgba(139,92,246,.2)}
.lps-fp-name{flex:1;min-width:0;font-size:16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lps-fp-meta{font-size:10px;color:#71717a;white-space:nowrap}
.lps-fp-more{width:100%;margin-top:6px;border:1px dashed #34343c;background:transparent;color:#a1a1ab;border-radius:6px;padding:6px;cursor:pointer;font:inherit;font-size:12px}
.lps-fp-empty{padding:16px 6px;color:#71717a;font-size:12px}
`

/** Inject a stylesheet into the document that `ref` lives in (the app or the canvas iframe). */
export function useDocCss(ref: React.RefObject<HTMLElement | null>, id: string, css: string) {
  useLayoutEffect(() => {
    const doc = ref.current?.ownerDocument
    if (!doc || doc.getElementById(id)) return
    const el = doc.createElement('style')
    el.id = id
    el.textContent = css
    doc.head.appendChild(el)
  }, [ref, id, css])
}

export type FontChoice = { value: string; label: string; family?: string; group: string }

const PAGE = 120

export function FontList({
  value,
  onPick,
  extra = [],
  autoFocus,
  style,
}: {
  value?: string
  onPick: (stack: string, label: string) => void
  /** Site-level choices shown first (heading/body font, uploaded fonts). */
  extra?: FontChoice[]
  autoFocus?: boolean
  style?: CSSProperties
}) {
  const root = useRef<HTMLDivElement>(null)
  useDocCss(root, 'lps-fp-css', PICKER_CSS)
  const [q, setQ] = useState('')
  const [cat, setCat] = useState<FontCategory | 'all'>('all')
  const [limit, setLimit] = useState(PAGE)
  useEffect(() => setLimit(PAGE), [q, cat])

  const fonts = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return allFonts().filter((f) => (cat === 'all' || f.category === cat) && (!needle || f.family.toLowerCase().includes(needle)))
  }, [q, cat])
  const needle = q.trim().toLowerCase()
  const site: FontChoice[] = [...extra, ...SYSTEM_FONTS.map((s) => ({ value: s.stack, label: s.label, group: 'System fonts' }))].filter((c) => !needle || c.label.toLowerCase().includes(needle))
  const groups = cat === 'all' ? [...new Set(site.map((c) => c.group))] : []

  return (
    <div ref={root} className="lps-fp" style={style} data-puck-rte-menu onKeyDown={(e) => e.stopPropagation()}>
      <label className="lps-fp-search">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <input autoFocus={autoFocus} value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${allFonts().length.toLocaleString()} fonts`} aria-label="Search fonts" />
      </label>
      <div className="lps-fp-chips" role="group" aria-label="Font category">
        {(['all', 's', 'r', 'd', 'h', 'm'] as const).map((c) => (
          <button key={c} type="button" className="lps-fp-chip" aria-pressed={cat === c} onClick={() => setCat(c)}>
            {c === 'all' ? 'All' : FONT_CATEGORY_LABELS[c]}
          </button>
        ))}
      </div>
      <div className="lps-fp-list" role="listbox" aria-label="Fonts">
        {groups.map((g) => (
          <div key={g}>
            <div className="lps-fp-group">{g}</div>
            {site
              .filter((c) => c.group === g)
              .map((c) => (
                <button key={c.value} type="button" role="option" aria-selected={value === c.value} className="lps-fp-item" onClick={() => onPick(c.value, c.label)}>
                  <span className="lps-fp-name" style={{ fontFamily: c.value }}>
                    {c.label}
                  </span>
                  {c.family && <span className="lps-fp-meta">{c.family}</span>}
                </button>
              ))}
          </div>
        ))}
        <div className="lps-fp-group">Google Fonts · {fonts.length.toLocaleString()}</div>
        {fonts.slice(0, limit).map((f) => (
          <FontRow key={f.family} font={f} selected={!!value && value.startsWith(`'${f.family}'`)} onPick={onPick} />
        ))}
        {fonts.length === 0 && <div className="lps-fp-empty">No fonts match “{q}”.</div>}
        {fonts.length > limit && (
          <button type="button" className="lps-fp-more" onClick={() => setLimit(limit + PAGE * 2)}>
            Show more ({(fonts.length - limit).toLocaleString()} left)
          </button>
        )}
      </div>
    </div>
  )
}

function FontRow({ font, selected, onPick }: { font: FontInfo; selected: boolean; onPick: (stack: string, label: string) => void }) {
  const ref = useRef<HTMLButtonElement>(null)
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const win = el.ownerDocument.defaultView
    if (!win || !('IntersectionObserver' in win)) return setVisible(true)
    const io = new win.IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && (setVisible(true), io.disconnect()), { rootMargin: '200px' })
    io.observe(el)
    return () => io.disconnect()
  }, [])
  useEffect(() => {
    if (visible && ref.current) loadFontPreview(ref.current.ownerDocument, font.family)
  }, [visible, font.family])
  return (
    <button
      ref={ref}
      type="button"
      role="option"
      aria-selected={selected}
      className="lps-fp-item"
      onClick={() => {
        if (ref.current) loadFont(ref.current.ownerDocument, font.family)
        onPick(fontStack(font.family), font.family)
      }}
    >
      <span className="lps-fp-name" style={visible ? { fontFamily: `'${font.family}', system-ui` } : undefined}>
        {font.family}
      </span>
      <span className="lps-fp-meta">{FONT_CATEGORY_LABELS[font.category]}</span>
    </button>
  )
}

/** Button + popover font chooser for app forms (Style panel, Fonts panel, website settings). */
export function FontSelect({
  value,
  onChange,
  extra = [],
  placeholder = 'Default',
  disabled,
  allowDefault = true,
}: {
  value?: string
  onChange: (stack: string) => void
  extra?: FontChoice[]
  placeholder?: string
  disabled?: boolean
  allowDefault?: boolean
}) {
  const [open, setOpen] = useState(false)
  const family = value ? fontLabel(value) : ''
  useEffect(() => {
    const f = familyOf(value)
    if (f && findFont(f)) loadFont(document, f)
  }, [value])
  return (
    <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
      <PopoverPrimitive.Trigger asChild disabled={disabled}>
        <button
          type="button"
          className="flex h-8 w-full items-center justify-between gap-2 rounded-md border border-border bg-panel-2 px-2 text-left text-[12px] text-foreground hover:border-border-strong disabled:opacity-50 cursor-pointer"
        >
          <span className="truncate" style={{ fontFamily: value && !value.startsWith('var(') ? value : undefined }}>
            {family || <span className="text-subtle">{placeholder}</span>}
          </span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted" />
        </button>
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content align="start" sideOffset={6} collisionPadding={12} className="z-50 w-80 rounded-xl border border-border bg-[#111114] p-2.5 shadow-2xl">
          {allowDefault && value && (
            <button type="button" className="mb-2 w-full rounded-md border border-dashed border-border px-2 py-1.5 text-left text-[12px] text-muted hover:text-foreground cursor-pointer" onClick={() => (onChange(''), setOpen(false))}>
              Reset to {placeholder.toLowerCase()}
            </button>
          )}
          <FontList autoFocus value={value} extra={extra} style={{ height: 380 }} onPick={(stack) => (onChange(stack), setOpen(false))} />
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  )
}

/** Site-level font choices: the website's heading/body fonts and uploaded fonts. */
export function siteFontChoices(g?: { headingFont?: string; bodyFont?: string; customFonts?: { family: string }[] }, includeVars = true): FontChoice[] {
  return [
    ...(includeVars
      ? [
          { value: 'var(--lps-font-heading)', label: 'Heading font', family: fontLabel(g?.headingFont) || undefined, group: 'This website' },
          { value: 'var(--lps-font-body)', label: 'Body font', family: fontLabel(g?.bodyFont) || undefined, group: 'This website' },
        ]
      : []),
    ...(g?.customFonts || []).map((f) => ({ value: `'${f.family}', system-ui, sans-serif`, label: f.family, family: 'Uploaded', group: 'This website' })),
  ]
}
