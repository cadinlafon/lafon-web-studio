/* eslint-disable @typescript-eslint/no-explicit-any */
import type { ComponentConfig, Config } from '@puckeditor/core'
import { useRef, useState, type ReactNode } from 'react'
import { sanitizeRichText, safeUrl, videoEmbedUrl, cssClassId } from '../sanitize'
import { styleClass, styleCss, type ResponsiveStyle } from '../style'
import type { BlockContext, FormFieldDef, LinkValue } from '../types'
import { makeFields, type FieldRenderers } from './fields'
import { ICONS, ICON_NAMES } from './icons'
import { EMBED_PROVIDERS, resolveEmbed, sandboxDoc } from '../embeds'

export type AssetValue = string | { url: string; alt?: string; width?: number; height?: number; variants?: { width: number; url: string }[] } | null | undefined

/* ------------------------------------------------------------------ helpers */

const FALLBACK_CTX: BlockContext = {
  mode: 'edit',
  websiteId: '',
  resolveLink: (l) => (typeof l === 'string' ? safeUrl(l) : l && l.kind === 'url' ? safeUrl(l.url) : '#'),
  reusables: {},
  formAction: () => '#',
}

export function getCtx(puck: any): BlockContext {
  return (puck?.metadata?.ctx as BlockContext) || FALLBACK_CTX
}

function Css({ id, style }: { id: string; style?: ResponsiveStyle }) {
  const css = styleCss(id, style)
  return css ? <style dangerouslySetInnerHTML={{ __html: css }} /> : null
}

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

function assetUrl(v: AssetValue): string {
  if (!v) return ''
  const url = typeof v === 'string' ? v : v.url
  const safe = safeUrl(url, { allowData: true })
  return safe === '#' ? '' : safe
}

function srcSet(v: AssetValue): string | undefined {
  if (!v || typeof v === 'string' || !v.variants?.length) return undefined
  return v.variants
    .map((x) => `${safeUrl(x.url)} ${x.width}w`)
    .concat(v.width ? [`${safeUrl(v.url)} ${v.width}w`] : [])
    .join(', ')
}

function Img({ value, alt, className, sizes, eager }: { value: AssetValue; alt?: string; className?: string; sizes?: string; eager?: boolean }) {
  const url = assetUrl(value)
  if (!url) return <div className={cx('lps-placeholder', className)}>Choose an image</div>
  const meta = typeof value === 'object' && value ? value : undefined
  return (
    <img
      className={className}
      src={url}
      srcSet={srcSet(value)}
      sizes={srcSet(value) ? sizes || '100vw' : undefined}
      alt={alt ?? meta?.alt ?? ''}
      width={meta?.width}
      height={meta?.height}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
    />
  )
}

function linkProps(ctx: BlockContext, link: LinkValue | string | undefined | null) {
  const href = ctx.resolveLink(link) || '#'
  const newTab = typeof link === 'object' && link?.kind === 'url' && link.newTab
  return newTab ? { href, target: '_blank', rel: 'noopener noreferrer' } : { href }
}

/** Rich text that may also be legacy plain text (newlines become line breaks). */
function richHtml(value: unknown): string {
  const s = String(value ?? '')
  if (!/<[a-z][^>]*>/i.test(s)) return s.split('\n').map((l) => l.replace(/&(?![a-z#0-9]+;)/gi, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')).join('<br>')
  return sanitizeRichText(s)
}

/** Single-line rich text (headings): paragraphs collapse into line breaks so it fits inside an h1–h6. */
function lineHtml(value: unknown): { html: string; align?: string } {
  const html = richHtml(value)
  const align = /^<p style="[^"]*text-align:(left|right|center|justify)/.exec(html)?.[1]
  return { html: html.replace(/<\/p>\s*<p[^>]*>/g, '<br>').replace(/^<p[^>]*>|<\/p>$/g, ''), align }
}

function RichLine({ value, as: Tag, className }: { value: any; as: any; className?: string }) {
  if (typeof value === 'string' || value == null) {
    const { html, align } = lineHtml(value)
    return <Tag className={cx('lps-line', className)} style={align ? { textAlign: align } : undefined} dangerouslySetInnerHTML={{ __html: html }} />
  }
  return <Tag className={cx('lps-line', className)}>{value}</Tag>
}

function Rich({ value, className }: { value: any; className?: string }) {
  if (typeof value === 'string' || value == null) {
    return <div className={cx('lps-rich', className)} dangerouslySetInnerHTML={{ __html: richHtml(value) }} />
  }
  return <div className={cx('lps-rich', className)}>{value}</div>
}

function Icon({ name, size = 22, color }: { name?: string; size?: number; color?: string }) {
  const C = (name && ICONS[name]) || ICONS.sparkles
  return <C size={size} strokeWidth={1.8} color={color || undefined} aria-hidden />
}

function isBlank(v: unknown) {
  return v === undefined || v === null || v === ''
}

function Btn({ ctx, label, link, variant = 'primary', size, full, id }: { ctx: BlockContext; label: ReactNode; link: any; variant?: string; size?: string; full?: boolean; id?: string }) {
  if (isBlank(label)) return null
  return (
    <a {...linkProps(ctx, link)} id={id} className={cx('lps-btn', `lps-btn-${variant}`, size && size !== 'md' && `lps-btn-${size}`, full && 'lps-btn-full')}>
      {label}
    </a>
  )
}

function SectionHead({ title, subtitle, eyebrow }: { title?: ReactNode; subtitle?: ReactNode; eyebrow?: ReactNode }) {
  if (isBlank(title) && isBlank(subtitle) && isBlank(eyebrow)) return null
  return (
    <div className="lps-section-head">
      {!isBlank(eyebrow) && <span className="lps-eyebrow">{eyebrow}</span>}
      {!isBlank(title) && <h2 className="lps-heading lps-h2">{title}</h2>}
      {!isBlank(subtitle) && <p className="lps-lead">{subtitle}</p>}
    </div>
  )
}

function Section({ id, style, anchor, className, children, as: Tag = 'section', inner = true }: { id: string; style?: ResponsiveStyle; anchor?: string; className?: string; children: ReactNode; as?: any; inner?: boolean }) {
  return (
    <>
      <Css id={id} style={style} />
      <Tag id={anchor ? cssClassId(anchor) : undefined} className={cx('lps-section', className, styleClass(id))}>
        {inner ? <div className="lps-inner">{children}</div> : children}
      </Tag>
    </>
  )
}

/* ------------------------------------------------------------------ config */

type AnyComp = ComponentConfig<any>

export const CATEGORIES = {
  layout: { title: 'Layout', components: ['Section', 'Container', 'Group', 'Columns', 'Grid', 'Spacer', 'Divider'] },
  basic: { title: 'Basic', components: ['Heading', 'Paragraph', 'RichText', 'Button', 'List', 'Icon'] },
  media: { title: 'Media', components: ['Image', 'Gallery', 'Video', 'Graphic', 'Drawing'] },
  embeds: { title: 'Embeds', components: ['Embed', ...EMBED_PROVIDERS.filter((p) => p.kind !== 'custom').map((p) => embedComponentName(p.kind))] },
  sections: {
    title: 'Sections',
    components: ['Header', 'NavigationBar', 'Hero', 'Features', 'CallToAction', 'Testimonials', 'Pricing', 'Faq', 'Stats', 'Logos', 'SocialLinks', 'Footer'],
  },
  forms: { title: 'Forms & pop-ups', components: ['Form', 'ContactForm', 'SignupForm', 'Popup'] },
  advanced: { title: 'Advanced', components: ['CustomHtml', 'ReusableRef'] },
}

/** Puck component name for an embed service ("googlemaps" → "EmbedGooglemaps"). */
export function embedComponentName(kind: string): string {
  return `Embed${kind[0].toUpperCase()}${kind.slice(1)}`
}

function EmbedView({ id, kind, code, height, title, style, puck }: any) {
  const ctx = getCtx(puck)
  const edit = ctx.mode === 'edit'
  const r = resolveEmbed(kind, code)
  const px = /^\d{2,4}(px)?$/.test(String(height || '').trim()) ? `${parseInt(height, 10)}px` : ''
  let body: ReactNode = null
  if (r.type === 'empty' || r.type === 'error') {
    if (!edit) return <></>
    const p = r.provider
    body = (
      <div className="lps-placeholder lps-embed-empty">
        <div>
          <strong>{p ? p.label : 'Embed'}</strong>
          <div>{r.type === 'error' ? r.message : p ? p.hint : 'Paste any embed code or link in the Embed code field. YouTube, Spotify, Google Maps, Calendly and more are detected automatically.'}</div>
        </div>
      </div>
    )
  } else if (r.type === 'iframe') {
    const sized = px || (r.aspect ? '' : `${r.height || 400}px`)
    body = (
      <div className={cx('lps-embed', !sized && 'lps-ratio')} style={sized ? undefined : { aspectRatio: r.aspect }}>
        <iframe
          src={r.src}
          title={title || r.provider.label}
          loading="lazy"
          allow={r.allow}
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          style={sized ? { height: sized } : undefined}
        />
        {edit && <div className="lps-embed-cover" aria-hidden />}
      </div>
    )
  } else {
    body = (
      <div className="lps-embed">
        <iframe
          title={title || 'Embedded content'}
          // No allow-same-origin: pasted code can never reach the page, the site or the editor.
          sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms allow-presentation"
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          srcDoc={sandboxDoc(r.html)}
          style={{ height: px || `${r.height || 400}px` }}
          loading="lazy"
        />
        {edit && <div className="lps-embed-cover" aria-hidden />}
      </div>
    )
  }
  return (
    <>
      <Css id={id} style={style} />
      <div className={styleClass(id)}>{body}</div>
    </>
  )
}


/* ------------------------------------------------------------------ graphics, drawings, pop-ups */

const COLOR_RE = /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%deg]+\)|[a-z]{3,20})$/i
export const safeColor = (c: unknown, fallback = 'currentColor') => (typeof c === 'string' && COLOR_RE.test(c.trim()) ? c.trim() : fallback)

