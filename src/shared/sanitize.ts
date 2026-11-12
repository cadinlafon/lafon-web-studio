/**
 * Small, dependency-free sanitizers shared by the editor and the publishing Worker.
 * They run in both browser and Worker runtimes (no DOM APIs).
 */

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

export function escapeHtml(input: unknown): string {
  return String(input ?? '').replace(/[&<>"']/g, (c) => ESC[c])
}

/** Allow http(s), mailto, tel, in-page anchors and site-relative paths. Everything else becomes '#'. */
export function safeUrl(input: unknown, opts: { allowData?: boolean } = {}): string {
  const raw = String(input ?? '').trim()
  if (!raw) return ''
  // Strip control characters and whitespace that browsers ignore inside schemes ("java\nscript:")
  // eslint-disable-next-line no-control-regex
  const compact = raw.replace(/[\u0000-\u001F\u007F\s]+/g, '')
  if (/^(https?:|mailto:|tel:)/i.test(compact)) return raw
  if (opts.allowData && /^data:image\/(png|jpe?g|gif|webp|avif);base64,/i.test(compact)) return raw
  if (/^[a-z][a-z0-9+.-]*:/i.test(compact)) return '#'
  if (compact.startsWith('//')) return '#'
  return raw
}

/** Remove characters that could break out of a CSS declaration or a <style> element. */
export function safeCssValue(input: unknown): string {
  return String(input ?? '')
    .replace(/[{}<>;\\]/g, '')
    .replace(/\/\*|\*\//g, '')
    .replace(/expression\s*\(/gi, '')
    .replace(/javascript:/gi, '')
    .trim()
    .slice(0, 300)
}

/** Make arbitrary custom CSS safe to embed inside a <style> element (cannot close the element). */
export function safeStyleSheet(css: unknown): string {
  return String(css ?? '').replace(/<\/?style/gi, '').replace(/<!--|-->/g, '')
}

export function cssClassId(id: string): string {
  return String(id).replace(/[^a-zA-Z0-9_-]/g, '')
}

const ALLOWED_TAGS = new Set([
  'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'a', 'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'blockquote', 'code', 'pre', 'span', 'hr', 'sub', 'sup', 'mark',
])
const VOID_TAGS = new Set(['br', 'hr'])

/**
 * Allow-list HTML sanitizer for rich text produced by the editor.
 * Tags outside the allow-list are dropped (their text content is kept, except script/style bodies);
 * every attribute is dropped except a safe href on links and a constrained text-align style.
 */
export function sanitizeRichText(html: unknown): string {
  let src = String(html ?? '')
  // Remove dangerous elements with their content entirely.
  src = src.replace(/<(script|style|iframe|object|embed|template|noscript|svg|math|textarea|select)\b[\s\S]*?<\/\1\s*>/gi, '')
  src = src.replace(/<!--[\s\S]*?-->/g, '')
  const out: string[] = []
  const re = /<\/?([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>/g
  let last = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(src))) {
    out.push(escapeText(src.slice(last, m.index)))
    last = re.lastIndex
    const tag = m[1].toLowerCase()
    const closing = m[0].startsWith('</')
    if (!ALLOWED_TAGS.has(tag)) continue
    if (closing) {
      if (!VOID_TAGS.has(tag)) out.push(`</${tag}>`)
      continue
    }
    const attrs = m[2] || ''
    let attrOut = ''
    if (tag === 'a') {
      const href = /\bhref\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attrs)
      const value = href ? (href[2] ?? href[3] ?? href[4] ?? '') : ''
      const url = safeUrl(decodeEntities(value))
      if (url) attrOut += ` href="${escapeHtml(url)}"`
      if (/\btarget\s*=\s*["']?_blank/i.test(attrs)) attrOut += ' target="_blank" rel="noopener noreferrer"'
    }
    const style = richTextStyle(attrs)
    if (style) attrOut += ` style="${escapeHtml(style)}"`
    out.push(`<${tag}${attrOut}>`)
  }
  out.push(escapeText(src.slice(last)))
  return out.join('')
}

const STYLE_RULES: Record<string, RegExp> = {
  'text-align': /^(left|right|center|justify)$/,
  'font-family': /^[a-zA-Z0-9 ,'_-]{1,120}$/,
  'font-size': /^\d{1,3}(\.\d{1,3})?(px|rem|em|%)$/,
  'font-weight': /^([1-9]00|bold|normal)$/,
  'line-height': /^\d(\.\d{1,3})?$/,
  color: /^(#[0-9a-fA-F]{3,8}|rgba?\(\s*[\d.\s,%]+\)|[a-zA-Z]{3,20})$/,
  'background-color': /^(#[0-9a-fA-F]{3,8}|rgba?\(\s*[\d.\s,%]+\)|[a-zA-Z]{3,20})$/,
}

/** Keep only a small set of typography declarations (each value strictly validated) from a style attribute. */
export function richTextStyle(attrs: string): string {
  const m = /\bstyle\s*=\s*("([^"]*)"|'([^']*)')/i.exec(attrs)
  if (!m) return ''
  const raw = decodeEntities(m[2] ?? m[3] ?? '')
  const out: string[] = []
  for (const decl of raw.split(';')) {
    const i = decl.indexOf(':')
    if (i < 0) continue
    const prop = decl.slice(0, i).trim().toLowerCase()
    const value = decl.slice(i + 1).trim().replace(/"/g, "'").replace(/\s+/g, ' ')
    const rule = STYLE_RULES[prop]
    if (rule && rule.test(value) && !out.some((d) => d.startsWith(prop + ':'))) out.push(`${prop}:${prop === 'text-align' ? value.toLowerCase() : value}`)
  }
  return out.join(';')
}

function escapeText(text: string): string {
  // Text between tags: keep existing entities, escape any stray angle brackets.
  return text.replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function decodeEntities(s: string): string {
  return s
    .replace(/&#(\d+);?/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);?/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&colon;/gi, ':')
    .replace(/&tab;/gi, '\t')
    .replace(/&newline;/gi, '\n')
    .replace(/&amp;/g, '&')
}

/** Validate an embeddable video URL and return the privacy-friendly embed URL, or null. */
export function videoEmbedUrl(input: string): string | null {
  try {
    const url = new URL(input)
    const host = url.hostname.replace(/^www\./, '')
    if (host === 'youtube.com' || host === 'm.youtube.com') {
      const id = url.searchParams.get('v') || (url.pathname.startsWith('/shorts/') ? url.pathname.split('/')[2] : '')
      return id && /^[\w-]{6,20}$/.test(id) ? `https://www.youtube-nocookie.com/embed/${id}` : null
    }
    if (host === 'youtu.be') {
      const id = url.pathname.slice(1)
      return /^[\w-]{6,20}$/.test(id) ? `https://www.youtube-nocookie.com/embed/${id}` : null
    }
    if (host === 'youtube-nocookie.com' && url.pathname.startsWith('/embed/')) return url.toString()
    if (host === 'vimeo.com' || host === 'player.vimeo.com') {
      const id = url.pathname.split('/').filter(Boolean).pop() || ''
      return /^\d+$/.test(id) ? `https://player.vimeo.com/video/${id}?dnt=1` : null
    }
    if (host === 'loom.com') {
      const id = url.pathname.split('/').filter(Boolean).pop() || ''
      return /^[a-f0-9]{16,40}$/.test(id) ? `https://www.loom.com/embed/${id}` : null
    }
  } catch {
    /* invalid URL */
  }
  return null
}
