import { cssClassId, safeCssValue, safeUrl } from './sanitize'

/** One device's worth of style values. Every value is optional; empty means "inherit the default". */
export type StyleSet = Partial<{
  hidden: boolean
  width: string
  maxWidth: string
  minHeight: string
  align: 'left' | 'center' | 'right'
  padding: string
  margin: string
  gap: string
  columns: number
  textAlign: 'left' | 'center' | 'right' | 'justify'
  fontFamily: string
  fontSize: string
  fontWeight: string
  lineHeight: string
  letterSpacing: string
  textTransform: 'none' | 'uppercase' | 'lowercase' | 'capitalize'
  color: string
  bgColor: string
  bgImage: string
  bgGradient: string
  bgSize: 'cover' | 'contain' | 'auto'
  bgPosition: string
  overlay: string
  borderWidth: string
  borderStyle: 'none' | 'solid' | 'dashed' | 'dotted'
  borderColor: string
  radius: string
  shadow: 'none' | 'sm' | 'md' | 'lg' | 'xl'
  opacity: number
}>

export type ResponsiveStyle = { base?: StyleSet; tablet?: StyleSet; mobile?: StyleSet }
export type Device = 'base' | 'tablet' | 'mobile'

/** Breakpoints shared by the editor viewports and the published CSS. */
export const BREAKPOINTS = { tablet: 1023, mobile: 639 } as const
export const VIEWPORT_WIDTHS = { desktop: 1280, tablet: 834, mobile: 390 } as const

const SHADOWS: Record<string, string> = {
  none: 'none',
  sm: '0 1px 2px rgba(0,0,0,.08)',
  md: '0 4px 12px rgba(0,0,0,.10)',
  lg: '0 12px 32px rgba(0,0,0,.14)',
  xl: '0 24px 60px rgba(0,0,0,.20)',
}

function decls(s: StyleSet | undefined, device: Device = 'base'): string {
  if (!s) return ''
  const d: string[] = []
  const v = (k: string, val: unknown) => {
    if (val === undefined || val === null || val === '') return
    const clean = safeCssValue(val)
    if (clean) d.push(`${k}:${clean}`)
  }
  if (s.hidden === true) d.push('display:none!important')
  v('width', s.width)
  v('max-width', s.maxWidth)
  v('min-height', s.minHeight)
  if (s.align === 'center') d.push('margin-left:auto', 'margin-right:auto')
  if (s.align === 'right') d.push('margin-left:auto', 'margin-right:0')
  if (s.align === 'left') d.push('margin-left:0', 'margin-right:auto')
  v('padding', s.padding)
  v('margin', s.margin)
  v('gap', s.gap)
  if (typeof s.columns === 'number' && s.columns > 0) d.push(`${device === 'base' ? '--cols-d' : '--cols'}:${Math.min(12, Math.max(1, Math.round(s.columns)))}`)
  v('text-align', s.textAlign)
  v('font-family', s.fontFamily)
  v('font-size', s.fontSize)
  v('font-weight', s.fontWeight)
  v('line-height', s.lineHeight)
  v('letter-spacing', s.letterSpacing)
  v('text-transform', s.textTransform)
  v('color', s.color)
  v('background-color', s.bgColor)
  const layers: string[] = []
  if (s.overlay) layers.push(`linear-gradient(${safeCssValue(s.overlay)},${safeCssValue(s.overlay)})`)
  if (s.bgGradient) layers.push(safeCssValue(s.bgGradient))
  if (s.bgImage) {
    const url = safeUrl(s.bgImage, { allowData: true })
    if (url && url !== '#') layers.push(`url("${url.replace(/["\\\n\r<>]/g, '')}")`)
  }
  if (layers.length) {
    d.push(`background-image:${layers.join(',')}`)
    d.push(`background-size:${safeCssValue(s.bgSize || 'cover')}`)
    d.push(`background-position:${safeCssValue(s.bgPosition || 'center')}`)
    d.push('background-repeat:no-repeat')
  }
  if (s.borderWidth || s.borderStyle || s.borderColor) {
    d.push(`border:${safeCssValue(s.borderWidth || '1px')} ${safeCssValue(s.borderStyle || 'solid')} ${safeCssValue(s.borderColor || 'currentColor')}`)
  }
  v('border-radius', s.radius)
  if (s.shadow) d.push(`box-shadow:${SHADOWS[s.shadow] ?? 'none'}`)
  if (typeof s.opacity === 'number') d.push(`opacity:${Math.min(1, Math.max(0, s.opacity))}`)
  return d.join(';')
}

/** Build the scoped CSS for one component instance. */
export function styleCss(id: string, style: ResponsiveStyle | undefined): string {
  if (!style) return ''
  const cls = `.u-${cssClassId(id)}`
  let css = ''
  const base = decls(style.base)
  if (base) css += `${cls}{${base}}`
  const tablet = decls(style.tablet, 'tablet')
  if (tablet) css += `@media (max-width:${BREAKPOINTS.tablet}px){${cls}{${tablet}}}`
  const mobile = decls(style.mobile, 'mobile')
  if (mobile) css += `@media (max-width:${BREAKPOINTS.mobile}px){${cls}{${mobile}}}`
  return css
}

export function styleClass(id: string): string {
  return `u-${cssClassId(id)}`
}

export function mergeStyle(defaults: ResponsiveStyle, style?: ResponsiveStyle): ResponsiveStyle {
  return {
    base: { ...defaults.base, ...style?.base },
    tablet: { ...defaults.tablet, ...style?.tablet },
    mobile: { ...defaults.mobile, ...style?.mobile },
  }
}

export type GlobalStyles = {
  primary: string
  primaryText: string
  text: string
  muted: string
  background: string
  surface: string
  border: string
  headingFont: string
  bodyFont: string
  radius: string
  maxWidth: string
  customFonts?: { family: string; url: string; weight?: string; style?: string }[]
}

export const DEFAULT_GLOBAL_STYLES: GlobalStyles = {
  primary: '#6d28d9',
  primaryText: '#ffffff',
  text: '#111827',
  muted: '#6b7280',
  background: '#ffffff',
  surface: '#f6f6f8',
  border: '#e5e7eb',
  headingFont: "'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif",
  bodyFont: "'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif",
  radius: '12px',
  maxWidth: '1160px',
}

export function globalStylesCss(g: Partial<GlobalStyles> | undefined): string {
  const s = { ...DEFAULT_GLOBAL_STYLES, ...g }
  const fonts = (s.customFonts || [])
    .map((f) => {
      const url = safeUrl(f.url)
      if (!url || url === '#') return ''
      return `@font-face{font-family:"${safeCssValue(f.family).replace(/"/g, '')}";src:url("${url.replace(/["\\<>\n\r]/g, '')}");font-weight:${safeCssValue(f.weight || '100 900')};font-style:${safeCssValue(f.style || 'normal')};font-display:swap}`
    })
    .join('')
  return `${fonts}:root{--lps-primary:${safeCssValue(s.primary)};--lps-primary-text:${safeCssValue(s.primaryText)};--lps-text:${safeCssValue(s.text)};--lps-muted:${safeCssValue(s.muted)};--lps-bg:${safeCssValue(s.background)};--lps-surface:${safeCssValue(s.surface)};--lps-border:${safeCssValue(s.border)};--lps-font-heading:${safeCssValue(s.headingFont)};--lps-font-body:${safeCssValue(s.bodyFont)};--lps-radius:${safeCssValue(s.radius)};--lps-max:${safeCssValue(s.maxWidth)}}`
}