/** An SVG as an <img> data URI: browsers never run scripts inside SVG images, so pasted art stays inert. */
export function svgDataUri(svg: unknown, color?: string): string {
  let s = String(svg || '').trim()
  if (!/^<svg[\s>]/i.test(s) || s.length > 200_000) return ''
  if (!/\sxmlns=/.test(s)) s = s.replace(/^<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"')
  if (color) s = s.replace(/currentColor/g, safeColor(color, '#111111'))
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(s)}`
}

export type Stroke = { d: string; c: string; w: number; o?: number }
const PATH_RE = /^[ML][\d\s.,ML-]{0,20000}$/
export const cleanStrokes = (v: unknown): Stroke[] =>
  (Array.isArray(v) ? v : [])
    .filter((x: any) => x && typeof x.d === 'string' && PATH_RE.test(x.d))
    .slice(0, 2000)
    .map((x: any) => ({ d: x.d, c: safeColor(x.c, '#111111'), w: Math.min(80, Math.max(1, Number(x.w) || 4)), o: Math.min(1, Math.max(0.05, Number(x.o) || 1)) }))

const ASPECTS: [string, string][] = [['5/2', 'Wide banner'], ['2/1', '2:1'], ['16/9', '16:9'], ['4/3', '4:3'], ['1/1', 'Square'], ['3/4', 'Portrait']]
const aspectHeight = (a: string) => {
  const [w, h] = String(a || '2/1').split('/').map(Number)
  return w > 0 && h > 0 ? Math.round((1000 * h) / w) : 500
}

function DrawingView({ id, strokes, aspect, background, style, puck }: any) {
  const ctx = getCtx(puck)
  const vh = aspectHeight(aspect)
  const list = cleanStrokes(strokes)
  const tool = ctx.mode === 'edit' ? ctx.drawTool : null
  const [live, setLive] = useState<Stroke | null>(null)
  const pts = useRef<number[][]>([])
  const svgRef = useRef<any>(null)
  const point = (e: React.PointerEvent) => {
    const r = svgRef.current.getBoundingClientRect()
    return [Math.round(((e.clientX - r.left) / r.width) * 1000), Math.round(((e.clientY - r.top) / r.height) * vh)]
  }
  const toD = (p: number[][]) => p.map((q, i) => `${i ? 'L' : 'M'}${q[0]} ${q[1]}`).join(' ')
  const erase = (p: number[]) => {
    const keep = list.filter((st) => {
      const nums = st.d.match(/-?\d+(\.\d+)?/g)?.map(Number) || []
      for (let i = 0; i + 1 < nums.length; i += 2) if (Math.hypot(nums[i] - p[0], nums[i + 1] - p[1]) < 14 + st.w) return false
      return true
    })
    if (keep.length !== list.length) ctx.updateProps?.(id, { strokes: keep })
  }
  const commit = () => {
    const p = pts.current
    pts.current = []
    if (live && p.length) ctx.updateProps?.(id, { strokes: [...list, { ...live, d: toD(p.length === 1 ? [p[0], [p[0][0] + 1, p[0][1]]] : p) }] })
    setLive(null)
  }
  const handlers = tool
    ? {
        onPointerDown: (e: React.PointerEvent) => {
          e.preventDefault()
          e.stopPropagation()
          ;(e.target as any).setPointerCapture?.(e.pointerId)
          const p = point(e)
          if (tool.tool === 'eraser') return erase(p)
          pts.current = [p]
          const w = tool.tool === 'highlighter' ? tool.size * 4 : tool.tool === 'marker' ? tool.size * 2 : tool.size
          setLive({ d: toD(pts.current), c: tool.color, w, o: tool.tool === 'highlighter' ? 0.35 : 1 })
        },
        onPointerMove: (e: React.PointerEvent) => {
          if (tool.tool === 'eraser') return e.buttons === 1 && erase(point(e))
          if (!live) return
          const p = point(e)
          const last = pts.current[pts.current.length - 1]
          if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 2) return
          pts.current.push(p)
          setLive({ ...live, d: toD(pts.current) })
        },
        onPointerUp: () => commit(),
        onPointerCancel: () => commit(),
        onLostPointerCapture: () => commit(),
        onPointerLeave: () => commit(),
      }
    : {}
  const shown = live ? [...list, live] : list
  return (
    <>
      <Css id={id} style={style} />
      <div className={cx('lps-drawing', styleClass(id), tool && 'lps-drawing-active')} style={{ background: background ? safeColor(background, 'transparent') : undefined }}>
        <svg
          ref={(el) => {
            svgRef.current = el
            if (tool && el) ctx.interactive?.(el as unknown as HTMLElement)
          }}
          viewBox={`0 0 1000 ${vh}`}
          role="img"
          aria-label="Drawing"
          style={{ cursor: tool ? (tool.tool === 'eraser' ? 'cell' : 'crosshair') : undefined, touchAction: tool ? 'none' : undefined }}
          {...handlers}
        >
          {shown.map((st, i) => (
            <path key={i} d={st.d} fill="none" stroke={st.c} strokeWidth={st.w} strokeOpacity={st.o} strokeLinecap="round" strokeLinejoin="round" />
          ))}
        </svg>
        {ctx.mode === 'edit' && !list.length && !live && <div className="lps-drawing-hint">{tool ? 'Draw here' : 'Open the Draw panel to sketch here'}</div>}
      </div>
    </>
  )
}

const POPUP_SCRIPT = `(function(s){var el=s.previousElementSibling;if(!el)return;var id=el.getAttribute('data-name')||'',t=el.getAttribute('data-trigger'),f=el.getAttribute('data-freq'),k='lps-popup-'+id;
function seen(){try{return f==='once'?localStorage.getItem(k):f==='session'?sessionStorage.getItem(k):null}catch(e){return null}}
function mark(){try{if(f==='once')localStorage.setItem(k,'1');if(f==='session')sessionStorage.setItem(k,'1')}catch(e){}}
function open(force){if(!force&&seen())return;el.hidden=false;setTimeout(function(){el.classList.add('lps-open')},16);mark();var b=el.querySelector('input,textarea,select,button:not(.lps-popup-close),a');if(b)setTimeout(function(){b.focus()},60)}
function close(){el.classList.remove('lps-open');setTimeout(function(){el.hidden=true},200)}
el.addEventListener('click',function(e){if(e.target.closest('[data-close]'))close()});
document.addEventListener('keydown',function(e){if(e.key==='Escape'&&!el.hidden)close()});
document.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a[href]');if(a&&id&&(a.getAttribute('href')||'').split('#')[1]===id){e.preventDefault();open(true)}});
if(t==='delay')setTimeout(open,(parseFloat(el.getAttribute('data-delay'))||5)*1000);
if(t==='load')open();
if(t==='scroll'){var p=parseFloat(el.getAttribute('data-scroll'))||50;var h=function(){var d=document.documentElement;if((scrollY+innerHeight)/d.scrollHeight*100>=p){open();removeEventListener('scroll',h)}};addEventListener('scroll',h,{passive:true})}
if(t==='exit'){var x=function(e){if(!e.relatedTarget&&e.clientY<12){open();document.removeEventListener('mouseout',x)}};document.addEventListener('mouseout',x)}
var hs=location.hash.slice(1);if(hs&&(hs===id||(hs.indexOf('form-')===0&&el.querySelector('#'+CSS.escape(hs)))))open(true)})(document.currentScript)`

const TRIGGER_LABEL: Record<string, string> = { click: 'when a link to #name is clicked', load: 'as soon as the page loads', delay: 'after a delay', scroll: 'after scrolling', exit: 'when the visitor is about to leave' }

function PopupView({ id, name, trigger, delay, scroll, frequency, position, width, showClose, content: Content, style, puck }: any) {
  const ctx = getCtx(puck)
  const slug = String(name || '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)
  if (ctx.mode === 'edit')
    return (
      <div className="lps-popup-edit">
        <div className="lps-popup-edit-bar">
          Pop-up{slug ? ` #${slug}` : ''} · opens {TRIGGER_LABEL[trigger] || TRIGGER_LABEL.click}
          {trigger === 'delay' ? ` (${Number(delay) || 5}s)` : trigger === 'scroll' ? ` (${Number(scroll) || 50}%)` : ''}
        </div>
        <Css id={id} style={style} />
        <div className={cx('lps-popup-box', styleClass(id))} style={{ maxWidth: Number(width) || 520, margin: '0 auto' }}>
          <Content minEmptyHeight={120} />
        </div>
      </div>
    )
  return (
    <>
      <Css id={id} style={style} />
      <div className={cx('lps-popup', `lps-popup-${['center', 'bottom-right', 'bottom-left', 'top', 'bottom'].includes(position) ? position : 'center'}`)} hidden role="dialog" aria-modal="true" aria-label={slug || 'Pop-up'} data-name={slug} data-trigger={trigger || 'click'} data-delay={Number(delay) || 5} data-scroll={Number(scroll) || 50} data-freq={frequency || 'session'}>
        <div className="lps-popup-backdrop" data-close="" />
        <div className={cx('lps-popup-box', styleClass(id))} style={{ maxWidth: Number(width) || 520 }}>
          {showClose !== false && (
            <button type="button" className="lps-popup-close" data-close="" aria-label="Close">
              ×
            </button>
          )}
          <Content />
        </div>
      </div>
      <script dangerouslySetInnerHTML={{ __html: POPUP_SCRIPT }} />
    </>
  )
}

