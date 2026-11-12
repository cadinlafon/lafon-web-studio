import { GOOGLE_FONTS, type FontRow } from './fonts-data'

/**
 * Font catalog helpers shared by the editor and the publishing Worker.
 * Fonts are referenced in styles as full CSS stacks ("'Playfair Display', serif"); the publisher scans
 * the rendered page for font-family declarations and loads only the Google Fonts actually used.
 */
export type FontCategory = FontRow[1]
export type FontInfo = { family: string; category: FontCategory; weights: string; italic: boolean; rank: number }

export const FONT_CATEGORY_LABELS: Record<FontCategory, string> = { s: 'Sans serif', r: 'Serif', d: 'Display', h: 'Handwriting', m: 'Monospace' }
const FALLBACK: Record<FontCategory, string> = { s: 'system-ui, sans-serif', r: 'Georgia, serif', d: 'system-ui, sans-serif', h: 'cursive', m: 'ui-monospace, monospace' }

let index: Map<string, FontInfo> | null = null
let list: FontInfo[] | null = null
export function allFonts(): FontInfo[] {
  if (!list) list = GOOGLE_FONTS.map(([family, category, weights, italic], rank) => ({ family, category, weights, italic: !!italic, rank }))
  return list
}
export function findFont(family: string): FontInfo | undefined {
  if (!index) index = new Map(allFonts().map((f) => [f.family.toLowerCase(), f]))
  return index.get(family.trim().toLowerCase())
}

/** Fonts available on every device (no download). */
export const SYSTEM_FONTS: { label: string; stack: string }[] = [
  { label: 'System UI', stack: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" },
  { label: 'Helvetica / Arial', stack: "'Helvetica Neue', Helvetica, Arial, sans-serif" },
  { label: 'Georgia', stack: "Georgia, 'Times New Roman', serif" },
  { label: 'Palatino', stack: "'Iowan Old Style', 'Palatino Linotype', Palatino, serif" },
  { label: 'Avenir', stack: "'Avenir Next', Avenir, 'Segoe UI', sans-serif" },
  { label: 'Monospace', stack: "ui-monospace, 'SF Mono', Menlo, monospace" },
]

/** "'Playfair Display', Georgia, serif" for a catalog font; a quoted family otherwise. */
export function fontStack(family: string): string {
  const f = findFont(family)
  const clean = family.replace(/['"\\;{}<>]/g, '').trim()
  return `'${clean}', ${f ? FALLBACK[f.category] : 'system-ui, sans-serif'}`
}

/** First family name in a CSS font stack ("'Inter', sans-serif" → "Inter"). */
export function familyOf(stack: string | undefined | null): string {
  if (!stack) return ''
  const first = String(stack).split(',')[0] || ''
  return first.replace(/&quot;|&#39;/g, '').replace(/['"\\]/g, '').trim()
}

/** Human label for a stored font value (stack, CSS variable or family). */
export function fontLabel(value: string | undefined | null): string {
  if (!value) return ''
  if (value.includes('--lps-font-heading')) return 'Heading font'
  if (value.includes('--lps-font-body')) return 'Body font'
  const sys = SYSTEM_FONTS.find((s) => s.stack === value)
  return sys ? sys.label : familyOf(value)
}

function axisSpec(f: FontInfo): string {
  const variable = f.weights.includes('..')
  if (variable) return f.italic ? `:ital,wght@0,${f.weights};1,${f.weights}` : `:wght@${f.weights}`
  const ws = f.weights.split(',')
  return ws.length === 1 && ws[0] === '400' ? '' : `:wght@${ws.join(';')}`
}

/** Google Fonts CSS URL loading every catalog family in `families` (others are ignored). */
export function googleFontsHref(families: Iterable<string>, opts: { text?: string } = {}): string | null {
  const fonts = [...new Set([...families].map((n) => findFont(n)).filter((f): f is FontInfo => !!f))].sort((a, b) => a.family.localeCompare(b.family))
  if (!fonts.length) return null
  const params = fonts.map((f) => `family=${encodeURIComponent(f.family).replace(/%20/g, '+')}${opts.text ? '' : axisSpec(f)}`)
  if (opts.text) params.push(`text=${encodeURIComponent(opts.text)}`)
  return `https://fonts.googleapis.com/css2?${params.join('&')}&display=swap`
}

/**
 * Catalog fonts referenced by `font-family` declarations, `fontFamily` style props or CSS variables
 * in the given text (rendered HTML, CSS, or page JSON).
 */
export function fontsUsedIn(...sources: (string | undefined | null)[]): string[] {
  const found = new Set<string>()
  const re = /(?:font-family\s*:\s*|"fontFamily"\s*:\s*"|--lps-font-(?:heading|body)\s*:\s*)([^;"}<>]+)/gi
  for (const src of sources) {
    if (!src) continue
    const text = src.replace(/&#39;|&#x27;|&quot;/gi, "'")
    let m: RegExpExecArray | null
    re.lastIndex = 0
    while ((m = re.exec(text))) {
      for (const part of m[1].replace(/\\"/g, '').split(',')) {
        const f = findFont(familyOf(part))
        if (f) found.add(f.family)
      }
    }
  }
  return [...found]
}

/** <link> tags for the published page (empty when no Google font is used). */
export function fontLinks(...sources: (string | undefined | null)[]): string {
  const href = googleFontsHref(fontsUsedIn(...sources))
  if (!href) return ''
  return `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="${href.replace(/&/g, '&amp;')}">`
}
