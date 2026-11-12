/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Config, Data } from '@puckeditor/core'
import { createElement, Fragment, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { normalizeFormFields, signupFields } from './blocks'
import { escapeHtml, safeStyleSheet, safeUrl } from './sanitize'
import { SITE_CSS } from './site-css'
import { fontLinks } from './fonts'
import { trackingBody, trackingHead } from './integrations'
import { globalStylesCss } from './style'
import type { BlockContext, FormFieldDef, LinkValue, Page, SeoSettings, Website } from './types'

export type PuckItem = { type: string; props: Record<string, any> }

export const EMPTY_DATA: Data = { root: { props: {} }, content: [], zones: {} }

export function parseContent(json: string | undefined | null): Data {
  if (!json) return { ...EMPTY_DATA, content: [] }
  try {
    const d = JSON.parse(json)
    return { root: d.root || { props: {} }, content: Array.isArray(d.content) ? d.content : [], zones: d.zones || {} }
  } catch {
    return { ...EMPTY_DATA, content: [] }
  }
}

export function slotNames(config: Config, type: string): string[] {
  const fields = (config.components as any)[type]?.fields || {}
  return Object.keys(fields).filter((k) => fields[k]?.type === 'slot')
}

/** Depth-first walk over every item, including items nested in slots. */
export function walkItems(config: Config, items: PuckItem[] | undefined, fn: (item: PuckItem, parent: PuckItem | null) => void, parent: PuckItem | null = null) {
  for (const item of items || []) {
    fn(item, parent)
    for (const s of slotNames(config, item.type)) walkItems(config, item.props?.[s], fn, item)
  }
}

export function collectReusableIds(config: Config, data: Data): string[] {
  const ids = new Set<string>()
  walkItems(config, data.content as any, (it) => {
    if (it.type === 'ReusableRef' && it.props?.componentId) ids.add(String(it.props.componentId))
  })
  return [...ids]
}

export type FormDefinition = { formId: string; name: string; fields: FormFieldDef[] }

export function propsWithDefaults(config: Config, item: PuckItem): Record<string, any> {
  return { ...((config.components as any)[item.type]?.defaultProps || {}), ...(item.props || {}) }
}

export function collectForms(config: Config, data: Data): FormDefinition[] {
  const out: FormDefinition[] = []
  walkItems(config, data.content as any, (it) => {
    // Use the same default props the renderer uses, so the published schema matches the rendered form.
    const p = propsWithDefaults(config, it)
    if (it.type === 'Form') out.push({ formId: p.id, name: p.formName || 'Form', fields: normalizeFormFields(p.fields) })
    if (it.type === 'ContactForm') out.push({ formId: p.id, name: p.formName || 'Contact', fields: normalizeFormFields(p.fields) })
    if (it.type === 'SignupForm') out.push({ formId: p.id, name: p.formName || 'Signup', fields: signupFields(!!p.collectName, p.placeholder) })
  })
  return out
}

/** Give every item (and nested slot item) a fresh id. Used for duplication and independent reusable copies. */
export function cloneWithNewIds<T extends PuckItem>(config: Config, item: T, makeId: (type: string) => string): T {
  // Fill in default props so the editor shows (and edits) exactly what the renderer would output.
  const copy: any = { type: item.type, props: { ...propsWithDefaults(config, item), id: makeId(item.type) } }
  for (const s of slotNames(config, item.type)) {
    copy.props[s] = (item.props?.[s] || []).map((child: PuckItem) => cloneWithNewIds(config, child, makeId))
  }
  return copy
}

/* ---------------------------------------------------------------- paths & links */

export function pagePath(page: Pick<Page, 'slug' | 'isHomepage'>): string {
  if (page.isHomepage) return '/'
  const slug = page.slug.replace(/^\/+|\/+$/g, '')
  return `/${slug}/`
}

export function pageFile(page: Pick<Page, 'slug' | 'isHomepage'>): string {
  const p = pagePath(page)
  return p === '/' ? 'index.html' : `${p.slice(1)}index.html`
}

/** Relative href from one directory-style path ("/a/b/") to another ("/c/"). */
export function relativeHref(from: string, to: string): string {
  const f = from.split('/').filter(Boolean)
  const t = to.split('/').filter(Boolean)
  let i = 0
  while (i < f.length && i < t.length && f[i] === t[i]) i++
  const up = f.length - i
  const rest = t.slice(i).join('/')
  const href = '../'.repeat(up) + (rest ? `${rest}/` : '')
  return href || './'
}

export function makeLinkResolver(pages: Pick<Page, 'id' | 'slug' | 'isHomepage'>[], currentPath: string, mode: BlockContext['mode'] | 'anchor') {
  const byId = new Map(pages.map((p) => [p.id, p]))
  return (link: LinkValue | string | undefined | null): string => {
    if (!link) return ''
    if (typeof link === 'string') return safeUrl(link)
    if (link.kind === 'url') return safeUrl(link.url)
    const target = byId.get(link.pageId)
    if (!target) return '#'
    const anchor = link.anchor ? `#${link.anchor.replace(/^#/, '')}` : ''
    if (mode === 'edit' || mode === 'anchor') return `#page-${target.id}${anchor}`
    return relativeHref(currentPath, pagePath(target)) + anchor
  }
}

/* ---------------------------------------------------------------- rendering */

function makePuckContext(ctx: BlockContext) {
  return { isEditing: false, metadata: { ctx }, renderDropZone: () => null, dragRef: null }
}

export function renderItemNode(config: Config, item: PuckItem, ctx: BlockContext, depth = 0): ReactNode {
  const comp = (config.components as any)[item?.type]
  if (!comp || depth > 40) return null
  const props: Record<string, any> = { ...(comp.defaultProps || {}), ...(item.props || {}) }
  for (const s of slotNames(config, item.type)) {
    const children: PuckItem[] = Array.isArray(props[s]) ? props[s] : []
    props[s] = (slotProps: any = {}) =>
      createElement(
        slotProps.as || 'div',
        { className: slotProps.className, style: slotProps.style },
        children.map((c, i) => createElement(Fragment, { key: c.props?.id || i }, renderItemNode(config, c, ctx, depth + 1))),
      )
  }
  props.puck = makePuckContext(ctx)
  props.editMode = false
  return comp.render(props)
}

export function renderDataNode(config: Config, data: Data, ctx: BlockContext): ReactNode {
  const fullCtx: BlockContext = { ...ctx }
  fullCtx.renderItem = (item: any) => renderItemNode(config, item, fullCtx)
  const body = (data.content as any[]).map((item, i) => createElement(Fragment, { key: item.props?.id || i }, renderItemNode(config, item, fullCtx)))
  const Root = (config.root as any)?.render
  const rootProps = { ...(data.root as any)?.props, puck: makePuckContext(fullCtx), editMode: false }
  return Root ? Root({ ...rootProps, children: body }) : createElement('div', null, body)
}

export function renderBodyHtml(config: Config, data: Data, ctx: BlockContext): string {
  return renderToStaticMarkup(createElement(Fragment, null, renderDataNode(config, data, ctx)))
}

export type DocumentInput = {
  config: Config
  website: Pick<Website, 'id' | 'name' | 'globalStyles' | 'seoDefaults' | 'settings'>
  page: Pick<Page, 'id' | 'name' | 'slug' | 'isHomepage' | 'seo'>
  pages: Pick<Page, 'id' | 'slug' | 'isHomepage'>[]
  data: Data
  reusables: BlockContext['reusables']
  mode: BlockContext['mode']
  /** Absolute origin used for canonical/OG URLs, e.g. https://example.com (optional). */
  siteOrigin?: string | null
  /** Path that the form handler is mounted at, relative to the site root. */
  formBase?: string
  /** Custom code is only ever included in published output, never in the editor. */
  includeCustomCode?: boolean
  path?: string
  /** In-app previews cannot navigate between pages; render page links as inert anchors. */
  anchorLinks?: boolean
}

export function seoFor(website: DocumentInput['website'], page: DocumentInput['page']): Required<Pick<SeoSettings, 'title' | 'description'>> & SeoSettings {
  const d = website.seoDefaults || {}
  const p = page.seo || {}
  const title = p.title || (page.isHomepage ? d.title || website.name : `${page.name} · ${d.title || website.name}`)
  return {
    ...d,
    ...p,
    title,
    description: p.description || d.description || '',
    ogTitle: p.ogTitle || p.title || title,
    ogDescription: p.ogDescription || p.description || d.ogDescription || d.description || '',
    ogImage: p.ogImage || d.ogImage || '',
  }
}

export function renderDocument(input: DocumentInput): string {
  const path = input.path ?? pagePath(input.page)
  const formBase = input.formBase ?? relativeHref(path, '/') + '_forms/'
  const ctx: BlockContext = {
    mode: input.mode,
    websiteId: input.website.id,
    resolveLink: makeLinkResolver(input.pages, path, input.anchorLinks ? 'anchor' : input.mode),
    reusables: input.reusables,
    formAction: (formId: string) => `${formBase}${encodeURIComponent(formId)}?page=${encodeURIComponent(path)}`,
  }
  const body = renderBodyHtml(input.config, input.data, ctx)
  const seo = seoFor(input.website, input.page)
  const settings = input.website.settings || {}
  const origin = input.siteOrigin ? input.siteOrigin.replace(/\/+$/, '') : ''
  const canonical = seo.canonicalUrl ? safeUrl(seo.canonicalUrl) : origin ? origin + path : ''
  const og = seo.ogImage ? safeUrl(seo.ogImage) : ''
  const favicon = settings.favicon ? safeUrl(settings.favicon) : ''
  const lang = (settings.language || 'en').replace(/[^a-zA-Z-]/g, '') || 'en'
  const jsonLd = origin
    ? JSON.stringify({ '@context': 'https://schema.org', '@type': 'WebPage', name: seo.title, description: seo.description || undefined, url: canonical || undefined, isPartOf: { '@type': 'WebSite', name: input.website.name, url: origin + '/' } }).replace(/</g, '\\u003c')
    : ''
  const custom = input.includeCustomCode
  const head = [
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escapeHtml(seo.title)}</title>`,
    seo.description && `<meta name="description" content="${escapeHtml(seo.description)}">`,
    (seo.noindex || input.mode !== 'publish') && '<meta name="robots" content="noindex, nofollow">',
    canonical && canonical !== '#' && `<link rel="canonical" href="${escapeHtml(canonical)}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:title" content="${escapeHtml(seo.ogTitle)}">`,
    seo.ogDescription && `<meta property="og:description" content="${escapeHtml(seo.ogDescription)}">`,
    og && og !== '#' && `<meta property="og:image" content="${escapeHtml(og)}">`,
    canonical && canonical !== '#' && `<meta property="og:url" content="${escapeHtml(canonical)}">`,
    `<meta property="og:site_name" content="${escapeHtml(input.website.name)}">`,
    `<meta name="twitter:card" content="${og ? 'summary_large_image' : 'summary'}">`,
    favicon && favicon !== '#' && `<link rel="icon" href="${escapeHtml(favicon)}">`,
    fontLinks(globalStylesCss(input.website.globalStyles), body, custom ? settings.customCss : ''),
    `<style>${globalStylesCss(input.website.globalStyles)}${SITE_CSS}${custom ? safeStyleSheet(settings.customCss) : ''}</style>`,
    jsonLd && `<script type="application/ld+json">${jsonLd}</script>`,
    input.mode === 'publish' ? trackingHead(settings.tracking) : '',
    custom && settings.customHeadHtml ? settings.customHeadHtml : '',
  ]
    .filter(Boolean)
    .join('\n')
  const tail = custom
    ? [settings.customBodyHtml || '', settings.customJs ? `<script>${String(settings.customJs).replace(/<\/script/gi, '<\\/script')}</script>` : ''].join('\n')
    : ''
  return `<!doctype html>\n<html lang="${lang}">\n<head>\n${head}\n</head>\n<body>\n${input.mode === 'publish' ? trackingBody(settings.tracking) : ''}<a class="lps-skip" href="#main">Skip to content</a>\n${body}\n${tail}\n</body>\n</html>\n`
}

export function renderSitemap(origin: string, pages: Pick<Page, 'slug' | 'isHomepage' | 'seo' | 'protection'>[], lastmod: string): string {
  const o = origin.replace(/\/+$/, '')
  const urls = pages
    .filter((p) => !p.seo?.noindex && !p.protection?.enabled)
    .map((p) => `  <url><loc>${escapeHtml(o + pagePath(p))}</loc><lastmod>${lastmod}</lastmod></url>`)
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`
}

export function renderRobots(origin: string | null, custom?: string): string {
  if (custom && custom.trim()) return custom.trim() + '\n'
  return `User-agent: *\nAllow: /\n${origin ? `Sitemap: ${origin.replace(/\/+$/, '')}/sitemap.xml\n` : ''}`
}

export function default404(siteName: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Page not found · ${escapeHtml(siteName)}</title><style>body{font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;color:#111;background:#fafafa;text-align:center}a{color:#6d28d9}</style></head><body><main><h1>Page not found</h1><p>The page you were looking for doesn’t exist.</p><p><a href="/">Go to the homepage</a></p></main></body></html>`
}