const FORM_FIELD_TYPES: [string, string][] = [
  ['text', 'Short text'], ['email', 'Email'], ['tel', 'Phone'], ['textarea', 'Long text'], ['select', 'Dropdown'], ['radio', 'Multiple choice'], ['checkbox', 'Checkbox'], ['number', 'Number'], ['date', 'Date'], ['time', 'Time'], ['url', 'Website / URL'],
]

export function createConfig(renderers: FieldRenderers = {}): Config {
  const f = makeFields(renderers)
  const linkArray = (label: string) => ({
    type: 'array' as const,
    label,
    arrayFields: { label: f.text('Label'), link: f.link('Link') },
    defaultItemProps: { label: 'Link', link: { kind: 'url', url: '#' } },
    getItemSummary: (i: any) => i?.label || 'Link',
  })

  const components: Record<string, AnyComp> = {
    /* ---------------------------------------------------------- layout */
    Section: {
      label: 'Section',
      fields: { content: f.slot(), anchor: f.text('Anchor ID (for #links)'), style: f.style() },
      defaultProps: { content: [], anchor: '', style: {} },
      render: ({ id, content: Content, anchor, style }) => (
        <Section id={id} style={style} anchor={anchor}>
          <Content className="lps-stack" minEmptyHeight={120} />
        </Section>
      ),
    },
    Container: {
      label: 'Container',
      fields: {
        content: f.slot(),
        direction: f.radio('Direction', [['column', 'Vertical'], ['row', 'Horizontal']]),
        alignItems: f.select('Align items', [['stretch', 'Stretch'], ['flex-start', 'Start'], ['center', 'Center'], ['flex-end', 'End']]),
        justify: f.select('Justify', [['flex-start', 'Start'], ['center', 'Center'], ['flex-end', 'End'], ['space-between', 'Space between']]),
        style: f.style(),
      },
      defaultProps: { content: [], direction: 'column', alignItems: 'stretch', justify: 'flex-start', style: {} },
      render: ({ id, content: Content, direction, alignItems, justify, style }) => (
        <>
          <Css id={id} style={style} />
          <Content
            className={cx('lps-container', direction === 'row' && 'lps-row', styleClass(id))}
            style={{ alignItems, justifyContent: justify }}
            minEmptyHeight={80}
          />
        </>
      ),
    },
    Columns: {
      label: 'Columns',
      fields: {
        count: f.select('Columns', [['1', '1'], ['2', '2'], ['3', '3'], ['4', '4']]),
        stackOn: f.select('Stack columns on', [['mobile', 'Mobile'], ['tablet', 'Tablet & mobile'], ['never', 'Never']]),
        col1: f.slot(),
        col2: f.slot(),
        col3: f.slot(),
        col4: f.slot(),
        style: f.style('Style', { columns: true }),
      },
      defaultProps: { count: '2', stackOn: 'mobile', col1: [], col2: [], col3: [], col4: [], style: {} },
      render: ({ id, count, stackOn, col1: C1, col2: C2, col3: C3, col4: C4, style }) => {
        const n = Math.min(4, Math.max(1, Number(count) || 2))
        const cols = [C1, C2, C3, C4].slice(0, n)
        return (
          <>
            <Css id={id} style={style} />
            <div className={cx('lps-columns', stackOn !== 'never' && `lps-stack-${stackOn}`, styleClass(id))} style={{ ['--cols-d' as any]: n }}>
              {cols.map((Col: any, i: number) => (
                <Col key={i} minEmptyHeight={80} />
              ))}
            </div>
          </>
        )
      },
    },
    Grid: {
      label: 'Grid',
      fields: { items: f.slot(), columns: f.number('Columns (desktop)', 1, 6, 1), style: f.style('Style', { columns: true }) },
      defaultProps: { items: [], columns: 3, style: {} },
      render: ({ id, items: Items, columns, style }) => (
        <>
          <Css id={id} style={style} />
          <Items className={cx('lps-grid', styleClass(id))} style={{ ['--cols-d' as any]: columns || 3 }} minEmptyHeight={80} />
        </>
      ),
    },
    Spacer: {
      label: 'Spacer',
      fields: { height: f.text('Height (e.g. 48px)'), style: f.style() },
      defaultProps: { height: '48px', style: {} },
      render: ({ id, height, style }) => (
        <>
          <Css id={id} style={style} />
          <div aria-hidden className={styleClass(id)} style={{ height: height || '48px' }} />
        </>
      ),
    },
    Divider: {
      label: 'Divider',
      fields: { color: f.color('Line color'), thickness: f.text('Thickness (e.g. 1px)'), style: f.style() },
      defaultProps: { color: '', thickness: '1px', style: {} },
      render: ({ id, color, thickness, style }) => (
        <>
          <Css id={id} style={style} />
          <hr className={cx('lps-divider', styleClass(id))} style={{ borderTopColor: color || undefined, borderTopWidth: thickness || undefined }} />
        </>
      ),
    },

    /* ---------------------------------------------------------- basic */
    Heading: {
      label: 'Heading',
      fields: {
        text: f.rich('Text', 'line'),
        level: f.select('Level', [['h1', 'H1'], ['h2', 'H2'], ['h3', 'H3'], ['h4', 'H4'], ['h5', 'H5'], ['h6', 'H6']]),
        style: f.style(),
      },
      defaultProps: { text: 'A clear, confident headline', level: 'h2', style: {} },
      render: ({ id, text, level, style }) => {
        const Tag = (['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].includes(level) ? level : 'h2') as any
        return (
          <>
            <Css id={id} style={style} />
            <RichLine as={Tag} value={text} className={cx('lps-heading', `lps-${Tag}`, styleClass(id))} />
          </>
        )
      },
    },
    Paragraph: {
      label: 'Paragraph',
      fields: { text: f.rich('Text'), muted: f.bool('Muted color'), style: f.style() },
      defaultProps: { text: 'Write a short paragraph that explains what you do and why it matters.', muted: false, style: {} },
      render: ({ id, text, muted, style }) => (
        <>
          <Css id={id} style={style} />
          <Rich value={text} className={cx('lps-text', muted && 'lps-muted', styleClass(id))} />
        </>
      ),
    },
    RichText: {
      label: 'Rich text',
      fields: { content: f.rich('Content'), style: f.style() },
      defaultProps: { content: '<p>Rich text with <strong>bold</strong>, <em>italic</em> and <a href="#">links</a>.</p>', style: {} },
      render: ({ id, content, style }) => (
        <>
          <Css id={id} style={style} />
          <Rich value={content} className={styleClass(id)} />
        </>
      ),
    },
    Button: {
      label: 'Button',
      fields: {
        label: f.text('Label', true),
        link: f.link(),
        variant: f.select('Variant', [['primary', 'Primary'], ['secondary', 'Secondary'], ['outline', 'Outline'], ['ghost', 'Ghost']]),
        size: f.radio('Size', [['sm', 'S'], ['md', 'M'], ['lg', 'L']]),
        fullWidth: f.bool('Full width'),
        style: f.style(),
      },
      defaultProps: { label: 'Get started', link: { kind: 'url', url: '#' }, variant: 'primary', size: 'md', fullWidth: false, style: {} },
      render: ({ id, label, link, variant, size, fullWidth, style, puck }) => {
        const ctx = getCtx(puck)
        return (
          <>
            <Css id={id} style={style} />
            <div className={styleClass(id)}>
              <Btn ctx={ctx} label={label} link={link} variant={variant} size={size} full={fullWidth} />
            </div>
          </>
        )
      },
    },
    List: {
      label: 'List',
      fields: {
        items: { type: 'array', label: 'Items', arrayFields: { text: f.text('Text') }, defaultItemProps: { text: 'List item' }, getItemSummary: (i: any) => i?.text || 'Item' },
        ordered: f.bool('Numbered'),
        marker: f.select('Marker', [['disc', 'Bullet'], ['check', 'Checkmark'], ['none', 'None']]),
        style: f.style(),
      },
      defaultProps: { items: [{ text: 'First point' }, { text: 'Second point' }, { text: 'Third point' }], ordered: false, marker: 'check', style: {} },
      render: ({ id, items, ordered, marker, style }) => {
        const Tag = ordered ? 'ol' : 'ul'
        return (
          <>
            <Css id={id} style={style} />
            <Tag className={cx('lps-list', !ordered && marker !== 'disc' && `lps-list-${marker}`, styleClass(id))}>
              {(items || []).map((it: any, i: number) => (
                <li key={i}>{it.text}</li>
              ))}
            </Tag>
          </>
        )
      },
    },
    Icon: {
      label: 'Icon',
      fields: { name: f.icon('Icon'), size: f.number('Size (px)', 12, 160, 2), color: f.color('Color'), badge: f.bool('Tinted badge'), style: f.style() },
      defaultProps: { name: 'sparkles', size: 28, color: '', badge: false, style: {} },
      render: ({ id, name, size, color, badge, style }) => (
        <>
          <Css id={id} style={style} />
          <span className={cx('lps-icon', badge && 'lps-icon-badge', styleClass(id))}>
            <Icon name={name} size={size} color={color} />
          </span>
        </>
      ),
    },

    /* ---------------------------------------------------------- media */
    Image: {
      label: 'Image',
      fields: {
        src: f.asset('Image'),
        alt: f.text('Alt text (describe the image)'),
        caption: f.text('Caption'),
        aspect: f.select('Aspect ratio', [['auto', 'Original'], ['16/9', '16:9'], ['4/3', '4:3'], ['1/1', 'Square'], ['3/4', 'Portrait 3:4'], ['21/9', 'Wide 21:9']]),
        fit: f.radio('Fit', [['cover', 'Fill'], ['contain', 'Fit']]),
        position: f.select('Focal point', [['center', 'Center'], ['top', 'Top'], ['bottom', 'Bottom'], ['left', 'Left'], ['right', 'Right']]),
        link: f.link('Link (optional)'),
        priority: f.bool('Load immediately (above the fold)'),
        style: f.style(),
      },
      defaultProps: { src: '', alt: '', caption: '', aspect: 'auto', fit: 'cover', position: 'center', link: null, priority: false, style: {} },
      render: ({ id, src, alt, caption, aspect, fit, position, link, priority, style, puck }) => {
        const ctx = getCtx(puck)
        const img = <Img value={src} alt={alt} className="lps-img" eager={priority} />
        const framed =
          aspect && aspect !== 'auto' ? (
            <div className="lps-ratio" style={{ aspectRatio: aspect }}>
              {img}
            </div>
          ) : (
            img
          )
        const hasLink = link && (typeof link === 'string' ? link : link.kind === 'page' || (link.url && link.url !== '#'))
        return (
          <>
            <Css id={id} style={style} />
            <style dangerouslySetInnerHTML={{ __html: `.${styleClass(id)} img{object-fit:${fit === 'contain' ? 'contain' : 'cover'};object-position:${['top', 'bottom', 'left', 'right'].includes(position) ? position : 'center'}}` }} />
            <figure className={cx('lps-figure', styleClass(id))}>
              {hasLink ? <a {...linkProps(ctx, link)}>{framed}</a> : framed}
              {!isBlank(caption) && <figcaption>{caption}</figcaption>}
            </figure>
          </>
        )
      },
    },
    Gallery: {
      label: 'Image gallery',
      fields: {
        images: {
          type: 'array',
          label: 'Images',
          arrayFields: { src: f.asset('Image'), alt: f.text('Alt text'), caption: f.text('Caption') },
          defaultItemProps: { src: '', alt: '', caption: '' },
          getItemSummary: (i: any, idx?: number) => i?.alt || i?.caption || `Image ${(idx ?? 0) + 1}`,
        },
        columns: f.number('Columns', 1, 6, 1),
        aspect: f.select('Aspect ratio', [['1/1', 'Square'], ['4/3', '4:3'], ['16/9', '16:9'], ['3/4', 'Portrait']]),
        style: f.style('Style', { columns: true }),
      },
      defaultProps: { images: [{ src: '', alt: '' }, { src: '', alt: '' }, { src: '', alt: '' }], columns: 3, aspect: '4/3', style: {} },
      render: ({ id, images, columns, aspect, style }) => (
        <>
          <Css id={id} style={style} />
          <div className={cx('lps-gallery', styleClass(id))} style={{ ['--cols-d' as any]: columns || 3 }}>
            {(images || []).map((im: any, i: number) => (
              <figure className="lps-figure" key={i}>
                <div className="lps-ratio" style={{ aspectRatio: aspect || '4/3' }}>
                  <Img value={im.src} alt={im.alt} sizes="(max-width:639px) 50vw, 33vw" />
                </div>
                {!isBlank(im.caption) && <figcaption>{im.caption}</figcaption>}
              </figure>
            ))}
          </div>
        </>
      ),
    },
    Video: {
      label: 'Video',
      fields: {
        url: f.text('YouTube, Vimeo or Loom URL'),
        file: f.asset('…or an uploaded video', 'video'),
        title: f.text('Accessible title'),
        aspect: f.select('Aspect ratio', [['16/9', '16:9'], ['4/3', '4:3'], ['1/1', 'Square'], ['9/16', 'Vertical']]),
        style: f.style(),
      },
      defaultProps: { url: '', file: '', title: 'Video', aspect: '16/9', style: {} },
      render: ({ id, url, file, title, aspect, style }) => {
        const embed = url ? videoEmbedUrl(url) : null
        const fileUrl = assetUrl(file)
        return (
          <>
            <Css id={id} style={style} />
            <div className={styleClass(id)}>
              {fileUrl ? (
                <div className="lps-ratio" style={{ aspectRatio: aspect || '16/9' }}>
                  <video src={fileUrl} controls preload="metadata" playsInline title={title} />
                </div>
              ) : embed ? (
                <div className="lps-ratio" style={{ aspectRatio: aspect || '16/9' }}>
                  <iframe src={embed} title={title || 'Video'} loading="lazy" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
                </div>
              ) : (
                <div className="lps-placeholder">{url ? 'Unsupported video URL — use YouTube, Vimeo or Loom' : 'Paste a video URL or choose an uploaded video'}</div>
              )}
            </div>
          </>
        )
      },
    },

    /* ---------------------------------------------------------- groups & graphics */
    Group: {
      label: 'Group',
      fields: {
        items: f.slot(),
        direction: f.radio('Direction', [['column', 'Stacked'], ['row', 'Side by side']]),
        gap: f.select('Spacing', [['0', 'None'], ['8px', 'Small'], ['16px', 'Medium'], ['32px', 'Large']]),
        alignItems: f.select('Align', [['stretch', 'Stretch'], ['flex-start', 'Start'], ['center', 'Center'], ['flex-end', 'End']]),
        wrap: f.bool('Wrap onto new lines'),
        style: f.style(),
      },
      defaultProps: { items: [], direction: 'column', gap: '16px', alignItems: 'stretch', wrap: true, style: {} },
      render: ({ id, items: Items, direction, gap, alignItems, wrap, style }) => (
        <>
          <Css id={id} style={style} />
          <Items className={cx('lps-group', styleClass(id))} style={{ display: 'flex', flexDirection: direction === 'row' ? 'row' : 'column', gap: gap || '16px', alignItems, flexWrap: direction === 'row' && wrap ? 'wrap' : undefined }} minEmptyHeight={60} />
        </>
      ),
    },
    Graphic: {
      label: 'Graphic',
      fields: {
        svg: f.textarea('SVG'),
        color: f.color('Color'),
        size: f.number('Width (px)', 8, 2000, 1),
        align: f.radio('Align', [['left', 'Left'], ['center', 'Center'], ['right', 'Right']]),
        rotate: f.number('Rotate (°)', -360, 360, 1),
        flip: f.bool('Flip horizontally'),
        opacity: f.number('Opacity (0–1)', 0, 1, 0.05),
        alt: f.text('Alt text (blank = decorative)'),
        link: f.link('Link (optional)'),
        style: f.style(),
      },
      defaultProps: { svg: '<svg viewBox="0 0 100 100"><rect width="100" height="100" rx="12" fill="currentColor"/></svg>', color: '#7c3aed', size: 120, align: 'center', rotate: 0, flip: false, opacity: 1, alt: '', link: null, style: {} },
      render: ({ id, svg, color, size, align, rotate, flip, opacity, alt, link, style, puck }) => {
        const ctx = getCtx(puck)
        const src = svgDataUri(svg, color)
        const img = src ? (
          <img src={src} alt={alt || ''} width={Number(size) || 120} style={{ width: Number(size) || 120, maxWidth: '100%', height: 'auto', transform: `${rotate ? `rotate(${Number(rotate)}deg)` : ''}${flip ? ' scaleX(-1)' : ''}` || undefined, opacity: opacity === undefined || opacity === '' ? undefined : Number(opacity) }} loading="lazy" />
        ) : (
          <div className="lps-placeholder">Paste an SVG or pick an element</div>
        )
        const href = link ? ctx.resolveLink(link) : ''
        return (
          <>
            <Css id={id} style={style} />
            <div className={cx('lps-graphic', styleClass(id))} style={{ textAlign: align || 'center' }}>
              {href ? <a href={href}>{img}</a> : img}
            </div>
          </>
        )
      },
    },
    Drawing: {
      label: 'Drawing',
      fields: {
        aspect: f.select('Shape', ASPECTS),
        background: f.color('Background'),
        style: f.style(),
      },
      defaultProps: { strokes: [], aspect: '2/1', background: '', style: {} },
      render: (props: any) => <DrawingView {...props} />,
    },
    Popup: {
      label: 'Pop-up',
      fields: {
        content: f.slot(),
        name: f.text('Pop-up name (links to #name open it)'),
        trigger: f.select('Open', [['click', 'When a button/link to #name is clicked'], ['delay', 'After a delay'], ['load', 'Right away'], ['scroll', 'After scrolling down'], ['exit', 'When leaving (exit intent)']]),
        delay: f.number('Delay (seconds)', 0, 120, 1),
        scroll: f.number('Scroll depth (%)', 5, 100, 5),
        frequency: f.radio('Show', [['always', 'Every time'], ['session', 'Once per visit'], ['once', 'Only once']]),
        position: f.select('Position', [['center', 'Center'], ['bottom-right', 'Bottom right'], ['bottom-left', 'Bottom left'], ['top', 'Top bar'], ['bottom', 'Bottom bar']]),
        width: f.number('Max width (px)', 240, 1200, 10),
        showClose: f.bool('Show close button'),
        style: f.style(),
      },
      defaultProps: {
        content: [],
        name: 'newsletter',
        trigger: 'delay',
        delay: 5,
        scroll: 50,
        frequency: 'session',
        position: 'center',
        width: 520,
        showClose: true,
        style: { base: { backgroundColor: '#ffffff', paddingTop: '32px', paddingBottom: '32px', paddingLeft: '32px', paddingRight: '32px', borderRadius: '16px' } },
      },
      render: (props: any) => <PopupView {...props} />,
    },
    Form: {
      label: 'Custom form',
      fields: {
        title: f.text('Title', true),
        subtitle: f.textarea('Subtitle', true),
        formName: f.text('Form name (shown in submissions)'),
        fields: {
          type: 'array',
          label: 'Fields',
          arrayFields: {
            label: f.text('Label'),
            name: f.text('Field key (letters, numbers, _)'),
            type: f.select('Type', FORM_FIELD_TYPES),
            required: f.bool('Required'),
            half: f.bool('Half width'),
            placeholder: f.text('Placeholder'),
            options: f.textarea('Choices (one per line)'),
            help: f.text('Help text'),
          },
          defaultItemProps: { label: 'New field', name: '', type: 'text', required: false, half: false, placeholder: '', options: '', help: '' },
          getItemSummary: (i: any) => `${i?.label || 'Field'} · ${FORM_FIELD_TYPES.find((t) => t[0] === i?.type)?.[1] || 'Text'}`,
        } as any,
        submitLabel: f.text('Submit button'),
        buttonAlign: f.radio('Button', [['left', 'Left'], ['center', 'Center'], ['full', 'Full width']]),
        successMessage: f.textarea('Success message'),
        anchor: f.text('Anchor ID'),
        style: f.style(),
      },
      defaultProps: {
        title: 'Request a quote',
        subtitle: 'Tell us a little about your project.',
        formName: 'Quote request',
        fields: [
          { label: 'First name', name: 'first_name', type: 'text', required: true, half: true },
          { label: 'Last name', name: 'last_name', type: 'text', required: false, half: true },
          { label: 'Email', name: 'email', type: 'email', required: true, half: true },
          { label: 'Phone', name: 'phone', type: 'tel', required: false, half: true },
          { label: 'Service', name: 'service', type: 'select', required: true, options: 'Design\nDevelopment\nSomething else' },
          { label: 'Budget', name: 'budget', type: 'radio', required: false, options: 'Under $1k\n$1k–$5k\n$5k+' },
          { label: 'Details', name: 'details', type: 'textarea', required: false },
        ],
        submitLabel: 'Send request',
        buttonAlign: 'full',
        successMessage: 'Thanks! We’ll be in touch soon.',
        anchor: '',
        style: {},
      },
      render: ({ id, title, subtitle, fields, submitLabel, buttonAlign, successMessage, anchor, style, puck }) => {
        const ctx = getCtx(puck)
        return (
          <Section id={id} style={style} anchor={anchor || undefined}>
            {(!isBlank(title) || !isBlank(subtitle)) && <SectionHead title={title} subtitle={subtitle} />}
            <FormBody ctx={ctx} id={id} fields={normalizeFormFields(fields)} submitLabel={submitLabel} successMessage={successMessage} grid buttonAlign={buttonAlign} />
          </Section>
        )
      },
    },

    /* ---------------------------------------------------------- embeds */
    Embed: {
      label: 'Embed code',
      fields: {
        code: { type: 'textarea', label: 'Embed code or link', placeholder: 'Paste an <iframe>, <script> embed or a share link' } as any,
        height: { type: 'text', label: 'Height (px, blank = automatic)', placeholder: '400' } as any,
        title: f.text('Accessible title'),
        style: f.style(),
      },
      defaultProps: { kind: 'auto', code: '', height: '', title: '', style: {} },
      render: (props: any) => <EmbedView {...props} kind="auto" />,
    },
    ...Object.fromEntries(
      EMBED_PROVIDERS.filter((p) => p.kind !== 'custom').map((p) => [
        embedComponentName(p.kind),
        {
          label: p.label,
          fields: {
            code: { type: 'textarea', label: p.kind === 'googlemaps' ? 'Address, Maps link or embed code' : `${p.label} link or embed code`, placeholder: p.example } as any,
            height: { type: 'text', label: p.aspect ? 'Height (px, blank = fit width)' : `Height (px, blank = ${p.height})`, placeholder: String(p.height || '') } as any,
            title: f.text('Accessible title'),
            style: f.style(),
          },
          defaultProps: { code: '', height: '', title: '', style: {} },
          render: (props: any) => <EmbedView {...props} kind={p.kind} />,
        } as AnyComp,
      ]),
    ),

    /* ---------------------------------------------------------- sections */
    Header: {
      label: 'Header',
      fields: {
        logoText: f.text('Logo text', true),
        logoImage: f.asset('Logo image'),
        logoLink: f.link('Logo link'),
        links: linkArray('Navigation links'),
        ctaLabel: f.text('Button label'),
        ctaLink: f.link('Button link'),
        sticky: f.bool('Stick to top on scroll'),
        style: f.style(),
      },
      defaultProps: {
        logoText: 'Brand',
        logoImage: '',
        logoLink: { kind: 'url', url: '#' },
        links: [
          { label: 'Features', link: { kind: 'url', url: '#features' } },
          { label: 'Pricing', link: { kind: 'url', url: '#pricing' } },
          { label: 'Contact', link: { kind: 'url', url: '#contact' } },
        ],
        ctaLabel: 'Get started',
        ctaLink: { kind: 'url', url: '#' },
        sticky: true,
        style: {},
      },
      render: ({ id, logoText, logoImage, logoLink, links, ctaLabel, ctaLink, sticky, style, puck }) => {
        const ctx = getCtx(puck)
        const toggleId = `menu-${cssClassId(id)}`
        return (
          <>
            <Css id={id} style={style} />
            <header className={cx('lps-header', sticky && 'lps-sticky', styleClass(id))}>
              <div className="lps-header-inner">
                <a className="lps-logo" {...linkProps(ctx, logoLink)}>
                  {assetUrl(logoImage) ? <Img value={logoImage} alt={typeof logoText === 'string' ? logoText : 'Logo'} eager /> : null}
                  {!isBlank(logoText) && <span>{logoText}</span>}
                </a>
                <input type="checkbox" id={toggleId} className="lps-menu-toggle lps-sr" aria-label="Toggle menu" />
                <label htmlFor={toggleId} className="lps-menu-btn" aria-hidden>
                  <span />
                  <span />
                  <span />
                </label>
                <div className="lps-nav-wrap">
                  <nav className="lps-nav" aria-label="Main">
                    {(links || []).map((l: any, i: number) => (
                      <a key={i} {...linkProps(ctx, l.link)}>
                        {l.label}
                      </a>
                    ))}
                  </nav>
                  <Btn ctx={ctx} label={ctaLabel} link={ctaLink} size="sm" />
                </div>
              </div>
            </header>
          </>
        )
      },
    },
    NavigationBar: {
      label: 'Navigation bar',
      fields: { links: linkArray('Links'), align: f.radio('Align', [['flex-start', 'Left'], ['center', 'Center'], ['flex-end', 'Right']]), style: f.style() },
      defaultProps: { links: [{ label: 'Home', link: { kind: 'url', url: '#' } }, { label: 'About', link: { kind: 'url', url: '#' } }], align: 'center', style: {} },
      render: ({ id, links, align, style, puck }) => {
        const ctx = getCtx(puck)
        return (
          <>
            <Css id={id} style={style} />
            <nav className={cx('lps-navbar lps-nav', styleClass(id))} style={{ justifyContent: align }} aria-label="Secondary">
              {(links || []).map((l: any, i: number) => (
                <a key={i} {...linkProps(ctx, l.link)}>
                  {l.label}
                </a>
              ))}
            </nav>
          </>
        )
      },
    },
    Hero: {
      label: 'Hero',
      fields: {
        layout: f.select('Layout', [['centered', 'Centered'], ['split', 'Text + image'], ['background', 'Background image']]),
        eyebrow: f.text('Eyebrow', true),
        title: f.text('Title', true),
        subtitle: f.textarea('Subtitle', true),
        primaryLabel: f.text('Primary button'),
        primaryLink: f.link('Primary link'),
        secondaryLabel: f.text('Secondary button'),
        secondaryLink: f.link('Secondary link'),
        image: f.asset('Image'),
        anchor: f.text('Anchor ID'),
        style: f.style(),
      },
      defaultProps: {
        layout: 'centered',
        eyebrow: 'New',
        title: 'Build something people love',
        subtitle: 'A short, specific promise that tells visitors exactly what they get and why it is different.',
        primaryLabel: 'Get started',
        primaryLink: { kind: 'url', url: '#' },
        secondaryLabel: 'Learn more',
        secondaryLink: { kind: 'url', url: '#features' },
        image: '',
        anchor: '',
        style: {},
      },
      render: ({ id, layout, eyebrow, title, subtitle, primaryLabel, primaryLink, secondaryLabel, secondaryLink, image, anchor, style, puck }) => {
        const ctx = getCtx(puck)
        const text = (
          <div className={layout === 'split' ? '' : 'lps-center'} style={layout === 'split' ? undefined : { display: 'flex', flexDirection: 'column' }}>
            {!isBlank(eyebrow) && <span className="lps-eyebrow">{eyebrow}</span>}
            <h1 className="lps-heading lps-h1">{title}</h1>
            {!isBlank(subtitle) && <p className="lps-lead">{subtitle}</p>}
            <div className="lps-btns" style={{ marginTop: 12 }}>
              <Btn ctx={ctx} label={primaryLabel} link={primaryLink} size="lg" />
              <Btn ctx={ctx} label={secondaryLabel} link={secondaryLink} size="lg" variant="outline" />
            </div>
          </div>
        )
        if (layout === 'background') {
          const url = assetUrl(image)
          const bg = url ? { backgroundImage: `linear-gradient(rgba(0,0,0,.55),rgba(0,0,0,.55)),url("${url.replace(/["\\<>]/g, '')}")` } : { background: '#111827' }
          return (
            <>
              <Css id={id} style={style} />
              <section id={anchor ? cssClassId(anchor) : undefined} className={cx('lps-section lps-hero lps-hero-bg', styleClass(id))} style={bg}>
                <div className="lps-inner">{text}</div>
              </section>
            </>
          )
        }
        return (
          <Section id={id} style={style} anchor={anchor} className="lps-hero">
            {layout === 'split' ? (
              <div className="lps-hero-split">
                {text}
                <Img value={image} className="lps-img" eager sizes="(max-width:900px) 100vw, 50vw" />
              </div>
            ) : (
              <>
                {text}
                {assetUrl(image) ? (
                  <div style={{ marginTop: 56 }}>
                    <Img value={image} className="lps-img" eager />
                  </div>
                ) : null}
              </>
            )}
          </Section>
        )
      },
    },
    Features: {
      label: 'Features',
      fields: {
        eyebrow: f.text('Eyebrow'),
        title: f.text('Title', true),
        subtitle: f.textarea('Subtitle', true),
        items: {
          type: 'array',
          label: 'Features',
          arrayFields: { icon: f.icon('Icon'), title: f.text('Title'), text: f.textarea('Text') },
          defaultItemProps: { icon: 'sparkles', title: 'Feature', text: 'Describe the benefit in one or two sentences.' },
          getItemSummary: (i: any) => i?.title || 'Feature',
        },
        columns: f.number('Columns', 1, 4, 1),
        anchor: f.text('Anchor ID'),
        style: f.style('Style', { columns: true }),
      },
      defaultProps: {
        eyebrow: '',
        title: 'Everything you need',
        subtitle: 'Three reasons people choose us.',
        items: [
          { icon: 'zap', title: 'Fast', text: 'Pages load in a blink on every device.' },
          { icon: 'shield', title: 'Reliable', text: 'Built on infrastructure you can count on.' },
          { icon: 'heart', title: 'Loved', text: 'A thoughtful experience people come back to.' },
        ],
        columns: 3,
        anchor: 'features',
        style: {},
      },
      render: ({ id, eyebrow, title, subtitle, items, columns, anchor, style }) => (
        <Section id={id} style={style} anchor={anchor}>
          <SectionHead eyebrow={eyebrow} title={title} subtitle={subtitle} />
          <div className="lps-cards" style={{ ['--cols-d' as any]: columns || 3 }}>
            {(items || []).map((it: any, i: number) => (
              <div className="lps-card" key={i}>
                <span className="lps-icon lps-icon-badge">
                  <Icon name={it.icon} />
                </span>
                <h3>{it.title}</h3>
                <p>{it.text}</p>
              </div>
            ))}
          </div>
        </Section>
      ),
    },
    CallToAction: {
      label: 'Call to action',
      fields: {
        title: f.text('Title', true),
        text: f.textarea('Text', true),
        buttonLabel: f.text('Button'),
        buttonLink: f.link('Button link'),
        secondaryLabel: f.text('Secondary button'),
        secondaryLink: f.link('Secondary link'),
        style: f.style(),
      },
      defaultProps: { title: 'Ready to get started?', text: 'Join today — it only takes a minute.', buttonLabel: 'Start now', buttonLink: { kind: 'url', url: '#' }, secondaryLabel: '', secondaryLink: null, style: {} },
      render: ({ id, title, text, buttonLabel, buttonLink, secondaryLabel, secondaryLink, style, puck }) => {
        const ctx = getCtx(puck)
        return (
          <Section id={id} style={style}>
            <div className="lps-cta">
              <h2 className="lps-heading lps-h2">{title}</h2>
              {!isBlank(text) && <p className="lps-lead">{text}</p>}
              <div className="lps-btns" style={{ justifyContent: 'center', marginTop: 16 }}>
                <Btn ctx={ctx} label={buttonLabel} link={buttonLink} size="lg" />
                <Btn ctx={ctx} label={secondaryLabel} link={secondaryLink} size="lg" variant="outline" />
              </div>
            </div>
          </Section>
        )
      },
    },
    Testimonials: {
      label: 'Testimonials',
      fields: {
        title: f.text('Title', true),
        items: {
          type: 'array',
          label: 'Testimonials',
          arrayFields: { quote: f.textarea('Quote'), name: f.text('Name'), role: f.text('Role / company'), avatar: f.asset('Photo') },
          defaultItemProps: { quote: 'A short, specific quote about the result they got.', name: 'Customer name', role: 'Role, Company', avatar: '' },
          getItemSummary: (i: any) => i?.name || 'Testimonial',
        },
        style: f.style(),
      },
      defaultProps: {
        title: 'What people say',
        items: [
          { quote: 'It saved our team hours every single week.', name: 'Alex Rivera', role: 'Operations Lead', avatar: '' },
          { quote: 'Clear, fast and genuinely pleasant to use.', name: 'Sam Patel', role: 'Founder', avatar: '' },
          { quote: 'The best decision we made this year.', name: 'Jordan Lee', role: 'Designer', avatar: '' },
        ],
        style: {},
      },
      render: ({ id, title, items, style }) => (
        <Section id={id} style={style}>
          <SectionHead title={title} />
          <div className="lps-cards">
            {(items || []).map((it: any, i: number) => (
              <figure className="lps-card" key={i} style={{ margin: 0 }}>
                <blockquote className="lps-quote">“{it.quote}”</blockquote>
                <figcaption className="lps-person">
                  {assetUrl(it.avatar) ? <Img value={it.avatar} className="lps-avatar" alt="" /> : null}
                  <div>
                    <strong>{it.name}</strong>
                    <span>{it.role}</span>
                  </div>
                </figcaption>
              </figure>
            ))}
          </div>
        </Section>
      ),
    },
    Pricing: {
      label: 'Pricing table',
      fields: {
        title: f.text('Title', true),
        subtitle: f.textarea('Subtitle', true),
        plans: {
          type: 'array',
          label: 'Plans',
          arrayFields: {
            name: f.text('Plan name'),
            price: f.text('Price'),
            period: f.text('Period (e.g. /month)'),
            description: f.text('Description'),
            features: f.textarea('Features (one per line)'),
            ctaLabel: f.text('Button label'),
            ctaLink: f.link('Button link'),
            highlighted: f.bool('Highlight'),
          },
          defaultItemProps: { name: 'Plan', price: '$0', period: '/mo', description: '', features: 'Feature one\nFeature two', ctaLabel: 'Choose', ctaLink: { kind: 'url', url: '#' }, highlighted: false },
          getItemSummary: (i: any) => i?.name || 'Plan',
        },
        anchor: f.text('Anchor ID'),
        style: f.style(),
      },
      defaultProps: {
        title: 'Simple pricing',
        subtitle: 'No surprises. Cancel anytime.',
        plans: [
          { name: 'Starter', price: '$0', period: '/mo', description: 'For trying things out', features: 'One project\nCommunity support', ctaLabel: 'Start free', ctaLink: { kind: 'url', url: '#' }, highlighted: false },
          { name: 'Pro', price: '$19', period: '/mo', description: 'For growing teams', features: 'Unlimited projects\nPriority support\nAdvanced analytics', ctaLabel: 'Go Pro', ctaLink: { kind: 'url', url: '#' }, highlighted: true },
          { name: 'Business', price: '$49', period: '/mo', description: 'For organizations', features: 'Everything in Pro\nSSO\nDedicated manager', ctaLabel: 'Contact sales', ctaLink: { kind: 'url', url: '#' }, highlighted: false },
        ],
        anchor: 'pricing',
        style: {},
      },
      render: ({ id, title, subtitle, plans, anchor, style, puck }) => {
        const ctx = getCtx(puck)
        return (
          <Section id={id} style={style} anchor={anchor}>
            <SectionHead title={title} subtitle={subtitle} />
            <div className="lps-cards" style={{ ['--cols-d' as any]: Math.min(4, (plans || []).length || 3) }}>
              {(plans || []).map((p: any, i: number) => (
                <div className={cx('lps-card lps-plan', p.highlighted && 'lps-plan-hl')} key={i}>
                  <h3>{p.name}</h3>
                  {!isBlank(p.description) && <p>{p.description}</p>}
                  <div className="lps-price">
                    {p.price} <small>{p.period}</small>
                  </div>
                  <ul className="lps-list lps-list-check">
                    {String(p.features || '')
                      .split('\n')
                      .map((s) => s.trim())
                      .filter(Boolean)
                      .map((s, j) => (
                        <li key={j}>{s}</li>
                      ))}
                  </ul>
                  <Btn ctx={ctx} label={p.ctaLabel} link={p.ctaLink} variant={p.highlighted ? 'primary' : 'outline'} full />
                </div>
              ))}
            </div>
          </Section>
        )
      },
    },
    Faq: {
      label: 'FAQ accordion',
      fields: {
        title: f.text('Title', true),
        items: {
          type: 'array',
          label: 'Questions',
          arrayFields: { question: f.text('Question'), answer: f.textarea('Answer') },
          defaultItemProps: { question: 'A common question?', answer: 'A clear, helpful answer.' },
          getItemSummary: (i: any) => i?.question || 'Question',
        },
        style: f.style(),
      },
      defaultProps: {
        title: 'Frequently asked questions',
        items: [
          { question: 'How do I get started?', answer: 'Sign up and follow the short setup guide — it takes about two minutes.' },
          { question: 'Can I cancel anytime?', answer: 'Yes. There are no long-term contracts.' },
          { question: 'Do you offer support?', answer: 'Email support is included with every plan.' },
        ],
        style: {},
      },
      render: ({ id, title, items, style }) => (
        <Section id={id} style={style}>
          <SectionHead title={title} />
          <div className="lps-faq">
            {(items || []).map((it: any, i: number) => (
              <details key={i}>
                <summary>{it.question}</summary>
                <p>{it.answer}</p>
              </details>
            ))}
          </div>
        </Section>
      ),
    },
    Stats: {
      label: 'Statistics',
      fields: {
        title: f.text('Title', true),
        items: { type: 'array', label: 'Stats', arrayFields: { value: f.text('Value'), label: f.text('Label') }, defaultItemProps: { value: '100+', label: 'Label' }, getItemSummary: (i: any) => i?.value || 'Stat' },
        style: f.style('Style', { columns: true }),
      },
      defaultProps: {
        title: '',
        items: [
          { value: '10k+', label: 'Customers' },
          { value: '99.9%', label: 'Uptime' },
          { value: '24/7', label: 'Support' },
          { value: '4.9★', label: 'Average rating' },
        ],
        style: {},
      },
      render: ({ id, title, items, style }) => (
        <Section id={id} style={style}>
          <SectionHead title={title} />
          <div className="lps-stats" style={{ ['--cols-d' as any]: Math.min(4, (items || []).length || 4) }}>
            {(items || []).map((it: any, i: number) => (
              <div key={i}>
                <div className="lps-stat-value">{it.value}</div>
                <div className="lps-stat-label">{it.label}</div>
              </div>
            ))}
          </div>
        </Section>
      ),
    },
    Logos: {
      label: 'Logo section',
      fields: {
        title: f.text('Title', true),
        items: { type: 'array', label: 'Logos', arrayFields: { image: f.asset('Logo'), name: f.text('Name'), link: f.link('Link') }, defaultItemProps: { image: '', name: 'Company', link: null }, getItemSummary: (i: any) => i?.name || 'Logo' },
        grayscale: f.bool('Grayscale'),
        style: f.style(),
      },
      defaultProps: { title: 'Trusted by teams at', items: [{ name: 'Northwind' }, { name: 'Acme' }, { name: 'Globex' }, { name: 'Initech' }, { name: 'Umbrella' }], grayscale: true, style: {} },
      render: ({ id, title, items, grayscale, style, puck }) => {
        const ctx = getCtx(puck)
        return (
          <Section id={id} style={style}>
            {!isBlank(title) && (
              <p className="lps-muted" style={{ textAlign: 'center', marginBottom: 28, fontWeight: 600 }}>
                {title}
              </p>
            )}
            <div className={cx('lps-logos', grayscale && 'lps-logos-gray')}>
              {(items || []).map((it: any, i: number) => {
                const inner = assetUrl(it.image) ? <Img value={it.image} alt={it.name || 'Logo'} /> : <span className="lps-logo-text">{it.name}</span>
                const hasLink = it.link && (it.link.kind === 'page' || (it.link.url && it.link.url !== '#'))
                return hasLink ? (
                  <a key={i} {...linkProps(ctx, it.link)} aria-label={it.name}>
                    {inner}
                  </a>
                ) : (
                  <span key={i}>{inner}</span>
                )
              })}
            </div>
          </Section>
        )
      },
    },
    SocialLinks: {
      label: 'Social links',
      fields: {
        items: {
          type: 'array',
          label: 'Profiles',
          arrayFields: {
            platform: f.select('Platform', [['website', 'Website'], ['email', 'Email'], ['phone', 'Phone'], ['instagram', 'Instagram'], ['facebook', 'Facebook'], ['x', 'X'], ['linkedin', 'LinkedIn'], ['youtube', 'YouTube'], ['tiktok', 'TikTok'], ['github', 'GitHub'], ['other', 'Other']]),
            label: f.text('Label (optional)'),
            url: f.text('URL, email or phone'),
          },
          defaultItemProps: { platform: 'website', label: '', url: 'https://' },
          getItemSummary: (i: any) => i?.label || i?.platform || 'Profile',
        },
        align: f.radio('Align', [['flex-start', 'Left'], ['center', 'Center'], ['flex-end', 'Right']]),
        style: f.style(),
      },
      defaultProps: { items: [{ platform: 'instagram', url: 'https://instagram.com/' }, { platform: 'linkedin', url: 'https://linkedin.com/' }, { platform: 'email', url: 'hello@example.com' }], align: 'flex-start', style: {} },
      render: ({ id, items, align, style }) => {
        const NAMES: Record<string, string> = { website: 'Website', email: 'Email', phone: 'Phone', instagram: 'Instagram', facebook: 'Facebook', x: 'X', linkedin: 'LinkedIn', youtube: 'YouTube', tiktok: 'TikTok', github: 'GitHub', other: 'Link' }
        const ICON: Record<string, string> = { email: 'mail', phone: 'phone', website: 'globe' }
        return (
          <>
            <Css id={id} style={style} />
            <div className={cx('lps-social', styleClass(id))} style={{ justifyContent: align }}>
              {(items || []).map((it: any, i: number) => {
                const raw = String(it.url || '')
                const href = it.platform === 'email' && !raw.startsWith('mailto:') ? `mailto:${raw}` : it.platform === 'phone' && !raw.startsWith('tel:') ? `tel:${raw.replace(/[^\d+]/g, '')}` : safeUrl(raw)
                return (
                  <a key={i} href={href || '#'} target={/^https?:/.test(href) ? '_blank' : undefined} rel="noopener noreferrer me">
                    <Icon name={ICON[it.platform] || 'at-sign'} size={16} />
                    {it.label || NAMES[it.platform] || 'Link'}
                  </a>
                )
              })}
            </div>
          </>
        )
      },
    },
    Footer: {
      label: 'Footer',
      fields: {
        brand: f.text('Brand', true),
        tagline: f.textarea('Tagline', true),
        columns: {
          type: 'array',
          label: 'Link columns',
          arrayFields: { title: f.text('Column title'), links: linkArray('Links') as any },
          defaultItemProps: { title: 'Company', links: [{ label: 'About', link: { kind: 'url', url: '#' } }] },
          getItemSummary: (i: any) => i?.title || 'Column',
        },
        copyright: f.text('Copyright line'),
        style: f.style(),
      },
      defaultProps: {
        brand: 'Brand',
        tagline: 'A one-line description of what you do.',
        columns: [
          { title: 'Product', links: [{ label: 'Features', link: { kind: 'url', url: '#features' } }, { label: 'Pricing', link: { kind: 'url', url: '#pricing' } }] },
          { title: 'Company', links: [{ label: 'About', link: { kind: 'url', url: '#' } }, { label: 'Contact', link: { kind: 'url', url: '#contact' } }] },
        ],
        copyright: `© ${new Date().getFullYear()} Brand. All rights reserved.`,
        style: {},
      },
      render: ({ id, brand, tagline, columns, copyright, style, puck }) => {
        const ctx = getCtx(puck)
        return (
          <>
            <Css id={id} style={style} />
            <footer className={cx('lps-footer', styleClass(id))}>
              <div className="lps-inner">
                <div className="lps-footer-grid" style={{ ['--cols-d' as any]: Math.max(1, (columns || []).length) }}>
                  <div>
                    <div className="lps-logo" style={{ marginBottom: 10 }}>
                      {brand}
                    </div>
                    {!isBlank(tagline) && <p className="lps-muted">{tagline}</p>}
                  </div>
                  {(columns || []).map((c: any, i: number) => (
                    <div key={i}>
                      <h4>{c.title}</h4>
                      <ul>
                        {(c.links || []).map((l: any, j: number) => (
                          <li key={j}>
                            <a {...linkProps(ctx, l.link)}>{l.label}</a>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
                {!isBlank(copyright) && <div className="lps-footer-bottom">{copyright}</div>}
              </div>
            </footer>
          </>
        )
      },
    },

    /* ---------------------------------------------------------- forms */
    ContactForm: {
      label: 'Contact form',
      fields: {
        title: f.text('Title', true),
        subtitle: f.textarea('Subtitle', true),
        formName: f.text('Form name (shown in submissions)'),
        fields: {
          type: 'array',
          label: 'Fields',
          arrayFields: {
            label: f.text('Label'),
            name: f.text('Field key (letters, numbers, _)'),
            type: f.select('Type', [['text', 'Text'], ['email', 'Email'], ['tel', 'Phone'], ['textarea', 'Long text'], ['select', 'Dropdown'], ['checkbox', 'Checkbox'], ['number', 'Number'], ['url', 'URL']]),
            required: f.bool('Required'),
            placeholder: f.text('Placeholder'),
            options: f.textarea('Dropdown options (one per line)'),
          },
          defaultItemProps: { label: 'New field', name: 'field', type: 'text', required: false, placeholder: '', options: '' },
          getItemSummary: (i: any) => i?.label || 'Field',
        },
        submitLabel: f.text('Submit button'),
        successMessage: f.textarea('Success message'),
        anchor: f.text('Anchor ID'),
        style: f.style(),
      },
      defaultProps: {
        title: 'Get in touch',
        subtitle: 'We usually reply within one business day.',
        formName: 'Contact',
        fields: [
          { label: 'Name', name: 'name', type: 'text', required: true, placeholder: '' },
          { label: 'Email', name: 'email', type: 'email', required: true, placeholder: '' },
          { label: 'Message', name: 'message', type: 'textarea', required: true, placeholder: '' },
        ],
        submitLabel: 'Send message',
        successMessage: 'Thanks! Your message has been sent.',
        anchor: 'contact',
        style: {},
      },
      render: ({ id, title, subtitle, fields, submitLabel, successMessage, anchor, style, puck }) => {
        const ctx = getCtx(puck)
        return (
          <Section id={id} style={style} anchor={anchor}>
            <SectionHead title={title} subtitle={subtitle} />
            <FormBody ctx={ctx} id={id} fields={normalizeFormFields(fields)} submitLabel={submitLabel} successMessage={successMessage} />
          </Section>
        )
      },
    },
    SignupForm: {
      label: 'Signup form',
      fields: {
        title: f.text('Title', true),
        subtitle: f.textarea('Subtitle', true),
        formName: f.text('Form name (shown in submissions)'),
        collectName: f.bool('Ask for name'),
        placeholder: f.text('Email placeholder'),
        submitLabel: f.text('Button'),
        successMessage: f.textarea('Success message'),
        style: f.style(),
      },
      defaultProps: { title: 'Join the waitlist', subtitle: 'Be the first to know when we launch.', formName: 'Signup', collectName: false, placeholder: 'you@example.com', submitLabel: 'Sign up', successMessage: "You're on the list!", style: {} },
      render: ({ id, title, subtitle, collectName, placeholder, submitLabel, successMessage, style, puck }) => {
        const ctx = getCtx(puck)
        return (
          <Section id={id} style={style}>
            <SectionHead title={title} subtitle={subtitle} />
            <FormBody ctx={ctx} id={id} inline fields={signupFields(!!collectName, placeholder)} submitLabel={submitLabel} successMessage={successMessage} />
          </Section>
        )
      },
    },

    /* ---------------------------------------------------------- advanced */
    CustomHtml: {
      label: 'Custom HTML',
      fields: {
        html: f.textarea('HTML'),
        mode: f.radio('Rendering on the published site', [['sandboxed', 'Sandboxed frame (safer)'], ['inline', 'Inline (full access)']]),
        height: f.text('Frame height (sandboxed)'),
        style: f.style(),
      },
      defaultProps: { html: '<div style="padding:24px;border:1px dashed #999;border-radius:12px;text-align:center">Custom HTML</div>', mode: 'sandboxed', height: '240px', style: {} },
      render: ({ id, html, mode, height, style, puck }) => {
        const ctx = getCtx(puck)
        const inline = ctx.mode === 'publish' && mode === 'inline'
        return (
          <>
            <Css id={id} style={style} />
            <div className={styleClass(id)}>
              {inline ? (
                <div dangerouslySetInnerHTML={{ __html: String(html || '') }} />
              ) : (
                // Editor & preview: always sandboxed without same-origin, so custom code can never touch the app.
                <iframe
                  className="lps-html-frame"
                  title="Custom HTML"
                  sandbox={ctx.mode === 'publish' ? 'allow-scripts allow-popups allow-forms' : 'allow-scripts'}
                  srcDoc={`<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src https: data: 'unsafe-inline'"><style>body{margin:0;font-family:system-ui,sans-serif}</style>${String(html || '')}`}
                  style={{ height: height || '240px' }}
                  loading="lazy"
                />
              )}
            </div>
          </>
        )
      },
    },
    ReusableRef: {
      label: 'Linked component',
      fields: { componentId: f.reusable('Reusable component') },
      defaultProps: { componentId: '' },
      render: ({ componentId, puck }) => {
        const ctx = getCtx(puck)
        const ref = componentId ? ctx.reusables[componentId] : undefined
        if (!ref) return <div className="lps-placeholder">{componentId ? 'Reusable component not found' : 'Pick a reusable component'}</div>
        return <>{(ctx.renderItem?.(ref.item) as ReactNode) ?? null}</>
      },
    },
  }

  // Layer metadata shared by every component: hidden / locked / custom name.
  for (const [name, comp] of Object.entries(components)) {
    const render = comp.render
    comp.render = (props: any) => {
      const ectx = getCtx(props.puck)
      if (ectx.mode === 'edit' && ectx.isCollapsed?.(props.id)) {
        return (
          <div className="lps-edit-collapsed">
            <span className="lps-edit-collapsed-label">{props._label || comp.label || name}</span>
            <span className="lps-edit-collapsed-hint">collapsed</span>
            <button type="button" ref={ectx.interactive as any} onClick={(e) => (e.stopPropagation(), ectx.toggleCollapsed?.(props.id))}>
              Expand
            </button>
          </div>
        )
      }
      if (props._hidden) {
        const ctx = getCtx(props.puck)
        if (ctx.mode !== 'edit') return <></>
        return <div className="lps-edit-hidden">{render(props)}</div>
      }
      if (ectx.mode === 'edit' && props._frozen)
        return (
          <div className="lps-edit-frozen">
            <span className="lps-edit-frozen-tag">❄ On every page</span>
            {render(props)}
          </div>
        )
      return render(props)
    }
    comp.resolvePermissions = (data: any, { permissions }: any) =>
      data?.props?._locked ? { ...permissions, drag: false, delete: false, edit: false, duplicate: true } : data?.props?._frozen ? { ...permissions, drag: false } : permissions
    comp.label = comp.label || name
  }

  return {
    categories: CATEGORIES as any,
    components,
    root: {
      fields: {},
      render: ({ children }: any) => (
        <div className="lps-page">
          <main id="main" style={{ display: 'contents' }}>
            {children}
          </main>
        </div>
      ),
    },
  }
}

/* ------------------------------------------------------------------ forms */

export function normalizeFormFields(fields: any[]): FormFieldDef[] {
  const seen = new Set<string>()
  return (fields || []).map((fd: any, i: number) => {
    let name = String(fd?.name || fd?.label || `field_${i + 1}`)
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 40) || `field_${i + 1}`
    while (seen.has(name)) name = `${name}_${i + 1}`
    seen.add(name)
    return { name, label: String(fd?.label || name), type: fd?.type || 'text', required: !!fd?.required, placeholder: fd?.placeholder || '', options: fd?.options || '', half: !!fd?.half, help: fd?.help ? String(fd.help).slice(0, 300) : '' }
  })
}

export function signupFields(collectName: boolean, placeholder?: string): FormFieldDef[] {
  return [
    ...(collectName ? [{ name: 'name', label: 'Name', type: 'text' as const, required: false, placeholder: 'Your name' }] : []),
    { name: 'email', label: 'Email', type: 'email' as const, required: true, placeholder: placeholder || 'you@example.com' },
  ]
}

function FormBody({ ctx, id, fields, submitLabel, successMessage, inline, grid, buttonAlign }: { ctx: BlockContext; id: string; fields: FormFieldDef[]; submitLabel: ReactNode; successMessage: ReactNode; inline?: boolean; grid?: boolean; buttonAlign?: string }) {
  const cid = cssClassId(id)
  const live = ctx.mode === 'publish'
  return (
    <div className="lps-form-wrap" id={`form-${cid}`}>
      <form className={cx('lps-form', inline && 'lps-form-inline', grid && 'lps-form-grid', buttonAlign && `lps-btn-${buttonAlign}`)} method="post" action={live ? ctx.formAction(id) : undefined} noValidate={!live}>
        {fields.map((fd) => {
          const fid = `${cid}-${fd.name}`
          const label = (
            <label htmlFor={fid}>
              {fd.label}
              {fd.required && <span className="lps-req"> *</span>}
            </label>
          )
          const opts = String(fd.options || '')
            .split('\n')
            .map((o) => o.trim())
            .filter(Boolean)
          const help = fd.help ? <small className="lps-help">{fd.help}</small> : null
          if (fd.type === 'radio')
            return (
              <fieldset className={cx('lps-field lps-radios', fd.half && 'lps-half')} key={fd.name}>
                <legend>
                  {fd.label}
                  {fd.required && <span className="lps-req"> *</span>}
                </legend>
                {opts.map((o, i) => (
                  <label key={o} className="lps-check">
                    <input type="radio" name={fd.name} value={o} required={fd.required && i === 0} /> {o}
                  </label>
                ))}
                {help}
              </fieldset>
            )
          if (fd.type === 'checkbox')
            return (
              <div className={cx('lps-field lps-check', fd.half && 'lps-half')} key={fd.name}>
                <input id={fid} type="checkbox" name={fd.name} value="yes" required={fd.required} />
                {label}
              </div>
            )
          return (
            <div className={cx('lps-field', fd.half && 'lps-half')} key={fd.name}>
              {inline && fd.type === 'email' ? <label htmlFor={fid} className="lps-sr">{fd.label}</label> : label}
              {fd.type === 'textarea' ? (
                <textarea id={fid} name={fd.name} required={fd.required} placeholder={fd.placeholder} maxLength={5000} />
              ) : fd.type === 'select' ? (
                <select id={fid} name={fd.name} required={fd.required} defaultValue="">
                  <option value="" disabled>
                    {fd.placeholder || 'Select…'}
                  </option>
                  {String(fd.options || '')
                    .split('\n')
                    .map((o) => o.trim())
                    .filter(Boolean)
                    .map((o) => (
                      <option key={o} value={o}>
                        {o}
                      </option>
                    ))}
                </select>
              ) : (
                <input id={fid} type={fd.type} name={fd.name} required={fd.required} placeholder={fd.placeholder} maxLength={500} autoComplete={fd.type === 'email' ? 'email' : fd.name === 'name' ? 'name' : undefined} />
              )}
              {help}
            </div>
          )
        })}
        {/* Honeypot: real visitors never see or fill this. */}
        <div className="lps-hp" aria-hidden>
          <label>
            Leave this empty
            <input type="text" name="_hp" tabIndex={-1} autoComplete="off" />
          </label>
        </div>
        <button type={live ? 'submit' : 'button'} className="lps-btn lps-btn-primary">
          {submitLabel || 'Submit'}
        </button>
      </form>
      <div className="lps-form-success" role="status">
        {successMessage || 'Thanks!'}
      </div>
    </div>
  )
}

export { ICON_NAMES }
