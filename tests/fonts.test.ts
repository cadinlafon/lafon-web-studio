import { describe, expect, it } from 'vitest'
import { createConfig } from '../src/shared/blocks'
import { allFonts, familyOf, findFont, fontStack, fontsUsedIn, googleFontsHref } from '../src/shared/fonts'
import { renderDocument } from '../src/shared/render'
import { sanitizeRichText } from '../src/shared/sanitize'

const config = createConfig()
const doc = (content: unknown[], globalStyles?: object) =>
  renderDocument({
    config,
    website: { id: 'w', name: 'S', globalStyles } as never,
    page: { id: 'p', name: 'Home', slug: '', isHomepage: true },
    pages: [{ id: 'p', slug: '', isHomepage: true }],
    data: { root: { props: {} }, content } as never,
    reusables: {},
    mode: 'publish',
  })

describe('font catalog', () => {
  it('ships the Google Fonts library', () => {
    expect(allFonts().length).toBeGreaterThan(1500)
    expect(findFont('playfair display')?.category).toBe('r')
  })
  it('builds stacks and reads them back', () => {
    expect(fontStack('Playfair Display')).toBe("'Playfair Display', Georgia, serif")
    expect(familyOf("'Playfair Display', Georgia, serif")).toBe('Playfair Display')
  })
  it('builds a css2 URL with weights', () => {
    expect(googleFontsHref(['Inter'])).toBe('https://fonts.googleapis.com/css2?family=Inter:ital,wght@0,100..900;1,100..900&display=swap')
    expect(googleFontsHref(['Not A Real Font'])).toBeNull()
  })
  it('finds fonts in CSS, style JSON and rich text', () => {
    const used = fontsUsedIn('.u-x{font-family:\'Lobster\', cursive}', '{"fontFamily":"\'Roboto Slab\', Georgia, serif"}', '<span style="font-family:&#39;Pacifico&#39;, cursive">x</span>')
    expect(used.sort()).toEqual(['Lobster', 'Pacifico', 'Roboto Slab'])
  })
})

describe('rich text typography', () => {
  it('keeps validated font, size and color styles', () => {
    expect(sanitizeRichText('<p><span style="font-family: \'Lobster\', cursive; font-size: 24px; color: #ff0000">Hi</span></p>')).toBe(
      '<p><span style="font-family:&#39;Lobster&#39;, cursive;font-size:24px;color:#ff0000">Hi</span></p>',
    )
  })
  it('drops dangerous or unknown declarations', () => {
    const out = sanitizeRichText('<span style="color: red; background-image: url(javascript:x); font-size: expression(alert(1)); position:fixed">x</span>')
    expect(out).toBe('<span style="color:red">x</span>')
    const broken = sanitizeRichText('<span style="font-family: x}</style><script>">y</span>')
    expect(broken).not.toMatch(/<script|<\/style|style=/i)
  })
})

describe('published pages', () => {
  it('render rich headings inline and load the fonts they use', () => {
    const html = doc([{ type: 'Heading', props: { id: 'Heading-1', level: 'h1', text: '<p>Hello <strong>world</strong> <span style="font-family: \'Lobster\', cursive">!</span></p>', style: {} } }])
    expect(html).toContain('<h1 class="lps-line lps-heading lps-h1 u-Heading-1">Hello <strong>world</strong> <span style="font-family:&#39;Lobster&#39;, cursive">!</span></h1>')
    expect(html).toContain('family=Lobster')
    expect(html).toContain('family=Inter') // default theme font
  })
  it('keeps legacy plain-text paragraphs and headings readable', () => {
    const html = doc([
      { type: 'Heading', props: { id: 'Heading-2', level: 'h2', text: 'Harbor & Co. <3', style: {} } },
      { type: 'Paragraph', props: { id: 'Paragraph-1', text: 'Line one\nLine two', style: {} } },
    ])
    expect(html).toContain('>Harbor &amp; Co. &lt;3</h2>')
    expect(html).toContain('Line one<br>Line two')
  })
  it('loads nothing extra for system fonts', () => {
    const html = doc([], { headingFont: 'Georgia, serif', bodyFont: 'system-ui, sans-serif' })
    expect(html).not.toContain('fonts.googleapis.com')
  })
})
